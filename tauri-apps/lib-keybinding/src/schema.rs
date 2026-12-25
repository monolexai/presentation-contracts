use crate::catalog::is_local_only_action;
use crate::types::{
    ActionSpec, BindingEntry, KeybindingDocumentV1, KeybindingPrefs, ModeEntry, RuleTarget,
    StampedValue,
};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap};

pub const KEYBINDING_SCHEMA_V1: &str = "monolex.keybindings.v1";

pub fn empty_document() -> KeybindingDocumentV1 {
    KeybindingDocumentV1 {
        schema: KEYBINDING_SCHEMA_V1.to_owned(),
        prefs: None,
        modes: None,
        entries: BTreeMap::new(),
        extra: BTreeMap::new(),
    }
}

fn collect_extra(obj: &Map<String, Value>, known: &[&str]) -> BTreeMap<String, Value> {
    let mut extra = BTreeMap::new();
    for (k, v) in obj {
        if !known.contains(&k.as_str()) {
            extra.insert(k.clone(), v.clone());
        }
    }
    extra
}

fn parse_stamped_string(raw: &Value) -> Option<StampedValue<String>> {
    if let Some(s) = raw.as_str() {
        let trimmed = s.trim();
        if !trimmed.is_empty() {
            return Some(StampedValue::plain(trimmed.to_owned()));
        }
        return None;
    }
    let obj = raw.as_object()?;
    let value = obj.get("value")?.as_str()?.trim();
    if value.is_empty() {
        return None;
    }
    Some(StampedValue {
        value: value.to_owned(),
        updated_at_ms: obj.get("updated_at_ms").and_then(Value::as_i64),
        actor: obj.get("actor").and_then(Value::as_str).map(str::to_owned),
        extra: collect_extra(obj, &["value", "updated_at_ms", "actor"]),
    })
}

fn parse_stamped_u64(raw: &Value) -> Option<StampedValue<u64>> {
    if let Some(n) = raw.as_u64() {
        return Some(StampedValue::plain(n));
    }
    let obj = raw.as_object()?;
    let value = obj.get("value")?.as_u64()?;
    Some(StampedValue {
        value,
        updated_at_ms: obj.get("updated_at_ms").and_then(Value::as_i64),
        actor: obj.get("actor").and_then(Value::as_str).map(str::to_owned),
        extra: collect_extra(obj, &["value", "updated_at_ms", "actor"]),
    })
}

fn parse_target(raw: &Value) -> Option<RuleTarget> {
    let obj = raw.as_object()?;
    let surface = obj
        .get("surface")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let platform = obj
        .get("platform")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let when = obj
        .get("when")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    if surface.is_none() && platform.is_none() && when.is_none() {
        None
    } else {
        Some(RuleTarget {
            surface,
            platform,
            when,
        })
    }
}

fn parse_entry(id: &str, raw: &Value) -> Option<BindingEntry> {
    let obj = raw.as_object()?;
    let key = obj.get("key").and_then(Value::as_str)?;
    let action = obj.get("action").and_then(Value::as_str)?;
    if key.is_empty() || action.is_empty() {
        return None;
    }
    let entry_id = obj
        .get("id")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(id)
        .to_owned();
    Some(BindingEntry {
        id: entry_id,
        key: key.to_owned(),
        action: action.to_owned(),
        args: obj.get("args").and_then(Value::as_object).cloned(),
        target: obj.get("target").and_then(parse_target),
        updated_at_ms: obj.get("updated_at_ms").and_then(Value::as_i64),
        actor: obj.get("actor").and_then(Value::as_str).map(str::to_owned),
        deleted: obj.get("deleted").and_then(Value::as_bool),
        extra: collect_extra(
            obj,
            &[
                "id",
                "key",
                "action",
                "args",
                "target",
                "updated_at_ms",
                "actor",
                "deleted",
            ],
        ),
    })
}

fn parse_mode(id: &str, raw: &Value) -> Option<ModeEntry> {
    let obj = raw.as_object()?;
    let mode_id = obj
        .get("id")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(id)
        .to_owned();
    let exit_keys = obj.get("exit_keys").and_then(Value::as_array).map(|arr| {
        arr.iter()
            .filter_map(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .map(str::to_owned)
            .collect()
    });
    Some(ModeEntry {
        id: mode_id,
        exclusive: obj.get("exclusive").and_then(Value::as_bool).unwrap_or(false),
        one_shot: obj.get("one_shot").and_then(Value::as_bool),
        timeout_ms: obj.get("timeout_ms").and_then(Value::as_u64),
        exit_keys,
        label: obj.get("label").and_then(Value::as_str).map(str::to_owned),
        updated_at_ms: obj.get("updated_at_ms").and_then(Value::as_i64),
        actor: obj.get("actor").and_then(Value::as_str).map(str::to_owned),
        deleted: obj.get("deleted").and_then(Value::as_bool),
        extra: collect_extra(
            obj,
            &[
                "id",
                "exclusive",
                "one_shot",
                "timeout_ms",
                "exit_keys",
                "label",
                "updated_at_ms",
                "actor",
                "deleted",
            ],
        ),
    })
}

pub fn parse_document_str(raw: &str) -> KeybindingDocumentV1 {
    match serde_json::from_str::<Value>(raw) {
        Ok(value) => parse_document(&value),
        Err(_) => empty_document(),
    }
}

pub fn parse_document(raw: &Value) -> KeybindingDocumentV1 {
    let Some(obj) = raw.as_object() else {
        return empty_document();
    };
    let schema = obj
        .get("schema")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(KEYBINDING_SCHEMA_V1)
        .to_owned();

    let prefs = obj.get("prefs").and_then(Value::as_object).and_then(|p| {
        let leader = p.get("leader").and_then(parse_stamped_string);
        let leader_timeout_ms = p.get("leader_timeout_ms").and_then(parse_stamped_u64);
        let preset = p.get("preset").and_then(parse_stamped_string);
        let extra = collect_extra(p, &["leader", "leader_timeout_ms", "preset"]);
        if leader.is_none() && leader_timeout_ms.is_none() && preset.is_none() && extra.is_empty() {
            None
        } else {
            Some(KeybindingPrefs {
                leader,
                leader_timeout_ms,
                preset,
                extra,
            })
        }
    });

    let modes = obj.get("modes").and_then(Value::as_object).and_then(|m| {
        let mut map = BTreeMap::new();
        for (id, raw_mode) in m {
            if let Some(mode) = parse_mode(id, raw_mode) {
                map.insert(id.clone(), mode);
            }
        }
        if map.is_empty() { None } else { Some(map) }
    });

    let mut entries = BTreeMap::new();
    if let Some(map) = obj.get("entries").and_then(Value::as_object) {
        for (id, raw_entry) in map {
            if let Some(entry) = parse_entry(id, raw_entry) {
                entries.insert(id.clone(), entry);
            }
        }
    } else if let Some(arr) = obj.get("bindings").and_then(Value::as_array) {
        for (idx, raw_entry) in arr.iter().enumerate() {
            let fallback = format!("legacy:{idx}");
            if let Some(entry) = parse_entry(&fallback, raw_entry) {
                entries.insert(entry.id.clone(), entry);
            }
        }
    }

    let extra = collect_extra(obj, &["schema", "prefs", "modes", "entries"]);
    KeybindingDocumentV1 {
        schema,
        prefs,
        modes,
        entries,
        extra,
    }
}

pub fn serialize_document(doc: &KeybindingDocumentV1) -> Value {
    serde_json::to_value(doc).unwrap_or_else(|_| Value::Object(Map::new()))
}

pub fn next_updated_at_ms(previous_ms: Option<i64>, now_ms: i64) -> i64 {
    let prev = previous_ms.unwrap_or(0);
    if now_ms > prev { now_ms } else { prev + 1 }
}

pub fn export_shared_document(
    doc: &KeybindingDocumentV1,
    catalog: &HashMap<&'static str, ActionSpec>,
) -> KeybindingDocumentV1 {
    let mut entries = BTreeMap::new();
    for (id, entry) in &doc.entries {
        if entry.deleted == Some(true) {
            continue;
        }
        if is_local_only_action(&entry.action, catalog) {
            continue;
        }
        entries.insert(id.clone(), entry.clone());
    }
    let modes = doc.modes.as_ref().and_then(|all| {
        let mut kept = BTreeMap::new();
        for (id, mode) in all {
            if mode.deleted == Some(true) {
                continue;
            }
            kept.insert(id.clone(), mode.clone());
        }
        if kept.is_empty() { None } else { Some(kept) }
    });
    KeybindingDocumentV1 {
        schema: if doc.schema.is_empty() {
            KEYBINDING_SCHEMA_V1.to_owned()
        } else {
            doc.schema.clone()
        },
        prefs: doc.prefs.clone(),
        modes,
        entries,
        extra: doc.extra.clone(),
    }
}

pub fn action_slot_id(action: &str, target: Option<&RuleTarget>, slot: usize) -> String {
    let surface = target.and_then(|t| t.surface.as_deref()).unwrap_or("all");
    let platform = target.and_then(|t| t.platform.as_deref()).unwrap_or("all");
    let when = target.and_then(|t| t.when.as_deref()).unwrap_or("global");
    if slot > 0 {
        format!("act:{surface}:{platform}:{when}:{action}#{slot}")
    } else {
        format!("act:{surface}:{platform}:{when}:{action}")
    }
}

pub fn trigger_slot_id(canonical_trigger: &str, target: Option<&RuleTarget>) -> String {
    let surface = target.and_then(|t| t.surface.as_deref()).unwrap_or("all");
    let platform = target.and_then(|t| t.platform.as_deref()).unwrap_or("all");
    let when = target.and_then(|t| t.when.as_deref()).unwrap_or("global");
    format!("trg:{surface}:{platform}:{when}:{canonical_trigger}")
}

pub fn upsert_entry(doc: &mut KeybindingDocumentV1, mut entry: BindingEntry, now_ms: i64) {
    let prev = doc.entries.get(&entry.id);
    let updated_at_ms = next_updated_at_ms(prev.and_then(|e| e.updated_at_ms), now_ms);
    if let Some(prev_entry) = prev {
        for (k, v) in &prev_entry.extra {
            entry.extra.entry(k.clone()).or_insert_with(|| v.clone());
        }
    }
    entry.updated_at_ms = Some(updated_at_ms);
    entry.deleted = Some(false);
    doc.entries.insert(entry.id.clone(), entry);
}

pub fn delete_entry(doc: &mut KeybindingDocumentV1, id: &str, actor: Option<&str>, now_ms: i64) {
    if let Some(prev) = doc.entries.get_mut(id) {
        prev.updated_at_ms = Some(next_updated_at_ms(prev.updated_at_ms, now_ms));
        prev.deleted = Some(true);
        if let Some(a) = actor {
            prev.actor = Some(a.to_owned());
        }
    }
}
