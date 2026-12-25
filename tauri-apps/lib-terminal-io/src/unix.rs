use mio::{unix::SourceFd, Events, Interest, Poll, Token};
use signal_hook::consts::SIGWINCH;
use signal_hook_mio::v1_0::Signals;
use std::{io, os::fd::RawFd, sync::Arc, time::{Duration, Instant}};
use std::{fs::File, io::{IsTerminal, Read}, os::fd::{AsFd, AsRawFd}};
use crate::{event::{Event, Packet}, input::Stream};
use parking_lot::Mutex;

fn tty() -> io::Result<File> {
    let stdin = io::stdin();
    if stdin.is_terminal() {
        Ok(stdin.as_fd().try_clone_to_owned()?.into())
    } else {
        File::open("/dev/tty")
    }
}

static SAVED: Mutex<Option<(File, libc::termios)>> = Mutex::new(None);

pub(crate) fn raw() -> bool { SAVED.lock().is_some() }
pub fn is_raw_mode_enabled() -> io::Result<bool> { Ok(raw()) }

fn mode(file: &File, attributes: &libc::termios) -> io::Result<()> {
    if unsafe { libc::tcsetattr(file.as_raw_fd(), libc::TCSANOW, attributes) } == -1 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

pub fn enable_raw_mode() -> io::Result<()> {
    let mut saved = SAVED.lock();
    if saved.is_none() {
        let file = tty()?;
        let mut original = std::mem::MaybeUninit::uninit();
        if unsafe { libc::tcgetattr(file.as_raw_fd(), original.as_mut_ptr()) } == -1 {
            return Err(io::Error::last_os_error());
        }
        let original = unsafe { original.assume_init() };
        let mut current = original;
        unsafe { libc::cfmakeraw(&mut current); }
        mode(&file, &current)?;
        *saved = Some((file, original));
    }
    Ok(())
}

pub fn disable_raw_mode() -> io::Result<()> {
    let mut saved = SAVED.lock();
    if let Some((file, original)) = saved.as_ref() {
        mode(file, original)?;
        *saved = None;
    }
    Ok(())
}

pub fn window_size() -> io::Result<crate::terminal::WindowSize> {
    let mut value = std::mem::MaybeUninit::<libc::winsize>::uninit();
    let mut read = |fd| unsafe { libc::ioctl(fd, libc::TIOCGWINSZ, value.as_mut_ptr()) };
    if read(libc::STDOUT_FILENO) < 0 && read(tty()?.as_raw_fd()) < 0 {
        return Err(io::Error::last_os_error());
    }
    let size = unsafe { value.assume_init() };
    Ok(crate::terminal::WindowSize {
        columns: size.ws_col, rows: size.ws_row, width: size.ws_xpixel, height: size.ws_ypixel,
    })
}

pub fn size() -> io::Result<(u16, u16)> {
    fn dimension(name: &str) -> io::Result<u16> {
        let result = std::process::Command::new("tput").arg(name).output()?;
        String::from_utf8_lossy(&result.stdout).trim().parse().map_err(|_| io::ErrorKind::InvalidData.into())
    }
    match window_size() {
        Ok(s) => Ok((s.columns, s.rows)),
        Err(_) => Ok((dimension("cols")?, dimension("lines")?)),
    }
}

pub(crate) struct Device {
    input: Input,
    file: File,
    stream: Stream<Packet>,
}

impl Device {
    pub fn open() -> io::Result<Self> {
        let file = tty()?;
        Ok(Self { input: Input::new(file.as_raw_fd())?, file, stream: Stream::default() })
    }

    pub fn waker(&self) -> Wake { self.input.waker() }

    pub fn next(&mut self, timeout: Option<Duration>) -> io::Result<Option<Packet>> {
        let start = Instant::now();
        if let Some(packet) = self.stream.next()? { return Ok(Some(packet)); }
        loop {
            let left = timeout.map(|d| d.saturating_sub(start.elapsed()));
            let delay = self.stream.poll_timeout(left);
            let batch = self.input.wait(self.file.as_raw_fd(), delay, |bytes| self.file.read(bytes))?;
            if batch.bytes.is_empty() {
                self.stream.expire_escape(Instant::now());
            } else {
                self.stream.advance(batch.bytes);
            }
            if batch.resized {
                let (cols, rows) = size()?;
                self.stream.push_event(Packet::User(Event::Resize(cols, rows)));
            }
            if batch.notified { self.stream.push_event(Packet::Wake); }
            if let Some(packet) = self.stream.next()? { return Ok(Some(packet)); }
            if timeout.is_some_and(|d| start.elapsed() >= d) { return Ok(None); }
        }
    }
}

const INPUT: Token = Token(0);
const RESIZE: Token = Token(1);
const NOTIFY: Token = Token(2);
pub const READ_SIZE: usize = 8192;

#[derive(Clone, Debug)]
pub struct Wake(Arc<mio::Waker>);

impl Wake {
    pub fn wake(&self) -> io::Result<()> {
        self.0.wake()
    }
}

pub struct Input {
    poll: Poll,
    signals: Signals,
    events: Events,
    wake: Wake,
    bytes: [u8; READ_SIZE],
}

pub struct Batch<'a> {
    pub bytes: &'a [u8],
    pub resized: bool,
    pub notified: bool,
}

impl Input {
    pub fn new(fd: RawFd) -> io::Result<Self> {
        let poll = Poll::new()?;
        let registry = poll.registry();
        let mut signals = Signals::new([SIGWINCH])?;
        registry.register(&mut SourceFd(&fd), INPUT, Interest::READABLE)?;
        registry.register(&mut signals, RESIZE, Interest::READABLE)?;
        let wake = Wake(Arc::new(mio::Waker::new(registry, NOTIFY)?));
        Ok(Self { poll, signals, events: Events::with_capacity(3), wake, bytes: [0; READ_SIZE] })
    }

    pub fn waker(&self) -> Wake {
        self.wake.clone()
    }

    pub fn wait(
        &mut self,
        fd: RawFd,
        timeout: Option<Duration>,
        mut read: impl FnMut(&mut [u8]) -> io::Result<usize>,
    ) -> io::Result<Batch<'_>> {
        let start = Instant::now();
        loop {
            let left = timeout.map(|limit| limit.saturating_sub(start.elapsed()));
            match self.poll.poll(&mut self.events, left) {
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                result => result?,
            }
            break;
        }
        let mut readable = false;
        let mut resized = false;
        let mut notified = false;
        for event in &self.events {
            match event.token() {
                INPUT => readable = true,
                RESIZE => resized |= self.signals.pending().any(|signal| signal == SIGWINCH),
                NOTIFY => notified = true,
                _ => {}
            }
        }
        let count = if readable {
            loop {
                match read(&mut self.bytes) {
                    Ok(0) => return Err(io::Error::new(io::ErrorKind::UnexpectedEof, "input source closed")),
                    Ok(n) => break n,
                    Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                    Err(e) if e.kind() == io::ErrorKind::WouldBlock => break 0,
                    Err(e) => return Err(e),
                }
            }
        } else {
            0
        };
        if count == self.bytes.len() {
            self.poll.registry().reregister(&mut SourceFd(&fd), INPUT, Interest::READABLE)?;
        }
        Ok(Batch { bytes: &self.bytes[..count], resized, notified })
    }
}
