use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(target_arch = "wasm32")]
use web_time::Instant;

use alacritty_terminal::term::{ClipboardType, Config, Term};
use alacritty_terminal::vte::ansi::{Processor, Rgb};

use super::commit_envelope::{
    ApplicationEffect, EffectAdmissionSummary, EffectDelivery, EffectJournal, EffectRecord,
    EFFECT_PENDING_MAX_BYTES,
};
use super::commit_gate::HOLD_CAP;
use super::sync_observer::{
    CsiSyncTransition, ObservedSyncTimeout, ProtocolObservation, ProtocolObserver,
};
use super::{
    PtyWriteCapture, TermSize, TerminalEmulatorState, INCOMPLETE_SEQUENCE_TIMEOUT_MS,
    SCROLLBACK_LINES,
};

pub(super) const VTE_SYNC_BUFFER_LIMIT: usize = 0x20_0000;
const CLIPBOARD_EFFECT_TTL: Duration = Duration::from_secs(5);
const XTVERSION_QUERIES: [&[u8]; 2] = [b"\x1b[>q", b"\x1b[>0q"];
const XTVERSION_REPLY: &str = "\x1bP>|Monolex\x1b\\";

fn version_query_ends(data: &[u8]) -> Vec<usize> {
    let mut ends = Vec::new();
    let mut at = 0;
    while at < data.len() {
        match XTVERSION_QUERIES.iter().find(|query| data[at..].starts_with(query)) {
            Some(query) => {
                at += query.len();
                ends.push(at);
            }
            None => at += 1,
        }
    }
    ends
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ReductionBoundaryEvent {
    Csi2026Begin,
    Csi2026Extend,
    Csi2026End,
    Csi2026InactiveEnd,
    Csi2026Timeout,
    Csi2026BufferLimit,
    LegacyDcsBegin,
    LegacyDcsEnd,
    HardReset,
    IncompleteSequenceTimeout,
    ParserPanic,
}

#[derive(Debug, Default)]
pub(super) struct ReductionOutcome {
    pub(super) processed_data: Option<Vec<u8>>,
    pub(super) sync_active_before: bool,
    pub(super) boundary_events: Vec<ReductionBoundaryEvent>,
}

impl ReductionOutcome {
    fn with_boundary_events(boundary_events: Vec<ReductionBoundaryEvent>) -> Self {
        Self {
            processed_data: None,
            sync_active_before: false,
            boundary_events,
        }
    }
}

struct PendingEffectRecord {
    record: EffectRecord,
    recorded_at: Instant,
    estimated_bytes: usize,
}

#[derive(Default)]
struct ReducerEffectState {
    next_sequence: u64,
    entries: Vec<PendingEffectRecord>,
    pending_bytes: usize,
    admission: EffectAdmissionSummary,
}

#[derive(Default)]
pub(super) struct ReducerEffectLedger {
    state: Mutex<ReducerEffectState>,
}

impl ReducerEffectLedger {
    fn lock_state(&self) -> MutexGuard<'_, ReducerEffectState> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub(super) fn record(&self, delivery: EffectDelivery, effect: ApplicationEffect) -> bool {
        let mut state = self.lock_state();
        state.next_sequence = state.next_sequence.saturating_add(1);
        let sequence = state.next_sequence;
        let estimated_bytes = effect_estimated_bytes(&effect);
        let record = EffectRecord {
            sequence,
            delivery,
            effect,
        };

        if delivery == EffectDelivery::ImmediateAnswerback {
            push_pending(&mut state, record, estimated_bytes);
            return true;
        }

        match &record.effect {
            ApplicationEffect::CursorStyleChanged => {
                if remove_latest_matching(&mut state, |entry| {
                    matches!(&entry.effect, ApplicationEffect::CursorStyleChanged)
                }) {
                    state.admission.coalesced_cursor_styles =
                        state.admission.coalesced_cursor_styles.saturating_add(1);
                }
            }
            _ => {}
        }

        if !has_capacity(&state, estimated_bytes) {
            if matches!(&record.effect, ApplicationEffect::TitleChanged { .. })
                && remove_latest_matching(&mut state, |entry| {
                    matches!(&entry.effect, ApplicationEffect::TitleChanged { .. })
                })
            {
                state.admission.coalesced_titles =
                    state.admission.coalesced_titles.saturating_add(1);
            }
        }

        if !has_capacity(&state, estimated_bytes) {
            match record.effect {
                ApplicationEffect::Bell => {
                    state.admission.lagged_bells = state.admission.lagged_bells.saturating_add(1);
                }
                ApplicationEffect::ClipboardStore { .. } => {
                    state.admission.rejected_saturated_clipboards = state
                        .admission
                        .rejected_saturated_clipboards
                        .saturating_add(1);
                }
                _ => {
                    state.admission.rejected_saturated_other =
                        state.admission.rejected_saturated_other.saturating_add(1);
                }
            }
            return false;
        }

        state.admission.accepted_entries = state.admission.accepted_entries.saturating_add(1);
        push_pending(&mut state, record, estimated_bytes);
        true
    }

    fn take_commit_effects(&self) -> EffectJournal {
        self.take_commit_effects_until(None)
    }

    fn effects_end(&self) -> EffectsEnd {
        let state = self.lock_state();
        EffectsEnd { sequence: state.next_sequence, admission: state.admission }
    }

    fn take_commit_effects_until(&self, end: Option<EffectsEnd>) -> EffectJournal {
        let mut state = self.lock_state();
        let through = end.map_or(u64::MAX, |end| end.sequence);
        let mut commit = Vec::new();
        let mut immediate = Vec::new();
        let mut expired = 0u64;
        let now = Instant::now();
        for entry in std::mem::take(&mut state.entries) {
            if entry.record.delivery == EffectDelivery::ImmediateAnswerback
                || entry.record.sequence > through
            {
                immediate.push(entry);
            } else if matches!(
                &entry.record.effect,
                ApplicationEffect::ClipboardStore { .. }
            ) && now.duration_since(entry.recorded_at) > CLIPBOARD_EFFECT_TTL
            {
                expired = expired.saturating_add(1);
            } else {
                commit.push(entry.record);
            }
        }
        state.entries = immediate;
        state.pending_bytes = state
            .entries
            .iter()
            .map(|entry| entry.estimated_bytes)
            .sum();
        let mut admission = match end {
            Some(end) => {
                state.admission = admission_since(state.admission, end.admission);
                end.admission
            }
            None => std::mem::take(&mut state.admission),
        };
        admission.expired_clipboards = admission.expired_clipboards.saturating_add(expired);
        EffectJournal {
            entries: Arc::from(commit),
            admission,
        }
    }

    fn take_immediate_effects(&self) -> Vec<EffectRecord> {
        let mut state = self.lock_state();
        let mut immediate = Vec::new();
        let mut commit = Vec::new();
        for entry in std::mem::take(&mut state.entries) {
            if entry.record.delivery == EffectDelivery::ImmediateAnswerback {
                immediate.push(entry.record);
            } else {
                commit.push(entry);
            }
        }
        state.entries = commit;
        state.pending_bytes = state
            .entries
            .iter()
            .map(|entry| entry.estimated_bytes)
            .sum();
        immediate
    }

    fn drop_notifications(&self) {
        let mut state = self.lock_state();
        state
            .entries
            .retain(|entry| !matches!(&entry.record.effect, ApplicationEffect::Notification { .. }));
        state.pending_bytes = state
            .entries
            .iter()
            .map(|entry| entry.estimated_bytes)
            .sum();
    }

    fn drop_prompt_starts(&self) {
        let mut state = self.lock_state();
        state
            .entries
            .retain(|entry| !matches!(&entry.record.effect, ApplicationEffect::PromptStart));
        state.pending_bytes = state
            .entries
            .iter()
            .map(|entry| entry.estimated_bytes)
            .sum();
    }

    pub(super) fn has_commit_effects(&self) -> bool {
        let state = self.lock_state();
        !state.admission.is_empty()
            || state
                .entries
                .iter()
                .any(|entry| entry.record.delivery != EffectDelivery::ImmediateAnswerback)
    }
}

fn effect_estimated_bytes(effect: &ApplicationEffect) -> usize {
    let payload = match effect {
        ApplicationEffect::PtyWrite { data } => data.len(),
        ApplicationEffect::TitleChanged { title } => {
            title.as_ref().map(|title| title.len()).unwrap_or(0)
        }
        ApplicationEffect::ClipboardStore { data, .. } => data.len(),
        ApplicationEffect::Notification { title, body } => {
            title.as_ref().map(|title| title.len()).unwrap_or(0).saturating_add(body.len())
        }
        ApplicationEffect::ProgramStatus { report } | ApplicationEffect::ProgramResume { report } => {
            report.len()
        }
        ApplicationEffect::Bell
        | ApplicationEffect::CursorStyleChanged
        | ApplicationEffect::PromptStart => 0,
    };
    std::mem::size_of::<PendingEffectRecord>().saturating_add(payload)
}

fn has_capacity(state: &ReducerEffectState, additional_bytes: usize) -> bool {
    state.entries.is_empty()
        || state.pending_bytes.saturating_add(additional_bytes) <= EFFECT_PENDING_MAX_BYTES
}

#[derive(Debug, Clone, Copy)]
pub(super) struct EffectsEnd {
    sequence: u64,
    admission: EffectAdmissionSummary,
}

fn admission_since(now: EffectAdmissionSummary, end: EffectAdmissionSummary) -> EffectAdmissionSummary {
    let taken = now;
    EffectAdmissionSummary {
        accepted_entries: taken.accepted_entries.saturating_sub(end.accepted_entries),
        coalesced_titles: taken.coalesced_titles.saturating_sub(end.coalesced_titles),
        coalesced_cursor_styles: taken.coalesced_cursor_styles.saturating_sub(end.coalesced_cursor_styles),
        lagged_bells: taken.lagged_bells.saturating_sub(end.lagged_bells),
        rejected_saturated_clipboards: taken
            .rejected_saturated_clipboards
            .saturating_sub(end.rejected_saturated_clipboards),
        rejected_saturated_other: taken.rejected_saturated_other.saturating_sub(end.rejected_saturated_other),
        expired_clipboards: taken.expired_clipboards.saturating_sub(end.expired_clipboards),
        peak_pending_items: taken.peak_pending_items,
        peak_pending_bytes: taken.peak_pending_bytes,
    }
}

fn push_pending(state: &mut ReducerEffectState, record: EffectRecord, estimated_bytes: usize) {
    state.pending_bytes = state.pending_bytes.saturating_add(estimated_bytes);
    state.entries.push(PendingEffectRecord {
        record,
        recorded_at: Instant::now(),
        estimated_bytes,
    });
    state.admission.peak_pending_items = state
        .admission
        .peak_pending_items
        .max(state.entries.len().min(u64::MAX as usize) as u64);
    state.admission.peak_pending_bytes = state
        .admission
        .peak_pending_bytes
        .max(state.pending_bytes.min(u64::MAX as usize) as u64);
}

fn remove_latest_matching(
    state: &mut ReducerEffectState,
    predicate: impl Fn(&EffectRecord) -> bool,
) -> bool {
    let Some(index) = state
        .entries
        .iter()
        .rposition(|entry| predicate(&entry.record))
    else {
        return false;
    };
    let removed = state.entries.remove(index);
    state.pending_bytes = state.pending_bytes.saturating_sub(removed.estimated_bytes);
    true
}

pub(super) struct TerminalReducer {
    pub(super) term: Term<PtyWriteCapture>,
    processor: Processor<ObservedSyncTimeout>,
    protocol_observer: ProtocolObserver,
    pty_writes: Arc<Mutex<Vec<String>>>,
    emulator_state: Arc<Mutex<TerminalEmulatorState>>,
    effect_ledger: Arc<ReducerEffectLedger>,
    input_buffer: Vec<u8>,
    incomplete_seq_deadline: Option<Instant>,
    #[allow(dead_code)]
    panic_count: u32,
    scrollback: usize,
    kitty_keyboard: bool,
    cursor_style: u8,
    version_replies_owed: usize,
    sync_since: Option<Instant>,
    raw_outside_sequence: bool,
}

struct NoHandler;

impl alacritty_terminal::vte::ansi::Handler for NoHandler {}

impl TerminalReducer {
    pub(super) fn new(cols: u16, rows: u16) -> Self {
        Self::new_with_scrollback(cols, rows, SCROLLBACK_LINES)
    }

    pub(super) fn new_with_scrollback(cols: u16, rows: u16, scrollback: usize) -> Self {
        let dimensions = TermSize::new(cols as usize, rows as usize, scrollback);
        let mut config = Config::default();
        config.scrolling_history = scrollback;
        let pty_writes = Arc::new(Mutex::new(Vec::new()));
        let emulator_state = Arc::new(Mutex::new(TerminalEmulatorState::default()));
        let effect_ledger = Arc::new(ReducerEffectLedger::default());
        let event_listener = PtyWriteCapture::new(
            Arc::clone(&pty_writes),
            Arc::clone(&emulator_state),
            Arc::clone(&effect_ledger),
        );

        Self {
            term: Term::new(config, &dimensions, event_listener),
            processor: Processor::<ObservedSyncTimeout>::new(),
            protocol_observer: ProtocolObserver::default(),
            pty_writes,
            emulator_state,
            effect_ledger,
            input_buffer: Vec::with_capacity(8192),
            incomplete_seq_deadline: None,
            panic_count: 0,
            scrollback,
            kitty_keyboard: false,
            cursor_style: 0,
            version_replies_owed: 0,
            sync_since: None,
            raw_outside_sequence: true,
        }
    }

    pub(super) fn kitty_keyboard(&self) -> bool {
        self.kitty_keyboard
    }

    pub(super) fn fresh_read(&self, cols: u16, rows: u16) -> Self {
        let mut next = Self::new_with_scrollback(cols, rows, self.scrollback);
        next.set_kitty_keyboard(self.kitty_keyboard);
        next.panic_count = self.panic_count;
        next.sync_dimensions(cols, rows);
        if let (Ok(old), Ok(mut current)) = (self.emulator_state.lock(), next.emulator_state.lock()) {
            current.fg = old.fg;
            current.bg = old.bg;
            current.cursor = old.cursor;
            current.report_palette = old.report_palette;
            current.ansi = old.ansi;
            current.extended_ansi = old.extended_ansi;
            current.cell_width = old.cell_width;
            current.cell_height = old.cell_height;
        }
        next
    }

    #[cfg(feature = "exact-cut")]
    pub(super) fn holds_no_input(&self) -> bool {
        self.input_buffer.is_empty() && !self.vte_sync_active() && self.processor.is_ground()
            && self.protocol_observer.is_ground()
    }

    #[cfg(feature = "exact-cut")]
    pub(super) fn preceding_char(&self) -> Option<char> {
        self.processor.preceding_char()
    }

    pub(super) fn restart_processor(&mut self, preceding: Option<char>) {
        self.processor = Processor::<ObservedSyncTimeout>::new();
        self.sync_since = None;
        if let Some(c) = preceding {
            let mut utf8 = [0u8; 4];
            self.processor.advance(&mut NoHandler, c.encode_utf8(&mut utf8).as_bytes());
        }
    }

    pub(super) fn cursor_style(&self) -> u8 {
        self.cursor_style
    }

    pub(super) fn panic_count(&self) -> u32 {
        self.panic_count
    }

    pub(super) fn set_kitty_keyboard(&mut self, enabled: bool) {
        self.kitty_keyboard = enabled;
        self.apply_config();
    }

    pub(super) fn set_scrollback(&mut self, scrollback: usize) -> bool {
        if scrollback == self.scrollback {
            return false;
        }
        self.scrollback = scrollback;
        self.apply_config();
        true
    }

    pub(super) fn scrollback(&self) -> usize {
        self.scrollback
    }

    fn apply_config(&mut self) {
        let mut config = Config::default();
        config.scrolling_history = self.scrollback;
        config.kitty_keyboard = self.kitty_keyboard;
        self.term.set_options(config);
    }

    pub(super) fn has_unapplied_input(&self) -> bool {
        !self.input_buffer.is_empty() || self.vte_sync_active()
    }

    pub(super) fn carries_input(&self) -> bool {
        !self.input_buffer.is_empty()
    }

    pub(super) fn sync_bytes_count(&self) -> usize {
        self.processor.sync_bytes_count()
    }

    pub(super) fn frame_before_open_update(&self, data: &[u8]) -> Option<FrameBeforeUpdate> {
        const BEGIN: &[u8] = b"\x1b[?2026h";
        const END: &[u8] = b"\x1b[?2026l";
        if self.carries_input()
            || !self.raw_outside_sequence
            || Self::ends_with_incomplete_sequence(data)
        {
            return None;
        }
        let held = self.vte_sync_active().then(|| self.sync_bytes_count());
        if held.unwrap_or(0).saturating_add(data.len()) >= VTE_SYNC_BUFFER_LIMIT - 1 {
            return None;
        }
        let began_open = held.is_some();
        let mut open = began_open;
        let mut ended = false;
        let mut first_begin = None;
        let mut index = 0;
        while let Some(found) = data[index..].iter().position(|byte| *byte == 0x1b) {
            let at = index + found;
            let rest = &data[at..];
            if rest.starts_with(BEGIN) {
                first_begin.get_or_insert(at);
                open = true;
                index = at + BEGIN.len();
            } else if rest.starts_with(END) {
                if open {
                    open = false;
                    ended = true;
                }
                index = at + END.len();
            } else if names_sync_mode_inexactly(rest) {
                return None;
            } else {
                index = at + 1;
            }
        }
        if !open || (began_open && !ended) {
            return None;
        }
        Some(FrameBeforeUpdate { ended, led: !began_open && first_begin.is_some_and(|at| at > 0) })
    }

    pub(super) fn feed(&mut self, data: &[u8]) -> ReductionOutcome {
        if let Some(last) = data.iter().rposition(|byte| *byte == 0x1b) {
            self.raw_outside_sequence = ends_outside_sequence(&data[last..]);
        }
        let mut boundary_events = Vec::new();
        for event in self.protocol_observer.observe(data) {
            boundary_events.push(match event {
                ProtocolObservation::LegacyBegin => ReductionBoundaryEvent::LegacyDcsBegin,
                ProtocolObservation::LegacyEnd => ReductionBoundaryEvent::LegacyDcsEnd,
                ProtocolObservation::HardReset => {
                    self.cursor_style = 0;
                    ReductionBoundaryEvent::HardReset
                }
                ProtocolObservation::CursorStyle(style) => {
                    self.cursor_style = style;
                    continue;
                }
            });
        }

        self.input_buffer.extend_from_slice(data);
        if Self::ends_with_incomplete_sequence(&self.input_buffer) {
            self.incomplete_seq_deadline =
                Some(Instant::now() + Duration::from_millis(INCOMPLETE_SEQUENCE_TIMEOUT_MS));
            return ReductionOutcome::with_boundary_events(boundary_events);
        }
        self.incomplete_seq_deadline = None;

        let complete_data = std::mem::take(&mut self.input_buffer);
        if complete_data.is_empty() {
            return ReductionOutcome::with_boundary_events(boundary_events);
        }

        let sync_active_before = self.vte_sync_active();
        boundary_events.extend(self.process_answering_versions(&complete_data));
        ReductionOutcome {
            processed_data: Some(complete_data),
            sync_active_before,
            boundary_events,
        }
    }

    fn process_answering_versions(&mut self, data: &[u8]) -> Vec<ReductionBoundaryEvent> {
        let ends = version_query_ends(data);
        if ends.is_empty() {
            let events = self.process_complete_data(data);
            self.answer_owed_versions();
            return events;
        }
        let mut events = Vec::new();
        let mut start = 0;
        for end in ends {
            events.extend(self.process_complete_data(&data[start..end]));
            self.version_replies_owed = self.version_replies_owed.saturating_add(1);
            self.answer_owed_versions();
            start = end;
        }
        if start < data.len() {
            events.extend(self.process_complete_data(&data[start..]));
            self.answer_owed_versions();
        }
        events
    }

    fn answer_owed_versions(&mut self) {
        if self.version_replies_owed == 0 || self.vte_sync_active() {
            return;
        }
        for _ in 0..std::mem::take(&mut self.version_replies_owed) {
            let _ = self.effect_ledger.record(
                EffectDelivery::ImmediateAnswerback,
                ApplicationEffect::PtyWrite { data: Arc::from(XTVERSION_REPLY) },
            );
        }
    }

    pub(super) fn tick_incomplete(&mut self, now: Instant) -> Option<ReductionOutcome> {
        if !self
            .incomplete_seq_deadline
            .is_some_and(|deadline| now >= deadline)
        {
            return None;
        }
        self.release_carry()
    }

    pub(super) fn release_carry(&mut self) -> Option<ReductionOutcome> {
        self.incomplete_seq_deadline = None;
        let buffered = std::mem::take(&mut self.input_buffer);
        if buffered.is_empty() {
            return None;
        }

        let mut boundary_events = vec![ReductionBoundaryEvent::IncompleteSequenceTimeout];
        let sync_active_before = self.vte_sync_active();
        boundary_events.extend(self.process_answering_versions(&buffered));
        Some(ReductionOutcome {
            processed_data: Some(buffered),
            sync_active_before,
            boundary_events,
        })
    }

    pub(super) fn vte_sync_active(&self) -> bool {
        self.processor.sync_timeout().deadline().is_some()
    }

    pub(super) fn next_deadline(&self) -> Option<Instant> {
        [
            self.incomplete_seq_deadline,
            self.processor.sync_timeout().deadline(),
            self.sync_cap(),
        ]
        .into_iter()
        .flatten()
        .min()
    }

    pub(super) fn stop_expired_vte_sync(&mut self, now: Instant) -> Option<ReductionOutcome> {
        let expired = self
            .processor
            .sync_timeout()
            .deadline()
            .is_some_and(|deadline| now >= deadline);
        let capped = self.sync_cap().is_some_and(|cap| now >= cap);
        if !expired && !capped {
            return None;
        }
        self.release_sync()
    }

    fn sync_cap(&self) -> Option<Instant> {
        self.sync_since
            .filter(|_| self.vte_sync_active())
            .map(|since| since + HOLD_CAP)
    }

    pub(super) fn release_sync(&mut self) -> Option<ReductionOutcome> {
        if !self.vte_sync_active() {
            return None;
        }
        self.processor.stop_sync(&mut self.term);
        let _ = self.processor.sync_timeout().take_transitions();
        self.sync_since = None;
        self.answer_owed_versions();
        Some(ReductionOutcome::with_boundary_events(vec![
            ReductionBoundaryEvent::Csi2026Timeout,
        ]))
    }

    pub(super) fn reset_flow_state(&mut self) -> bool {
        let released_sync = if self.vte_sync_active() {
            self.processor.stop_sync(&mut self.term);
            let _ = self.processor.sync_timeout().take_transitions();
            self.answer_owed_versions();
            true
        } else {
            false
        };
        self.sync_since = None;
        self.input_buffer.clear();
        self.incomplete_seq_deadline = None;
        self.protocol_observer.reset();
        released_sync
    }

    pub(super) fn take_pty_writes(&self) -> Vec<String> {
        if let Ok(mut writes) = self.pty_writes.lock() {
            writes.clear();
        }
        self.effect_ledger
            .take_immediate_effects()
            .into_iter()
            .filter_map(|entry| match entry.effect {
                ApplicationEffect::PtyWrite { data } => Some(data.to_string()),
                _ => None,
            })
            .collect()
    }

    pub(super) fn take_immediate_effects(&self) -> Vec<EffectRecord> {
        if let Ok(mut writes) = self.pty_writes.lock() {
            writes.clear();
        }
        self.effect_ledger.take_immediate_effects()
    }

    pub(super) fn drop_notifications(&self) {
        self.effect_ledger.drop_notifications();
    }

    pub(super) fn drop_prompt_starts(&self) {
        self.effect_ledger.drop_prompt_starts();
    }

    pub(super) fn take_commit_effects(&self) -> EffectJournal {
        self.effect_ledger.take_commit_effects()
    }

    pub(super) fn effects_end(&self) -> EffectsEnd {
        self.effect_ledger.effects_end()
    }

    pub(super) fn take_commit_effects_until(&self, end: EffectsEnd) -> EffectJournal {
        self.effect_ledger.take_commit_effects_until(Some(end))
    }

    pub(super) fn has_commit_effects(&self) -> bool {
        self.effect_ledger.has_commit_effects()
    }

    pub(super) fn take_title(&self) -> Option<String> {
        self.emulator_state.lock().ok()?.title.take()
    }

    pub(super) fn title(&self) -> Option<String> {
        self.emulator_state.lock().ok()?.title.clone()
    }

    pub(super) fn take_clipboard_store(&self) -> Option<(ClipboardType, String)> {
        self.emulator_state.lock().ok()?.clipboard_store.take()
    }

    pub(super) fn take_bell(&self) -> bool {
        if let Ok(mut state) = self.emulator_state.lock() {
            let bell = state.bell;
            state.bell = false;
            bell
        } else {
            false
        }
    }

    pub(super) fn take_cursor_blinking_changed(&self) -> bool {
        if let Ok(mut state) = self.emulator_state.lock() {
            let changed = state.cursor_blinking_changed;
            state.cursor_blinking_changed = false;
            changed
        } else {
            false
        }
    }

    pub(super) fn set_reported_palette(&self, enabled: bool) {
        if let Ok(mut state) = self.emulator_state.lock() {
            state.report_palette = enabled;
        }
    }

    pub(super) fn set_reported_ansi(&self, ansi: [Rgb; 16]) {
        if let Ok(mut state) = self.emulator_state.lock() {
            state.ansi = Some(ansi);
        }
    }

    pub(super) fn set_reported_extended_ansi(&self, colors: Option<[Rgb; 240]>) {
        if let Ok(mut state) = self.emulator_state.lock() {
            state.extended_ansi = colors;
        }
    }

    fn sync_reported_palette(&self) {
        if let Ok(mut state) = self.emulator_state.lock() {
            if state.report_palette {
                let colors = self.term.colors();
                state.palette.clear();
                state.palette.extend((0..256).map(|index| colors[index]));
            }
        }
    }

    pub(super) fn set_cell_size(&self, cell_width: u16, cell_height: u16) {
        if let Ok(mut state) = self.emulator_state.lock() {
            state.cell_width = cell_width;
            state.cell_height = cell_height;
        }
    }

    pub(super) fn sync_dimensions(&self, cols: u16, rows: u16) {
        if let Ok(mut state) = self.emulator_state.lock() {
            state.cols = cols;
            state.rows = rows;
        }
    }

    pub(super) fn set_reported_colors(
        &self,
        fg: Option<Rgb>,
        bg: Option<Rgb>,
        cursor: Option<Rgb>,
    ) {
        if let Ok(mut state) = self.emulator_state.lock() {
            if let Some(fg) = fg {
                state.fg = Some(fg);
            }
            if let Some(bg) = bg {
                state.bg = Some(bg);
            }
            if let Some(cursor) = cursor {
                state.cursor = Some(cursor);
            }
        }
    }

    fn process_complete_data(&mut self, data: &[u8]) -> Vec<ReductionBoundaryEvent> {
        let sync_active_before = self.vte_sync_active();
        let sync_bytes_before = self.processor.sync_bytes_count();
        let buffer_limit_release = sync_active_before
            && sync_bytes_before.saturating_add(data.len()) >= VTE_SYNC_BUFFER_LIMIT - 1;
        let active_csi_end_count = count_active_csi_end_markers(data, sync_active_before);
        let raw_csi_end_count = count_exact_marker(data, b"\x1b[?2026l");
        self.sync_reported_palette();
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            self.processor.advance(&mut self.term, data);
        }));

        if result.is_err() {
            self.panic_count = self.panic_count.saturating_add(1);
            self.processor = Processor::<ObservedSyncTimeout>::new();
            self.sync_since = None;
            return vec![ReductionBoundaryEvent::ParserPanic];
        }

        let transitions = self.processor.sync_timeout().take_transitions();
        let ended_and_reopened = sync_active_before
            && self.vte_sync_active()
            && self.processor.sync_bytes_count() < sync_bytes_before.saturating_add(data.len());
        if !self.vte_sync_active() {
            self.sync_since = None;
        } else if ended_and_reopened
            || active_csi_end_count > 0
            || transitions.contains(&CsiSyncTransition::Begin)
        {
            self.sync_since = Some(Instant::now());
        }
        let release_count = transitions
            .iter()
            .filter(|transition| **transition == CsiSyncTransition::Released)
            .count();
        let mut buffer_limit_releases = usize::from(buffer_limit_release).min(release_count);
        let mut explicit_releases =
            active_csi_end_count.min(release_count.saturating_sub(buffer_limit_releases));
        let explicit_release_count = explicit_releases;
        let mut events = Vec::with_capacity(transitions.len().saturating_add(1));
        for transition in transitions {
            events.push(match transition {
                CsiSyncTransition::Begin => ReductionBoundaryEvent::Csi2026Begin,
                CsiSyncTransition::Extend => ReductionBoundaryEvent::Csi2026Extend,
                CsiSyncTransition::Released if buffer_limit_releases > 0 => {
                    buffer_limit_releases -= 1;
                    ReductionBoundaryEvent::Csi2026BufferLimit
                }
                CsiSyncTransition::Released if explicit_releases > 0 => {
                    explicit_releases -= 1;
                    ReductionBoundaryEvent::Csi2026End
                }
                CsiSyncTransition::Released => ReductionBoundaryEvent::Csi2026BufferLimit,
            });
        }

        for _ in explicit_release_count..raw_csi_end_count {
            events.push(ReductionBoundaryEvent::Csi2026InactiveEnd);
        }
        events
    }

    fn ends_with_incomplete_sequence(data: &[u8]) -> bool {
        if data.is_empty() {
            return false;
        }

        let mut index = data.len();
        while index > 0 {
            index -= 1;
            if data[index] == 0x1b {
                return !Self::is_complete_sequence(&data[index..]);
            }
            if data.len() - index > 32 {
                break;
            }
        }
        false
    }

    fn is_complete_sequence(sequence: &[u8]) -> bool {
        if sequence.is_empty() || sequence[0] != 0x1b {
            return true;
        }
        if sequence.len() == 1 {
            return false;
        }

        match sequence[1] {
            b'[' => sequence[2..]
                .iter()
                .any(|byte| (0x40..=0x7e).contains(byte)),
            b']' => sequence[2..].iter().enumerate().any(|(offset, byte)| {
                *byte == 0x07 || (offset > 0 && sequence[offset + 1] == 0x1b && *byte == b'\\')
            }),
            b'P' | b'X' | b'^' | b'_' => sequence[2..].windows(2).any(|window| window == b"\x1b\\"),
            byte if (0x40..=0x5f).contains(&byte) => true,
            _ => true,
        }
    }
}

fn ends_outside_sequence(tail: &[u8]) -> bool {
    enum State {
        Escape,
        EscapeIntermediate,
        Csi,
        Osc,
        String,
    }
    let passes = |byte: u8| byte < 0x20 || byte >= 0x7f;
    let mut state = State::Escape;
    for &byte in tail.iter().skip(1) {
        if matches!(byte, 0x18 | 0x1a) {
            return true;
        }
        state = match state {
            State::Escape => match byte {
                byte if passes(byte) => State::Escape,
                0x20..=0x2f => State::EscapeIntermediate,
                b'[' => State::Csi,
                b']' => State::Osc,
                b'P' | b'X' | b'^' | b'_' => State::String,
                _ => return true,
            },
            State::EscapeIntermediate => match byte {
                byte if passes(byte) => State::EscapeIntermediate,
                0x20..=0x2f => State::EscapeIntermediate,
                _ => return true,
            },
            State::Csi => match byte {
                byte if passes(byte) => State::Csi,
                0x20..=0x3f => State::Csi,
                _ => return true,
            },
            State::Osc => match byte {
                0x07 => return true,
                _ => State::Osc,
            },
            State::String => State::String,
        };
    }
    false
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct FrameBeforeUpdate {
    pub(super) ended: bool,
    pub(super) led: bool,
}

fn names_sync_mode_inexactly(sequence: &[u8]) -> bool {
    const BEGIN: &[u8] = b"\x1b[?2026h";
    const END: &[u8] = b"\x1b[?2026l";
    let passes = |byte: u8| {
        (byte < 0x20 && !matches!(byte, 0x18 | 0x1a | 0x1b)) || byte >= 0x7f
    };
    if sequence.first() != Some(&0x1b) {
        return false;
    }
    let mut bytes = sequence.iter().copied().enumerate().skip(1).filter(|(_, byte)| !passes(*byte));
    if !matches!(bytes.next(), Some((_, b'['))) || !matches!(bytes.next(), Some((_, b'?'))) {
        return false;
    }
    let mut names_sync = false;
    let mut value: u32 = 0;
    let mut digits = false;
    let mut subparameter = false;
    for (index, byte) in bytes {
        match byte {
            b'0'..=b'9' if !subparameter => {
                value = (value * 10 + u32::from(byte - b'0')).min(u32::from(u16::MAX));
                digits = true;
            }
            b'0'..=b'9' => {}
            b':' => subparameter = true,
            b';' => {
                names_sync |= digits && value == 2026;
                value = 0;
                digits = false;
                subparameter = false;
            }
            b'h' | b'l' => {
                names_sync |= digits && value == 2026;
                let whole = &sequence[..=index];
                return names_sync && whole != BEGIN && whole != END;
            }
            _ => return false,
        }
    }
    false
}

fn count_exact_marker(data: &[u8], marker: &[u8]) -> usize {
    data.windows(marker.len())
        .filter(|window| *window == marker)
        .count()
}

fn count_active_csi_end_markers(data: &[u8], mut active: bool) -> usize {
    const BEGIN: &[u8] = b"\x1b[?2026h";
    const END: &[u8] = b"\x1b[?2026l";
    let mut accepted_ends = 0;
    let mut index = 0;
    while index < data.len() {
        if data[index..].starts_with(BEGIN) {
            active = true;
            index += BEGIN.len();
        } else if data[index..].starts_with(END) {
            if active {
                accepted_ends += 1;
                active = false;
            }
            index += END.len();
        } else {
            index += 1;
        }
    }
    accepted_ends
}

