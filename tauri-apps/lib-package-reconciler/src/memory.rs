use crate::desired::{Desired, Edit, Want};
use crate::observed::Observed;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Conflict {
    RemovedOutside,
    InstalledOutside { version: String },
    MovedPinned { pin: String, now: String },
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Memory {
    pub last_seen: BTreeMap<String, Option<String>>,
    pub conflicts: BTreeMap<String, Conflict>,
}

pub fn observe(memory: &Memory, desired: &Desired, observed: &Observed, ours: &BTreeSet<String>) -> Memory {
    let mut next = Memory { last_seen: BTreeMap::new(), conflicts: memory.conflicts.clone() };
    for (package, entry) in &desired.packages {
        let now = observed.version(package).map(str::to_owned);
        let before = memory.last_seen.get(package);
        if !ours.contains(package) {
            if let Some(before) = before {
                let found = match (entry.want, before, &now) {
                    (Want::Present, Some(_), None) => Some(Conflict::RemovedOutside),
                    (Want::Absent, None, Some(version)) => Some(Conflict::InstalledOutside { version: version.clone() }),
                    (Want::Present, Some(was), Some(version)) => match entry.track.pinned() {
                        Some(pin) if was == pin && version != pin => Some(Conflict::MovedPinned { pin: pin.to_owned(), now: version.clone() }),
                        _ => None,
                    },
                    _ => None,
                };
                if let Some(conflict) = found {
                    next.conflicts.insert(package.clone(), conflict);
                }
            }
        }
        let settled = match next.conflicts.get(package) {
            Some(Conflict::RemovedOutside) => now.is_some(),
            Some(Conflict::InstalledOutside { .. }) => now.is_none(),
            Some(Conflict::MovedPinned { pin, .. }) => now.as_deref() == Some(pin.as_str()) || entry.track.pinned() != Some(pin.as_str()),
            None => false,
        };
        if settled {
            next.conflicts.remove(package);
        }
        next.last_seen.insert(package.clone(), now);
    }
    next.conflicts.retain(|package, _| desired.packages.contains_key(package));
    next
}

pub fn on_edit(memory: &mut Memory, edit: &Edit) {
    let package = edit.package();
    let answered = match (edit, memory.conflicts.get(package)) {
        (Edit::Want { want: Want::Absent, .. }, Some(_)) => true,
        (Edit::Want { want: Want::Present, .. }, Some(Conflict::RemovedOutside | Conflict::InstalledOutside { .. })) => true,
        (Edit::Track { .. }, Some(Conflict::MovedPinned { .. })) => true,
        _ => false,
    };
    if answered {
        memory.conflicts.remove(package);
    }
}

pub fn keep_declaration(memory: &mut Memory, package: &str) -> bool {
    memory.conflicts.remove(package).is_some()
}

