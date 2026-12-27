mod application_snapshot;
mod canonical_projection;
mod commit_builder;
mod commit_envelope;
mod commit_gate;
mod consumer_admission;
mod grid_projector;
pub mod grid_mirror;
mod ingress;
mod presentation;
mod source_surface;
mod sync_observer;
mod terminal_reducer;

pub use self::ingress::{HeldInput, Ingress, IngressTap};

pub use self::application_snapshot::{
    ApplicationSnapshot, SourceAttributes, SourceCell, SourceColor, SourceColumnKind, SourceCursor,
    SourceCursorShape, SourceGeometry, SourceHyperlink, SourceLine, SourceModes, SourceNamedColor,
    SourcePalette, SourceParserCapabilities, SourcePosition, SourceRgb, SourceScreen,
    SourceUnderlineStyle, SourceViewport, SOURCE_PALETTE_SLOTS,
};
pub use self::canonical_projection::{
    extract_source_receipt, extract_source_text, source_line_text, source_text_lines,
    CanonicalExtract, CanonicalProjectionSource, SurfaceExtractReceipt, SurfaceOrigin,
};
pub use self::commit_envelope::{
    ApplicationDamage, ApplicationEffect, BarrierBoundary, BoundaryEvidence, BoundaryObservation,
    CommitEnvelope, CommitId, CursorGeneration, EffectAdmissionSummary, EffectDelivery,
    EffectJournal, EffectRecord, ExplicitBoundary, ForcedBoundary, GeometryGeneration,
    HeuristicBoundary, ObservationSupport, PaletteDamage, PaletteGeneration, QuiescentBoundary,
    RecoveryBoundary, ReleaseBoundary, ScreenGeneration, SourceCellDamage, SourceClipboard,
    SourceGeneration, SourceGraphicsPlane, SourceHistoryDamage, EFFECT_PENDING_MAX_BYTES,
};
pub use self::consumer_admission::{
    latest_source_channel, AdmittedGridPresentation, AdmittedProjectionSource,
    LatestPresentationConsumer, LatestPresentationPoll, LatestSourceMetrics, LatestSourcePublisher,
    LatestSourceReceiver, LatestSourceRetention, LatestSourceSubscriber, ProjectionSourcePoll,
    ProjectionSourcePublication, SourceContinuityEvidence,
};
pub use self::presentation::{
    GridPresentation, GridPresentationIdentity, PresentationGeneration, PresentationPolicy,
    PresentationProjector, ProjectedRows,
};
pub use self::source_surface::{
    decode_compact_source_surface_v2, encode_compact_source_surface_v2, SourceSurfaceError,
    SourceSurfaceLine, SourceSurfaceMetadata, SourceSurfaceWindow, WindowRows, WirePaletteOverride,
    WireSourceCell, WireSourceColor, WireSourceColumnKind, WireSourceCursorShape,
    WireSourceHyperlink, WireSourceLine, WireSourceNamedColor, WireSourceRgb, WireSourceSurface,
    WireSourceUnderlineStyle, SOURCE_SURFACE_FORMAT_V1, SOURCE_SURFACE_FORMAT_V2,
};

use self::commit_builder::{CommitBuilder, FrameCapture};
use self::commit_gate::{CommitGate, CommitGateDecision, KeptEvidence};
use self::grid_projector::{
    extract_line as extract_commit_line, get_inverse_cursor as commit_inverse_cursor,
    project_snapshot_line,
};
use self::terminal_reducer::{EffectsEnd, ReducerEffectLedger, ReductionBoundaryEvent, ReductionOutcome, TerminalReducer};

use std::cell::RefCell;
use std::sync::{Arc, Mutex};
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(target_arch = "wasm32")]
use web_time::Instant;

use alacritty_terminal::event::{Event, EventListener, WindowSize};
use alacritty_terminal::grid::Dimensions;
use alacritty_terminal::index::{Column, Line, Point};
use alacritty_terminal::term::ClipboardType;
use alacritty_terminal::vte::ansi::NamedColor;
use alacritty_terminal::vte::ansi::Rgb;
use lru::LruCache;
use serde::Serialize;

use crate::atomic_cell_converter::{
    color_mode, create_truecolor_cache, CellColorPipeline, StripPolicy, XtermCell,
};
use crate::display_timing::DisplayTimingShared;
use crate::theme_cache::{ThemeMode, ThemeTransformCache};

pub const SCROLLBACK_LINES: usize = 10_000;
pub const MIN_SCROLLBACK_LINES: usize = 100;
pub const MIN_COLUMNS: u16 = alacritty_terminal::term::MIN_COLUMNS as u16;
pub const MAX_SCROLLBACK_LINES: usize = 50_000;
const INCOMPLETE_SEQUENCE_TIMEOUT_MS: u64 = 48;
const CONTENT_CODEPOINT_MASK: u32 = 0x1FFFFF;
const CONTENT_IS_COMBINED: u32 = 1 << 21;
const CONTENT_WIDTH_SHIFT: u32 = 22;
const NETWORK_SNAPSHOT_DEFAULT_LINES: usize = 1000;
#[cfg(feature = "terminal-signals")]
const PROGRAM_STATUS_REPLY: &str =
    "\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth\x1b\\";

static NETWORK_SNAPSHOT_MAX_LINES: std::sync::atomic::AtomicUsize =
    std::sync::atomic::AtomicUsize::new(NETWORK_SNAPSHOT_DEFAULT_LINES);

pub fn set_network_snapshot_max_lines(value: usize) {
    let clamped = value.clamp(100, 10_000);
    NETWORK_SNAPSHOT_MAX_LINES.store(clamped, std::sync::atomic::Ordering::Relaxed);
}

pub fn get_network_snapshot_max_lines() -> usize {
    NETWORK_SNAPSHOT_MAX_LINES.load(std::sync::atomic::Ordering::Relaxed)
}

fn is_zero_u8(v: &u8) -> bool {
    *v == 0
}

#[derive(Debug, Clone, Serialize)]
pub struct AtomicNetworkCell {
    pub ch: String,
    pub w: u8,
    pub c: u32,
    pub fg: u32,
    pub bg: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub combined: Option<String>,
    #[serde(default, skip_serializing_if = "is_zero_u8")]
    pub us: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uc: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AtomicNetworkSnapshotEvent {
    pub session_id: String,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub source_commit_id: u64,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub source_generation: u64,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub geometry_generation: u64,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub screen_generation: u64,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub cursor_generation: u64,
    #[serde(serialize_with = "serialize_u64_decimal")]
    pub palette_generation: u64,
    pub ybase: u32,
    pub ydisp: u32,
    pub cursor_x: u16,
    pub cursor_y: u16,
    pub inverse_cursor: Option<(u16, u16)>,
    pub total_lines: u32,
    pub total_cols: u16,
    pub viewport_rows: u16,
    pub at_bottom: bool,
    pub alt_buffer: bool,
    pub cursor_visible: bool,
    pub cursor_abs_y: u32,
    pub line_start: u32,
    pub line_end: u32,
    pub rows: Vec<Vec<AtomicNetworkCell>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_surface: Option<WireSourceSurface>,
    pub truncated: bool,
    pub missing_lines: u32,
    pub scroll_delta: i16,
}

fn serialize_u64_decimal<S>(value: &u64, serializer: S) -> Result<S::Ok, S::Error>
where
    S: serde::Serializer,
{
    serializer.serialize_str(&value.to_string())
}

#[derive(Clone, Default)]
pub struct TerminalEmulatorState {
    pub fg: Option<Rgb>,
    pub bg: Option<Rgb>,
    pub cursor: Option<Rgb>,
    pub report_palette: bool,
    pub ansi: Option<[Rgb; 16]>,
    pub extended_ansi: Option<[Rgb; 240]>,
    pub cell_width: u16,
    pub cell_height: u16,
    pub cols: u16,
    pub rows: u16,
    pub clipboard_store: Option<(ClipboardType, String)>,
    pub title: Option<String>,
    pub bell: bool,
    pub cursor_blinking_changed: bool,
}

impl TerminalEmulatorState {
    fn color(&self, index: usize) -> Option<Rgb> {
        const FG: usize = NamedColor::Foreground as usize;
        const BG: usize = NamedColor::Background as usize;
        const CURSOR: usize = NamedColor::Cursor as usize;
        match index {
            FG => self.fg,
            BG => self.bg,
            CURSOR => self.cursor,
            index if index < 256 && self.report_palette => Some(
                self.ansi.and_then(|ansi| ansi.get(index).copied())
                    .or_else(|| self.extended_ansi.as_ref().and_then(|colors|
                        index.checked_sub(16).and_then(|index| colors.get(index).copied())))
                    .unwrap_or_else(|| xterm_palette_color(index)),
            ),
            _ => None,
        }
    }

    fn scheme(&self) -> Option<String> {
        self.bg.map(|Rgb { r, g, b }| {
            let light = 299 * u32::from(r) + 587 * u32::from(g) + 114 * u32::from(b) > 127_500;
            format!("\x1b[?997;{}n", if light { 2 } else { 1 })
        })
    }
}

const COLOR_QUESTIONS: usize = 1024;
const SCHEME: usize = 997;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ColorQuestion {
    after: u64,
    index: usize,
    start: String,
    end: String,
}

pub struct PtyWriteCapture {
    writes: Arc<Mutex<Vec<String>>>,
    state: Arc<Mutex<TerminalEmulatorState>>,
    effects: Arc<ReducerEffectLedger>,
    questions: Arc<Mutex<Vec<ColorQuestion>>>,
}

impl PtyWriteCapture {
    fn new(
        writes: Arc<Mutex<Vec<String>>>,
        state: Arc<Mutex<TerminalEmulatorState>>,
        effects: Arc<ReducerEffectLedger>,
        questions: Arc<Mutex<Vec<ColorQuestion>>>,
    ) -> Self {
        Self {
            writes,
            state,
            effects,
            questions,
        }
    }

    fn capture_pty_write(&self, data: String) {
        let _ = self.effects.record(
            EffectDelivery::ImmediateAnswerback,
            ApplicationEffect::PtyWrite {
                data: Arc::from(data.as_str()),
            },
        );
        if let Ok(mut writes) = self.writes.lock() {
            writes.push(data);
        }
    }

    fn ask(&self, index: usize, start: &str, end: &str) {
        if let Ok(mut questions) = self.questions.lock() {
            if questions.len() == COLOR_QUESTIONS {
                questions.remove(0);
            }
            questions.push(ColorQuestion {
                after: self.effects.last_sequence(),
                index,
                start: start.to_owned(),
                end: end.to_owned(),
            });
        }
    }
}

impl EventListener for PtyWriteCapture {
    fn send_event(&self, event: Event) {
        match event {
            Event::PtyWrite(data) => {
                self.capture_pty_write(data);
            }
            Event::ColorRequest(index, formatter) => {
                let color = self.state.lock().ok().and_then(|state| state.color(index));
                if let Some(rgb) = color {
                    let response = formatter(rgb);
                    self.capture_pty_write(response);
                } else if let Some((start, end)) = formatter(Rgb::default()).split_once("0000/0000/0000") {
                    self.ask(index, start, end);
                }
            }
            Event::SchemeRequest => {
                let scheme = self.state.lock().ok().and_then(|state| state.scheme());
                match scheme {
                    Some(report) => self.capture_pty_write(report),
                    None => self.ask(SCHEME, "", ""),
                }
            }
            Event::TextAreaSizeRequest(formatter) => {
                if let Ok(s) = self.state.lock() {
                    let ws = WindowSize {
                        num_lines: s.rows,
                        num_cols: s.cols,
                        cell_width: s.cell_width,
                        cell_height: s.cell_height,
                    };
                    let response = formatter(ws);
                    drop(s);
                    self.capture_pty_write(response);
                }
            }
            Event::ClipboardStore(ty, data) => {
                let accepted = self.effects.record(
                    EffectDelivery::SecurityMediated,
                    ApplicationEffect::ClipboardStore {
                        clipboard: match ty {
                            ClipboardType::Clipboard => SourceClipboard::Clipboard,
                            ClipboardType::Selection => SourceClipboard::Selection,
                        },
                        data: Arc::from(data.as_str()),
                    },
                );
                if accepted {
                    if let Ok(mut s) = self.state.lock() {
                        s.clipboard_store = Some((ty, data));
                    }
                }
            }
            Event::ClipboardLoad(ty, formatter) => {
                if let Ok(s) = self.state.lock() {
                    let _ = ty;
                    let response = formatter("");
                    drop(s);
                    self.capture_pty_write(response);
                }
            }
            Event::Title(title) => {
                let accepted = self.effects.record(
                    EffectDelivery::OrderedHost,
                    ApplicationEffect::TitleChanged {
                        title: Some(Arc::from(title.as_str())),
                    },
                );
                if accepted {
                    if let Ok(mut s) = self.state.lock() {
                        s.title = Some(title);
                    }
                }
            }
            Event::ResetTitle => {
                let accepted = self.effects.record(
                    EffectDelivery::OrderedHost,
                    ApplicationEffect::TitleChanged { title: None },
                );
                if accepted {
                    if let Ok(mut s) = self.state.lock() {
                        s.title = Some(String::new());
                    }
                }
            }
            Event::Bell => {
                let accepted = self
                    .effects
                    .record(EffectDelivery::OrderedHost, ApplicationEffect::Bell);
                if accepted {
                    if let Ok(mut s) = self.state.lock() {
                        s.bell = true;
                    }
                }
            }
            Event::CursorBlinkingChange => {
                let accepted = self.effects.record(
                    EffectDelivery::CommitVisual,
                    ApplicationEffect::CursorStyleChanged,
                );
                if accepted {
                    if let Ok(mut s) = self.state.lock() {
                        s.cursor_blinking_changed = true;
                    }
                }
            }
            #[cfg(feature = "terminal-signals")]
            Event::PromptStart => {
                self.effects
                    .record(EffectDelivery::OrderedHost, ApplicationEffect::PromptStart);
            }
            #[cfg(feature = "terminal-signals")]
            Event::Notification(title, body) => {
                self.effects.record(
                    EffectDelivery::OrderedHost,
                    ApplicationEffect::Notification {
                        title: title.as_deref().map(Arc::from),
                        body: Arc::from(body.as_str()),
                    },
                );
            }
            #[cfg(feature = "terminal-signals")]
            Event::ProgramStatus(report) if report == "?" => {
                self.capture_pty_write(PROGRAM_STATUS_REPLY.to_owned());
            }
            #[cfg(feature = "terminal-signals")]
            Event::ProgramStatus(report) => {
                self.effects.record(
                    EffectDelivery::OrderedHost,
                    ApplicationEffect::ProgramStatus {
                        report: Arc::from(report.as_str()),
                    },
                );
            }
            #[cfg(feature = "terminal-signals")]
            Event::ProgramResume(report) => {
                self.effects.record(
                    EffectDelivery::OrderedHost,
                    ApplicationEffect::ProgramResume {
                        report: Arc::from(report.as_str()),
                    },
                );
            }
            _ => {}
        }
    }
}

fn keyboard_flags(modes: u32) -> u8 {
    ((modes >> 18) & 0x1f) as u8 | ((modes >> 16) & 0x80) as u8
}

fn xterm_palette_color(index: usize) -> Rgb {
    const ANSI: [(u8, u8, u8); 16] = [
        (0, 0, 0), (205, 0, 0), (0, 205, 0), (205, 205, 0),
        (0, 0, 238), (205, 0, 205), (0, 205, 205), (229, 229, 229),
        (127, 127, 127), (255, 0, 0), (0, 255, 0), (255, 255, 0),
        (92, 92, 255), (255, 0, 255), (0, 255, 255), (255, 255, 255),
    ];
    const LEVELS: [u8; 6] = [0, 95, 135, 175, 215, 255];
    let (r, g, b) = match index {
        0..=15 => ANSI[index],
        16..=231 => {
            let cube = index - 16;
            (LEVELS[cube / 36], LEVELS[(cube / 6) % 6], LEVELS[cube % 6])
        }
        _ => {
            let level = (8 + (index.min(255) - 232) * 10) as u8;
            (level, level, level)
        }
    };
    Rgb { r, g, b }
}

struct TermSize {
    columns: usize,
    screen_lines: usize,
    scrollback: usize,
}

impl TermSize {
    fn new(columns: usize, screen_lines: usize, scrollback: usize) -> Self {
        Self {
            columns,
            screen_lines,
            scrollback,
        }
    }
}

impl Dimensions for TermSize {
    fn total_lines(&self) -> usize {
        self.scrollback + self.screen_lines
    }
    fn screen_lines(&self) -> usize {
        self.screen_lines
    }
    fn columns(&self) -> usize {
        self.columns
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CommittedInputScreen {
    pub commit_id: u64,
    pub source_generation: u64,
    pub settled: bool,
    pub text: String,
    pub title: Option<String>,
    pub cursor_row: Option<usize>,
    pub cursor_column: usize,
    pub cursor_dim: bool,
    pub cursor_italic: bool,
    pub source: Option<Arc<ApplicationSnapshot>>,
    pub partial: bool,
}

const BOUNDED_REPLAY_FLOOR: usize = 256 * 1024 - 4096;
const REPLAY_CLEARS: [&[u8]; 6] = [
    b"\x1b[2J", b"\x1bc", b"\x1b[H\x1b[J", b"\x1b[H\x1b[0J", b"\x1b[1;1H\x1b[J", b"\x1b[1;1H\x1b[0J",
];
const REPLAY_CLEAR_REACH: usize = 12;

struct BoundedReplay {
    bytes: usize,
    cleared: bool,
    carry: Vec<u8>,
}

impl BoundedReplay {
    fn new() -> Self {
        Self { bytes: 0, cleared: false, carry: Vec::with_capacity(REPLAY_CLEAR_REACH) }
    }

    fn truncated(&self) -> bool {
        self.bytes >= BOUNDED_REPLAY_FLOOR && !self.cleared
    }

    fn observe(&mut self, data: &[u8]) {
        if self.cleared || data.is_empty() { return; }
        let found = |hay: &[u8]| REPLAY_CLEARS.iter().any(|clear| hay.windows(clear.len()).any(|window| window == *clear));
        let mut edge = self.carry.clone();
        edge.extend_from_slice(&data[..data.len().min(REPLAY_CLEAR_REACH)]);
        self.cleared = found(data) || found(&edge);
        let keep = data.len().min(REPLAY_CLEAR_REACH);
        let carried = self.carry.len().min(REPLAY_CLEAR_REACH - keep);
        let start = self.carry.len() - carried;
        self.carry.drain(..start);
        self.carry.extend_from_slice(&data[data.len() - keep..]);
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StateSeed {
    pub bytes: Vec<u8>,
    pub cols: u16,
    pub rows: u16,
    pub scrollback_lines: usize,
    pub history_evicted_total: Option<u64>,
    pub kitty_keyboard: bool,
    pub preceding_char: Option<char>,
    pub approximations: Vec<String>,
}

pub struct PreparedStateSeed {
    reducer: TerminalReducer,
    seed: StateSeed,
}

pub struct AtomicState {
    reducer: TerminalReducer,

    network_truecolor_lru: RefCell<LruCache<u32, u32>>,

    cols: u16,
    rows: u16,
    epoch: u64,

    display_timing: DisplayTimingShared,

    commit_gate: CommitGate,

    commit_builder: CommitBuilder,

    commits: bool,

    follower: bool,

    ingress_tap: Option<IngressTap>,
    projection_demand: Option<Box<dyn Fn() -> bool + Send>>,

    kept_frame: Option<KeptFrame>,
    read_restart: Option<bool>,
    replay_approximations: Vec<String>,
    bounded_replay: Option<BoundedReplay>,
    replay_seeded: bool,
}

struct KeptFrame {
    capture: FrameCapture,
    evidence: KeptEvidence,
    effects_end: EffectsEnd,
}

impl AtomicState {
    pub fn new(cols: u16, rows: u16, display_timing: DisplayTimingShared) -> Self {
        let cols = cols.max(MIN_COLUMNS);
        Self::reduced_by(TerminalReducer::new(cols, rows, false), cols, rows, display_timing)
    }

    pub fn with_short_rows(cols: u16, rows: u16, display_timing: DisplayTimingShared) -> Self {
        let cols = cols.max(MIN_COLUMNS);
        Self::reduced_by(TerminalReducer::new(cols, rows, true), cols, rows, display_timing)
    }

    fn reduced_by(reducer: TerminalReducer, cols: u16, rows: u16, display_timing: DisplayTimingShared) -> Self {
        reducer.sync_dimensions(cols, rows);
        let commit_builder = CommitBuilder::new(&reducer.term);
        Self {
            reducer,
            network_truecolor_lru: create_truecolor_cache(),
            cols,
            rows,
            epoch: 0,
            display_timing,
            commit_gate: CommitGate::default(),
            commit_builder,
            commits: true,
            follower: false,
            ingress_tap: None,
            projection_demand: None,
            kept_frame: None,
            read_restart: None,
            replay_approximations: Vec::new(),
            bounded_replay: None,
            replay_seeded: false,
        }
    }

    pub fn follower(cols: u16, rows: u16, display_timing: DisplayTimingShared,
        scrollback_lines: usize, kitty_keyboard: bool) -> Self {
        let mut state = Self::new(cols, rows, display_timing);
        state.follower = true;
        state.set_scrollback_lines(scrollback_lines);
        if kitty_keyboard {
            state.set_kitty_keyboard(true);
        }
        state
    }

    pub const fn is_follower(&self) -> bool {
        self.follower
    }

    pub fn stop_commits(&mut self) {
        self.commits = false;
        self.kept_frame = None;
    }

    pub fn set_ingress_tap(&mut self, tap: Option<IngressTap>) {
        self.ingress_tap = tap;
    }

    pub fn set_projection_demand(&mut self, demand: impl Fn() -> bool + Send + 'static) {
        self.projection_demand = Some(Box::new(demand));
    }

    pub fn can_defer_projection(&self) -> bool {
        self.projection_demand.as_ref().is_some_and(|needed| !needed())
            && self.ingress_tap.is_none()
            && self.kept_frame.is_none()
            && matches!(self.pending_release(), Some(ReleaseBoundary::Quiescent(_)))
            && !self.reducer.has_commit_effects()
    }

    fn record(&mut self, ingress: impl FnOnce() -> Ingress) {
        if let Some(tap) = self.ingress_tap.as_mut() {
            tap(ingress());
        }
    }

    #[cfg(feature = "exact-cut")]
    pub fn holds_no_input(&self) -> bool {
        self.read_restart != Some(false) && self.reducer.holds_no_input()
    }

    #[cfg(feature = "exact-cut")]
    pub fn preceding_char(&self) -> Option<char> {
        self.reducer.preceding_char()
    }

    pub fn kitty_keyboard(&self) -> bool {
        self.reducer.kitty_keyboard()
    }

    pub fn parser_panics(&self) -> u32 {
        self.reducer.panic_count()
    }

    pub fn term(&self) -> &alacritty_terminal::Term<PtyWriteCapture> {
        &self.reducer.term
    }

    pub fn follow_seed(&mut self, seed: &[u8], preceding: Option<char>) {
        self.fold_kept_frame();
        let old = !seed.starts_with(b"\x1b[?2027h");
        if old {
            self.feed_untapped(b"\x1b[?2027l");
        }
        self.feed_untapped(seed);
        if let Some(outcome) = self.reducer.release_carry() {
            self.observe_reduction(&outcome);
        }
        if old {
            self.feed_untapped(b"\x1b[?2027h");
        }
        let _ = self.take_pty_writes();
        self.reducer.restart_processor(preceding);
    }

    pub fn restore_state_seed(&mut self, seed: StateSeed) -> Result<Vec<String>, String> {
        let prepared = self.prepare_state_seed(seed)?;
        Ok(self.apply_state_seed(prepared))
    }

    pub fn prepare_state_seed(&self, seed: StateSeed) -> Result<PreparedStateSeed, String> {
        if seed.cols < MIN_COLUMNS || seed.rows == 0 {
            return Err("terminal_state_seed_invalid".into());
        }
        let mut next = Self::reduced_by(self.reducer.fresh_read(seed.cols, seed.rows), seed.cols, seed.rows, self.display_timing.clone());
        next.set_scrollback_lines(seed.scrollback_lines);
        next.set_kitty_keyboard(seed.kitty_keyboard);
        next.follow_seed(&seed.bytes, seed.preceding_char);
        let _ = next.take_immediate_effects();
        let _ = next.take_clipboard_store();
        let _ = next.take_bell();
        next.reducer.drop_prompt_starts();
        if next.parser_panics() != self.parser_panics() || next.reducer.has_unapplied_input() {
            return Err("terminal_state_seed_not_applied".into());
        }
        next.reducer.term.settle_rows();
        Ok(PreparedStateSeed { reducer: next.reducer, seed })
    }

    pub fn apply_state_seed(&mut self, prepared: PreparedStateSeed) -> Vec<String> {
        let PreparedStateSeed { mut reducer, seed } = prepared;
        self.fold_kept_frame();
        reducer.term.set_history_evicted_total(seed.history_evicted_total
            .unwrap_or_else(|| self.reducer.term.history_evicted_total()));
        self.reducer = reducer;
        self.commit_builder.source_replaced = true;
        self.cols = seed.cols;
        self.rows = seed.rows;
        self.commit_gate = CommitGate::default();
        self.commit_gate.observe_resize();
        self.kept_frame = None;
        self.read_restart = None;
        self.replay_approximations = seed.approximations.clone();
        self.bounded_replay = None;
        self.replay_seeded = true;
        self.sync_emulator_dimensions();
        self.record(|| Ingress::StateSeed(Arc::new(seed)));
        self.replay_approximations.clone()
    }

    pub fn replay_approximations(&self) -> &[String] {
        &self.replay_approximations
    }

    pub fn resize_state_seed(&mut self, cols: u16, rows: u16, scrollback_lines: usize) -> Result<(), String> {
        if cols < MIN_COLUMNS || rows == 0 {
            return Err("terminal_state_resize_invalid".into());
        }
        self.set_scrollback_lines(scrollback_lines);
        self.resize(cols, rows, self.epoch, false);
        Ok(())
    }

    pub fn apply_ingress(&mut self, ingress: &Ingress) {
        match ingress {
            Ingress::Data(bytes) => self.feed(bytes),
            Ingress::ReadReplay(bytes) => { self.restart_read_from_replay(bytes); },
            Ingress::StateSeed(seed) => { let _ = self.restore_state_seed(seed.as_ref().clone()); },
            Ingress::Resize { cols, rows } => {
                let epoch = self.epoch;
                self.resize(*cols, *rows, epoch, false);
            }
            Ingress::Release(held) => self.release_held(*held),
            Ingress::Scrollback(lines) => {
                self.set_scrollback_lines(*lines);
            }
            Ingress::ClearHistory => self.clear_history(),
            Ingress::KittyKeyboard(enabled) => self.set_kitty_keyboard(*enabled),
        }
    }

    pub fn release_held(&mut self, held: HeldInput) {
        match held {
            HeldInput::Sync => {
                if let Some(outcome) = self.reducer.release_sync() {
                    self.observe_reduction(&outcome);
                    self.record(|| Ingress::Release(HeldInput::Sync));
                    self.settle_kept_frame();
                }
            }
            HeldInput::Carry => {
                if let Some(outcome) = self.reducer.release_carry() {
                    self.observe_reduction(&outcome);
                    self.record(|| Ingress::Release(HeldInput::Carry));
                    self.settle_kept_frame();
                }
            }
            HeldInput::Flow => self.reset_flow_state(),
        }
    }

    pub fn feed(&mut self, data: &[u8]) {
        if let Some(replay) = self.bounded_replay.as_mut().filter(|replay| replay.truncated()) {
            replay.observe(data);
        }
        self.record(|| Ingress::Data(Arc::from(data)));
        self.feed_untapped(data);
    }

    pub fn feed_replay(&mut self, data: &[u8]) {
        if !self.replay_seeded {
            let replay = self.bounded_replay.get_or_insert_with(BoundedReplay::new);
            replay.observe(data);
            replay.bytes = replay.bytes.saturating_add(data.len());
        }
        self.record(|| Ingress::Data(Arc::from(data)));
        self.feed_untapped(data);
    }

    pub fn restart_read_from_replay(&mut self, first_bytes: &[u8]) -> bool {
        if first_bytes.is_empty() { return false; }
        self.record(|| Ingress::ReadReplay(Arc::from(first_bytes)));
        let evicted = self.reducer.term.history_evicted_total();
        self.reducer = self.reducer.fresh_read(self.cols, self.rows);
        self.reducer.term.set_history_evicted_total(evicted);
        self.commit_builder.source_replaced = true;
        self.commit_gate = CommitGate::default();
        self.kept_frame = None;
        self.read_restart = Some(false);
        self.replay_seeded = false;
        let mut replay = BoundedReplay::new();
        replay.observe(first_bytes);
        replay.bytes = first_bytes.len();
        self.bounded_replay = Some(replay);
        self.feed_untapped(first_bytes);
        true
    }

    fn replay_partial(&self) -> bool {
        self.bounded_replay.as_ref().is_some_and(BoundedReplay::truncated)
    }

    fn observe_reduction(&mut self, outcome: &ReductionOutcome) {
        if let Some(parsed) = self.read_restart.as_mut() {
            *parsed |= outcome.processed_data.as_ref().is_some_and(|bytes| !bytes.is_empty());
        }
        self.commit_gate.observe_reduction(outcome, &self.display_timing);
    }

    fn finish_read_restart(&mut self) -> bool {
        match self.read_restart {
            None => true,
            Some(true) if !self.reducer.has_unapplied_input() => {
                self.fold_kept_frame();
                self.commit_gate.observe_read_restart();
                self.read_restart = None;
                true
            },
            _ => false,
        }
    }

    fn feed_untapped(&mut self, data: &[u8]) {
        let frame = if self.commits { self.reducer.frame_before_open_update(data) } else { None };
        let unpublished = self.commit_gate.has_pending_data();
        let outcome = self.reducer.feed(data);
        self.observe_reduction(&outcome);
        if self.reducer.has_commit_effects() {
            self.commit_gate.mark_pending();
        }
        let raw_only = outcome.boundary_events.iter().any(|event| matches!(event,
            ReductionBoundaryEvent::LegacyDcsBegin
                | ReductionBoundaryEvent::LegacyDcsEnd
                | ReductionBoundaryEvent::HardReset));
        if let Some(frame) = frame.filter(|frame| !raw_only && (frame.ended || frame.led || unpublished)) {
            self.keep_frame(frame.ended);
        }
        self.settle_kept_frame();
    }

    fn keep_frame(&mut self, ended: bool) {
        if !self.reducer.vte_sync_active()
            || !matches!(self.commit_gate.decision(false), CommitGateDecision::Publish(_))
        {
            return;
        }
        let mut evidence = self.commit_gate.take_evidence();
        if ended {
            evidence.released_by(ReleaseBoundary::Explicit(ExplicitBoundary::Csi2026End));
        }
        let effects_end = self.reducer.effects_end();
        let capture = self.commit_builder.capture(&self.reducer.term);
        let evidence = match self.kept_frame.take() {
            Some(older) => older.evidence.followed_by(evidence),
            None => evidence,
        };
        self.kept_frame = Some(KeptFrame { capture, evidence, effects_end });
    }

    fn settle_kept_frame(&mut self) {
        if !self.reducer.vte_sync_active() {
            self.fold_kept_frame();
        }
    }

    fn fold_kept_frame(&mut self) {
        if let Some(kept) = self.kept_frame.take() {
            self.commit_gate.restore_evidence(kept.evidence);
        }
    }

    pub fn tick(&mut self) {
        let now = Instant::now();

        if !self.follower {
            if let Some(outcome) = self.reducer.stop_expired_vte_sync(now) {
                self.observe_reduction(&outcome);
                self.record(|| Ingress::Release(HeldInput::Sync));
                self.settle_kept_frame();
            }

            if let Some(outcome) = self.reducer.tick_incomplete(now) {
                self.observe_reduction(&outcome);
                self.record(|| Ingress::Release(HeldInput::Carry));
                self.settle_kept_frame();
            }
        }

        self.commit_gate.tick(now);
    }

    pub fn next_deadline(&self) -> Option<Instant> {
        let parser = if self.follower { None } else { self.reducer.next_deadline() };
        [
            parser,
            self.commit_gate.next_deadline(),
        ]
        .into_iter()
        .flatten()
        .min()
    }

    pub fn pending_release(&self) -> Option<ReleaseBoundary> {
        if let Some(parsed) = self.read_restart {
            return (parsed && !self.reducer.has_unapplied_input())
                .then_some(ReleaseBoundary::Barrier(BarrierBoundary::HardReset));
        }
        if self.reducer.vte_sync_active() {
            return self.kept_frame.as_ref().map(|kept| kept.evidence.release());
        }
        self.commit_gate
            .pending_release(self.kept_frame.as_ref().map(|kept| &kept.evidence))
    }

    pub fn pull_commit(&mut self) -> Option<Arc<CommitEnvelope>> {
        if !self.finish_read_restart() { return None; }
        if self.reducer.vte_sync_active() {
            return self.publish_kept_frame();
        }
        self.fold_kept_frame();
        let CommitGateDecision::Publish(boundary) = self.commit_gate.decision(false) else {
            return None;
        };
        let effects = self.reducer.take_commit_effects();
        let commit = if self.commits {
            self.commit_builder.build_commit(&self.reducer.term, boundary, effects)
        } else {
            None
        };
        self.commit_gate.mark_published();
        commit
    }

    fn publish_kept_frame(&mut self) -> Option<Arc<CommitEnvelope>> {
        let kept = self.kept_frame.take()?;
        if !self.commit_builder.read_against_latest(&kept.capture) {
            self.commit_gate.restore_evidence(kept.evidence);
            return None;
        }
        let boundary = kept.evidence.boundary();
        let effects = self.reducer.take_commit_effects_until(kept.effects_end);
        let commit = self.commit_builder.build_from(kept.capture, boundary, effects);
        if commit.is_none() {
            self.commit_gate.restore_evidence(kept.evidence);
        }
        commit
    }

    pub fn pull_final_commit(&mut self) -> Option<Arc<CommitEnvelope>> {
        if self.read_restart == Some(false) { return None; }
        if self.follower {
            return self.pull_commit();
        }
        let _ = self.reducer.reset_flow_state();
        self.record(|| Ingress::Release(HeldInput::Flow));
        self.fold_kept_frame();
        self.finish_read_restart();
        self.commit_gate.force_shutdown();
        let CommitGateDecision::Publish(boundary) = self.commit_gate.decision(false) else {
            return None;
        };
        let effects = self.reducer.take_commit_effects();
        let commit = if self.commits {
            self.commit_builder.build_commit(&self.reducer.term, boundary, effects)
        } else {
            None
        };
        self.commit_gate.mark_published();
        commit
    }

    pub fn latest_application_snapshot(&self) -> Arc<ApplicationSnapshot> {
        self.commit_builder.latest_snapshot()
    }

    #[cfg(feature = "exact-cut")]
    pub fn settled_viewport(&self, position: u64) -> Option<CanonicalProjectionSource> {
        if !self.holds_no_input() || !self.live_is_committed() {
            return None;
        }
        let snapshot = application_snapshot::capture_viewport(&self.reducer.term);
        let mut source = CanonicalProjectionSource::bootstrap(Arc::new(snapshot));
        source.commit_id = CommitId(position);
        source.source_generation = SourceGeneration(position);
        Some(source)
    }

    pub fn latest_commit_envelope(&self) -> Option<Arc<CommitEnvelope>> {
        self.commit_builder.latest_commit()
    }

    pub fn latest_projection_source(&self) -> CanonicalProjectionSource {
        self.commit_builder
            .latest_commit()
            .as_deref()
            .map(CanonicalProjectionSource::from_commit)
            .unwrap_or_else(|| {
                CanonicalProjectionSource::bootstrap(self.commit_builder.latest_snapshot())
            })
    }

    pub fn committed_input_screen(&self) -> CommittedInputScreen {
        let source = self.latest_projection_source();
        let snapshot = &source.snapshot;
        let extract = extract_source_text(&source, &ExtractScope::Range { start_line: 0, end_line: i32::MAX });
        let cursor_row = snapshot.cursor.visible.then(|| usize::try_from(snapshot.cursor.position.row).ok()).flatten();
        let cursor_cell = cursor_row.and_then(|row| (snapshot.viewport.history_size as usize).checked_add(row))
            .filter(|row| *row < snapshot.lines.len())
            .and_then(|row| snapshot.lines.cells(row).into_iter().nth(snapshot.cursor.position.column as usize));
        let cursor_dim = cursor_cell.as_ref().is_some_and(|cell| cell.attributes.dim);
        let cursor_italic = cursor_cell.as_ref().is_some_and(|cell| cell.attributes.italic);
        let partial = self.replay_partial();
        CommittedInputScreen {
            commit_id: source.commit_id.get(), source_generation: source.source_generation.get(),
            settled: source.commit_id != CommitId::ZERO && self.read_restart.is_none() && self.replay_approximations.is_empty() && !self.reducer.has_unapplied_input()
                && matches!(self.commit_gate.decision(self.reducer.vte_sync_active()), CommitGateDecision::Idle),
            text: extract.content.unwrap_or_default(),
            title: self.title(),
            cursor_row,
            cursor_column: snapshot.cursor.position.column as usize,
            cursor_dim,
            cursor_italic,
            source: Some(Arc::clone(snapshot)),
            partial,
        }
    }

    pub fn live_is_committed(&self) -> bool {
        self.read_restart.is_none() && !self.commit_gate.has_pending_data() && !self.reducer.has_unapplied_input()
    }

    pub fn latest_commit_id(&self) -> CommitId {
        self.commit_builder.latest_commit_id()
    }

    pub fn extract_committed(&self, scope: &ExtractScope) -> CanonicalExtract {
        extract_source_text(&self.latest_projection_source(), scope)
    }

    pub fn extract_committed_receipt(&self, scope: &ExtractScope) -> SurfaceExtractReceipt {
        extract_source_receipt(&self.latest_projection_source(), scope)
    }

    pub fn scroll_display(&mut self, delta: i32) {
        use alacritty_terminal::grid::Scroll;
        self.fold_kept_frame();
        self.reducer.term.scroll_display(Scroll::Delta(delta));
        self.commit_gate.mark_pending();
    }

    pub fn reset_flow_state(&mut self) {
        let _released_sync = self.reducer.reset_flow_state();
        self.fold_kept_frame();
        self.commit_gate.reset();
        self.commit_gate.mark_pending();
        self.record(|| Ingress::Release(HeldInput::Flow));
    }

    pub fn resize(&mut self, cols: u16, rows: u16, epoch: u64, clear_scrollback: bool) -> bool {
        if cols == 0 || rows == 0 {
            return false;
        }
        let cols = cols.max(MIN_COLUMNS);

        if epoch < self.epoch {
            return false;
        }

        let prev_cols = self.cols;
        let prev_rows = self.rows;
        #[cfg(not(target_os = "windows"))]
        let _ = clear_scrollback;
        if prev_cols != cols || prev_rows != rows {
            self.bounded_replay = None;
        }
        self.cols = cols;
        self.rows = rows;
        self.epoch = epoch;

        self.fold_kept_frame();

        let dimensions = TermSize::new(cols as usize, rows as usize, self.reducer.scrollback());
        self.reducer.term.resize(dimensions);

        #[cfg(target_os = "windows")]
        {
            let clear_history = clear_scrollback && (prev_cols != cols || prev_rows != rows);
            if clear_history {
                if cfg!(debug_assertions) {
                    eprintln!(
                        "[WIN-RESIZE] atomic-state clear-history epoch={} size={}x{}=>{}x{} clear_scrollback={}",
                        epoch, prev_cols, prev_rows, cols, rows, clear_scrollback
                    );
                }
                self.reducer.term.grid_mut().clear_history();
            }
        }

        self.commit_gate.observe_resize();

        self.sync_emulator_dimensions();
        self.record(|| Ingress::Resize { cols, rows });
        #[cfg(target_os = "windows")]
        if clear_scrollback && (prev_cols != cols || prev_rows != rows) {
            self.record(|| Ingress::ClearHistory);
        }
        true
    }

    pub fn clear_history(&mut self) {
        self.fold_kept_frame();
        self.reducer.term.grid_mut().clear_history();
        self.commit_gate.observe_resize();
        self.record(|| Ingress::ClearHistory);
    }

    pub fn set_scrollback_lines(&mut self, lines: usize) -> usize {
        let lines = lines.clamp(MIN_SCROLLBACK_LINES, MAX_SCROLLBACK_LINES);
        if self.reducer.set_scrollback(lines) {
            self.fold_kept_frame();
            self.commit_gate.observe_resize();
            self.record(|| Ingress::Scrollback(lines));
        }
        lines
    }

    pub fn scrollback_lines(&self) -> usize {
        self.reducer.scrollback()
    }

    #[allow(dead_code)]
    pub fn set_kitty_keyboard(&mut self, enabled: bool) {
        let changed = self.reducer.kitty_keyboard() != enabled;
        self.reducer.set_kitty_keyboard(enabled);
        if changed {
            self.fold_kept_frame();
            self.commit_gate.mark_pending();
            self.record(|| Ingress::KittyKeyboard(enabled));
        }
    }

    pub fn set_epoch(&mut self, epoch: u64) {
        self.epoch = epoch;
    }

    pub const fn epoch(&self) -> u64 {
        self.epoch
    }

    pub const fn geometry(&self) -> (u16, u16) {
        (self.cols, self.rows)
    }

    pub fn cursor_style_decscusr(&self) -> Option<u8> {
        use alacritty_terminal::vte::ansi::CursorShape;
        let style = self.reducer.term.cursor_style();
        let base = match style.shape {
            CursorShape::Block => 2,
            CursorShape::Underline => 4,
            CursorShape::Beam => 6,
            CursorShape::HollowBlock => 2,
            CursorShape::Hidden => return None,
        };
        Some(if style.blinking { base - 1 } else { base })
    }

    pub fn set_reported_colors(
        &mut self,
        fg: Option<(u8, u8, u8)>,
        bg: Option<(u8, u8, u8)>,
        cursor: Option<(u8, u8, u8)>,
    ) {
        self.reducer.set_reported_colors(
            fg.map(|(r, g, b)| Rgb { r, g, b }),
            bg.map(|(r, g, b)| Rgb { r, g, b }),
            cursor.map(|(r, g, b)| Rgb { r, g, b }),
        );
    }

    pub fn set_reported_palette(&self, enabled: bool) {
        self.reducer.set_reported_palette(enabled);
    }

    pub fn set_reported_ansi(&self, ansi: [(u8, u8, u8); 16]) {
        self.reducer.set_reported_ansi(ansi.map(|(r, g, b)| Rgb { r, g, b }));
    }

    pub fn set_reported_extended_ansi(&self, colors: Option<[(u8, u8, u8); 240]>) {
        self.reducer.set_reported_extended_ansi(colors.map(|colors|
            colors.map(|(r, g, b)| Rgb { r, g, b })));
    }

    pub fn set_reported_theme(&mut self, cache: &ThemeTransformCache) {
        let (bg_hex, fg_hex) = if cache.mode == ThemeMode::Dark {
            (cache.core_dark_hex, cache.core_light_hex)
        } else {
            (cache.core_light_hex, cache.core_dark_hex)
        };
        let rgb = |hex: u32| Rgb { r: (hex >> 16) as u8, g: (hex >> 8) as u8, b: hex as u8 };
        self.reducer.set_reported_colors(
            Some(rgb(fg_hex)),
            Some(rgb(bg_hex)),
            Some(rgb(cache.cursor_hex.unwrap_or(fg_hex))),
        );
        if cache.ansi_16_hex != [0; 16] {
            self.reducer.set_reported_ansi(cache.ansi_16_hex.map(rgb));
            self.reducer.set_reported_extended_ansi(Some(cache.extended_256_hex.map(rgb)));
            self.reducer.set_reported_palette(true);
        }
    }

    pub fn take_pty_writes(&self) -> Vec<String> {
        self.reducer.take_pty_writes()
    }

    pub fn take_immediate_effects(&self) -> Vec<EffectRecord> {
        self.reducer.take_immediate_effects()
    }

    pub fn drop_notifications(&self) {
        self.reducer.drop_notifications();
    }

    pub fn take_title(&self) -> Option<String> {
        self.reducer.take_title()
    }

    pub fn title(&self) -> Option<String> {
        self.reducer.title()
    }

    pub fn take_clipboard_store(&self) -> Option<(ClipboardType, String)> {
        self.reducer.take_clipboard_store()
    }

    pub fn take_bell(&self) -> bool {
        self.reducer.take_bell()
    }

    pub fn take_cursor_blinking_changed(&self) -> bool {
        self.reducer.take_cursor_blinking_changed()
    }

    pub fn cursor_style(&self) -> u8 {
        self.reducer.cursor_style()
    }

    pub fn set_cell_size(&self, cell_width: u16, cell_height: u16) {
        self.reducer.set_cell_size(cell_width, cell_height);
    }

    fn sync_emulator_dimensions(&self) {
        self.reducer.sync_dimensions(self.cols, self.rows);
    }

    fn network_cell_from_xterm(cell: &XtermCell) -> AtomicNetworkCell {
        let raw_width = ((cell.content >> CONTENT_WIDTH_SHIFT) & 0x3) as u8;
        let width = match raw_width {
            2 => 2,
            0 => 0,
            _ => 1,
        };

        let combined = if width == 0 {
            None
        } else {
            cell.combined.clone().filter(|value| !value.is_empty())
        };

        let ch = if width == 0 {
            String::new()
        } else if let Some(value) = combined.as_ref() {
            value.clone()
        } else {
            let codepoint = cell.content & CONTENT_CODEPOINT_MASK;
            if codepoint == 0 {
                String::new()
            } else {
                char::from_u32(codepoint)
                    .map(|c| c.to_string())
                    .unwrap_or_default()
            }
        };

        AtomicNetworkCell {
            ch,
            w: width,
            c: cell.content,
            fg: cell.fg,
            bg: cell.bg,
            combined,
            us: cell.underline_style,
            uc: cell.underline_color,
        }
    }

    #[allow(dead_code)]
    fn network_row_to_text(row: &[AtomicNetworkCell]) -> String {
        let mut out = String::new();
        for cell in row {
            if cell.w == 0 {
                continue;
            }
            out.push_str(&cell.ch);
        }
        while out
            .chars()
            .last()
            .map(|c| c.is_whitespace())
            .unwrap_or(false)
        {
            out.pop();
        }
        out
    }

    fn trim_trailing_network_empty_cells(cells: &mut Vec<XtermCell>) {
        let empty = XtermCell::empty();
        while let Some(last) = cells.last() {
            let is_plain_empty = last.content == empty.content
                && last.fg == empty.fg
                && last.bg == empty.bg
                && last.combined.is_none()
                && last.underline_style == 0
                && last.underline_color.is_none();
            if !is_plain_empty {
                break;
            }
            cells.pop();
        }
    }

    pub fn build_network_snapshot_from_source(
        &self,
        session_id: &str,
        source: &CanonicalProjectionSource,
    ) -> AtomicNetworkSnapshotEvent {
        Self::build_network_snapshot(session_id, source, &self.network_truecolor_lru)
    }

    pub fn build_network_snapshot(
        session_id: &str,
        source: &CanonicalProjectionSource,
        truecolor_lru: &RefCell<LruCache<u32, u32>>,
    ) -> AtomicNetworkSnapshotEvent {
        let snapshot = source.snapshot.as_ref();
        let viewport_rows = snapshot.geometry.viewport_rows;
        let total_cols = snapshot.geometry.columns;
        let history_size = snapshot.viewport.history_size as usize;
        let total_lines_usize = snapshot.lines.len();
        let total_lines = total_lines_usize.min(u32::MAX as usize) as u32;
        let ybase = snapshot.viewport.history_size;
        let ydisp = ybase.saturating_sub(snapshot.viewport.display_offset.min(ybase));
        let cursor_x = snapshot.cursor.position.column.min(u16::MAX as u32) as u16;
        let cursor_y = snapshot.cursor.position.row.clamp(0, i32::from(u16::MAX)) as u16;
        let inverse_cursor = commit_inverse_cursor(snapshot);
        let at_bottom = snapshot.viewport.display_offset == 0;

        if total_lines == 0 {
            return AtomicNetworkSnapshotEvent {
                session_id: session_id.to_string(),
                source_commit_id: source.commit_id.get(),
                source_generation: source.source_generation.get(),
                geometry_generation: source.geometry_generation.get(),
                screen_generation: source.screen_generation.get(),
                cursor_generation: source.cursor_generation.get(),
                palette_generation: source.palette_generation.get(),
                ybase,
                ydisp,
                cursor_x,
                cursor_y,
                inverse_cursor,
                total_lines,
                total_cols,
                viewport_rows,
                at_bottom,
                alt_buffer: snapshot.screen == SourceScreen::Alternate,
                cursor_visible: snapshot.cursor.visible,
                cursor_abs_y: 0,
                line_start: 0,
                line_end: 0,
                rows: Vec::new(),
                source_surface: None,
                truncated: false,
                missing_lines: 0,
                scroll_delta: source.network_scroll_delta(),
            };
        }

        let snapshot_max_lines = get_network_snapshot_max_lines();
        let viewport_end = (ydisp as usize)
            .saturating_add(viewport_rows.saturating_sub(1) as usize)
            .min(total_lines_usize.saturating_sub(1));
        let window_size = snapshot_max_lines.min(total_lines_usize);
        let line_start = if viewport_end >= window_size {
            viewport_end + 1 - window_size
        } else {
            0
        };
        let end_index = viewport_end;
        let mut rows: Vec<Vec<AtomicNetworkCell>> = Vec::new();
        let strip_policy = StripPolicy::off();

        let source_surface =
            WireSourceSurface::from_snapshot_window(snapshot, line_start, end_index).ok();

        for idx in line_start..=end_index {
            let (mut cells, _is_wrapped) = project_snapshot_line(
                snapshot,
                idx,
                total_cols as usize,
                false,
                None,
                CellColorPipeline::XtermClean,
                truecolor_lru,
                &strip_policy,
            );
            if source_surface.is_none() {
                Self::trim_trailing_network_empty_cells(&mut cells);
            }
            rows.push(cells.iter().map(Self::network_cell_from_xterm).collect());
        }

        let cursor_abs_y = (history_size.saturating_add(cursor_y as usize))
            .min(total_lines_usize.saturating_sub(1)) as u32;
        let covered_lines = rows.len().min(u32::MAX as usize) as u32;
        let missing_lines = total_lines.saturating_sub(covered_lines);

        AtomicNetworkSnapshotEvent {
            session_id: session_id.to_string(),
            source_commit_id: source.commit_id.get(),
            source_generation: source.source_generation.get(),
            geometry_generation: source.geometry_generation.get(),
            screen_generation: source.screen_generation.get(),
            cursor_generation: source.cursor_generation.get(),
            palette_generation: source.palette_generation.get(),
            ybase,
            ydisp,
            cursor_x,
            cursor_y,
            inverse_cursor,
            total_lines,
            total_cols,
            viewport_rows,
            at_bottom,
            alt_buffer: snapshot.screen == SourceScreen::Alternate,
            cursor_visible: snapshot.cursor.visible,
            cursor_abs_y,
            line_start: line_start as u32,
            line_end: end_index as u32,
            rows,
            source_surface,
            truncated: missing_lines != 0,
            missing_lines,
            scroll_delta: source.network_scroll_delta(),
        }
    }

    fn extract_line(
        &self,
        line_idx: i32,
        cols: usize,
        theme_cache: Option<&ThemeTransformCache>,
        pipeline: CellColorPipeline,
    ) -> (Vec<XtermCell>, bool) {
        let truecolor_lru = create_truecolor_cache();
        let strip_policy = StripPolicy::off();
        extract_commit_line(
            &self.reducer.term,
            line_idx,
            cols,
            theme_cache,
            pipeline,
            &truecolor_lru,
            &strip_policy,
        )
    }

    pub fn search(&mut self, pattern: &str, is_regex: bool, case_sensitive: bool) -> SearchResult {
        use alacritty_terminal::grid::Dimensions;
        use alacritty_terminal::index::{Boundary, Direction, Side};
        use alacritty_terminal::term::search::RegexSearch;

        let mut matches = Vec::new();
        let mut truncated = false;
        const MAX_MATCHES: usize = 10000;

        let pattern = if is_regex {
            pattern.to_string()
        } else {
            regex::escape(pattern)
        };

        let pattern = if case_sensitive {
            pattern
        } else {
            format!("(?i){}", pattern)
        };

        if pattern.is_empty() {
            return SearchResult {
                matches,
                count: 0,
                truncated,
            };
        }

        let search_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            if let Ok(mut regex) = RegexSearch::new(&pattern) {
                let grid = self.reducer.term.grid();
                let history_size = grid.history_size();

                let mut origin = Point::new(Line(-(history_size as i32)), Column(0));
                let mut previous: Option<Point> = None;

                while let Some(m) = self.reducer.term.search_next(
                    &mut regex,
                    origin,
                    Direction::Right,
                    Side::Left,
                    None,
                ) {
                    if previous.is_some_and(|prev| *m.start() <= prev) {
                        break;
                    }
                    previous = Some(*m.start());

                    matches.push(SearchMatch {
                        line: m.start().line.0,
                        col_start: m.start().column.0 as u16,
                        col_end: m.end().column.0 as u16,
                    });

                    origin = m.end().add(&self.reducer.term, Boundary::None, 1);

                    if matches.len() >= MAX_MATCHES {
                        truncated = true;
                        break;
                    }
                }
            }
            (matches, truncated)
        }));

        match search_result {
            Ok((m, t)) => SearchResult {
                count: m.len(),
                matches: m,
                truncated: t,
            },
            Err(_) => SearchResult {
                matches: Vec::new(),
                count: 0,
                truncated: false,
            },
        }
    }

    fn resolve_scope(&mut self, scope: &ExtractScope) -> Option<(i32, i32)> {
        let grid = self.reducer.term.grid();
        let screen_lines = grid.screen_lines() as i32;
        let history = grid.history_size() as i32;
        let bottom = screen_lines - 1;
        match scope {
            ExtractScope::Section { query } => {
                let result = self.search(query, false, false);
                let last_match = result.matches.last()?;
                Some((last_match.line, bottom))
            }
            ExtractScope::SectionAtRow { row } => {
                let cols = self.reducer.term.grid().columns();
                let anchor = (*row).max(-history).min(bottom);
                if self.line_is_blank(anchor, cols) {
                    Some((anchor, anchor))
                } else {
                    let mut start = anchor;
                    while start > -history && !self.line_is_blank(start - 1, cols) {
                        start -= 1;
                    }
                    let mut end = anchor;
                    while end < bottom && !self.line_is_blank(end + 1, cols) {
                        end += 1;
                    }
                    Some((start, end))
                }
            }
            ExtractScope::Range {
                start_line,
                end_line,
            } => {
                let s = (*start_line).max(-history);
                let e = (*end_line).min(bottom);
                if s > e {
                    None
                } else {
                    Some((s, e))
                }
            }
            ExtractScope::Full => Some((-history, bottom)),
        }
    }

    fn line_is_blank(&self, line: i32, cols: usize) -> bool {
        let (cells, _) = self.extract_line(line, cols, None, CellColorPipeline::XtermClean);
        cells_to_text(&cells).trim().is_empty()
    }

    pub fn extract_as_md(&mut self, query: &str) -> Option<String> {
        self.extract_text_by_scope(&ExtractScope::Section {
            query: query.to_string(),
        })
    }

    pub fn extract_text_by_scope(&mut self, scope: &ExtractScope) -> Option<String> {
        let (start_line, end_line) = self.resolve_scope(scope)?;
        let cols = self.reducer.term.grid().columns();

        let mut lines: Vec<String> = Vec::new();
        let mut last_non_empty = 0usize;

        for line_idx in start_line..=end_line {
            let (cells, _is_wrapped) =
                self.extract_line(line_idx, cols, None, CellColorPipeline::XtermClean);
            let text = cells_to_text(&cells);
            if !text.trim().is_empty() {
                last_non_empty = lines.len();
            }
            lines.push(text);
        }

        lines.truncate(last_non_empty + 1);
        if lines.is_empty() {
            return None;
        }
        Some(lines.join("\n"))
    }

    pub fn extract_as_html(
        &mut self,
        scope: &ExtractScope,
        theme_cache: Option<&ThemeTransformCache>,
    ) -> Option<String> {
        let (start_line, end_line) = self.resolve_scope(scope)?;
        let cols = self.reducer.term.grid().columns();

        let (default_fg, default_bg) = match theme_cache {
            Some(cache) => {
                let (fg, bg) = if cache.mode == ThemeMode::Dark {
                    (cache.core_light_hex, cache.core_dark_hex)
                } else {
                    (cache.core_dark_hex, cache.core_light_hex)
                };
                (Some(fg), Some(bg))
            }
            None => (None, None),
        };

        let mut html = String::with_capacity(4096);
        html.push_str(HTML_PREAMBLE);

        let mut prev_blank = true;
        for line_idx in start_line..=end_line {
            let (cells, _wrapped) =
                self.extract_line(line_idx, cols, theme_cache, CellColorPipeline::Themed);
            let trimmed = trim_trailing_default_cells(&cells, default_fg, default_bg);
            if trimmed.is_empty() {
                if !prev_blank {
                    html.push_str("<span class=\"line\"></span>");
                    prev_blank = true;
                }
                continue;
            }
            prev_blank = false;
            html.push_str("<span class=\"line\">");
            html_write_line(&mut html, trimmed, default_fg, default_bg);
            html.push_str("</span>");
        }

        html.push_str(HTML_POSTAMBLE);
        Some(html)
    }

    pub fn probe_source_backgrounds(&mut self, scope: &ExtractScope) -> Vec<SourceBackgroundCount> {
        let Some((start_line, end_line)) = self.resolve_scope(scope) else {
            return Vec::new();
        };
        let cols = self.reducer.term.grid().columns();
        let mut counts: std::collections::HashMap<u32, u64> = std::collections::HashMap::new();
        for line_idx in start_line..=end_line {
            let (cells, _wrapped) =
                self.extract_line(line_idx, cols, None, CellColorPipeline::XtermClean);
            for cell in &cells {
                if cell.bg & 0xff00_0000 == color_mode::CM_RGB {
                    *counts.entry(cell.bg & 0x00ff_ffff).or_insert(0) += 1;
                }
            }
        }
        let mut rows: Vec<SourceBackgroundCount> = counts
            .into_iter()
            .map(|(rgb, cells)| SourceBackgroundCount {
                hex: format!("#{rgb:06x}"),
                cells,
            })
            .collect();
        rows.sort_by(|a, b| b.cells.cmp(&a.cells).then_with(|| a.hex.cmp(&b.hex)));
        rows
    }

    pub fn extract_as_json(&mut self, scope: &ExtractScope) -> Option<String> {
        let (start_line, end_line) = self.resolve_scope(scope)?;
        let cols = self.reducer.term.grid().columns();

        let total = (end_line - start_line + 1).max(0) as usize;
        let mut rows: Vec<Vec<JsonCell>> = Vec::with_capacity(total);
        for line_idx in start_line..=end_line {
            let (cells, _wrapped) =
                self.extract_line(line_idx, cols, None, CellColorPipeline::XtermClean);
            rows.push(cells.iter().map(JsonCell::from_xterm).collect());
        }
        serde_json::to_string(&rows).ok()
    }
}

#[derive(Debug, Clone, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "PascalCase")]
pub enum ExtractScope {
    Section { query: String },
    SectionAtRow { row: i32 },
    #[serde(rename_all = "snake_case")]
    Range { start_line: i32, end_line: i32 },
    Full,
}

const FG_COLOR_MASK: u32 = 0x00FFFFFF;
const FG_CM_MASK: u32 = 0x03000000;
const FG_CM_RGB: u32 = 0x03000000;
const FG_FLAG_INVERSE: u32 = 0x04000000;
const FG_FLAG_BOLD: u32 = 0x08000000;
const FG_FLAG_UNDERLINE: u32 = 0x10000000;
const FG_FLAG_INVISIBLE: u32 = 0x40000000;
const FG_FLAG_STRIKETHROUGH: u32 = 0x80000000;
const BG_FLAG_ITALIC: u32 = 0x04000000;
const BG_FLAG_DIM: u32 = 0x08000000;
const BG_FLAG_DIM_SOURCE: u32 = 0x80000000;

const HTML_PREAMBLE: &str = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\
<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
<title>Monolex PTY Export</title><style>\
:root{color-scheme:dark}\
html,body{height:100%}\
body{background:#111;color:#eee;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;line-height:1.45;margin:0;padding:0}\
.pty-box{height:100vh;width:100vw;overflow:auto;padding:24px;box-sizing:border-box;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,0.25) transparent}\
.pty-box::-webkit-scrollbar{width:12px;height:12px}\
.pty-box::-webkit-scrollbar-track{background:rgba(255,255,255,0.04)}\
.pty-box::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.2);border-radius:6px;border:2px solid #111}\
.pty-box::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,0.35)}\
.pty-box::-webkit-scrollbar-corner{background:transparent}\
.pty-frame{position:relative}\
.pty-inner{position:absolute;top:0;left:0;white-space:pre;transform-origin:top left;will-change:transform}\
.pty-inner .line{display:block}\
</style></head><body>\
<div class=\"pty-box\"><div class=\"pty-frame\"><div class=\"pty-inner\">";

const HTML_POSTAMBLE: &str = "</div></div></div><script>\
(function(){\
var box=document.querySelector('.pty-box');\
var frame=document.querySelector('.pty-frame');\
var inner=document.querySelector('.pty-inner');\
function fit(){\
  inner.style.transform='scale(1)';\
  var natW=inner.scrollWidth;\
  var natH=inner.scrollHeight;\
  if(!natW||!natH)return;\
  var avail=box.clientWidth-48;\
  var s=avail/natW;\
  if(s>1)s=1;\
  inner.style.transform='scale('+s+')';\
  frame.style.width=(natW*s)+'px';\
  frame.style.height=(natH*s)+'px';\
}\
var t;function fitDebounced(){clearTimeout(t);t=setTimeout(fit,60)}\
window.addEventListener('load',function(){fit();box.scrollTop=box.scrollHeight});\
window.addEventListener('resize',fitDebounced);\
if(document.readyState!=='loading'){fit()}\
})();\
</script></body></html>";

fn html_escape(text: &str, out: &mut String) {
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
}

fn html_build_style(
    fg: u32,
    bg: u32,
    underline_style: u8,
    default_fg: Option<u32>,
    default_bg: Option<u32>,
) -> String {
    use std::fmt::Write as _;

    let bold = (fg & FG_FLAG_BOLD) != 0;
    let italic = (bg & BG_FLAG_ITALIC) != 0;
    let underline = (fg & FG_FLAG_UNDERLINE) != 0 || underline_style != 0;
    let strike = (fg & FG_FLAG_STRIKETHROUGH) != 0;
    let invisible = (fg & FG_FLAG_INVISIBLE) != 0;
    let inverse = (fg & FG_FLAG_INVERSE) != 0;
    let dim = (bg & BG_FLAG_DIM) != 0;

    let (eff_fg, eff_bg) = if inverse { (bg, fg) } else { (fg, bg) };

    let mut style = String::new();
    if (eff_fg & FG_CM_MASK) == FG_CM_RGB {
        let rgb = eff_fg & FG_COLOR_MASK;
        if Some(rgb) != default_fg {
            let _ = write!(&mut style, "color:#{:06X};", rgb);
        }
    }
    if (eff_bg & FG_CM_MASK) == FG_CM_RGB {
        let rgb = eff_bg & FG_COLOR_MASK;
        if Some(rgb) != default_bg {
            let _ = write!(&mut style, "background:#{:06X};", rgb);
        }
    }
    if bold {
        style.push_str("font-weight:bold;");
    }
    if italic {
        style.push_str("font-style:italic;");
    }
    if underline && strike {
        style.push_str("text-decoration:underline line-through;");
    } else if underline {
        style.push_str("text-decoration:underline;");
    } else if strike {
        style.push_str("text-decoration:line-through;");
    }
    if dim {
        style.push_str("opacity:0.7;");
    }
    if invisible {
        style.push_str("visibility:hidden;");
    }

    style
}

fn html_write_cell_text(out: &mut String, cell: &XtermCell) {
    if (cell.content & CONTENT_IS_COMBINED) != 0 {
        if let Some(ref s) = cell.combined {
            html_escape(s, out);
        }
    } else {
        let cp = cell.content & CONTENT_CODEPOINT_MASK;
        if cp == 0 {
            out.push(' ');
        } else if let Some(ch) = char::from_u32(cp) {
            let mut buf = [0u8; 4];
            html_escape(ch.encode_utf8(&mut buf), out);
        }
    }
}

fn html_write_line(
    out: &mut String,
    cells: &[XtermCell],
    default_fg: Option<u32>,
    default_bg: Option<u32>,
) {
    let mut cur_style: Option<String> = None;
    let mut span_open = false;

    for cell in cells {
        let w = (cell.content >> CONTENT_WIDTH_SHIFT) & 0x3;
        if w == 0 {
            continue;
        }

        let style = html_build_style(
            cell.fg,
            cell.bg,
            cell.underline_style,
            default_fg,
            default_bg,
        );

        if style.is_empty() {
            if span_open {
                out.push_str("</span>");
                span_open = false;
                cur_style = None;
            }
            html_write_cell_text(out, cell);
        } else {
            let same_as_current = match &cur_style {
                Some(s) => s == &style,
                None => false,
            };
            if !same_as_current {
                if span_open {
                    out.push_str("</span>");
                }
                out.push_str("<span style=\"");
                out.push_str(&style);
                out.push_str("\">");
                span_open = true;
                cur_style = Some(style);
            }
            html_write_cell_text(out, cell);
        }
    }

    if span_open {
        out.push_str("</span>");
    }
}

fn trim_trailing_default_cells(
    cells: &[XtermCell],
    default_fg: Option<u32>,
    default_bg: Option<u32>,
) -> &[XtermCell] {
    let mut end = cells.len();
    while end > 0 {
        let cell = &cells[end - 1];
        let w = (cell.content >> CONTENT_WIDTH_SHIFT) & 0x3;
        let cp = cell.content & CONTENT_CODEPOINT_MASK;
        let is_space = w == 0 || cp == 0 || cp == 32;
        let style = html_build_style(
            cell.fg,
            cell.bg,
            cell.underline_style,
            default_fg,
            default_bg,
        );
        if is_space && style.is_empty() {
            end -= 1;
        } else {
            break;
        }
    }
    &cells[..end]
}

#[derive(serde::Serialize)]
struct JsonCell {
    ch: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    fg: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    bg: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    bold: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    italic: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    underline: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    dim: bool,
}

impl JsonCell {
    fn from_xterm(cell: &XtermCell) -> Self {
        let w = (cell.content >> CONTENT_WIDTH_SHIFT) & 0x3;
        let ch = if w == 0 {
            String::new()
        } else if (cell.content & CONTENT_IS_COMBINED) != 0 {
            cell.combined.clone().unwrap_or_default()
        } else {
            let cp = cell.content & CONTENT_CODEPOINT_MASK;
            if cp == 0 {
                " ".to_string()
            } else {
                char::from_u32(cp)
                    .map(|c| c.to_string())
                    .unwrap_or_default()
            }
        };
        let fg = if (cell.fg & FG_CM_MASK) == FG_CM_RGB {
            Some(format!("#{:06X}", cell.fg & FG_COLOR_MASK))
        } else {
            None
        };
        let bg = if (cell.bg & FG_CM_MASK) == FG_CM_RGB {
            Some(format!("#{:06X}", cell.bg & FG_COLOR_MASK))
        } else {
            None
        };
        Self {
            ch,
            fg,
            bg,
            bold: (cell.fg & FG_FLAG_BOLD) != 0,
            italic: (cell.bg & BG_FLAG_ITALIC) != 0,
            underline: (cell.fg & FG_FLAG_UNDERLINE) != 0 || cell.underline_style != 0,
            dim: (cell.bg & (BG_FLAG_DIM | BG_FLAG_DIM_SOURCE)) != 0,
        }
    }
}

pub fn cells_to_text(cells: &[XtermCell]) -> String {
    if cells.is_empty() {
        return String::new();
    }
    let mut out = String::with_capacity(cells.len());
    for cell in cells {
        let w = (cell.content >> CONTENT_WIDTH_SHIFT) & 0x3;
        if w == 0 {
            continue;
        }
        if (cell.content & CONTENT_IS_COMBINED) != 0 {
            if let Some(ref c) = cell.combined {
                out.push_str(c);
            }
        } else {
            let cp = cell.content & CONTENT_CODEPOINT_MASK;
            if cp > 0 {
                if let Some(ch) = char::from_u32(cp) {
                    out.push(ch);
                }
            }
        }
    }
    out.trim_end().to_string()
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct SearchResult {
    pub matches: Vec<SearchMatch>,
    pub count: usize,
    pub truncated: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct SearchMatch {
    pub line: i32,
    pub col_start: u16,
    pub col_end: u16,
}

pub struct ExtractAsMdRequest {
    pub query: String,
    pub response_tx: tokio::sync::oneshot::Sender<Option<String>>,
}

impl ExtractAsMdRequest {
    pub fn handle(self, state: &mut AtomicState) {
        let result = state.extract_as_md(&self.query);
        let _ = self.response_tx.send(result);
    }
}

#[derive(Debug, Clone, Copy, serde::Deserialize, serde::Serialize)]
pub enum ExtractFormat {
    Markdown,
    Html,
    Json,
    Plain,
}

pub struct ExtractRequest {
    pub scope: ExtractScope,
    pub format: ExtractFormat,
    pub response_tx: tokio::sync::oneshot::Sender<Option<String>>,
}

pub struct SurfaceExtractRequest {
    pub scope: ExtractScope,
    pub response_tx: tokio::sync::oneshot::Sender<Option<SurfaceExtractReceipt>>,
}

impl SurfaceExtractRequest {
    pub fn handle(self, state: &AtomicState) {
        let receipt = state.extract_committed_receipt(&self.scope);
        let _ = self.response_tx.send(Some(receipt));
    }
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct SourceBackgroundCount {
    pub hex: String,
    pub cells: u64,
}

pub struct ProbeBackgroundsRequest {
    pub scope: ExtractScope,
    pub response_tx: tokio::sync::oneshot::Sender<Vec<SourceBackgroundCount>>,
}

impl ProbeBackgroundsRequest {
    pub fn handle(self, state: &mut AtomicState) {
        let _ = self
            .response_tx
            .send(state.probe_source_backgrounds(&self.scope));
    }
}

impl ExtractRequest {
    pub fn handle(self, state: &mut AtomicState, theme_cache: Option<&ThemeTransformCache>) {
        let result = match self.format {
            ExtractFormat::Markdown | ExtractFormat::Plain => {
                state.extract_text_by_scope(&self.scope)
            }
            ExtractFormat::Html => state.extract_as_html(&self.scope, theme_cache),
            ExtractFormat::Json => state.extract_as_json(&self.scope),
        };
        let _ = self.response_tx.send(result);
    }
}

