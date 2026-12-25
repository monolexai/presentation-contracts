use crate::{descriptor::valid_capabilities, validation::*, Capability, EXTENSION_PROTOCOL};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const MAX_FRAME_BYTES: usize = 256 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostHello {
    pub protocol: String,
    pub instance_epoch: String,
    pub capabilities: Vec<Capability>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginReady {
    pub package: String,
    pub protocol: String,
    pub instance_epoch: String,
    pub capabilities: Vec<Capability>,
}
impl PluginReady {
    pub fn validate(&self) -> Result<(), String> {
        if !package_name(&self.package) || self.protocol != EXTENSION_PROTOCOL
            || !identifier(&self.instance_epoch) || !valid_capabilities(&self.capabilities)
        { return Err("ui_ready_invalid".into()); }
        Ok(())
    }
    pub fn validate_for(&self, hello: &HostHello, package: &str) -> Result<(), String> {
        self.validate()?;
        if self.package != package || self.instance_epoch != hello.instance_epoch
            || self.capabilities.iter().any(|cap| !hello.capabilities.contains(cap))
        { return Err("ui_handshake_mismatch".into()); }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewScope {
    pub logical_session: String,
    pub view_epoch: u64,
}
impl ViewScope {
    pub fn validate(&self) -> Result<(), String> {
        if !identifier(&self.logical_session) || self.view_epoch == 0 {
            return Err("ui_view_scope_invalid".into());
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FactKind { Prompt, Run, Tool }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NodeStatus { Pending, Running, Succeeded, Failed, Cancelled, Unavailable }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalFact {
    pub id: String,
    pub parent_id: Option<String>,
    pub kind: FactKind,
    pub origin: Option<String>,
    pub label: String,
    pub detail: Option<String>,
    pub status: Option<NodeStatus>,
    pub preview: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanonicalSnapshot {
    pub instance_epoch: String,
    pub scope: ViewScope,
    pub revision: u64,
    pub complete: bool,
    pub facts: Vec<CanonicalFact>,
}
impl CanonicalSnapshot {
    pub fn validate(&self) -> Result<(), String> {
        if self.facts.len() > MAX_ITEMS {
            return Err("ui_snapshot_invalid".into());
        }
        Ok(())
    }

    pub fn validate_after(&self, previous: &Self) -> Result<(), String> {
        self.validate()?;
        previous.validate()?;
        if self.instance_epoch != previous.instance_epoch || self.scope != previous.scope
            || self.revision <= previous.revision
        { return Err("ui_snapshot_stale_scope_or_revision".into()); }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Presentation { Compact, Expanded }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceNode {
    pub id: String,
    pub parent_id: Option<String>,
    pub label: String,
    pub detail: Option<String>,
    pub status: Option<NodeStatus>,
    pub preview: Option<String>,
    pub source_origin: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SurfaceModel {
    pub instance_epoch: String,
    pub scope: ViewScope,
    pub revision: u64,
    pub snapshot_revision: u64,
    pub contribution_id: String,
    pub presentation: Presentation,
    pub nodes: Vec<SurfaceNode>,
}
impl SurfaceModel {
    pub fn validate(&self) -> Result<(), String> {
        self.scope.validate()?;
        if !identifier(&self.instance_epoch) || !local_id(&self.contribution_id)
            || self.revision == 0 || self.snapshot_revision == 0 || self.nodes.len() > MAX_ITEMS
        { return Err("ui_model_invalid".into()); }
        forest(self.nodes.iter().map(|node| (node.id.as_str(), node.parent_id.as_deref())))?;
        for node in &self.nodes {
            if !valid_node_text(&node.label, &node.detail, &node.preview)
                || node.source_origin.as_ref().is_some_and(|origin| !identifier(origin))
            { return Err("ui_model_node_invalid".into()); }
        }
        validate_serialized_size(&PluginMessage::Model(self.clone()))
    }

    pub fn validate_for(&self, snapshot: &CanonicalSnapshot, contribution_id: &str, previous_revision: u64) -> Result<(), String> {
        self.validate()?;
        snapshot.validate()?;
        if self.instance_epoch != snapshot.instance_epoch || self.scope != snapshot.scope
            || self.snapshot_revision != snapshot.revision || self.revision <= previous_revision
            || self.contribution_id != contribution_id
        { return Err("ui_model_stale_scope_or_revision".into()); }
        let origins: BTreeSet<_> = snapshot.facts.iter().filter_map(|fact| fact.origin.as_deref()).collect();
        if self.nodes.iter().filter_map(|node| node.source_origin.as_deref()).any(|origin| !origins.contains(origin)) {
            return Err("ui_model_unknown_origin".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shutdown {
    pub instance_epoch: String,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload", rename_all = "camelCase")]
pub enum HostMessage { Hello(HostHello), Snapshot(CanonicalSnapshot), Shutdown(Shutdown) }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", content = "payload", rename_all = "camelCase")]
pub enum PluginMessage { Ready(PluginReady), Model(SurfaceModel) }

pub fn decode_host_message(bytes: &[u8]) -> Result<HostMessage, String> {
    let value: HostMessage = decode_frame(bytes)?;
    if let HostMessage::Snapshot(snapshot) = &value { snapshot.validate()?; }
    Ok(value)
}

pub fn decode_plugin_message(bytes: &[u8]) -> Result<PluginMessage, String> {
    let value: PluginMessage = decode_frame(bytes)?;
    match &value {
        PluginMessage::Ready(ready) => ready.validate()?,
        PluginMessage::Model(model) => model.validate()?,
    }
    Ok(value)
}

pub fn encode_frame<T: Serialize>(value: &T) -> Result<Vec<u8>, String> {
    let mut bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    if bytes.len() >= MAX_FRAME_BYTES { return Err("ui_frame_limit".into()); }
    bytes.push(b'\n');
    Ok(bytes)
}

fn decode_frame<T: for<'de> Deserialize<'de>>(bytes: &[u8]) -> Result<T, String> {
    if bytes.is_empty() || bytes.len() > MAX_FRAME_BYTES { return Err("ui_frame_limit".into()); }
    let payload = bytes.strip_suffix(b"\n").unwrap_or(bytes);
    serde_json::from_slice(payload).map_err(|e| format!("ui_frame_invalid: {e}"))
}

fn validate_serialized_size(value: &impl Serialize) -> Result<(), String> {
    encode_frame(value).map(|_| ())
}

fn valid_node_text(label: &str, detail: &Option<String>, preview: &Option<String>) -> bool {
    bounded_label(label) && optional_display(detail, MAX_LABEL_BYTES, false)
        && optional_display(preview, MAX_PREVIEW_BYTES, true)
}
