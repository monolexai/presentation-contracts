use crate::text::cell_width;
use lib_terminal_io::{
    cursor, queue,
    style::{
        Attribute, Color, Print, ResetColor, SetAttribute, SetBackgroundColor, SetForegroundColor,
    },
};
use std::io::Write;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct RangeStyle {
    pub dim: bool,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike: bool,
    pub inverse: bool,
    pub highlight: bool,
    pub fg: Option<Color>,
}

impl RangeStyle {
    pub fn merge(self, o: RangeStyle) -> RangeStyle {
        RangeStyle {
            dim: self.dim || o.dim,
            bold: self.bold || o.bold,
            italic: self.italic || o.italic,
            underline: self.underline || o.underline,
            strike: self.strike || o.strike,
            inverse: self.inverse || o.inverse,
            highlight: self.highlight || o.highlight,
            fg: o.fg.or(self.fg),
        }
    }

    fn is_plain(&self) -> bool {
        *self == RangeStyle::default()
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Mark {
    pub start: usize,
    pub end: usize,
    pub style: RangeStyle,
}

fn emit_style<W: Write>(out: &mut W, st: &RangeStyle) {
    let _ = queue!(out, ResetColor, SetAttribute(Attribute::Reset));
    if st.is_plain() {
        return;
    }
    if st.highlight {
        let _ = queue!(
            out,
            SetForegroundColor(Color::White),
            SetBackgroundColor(Color::Black)
        );
    } else if let Some(fg) = st.fg {
        let _ = queue!(out, SetForegroundColor(fg));
    }
    if st.dim {
        let _ = queue!(out, SetAttribute(Attribute::Dim));
    }
    if st.bold {
        let _ = queue!(out, SetAttribute(Attribute::Bold));
    }
    if st.italic {
        let _ = queue!(out, SetAttribute(Attribute::Italic));
    }
    if st.underline {
        let _ = queue!(out, SetAttribute(Attribute::Underlined));
    }
    if st.strike {
        let _ = queue!(out, SetAttribute(Attribute::CrossedOut));
    }
    if st.inverse {
        let _ = queue!(out, SetAttribute(Attribute::Reverse));
    }
}

#[allow(clippy::too_many_arguments)]
pub fn apply_marks<W: Write>(
    out: &mut W,
    text: &str,
    marks: &[Mark],
    wrap_width: u16,
    origin_x: u16,
    origin_y: u16,
    first_visible_row: usize,
    max_rows: u16,
) {
    let ww = wrap_width.max(1) as usize;

    let mut rows: Vec<Vec<(u16, char, RangeStyle)>> = vec![Vec::new()];
    let mut flat = 0usize;
    let mut col = 0usize;
    for ch in text.chars() {
        if ch == '\n' {
            flat += cell_width(ch as u32);
            rows.push(Vec::new());
            col = 0;
            continue;
        }
        let cw = cell_width(ch as u32);
        if col + cw > ww {
            rows.push(Vec::new());
            col = 0;
        }
        let mut st = RangeStyle::default();
        for m in marks {
            if flat >= m.start && flat < m.end {
                st = st.merge(m.style);
            }
        }
        rows.last_mut().unwrap().push((col as u16, ch, st));
        col += cw;
        flat += cw;
    }

    let end_row = (first_visible_row + max_rows as usize).min(rows.len());
    for (vi, r) in (first_visible_row..end_row).enumerate() {
        let screen_y = origin_y + vi as u16;
        let mut cur: Option<RangeStyle> = None;
        for (gcol, ch, st) in &rows[r] {
            let _ = queue!(out, cursor::MoveTo(origin_x + gcol, screen_y));
            if cur != Some(*st) {
                emit_style(out, st);
                cur = Some(*st);
            }
            let _ = queue!(out, Print(ch));
        }
        let _ = queue!(out, ResetColor, SetAttribute(Attribute::Reset));
    }
}

