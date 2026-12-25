use crate::desired::{Acquire, Desired, Entry, Role, Track, Want};
use crate::memory::Conflict;
use crate::observed::{Companion, Observed, Offer, HOLDS_CAPABILITY};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase", tag = "action")]
pub enum Action {
    Install,
    Ensure,
    Update {
        to: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        build: Option<String>,
    },
    Pin { version: String },
    Uninstall,
    Hold { version: String },
    Unhold,
}

pub const HOLDER: &str = "monolex-app";

fn with_holds(package: &str, entry: &Entry, installed: Option<&str>, observed: &Observed, action: Option<Action>) -> Result<Option<Action>, String> {
    if !observed.can(HOLDS_CAPABILITY) {
        return Ok(action);
    }
    let hold = observed.holds.get(package);
    let ours = hold.filter(|hold| hold.holder == HOLDER);
    if let Some(foreign) = hold.filter(|hold| hold.holder != HOLDER && Some(hold.version.as_str()) == installed) {
        if matches!(action, Some(Action::Update { .. } | Action::Uninstall)) {
            return Err(format!("held by {} at {}", foreign.holder, foreign.version));
        }
    }
    Ok(match action {
        Some(Action::Update { .. } | Action::Uninstall) if ours.is_some() => Some(Action::Unhold),
        Some(action) => Some(action),
        None => {
            let at_pin = match (&entry.want, &entry.track, installed) {
                (Want::Present, Track::Pin { pin }, Some(version)) if pin == version => Some(version),
                _ => None,
            };
            match (at_pin, ours) {
                (Some(version), Some(hold)) if hold.version == version => None,
                (Some(version), _) => Some(Action::Hold { version: version.to_owned() }),
                (None, Some(_)) => Some(Action::Unhold),
                (None, None) => None,
            }
        }
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Manager,
    Recover,
    Core,
    Closure,
    Packages,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum StepKind {
    Manager { reason: String },
    Recover,
    Package { package: String, #[serde(flatten)] action: Action },
    Blocked { package: String, reason: String, choices: Vec<String> },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub id: String,
    pub phase: Phase,
    #[serde(flatten)]
    pub kind: StepKind,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Manager {
    Ready,
    Missing,
    TooOld(String),
}

#[derive(Clone, Debug)]
pub struct Facts {
    pub manager: Manager,
    pub pending_recover: bool,
    pub offer: Offer,
    pub install_closure: BTreeMap<String, Vec<Companion>>,
    pub conflicts: BTreeMap<String, Conflict>,
    pub starting: BTreeSet<String>,
    pub on_path: BTreeSet<String>,
}

impl Facts {
    pub fn ready() -> Self {
        Facts {
            manager: Manager::Ready,
            pending_recover: false,
            offer: Offer::default(),
            install_closure: BTreeMap::new(),
            conflicts: BTreeMap::new(),
            starting: BTreeSet::new(),
            on_path: BTreeSet::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub digest: String,
    pub desired_revision: u64,
    pub observed_revision: u64,
    pub steps: Vec<Step>,
    pub deferred: Vec<String>,
}

pub fn decide(entry: &Entry, installed: Option<&str>, newer: Option<&str>, conflict: bool) -> Option<Action> {
    if conflict {
        return None;
    }
    match (entry.want, installed) {
        (Want::Absent, Some(_)) => Some(Action::Uninstall),
        (Want::Absent, None) => None,
        (Want::Present, None) => Some(if entry.acquire == Acquire::Ensure { Action::Ensure } else { Action::Install }),
        (Want::Present, Some(version)) => match &entry.track {
            Track::Pin { pin } if pin != version => Some(Action::Pin { version: pin.clone() }),
            Track::Pin { .. } => None,
            Track::Stable(_) => match newer {
                Some(to) if to != version && entry.acquire == Acquire::Install => Some(Action::Update { to: to.to_owned(), build: None }),
                _ => None,
            },
        },
    }
}

pub fn dependency_order(packages: &BTreeMap<String, Entry>) -> Result<Vec<String>, String> {
    let mut order = Vec::new();
    let mut done: BTreeSet<&str> = BTreeSet::new();
    let mut names: Vec<&String> = packages.keys().collect();
    names.sort_by_key(|name| (packages[*name].role, (*name).clone()));
    fn visit<'a>(
        name: &'a str,
        packages: &'a BTreeMap<String, Entry>,
        done: &mut BTreeSet<&'a str>,
        path: &mut Vec<&'a str>,
        order: &mut Vec<String>,
    ) -> Result<(), String> {
        if done.contains(name) {
            return Ok(());
        }
        if path.contains(&name) {
            return Err(format!("uses cycle: {} → {name}", path.join(" → ")));
        }
        path.push(name);
        if let Some(entry) = packages.get(name) {
            for used in &entry.uses {
                visit(used, packages, done, path, order)?;
            }
        }
        path.pop();
        done.insert(name);
        if packages.contains_key(name) {
            order.push(name.to_owned());
        }
        Ok(())
    }
    for name in names {
        visit(name, packages, &mut done, &mut Vec::new(), &mut order)?;
    }
    Ok(order)
}

fn choices(conflict: &Conflict) -> (String, Vec<String>) {
    match conflict {
        Conflict::RemovedOutside => ("removed outside Monolex".into(), vec!["Reinstall".into(), "Remove from list".into()]),
        Conflict::InstalledOutside { version } => (format!("{version} installed outside Monolex"), vec!["Keep".into(), "Remove".into()]),
        Conflict::MovedPinned { pin, now } => (format!("pinned {pin} · {now} installed outside Monolex"), vec!["Restore".into(), "Unpin".into()]),
    }
}

fn blocked_companion<'a>(package: &str, action: &Action, facts: &'a Facts) -> Option<&'a Companion> {
    let rows: Vec<&Companion> = match action {
        Action::Install | Action::Ensure => facts.install_closure.get(package).map(|rows| rows.iter().collect()).unwrap_or_default(),
        Action::Update { .. } | Action::Pin { .. } => facts.offer.companions.iter().filter(|row| row.parent == package).collect(),
        Action::Uninstall | Action::Hold { .. } | Action::Unhold => Vec::new(),
    };
    rows.into_iter().find(|row| row.state == "blocked")
}

pub fn plan(desired: &Desired, observed: &Observed, facts: &Facts) -> Plan {
    let mut steps = Vec::new();
    let mut deferred = Vec::new();
    match &facts.manager {
        Manager::Missing => steps.push(Step {
            id: "manager:openclis:install".into(),
            phase: Phase::Manager,
            kind: StepKind::Manager { reason: "OpenCLIs is not installed".into() },
        }),
        Manager::TooOld(reason) => steps.push(Step {
            id: "manager:openclis:update".into(),
            phase: Phase::Manager,
            kind: StepKind::Manager { reason: reason.clone() },
        }),
        Manager::Ready if facts.pending_recover => {
            steps.push(Step { id: "recover::".into(), phase: Phase::Recover, kind: StepKind::Recover });
        }
        Manager::Ready => {
            let order = dependency_order(&desired.packages).unwrap_or_else(|_| desired.packages.keys().cloned().collect());
            let mut installs = Vec::new();
            let mut removals = Vec::new();
            for package in order {
                let entry = &desired.packages[&package];
                if let Some(conflict) = facts.conflicts.get(&package) {
                    let (reason, choices) = choices(conflict);
                    installs.push(Step {
                        id: format!("packages:{package}:answer"),
                        phase: Phase::Packages,
                        kind: StepKind::Blocked { package: package.clone(), reason, choices },
                    });
                    continue;
                }
                let installed = observed
                    .version(&package)
                    .or_else(|| (entry.acquire == Acquire::Ensure && facts.on_path.contains(&package)).then_some("on PATH"));
                let newer = facts.offer.newer.get(&package).map(String::as_str);
                let build = facts.offer.builds.get(&package);
                let proposed = match decide(entry, installed, newer, false) {
                    Some(Action::Update { to, .. }) => Some(Action::Update { to, build: build.cloned() }),
                    None if entry.role == Role::Ui && entry.want == Want::Present
                        && entry.acquire == Acquire::Install && matches!(entry.track, Track::Stable(_)) => {
                        observed.installed.get(&package).zip(build).and_then(|(current, build)| {
                            (newer == Some(current.version.as_str()) && current.build != *build).then(|| Action::Update {
                                to: current.version.clone(), build: Some(build.clone()),
                            })
                        })
                    }
                    other => other,
                };
                let action = match with_holds(&package, entry, installed, observed, proposed) {
                    Ok(action) => action,
                    Err(reason) => {
                        installs.push(Step {
                            id: format!("packages:{package}:held"),
                            phase: Phase::Packages,
                            kind: StepKind::Blocked { package: package.clone(), reason, choices: Vec::new() },
                        });
                        continue;
                    }
                };
                let Some(action) = action else { continue };
                if facts.starting.contains(&package) {
                    deferred.push(package.clone());
                    continue;
                }
                if let Some(row) = blocked_companion(&package, &action, facts) {
                    steps.push(Step {
                        id: format!("closure:{package}:{}", row.name),
                        phase: Phase::Closure,
                        kind: StepKind::Blocked {
                            package: package.clone(),
                            reason: format!("{} needs a one-time approval{}", row.name, row.reason.as_deref().map(|reason| format!(" ({reason})")).unwrap_or_default()),
                            choices: vec![format!("Approve {}", row.name)],
                        },
                    });
                    continue;
                }
                let phase = if entry.role == Role::Core { Phase::Core } else { Phase::Packages };
                let word = match &action {
                    Action::Install => "install",
                    Action::Ensure => "ensure",
                    Action::Update { .. } => "update",
                    Action::Pin { .. } => "pin",
                    Action::Uninstall => "uninstall",
                    Action::Hold { .. } => "hold",
                    Action::Unhold => "unhold",
                };
                let step = Step { id: format!("{}:{package}:{word}", phase_word(phase)), phase, kind: StepKind::Package { package: package.clone(), action } };
                if word == "uninstall" {
                    removals.push(step);
                } else {
                    installs.push(step);
                }
            }
            removals.reverse();
            steps.extend(installs);
            steps.extend(removals);
            steps.sort_by_key(|step| step.phase);
        }
    }
    let digest = digest(desired.revision, observed.revision, &steps);
    Plan { digest, desired_revision: desired.revision, observed_revision: observed.revision, steps, deferred }
}

fn phase_word(phase: Phase) -> &'static str {
    match phase {
        Phase::Manager => "manager",
        Phase::Recover => "recover",
        Phase::Core => "core",
        Phase::Closure => "closure",
        Phase::Packages => "packages",
    }
}

fn digest(desired_revision: u64, observed_revision: u64, steps: &[Step]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(desired_revision.to_be_bytes());
    hasher.update(observed_revision.to_be_bytes());
    hasher.update(serde_json::to_vec(steps).unwrap_or_default());
    let bytes = hasher.finalize();
    let mut text = String::with_capacity(71);
    text.push_str("sha256:");
    for byte in bytes {
        text.push_str(&format!("{byte:02x}"));
    }
    text
}

