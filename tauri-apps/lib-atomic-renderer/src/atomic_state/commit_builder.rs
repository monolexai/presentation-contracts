use std::sync::Arc;
#[cfg(not(target_arch = "wasm32"))]
use std::time::{SystemTime, UNIX_EPOCH};
#[cfg(target_arch = "wasm32")]
use web_time::{SystemTime, UNIX_EPOCH};

use alacritty_terminal::term::Term;

use super::application_snapshot::{
    capture_snapshot, ApplicationSnapshot, SnapshotCapture, SnapshotReuseStats,
};
use super::commit_envelope::{
    ApplicationDamage, BarrierBoundary, BoundaryEvidence, BoundaryObservation, CommitEnvelope,
    CommitId, CursorGeneration, EffectJournal, GeometryGeneration, PaletteDamage,
    PaletteGeneration, RecoveryBoundary, ReleaseBoundary, ScreenGeneration, SourceCellDamage,
    SourceGeneration, SourceHistoryDamage,
};
use super::PtyWriteCapture;

pub(super) struct FrameCapture {
    previous: Arc<ApplicationSnapshot>,
    capture: SnapshotCapture,
}

pub(super) struct CommitBuilder {
    latest_snapshot: Arc<ApplicationSnapshot>,
    pub(super) source_replaced: bool,
    latest_commit: Option<Arc<CommitEnvelope>>,
    commit_id: CommitId,
    source_generation: SourceGeneration,
    geometry_generation: GeometryGeneration,
    screen_generation: ScreenGeneration,
    cursor_generation: CursorGeneration,
    palette_generation: PaletteGeneration,
    last_reuse_stats: SnapshotReuseStats,
}

fn started_at_micros() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_micros() as u64)
}

impl CommitBuilder {
    pub(super) fn new(term: &Term<PtyWriteCapture>) -> Self {
        let capture = capture_snapshot(term, None, CursorGeneration::ZERO, PaletteGeneration::ZERO);
        Self {
            latest_snapshot: Arc::new(capture.snapshot),
            source_replaced: false,
            latest_commit: None,
            commit_id: CommitId::ZERO,
            source_generation: SourceGeneration::ZERO,
            geometry_generation: GeometryGeneration::ZERO,
            screen_generation: ScreenGeneration::ZERO,
            cursor_generation: CursorGeneration::ZERO,
            palette_generation: PaletteGeneration::ZERO,
            last_reuse_stats: capture.stats,
        }
    }

    pub(super) fn latest_snapshot(&self) -> Arc<ApplicationSnapshot> {
        Arc::clone(&self.latest_snapshot)
    }

    pub(super) fn latest_commit_id(&self) -> CommitId {
        self.commit_id
    }

    pub(super) fn latest_commit(&self) -> Option<Arc<CommitEnvelope>> {
        self.latest_commit.as_ref().map(Arc::clone)
    }

    pub(super) fn build_commit(
        &mut self,
        term: &Term<PtyWriteCapture>,
        boundary: BoundaryEvidence,
        effects: EffectJournal,
    ) -> Option<Arc<CommitEnvelope>> {
        let frame = self.capture(term);
        self.build_from(frame, boundary, effects)
    }

    pub(super) fn capture(&self, term: &Term<PtyWriteCapture>) -> FrameCapture {
        let previous = Arc::clone(&self.latest_snapshot);
        let mut capture = capture_snapshot(
            term,
            (!self.source_replaced).then_some(previous.as_ref()),
            self.cursor_generation,
            self.palette_generation,
        );
        if self.source_replaced {
            capture.stats.full_fallback = true;
        }
        FrameCapture { previous, capture }
    }

    pub(super) fn read_against_latest(&self, frame: &FrameCapture) -> bool {
        Arc::ptr_eq(&frame.previous, &self.latest_snapshot)
    }

    pub(super) fn build_from(
        &mut self,
        frame: FrameCapture,
        mut boundary: BoundaryEvidence,
        effects: EffectJournal,
    ) -> Option<Arc<CommitEnvelope>> {
        if !self.read_against_latest(&frame) {
            return None;
        }
        let FrameCapture { previous, capture } = frame;
        self.last_reuse_stats = capture.stats;
        let mut current = capture.snapshot;

        let geometry_changed = previous.geometry != current.geometry;
        let hard_reset = boundary
            .observations
            .contains(&BoundaryObservation::HardReset);
        let screen_changed = previous.screen != current.screen || hard_reset;
        let viewport_changed = previous.viewport != current.viewport;
        let cursor_changed = !previous.cursor.semantic_eq(&current.cursor);
        let modes_changed = previous.modes != current.modes;
        let palette_changed = !previous.palette.semantic_eq(&current.palette);
        let graphics_changed =
            previous.graphics != current.graphics || previous.capabilities != current.capabilities;
        let retained = if self.last_reuse_stats.full_fallback { 0 } else { previous.viewport.history_size as usize };
        let replaced = std::mem::take(&mut self.source_replaced);
        let lines_changed = replaced || self.last_reuse_stats.shifted_by.is_some()
            || previous.lines.len() != current.lines.len()
            || (retained..current.lines.len()).any(|index| !current.lines.same_row(index, &previous.lines, index));

        if geometry_changed {
            self.geometry_generation =
                GeometryGeneration(self.geometry_generation.0.saturating_add(1));
            ensure_barrier(
                &mut boundary,
                BarrierBoundary::Resize,
                BoundaryObservation::Resize,
            );
        }
        if screen_changed {
            self.screen_generation = ScreenGeneration(self.screen_generation.0.saturating_add(1));
            if !hard_reset {
                ensure_barrier(
                    &mut boundary,
                    BarrierBoundary::ScreenSwitch,
                    BoundaryObservation::ScreenSwitch,
                );
            }
        }
        if cursor_changed {
            self.cursor_generation = CursorGeneration(self.cursor_generation.0.saturating_add(1));
        }
        if palette_changed {
            self.palette_generation =
                PaletteGeneration(self.palette_generation.0.saturating_add(1));
        }
        current.cursor.generation = self.cursor_generation;
        current.palette.generation = self.palette_generation;

        let source_changed = geometry_changed
            || screen_changed
            || viewport_changed
            || cursor_changed
            || modes_changed
            || palette_changed
            || graphics_changed
            || lines_changed;
        let recovery = matches!(
            boundary.release,
            ReleaseBoundary::Recovery(RecoveryBoundary::ParserPanic)
        );
        let shutdown = matches!(
            boundary.release,
            ReleaseBoundary::Barrier(BarrierBoundary::Shutdown)
        );
        if !source_changed && effects.is_empty() && !recovery && !shutdown {
            return None;
        }

        if source_changed {
            self.source_generation = SourceGeneration(self.source_generation.0.saturating_add(1));
        }
        let last = if self.commit_id == CommitId::ZERO { started_at_micros() } else { self.commit_id.0 };
        self.commit_id = CommitId(last.saturating_add(1));

        let history = if replaced {
            SourceHistoryDamage::Replaced
        } else {
            classify_history_damage(&previous, &current, self.last_reuse_stats)
        };
        let cells = classify_cell_damage(
            &previous,
            &current,
            geometry_changed,
            screen_changed,
            recovery,
            history,
        );
        let palette = classify_palette_damage(&previous, &current, recovery);
        let damage = ApplicationDamage {
            cells,
            geometry_changed,
            screen_changed,
            viewport_changed,
            history,
            cursor_changed,
            modes_changed,
            palette,
            graphics_changed,
        };

        let snapshot = if source_changed {
            let snapshot = Arc::new(current);
            self.latest_snapshot = Arc::clone(&snapshot);
            snapshot
        } else {
            previous
        };

        let commit = Arc::new(CommitEnvelope {
            commit_id: self.commit_id,
            source_generation: self.source_generation,
            geometry_generation: self.geometry_generation,
            screen_generation: self.screen_generation,
            cursor_generation: self.cursor_generation,
            palette_generation: self.palette_generation,
            boundary,
            snapshot,
            damage,
            effects,
        });
        self.latest_commit = Some(Arc::clone(&commit));
        Some(commit)
    }

}

fn classify_history_damage(
    previous: &ApplicationSnapshot,
    current: &ApplicationSnapshot,
    reuse: SnapshotReuseStats,
) -> SourceHistoryDamage {
    if previous.geometry.columns != current.geometry.columns {
        return SourceHistoryDamage::Reflowed;
    }
    if previous.screen != current.screen {
        return SourceHistoryDamage::Replaced;
    }

    let old_size = previous.viewport.history_size;
    let new_size = current.viewport.history_size;
    if old_size == 0 && new_size == 0 {
        return SourceHistoryDamage::None;
    }
    if new_size > old_size {
        return SourceHistoryDamage::Appended {
            first: old_size,
            count: new_size - old_size,
        };
    }
    if old_size > 0 && new_size == 0 {
        return SourceHistoryDamage::Cleared;
    }
    if new_size < old_size {
        return SourceHistoryDamage::Replaced;
    }

    if let Some(shift) = reuse.shifted_by {
        let shift = shift.min(u32::MAX as usize) as u32;
        return SourceHistoryDamage::Shifted {
            dropped: shift,
            appended: shift,
        };
    }

    let history_len = new_size as usize;
    let history_changed = reuse.full_fallback
        && (0..history_len).any(|index| !current.lines.same_row(index, &previous.lines, index));
    if history_changed {
        SourceHistoryDamage::Replaced
    } else {
        SourceHistoryDamage::None
    }
}

fn classify_cell_damage(
    previous: &ApplicationSnapshot,
    current: &ApplicationSnapshot,
    geometry_changed: bool,
    screen_changed: bool,
    recovery: bool,
    history: SourceHistoryDamage,
) -> SourceCellDamage {
    if geometry_changed
        || screen_changed
        || recovery
        || matches!(
            history,
            SourceHistoryDamage::Shifted { .. }
                | SourceHistoryDamage::Cleared
                | SourceHistoryDamage::Reflowed
                | SourceHistoryDamage::Replaced
        )
    {
        return SourceCellDamage::Full;
    }

    let mut rows = Vec::new();
    for index in previous.viewport.history_size as usize..current.lines.len() {
        if !current.lines.same_row(index, &previous.lines, index) {
            rows.push(index.min(u32::MAX as usize) as u32);
        }
    }
    if rows.is_empty() {
        SourceCellDamage::None
    } else {
        SourceCellDamage::Rows(Arc::from(rows))
    }
}

fn classify_palette_damage(
    previous: &ApplicationSnapshot,
    current: &ApplicationSnapshot,
    recovery: bool,
) -> PaletteDamage {
    if recovery {
        return PaletteDamage::Full;
    }

    let slots = previous
        .palette
        .overrides
        .iter()
        .zip(current.palette.overrides.iter())
        .enumerate()
        .filter_map(|(index, (old, new))| {
            (old != new).then_some(index.min(u16::MAX as usize) as u16)
        })
        .collect::<Vec<_>>();
    if slots.is_empty() {
        PaletteDamage::None
    } else {
        PaletteDamage::Slots(Arc::from(slots))
    }
}

fn ensure_barrier(
    boundary: &mut BoundaryEvidence,
    barrier: BarrierBoundary,
    observation: BoundaryObservation,
) {
    if !boundary.observations.contains(&observation) {
        let mut observations = boundary.observations.to_vec();
        observations.push(observation);
        boundary.observations = Arc::from(observations);
    }

    if matches!(
        boundary.release,
        ReleaseBoundary::Quiescent(_)
            | ReleaseBoundary::Heuristic(_)
            | ReleaseBoundary::Explicit(_)
            | ReleaseBoundary::Forced(_)
    ) {
        boundary.release = ReleaseBoundary::Barrier(barrier);
    }
}

