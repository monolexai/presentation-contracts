use crate::desired::{Acquire, Entry, Origin, Role, Track, Want};
use crate::plan::decide;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Policy {
    Open,
    Restricted,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Conflict {
    None,
    RemovedOutside,
    InstalledOutside,
    MovedPinned,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Step {
    None,
    Applying,
    Waiting,
    Blocked,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Engine {
    None,
    Starting,
    Live,
    LiveOld,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct State {
    pub want: Want,
    pub pinned: bool,
    pub enabled: bool,
    pub installed: bool,
    pub due: bool,
    pub policy: Policy,
    pub conflict: Conflict,
    pub step: Step,
    pub engine: Engine,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Event {
    WantPresent,
    WantAbsent,
    Pin,
    Unpin,
    Enable,
    Disable,
    StepDone,
    StepBlocked,
    StepTransient,
    RetryDue,
    OutsideMoved,
    OutsideRemoved,
    OutsideInstalled,
    FrameMount,
    StartOk,
    StartFailed,
    StartStale,
    IdleStop,
    EngineDied,
    PolicyRestricted,
    PolicyAllowed,
    NetworkLost,
    NewRelease,
    PersonResolved,
    AppQuit,
    AppStart,
}

pub const EVENTS: [Event; 26] = [
    Event::WantPresent,
    Event::WantAbsent,
    Event::Pin,
    Event::Unpin,
    Event::Enable,
    Event::Disable,
    Event::StepDone,
    Event::StepBlocked,
    Event::StepTransient,
    Event::RetryDue,
    Event::OutsideMoved,
    Event::OutsideRemoved,
    Event::OutsideInstalled,
    Event::FrameMount,
    Event::StartOk,
    Event::StartFailed,
    Event::StartStale,
    Event::IdleStop,
    Event::EngineDied,
    Event::PolicyRestricted,
    Event::PolicyAllowed,
    Event::NetworkLost,
    Event::NewRelease,
    Event::PersonResolved,
    Event::AppQuit,
    Event::AppStart,
];

pub const SYSTEM: [Event; 5] = [Event::StepDone, Event::RetryDue, Event::StartOk, Event::IdleStop, Event::AppStart];
pub const PERSON: [Event; 7] = [Event::PersonResolved, Event::WantAbsent, Event::WantPresent, Event::Pin, Event::Unpin, Event::Enable, Event::Disable];

impl State {
    pub fn valid(&self) -> bool {
        if self.engine != Engine::None && !(self.installed && self.want == Want::Present && self.enabled) {
            return false;
        }
        if self.due && !(self.installed && self.want == Want::Present) {
            return false;
        }
        !(self.step == Step::Applying && self.engine == Engine::Starting)
    }

    pub fn needs_step(&self) -> bool {
        let pin = "1.0.0";
        let entry = Entry {
            want: self.want,
            role: Role::Ui,
            track: if self.pinned { Track::Pin { pin: pin.to_owned() } } else { Track::stable() },
            enabled: self.enabled,
            publisher: None,
            entitlement: None,
            uses: Vec::new(),
            acquire: Acquire::Install,
            origin: Origin::User,
            dropped_default: false,
        };
        let installed = self.installed.then_some(if self.pinned && self.due { "0.9.0" } else { pin });
        let newer = (self.due && !self.pinned).then_some("1.1.0");
        decide(&entry, installed, newer, self.conflict != Conflict::None).is_some()
    }

    fn plan(self) -> State {
        if self.step != Step::None || self.conflict != Conflict::None {
            return self;
        }
        if self.needs_step() && self.engine != Engine::Starting {
            return State { step: Step::Applying, ..self };
        }
        self
    }

    fn settle(self) -> State {
        let planned = self.plan();
        if planned.valid() {
            planned
        } else {
            self
        }
    }

    pub fn quiet(&self) -> bool {
        self.step == Step::None && self.engine != Engine::Starting && self.plan() == *self
    }

    pub fn needs_person(&self) -> bool {
        self.step == Step::Blocked || self.conflict != Conflict::None
    }
}

fn cleared(step: Step) -> Step {
    if matches!(step, Step::Waiting | Step::Blocked) {
        Step::None
    } else {
        step
    }
}

pub fn next(s: State, event: Event) -> State {
    match event {
        Event::WantAbsent => State {
            want: Want::Absent,
            due: false,
            engine: Engine::None,
            step: cleared(s.step),
            conflict: Conflict::None,
            ..s
        }
        .settle(),
        Event::WantPresent => State {
            want: Want::Present,
            step: cleared(s.step),
            conflict: if s.conflict == Conflict::RemovedOutside { Conflict::None } else { s.conflict },
            ..s
        }
        .settle(),
        Event::Pin => State {
            pinned: true,
            due: s.installed && s.want == Want::Present,
            conflict: if s.conflict == Conflict::MovedPinned { Conflict::None } else { s.conflict },
            ..s
        }
        .settle(),
        Event::Unpin => State { pinned: false, conflict: if s.conflict == Conflict::MovedPinned { Conflict::None } else { s.conflict }, ..s }.settle(),
        Event::Enable => State { enabled: true, ..s }.settle(),
        Event::Disable => State { enabled: false, engine: Engine::None, ..s }.settle(),
        Event::StepDone => {
            if s.step != Step::Applying {
                return s;
            }
            let done = if s.want == Want::Absent {
                State { installed: false, due: false, step: Step::None, ..s }
            } else {
                let engine = if s.installed && matches!(s.engine, Engine::Live | Engine::LiveOld) { Engine::LiveOld } else { s.engine };
                State { installed: true, due: false, step: Step::None, engine, ..s }
            };
            done.settle()
        }
        Event::StepBlocked => {
            if s.step == Step::Applying {
                State { step: Step::Blocked, ..s }
            } else {
                s
            }
        }
        Event::StepTransient => {
            if s.step == Step::Applying {
                State { step: Step::Waiting, ..s }
            } else {
                s
            }
        }
        Event::RetryDue => {
            if s.step == Step::Waiting {
                State { step: Step::None, ..s }.settle()
            } else {
                s
            }
        }
        Event::OutsideMoved => {
            if !s.installed {
                s
            } else if s.pinned {
                State { conflict: Conflict::MovedPinned, due: false, ..s }
            } else {
                State { engine: if s.engine == Engine::Live { Engine::LiveOld } else { s.engine }, due: false, ..s }
            }
        }
        Event::OutsideRemoved => {
            if !s.installed {
                return s;
            }
            State {
                installed: false,
                due: false,
                engine: Engine::None,
                conflict: if s.want == Want::Present { Conflict::RemovedOutside } else { Conflict::None },
                step: if s.want == Want::Absent { Step::None } else { s.step },
                ..s
            }
            .settle()
        }
        Event::OutsideInstalled => {
            if s.installed {
                s
            } else if s.want == Want::Absent {
                State { installed: true, conflict: Conflict::InstalledOutside, ..s }
            } else {
                State { installed: true, step: if s.step == Step::Blocked { s.step } else { Step::None }, ..s }.settle()
            }
        }
        Event::FrameMount => {
            if s.engine == Engine::None && s.installed && s.want == Want::Present && s.enabled && s.step == Step::None && s.policy == Policy::Open {
                State { engine: Engine::Starting, ..s }
            } else {
                s
            }
        }
        Event::StartOk => {
            if s.engine == Engine::Starting {
                State { engine: Engine::Live, ..s }.settle()
            } else {
                s
            }
        }
        Event::StartFailed | Event::EngineDied => {
            if s.engine == Engine::None {
                s
            } else {
                State { engine: Engine::None, step: if s.step == Step::None { Step::Waiting } else { s.step }, ..s }
            }
        }
        Event::StartStale => {
            if s.engine == Engine::Starting {
                State { engine: Engine::None, ..s }.settle()
            } else {
                s
            }
        }
        Event::IdleStop => {
            if matches!(s.engine, Engine::Live | Engine::LiveOld) {
                State { engine: Engine::None, ..s }.settle()
            } else {
                s
            }
        }
        Event::PolicyRestricted => State { policy: Policy::Restricted, ..s },
        Event::PolicyAllowed => State { policy: Policy::Open, ..s },
        Event::NetworkLost => s,
        Event::NewRelease => {
            if s.installed && s.want == Want::Present && !s.pinned {
                State { due: true, ..s }.settle()
            } else {
                s
            }
        }
        Event::PersonResolved => {
            if s.step == Step::Blocked {
                State { step: Step::None, ..s }.settle()
            } else if s.conflict == Conflict::MovedPinned {
                State { conflict: Conflict::None, due: s.installed && s.want == Want::Present, ..s }.settle()
            } else if matches!(s.conflict, Conflict::RemovedOutside | Conflict::InstalledOutside) {
                State { conflict: Conflict::None, ..s }.settle()
            } else {
                s
            }
        }
        Event::AppQuit => State { engine: Engine::None, step: if s.step == Step::Applying { Step::Waiting } else { s.step }, ..s },
        Event::AppStart => State { step: if s.step == Step::Waiting { Step::None } else { s.step }, ..s }.settle(),
    }
}

pub fn initial_states() -> Vec<State> {
    let mut states = Vec::new();
    for want in [Want::Present, Want::Absent] {
        for pinned in [false, true] {
            for enabled in [false, true] {
                for policy in [Policy::Open, Policy::Restricted] {
                    for installed in [false, true] {
                        let state = State {
                            want,
                            pinned,
                            enabled,
                            installed,
                            due: false,
                            policy,
                            conflict: Conflict::None,
                            step: Step::None,
                            engine: Engine::None,
                        };
                        states.push(state.settle());
                    }
                }
            }
        }
    }
    states
}
