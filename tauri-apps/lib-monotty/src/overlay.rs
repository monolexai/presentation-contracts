use crate::text;
use lib_terminal_io::{
    cursor, queue,
    style::{Color, Print, ResetColor, SetForegroundColor},
};
use std::io::Write;

#[derive(Clone, Copy, Debug)]
pub struct OverlayStyle {
    pub ghost_fg: Color,
}

pub fn ghost_fit(ghost: &str, anchor_x: u16, right_x: u16) -> &str {
    if anchor_x >= right_x {
        return "";
    }
    text::truncate_to_width(ghost, (right_x - anchor_x) as usize)
}

pub fn render_ghost<W: Write>(
    out: &mut W,
    anchor_x: u16,
    anchor_y: u16,
    right_x: u16,
    ghost: &str,
    style: &OverlayStyle,
) {
    let shown = ghost_fit(ghost, anchor_x, right_x);
    if shown.is_empty() {
        return;
    }
    let _ = queue!(
        out,
        cursor::MoveTo(anchor_x, anchor_y),
        SetForegroundColor(style.ghost_fg),
        Print(shown),
        ResetColor,
    );
}

