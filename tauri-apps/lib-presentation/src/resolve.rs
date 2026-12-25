use crate::{document::{self, BadgeOverride, RuntimeOverrides, RoleOverrides}, navigation::{self, Offer}, roles, Code, Color, ColorDepth, CompactPolicy, Diagnostic, Document, Field, ThemeSelection, MAX_ALIAS_LEVELS, MAX_VISITS};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LayerKind { Base, Legacy, User, Preview }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Origin {
    pub layer: LayerKind,
    pub source: String,
    pub revision: String,
    pub path: String,
    pub reset: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Effective<T> { pub value: T, pub origin: Origin }
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedColor {
    pub base: Color,
    pub requested: Color,
    pub value: Color,
    pub origin: Origin,
    pub references: Vec<String>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Measurement { Known { ratio: f64 }, Unmeasured }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Badge {
    pub foreground: ResolvedColor,
    pub background: ResolvedColor,
    pub contrast: Measurement,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RuntimeDefault { pub foreground: Color, pub background: Color }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Base {
    pub theme_ref: String,
    pub source: String,
    pub revision: String,
    pub color_depth: ColorDepth,
    pub roles: BTreeMap<String, Color>,
    pub runtimes: BTreeMap<String, RuntimeDefault>,
    pub groups: Vec<Option<String>>,
    pub compact: CompactPolicy,
    pub offers: Vec<Offer>,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Context {
    pub physical_palette: BTreeMap<u8, u32>,
    pub terminal_foreground: Option<u32>,
    pub terminal_background: Option<u32>,
    pub projection_key: String,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Layer {
    pub kind: LayerKind,
    pub source: String,
    pub revision: String,
    pub document: Document,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub revision: String,
    pub theme_ref: String,
    pub color_depth: Effective<ColorDepth>,
    pub roles: BTreeMap<String, ResolvedColor>,
    pub runtimes: BTreeMap<String, Badge>,
    pub groups: Effective<Vec<Option<String>>>,
    pub compact: Effective<CompactPolicy>,
    pub ranks: BTreeMap<String, Effective<u16>>,
    pub offer_order: Vec<usize>,
    pub diagnostics: Vec<Diagnostic>,
}

impl Layer {
    fn origin(&self, path: String, reset: bool) -> Origin {
        Origin { layer: self.kind, source: self.source.clone(), revision: self.revision.clone(), path, reset }
    }
}
impl Base {
    fn origin(&self, path: String) -> Origin {
        Origin { layer: LayerKind::Base, source: self.source.clone(), revision: self.revision.clone(), path, reset: false }
    }
}

pub fn select_theme(factory: &ThemeSelection, layers: &[Layer]) -> Result<Effective<ThemeSelection>, Diagnostic> {
    factory.validate("/factory/theme")?;
    validate_layers(layers)?;
    let mut chosen = Effective { value: factory.clone(), origin: Origin {
        layer: LayerKind::Base, source: "factory".into(), revision: String::new(), path: "/appearance/theme".into(), reset: false,
    }};
    for layer in layers {
        apply(&mut chosen, &layer.document.appearance.theme, factory, layer, "/appearance/theme");
    }
    Ok(chosen)
}

fn validate_layers(layers: &[Layer]) -> Result<(), Diagnostic> {
    let mut previous = LayerKind::Legacy;
    for layer in layers {
        if layer.kind == LayerKind::Base || layer.kind < previous {
            return Err(Diagnostic::new(Code::InvalidValue, "/layers", "expected legacy, user, then preview layers"));
        }
        previous = layer.kind;
        layer.document.validate()?;
    }
    Ok(())
}

fn apply<T: Clone>(current: &mut Effective<T>, value: &Field<T>, base: &T, layer: &Layer, path: &str) {
    match value {
        Field::Inherit => {}
        Field::Reset => *current = Effective { value: base.clone(), origin: layer.origin(path.into(), true) },
        Field::Value(value) => *current = Effective { value: value.clone(), origin: layer.origin(path.into(), false) },
    }
}

type Colors = BTreeMap<String, Effective<Color>>;
type RuntimeColors = BTreeMap<String, (Effective<Color>, Effective<Color>)>;

pub fn resolve(base: &Base, layers: &[Layer], context: &Context) -> Result<Snapshot, Diagnostic> {
    validate_layers(layers)?;
    ThemeSelection::Named(base.theme_ref.clone()).validate("/base/themeRef")?;
    if !base.theme_ref.contains(':') || base.roles.len() != roles::ROLES.len()
        || roles::ROLES.iter().any(|role| !base.roles.contains_key(role.id)) {
        return Err(Diagnostic::new(Code::InvalidBase, "/base/roles", "base must supply every canonical role and a qualified theme identity"));
    }
    let mut colors = Colors::new();
    for (id, value) in &base.roles {
        document::validate_color(value, false, id)?;
        colors.insert(id.clone(), Effective { value: value.clone(), origin: base.origin(format!("/roles/{id}")) });
    }
    let base_colors = colors.clone();
    let mut runtimes = RuntimeColors::new();
    for (id, value) in &base.runtimes {
        if !document::valid_id(id) { return Err(Diagnostic::new(Code::InvalidBase, "/base/runtimes", "invalid source runtime id")); }
        document::validate_color(&value.foreground, false, id)?;
        document::validate_color(&value.background, false, id)?;
        runtimes.insert(id.clone(), (
            Effective { value: value.foreground.clone(), origin: base.origin(format!("/runtimeColors/{id}/foreground")) },
            Effective { value: value.background.clone(), origin: base.origin(format!("/runtimeColors/{id}/background")) },
        ));
    }
    let base_runtimes = runtimes.clone();
    let mut depth = Effective { value: base.color_depth, origin: base.origin("/colorDepth".into()) };
    let mut groups = Effective { value: base.groups.clone(), origin: base.origin("/navigation/new/groups".into()) };
    let mut compact = Effective { value: base.compact, origin: base.origin("/navigation/new/compact".into()) };
    let mut ranks: BTreeMap<_, _> = base.offers.iter().map(|offer| (offer.key.clone(), Effective {
        value: offer.rank, origin: base.origin(format!("/navigation/new/ranks/{}", offer.key)),
    })).collect();
    let mut diagnostics = Vec::new();
    for layer in layers {
        let appearance = &layer.document.appearance;
        apply(&mut depth, &appearance.color_depth, &base.color_depth, layer, "/appearance/colorDepth");
        overlay(&mut colors, &mut runtimes, &base_colors, &base_runtimes, &appearance.roles, &appearance.runtime_colors, layer, "/appearance", &mut diagnostics);
        if let Some(scope) = appearance.by_theme.get(&base.theme_ref) {
            let path = format!("/appearance/byTheme/{}", crate::strict_json::escape(&base.theme_ref));
            if let Some(scope) = scope {
                overlay(&mut colors, &mut runtimes, &base_colors, &base_runtimes, &scope.roles, &scope.runtime_colors, layer, &path, &mut diagnostics);
            } else {
                for (id, value) in &mut colors { *value = Effective { value: base_colors[id].value.clone(), origin: layer.origin(format!("{path}/roles/{id}"), true) }; }
                for (id, (fg, bg)) in &mut runtimes {
                    fg.value = base_runtimes[id].0.value.clone(); fg.origin = layer.origin(format!("{path}/runtimeColors/{id}/foreground"), true);
                    bg.value = base_runtimes[id].1.value.clone(); bg.origin = layer.origin(format!("{path}/runtimeColors/{id}/background"), true);
                }
            }
        }
        let new = &layer.document.navigation.new;
        match &new.groups {
            Field::Inherit => {}
            Field::Reset => groups = Effective { value: base.groups.clone(), origin: layer.origin("/navigation/new/groups".into(), true) },
            Field::Value(preferred) => {
                let mut value: Vec<Option<String>> = Vec::new();
                for id in preferred {
                    let group = Some(id.clone());
                    if base.groups.contains(&group) || base.offers.iter().any(|offer| offer.group == group) { value.push(group); }
                    else { diagnostics.push(dormant("/navigation/new/groups", id)); }
                }
                for group in base.groups.iter().chain(base.offers.iter().map(|offer| &offer.group)) {
                    if !value.contains(group) { value.push(group.clone()); }
                }
                groups = Effective { value, origin: layer.origin("/navigation/new/groups".into(), false) };
            }
        }
        apply(&mut compact, &new.compact, &base.compact, layer, "/navigation/new/compact");
        for (id, rank) in &new.ranks {
            let path = format!("/navigation/new/ranks/{}", crate::strict_json::escape(id));
            if let Some(current) = ranks.get_mut(id) {
                let original = base.offers.iter().find(|offer| &offer.key == id).expect("rank came from source").rank;
                *current = Effective { value: rank.unwrap_or(original), origin: layer.origin(path, rank.is_none()) };
            } else { diagnostics.push(dormant(&path, id)); }
        }
    }
    let mut visits = 0;
    let mut resolved = BTreeMap::new();
    for (id, color) in &colors {
        let (value, references) = follow(&color.value, &colors, &mut BTreeSet::new(), &mut visits, 0)?;
        let (original, _) = follow(&base_colors[id].value, &base_colors, &mut BTreeSet::new(), &mut visits, 0)?;
        resolved.insert(id.clone(), ResolvedColor { base: original, requested: color.value.clone(), value, origin: color.origin.clone(), references });
    }
    let mut badges = BTreeMap::new();
    for (id, (foreground, background)) in runtimes {
        let color = |current: Effective<Color>, original: &Color, visits: &mut usize| -> Result<ResolvedColor, Diagnostic> {
            let (value, references) = follow(&current.value, &colors, &mut BTreeSet::new(), visits, 0)?;
            let (original, _) = follow(original, &base_colors, &mut BTreeSet::new(), visits, 0)?;
            Ok(ResolvedColor { base: original, requested: current.value, value, origin: current.origin, references })
        };
        let bg = color(background, &base.runtimes[&id].background, &mut visits)?;
        let mut fg = color(foreground, &base.runtimes[&id].foreground, &mut visits)?;
        if fg.value == Color::Auto {
            if let Some(rgb) = rgb(&bg.value, true, context) {
                fg.value = Color::Rgb(if lib_theme::surface::contrast(0, rgb) >= lib_theme::surface::contrast(0xffffff, rgb) { 0 } else { 0xffffff });
            } else {
                fg.value = fg.base.clone();
                diagnostics.push(Diagnostic::new(Code::UnmeasuredContrast, format!("/runtimeColors/{id}"), "auto ink uses the source fallback; actual terminal background RGB is unmeasured"));
            }
        }
        let contrast = match (rgb(&fg.value, false, context), rgb(&bg.value, true, context)) {
            (Some(fg_rgb), Some(bg_rgb)) => {
                let ratio = lib_theme::surface::contrast(fg_rgb, bg_rgb);
                if ratio < 4.5 && (fg.origin.layer >= LayerKind::User || bg.origin.layer >= LayerKind::User) {
                    diagnostics.push(Diagnostic::new(Code::LowContrast, format!("/runtimeColors/{id}"), format!("requested badge pair has contrast {ratio:.2}:1; explicit colors retained")));
                }
                Measurement::Known { ratio }
            }
            _ => Measurement::Unmeasured,
        };
        badges.insert(id, Badge { foreground: fg, background: bg, contrast });
    }
    let effective_ranks = ranks.iter().map(|(id, rank)| (id.clone(), rank.value)).collect();
    let offer_order = navigation::order(&base.offers, &groups.value, &effective_ranks)?;
    let identity = serde_json::to_vec(&(base, layers, context)).map_err(|error| Diagnostic::new(Code::InvalidValue, "/context", error.to_string()))?;
    Ok(Snapshot { revision: crate::revision(&identity), theme_ref: base.theme_ref.clone(), color_depth: depth, roles: resolved, runtimes: badges, groups, compact, ranks, offer_order, diagnostics })
}

#[allow(clippy::too_many_arguments)]
fn overlay(colors: &mut Colors, runtimes: &mut RuntimeColors, base: &Colors, runtime_base: &RuntimeColors,
    roles: &RoleOverrides, runtime_colors: &RuntimeOverrides, layer: &Layer, path: &str, diagnostics: &mut Vec<Diagnostic>) {
    for (id, value) in roles {
        let Some(original) = base.get(id) else { continue };
        colors.insert(id.clone(), Effective { value: value.clone().unwrap_or_else(|| original.value.clone()), origin: layer.origin(format!("{path}/roles/{id}"), value.is_none()) });
    }
    for (id, value) in runtime_colors {
        let path = format!("{path}/runtimeColors/{}", crate::strict_json::escape(id));
        let Some((fg, bg)) = runtimes.get_mut(id) else { diagnostics.push(dormant(&path, id)); continue };
        let original = &runtime_base[id];
        match value {
            None => {
                *fg = Effective { value: original.0.value.clone(), origin: layer.origin(format!("{path}/foreground"), true) };
                *bg = Effective { value: original.1.value.clone(), origin: layer.origin(format!("{path}/background"), true) };
            }
            Some(BadgeOverride { foreground, background }) => {
                apply(fg, foreground, &original.0.value, layer, &format!("{path}/foreground"));
                apply(bg, background, &original.1.value, layer, &format!("{path}/background"));
            }
        }
    }
}

fn dormant(path: &str, id: &str) -> Diagnostic {
    Diagnostic::new(Code::DormantPreference, path, format!("{id} is absent from this source; preference retained without creating an action"))
}
fn follow(color: &Color, roles: &Colors, stack: &mut BTreeSet<String>, visits: &mut usize, depth: usize) -> Result<(Color, Vec<String>), Diagnostic> {
    *visits += 1;
    if *visits > MAX_VISITS { return Err(Diagnostic::new(Code::VisitLimit, "/roles", "alias visit budget exceeded")); }
    let Color::Alias(id) = color else { return Ok((color.clone(), Vec::new())) };
    if stack.contains(id) { return Err(Diagnostic::new(Code::AliasCycle, format!("/roles/{id}"), "cyclic semantic color alias")); }
    if depth >= MAX_ALIAS_LEVELS { return Err(Diagnostic::new(Code::DepthLimit, format!("/roles/{id}"), "alias chain exceeds 64 levels")); }
    let target = roles.get(id).ok_or_else(|| Diagnostic::new(Code::MissingReference, format!("/roles/{id}"), "semantic color reference is missing"))?;
    stack.insert(id.clone());
    let (value, mut chain) = follow(&target.value, roles, stack, visits, depth + 1)?;
    stack.remove(id);
    chain.insert(0, id.clone());
    Ok((value, chain))
}
fn rgb(color: &Color, background: bool, context: &Context) -> Option<u32> {
    match color {
        Color::Rgb(value) => Some(*value),
        Color::Ansi(index) => context.physical_palette.get(index).copied(),
        Color::Terminal => if background { context.terminal_background } else { context.terminal_foreground },
        _ => None,
    }
}

pub struct SnapshotSlot {
    committed: Arc<Snapshot>,
    preview: Option<Arc<Snapshot>>,
    request: u64,
    pub diagnostic: Option<Diagnostic>,
}
impl SnapshotSlot {
    pub fn new(fallback: Snapshot) -> Self { Self { committed: Arc::new(fallback), preview: None, request: 0, diagnostic: None } }
    pub fn begin(&mut self) -> Result<u64, Diagnostic> {
        self.request = self.request.checked_add(1).ok_or_else(|| Diagnostic::new(Code::InvalidValue, "/generation", "presentation generation exhausted"))?;
        Ok(self.request)
    }
    pub fn publish(&mut self, request: u64, value: Result<Snapshot, Diagnostic>) -> bool {
        if request != self.request { return false; }
        match value {
            Ok(value) => { self.committed = Arc::new(value); self.diagnostic = None; }
            Err(error) => self.diagnostic = Some(error),
        }
        true
    }
    pub fn preview(&mut self, value: Snapshot) { self.preview = Some(Arc::new(value)); }
    pub fn cancel_preview(&mut self) { self.preview = None; }
    pub fn current(&self) -> Arc<Snapshot> { self.preview.as_ref().unwrap_or(&self.committed).clone() }
    pub fn committed(&self) -> Arc<Snapshot> { self.committed.clone() }
}
