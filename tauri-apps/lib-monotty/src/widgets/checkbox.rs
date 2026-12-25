use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::terminal_fit_to_width;

pub struct Checkbox {
    pub checked: bool,
    pub label: String,
    pub style: ContentStyle,
}

impl Checkbox {
    pub fn box_glyph(&self) -> &'static str {
        if self.checked {
            "[x] "
        } else {
            "[ ] "
        }
    }

    pub fn toggle(&mut self) {
        self.checked = !self.checked;
    }

    pub fn draw(&self, surf: &mut Surface, rect: Rect) {
        if rect.width == 0 || rect.height == 0 {
            return;
        }
        let prefix = self.box_glyph();
        let w = rect.width as usize;
        let line = if w <= 4 {
            terminal_fit_to_width(prefix, w)
        } else {
            format!(
                "{prefix}{}",
                terminal_fit_to_width(&self.label, w.saturating_sub(4))
            )
        };
        surf.set_str(rect.x, rect.y, &line, self.style);
    }
}

