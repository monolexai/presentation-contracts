use crate::{strict_json, Code, Diagnostic};
use serde::{Deserialize, Serialize};

pub const PACK_SCHEMA: &str = "monolex.workzone-pack.v1";
pub const SELECTION_SCHEMA: &str = "monolex.workzone-selection.v1";
pub const RENDERER_VERSION: u16 = 1;
pub const MAX_PACK_BYTES: usize = 16 * 1024;
pub const MAX_SELECTION_BYTES: usize = 4096;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LayoutMode { Compact, Browser }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutSpec {
    pub preferred_height_percent: u8,
    pub min_body_rows: u16,
    pub max_rows: u16,
    pub min_width: u16,
    pub categories: bool,
    pub category_width: u16,
    pub category_min_width: u16,
    pub show_descriptions: bool,
    pub max_visible_columns: u8,
    pub column_gap: u16,
    pub horizontal_padding: u16,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutRecipes {
    pub compact: LayoutSpec,
    pub browser: LayoutSpec,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkzonePack {
    pub schema: String,
    pub id: String,
    pub version: String,
    pub name: String,
    pub renderer_version: u16,
    pub default_mode: LayoutMode,
    pub layouts: LayoutRecipes,
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct PackRef {
    pub id: String,
    pub version: String,
    pub digest: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Selection {
    pub schema: String,
    pub selected: String,
}

fn invalid(path: &str, message: impl Into<String>) -> Diagnostic {
    Diagnostic::new(Code::InvalidValue, path, message)
}
fn decode<T: serde::de::DeserializeOwned>(bytes: &[u8], limit: usize) -> Result<T, Diagnostic> {
    let value = strict_json::decode(bytes, limit)?;
    let encoded = serde_json::to_vec(&value).map_err(|error| invalid("", error.to_string()))?;
    let mut decoder = serde_json::Deserializer::from_slice(&encoded);
    serde_path_to_error::deserialize(&mut decoder).map_err(|error| {
        invalid(&error.path().to_string(), error.inner().to_string())
    })
}
fn valid_id(id: &str) -> bool {
    (3..=96).contains(&id.len())
        && id.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || b".-_".contains(&byte))
        && id.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
        && id.as_bytes().last().is_some_and(u8::is_ascii_alphanumeric)
}
fn valid_version(version: &str) -> bool {
    let parts: Vec<_> = version.split('.').collect();
    parts.len() == 3 && parts.iter().all(|part| {
        !part.is_empty() && (part.len() == 1 || !part.starts_with('0'))
            && part.bytes().all(|byte| byte.is_ascii_digit()) && part.parse::<u16>().is_ok()
    })
}
fn valid_digest(digest: &str) -> bool {
    digest.strip_prefix("sha256:").is_some_and(|hex| hex.len() == 64
        && hex.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_uppercase()))
}

impl LayoutSpec {
    pub fn validate(&self, path: &str) -> Result<(), Diagnostic> {
        for (field, value, low, high) in [
            ("preferredHeightPercent", u16::from(self.preferred_height_percent), 15, 85),
            ("minBodyRows", self.min_body_rows, 1, 24),
            ("maxRows", self.max_rows, 3, 80),
            ("minWidth", self.min_width, 0, 240),
            ("categoryWidth", self.category_width, 10, 48),
            ("categoryMinWidth", self.category_min_width, 32, 240),
            ("maxVisibleColumns", u16::from(self.max_visible_columns), 0, 8),
            ("columnGap", self.column_gap, 1, 6),
            ("horizontalPadding", self.horizontal_padding, 0, 4),
        ] {
            if !(low..=high).contains(&value) {
                return Err(invalid(&format!("{path}/{field}"), format!("must be between {low} and {high}")));
            }
        }
        if self.categories && self.category_min_width < self.category_width.saturating_add(20) {
            return Err(invalid(&format!("{path}/categoryMinWidth"), "must leave at least 20 cells for results"));
        }
        Ok(())
    }
}
impl WorkzonePack {
    pub fn decode(bytes: &[u8]) -> Result<Self, Diagnostic> {
        let pack: Self = decode(bytes, MAX_PACK_BYTES)?;
        pack.validate()?;
        Ok(pack)
    }
    pub fn validate(&self) -> Result<(), Diagnostic> {
        if self.schema != PACK_SCHEMA {
            return Err(Diagnostic::new(Code::UnsupportedVersion, "/schema", "unsupported workzone pack schema"));
        }
        if self.renderer_version != RENDERER_VERSION {
            return Err(Diagnostic::new(Code::UnsupportedVersion, "/rendererVersion", "workzone renderer version is unsupported"));
        }
        if !valid_id(&self.id) { return Err(invalid("/id", "expected a bounded lowercase pack identity")); }
        if !valid_version(&self.version) { return Err(invalid("/version", "expected three bounded numeric version components")); }
        if self.name.trim().is_empty() || self.name.len() > 96 || self.name.chars().any(char::is_control) {
            return Err(invalid("/name", "expected a visible name at most 96 bytes"));
        }
        self.layouts.compact.validate("/layouts/compact")?;
        self.layouts.browser.validate("/layouts/browser")?;
        if serde_json::to_vec(self).map_err(|error| invalid("", error.to_string()))?.len() > MAX_PACK_BYTES {
            return Err(Diagnostic::new(Code::SizeLimit, "", "workzone pack exceeds byte limit"));
        }
        Ok(())
    }
    pub fn layout(&self, mode: LayoutMode) -> &LayoutSpec {
        match mode { LayoutMode::Compact => &self.layouts.compact, LayoutMode::Browser => &self.layouts.browser }
    }
    pub fn reference(&self) -> PackRef {
        PackRef { id: self.id.clone(), version: self.version.clone(),
            digest: crate::revision(&serde_json::to_vec(self).expect("workzone definition serialization")) }
    }
}
impl PackRef {
    pub fn parse(value: &str) -> Result<Self, Diagnostic> {
        if value.len() > 192 { return Err(invalid("/selected", "pack reference exceeds byte limit")); }
        let (identity, digest) = value.split_once('#').ok_or_else(|| invalid("/selected", "pack reference needs a definition digest"))?;
        let (id, version) = identity.split_once('@').ok_or_else(|| invalid("/selected", "pack reference needs an exact version"))?;
        if !valid_id(id) || !valid_version(version) || !valid_digest(digest) {
            return Err(invalid("/selected", "invalid exact pack reference"));
        }
        Ok(Self { id: id.into(), version: version.into(), digest: digest.into() })
    }
}
impl std::fmt::Display for PackRef {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}@{}#{}", self.id, self.version, self.digest)
    }
}
impl Selection {
    pub fn new(reference: &PackRef) -> Self { Self { schema: SELECTION_SCHEMA.into(), selected: reference.to_string() } }
    pub fn decode(bytes: &[u8]) -> Result<Self, Diagnostic> {
        let selection: Self = decode(bytes, MAX_SELECTION_BYTES)?;
        selection.validate()?;
        Ok(selection)
    }
    pub fn validate(&self) -> Result<(), Diagnostic> {
        if self.schema != SELECTION_SCHEMA {
            return Err(Diagnostic::new(Code::UnsupportedVersion, "/schema", "unsupported workzone selection schema"));
        }
        PackRef::parse(&self.selected).map(|_| ())
    }
}

pub fn builtins() -> [WorkzonePack; 2] {
    let compact = LayoutSpec { preferred_height_percent: 35, min_body_rows: 4, max_rows: 10,
        min_width: 0, categories: false, category_width: 22, category_min_width: 92,
        show_descriptions: true, max_visible_columns: 1, column_gap: 2, horizontal_padding: 1 };
    let browser = LayoutSpec { preferred_height_percent: 73, min_body_rows: 4, max_rows: 60,
        min_width: 68, categories: true, category_width: 24, category_min_width: 92,
        show_descriptions: true, max_visible_columns: 4, column_gap: 2, horizontal_padding: 1 };
    let studio = WorkzonePack { schema: PACK_SCHEMA.into(), id: "monolex.studio".into(),
        version: "1.0.0".into(), name: "Studio".into(), renderer_version: RENDERER_VERSION,
        default_mode: LayoutMode::Browser, layouts: LayoutRecipes { compact, browser } };
    let mut dense = studio.clone();
    dense.id = "monolex.compact".into(); dense.name = "Compact".into(); dense.default_mode = LayoutMode::Compact;
    dense.layouts.compact.max_rows = 7; dense.layouts.compact.preferred_height_percent = 28;
    dense.layouts.compact.show_descriptions = false; dense.layouts.compact.max_visible_columns = 0;
    dense.layouts.browser.preferred_height_percent = 58; dense.layouts.browser.max_rows = 36;
    dense.layouts.browser.category_width = 18; dense.layouts.browser.category_min_width = 78;
    dense.layouts.browser.max_visible_columns = 2; dense.layouts.browser.show_descriptions = false;
    [studio, dense]
}

