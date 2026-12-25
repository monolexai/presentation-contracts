use crate::{roles, strict_json, Code, Diagnostic, MAX_DOCUMENT_BYTES, SCHEMA};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Field<T> { Inherit, Reset, Value(T) }
impl<T> Default for Field<T> { fn default() -> Self { Self::Inherit } }
impl<T> Field<T> {
    pub fn is_inherit(&self) -> bool { matches!(self, Self::Inherit) }
    pub fn value(&self) -> Option<&T> { if let Self::Value(v) = self { Some(v) } else { None } }
}
impl<T: Serialize> Serialize for Field<T> {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self { Self::Value(v) => v.serialize(serializer), _ => serializer.serialize_none() }
    }
}
impl<'de, T: Deserialize<'de>> Deserialize<'de> for Field<T> {
    fn deserialize<D: Deserializer<'de>>(decoder: D) -> Result<Self, D::Error> {
        Ok(Option::<T>::deserialize(decoder)?.map_or(Self::Reset, Self::Value))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Color { Rgb(u32), Ansi(u8), Terminal, Alias(String), Auto }
impl Serialize for Color {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match self {
            Self::Rgb(v) => format!("#{v:06x}").serialize(serializer),
            Self::Ansi(v) => serde_json::json!({"ansi": v}).serialize(serializer),
            Self::Alias(v) => serde_json::json!({"ref": v}).serialize(serializer),
            Self::Terminal => "terminal".serialize(serializer),
            Self::Auto => "auto".serialize(serializer),
        }
    }
}
impl<'de> Deserialize<'de> for Color {
    fn deserialize<D: Deserializer<'de>>(decoder: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(decoder)?;
        let color = match value {
            Value::String(s) if s == "terminal" => Some(Self::Terminal),
            Value::String(s) if s == "auto" => Some(Self::Auto),
            Value::String(s) if s.len() == 7 && s.starts_with('#')
                && s[1..].bytes().all(|v| v.is_ascii_hexdigit()) =>
                u32::from_str_radix(&s[1..], 16).ok().map(Self::Rgb),
            Value::Object(map) if map.contains_key("ansi") != map.contains_key("ref") => {
                if let Some(value) = map.get("ansi") {
                    value.as_u64().and_then(|v| u8::try_from(v).ok()).map(Self::Ansi)
                } else {
                    map.get("ref").and_then(Value::as_str).filter(|v| !v.is_empty())
                        .map(|v| Self::Alias(v.into()))
                }
            }
            _ => None,
        };
        color.ok_or_else(|| serde::de::Error::custom("expected #rrggbb, {ansi: 0..255}, {ref: role}, terminal or a runtime foreground auto"))
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum ColorDepth {
    #[default]
    #[serde(rename = "auto")] Auto,
    #[serde(rename = "truecolor")] Truecolor,
    #[serde(rename = "256")] Ansi256,
    #[serde(rename = "16")] Ansi16,
    #[serde(rename = "plain")] Plain,
}
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CompactPolicy { #[default] Recent, Configured }
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AppearanceMode { #[default] System, Light, Dark }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ThemeSelection { Named(String), Appearance(AppearanceSelector) }
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppearanceSelector {
    pub kind: String,
    #[serde(default, deserialize_with = "known_or_default")] pub mode: AppearanceMode,
    pub light: String,
    pub dark: String,
}
pub(crate) fn known_or_default<'de, D: Deserializer<'de>, T: serde::de::DeserializeOwned + Default>(decoder: D) -> Result<T, D::Error> {
    Ok(T::deserialize(Value::deserialize(decoder)?).unwrap_or_default())
}
fn known_or_inherit<'de, D: Deserializer<'de>, T: serde::de::DeserializeOwned>(decoder: D) -> Result<Field<T>, D::Error> {
    Ok(Option::<Value>::deserialize(decoder)?.map_or(Field::Reset, |value| T::deserialize(value).map_or(Field::Inherit, Field::Value)))
}
fn known_theme<'de, D: Deserializer<'de>>(decoder: D) -> Result<Field<ThemeSelection>, D::Error> {
    match Option::<Value>::deserialize(decoder)? {
        None => Ok(Field::Reset),
        Some(value) if value.is_string() || value.get("kind").and_then(Value::as_str) == Some("appearance") =>
            ThemeSelection::deserialize(value).map(Field::Value).map_err(serde::de::Error::custom),
        Some(_) => Ok(Field::Inherit),
    }
}
impl ThemeSelection {
    pub fn selected(&self, observed_light: bool) -> &str {
        match self {
            Self::Named(name) => name,
            Self::Appearance(s) => {
                let light = match s.mode { AppearanceMode::System => observed_light, AppearanceMode::Light => true, AppearanceMode::Dark => false };
                if light { &s.light } else { &s.dark }
            }
        }
    }
    pub fn validate(&self, path: &str) -> Result<(), Diagnostic> {
        match self {
            Self::Named(name) => validate_theme_ref(name, path),
            Self::Appearance(s) => {
                if s.kind != "appearance" { return Err(invalid(path, "selector kind must be appearance")); }
                validate_theme_ref(&s.light, &format!("{path}/light"))?;
                validate_theme_ref(&s.dark, &format!("{path}/dark"))
            }
        }
    }
    pub fn legacy(name: &str) -> Result<Self, Diagnostic> {
        if let Some((light, dark)) = name.split_once('/') {
            let value = Self::Appearance(AppearanceSelector {
                kind: "appearance".into(), mode: AppearanceMode::System,
                light: light.into(), dark: dark.into(),
            });
            value.validate("theme")?;
            Ok(value)
        } else {
            validate_theme_ref(name, "theme")?;
            Ok(Self::Named(name.into()))
        }
    }
}

fn validate_theme_ref(name: &str, path: &str) -> Result<(), Diagnostic> {
    let value = if let Some((namespace, value)) = name.split_once(':') {
        if !valid_id(namespace) {
            return Err(invalid(path, "invalid theme namespace"));
        }
        value
    } else { name };
    if !valid_id(value) || value == "." || value == ".." || value.contains(':') {
        return Err(invalid(path, "theme reference must be a nonempty name without path separators"));
    }
    Ok(())
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BadgeOverride {
    #[serde(default, skip_serializing_if = "Field::is_inherit")]
    pub foreground: Field<Color>,
    #[serde(default, skip_serializing_if = "Field::is_inherit")]
    pub background: Field<Color>,
}
pub type RoleOverrides = BTreeMap<String, Option<Color>>;
pub type RuntimeOverrides = BTreeMap<String, Option<BadgeOverride>>;

fn known_roles<'de, D: Deserializer<'de>>(decoder: D) -> Result<RoleOverrides, D::Error> {
    struct Known;
    impl<'de> serde::de::Visitor<'de> for Known {
        type Value = RoleOverrides;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("a map") }
        fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> Result<RoleOverrides, A::Error> {
            let mut colors = RoleOverrides::new();
            while let Some(role) = map.next_key::<String>()? {
                if roles::known(&role) { colors.insert(role, map.next_value()?); } else { map.next_value::<serde::de::IgnoredAny>()?; }
            }
            Ok(colors)
        }
    }
    decoder.deserialize_map(Known)
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeOverrides {
    #[serde(default, deserialize_with = "known_roles", skip_serializing_if = "BTreeMap::is_empty")]
    pub roles: RoleOverrides,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub runtime_colors: RuntimeOverrides,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Appearance {
    #[serde(default, deserialize_with = "known_theme", skip_serializing_if = "Field::is_inherit")]
    pub theme: Field<ThemeSelection>,
    #[serde(default, deserialize_with = "known_or_inherit", skip_serializing_if = "Field::is_inherit")]
    pub color_depth: Field<ColorDepth>,
    #[serde(default, deserialize_with = "known_roles", skip_serializing_if = "BTreeMap::is_empty")]
    pub roles: RoleOverrides,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub runtime_colors: RuntimeOverrides,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub by_theme: BTreeMap<String, Option<ThemeOverrides>>,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewPreferences {
    #[serde(default, skip_serializing_if = "Field::is_inherit")]
    pub groups: Field<Vec<String>>,
    #[serde(default, deserialize_with = "known_or_inherit", skip_serializing_if = "Field::is_inherit")]
    pub compact: Field<CompactPolicy>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub ranks: BTreeMap<String, Option<u16>>,
}
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Navigation {
    #[serde(default)] pub new: NewPreferences,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Document {
    pub schema: String,
    #[serde(default)] pub appearance: Appearance,
    #[serde(default)] pub navigation: Navigation,
}
impl Default for Document {
    fn default() -> Self {
        Self { schema: SCHEMA.into(), appearance: Appearance::default(), navigation: Navigation::default() }
    }
}
impl Document {
    pub fn decode(bytes: &[u8]) -> Result<Self, Diagnostic> {
        let value = strict_json::decode(bytes, MAX_DOCUMENT_BYTES)?;
        match value.get("schema").and_then(Value::as_str) {
            Some(SCHEMA) => {}
            Some(_) => return Err(Diagnostic::new(Code::UnsupportedVersion, "/schema", "unsupported presentation schema; file retained")),
            None => return Err(invalid("/schema", "presentation schema is required")),
        }
        let mut decoder = serde_json::Deserializer::from_slice(bytes);
        let document: Self = serde_path_to_error::deserialize(&mut decoder).map_err(|error| {
            let detail = error.inner();
            let mut issue = Diagnostic::new(Code::InvalidValue, error.path().to_string(), detail.to_string());
            issue.line = Some(detail.line()); issue.column = Some(detail.column()); issue
        })?;
        document.validate()?;
        Ok(document)
    }
    pub fn validate(&self) -> Result<(), Diagnostic> {
        if self.schema != SCHEMA { return Err(Diagnostic::new(Code::UnsupportedVersion, "/schema", "unsupported presentation schema")); }
        if let Field::Value(value) = &self.appearance.theme { value.validate("/appearance/theme")?; }
        validate_overrides(&self.appearance.roles, &self.appearance.runtime_colors, "/appearance")?;
        for (name, value) in &self.appearance.by_theme {
            validate_theme_ref(name, "/appearance/byTheme")?;
            if !name.contains(':') { return Err(invalid("/appearance/byTheme", "exact-theme keys must use a qualified theme reference")); }
            if let Some(value) = value { validate_overrides(&value.roles, &value.runtime_colors, &format!("/appearance/byTheme/{}", strict_json::escape(name)))?; }
        }
        if let Field::Value(groups) = &self.navigation.new.groups {
            let mut seen = BTreeSet::new();
            for group in groups {
                if !valid_id(group) || !seen.insert(group) { return Err(invalid("/navigation/new/groups", "group ids must be nonempty and unique")); }
            }
        }
        for key in self.navigation.new.ranks.keys() {
            if !valid_id(key) || !key.contains(':') { return Err(invalid("/navigation/new/ranks", "placement keys require a stable namespace and id")); }
        }
        Ok(())
    }
}

fn validate_overrides(colors: &RoleOverrides, runtimes: &RuntimeOverrides, path: &str) -> Result<(), Diagnostic> {
    for (role, color) in colors {
        let path = format!("{path}/roles/{}", strict_json::escape(role));
        if !roles::known(role) { continue; }
        if let Some(color) = color { validate_color(color, false, &path)?; }
    }
    for (id, value) in runtimes {
        let path = format!("{path}/runtimeColors/{}", strict_json::escape(id));
        if !valid_id(id) { return Err(invalid(&path, "runtime id must be nonempty and contain no path separator")); }
        if let Some(value) = value {
            if let Field::Value(color) = &value.foreground { validate_color(color, true, &format!("{path}/foreground"))?; }
            if let Field::Value(color) = &value.background { validate_color(color, false, &format!("{path}/background"))?; }
        }
    }
    Ok(())
}
pub(crate) fn validate_color(color: &Color, auto: bool, path: &str) -> Result<(), Diagnostic> {
    match color {
        Color::Auto if !auto => Err(invalid(path, "auto is only valid for runtime foregrounds")),
        Color::Rgb(value) if *value > 0xffffff => Err(invalid(path, "RGB is outside sRGB byte range")),
        Color::Alias(role) if !roles::known(role) => Err(Diagnostic::new(Code::MissingReference, path, format!("unknown role reference {role}"))),
        _ => Ok(()),
    }
}
pub(crate) fn valid_id(value: &str) -> bool {
    !value.is_empty() && value.len() <= 256 && !value.chars().any(|c| c.is_control() || matches!(c, '/' | '\\'))
}
fn invalid(path: &str, message: &str) -> Diagnostic { Diagnostic::new(Code::InvalidValue, path, message) }
