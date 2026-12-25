use lib_ui_package::v2::conformance::{self as suite, CheckId, CheckResult, Event, Probe, Probes, Report, Status, Transcript};
use lib_ui_package::v2::engine::{
    self, Cancel, Hello, HostMessage, Ping, ProtocolVersion, Ready, Request, SettingsSnapshot,
};
use lib_ui_package::v2::host_api::{HOST_API_MAJOR, HOST_API_MINOR};
use std::ffi::OsString;
use std::io::{self, BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, ChildStdout, Command, ExitCode, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant};

const USAGE: &str = "usage: ui-engine-conformance --engine <path> --package <name> [--probes <file.json>] [--cold] [--strict]";
const SLICE: Duration = Duration::from_millis(50);
const TRAILING_MS: u64 = 500;

fn main() -> ExitCode {
    let args = match Args::parse(std::env::args_os().skip(1)) {
        Ok(args) => args,
        Err(error) => {
            eprintln!("ui-engine-conformance: {error}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let probes = match &args.probes {
        None => Probes::default(),
        Some(path) => match std::fs::read(path).map_err(|error| error.to_string()).and_then(|bytes| Probes::decode(&bytes)) {
            Ok(probes) => probes,
            Err(error) => {
                eprintln!("ui-engine-conformance: probes: {error}");
                return ExitCode::from(2);
            }
        },
    };
    let report = run(&args, &probes);
    match serde_json::to_string_pretty(&report) {
        Ok(json) => println!("{json}"),
        Err(error) => {
            eprintln!("ui-engine-conformance: report: {error}");
            return ExitCode::from(2);
        }
    }
    if report.passed { ExitCode::SUCCESS } else { ExitCode::from(1) }
}

struct Args {
    engine: OsString,
    package: String,
    probes: Option<OsString>,
    cold: bool,
    strict: bool,
}

impl Args {
    fn parse(mut args: impl Iterator<Item = OsString>) -> Result<Self, String> {
        let (mut engine, mut package, mut probes, mut cold, mut strict) = (None, None, None, false, false);
        while let Some(arg) = args.next() {
            match arg.to_str() {
                Some("--engine") => engine = Some(args.next().ok_or("--engine needs a path")?),
                Some("--package") => package = Some(args.next().and_then(|value| value.into_string().ok()).ok_or("--package needs a name")?),
                Some("--probes") => probes = Some(args.next().ok_or("--probes needs a file")?),
                Some("--cold") => cold = true,
                Some("--strict") => strict = true,
                _ => return Err(format!("unknown argument {}", arg.to_string_lossy())),
            }
        }
        let package: String = package.ok_or("--package is required")?;
        if !lib_ui_package::package_name(&package) {
            return Err(format!("--package {package} is not a package name"));
        }
        Ok(Self { engine: engine.ok_or("--engine is required")?, package, probes, cold, strict })
    }
}

fn run(args: &Args, probes: &Probes) -> Report {
    let engine_name = args.engine.to_string_lossy().into_owned();
    let mut runner = match Runner::spawn(&args.engine) {
        Ok(runner) => runner,
        Err(error) => {
            let checks = CheckId::ORDER.iter().map(|check| CheckResult::fail(*check, format!("spawn failed: {error}"))).collect();
            return Report::new(&args.package, &engine_name, args.strict, checks);
        }
    };
    let mut results = Vec::new();

    runner.pump(suite::SILENT_GRACE_MS, |_| false);
    let hello = Hello {
        protocol: ProtocolVersion { major: engine::ENGINE_PROTOCOL_MAJOR, minor: engine::ENGINE_PROTOCOL_MINOR },
        instance: format!("conformance-{}-{}", std::process::id(), runner.now_ms()),
        host_api: ProtocolVersion { major: HOST_API_MAJOR, minor: HOST_API_MINOR },
        settings: SettingsSnapshot { revision: "conformance".into(), values: serde_json::Map::new() },
        stream: false,
    };
    runner.send(HostMessage::Hello(hello));
    results.push(suite::silent_before_hello(&runner.transcript));

    let limit = if args.cold { engine::COLD_HANDSHAKE_TIMEOUT_MS } else { engine::HANDSHAKE_TIMEOUT_MS };
    runner.pump(limit, Transcript::answered_after_hello);
    let handshake = suite::handshake(&runner.transcript, limit);
    let ready = if handshake.status == Status::Pass { runner.transcript.ready().cloned() } else { None };
    results.push(handshake);
    match &ready {
        Some(ready) => drive(&mut runner, ready, probes, &mut results),
        None => {
            for check in CheckId::ORDER {
                if !matches!(check, CheckId::SilentBeforeHello | CheckId::Handshake | CheckId::ExitOnEof) {
                    results.push(CheckResult::skipped(check, "handshake failed"));
                }
            }
        }
    }

    runner.close_stdin();
    runner.pump(engine::EOF_EXIT_MS + suite::DEADLINE_GRACE_MS, |transcript| transcript.exited() && transcript.stdin_closed());
    results.push(suite::exit_on_eof(&runner.transcript, engine::EOF_EXIT_MS));
    if ready.is_some() { results.push(suite::ids(&runner.transcript, &suite::IDS_PROBE)); }
    runner.finish();
    Report::new(&args.package, &engine_name, args.strict, results)
}

fn drive(runner: &mut Runner, ready: &Ready, probes: &Probes, results: &mut Vec<CheckResult>) {
    let pong = engine::PONG_TIMEOUT_MS;

    runner.send(HostMessage::Ping(Ping { seq: suite::PING_SEQ }));
    runner.pump(pong, |transcript| transcript.has_pong(suite::PING_SEQ));
    results.push(suite::ping(&runner.transcript, suite::PING_SEQ, pong));

    for id in suite::IDS_PROBE {
        runner.send(HostMessage::Request(Request { id, method: suite::UNKNOWN_METHOD.into(), params: serde_json::Map::new() }));
    }
    runner.pump(pong, |transcript| suite::IDS_PROBE.iter().all(|id| transcript.response_count(*id) > 0));

    results.push(match suite::probe_method(CheckId::Deadline, ready, probes.slow.as_ref()) {
        Ok((probe, spec)) => {
            runner.request(suite::DEADLINE_ID, probe);
            runner.pump(spec.deadline_ms + suite::DEADLINE_GRACE_MS, |transcript| transcript.settled(suite::DEADLINE_ID));
            suite::deadline(&runner.transcript, suite::DEADLINE_ID, spec)
        }
        Err(result) => result,
    });

    results.push(match suite::probe_method(CheckId::Cancel, ready, probes.slow.as_ref()) {
        Ok((probe, _)) => {
            runner.request(suite::CANCEL_ID, probe);
            runner.pump(suite::CANCEL_AFTER_MS, |transcript| transcript.response_count(suite::CANCEL_ID) > 0);
            runner.send(HostMessage::Cancel(Cancel { id: suite::CANCEL_ID }));
            runner.send(HostMessage::Ping(Ping { seq: suite::CANCEL_PING_SEQ }));
            runner.pump(pong, |transcript| transcript.has_pong(suite::CANCEL_PING_SEQ));
            runner.pump(TRAILING_MS, |_| false);
            suite::cancel(&runner.transcript, suite::CANCEL_ID, suite::CANCEL_PING_SEQ, pong)
        }
        Err(result) => result,
    });

    runner.send_oversize(suite::OVERSIZE_ID);
    runner.send(HostMessage::Ping(Ping { seq: suite::OVERSIZE_PING_SEQ }));
    runner.pump(pong, |transcript| transcript.has_pong(suite::OVERSIZE_PING_SEQ));
    results.push(suite::oversize_request(&runner.transcript, suite::OVERSIZE_ID, suite::OVERSIZE_PING_SEQ, pong));

    results.push(match suite::probe_method(CheckId::TooLarge, ready, probes.large.as_ref()) {
        Ok((probe, spec)) => {
            runner.request(suite::TOO_LARGE_ID, probe);
            runner.pump(spec.deadline_ms + suite::DEADLINE_GRACE_MS, |transcript| transcript.settled(suite::TOO_LARGE_ID));
            suite::too_large(&runner.transcript, suite::TOO_LARGE_ID, spec)
        }
        Err(result) => result,
    });

    results.push(probe_error(runner, ready, probes.busy.as_ref(), CheckId::Busy, suite::BUSY_ID, suite::busy));
    results.push(probe_error(runner, ready, probes.store_newer.as_ref(), CheckId::StoreNewer, suite::STORE_NEWER_ID, suite::store_newer));
}

fn probe_error(
    runner: &mut Runner,
    ready: &Ready,
    probe: Option<&Probe>,
    check: CheckId,
    id: u64,
    evaluate: fn(&Transcript, u64) -> CheckResult,
) -> CheckResult {
    match suite::probe_method(check, ready, probe) {
        Ok((probe, spec)) => {
            runner.request(id, probe);
            runner.pump(spec.deadline_ms + suite::DEADLINE_GRACE_MS, |transcript| transcript.settled(id));
            evaluate(&runner.transcript, id)
        }
        Err(result) => result,
    }
}

enum Observed {
    Line(Instant, Vec<u8>),
    Oversize(Instant, usize),
    StdoutClosed,
    StdinClosed(Instant),
}

struct Runner {
    start: Instant,
    child: Child,
    lines: Option<Sender<Vec<u8>>>,
    observed: Receiver<Observed>,
    transcript: Transcript,
    stdout_closed: bool,
    disconnected: bool,
    exited: bool,
}

impl Runner {
    fn spawn(program: &OsString) -> io::Result<Self> {
        let mut command = Command::new(program);
        command.arg(engine::LAUNCH_ARGUMENT).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::inherit());
        if let Some(home) = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }) {
            command.current_dir(home);
        }
        let start = Instant::now();
        let mut child = command.spawn()?;
        let (stdin, stdout) = match (child.stdin.take(), child.stdout.take()) {
            (Some(stdin), Some(stdout)) => (stdin, stdout),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(io::Error::other("engine pipes unavailable"));
            }
        };
        let (observed_tx, observed) = mpsc::channel();
        let (lines, lines_rx) = mpsc::channel::<Vec<u8>>();
        let reader_tx = observed_tx.clone();
        thread::spawn(move || read_engine(stdout, reader_tx));
        thread::spawn(move || write_engine(stdin, lines_rx, observed_tx));
        Ok(Self {
            start, child, lines: Some(lines), observed, transcript: Transcript::default(),
            stdout_closed: false, disconnected: false, exited: false,
        })
    }

    fn now_ms(&self) -> u64 {
        self.ms(Instant::now())
    }

    fn ms(&self, at: Instant) -> u64 {
        at.saturating_duration_since(self.start).as_millis() as u64
    }

    fn send(&mut self, message: HostMessage) {
        let line = engine::encode_host_line(&message).expect("conformance messages are valid");
        self.drain();
        let at_ms = self.now_ms();
        self.transcript.push(Event::Sent { at_ms, message });
        if let Some(lines) = &self.lines { let _ = lines.send(line); }
    }

    fn send_oversize(&mut self, id: u64) {
        let line = suite::oversize_request_line(id);
        self.drain();
        let at_ms = self.now_ms();
        self.transcript.push(Event::SentOversize { at_ms, id, bytes: line.len() });
        if let Some(lines) = &self.lines { let _ = lines.send(line); }
    }

    fn request(&mut self, id: u64, probe: &Probe) {
        self.send(HostMessage::Request(probe.request(id)));
    }

    fn close_stdin(&mut self) {
        self.lines = None;
    }

    fn pump(&mut self, ms: u64, done: impl Fn(&Transcript) -> bool) {
        let until = Instant::now() + Duration::from_millis(ms);
        loop {
            self.drain();
            self.poll_exit();
            if done(&self.transcript) || self.gone() { return; }
            let now = Instant::now();
            if now >= until { return; }
            match self.observed.recv_timeout((until - now).min(SLICE)) {
                Ok(observed) => self.record(observed),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    self.disconnected = true;
                    thread::sleep(SLICE);
                }
            }
        }
    }

    fn gone(&self) -> bool {
        self.exited && (self.disconnected || (self.stdout_closed && self.lines.is_some()))
    }

    fn drain(&mut self) {
        loop {
            match self.observed.try_recv() {
                Ok(observed) => self.record(observed),
                Err(mpsc::TryRecvError::Empty) => return,
                Err(mpsc::TryRecvError::Disconnected) => {
                    self.disconnected = true;
                    return;
                }
            }
        }
    }

    fn record(&mut self, observed: Observed) {
        let event = match observed {
            Observed::Line(at, bytes) => {
                let at_ms = self.ms(at);
                match engine::decode_engine_line(&bytes) {
                    Ok(message) => Event::Received { at_ms, message, bytes: bytes.len() },
                    Err(error) => Event::Rejected { at_ms, error, bytes: bytes.len() },
                }
            }
            Observed::Oversize(at, bytes) => Event::Rejected { at_ms: self.ms(at), error: engine::LINE_LIMIT_ERROR.into(), bytes },
            Observed::StdinClosed(at) => Event::StdinClosed { at_ms: self.ms(at) },
            Observed::StdoutClosed => {
                self.stdout_closed = true;
                return;
            }
        };
        self.transcript.push(event);
    }

    fn poll_exit(&mut self) {
        if self.exited { return; }
        if let Ok(Some(status)) = self.child.try_wait() {
            self.exited = true;
            let at_ms = self.now_ms();
            self.transcript.push(Event::Exited { at_ms, code: status.code() });
        }
    }

    fn finish(mut self) {
        if !self.exited { let _ = self.child.kill(); }
        let _ = self.child.wait();
    }
}

enum LineRead {
    Line(Vec<u8>),
    Oversize(usize),
}

fn read_line_bounded(reader: &mut impl BufRead, limit: usize) -> io::Result<Option<LineRead>> {
    let mut line = Vec::new();
    let mut total = 0_usize;
    loop {
        let available = match reader.fill_buf() {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        };
        if available.is_empty() {
            return Ok(match total {
                0 => None,
                _ if total > limit => Some(LineRead::Oversize(total)),
                _ => Some(LineRead::Line(line)),
            });
        }
        let (used, found) = match available.iter().position(|byte| *byte == b'\n') {
            Some(index) => (index + 1, true),
            None => (available.len(), false),
        };
        if total + used <= limit {
            line.extend_from_slice(&available[..used]);
        } else {
            line = Vec::new();
        }
        reader.consume(used);
        total += used;
        if found {
            return Ok(Some(if total > limit { LineRead::Oversize(total) } else { LineRead::Line(line) }));
        }
    }
}

fn read_engine(stdout: ChildStdout, observed: Sender<Observed>) {
    let mut reader = BufReader::with_capacity(64 * 1024, stdout);
    loop {
        let event = match read_line_bounded(&mut reader, engine::MAX_RESPONSE_LINE) {
            Ok(Some(LineRead::Line(bytes))) => Observed::Line(Instant::now(), bytes),
            Ok(Some(LineRead::Oversize(bytes))) => Observed::Oversize(Instant::now(), bytes),
            Ok(None) | Err(_) => {
                let _ = observed.send(Observed::StdoutClosed);
                return;
            }
        };
        if observed.send(event).is_err() { return; }
    }
}

fn write_engine(mut stdin: ChildStdin, lines: Receiver<Vec<u8>>, observed: Sender<Observed>) {
    for line in lines {
        if stdin.write_all(&line).is_err() || stdin.flush().is_err() { break; }
    }
    let _ = observed.send(Observed::StdinClosed(Instant::now()));
    drop(stdin);
}
