use lib_terminal_io::style::ContentStyle;

use crate::surface::Surface;
use crate::text::terminal_fit_to_width;

pub struct StatusLine {
    pub rule_style: ContentStyle,
    pub text_style: ContentStyle,
}

impl StatusLine {
    pub fn draw(&self, surf: &mut Surface, width: u16, rule_y: u16, hint_y: u16, text: &str) {
        surf.set_str(0, rule_y, &"─".repeat(width as usize), self.rule_style);
        surf.set_str(
            0,
            hint_y,
            &terminal_fit_to_width(text, width as usize),
            self.text_style,
        );
    }
}

