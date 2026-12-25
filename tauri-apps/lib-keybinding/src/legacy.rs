use lib_terminal_io::event::{KeyCode, KeyEvent, KeyModifiers};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AppAction {
    Quit,
    NewTab,
    CloseTab,
    NextTab,
    PrevTab,
    ToggleSidebar,
    RenameTab,
    Find,
    GotoTab1,
    GotoTab2,
    GotoTab3,
    GotoTab4,
    GotoTab5,
    GotoTab6,
    GotoTab7,
    GotoTab8,
    GotoTab9,
    PromptBox,
    OpenSpotlight,
    OpenSectionMenu,
}

pub enum KeyResult {
    Action(AppAction),
    Pty(Vec<u8>),
    Ignore,
}

pub fn key_id(event: &KeyEvent) -> String {
    let mut parts = Vec::new();
    if event.modifiers.contains(KeyModifiers::CONTROL) {
        parts.push("ctrl".to_string());
    }
    if event.modifiers.contains(KeyModifiers::ALT) {
        parts.push("alt".to_string());
    }
    if event.modifiers.contains(KeyModifiers::SHIFT) {
        if !matches!(event.code, KeyCode::Char(_)) {
            parts.push("shift".to_string());
        }
    }

    let key = match event.code {
        KeyCode::Char(c) => {
            if c == ' ' {
                "space".to_string()
            } else {
                c.to_lowercase().to_string()
            }
        }
        KeyCode::Enter => "enter".into(),
        KeyCode::Tab => "tab".into(),
        KeyCode::Backspace => "backspace".into(),
        KeyCode::Delete => "delete".into(),
        KeyCode::Esc => "esc".into(),
        KeyCode::Up => "up".into(),
        KeyCode::Down => "down".into(),
        KeyCode::Left => "left".into(),
        KeyCode::Right => "right".into(),
        KeyCode::Home => "home".into(),
        KeyCode::End => "end".into(),
        KeyCode::PageUp => "pageup".into(),
        KeyCode::PageDown => "pagedown".into(),
        KeyCode::Insert => "insert".into(),
        KeyCode::F(n) => format!("f{}", n),
        _ => return String::new(),
    };

    parts.push(key);
    parts.join("+")
}

fn parse_send(s: &str) -> Vec<u8> {
    let mut result = Vec::new();
    let bytes = s.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            match bytes[i + 1] {
                b'x' | b'X' if i + 3 < bytes.len() => {
                    if let Ok(val) = u8::from_str_radix(
                        std::str::from_utf8(&bytes[i + 2..i + 4]).unwrap_or(""),
                        16,
                    ) {
                        result.push(val);
                        i += 4;
                        continue;
                    }
                }
                b'e' | b'E' => {
                    result.push(0x1b);
                    i += 2;
                    continue;
                }
                b'n' => {
                    result.push(b'\n');
                    i += 2;
                    continue;
                }
                b'r' => {
                    result.push(b'\r');
                    i += 2;
                    continue;
                }
                b't' => {
                    result.push(b'\t');
                    i += 2;
                    continue;
                }
                b'\\' => {
                    result.push(b'\\');
                    i += 2;
                    continue;
                }
                _ => {}
            }
        }
        result.push(bytes[i]);
        i += 1;
    }
    result
}

#[derive(Debug, Serialize, Deserialize, Default)]
pub struct KeybindingConfig {
    #[serde(default)]
    pub actions: HashMap<String, AppAction>,

    #[serde(default)]
    pub pty: HashMap<String, String>,
}

impl KeybindingConfig {
    pub fn config_path() -> PathBuf {
        dirs::data_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("Monolex/keybindings.json")
    }

    pub fn load() -> Self {
        let path = Self::config_path();
        match std::fs::read_to_string(&path) {
            Ok(content) => serde_json::from_str(&content).unwrap_or_default(),
            Err(_) => Self::default(),
        }
    }
}

pub struct KeybindingEngine {
    action_overrides: HashMap<String, AppAction>,
    pty_overrides: HashMap<String, Vec<u8>>,
    default_actions: HashMap<String, AppAction>,
}

impl KeybindingEngine {
    pub fn load() -> Self {
        let config = KeybindingConfig::load();

        let mut pty_overrides = HashMap::new();
        for (key, send) in &config.pty {
            if key.starts_with('_') {
                continue;
            }
            let bytes = parse_send(send);
            if !bytes.is_empty() {
                pty_overrides.insert(key.clone(), bytes);
            }
        }

        let default_actions: HashMap<String, AppAction> = [
            ("ctrl+q", AppAction::Quit),
            ("ctrl+t", AppAction::NewTab),
            ("ctrl+w", AppAction::CloseTab),
            ("ctrl+n", AppAction::NextTab),
            ("ctrl+p", AppAction::PrevTab),
            ("ctrl+]", AppAction::NextTab),
            ("ctrl+[", AppAction::PrevTab),
            ("ctrl+b", AppAction::ToggleSidebar),
            ("ctrl+r", AppAction::RenameTab),
            ("ctrl+s", AppAction::Find),
            ("@", AppAction::PromptBox),
            ("ctrl+k", AppAction::OpenSpotlight),
            ("alt+1", AppAction::GotoTab1),
            ("alt+2", AppAction::GotoTab2),
            ("alt+3", AppAction::GotoTab3),
            ("alt+4", AppAction::GotoTab4),
            ("alt+5", AppAction::GotoTab5),
            ("alt+6", AppAction::GotoTab6),
            ("alt+7", AppAction::GotoTab7),
            ("alt+8", AppAction::GotoTab8),
            ("alt+9", AppAction::GotoTab9),
        ]
        .iter()
        .map(|(k, v)| (k.to_string(), v.clone()))
        .collect();

        Self {
            action_overrides: config.actions,
            pty_overrides,
            default_actions,
        }
    }

    pub fn resolve(&self, event: KeyEvent) -> KeyResult {
        let id = key_id(&event);
        if id.is_empty() {
            return KeyResult::Ignore;
        }

        if let Some(action) = self.action_overrides.get(&id) {
            return KeyResult::Action(action.clone());
        }

        if let Some(bytes) = self.pty_overrides.get(&id) {
            return KeyResult::Pty(bytes.clone());
        }

        if let Some(action) = self.default_actions.get(&id) {
            return KeyResult::Action(action.clone());
        }

        let bytes = Self::default_pty_encoding(event);
        if bytes.is_empty() {
            KeyResult::Ignore
        } else {
            KeyResult::Pty(bytes)
        }
    }

    pub fn default_pty_encoding(event: KeyEvent) -> Vec<u8> {
        let ctrl = event.modifiers.contains(KeyModifiers::CONTROL);
        let alt = event.modifiers.contains(KeyModifiers::ALT);
        let shift = event.modifiers.contains(KeyModifiers::SHIFT);

        match event.code {
            KeyCode::Char(c) => {
                if ctrl {
                    let byte = (c.to_ascii_lowercase() as u8)
                        .wrapping_sub(b'a')
                        .wrapping_add(1);
                    if byte <= 26 {
                        return vec![byte];
                    }
                    match c {
                        ' ' => return vec![0x00],
                        '\\' => return vec![0x1c],
                        ']' => return vec![0x1d],
                        _ => {}
                    }
                }
                if alt {
                    let mut bytes = vec![0x1b];
                    let mut buf = [0u8; 4];
                    bytes.extend_from_slice(c.encode_utf8(&mut buf).as_bytes());
                    return bytes;
                }
                let mut buf = [0u8; 4];
                c.encode_utf8(&mut buf).as_bytes().to_vec()
            }
            KeyCode::Enter => vec![b'\r'],
            KeyCode::Tab => {
                if shift {
                    vec![0x1b, b'[', b'Z']
                } else {
                    vec![b'\t']
                }
            }
            KeyCode::Backspace => {
                if alt {
                    vec![0x1b, 0x7f]
                } else if ctrl {
                    vec![0x08]
                } else {
                    vec![0x7f]
                }
            }
            KeyCode::Delete => {
                if alt {
                    vec![0x1b, b'[', b'3', b';', b'3', b'~']
                } else if ctrl {
                    vec![0x1b, b'[', b'3', b';', b'5', b'~']
                } else {
                    vec![0x1b, b'[', b'3', b'~']
                }
            }
            KeyCode::Esc => vec![0x1b],
            KeyCode::Up => Self::arrow(b'A', ctrl, alt, shift),
            KeyCode::Down => Self::arrow(b'B', ctrl, alt, shift),
            KeyCode::Right => Self::arrow(b'C', ctrl, alt, shift),
            KeyCode::Left => Self::arrow(b'D', ctrl, alt, shift),
            KeyCode::Home => {
                if shift || ctrl || alt {
                    Self::csi_mod(b'H', ctrl, alt, shift)
                } else {
                    vec![0x1b, b'[', b'H']
                }
            }
            KeyCode::End => {
                if shift || ctrl || alt {
                    Self::csi_mod(b'F', ctrl, alt, shift)
                } else {
                    vec![0x1b, b'[', b'F']
                }
            }
            KeyCode::PageUp => vec![0x1b, b'[', b'5', b'~'],
            KeyCode::PageDown => vec![0x1b, b'[', b'6', b'~'],
            KeyCode::Insert => vec![0x1b, b'[', b'2', b'~'],
            KeyCode::BackTab => vec![0x1b, b'[', b'Z'],
            KeyCode::F(n) => Self::f_key(n),
            _ => vec![],
        }
    }

    fn arrow(dir: u8, ctrl: bool, alt: bool, shift: bool) -> Vec<u8> {
        let m = Self::modifier_param(ctrl, alt, shift);
        if m > 1 {
            vec![0x1b, b'[', b'1', b';', b'0' + m, dir]
        } else {
            vec![0x1b, b'[', dir]
        }
    }

    fn csi_mod(final_byte: u8, ctrl: bool, alt: bool, shift: bool) -> Vec<u8> {
        let m = Self::modifier_param(ctrl, alt, shift);
        vec![0x1b, b'[', b'1', b';', b'0' + m, final_byte]
    }

    fn modifier_param(ctrl: bool, alt: bool, shift: bool) -> u8 {
        1 + (shift as u8) + (alt as u8) * 2 + (ctrl as u8) * 4
    }

    fn f_key(n: u8) -> Vec<u8> {
        match n {
            1 => vec![0x1b, b'O', b'P'],
            2 => vec![0x1b, b'O', b'Q'],
            3 => vec![0x1b, b'O', b'R'],
            4 => vec![0x1b, b'O', b'S'],
            5 => vec![0x1b, b'[', b'1', b'5', b'~'],
            6 => vec![0x1b, b'[', b'1', b'7', b'~'],
            7 => vec![0x1b, b'[', b'1', b'8', b'~'],
            8 => vec![0x1b, b'[', b'1', b'9', b'~'],
            9 => vec![0x1b, b'[', b'2', b'0', b'~'],
            10 => vec![0x1b, b'[', b'2', b'1', b'~'],
            11 => vec![0x1b, b'[', b'2', b'3', b'~'],
            12 => vec![0x1b, b'[', b'2', b'4', b'~'],
            _ => vec![],
        }
    }
}
