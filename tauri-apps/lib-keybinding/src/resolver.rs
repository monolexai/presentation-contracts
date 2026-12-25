use crate::catalog::{build_catalog_map, CORE_ACTIONS};
use crate::grammar::{
    canonical_step_key, canonical_trigger_key, derive_literal_step, parse_trigger,
    resolve_concrete_step,
};
use crate::schema::KEYBINDING_SCHEMA_V1;
use crate::types::{
    ActionSpec, BindingEntry, ConcreteAtom, ConcreteStep, Diagnostic, DiagnosticCode,
    DiagnosticLevel, KeyAtom, KeybindingDocumentV1, LayerKind, ModeEntry, ParsedStep, PlatformId,
    ResolvedBinding, ResolvedKeymap, ResolvedMode, SurfaceId,
};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

pub const ROOT_MODE_KEY: &str = "";
pub const DEFAULT_LEADER: &str = "ctrl+\\";
pub const DEFAULT_LEADER_TIMEOUT_MS: u64 = 3000;

pub struct ResolveOptions<'a> {
    pub surface: SurfaceId,
    pub platform: PlatformId,
    pub defaults: &'a KeybindingDocumentV1,
    pub shared: Option<&'a KeybindingDocumentV1>,
    pub local: Option<&'a KeybindingDocumentV1>,
    pub catalog: Option<&'a [ActionSpec]>,
}

fn fnv1a(input: &str) -> String {
    let mut hash: u32 = 0x811c_9dc5;
    for b in input.as_bytes() {
        hash ^= u32::from(*b);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    format!("{hash:08x}")
}

fn resolve_leader_step(raw: &str, platform: PlatformId) -> ConcreteStep {
    let parsed = parse_trigger(raw);
    if parsed.steps.len() == 1 {
        if let Some(concrete) = resolve_concrete_step(&parsed.steps[0], platform) {
            return concrete;
        }
    }
    let fallback = parse_trigger(DEFAULT_LEADER);
    fallback
        .steps
        .first()
        .and_then(|s| resolve_concrete_step(s, platform))
        .unwrap_or(ConcreteStep {
            ctrl: true,
            alt: false,
            shift: false,
            super_key: false,
            atom: ConcreteAtom::Logical("\\".to_owned()),
        })
}

fn resolve_mode_def(entry: &ModeEntry, platform: PlatformId) -> ResolvedMode {
    let exit_raw: Vec<String> = match &entry.exit_keys {
        Some(list) if !list.is_empty() => list.clone(),
        _ => vec!["escape".to_owned()],
    };
    let mut exit_steps = Vec::new();
    let mut exit_step_keys = Vec::new();
    for key_text in &exit_raw {
        let parsed = parse_trigger(key_text);
        if parsed.steps.len() == 1 {
            if let Some(concrete) = resolve_concrete_step(&parsed.steps[0], platform) {
                exit_step_keys.push(canonical_step_key(&concrete));
                exit_steps.push(concrete);
            }
        }
    }
    let label = entry
        .label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| entry.id.to_ascii_uppercase());
    ResolvedMode {
        id: entry.id.to_ascii_lowercase(),
        exclusive: entry.exclusive,
        one_shot: entry.one_shot == Some(true),
        timeout_ms: entry.timeout_ms.unwrap_or(0),
        exit_steps,
        exit_step_keys,
        blocked: BTreeSet::new(),
        label,
    }
}

struct ExpandedTrigger {
    mode: Option<String>,
    performable: bool,
    unconsumed: bool,
    variants: Vec<(Vec<ConcreteStep>, Option<u8>)>,
    unknown_tokens: Vec<String>,
}

fn expand_trigger_steps(
    raw_key: &str,
    platform: PlatformId,
    leader: &ConcreteStep,
    leader_literal: Option<&ConcreteStep>,
) -> ExpandedTrigger {
    let parsed = parse_trigger(raw_key);
    if !parsed.unknown_tokens.is_empty() || parsed.steps.is_empty() {
        let tokens = if parsed.unknown_tokens.is_empty() {
            vec![raw_key.to_owned()]
        } else {
            parsed.unknown_tokens
        };
        return ExpandedTrigger {
            mode: parsed.mode,
            performable: parsed.flags.performable,
            unconsumed: parsed.flags.unconsumed,
            variants: Vec::new(),
            unknown_tokens: tokens,
        };
    }

    let mut variants: Vec<(Vec<ConcreteStep>, Option<u8>)> = vec![(Vec::new(), None)];
    for step in &parsed.steps {
        match &step.atom {
            KeyAtom::Leader => {
                for (steps, _) in &mut variants {
                    steps.push(leader.clone());
                }
            }
            KeyAtom::Literal => {
                let Some(lit) = leader_literal else {
                    return ExpandedTrigger {
                        mode: parsed.mode,
                        performable: parsed.flags.performable,
                        unconsumed: parsed.flags.unconsumed,
                        variants: Vec::new(),
                        unknown_tokens: vec!["literal".to_owned()],
                    };
                };
                for (steps, _) in &mut variants {
                    steps.push(lit.clone());
                }
            }
            KeyAtom::DigitRange => {
                let mut next = Vec::new();
                for (steps, _) in &variants {
                    for d in 1u8..=9u8 {
                        let atom = if parsed.flags.physical {
                            KeyAtom::Physical(format!("Digit{d}"))
                        } else {
                            KeyAtom::Logical(d.to_string())
                        };
                        let digit_parsed = ParsedStep {
                            mods: step.mods,
                            atom,
                        };
                        if let Some(concrete) = resolve_concrete_step(&digit_parsed, platform) {
                            let mut cloned = steps.clone();
                            cloned.push(concrete);
                            next.push((cloned, Some(d)));
                        }
                    }
                }
                variants = next;
            }
            _ => {
                let Some(concrete) = resolve_concrete_step(step, platform) else {
                    return ExpandedTrigger {
                        mode: parsed.mode,
                        performable: parsed.flags.performable,
                        unconsumed: parsed.flags.unconsumed,
                        variants: Vec::new(),
                        unknown_tokens: vec![raw_key.to_owned()],
                    };
                };
                for (steps, _) in &mut variants {
                    steps.push(concrete.clone());
                }
            }
        }
    }

    ExpandedTrigger {
        mode: parsed.mode,
        performable: parsed.flags.performable,
        unconsumed: parsed.flags.unconsumed,
        variants,
        unknown_tokens: Vec::new(),
    }
}

fn is_reserved_abort_step(step: &ConcreteStep) -> bool {
    match &step.atom {
        ConcreteAtom::Logical(k) => {
            if !step.ctrl && !step.alt && !step.shift && !step.super_key && k == "escape" {
                return true;
            }
            if step.ctrl && !step.alt && !step.shift && !step.super_key && (k == "c" || k == "d") {
                return true;
            }
            false
        }
        ConcreteAtom::Physical(code) => {
            if !step.ctrl && !step.alt && !step.shift && !step.super_key && code == "Escape" {
                return true;
            }
            if step.ctrl
                && !step.alt
                && !step.shift
                && !step.super_key
                && (code == "KeyC" || code == "KeyD")
            {
                return true;
            }
            false
        }
    }
}

fn target_matches(entry: &BindingEntry, surface: SurfaceId, platform: PlatformId) -> bool {
    let Some(ref target) = entry.target else {
        return true;
    };
    if let Some(ref s) = target.surface {
        if s != "all" && s != surface.as_str() {
            return false;
        }
    }
    if let Some(ref p) = target.platform {
        if p != "all" && p != platform.as_str() {
            return false;
        }
    }
    true
}

fn sort_layer_entries(entries: &BTreeMap<String, BindingEntry>) -> Vec<&BindingEntry> {
    let mut list: Vec<&BindingEntry> = entries.values().collect();
    list.sort_by(|a, b| {
        let ta = a.updated_at_ms.unwrap_or(0);
        let tb = b.updated_at_ms.unwrap_or(0);
        ta.cmp(&tb).then_with(|| a.id.cmp(&b.id))
    });
    list
}

pub fn resolve_keymap(options: ResolveOptions<'_>) -> ResolvedKeymap {
    let surface = options.surface;
    let platform = options.platform;
    let catalog = build_catalog_map(options.catalog.unwrap_or(CORE_ACTIONS));
    let mut diagnostics = Vec::new();

    let mut layers: Vec<(LayerKind, &KeybindingDocumentV1)> =
        vec![(LayerKind::Defaults, options.defaults)];
    if let Some(shared) = options.shared {
        layers.push((LayerKind::Shared, shared));
    }
    if let Some(local) = options.local {
        layers.push((LayerKind::Local, local));
    }

    for (layer, doc) in &layers {
        if !doc.schema.is_empty() && doc.schema != KEYBINDING_SCHEMA_V1 {
            diagnostics.push(Diagnostic {
                level: DiagnosticLevel::Info,
                code: DiagnosticCode::NewerSchema,
                message: format!("Schema {} loaded best-effort", doc.schema),
                layer: *layer,
                entry_id: None,
                key: None,
                action: None,
            });
        }
    }

    let mut leader_raw = DEFAULT_LEADER.to_owned();
    let mut leader_timeout_ms = DEFAULT_LEADER_TIMEOUT_MS;
    let mut preset = "monolex".to_owned();
    for (_, doc) in &layers {
        if let Some(ref prefs) = doc.prefs {
            if let Some(ref l) = prefs.leader {
                if !l.value.is_empty() {
                    leader_raw = l.value.clone();
                }
            }
            if let Some(ref t) = prefs.leader_timeout_ms {
                if t.value > 0 {
                    leader_timeout_ms = t.value;
                }
            }
            if let Some(ref p) = prefs.preset {
                if !p.value.is_empty() {
                    preset = p.value.clone();
                }
            }
        }
    }

    let leader = resolve_leader_step(&leader_raw, platform);
    let leader_literal = Some(derive_literal_step(&leader));

    let mut modes: BTreeMap<String, ResolvedMode> = BTreeMap::new();
    for (_, doc) in &layers {
        if let Some(ref doc_modes) = doc.modes {
            for raw_mode in doc_modes.values() {
                let id = raw_mode.id.to_ascii_lowercase();
                if raw_mode.deleted == Some(true) {
                    modes.remove(&id);
                } else {
                    modes.insert(id, resolve_mode_def(raw_mode, platform));
                }
            }
        }
    }

    let mut by_mode: BTreeMap<String, BTreeMap<String, Vec<ResolvedBinding>>> = BTreeMap::new();

    for (layer, doc) in &layers {
        for entry in sort_layer_entries(&doc.entries) {
            if entry.deleted == Some(true) {
                continue;
            }
            if !target_matches(entry, surface, platform) {
                continue;
            }

            let expanded = expand_trigger_steps(
                &entry.key,
                platform,
                &leader,
                leader_literal.as_ref(),
            );
            if !expanded.unknown_tokens.is_empty() || expanded.variants.is_empty() {
                diagnostics.push(Diagnostic {
                    level: DiagnosticLevel::Warning,
                    code: DiagnosticCode::UnknownKey,
                    message: format!("Unrecognized key token in {}", entry.key),
                    layer: *layer,
                    entry_id: Some(entry.id.clone()),
                    key: Some(entry.key.clone()),
                    action: Some(entry.action.clone()),
                });
                continue;
            }

            let mode_key = expanded
                .mode
                .clone()
                .unwrap_or_else(|| ROOT_MODE_KEY.to_owned());
            let mode_map = by_mode.entry(mode_key).or_default();
            let spec = catalog.get(entry.action.as_str());
            let when = entry
                .target
                .as_ref()
                .and_then(|t| t.when.clone())
                .unwrap_or_else(|| spec.map_or("global", |s| s.default_when).to_owned());

            if entry.action == "unbind" {
                let only_action = entry
                    .args
                    .as_ref()
                    .and_then(|a| a.get("action"))
                    .and_then(Value::as_str);
                for (steps, _) in &expanded.variants {
                    let trigger_key = canonical_trigger_key(steps);
                    if let Some(stack) = mode_map.get_mut(&trigger_key) {
                        stack.retain(|existing| {
                            if existing.layer == *layer {
                                return true;
                            }
                            let scope_match = when == "global" || existing.when == when;
                            let action_match =
                                only_action.is_none_or(|a| existing.action == a);
                            !(scope_match && action_match)
                        });
                        if stack.is_empty() {
                            mode_map.remove(&trigger_key);
                        }
                    }
                    if let (Some(ref mode_id), None) = (&expanded.mode, only_action) {
                        if let Some(m) = modes.get_mut(mode_id) {
                            m.blocked.insert(trigger_key);
                        }
                    }
                }
                continue;
            }

            if entry.action != "ignore" && spec.is_none() {
                diagnostics.push(Diagnostic {
                    level: DiagnosticLevel::Info,
                    code: DiagnosticCode::UnknownAction,
                    message: format!(
                        "Unknown action {} skipped on {}",
                        entry.action,
                        surface.as_str()
                    ),
                    layer: *layer,
                    entry_id: Some(entry.id.clone()),
                    key: Some(entry.key.clone()),
                    action: Some(entry.action.clone()),
                });
                continue;
            }

            for (steps, digit_index) in expanded.variants {
                if steps.len() > 1 && steps.last().is_some_and(is_reserved_abort_step) {
                    diagnostics.push(Diagnostic {
                        level: DiagnosticLevel::Warning,
                        code: DiagnosticCode::ReservedChordKey,
                        message: format!("Reserved abort key in sequence {}", entry.key),
                        layer: *layer,
                        entry_id: Some(entry.id.clone()),
                        key: Some(entry.key.clone()),
                        action: Some(entry.action.clone()),
                    });
                    continue;
                }

                let step_keys: Vec<String> = steps.iter().map(canonical_step_key).collect();
                let trigger_key = step_keys.join(">");
                let stack = mode_map.entry(trigger_key.clone()).or_default();

                if !expanded.performable && entry.action != "ignore" {
                    if let Some(dup) = stack.iter().find(|existing| {
                        existing.layer == *layer
                            && existing.when == when
                            && !existing.performable
                            && existing.action != entry.action
                    }) {
                        diagnostics.push(Diagnostic {
                            level: DiagnosticLevel::Warning,
                            code: DiagnosticCode::DuplicateBinding,
                            message: format!(
                                "{trigger_key} bound to both {} and {} in {}",
                                dup.action,
                                entry.action,
                                layer.as_str()
                            ),
                            layer: *layer,
                            entry_id: Some(entry.id.clone()),
                            key: Some(trigger_key.clone()),
                            action: Some(entry.action.clone()),
                        });
                    }
                }

                let args = match (digit_index, &entry.args) {
                    (Some(d), Some(existing)) => {
                        let mut m = existing.clone();
                        m.insert("index".to_owned(), Value::from(d));
                        Some(m)
                    }
                    (Some(d), None) => {
                        let mut m = Map::new();
                        m.insert("index".to_owned(), Value::from(d));
                        Some(m)
                    }
                    (None, Some(existing)) => Some(existing.clone()),
                    (None, None) => None,
                };

                let id = match digit_index {
                    Some(d) => format!("{}#{d}", entry.id),
                    None => entry.id.clone(),
                };

                let resolved = ResolvedBinding {
                    id,
                    layer: *layer,
                    mode: expanded.mode.clone(),
                    steps,
                    step_keys,
                    trigger_key,
                    when: when.clone(),
                    action: entry.action.clone(),
                    args,
                    performable: expanded.performable,
                    unconsumed: expanded.unconsumed,
                };
                stack.insert(0, resolved);
            }
        }
    }

    let mut prefixes_by_mode: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut all_bindings: Vec<ResolvedBinding> = Vec::new();

    for (mode_key, mode_map) in &by_mode {
        let mut prefixes = BTreeSet::new();
        for stack in mode_map.values() {
            for binding in stack {
                all_bindings.push(binding.clone());
                if binding.step_keys.len() > 1 {
                    for i in 1..binding.step_keys.len() {
                        prefixes.insert(binding.step_keys[..i].join(">"));
                    }
                }
            }
        }
        for (trigger_key, stack) in mode_map {
            if prefixes.contains(trigger_key) {
                if let Some(top) = stack.first() {
                    diagnostics.push(Diagnostic {
                        level: DiagnosticLevel::Warning,
                        code: DiagnosticCode::PrefixConflict,
                        message: format!(
                            "{trigger_key} is both a single binding and a sequence prefix"
                        ),
                        layer: top.layer,
                        entry_id: None,
                        key: Some(trigger_key.clone()),
                        action: Some(top.action.clone()),
                    });
                }
            }
        }
        prefixes_by_mode.insert(mode_key.clone(), prefixes);
    }

    let mut lines: Vec<String> = all_bindings
        .iter()
        .map(|b| {
            format!(
                "{}|{}|{}|{}|{}|{}|{}",
                b.mode.as_deref().unwrap_or(""),
                b.trigger_key,
                b.when,
                b.action,
                b.layer.as_str(),
                u8::from(b.performable),
                u8::from(b.unconsumed)
            )
        })
        .collect();
    lines.sort();
    let hash = fnv1a(&format!("{leader_raw}\n{}", lines.join("\n")));

    ResolvedKeymap {
        surface,
        platform,
        leader,
        leader_raw,
        leader_literal,
        leader_timeout_ms,
        preset,
        modes,
        bindings: all_bindings,
        by_mode,
        prefixes_by_mode,
        catalog,
        diagnostics,
        hash,
    }
}
