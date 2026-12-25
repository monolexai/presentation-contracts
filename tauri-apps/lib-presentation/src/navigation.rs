use crate::{document::valid_id, Code, CompactPolicy, Diagnostic};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Offer {
    pub key: String,
    pub group: Option<String>,
    pub rank: u16,
}

pub fn order(offers: &[Offer], groups: &[Option<String>], ranks: &BTreeMap<String, u16>) -> Result<Vec<usize>, Diagnostic> {
    let mut keys = BTreeSet::new();
    for offer in offers {
        if !valid_id(&offer.key) || !offer.key.contains(':') || !keys.insert(&offer.key)
            || offer.group.as_ref().is_some_and(|group| !valid_id(group)) {
            return Err(Diagnostic::new(Code::InvalidBase, "/offers", "source placement keys must be stable and unique"));
        }
    }
    let mut group_order = groups.to_vec();
    for offer in offers {
        if !group_order.contains(&offer.group) { group_order.push(offer.group.clone()); }
    }
    let mut indices: Vec<_> = (0..offers.len()).collect();
    indices.sort_by_key(|&index| {
        let offer = &offers[index];
        (group_order.iter().position(|group| group == &offer.group).unwrap_or(usize::MAX),
         ranks.get(&offer.key).copied().unwrap_or(offer.rank), offer.rank, &offer.key)
    });
    Ok(indices)
}

pub fn attention_rank(mark: &str) -> Option<u8> {
    match mark {
        "blocked" => Some(4),
        "interrupted" => Some(3),
        "ended" => Some(2),
        "working" => Some(1),
        _ => None,
    }
}

pub const BLOCKED_WORDS: &str = "needs you";

pub fn loose_section(has_runtime: bool, conflict: bool) -> &'static str {
    if has_runtime && !conflict { "live" } else { "terminals" }
}

pub fn sidebar_sections(terminals: usize, references: usize, offers: usize, matching_offers: usize,
    workspace: bool, searching: bool) -> Vec<&'static str> {
    let mut sections = vec!["live"];
    if terminals > 0 { sections.push("terminals"); }
    if workspace { sections.push("memo"); }
    if references > 0 { sections.push("references"); }
    if workspace || (offers > 0 && (!searching || matching_offers > 0)) { sections.push("new"); }
    sections
}

pub fn held_mark<'a>(held: &'a str, mark: &'a str, observed: &str) -> &'a str {
    if let Some(rank) = attention_rank(mark) {
        if attention_rank(held).is_none_or(|most| rank > most) { return mark; }
    }
    if attention_rank(held).is_some() { return held; }
    if held == "idle" || !matches!(observed, "unknown" | "gone") { "idle" } else { "unknown" }
}

pub fn sidebar_count(kind: &str, count: usize) -> Option<usize> {
    (matches!(kind, "group" | "folder" | "tag") && count > 0).then_some(count)
}

pub fn quiet_mark(mark: &str) -> bool {
    matches!(mark, "unknown" | "idle")
}

pub fn mark_word(mark: &str) -> &str {
    match mark {
        "blocked" => BLOCKED_WORDS,
        "ended" => "turn ended",
        _ => mark,
    }
}

pub fn stable_order(ranks: &[usize]) -> Vec<usize> {
    let mut indices: Vec<_> = (0..ranks.len()).collect();
    indices.sort_by_key(|&index| ranks[index]);
    indices
}

pub fn bracket_order(groups: &[Option<&str>]) -> Vec<usize> {
    let mut indices: Vec<_> = groups.iter().enumerate()
        .filter(|(_, group)| group.is_none()).map(|(index, _)| index).collect();
    let mut seen = Vec::new();
    for group in groups.iter().flatten() {
        if !seen.contains(group) { seen.push(*group); }
    }
    for group in seen {
        indices.extend(groups.iter().enumerate()
            .filter(|(_, candidate)| **candidate == Some(group)).map(|(index, _)| index));
    }
    indices
}

pub fn session_title(title: &str, flavor: &str, native_id: &str) -> String {
    if !title.is_empty() { return title.to_owned(); }
    let short: String = native_id.chars().take(8).collect();
    format!("{flavor} {short}").trim().to_owned()
}

pub fn short_id(native_id: &str) -> String {
    let tail: Vec<char> = native_id.chars().filter(char::is_ascii_alphanumeric).rev().take(4).collect();
    tail.into_iter().rev().collect()
}

pub fn compact(full: &[usize], priorities: &[usize], limit: usize, policy: CompactPolicy) -> Vec<usize> {
    let mut result = Vec::new();
    if policy == CompactPolicy::Recent {
        for index in priorities {
            if full.contains(index) && !result.contains(index) { result.push(*index); }
        }
    }
    for index in full {
        if !result.contains(index) { result.push(*index); }
    }
    result.truncate(limit);
    result
}

pub fn compact_in_list_order(full: &[usize], priorities: &[usize], limit: usize, policy: CompactPolicy) -> Vec<usize> {
    let kept = compact(full, priorities, limit, policy);
    full.iter().copied().filter(|index| kept.contains(index)).collect()
}

pub fn folded_now(folded: bool, searching: bool) -> bool {
    folded && !searching
}
