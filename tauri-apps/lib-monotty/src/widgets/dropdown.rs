use lib_terminal_io::style::ContentStyle;

use crate::geometry::Rect;
use crate::surface::Surface;
use crate::text::{terminal_fit_to_width, terminal_truncate_to_width};

pub struct Dropdown {
    pub title: String,
    pub labels: Vec<String>,
    pub selected: usize,
    pub normal: ContentStyle,
    pub selected_style: ContentStyle,
    pub border_style: ContentStyle,
}

impl Dropdown {
    pub fn hit_index(&self, rel_row: u16) -> Option<usize> {
        if rel_row == 0 {
            return None;
        }
        let i = (rel_row - 1) as usize;
        (i < self.labels.len()).then_some(i)
    }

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

    pub fn draw(&self, surf: &mut Surface, rect: Rect) {
        if rect.width == 0 || rect.height == 0 {
            return;
        }
        let w = rect.width as usize;
        for y in 0..rect.height {
            surf.set_str(rect.x, rect.y + y, &" ".repeat(w), self.normal);
        }
        let inner = w.saturating_sub(2);
        let title = terminal_truncate_to_width(&self.title, inner.saturating_sub(2));
        let tw = crate::text::terminal_str_width(title);
        let dash = inner.saturating_sub(1 + tw);
        let top = format!("╭ {title}{}╮", "─".repeat(dash));
        surf.set_str(
            rect.x,
            rect.y,
            &terminal_fit_to_width(&top, w),
            self.border_style,
        );
        for (i, label) in self.labels.iter().enumerate() {
            let row = 1 + i as u16;
            if row >= rect.height.saturating_sub(1) {
                break;
            }
            let mark = if i == self.selected { ">" } else { " " };
            let body = terminal_fit_to_width(
                &format!(
                    "{} {}",
                    mark,
                    terminal_truncate_to_width(label, inner.saturating_sub(2))
                ),
                inner,
            );
            let line = format!("│{body}│");
            let style = if i == self.selected {
                self.selected_style
            } else {
                self.normal
            };
            surf.set_str(
                rect.x,
                rect.y + row,
                &terminal_fit_to_width(&line, w),
                style,
            );
        }
        let bot_y = rect.height.saturating_sub(1);
        let after_items = 1 + self.labels.len() as u16;
        for y in after_items..bot_y {
            let line = format!("│{}│", " ".repeat(inner));
            surf.set_str(
                rect.x,
                rect.y + y,
                &terminal_fit_to_width(&line, w),
                self.normal,
            );
        }
        if bot_y > 0 {
            let bot = format!("╰{}╯", "─".repeat(inner));
            surf.set_str(
                rect.x,
                rect.y + bot_y,
                &terminal_fit_to_width(&bot, w),
                self.border_style,
            );
        }
    }
}

