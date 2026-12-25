use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::{terminal_char_width, terminal_fit_to_width, terminal_truncate_to_width};

pub struct SelectField {
    pub label: String,
    pub value: String,
    pub label_style: ContentStyle,
    pub value_style: ContentStyle,
}

impl SelectField {
    pub const MARKER: &'static str = " v";

    fn cols(s: &str) -> usize {
        s.chars().map(terminal_char_width).sum()
    }

    pub fn draw(&self, surf: &mut Surface, rect: Rect) {
        if rect.width == 0 || rect.height == 0 {
            return;
        }
        let marker = Self::MARKER;
        let marker_w = Self::cols(marker);
        let w = rect.width as usize;
        if w <= marker_w {
            surf.set_str(
                rect.x,
                rect.y,
                &terminal_fit_to_width(marker, w),
                self.value_style,
            );
            return;
        }
        let value_budget = w - marker_w;
        let value = terminal_truncate_to_width(&self.value, value_budget).to_string();
        let value_w = Self::cols(&value);
        let rest = w - marker_w - value_w;
        let label = if rest == 0 {
            String::new()
        } else {
            terminal_truncate_to_width(&self.label, rest.saturating_sub(1)).to_string()
        };
        let pad = rest.saturating_sub(Self::cols(&label));
        let mut x = rect.x;
        if !label.is_empty() {
            x += surf.set_str(x, rect.y, &label, self.label_style);
        }
        if pad > 0 {
            x += surf.set_str(x, rect.y, &" ".repeat(pad), self.label_style);
        }
        x += surf.set_str(x, rect.y, &value, self.value_style);
        surf.set_str(x, rect.y, marker, self.value_style);
    }
}

