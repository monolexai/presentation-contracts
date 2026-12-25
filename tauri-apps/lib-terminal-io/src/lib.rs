use std::io::{self, Write};
use std::time::{Duration, Instant};

pub mod input;
pub mod output;
pub mod event;
pub mod cursor;
pub mod terminal;
pub mod style;
pub use output::{Command, QueueableCommand};
#[cfg(unix)]
use unix as platform;
#[cfg(windows)]
use windows as platform;
#[cfg(unix)]
pub mod unix;
#[cfg(windows)]
pub mod windows;

pub enum Query {
    Cursor,
    Keyboard,
}

impl Query {
    pub fn send(&self, mut output: impl Write) -> io::Result<()> {
        output.write_all(match self {
            Self::Cursor => b"\x1b[6n",
            Self::Keyboard => b"\x1b[?u\x1b[c",
        })?;
        output.flush()
    }
}

pub struct Deadline(Instant);

impl Deadline {
    pub fn after(duration: Duration) -> Self {
        Self(Instant::now() + duration)
    }

    pub fn remaining(&self) -> io::Result<Duration> {
        self.0.checked_duration_since(Instant::now()).ok_or_else(|| {
            io::Error::new(io::ErrorKind::TimedOut, "terminal reply timed out")
        })
    }
}

pub fn wait_for_reply<T>(
    deadline: &Deadline,
    mut receive: impl FnMut(Duration) -> io::Result<Option<T>>,
) -> io::Result<T> {
    loop {
        match receive(deadline.remaining()?) {
            Ok(Some(reply)) => return Ok(reply),
            Ok(None) => continue,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
}
