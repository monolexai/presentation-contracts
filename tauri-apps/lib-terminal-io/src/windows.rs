use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};
use std::sync::Arc;
use std::time::Duration;
use windows_sys::Win32::Foundation::{WAIT_FAILED, WAIT_OBJECT_0, WAIT_TIMEOUT};
use windows_sys::Win32::System::Threading::{CreateEventW, SetEvent, WaitForMultipleObjects, INFINITE};
use windows_sys::Win32::System::Console::*;
use windows_sys::Win32::Foundation::{INVALID_HANDLE_VALUE, GENERIC_READ, GENERIC_WRITE};
use windows_sys::Win32::Storage::FileSystem::{FILE_SHARE_READ, FILE_SHARE_WRITE};
use crate::{event::*, output::ClearType, style::{Attribute, Color, Colored}};
use parking_lot::Mutex;
use std::{sync::OnceLock, time::Instant};

fn check(result: i32) -> io::Result<()> {
    if result == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
}

fn stdin() -> RawHandle { unsafe { GetStdHandle(STD_INPUT_HANDLE) } }
fn stdout() -> RawHandle { unsafe { GetStdHandle(STD_OUTPUT_HANDLE) } }

fn mode(handle: RawHandle) -> io::Result<u32> {
    let mut bits = 0;
    check(unsafe { GetConsoleMode(handle, &mut bits) })?;
    Ok(bits)
}

static INPUT: Mutex<Option<u32>> = Mutex::new(None);
static MOUSE: Mutex<Option<u32>> = Mutex::new(None);
const COOKED: u32 = ENABLE_PROCESSED_INPUT | ENABLE_ECHO_INPUT | ENABLE_LINE_INPUT;

pub fn is_raw_mode_enabled() -> io::Result<bool> { Ok(mode(stdin())? & COOKED == 0) }

pub fn enable_raw_mode() -> io::Result<()> {
    let mut saved = INPUT.lock();
    let before = mode(stdin())?;
    check(unsafe { SetConsoleMode(stdin(), (before & !(COOKED | ENABLE_VIRTUAL_TERMINAL_INPUT)) | ENABLE_WINDOW_INPUT) })?;
    saved.get_or_insert(before);
    Ok(())
}

fn restore_mode(slot: &Mutex<Option<u32>>) -> io::Result<()> {
    let mut saved = slot.lock();
    if let Some(bits) = *saved {
        check(unsafe { SetConsoleMode(stdin(), bits) })?;
        *saved = None;
    }
    Ok(())
}

pub fn disable_raw_mode() -> io::Result<()> { restore_mode(&INPUT) }

pub(crate) fn mouse(on: bool) -> io::Result<()> {
    if !on { return restore_mode(&MOUSE); }
    let before = mode(stdin())?;
    let bits = (before | ENABLE_MOUSE_INPUT | ENABLE_EXTENDED_FLAGS | ENABLE_WINDOW_INPUT) & !ENABLE_QUICK_EDIT_MODE;
    check(unsafe { SetConsoleMode(stdin(), bits) })?;
    MOUSE.lock().get_or_insert(before);
    Ok(())
}

pub fn ansi() -> bool {
    static VT: OnceLock<bool> = OnceLock::new();
    *VT.get_or_init(|| {
        let Ok(bits) = mode(stdout()) else { return true };
        unsafe { SetConsoleMode(stdout(), bits | ENABLE_VIRTUAL_TERMINAL_PROCESSING) != 0 }
    })
}

pub(crate) fn wrap(on: bool) -> io::Result<()> {
    let bits = mode(stdout())?;
    let next = if on { bits | ENABLE_WRAP_AT_EOL_OUTPUT } else { bits & !ENABLE_WRAP_AT_EOL_OUTPUT };
    check(unsafe { SetConsoleMode(stdout(), next) })
}

static SCREEN: Mutex<Option<(usize, OwnedHandle)>> = Mutex::new(None);
pub(crate) fn alternate(on: bool) -> io::Result<()> {
    let mut screen = SCREEN.lock();
    if on && screen.is_none() {
        let previous = stdout();
        let handle = unsafe { CreateConsoleScreenBuffer(GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE, std::ptr::null(), CONSOLE_TEXTMODE_BUFFER, std::ptr::null()) };
        if handle == INVALID_HANDLE_VALUE { return Err(io::Error::last_os_error()); }
        let owner = unsafe { OwnedHandle::from_raw_handle(handle) };
        check(unsafe { SetConsoleActiveScreenBuffer(handle) })?;
        if let Err(error) = check(unsafe { SetStdHandle(STD_OUTPUT_HANDLE, handle) }) {
            unsafe { SetConsoleActiveScreenBuffer(previous); }
            return Err(error);
        }
        *screen = Some((previous as usize, owner));
    } else if !on {
        if let Some((previous, _)) = screen.as_ref() {
            check(unsafe { SetConsoleActiveScreenBuffer(*previous as RawHandle) })?;
            check(unsafe { SetStdHandle(STD_OUTPUT_HANDLE, *previous as RawHandle) })?;
            *screen = None;
        }
    }
    Ok(())
}

fn info() -> io::Result<CONSOLE_SCREEN_BUFFER_INFO> {
    let mut value = CONSOLE_SCREEN_BUFFER_INFO::default();
    check(unsafe { GetConsoleScreenBufferInfo(stdout(), &mut value) })?;
    Ok(value)
}

pub fn size() -> io::Result<(u16, u16)> {
    let r = info()?.srWindow;
    Ok(((r.Right - r.Left) as u16 + 1, (r.Bottom - r.Top) as u16 + 1))
}

pub fn window_size() -> io::Result<crate::terminal::WindowSize> { Err(io::ErrorKind::Unsupported.into()) }

pub fn position() -> io::Result<(u16, u16)> {
    let current = info()?;
    let r = current.srWindow;
    Ok(((current.dwCursorPosition.X - r.Left).max(0) as u16, (current.dwCursorPosition.Y - r.Top).max(0) as u16))
}

pub(crate) fn move_to(x: u16, y: u16) -> io::Result<()> {
    let r = info()?.srWindow;
    let pos = COORD { X: r.Left.saturating_add_unsigned(x), Y: r.Top.saturating_add_unsigned(y) };
    check(unsafe { SetConsoleCursorPosition(stdout(), pos) })
}

static POSITION: Mutex<Option<(u16,u16)>> = Mutex::new(None);
pub(crate) fn save() -> io::Result<()> { *POSITION.lock() = Some(position()?); Ok(()) }
pub(crate) fn restore() -> io::Result<()> {
    if let Some((x, y)) = *POSITION.lock() { move_to(x, y)?; }
    Ok(())
}

pub(crate) fn visible(show: bool) -> io::Result<()> {
    let mut value = CONSOLE_CURSOR_INFO::default();
    check(unsafe { GetConsoleCursorInfo(stdout(), &mut value) })?;
    value.bVisible = i32::from(show);
    check(unsafe { SetConsoleCursorInfo(stdout(), &value) })
}

pub(crate) fn clear(kind: ClearType) -> io::Result<()> {
    let buffer = info()?;
    let width = buffer.dwSize.X as u32;
    let (y, count) = match kind {
        ClearType::All => (0, width * buffer.dwSize.Y as u32),
        ClearType::CurrentLine => (buffer.dwCursorPosition.Y, width),
    };
    let start = COORD { X: 0, Y: y };
    let mut written = 0;
    check(unsafe { FillConsoleOutputCharacterW(stdout(), 32, count, start, &mut written) })?;
    check(unsafe { FillConsoleOutputAttribute(stdout(), buffer.wAttributes, count, start, &mut written) })
}

static DEFAULT_STYLE: OnceLock<u16> = OnceLock::new();
pub(crate) fn color(channel: u8, color: Color) -> io::Result<()> {
    if channel == 58 || Colored::ansi_color_disabled_memoized() { return Ok(()); }
    let current = info()?.wAttributes;
    let original = *DEFAULT_STYLE.get_or_init(|| current);
    let shift = if channel == 48 { 4 } else { 0 };
    let n = u16::from(color.index());
    let nibble = if color == Color::Reset { (original >> shift) & 15 }
        else { (n & 10) | ((n & 1) << 2) | ((n & 4) >> 2) };
    let next = current & !(15 << shift) | (nibble << shift);
    check(unsafe { SetConsoleTextAttribute(stdout(), next) })
}

pub(crate) fn attribute(a: Attribute) -> io::Result<()> {
    let bits = info()?.wAttributes;
    let original = *DEFAULT_STYLE.get_or_init(|| bits);
    let next = match a {
        Attribute::Reset => original,
        Attribute::Bold => bits | FOREGROUND_INTENSITY,
        Attribute::NormalIntensity | Attribute::Dim => bits & !FOREGROUND_INTENSITY,
        Attribute::Reverse => bits | COMMON_LVB_REVERSE_VIDEO,
        Attribute::NoReverse => bits & !COMMON_LVB_REVERSE_VIDEO,
        Attribute::Underlined => bits | COMMON_LVB_UNDERSCORE,
        Attribute::NoUnderline => bits & !COMMON_LVB_UNDERSCORE,
        _ => bits,
    };
    check(unsafe { SetConsoleTextAttribute(stdout(), next) })
}

fn modifiers(flags: u32) -> KeyModifiers {
    let mut mods = KeyModifiers::NONE;
    mods.set(KeyModifiers::SHIFT, flags & SHIFT_PRESSED != 0);
    mods.set(KeyModifiers::ALT, flags & (LEFT_ALT_PRESSED | RIGHT_ALT_PRESSED) != 0);
    mods.set(KeyModifiers::CONTROL, flags & (LEFT_CTRL_PRESSED | RIGHT_CTRL_PRESSED) != 0);
    mods
}

pub(crate) struct Device {
    wake: Wake,
    high: [Option<u16>; 2],
    buttons: u32,
    repeated: Option<(KeyEvent, u16)>,
}

impl Device {
    pub fn open() -> io::Result<Self> {
        Ok(Self { wake: Wake::new()?, high: [None; 2], buttons: 0, repeated: None })
    }
    pub fn waker(&self) -> Wake { self.wake.clone() }

    fn key(&mut self, input: KEY_EVENT_RECORD) -> Option<Event> {
        use KeyCode::*;
        let flags = input.dwControlKeyState;
        let mut mods = modifiers(flags);
        let pressed = input.bKeyDown != 0;
        let kind = if pressed { KeyEventKind::Press } else { KeyEventKind::Release };
        let unit = unsafe { input.uChar.UnicodeChar };
        let pending = &mut self.high[usize::from(pressed)];
        if (0xd800..=0xdbff).contains(&unit) { *pending = Some(unit); return None; }
        let upper = pending.take();
        let code = match input.wVirtualKeyCode {
            8 => Backspace, 9 if mods.contains(KeyModifiers::SHIFT) => BackTab, 9 => Tab,
            13 => Enter, 27 => Esc, 33 => PageUp, 34 => PageDown, 35 => End, 36 => Home,
            37 => Left, 38 => Up, 39 => Right, 40 => Down, 45 => Insert, 46 => Delete,
            vk @ 112..=135 => F((vk - 111) as u8),
            _ if (0xdc00..=0xdfff).contains(&unit) => {
                Char(char::decode_utf16([upper?, unit]).next()?.ok()?)
            }
            _ if (1..=26).contains(&unit) => {
                mods |= KeyModifiers::CONTROL;
                Char(char::from(unit as u8 + 96))
            }
            _ if (28..=31).contains(&unit) => {
                mods |= KeyModifiers::CONTROL;
                Char(char::from(unit as u8 + 24))
            }
            _ if unit == 0 && input.wVirtualKeyCode == 32 => Char(' '),
            _ if unit == 0 => return None,
            _ => {
                if flags & (RIGHT_ALT_PRESSED | LEFT_CTRL_PRESSED) == (RIGHT_ALT_PRESSED | LEFT_CTRL_PRESSED) {
                    mods.remove(KeyModifiers::CONTROL | KeyModifiers::ALT);
                }
                Char(char::from_u32(u32::from(unit))?)
            }
        };
        let mut state = KeyEventState::NONE;
        state.set(KeyEventState::CAPS_LOCK, flags & CAPSLOCK_ON != 0);
        state.set(KeyEventState::NUM_LOCK, flags & NUMLOCK_ON != 0);
        state.set(KeyEventState::KEYPAD, (96..=111).contains(&input.wVirtualKeyCode));
        let key = KeyEvent { code, modifiers: mods, kind, state };
        if pressed && input.wRepeatCount > 1 {
            self.repeated = Some((KeyEvent { kind: KeyEventKind::Repeat, ..key }, input.wRepeatCount - 1));
        }
        Some(Event::Key(key))
    }

    fn pointer(&mut self, record: MOUSE_EVENT_RECORD) -> Option<Event> {
        use MouseEventKind::*;
        let down = record.dwButtonState & 7;
        let changed = self.buttons ^ down;
        self.buttons = down;
        let button = |bits| match bits {
            1 => Some(MouseButton::Left), 2 => Some(MouseButton::Right),
            4 => Some(MouseButton::Middle), _ => None,
        };
        let positive = record.dwButtonState as i32 > 0;
        let kind = match record.dwEventFlags {
            MOUSE_WHEELED => if positive { ScrollUp } else { ScrollDown },
            MOUSE_HWHEELED => if positive { ScrollRight } else { ScrollLeft },
            MOUSE_MOVED => button(down).map_or(Moved, Drag),
            DOUBLE_CLICK => Down(button(down)?),
            _ if changed & down != 0 => Down(button(changed & down)?),
            _ => Up(button(changed)?),
        };
        let viewport = info().ok()?.srWindow;
        Some(Event::Mouse(MouseEvent {
            kind, modifiers: modifiers(record.dwControlKeyState),
            column: (record.dwMousePosition.X - viewport.Left).max(0) as u16,
            row: (record.dwMousePosition.Y - viewport.Top).max(0) as u16,
        }))
    }

    pub fn next(&mut self, timeout: Option<Duration>) -> io::Result<Option<Packet>> {
        if let Some((key, count)) = self.repeated.take() {
            if count > 1 { self.repeated = Some((key, count - 1)); }
            return Ok(Some(Packet::User(Event::Key(key))));
        }
        let start = Instant::now();
        loop {
            let handle = stdin();
            match wait(handle, Some(&self.wake), timeout.map(|t| t.saturating_sub(start.elapsed()))) {
                Ok(None) => return Ok(None),
                Err(e) if e.kind() == io::ErrorKind::Interrupted => return Ok(Some(Packet::Wake)),
                Err(e) => return Err(e),
                Ok(Some(_)) => {}
            }
            let mut count = 0;
            let mut record = INPUT_RECORD::default();
            check(unsafe { ReadConsoleInputW(handle, &mut record, 1, &mut count) })?;
            if count == 0 { return Err(io::ErrorKind::UnexpectedEof.into()); }
            let event = match u32::from(record.EventType) {
                KEY_EVENT => self.key(unsafe { record.Event.KeyEvent }),
                MOUSE_EVENT => self.pointer(unsafe { record.Event.MouseEvent }),
                WINDOW_BUFFER_SIZE_EVENT => {
                    let (w, h) = size()?;
                    Some(Event::Resize(w, h))
                }
                FOCUS_EVENT => Some(if unsafe { record.Event.FocusEvent.bSetFocus } == 0 {
                    Event::FocusLost
                } else { Event::FocusGained }),
                _ => None,
            };
            if let Some(event) = event { return Ok(Some(Packet::User(event))); }
            if timeout.is_some_and(|t| start.elapsed() >= t) { return Ok(None); }
        }
    }
}

#[derive(Clone, Debug)]
pub struct Wake(Arc<OwnedHandle>);

impl Wake {
    pub fn new() -> io::Result<Self> {
        let handle = unsafe { CreateEventW(std::ptr::null(), 0, 0, std::ptr::null()) };
        if handle.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(Arc::new(unsafe { OwnedHandle::from_raw_handle(handle) })))
    }

    pub fn wake(&self) -> io::Result<()> {
        if unsafe { SetEvent(self.0.as_raw_handle()) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}

pub fn wait(input: RawHandle, wake: Option<&Wake>, timeout: Option<Duration>) -> io::Result<Option<bool>> {
    let handles = [input, wake.map_or(std::ptr::null_mut(), |w| w.0.as_raw_handle())];
    let count = if wake.is_some() { 2 } else { 1 };
    let millis = timeout.map_or(INFINITE, |time| {
        time.as_nanos().div_ceil(1_000_000).min(u128::from(INFINITE - 1)) as u32
    });
    match unsafe { WaitForMultipleObjects(count, handles.as_ptr(), 0, millis) } {
        WAIT_OBJECT_0 => Ok(Some(true)),
        WAIT_TIMEOUT => Ok(None),
        WAIT_FAILED => Err(io::Error::last_os_error()),
        result if result == WAIT_OBJECT_0 + 1 => Err(io::ErrorKind::Interrupted.into()),
        _ => Err(io::Error::other("console wait failed")),
    }
}
