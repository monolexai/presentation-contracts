use super::engine::{
    encode_host_line, EngineMessage, ErrorCode, Hello, HostMessage, MethodSpec, Outcome, Ready, Request,
    Response, LAUNCH_ARGUMENT, MAX_REQUEST_LINE, PROTOCOL_NAME,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

pub const REPORT_SCHEMA: &str = "monolex.app-engine-conformance.v1";
pub const UNKNOWN_METHOD: &str = "conformance_unknown_method";
pub const IDS_PROBE: [u64; 2] = [101, 102];
pub const DEADLINE_ID: u64 = 201;
pub const CANCEL_ID: u64 = 301;
pub const OVERSIZE_ID: u64 = 401;
pub const TOO_LARGE_ID: u64 = 501;
pub const BUSY_ID: u64 = 601;
pub const STORE_NEWER_ID: u64 = 701;
pub const PING_SEQ: u64 = 1;
pub const CANCEL_PING_SEQ: u64 = 2;
pub const OVERSIZE_PING_SEQ: u64 = 3;
pub const SILENT_GRACE_MS: u64 = 500;
pub const CANCEL_AFTER_MS: u64 = 100;
pub const DEADLINE_GRACE_MS: u64 = 1_000;
pub const MAX_PROBES_BYTES: usize = MAX_REQUEST_LINE;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CheckId {
    SilentBeforeHello,
    Handshake,
    Ping,
    Ids,
    Deadline,
    Cancel,
    OversizeRequest,
    TooLarge,
    Busy,
    StoreNewer,
    ExitOnEof,
}
impl CheckId {
    pub const ORDER: [CheckId; 11] = [
        Self::SilentBeforeHello, Self::Handshake, Self::Ping, Self::Ids, Self::Deadline, Self::Cancel,
        Self::OversizeRequest, Self::TooLarge, Self::Busy, Self::StoreNewer, Self::ExitOnEof,
    ];
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Status { Pass, Fail, Skipped }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub check: CheckId,
    pub status: Status,
    pub detail: String,
}
impl CheckResult {
    pub fn pass(check: CheckId, detail: impl Into<String>) -> Self {
        Self { check, status: Status::Pass, detail: detail.into() }
    }

    pub fn fail(check: CheckId, detail: impl Into<String>) -> Self {
        Self { check, status: Status::Fail, detail: detail.into() }
    }

    pub fn skipped(check: CheckId, detail: impl Into<String>) -> Self {
        Self { check, status: Status::Skipped, detail: detail.into() }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub schema: String,
    pub protocol: String,
    pub launch_argument: String,
    pub package: String,
    pub engine: String,
    pub strict: bool,
    pub passed: bool,
    pub checks: Vec<CheckResult>,
}
impl Report {
    pub fn new(package: &str, engine: &str, strict: bool, mut checks: Vec<CheckResult>) -> Self {
        checks.sort_by_key(|result| result.check);
        let passed = passes(&checks, strict);
        Self {
            schema: REPORT_SCHEMA.into(), protocol: PROTOCOL_NAME.into(), launch_argument: LAUNCH_ARGUMENT.into(),
            package: package.into(), engine: engine.into(), strict, passed, checks,
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        let order: Vec<CheckId> = self.checks.iter().map(|result| result.check).collect();
        if self.schema != REPORT_SCHEMA || self.protocol != PROTOCOL_NAME || self.launch_argument != LAUNCH_ARGUMENT
            || order != CheckId::ORDER || self.passed != passes(&self.checks, self.strict)
        { return Err("conformance_report_invalid".into()); }
        Ok(())
    }
}

fn passes(checks: &[CheckResult], strict: bool) -> bool {
    checks.iter().all(|result| match result.status {
        Status::Pass => true,
        Status::Skipped => !strict,
        Status::Fail => false,
    })
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
    pub method: String,
    #[serde(default)]
    pub params: Map<String, Value>,
}
impl Probe {
    pub fn request(&self, id: u64) -> Request {
        Request { id, method: self.method.clone(), params: self.params.clone() }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Probes {
    pub slow: Option<Probe>,
    pub large: Option<Probe>,
    pub busy: Option<Probe>,
    pub store_newer: Option<Probe>,
}
impl Probes {
    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_PROBES_BYTES { return Err("conformance_probes_limit".into()); }
        let value: Self = serde_json::from_slice(bytes).map_err(|error| format!("conformance_probes_invalid: {error}"))?;
        value.validate()?;
        Ok(value)
    }

    pub fn validate(&self) -> Result<(), String> {
        for probe in [&self.slow, &self.large, &self.busy, &self.store_newer].into_iter().flatten() {
            encode_host_line(&HostMessage::Request(probe.request(1)))
                .map_err(|error| format!("conformance_probe_invalid: {error}"))?;
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Event {
    Sent { at_ms: u64, message: HostMessage },
    SentOversize { at_ms: u64, id: u64, bytes: usize },
    Received { at_ms: u64, message: EngineMessage, bytes: usize },
    Rejected { at_ms: u64, error: String, bytes: usize },
    StdinClosed { at_ms: u64 },
    Exited { at_ms: u64, code: Option<i32> },
}
impl Event {
    pub fn at_ms(&self) -> u64 {
        match self {
            Self::Sent { at_ms, .. } | Self::SentOversize { at_ms, .. } | Self::Received { at_ms, .. }
            | Self::Rejected { at_ms, .. } | Self::StdinClosed { at_ms } | Self::Exited { at_ms, .. } => *at_ms,
        }
    }

    fn is_engine_output(&self) -> bool {
        matches!(self, Self::Received { .. } | Self::Rejected { .. } | Self::Exited { .. })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Transcript {
    pub events: Vec<Event>,
}
impl Transcript {
    pub fn push(&mut self, event: Event) {
        self.events.push(event);
    }

    pub fn hello(&self) -> Option<(usize, u64, &Hello)> {
        self.events.iter().enumerate().find_map(|(index, event)| match event {
            Event::Sent { at_ms, message: HostMessage::Hello(hello) } => Some((index, *at_ms, hello)),
            _ => None,
        })
    }

    pub fn answered_after_hello(&self) -> bool {
        self.hello().is_some_and(|(index, _, _)| self.first_output_after(index).is_some())
    }

    pub fn ready(&self) -> Option<&Ready> {
        let (index, _, _) = self.hello()?;
        match self.first_output_after(index) {
            Some((_, Event::Received { message: EngineMessage::Ready(ready), .. })) => Some(ready),
            _ => None,
        }
    }

    pub fn response_count(&self, id: u64) -> usize {
        self.responses(id).len()
    }

    pub fn has_pong(&self, seq: u64) -> bool {
        self.pong(seq).is_some()
    }

    pub fn exited(&self) -> bool {
        self.exit().is_some()
    }

    pub fn stdin_closed(&self) -> bool {
        self.events.iter().any(|event| matches!(event, Event::StdinClosed { .. }))
    }

    pub fn settled(&self, id: u64) -> bool {
        if self.response_count(id) > 0 { return true; }
        let Some((index, _)) = self.sent_request(id) else { return false };
        self.events.iter().skip(index + 1).any(|event| matches!(event, Event::Rejected { .. } | Event::Exited { .. }))
    }

    pub fn exit(&self) -> Option<(usize, u64, Option<i32>)> {
        self.events.iter().enumerate().find_map(|(index, event)| match event {
            Event::Exited { at_ms, code } => Some((index, *at_ms, *code)),
            _ => None,
        })
    }

    fn first_output_after(&self, index: usize) -> Option<(usize, &Event)> {
        self.events.iter().enumerate().skip(index + 1).find(|(_, event)| event.is_engine_output())
    }

    fn sent(&self, wanted: impl Fn(&HostMessage) -> bool) -> Option<(usize, u64)> {
        self.events.iter().enumerate().find_map(|(index, event)| match event {
            Event::Sent { at_ms, message } if wanted(message) => Some((index, *at_ms)),
            _ => None,
        })
    }

    fn sent_request(&self, id: u64) -> Option<(usize, u64)> {
        self.sent(|message| matches!(message, HostMessage::Request(sent) if sent.id == id))
    }

    fn sent_cancel(&self, id: u64) -> Option<(usize, u64)> {
        self.sent(|message| matches!(message, HostMessage::Cancel(sent) if sent.id == id))
    }

    fn sent_ping(&self, seq: u64) -> Option<(usize, u64)> {
        self.sent(|message| matches!(message, HostMessage::Ping(sent) if sent.seq == seq))
    }

    fn sent_oversize(&self, id: u64) -> Option<(usize, u64)> {
        self.events.iter().enumerate().find_map(|(index, event)| match event {
            Event::SentOversize { at_ms, id: sent, .. } if *sent == id => Some((index, *at_ms)),
            _ => None,
        })
    }

    fn responses(&self, id: u64) -> Vec<(usize, u64, &Response, usize)> {
        self.events.iter().enumerate().filter_map(|(index, event)| match event {
            Event::Received { at_ms, message: EngineMessage::Response(response), bytes } if response.id == id => {
                Some((index, *at_ms, response, *bytes))
            }
            _ => None,
        }).collect()
    }

    fn pong(&self, seq: u64) -> Option<(usize, u64)> {
        self.events.iter().enumerate().find_map(|(index, event)| match event {
            Event::Received { at_ms, message: EngineMessage::Pong(pong), .. } if pong.seq == seq => Some((index, *at_ms)),
            _ => None,
        })
    }
}

pub fn probe_method<'r, 'p>(check: CheckId, ready: &'r Ready, probe: Option<&'p Probe>) -> Result<(&'p Probe, &'r MethodSpec), CheckResult> {
    let Some(probe) = probe else { return Err(CheckResult::skipped(check, "no probe supplied")) };
    match ready.method(&probe.method) {
        Some(spec) => Ok((probe, spec)),
        None => Err(CheckResult::fail(check, format!("probe method {} is not declared in ready", probe.method))),
    }
}

pub fn oversize_request_line(id: u64) -> Vec<u8> {
    let head = format!("{{\"type\":\"request\",\"id\":{},\"method\":\"{}\",\"params\":{{\"pad\":\"", id, UNKNOWN_METHOD);
    let tail = b"\"}}\n";
    let total = MAX_REQUEST_LINE + 1024;
    let mut line = Vec::with_capacity(total);
    line.extend_from_slice(head.as_bytes());
    line.resize(total - tail.len(), b'a');
    line.extend_from_slice(tail);
    line
}

pub fn silent_before_hello(transcript: &Transcript) -> CheckResult {
    let check = CheckId::SilentBeforeHello;
    let Some((index, _, _)) = transcript.hello() else { return CheckResult::fail(check, "hello was never sent") };
    match transcript.events[..index].iter().find(|event| event.is_engine_output()) {
        Some(Event::Exited { code, .. }) => CheckResult::fail(check, format!("exited before hello (code {code:?})")),
        Some(event) => CheckResult::fail(check, format!("wrote a line {} ms after launch, before hello", event.at_ms())),
        None => CheckResult::pass(check, "no output before hello"),
    }
}

pub fn handshake(transcript: &Transcript, limit_ms: u64) -> CheckResult {
    let check = CheckId::Handshake;
    let Some((index, sent_at, _)) = transcript.hello() else { return CheckResult::fail(check, "hello was never sent") };
    match transcript.first_output_after(index) {
        None => CheckResult::fail(check, format!("no ready within {limit_ms} ms")),
        Some((_, Event::Exited { code, .. })) => CheckResult::fail(check, format!("exited before ready (code {code:?})")),
        Some((_, Event::Rejected { error, .. })) => CheckResult::fail(check, format!("first line rejected: {error}")),
        Some((_, Event::Received { at_ms, message: EngineMessage::Ready(ready), .. })) => {
            let elapsed = at_ms.saturating_sub(sent_at);
            if elapsed > limit_ms {
                return CheckResult::fail(check, format!("ready after {elapsed} ms; limit {limit_ms} ms"));
            }
            CheckResult::pass(check, format!(
                "ready in {elapsed} ms: {} methods, {} topics, {} stores",
                ready.methods.len(), ready.topics.len(), ready.stores.len(),
            ))
        }
        Some((_, Event::Received { message, .. })) => {
            CheckResult::fail(check, format!("first line was {}, not ready", message.kind()))
        }
        Some(_) => CheckResult::fail(check, "no ready after hello"),
    }
}

pub fn ping(transcript: &Transcript, seq: u64, limit_ms: u64) -> CheckResult {
    let check = CheckId::Ping;
    let Some((_, sent_at)) = transcript.sent_ping(seq) else { return CheckResult::fail(check, "ping was never sent") };
    match transcript.pong(seq) {
        Some((_, at)) if at.saturating_sub(sent_at) <= limit_ms => {
            CheckResult::pass(check, format!("pong {seq} in {} ms", at.saturating_sub(sent_at)))
        }
        Some((_, at)) => CheckResult::fail(check, format!("pong {seq} after {} ms; limit {limit_ms} ms", at.saturating_sub(sent_at))),
        None => CheckResult::fail(check, format!("no pong {seq} within {limit_ms} ms")),
    }
}

pub fn ids(transcript: &Transcript, probe_ids: &[u64]) -> CheckResult {
    let check = CheckId::Ids;
    for id in probe_ids {
        if transcript.sent_request(*id).is_none() {
            return CheckResult::fail(check, format!("request {id} was never sent"));
        }
        let responses = transcript.responses(*id);
        let [(_, _, response, _)] = responses.as_slice() else {
            return CheckResult::fail(check, format!("{} responses for request {id}; expected exactly one", responses.len()));
        };
        if !is_error(response, &ErrorCode::NotFound) {
            return CheckResult::fail(check, format!(
                "request {id} for an undeclared method answered {}; expected error not_found", describe(response),
            ));
        }
    }
    let mut sent = BTreeSet::new();
    for event in &transcript.events {
        match event {
            Event::Sent { message: HostMessage::Request(request), .. } => { sent.insert(request.id); }
            Event::SentOversize { id, .. } => { sent.insert(*id); }
            _ => {}
        }
    }
    let mut counts = BTreeMap::new();
    for event in &transcript.events {
        if let Event::Received { message: EngineMessage::Response(response), .. } = event {
            if !sent.contains(&response.id) {
                return CheckResult::fail(check, format!("response for id {} that the host never sent", response.id));
            }
            *counts.entry(response.id).or_insert(0_usize) += 1;
        }
    }
    if let Some((id, count)) = counts.iter().find(|(_, count)| **count > 1) {
        return CheckResult::fail(check, format!("{count} responses for id {id}"));
    }
    CheckResult::pass(check, format!("{} ids answered once each", counts.len()))
}

pub fn deadline(transcript: &Transcript, id: u64, spec: &MethodSpec) -> CheckResult {
    let check = CheckId::Deadline;
    let Some((_, sent_at)) = transcript.sent_request(id) else { return CheckResult::fail(check, "probe request was never sent") };
    match transcript.responses(id).first() {
        None => CheckResult::fail(check, format!("{} did not answer within its declared {} ms", spec.name, spec.deadline_ms)),
        Some((_, at, response, _)) => {
            let elapsed = at.saturating_sub(sent_at);
            if elapsed <= spec.deadline_ms {
                CheckResult::pass(check, format!("{} answered {} in {elapsed} ms of {} ms", spec.name, describe(response), spec.deadline_ms))
            } else {
                CheckResult::fail(check, format!("{} answered after {elapsed} ms; declared {} ms", spec.name, spec.deadline_ms))
            }
        }
    }
}

pub fn cancel(transcript: &Transcript, id: u64, ping_seq: u64, limit_ms: u64) -> CheckResult {
    let check = CheckId::Cancel;
    let Some((cancel_index, _)) = transcript.sent_cancel(id) else { return CheckResult::fail(check, "cancel was never sent") };
    let responses = transcript.responses(id);
    if responses.len() > 1 {
        return CheckResult::fail(check, format!("{} responses for cancelled id {id}", responses.len()));
    }
    if responses.first().is_some_and(|(index, ..)| *index < cancel_index) {
        return CheckResult::skipped(check, "the slow probe answered before cancel was sent; supply a slower probe");
    }
    let Some((_, ping_at)) = transcript.sent_ping(ping_seq) else { return CheckResult::fail(check, "ping after cancel was never sent") };
    match transcript.pong(ping_seq) {
        Some((_, at)) if at.saturating_sub(ping_at) <= limit_ms => CheckResult::pass(check, format!(
            "responsive {} ms after cancel; {} late answer(s)", at.saturating_sub(ping_at), responses.len(),
        )),
        _ => CheckResult::fail(check, format!("no pong within {limit_ms} ms after cancel")),
    }
}

pub fn oversize_request(transcript: &Transcript, id: u64, ping_seq: u64, limit_ms: u64) -> CheckResult {
    let check = CheckId::OversizeRequest;
    if transcript.sent_oversize(id).is_none() { return CheckResult::fail(check, "oversize request was never sent"); }
    for (_, _, response, _) in transcript.responses(id) {
        if !is_error(response, &ErrorCode::TooLarge) && !is_error(response, &ErrorCode::NotFound) {
            return CheckResult::fail(check, format!("oversize request answered {}; expected not_found, too_large or no answer", describe(response)));
        }
    }
    let Some((_, ping_at)) = transcript.sent_ping(ping_seq) else { return CheckResult::fail(check, "ping after the oversize line was never sent") };
    match transcript.pong(ping_seq) {
        Some((_, at)) if at.saturating_sub(ping_at) <= limit_ms => {
            CheckResult::pass(check, format!("engine stayed up; pong in {} ms", at.saturating_sub(ping_at)))
        }
        _ => CheckResult::fail(check, format!("no pong within {limit_ms} ms after an oversize request line")),
    }
}

pub fn too_large(transcript: &Transcript, id: u64, spec: &MethodSpec) -> CheckResult {
    let check = CheckId::TooLarge;
    let Some((index, _)) = transcript.sent_request(id) else { return CheckResult::fail(check, "probe request was never sent") };
    if let Some(Event::Rejected { error, bytes, .. }) = transcript.events.iter().skip(index + 1).find(|event| matches!(event, Event::Rejected { .. })) {
        return CheckResult::fail(check, format!("engine wrote a {bytes}-byte line that was rejected ({error}); it must answer too_large instead"));
    }
    let responses = transcript.responses(id);
    match responses.as_slice() {
        [] => CheckResult::fail(check, format!("{} did not answer", spec.name)),
        [(_, _, response, bytes)] => {
            if *bytes > spec.line_limit() {
                CheckResult::fail(check, format!("{bytes}-byte response line exceeds the declared {} bytes", spec.max_response_bytes))
            } else if is_error(response, &ErrorCode::TooLarge) {
                CheckResult::pass(check, format!("answered too_large in a {bytes}-byte line"))
            } else {
                CheckResult::fail(check, format!(
                    "answered {} within {} bytes; the large probe must exceed maxResponseBytes",
                    describe(response), spec.max_response_bytes,
                ))
            }
        }
        more => CheckResult::fail(check, format!("{} responses for id {id}", more.len())),
    }
}

pub fn busy(transcript: &Transcript, id: u64) -> CheckResult {
    error_code(CheckId::Busy, transcript, id, &ErrorCode::Busy)
}

pub fn store_newer(transcript: &Transcript, id: u64) -> CheckResult {
    error_code(CheckId::StoreNewer, transcript, id, &ErrorCode::StoreNewer)
}

pub fn exit_on_eof(transcript: &Transcript, limit_ms: u64) -> CheckResult {
    let check = CheckId::ExitOnEof;
    let closed = transcript.events.iter().enumerate().find_map(|(index, event)| match event {
        Event::StdinClosed { at_ms } => Some((index, *at_ms)),
        _ => None,
    });
    let Some((closed_index, closed_at)) = closed else {
        return CheckResult::fail(check, match transcript.exit() {
            Some((_, _, code)) => format!("exited before stdin EOF (code {code:?})"),
            None => "stdin was never closed".to_owned(),
        });
    };
    match transcript.exit() {
        Some((index, _, code)) if index < closed_index => CheckResult::fail(check, format!("exited before stdin EOF (code {code:?})")),
        Some((_, at, code)) if at.saturating_sub(closed_at) <= limit_ms => {
            CheckResult::pass(check, format!("exited (code {code:?}) {} ms after stdin EOF", at.saturating_sub(closed_at)))
        }
        Some((_, at, _)) => CheckResult::fail(check, format!("exited {} ms after stdin EOF; limit {limit_ms} ms", at.saturating_sub(closed_at))),
        None => CheckResult::fail(check, format!("still running {limit_ms} ms after stdin EOF")),
    }
}

fn error_code(check: CheckId, transcript: &Transcript, id: u64, code: &ErrorCode) -> CheckResult {
    let responses = transcript.responses(id);
    match responses.as_slice() {
        [(_, _, response, _)] if is_error(response, code) => CheckResult::pass(check, format!("answered error {}", code.as_str())),
        [(_, _, response, _)] => CheckResult::fail(check, format!("answered {}; expected error {}", describe(response), code.as_str())),
        [] => CheckResult::fail(check, format!("no answer; expected error {}", code.as_str())),
        more => CheckResult::fail(check, format!("{} responses for id {id}", more.len())),
    }
}

fn is_error(response: &Response, code: &ErrorCode) -> bool {
    response.outcome == Outcome::Error && response.error.as_ref().is_some_and(|error| &error.code == code)
}

fn describe(response: &Response) -> String {
    match &response.error {
        Some(error) => format!("{} {}", response.outcome.as_str(), error.code.as_str()),
        None => response.outcome.as_str().to_owned(),
    }
}
