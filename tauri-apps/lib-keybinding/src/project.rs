use crate::catalog::CORE_ACTIONS;
use crate::grammar::{canonical_step_key, format_step, format_trigger};
use crate::resolver::ROOT_MODE_KEY;
use crate::types::{
    ConcreteAtom, HelpRow, HelpSection, HintItem, LayerKind, PlatformId, ResolvedBinding,
    ResolvedKeymap,
};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

const DOMAIN_ORDER: &[(&str, &str)] = &[
    ("view", "View"),
    ("sidebar", "Sidebar"),
    ("pane", "Panes"),
    ("session", "Sessions"),
    ("composer", "Composer"),
    ("terminal", "Terminal"),
    ("mode", "Modes"),
    ("palette", "Menus & Palette"),
    ("layout", "Layout"),
    ("help", "Help"),
    ("command", "Local Commands"),
];

pub fn project_help(resolved: &ResolvedKeymap, platform: PlatformId) -> Vec<HelpSection> {
    let mut by_action: HashMap<&str, Vec<&ResolvedBinding>> = HashMap::new();
    for binding in &resolved.bindings {
        if binding.action == "ignore" {
            continue;
        }
        by_action
            .entry(binding.action.as_str())
            .or_default()
            .push(binding);
    }

    let mut by_domain: BTreeMap<&str, Vec<HelpRow>> = BTreeMap::new();
    for spec in CORE_ACTIONS {
        if !spec.surfaces.contains(&resolved.surface) {
            continue;
        }
        let list = by_action.get(spec.id).map(Vec::as_slice).unwrap_or(&[]);
        let mut triggers: Vec<String> = Vec::new();
        let mut seen = HashSet::new();
        let mut highest_layer = LayerKind::Defaults;
        let mut when = spec.default_when.to_owned();

        for binding in list {
            let formatted = format_trigger(&binding.steps, binding.mode.as_deref(), platform);
            if seen.insert(formatted.clone()) {
                triggers.push(formatted);
            }
            if binding.layer > highest_layer {
                highest_layer = binding.layer;
            }
            when = binding.when.clone();
        }

        let unbound = triggers.is_empty();
        by_domain.entry(spec.domain).or_default().push(HelpRow {
            action: spec.id.to_owned(),
            title: spec.title.to_owned(),
            triggers,
            when,
            layer: highest_layer,
            unbound,
        });
    }

    let mut sections = Vec::new();
    for (domain, title) in DOMAIN_ORDER {
        if let Some(rows) = by_domain.remove(domain) {
            if !rows.is_empty() {
                sections.push(HelpSection {
                    domain: (*domain).to_owned(),
                    title: (*title).to_owned(),
                    rows,
                });
            }
        }
    }
    sections
}

pub fn project_leader_hints(resolved: &ResolvedKeymap, platform: PlatformId) -> Vec<HintItem> {
    let Some(root_map) = resolved.by_mode.get(ROOT_MODE_KEY) else {
        return Vec::new();
    };
    let leader_prefix = format!("{}>", canonical_step_key(&resolved.leader));
    let mut hints = Vec::new();
    let mut seen = HashSet::new();

    for (trigger_key, stack) in root_map {
        if !trigger_key.starts_with(&leader_prefix) {
            continue;
        }
        let Some(top) = stack.first() else {
            continue;
        };
        if top.action == "ignore" || top.steps.len() != 2 {
            continue;
        }
        let mode_arg = top
            .args
            .as_ref()
            .and_then(|a| a.get("mode"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let dedupe = format!("{}:{mode_arg}", top.action);
        if !seen.insert(dedupe) {
            continue;
        }
        let spec = resolved.catalog.get(top.action.as_str());
        let label = if top.action == "mode.enter" && !mode_arg.is_empty() {
            mode_arg.to_owned()
        } else {
            spec.and_then(|s| s.short_label)
                .or_else(|| spec.map(|s| s.title))
                .unwrap_or(&top.action)
                .to_owned()
        };
        hints.push(HintItem {
            key: format_step(&top.steps[1], platform),
            label,
            action: top.action.clone(),
            args: top.args.clone(),
        });
    }
    hints
}

pub fn project_mode_hints(
    resolved: &ResolvedKeymap,
    mode_id: &str,
    platform: PlatformId,
) -> Vec<HintItem> {
    let Some(mode_map) = resolved.by_mode.get(&mode_id.to_ascii_lowercase()) else {
        return Vec::new();
    };
    let mut hints = Vec::new();
    for stack in mode_map.values() {
        let Some(top) = stack.first() else {
            continue;
        };
        if top.action == "ignore" {
            continue;
        }
        let spec = resolved.catalog.get(top.action.as_str());
        let base = spec.and_then(|s| s.short_label).unwrap_or(&top.action);
        let label = match top
            .args
            .as_ref()
            .and_then(|a| a.get("direction"))
            .and_then(|v| v.as_str())
        {
            Some(dir) => format!("{base} {dir}"),
            None => spec.map_or(top.action.as_str(), |s| s.title).to_owned(),
        };
        hints.push(HintItem {
            key: format_trigger(&top.steps, None, platform),
            label,
            action: top.action.clone(),
            args: top.args.clone(),
        });
    }
    hints
}

pub fn project_host_forward_chords(resolved: &ResolvedKeymap) -> Vec<String> {
    let Some(root_map) = resolved.by_mode.get(ROOT_MODE_KEY) else {
        return Vec::new();
    };
    let mut chords = BTreeSet::new();
    for stack in root_map.values() {
        let Some(top) = stack.first() else {
            continue;
        };
        if top.action == "ignore" || top.steps.len() != 1 {
            continue;
        }
        let step = &top.steps[0];
        if !step.ctrl && !step.alt && !step.super_key {
            continue;
        }
        let mut parts: Vec<String> = Vec::new();
        if step.super_key {
            parts.push("Meta".to_owned());
        }
        if step.ctrl {
            parts.push("Ctrl".to_owned());
        }
        if step.alt {
            parts.push("Alt".to_owned());
        }
        if step.shift {
            parts.push("Shift".to_owned());
        }
        match &step.atom {
            ConcreteAtom::Physical(code) => {
                if let Some(rest) = code.strip_prefix("Key") {
                    if rest.len() == 1 {
                        parts.push(rest.to_ascii_lowercase());
                    } else {
                        continue;
                    }
                } else if let Some(rest) = code.strip_prefix("Digit") {
                    if rest.len() == 1 {
                        parts.push(rest.to_owned());
                    } else {
                        continue;
                    }
                } else if code == "BracketLeft" {
                    parts.push("[".to_owned());
                } else if code == "BracketRight" {
                    parts.push("]".to_owned());
                } else if code == "Backslash" {
                    parts.push("\\".to_owned());
                } else if code == "Tab" {
                    parts.push("Tab".to_owned());
                } else {
                    continue;
                }
            }
            ConcreteAtom::Logical(k) => {
                if k == "tab" {
                    parts.push("Tab".to_owned());
                } else if k.chars().count() == 1 {
                    parts.push(k.to_ascii_lowercase());
                } else {
                    continue;
                }
            }
        }
        chords.insert(parts.join("+"));
    }
    chords.into_iter().collect()
}
