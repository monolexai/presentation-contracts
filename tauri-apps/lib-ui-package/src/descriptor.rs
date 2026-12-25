use crate::validation::{local_id, package_name, publisher_id};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const PACKAGE_SCHEMA: &str = "monolex.ui-package.v1";
pub const EXTENSION_PROTOCOL: &str = "monolex.ui-extension.v1";
pub const DESCRIPTOR_PATH: &str = "ui/manifest.json";
pub const MAX_DESCRIPTOR_BYTES: usize = 64 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Capability { CanonicalNavigation, Surface, PassivePreview }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ResourceKind { Executable }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Resource {
    pub key: String,
    pub kind: ResourceKind,
    pub command: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ContributionKind { Surface }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Contribution {
    pub id: String,
    pub kind: ContributionKind,
    pub label: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ownership {
    pub package: String,
    pub publisher: String,
}
impl Ownership {
    pub fn validate(&self) -> Result<(), String> {
        if !package_name(&self.package) || !publisher_id(&self.publisher) {
            return Err("ui_ownership_invalid".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiPackage {
    pub schema: String,
    pub package: String,
    pub publisher: String,
    pub protocol: String,
    pub executable: String,
    pub resources: Vec<Resource>,
    pub capabilities: Vec<Capability>,
    pub contributions: Vec<Contribution>,
}
impl UiPackage {
    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_DESCRIPTOR_BYTES { return Err("ui_descriptor_limit".into()); }
        let value: Self = serde_json::from_slice(bytes).map_err(|e| format!("ui_descriptor_invalid: {e}"))?;
        value.validate()?;
        Ok(value)
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.schema != PACKAGE_SCHEMA || self.protocol != EXTENSION_PROTOCOL
            || !package_name(&self.package) || !publisher_id(&self.publisher)
            || self.resources.len() != 1 || self.contributions.is_empty()
            || !valid_capabilities(&self.capabilities)
            || !self.capabilities.contains(&Capability::Surface)
        { return Err("ui_package_invalid".into()); }
        let resource = &self.resources[0];
        if !local_id(&resource.key) || resource.key != self.executable
            || resource.kind != ResourceKind::Executable || resource.command != "primary"
        { return Err("ui_executable_resource_invalid".into()); }
        let mut ids = BTreeSet::new();
        for contribution in &self.contributions {
            if !local_id(&contribution.id) || !ids.insert(&contribution.id) {
                return Err("ui_contribution_invalid_or_duplicate".into());
            }
        }
        if serde_json::to_vec(self).map_err(|e| e.to_string())?.len() > MAX_DESCRIPTOR_BYTES {
            return Err("ui_descriptor_limit".into());
        }
        Ok(())
    }

    pub fn validate_ownership(&self, ownership: &Ownership) -> Result<(), String> {
        self.validate()?;
        ownership.validate()?;
        if self.package != ownership.package || self.publisher != ownership.publisher {
            return Err("ui_package_ownership_mismatch".into());
        }
        Ok(())
    }
}

pub fn valid_capabilities(values: &[Capability]) -> bool {
    !values.is_empty() && values.len() <= 3 && values.iter().collect::<BTreeSet<_>>().len() == values.len()
}
