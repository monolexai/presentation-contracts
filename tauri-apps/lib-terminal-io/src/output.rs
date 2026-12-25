use std::fmt::{self, Display, Formatter};
use std::io::{self, Write};

pub struct Print<T>(pub T);
#[derive(Clone, Copy)]
pub struct MoveTo(pub u16, pub u16);
#[derive(Clone, Copy)]
pub struct Clear(pub ClearType);
#[derive(Clone, Copy)]
pub enum ClearType {
    All,
    CurrentLine,
}

pub trait Command: Display {
    #[cfg(windows)]
    fn is_ansi_code_supported(&self) -> bool { crate::windows::ansi() }
    #[cfg(windows)]
    fn execute_winapi(&self) -> io::Result<()> { Ok(()) }
}

pub trait QueueableCommand: Write {
    fn queue(&mut self, command: impl Command) -> io::Result<&mut Self> {
        #[cfg(windows)]
        if !command.is_ansi_code_supported() {
            self.flush()?;
            command.execute_winapi()?;
            return Ok(self);
        }
        write!(self, "{command}")?;
        Ok(self)
    }
}

impl<W: Write + ?Sized> QueueableCommand for W {}

impl<T: Display> Command for Print<T> {
    #[cfg(windows)]
    fn is_ansi_code_supported(&self) -> bool { true }
}

impl Command for MoveTo {
    #[cfg(windows)]
    fn execute_winapi(&self) -> io::Result<()> { crate::windows::move_to(self.0, self.1) }
}

impl Command for Clear {
    #[cfg(windows)]
    fn execute_winapi(&self) -> io::Result<()> { crate::windows::clear(self.0) }
}

pub const BEGIN_SYNC: &str = "\x1b[?2026h";
pub const END_SYNC: &str = "\x1b[?2026l";

macro_rules! command {
    ($name:ident, $bytes:expr, $native:expr $(, $ansi:expr)?) => {
        #[derive(Clone, Copy)]
        pub struct $name;
        impl Display for $name {
            fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result { f.write_str($bytes) }
        }
        impl Command for $name {
            $(#[cfg(windows)]
            fn is_ansi_code_supported(&self) -> bool { $ansi })?
            #[cfg(windows)]
            fn execute_winapi(&self) -> io::Result<()> { $native }
        }
    };
}

command!(Hide, "\x1b[?25l", crate::windows::visible(false));
command!(Show, "\x1b[?25h", crate::windows::visible(true));
command!(SavePosition, "\x1b7", crate::windows::save());
command!(RestorePosition, "\x1b8", crate::windows::restore());
command!(BeginSynchronizedUpdate, BEGIN_SYNC, Ok(()));
command!(EndSynchronizedUpdate, END_SYNC, Ok(()));
command!(DisableLineWrap, "\x1b[?7l", crate::windows::wrap(false));
command!(EnableLineWrap, "\x1b[?7h", crate::windows::wrap(true));
command!(EnterAlternateScreen, "\x1b[?1049h", crate::windows::alternate(true));
command!(LeaveAlternateScreen, "\x1b[?1049l", crate::windows::alternate(false));
command!(EnableFocusChange, "\x1b[?1004h", Ok(()));
command!(DisableFocusChange, "\x1b[?1004l", Ok(()));
command!(EnableBracketedPaste, "\x1b[?2004h", Ok(()));
command!(DisableBracketedPaste, "\x1b[?2004l", Ok(()));
command!(EnableMouseCapture, "\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1015h\x1b[?1006h", crate::windows::mouse(true), false);
command!(DisableMouseCapture, "\x1b[?1006l\x1b[?1015l\x1b[?1003l\x1b[?1002l\x1b[?1000l", crate::windows::mouse(false), false);

impl<T: Display> Display for Print<T> {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}

impl Display for MoveTo {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        write!(f, "\x1b[{};{}H", u32::from(self.1) + 1, u32::from(self.0) + 1)
    }
}

impl Display for Clear {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        f.write_str(match self.0 {
            ClearType::All => "\x1b[2J",
            ClearType::CurrentLine => "\x1b[2K",
        })
    }
}

#[macro_export]
macro_rules! queue {
    ($out:expr, $($item:expr),+ $(,)?) => {{
        use std::io::Write as _;
        use $crate::QueueableCommand as _;
        let writer = $out.by_ref();
        (|| -> std::io::Result<()> {
            $(writer.queue($item)?;)+
            Ok(())
        })()
    }};
}

#[macro_export]
macro_rules! execute {
    ($out:expr, $($item:expr),+ $(,)?) => {{
        use std::io::Write as _;
        let sink = $out.by_ref();
        $crate::queue!(sink, $($item),+).and_then(|()| sink.flush())
    }};
}
