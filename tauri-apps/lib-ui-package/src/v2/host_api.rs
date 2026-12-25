use super::descriptor::UiPackageV2;
use super::engine::{
    engine_code, EngineError, HostOutcome, ProtocolVersion, Response,
    MAX_REQUEST_LINE, MAX_RESPONSE_LINE,
};
use crate::validation::local_id;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::fmt;

pub const HOST_API_PROTOCOL: &str = "monolex.app-host";
pub const HOST_API_MAJOR: u64 = 1;
pub const HOST_API_MINOR: u64 = 2;
pub const MAX_HOST_API_ENTRIES: usize = 64;
pub const MAX_VERB_BYTES: usize = 64;
pub const MAX_BRIDGE_MESSAGE_BYTES: usize = MAX_REQUEST_LINE;

pub const BRIDGE_NOT_GRANTED: &str = "not_granted";
pub const BRIDGE_RATE_LIMITED: &str = "rate_limited";
pub const BRIDGE_INVALID_ARGS: &str = "invalid_args";
pub const BRIDGE_NEEDS_PACKAGE: &str = "needs_package";
pub const BRIDGE_REFUSED: &str = "refused";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum HostVerb {
    #[serde(rename = "engine.call")] EngineCall,
    #[serde(rename = "engine.cancel")] EngineCancel,
    #[serde(rename = "engine.on")] EngineOn,
    #[serde(rename = "peer.call")] PeerCall,
    #[serde(rename = "peer.open")] PeerOpen,
    #[serde(rename = "tabs.open")] TabsOpen,
    #[serde(rename = "tabs.setDirty")] TabsSetDirty,
    #[serde(rename = "lifecycle.beforeReload")] LifecycleBeforeReload,
    #[serde(rename = "lifecycle.focus")] LifecycleFocus,
    #[serde(rename = "files.open")] FilesOpen,
    #[serde(rename = "context.get")] ContextGet,
    #[serde(rename = "context.changed")] ContextChanged,
    #[serde(rename = "ui.toast")] UiToast,
    #[serde(rename = "ui.confirm")] UiConfirm,
    #[serde(rename = "ui.prompt")] UiPrompt,
    #[serde(rename = "ui.pickFile")] UiPickFile,
    #[serde(rename = "ui.pickFolder")] UiPickFolder,
    #[serde(rename = "os.reveal")] OsReveal,
    #[serde(rename = "os.openPath")] OsOpenPath,
    #[serde(rename = "os.openUrl")] OsOpenUrl,
    #[serde(rename = "clipboard.writeText")] ClipboardWriteText,
    #[serde(rename = "prompt.insert")] PromptInsert,
    #[serde(rename = "session.resume")] SessionResume,
    #[serde(rename = "prefs.get")] PrefsGet,
    #[serde(rename = "prefs.set")] PrefsSet,
    #[serde(rename = "entitlement.query")] EntitlementQuery,
    #[serde(rename = "keys.forward")] KeysForward,
    #[serde(rename = "terminal.open")] TerminalOpen,
    #[serde(rename = "slot.select")] SlotSelect,
    #[serde(rename = "ui.openDialog")] UiOpenDialog,
    #[serde(rename = "ui.closeDialog")] UiCloseDialog,
    #[serde(rename = "ui.setDialogDirty")] UiSetDialogDirty,
    #[serde(rename = "ui.dialogKey")] UiDialogKey,
}
impl HostVerb {
    pub const ALL: [HostVerb; 33] = [
        Self::EngineCall, Self::EngineCancel, Self::EngineOn, Self::PeerCall, Self::PeerOpen,
        Self::TabsOpen, Self::TabsSetDirty, Self::LifecycleBeforeReload, Self::LifecycleFocus,
        Self::FilesOpen, Self::ContextGet, Self::ContextChanged, Self::UiToast, Self::UiConfirm,
        Self::UiPrompt, Self::UiPickFile, Self::UiPickFolder, Self::OsReveal, Self::OsOpenPath,
        Self::OsOpenUrl, Self::ClipboardWriteText, Self::PromptInsert, Self::SessionResume,
        Self::PrefsGet, Self::PrefsSet, Self::EntitlementQuery, Self::KeysForward,
        Self::TerminalOpen, Self::SlotSelect,
        Self::UiOpenDialog, Self::UiCloseDialog, Self::UiSetDialogDirty, Self::UiDialogKey,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::EngineCall => "engine.call",
            Self::EngineCancel => "engine.cancel",
            Self::EngineOn => "engine.on",
            Self::PeerCall => "peer.call",
            Self::PeerOpen => "peer.open",
            Self::TabsOpen => "tabs.open",
            Self::TabsSetDirty => "tabs.setDirty",
            Self::LifecycleBeforeReload => "lifecycle.beforeReload",
            Self::LifecycleFocus => "lifecycle.focus",
            Self::FilesOpen => "files.open",
            Self::ContextGet => "context.get",
            Self::ContextChanged => "context.changed",
            Self::UiToast => "ui.toast",
            Self::UiConfirm => "ui.confirm",
            Self::UiPrompt => "ui.prompt",
            Self::UiPickFile => "ui.pickFile",
            Self::UiPickFolder => "ui.pickFolder",
            Self::OsReveal => "os.reveal",
            Self::OsOpenPath => "os.openPath",
            Self::OsOpenUrl => "os.openUrl",
            Self::ClipboardWriteText => "clipboard.writeText",
            Self::PromptInsert => "prompt.insert",
            Self::SessionResume => "session.resume",
            Self::PrefsGet => "prefs.get",
            Self::PrefsSet => "prefs.set",
            Self::EntitlementQuery => "entitlement.query",
            Self::KeysForward => "keys.forward",
            Self::TerminalOpen => "terminal.open",
            Self::SlotSelect => "slot.select",
            Self::UiOpenDialog => "ui.openDialog",
            Self::UiCloseDialog => "ui.closeDialog",
            Self::UiSetDialogDirty => "ui.setDialogDirty",
            Self::UiDialogKey => "ui.dialogKey",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|verb| verb.as_str() == name)
    }

    pub fn family(self) -> &'static str {
        let name = self.as_str();
        name.split_once('.').map_or(name, |(family, _)| family)
    }
}
impl fmt::Display for HostVerb {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.as_str())
    }
}

pub fn verb_entry(value: &str) -> bool {
    let segments: Vec<&str> = value.split('.').collect();
    value.len() <= MAX_VERB_BYTES && segments.len() <= 2
        && segments.iter().all(|segment| {
            segment.as_bytes().first().is_some_and(|byte| byte.is_ascii_lowercase())
                && segment.bytes().all(|byte| byte.is_ascii_alphanumeric())
        })
}

pub fn catalog_entry(entry: &str) -> Option<Vec<HostVerb>> {
    if let Some(verb) = HostVerb::from_name(entry) { return Some(vec![verb]); }
    let family: Vec<HostVerb> = HostVerb::ALL.into_iter().filter(|verb| verb.family() == entry).collect();
    (!family.is_empty()).then_some(family)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostOffer {
    pub major: u64,
    pub minor: u64,
    pub verbs: Vec<HostVerb>,
}
impl HostOffer {
    pub fn sdk() -> Self {
        Self { major: HOST_API_MAJOR, minor: HOST_API_MINOR, verbs: HostVerb::ALL.to_vec() }
    }

    pub fn version(&self) -> ProtocolVersion {
        ProtocolVersion { major: self.major, minor: self.minor }
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.major == 0 || self.verbs.iter().collect::<BTreeSet<_>>().len() != self.verbs.len() {
            return Err("app_host_offer_invalid".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Admission {
    pub host: ProtocolVersion,
    pub granted: Vec<HostVerb>,
    pub unavailable: Vec<String>,
}
impl Admission {
    pub fn allows(&self, verb: HostVerb) -> bool {
        self.granted.contains(&verb)
    }
}

pub fn admit(package: &UiPackageV2, offer: &HostOffer) -> Admission {
    let api = &package.host_api;
    let offered: BTreeSet<HostVerb> = offer.verbs.iter().copied().collect();
    let mut granted = BTreeSet::new();
    let mut unavailable: Vec<String> = Vec::new();
    for entry in api.requires.iter().chain(&api.optional) {
        match catalog_entry(entry) {
            None => unavailable.push(entry.clone()),
            Some(verbs) => {
                for verb in verbs {
                    if offered.contains(&verb) {
                        granted.insert(verb);
                    } else if !unavailable.iter().any(|name| name == verb.as_str()) {
                        unavailable.push(verb.as_str().to_owned());
                    }
                }
            }
        }
    }
    Admission { host: offer.version(), granted: granted.into_iter().collect(), unavailable }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameReady {
    pub protocol: String,
}
impl FrameReady {
    pub fn validate(&self) -> Result<(), String> {
        if self.protocol != HOST_API_PROTOCOL { return Err("app_host_ready_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PortHandoff {
    pub protocol: String,
    pub offer: HostOffer,
    pub granted: Vec<HostVerb>,
}
impl PortHandoff {
    pub fn validate(&self) -> Result<(), String> {
        self.offer.validate()?;
        if self.protocol != HOST_API_PROTOCOL
            || self.granted.iter().collect::<BTreeSet<_>>().len() != self.granted.len()
            || self.granted.iter().any(|verb| !self.offer.verbs.contains(verb))
        { return Err("app_host_port_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameRequest {
    pub id: u64,
    pub verb: HostVerb,
    pub args: Map<String, Value>,
}
impl FrameRequest {
    pub fn validate(&self) -> Result<(), String> {
        if self.id == 0 { return Err("app_host_request_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameError {
    pub code: String,
    pub message: String,
}
impl FrameError {
    pub fn validate(&self) -> Result<(), String> {
        if !engine_code(&self.code) {
            return Err("app_host_error_invalid".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameResponse {
    pub id: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ok: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<FrameError>,
}
impl FrameResponse {
    pub fn ok(id: u64, value: Value) -> Self {
        Self { id, ok: (!value.is_null()).then_some(value), error: None }
    }

    pub fn error(id: u64, code: &str, message: impl Into<String>) -> Self {
        Self { id, ok: None, error: Some(FrameError { code: code.into(), message: message.into() }) }
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.id == 0 || (self.ok.is_some() && self.error.is_some()) {
            return Err("app_host_response_invalid".into());
        }
        if let Some(error) = &self.error { error.validate()?; }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameEvent {
    pub topic: String,
    pub payload: Value,
}
impl FrameEvent {
    pub fn validate(&self) -> Result<(), String> {
        if !local_id(&self.topic) { return Err("app_host_event_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum FrameMessage {
    Ready(FrameReady),
    Request(FrameRequest),
}
impl FrameMessage {
    pub fn validate(&self) -> Result<(), String> {
        match self {
            Self::Ready(ready) => ready.validate(),
            Self::Request(request) => request.validate(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum HostFrameMessage {
    Port(PortHandoff),
    Response(FrameResponse),
    Event(FrameEvent),
}
impl HostFrameMessage {
    pub fn validate(&self) -> Result<(), String> {
        match self {
            Self::Port(port) => port.validate(),
            Self::Response(response) => response.validate(),
            Self::Event(event) => event.validate(),
        }
    }
}

pub fn encode_bridge_message<T: Serialize>(value: &T) -> Result<Vec<u8>, String> {
    let bytes = serde_json::to_vec(value).map_err(|error| error.to_string())?;
    if bytes.len() > MAX_BRIDGE_MESSAGE_BYTES { return Err("app_host_message_limit".into()); }
    Ok(bytes)
}

pub fn decode_frame_message(bytes: &[u8]) -> Result<FrameMessage, String> {
    let value: FrameMessage = decode_bridge(bytes)?;
    value.validate()?;
    Ok(value)
}

pub fn decode_host_frame_message(bytes: &[u8]) -> Result<HostFrameMessage, String> {
    let value: HostFrameMessage = decode_bridge(bytes)?;
    value.validate()?;
    Ok(value)
}

fn decode_bridge<T: for<'de> Deserialize<'de>>(bytes: &[u8]) -> Result<T, String> {
    if bytes.len() > MAX_BRIDGE_MESSAGE_BYTES { return Err("app_host_message_limit".into()); }
    serde_json::from_slice(bytes).map_err(|error| format!("app_host_message_invalid: {error}"))
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineReply {
    pub id: u64,
    pub outcome: HostOutcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<EngineError>,
}
impl EngineReply {
    pub fn from_response(frame_id: u64, response: Response) -> Self {
        Self { id: frame_id, outcome: response.outcome.into(), result: response.result, error: response.error }
    }

    pub fn host(frame_id: u64, outcome: HostOutcome) -> Self {
        Self { id: frame_id, outcome, result: None, error: None }
    }

    pub fn validate(&self) -> Result<(), String> {
        let shaped = match self.outcome {
            HostOutcome::Ok | HostOutcome::Partial => self.error.is_none(),
            HostOutcome::Error => self.result.is_none() && self.error.is_some(),
            HostOutcome::Timeout | HostOutcome::Unknown => self.result.is_none() && self.error.is_none(),
        };
        if self.id == 0 || !shaped { return Err("app_host_engine_reply_invalid".into()); }
        Ok(())
    }

    pub fn encode(&self) -> Result<Vec<u8>, String> {
        self.validate()?;
        let bytes = serde_json::to_vec(self).map_err(|error| error.to_string())?;
        if bytes.len() > MAX_RESPONSE_LINE { return Err("app_host_engine_reply_limit".into()); }
        Ok(bytes)
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_RESPONSE_LINE { return Err("app_host_engine_reply_limit".into()); }
        let value: Self = serde_json::from_slice(bytes).map_err(|error| format!("app_host_engine_reply_invalid: {error}"))?;
        value.validate()?;
        Ok(value)
    }
}
