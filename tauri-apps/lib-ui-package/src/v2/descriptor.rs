use super::host_api::{catalog_entry, verb_entry, HOST_API_MAJOR, HOST_API_MINOR};
use crate::descriptor::{Ownership, MAX_DESCRIPTOR_BYTES};
use crate::validation::{local_id, package_name, publisher_id, MAX_IDENTIFIER_BYTES};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const PACKAGE_SCHEMA_V2: &str = "monolex.ui-package.v2";
pub const MANAGER_CAPABILITY_V2: &str = "openclis.ui-packages.v2";
pub const MANAGER_SKILLS_SLOT_CAPABILITY: &str = "openclis.ui-skills-slot.v1";
pub const MANAGER_DIALOG_CAPABILITY: &str = "openclis.ui-dialogs.v1";
pub const PRIMARY_COMMAND: &str = "primary";
pub const MAX_CONTRIBUTIONS: usize = 32;
pub const MAX_SUBTABS: usize = 16;
pub const MAX_ENVIRONMENT_KEYS: usize = 64;
pub const MAX_USES: usize = 16;
pub const MAX_USE_METHODS: usize = 256;
pub const MAX_ICON_BYTES: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionRequirement {
    pub major: u64,
    pub min_minor: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostApiRequirement {
    pub major: u64,
    pub min_minor: u64,
    pub requires: Vec<String>,
    pub optional: Vec<String>,
}
impl HostApiRequirement {
    pub fn known_to_sdk(&self) -> bool {
        self.major == HOST_API_MAJOR && self.min_minor <= HOST_API_MINOR
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.major == 0 {
            return Err("ui_v2_host_api_invalid".into());
        }
        let known = self.known_to_sdk();
        let mut entries = BTreeSet::new();
        let declared = self.requires.iter().map(|entry| (entry, true))
            .chain(self.optional.iter().map(|entry| (entry, false)));
        for (entry, required) in declared {
            if !verb_entry(entry) || !entries.insert(entry.as_str()) {
                return Err("ui_v2_host_api_verb_invalid_or_duplicate".into());
            }
            if known && required && catalog_entry(entry).is_none() {
                return Err("ui_v2_host_api_verb_unknown".into());
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutableResource {
    pub key: String,
    pub command: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebBundleResource {
    pub key: String,
    pub root: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsSchemaResource {
    pub key: String,
    pub path: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ResourceV2 {
    Executable(ExecutableResource),
    WebBundle(WebBundleResource),
    SettingsSchema(SettingsSchemaResource),
}
impl ResourceV2 {
    pub fn key(&self) -> &str {
        match self {
            Self::Executable(resource) => &resource.key,
            Self::WebBundle(resource) => &resource.key,
            Self::SettingsSchema(resource) => &resource.key,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub request: Vec<String>,
}
impl Environment {
    pub fn validate(&self) -> Result<(), String> {
        let mut keys = BTreeSet::new();
        if !self.request.iter().all(|key| environment_key(key) && keys.insert(key.as_str()))
        { return Err("ui_v2_environment_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EntitlementScope { Surface, Engine }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entitlement {
    pub id: String,
    pub scope: EntitlementScope,
}
impl Entitlement {
    pub fn validate(&self) -> Result<(), String> {
        if !local_id(&self.id) { return Err("ui_v2_entitlement_invalid".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageUse {
    pub package: String,
    pub methods: Vec<String>,
    pub contributions: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subtab {
    pub id: String,
    pub label: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SidebarSlot {
    pub id: String,
    pub slot: String,
    pub label: String,
    pub icon: String,
    pub entry: String,
    #[serde(default)]
    pub subtabs: Vec<Subtab>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentViewer {
    pub id: String,
    pub viewer_type: String,
    pub family: String,
    pub label: String,
    pub icon: String,
    pub entry: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DialogSize { Sm, Md, Lg }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Dialog {
    pub id: String,
    pub label: String,
    pub entry: String,
    pub size: DialogSize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FileTarget { File, Folder }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAction {
    pub id: String,
    pub label: String,
    pub targets: Vec<FileTarget>,
    pub opens: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ContributionV2 {
    SidebarSlot(SidebarSlot),
    ContentViewer(ContentViewer),
    FileAction(FileAction),
    Dialog(Dialog),
}
impl ContributionV2 {
    pub fn id(&self) -> &str {
        match self {
            Self::SidebarSlot(slot) => &slot.id,
            Self::ContentViewer(viewer) => &viewer.id,
            Self::FileAction(action) => &action.id,
            Self::Dialog(dialog) => &dialog.id,
        }
    }

    pub fn label(&self) -> &str {
        match self {
            Self::SidebarSlot(slot) => &slot.label,
            Self::ContentViewer(viewer) => &viewer.label,
            Self::FileAction(action) => &action.label,
            Self::Dialog(dialog) => &dialog.label,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiPackageV2 {
    pub schema: String,
    pub package: String,
    pub publisher: String,
    pub engine_protocol: VersionRequirement,
    pub host_api: HostApiRequirement,
    pub executable: String,
    pub resources: Vec<ResourceV2>,
    pub environment: Environment,
    pub entitlement: Option<Entitlement>,
    pub uses: Vec<PackageUse>,
    pub contributions: Vec<ContributionV2>,
}
impl UiPackageV2 {
    pub fn decode(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > MAX_DESCRIPTOR_BYTES { return Err("ui_v2_descriptor_limit".into()); }
        let value: Self = serde_json::from_slice(bytes).map_err(|e| format!("ui_v2_descriptor_invalid: {e}"))?;
        value.validate()?;
        Ok(value)
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.schema != PACKAGE_SCHEMA_V2 || !package_name(&self.package) || !publisher_id(&self.publisher)
            || self.engine_protocol.major == 0 || !local_id(&self.executable)
            || self.contributions.is_empty()
        { return Err("ui_v2_package_invalid".into()); }
        self.host_api.validate()?;
        self.validate_resources()?;
        self.environment.validate()?;
        if let Some(entitlement) = &self.entitlement { entitlement.validate()?; }
        self.validate_uses()?;
        self.validate_contributions()?;
        if serde_json::to_vec(self).map_err(|e| e.to_string())?.len() > MAX_DESCRIPTOR_BYTES {
            return Err("ui_v2_descriptor_limit".into());
        }
        Ok(())
    }

    pub fn validate_ownership(&self, ownership: &Ownership) -> Result<(), String> {
        self.validate()?;
        ownership.validate()?;
        if self.package != ownership.package || self.publisher != ownership.publisher {
            return Err("ui_v2_package_ownership_mismatch".into());
        }
        Ok(())
    }

    pub fn launch_argument(&self) -> Option<&'static str> {
        super::engine::launch_argument(self.engine_protocol.major)
    }

    pub fn executable_resource(&self) -> Option<&ExecutableResource> {
        self.resources.iter().find_map(|resource| match resource {
            ResourceV2::Executable(executable) => Some(executable),
            _ => None,
        })
    }

    pub fn web_bundle(&self) -> Option<&WebBundleResource> {
        self.resources.iter().find_map(|resource| match resource {
            ResourceV2::WebBundle(bundle) => Some(bundle),
            _ => None,
        })
    }

    pub fn settings_schema(&self) -> Option<&SettingsSchemaResource> {
        self.resources.iter().find_map(|resource| match resource {
            ResourceV2::SettingsSchema(schema) => Some(schema),
            _ => None,
        })
    }

    pub fn contribution(&self, id: &str) -> Option<&ContributionV2> {
        self.contributions.iter().find(|contribution| contribution.id() == id)
    }

    fn validate_resources(&self) -> Result<(), String> {
        let mut keys = BTreeSet::new();
        let (mut executables, mut bundles, mut schemas) = (0_usize, 0_usize, 0_usize);
        for resource in &self.resources {
            if !local_id(resource.key()) || !keys.insert(resource.key()) {
                return Err("ui_v2_resource_invalid_or_duplicate".into());
            }
            match resource {
                ResourceV2::Executable(executable) => {
                    executables += 1;
                    if executable.command != PRIMARY_COMMAND || executable.key != self.executable {
                        return Err("ui_v2_executable_resource_invalid".into());
                    }
                }
                ResourceV2::WebBundle(bundle) => {
                    bundles += 1;
                    if !relative_path(&bundle.root) { return Err("ui_v2_resource_invalid_or_duplicate".into()); }
                }
                ResourceV2::SettingsSchema(schema) => {
                    schemas += 1;
                    if !relative_path(&schema.path) { return Err("ui_v2_resource_invalid_or_duplicate".into()); }
                }
            }
        }
        if executables != 1 { return Err("ui_v2_executable_resource_invalid".into()); }
        if bundles > 1 || schemas > 1 { return Err("ui_v2_resource_invalid_or_duplicate".into()); }
        Ok(())
    }

    fn validate_uses(&self) -> Result<(), String> {
        let mut packages = BTreeSet::new();
        for used in &self.uses {
            if !package_name(&used.package) || used.package == self.package || !packages.insert(used.package.as_str())
                || !unique_local_ids(&used.methods) || !unique_local_ids(&used.contributions)
            { return Err("ui_v2_uses_invalid".into()); }
        }
        Ok(())
    }

    fn validate_contributions(&self) -> Result<(), String> {
        let viewers: BTreeSet<&str> = self.contributions.iter().filter_map(|contribution| match contribution {
            ContributionV2::ContentViewer(viewer) => Some(viewer.id.as_str()),
            _ => None,
        }).collect();
        let bundled = self.web_bundle().is_some();
        let mut ids = BTreeSet::new();
        let mut slots = BTreeSet::new();
        for contribution in &self.contributions {
            if !local_id(contribution.id()) || !ids.insert(contribution.id()) {
                return Err("ui_v2_contribution_invalid_or_duplicate".into());
            }
            match contribution {
                ContributionV2::SidebarSlot(slot) => {
                    if !relative_path(&slot.slot) || !slots.insert(slot.slot.as_str())
                        || !icon_name(&slot.icon) || !relative_path(&slot.entry) || !bundled
                        || !valid_subtabs(&slot.subtabs)
                    { return Err("ui_v2_sidebar_slot_invalid".into()); }
                }
                ContributionV2::ContentViewer(viewer) => {
                    if viewer.viewer_type != format!("{}/{}", self.package, viewer.id) || !local_id(&viewer.family)
                        || !icon_name(&viewer.icon) || !relative_path(&viewer.entry) || !bundled
                    { return Err("ui_v2_content_viewer_invalid".into()); }
                }
                ContributionV2::Dialog(dialog) => {
                    if !relative_path(&dialog.entry) || !dialog.entry.ends_with(".html") || !bundled {
                        return Err("ui_v2_dialog_invalid".into());
                    }
                    if self.host_api.major == 1 && self.host_api.min_minor < 2 {
                        return Err("ui_v2_dialog_requires_host_api_1_2".into());
                    }
                }
                ContributionV2::FileAction(action) => {
                    if action.targets.is_empty()
                        || action.targets.iter().collect::<BTreeSet<_>>().len() != action.targets.len()
                        || !viewers.contains(action.opens.as_str())
                    { return Err("ui_v2_file_action_invalid".into()); }
                }
            }
        }
        Ok(())
    }
}

pub fn relative_path(value: &str) -> bool {
    value.split('/').all(|segment| {
        !segment.is_empty() && segment != "." && segment != ".."
            && segment.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
    })
}

pub fn icon_name(value: &str) -> bool {
    value.split('-').all(|part| {
        !part.is_empty() && part.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
    })
}

pub fn environment_key(value: &str) -> bool {
    value.len() <= MAX_IDENTIFIER_BYTES
        && value.as_bytes().first().is_some_and(|byte| byte.is_ascii_uppercase() || *byte == b'_')
        && value.bytes().all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit() || byte == b'_')
}

fn valid_subtabs(subtabs: &[Subtab]) -> bool {
    let mut ids = BTreeSet::new();
    subtabs.iter().all(|subtab| local_id(&subtab.id) && ids.insert(subtab.id.as_str()))
}

fn unique_local_ids(values: &[String]) -> bool {
    let mut seen = BTreeSet::new();
    values.iter().all(|value| local_id(value) && seen.insert(value.as_str()))
}
