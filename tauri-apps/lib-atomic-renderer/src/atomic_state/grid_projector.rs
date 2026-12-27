use std::cell::RefCell;
use std::sync::Arc;

use alacritty_terminal::grid::Dimensions;
use alacritty_terminal::index::{Column, Line, Point};
use alacritty_terminal::term::cell::Flags;
use alacritty_terminal::term::Term;
use lru::LruCache;

use crate::atomic_cell_converter::{
    CellColorPipeline, DiffHint, GridUpdate, LineData, LineLink, StripPolicy, XtermCell,
};
use crate::atomic_cell_converter_network::from_alacritty_xterm_clean_network;
use crate::theme_cache::ThemeTransformCache;

use super::application_snapshot::{
    ApplicationSnapshot, SourceCell, SourceColumnKind, SourceHyperlink, SourcePalette,
    SourceScreen,
};
use super::source_surface::{find_inverse_caret, find_inverse_range};
use super::PtyWriteCapture;

pub(super) struct CommitBuildSource<'a> {
    pub(super) snapshot: &'a Arc<ApplicationSnapshot>,
    pub(super) epoch: u64,
    pub(super) theme_cache: Option<&'a ThemeTransformCache>,
    pub(super) truecolor_lru: &'a RefCell<LruCache<u32, u32>>,
    pub(super) frame_color_pipeline: CellColorPipeline,
    pub(super) strip_policy: &'a StripPolicy,
    pub(super) inverse_cursor: Option<(u16, u16)>,
    pub(super) short_history: bool,
}

#[derive(Debug, Clone)]
pub(super) struct GridProjector {
    cols: u16,
    rows: u16,
    last_history_size: usize,
    last_snapshot: Option<Arc<ApplicationSnapshot>>,
    force_full: bool,
    ybase_skip_streak: u8,
}

impl Default for GridProjector {
    fn default() -> Self {
        Self {
            cols: 0,
            rows: 0,
            last_history_size: 0,
            last_snapshot: None,
            force_full: false,
            ybase_skip_streak: 0,
        }
    }
}

impl GridProjector {
    pub(super) fn build_update(&mut self, source: CommitBuildSource<'_>) -> GridUpdate {
        let snapshot = source.snapshot.as_ref();
        let alt_buffer_active = snapshot.screen == SourceScreen::Alternate;
        let terminal_mode = (snapshot.modes.bits & 0xFFFF) as u16;
        let keyboard_flags = super::keyboard_flags(snapshot.modes.bits);
        let grid_cols = snapshot.geometry.columns;
        let grid_rows = snapshot.geometry.viewport_rows;
        if grid_cols != self.cols || grid_rows != self.rows {
            self.cols = grid_cols;
            self.rows = grid_rows;
            self.last_snapshot = None;
            self.force_full = true;
        }

        let cursor_x = snapshot.cursor.position.column.min(u16::MAX as u32) as u16;
        let cursor_y = snapshot.cursor.position.row.clamp(0, u16::MAX as i32) as u16;
        let cursor_visible = snapshot.cursor.visible;
        let raw_history_size = snapshot.viewport.history_size as usize;

        let ybase_oscillating = raw_history_size == 0 && self.last_history_size > 0;
        if ybase_oscillating && !self.force_full {
            if self.ybase_skip_streak == 0 {
                self.ybase_skip_streak = 1;
                let total_rows = self.last_history_size.saturating_add(self.rows as usize) as u16;
                let ybase = self.last_history_size.min(u32::MAX as usize) as u32;
                let ydisp = ybase.saturating_sub(snapshot.viewport.display_offset);
                return GridUpdate {
                    epoch: source.epoch,
                    lines: Vec::new(),
                    ybase,
                    ydisp,
                    cursor_x,
                    cursor_y,
                    cursor_visible,
                    total_rows,
                    total_cols: self.cols,
                    alt_buffer_active,
                    inverse_cursor: source.inverse_cursor,
                    diff_hint: DiffHint::Skip,
                    buffer_length: ybase + (self.rows as u32 * 2),
                    viewport_rows: self.rows,
                    scroll_delta: 0,
                    terminal_mode,
                    keyboard_flags,
                    cursor_shape: snapshot.cursor.shape.number(),
                    links: Vec::new(),
                };
            }

            self.ybase_skip_streak = 0;
            self.force_full = true;
            self.last_snapshot = None;
        } else {
            self.ybase_skip_streak = 0;
        }

        let history_size = raw_history_size;
        let previous_history_size = self.last_history_size;
        self.last_history_size = history_size;
        let cols = self.cols as usize;
        let total = history_size.saturating_add(self.rows as usize);
        let _history_delta = history_size.abs_diff(previous_history_size);

        let history_shift = self
            .last_snapshot
            .as_ref()
            .map(|old| {
                snapshot
                    .history_evicted_total
                    .saturating_sub(old.history_evicted_total)
                    .min(usize::MAX as u64) as usize
            })
            .unwrap_or(0);

        let previous_snapshot = self.last_snapshot.take().filter(|old| {
            !self.force_full
                && old.geometry == snapshot.geometry
                && old.screen == snapshot.screen
                && (old.viewport.history_size as usize) <= history_size
                && old.palette.semantic_eq(&snapshot.palette)
                && (history_shift == 0 || old.viewport.history_size as usize == history_size)
                && history_shift <= i16::MAX as usize
        });

        let (diff_hint, output_lines) = match previous_snapshot {
            Some(old) => {
                let mut dirty: Vec<usize> = Vec::new();
                let mut previous_row_dirty = false;
                let shared = snapshot.lines.shared_prefix(&old.lines, history_shift).min(history_size);
                for index in shared..total {
                    let mapped = if history_shift > 0 && index < history_size {
                        index.saturating_add(history_shift)
                    } else {
                        index
                    };
                    let row_dirty = !snapshot.lines.same_row(index, &old.lines, mapped)
                        || snapshot.lines.is_wrapped(index) != old.lines.is_wrapped(mapped);
                    if row_dirty || previous_row_dirty {
                        dirty.push(index);
                    }
                    previous_row_dirty = row_dirty;
                }

                if dirty.is_empty() {
                    (DiffHint::None, Vec::new())
                } else if dirty.len() >= total {
                    self.force_full = false;
                    (DiffHint::Full, project_all_lines(&source, snapshot, cols, total))
                } else {
                    let start_row = dirty[0];
                    let end_row = dirty[dirty.len() - 1].saturating_add(1);
                    let mut lines = Vec::with_capacity(dirty.len());
                    for index in dirty {
                        let (cells, is_wrapped) = project_snapshot_line(
                            snapshot,
                            index,
                            cols,
                            source.short_history && index < history_size,
                            source.theme_cache,
                            source.frame_color_pipeline,
                            source.truecolor_lru,
                            source.strip_policy,
                        );
                        lines.push(LineData {
                            index: index.min(u32::MAX as usize) as u32,
                            cells,
                            is_wrapped,
                        });
                    }
                    (
                        DiffHint::Partial {
                            start_row: start_row.min(u32::MAX as usize) as u32,
                            end_row: end_row.min(u32::MAX as usize) as u32,
                        },
                        lines,
                    )
                }
            }
            None => {
                self.force_full = false;
                (DiffHint::Full, project_all_lines(&source, snapshot, cols, total))
            }
        };
        self.last_snapshot = Some(Arc::clone(source.snapshot));

        let scroll_delta = if history_shift > 0 {
            history_shift.min(i16::MAX as usize) as i16
        } else {
            (history_size as i64 - previous_history_size as i64)
                .clamp(i16::MIN as i64, i16::MAX as i64) as i16
        };

        let ybase = history_size.min(u32::MAX as usize) as u32;
        let display_offset = snapshot.viewport.display_offset.min(ybase);
        let links = collect_links(snapshot, &output_lines);
        GridUpdate {
            epoch: source.epoch,
            lines: output_lines,
            ybase,
            ydisp: ybase.saturating_sub(display_offset),
            cursor_x,
            cursor_y,
            cursor_visible,
            total_rows: history_size.saturating_add(self.rows as usize) as u16,
            total_cols: self.cols,
            alt_buffer_active,
            inverse_cursor: source.inverse_cursor,
            diff_hint,
            buffer_length: ybase + (self.rows as u32 * 2),
            viewport_rows: self.rows,
            scroll_delta,
            terminal_mode,
            keyboard_flags,
            cursor_shape: snapshot.cursor.shape.number(),
            links,
        }
    }

    pub(super) fn force_full(&mut self) {
        self.force_full = true;
        self.last_snapshot = None;
    }

    pub(super) fn request_full_update(&mut self) {
        self.force_full = true;
        self.ybase_skip_streak = 0;
    }

    pub(super) fn on_resize(&mut self) {
        self.last_snapshot = None;
        self.force_full = true;
    }

    pub(super) fn invalidate_rendered_colors(&mut self) {
        self.last_snapshot = None;
        self.force_full = true;
    }

    #[cfg(target_os = "windows")]
    pub(super) fn reset_history_after_clear(&mut self) {
        self.last_history_size = 0;
        self.last_snapshot = None;
        self.ybase_skip_streak = 0;
    }
}

fn project_all_lines(
    source: &CommitBuildSource<'_>,
    snapshot: &ApplicationSnapshot,
    cols: usize,
    total: usize,
) -> Vec<LineData> {
    let history = snapshot.viewport.history_size as usize;
    let mut lines = Vec::with_capacity(total);
    for index in 0..total {
        let (cells, is_wrapped) = project_snapshot_line(
            snapshot,
            index,
            cols,
            source.short_history && index < history,
            source.theme_cache,
            source.frame_color_pipeline,
            source.truecolor_lru,
            source.strip_policy,
        );
        lines.push(LineData {
            index: index.min(u32::MAX as usize) as u32,
            cells,
            is_wrapped,
        });
    }
    lines
}

pub(super) fn collect_links(snapshot: &ApplicationSnapshot, lines: &[LineData]) -> Vec<LineLink> {
    let mut links = Vec::new();
    for line in lines {
        let index = line.index as usize;
        if index >= snapshot.lines.len() || !snapshot.lines.has_links(index) {
            continue;
        }
        let source = snapshot.lines.cells(index);
        let mut current: Option<(u16, u16, &std::sync::Arc<SourceHyperlink>)> = None;
        let mut col: u16 = 0;
        for cell in source.iter() {
            let width: u16 = match cell.column_kind {
                SourceColumnKind::Narrow => 1,
                SourceColumnKind::WideLead => 2,
                SourceColumnKind::WideContinuation | SourceColumnKind::LeadingWideSpacer => 0,
            };
            match (&cell.hyperlink, current.as_mut()) {
                (Some(link), Some((_, run_width, run_link))) if std::sync::Arc::ptr_eq(link, run_link) => {
                    *run_width += width;
                }
                (Some(link), _) => {
                    if let Some((start, run_width, run_link)) = current.take() {
                        links.push(LineLink { row: line.index, col: start, width: run_width, uri: run_link.uri.to_string() });
                    }
                    current = Some((col, width, link));
                }
                (None, Some(_)) => {
                    if let Some((start, run_width, run_link)) = current.take() {
                        links.push(LineLink { row: line.index, col: start, width: run_width, uri: run_link.uri.to_string() });
                    }
                }
                (None, None) => {}
            }
            col = col.saturating_add(width);
        }
        if let Some((start, run_width, run_link)) = current.take() {
            links.push(LineLink { row: line.index, col: start, width: run_width, uri: run_link.uri.to_string() });
        }
    }
    links
}

pub(super) fn project_snapshot_line(
    snapshot: &ApplicationSnapshot,
    buffer_index: usize,
    columns: usize,
    short: bool,
    theme_cache: Option<&ThemeTransformCache>,
    pipeline: CellColorPipeline,
    truecolor_lru: &RefCell<LruCache<u32, u32>>,
    strip_policy: &StripPolicy,
) -> (Vec<XtermCell>, bool) {
    if buffer_index >= snapshot.lines.len() {
        return (vec![XtermCell::empty(); columns], false);
    }
    let is_wrapped = snapshot.lines.is_wrapped(buffer_index);
    let source = snapshot.lines.cells_until_repeated(buffer_index);
    let mut cells = project_source_line(&source, source.len(), theme_cache, pipeline, truecolor_lru, strip_policy, &snapshot.palette);
    if let Some(last) = cells.last().filter(|last| !short || last.has_extended()).cloned() {
        cells.resize(columns, last);
    }
    (cells, is_wrapped)
}

pub(super) fn project_source_line(
    source_cells: &[SourceCell],
    columns: usize,
    theme_cache: Option<&ThemeTransformCache>,
    pipeline: CellColorPipeline,
    truecolor_lru: &RefCell<LruCache<u32, u32>>,
    strip_policy: &StripPolicy,
    palette: &SourcePalette,
) -> Vec<XtermCell> {
    let cursor_range = if theme_cache
        .is_some_and(|cache| cache.cursor_hex.is_some() && cache.cursor_accent_hex.is_some())
    {
        find_inverse_caret(source_cells)
    } else {
        None
    };

    let mut cells = Vec::with_capacity(columns);
    for (column, source_cell) in source_cells.iter().take(columns).enumerate() {
        let mut cell = XtermCell::from_source_legacy_cached(
            source_cell,
            Some(palette),
            theme_cache,
            truecolor_lru,
            pipeline,
            strip_policy,
        );
        let is_cursor_cell =
            cursor_range.is_some_and(|(start, width)| column >= start && column < start + width);
        if is_cursor_cell {
            if let Some(cache) = theme_cache {
                if let (Some(cursor_bg), Some(cursor_fg)) =
                    (cache.cursor_hex, cache.cursor_accent_hex)
                {
                    const CM_RGB: u32 = 0x3000000;
                    const FG_INVERSE: u32 = 0x04000000;
                    const FG_FLAGS_MASK: u32 = 0xFC000000;
                    const BG_FLAGS_MASK: u32 = 0xFC000000;
                    let fg_flags = cell.fg & FG_FLAGS_MASK & !FG_INVERSE;
                    let bg_flags = cell.bg & BG_FLAGS_MASK;
                    cell.fg = CM_RGB | cursor_fg | fg_flags;
                    cell.bg = CM_RGB | cursor_bg | bg_flags;
                }
            }
        }
        cells.push(cell);
    }
    cells.resize(columns, XtermCell::empty());
    cells
}

pub(super) fn get_inverse_cursor(snapshot: &ApplicationSnapshot) -> Option<(u16, u16)> {
    let history = snapshot.viewport.history_size as usize;
    let viewport_rows = snapshot.geometry.viewport_rows as usize;
    let cursor_row = usize::try_from(snapshot.cursor.position.row).ok().filter(|row| *row < viewport_rows);
    let shown = |row: &usize| history + row < snapshot.lines.len() && snapshot.lines.has_inverse(history + row);
    let at = |row: usize, column: usize| (column.min(u16::MAX as usize) as u16, row as u16);
    cursor_row.filter(shown)
        .and_then(|row| Some(at(row, find_inverse_range(&snapshot.lines.cells(history + row))?.0)))
        .or_else(|| (0..viewport_rows).rev().filter(shown)
            .find_map(|row| Some(at(row, find_inverse_caret(&snapshot.lines.cells(history + row))?.0))))
}

pub(super) fn extract_line(
    term: &Term<PtyWriteCapture>,
    line_idx: i32,
    cols: usize,
    theme_cache: Option<&ThemeTransformCache>,
    pipeline: CellColorPipeline,
    truecolor_lru: &RefCell<LruCache<u32, u32>>,
    strip_policy: &StripPolicy,
) -> (Vec<XtermCell>, bool) {
    let grid = term.grid();
    let grid_cols = grid.columns();
    let grid_rows = grid.screen_lines() as i32;
    let history_size = grid.history_size() as i32;
    let min_line = -history_size;
    let max_line = grid_rows.saturating_sub(1);
    if line_idx < min_line || line_idx > max_line {
        return (vec![XtermCell::empty(); cols], false);
    }

    let is_wrapped = if line_idx > min_line && grid_cols > 0 {
        let previous_last = Point::new(Line(line_idx - 1), Column(grid_cols - 1));
        grid[previous_last].flags.contains(Flags::WRAPLINE)
    } else {
        false
    };
    let read_cols = cols.min(grid_cols);
    let cursor_range = if let Some(cache) = theme_cache {
        if cache.cursor_hex.is_some() && cache.cursor_accent_hex.is_some() {
            find_alacritty_cursor_inverse(term, line_idx, read_cols)
        } else {
            None
        }
    } else {
        None
    };

    let mut cells = Vec::with_capacity(cols);
    for column in 0..read_cols {
        let cell = &grid[Point::new(Line(line_idx), Column(column))];
        let mut projected = match pipeline {
            CellColorPipeline::Themed => XtermCell::from_alacritty_themed_cached(
                cell,
                theme_cache,
                truecolor_lru,
                strip_policy,
            ),
            CellColorPipeline::XtermClean => {
                from_alacritty_xterm_clean_network(cell, truecolor_lru, strip_policy)
            }
        };
        if cursor_range.is_some_and(|(start, width)| column >= start && column < start + width) {
            if let Some(cache) = theme_cache {
                if let (Some(cursor_bg), Some(cursor_fg)) =
                    (cache.cursor_hex, cache.cursor_accent_hex)
                {
                    const CM_RGB: u32 = 0x3000000;
                    const FG_INVERSE: u32 = 0x04000000;
                    const FG_FLAGS_MASK: u32 = 0xFC000000;
                    const BG_FLAGS_MASK: u32 = 0xFC000000;
                    let fg_flags = projected.fg & FG_FLAGS_MASK & !FG_INVERSE;
                    let bg_flags = projected.bg & BG_FLAGS_MASK;
                    projected.fg = CM_RGB | cursor_fg | fg_flags;
                    projected.bg = CM_RGB | cursor_bg | bg_flags;
                }
            }
        }
        cells.push(projected);
    }
    cells.resize(cols, XtermCell::empty());
    (cells, is_wrapped)
}

fn find_alacritty_cursor_inverse(
    term: &Term<PtyWriteCapture>,
    line_idx: i32,
    cols: usize,
) -> Option<(usize, usize)> {
    let grid = term.grid();
    let mut strict = None;
    let mut column = 0;
    while column < cols {
        let cell = &grid[Point::new(Line(line_idx), Column(column))];
        if !cell.flags.contains(Flags::INVERSE) {
            column += 1;
            continue;
        }
        let start = column;
        let mut end = column;
        while end + 1 < cols
            && grid[Point::new(Line(line_idx), Column(end + 1))]
                .flags
                .contains(Flags::INVERSE)
        {
            end += 1;
        }
        let length = end - start + 1;
        if length == 1 {
            strict = Some((start, 1));
        } else if length == 2
            && cell.flags.contains(Flags::WIDE_CHAR)
            && grid[Point::new(Line(line_idx), Column(start + 1))]
                .flags
                .contains(Flags::WIDE_CHAR_SPACER)
        {
            strict = Some((start, 2));
        }
        column = end + 1;
    }
    strict
}

