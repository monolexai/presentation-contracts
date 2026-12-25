use lib_terminal_io::{cursor, queue, terminal};
use std::io::{self, Write};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FrameOptions {
    pub synchronized: bool,
    pub hide_cursor: bool,
    pub show_cursor_on_finish: bool,
    pub disable_wrap: bool,
}

impl Default for FrameOptions {
    fn default() -> Self {
        Self {
            synchronized: true,
            hide_cursor: true,
            show_cursor_on_finish: true,
            disable_wrap: true,
        }
    }
}

pub struct Frame<'a, W: Write> {
    writer: &'a mut W,
    options: FrameOptions,
    final_cursor: Option<(u16, u16)>,
    finished: bool,
}

impl<'a, W: Write> Frame<'a, W> {
    pub fn begin(writer: &'a mut W) -> io::Result<Self> {
        Self::begin_with_options(writer, FrameOptions::default())
    }

    pub fn begin_with_options(writer: &'a mut W, options: FrameOptions) -> io::Result<Self> {
        if options.synchronized {
            queue!(writer, terminal::BeginSynchronizedUpdate)?;
        }
        if options.hide_cursor {
            queue!(writer, cursor::Hide)?;
        }
        if options.disable_wrap {
            queue!(writer, terminal::DisableLineWrap)?;
        }
        Ok(Self {
            writer,
            options,
            final_cursor: None,
            finished: false,
        })
    }

    pub fn writer(&mut self) -> &mut W {
        self.writer
    }

    pub fn set_cursor(&mut self, x: u16, y: u16) {
        self.final_cursor = Some((x, y));
    }

    pub fn hide_final_cursor(&mut self) {
        self.final_cursor = None;
    }

    pub fn finish(mut self) -> io::Result<()> {
        self.finish_inner()
    }

    fn finish_inner(&mut self) -> io::Result<()> {
        if let Some((x, y)) = self.final_cursor {
            queue!(self.writer, cursor::MoveTo(x, y))?;
        }
        if self.options.show_cursor_on_finish {
            queue!(self.writer, cursor::Show)?;
        }
        if self.options.synchronized {
            queue!(self.writer, terminal::EndSynchronizedUpdate)?;
        }
        self.writer.flush()?;
        self.finished = true;
        Ok(())
    }
}

impl<W: Write> Drop for Frame<'_, W> {
    fn drop(&mut self) {
        if !self.finished {
            if self.options.show_cursor_on_finish {
                let _ = queue!(self.writer, cursor::Show);
            }
            if self.options.synchronized {
                let _ = queue!(self.writer, terminal::EndSynchronizedUpdate);
            }
            let _ = self.writer.flush();
        }
    }
}

