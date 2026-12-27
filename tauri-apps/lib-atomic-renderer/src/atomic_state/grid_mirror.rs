use super::{AtomicState, ColorQuestion, EffectRecord};
use alacritty_terminal::grid::{Dimensions, Row};
use alacritty_terminal::index::{Column, Line, Point};
use alacritty_terminal::term::{cell::Cell, color::Colors, TermMode};
use alacritty_terminal::vte::ansi::{CursorShape, CursorStyle, Rgb};
use serde::{Deserialize, Serialize};

#[derive(Default)]
pub struct GridPublisher {
    previous: Vec<Vec<Cell>>,
    history: usize,
    scrolled: u64,
    alternate: bool,
    styles: Vec<Cell>,
    whole: Vec<Cell>,
}

#[derive(Serialize, Deserialize)]
struct Header {
    cols: u16,
    rows: u16,
    history: usize,
    scrollback: usize,
    scrolled: u64,
    evicted: u64,
    shift: usize,
    reset: bool,
    mode: u32,
    x: usize,
    y: i32,
    shape: u8,
    blink: bool,
    style: u8,
    title: Option<String>,
    palette: Vec<(usize, Rgb)>,
    effects: Vec<EffectRecord>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    questions: Vec<ColorQuestion>,
    styles: Vec<Cell>,
}

#[inline(always)]
fn same_style(a: &Cell, b: &Cell) -> bool {
    a.fg == b.fg && a.bg == b.bg && a.flags == b.flags && a.extra == b.extra
}

#[inline(always)]
fn encode_row(bytes: &mut Vec<u8>, styles: &mut Vec<Cell>, row: i32, cells: &[Cell], old: &[Cell]) {
    let mut col = 0;
    while col < cells.len() {
        let first = &cells[col];
        if old.get(col) == Some(first) {
            col += 1;
            continue;
        }
        let start = col;
        let style = styles.iter().position(|cell| same_style(first, cell)).unwrap_or_else(|| {
            styles.push(Cell { c: ' ', ..first.clone() });
            styles.len() - 1
        });
        bytes.extend_from_slice(&row.to_le_bytes());
        bytes.extend_from_slice(&(start as u16).to_le_bytes());
        bytes.extend_from_slice(&(style as u32).to_le_bytes());
        let at = bytes.len();
        bytes.extend_from_slice(&[0; 4]);
        for cell in &cells[start..] {
            if !same_style(first, cell) || old.get(col) == Some(cell) { break; }
            let c = cell.c;
            if c.is_ascii() {
                bytes.push(c as u8);
            } else {
                let mut buf = [0; 4];
                bytes.extend_from_slice(c.encode_utf8(&mut buf).as_bytes());
            }
            col += 1;
        }
        let len = (bytes.len() - at - 4) as u32;
        bytes[at..at+4].copy_from_slice(&len.to_le_bytes());
    }
}

fn whole_row<'a>(row: &'a Row<Cell>, whole: &'a mut Vec<Cell>) -> &'a [Cell] {
    if row.stored().len() == row.len() { return row.stored(); }
    whole.clear();
    whole.extend(row.cells().cloned());
    whole
}

impl GridPublisher {
    pub fn project(&mut self, state: &AtomicState, effects: Vec<EffectRecord>) -> Result<Vec<u8>, String> {
        let term = state.term();
        let grid = term.grid();
        let (cols, rows) = state.geometry();
        let history = grid.history_size();
        let scrolled = grid.scrolled_into_history_total();
        let alternate = term.mode().contains(TermMode::ALT_SCREEN);
        let shift = scrolled.saturating_sub(self.scrolled) as usize;
        let reset = self.previous.len() != rows as usize
            || self.previous.first().is_none_or(|line| line.len() != cols as usize)
            || alternate != self.alternate || scrolled < self.scrolled
            || history < self.history.min(state.scrollback_lines())
            || history > self.history.saturating_add(shift);
        let moved = if reset { 0 } else { shift.min(history) };
        let changed_history = if reset { history } else { moved };
        let mut data = Vec::with_capacity((changed_history + shift.min(rows as usize)) * (cols as usize + 14));
        self.styles.clear();
        for line in -(changed_history as i32)..0 {
            let row = &grid[Line(line)];
            let old = if reset { None } else { self.previous.get((shift as i64 + line as i64) as usize) };
            if old.is_none_or(|previous| !row.cells().eq(previous)) {
                encode_row(&mut data, &mut self.styles, line, whole_row(row, &mut self.whole), &[]);
            }
        }
        if reset {
            self.previous.clear();
            self.previous.resize_with(rows as usize, Vec::new);
        } else {
            let count = shift.min(rows as usize);
            self.previous.rotate_left(count);
            for row in self.previous.iter_mut().rev().take(count) { row.clear(); }
        }
        for (row, old) in self.previous.iter_mut().enumerate() {
            let line = &grid[Line(row as i32)];
            if !line.cells().eq(old.iter()) {
                let cells = whole_row(line, &mut self.whole);
                if old.is_empty() {
                    encode_row(&mut data, &mut self.styles, row as i32, cells, &[]);
                } else {
                    encode_row(&mut data, &mut self.styles, row as i32, cells, old);
                }
                old.clear();
                old.extend_from_slice(cells);
            }
        }
        self.scrolled = scrolled;
        self.history = history;
        self.alternate = alternate;
        let cursor = term.cursor_style();
        let header = Header {
            cols, rows, history, scrollback: state.scrollback_lines(), scrolled, evicted: term.history_evicted_total(),
            shift: if reset { 0 } else { shift }, reset, mode: term.mode().bits(),
            x: grid.cursor.point.column.0, y: grid.cursor.point.line.0,
            shape: match cursor.shape {
                CursorShape::Block => 0, CursorShape::Underline => 1, CursorShape::Beam => 2,
                CursorShape::HollowBlock => 3, CursorShape::Hidden => 4,
            },
            blink: cursor.blinking, style: state.cursor_style(), title: term.title().map(str::to_owned),
            palette: (0..super::SOURCE_PALETTE_SLOTS).filter_map(|i| term.colors()[i].map(|rgb| (i,rgb))).collect(),
            effects, questions: state.take_color_questions(), styles: std::mem::take(&mut self.styles),
        };
        let mut bytes = serde_json::to_vec(&header).map_err(|e| e.to_string())?;
        self.styles = header.styles;
        bytes.push(b'\n');
        bytes.extend_from_slice(&data);
        Ok(bytes)
    }
}

impl AtomicState {
    pub fn take_color_questions(&self) -> Vec<ColorQuestion> {
        self.reducer.take_color_questions()
    }

    pub fn drain_grid_effects(&self) -> Vec<EffectRecord> {
        let mut effects = self.take_immediate_effects();
        effects.extend(self.reducer.take_commit_effects().entries.iter().cloned());
        effects.sort_by_key(|entry| entry.sequence);
        effects
    }

    pub fn apply_grid(&mut self, bytes: &[u8]) -> Result<(), String> {
        let split = bytes.iter().position(|b| *b == b'\n').ok_or("grid_header_missing")?;
        let h: Header = serde_json::from_slice(&bytes[..split]).map_err(|e| e.to_string())?;
        let mut data = &bytes[split+1..];
        let mode = TermMode::from_bits_retain(h.mode);
        let mut colors = Colors::default();
        for (index, color) in h.palette { colors[index] = Some(color); }
        let shape = match h.shape {
            1 => CursorShape::Underline, 2 => CursorShape::Beam, 3 => CursorShape::HollowBlock,
            4 => CursorShape::Hidden, _ => CursorShape::Block,
        };
        if self.geometry() != (h.cols, h.rows) {
            self.resize(h.cols, h.rows, self.epoch(), false);
        }
        if self.scrollback_lines() != h.scrollback { self.set_scrollback_lines(h.scrollback); }
        let term = &mut self.reducer.term;
        term.mirror_screen(mode, CursorStyle { shape, blinking: h.blink }, colors, h.title);
        let grid = term.grid_mut();
        if h.reset { grid.clear_history(); }
        let mut shift = h.shift.min(h.history + usize::from(h.rows));
        while shift > 0 {
            let step = shift.min(usize::from(h.rows));
            grid.scroll_up(&(Line(0)..Line(h.rows as i32)), step);
            shift -= step;
        }
        grid.mirror_history(h.history, h.scrolled);
        let mut written = 0;
        while !data.is_empty() {
            let record = data.get(..14).ok_or("grid_run_incomplete")?;
            let row = i32::from_le_bytes(record[..4].try_into().unwrap());
            let start = u16::from_le_bytes(record[4..6].try_into().unwrap()) as usize;
            let index = u32::from_le_bytes(record[6..10].try_into().unwrap()) as usize;
            let len = u32::from_le_bytes(record[10..].try_into().unwrap()) as usize;
            let style = h.styles.get(index).ok_or("grid_style_missing")?;
            data = &data[14..];
            let text = std::str::from_utf8(data.get(..len).ok_or("grid_text_incomplete")?).map_err(|e| e.to_string())?;
            data = &data[len..];
            if row < -(grid.history_size() as i32) || row >= h.rows as i32 { continue; }
            if row != written { grid.settle_row(Line(written)); }
            written = row;
            let line = &mut grid[Line(row)];
            if text.is_ascii() && style.extra.is_none() {
                for (cell, c) in line[Column(start)..Column(start + len)].iter_mut().zip(text.bytes()) {
                    *cell = Cell { c: c as char, ..style.clone() };
                }
            } else {
                for (offset, c) in text.chars().enumerate() {
                    line[Column(start + offset)] = Cell { c, ..style.clone() };
                }
            }
        }
        grid.settle_row(Line(written));
        grid.cursor.point = Point::new(Line(h.y), Column(h.x));
        term.set_history_evicted_total(h.evicted);
        self.reducer.mirror_effects(h.style, h.effects, h.questions);
        self.commit_gate.mark_pending();
        Ok(())
    }
}
