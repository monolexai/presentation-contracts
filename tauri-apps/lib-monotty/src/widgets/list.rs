use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::terminal_fit_to_width;

pub struct ListView {
    pub normal: ContentStyle,
    pub selected: ContentStyle,
}

impl ListView {
    pub fn draw<I>(&self, surf: &mut Surface, rect: Rect, rows: I)
    where
        I: IntoIterator<Item = (String, bool)>,
    {
        for (i, (text, selected)) in rows.into_iter().take(rect.height as usize).enumerate() {
            let style = if selected { self.selected } else { self.normal };
            surf.set_str(
                rect.x,
                rect.y + i as u16,
                &terminal_fit_to_width(&text, rect.width as usize),
                style,
            );
        }
    }
}

