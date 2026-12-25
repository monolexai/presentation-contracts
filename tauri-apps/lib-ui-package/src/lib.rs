pub mod descriptor;
pub mod protocol;
pub mod supply;
pub mod validation;
#[cfg(feature = "v2")]
pub mod v2;

pub use descriptor::*;
pub use protocol::*;
pub use supply::*;
pub use validation::{display_text, identifier, package_name, publisher_id};

pub fn digest<T: serde::Serialize + ?Sized>(value: &T) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let mut value = serde_json::to_value(value).map_err(|error| error.to_string())?;
    value.sort_all_objects();
    let bytes = serde_json::to_vec(&value).map_err(|error| error.to_string())?;
    Ok(format!("{:x}", Sha256::digest(bytes)))
}

