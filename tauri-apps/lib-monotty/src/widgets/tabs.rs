use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::{terminal_char_width, terminal_truncate_to_width};

pub struct TabStrip {
    pub labels: Vec<String>,
    pub selected: usize,
    pub normal: ContentStyle,
    pub selected_style: ContentStyle,
}

impl TabStrip {
    pub const DIVIDER: &'static str = "|";

    pub fn select_next(&mut self) {
        if self.labels.is_empty() {
            return;
        }
        self.selected = (self.selected + 1) % self.labels.len();
    }

    pub fn select_prev(&mut self) {
        if self.labels.is_empty() {
            return;
        }
        self.selected = if self.selected == 0 {
            self.labels.len() - 1
        } else {
            self.selected - 1
        };
    }

    fn cols(s: &str) -> u16 {
        s.chars().map(|c| terminal_char_width(c) as u16).sum()
    }

    pub fn hit_index(&self, rel_x: u16) -> Option<usize> {
        let mut x = 0u16;
        for (i, label) in self.labels.iter().enumerate() {
            if i > 0 {
                x = x.saturating_add(Self::cols(Self::DIVIDER));
            }
            let w = Self::cols(label).max(1);
            if rel_x >= x && rel_x < x.saturating_add(w) {
                return Some(i);
            }
            x = x.saturating_add(w);
        }
        None
    }

    pub fn draw(&self, surf: &mut Surface, rect: Rect) {
        if rect.width == 0 || rect.height == 0 || self.labels.is_empty() {
            return;
        }
        let mut x = 0usize;
        let w = rect.width as usize;
        for (i, label) in self.labels.iter().enumerate() {
            if i > 0 {
                if x >= w {
                    break;
                }
                let div = terminal_truncate_to_width(Self::DIVIDER, w - x);
                x += surf.set_str(rect.x + x as u16, rect.y, div, self.normal) as usize;
            }
            if x >= w {
                break;
            }
            let style = if i == self.selected {
                self.selected_style
            } else {
                self.normal
            };
            let piece = terminal_truncate_to_width(label, w - x);
            x += surf.set_str(rect.x + x as u16, rect.y, piece, style) as usize;
        }
    }
}

