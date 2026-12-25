use crate::desired::{Acquire, Desired, Entry, Origin, Role, Track, Want, SCHEMA};
use std::collections::BTreeMap;

pub const FIRST_PARTY: &str = "@openclis";

struct Seed {
    name: &'static str,
    role: Role,
    acquire: Acquire,
    ui: bool,
    entitlement: Option<&'static str>,
    uses: &'static [&'static str],
}

const fn core(name: &'static str) -> Seed {
    Seed { name, role: Role::Core, acquire: Acquire::Install, ui: false, entitlement: None, uses: &[] }
}
const fn tool(name: &'static str) -> Seed {
    Seed { name, role: Role::Tool, acquire: Acquire::Install, ui: false, entitlement: None, uses: &[] }
}

const DEFAULTS: &[Seed] = &[
    core("openclis"),
    core("monolex-pty-daemon"),
    core("monolex-niia-watcher"),
    #[cfg(target_os = "macos")]
    core("monolex-control-center"),
    core("monochat"),
    tool("niia"),
    tool("monomento"),
    tool("monoflow"),
    tool("monosystem"),
    tool("monoprompt"),
    tool("monoharness"),
    Seed { name: "gh", role: Role::Tool, acquire: Acquire::Ensure, ui: false, entitlement: None, uses: &[] },
    Seed { name: "design-monolex", role: Role::Design, acquire: Acquire::Install, ui: false, entitlement: None, uses: &[] },
    Seed { name: "work-wiki", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &[] },
    Seed { name: "monoharness-ui", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &[] },
    Seed { name: "monoskills", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &[] },
    Seed { name: "monogit", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &["work-wiki"] },
    Seed { name: "monogram", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &[] },
    Seed { name: "monosurf", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: Some("web"), uses: &[] },
    Seed { name: "monopress", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: Some("wordpress"), uses: &[] },
    Seed { name: "connectorjson", role: Role::Ui, acquire: Acquire::Install, ui: true, entitlement: None, uses: &[] },
];

fn entry(default: &Seed) -> Entry {
    Entry {
        want: Want::Present,
        role: default.role,
        track: Track::stable(),
        enabled: true,
        publisher: (default.ui || default.role == Role::Design).then(|| FIRST_PARTY.to_owned()),
        entitlement: default.entitlement.map(str::to_owned),
        uses: default.uses.iter().map(|name| (*name).to_owned()).collect(),
        acquire: default.acquire,
        origin: Origin::Default,
        dropped_default: false,
    }
}

pub fn shipped() -> BTreeMap<String, Entry> {
    DEFAULTS.iter().map(|default| (default.name.to_owned(), entry(default))).collect()
}

pub fn merge(existing: Option<Desired>, app_version: &str) -> Desired {
    let shipped = shipped();
    let Some(mut desired) = existing else {
        return Desired { schema: SCHEMA.to_owned(), revision: 1, defaults: app_version.to_owned(), packages: shipped, settings: BTreeMap::new() };
    };
    let before = desired.packages.clone();
    for (name, default) in &shipped {
        match desired.packages.get_mut(name) {
            Some(entry) if entry.origin == Origin::User => {
                entry.role = default.role;
                entry.publisher = default.publisher.clone();
                entry.entitlement = default.entitlement.clone();
                entry.uses = default.uses.clone();
                entry.acquire = default.acquire;
            }
            _ => {
                desired.packages.insert(name.clone(), default.clone());
            }
        }
    }
    for (name, entry) in desired.packages.iter_mut() {
        if entry.origin == Origin::Default && !shipped.contains_key(name) {
            entry.dropped_default = true;
        }
    }
    if desired.packages != before {
        desired.revision += 1;
    }
    desired.defaults = app_version.to_owned();
    desired
}

