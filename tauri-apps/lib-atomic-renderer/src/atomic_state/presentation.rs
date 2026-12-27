use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use lru::LruCache;

use crate::atomic_cell_converter::{
    create_truecolor_cache, CellColorPipeline, DiffHint, GridUpdate, LineData, StripPolicy,
    XtermCell,
};
use crate::theme_cache::ThemeTransformCache;

use super::grid_projector::{
    get_inverse_cursor, project_source_line, CommitBuildSource, GridProjector,
};
use super::source_surface::SourceSurfaceWindow;
use super::{CanonicalProjectionSource, CommitId, SourceCell, SourcePalette, SourceGeneration};

static POLICY_STAMPS: AtomicU64 = AtomicU64::new(1);

fn policy_stamp() -> u64 {
    POLICY_STAMPS.fetch_add(1, Ordering::Relaxed)
}

#[derive(Debug, Default)]
pub struct ProjectedRows {
    under: Option<(u64, usize, SourcePalette)>,
    rows: HashMap<usize, (Arc<[SourceCell]>, Vec<XtermCell>)>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct PresentationGeneration(u64);

impl PresentationGeneration {
    pub const ZERO: Self = Self(0);

    pub const fn from_raw(value: u64) -> Self {
        Self(value)
    }

    pub const fn get(self) -> u64 {
        self.0
    }

    fn advance(&mut self) {
        self.0 = self.0.saturating_add(1);
    }
}

#[derive(Debug, Clone)]
pub struct PresentationPolicy {
    theme: ThemeTransformCache,
    color_pipeline: CellColorPipeline,
    strip_policy: StripPolicy,
    short_history: bool,
}

impl Default for PresentationPolicy {
    fn default() -> Self {
        Self {
            theme: ThemeTransformCache::default(),
            color_pipeline: CellColorPipeline::Themed,
            strip_policy: StripPolicy::off(),
            short_history: false,
        }
    }
}

impl PresentationPolicy {
    pub fn themed(theme: ThemeTransformCache) -> Self {
        Self {
            theme,
            ..Self::default()
        }
    }

    pub fn terminal_native() -> Self {
        Self {
            color_pipeline: CellColorPipeline::XtermClean,
            ..Self::default()
        }
    }

    pub fn with_short_history(mut self) -> Self {
        self.short_history = true;
        self
    }

    pub fn theme(&self) -> &ThemeTransformCache {
        &self.theme
    }

    pub const fn color_pipeline(&self) -> CellColorPipeline {
        self.color_pipeline
    }

    pub fn strip_policy(&self) -> &StripPolicy {
        &self.strip_policy
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct GridPresentationIdentity {
    pub source_commit_id: CommitId,
    pub source_generation: SourceGeneration,
    pub policy_generation: PresentationGeneration,
}

#[derive(Debug, Clone)]
pub struct GridPresentation {
    pub identity: GridPresentationIdentity,
    pub grid_update: GridUpdate,
}

#[derive(Debug, Clone)]
pub struct PresentationProjector {
    policy: PresentationPolicy,
    generation: PresentationGeneration,
    stamp: u64,
    truecolor_lru: RefCell<LruCache<u32, u32>>,
    grid: GridProjector,
    projection_pending: bool,
}

impl Default for PresentationProjector {
    fn default() -> Self {
        Self::new(PresentationPolicy::default())
    }
}

impl PresentationProjector {
    pub fn new(policy: PresentationPolicy) -> Self {
        Self {
            policy,
            generation: PresentationGeneration::ZERO,
            stamp: policy_stamp(),
            truecolor_lru: create_truecolor_cache(),
            grid: GridProjector::default(),
            projection_pending: false,
        }
    }

    pub fn terminal_native() -> Self {
        Self::new(PresentationPolicy::terminal_native())
    }

    pub fn fork_for_proposal(&self) -> Self {
        let truecolor_lru = create_truecolor_cache();
        truecolor_lru.swap(&self.truecolor_lru);
        Self { policy: self.policy.clone(), grid: self.grid.clone(), truecolor_lru, ..*self }
    }

    pub const fn generation(&self) -> PresentationGeneration {
        self.generation
    }

    pub fn policy(&self) -> &PresentationPolicy {
        &self.policy
    }

    pub fn theme(&self) -> &ThemeTransformCache {
        self.policy.theme()
    }

    pub fn strip_policy(&self) -> &StripPolicy {
        self.policy.strip_policy()
    }

    pub const fn color_pipeline(&self) -> CellColorPipeline {
        self.policy.color_pipeline()
    }

    pub fn set_theme(&mut self, theme: ThemeTransformCache) -> PresentationGeneration {
        self.policy.theme = theme;
        self.invalidate_color_policy();
        self.generation
    }

    pub fn set_color_pipeline(&mut self, pipeline: CellColorPipeline) -> bool {
        if self.policy.color_pipeline == pipeline {
            return false;
        }
        self.policy.color_pipeline = pipeline;
        self.invalidate_color_policy();
        true
    }

    pub fn set_strip_policy(&mut self, strip_policy: StripPolicy) -> bool {
        if self.policy.strip_policy == strip_policy {
            return false;
        }
        self.policy.strip_policy = strip_policy;
        self.invalidate_color_policy();
        true
    }

    pub const fn needs_projection(&self) -> bool {
        self.projection_pending
    }

    pub fn force_full(&mut self) {
        self.grid.force_full();
    }

    pub fn request_full_update(&mut self) {
        self.grid.request_full_update();
        self.projection_pending = true;
    }

    pub fn on_resize(&mut self, history_cleared: bool) {
        self.grid.on_resize();
        #[cfg(target_os = "windows")]
        if history_cleared {
            self.grid.reset_history_after_clear();
        }
        #[cfg(not(target_os = "windows"))]
        let _ = history_cleared;
        self.projection_pending = true;
    }

    pub fn project(&mut self, source: &CanonicalProjectionSource, epoch: u64) -> GridPresentation {
        let theme = match self.policy.color_pipeline {
            CellColorPipeline::Themed => Some(&self.policy.theme),
            CellColorPipeline::XtermClean => None,
        };
        let inverse_cursor = get_inverse_cursor(source.snapshot.as_ref());
        let grid_update = self.grid.build_update(CommitBuildSource {
            snapshot: &source.snapshot,
            epoch,
            theme_cache: theme,
            truecolor_lru: &self.truecolor_lru,
            frame_color_pipeline: self.policy.color_pipeline,
            strip_policy: &self.policy.strip_policy,
            inverse_cursor,
            short_history: self.policy.short_history,
        });
        self.projection_pending = false;
        GridPresentation {
            identity: GridPresentationIdentity {
                source_commit_id: source.commit_id,
                source_generation: source.source_generation,
                policy_generation: self.generation,
            },
            grid_update,
        }
    }

    pub fn project_window(
        &mut self,
        window: &SourceSurfaceWindow,
        source_commit_id: CommitId,
        source_generation: SourceGeneration,
        epoch: u64,
    ) -> GridPresentation {
        let theme = match self.policy.color_pipeline {
            CellColorPipeline::Themed => Some(&self.policy.theme),
            CellColorPipeline::XtermClean => None,
        };
        let columns = usize::from(window.geometry.columns);
        let lines = window
            .lines
            .iter()
            .map(|line| LineData {
                index: line.index,
                cells: project_source_line(
                    &line.cells,
                    columns,
                    theme,
                    self.policy.color_pipeline,
                    &self.truecolor_lru,
                    &self.policy.strip_policy,
                    &window.palette,
                ),
                is_wrapped: line.is_wrapped,
            })
            .collect();
        self.presentation_of(window, lines, source_commit_id, source_generation, epoch)
    }

    pub fn project_window_kept(
        &mut self,
        window: &SourceSurfaceWindow,
        source_commit_id: CommitId,
        source_generation: SourceGeneration,
        epoch: u64,
        kept: &mut ProjectedRows,
    ) -> GridPresentation {
        let theme = match self.policy.color_pipeline {
            CellColorPipeline::Themed => Some(&self.policy.theme),
            CellColorPipeline::XtermClean => None,
        };
        let columns = usize::from(window.geometry.columns);
        if kept
            .under
            .as_ref()
            .is_none_or(|(stamp, kept_columns, palette)| {
                *stamp != self.stamp || *kept_columns != columns || *palette != window.palette
            })
        {
            kept.rows.clear();
            kept.under = Some((self.stamp, columns, window.palette.clone()));
        }
        let mut made: HashMap<usize, (Arc<[SourceCell]>, Vec<XtermCell>)> =
            HashMap::with_capacity(window.lines.len());
        let lines = window
            .lines
            .iter()
            .map(|line| {
                let key = Arc::as_ptr(&line.cells) as *const SourceCell as usize;
                let cells = match made.get(&key) {
                    Some((held, cells)) if Arc::ptr_eq(held, &line.cells) => cells.clone(),
                    _ => {
                        let cells = match kept.rows.remove(&key) {
                            Some((held, cells)) if Arc::ptr_eq(&held, &line.cells) => cells,
                            _ => project_source_line(
                                &line.cells,
                                columns,
                                theme,
                                self.policy.color_pipeline,
                                &self.truecolor_lru,
                                &self.policy.strip_policy,
                                &window.palette,
                            ),
                        };
                        let shown = cells.clone();
                        made.insert(key, (Arc::clone(&line.cells), cells));
                        shown
                    }
                };
                LineData {
                    index: line.index,
                    cells,
                    is_wrapped: line.is_wrapped,
                }
            })
            .collect();
        kept.rows = made;
        self.presentation_of(window, lines, source_commit_id, source_generation, epoch)
    }

    fn presentation_of(
        &mut self,
        window: &SourceSurfaceWindow,
        lines: Vec<LineData>,
        source_commit_id: CommitId,
        source_generation: SourceGeneration,
        epoch: u64,
    ) -> GridPresentation {
        let ybase = window.viewport.history_size;
        let ydisp = ybase.saturating_sub(window.viewport.display_offset.min(ybase));
        let cursor_x = window.cursor.position.column.min(u16::MAX as u32) as u16;
        let cursor_y = window.cursor.position.row.clamp(0, i32::from(u16::MAX)) as u16;
        let grid_update = GridUpdate {
            epoch,
            lines,
            ybase,
            ydisp,
            cursor_x,
            cursor_y,
            cursor_visible: window.cursor.visible,
            total_rows: window.total_lines.min(u16::MAX as u32) as u16,
            total_cols: window.geometry.columns,
            alt_buffer_active: window.screen == super::SourceScreen::Alternate,
            inverse_cursor: window.inverse_cursor(),
            diff_hint: DiffHint::Full,
            buffer_length: ybase
                .saturating_add(u32::from(window.geometry.viewport_rows).saturating_mul(2)),
            viewport_rows: window.geometry.viewport_rows,
            scroll_delta: 0,
            terminal_mode: (window.modes.bits & 0xffff) as u16,
            keyboard_flags: super::keyboard_flags(window.modes.bits),
            cursor_shape: window.cursor.shape.number(),
            links: Vec::new(),
        };
        self.projection_pending = false;
        GridPresentation {
            identity: GridPresentationIdentity {
                source_commit_id,
                source_generation,
                policy_generation: self.generation,
            },
            grid_update,
        }
    }

    fn invalidate_color_policy(&mut self) {
        self.generation.advance();
        self.stamp = policy_stamp();
        self.truecolor_lru.borrow_mut().clear();
        self.grid.invalidate_rendered_colors();
        self.projection_pending = true;
    }
}
