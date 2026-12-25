use lib_terminal_io::event::{KeyCode, KeyEvent, KeyEventKind, KeyModifiers};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SurfaceId {
    Web,
    Tui,
    Desktop,
}

impl SurfaceId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Web => "web",
            Self::Tui => "tui",
            Self::Desktop => "desktop",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlatformId {
    Mac,
    Win,
    Linux,
}

impl PlatformId {
    pub fn current() -> Self {
        if cfg!(target_os = "macos") {
            Self::Mac
        } else if cfg!(target_os = "windows") {
            Self::Win
        } else {
            Self::Linux
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Mac => "mac",
            Self::Win => "win",
            Self::Linux => "linux",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LayerKind {
    Defaults,
    Shared,
    Local,
}

impl LayerKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Defaults => "defaults",
            Self::Shared => "shared",
            Self::Local => "local",
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RuleTarget {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub surface: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub platform: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub when: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BindingEntry {
    pub id: String,
    pub key: String,
    pub action: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub args: Option<Map<String, Value>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<RuleTarget>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at_ms: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted: Option<bool>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ModeEntry {
    pub id: String,
    pub exclusive: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub one_shot: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timeout_ms: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exit_keys: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at_ms: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted: Option<bool>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StampedValue<T> {
    pub value: T,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub updated_at_ms: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub actor: Option<String>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

impl<T> StampedValue<T> {
    pub fn plain(value: T) -> Self {
        Self {
            value,
            updated_at_ms: None,
            actor: None,
            extra: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct KeybindingPrefs {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub leader: Option<StampedValue<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub leader_timeout_ms: Option<StampedValue<u64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<StampedValue<String>>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct KeybindingDocumentV1 {
    pub schema: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prefs: Option<KeybindingPrefs>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub modes: Option<BTreeMap<String, ModeEntry>>,
    #[serde(default)]
    pub entries: BTreeMap<String, BindingEntry>,
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActionSpec {
    pub id: &'static str,
    pub domain: &'static str,
    pub title: &'static str,
    pub short_label: Option<&'static str>,
    pub surfaces: &'static [SurfaceId],
    pub local_only: bool,
    pub repeatable: Option<bool>,
    pub default_when: &'static str,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct TriggerFlags {
    pub performable: bool,
    pub unconsumed: bool,
    pub physical: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KeyAtom {
    Logical(String),
    Physical(String),
    DigitRange,
    Leader,
    Literal,
    Opaque(String),
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Modifiers {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub super_key: bool,
    pub primary: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedStep {
    pub mods: Modifiers,
    pub atom: KeyAtom,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedTrigger {
    pub flags: TriggerFlags,
    pub mode: Option<String>,
    pub steps: Vec<ParsedStep>,
    pub unknown_tokens: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum ConcreteAtom {
    Logical(String),
    Physical(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct ConcreteStep {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub super_key: bool,
    pub atom: ConcreteAtom,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagnosticLevel {
    Info,
    Warning,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagnosticCode {
    UnknownAction,
    UnknownKey,
    PrefixConflict,
    DuplicateBinding,
    ReservedChordKey,
    NewerSchema,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Diagnostic {
    pub level: DiagnosticLevel,
    pub code: DiagnosticCode,
    pub message: String,
    pub layer: LayerKind,
    pub entry_id: Option<String>,
    pub key: Option<String>,
    pub action: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedBinding {
    pub id: String,
    pub layer: LayerKind,
    pub mode: Option<String>,
    pub steps: Vec<ConcreteStep>,
    pub step_keys: Vec<String>,
    pub trigger_key: String,
    pub when: String,
    pub action: String,
    pub args: Option<Map<String, Value>>,
    pub performable: bool,
    pub unconsumed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedMode {
    pub id: String,
    pub exclusive: bool,
    pub one_shot: bool,
    pub timeout_ms: u64,
    pub exit_steps: Vec<ConcreteStep>,
    pub exit_step_keys: Vec<String>,
    pub blocked: BTreeSet<String>,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct ResolvedKeymap {
    pub surface: SurfaceId,
    pub platform: PlatformId,
    pub leader: ConcreteStep,
    pub leader_raw: String,
    pub leader_literal: Option<ConcreteStep>,
    pub leader_timeout_ms: u64,
    pub preset: String,
    pub modes: BTreeMap<String, ResolvedMode>,
    pub bindings: Vec<ResolvedBinding>,
    pub by_mode: BTreeMap<String, BTreeMap<String, Vec<ResolvedBinding>>>,
    pub prefixes_by_mode: BTreeMap<String, BTreeSet<String>>,
    pub catalog: HashMap<&'static str, ActionSpec>,
    pub diagnostics: Vec<Diagnostic>,
    pub hash: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NormalizedKeyEvent {
    pub key: String,
    pub code: Option<String>,
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub super_key: bool,
    pub repeat: bool,
    pub is_composing: bool,
}

impl NormalizedKeyEvent {
    pub fn from_terminal(event: KeyEvent) -> Self {
        let ctrl = event.modifiers.contains(KeyModifiers::CONTROL);
        let alt = event.modifiers.contains(KeyModifiers::ALT);
        let shift = event.modifiers.contains(KeyModifiers::SHIFT);
        let super_key = event.modifiers.contains(KeyModifiers::SUPER);
        let repeat = event.kind == KeyEventKind::Repeat;

        let key = match event.code {
            KeyCode::Char('4') if ctrl && !alt && !super_key => "\\".to_owned(),
            KeyCode::Char('5') if ctrl && !alt && !super_key => "]".to_owned(),
            KeyCode::Char(c) => c.to_string(),
            KeyCode::Enter => "Enter".to_owned(),
            KeyCode::Tab => "Tab".to_owned(),
            KeyCode::BackTab => "BackTab".to_owned(),
            KeyCode::Backspace => "Backspace".to_owned(),
            KeyCode::Delete => "Delete".to_owned(),
            KeyCode::Insert => "Insert".to_owned(),
            KeyCode::Esc => "Escape".to_owned(),
            KeyCode::Up => "ArrowUp".to_owned(),
            KeyCode::Down => "ArrowDown".to_owned(),
            KeyCode::Left => "ArrowLeft".to_owned(),
            KeyCode::Right => "ArrowRight".to_owned(),
            KeyCode::Home => "Home".to_owned(),
            KeyCode::End => "End".to_owned(),
            KeyCode::PageUp => "PageUp".to_owned(),
            KeyCode::PageDown => "PageDown".to_owned(),
            KeyCode::F(n) => format!("F{n}"),
            _ => String::new(),
        };

        Self {
            key,
            code: None,
            ctrl,
            alt,
            shift,
            super_key,
            repeat,
            is_composing: false,
        }
    }
}

pub struct EvalContext<'a> {
    pub active_contexts: &'a HashSet<String>,
    pub is_performable: &'a dyn Fn(&str, Option<&Map<String, Value>>) -> bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct HintItem {
    pub key: String,
    pub label: String,
    pub action: String,
    pub args: Option<Map<String, Value>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwallowReason {
    Ignore,
    ModeExclusive,
    ModeBlocked,
    UnknownChord,
    Cancel,
}

#[derive(Debug, Clone, PartialEq)]
pub enum MachineDecision {
    Passthrough,
    Pending {
        steps: Vec<ConcreteStep>,
        mode: Option<String>,
        expires_at_ms: Option<u64>,
        hints: Vec<HintItem>,
    },
    Dispatch {
        action: String,
        args: Option<Map<String, Value>>,
        consume: bool,
        mode: Option<String>,
    },
    Swallow {
        reason: SwallowReason,
        mode: Option<String>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HelpRow {
    pub action: String,
    pub title: String,
    pub triggers: Vec<String>,
    pub when: String,
    pub layer: LayerKind,
    pub unbound: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HelpSection {
    pub domain: String,
    pub title: String,
    pub rows: Vec<HelpRow>,
}
