use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::terminal_fit_to_width;

pub struct Fold {
    pub title: String,
    pub open: bool,
    pub style: ContentStyle,
}

impl Fold {
    pub fn marker(&self) -> &'static str {
        if self.open {
            "v "
        } else {
            "> "
        }
    }

    pub fn toggle(&mut self) {
        self.open = !self.open;
    }

    pub fn draw_header(&self, surf: &mut Surface, rect: Rect) {
        if rect.width == 0 || rect.height == 0 {
            return;
        }
        let prefix = self.marker();
        let w = rect.width as usize;
        let line = if w <= 2 {
            terminal_fit_to_width(prefix, w)
        } else {
            format!(
                "{prefix}{}",
                terminal_fit_to_width(&self.title, w.saturating_sub(2))
            )
        };
        surf.set_str(rect.x, rect.y, &line, self.style);
    }

    pub fn content_rect(&self, outer: Rect) -> Option<Rect> {
        if !self.open || outer.height < 2 {
            return None;
        }
        Some(Rect {
            x: outer.x,
            y: outer.y.saturating_add(1),
            width: outer.width,
            height: outer.height.saturating_sub(1),
        })
    }
}

