use serde::{de, Deserialize, Deserializer, Serialize, Serializer};
use serde_json::{Map, Value};
use std::collections::BTreeSet;

pub const PROTOCOL_NAME: &str = "monolex.app-engine";
pub const ENGINE_PROTOCOL_MAJOR: u64 = 1;
pub const ENGINE_PROTOCOL_MINOR: u64 = 0;
pub const LAUNCH_ARGUMENT: &str = "serve-app-v1";
pub const MAX_REQUEST_LINE: usize = 2 * 1024 * 1024;
pub const MAX_RESPONSE_LINE: usize = 32 * 1024 * 1024;
pub const MAX_DRAIN_MS: u64 = 60 * 1000;
pub const MAX_ERROR_CODE_BYTES: usize = 64;
pub const MAX_ERROR_MESSAGE_BYTES: usize = 4096;
pub const HANDSHAKE_TIMEOUT_MS: u64 = 5_000;
pub const COLD_HANDSHAKE_TIMEOUT_MS: u64 = 15_000;
pub const PING_INTERVAL_MS: u64 = 15_000;
pub const PONG_TIMEOUT_MS: u64 = 10_000;
pub const MAX_CONSECUTIVE_EXPIRIES: u32 = 3;
pub const EOF_EXIT_MS: u64 = 2_000;
pub const MAX_IN_FLIGHT_PER_FRAME: usize = 64;
pub const LINE_LIMIT_ERROR: &str = "app_engine_line_limit";

pub fn launch_argument(major: u64) -> Option<&'static str> {
    (major == ENGINE_PROTOCOL_MAJOR).then_some(LAUNCH_ARGUMENT)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtocolVersion {
    pub major: u64,
    pub minor: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSnapshot {
    pub revision: String,
    pub values: Map<String, Value>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hello {
    pub protocol: ProtocolVersion,
    pub instance: String,
    pub host_api: ProtocolVersion,
    pub settings: SettingsSnapshot,
    pub stream: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub id: u64,
    pub method: String,
    pub params: Map<String, Value>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cancel {
    pub id: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ping {
    pub seq: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pong {
    pub seq: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShutdownRequest {
    pub reason: String,
    pub drain_ms: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MethodSpec {
    pub name: String,
    pub deadline_ms: u64,
    pub effect: bool,
    pub max_response_bytes: u64,
}
impl MethodSpec {
    pub fn line_limit(&self) -> usize {
        usize::try_from(self.max_response_bytes).unwrap_or(MAX_RESPONSE_LINE).min(MAX_RESPONSE_LINE)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreSpec {
    pub id: String,
    pub schema: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ready {
    pub package: String,
    pub protocol: ProtocolVersion,
    pub instance: String,
    pub methods: Vec<MethodSpec>,
    pub topics: Vec<String>,
    pub stores: Vec<StoreSpec>,
}
impl Ready {
    pub fn validate(&self) -> Result<(), String> {
        if self.methods.iter().map(|method| method.name.as_str()).collect::<BTreeSet<_>>().len() != self.methods.len()
            || self.stores.iter().map(|store| store.id.as_str()).collect::<BTreeSet<_>>().len() != self.stores.len()
        { return Err("app_engine_ready_duplicate".into()); }
        Ok(())
    }

    pub fn method(&self, name: &str) -> Option<&MethodSpec> {
        self.methods.iter().find(|method| method.name == name)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome { Ok, Partial, Error }
impl Outcome {
    pub const fn as_str(self) -> &'static str {
        match self { Self::Ok => "ok", Self::Partial => "partial", Self::Error => "error" }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HostOutcome { Ok, Partial, Error, Timeout, Unknown }
impl HostOutcome {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok", Self::Partial => "partial", Self::Error => "error",
            Self::Timeout => "timeout", Self::Unknown => "unknown",
        }
    }

    pub const fn on_deadline(effect: bool) -> Self {
        if effect { Self::Unknown } else { Self::Timeout }
    }
}
impl From<Outcome> for HostOutcome {
    fn from(value: Outcome) -> Self {
        match value { Outcome::Ok => Self::Ok, Outcome::Partial => Self::Partial, Outcome::Error => Self::Error }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ErrorCode {
    TooLarge,
    Busy,
    StoreNewer,
    InvalidParams,
    NotFound,
    Internal,
    Engine(String),
}
impl ErrorCode {
    pub fn as_str(&self) -> &str {
        match self {
            Self::TooLarge => "too_large",
            Self::Busy => "busy",
            Self::StoreNewer => "store_newer",
            Self::InvalidParams => "invalid_params",
            Self::NotFound => "not_found",
            Self::Internal => "internal",
            Self::Engine(code) => code,
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Some(match value {
            "too_large" => Self::TooLarge,
            "busy" => Self::Busy,
            "store_newer" => Self::StoreNewer,
            "invalid_params" => Self::InvalidParams,
            "not_found" => Self::NotFound,
            "internal" => Self::Internal,
            other if engine_code(other) => Self::Engine(other.to_owned()),
            _ => return None,
        })
    }
}
impl Serialize for ErrorCode {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}
impl<'de> Deserialize<'de> for ErrorCode {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).ok_or_else(|| de::Error::custom(format!("app_engine_error_code_invalid: {value}")))
    }
}

pub fn engine_code(value: &str) -> bool {
    !value.is_empty() && value.len() <= MAX_ERROR_CODE_BYTES && value.as_bytes()[0].is_ascii_lowercase()
        && value.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineError {
    pub code: ErrorCode,
    pub message: String,
}
impl EngineError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        Self { code, message: message.into() }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Response {
    pub id: u64,
    pub outcome: Outcome,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<EngineError>,
}
impl Response {
    pub fn ok(id: u64, result: Value) -> Self {
        Self { id, outcome: Outcome::Ok, result: present(result), error: None }
    }

    pub fn partial(id: u64, result: Value) -> Self {
        Self { id, outcome: Outcome::Partial, result: present(result), error: None }
    }

    pub fn error(id: u64, code: ErrorCode, message: impl Into<String>) -> Self {
        Self { id, outcome: Outcome::Error, result: None, error: Some(EngineError::new(code, message)) }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Notify {
    pub topic: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub job: Option<String>,
    pub payload: Value,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum HostMessage {
    Hello(Hello),
    Request(Request),
    Cancel(Cancel),
    Settings(SettingsSnapshot),
    Ping(Ping),
    Shutdown(ShutdownRequest),
}
impl HostMessage {
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Hello(_) => "hello",
            Self::Request(_) => "request",
            Self::Cancel(_) => "cancel",
            Self::Settings(_) => "settings",
            Self::Ping(_) => "ping",
            Self::Shutdown(_) => "shutdown",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum EngineMessage {
    Ready(Ready),
    Response(Response),
    Notify(Notify),
    Pong(Pong),
}
impl EngineMessage {
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Ready(_) => "ready",
            Self::Response(_) => "response",
            Self::Notify(_) => "notify",
            Self::Pong(_) => "pong",
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        match self {
            Self::Ready(ready) => ready.validate(),
            Self::Response(_) | Self::Notify(_) | Self::Pong(_) => Ok(()),
        }
    }
}

pub fn encode_line<T: Serialize>(value: &T, limit: usize) -> Result<Vec<u8>, String> {
    let mut bytes = serde_json::to_vec(value).map_err(|error| error.to_string())?;
    if bytes.len() >= limit { return Err(LINE_LIMIT_ERROR.into()); }
    bytes.push(b'\n');
    Ok(bytes)
}

pub fn encode_host_line(message: &HostMessage) -> Result<Vec<u8>, String> {
    encode_line(message, MAX_REQUEST_LINE)
}

pub fn encode_engine_line(message: &EngineMessage) -> Result<Vec<u8>, String> {
    message.validate()?;
    encode_line(message, MAX_RESPONSE_LINE)
}

pub fn encode_response_within(response: Response, spec: &MethodSpec) -> Result<Vec<u8>, String> {
    let id = response.id;
    let message = EngineMessage::Response(response);
    message.validate()?;
    match encode_line(&message, spec.line_limit()) {
        Err(error) if error == LINE_LIMIT_ERROR => {
            let refusal = Response::error(id, ErrorCode::TooLarge, format!("response exceeds {} bytes", spec.max_response_bytes));
            encode_line(&EngineMessage::Response(refusal), spec.line_limit())
        }
        other => other,
    }
}

pub fn decode_host_line(bytes: &[u8]) -> Result<HostMessage, String> {
    decode_line(bytes, usize::MAX)
}

pub fn decode_engine_line(bytes: &[u8]) -> Result<EngineMessage, String> {
    let value: EngineMessage = decode_line(bytes, MAX_RESPONSE_LINE)?;
    value.validate()?;
    Ok(value)
}

pub fn oversize_line_id(prefix: &[u8], message_type: &str) -> Option<u64> {
    let head = format!("{{\"type\":\"{message_type}\",\"id\":");
    let rest = prefix.strip_prefix(head.as_bytes())?;
    let digits = rest.iter().take_while(|byte| byte.is_ascii_digit()).count();
    if digits == 0 || digits > 20 || !matches!(rest.get(digits), Some(b',' | b'}')) {
        return None;
    }
    std::str::from_utf8(&rest[..digits]).ok()?.parse::<u64>().ok().filter(|id| *id != 0)
}

fn decode_line<T: for<'de> Deserialize<'de>>(bytes: &[u8], limit: usize) -> Result<T, String> {
    if bytes.is_empty() || bytes.len() > limit { return Err(LINE_LIMIT_ERROR.into()); }
    let payload = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    serde_json::from_slice(payload).map_err(|error| format!("app_engine_line_invalid: {error}"))
}

fn present(value: Value) -> Option<Value> {
    (!value.is_null()).then_some(value)
}
