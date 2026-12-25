use crate::Color;
use lib_theme::surface::SurfaceTheme;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleSpec { pub id: &'static str, pub legacy: Option<&'static str> }

pub const ROLES: &[RoleSpec] = &[
    RoleSpec { id: "ui.background", legacy: None },
    RoleSpec { id: "ui.cursor", legacy: None },
    RoleSpec { id: "ui.text.primary", legacy: Some("text") },
    RoleSpec { id: "ui.text.secondary", legacy: Some("muted") },
    RoleSpec { id: "ui.text.tertiary", legacy: Some("dim") },
    RoleSpec { id: "ui.accent", legacy: Some("accent") },
    RoleSpec { id: "ui.border", legacy: Some("borderMuted") },
    RoleSpec { id: "ui.border.focus", legacy: Some("borderAccent") },
    RoleSpec { id: "ui.selection.foreground", legacy: Some("selectedText") },
    RoleSpec { id: "ui.selection.background", legacy: Some("selectedBg") },
    RoleSpec { id: "ui.success", legacy: Some("success") },
    RoleSpec { id: "ui.error", legacy: Some("error") },
    RoleSpec { id: "ui.scrollbar.track", legacy: Some("scrollbarTrack") },
    RoleSpec { id: "ui.scrollbar.thumb", legacy: Some("scrollbarThumb") },
    RoleSpec { id: "composer.border.off", legacy: Some("thinkingOff") },
    RoleSpec { id: "composer.border.minimal", legacy: Some("thinkingMinimal") },
    RoleSpec { id: "composer.border.low", legacy: Some("thinkingLow") },
    RoleSpec { id: "composer.border.medium", legacy: Some("thinkingMedium") },
    RoleSpec { id: "composer.border.high", legacy: Some("thinkingHigh") },
    RoleSpec { id: "composer.border.xhigh", legacy: Some("thinkingXhigh") },
    RoleSpec { id: "composer.border.max", legacy: Some("thinkingMax") },
    RoleSpec { id: "composer.border.bash", legacy: Some("bashMode") },
    RoleSpec { id: "composer.background", legacy: Some("composerBg") },
    RoleSpec { id: "message.user.background", legacy: Some("userMessageBg") },
    RoleSpec { id: "state.working", legacy: None },
    RoleSpec { id: "state.current", legacy: None },
    RoleSpec { id: "state.complete", legacy: Some("success") },
    RoleSpec { id: "state.attention", legacy: None },
    RoleSpec { id: "state.interrupted", legacy: Some("error") },
    RoleSpec { id: "state.ready", legacy: Some("muted") },
    RoleSpec { id: "state.unavailable", legacy: Some("muted") },
    RoleSpec { id: "code.background", legacy: None },
    RoleSpec { id: "code.keyword", legacy: None },
    RoleSpec { id: "code.string", legacy: None },
    RoleSpec { id: "code.number", legacy: None },
    RoleSpec { id: "code.function", legacy: None },
    RoleSpec { id: "code.type", legacy: None },
    RoleSpec { id: "code.attribute", legacy: None },
    RoleSpec { id: "code.comment", legacy: None },
    RoleSpec { id: "code.punctuation", legacy: None },
    RoleSpec { id: "code.diff.add.background", legacy: None },
    RoleSpec { id: "code.diff.remove.background", legacy: None },
    RoleSpec { id: "code.diff.add.word.background", legacy: None },
    RoleSpec { id: "code.diff.remove.word.background", legacy: None },
    RoleSpec { id: "code.diff.remove.text", legacy: None },
];

pub fn known(name: &str) -> bool { ROLES.iter().any(|role| role.id == name) }
pub fn legacy(name: &str) -> impl Iterator<Item = &'static str> + '_ {
    ROLES.iter().filter(move |role| role.legacy == Some(name)).map(|role| role.id)
}

pub fn surface_defaults(theme: &SurfaceTheme) -> BTreeMap<String, Color> {
    let r = theme.roles;
    let values = [
        ("ui.background", theme.background), ("ui.cursor", theme.cursor),
        ("ui.text.primary", r.text), ("ui.text.secondary", r.muted),
        ("ui.text.tertiary", r.dim), ("ui.accent", r.accent),
        ("ui.border", r.border), ("ui.border.focus", r.accent),
        ("ui.selection.foreground", r.selected_text), ("ui.selection.background", r.selection),
        ("ui.success", r.success), ("ui.error", r.error),
        ("ui.scrollbar.track", r.border), ("ui.scrollbar.thumb", r.dim),
        ("composer.border.off", r.border), ("composer.border.minimal", r.muted),
        ("composer.border.low", r.working), ("composer.border.medium", r.current),
        ("composer.border.high", r.keyword),
        ("composer.border.xhigh", lib_theme::mix_in_oklab(r.keyword, r.text, 0.18)),
        ("composer.border.max", lib_theme::mix_in_oklab(r.keyword, r.text, 0.35)),
        ("composer.border.bash", r.success),
        ("state.working", r.working), ("state.current", r.current),
        ("state.complete", r.success), ("state.attention", r.warning),
        ("state.interrupted", r.error), ("state.ready", r.muted), ("state.unavailable", r.muted),
        ("code.background", r.code_background), ("code.keyword", r.keyword),
        ("code.string", r.string), ("code.number", r.number), ("code.function", r.function),
        ("code.type", r.type_name), ("code.attribute", r.attribute), ("code.comment", r.comment),
        ("code.punctuation", r.punctuation), ("code.diff.add.background", r.diff_add_background),
        ("code.diff.remove.background", r.diff_remove_background),
        ("code.diff.add.word.background", r.diff_add_word_background),
        ("code.diff.remove.word.background", r.diff_remove_word_background),
        ("code.diff.remove.text", r.diff_remove_text),
    ];
    let mut result: BTreeMap<_, _> = values.into_iter().map(|(id, rgb)| (id.into(), Color::Rgb(rgb))).collect();
    result.insert("composer.background".into(), Color::Terminal);
    result.insert("message.user.background".into(), Color::Terminal);
    result
}

pub fn contract() -> serde_json::Value {
    serde_json::json!({
        "schema": "monolex.presentation-contract.v1", "documentSchema": crate::SCHEMA,
        "roles": ROLES, "maxDocumentBytes": crate::MAX_DOCUMENT_BYTES,
        "maxThemeBytes": crate::MAX_THEME_BYTES, "maxBaseHops": crate::MAX_BASE_HOPS,
        "maxAliasLevels": crate::MAX_ALIAS_LEVELS, "maxVisits": crate::MAX_VISITS,
        "colorDepths": ["auto", "truecolor", "256", "16", "plain"],
        "compactPolicies": ["recent", "configured"],
        "nativeDefaults": {
            "schema": "monolex.presentation-defaults.v1", "surface": "native",
            "appearance": {"theme": "builtin:terminal", "colorDepth": "auto", "roles": {}, "runtimeColors": {}},
            "navigation": {"new": {"groups": ["shell", "leashed", "unleashed"], "compact": "recent", "ranks": {}}}
        }
    })
}
