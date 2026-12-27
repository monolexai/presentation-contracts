use alacritty_terminal::grid::{Dimensions, Grid, Row};
use alacritty_terminal::index::{Column, Line};
use alacritty_terminal::term::cell::{Cell, Flags, Hyperlink};
use alacritty_terminal::term::TermMode;
use alacritty_terminal::vte::ansi::{
    CharsetIndex, Color, CursorShape, CursorStyle, KeyboardModes, NamedColor, StandardCharset,
};
use crate::AtomicState;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Seed {
    pub bytes: Vec<u8>,
    pub preceding_char: Option<char>,
    pub left_out: usize,
    pub approximations: Vec<&'static str>,
}

const READ_AT_ONCE: usize = 64 * 1024 * 1024;

const PEN_FLAGS: Flags = Flags::INVERSE
    .union(Flags::BOLD)
    .union(Flags::ITALIC)
    .union(Flags::DIM)
    .union(Flags::HIDDEN)
    .union(Flags::STRIKEOUT)
    .union(Flags::ALL_UNDERLINES);

const CHARSETS: [(CharsetIndex, u8); 4] = [
    (CharsetIndex::G0, b'('),
    (CharsetIndex::G1, b')'),
    (CharsetIndex::G2, b'*'),
    (CharsetIndex::G3, b'+'),
];

pub fn console_reply(state: &AtomicState, query: &[u8]) -> Option<String> {
    let term = state.term();
    let grid = term.grid();
    let mode = |flag| if term.mode().contains(flag) { 1 } else { 2 };
    Some(match query {
        b"\x1b[?6n" => {
            let point = grid.cursor.point;
            format!("\x1b[?{};{};1R", point.line.0 + 1, point.column.0 + 1)
        }
        b"\x1b[18t" => format!("\x1b[8;{};{}t", grid.screen_lines(), grid.columns()),
        b"\x1b[?2004$p" => format!("\x1b[?2004;{}$y", mode(TermMode::BRACKETED_PASTE)),
        b"\x1b[?2027$p" => format!("\x1b[?2027;{}$y", mode(TermMode::CLUSTERS)),
        b"\x1bP$qm\x1b\\" => {
            let sgr = Writer::default().sgr(&Pen::of(&grid.cursor.template));
            format!("\x1bP1$r{sgr}m\x1b\\")
        }
        _ => return None,
    })
}

pub fn seed(state: &AtomicState) -> Option<Seed> {
    if !state.holds_no_input() {
        return None;
    }
    let mut history = usize::MAX;
    loop {
        let (seed, drawn) = seed_with(state, history);
        if seed.bytes.len() <= READ_AT_ONCE || drawn == 0 {
            return Some(seed);
        }
        history = (drawn as u128 * READ_AT_ONCE as u128 / seed.bytes.len() as u128 * 15 / 16) as usize;
    }
}

fn seed_with(state: &AtomicState, most_history: usize) -> (Seed, usize) {
    let term = state.term();
    let mode = *term.mode();
    let alt = mode.contains(TermMode::ALT_SCREEN);
    let fitted;
    let (primary, alternate) = if alt {
        let (kept, shown) = (term.inactive_grid(), term.grid());
        let (lines, columns) = (shown.screen_lines(), shown.columns());
        fitted = (kept.screen_lines() != lines || kept.columns() != columns).then(|| {
            let mut grid = kept.clone();
            grid.resize(true, lines, columns);
            grid
        });
        (fitted.as_ref().unwrap_or(kept), shown)
    } else {
        (term.grid(), term.inactive_grid())
    };
    let (primary_stack, alternate_stack) = if alt {
        (term.inactive_keyboard_mode_stack(), term.keyboard_mode_stack())
    } else {
        (term.keyboard_mode_stack(), term.inactive_keyboard_mode_stack())
    };
    let history = primary.history_size().min(most_history);
    let mut w = Writer::default();
    w.widths(mode);
    if alt {
        w.draw(primary, history);
        if primary.saved_cursor != primary.cursor {
            w.approximate("primary_saved_cursor");
        }
        w.cursor(primary, 0);
        w.kitty_stack(primary_stack);
        w.raw(b"\x1b[?1049h");
        w.plain();
        w.raw(b"\x1b[2J\x1b[H");
        w.draw(alternate, 0);
        w.saved_cursor(alternate);
        w.kitty_stack(alternate_stack);
    } else {
        if !is_default_cursor(&alternate.saved_cursor) || !alternate_stack.is_empty() {
            w.raw(b"\x1b[?1049h");
            w.saved_cursor(alternate);
            w.kitty_stack(alternate_stack);
            w.plain();
            w.raw(b"\x1b[?1049l");
        }
        w.draw(primary, history);
        w.saved_cursor(primary);
        w.kitty_stack(primary_stack);
    }
    let shown = term.grid();
    let region = term.scroll_region().clone();
    let screen = shown.screen_lines() as i32;
    if region.start.0 != 0 || region.end.0 != screen {
        let top = region.start.0 + 1;
        let bottom = if region.end.0 < screen { region.end.0 } else { region.end.0.max(top + 1) };
        w.raw(format!("\x1b[{top};{bottom}r").as_bytes());
    }
    w.tab_stops(term);
    w.palette(term);
    w.titles(term.title_stack(), term.title());
    w.cursor_style(state.cursor_style(), term.program_cursor_style());
    w.modes(mode);
    let origin = if mode.contains(TermMode::ORIGIN) {
        w.raw(b"\x1b[?6h");
        let line = shown.cursor.point.line;
        if line < region.start || line >= region.end {
            w.approximate("origin_cursor");
        }
        region.start.0
    } else {
        0
    };
    w.cursor(shown, origin);
    if term.active_charset() == CharsetIndex::G1 {
        w.raw(b"\x0e");
    }
    if mode.contains(TermMode::INSERT) {
        w.raw(b"\x1b[4h");
    }
    if !mode.contains(TermMode::LINE_WRAP) {
        w.raw(b"\x1b[?7l");
    }
    let wanted = kitty_bits(mode);
    let top = term.keyboard_mode_stack().last().map_or(0, |modes| modes.bits());
    if wanted != top {
        w.raw(format!("\x1b[={wanted};1u").as_bytes());
    }
    w.clusters(mode.contains(TermMode::CLUSTERS));
    (Seed { bytes: w.out, preceding_char: state.preceding_char(), left_out: primary.history_size() - history,
        approximations: w.approximations }, history)
}

fn kitty_bits(mode: TermMode) -> u8 {
    let mut modes = KeyboardModes::empty();
    for (term, keyboard) in [
        (TermMode::DISAMBIGUATE_ESC_CODES, KeyboardModes::DISAMBIGUATE_ESC_CODES),
        (TermMode::REPORT_EVENT_TYPES, KeyboardModes::REPORT_EVENT_TYPES),
        (TermMode::REPORT_ALTERNATE_KEYS, KeyboardModes::REPORT_ALTERNATE_KEYS),
        (TermMode::REPORT_ALL_KEYS_AS_ESC, KeyboardModes::REPORT_ALL_KEYS_AS_ESC),
        (TermMode::REPORT_ASSOCIATED_TEXT, KeyboardModes::REPORT_ASSOCIATED_TEXT),
    ] {
        if mode.contains(term) {
            modes |= keyboard;
        }
    }
    modes.bits()
}

fn is_default_cell(cell: &Cell) -> bool {
    cell.c == ' '
        && cell.fg == Color::Named(NamedColor::Foreground)
        && cell.bg == Color::Named(NamedColor::Background)
        && cell.flags.is_empty()
        && cell.zerowidth().is_none_or(<[char]>::is_empty)
        && cell.underline_color().is_none()
        && cell.hyperlink().is_none()
}

fn is_erased(cell: &Cell) -> bool {
    cell.c == ' '
        && cell.fg == Color::Named(NamedColor::Foreground)
        && cell.flags.is_empty()
        && cell.zerowidth().is_none_or(<[char]>::is_empty)
        && cell.underline_color().is_none()
        && cell.hyperlink().is_none()
}

fn is_spacer_of(wide: &Cell, next: &Cell) -> bool {
    wide.flags.contains(Flags::WIDE_CHAR)
        && (next.c == ' ' || next.c == '\t')
        && next.flags - Flags::WRAPLINE - Flags::PROMPT == (wide.flags & PEN_FLAGS) | Flags::WIDE_CHAR_SPACER
        && next.zerowidth().is_none_or(<[char]>::is_empty)
        && Pen::of(next) == Pen::of(wide)
}

fn seed_link_id(id: &str) -> std::borrow::Cow<'_, str> {
    let generated = id.strip_suffix("_alacritty")
        .is_some_and(|number| !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit()));
    if generated { format!("{id}_seed").into() } else { id.into() }
}

fn blank_of(cell: &Cell) -> Cell {
    let mut blank = Cell { c: ' ', fg: cell.fg, bg: cell.bg, flags: cell.flags & PEN_FLAGS, extra: None };
    blank.set_underline_color(cell.underline_color());
    blank.set_hyperlink(cell.hyperlink());
    blank
}

fn is_default_cursor(cursor: &alacritty_terminal::grid::Cursor<Cell>) -> bool {
    cursor.point.line.0 == 0
        && cursor.point.column.0 == 0
        && !cursor.input_needs_wrap
        && CHARSETS.iter().all(|(index, _)| cursor.charsets[*index] == StandardCharset::Ascii)
        && Pen::of(&cursor.template) == Pen::default()
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Pen {
    fg: Color,
    bg: Color,
    flags: Flags,
    underline: Option<Color>,
    link: Option<Hyperlink>,
}

impl Default for Pen {
    fn default() -> Self {
        Self {
            fg: Color::Named(NamedColor::Foreground),
            bg: Color::Named(NamedColor::Background),
            flags: Flags::empty(),
            underline: None,
            link: None,
        }
    }
}

impl Pen {
    fn of(cell: &Cell) -> Self {
        Self {
            fg: cell.fg,
            bg: cell.bg,
            flags: cell.flags & PEN_FLAGS,
            underline: cell.underline_color(),
            link: cell.hyperlink(),
        }
    }

    fn same_sgr(&self, other: &Self) -> bool {
        self.fg == other.fg && self.bg == other.bg && self.flags == other.flags && self.underline == other.underline
    }
}

#[derive(Default)]
struct Writer {
    out: Vec<u8>,
    pen: Pen,
    charsets: [StandardCharset; 4],
    clusters: bool,
    joiner: bool,
    approximations: Vec<&'static str>,
}

impl Writer {
    fn raw(&mut self, bytes: &[u8]) {
        self.out.extend_from_slice(bytes);
    }

    fn approximate(&mut self, what: &'static str) {
        if !self.approximations.contains(&what) {
            self.approximations.push(what);
        }
    }

    fn goto(&mut self, line: i32, column: usize) {
        self.raw(format!("\x1b[{};{}H", line + 1, column + 1).as_bytes());
    }

    fn plain(&mut self) {
        self.pen(&Pen::default());
        self.charsets(&[StandardCharset::Ascii; 4]);
    }

    fn charsets(&mut self, wanted: &[StandardCharset; 4]) {
        for (slot, (_, intermediate)) in CHARSETS.iter().enumerate() {
            if self.charsets[slot] != wanted[slot] {
                let last = match wanted[slot] {
                    StandardCharset::Ascii => b'B',
                    StandardCharset::SpecialCharacterAndLineDrawing => b'0',
                };
                self.raw(&[0x1b, *intermediate, last]);
                self.charsets[slot] = wanted[slot];
            }
        }
    }

    fn cursor_charsets(&mut self, cursor: &alacritty_terminal::grid::Cursor<Cell>) {
        let wanted = [CharsetIndex::G0, CharsetIndex::G1, CharsetIndex::G2, CharsetIndex::G3]
            .map(|index| cursor.charsets[index]);
        self.charsets(&wanted);
    }

    fn sgr(&mut self, wanted: &Pen) -> String {
        let mut params = vec!["0".to_owned()];
        for (flag, param) in [(Flags::BOLD, "1"), (Flags::DIM, "2"), (Flags::ITALIC, "3"),
            (Flags::UNDERLINE, "4"), (Flags::DOUBLE_UNDERLINE, "4:2"), (Flags::UNDERCURL, "4:3"),
            (Flags::DOTTED_UNDERLINE, "4:4"), (Flags::DASHED_UNDERLINE, "4:5"), (Flags::INVERSE, "7"),
            (Flags::HIDDEN, "8"), (Flags::STRIKEOUT, "9")] {
            if wanted.flags.contains(flag) {
                params.push(param.to_owned());
            }
        }
        if let Some(fg) = self.color(wanted.fg, 30, 90, 38, NamedColor::Foreground) {
            params.push(fg);
        }
        if let Some(bg) = self.color(wanted.bg, 40, 100, 48, NamedColor::Background) {
            params.push(bg);
        }
        match wanted.underline {
            None => {}
            Some(Color::Indexed(index)) => params.push(format!("58;5;{index}")),
            Some(Color::Spec(rgb)) => params.push(format!("58;2;{};{};{}", rgb.r, rgb.g, rgb.b)),
            Some(Color::Named(_)) => self.approximate("color"),
        }
        params.join(";")
    }

    fn pen(&mut self, wanted: &Pen) {
        if !self.pen.same_sgr(wanted) {
            let sgr = self.sgr(wanted);
            self.raw(format!("\x1b[{sgr}m").as_bytes());
        }
        if self.pen.link != wanted.link {
            match &wanted.link {
                Some(link) => self.raw(format!("\x1b]8;id={};{}\x1b\\", seed_link_id(link.id()), link.uri()).as_bytes()),
                None => self.raw(b"\x1b]8;;\x1b\\"),
            }
        }
        self.pen = wanted.clone();
    }

    fn color(&mut self, color: Color, base: u16, bright: u16, extended: u16, default: NamedColor) -> Option<String> {
        match color {
            Color::Named(named) if named == default => None,
            Color::Named(named) if (named as usize) < 8 => Some((base + named as u16).to_string()),
            Color::Named(named) if (named as usize) < 16 => Some((bright + named as u16 - 8).to_string()),
            Color::Named(_) => {
                self.approximate("color");
                None
            }
            Color::Indexed(index) => Some(format!("{extended};5;{index}")),
            Color::Spec(rgb) => Some(format!("{extended};2;{};{};{}", rgb.r, rgb.g, rgb.b)),
        }
    }

    fn reprint(&mut self, cell: &Cell) {
        if cell.c == '\t' {
            self.approximate("tab_at_edge");
            let mut blank = cell.clone();
            blank.c = ' ';
            self.print(&blank);
        } else {
            self.print(cell);
        }
    }

    fn mark(&mut self, cell: &Cell) {
        if cell.flags.contains(Flags::PROMPT) {
            self.raw(b"\x1b]133;A\x1b\\");
        }
    }

    fn clusters(&mut self, on: bool) {
        if self.clusters != on {
            self.raw(if on { b"\x1b[?2027h" } else { b"\x1b[?2027l" });
            self.clusters = on;
        }
    }

    fn print(&mut self, cell: &Cell) {
        self.pen(&Pen::of(cell));
        let marks = cell.zerowidth().unwrap_or_default();
        if self.joiner || matches!(cell.c, '\u{1f3fb}'..='\u{1f3ff}') {
            self.clusters(false);
        }
        let mut utf8 = [0u8; 4];
        self.raw(cell.c.encode_utf8(&mut utf8).as_bytes());
        if !marks.is_empty() {
            self.clusters(cell.flags.contains(Flags::WIDE_CHAR));
        }
        for c in marks {
            self.raw(c.encode_utf8(&mut utf8).as_bytes());
        }
        self.joiner = marks.last() == Some(&'\u{200d}');
    }

    fn draw(&mut self, grid: &Grid<Cell>, history: usize) {
        let columns = grid.columns();
        let top = -(history as i32);
        let bottom = grid.screen_lines() as i32;
        let mut screen_line = 0i32;
        let mut wrapped_into = false;
        let mut leading_into: Option<&Cell> = None;
        for line in top..bottom {
            let row = &grid[Line(line)];
            let last = &row[Column(columns - 1)];
            let next_first = (line + 1 < bottom).then(|| &grid[Line(line + 1)][Column(0)]);
            let wraps = last.flags.contains(Flags::WRAPLINE) && next_first.is_some();
            if last.flags.contains(Flags::WRAPLINE) && next_first.is_none() {
                self.approximate("bottom_wrap");
            }
            let spacer_by_next = last.flags.contains(Flags::LEADING_WIDE_CHAR_SPACER)
                && wraps
                && next_first.is_some_and(|cell| cell.flags.contains(Flags::WIDE_CHAR));
            if spacer_by_next && last.c != ' ' {
                self.approximate("tab_at_edge");
            }
            if spacer_by_next && last.zerowidth().is_some_and(|marks| !marks.is_empty()) {
                self.approximate("spacer_marks");
            }
            if (0..columns - 1).any(|column| row[Column(column)].flags.contains(Flags::WRAPLINE)) {
                self.approximate("moved_wrap");
            }
            let end = if wraps {
                if spacer_by_next { columns - 1 } else { columns }
            } else {
                (0..columns).rev().find(|&column| !is_default_cell(&row[Column(column)])).map_or(0, |column| column + 1)
            };
            if wrapped_into {
                if let Some(spacer) = leading_into {
                    let mut wide = row[Column(0)].clone();
                    wide.fg = spacer.fg;
                    wide.bg = spacer.bg;
                    wide.flags = (spacer.flags & PEN_FLAGS) | Flags::WIDE_CHAR;
                    wide.set_underline_color(spacer.underline_color());
                    wide.set_hyperlink(spacer.hyperlink());
                    self.print(&wide);
                    self.pen(&Pen::default());
                    self.raw(b"\x1b[K");
                    self.goto(screen_line, 0);
                    self.raw(b"\x1b[2X");
                } else {
                    self.pen(&Pen::default());
                    self.raw(b" ");
                    self.goto(screen_line, 0);
                }
            }
            let mut tabs = self.draw_row(row, columns, end, screen_line, wraps);
            if !tabs.is_empty() {
                let edge = wraps && tabs.last() == Some(&(columns - 1));
                if edge {
                    tabs.pop();
                    self.approximate("tab_at_edge");
                }
                for &column in &tabs {
                    self.goto(screen_line, column);
                    self.raw(b"\t");
                }
                if end < columns {
                    self.goto(screen_line, end);
                } else if wraps {
                    self.pending_wrap(row, columns, screen_line, true);
                }
            }
            if line + 1 < bottom {
                if wraps {
                    if screen_line + 1 < grid.screen_lines() as i32 {
                        screen_line += 1;
                    }
                } else {
                    self.pen(&Pen::default());
                    self.raw(b"\r\n");
                    if screen_line + 1 < grid.screen_lines() as i32 {
                        screen_line += 1;
                    }
                }
            }
            wrapped_into = wraps;
            leading_into = spacer_by_next.then_some(last);
        }
    }

    fn draw_row(&mut self, row: &Row<Cell>, columns: usize, end: usize, screen_line: i32, wraps: bool)
        -> Vec<usize> {
        let mut tabs = Vec::new();
        let mut column = 0;
        while column < end {
            let cell = &row[Column(column)];
            let structural = cell.flags - PEN_FLAGS - Flags::WRAPLINE - Flags::PROMPT;
            if !matches!(structural, s if s.is_empty() || s == Flags::WIDE_CHAR || s == Flags::WIDE_CHAR_SPACER
                || s == Flags::LEADING_WIDE_CHAR_SPACER) {
                self.approximate("cell_flags");
            }
            if cell.flags.contains(Flags::WIDE_CHAR) {
                if column + 1 >= columns {
                    self.approximate("wide_at_edge");
                    self.print(&blank_of(cell));
                    column += 1;
                    continue;
                }
                let next = &row[Column(column + 1)];
                self.mark(next);
                self.print(cell);
                if is_spacer_of(cell, next) {
                    if cell.zerowidth().is_some_and(|marks| !marks.is_empty()) && column + 2 < columns {
                        self.goto(screen_line, column + 2);
                    }
                    if next.c == '\t' {
                        tabs.push(column + 1);
                    }
                    column += 2;
                    continue;
                }
                if next.flags.contains(Flags::WIDE_CHAR_SPACER) {
                    self.approximate("spacer_pen");
                    column += 2;
                    continue;
                }
                self.goto(screen_line, column + 1);
                self.erase(next.bg);
                column += 1;
                continue;
            }
            if cell.flags.contains(Flags::WIDE_CHAR_SPACER) {
                let previous = column.checked_sub(1).map(|at| &row[Column(at)]);
                let Some(previous) = previous.filter(|previous| {
                    !previous.flags.intersects(Flags::WIDE_CHAR | Flags::WIDE_CHAR_SPACER
                        | Flags::LEADING_WIDE_CHAR_SPACER) && previous.c != '\t'
                }) else {
                    self.approximate("orphan_spacer");
                    self.print(&blank_of(cell));
                    column += 1;
                    continue;
                };
                if cell.zerowidth().is_some_and(|marks| !marks.is_empty()) {
                    self.approximate("spacer_marks");
                }
                self.goto(screen_line, column - 1);
                let mut wide = cell.clone();
                wide.c = '\u{4e00}';
                self.print(&wide);
                self.goto(screen_line, column - 1);
                self.erase(previous.bg);
                if !is_erased(previous) {
                    self.print(previous);
                }
                if cell.c == '\t' {
                    tabs.push(column);
                }
                column += 1;
                if column < columns {
                    self.goto(screen_line, column);
                } else if wraps {
                    self.approximate("orphan_spacer");
                }
                continue;
            }
            if cell.flags.contains(Flags::LEADING_WIDE_CHAR_SPACER) {
                self.approximate("leading_spacer");
                self.print(&blank_of(cell));
            } else if cell.c == '\t' {
                let mut blank = cell.clone();
                blank.c = ' ';
                self.mark(cell);
                self.print(&blank);
                tabs.push(column);
            } else {
                self.mark(cell);
                self.print(cell);
            }
            column += 1;
        }
        tabs
    }

    fn erase(&mut self, bg: Color) {
        self.pen(&Pen { bg, ..Pen::default() });
        self.raw(b"\x1b[X");
    }

    fn pending_wrap(&mut self, row: &Row<Cell>, columns: usize, screen_line: i32, rewraps: bool) {
        let at = columns - 1;
        let last = &row[Column(at)];
        if last.flags.contains(Flags::WRAPLINE) && !rewraps {
            self.approximate("pending_wrap");
        }
        let base = if last.flags.contains(Flags::WIDE_CHAR_SPACER) {
            match at.checked_sub(1) {
                Some(before) if is_spacer_of(&row[Column(before)], last) => {
                    if last.c == '\t' {
                        self.approximate("tab_at_edge");
                    }
                    before
                }
                _ => {
                    self.approximate("pending_wrap");
                    self.goto(screen_line, at);
                    return;
                }
            }
        } else if last.flags.intersects(Flags::WIDE_CHAR | Flags::LEADING_WIDE_CHAR_SPACER) {
            self.approximate("pending_wrap");
            self.goto(screen_line, at);
            return;
        } else {
            at
        };
        self.goto(screen_line, base);
        self.charsets(&[StandardCharset::Ascii; 4]);
        if base < at {
            self.raw(b"\x1b[2X");
        }
        self.reprint(&row[Column(base)]);
    }

    fn cursor(&mut self, grid: &Grid<Cell>, origin: i32) {
        let cursor = &grid.cursor;
        self.place(grid, cursor.point.line.0, cursor.point.column.0, cursor.input_needs_wrap, origin);
        self.pen(&Pen::of(&cursor.template));
        self.cursor_charsets(cursor);
    }

    fn place(&mut self, grid: &Grid<Cell>, line: i32, column: usize, pending_wrap: bool, origin: i32) {
        if pending_wrap && column + 1 != grid.columns() {
            self.approximate("pending_wrap");
            self.goto(line - origin, column);
        } else if pending_wrap {
            self.pending_wrap(&grid[Line(line)], grid.columns(), line - origin, false);
        } else {
            self.goto(line - origin, column);
        }
    }

    fn saved_cursor(&mut self, grid: &Grid<Cell>) {
        let saved = &grid.saved_cursor;
        if is_default_cursor(saved) {
            return;
        }
        self.place(grid, saved.point.line.0, saved.point.column.0, saved.input_needs_wrap, 0);
        self.pen(&Pen::of(&saved.template));
        self.cursor_charsets(saved);
        self.raw(b"\x1b7");
        self.plain();
    }

    fn kitty_stack(&mut self, stack: &[KeyboardModes]) {
        const KEYBOARD_MODE_STACK_MAX_DEPTH: usize = 4096;
        if stack.len() > KEYBOARD_MODE_STACK_MAX_DEPTH {
            self.approximate("kitty_stack");
        }
        for modes in stack.iter().take(KEYBOARD_MODE_STACK_MAX_DEPTH) {
            self.raw(format!("\x1b[>{}u", modes.bits()).as_bytes());
        }
    }

    fn tab_stops(&mut self, term: &alacritty_terminal::Term<crate::PtyWriteCapture>) {
        let columns = term.columns();
        let default = (0..columns).all(|column| term.is_tab_stop(Column(column)) == (column % 8 == 0));
        if default {
            return;
        }
        self.raw(b"\x1b[3g");
        for column in (0..columns).filter(|&column| term.is_tab_stop(Column(column))) {
            self.goto(0, column);
            self.raw(b"\x1bH");
        }
    }

    fn palette(&mut self, term: &alacritty_terminal::Term<crate::PtyWriteCapture>) {
        let colors = term.colors();
        for index in 0..=NamedColor::Cursor as usize {
            let Some(rgb) = colors[index] else { continue };
            let spec = format!("rgb:{:02x}/{:02x}/{:02x}", rgb.r, rgb.g, rgb.b);
            let osc = match index {
                index if index < 256 => format!("4;{index};{spec}"),
                index => format!("{};{spec}", 10 + index - NamedColor::Foreground as usize),
            };
            self.raw(format!("\x1b]{osc}\x1b\\").as_bytes());
        }
    }

    fn titles(&mut self, stack: &[Option<String>], title: Option<&str>) {
        let mut current: Option<String> = None;
        for entry in stack {
            match entry {
                Some(text) => {
                    if current.as_deref() != Some(text.as_str()) {
                        self.raw(format!("\x1b]2;{text}\x1b\\").as_bytes());
                        current = Some(text.clone());
                    }
                }
                None if current.is_some() => self.approximate("title_none"),
                None => {}
            }
            self.raw(b"\x1b[22t");
        }
        match title {
            Some(text) if current.as_deref() != Some(text) => {
                self.raw(format!("\x1b]2;{text}\x1b\\").as_bytes());
            }
            None if current.is_some() => self.approximate("title_none"),
            _ => {}
        }
    }

    fn cursor_style(&mut self, decscusr: u8, style: Option<CursorStyle>) {
        let mut current = None;
        if decscusr != 0 {
            self.raw(format!("\x1b[{decscusr} q").as_bytes());
            let shape = match decscusr {
                1 | 2 => CursorShape::Block,
                3 | 4 => CursorShape::Underline,
                _ => CursorShape::Beam,
            };
            current = Some(CursorStyle { shape, blinking: decscusr % 2 == 1 });
        }
        let Some(wanted) = style else {
            if current.is_some() {
                self.approximate("cursor_style");
            }
            return;
        };
        if current == Some(wanted) {
            return;
        }
        let base = current.unwrap_or_default();
        if wanted.shape != base.shape || current.is_none() {
            let code = match wanted.shape {
                CursorShape::Block => Some('0'),
                CursorShape::Beam => Some('1'),
                CursorShape::Underline => Some('2'),
                _ => None,
            };
            match code {
                Some(code) => self.raw(format!("\x1b]50;CursorShape={code}\x1b\\").as_bytes()),
                None => self.approximate("cursor_shape"),
            }
        }
        if wanted.blinking != base.blinking || current.is_none() {
            self.raw(if wanted.blinking { b"\x1b[?12h" } else { b"\x1b[?12l" });
        }
    }

    fn widths(&mut self, mode: TermMode) {
        self.clusters(true);
        if mode.contains(TermMode::WINDOWS_KEYS) {
            self.raw(b"\x1b[?9001h");
        }
    }

    fn modes(&mut self, mode: TermMode) {
        for (flag, on, off, default_on) in [
            (TermMode::APP_CURSOR, "\x1b[?1h", "", false),
            (TermMode::APP_KEYPAD, "\x1b=", "", false),
            (TermMode::SHOW_CURSOR, "", "\x1b[?25l", true),
            (TermMode::MOUSE_REPORT_CLICK, "\x1b[?1000h", "", false),
            (TermMode::MOUSE_DRAG, "\x1b[?1002h", "", false),
            (TermMode::MOUSE_MOTION, "\x1b[?1003h", "", false),
            (TermMode::BRACKETED_PASTE, "\x1b[?2004h", "", false),
            (TermMode::SGR_MOUSE, "\x1b[?1006h", "", false),
            (TermMode::UTF8_MOUSE, "\x1b[?1005h", "", false),
            (TermMode::FOCUS_IN_OUT, "\x1b[?1004h", "", false),
            (TermMode::ALTERNATE_SCROLL, "", "\x1b[?1007l", true),
            (TermMode::URGENCY_HINTS, "", "\x1b[?1042l", true),
            (TermMode::LINE_FEED_NEW_LINE, "\x1b[20h", "", false),
            (TermMode::REPORT_SCHEME, "\x1b[?2031h", "", false),
        ] {
            let set = mode.contains(flag);
            if set && !default_on {
                self.raw(on.as_bytes());
            } else if !set && default_on {
                self.raw(off.as_bytes());
            }
        }
    }
}
