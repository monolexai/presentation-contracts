use lib_atomic_renderer::{
    AtomicState, CanonicalProjectionSource, EffectJournal, ExtractAsMdRequest, ExtractRequest,
    GridPresentation, Ingress, PresentationProjector, StripPolicy, ThemeTransformCache,
};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::mpsc::UnboundedReceiver;

pub const BURST_COMMIT_INTERVAL: Duration = Duration::from_millis(8);

pub const FALLBACK_CADENCE: Duration = Duration::from_secs(5);

#[derive(Clone)]
pub struct ReaderGeneration(Arc<(std::sync::Mutex<bool>, std::sync::atomic::AtomicBool)>);

impl Default for ReaderGeneration {
    fn default() -> Self { Self(Arc::new((std::sync::Mutex::new(true), std::sync::atomic::AtomicBool::new(false)))) }
}

impl ReaderGeneration {
    fn lock(&self) -> std::sync::MutexGuard<'_, bool> {
        self.0.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    pub fn invalidate(&self) { *self.lock() = false; }

    pub fn is_current(&self) -> bool { *self.lock() }

    pub fn enable_state_replay(&self) { self.0.1.store(true, std::sync::atomic::Ordering::Release); }

    pub fn state_replay(&self) -> bool { self.0.1.load(std::sync::atomic::Ordering::Acquire) }

}

enum ReaderAttemptState<T> { Pending, Cancelled, Complete(Result<T, String>) }

#[derive(Clone)]
pub struct ReaderAttempt<T>(Arc<std::sync::Mutex<ReaderAttemptState<T>>>);

impl<T> Default for ReaderAttempt<T> {
    fn default() -> Self { Self(Arc::new(std::sync::Mutex::new(ReaderAttemptState::Pending))) }
}

impl<T: Clone> ReaderAttempt<T> {
    fn commit(&self, apply: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        let mut state = self.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        match &*state {
            ReaderAttemptState::Pending => {
                let result = apply();
                *state = ReaderAttemptState::Complete(result.clone());
                result
            },
            ReaderAttemptState::Cancelled => Err("reader_state_cancelled".into()),
            ReaderAttemptState::Complete(result) => result.clone(),
        }
    }

    pub fn cancel(&self) -> Result<T, String> {
        let mut state = self.0.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        match &*state {
            ReaderAttemptState::Complete(result) => result.clone(),
            _ => { *state = ReaderAttemptState::Cancelled; Err("reader_state_cancelled".into()) },
        }
    }
}

pub enum PumpCore {
    ReplayData { bytes: Vec<u8>, restart: bool },
    StateResize {
        cols: u16,
        rows: u16,
        scrollback_lines: usize,
        attempt: ReaderAttempt<()>,
        response_tx: tokio::sync::oneshot::Sender<Result<(), String>>,
    },
    StateSeed {
        seed: lib_atomic_renderer::StateSeed,
        attempt: ReaderAttempt<Vec<String>>,
        response_tx: tokio::sync::oneshot::Sender<Result<Vec<String>, String>>,
    },
    Grid(Vec<u8>),
    Data {
        bytes: Vec<u8>,
        after_feed: Option<Box<dyn FnOnce() + Send>>,
    },
    Barrier {
        after_feed: Box<dyn FnOnce() + Send>,
    },
    Resize {
        cols: u16,
        rows: u16,
        epoch: Option<u64>,
    },
    Scroll {
        delta: i32,
    },
    SetStripPolicy(lib_atomic_renderer::StripPolicy),
    Extract(ExtractRequest),
    ExtractAsMd(ExtractAsMdRequest),
    ForceSnapshot {
        full: bool,
    },
    Follow(Ingress),
    Shutdown,
}

pub trait PumpMessage: Send + 'static {
    type Host;
    fn classify(self) -> Result<PumpCore, Self::Host>;
    fn reader_generation(&self) -> Option<ReaderGeneration> { None }
}

#[derive(Debug, Clone)]
pub enum PumpSourceEvent {
    Canonical {
        source: Arc<CanonicalProjectionSource>,
        effects: EffectJournal,
        final_publication: bool,
    },
    Refresh {
        source: Arc<CanonicalProjectionSource>,
        force_full: bool,
    },
    StripPolicy {
        source: Arc<CanonicalProjectionSource>,
        policy: StripPolicy,
    },
}

impl PumpSourceEvent {
    pub fn source(&self) -> &Arc<CanonicalProjectionSource> {
        match self {
            Self::Canonical { source, .. }
            | Self::Refresh { source, .. }
            | Self::StripPolicy { source, .. } => source,
        }
    }
}

trait PumpOutput {
    fn canonical(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        effects: EffectJournal,
        final_publication: bool,
    );

    fn refresh(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        force_full: bool,
    );

    fn strip_policy(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        policy: StripPolicy,
    );

    fn on_resize(&mut self, history_cleared: bool);
    fn needs_projection(&self) -> bool;
    fn extraction_theme(&self) -> Option<ThemeTransformCache>;
}

struct SourcePumpOutput<Publish> {
    publish: Publish,
    extraction_theme: ThemeTransformCache,
}

impl<Publish> PumpOutput for SourcePumpOutput<Publish>
where
    Publish: FnMut(&str, &AtomicState, PumpSourceEvent),
{
    fn canonical(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        effects: EffectJournal,
        final_publication: bool,
    ) {
        (self.publish)(
            sid,
            state,
            PumpSourceEvent::Canonical {
                source,
                effects,
                final_publication,
            },
        );
    }

    fn refresh(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        force_full: bool,
    ) {
        (self.publish)(sid, state, PumpSourceEvent::Refresh { source, force_full });
    }

    fn strip_policy(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        policy: StripPolicy,
    ) {
        (self.publish)(sid, state, PumpSourceEvent::StripPolicy { source, policy });
    }

    fn on_resize(&mut self, _history_cleared: bool) {}

    fn needs_projection(&self) -> bool {
        false
    }

    fn extraction_theme(&self) -> Option<ThemeTransformCache> {
        Some(self.extraction_theme.clone())
    }
}

struct ProjectedPumpOutput<Present> {
    projector: PresentationProjector,
    present: Present,
}

impl<Present> ProjectedPumpOutput<Present>
where
    Present: FnMut(&str, &AtomicState, &CanonicalProjectionSource, GridPresentation),
{
    fn project(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        force_full: bool,
    ) {
        if force_full {
            self.projector.force_full();
        }
        let presentation = self.projector.project(source.as_ref(), state.epoch());
        (self.present)(sid, state, source.as_ref(), presentation);
    }
}

impl<Present> PumpOutput for ProjectedPumpOutput<Present>
where
    Present: FnMut(&str, &AtomicState, &CanonicalProjectionSource, GridPresentation),
{
    fn canonical(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        _effects: EffectJournal,
        _final_publication: bool,
    ) {
        self.project(sid, state, source, false);
    }

    fn refresh(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        force_full: bool,
    ) {
        self.project(sid, state, source, force_full);
    }

    fn strip_policy(
        &mut self,
        sid: &str,
        state: &AtomicState,
        source: Arc<CanonicalProjectionSource>,
        policy: StripPolicy,
    ) {
        if self.projector.set_strip_policy(policy) {
            self.project(sid, state, source, false);
        }
    }

    fn on_resize(&mut self, history_cleared: bool) {
        self.projector.on_resize(history_cleared);
    }

    fn needs_projection(&self) -> bool {
        self.projector.needs_projection()
    }

    fn extraction_theme(&self) -> Option<ThemeTransformCache> {
        Some(self.projector.theme().clone())
    }
}

fn publish_ready<Output>(sid: &str, state: &mut AtomicState, output: &mut Output) -> bool
where
    Output: PumpOutput,
{
    if let Some(commit) = state.pull_commit() {
        let source = Arc::new(CanonicalProjectionSource::from_commit(commit.as_ref()));
        output.canonical(sid, state, source, commit.effects.clone(), false);
        true
    } else if output.needs_projection() {
        let source = Arc::new(state.latest_projection_source());
        output.refresh(sid, state, source, false);
        true
    } else {
        false
    }
}

fn publish_latest<Output>(sid: &str, state: &AtomicState, output: &mut Output, force_full: bool)
where
    Output: PumpOutput,
{
    let source = Arc::new(state.latest_projection_source());
    output.refresh(sid, state, source, force_full);
}

fn publish_final<Output>(sid: &str, state: &mut AtomicState, output: &mut Output) -> bool
where
    Output: PumpOutput,
{
    let Some(commit) = state.pull_final_commit() else {
        return false;
    };
    let source = Arc::new(CanonicalProjectionSource::from_commit(commit.as_ref()));
    output.canonical(sid, state, source, commit.effects.clone(), true);
    true
}

fn hand_over_writes(
    sid: &str,
    state: &mut AtomicState,
    on_pty_writes: &mut impl FnMut(&str, Vec<String>),
) {
    let writes = state.take_pty_writes();
    if !writes.is_empty() {
        on_pty_writes(sid, writes);
    }
}

#[allow(clippy::too_many_arguments)]
async fn drive_vte_pump<M, Output, OnPtyWrites, OnHostMsg>(
    session_id: String,
    mut state: AtomicState,
    mut output: Output,
    mut rx: UnboundedReceiver<M>,
    cadence: Duration,
    mut on_pty_writes: OnPtyWrites,
    mut on_host_msg: OnHostMsg,
) where
    M: PumpMessage,
    Output: PumpOutput,
    OnPtyWrites: FnMut(&str, Vec<String>),
    OnHostMsg: FnMut(&str, &mut AtomicState, M::Host),
{
    let sid = session_id.as_str();
    let mut tick_timer = tokio::time::interval(cadence);
    let mut pace = BurstPace::default();

    loop {
        let deadline = state.next_deadline();
        let due = pace.due();
        tokio::select! {
            msg = rx.recv() => {
                let Some(m) = msg else {
                    let _ = publish_final(sid, &mut state, &mut output);
                    break;
                };
                let generation = m.reader_generation();
                let message = m.classify();
                if pace.quiet_due.is_some() && !matches!(&message, Ok(PumpCore::Data { .. } | PumpCore::Grid(_))) {
                    pace.publish(sid, &mut state, &mut output);
                }
                if let Ok(PumpCore::StateSeed { seed, attempt, response_tx }) = message {
                    if generation.as_ref().is_some_and(|current| !current.is_current()) { continue; }
                    let prepared = state.prepare_state_seed(seed);
                    let current = generation.as_ref().map(ReaderGeneration::lock);
                    if current.as_deref() == Some(&false) { continue; }
                    let result = attempt.commit(|| {
                        let result = prepared.map(|prepared| state.apply_state_seed(prepared));
                        if result.is_ok() {
                            output.on_resize(false);
                            let _ = pace.publish(sid, &mut state, &mut output);
                        }
                        result
                    });
                    let _ = response_tx.send(result);
                    continue;
                }
                let current = generation.as_ref().map(ReaderGeneration::lock);
                if current.as_deref() == Some(&false) { continue; }
                match message {
                    Ok(core) => match core {
                        PumpCore::ReplayData { bytes, restart } => {
                            if restart { state.restart_read_from_replay(&bytes); } else { state.feed_replay(&bytes); }
                            let _ = state.take_pty_writes();
                            let _ = state.take_immediate_effects();
                            let _ = state.take_clipboard_store();
                            let _ = state.take_bell();
                            state.drop_notifications();
                            let _ = pace.publish(sid, &mut state, &mut output);
                        },
                        PumpCore::StateResize { cols, rows, scrollback_lines, attempt, response_tx } => {
                            let result = attempt.commit(|| {
                                let result = state.resize_state_seed(cols, rows, scrollback_lines);
                                if result.is_ok() {
                                    output.on_resize(false);
                                    let _ = pace.publish(sid, &mut state, &mut output);
                                }
                                result
                            });
                            let _ = response_tx.send(result);
                        },
                        PumpCore::StateSeed { .. } => unreachable!("state seed prepared before reader admission"),
                        update @ (PumpCore::Data { .. } | PumpCore::Grid(_)) => {
                            let mirrored = matches!(update, PumpCore::Grid(_));
                            match update {
                                PumpCore::Grid(bytes) => {
                                    if let Err(reason) = state.apply_grid(&bytes) {
                                        eprintln!("PTY grid stream ended: {reason}");
                                        break;
                                    }
                                }
                                PumpCore::Data { bytes, after_feed } => {
                                    state.feed(&bytes);
                                    if let Some(after_feed) = after_feed { after_feed(); }
                                }
                                _ => unreachable!(),
                            }
                            hand_over_writes(sid, &mut state, &mut on_pty_writes);
                            let now = Instant::now();
                            if mirrored && state.can_defer_projection() {
                                pace.quiet_due = Some(now + 2 * BURST_COMMIT_INTERVAL);
                            } else if (pace.quiet_due.is_some() || pace.in_burst(now)) && state.can_defer_projection() {
                                pace.quiet_due = Some(now + BURST_COMMIT_INTERVAL);
                            } else if pace.quiet_due.is_none() && pace.in_burst(now) {
                                pace.owed = true;
                            } else {
                                let _ = pace.publish(sid, &mut state, &mut output);
                            }
                        }
                        PumpCore::Barrier { after_feed } => after_feed(),
                        PumpCore::Resize { cols, rows, epoch } => {
                            if state.resize(cols, rows, epoch.unwrap_or(0), false) {
                                output.on_resize(false);
                                let _ = pace.publish(sid, &mut state, &mut output);
                            }
                        }
                        PumpCore::Scroll { delta } => {
                            state.scroll_display(delta);
                            let _ = pace.publish(sid, &mut state, &mut output);
                        }
                        PumpCore::SetStripPolicy(policy) => {
                            let source = Arc::new(state.latest_projection_source());
                            output.strip_policy(sid, &state, source, policy);
                        }
                        PumpCore::Extract(req) => {
                            let theme = output.extraction_theme();
                            req.handle(&mut state, theme.as_ref());
                        }
                        PumpCore::ExtractAsMd(req) => req.handle(&mut state),
                        PumpCore::ForceSnapshot { full } => {
                            publish_latest(sid, &state, &mut output, full);
                        }
                        PumpCore::Follow(ingress) => {
                            state.apply_ingress(&ingress);
                            hand_over_writes(sid, &mut state, &mut on_pty_writes);
                            match ingress {
                                Ingress::Data(_) if pace.in_burst(Instant::now()) => pace.owed = true,
                                Ingress::Resize { .. } => {
                                    output.on_resize(false);
                                    let _ = pace.publish(sid, &mut state, &mut output);
                                }
                                _ => {
                                    let _ = pace.publish(sid, &mut state, &mut output);
                                }
                            }
                        }
                        PumpCore::Shutdown => {
                            let _ = publish_final(sid, &mut state, &mut output);
                            break;
                        }
                    },
                    Err(host) => {
                        on_host_msg(sid, &mut state, host);
                        hand_over_writes(sid, &mut state, &mut on_pty_writes);
                        if !pace.owed && (state.pending_release().is_some() || output.needs_projection()) {
                            let _ = pace.publish(sid, &mut state, &mut output);
                        }
                    }
                }
            }
            _ = tick_timer.tick() => {
                state.tick();
                hand_over_writes(sid, &mut state, &mut on_pty_writes);
                if pace.quiet_due.is_none() || !state.can_defer_projection() {
                    let _ = pace.publish(sid, &mut state, &mut output);
                }
            }
            _ = tokio::time::sleep_until(tokio::time::Instant::from_std(
                deadline.unwrap_or_else(std::time::Instant::now),
            )), if deadline.is_some() => {
                state.tick();
                hand_over_writes(sid, &mut state, &mut on_pty_writes);
                let _ = pace.publish(sid, &mut state, &mut output);
            }
            _ = tokio::time::sleep_until(tokio::time::Instant::from_std(
                due.unwrap_or_else(Instant::now),
            )), if due.is_some() => {
                let _ = pace.publish(sid, &mut state, &mut output);
            }
        }
    }
}

#[derive(Default)]
struct BurstPace {
    last_commit: Option<Instant>,
    quiet_due: Option<Instant>,
    owed: bool,
}

impl BurstPace {
    fn in_burst(&self, now: Instant) -> bool {
        self.last_commit
            .is_some_and(|at| now.duration_since(at) < BURST_COMMIT_INTERVAL)
    }

    fn due(&self) -> Option<Instant> {
        self.quiet_due.or_else(|| self.owed.then(|| {
            self.last_commit
                .map_or_else(Instant::now, |at| at + BURST_COMMIT_INTERVAL)
        }))
    }

    fn publish<Output>(&mut self, sid: &str, state: &mut AtomicState, output: &mut Output) -> bool
    where
        Output: PumpOutput,
    {
        self.owed = false;
        self.quiet_due = None;
        let published = publish_ready(sid, state, output);
        if published {
            self.last_commit = Some(Instant::now());
        }
        published
    }
}

#[allow(clippy::too_many_arguments)]
pub async fn vte_source_pump<M, Publish, OnPtyWrites, OnHostMsg>(
    session_id: String,
    state: AtomicState,
    rx: UnboundedReceiver<M>,
    cadence: Duration,
    publish: Publish,
    on_pty_writes: OnPtyWrites,
    on_host_msg: OnHostMsg,
) where
    M: PumpMessage,
    Publish: FnMut(&str, &AtomicState, PumpSourceEvent),
    OnPtyWrites: FnMut(&str, Vec<String>),
    OnHostMsg: FnMut(&str, &mut AtomicState, M::Host),
{
    let output = SourcePumpOutput {
        publish,
        extraction_theme: ThemeTransformCache::default(),
    };
    drive_vte_pump(
        session_id,
        state,
        output,
        rx,
        cadence,
        on_pty_writes,
        on_host_msg,
    )
    .await;
}

#[allow(clippy::too_many_arguments)]
pub async fn vte_pump<M, Present, OnPtyWrites, OnHostMsg>(
    session_id: String,
    state: AtomicState,
    projector: PresentationProjector,
    rx: UnboundedReceiver<M>,
    cadence: Duration,
    present: Present,
    on_pty_writes: OnPtyWrites,
    on_host_msg: OnHostMsg,
) where
    M: PumpMessage,
    Present: FnMut(&str, &AtomicState, &CanonicalProjectionSource, GridPresentation),
    OnPtyWrites: FnMut(&str, Vec<String>),
    OnHostMsg: FnMut(&str, &mut AtomicState, M::Host),
{
    let output = ProjectedPumpOutput { projector, present };
    drive_vte_pump(
        session_id,
        state,
        output,
        rx,
        cadence,
        on_pty_writes,
        on_host_msg,
    )
    .await;
}

