use crate::geometry::Rect;
use lib_terminal_io::event::{KeyEvent, MouseEventKind};
use std::io::{self, Write};

pub struct Pen<'a>(pub &'a mut dyn Write);

impl<'a> Pen<'a> {
    pub fn new(w: &'a mut dyn Write) -> Self {
        Self(w)
    }
}

impl Write for Pen<'_> {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.write(buf)
    }
    fn flush(&mut self) -> io::Result<()> {
        self.0.flush()
    }
}

#[derive(Debug, Default, Clone)]
pub struct RegionSink {
    regions: Vec<(String, Rect)>,
}

impl RegionSink {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record(&mut self, id: impl Into<String>, rect: Rect) {
        self.regions.push((id.into(), rect));
    }

    pub fn drain(&mut self) -> Vec<(String, Rect)> {
        std::mem::take(&mut self.regions)
    }

    pub fn is_empty(&self) -> bool {
        self.regions.is_empty()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyAppetite {
    CommandKeys,
    TextEntry,
}

pub trait Face {
    type Action;

    fn render(
        &mut self,
        pen: &mut Pen<'_>,
        area: Rect,
        regions: &mut RegionSink,
    ) -> io::Result<()>;

    fn handle_key(&mut self, key: KeyEvent) -> Self::Action;

    fn handle_mouse(&mut self, _kind: MouseEventKind, _rel: (u16, u16)) -> Option<Self::Action> {
        None
    }

    fn set_area(&mut self, area: Rect);

    fn key_appetite(&self) -> KeyAppetite {
        KeyAppetite::CommandKeys
    }
}

pub fn clear_area(pen: &mut Pen<'_>, area: Rect) -> io::Result<()> {
    use lib_terminal_io::{
        cursor, queue,
        style::{Print, ResetColor},
    };
    queue!(pen, ResetColor)?;
    for row in area.y..area.bottom() {
        queue!(pen, cursor::MoveTo(area.x, row))?;
        for _ in 0..area.width {
            queue!(pen, Print(" "))?;
        }
    }
    Ok(())
}

