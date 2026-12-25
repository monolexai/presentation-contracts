use lib_ui_package::v2::engine::{
    decode_host_line, encode_engine_line, encode_response_within, EngineError,
    EngineMessage, ErrorCode, Hello, HostMessage, MethodSpec, Notify, Pong, ProtocolVersion, Ready,
    Request, Response, SettingsSnapshot, StoreSpec, ENGINE_PROTOCOL_MAJOR, ENGINE_PROTOCOL_MINOR,
    EOF_EXIT_MS, MAX_ERROR_MESSAGE_BYTES,
};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::future::Future;
use std::io::{BufRead, BufReader, Read, Write};
use std::pin::Pin;
use std::sync::{Arc, Mutex, MutexGuard};
use std::task::{Context, Poll};
use std::time::Duration;
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender};

pub use lib_ui_package::v2::engine::LAUNCH_ARGUMENT;

const EOF_EFFECT_BUDGET: Duration = Duration::from_millis(EOF_EXIT_MS - 500);
const ABORT_SETTLE: Duration = Duration::from_millis(50);
const DRAIN_TICK: Duration = Duration::from_millis(25);
const FLUSH_WAIT: Duration = Duration::from_millis(250);
const DIAGNOSTIC: &str = "serve-app-v1";

pub async fn run_stdio<M: Methods>(engine: Arc<M>) -> i32 {
    let (inbound_tx, inbound_rx) = tokio::sync::mpsc::unbounded_channel();
    let (outbound, lines) = Outbound::channel();
    spawn_reader(std::io::stdin(), inbound_tx.clone());
    spawn_writer(std::io::stdout(), lines, inbound_tx);
    serve(engine, inbound_rx, outbound).await
}

#[derive(Debug)]
pub struct Answered {
    partial: bool,
    result: Value,
}

impl Answered {
    pub fn ok(result: Value) -> Self {
        Self { partial: false, result }
    }

    pub fn partial(result: Value) -> Self {
        Self { partial: true, result }
    }
}

pub type Answer = Result<Answered, EngineError>;
pub type BoxAnswer = Pin<Box<dyn Future<Output = Answer> + Send + 'static>>;

pub trait Methods: Send + Sync + 'static {
    fn package(&self) -> &'static str;
    fn specs(&self) -> Vec<MethodSpec>;
    fn topics(&self) -> Vec<String>;
    fn stores(&self) -> Vec<StoreSpec>;
    fn apply_settings(&self, _settings: &SettingsSnapshot) {}
    fn call(self: Arc<Self>, method: String, params: Map<String, Value>, notifier: Notifier) -> BoxAnswer;
}

pub fn error_text(message: &str) -> String {
    let mut text = String::with_capacity(message.len().min(MAX_ERROR_MESSAGE_BYTES));
    for ch in message.chars() {
        let ch = if (ch.is_control() && ch != '\n')
            || matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        {
            ' '
        } else {
            ch
        };
        if text.len() + ch.len_utf8() > MAX_ERROR_MESSAGE_BYTES {
            break;
        }
        text.push(ch);
    }
    text
}

pub fn engine_error(code: ErrorCode, message: impl AsRef<str>) -> EngineError {
    EngineError::new(code, error_text(message.as_ref()))
}

fn into_response(id: u64, answer: Answer) -> Response {
    match answer {
        Ok(Answered { partial: false, result }) => Response::ok(id, result),
        Ok(Answered { partial: true, result }) => Response::partial(id, result),
        Err(error) => Response::error(id, error.code, error.message),
    }
}

struct CatchUnwind(BoxAnswer);

impl Future for CatchUnwind {
    type Output = Answer;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Answer> {
        let future = &mut self.get_mut().0;
        match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| future.as_mut().poll(cx))) {
            Ok(poll) => poll,
            Err(_) => Poll::Ready(Err(engine_error(
                ErrorCode::Internal,
                "the method panicked; the engine's stderr has the panic",
            ))),
        }
    }
}

pub enum WriterCommand {
    Line(Vec<u8>),
    Flush(std::sync::mpsc::Sender<()>),
}

#[derive(Clone)]
pub struct Outbound(std::sync::mpsc::Sender<WriterCommand>);

impl Outbound {
    pub fn channel() -> (Self, std::sync::mpsc::Receiver<WriterCommand>) {
        let (sender, receiver) = std::sync::mpsc::channel();
        (Self(sender), receiver)
    }

    fn line(&self, line: Vec<u8>) {
        let _ = self.0.send(WriterCommand::Line(line));
    }

    fn message(&self, message: &EngineMessage) {
        match encode_engine_line(message) {
            Ok(line) => self.line(line),
            Err(error) => eprintln!("{DIAGNOSTIC}: {} not written: {error}", message.kind()),
        }
    }

    fn response(&self, response: Response, spec: Option<&MethodSpec>) {
        let id = response.id;
        let encoded = match spec {
            Some(spec) => encode_response_within(response, spec),
            None => encode_engine_line(&EngineMessage::Response(response)),
        };
        match encoded {
            Ok(line) => self.line(line),
            Err(error) => {
                eprintln!("{DIAGNOSTIC}: answer {id} not encodable: {error}");
                self.message(&EngineMessage::Response(Response::error(
                    id,
                    ErrorCode::Internal,
                    "the engine produced an answer it could not encode",
                )));
            }
        }
    }

    fn flush(&self, wait: Duration) {
        let (done, finished) = std::sync::mpsc::channel();
        if self.0.send(WriterCommand::Flush(done)).is_ok() {
            let _ = finished.recv_timeout(wait);
        }
    }
}

#[derive(Clone)]
pub struct Notifier(Outbound);

impl Notifier {
    pub fn new(out: Outbound) -> Self {
        Self(out)
    }

    pub fn notify(&self, topic: &str, job: Option<&str>, payload: Value) {
        self.0.message(&EngineMessage::Notify(Notify {
            topic: topic.to_string(),
            job: job.map(str::to_string),
            payload,
        }));
    }
}

pub fn spawn_writer(
    mut output: impl Write + Send + 'static,
    commands: std::sync::mpsc::Receiver<WriterCommand>,
    inbound: UnboundedSender<Inbound>,
) {
    std::thread::spawn(move || {
        for command in commands {
            match command {
                WriterCommand::Line(line) => {
                    if output.write_all(&line).and_then(|()| output.flush()).is_err() {
                        let _ = inbound.send(Inbound::OutputClosed);
                        return;
                    }
                }
                WriterCommand::Flush(done) => {
                    let _ = done.send(());
                }
            }
        }
    });
}

pub enum Inbound {
    Line(Vec<u8>),
    Eof,
    OutputClosed,
}

pub fn spawn_reader(input: impl Read + Send + 'static, inbound: UnboundedSender<Inbound>) {
    std::thread::spawn(move || {
        let mut reader = BufReader::new(input);
        loop {
            let mut line = Vec::new();
            let item = match reader.read_until(b'\n', &mut line) {
                Ok(0) | Err(_) => Inbound::Eof,
                Ok(_) => Inbound::Line(line),
            };
            let end = matches!(item, Inbound::Eof);
            if inbound.send(item).is_err() || end {
                return;
            }
        }
    });
}

struct InFlight {
    effect: bool,
    cancelled: bool,
    abort: tokio::task::AbortHandle,
}

type Table = Arc<Mutex<HashMap<u64, InFlight>>>;

fn lock(table: &Table) -> MutexGuard<'_, HashMap<u64, InFlight>> {
    table.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

enum Stop {
    Eof,
    Shutdown(u64),
}

pub async fn serve<M: Methods>(methods: Arc<M>, mut inbound: UnboundedReceiver<Inbound>, out: Outbound) -> i32 {
    let table: Table = Arc::default();
    let mut ready: Option<Ready> = None;
    let stop = loop {
        let Some(item) = inbound.recv().await else {
            break Stop::Eof;
        };
        let bytes = match item {
            Inbound::Eof | Inbound::OutputClosed => break Stop::Eof,
            Inbound::Line(bytes) => bytes,
        };
        if bytes.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        let message = match decode_host_line(&bytes) {
            Ok(message) => message,
            Err(error) => {
                if ready.is_some() {
                    refuse_malformed(&bytes, &error, &table, &out);
                }
                continue;
            }
        };
        if ready.is_none() {
            if let HostMessage::Hello(hello) = message {
                let answer = handshake(methods.as_ref(), &hello);
                out.message(&EngineMessage::Ready(answer.clone()));
                ready = Some(answer);
            }
            continue;
        }
        let Some(served) = ready.as_ref() else {
            continue;
        };
        match message {
            HostMessage::Hello(_) => eprintln!("{DIAGNOSTIC}: a second hello was ignored"),
            HostMessage::Ping(ping) => out.message(&EngineMessage::Pong(Pong { seq: ping.seq })),
            HostMessage::Request(request) => start(&methods, served, &table, &out, request),
            HostMessage::Cancel(cancel) => cancel_call(&table, cancel.id),
            HostMessage::Settings(settings) => methods.apply_settings(&settings),
            HostMessage::Shutdown(shutdown) => break Stop::Shutdown(shutdown.drain_ms),
        }
    };
    drain(stop, &mut inbound, &table, &out).await;
    out.flush(FLUSH_WAIT);
    0
}

fn handshake<M: Methods>(methods: &M, hello: &Hello) -> Ready {
    methods.apply_settings(&hello.settings);
    Ready {
        package: methods.package().to_string(),
        protocol: ProtocolVersion {
            major: ENGINE_PROTOCOL_MAJOR,
            minor: hello.protocol.minor.min(ENGINE_PROTOCOL_MINOR),
        },
        instance: hello.instance.clone(),
        methods: methods.specs(),
        topics: methods.topics(),
        stores: methods.stores(),
    }
}

fn start<M: Methods>(methods: &Arc<M>, ready: &Ready, table: &Table, out: &Outbound, request: Request) {
    let id = request.id;
    let Some(spec) = ready.method(&request.method).cloned() else {
        out.response(
            Response::error(
                id,
                ErrorCode::NotFound,
                error_text(&format!("{} serves no method {}", methods.package(), request.method)),
            ),
            None,
        );
        return;
    };
    let effect = spec.effect;
    let mut calls = lock(table);
    if calls.contains_key(&id) {
        eprintln!("{DIAGNOSTIC}: request {id} is already running; the duplicate was ignored");
        return;
    }
    let call = CatchUnwind(Arc::clone(methods).call(request.method, request.params, Notifier(out.clone())));
    let (finished, answers) = (Arc::clone(table), out.clone());
    let task = tokio::spawn(async move {
        let response = into_response(id, call.await);
        let deliver = lock(&finished).remove(&id).is_some_and(|entry| !entry.cancelled);
        if deliver {
            answers.response(response, Some(&spec));
        }
    });
    calls.insert(id, InFlight { effect, cancelled: false, abort: task.abort_handle() });
}

fn cancel_call(table: &Table, id: u64) {
    let mut calls = lock(table);
    let effect = match calls.get(&id) {
        Some(entry) => entry.effect,
        None => return,
    };
    if effect {
        if let Some(entry) = calls.get_mut(&id) {
            entry.cancelled = true;
        }
    } else if let Some(entry) = calls.remove(&id) {
        entry.abort.abort();
    }
}

fn abort_reads(table: &Table) {
    lock(table).retain(|_, entry| {
        if !entry.effect {
            entry.abort.abort();
        }
        entry.effect
    });
}

fn effects_running(table: &Table) -> bool {
    lock(table).values().any(|entry| entry.effect)
}

fn abort_all(table: &Table) -> bool {
    let mut calls = lock(table);
    let any = !calls.is_empty();
    for (_, entry) in calls.drain() {
        entry.abort.abort();
    }
    any
}

async fn drain(stop: Stop, inbound: &mut UnboundedReceiver<Inbound>, table: &Table, out: &Outbound) {
    abort_reads(table);
    let (mut budget, mut ended) = match stop {
        Stop::Eof => (EOF_EFFECT_BUDGET, true),
        Stop::Shutdown(drain_ms) => (Duration::from_millis(drain_ms), false),
    };
    let started = tokio::time::Instant::now();
    while effects_running(table) && started.elapsed() < budget {
        if ended {
            tokio::time::sleep(DRAIN_TICK).await;
            continue;
        }
        match tokio::time::timeout(DRAIN_TICK, inbound.recv()).await {
            Ok(Some(Inbound::Line(bytes))) => answer_while_draining(&bytes, table, out),
            Err(_) => {}
            Ok(Some(Inbound::Eof | Inbound::OutputClosed)) | Ok(None) => {
                ended = true;
                budget = budget.min(started.elapsed() + EOF_EFFECT_BUDGET);
            }
        }
    }
    if abort_all(table) {
        tokio::time::sleep(ABORT_SETTLE).await;
    }
}

fn answer_while_draining(bytes: &[u8], table: &Table, out: &Outbound) {
    match decode_host_line(bytes) {
        Ok(HostMessage::Ping(ping)) => out.message(&EngineMessage::Pong(Pong { seq: ping.seq })),
        Ok(HostMessage::Cancel(cancel)) => cancel_call(table, cancel.id),
        Ok(HostMessage::Request(request)) => out.response(
            Response::error(request.id, ErrorCode::Busy, "the engine is shutting down"),
            None,
        ),
        _ => {}
    }
}

fn refuse_malformed(bytes: &[u8], error: &str, table: &Table, out: &Outbound) {
    let payload = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    let id = serde_json::from_slice::<Value>(payload)
        .ok()
        .filter(|value| value.get("type").and_then(Value::as_str) == Some("request"))
        .and_then(|value| value.get("id").and_then(Value::as_u64))
        .filter(|id| *id != 0 && !lock(table).contains_key(id));
    match id {
        Some(id) => out.response(Response::error(id, ErrorCode::InvalidParams, error_text(error)), None),
        None => eprintln!("{DIAGNOSTIC}: line ignored: {error}"),
    }
}
