pub mod diagnostic;
pub mod design;
pub mod cards;
pub mod composer;
pub mod document;
pub mod navigation;
pub mod resolve;
pub mod roles;
pub mod strict_json;
pub mod schema;
pub mod web_export;
pub mod workzone;

pub use diagnostic::{Code, Diagnostic};
pub use document::{Color, ColorDepth, CompactPolicy, Document, Field, ThemeSelection};
pub use resolve::{resolve, Base, Context, Layer, LayerKind, Snapshot};

pub const SCHEMA: &str = "monolex.presentation.v1";
pub const MAX_DOCUMENT_BYTES: usize = 1024 * 1024;
pub const MAX_THEME_BYTES: usize = 256 * 1024;
pub const MAX_BASE_HOPS: usize = 8;
pub const MAX_ALIAS_LEVELS: usize = 64;
pub const MAX_VISITS: usize = 65_536;

pub fn revision(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    format!("sha256:{:x}", Sha256::digest(bytes))
}
