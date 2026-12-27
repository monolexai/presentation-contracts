use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use alacritty_terminal::grid::{Dimensions, Row};
use alacritty_terminal::index::Line;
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

impl SourceCursorShape {
    pub(super) fn number(self) -> u8 {
        match self {
            Self::Block | Self::Hidden => 0,
            Self::Underline => 1,
            Self::Beam => 2,
            Self::HollowBlock => 3,
        }
    }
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

const BLOCK_ROWS: usize = 32;

const WIDE: char = '\u{1}';
const EDGE: char = '\u{2}';

#[derive(Debug, PartialEq, Eq)]
struct StyleRun {
    cells: u16,
    style: SourceCell,
}

#[derive(Debug, PartialEq, Eq)]
struct RowStyle {
    runs: Box<[StyleRun]>,
    wraps_to_next: bool,
    prompt: bool,
}

#[derive(Debug, PartialEq, Eq)]
struct PackedRow {
    text: Box<str>,
    style: Arc<RowStyle>,
}

fn same_look(a: &SourceCell, b: &SourceCell) -> bool {
    a.fg == b.fg && a.bg == b.bg && a.attributes == b.attributes
        && a.underline_style == b.underline_style && a.underline_color == b.underline_color
        && a.zero_width == b.zero_width && a.hyperlink == b.hyperlink
}

impl PackedRow {
    fn of(row: &Row<Cell>, previous: Option<&Self>,
        hyperlink_pool: &mut HashMap<(String, String), Arc<SourceHyperlink>>) -> Self {
        let halves = Flags::WIDE_CHAR | Flags::WIDE_CHAR_SPACER | Flags::LEADING_WIDE_CHAR_SPACER;
        let kind_at = |column: usize| row.stored().get(column).map(|cell| source_column_kind(cell.flags));
        let mut text = String::with_capacity(row.len());
        let mut runs: Vec<StyleRun> = Vec::with_capacity(4);
        let mut prompt = false;
        let mut before: Option<&Cell> = None;
        for (column, cell) in row.stored().iter().enumerate() {
            prompt |= marks_prompt(cell);
            let unchanged = before.is_some_and(|before| {
                cell.flags - halves == before.flags - halves && cell.fg == before.fg
                    && cell.bg == before.bg && cell.extra == before.extra
            });
            before = Some(cell);
            let (base, column_kind) = match source_column_kind(cell.flags) {
                SourceColumnKind::Narrow => (cell.c, SourceColumnKind::Narrow),
                SourceColumnKind::WideLead if kind_at(column + 1) == Some(SourceColumnKind::WideContinuation)
                    && row.stored()[column + 1].c == ' ' => (cell.c, SourceColumnKind::Narrow),
                SourceColumnKind::WideContinuation if cell.c == ' ' && column > 0
                    && kind_at(column - 1) == Some(SourceColumnKind::WideLead) => (WIDE, SourceColumnKind::Narrow),
                SourceColumnKind::LeadingWideSpacer if cell.c == ' ' => (EDGE, SourceColumnKind::Narrow),
                kind => (cell.c, kind),
            };
            text.push(base);
            match runs.last_mut() {
                Some(run) if run.style.column_kind == column_kind
                    && (unchanged || same_look(&run.style, &source_cell(cell, hyperlink_pool))) => run.cells += 1,
                _ => runs.push(StyleRun {
                    cells: 1,
                    style: SourceCell { base: ' ', column_kind, ..source_cell(cell, hyperlink_pool) },
                }),
            }
        }
        let omitted = row.len() - row.stored().len();
        if let Some((run, last)) = runs.last_mut().zip(row.last()).filter(|_| omitted > 0) {
            run.cells += omitted as u16;
            if last.c != ' ' {
                text.extend(std::iter::repeat_n(last.c, omitted));
            }
        }
        let wraps_to_next = row.last().is_some_and(|cell| cell.flags.contains(Flags::WRAPLINE));
        let style = RowStyle { runs: runs.into(), wraps_to_next, prompt };
        text.truncate(text.trim_end_matches(' ').len());
        Self {
            text: text.into_boxed_str(),
            style: match previous {
                Some(row) if *row.style == style => Arc::clone(&row.style),
                _ => Arc::new(style),
            },
        }
    }

    fn cells(&self) -> impl Iterator<Item = SourceCell> + '_ {
        let mut text = self.text.chars().chain(std::iter::repeat(' ')).peekable();
        self.style.runs.iter()
            .flat_map(|run| std::iter::repeat_n(&run.style, usize::from(run.cells)))
            .map(move |style| {
                let base = text.next().unwrap_or(' ');
                let (base, column_kind) = match base {
                    WIDE => (' ', SourceColumnKind::WideContinuation),
                    EDGE => (' ', SourceColumnKind::LeadingWideSpacer),
                    base if text.peek() == Some(&WIDE) => (base, SourceColumnKind::WideLead),
                    base => (base, style.column_kind),
                };
                SourceCell { base, column_kind, ..style.clone() }
            })
    }

    fn columns_until_repeated(&self) -> usize {
        let columns = self.style.runs.iter().map(|run| usize::from(run.cells)).sum();
        match self.style.runs.last() {
            Some(run) if !run.style.attributes.inverse => {
                (self.text.chars().count() + 1).max(columns + 1 - usize::from(run.cells)).min(columns)
            }
            _ => columns,
        }
    }

    fn expand(&self) -> Arc<SourceLine> {
        Arc::new(SourceLine {
            cells: self.cells().collect(),
            wraps_to_next: self.style.wraps_to_next,
            prompt: self.style.prompt,
        })
    }

    fn matches(&self, line: &SourceLine) -> bool {
        self.style.wraps_to_next == line.wraps_to_next && self.style.prompt == line.prompt
            && self.cells().eq(line.cells.iter().cloned())
    }
}

#[derive(Debug)]
struct LiveRow {
    row: PackedRow,
    line: OnceLock<Arc<SourceLine>>,
}

#[derive(Debug)]
enum LineBlock {
    Live(Arc<[Arc<LiveRow>]>),
    History(Arc<[PackedRow]>, OnceLock<Box<[Arc<SourceLine>]>>),
}

impl Clone for LineBlock {
    fn clone(&self) -> Self {
        match self {
            Self::Live(rows) => Self::Live(Arc::clone(rows)),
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
}

#[derive(Debug, Clone)]
pub struct SnapshotLines {
    blocks: Vec<LineBlock>,
    start: usize,
    len: usize,
    goes_on: bool,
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

    fn live_row(&self, index: usize) -> Option<&Arc<LiveRow>> {
        let at = self.start + index;
        match self.blocks.get(at / BLOCK_ROWS)? {
            LineBlock::Live(rows) => rows.get(at % BLOCK_ROWS),
            LineBlock::History(..) => None,
        }
    }

    fn packed(&self, index: usize) -> &PackedRow {
        let at = self.start + index;
        match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(rows) => &rows[at % BLOCK_ROWS].row,
            LineBlock::History(rows, _) => &rows[at % BLOCK_ROWS],
        }
    }

    pub(super) fn same_row(&self, index: usize, old: &Self, at: usize) -> bool {
        at < old.len && self.packed(index) == old.packed(at)
    }

    pub fn is_wrapped(&self, index: usize) -> bool {
        if index == 0 { self.goes_on } else { self.packed(index - 1).style.wraps_to_next }
    }

    pub fn matches_row(&self, index: usize, previous: &Arc<SourceLine>) -> bool {
        self.live_row(index).and_then(|row| row.line.get()).is_some_and(|line| Arc::ptr_eq(line, previous))
            || self.packed(index).matches(previous)
    }

    pub fn is_prompt(&self, index: usize) -> bool {
        self.packed(index).style.prompt
    }

    pub(super) fn has_links(&self, index: usize) -> bool {
        self.packed(index).style.runs.iter().any(|run| run.style.hyperlink.is_some())
    }

    pub(super) fn has_inverse(&self, index: usize) -> bool {
        self.packed(index).style.runs.iter().any(|run| run.style.attributes.inverse)
    }

    pub(super) fn held_bytes(&self, index: usize) -> usize {
        let row = self.packed(index);
        row.text.len() + size_of_val(&*row.style.runs)
    }

    pub fn append_row_text(&self, index: usize, text: &mut String) {
        self.packed(index).cells().for_each(|cell| cell.append_text(text));
    }

    pub(super) fn cells(&self, index: usize) -> Vec<SourceCell> {
        self.packed(index).cells().collect()
    }

    pub(super) fn cells_until_repeated(&self, index: usize) -> Vec<SourceCell> {
        let row = self.packed(index);
        row.cells().take(row.columns_until_repeated()).collect()
    }

    pub fn read_row(&self, index: usize) -> Arc<SourceLine> {
        match self.live_row(index) {
            Some(_) => Arc::clone(&self[index]),
            None => self.packed(index).expand(),
        }
    }

    pub fn from_row(&self, row: usize) -> Self {
        let first = self.start + row;
        Self {
            blocks: self.blocks[first / BLOCK_ROWS..].to_vec(),
            start: first % BLOCK_ROWS,
            len: self.len - row,
            goes_on: self.is_wrapped(row),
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
        match &self.blocks[at / BLOCK_ROWS] {
            LineBlock::Live(rows) => {
                let LiveRow { row, line } = &*rows[at % BLOCK_ROWS];
                line.get_or_init(|| row.expand())
            }
            LineBlock::History(rows, lines) => {
                &lines.get_or_init(|| rows.iter().map(PackedRow::expand).collect())[at % BLOCK_ROWS]
            }
        }
    }
}

impl PartialEq for SnapshotLines {
    fn eq(&self, other: &Self) -> bool {
        self.len == other.len && self.goes_on == other.goes_on && (0..self.len).all(|index| self.same_row(index, other, index))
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
    capture_rows(term, previous, cursor_generation, palette_generation, term.grid().history_size())
}

#[cfg(feature = "exact-cut")]
pub(super) fn capture_viewport(term: &Term<PtyWriteCapture>) -> ApplicationSnapshot {
    capture_rows(term, None, CursorGeneration::ZERO, PaletteGeneration::ZERO, 0).snapshot
}

fn capture_rows(
    term: &Term<PtyWriteCapture>,
    previous: Option<&ApplicationSnapshot>,
    cursor_generation: CursorGeneration,
    palette_generation: PaletteGeneration,
    history_size: usize,
) -> SnapshotCapture {
    let grid = term.grid();
    let columns = grid.columns();
    let viewport_rows = grid.screen_lines();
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
    let held = blocks.len() * BLOCK_ROWS - start;
    let history_blocks = (start + history_size) / BLOCK_ROWS;
    let mut history = Vec::<PackedRow>::new();
    let mut lines = Vec::with_capacity(BLOCK_ROWS.min(total - held));
    for buffer_index in held..total {
        let line_index = buffer_index_to_line_index(buffer_index, history_size);
        if blocks.len() < history_blocks {
            history.push(PackedRow::of(&grid[Line(line_index)], history.last(), &mut hyperlink_pool));
            if history.len() == BLOCK_ROWS {
                blocks.push(LineBlock::History(std::mem::take(&mut history).into(), OnceLock::new()));
            }
            continue;
        }
        let is_history = buffer_index < history_size;
        let reuse_index = if is_history {
            buffer_index.saturating_add(shift)
        } else {
            buffer_index
        };
        let candidate = base.and_then(|old| old.lines.live_row(reuse_index));
        let proven = candidate.filter(|_| is_history && reuse_index < proven_prefix);
        let line = proven.cloned().unwrap_or_else(|| {
            let near = candidate.or(lines.last()).map(|near| &near.row);
            let row = PackedRow::of(&grid[Line(line_index)], near, &mut hyperlink_pool);
            match candidate {
                Some(old) if old.row == row => Arc::clone(old),
                _ => Arc::new(LiveRow { row, line: OnceLock::new() }),
            }
        });
        lines.push(line);
        if lines.len() == BLOCK_ROWS || buffer_index + 1 == total {
            let next = Vec::with_capacity(BLOCK_ROWS.min(total - buffer_index - 1));
            let block = std::mem::replace(&mut lines, next);
            blocks.push(LineBlock::Live(block.into()));
        }
    }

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
            lines: SnapshotLines { blocks, start, len: total, goes_on: false },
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
            shifted_by,
            full_fallback,
        },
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

