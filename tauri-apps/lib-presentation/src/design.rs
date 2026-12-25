use crate::strict_json;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleSpec {
    pub kind: String,
    pub min: f64,
    pub max: f64,
    pub choices: Vec<String>,
    pub target: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignContract {
    pub schema: String,
    pub contract_version: u32,
    pub pack_schema: String,
    pub id: String,
    pub max_manifest_bytes: usize,
    pub max_stylesheet_bytes: u64,
    pub max_icons_bytes: u64,
    pub max_tokens: usize,
    pub max_icon_ids: usize,
    pub max_key_bytes: usize,
    pub internal_tokens: Vec<String>,
    pub surfaces: Vec<String>,
    pub roles: BTreeMap<String, RoleSpec>,
    pub shape_presets: BTreeMap<String, String>,
    pub shadow_presets: BTreeMap<String, String>,
}

pub fn contract() -> &'static DesignContract {
    static CONTRACT: OnceLock<DesignContract> = OnceLock::new();
    CONTRACT.get_or_init(|| serde_json::from_str(include_str!("../design_contract.json"))
        .expect("authored design contract must decode"))
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub file_key: String,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignPack {
    pub schema: String,
    pub contract_version: u32,
    pub id: String,
    pub version: String,
    #[serde(deserialize_with = "known_roles")]
    pub roles: BTreeMap<String, String>,
    #[serde(deserialize_with = "known_surfaces")]
    pub surfaces: BTreeMap<String, BTreeMap<String, String>>,
    pub stylesheet: Asset,
    pub icons: Asset,
    pub tokens: Vec<String>,
    pub icon_ids: Vec<String>,
}

fn design_roles<E: serde::de::Error>(value: Value) -> Result<BTreeMap<String, String>, E> {
    let roles: BTreeMap<String, Value> = serde_json::from_value(value).map_err(E::custom)?;
    roles.into_iter().filter(|(id, _)| contract().roles.contains_key(id))
        .map(|(id, value)| serde_json::from_value(value).map(|value| (id, value)).map_err(E::custom)).collect()
}

fn known_roles<'de, D: Deserializer<'de>>(decoder: D) -> Result<BTreeMap<String, String>, D::Error> {
    design_roles(Value::deserialize(decoder)?)
}

fn known_surfaces<'de, D: Deserializer<'de>>(decoder: D) -> Result<BTreeMap<String, BTreeMap<String, String>>, D::Error> {
    BTreeMap::<String, Value>::deserialize(decoder)?.into_iter().filter(|(surface, _)| contract().surfaces.contains(surface))
        .map(|(surface, roles)| design_roles(roles).map(|roles| (surface, roles))).collect()
}

fn part(value: &str) -> bool {
    !value.is_empty() && value.len() <= contract().max_key_bytes && !value.contains("..")
        && value.as_bytes()[0].is_ascii_alphanumeric()
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-+".contains(&byte))
}

fn decimal(value: &str) -> Option<f64> {
    if value.is_empty() { return None; }
    let mut dot = false;
    for (index, byte) in value.bytes().enumerate() {
        if byte == b'.' && !dot && index > 0 && index + 1 < value.len() { dot = true; }
        else if !byte.is_ascii_digit() { return None; }
    }
    value.parse::<f64>().ok().filter(|number| number.is_finite())
}

fn font(value: &str) -> bool {
    value.split(',').all(|family| {
        let family = family.trim();
        if family.is_empty() { return false; }
        let quoted = family.starts_with(['\'', '"']);
        let name = if quoted {
            if family.len() < 3 || family.as_bytes().first() != family.as_bytes().last() { return false; }
            &family[1..family.len() - 1]
        } else { family };
        !name.trim().is_empty()
            && (quoted || name.as_bytes().first().is_some_and(|byte| byte.is_ascii_alphabetic() || b"_-".contains(byte)))
            && name.chars().all(|character| character.is_ascii_alphanumeric() || " _-".contains(character)
                || (quoted && !character.is_ascii() && character.is_alphanumeric()))
    })
}

fn role_value(id: &str, spec: &RoleSpec, value: &str) -> Result<String, String> {
    if value.len() > 256 || value.trim() != value || value.chars().any(char::is_control) {
        return Err(format!("design_role_invalid: {id}"));
    }
    let number = match spec.kind.as_str() {
        "px" => value.strip_suffix("px").and_then(decimal),
        "number" => decimal(value),
        "duration" => value.strip_suffix("ms").and_then(decimal)
            .or_else(|| value.strip_suffix('s').and_then(decimal).map(|number| number * 1000.0)),
        "font" if value.len() >= spec.min as usize && value.len() <= spec.max as usize && font(value) => return Ok(value.into()),
        "keyword" if spec.choices.iter().any(|choice| choice == value) => return Ok(value.into()),
        "shadow" | "shape" if spec.choices.iter().any(|choice| choice == value) => {
            let presets = if spec.kind == "shadow" { &contract().shadow_presets } else { &contract().shape_presets };
            return presets.get(value).cloned().ok_or_else(|| format!("design_role_invalid: {id}"));
        }
        _ => None,
    };
    if number.is_some_and(|number| number.is_finite() && number >= spec.min && number <= spec.max) {
        Ok(value.into())
    } else { Err(format!("design_role_invalid: {id}")) }
}

fn validate_roles(roles: &BTreeMap<String, String>) -> Result<(), String> {
    for (id, value) in roles {
        if let Some(spec) = contract().roles.get(id) { role_value(id, spec, value)?; }
    }
    Ok(())
}

fn asset(value: &Asset, limit: u64) -> Result<(), String> {
    if !part(&value.file_key) || value.file_key.contains('+') || value.bytes == 0 || value.bytes > limit
        || value.sha256.len() != 64 || !value.sha256.bytes().all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    { return Err("design_asset_invalid".into()); }
    Ok(())
}

fn token(value: &str) -> bool {
    value.strip_prefix("--").is_some_and(|name| !name.is_empty()
        && name.as_bytes()[0].is_ascii_alphabetic()
        && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"_-".contains(&byte)))
}

fn icon_id(value: &str) -> bool {
    !value.is_empty() && value.len() <= 64 && value.as_bytes()[0].is_ascii_lowercase()
        && !value.ends_with('-') && !value.contains("--")
        && value.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

impl DesignPack {
    pub fn validate(&self) -> Result<(), String> {
        let c = contract();
        if self.schema != c.pack_schema || self.contract_version != c.contract_version || self.id != c.id || !part(&self.version) {
            return Err("design_identity_invalid".into());
        }
        validate_roles(&self.roles)?;
        for (surface, roles) in &self.surfaces {
            if c.surfaces.contains(surface) { validate_roles(roles)?; }
        }
        asset(&self.stylesheet, c.max_stylesheet_bytes)?;
        asset(&self.icons, c.max_icons_bytes)?;
        if self.stylesheet.file_key == self.icons.file_key { return Err("design_asset_key_duplicate".into()); }
        for (values, limit, is_valid) in [
            (&self.tokens, c.max_tokens, token as fn(&str) -> bool),
            (&self.icon_ids, c.max_icon_ids, icon_id as fn(&str) -> bool),
        ] {
            let mut seen = BTreeSet::new();
            if values.len() > limit || values.iter().any(|value| value.len() > c.max_key_bytes || !is_valid(value) || !seen.insert(value)) {
                return Err("design_inventory_invalid".into());
            }
        }
        if self.tokens.iter().any(|token| c.internal_tokens.contains(token)) { return Err("design_inventory_private_token".into()); }
        Ok(())
    }
}

pub fn decode_pack(bytes: &[u8]) -> Result<DesignPack, String> {
    let value = strict_json::decode(bytes, contract().max_manifest_bytes).map_err(|error| error.to_string())?;
    let pack: DesignPack = serde_json::from_value(value).map_err(|error| format!("design_pack_invalid: {error}"))?;
    pack.validate()?;
    Ok(pack)
}

pub fn role_declarations(pack: &DesignPack, surface: &str) -> Result<BTreeMap<String, String>, String> {
    pack.validate()?;
    if !contract().surfaces.iter().any(|name| name == surface) { return Err("design_surface_invalid".into()); }
    let mut roles = pack.roles.clone();
    if let Some(overrides) = pack.surfaces.get(surface) { roles.extend(overrides.clone()); }
    roles.into_iter().filter_map(|(id, value)| {
        let spec = contract().roles.get(&id)?;
        Some(role_value(&id, spec, &value).map(|value| (spec.target.clone(), value)))
    }).collect()
}
