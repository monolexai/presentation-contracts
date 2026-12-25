use std::{collections::VecDeque, io, time::{Duration, Instant}};

pub const ESCAPE_DELAY: Duration = Duration::from_millis(50);
pub const PASTE_IDLE: Duration = Duration::from_secs(1);
pub const PASTE_START: &[u8] = b"\x1b[200~";
pub const PASTE_END: &[u8] = b"\x1b[201~";
pub const MAX_SEQUENCE_BYTES: usize = 4096;

pub trait Decode: Sized {
    const PASTE: bool;
    fn escape() -> Self;
    fn paste(bytes: &[u8]) -> Option<Self>;
    fn event(bytes: &[u8]) -> io::Result<Option<Self>>;
}

#[derive(Debug)]
pub enum Discard {
    Sequence,
    Paste(usize),
}

#[derive(Debug)]
pub struct Stream<T> {
    pub events: VecDeque<io::Result<T>>,
    pub buffer: Vec<u8>,
    pub discard: Option<Discard>,
    pub paste_updated: Option<Instant>,
    discarded_at: Option<Instant>,
    escape: Option<Instant>,
}

impl<T> Default for Stream<T> {
    fn default() -> Self {
        Self {
            events: VecDeque::new(),
            buffer: Vec::new(),
            discard: None,
            paste_updated: None,
            discarded_at: None,
            escape: None,
        }
    }
}

impl<T: Decode> Stream<T> {
    pub fn next(&mut self) -> io::Result<Option<T>> {
        self.events.pop_front().transpose()
    }

    pub fn push_event(&mut self, event: T) {
        self.events.push_back(Ok(event));
    }

    pub fn poll_timeout(&self, timeout: Option<Duration>) -> Option<Duration> {
        let esc = self.escape.map(|at| ESCAPE_DELAY.saturating_sub(at.elapsed()));
        let paste = self.paste_updated.map(|at| PASTE_IDLE.saturating_sub(at.elapsed()));
        timeout.into_iter().chain(esc).chain(paste).min()
    }

    pub fn expire_escape(&mut self, now: Instant) {
        if self.escape.is_some_and(|at| now.saturating_duration_since(at) >= ESCAPE_DELAY) {
            self.escape = None;
            self.buffer.clear();
            self.push_event(T::escape());
        }
        if let Some(at) = self.paste_updated.filter(|at| now.saturating_duration_since(*at) >= PASTE_IDLE) {
            if self.discarded_at.is_some() {
                self.discard_paste(at);
            } else {
                self.finish_paste(self.buffer.len());
            }
        }
    }

    fn finish_paste(&mut self, end: usize) {
        self.paste_updated = None;
        self.discarded_at = None;
        if let Some(event) = T::paste(&self.buffer[..end]) {
            self.push_event(event);
        }
        self.buffer.clear();
    }

    fn refuse(&mut self, message: &'static str) {
        self.buffer = Vec::new();
        self.escape = None;
        self.paste_updated = None;
        self.events.push_back(Err(io::Error::new(io::ErrorKind::InvalidData, message)));
    }

    fn discard_paste(&mut self, at: Instant) {
        let prefix = (1..PASTE_END.len()).rev()
            .find(|&n| self.buffer.ends_with(&PASTE_END[..n])).unwrap_or(0);
        self.discard = Some(Discard::Paste(prefix));
        self.discarded_at = Some(at);
        self.paste_updated = None;
        self.buffer = Vec::new();
    }

    fn recovery_status(&mut self) -> bool {
        match self.buffer.as_slice() {
            [.., 27, b'[', b'0' | b'3', b'n'] => {
                self.buffer.truncate(self.buffer.len() - 4);
                true
            }
            [.., 27] | [.., 27, b'['] | [.., 27, b'[', b'0' | b'3'] => true,
            _ => false,
        }
    }

    fn resume_paste(&mut self, byte: u8, now: Instant) -> bool {
        if byte == PASTE_START[0] {
            self.buffer.clear();
        } else if self.buffer.is_empty() {
            self.discarded_at = Some(now);
            return false;
        }
        self.buffer.push(byte);
        if self.buffer == PASTE_START {
            self.buffer.clear();
            let previous = self.discarded_at.replace(now);
            if previous.is_some_and(|at| now.saturating_duration_since(at) >= PASTE_IDLE) {
                self.discard = None;
                self.paste_updated = Some(now);
                return true;
            }
        } else if !self.recovery_status() && !PASTE_START.starts_with(&self.buffer) {
            self.discarded_at = Some(now);
            self.buffer.clear();
        }
        false
    }

    fn skip(&mut self, byte: u8, now: Instant) -> bool {
        if matches!(self.discard, Some(Discard::Paste(_))) && self.resume_paste(byte, now) {
            return true;
        }
        let done = match &mut self.discard {
            None => return false,
            Some(Discard::Sequence) => (0x40..=0x7e).contains(&byte),
            Some(Discard::Paste(offset)) => {
                *offset = if byte == PASTE_END[*offset] { *offset + 1 } else { usize::from(byte == 27) };
                *offset == PASTE_END.len()
            }
        };
        if done {
            self.discard = None;
            self.discarded_at = None;
            self.buffer.clear();
        }
        true
    }

    pub fn advance(&mut self, bytes: &[u8]) {
        self.advance_at(bytes, Instant::now());
    }

    pub fn advance_at(&mut self, bytes: &[u8], now: Instant) {
        if self.discarded_at.is_some() {
            self.expire_escape(now);
        }
        for &byte in bytes {
            if self.skip(byte, now) {
                continue;
            }
            if self.paste_updated.is_some() {
                if self.buffer.try_reserve(1).is_err() {
                    self.discard_paste(now);
                    self.refuse("terminal input refused: bracketed paste could not fit in memory. Paste discarded.");
                    self.skip(byte, now);
                    continue;
                }
                self.buffer.push(byte);
                if self.discarded_at.is_none() || !self.recovery_status() {
                    self.paste_updated = Some(now);
                }
                if self.buffer.ends_with(PASTE_END) {
                    self.finish_paste(self.buffer.len() - PASTE_END.len());
                }
                continue;
            }
            if self.escape.is_some() && byte == 27 {
                self.push_event(T::escape());
                self.escape = Some(now);
                continue;
            }
            self.buffer.push(byte);
            self.escape = (self.buffer == [27]).then_some(now);
            if self.buffer.len() > MAX_SEQUENCE_BYTES {
                if !(0x40..=0x7e).contains(&byte) {
                    self.discard = Some(Discard::Sequence);
                }
                self.refuse("terminal input refused: escape sequence exceeds 4 KiB; sequence discarded");
                continue;
            }
            if self.buffer == PASTE_START && T::PASTE {
                self.buffer.clear();
                self.paste_updated = Some(now);
                continue;
            }
            match T::event(&self.buffer) {
                Ok(None) => continue,
                Ok(Some(event)) => self.push_event(event),
                Err(_) => {}
            }
            self.buffer.clear();
            self.escape = None;
        }
    }
}

pub fn scalar(bytes: &[u8]) -> io::Result<Option<char>> {
    match std::str::from_utf8(bytes) {
        Ok(text) => text.chars().next().map(Some).ok_or(io::ErrorKind::InvalidData.into()),
        Err(error) if error.error_len().is_none() => Ok(None),
        Err(_) => Err(io::ErrorKind::InvalidData.into()),
    }
}

pub enum Key {
    Escape,
    Enter,
    Tab,
    Backspace,
    Control(char),
    Text(char),
    Function(u8),
    Direction(u8),
}

pub fn key(bytes: &[u8], raw: impl FnOnce() -> bool) -> io::Result<Option<(Key, bool)>> {
    let alt = bytes.first() == Some(&27);
    let data = &bytes[usize::from(alt)..];
    let Some(&first) = data.first() else { return Ok(None) };
    let value = match first {
        b'O' if alt => {
            let Some(&code) = data.get(1) else { return Ok(None) };
            let key = match code {
                b'P'..=b'S' => Key::Function(code - b'P' + 1),
                b'A'..=b'D' | b'H' | b'F' => Key::Direction(code),
                _ => return Err(io::ErrorKind::InvalidData.into()),
            };
            return Ok(Some((key, false)));
        }
        27 => return Ok(Some((Key::Escape, false))),
        b'\r' => Key::Enter,
        b'\n' if !raw() => Key::Enter,
        b'\t' => Key::Tab,
        127 => Key::Backspace,
        0 => Key::Control(' '),
        1..=26 => Key::Control(char::from(first + 96)),
        28..=31 => Key::Control(char::from(first + 24)),
        _ => return Ok(scalar(data)?.map(|c| (Key::Text(c), alt))),
    };
    Ok(Some((value, alt)))
}

pub struct Mouse {
    pub code: u8,
    pub column: u16,
    pub row: u16,
    pub release: bool,
}

pub fn mouse(bytes: &[u8]) -> io::Result<Option<Mouse>> {
    let invalid = || io::Error::from(io::ErrorKind::InvalidData);
    if let Some(data) = bytes.strip_prefix(b"\x1b[M") {
        let [button, x, y, ..] = data else { return Ok(None) };
        return Ok(Some(Mouse {
            code: button.checked_sub(32).ok_or_else(invalid)?,
            column: u16::from(x.saturating_sub(33)),
            row: u16::from(y.saturating_sub(33)),
            release: false,
        }));
    }
    let Some((&end, body)) = bytes.split_last() else { return Ok(None) };
    if !matches!(end, b'M' | b'm') {
        return Ok(None);
    }
    let params = body.strip_prefix(b"\x1b[").ok_or_else(invalid)?;
    let sgr = params.starts_with(b"<");
    let fields = std::str::from_utf8(&params[usize::from(sgr)..]).map_err(|_| invalid())?;
    let mut parts = fields.split(';');
    let mut number = || parts.next().and_then(|s| s.parse::<u16>().ok()).ok_or_else(invalid);
    let code = u8::try_from(number()?).map_err(|_| invalid())?;
    Ok(Some(Mouse {
        code: if sgr { code } else { code.checked_sub(32).ok_or_else(invalid)? },
        column: number()?.saturating_sub(1),
        row: number()?.saturating_sub(1),
        release: sgr && end == b'm',
    }))
}
