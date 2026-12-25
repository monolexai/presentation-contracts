pub mod ansi;

use lib_terminal_io::cursor::MoveTo;
use lib_terminal_io::style::{
    Attribute, Color, Print, ResetColor, SetAttribute, SetBackgroundColor, SetForegroundColor,
    SetUnderlineColor,
};
use lib_terminal_io::QueueableCommand;
use lib_atomic_renderer::{
    bg_flags, color_mode, content, fg_flags, DiffHint, GridUpdate, XtermCell,
};
use std::collections::HashMap;
use std::io::Write;

const COLOR_MODE_MASK: u32 = color_mode::CM_P16 | color_mode::CM_P256 | color_mode::CM_RGB;
const COLOR_DATA_MASK: u32 = 0x00FF_FFFF;

pub fn decode_color(packed: u32) -> Color {
    let mode = packed & COLOR_MODE_MASK;
    let data = packed & COLOR_DATA_MASK;
    match mode {
        color_mode::CM_P16 => match data as u8 {
            0 => Color::Black,
            1 => Color::DarkRed,
            2 => Color::DarkGreen,
            3 => Color::DarkYellow,
            4 => Color::DarkBlue,
            5 => Color::DarkMagenta,
            6 => Color::DarkCyan,
            7 => Color::Grey,
            8 => Color::DarkGrey,
            9 => Color::Red,
            10 => Color::Green,
            11 => Color::Yellow,
            12 => Color::Blue,
            13 => Color::Magenta,
            14 => Color::Cyan,
            15 => Color::White,
            _ => Color::Reset,
        },
        color_mode::CM_P256 => Color::AnsiValue(data as u8),
        color_mode::CM_RGB => Color::Rgb {
            r: ((data >> 16) & 0xFF) as u8,
            g: ((data >> 8) & 0xFF) as u8,
            b: (data & 0xFF) as u8,
        },
        _ => Color::Reset,
    }
}

pub fn render_cell<W: Write>(w: &mut W, cell: &XtermCell) -> u32 {
    let width = (cell.content >> content::WIDTH_SHIFT) & 0x3;
    if width == 0 {
        return 0;
    }

    let _ = w.queue(SetForegroundColor(decode_color(cell.fg)));
    let _ = w.queue(SetBackgroundColor(decode_color(cell.bg)));
    if (cell.fg & fg_flags::INVERSE) != 0 {
        let _ = w.queue(SetAttribute(Attribute::Reverse));
    }

    if (cell.fg & fg_flags::BOLD) != 0 {
        let _ = w.queue(SetAttribute(Attribute::Bold));
    }
    if (cell.bg & bg_flags::ITALIC) != 0 {
        let _ = w.queue(SetAttribute(Attribute::Italic));
    }
    if (cell.bg & bg_flags::DIM) != 0 {
        let _ = w.queue(SetAttribute(Attribute::Dim));
    }
    if (cell.fg & fg_flags::UNDERLINE) != 0 || cell.underline_style > 0 {
        let _ = match cell.underline_style {
            2 => w.queue(SetAttribute(Attribute::DoubleUnderlined)),
            3 => w.queue(SetAttribute(Attribute::Undercurled)),
            4 => w.queue(SetAttribute(Attribute::Underdotted)),
            5 => w.queue(SetAttribute(Attribute::Underdashed)),
            _ => w.queue(SetAttribute(Attribute::Underlined)),
        };
        if let Some(c) = cell.underline_color {
            let _ = w.queue(SetUnderlineColor(decode_color(c)));
        }
    }
    if (cell.fg & fg_flags::STRIKETHROUGH) != 0 {
        let _ = w.queue(SetAttribute(Attribute::CrossedOut));
    }

    if (cell.fg & fg_flags::INVISIBLE) == 0 {
        if (cell.content & content::IS_COMBINED_MASK) != 0 {
            let _ = w.queue(Print(cell.combined.as_deref().unwrap_or(" ")));
        } else {
            let cp = cell.content & content::CODEPOINT_MASK;
            if cp > 0 {
                if let Some(ch) = char::from_u32(cp) {
                    let _ = w.queue(Print(ch));
                } else {
                    let _ = w.queue(Print(" "));
                }
            } else {
                let _ = w.queue(Print(" "));
            }
        }
    } else {
        let _ = w.queue(Print(" "));
    }

    let _ = w.queue(SetAttribute(Attribute::Reset));
    width
}

pub fn render_line_cells<W: Write>(w: &mut W, cells: &[XtermCell], area_width: u16) {
    let _ = ansi::style::emit_xterm_row(w, cells, area_width);
}

pub fn clear_line<W: Write>(w: &mut W, width: u16) {
    let _ = w.queue(ResetColor);
    for _ in 0..width {
        let _ = w.queue(Print(" "));
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TerminalMode(pub u16);

impl TerminalMode {
    const APP_CURSOR: u16 = 1 << 1;
    const MOUSE_REPORT_CLICK: u16 = 1 << 3;
    const BRACKETED_PASTE: u16 = 1 << 4;
    const SGR_MOUSE: u16 = 1 << 5;
    const MOUSE_MOTION: u16 = 1 << 6;
    const FOCUS_IN_OUT: u16 = 1 << 11;
    const MOUSE_DRAG: u16 = 1 << 13;
    const ALTERNATE_SCROLL: u16 = 1 << 15;

    pub fn wants_mouse(self) -> bool {
        self.0 & (Self::MOUSE_REPORT_CLICK | Self::MOUSE_DRAG | Self::MOUSE_MOTION) != 0
    }

    pub fn wants_motion(self) -> bool {
        self.0 & Self::MOUSE_MOTION != 0
    }

    pub fn wants_drag(self) -> bool {
        self.0 & (Self::MOUSE_DRAG | Self::MOUSE_MOTION) != 0
    }

    pub fn sgr_mouse(self) -> bool {
        self.0 & Self::SGR_MOUSE != 0
    }

    pub fn bracketed_paste(self) -> bool {
        self.0 & Self::BRACKETED_PASTE != 0
    }

    pub fn app_cursor(self) -> bool {
        self.0 & Self::APP_CURSOR != 0
    }

    pub fn alternate_scroll(self) -> bool {
        self.0 & Self::ALTERNATE_SCROLL != 0
    }

    pub fn focus_events(self) -> bool {
        self.0 & Self::FOCUS_IN_OUT != 0
    }
}

pub struct RenderState {
    line_cache: HashMap<u32, Vec<XtermCell>>,
    pub ybase: u32,
    pub ydisp: u32,
    pub viewport_rows: u32,
    pub cursor_x: u16,
    pub cursor_y: u16,
    pub cursor_visible: bool,
    pub alt_buffer_active: bool,
    pub inverse_cursor: Option<(u16, u16)>,
    pub terminal_mode: u16,
    dirty_rows: std::collections::HashSet<u16>,
    force_full: bool,
    cache_ready: bool,
    user_scrolling: bool,
}

impl RenderState {
    pub fn new() -> Self {
        Self {
            line_cache: HashMap::new(),
            ybase: 0,
            ydisp: 0,
            viewport_rows: 0,
            cursor_x: 0,
            cursor_y: 0,
            cursor_visible: true,
            alt_buffer_active: false,
            inverse_cursor: None,
            terminal_mode: 0,
            dirty_rows: std::collections::HashSet::new(),
            force_full: true,
            cache_ready: false,
            user_scrolling: false,
        }
    }

    pub fn apply_update(&mut self, update: &GridUpdate) {
        if matches!(&update.diff_hint, DiffHint::Skip) {
            return;
        }

        let old_ybase = self.ybase;
        let new_ybase = update.ybase;
        self.viewport_rows = update.viewport_rows as u32;
        self.cursor_x = update.cursor_x;
        self.cursor_y = update.cursor_y;
        self.cursor_visible = update.cursor_visible;
        self.alt_buffer_active = update.alt_buffer_active;
        self.inverse_cursor = update.inverse_cursor;
        self.terminal_mode = update.terminal_mode;

        match &update.diff_hint {
            DiffHint::Full => {
                self.line_cache.clear();
                for line_data in &update.lines {
                    self.line_cache
                        .insert(line_data.index, line_data.cells.clone());
                }
                self.ybase = new_ybase;
                if !self.user_scrolling {
                    self.ydisp = new_ybase;
                }
                self.force_full = true;
                self.cache_ready = true;
            }
            DiffHint::Partial { .. } => {
                for line_data in &update.lines {
                    self.line_cache
                        .insert(line_data.index, line_data.cells.clone());
                    if line_data.index >= new_ybase {
                        let screen_row = (line_data.index - new_ybase) as u16;
                        self.dirty_rows.insert(screen_row);
                    }
                }
                self.ybase = new_ybase;
                if !self.user_scrolling {
                    let delta = new_ybase.saturating_sub(old_ybase);
                    self.ydisp = (self.ydisp + delta).min(new_ybase);
                }
                if new_ybase != old_ybase {
                    self.force_full = true;
                }
            }
            DiffHint::None => {
                self.ybase = new_ybase;
                if !self.user_scrolling {
                    let delta = new_ybase.saturating_sub(old_ybase);
                    self.ydisp = (self.ydisp + delta).min(new_ybase);
                }
            }
            DiffHint::Skip => {}
        }
    }

    pub fn scroll(&mut self, delta: i32) {
        self.user_scrolling = true;
        let new_ydisp = if delta > 0 {
            self.ydisp.saturating_sub(delta as u32)
        } else {
            (self.ydisp + (-delta) as u32).min(self.ybase)
        };
        self.ydisp = new_ydisp;

        if self.ydisp >= self.ybase {
            self.user_scrolling = false;
        }
    }

    pub fn snap_to_bottom(&mut self) {
        self.ydisp = self.ybase;
        self.user_scrolling = false;
    }

    pub fn at_bottom(&self) -> bool {
        self.ydisp >= self.ybase
    }

    pub fn find_inverse_cursor_in_cache(&self) -> Option<(u16, u16)> {
        if !self.at_bottom() {
            return None;
        }
        let vp = self.viewport_rows as u16;

        if self.cursor_y < vp {
            let buf_idx = self.ybase + self.cursor_y as u32;
            if let Some(cells) = self.line_cache.get(&buf_idx) {
                if let Some(col) = Self::find_inverse_in_row(cells) {
                    return Some((col, self.cursor_y));
                }
            }
        }

        for screen_row in (0..vp).rev() {
            let buf_idx = self.ybase + screen_row as u32;
            if let Some(cells) = self.line_cache.get(&buf_idx) {
                if let Some(col) = Self::find_inverse_in_row(cells) {
                    return Some((col, screen_row));
                }
            }
        }
        None
    }

    fn find_inverse_in_row(cells: &[XtermCell]) -> Option<u16> {
        let mut strict: Option<u16> = None;
        let mut fallback: Option<u16> = None;
        let mut col = 0usize;

        while col < cells.len() {
            if (cells[col].fg & fg_flags::INVERSE) == 0 {
                col += 1;
                continue;
            }

            let start = col;
            let mut end = col;
            while end + 1 < cells.len() && (cells[end + 1].fg & fg_flags::INVERSE) != 0 {
                end += 1;
            }
            let run_len = end - start + 1;

            if run_len == 1 {
                strict = Some(start as u16);
            } else if run_len == 2 {
                let w0 = (cells[start].content >> content::WIDTH_SHIFT) & 0x3;
                let w1 = (cells[start + 1].content >> content::WIDTH_SHIFT) & 0x3;
                if w0 == 2 && w1 == 0 {
                    strict = Some(start as u16);
                } else {
                    fallback = Some(end as u16);
                }
            } else {
                fallback = Some(end as u16);
            }

            col = end + 1;
        }

        strict.or(fallback)
    }

    pub fn search(&self, query: &str) -> Vec<u32> {
        if query.is_empty() {
            return vec![];
        }
        let query_lower = query.to_lowercase();
        let mut matches = Vec::new();
        for (&buf_idx, cells) in &self.line_cache {
            let text = lib_atomic_renderer::cells_to_text(cells);
            if text.to_lowercase().contains(&query_lower) {
                matches.push(buf_idx);
            }
        }
        matches.sort();
        matches
    }

    pub fn extract_text(
        &self,
        start_row: u16,
        end_row: u16,
        start_col: u16,
        end_col: u16,
    ) -> String {
        let mut result = Vec::new();
        for screen_row in start_row..=end_row {
            let buf_idx = self.ydisp + screen_row as u32;
            if let Some(cells) = self.line_cache.get(&buf_idx) {
                let text = lib_atomic_renderer::cells_to_text(cells);
                let chars: Vec<char> = text.chars().collect();
                let from = if screen_row == start_row {
                    start_col as usize
                } else {
                    0
                };
                let to = if screen_row == end_row {
                    (end_col as usize).min(chars.len())
                } else {
                    chars.len()
                };
                let line: String = chars[from.min(chars.len())..to.min(chars.len())]
                    .iter()
                    .collect();
                result.push(line.trim_end().to_string());
            }
        }
        while result.last().map(|s| s.is_empty()).unwrap_or(false) {
            result.pop();
        }
        result.join("\n")
    }

    pub fn jump_to(&mut self, buf_idx: u32) {
        let vp = self.viewport_rows;
        self.ydisp = buf_idx.saturating_sub(vp / 2);
        self.user_scrolling = true;
    }

    pub fn needs_full_render(&self) -> bool {
        self.force_full
    }

    pub fn has_dirty_rows(&self) -> bool {
        !self.dirty_rows.is_empty()
    }

    pub fn take_dirty_rows(&mut self) -> Vec<u16> {
        let mut rows: Vec<u16> = self.dirty_rows.drain().collect();
        rows.sort_unstable();
        rows
    }

    pub fn clear_force_full(&mut self) {
        self.force_full = false;
    }

    pub fn terminal_mode(&self) -> TerminalMode {
        TerminalMode(self.terminal_mode)
    }

    pub fn mark_full_redraw(&mut self) {
        self.force_full = true;
    }

    pub fn mark_row_dirty(&mut self, row: u16) {
        self.dirty_rows.insert(row);
    }

    pub fn retire_delivery(&mut self) {
        self.force_full = false;
        self.dirty_rows.clear();
    }
}

pub fn render_viewport<W: Write>(
    w: &mut W,
    state: &RenderState,
    offset_x: u16,
    offset_y: u16,
    area_width: u16,
    area_height: u16,
) {
    let vp_rows = area_height.min(state.viewport_rows as u16);

    for screen_row in 0..vp_rows {
        let buf_idx = state.ydisp + screen_row as u32;
        let _ = w.queue(MoveTo(offset_x, offset_y + screen_row));

        if let Some(cells) = state.line_cache.get(&buf_idx) {
            render_line_cells(w, cells, area_width);
        } else {
            clear_line(w, area_width);
        }
    }

    if state.at_bottom() && state.cursor_visible {
        let _ = w.queue(MoveTo(offset_x + state.cursor_x, offset_y + state.cursor_y));
    }

}

#[derive(PartialEq)]
pub enum RenderResult {
    Full,
    Partial,
    None,
}

pub fn render_smart<W: Write>(
    w: &mut W,
    state: &mut RenderState,
    offset_x: u16,
    offset_y: u16,
    area_width: u16,
    area_height: u16,
) -> RenderResult {
    let vp_rows = if state.viewport_rows > 0 {
        area_height.min(state.viewport_rows as u16)
    } else {
        area_height
    };

    if !state.cache_ready {
        render_viewport(w, state, offset_x, offset_y, area_width, area_height);
        return RenderResult::Full;
    }

    if state.force_full {
        for screen_row in 0..vp_rows {
            let buf_idx = state.ydisp + screen_row as u32;
            let _ = w.queue(MoveTo(offset_x, offset_y + screen_row));
            if let Some(cells) = state.line_cache.get(&buf_idx) {
                render_line_cells(w, cells, area_width);
            } else {
                clear_line(w, area_width);
            }
        }
        state.force_full = false;
        state.dirty_rows.clear();
        return RenderResult::Full;
    }

    if !state.dirty_rows.is_empty() {
        if !state.at_bottom() {
            state.dirty_rows.clear();
            return RenderResult::None;
        }
        let mut dirty: Vec<u16> = state.dirty_rows.drain().collect();
        dirty.sort_unstable();
        for screen_row in dirty {
            if screen_row >= vp_rows {
                continue;
            }
            let buf_idx = state.ydisp + screen_row as u32;
            let _ = w.queue(MoveTo(offset_x, offset_y + screen_row));
            if let Some(cells) = state.line_cache.get(&buf_idx) {
                render_line_cells(w, cells, area_width);
            } else {
                clear_line(w, area_width);
            }
        }
        return RenderResult::Partial;
    }

    RenderResult::None
}

const SELECTION_BG: Color = Color::Rgb {
    r: 58,
    g: 79,
    b: 122,
};

pub fn render_selection_overlay<W: Write>(
    w: &mut W,
    state: &RenderState,
    offset_x: u16,
    offset_y: u16,
    area_width: u16,
    area_height: u16,
    start_row: u16,
    end_row: u16,
    start_col: u16,
    end_col: u16,
) {
    let last = area_height.saturating_sub(1);
    let mut screen_row = start_row;
    while screen_row <= end_row && screen_row <= last {
        let (from, to) = if start_row == end_row {
            (start_col, end_col)
        } else if screen_row == start_row {
            (start_col, area_width)
        } else if screen_row == end_row {
            (0, end_col)
        } else {
            (0, area_width)
        };
        let from = from.min(area_width);
        let to = to.min(area_width);
        if to > from {
            let _ = w.queue(MoveTo(offset_x + from, offset_y + screen_row));
            let _ = w.queue(SetBackgroundColor(SELECTION_BG));
            let _ = w.queue(SetForegroundColor(Color::White));
            let buf_idx = state.ydisp + screen_row as u32;
            let cells = state.line_cache.get(&buf_idx);
            let mut col = from;
            while col < to {
                if let Some(cell) = cells.and_then(|c| c.get(col as usize)) {
                    let width = ((cell.content >> content::WIDTH_SHIFT) & 0x3) as u16;
                    if width == 0 {
                        col += 1;
                        continue;
                    }
                    if (cell.content & content::IS_COMBINED_MASK) != 0 {
                        let _ = w.queue(Print(cell.combined.as_deref().unwrap_or(" ")));
                    } else {
                        let cp = cell.content & content::CODEPOINT_MASK;
                        let ch = char::from_u32(cp).filter(|c| *c != '\0').unwrap_or(' ');
                        let _ = w.queue(Print(ch));
                    }
                    col += width.max(1);
                } else {
                    let _ = w.queue(Print(' '));
                    col += 1;
                }
            }
            let _ = w.queue(ResetColor);
        }
        screen_row += 1;
    }
}

