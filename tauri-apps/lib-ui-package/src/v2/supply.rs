use super::descriptor::{relative_path, UiPackageV2};
use crate::descriptor::{Ownership, DESCRIPTOR_PATH};
use crate::supply::{sha256, Issue, UiActivation};
use crate::validation::{display_text, local_id, package_name, truncate_utf8};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Component, PathBuf};

pub const FACET_SCHEMA_V2: &str = "openclis.ui-facet.v2";
pub const BUNDLE_DIGEST_SCHEMA: &str = "openclis.ui-bundle-digest.v1";
pub const SELECTION_SCHEMA_V2: &str = "openclis.ui-selection.v2";
pub const CATALOG_SCHEMA_V2: &str = "openclis.ui-catalog.v2";
pub const CANDIDATES_SCHEMA_V2: &str = "openclis.ui-candidates.v2";
pub const RESOURCE_SCHEMA_V2: &str = "openclis.ui-resource.v2";
pub const ERROR_SCHEMA: &str = "openclis.ui-error.v1";
pub const CAPABILITIES_HEADER: &str = "X-OpenCLIs-Capabilities";
pub const MAX_ERROR_MESSAGE_BYTES: usize = 4096;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleSummary {
    pub sha256: String,
    pub files: u64,
    pub bytes: u64,
}
impl BundleSummary {
    pub fn validate(&self) -> Result<(), String> {
        if !sha256(&self.sha256) || self.files == 0 || self.bytes == 0
        { return Err("ui_v2_bundle_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleFile {
    pub path: String,
    pub bytes: u64,
    pub sha256: String,
}

pub fn bundle_digest(files: &[BundleFile]) -> String {
    let mut sorted: Vec<&BundleFile> = files.iter().collect();
    sorted.sort_by(|a, b| a.path.as_bytes().cmp(b.path.as_bytes()));
    let mut hasher = Sha256::new();
    for file in sorted {
        hasher.update(format!("{}\t{}\t{}\n", file.path, file.bytes, file.sha256).as_bytes());
    }
    format!("{:x}", hasher.finalize())
}

pub fn summarize(files: &[BundleFile]) -> Result<BundleSummary, String> {
    let mut paths = BTreeSet::new();
    let mut bytes = 0_u64;
    for file in files {
        if !relative_path(&file.path) || !sha256(&file.sha256) || !paths.insert(file.path.as_str()) {
            return Err("ui_v2_bundle_file_invalid".into());
        }
        bytes = bytes.checked_add(file.bytes).ok_or("ui_v2_bundle_limit")?;
    }
    let summary = BundleSummary { sha256: bundle_digest(files), files: files.len() as u64, bytes };
    summary.validate()?;
    Ok(summary)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiFacetV2 {
    pub schema: String,
    pub descriptor: String,
    pub descriptor_sha256: String,
    pub ownership: Ownership,
    pub bundle: BundleSummary,
}
impl UiFacetV2 {
    pub fn validate(&self, package: &str) -> Result<(), String> {
        self.ownership.validate()?;
        self.bundle.validate()?;
        if self.schema != FACET_SCHEMA_V2 || self.descriptor != DESCRIPTOR_PATH
            || !sha256(&self.descriptor_sha256) || self.ownership.package != package
        { return Err("ui_v2_facet_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Binding {
    pub manifest_sha256: String,
    pub descriptor_sha256: String,
    pub executable_sha256: String,
    pub bundle_sha256: String,
}
impl Binding {
    pub fn new(activation: &UiActivation, bundle: &BundleSummary) -> Self {
        Self {
            manifest_sha256: activation.manifest_sha256.clone(),
            descriptor_sha256: activation.descriptor_sha256.clone(),
            executable_sha256: activation.executable_sha256.clone(),
            bundle_sha256: bundle.sha256.clone(),
        }
    }

    pub fn validate_for(&self, activation: &UiActivation) -> Result<(), String> {
        if self.manifest_sha256 != activation.manifest_sha256 || self.descriptor_sha256 != activation.descriptor_sha256
            || self.executable_sha256 != activation.executable_sha256 || !sha256(&self.bundle_sha256)
        { return Err("ui_v2_binding_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionV2 {
    pub schema: String,
    pub activation: UiActivation,
    pub descriptor: UiPackageV2,
    pub bundle: BundleSummary,
    pub binding: Binding,
}
impl SelectionV2 {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        self.descriptor.validate_ownership(&self.activation.ownership)?;
        self.bundle.validate()?;
        self.binding.validate_for(&self.activation)?;
        if self.schema != SELECTION_SCHEMA_V2 || self.binding.bundle_sha256 != self.bundle.sha256
            || self.descriptor.package != self.activation.package
        { return Err("ui_v2_selection_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogV2 {
    pub schema: String,
    pub store_scope: Option<String>,
    pub state_revision: Option<u64>,
    pub complete: bool,
    pub packages: Vec<SelectionV2>,
    pub issues: Vec<Issue>,
}
impl CatalogV2 {
    pub fn validate(&self) -> Result<(), String> {
        if !valid_issues(self.complete, &self.issues)
            || self.store_scope.is_some() != self.state_revision.is_some()
            || self.store_scope.as_ref().is_some_and(|scope| !sha256(scope))
            || (self.store_scope.is_none() && (!self.packages.is_empty() || !self.issues.is_empty()))
        { return Err("ui_v2_catalog_invalid".into()); }
        let mut names = BTreeSet::new();
        for package in &self.packages {
            package.validate()?;
            if !names.insert(&package.activation.package)
                || self.store_scope.as_deref() != Some(package.activation.store_scope.as_str())
            { return Err("ui_v2_catalog_identity_invalid".into()); }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CandidateV2 {
    pub package: String,
    pub version: String,
    pub build: String,
    pub facet: UiFacetV2,
    pub descriptor: UiPackageV2,
    pub platforms: Vec<String>,
}
impl CandidateV2 {
    pub fn validate(&self) -> Result<(), String> {
        self.facet.validate(&self.package)?;
        self.descriptor.validate_ownership(&self.facet.ownership)?;
        if !shown(&self.version) || !shown(&self.build)
            || self.platforms.is_empty()
            || self.platforms.iter().any(|platform| !local_id(platform))
            || self.platforms.iter().collect::<BTreeSet<_>>().len() != self.platforms.len()
        { return Err("ui_v2_candidate_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CandidatesV2 {
    pub schema: String,
    pub complete: bool,
    pub candidates: Vec<CandidateV2>,
    pub issues: Vec<Issue>,
}
impl CandidatesV2 {
    pub fn validate(&self) -> Result<(), String> {
        if !valid_issues(self.complete, &self.issues)
        { return Err("ui_v2_candidates_invalid".into()); }
        let mut names = BTreeSet::new();
        for candidate in &self.candidates {
            candidate.validate()?;
            if !names.insert(&candidate.package) { return Err("ui_v2_candidates_identity_conflict".into()); }
        }
        Ok(())
    }

    pub fn from_registry(bytes: &[u8]) -> Result<Self, String> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw { complete: bool, candidates: Vec<serde_json::Value>, issues: Vec<Issue> }
        let raw: Raw = serde_json::from_slice(bytes).map_err(|e| format!("ui_v2_candidates_invalid: {e}"))?;
        if !valid_issues(raw.complete, &raw.issues) {
            return Err("ui_v2_candidates_invalid".into());
        }
        let mut value = Self { schema: CANDIDATES_SCHEMA_V2.into(), complete: false, candidates: vec![], issues: raw.issues };
        for candidate in raw.candidates {
            let schema = candidate.get("facet").and_then(|facet| facet.get("schema")).and_then(|schema| schema.as_str());
            if schema != Some(FACET_SCHEMA_V2) { continue; }
            let package = candidate.get("package").and_then(|name| name.as_str()).filter(|name| package_name(name))
                .unwrap_or("unknown-package").to_owned();
            match serde_json::from_value::<CandidateV2>(candidate).ok().filter(|candidate| candidate.validate().is_ok()) {
                Some(candidate) => value.candidates.push(candidate),
                None => value.issues.push(Issue { package, reason: "ui_candidate_invalid".into() }),
            }
        }
        let mut counts = BTreeMap::new();
        for candidate in &value.candidates { *counts.entry(candidate.package.clone()).or_insert(0_usize) += 1; }
        let mut withdrawn = Vec::new();
        value.candidates.retain(|candidate| {
            let unique = counts[&candidate.package] == 1;
            if !unique { withdrawn.push(candidate.package.clone()); }
            unique
        });
        value.issues.extend(withdrawn.into_iter().map(|package| Issue { package, reason: "ui_candidate_identity_conflict".into() }));
        value.complete = value.issues.is_empty();
        value.validate()?;
        Ok(value)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ResourceKindV2 { Executable, WebBundle, SettingsSchema }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceObservationV2 {
    pub schema: String,
    pub activation: UiActivation,
    pub binding: Binding,
    pub key: String,
    pub kind: ResourceKindV2,
    pub path: PathBuf,
    pub sha256: String,
    pub bytes: u64,
    pub files: Vec<BundleFile>,
    pub text: Option<String>,
}
impl ResourceObservationV2 {
    pub fn validate(&self) -> Result<(), String> {
        self.activation.validate()?;
        self.binding.validate_for(&self.activation)?;
        if !local_id(&self.key) || !sha256(&self.sha256)
            || !self.path.is_absolute() || self.path.components().any(|part| matches!(part, Component::ParentDir))
        { return Err("ui_v2_resource_invalid".into()); }
        let valid = match self.kind {
            ResourceKindV2::Executable => self.path == self.activation.executable
                && self.sha256 == self.activation.executable_sha256 && self.files.is_empty() && self.text.is_none(),
            ResourceKindV2::WebBundle => self.text.is_none()
                && summarize(&self.files).is_ok_and(|summary| summary.sha256 == self.sha256 && summary.bytes == self.bytes),
            ResourceKindV2::SettingsSchema => self.files.is_empty() && self.text.as_ref().is_some_and(|text| {
                text.len() as u64 == self.bytes
                    && format!("{:x}", Sha256::digest(text.as_bytes())) == self.sha256
                    && serde_json::from_str::<serde_json::Value>(text).is_ok_and(|value| value.is_object())
            }),
        };
        if !valid { return Err("ui_v2_resource_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorClass { Busy, Stale, FloorMissing, Other }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagerError {
    pub schema: String,
    pub class: ErrorClass,
    pub code: String,
    pub message: String,
}
impl ManagerError {
    pub fn new(class: ErrorClass, code: &str, message: &str) -> Self {
        let clean: String = message.chars().map(|ch| {
            if (ch.is_control() && ch != '\n') || matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}') { ' ' } else { ch }
        }).collect();
        let code = if error_code(code) { code } else { "manager_error" };
        Self { schema: ERROR_SCHEMA.into(), class, code: code.into(), message: truncate_utf8(&clean, MAX_ERROR_MESSAGE_BYTES).into() }
    }

    pub fn validate(&self) -> Result<(), String> {
        if !error_code(&self.code) || self.message.trim().is_empty()
            || !display_text(&self.message, usize::MAX, true)
        { return Err("ui_v2_error_invalid".into()); }
        Ok(())
    }
}

pub fn error_code(value: &str) -> bool {
    value.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
        && value.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_')
}

fn shown(value: &str) -> bool { !value.trim().is_empty() }
fn valid_issues(complete: bool, issues: &[Issue]) -> bool {
    complete == issues.is_empty()
        && issues.iter().all(|issue| package_name(&issue.package) && shown(&issue.reason))
}

