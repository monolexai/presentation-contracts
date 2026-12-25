use crate::{descriptor::*, validation::*, UiPackage};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeSet, path::PathBuf};

pub const FACET_SCHEMA: &str = "openclis.ui-facet.v1";
pub const ACTIVATION_SCHEMA: &str = "openclis.ui-activation.v1";
pub const RETENTION_SCHEMA: &str = "openclis.ui-retention.v1";
pub const RESERVATION_SCHEMA: &str = "openclis.ui-reservation.v1";
pub const CATALOG_SCHEMA: &str = "openclis.ui-catalog.v1";
pub const CANDIDATES_SCHEMA: &str = "openclis.ui-candidates.v1";
pub const RESOURCE_SCHEMA: &str = "openclis.ui-resource.v1";
pub const RESERVATION_OBSERVATION_SCHEMA: &str = "openclis.ui-reservation-observation.v1";
pub const RETENTION_OBSERVATION_SCHEMA: &str = "openclis.ui-retention-observation.v1";
pub const MANAGER_CAPABILITY: &str = "openclis.ui-packages.v1";

pub fn sha256(value: &str) -> bool { hex(value, 64) }
pub fn reservation_id(value: &str) -> bool { hex(value, 32) }
fn hex(value: &str, len: usize) -> bool {
    value.len() == len && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiFacet {
    pub schema: String,
    pub descriptor: String,
    pub descriptor_sha256: String,
    pub ownership: Ownership,
}
impl UiFacet {
    pub fn validate(&self, package: &str) -> Result<(), String> {
        self.ownership.validate()?;
        if self.schema != FACET_SCHEMA || self.descriptor != DESCRIPTOR_PATH
            || !sha256(&self.descriptor_sha256) || self.ownership.package != package
        { return Err("ui_facet_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiActivation {
    pub schema: String,
    pub store_scope: String,
    pub package: String,
    pub version: String,
    pub build: String,
    pub generation: u64,
    pub manifest_sha256: String,
    pub descriptor_sha256: String,
    pub executable: PathBuf,
    pub executable_sha256: String,
    pub ownership: Ownership,
}
impl UiActivation {
    pub fn validate(&self) -> Result<(), String> {
        self.ownership.validate()?;
        if self.schema != ACTIVATION_SCHEMA || self.ownership.package != self.package
            || !package_name(&self.package) || self.generation == 0
            || !bounded_nonempty(&self.version, 256) || !bounded_nonempty(&self.build, 256)
            || !sha256(&self.store_scope) || !sha256(&self.manifest_sha256)
            || !sha256(&self.descriptor_sha256) || !sha256(&self.executable_sha256)
            || !self.executable.is_absolute()
            || self.executable.to_str().is_none_or(|s| !bounded_nonempty(s, 8192))
            || self.executable.components().any(|c| matches!(c, std::path::Component::ParentDir))
        { return Err("ui_activation_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectedPackage { pub activation: UiActivation, pub descriptor: UiPackage }
impl SelectedPackage {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        self.descriptor.validate_ownership(&self.activation.ownership)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue { pub package: String, pub reason: String }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub schema: String,
    pub store_scope: Option<String>,
    pub state_revision: Option<u64>,
    pub complete: bool,
    pub packages: Vec<SelectedPackage>,
    pub issues: Vec<Issue>,
}
impl Catalog {
    pub fn validate(&self) -> Result<(), String> {
        if self.schema != CATALOG_SCHEMA || self.packages.len() > 128 || !valid_issues(self.complete, &self.issues)
            || self.store_scope.is_some() != self.state_revision.is_some()
            || self.store_scope.as_ref().is_some_and(|scope| !sha256(scope))
            || (self.store_scope.is_none() && (!self.packages.is_empty() || !self.issues.is_empty()))
        { return Err("ui_catalog_invalid".into()); }
        let mut names = BTreeSet::new();
        for package in &self.packages {
            package.validate()?;
            if !names.insert(&package.activation.package)
                || self.store_scope.as_deref() != Some(package.activation.store_scope.as_str())
            { return Err("ui_catalog_identity_invalid".into()); }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiCandidate {
    pub package: String,
    pub version: String,
    pub build: String,
    pub facet: UiFacet,
    pub descriptor: UiPackage,
    pub platforms: Vec<String>,
}
impl UiCandidate {
    pub fn validate(&self) -> Result<(), String> {
        self.facet.validate(&self.package)?;
        self.descriptor.validate_ownership(&self.facet.ownership)?;
        if !bounded_nonempty(&self.version, 256) || !bounded_nonempty(&self.build, 256)
            || self.platforms.is_empty() || self.platforms.len() > 16
            || self.platforms.iter().any(|platform| !local_id(platform))
            || self.platforms.iter().collect::<BTreeSet<_>>().len() != self.platforms.len()
        { return Err("ui_candidate_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiCandidates {
    pub schema: String,
    pub complete: bool,
    pub candidates: Vec<UiCandidate>,
    pub issues: Vec<Issue>,
}
pub type Candidate = UiCandidate;
pub type Candidates = UiCandidates;
impl UiCandidates {
    pub fn validate(&self) -> Result<(), String> {
        if self.schema != CANDIDATES_SCHEMA || self.candidates.len() > 128 || !valid_issues(self.complete, &self.issues) {
            return Err("ui_candidates_invalid".into());
        }
        let mut names = BTreeSet::new();
        for candidate in &self.candidates {
            candidate.validate()?;
            if !names.insert(&candidate.package) { return Err("ui_candidates_identity_conflict".into()); }
        }
        Ok(())
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw { schema: String, complete: bool, candidates: Vec<serde_json::Value>, issues: Vec<Issue> }
        if bytes.len() > 8 * 1024 * 1024 + 65536 { return Err("ui_candidates_limit".into()); }
        let raw: Raw = serde_json::from_slice(bytes).map_err(|e| e.to_string())?;
        if raw.schema != CANDIDATES_SCHEMA || raw.candidates.len() > 128 || !valid_issues(raw.complete, &raw.issues) {
            return Err("ui_candidates_invalid".into());
        }
        let mut value = Self { schema: raw.schema, complete: false, candidates: vec![], issues: raw.issues };
        for raw in raw.candidates {
            let package = raw.get("package").and_then(|v| v.as_str()).filter(|s| package_name(s)).unwrap_or("unknown-package").to_owned();
            match serde_json::from_value::<UiCandidate>(raw).ok().filter(|c| c.validate().is_ok()) {
                Some(candidate) => value.candidates.push(candidate),
                None => value.issues.push(Issue { package, reason: "ui_candidate_invalid".into() }),
            }
        }
        let mut counts = std::collections::BTreeMap::new();
        for candidate in &value.candidates { *counts.entry(candidate.package.clone()).or_insert(0_usize) += 1; }
        value.candidates.retain(|candidate| {
            if counts[&candidate.package] > 1 {
                value.issues.push(Issue { package: candidate.package.clone(), reason: "ui_candidate_identity_conflict".into() });
                false
            } else { true }
        });
        value.complete = value.issues.is_empty();
        value.validate()?;
        Ok(value)
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceObservation {
    pub schema: String,
    pub activation: UiActivation,
    pub key: String,
    pub kind: ResourceKind,
    pub sha256: String,
    pub bytes: u64,
    pub text: Option<String>,
    pub executable: Option<PathBuf>,
}
impl ResourceObservation {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        if self.schema != RESOURCE_SCHEMA || !local_id(&self.key) || !sha256(&self.sha256)
            || self.sha256 != self.activation.executable_sha256 || self.text.is_some()
            || self.executable.as_ref() != Some(&self.activation.executable)
        { return Err("ui_resource_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Consumer { pub pid: u32, pub start_identity: String }
impl Consumer {
    pub fn validate(&self) -> Result<(), String> {
        if self.pid == 0 || !bounded_nonempty(&self.start_identity, 1024) { return Err("ui_consumer_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProcessState { Live, Departed, Uncertain, Unbound }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReservationState { Reserved, Committed, Cancelled }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiRetention {
    pub schema: String,
    pub id: String,
    pub activation: UiActivation,
    pub consumer: Consumer,
    pub runner: Option<Consumer>,
    pub released: bool,
}
impl UiRetention {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        self.consumer.validate()?;
        if let Some(runner) = &self.runner { runner.validate()?; }
        if self.schema != RETENTION_SCHEMA || !reservation_id(&self.id) { return Err("ui_retention_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiReservation {
    pub schema: String,
    pub id: String,
    pub activation: UiActivation,
    pub consumer: Consumer,
    pub state: ReservationState,
}
impl UiReservation {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        self.consumer.validate()?;
        if self.schema != RESERVATION_SCHEMA || !reservation_id(&self.id) { return Err("ui_reservation_invalid".into()); }
        Ok(())
    }
    pub fn sha256(&self) -> Result<String, String> { self.validate()?; crate::digest(self) }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReserveRequest { pub expected: UiActivation, pub reservation_id: String }
impl ReserveRequest {
    pub fn validate(&self) -> Result<(), String> {
        self.expected.validate()?;
        if !reservation_id(&self.reservation_id) { return Err("ui_reservation_id_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReservationRequest { pub reservation_id: String, pub expected_sha256: String }
impl ReservationRequest {
    pub fn validate(&self) -> Result<(), String> {
        if !reservation_id(&self.reservation_id) || !sha256(&self.expected_sha256) { return Err("ui_reservation_expectation_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachRequest { pub retention_id: String, pub runner_pid: u32 }
impl AttachRequest {
    pub fn validate(&self) -> Result<(), String> {
        if !reservation_id(&self.retention_id) || self.runner_pid == 0 { return Err("ui_attach_request_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReservationObservation {
    pub schema: String,
    pub reservation: UiReservation,
    pub sha256: String,
    pub same_store: bool,
    pub consumer_state: ProcessState,
    pub retention: Option<UiRetention>,
}
impl ReservationObservation {
    pub fn validate(&self) -> Result<(), String> {
        self.reservation.validate()?;
        if self.schema != RESERVATION_OBSERVATION_SCHEMA || self.sha256 != self.reservation.sha256()?
            || !self.same_store || self.consumer_state == ProcessState::Unbound
        { return Err("ui_reservation_observation_invalid".into()); }
        match (self.reservation.state, &self.retention) {
            (ReservationState::Reserved | ReservationState::Cancelled, None) => Ok(()),
            (ReservationState::Committed, Some(retention)) => {
                retention.validate()?;
                if retention.id != self.reservation.id || retention.activation != self.reservation.activation || retention.consumer != self.reservation.consumer {
                    return Err("ui_reservation_retention_mismatch".into());
                }
                Ok(())
            }
            _ => Err("ui_reservation_retention_mismatch".into()),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetentionObservation {
    pub schema: String,
    pub retention: UiRetention,
    pub sha256: String,
    pub same_store: bool,
    pub consumer_state: ProcessState,
    pub runner_state: ProcessState,
}
impl RetentionObservation {
    pub fn validate(&self) -> Result<(), String> {
        self.retention.validate()?;
        if self.schema != RETENTION_OBSERVATION_SCHEMA || !sha256(&self.sha256) || !self.same_store
            || (self.retention.runner.is_none() != (self.runner_state == ProcessState::Unbound))
            || self.consumer_state == ProcessState::Unbound
        { return Err("ui_retention_observation_invalid".into()); }
        Ok(())
    }
}

fn bounded_nonempty(value: &str, max: usize) -> bool { !value.trim().is_empty() && display_text(value, max, false) }
fn valid_issues(complete: bool, issues: &[Issue]) -> bool {
    issues.len() <= 257 && complete == issues.is_empty()
        && issues.iter().all(|issue| package_name(&issue.package) && bounded_nonempty(&issue.reason, 1024))
}
