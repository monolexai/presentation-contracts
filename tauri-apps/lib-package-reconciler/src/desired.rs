use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::path::Path;

pub const SCHEMA: &str = "monolex.packages-desired.v1";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Want {
    Present,
    Absent,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Core,
    Tool,
    Design,
    Ui,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Track {
    Stable(StableWord),
    Pin { pin: String },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StableWord {
    Stable,
}

impl Track {
    pub fn stable() -> Self {
        Track::Stable(StableWord::Stable)
    }
    pub fn pinned(&self) -> Option<&str> {
        match self {
            Track::Pin { pin } => Some(pin),
            Track::Stable(_) => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Origin {
    Default,
    User,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Acquire {
    #[default]
    Install,
    Ensure,
}

fn yes() -> bool {
    true
}

fn is_install(acquire: &Acquire) -> bool {
    *acquire == Acquire::Install
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub want: Want,
    pub role: Role,
    pub track: Track,
    #[serde(default = "yes")]
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub publisher: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub entitlement: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub uses: Vec<String>,
    #[serde(default, skip_serializing_if = "is_install")]
    pub acquire: Acquire,
    pub origin: Origin,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub dropped_default: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Desired {
    pub schema: String,
    pub revision: u64,
    pub defaults: String,
    pub packages: BTreeMap<String, Entry>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub settings: BTreeMap<String, Map<String, Value>>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Edit {
    Want { package: String, want: Want },
    Track { package: String, track: Track },
    Enabled { package: String, enabled: bool },
    Settings { package: String, values: Map<String, Value> },
}

impl Edit {
    pub fn package(&self) -> &str {
        match self {
            Edit::Want { package, .. } | Edit::Track { package, .. } | Edit::Enabled { package, .. } | Edit::Settings { package, .. } => package,
        }
    }
}

pub fn valid_package(name: &str) -> bool {
    fn plain(part: &str, dot: bool) -> bool {
        !part.is_empty()
            && !part.starts_with(['-', '.'])
            && part.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || (dot && byte == b'.'))
    }
    if name.len() > 128 {
        return false;
    }
    match name.strip_prefix('@').map(|rest| rest.split_once('/')) {
        Some(Some((owner, package))) => plain(owner, true) && plain(package, true),
        Some(None) => false,
        None => plain(name, false),
    }
}

pub fn apply_edit(desired: &mut Desired, edit: Edit) -> Result<bool, String> {
    let package = edit.package().to_owned();
    if !valid_package(&package) {
        return Err(format!("not a package name: {package}"));
    }
    if !desired.packages.contains_key(&package) {
        let want = match &edit {
            Edit::Want { want: Want::Present, .. } => Want::Absent,
            _ => Want::Present,
        };
        desired.packages.insert(
            package.clone(),
            Entry {
                want,
                role: Role::Tool,
                track: Track::stable(),
                enabled: true,
                publisher: None,
                entitlement: None,
                uses: Vec::new(),
                acquire: Acquire::Install,
                origin: Origin::User,
                dropped_default: false,
            },
        );
    }
    let before = desired.packages.get(&package).cloned();
    let settings_before = desired.settings.get(&package).cloned();
    let entry = desired.packages.get_mut(&package).ok_or("entry vanished")?;
    match edit {
        Edit::Want { want, .. } => entry.want = want,
        Edit::Track { track, .. } => {
            if let Track::Pin { pin } = &track {
                if pin.is_empty() || pin.len() > 64 || !pin.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'+')) {
                    return Err(format!("not a version: {pin}"));
                }
            }
            entry.track = track;
        }
        Edit::Enabled { enabled, .. } => entry.enabled = enabled,
        Edit::Settings { values, .. } => {
            desired.settings.insert(package.clone(), values);
        }
    }
    let entry = desired.packages.get_mut(&package).ok_or("entry vanished")?;
    let changed = before.as_ref() != Some(&*entry) || settings_before != desired.settings.get(&package).cloned();
    if changed {
        entry.origin = Origin::User;
        entry.dropped_default = false;
        desired.revision += 1;
    }
    Ok(changed)
}

pub fn decode(bytes: &[u8]) -> Result<Desired, String> {
    let desired: Desired = serde_json::from_slice(bytes).map_err(|error| format!("desired.json: {error}"))?;
    if desired.schema != SCHEMA {
        return Err(format!("desired.json: schema {} is not {SCHEMA}", desired.schema));
    }
    if let Some(name) = desired.packages.keys().find(|name| !valid_package(name)) {
        return Err(format!("desired.json: not a package name: {name}"));
    }
    Ok(desired)
}

#[derive(Debug)]
pub struct Loaded {
    pub desired: Option<Desired>,
    pub error: Option<String>,
}

pub fn load(path: &Path) -> Loaded {
    match crate::store::read(path) {
        Ok(None) => Loaded { desired: None, error: None },
        Ok(Some(bytes)) => match decode(&bytes) {
            Ok(desired) => Loaded { desired: Some(desired), error: None },
            Err(error) => {
                let fallback = crate::store::read(&crate::store::last_good(path)).ok().flatten().and_then(|bytes| decode(&bytes).ok());
                Loaded { desired: fallback, error: Some(format!("configuration unreadable · {error}")) }
            }
        },
        Err(error) => Loaded { desired: None, error: Some(format!("configuration unreadable · {error}")) },
    }
}

pub fn save(path: &Path, desired: &Desired) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(desired).map_err(|error| error.to_string())?;
    crate::store::write(path, &bytes, |written| decode(written).is_ok())
}

