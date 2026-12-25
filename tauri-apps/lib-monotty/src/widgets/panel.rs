use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::terminal_fit_to_width;

pub struct TitledPanel;

impl TitledPanel {
    pub fn row(surf: &mut Surface, rect: Rect, i: u16, text: &str, style: ContentStyle) {
        if i >= rect.height {
            return;
        }
        surf.set_str(
            rect.x,
            rect.y + i,
            &format!(
                " {}",
                terminal_fit_to_width(text, (rect.width as usize).saturating_sub(1))
            ),
            style,
        );
    }
}

