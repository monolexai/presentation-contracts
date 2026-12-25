use std::collections::{BTreeMap, BTreeSet};

pub const MAX_IDENTIFIER_BYTES: usize = 128;
pub const MAX_LABEL_BYTES: usize = 512;
pub const MAX_PREVIEW_BYTES: usize = 4096;
pub const MAX_ITEMS: usize = 2048;
pub const MAX_DEPTH: usize = 8;

pub fn display_text(value: &str, max_bytes: usize, multiline: bool) -> bool {
    value.len() <= max_bytes
        && value.chars().all(|ch| {
            (!ch.is_control() || (multiline && ch == '\n'))
                && !matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
}

pub fn identifier(value: &str) -> bool {
    !value.trim().is_empty() && display_text(value, MAX_IDENTIFIER_BYTES, false)
}

pub fn local_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_IDENTIFIER_BYTES
        && !value.starts_with('-')
        && value.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

pub fn package_name(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_IDENTIFIER_BYTES
        && value.as_bytes()[0].is_ascii_lowercase()
        && value.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-_".contains(&b))
}

pub fn publisher_id(value: &str) -> bool {
    value.strip_prefix('@').is_some_and(package_name)
}

pub fn bounded_label(value: &str) -> bool {
    !value.trim().is_empty() && display_text(value, MAX_LABEL_BYTES, false)
}

pub fn optional_display(value: &Option<String>, max: usize, multiline: bool) -> bool {
    value.as_ref().is_none_or(|text| display_text(text, max, multiline))
}

pub fn forest<'a>(nodes: impl IntoIterator<Item = (&'a str, Option<&'a str>)>) -> Result<(), String> {
    let mut parents = BTreeMap::new();
    for (id, parent) in nodes {
        if !identifier(id) || parent.is_some_and(|id| !identifier(id))
            || parents.insert(id, parent).is_some()
        {
            return Err("ui_node_identity_invalid_or_duplicate".into());
        }
        if parents.len() > MAX_ITEMS {
            return Err("ui_item_limit".into());
        }
    }
    for id in parents.keys() {
        let mut current = Some(*id);
        let mut seen = BTreeSet::new();
        while let Some(node) = current {
            if !seen.insert(node) {
                return Err("ui_node_cycle".into());
            }
            if seen.len() > MAX_DEPTH {
                return Err("ui_node_depth_limit".into());
            }
            current = *parents.get(node).ok_or("ui_node_parent_missing")?;
        }
    }
    Ok(())
}

pub fn truncate_utf8(value: &str, max_bytes: usize) -> &str {
    let mut end = value.len().min(max_bytes);
    while !value.is_char_boundary(end) {
        end -= 1;
    }
    &value[..end]
}
