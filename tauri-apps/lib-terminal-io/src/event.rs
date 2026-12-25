use crate::platform;
#[cfg(unix)]
use crate::{Deadline, Query};
use bitflags::bitflags;
use parking_lot::Mutex;
use std::{collections::VecDeque, io, sync::atomic::{AtomicU64, Ordering}, time::{Duration, Instant}};

#[cfg(unix)]
mod decode;

pub use crate::platform::Wake as PollWaker;
pub use crate::output::{DisableMouseCapture, EnableMouseCapture, EnableBracketedPaste,
    DisableBracketedPaste, EnableFocusChange, DisableFocusChange};

bitflags! {
    #[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Hash)]
    pub struct KeyModifiers: u8 {
        const NONE = 0;
        const SHIFT = 1;
        const CONTROL = 2;
        const ALT = 4;
        const SUPER = 8;
        const HYPER = 16;
        const META = 32;
    }
    #[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Hash)]
    pub struct KeyEventState: u8 {
        const NONE = 0;
        const KEYPAD = 1;
        const CAPS_LOCK = 2;
        const NUM_LOCK = 4;
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum KeyEventKind { Press, Repeat, Release }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum KeyCode {
    Backspace, Enter, Left, Right, Up, Down, Home, End, PageUp, PageDown,
    Tab, BackTab, Delete, Insert, F(u8), Char(char), Null, Esc, CapsLock,
    ScrollLock, NumLock, PrintScreen, Pause, Menu, KeypadBegin,
    Media(MediaKeyCode), Modifier(ModifierKeyCode),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum MediaKeyCode {
    Play, Pause, PlayPause, Reverse, Stop, FastForward, Rewind, TrackNext,
    TrackPrevious, Record, LowerVolume, RaiseVolume, MuteVolume,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum ModifierKeyCode {
    LeftShift, LeftControl, LeftAlt, LeftSuper, LeftHyper, LeftMeta,
    RightShift, RightControl, RightAlt, RightSuper, RightHyper, RightMeta,
    IsoLevel3Shift, IsoLevel5Shift,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub struct KeyEvent {
    pub code: KeyCode,
    pub modifiers: KeyModifiers,
    pub kind: KeyEventKind,
    pub state: KeyEventState,
}

impl KeyEvent {
    pub const fn new(code: KeyCode, modifiers: KeyModifiers) -> Self {
        Self { code, modifiers, kind: KeyEventKind::Press, state: KeyEventState::NONE }
    }
    pub const fn new_with_kind(code: KeyCode, modifiers: KeyModifiers, kind: KeyEventKind) -> Self {
        Self { kind, ..Self::new(code, modifiers) }
    }
    pub const fn new_with_kind_and_state(code: KeyCode, modifiers: KeyModifiers, kind: KeyEventKind, state: KeyEventState) -> Self {
        Self { code, modifiers, kind, state }
    }
}

impl From<KeyCode> for KeyEvent {
    fn from(code: KeyCode) -> Self { Self::new(code, KeyModifiers::NONE) }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum MouseButton { Left, Middle, Right }

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub enum MouseEventKind {
    Down(MouseButton), Up(MouseButton), Drag(MouseButton), Moved,
    ScrollUp, ScrollDown, ScrollLeft, ScrollRight,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub struct MouseEvent {
    pub kind: MouseEventKind,
    pub column: u16,
    pub row: u16,
    pub modifiers: KeyModifiers,
}

#[derive(Clone, Debug, Eq, PartialEq, Hash)]
pub enum Event {
    Key(KeyEvent), Mouse(MouseEvent), Resize(u16, u16), Paste(String), FocusGained, FocusLost,
}

#[derive(Debug)]
pub(crate) enum Packet {
    User(Event),
    #[cfg(unix)]
    Position(u16, u16),
    #[cfg(unix)]
    Keyboard,
    #[cfg(unix)]
    Attributes,
    #[cfg(unix)]
    Status,
    Wake,
}

struct Reader {
    device: platform::Device,
    queued: VecDeque<Event>,
}

static READER: Mutex<Option<Reader>> = Mutex::new(None);
static REPORTS: AtomicU64 = AtomicU64::new(0);

pub fn status_reports() -> u64 { REPORTS.load(Ordering::Acquire) }

fn reader(slot: &mut Option<Reader>) -> io::Result<&mut Reader> {
    match slot {
        Some(reader) => Ok(reader),
        None => Ok(slot.insert(Reader { device: platform::Device::open()?, queued: VecDeque::new() })),
    }
}

pub fn poll_waker() -> Option<PollWaker> {
    reader(&mut READER.lock()).ok().map(|r| r.device.waker())
}

impl Reader {
    fn receive(&mut self, timeout: Option<Duration>) -> io::Result<Option<Packet>> {
        let packet = self.device.next(timeout)?;
        match packet {
            Some(Packet::User(event)) => {
                self.queued.push_back(event);
                Ok(None)
            }
            #[cfg(unix)]
            Some(Packet::Status) => {
                REPORTS.fetch_add(1, Ordering::AcqRel);
                Ok(Some(Packet::Status))
            }
            other => Ok(other),
        }
    }
}

pub fn poll(timeout: Duration) -> io::Result<bool> {
    let start = Instant::now();
    let Some(mut slot) = READER.try_lock_for(timeout) else { return Ok(false) };
    let r = reader(&mut slot)?;
    if !r.queued.is_empty() { return Ok(true); }
    r.receive(Some(timeout.saturating_sub(start.elapsed())))?;
    Ok(!r.queued.is_empty())
}

pub fn read() -> io::Result<Event> {
    let mut slot = READER.lock();
    let r = reader(&mut slot)?;
    loop {
        if let Some(event) = r.queued.pop_front() { return Ok(event); }
        r.receive(None)?;
    }
}

#[cfg(unix)]
pub(crate) fn query(query: Query) -> io::Result<Packet> {
    let deadline = Deadline::after(Duration::from_secs(2));
    let mut slot = READER.try_lock_for(deadline.remaining()?)
        .ok_or_else(|| io::Error::from(io::ErrorKind::TimedOut))?;
    let r = reader(&mut slot)?;
    let temporary = !platform::is_raw_mode_enabled()?;
    if temporary { platform::enable_raw_mode()?; }
    let result = (|| {
        match query {
            Query::Cursor => query.send(io::stdout().lock())?,
            Query::Keyboard => std::fs::File::options().write(true).open("/dev/tty")
                .and_then(|file| query.send(file)).or_else(|_| query.send(io::stdout().lock()))?,
        }
        crate::wait_for_reply(&deadline, |left| {
            let packet = r.receive(Some(left))?;
            match (&query, &packet) {
                (Query::Cursor, Some(Packet::Position(..))) |
                (Query::Keyboard, Some(Packet::Keyboard | Packet::Attributes)) => Ok(packet),
                _ => Ok(None),
            }
        })
    })();
    if temporary { platform::disable_raw_mode()?; }
    result
}
