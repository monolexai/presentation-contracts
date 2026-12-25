use super::{Event, KeyCode as Code, KeyEvent, KeyEventKind, KeyEventState as State,
    KeyModifiers as Mods, MediaKeyCode, ModifierKeyCode, MouseButton, MouseEvent, MouseEventKind, Packet};
use crate::input;
use std::io;

fn invalid() -> io::Error { io::ErrorKind::InvalidData.into() }

fn plain(bytes: &[u8]) -> io::Result<Option<Packet>> {
    use input::Key;
    let Some((key, alt)) = input::key(bytes, crate::unix::raw)? else { return Ok(None) };
    let mut mods = if alt { Mods::ALT } else { Mods::NONE };
    let code = match key {
        Key::Text(c) => {
            mods.set(Mods::SHIFT, c.is_uppercase());
            Code::Char(c)
        }
        Key::Control(c) => { mods |= Mods::CONTROL; Code::Char(c) }
        Key::Escape => Code::Esc,
        Key::Enter => Code::Enter,
        Key::Tab => Code::Tab,
        Key::Backspace => Code::Backspace,
        Key::Direction(letter) => direction(letter).ok_or_else(invalid)?,
        Key::Function(number) => Code::F(number),
    };
    Ok(Some(Packet::User(Event::Key(KeyEvent::new(code, mods)))))
}

fn direction(letter: u8) -> Option<Code> {
    Some(match letter {
        b'A' => Code::Up, b'B' => Code::Down, b'C' => Code::Right, b'D' => Code::Left,
        b'H' => Code::Home, b'F' => Code::End, b'E' => Code::KeypadBegin,
        b'P'..=b'S' => Code::F(letter - b'P' + 1),
        _ => return None,
    })
}

fn numbered(n: u32) -> Option<Code> {
    Some(match n {
        1 | 7 => Code::Home, 2 => Code::Insert, 3 => Code::Delete,
        4 | 8 => Code::End, 5 => Code::PageUp, 6 => Code::PageDown,
        11..=15 => Code::F((n - 10) as u8),
        17..=21 => Code::F((n - 11) as u8),
        23..=26 => Code::F((n - 12) as u8),
        28..=29 => Code::F((n - 13) as u8),
        31..=34 => Code::F((n - 14) as u8),
        _ => return None,
    })
}

fn scalar_code(n: u32, mods: &mut Mods, state: &mut State) -> Option<Code> {
    use Code::*;
    use MediaKeyCode as M;
    use ModifierKeyCode as K;
    if (57399..=57427).contains(&n) { *state |= State::KEYPAD; }
    Some(match n {
        9 | 57346 if mods.contains(Mods::SHIFT) => BackTab,
        9 | 57346 => Tab, 13 | 57345 | 57414 => Enter,
        10 if !crate::unix::raw() => Enter,
        27 | 57344 => Esc, 127 | 57347 => Backspace,
        57348 | 57425 => Insert, 57349 | 57426 => Delete,
        57350 | 57417 => Left, 57351 | 57418 => Right,
        57352 | 57419 => Up, 57353 | 57420 => Down,
        57354 | 57421 => PageUp, 57355 | 57422 => PageDown,
        57356 | 57423 => Home, 57357 | 57424 => End,
        57358 => CapsLock, 57359 => ScrollLock, 57360 => NumLock,
        57361 => PrintScreen, 57362 => Pause, 57363 => Menu,
        57364..=57398 => F((n - 57363) as u8),
        57399..=57408 => Char(char::from(b'0' + (n - 57399) as u8)),
        57409 => Char('.'), 57410 => Char('/'), 57411 => Char('*'), 57412 => Char('-'),
        57413 => Char('+'), 57415 => Char('='), 57416 => Char(','), 57427 => KeypadBegin,
        57428..=57440 => Media([M::Play, M::Pause, M::PlayPause, M::Reverse, M::Stop,
            M::FastForward, M::Rewind, M::TrackNext, M::TrackPrevious, M::Record,
            M::LowerVolume, M::RaiseVolume, M::MuteVolume][(n - 57428) as usize]),
        57441..=57452 => {
            let index = (n - 57441) as usize;
            *mods |= [Mods::SHIFT, Mods::CONTROL, Mods::ALT, Mods::SUPER, Mods::HYPER, Mods::META][index % 6];
            Modifier([K::LeftShift, K::LeftControl, K::LeftAlt, K::LeftSuper, K::LeftHyper,
                K::LeftMeta, K::RightShift, K::RightControl, K::RightAlt, K::RightSuper,
                K::RightHyper, K::RightMeta][index])
        }
        57453 => Modifier(K::IsoLevel3Shift), 57454 => Modifier(K::IsoLevel5Shift),
        _ => Char(char::from_u32(n)?),
    })
}

fn keyboard(body: &str, final_byte: u8) -> Option<KeyEvent> {
    let mut fields = body.split(';');
    let mut keys = fields.next()?.split(':');
    let first = keys.next()?;
    let n = if first.is_empty() { 1 } else { first.parse().ok()? };
    let mut flags = fields.next().unwrap_or("").split(':');
    let mask = flags.next()?.parse::<u16>().unwrap_or(1).saturating_sub(1);
    let mut modifiers = Mods::NONE;
    for (i, flag) in [Mods::SHIFT, Mods::ALT, Mods::CONTROL, Mods::SUPER, Mods::HYPER, Mods::META].into_iter().enumerate() {
        if mask & (1 << i) != 0 { modifiers |= flag; }
    }
    let kind = match flags.next() {
        Some("2") => KeyEventKind::Repeat,
        Some("3") => KeyEventKind::Release,
        _ => KeyEventKind::Press,
    };
    let mut state = State::NONE;
    state.set(State::CAPS_LOCK, mask & 64 != 0);
    state.set(State::NUM_LOCK, mask & 128 != 0);
    let code = match final_byte {
        b'u' => {
            let mut code = scalar_code(n, &mut modifiers, &mut state)?;
            if modifiers.contains(Mods::SHIFT) && matches!(code, Code::Char(_)) {
                if let Some(ch) = keys.next().and_then(|s| s.parse().ok()).and_then(char::from_u32) {
                    modifiers.remove(Mods::SHIFT);
                    code = Code::Char(ch);
                }
            }
            code
        }
        b'~' if n == 27 => scalar_code(fields.next()?.parse().ok()?, &mut modifiers, &mut state)?,
        b'~' => numbered(n)?,
        b'Z' => { modifiers |= Mods::SHIFT; Code::BackTab }
        letter => direction(letter)?,
    };
    Some(KeyEvent { code, kind, modifiers, state })
}

fn pointer(bytes: &[u8]) -> io::Result<Option<Packet>> {
    use MouseEventKind::*;
    let Some(m) = input::mouse(bytes)? else { return Ok(None) };
    let mut modifiers = Mods::NONE;
    modifiers.set(Mods::SHIFT, m.code & 4 != 0);
    modifiers.set(Mods::ALT, m.code & 8 != 0);
    modifiers.set(Mods::CONTROL, m.code & 16 != 0);
    let kind = match m.code & 0xe3 {
        0..=2 | 32..=34 => {
            let button = [MouseButton::Left, MouseButton::Middle, MouseButton::Right][(m.code & 3) as usize];
            if m.code & 32 != 0 { Drag(button) } else if m.release { Up(button) } else { Down(button) }
        }
        3 => Up(MouseButton::Left), 35 | 96 | 97 => Moved,
        64 => ScrollUp, 65 => ScrollDown, 66 => ScrollLeft, 67 => ScrollRight,
        _ => return Err(invalid()),
    };
    Ok(Some(Packet::User(Event::Mouse(MouseEvent { column: m.column, row: m.row, kind, modifiers }))))
}

impl input::Decode for Packet {
    const PASTE: bool = true;
    fn escape() -> Self { Self::User(Event::Key(Code::Esc.into())) }
    fn paste(bytes: &[u8]) -> Option<Self> {
        Some(Self::User(Event::Paste(String::from_utf8_lossy(bytes).into_owned())))
    }
    fn event(bytes: &[u8]) -> io::Result<Option<Self>> {
        let Some(csi) = bytes.strip_prefix(b"\x1b[") else { return plain(bytes) };
        if csi.starts_with(b"M") { return pointer(bytes); }
        if csi == b"[" { return Ok(None); }
        let Some((&end, params)) = csi.split_last() else { return Ok(None) };
        if !(0x40..=0x7e).contains(&end) { return Ok(None); }
        if matches!(end, b'm' | b'M') { return pointer(bytes); }
        let body = std::str::from_utf8(params).map_err(|_| invalid())?;
        Ok(Some(match (body, end) {
            ("", b'I') => Self::User(Event::FocusGained),
            ("", b'O') => Self::User(Event::FocusLost),
            ("0" | "3", b'n') => Self::Status,
            ("[", b'A'..=b'E') => Self::User(Event::Key(Code::F(end - b'A' + 1).into())),
            (_, b'u') if body.starts_with('?') => Self::Keyboard,
            (_, b'c') if body.starts_with('?') => Self::Attributes,
            (_, b'R') if body.contains(';') && !body.contains(':') => {
                let (row, column) = body.split_once(';').ok_or_else(invalid)?;
                Self::Position(column.parse::<u16>().map_err(|_| invalid())?.saturating_sub(1),
                    row.parse::<u16>().map_err(|_| invalid())?.saturating_sub(1))
            }
            _ => Self::User(Event::Key(keyboard(body, end).ok_or_else(invalid)?)),
        }))
    }
}
