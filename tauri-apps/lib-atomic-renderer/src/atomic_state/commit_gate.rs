use std::sync::Arc;
use std::time::Duration;
#[cfg(not(target_arch = "wasm32"))]
use std::time::Instant;
#[cfg(target_arch = "wasm32")]
use web_time::Instant;

use crate::display_timing::DisplayTimingShared;

use super::commit_envelope::{
    BarrierBoundary, BoundaryEvidence, BoundaryObservation, ExplicitBoundary, ForcedBoundary,
    HeuristicBoundary, QuiescentBoundary, RecoveryBoundary, ReleaseBoundary,
};
use super::terminal_reducer::{ReductionBoundaryEvent, ReductionOutcome};

pub(super) const HOLD_CAP: Duration = Duration::from_millis(150);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum CommitHoldReason {
    VteSynchronizedUpdate,
    LegacyDcsSynchronizedUpdate,
    CursorHiddenRepaint,
    EraseQuiescence,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum CommitGateDecision {
    Hold(CommitHoldReason),
    Idle,
    Publish(BoundaryEvidence),
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct KeptEvidence {
    release: Option<ReleaseBoundary>,
    observations: Vec<BoundaryObservation>,
}

impl KeptEvidence {
    pub(super) fn followed_by(mut self, later: KeptEvidence) -> KeptEvidence {
        self.observations.extend(later.observations);
        self.release = first_best(self.release, later.release);
        self
    }

    pub(super) fn released_by(&mut self, release: ReleaseBoundary) {
        self.release = first_best(self.release, Some(release));
    }

    pub(super) fn release(&self) -> ReleaseBoundary {
        self.release
            .unwrap_or(ReleaseBoundary::Quiescent(QuiescentBoundary::HostPullCadence))
    }

    pub(super) fn boundary(&self) -> BoundaryEvidence {
        BoundaryEvidence {
            release: self.release(),
            observations: Arc::from(self.observations.clone()),
        }
    }
}

fn first_best(
    earlier: Option<ReleaseBoundary>,
    later: Option<ReleaseBoundary>,
) -> Option<ReleaseBoundary> {
    match (earlier, later) {
        (Some(earlier), Some(later)) if release_rank(later) > release_rank(earlier) => Some(later),
        (Some(earlier), _) => Some(earlier),
        (None, later) => later,
    }
}

#[derive(Debug, Default)]
pub(super) struct CommitGate {
    legacy_syncing: bool,
    legacy_deadline: Option<Instant>,
    erase_syncing: bool,
    erase_deadline: Option<Instant>,
    cursor_hidden_repaint: bool,
    cursor_hidden_deadline: Option<Instant>,
    held_since: Option<Instant>,
    saw_hidden: bool,
    saw_erase: bool,
    saw_show: bool,
    pending_data: bool,
    release: Option<ReleaseBoundary>,
    observations: Vec<BoundaryObservation>,
}

impl CommitGate {
    pub(super) fn observe_reduction(
        &mut self,
        outcome: &ReductionOutcome,
        display_timing: &DisplayTimingShared,
    ) {
        if let Some(data) = outcome.processed_data.as_deref() {
            self.observe_repaint(data, outcome.sync_active_before, display_timing);
            self.pending_data = true;
        }

        for event in &outcome.boundary_events {
            match event {
                ReductionBoundaryEvent::Csi2026Begin => {
                    self.observe(BoundaryObservation::Csi2026Begin);
                }
                ReductionBoundaryEvent::Csi2026Extend => {
                    self.observe(BoundaryObservation::Csi2026Extend);
                }
                ReductionBoundaryEvent::Csi2026End => {
                    self.observe(BoundaryObservation::Csi2026End);
                    self.consider_release(ReleaseBoundary::Explicit(ExplicitBoundary::Csi2026End));
                }
                ReductionBoundaryEvent::Csi2026InactiveEnd => {
                    self.observe(BoundaryObservation::Csi2026InactiveEnd);
                }
                ReductionBoundaryEvent::Csi2026Timeout => {
                    self.observe(BoundaryObservation::Csi2026Timeout);
                    self.consider_release(ReleaseBoundary::Forced(ForcedBoundary::Csi2026Timeout));
                    self.pending_data = true;
                }
                ReductionBoundaryEvent::Csi2026BufferLimit => {
                    self.observe(BoundaryObservation::Csi2026BufferLimit);
                    self.consider_release(ReleaseBoundary::Forced(
                        ForcedBoundary::Csi2026BufferLimit,
                    ));
                    self.pending_data = true;
                }
                ReductionBoundaryEvent::LegacyDcsBegin => {
                    match self.hold_until(Instant::now(), display_timing.frames(1)) {
                        Some(deadline) => {
                            self.legacy_syncing = true;
                            self.legacy_deadline = Some(deadline);
                        }
                        None => self.spend_hold_cap(),
                    }
                    self.observe(BoundaryObservation::LegacyDcsBegin);
                }
                ReductionBoundaryEvent::LegacyDcsEnd if self.legacy_syncing => {
                    self.legacy_syncing = false;
                    self.legacy_deadline = None;
                    self.observe(BoundaryObservation::LegacyDcsEnd);
                    self.consider_release(ReleaseBoundary::Explicit(
                        ExplicitBoundary::LegacyDcsEnd,
                    ));
                }
                ReductionBoundaryEvent::LegacyDcsEnd => {
                    self.observe(BoundaryObservation::LegacyDcsInactiveEnd);
                }
                ReductionBoundaryEvent::HardReset => {
                    self.observe(BoundaryObservation::HardReset);
                    self.consider_release(ReleaseBoundary::Barrier(BarrierBoundary::HardReset));
                    self.pending_data = true;
                }
                ReductionBoundaryEvent::IncompleteSequenceTimeout => {
                    self.observe(BoundaryObservation::IncompleteSequenceTimeout);
                    self.consider_release(ReleaseBoundary::Forced(
                        ForcedBoundary::IncompleteSequenceTimeout,
                    ));
                    self.pending_data = true;
                }
                ReductionBoundaryEvent::ParserPanic => {
                    self.observe(BoundaryObservation::ParserPanic);
                    self.consider_release(ReleaseBoundary::Recovery(RecoveryBoundary::ParserPanic));
                    self.pending_data = true;
                }
            }
        }
    }

    pub(super) fn decision(&self, vte_sync_active: bool) -> CommitGateDecision {
        if vte_sync_active {
            CommitGateDecision::Hold(CommitHoldReason::VteSynchronizedUpdate)
        } else if self.legacy_syncing {
            CommitGateDecision::Hold(CommitHoldReason::LegacyDcsSynchronizedUpdate)
        } else if self.cursor_hidden_repaint {
            CommitGateDecision::Hold(CommitHoldReason::CursorHiddenRepaint)
        } else if self.erase_syncing {
            CommitGateDecision::Hold(CommitHoldReason::EraseQuiescence)
        } else if !self.pending_data {
            CommitGateDecision::Idle
        } else {
            CommitGateDecision::Publish(BoundaryEvidence {
                release: self.release.unwrap_or(ReleaseBoundary::Quiescent(
                    QuiescentBoundary::HostPullCadence,
                )),
                observations: Arc::from(self.observations.clone()),
            })
        }
    }

    pub(super) fn pending_release(&self, kept: Option<&KeptEvidence>) -> Option<ReleaseBoundary> {
        if self.legacy_syncing || self.cursor_hidden_repaint || self.erase_syncing || !self.pending_data {
            return None;
        }
        let release = match kept {
            Some(kept) => first_best(kept.release, self.release),
            None => self.release,
        };
        Some(release.unwrap_or(ReleaseBoundary::Quiescent(QuiescentBoundary::HostPullCadence)))
    }

    pub(super) fn mark_pending(&mut self) {
        self.pending_data = true;
    }

    pub(super) fn has_pending_data(&self) -> bool {
        self.pending_data
    }

    pub(super) fn take_evidence(&mut self) -> KeptEvidence {
        KeptEvidence {
            release: self.release.take(),
            observations: std::mem::take(&mut self.observations),
        }
    }

    pub(super) fn restore_evidence(&mut self, kept: KeptEvidence) {
        let later = KeptEvidence {
            release: self.release.take(),
            observations: std::mem::take(&mut self.observations),
        };
        let merged = kept.followed_by(later);
        self.release = merged.release;
        self.observations = merged.observations;
    }

    pub(super) fn mark_published(&mut self) {
        self.pending_data = false;
        self.release = None;
        self.held_since = None;
        self.observations.clear();
        self.saw_hidden = false;
        self.saw_erase = false;
        self.saw_show = false;
    }

    pub(super) fn observe_resize(&mut self) {
        self.observe(BoundaryObservation::Resize);
        self.consider_release(ReleaseBoundary::Barrier(BarrierBoundary::Resize));
        self.pending_data = true;
    }

    pub(super) fn observe_read_restart(&mut self) {
        self.observe(BoundaryObservation::HardReset);
        self.consider_release(ReleaseBoundary::Barrier(BarrierBoundary::HardReset));
        self.pending_data = true;
    }

    pub(super) fn force_shutdown(&mut self) {
        self.legacy_syncing = false;
        self.legacy_deadline = None;
        self.erase_syncing = false;
        self.erase_deadline = None;
        self.cursor_hidden_repaint = false;
        self.cursor_hidden_deadline = None;
        self.held_since = None;
        self.observe(BoundaryObservation::Shutdown);
        self.consider_release(ReleaseBoundary::Barrier(BarrierBoundary::Shutdown));
        self.pending_data = true;
    }

    pub(super) fn tick(&mut self, now: Instant) {
        let cap = self.held_since.map(|since| since + HOLD_CAP);
        if self.legacy_deadline.is_some_and(|deadline| now >= deadline) {
            self.legacy_syncing = false;
            self.legacy_deadline = None;
            self.observe(BoundaryObservation::LegacyDcsTimeout);
            self.consider_release(ReleaseBoundary::Forced(ForcedBoundary::LegacyDcsTimeout));
            self.pending_data = true;
        }

        if self.erase_deadline.is_some_and(|deadline| now >= deadline) {
            let capped = self.erase_deadline == cap;
            self.erase_syncing = false;
            self.erase_deadline = None;
            if capped {
                self.consider_release(ReleaseBoundary::Forced(ForcedBoundary::HeuristicBudget));
            } else {
                let reason = if self.saw_hidden && self.saw_erase && self.saw_show {
                    HeuristicBoundary::HideEraseRedrawShow
                } else {
                    HeuristicBoundary::EraseQuiescence
                };
                self.consider_release(ReleaseBoundary::Heuristic(reason));
            }
        }

        if self
            .cursor_hidden_deadline
            .is_some_and(|deadline| now >= deadline)
        {
            self.cursor_hidden_repaint = false;
            self.cursor_hidden_deadline = None;
            self.consider_release(ReleaseBoundary::Forced(ForcedBoundary::HeuristicBudget));
        }
    }

    pub(super) fn next_deadline(&self) -> Option<Instant> {
        [
            self.legacy_deadline,
            self.erase_deadline,
            self.cursor_hidden_deadline,
        ]
        .into_iter()
        .flatten()
        .min()
    }

    pub(super) fn reset(&mut self) {
        *self = Self::default();
    }

    fn observe_repaint(
        &mut self,
        data: &[u8],
        mut in_sync: bool,
        display_timing: &DisplayTimingShared,
    ) {
        const SYNC_BEGIN: &[u8] = b"\x1b[?2026h";
        const SYNC_END: &[u8] = b"\x1b[?2026l";
        let mut index = 0;
        while let Some(skip) = data[index..].iter().position(|byte| *byte == 0x1b) {
            index += skip;
            if data[index..].starts_with(SYNC_BEGIN) {
                in_sync = true;
                index += SYNC_BEGIN.len();
                continue;
            }
            if data[index..].starts_with(SYNC_END) {
                if in_sync {
                    in_sync = false;
                    self.release_repaint_holds();
                }
                index += SYNC_END.len();
                continue;
            }
            if in_sync {
                index += 1;
                continue;
            }

            if index + 5 < data.len() && data[index..index + 5] == *b"\x1b[?25" {
                match data[index + 5] {
                    b'l' => {
                        match self.hold_until(Instant::now(), display_timing.frames(1)) {
                            Some(deadline) => {
                                self.cursor_hidden_repaint = true;
                                self.cursor_hidden_deadline = Some(deadline);
                            }
                            None => self.spend_hold_cap(),
                        }
                        self.saw_hidden = true;
                        self.observe(BoundaryObservation::CursorHidden);
                        index += 6;
                        continue;
                    }
                    b'h' => {
                        self.cursor_hidden_repaint = false;
                        self.cursor_hidden_deadline = None;
                        self.saw_show = true;
                        self.observe(BoundaryObservation::CursorShown);
                        index += 6;
                        continue;
                    }
                    _ => {}
                }
            }

            if index + 2 < data.len() && data[index + 1] == b'[' {
                let rest = &data[index + 2..];
                if rest.starts_with(b"J")
                    || rest.starts_with(b"2J")
                    || rest.starts_with(b"3J")
                    || rest.starts_with(b"K")
                    || rest.starts_with(b"2K")
                {
                    self.saw_erase = true;
                    self.observe(BoundaryObservation::Erase);
                    let frames = if self.cursor_hidden_repaint { 2 } else { 1 };
                    match self.hold_until(Instant::now(), display_timing.frames(frames)) {
                        Some(deadline) => {
                            self.erase_syncing = true;
                            self.erase_deadline = Some(deadline);
                        }
                        None => self.spend_hold_cap(),
                    }
                }
            }
            index += 1;
        }
    }

    fn hold_until(&mut self, now: Instant, wanted: Duration) -> Option<Instant> {
        let cap = *self.held_since.get_or_insert(now) + HOLD_CAP;
        (now < cap).then(|| (now + wanted).min(cap))
    }

    fn spend_hold_cap(&mut self) {
        self.legacy_syncing = false;
        self.legacy_deadline = None;
        self.release_repaint_holds();
        self.consider_release(ReleaseBoundary::Forced(ForcedBoundary::HeuristicBudget));
    }

    fn release_repaint_holds(&mut self) {
        self.erase_syncing = false;
        self.erase_deadline = None;
        self.cursor_hidden_repaint = false;
        self.cursor_hidden_deadline = None;
    }

    fn observe(&mut self, observation: BoundaryObservation) {
        self.observations.push(observation);
    }

    fn consider_release(&mut self, candidate: ReleaseBoundary) {
        let replace = self
            .release
            .is_none_or(|current| release_rank(candidate) > release_rank(current));
        if replace {
            self.release = Some(candidate);
        }
    }
}

fn release_rank(release: ReleaseBoundary) -> u8 {
    match release {
        ReleaseBoundary::Quiescent(_) => 0,
        ReleaseBoundary::Heuristic(_) => 1,
        ReleaseBoundary::Explicit(_) => 2,
        ReleaseBoundary::Forced(_) => 3,
        ReleaseBoundary::Barrier(_) => 4,
        ReleaseBoundary::Recovery(_) => 5,
    }
}

