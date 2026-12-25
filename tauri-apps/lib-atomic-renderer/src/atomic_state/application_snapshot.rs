use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use alacritty_terminal::grid::Dimensions;
use alacritty_terminal::index::{Column, Line, Point};
use alacritty_terminal::term::cell::{Cell, Flags};
use alacritty_terminal::term::{Term, TermMode};
use alacritty_terminal::vte::ansi::{Color, CursorShape, NamedColor, Rgb};

use super::commit_envelope::{
    CursorGeneration, ObservationSupport, PaletteGeneration, SourceGraphicsPlane,
};
use super::PtyWriteCapture;

pub const SOURCE_PALETTE_SLOTS: usize = 269;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub struct SourceRgb {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl From<Rgb> for SourceRgb {
    fn from(value: Rgb) -> Self {
        Self {
            r: value.r,
            g: value.g,
            b: value.b,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceColor {
    Named(SourceNamedColor),
    Indexed(u8),
    Rgb(SourceRgb),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceNamedColor {
    Black,
    Red,
    Green,
    Yellow,
    Blue,
    Magenta,
    Cyan,
    White,
    BrightBlack,
    BrightRed,
    BrightGreen,
    BrightYellow,
    BrightBlue,
    BrightMagenta,
    BrightCyan,
    BrightWhite,
    Foreground,
    Background,
    Cursor,
    DimBlack,
    DimRed,
    DimGreen,
    DimYellow,
    DimBlue,
    DimMagenta,
    DimCyan,
    DimWhite,
    BrightForeground,
    DimForeground,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceColumnKind {
    Narrow,
    WideLead,
    WideContinuation,
    LeadingWideSpacer,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub struct SourceAttributes {
    pub bold: bool,
    pub dim: bool,
    pub italic: bool,
    pub inverse: bool,
    pub hidden: bool,
    pub strike: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub enum SourceUnderlineStyle {
    #[default]
    None,
    Single,
    Double,
    Curly,
    Dotted,
    Dashed,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SourceHyperlink {
    pub id: Arc<str>,
    pub uri: Arc<str>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SourceCell {
    pub base: char,
    pub zero_width: Option<Arc<[char]>>,
    pub column_kind: SourceColumnKind,
    pub fg: SourceColor,
    pub bg: SourceColor,
    pub attributes: SourceAttributes,
    pub underline_style: SourceUnderlineStyle,
    pub underline_color: Option<SourceColor>,
    pub hyperlink: Option<Arc<SourceHyperlink>>,
}

impl Default for SourceCell {
    fn default() -> Self {
        Self {
            base: ' ',
            zero_width: None,
            column_kind: SourceColumnKind::Narrow,
            fg: SourceColor::Named(SourceNamedColor::Foreground),
            bg: SourceColor::Named(SourceNamedColor::Background),
            attributes: SourceAttributes::default(),
            underline_style: SourceUnderlineStyle::None,
            underline_color: None,
            hyperlink: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SourceLine {
    pub cells: Arc<[SourceCell]>,
    pub wraps_to_next: bool,
    pub prompt: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SourceGeometry {
    pub columns: u16,
    pub viewport_rows: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceScreen {
    Main,
    Alternate,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SourceViewport {
    pub history_size: u32,
    pub display_offset: u32,
    pub origin: u32,
    pub viewport_rows: u16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SourcePosition {
    pub column: u32,
    pub row: i32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SourceCursorShape {
    Block,
    Underline,
    Beam,
    HollowBlock,
    Hidden,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct SourceCursor {
    pub generation: CursorGeneration,
    pub position: SourcePosition,
    pub visible: bool,
    pub shape: SourceCursorShape,
    pub blinking: bool,
    pub color: SourceColor,
    pub screen: SourceScreen,
}

impl SourceCursor {
    pub(crate) fn semantic_eq(&self, other: &Self) -> bool {
        self.position == other.position
            && self.visible == other.visible
            && self.shape == other.shape
            && self.blinking == other.blinking
            && self.color == other.color
            && self.screen == other.screen
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SourceModes {
    pub bits: u32,
}

impl SourceModes {
    pub fn bracketed_paste(self) -> bool {
        TermMode::from_bits_truncate(self.bits).contains(TermMode::BRACKETED_PASTE)
    }

    pub fn focus_events(self) -> bool {
        TermMode::from_bits_truncate(self.bits).contains(TermMode::FOCUS_IN_OUT)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourcePalette {
    pub generation: PaletteGeneration,
    pub overrides: [Option<SourceRgb>; SOURCE_PALETTE_SLOTS],
}

impl SourcePalette {
    pub(crate) fn semantic_eq(&self, other: &Self) -> bool {
        self.overrides == other.overrides
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct SourceParserCapabilities {
    pub cell_blink: ObservationSupport,
    pub overline: ObservationSupport,
    pub protected_cells: ObservationSupport,
    pub hyperlinks: ObservationSupport,
    pub extended_underlines: ObservationSupport,
    pub graphics: ObservationSupport,
    pub scrolling_region: ObservationSupport,
}

impl Default for SourceParserCapabilities {
    fn default() -> Self {
        Self {
            cell_blink: ObservationSupport::Unavailable,
            overline: ObservationSupport::Unavailable,
            protected_cells: ObservationSupport::Unavailable,
            hyperlinks: ObservationSupport::Supported,
            extended_underlines: ObservationSupport::Supported,
            graphics: ObservationSupport::Unavailable,
            scrolling_region: ObservationSupport::Unavailable,
        }
    }
}

const BLOCK_ROWS: usize = 128;

#[derive(Debug)]
struct HistoryRow {
    template: Arc<SourceLine>,
    text: Option<Box<str>>,
}

impl HistoryRow {
    fn with_same_style(&self, term: &Term<PtyWriteCapture>, line_index: i32) -> Option<Self> {
        let grid = term.grid();
        let previous = &grid[Line(line_index - 1)][..];
        let current = &grid[Line(line_index)][..];
        let mut text = String::with_capacity(current.len());
        for (cell, prior) in current.iter().zip(previous) {
            if cell.flags != prior.flags || cell.fg != prior.fg || cell.bg != prior.bg || cell.extra != prior.extra {
                return None;
            }
            text.push(cell.c);
        }
        Some(Self { template: Arc::clone(&self.template), text: Some(text.into_boxed_str()) })
    }

    fn expand(&self) -> Arc<SourceLine> {
        let Some(text) = &self.text else {
            return Arc::clone(&self.template);
        };
        let cells = self.template.cells.iter().zip(text.chars())
            .map(|(cell, base)| SourceCell { base, ..cell.clone() })
            .collect();
        Arc::new(SourceLine {
            cells,
            wraps_to_next: self.template.wraps_to_next,
            prompt: self.template.prompt,
        })
    }
}

#[derive(Debug)]
enum LineBlock {
    Live(Arc<[Arc<SourceLine>]>),
    History(Arc<[HistoryRow]>, OnceLock<Box<[Arc<SourceLine>]>>),
}

impl Clone for LineBlock {
    fn clone(&self) -> Self {
        match self {
            Self::Live(lines) => Self::Live(Arc::clone(lines)),
            Self::History(rows, _) => Self::History(Arc::clone(rows), OnceLock::new()),
        }
    }
}

impl LineBlock {
    fn shares_rows(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Live(a), Self::Live(b)) => Arc::ptr_eq(a, b),
            (Self::History(a, _), Self::History(b, _)) => Arc::ptr_eq(a, b),
            _ => false,
        }
    }

    fn lines(&self) -> &[Arc<SourceLine>] {
        match self {
            Self::Live(lines) => lines,
            Self::History(rows, cache) => cache.get_or_init(|| rows.iter().map(HistoryRow::expand).collect()),
        }
    }
}

fn same_style(a: &SourceLine, b: &SourceLine) -> bool {
    a.prompt == b.prompt && a.wraps_to_next == b.wraps_to_next &&
        a.cells.iter().zip(b.cells.iter()).all(|(left, right)| {
            left == right || left == &SourceCell { base: left.base, ..right.clone() }
        })
}

#[derive(Debug, Clone)]
pub struct SnapshotLines {
    blocks: Vec<LineBlock>,
    start: usize,
    len: usize,
}

impl SnapshotLines {
    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub fn get(&self, index: usize) -> Option<&Arc<SourceLine>> {
        (index < self.len).then(|| &self[index])
    }

    pub fn iter(&self) -> impl ExactSizeIterator<Item = &Arc<SourceLine>> + DoubleEndedIterator {
        (0..self.len).map(|index| &self[index])
    }

    pub(super) fn live_row(&self, index: usize) -> Option<&Arc<SourceLine>> {
        let at = self.start + index;
        match self.blocks.get(at / BLOCK_ROWS)? {
            LineBlock::Live(lines) => lines.get(at % BLOCK_ROWS),
            LineBlock::History(..) => None,
        }
    }

    pub fn is_wrapped(&self, index: usize) -> bool {
        index > 0 && self.template(index - 1).wraps_to_next
    }

    pub fn matches_row(&self, index: usize, previous: &Arc<SourceLine>) -> bool {
        let at = self.start + index;
        let row = match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(lines) => &lines[at % BLOCK_ROWS],
            LineBlock::History(rows, _) => {
                let row = &rows[at % BLOCK_ROWS];
                if let Some(text) = &row.text {
                    return text.chars().eq(previous.cells.iter().map(|cell| cell.base))
                        && same_style(&row.template, previous);
                }
                &row.template
            }
        };
        Arc::ptr_eq(row, previous) || row == previous
    }

    pub fn is_prompt(&self, index: usize) -> bool {
        self.template(index).prompt
    }

    pub fn append_row_text(&self, index: usize, text: &mut String) {
        let at = self.start + index;
        let line = match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(lines) => &lines[at % BLOCK_ROWS],
            LineBlock::History(rows, _) => {
                let row = &rows[at % BLOCK_ROWS];
                if let Some(bases) = &row.text {
                    row.template.append_text(text, bases.chars());
                    return;
                }
                &row.template
            }
        };
        line.append_text(text, line.cells.iter().map(|cell| cell.base));
    }

    pub fn read_row(&self, index: usize) -> Arc<SourceLine> {
        let at = self.start + index;
        match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(lines) => Arc::clone(&lines[at % BLOCK_ROWS]),
            LineBlock::History(rows, _) => rows[at % BLOCK_ROWS].expand(),
        }
    }

    pub(super) fn template(&self, index: usize) -> &SourceLine {
        let at = self.start + index;
        match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(lines) => &lines[at % BLOCK_ROWS],
            LineBlock::History(rows, _) => &rows[at % BLOCK_ROWS].template,
        }
    }

    pub fn from_row(&self, row: usize) -> Self {
        let first = self.start + row;
        Self {
            blocks: self.blocks[first / BLOCK_ROWS..].to_vec(),
            start: first % BLOCK_ROWS,
            len: self.len - row,
        }
    }

    pub(super) fn shared_prefix(&self, old: &Self, shift: usize) -> usize {
        let first = old.start + shift;
        if self.start != first % BLOCK_ROWS {
            return 0;
        }
        let shared = self.blocks.iter().zip(old.blocks.iter().skip(first / BLOCK_ROWS))
            .take_while(|(a, b)| a.shares_rows(b)).count();
        (shared * BLOCK_ROWS).saturating_sub(self.start).min(self.len)
    }
}

impl std::ops::Index<usize> for SnapshotLines {
    type Output = Arc<SourceLine>;

    fn index(&self, index: usize) -> &Self::Output {
        let at = self.start + index;
        &self.blocks[at / BLOCK_ROWS].lines()[at % BLOCK_ROWS]
    }
}

impl PartialEq for SnapshotLines {
    fn eq(&self, other: &Self) -> bool {
        self.len == other.len && self.iter().eq(other.iter())
    }
}

impl Eq for SnapshotLines {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApplicationSnapshot {
    pub geometry: SourceGeometry,
    pub screen: SourceScreen,
    pub viewport: SourceViewport,
    pub history_evicted_total: u64,
    pub scrolled_into_history_total: u64,
    pub lines: SnapshotLines,
    pub cursor: SourceCursor,
    pub modes: SourceModes,
    pub palette: SourcePalette,
    pub graphics: SourceGraphicsPlane,
    pub capabilities: SourceParserCapabilities,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub(super) struct SnapshotReuseStats {
    pub reused_rows: usize,
    pub allocated_rows: usize,
    pub shifted_by: Option<usize>,
    pub full_fallback: bool,
}

pub(super) struct SnapshotCapture {
    pub snapshot: ApplicationSnapshot,
    pub stats: SnapshotReuseStats,
}

pub(super) fn capture_snapshot(
    term: &Term<PtyWriteCapture>,
    previous: Option<&ApplicationSnapshot>,
    cursor_generation: CursorGeneration,
    palette_generation: PaletteGeneration,
) -> SnapshotCapture {
    let grid = term.grid();
    let columns = grid.columns();
    let viewport_rows = grid.screen_lines();
    let history_size = grid.history_size();
    let display_offset = grid.display_offset().min(history_size);
    let screen = if term.mode().contains(TermMode::ALT_SCREEN) {
        SourceScreen::Alternate
    } else {
        SourceScreen::Main
    };

    let geometry = SourceGeometry {
        columns: columns.min(u16::MAX as usize) as u16,
        viewport_rows: viewport_rows.min(u16::MAX as usize) as u16,
    };
    let viewport = SourceViewport {
        history_size: history_size.min(u32::MAX as usize) as u32,
        display_offset: display_offset.min(u32::MAX as usize) as u32,
        origin: history_size
            .saturating_sub(display_offset)
            .min(u32::MAX as usize) as u32,
        viewport_rows: geometry.viewport_rows,
    };

    let total = history_size.saturating_add(viewport_rows);
    let full_fallback = previous.is_some_and(|old| {
        old.geometry != geometry
            || old.screen != screen
            || old.viewport.history_size > viewport.history_size
    });

    let base = previous.filter(|_| !full_fallback);
    let shift = base
        .filter(|_| history_size > 0)
        .map(|old| {
            let pushed = grid
                .scrolled_into_history_total()
                .saturating_sub(old.scrolled_into_history_total);
            let grew = (history_size as u64).saturating_sub(old.viewport.history_size as u64);
            pushed.saturating_sub(grew).min(usize::MAX as u64) as usize
        })
        .unwrap_or(0);
    let shifted_by = (shift > 0).then_some(shift);
    let history_evicted_total = term.history_evicted_total();
    let proven_prefix = base
        .map(|old| old.viewport.history_size as usize)
        .unwrap_or(0);

    let mut hyperlink_pool: HashMap<(String, String), Arc<SourceHyperlink>> = HashMap::new();
    let mut blocks = Vec::with_capacity(total.div_ceil(BLOCK_ROWS) + 1);
    let mut start = 0;
    if let Some(old) = base.filter(|_| shift < proven_prefix) {
        let first = old.lines.start + shift;
        let end = (old.lines.start + proven_prefix) / BLOCK_ROWS;
        if first / BLOCK_ROWS < end {
            blocks.extend_from_slice(&old.lines.blocks[first / BLOCK_ROWS..end]);
            start = first % BLOCK_ROWS;
        }
    }
    let mut reused_rows = blocks.len() * BLOCK_ROWS - start;
    let history_blocks = (start + history_size) / BLOCK_ROWS;
    let mut history = Vec::<HistoryRow>::new();
    let mut lines = Vec::with_capacity(BLOCK_ROWS.min(total - reused_rows));
    for buffer_index in reused_rows..total {
        let line_index = buffer_index_to_line_index(buffer_index, history_size);
        let is_history = buffer_index < history_size;
        let reuse_index = if is_history {
            buffer_index.saturating_add(shift)
        } else {
            buffer_index
        };
        let candidate = base.and_then(|old| old.lines.get(reuse_index));
        let reusable = match candidate {
            Some(old_line) if is_history && reuse_index < proven_prefix => {
                Some(old_line)
            }
            Some(old_line) if source_line_matches(term, line_index, columns, old_line) => {
                Some(old_line)
            }
            _ => None,
        };
        if reusable.is_some() {
            reused_rows += 1;
        }
        let mut source_line = || {
            reusable.cloned().unwrap_or_else(|| {
                Arc::new(extract_source_line(term, line_index, columns, &mut hyperlink_pool))
            })
        };
        if blocks.len() < history_blocks {
            let shared = history.last().and_then(|row| row.with_same_style(term, line_index));
            history.push(shared.unwrap_or_else(|| HistoryRow { template: source_line(), text: None }));
            if history.len() == BLOCK_ROWS {
                blocks.push(LineBlock::History(std::mem::take(&mut history).into(), OnceLock::new()));
            }
            continue;
        }
        lines.push(source_line());
        if lines.len() == BLOCK_ROWS || buffer_index + 1 == total {
            let next = Vec::with_capacity(BLOCK_ROWS.min(total - buffer_index - 1));
            let block = std::mem::replace(&mut lines, next);
            blocks.push(LineBlock::Live(block.into()));
        }
    }

    let allocated_rows = total - reused_rows;
    let cursor_style = term.cursor_style();
    let cursor = SourceCursor {
        generation: cursor_generation,
        position: SourcePosition {
            column: grid.cursor.point.column.0.min(u32::MAX as usize) as u32,
            row: grid.cursor.point.line.0,
        },
        visible: term.mode().contains(TermMode::SHOW_CURSOR)
            && !matches!(cursor_style.shape, CursorShape::Hidden),
        shape: source_cursor_shape(cursor_style.shape),
        blinking: cursor_style.blinking,
        color: SourceColor::Named(SourceNamedColor::Cursor),
        screen,
    };

    let mut palette = [None; SOURCE_PALETTE_SLOTS];
    for (index, slot) in palette.iter_mut().enumerate() {
        *slot = term.colors()[index].map(SourceRgb::from);
    }

    SnapshotCapture {
        snapshot: ApplicationSnapshot {
            geometry,
            screen,
            viewport,
            history_evicted_total,
            scrolled_into_history_total: grid.scrolled_into_history_total(),
            lines: SnapshotLines { blocks, start, len: total },
            cursor,
            modes: SourceModes {
                bits: term.mode().bits() as u32,
            },
            palette: SourcePalette {
                generation: palette_generation,
                overrides: palette,
            },
            graphics: SourceGraphicsPlane::Unavailable,
            capabilities: SourceParserCapabilities::default(),
        },
        stats: SnapshotReuseStats {
            reused_rows,
            allocated_rows,
            shifted_by,
            full_fallback,
        },
    }
}

fn extract_source_line(
    term: &Term<PtyWriteCapture>,
    line_index: i32,
    columns: usize,
    hyperlink_pool: &mut HashMap<(String, String), Arc<SourceHyperlink>>,
) -> SourceLine {
    let grid = term.grid();
    let mut cells = Vec::with_capacity(columns);
    let mut prompt = false;
    for column in 0..columns {
        let cell = &grid[Point::new(Line(line_index), Column(column))];
        prompt |= marks_prompt(cell);
        cells.push(source_cell(cell, hyperlink_pool));
    }

    let wraps_to_next = columns > 0
        && grid[Point::new(Line(line_index), Column(columns - 1))]
            .flags
            .contains(Flags::WRAPLINE);

    SourceLine {
        cells: cells.into(),
        wraps_to_next,
        prompt,
    }
}

#[cfg(feature = "terminal-signals")]
fn marks_prompt(cell: &Cell) -> bool {
    cell.flags.contains(Flags::PROMPT)
}

#[cfg(not(feature = "terminal-signals"))]
fn marks_prompt(_cell: &Cell) -> bool {
    false
}

fn source_line_matches(
    term: &Term<PtyWriteCapture>,
    line_index: i32,
    columns: usize,
    source: &SourceLine,
) -> bool {
    if source.cells.len() != columns {
        return false;
    }
    let grid = term.grid();
    let wraps_to_next = columns > 0
        && grid[Point::new(Line(line_index), Column(columns - 1))]
            .flags
            .contains(Flags::WRAPLINE);
    if source.wraps_to_next != wraps_to_next {
        return false;
    }
    let prompt =
        (0..columns).any(|column| marks_prompt(&grid[Point::new(Line(line_index), Column(column))]));
    if source.prompt != prompt {
        return false;
    }

    source.cells.iter().enumerate().all(|(column, expected)| {
        let cell = &grid[Point::new(Line(line_index), Column(column))];
        cell.c == expected.base && source_style_matches(cell, expected)
    })
}

fn source_style_matches(cell: &Cell, source: &SourceCell) -> bool {
    if source.column_kind != source_column_kind(cell.flags)
        || source.fg != source_color(cell.fg)
        || source.bg != source_color(cell.bg)
        || source.attributes != source_attributes(cell.flags)
        || source.underline_style != source_underline_style(cell.flags)
        || source.underline_color != cell.underline_color().map(source_color)
    {
        return false;
    }

    let zero_width = cell.zerowidth().filter(|value| !value.is_empty());
    if source.zero_width.as_deref() != zero_width {
        return false;
    }

    match (cell.hyperlink(), source.hyperlink.as_deref()) {
        (None, None) => true,
        (Some(actual), Some(expected)) => {
            actual.id() == expected.id.as_ref() && actual.uri() == expected.uri.as_ref()
        }
        _ => false,
    }
}

fn source_cell(
    cell: &Cell,
    hyperlink_pool: &mut HashMap<(String, String), Arc<SourceHyperlink>>,
) -> SourceCell {
    let flags = cell.flags;
    let hyperlink = cell.hyperlink().map(|link| {
        let key = (link.id().to_owned(), link.uri().to_owned());
        Arc::clone(hyperlink_pool.entry(key.clone()).or_insert_with(|| {
            Arc::new(SourceHyperlink {
                id: Arc::from(key.0.as_str()),
                uri: Arc::from(key.1.as_str()),
            })
        }))
    });

    SourceCell {
        base: cell.c,
        zero_width: cell
            .zerowidth()
            .filter(|value| !value.is_empty())
            .map(Arc::from),
        column_kind: source_column_kind(flags),
        fg: source_color(cell.fg),
        bg: source_color(cell.bg),
        attributes: source_attributes(flags),
        underline_style: source_underline_style(flags),
        underline_color: cell.underline_color().map(source_color),
        hyperlink,
    }
}

fn source_column_kind(flags: Flags) -> SourceColumnKind {
    if flags.contains(Flags::LEADING_WIDE_CHAR_SPACER) {
        SourceColumnKind::LeadingWideSpacer
    } else if flags.contains(Flags::WIDE_CHAR_SPACER) {
        SourceColumnKind::WideContinuation
    } else if flags.contains(Flags::WIDE_CHAR) {
        SourceColumnKind::WideLead
    } else {
        SourceColumnKind::Narrow
    }
}

fn source_attributes(flags: Flags) -> SourceAttributes {
    SourceAttributes {
        bold: flags.contains(Flags::BOLD),
        dim: flags.contains(Flags::DIM),
        italic: flags.contains(Flags::ITALIC),
        inverse: flags.contains(Flags::INVERSE),
        hidden: flags.contains(Flags::HIDDEN),
        strike: flags.contains(Flags::STRIKEOUT),
    }
}

fn source_underline_style(flags: Flags) -> SourceUnderlineStyle {
    if flags.contains(Flags::UNDERCURL) {
        SourceUnderlineStyle::Curly
    } else if flags.contains(Flags::DOTTED_UNDERLINE) {
        SourceUnderlineStyle::Dotted
    } else if flags.contains(Flags::DASHED_UNDERLINE) {
        SourceUnderlineStyle::Dashed
    } else if flags.contains(Flags::DOUBLE_UNDERLINE) {
        SourceUnderlineStyle::Double
    } else if flags.contains(Flags::UNDERLINE) {
        SourceUnderlineStyle::Single
    } else {
        SourceUnderlineStyle::None
    }
}

pub(crate) fn source_color(color: Color) -> SourceColor {
    match color {
        Color::Named(named) => SourceColor::Named(source_named_color(named)),
        Color::Indexed(index) => SourceColor::Indexed(index),
        Color::Spec(rgb) => SourceColor::Rgb(rgb.into()),
    }
}

fn source_named_color(color: NamedColor) -> SourceNamedColor {
    match color {
        NamedColor::Black => SourceNamedColor::Black,
        NamedColor::Red => SourceNamedColor::Red,
        NamedColor::Green => SourceNamedColor::Green,
        NamedColor::Yellow => SourceNamedColor::Yellow,
        NamedColor::Blue => SourceNamedColor::Blue,
        NamedColor::Magenta => SourceNamedColor::Magenta,
        NamedColor::Cyan => SourceNamedColor::Cyan,
        NamedColor::White => SourceNamedColor::White,
        NamedColor::BrightBlack => SourceNamedColor::BrightBlack,
        NamedColor::BrightRed => SourceNamedColor::BrightRed,
        NamedColor::BrightGreen => SourceNamedColor::BrightGreen,
        NamedColor::BrightYellow => SourceNamedColor::BrightYellow,
        NamedColor::BrightBlue => SourceNamedColor::BrightBlue,
        NamedColor::BrightMagenta => SourceNamedColor::BrightMagenta,
        NamedColor::BrightCyan => SourceNamedColor::BrightCyan,
        NamedColor::BrightWhite => SourceNamedColor::BrightWhite,
        NamedColor::Foreground => SourceNamedColor::Foreground,
        NamedColor::Background => SourceNamedColor::Background,
        NamedColor::Cursor => SourceNamedColor::Cursor,
        NamedColor::DimBlack => SourceNamedColor::DimBlack,
        NamedColor::DimRed => SourceNamedColor::DimRed,
        NamedColor::DimGreen => SourceNamedColor::DimGreen,
        NamedColor::DimYellow => SourceNamedColor::DimYellow,
        NamedColor::DimBlue => SourceNamedColor::DimBlue,
        NamedColor::DimMagenta => SourceNamedColor::DimMagenta,
        NamedColor::DimCyan => SourceNamedColor::DimCyan,
        NamedColor::DimWhite => SourceNamedColor::DimWhite,
        NamedColor::BrightForeground => SourceNamedColor::BrightForeground,
        NamedColor::DimForeground => SourceNamedColor::DimForeground,
    }
}

fn source_cursor_shape(shape: CursorShape) -> SourceCursorShape {
    match shape {
        CursorShape::Block => SourceCursorShape::Block,
        CursorShape::Underline => SourceCursorShape::Underline,
        CursorShape::Beam => SourceCursorShape::Beam,
        CursorShape::HollowBlock => SourceCursorShape::HollowBlock,
        CursorShape::Hidden => SourceCursorShape::Hidden,
    }
}

fn buffer_index_to_line_index(buffer_index: usize, history_size: usize) -> i32 {
    if buffer_index < history_size {
        -((history_size - buffer_index) as i32)
    } else {
        (buffer_index - history_size) as i32
    }
}

