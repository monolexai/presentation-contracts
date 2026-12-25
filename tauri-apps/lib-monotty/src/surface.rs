use std::io::{self, Write};

use lib_terminal_io::cursor::MoveTo;
use lib_terminal_io::queue;
use lib_terminal_io::style::{ContentStyle, PrintStyledContent};

use crate::geometry::{Layout, Rect};
use crate::text::terminal_char_width;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cell {
    pub ch: char,
    pub style: ContentStyle,
    pub width: u8,
}

impl Default for Cell {
    fn default() -> Self {
        Cell {
            ch: ' ',
            style: ContentStyle::default(),
            width: 1,
        }
    }
}

pub struct Surface {
    w: u16,
    h: u16,
    front: Vec<Cell>,
    back: Vec<Cell>,
    front_valid: bool,
}

impl Surface {
    pub fn new(w: u16, h: u16) -> Self {
        let n = w as usize * h as usize;
        Surface {
            w,
            h,
            front: vec![Cell::default(); n],
            back: vec![Cell::default(); n],
            front_valid: false,
        }
    }

    pub fn size(&self) -> (u16, u16) {
        (self.w, self.h)
    }

    pub fn resize(&mut self, w: u16, h: u16) {
        if w == self.w && h == self.h {
            return;
        }
        self.w = w;
        self.h = h;
        let n = w as usize * h as usize;
        self.front = vec![Cell::default(); n];
        self.back = vec![Cell::default(); n];
        self.front_valid = false;
    }

    pub fn clear(&mut self) {
        for c in self.back.iter_mut() {
            *c = Cell::default();
        }
    }

    fn idx(&self, x: u16, y: u16) -> usize {
        y as usize * self.w as usize + x as usize
    }

    fn damage(&mut self, x: u16, y: u16) {
        let i = self.idx(x, y);
        if self.back[i].width == 0 && x > 0 {
            let lead = self.idx(x - 1, y);
            if self.back[lead].width == 2 {
                self.back[lead] = Cell::default();
            }
        } else if self.back[i].width == 2 && x + 1 < self.w {
            let spacer = self.idx(x + 1, y);
            if self.back[spacer].width == 0 {
                self.back[spacer] = Cell::default();
            }
        }
    }

    pub fn set_str(&mut self, x: u16, y: u16, s: &str, style: ContentStyle) -> u16 {
        if y >= self.h || x >= self.w {
            return 0;
        }
        let mut col = x;
        let mut in_sgr = false;
        for ch in s.chars() {
            if in_sgr {
                if ch.is_ascii_alphabetic() {
                    in_sgr = false;
                }
                continue;
            }
            if ch == '\x1b' {
                in_sgr = true;
                continue;
            }
            let cw = terminal_char_width(ch) as u16;
            if cw == 0 {
                continue;
            }
            if col + cw > self.w {
                break;
            }
            self.damage(col, y);
            let i = self.idx(col, y);
            self.back[i] = Cell {
                ch,
                style,
                width: cw as u8,
            };
            if cw == 2 {
                self.damage(col + 1, y);
                let spacer = self.idx(col + 1, y);
                self.back[spacer] = Cell {
                    ch: ' ',
                    style,
                    width: 0,
                };
            }
            col += cw;
        }
        col - x
    }

    pub fn draw_split(&mut self, layout: &Layout, style: ContentStyle) {
        let Some(col) = layout.border_col() else {
            return;
        };
        let h = layout.main_area().height;
        for y in 0..h {
            self.set_str(col, y, "│", style);
        }
    }

    pub fn fill(&mut self, r: Rect, ch: char, style: ContentStyle) {
        debug_assert!(
            terminal_char_width(ch) == 1,
            "fill expects width-1 characters"
        );
        let x1 = r.x.min(self.w);
        let y1 = r.y.min(self.h);
        let x2 = r.x.saturating_add(r.width).min(self.w);
        let y2 = r.y.saturating_add(r.height).min(self.h);
        for y in y1..y2 {
            for x in x1..x2 {
                self.damage(x, y);
                let i = self.idx(x, y);
                self.back[i] = Cell {
                    ch,
                    style,
                    width: 1,
                };
            }
        }
    }

    pub fn present<W: Write>(&mut self, out: &mut W, origin: (u16, u16)) -> io::Result<()> {
        let w = self.w as usize;
        for y in 0..self.h as usize {
            let range = y * w..(y + 1) * w;
            let dirty = !self.front_valid || self.front[range.clone()] != self.back[range.clone()];
            if !dirty {
                continue;
            }
            queue!(out, MoveTo(origin.0, origin.1 + y as u16))?;
            let mut run = String::new();
            let mut run_style = ContentStyle::default();
            let mut has_run = false;
            for cell in &self.back[range] {
                if cell.width == 0 {
                    continue;
                }
                if has_run && cell.style != run_style {
                    let text = std::mem::take(&mut run);
                    queue!(out, PrintStyledContent(run_style.apply(text)))?;
                    has_run = false;
                }
                if !has_run {
                    run_style = cell.style;
                    has_run = true;
                }
                run.push(cell.ch);
            }
            if has_run && !run.is_empty() {
                queue!(out, PrintStyledContent(run_style.apply(run)))?;
            }
        }
        self.front.clone_from(&self.back);
        self.front_valid = true;
        Ok(())
    }
}

