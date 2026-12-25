use serde::Deserialize;
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Installed {
    pub version: String,
    pub build: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Observed {
    pub revision: u64,
    pub installed: BTreeMap<String, Installed>,
    pub capabilities: Vec<String>,
    pub holds: BTreeMap<String, Hold>,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct Hold {
    pub holder: String,
    pub version: String,
}

pub const INSTALL_VERSION_CAPABILITY: &str = "openclis.install-version.v1";
pub const HOLDS_CAPABILITY: &str = "openclis.holds.v1";

impl Observed {
    pub fn version(&self, package: &str) -> Option<&str> {
        self.installed.get(package).map(|installed| installed.version.as_str())
    }

    pub fn can(&self, capability: &str) -> bool {
        self.capabilities.iter().any(|offered| offered == capability)
    }
}

#[derive(Deserialize)]
struct ListJson {
    schema: String,
    revision: u64,
    #[serde(default)]
    capabilities: Vec<String>,
    installed: BTreeMap<String, InstalledJson>,
    #[serde(default)]
    holds: BTreeMap<String, Hold>,
}

#[derive(Deserialize)]
struct InstalledJson {
    version: String,
    build: String,
}

pub fn decode_list(bytes: &[u8]) -> Result<Observed, String> {
    let list: ListJson = serde_json::from_slice(bytes).map_err(|error| format!("openclis list --json: {error}"))?;
    if !list.schema.starts_with("openclis.state.") {
        return Err(format!("openclis list --json: unknown schema {}", list.schema));
    }
    Ok(Observed {
        revision: list.revision,
        installed: list
            .installed
            .into_iter()
            .map(|(name, row)| (name, Installed { version: row.version, build: row.build }))
            .collect(),
        capabilities: list.capabilities,
        holds: list.holds,
    })
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct Companion {
    pub parent: String,
    pub name: String,
    pub minimum_version: String,
    #[serde(default)]
    pub current_version: Option<String>,
    pub state: String,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Offer {
    pub newer: BTreeMap<String, String>,
    pub builds: BTreeMap<String, String>,
    pub companions: Vec<Companion>,
    pub skipped_keychain: Vec<String>,
    pub unavailable: Vec<String>,
}

#[derive(Deserialize)]
struct UpdatePlanJson {
    schema: String,
    #[serde(default)]
    updates: Vec<UpdateItemJson>,
    #[serde(default)]
    companion_requirements: Vec<Companion>,
    #[serde(default)]
    skipped_keychain: Vec<String>,
    #[serde(default)]
    unavailable: Vec<String>,
}

#[derive(Deserialize)]
struct UpdateItemJson {
    name: String,
    latest_version: String,
    latest_build: Option<String>,
}

pub fn decode_update_plan(bytes: &[u8]) -> Result<Offer, String> {
    let plan: UpdatePlanJson = serde_json::from_slice(bytes).map_err(|error| format!("openclis update --dry-run --json: {error}"))?;
    if plan.schema != "openclis.update-plan.v2" {
        return Err(format!("openclis update --dry-run --json: unknown schema {}", plan.schema));
    }
    Ok(Offer {
        builds: plan.updates.iter().filter_map(|item| {
            item.latest_build.as_ref().map(|build| (item.name.clone(), build.clone()))
        }).collect(),
        newer: plan.updates.into_iter().map(|item| (item.name, item.latest_version)).collect(),
        companions: plan.companion_requirements,
        skipped_keychain: plan.skipped_keychain,
        unavailable: plan.unavailable,
    })
}

#[derive(Deserialize)]
struct InstallPlanJson {
    schema: String,
    package: String,
    members: Vec<InstallPlanMember>,
}

#[derive(Deserialize)]
struct InstallPlanMember {
    package: String,
    required: bool,
    #[serde(default)]
    parents: Vec<String>,
    state: String,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    minimum_version: Option<String>,
    #[serde(default)]
    current_version: Option<String>,
    #[serde(default)]
    approved: bool,
}

pub fn decode_install_plan(bytes: &[u8]) -> Result<(String, Vec<Companion>), String> {
    let plan: InstallPlanJson = serde_json::from_slice(bytes).map_err(|error| format!("openclis install --plan --json: {error}"))?;
    if plan.schema != "openclis.install-plan.v1" {
        return Err(format!("openclis install --plan --json: unknown schema {}", plan.schema));
    }
    let blocked = plan
        .members
        .into_iter()
        .filter(|member| member.required && !member.approved && member.state == "needs_approval")
        .map(|member| Companion {
            parent: member.parents.first().cloned().unwrap_or_else(|| plan.package.clone()),
            name: member.package,
            minimum_version: member.minimum_version.unwrap_or_default(),
            current_version: member.current_version,
            state: "blocked".to_owned(),
            reason: Some(member.reason.unwrap_or(member.state)),
        })
        .collect();
    Ok((plan.package, blocked))
}

#[derive(Deserialize)]
struct RecoveryJson {
    schema: String,
    #[serde(default)]
    pending: Vec<String>,
}

pub fn decode_recovery(bytes: &[u8]) -> Result<Vec<String>, String> {
    let recovery: RecoveryJson = serde_json::from_slice(bytes).map_err(|error| format!("openclis recover --json: {error}"))?;
    if recovery.schema != "openclis.recovery.v1" {
        return Err(format!("openclis recover --json: unknown schema {}", recovery.schema));
    }
    Ok(recovery.pending)
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct HistoryEntry {
    pub generation: u64,
    pub version: String,
    pub build: String,
    #[serde(default)]
    pub current: bool,
    #[serde(default)]
    pub payload_status: String,
}

#[derive(Deserialize)]
struct HistoryJson {
    schema: String,
    entries: Vec<HistoryEntry>,
}

pub fn decode_history(bytes: &[u8]) -> Result<Vec<HistoryEntry>, String> {
    let history: HistoryJson = serde_json::from_slice(bytes).map_err(|error| format!("openclis history --json: {error}"))?;
    if history.schema != "openclis.history.v1" {
        return Err(format!("openclis history --json: unknown schema {}", history.schema));
    }
    Ok(history.entries)
}

pub fn pin_generation(history: &[HistoryEntry], version: &str) -> Option<u64> {
    history
        .iter()
        .filter(|entry| entry.version == version && entry.payload_status == "verified")
        .map(|entry| entry.generation)
        .max()
}

