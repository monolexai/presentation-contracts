use crate::{document::known_or_default, revision, strict_json, Code, Diagnostic};
use serde::{de::DeserializeOwned, Deserialize, Deserializer, Serialize};
use serde_json::Value;
use std::{collections::BTreeSet, sync::Arc};

pub const CARD_PACK_SCHEMA: &str = "monolex.card-design-pack.v1";
pub const CARD_PACK_SCHEMA_V2: &str = "monolex.card-design-pack.v2";
pub const CARD_PACK_SCHEMA_V3: &str = "monolex.card-design-pack.v3";
pub const CARD_SELECTION_SCHEMA: &str = "monolex.card-selection.v1";
pub const CARD_RENDERER_ABI: &str = "native.card-output.v1";
pub const CARD_RENDERER_ABI_V2: &str = "native.card-output.v2";
pub const CARD_RENDERER_ABI_V3: &str = "native.card-output.v3";
pub const MAX_DEFINITION_BYTES: usize = 512 * 1024;
pub const MAX_SELECTION_BYTES: usize = 16 * 1024;
pub const NARROW_CONTENT_CELLS: usize = 60;
pub const MAX_LAYOUT_ROWS: usize = 12;
pub const MAX_ROW_SLOTS: usize = 6;
pub type CardError = Diagnostic;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Family { Execution, Observation, FileChange, Tool, Web, Plan, Task, TurnOutcome, Divider, ModelChange, Diagnostics }

impl Family {
    pub const V1: [Self; 3] = [Self::Execution, Self::Observation, Self::FileChange];
    pub const ALL: [Self; 11] = [Self::Execution, Self::Observation, Self::FileChange,
        Self::Tool,Self::Web,Self::Plan,Self::Task,Self::TurnOutcome,Self::Divider,Self::ModelChange,Self::Diagnostics];
    pub fn as_str(self) -> &'static str {
        match self { Self::Execution => "execution", Self::Observation => "observation", Self::FileChange => "file-change",
            Self::Tool=>"tool",Self::Web=>"web",Self::Plan=>"plan",Self::Task=>"task",Self::TurnOutcome=>"turn-outcome",
            Self::Divider=>"divider",Self::ModelChange=>"model-change",Self::Diagnostics=>"diagnostics" }
    }
    pub fn body_primitive(self) -> BodyPrimitive {
        match self {
            Self::Execution => BodyPrimitive::ExecutionOutput,
            Self::Observation => BodyPrimitive::ObservationItems,
            Self::FileChange => BodyPrimitive::FileChangeDiff,
            _=>BodyPrimitive::StructuredRows,
        }
    }
    pub fn required_slots(self) -> &'static [Slot] {
        use Slot::*;
        match self {
            Self::Execution => &[State, Verb, Subject, Completeness, ExitCode, Duration],
            Self::Observation => &[State, Verb, Subject, Completeness],
            Self::FileChange => &[State, Verb, Subject, Completeness, ChangeCounts, MoveTarget],
            _=>&[State,Verb,Subject,Completeness],
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Slot { State, Verb, Subject, Completeness, ExitCode, Duration, ChangeCounts, MoveTarget, TaskModel, TaskUsage, TaskAge }

impl Slot {
    pub fn is_task_metadata(self) -> bool { matches!(self, Self::TaskModel | Self::TaskUsage | Self::TaskAge) }
    pub fn is_source_bearing(self) -> bool { matches!(self, Self::Subject | Self::MoveTarget) }
    pub fn is_semantic(self) -> bool { matches!(self, Self::State | Self::Completeness) }
    pub fn must_precede_body(self) -> bool {
        matches!(self, Self::State | Self::Verb | Self::Subject | Self::Completeness | Self::MoveTarget)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Alignment { #[default] Start, End }

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Emphasis { #[default] Primary, Secondary, Tertiary, Key }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum BodyPrimitive { ExecutionOutput, ObservationItems, FileChangeDiff, StructuredRows }

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkProfile { #[default] Standard, Quiet, Ascii, Robin }

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Capability { MappedSourceV1, NativeBodyV1, NativeBodyV2, NativeBodyV3 }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AssociatedSection { Diagnostics }

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum LifecycleSubtype { Compaction, BranchSummary }

#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum StateWords {#[default] Always, ExceptSuccess}
#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum MetadataSeparator {#[default] Space, Dot}
#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum Notice {#[default] Bracket, Line}
#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum Narrow {#[default] Stack, Wrap}
#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum BodyConnector {#[default] None, Elbow}
#[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
pub struct Options {
    #[serde(default,deserialize_with="known_or_default")]pub state_words:StateWords,
    #[serde(default,deserialize_with="known_or_default")]pub metadata_separator:MetadataSeparator,
    #[serde(default,deserialize_with="known_or_default")]pub notice:Notice,
    #[serde(default,deserialize_with="known_or_default")]pub narrow:Narrow,
    #[serde(default,deserialize_with="known_or_default")]pub body_connector:BodyConnector,
}
fn present_options<'de,D:Deserializer<'de>>(decoder:D)->Result<Option<Options>,D::Error>{
    Options::deserialize(decoder).map(Some)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct SlotRecipe {
    pub slot: Slot,
    #[serde(default, deserialize_with = "known_or_default")] pub align: Alignment,
    #[serde(default, deserialize_with = "present_emphasis", skip_serializing_if = "Option::is_none")]
    pub emphasis: Option<Emphasis>,
}

fn present_emphasis<'de, D: Deserializer<'de>>(decoder: D) -> Result<Option<Emphasis>, D::Error> {
    Ok(Emphasis::deserialize(Value::deserialize(decoder)?).ok())
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum RowRecipe {
    Fields {
        slots: Vec<SlotRecipe>,
        #[serde(default = "one_cell")] gap: u8,
        #[serde(default)] inset: u8,
    },
    Body { primitive: BodyPrimitive, #[serde(default)] inset: u8 },
    AssociatedSection { section: AssociatedSection, #[serde(default)] inset: u8 },
    Separator {},
    Gap {},
}
fn one_cell() -> u8 { 1 }

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LayoutWidth { Regular, Narrow }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Layouts {
    #[serde(deserialize_with = "known_rows")] regular: Vec<RowRecipe>,
    #[serde(deserialize_with = "known_rows")] narrow: Vec<RowRecipe>,
}

fn known_rows<'de, D: Deserializer<'de>>(decoder: D) -> Result<Vec<RowRecipe>, D::Error> {
    let known_slot = |slot: &Value| slot.get("slot").is_some_and(|name| Slot::deserialize(name).is_ok());
    let mut rows = Vec::new();
    for mut row in Vec::<Value>::deserialize(decoder)? {
        let kind = row.get("kind").and_then(Value::as_str).unwrap_or_default().to_owned();
        let known = match kind.as_str() {
            "fields" => match row.get_mut("slots").and_then(Value::as_array_mut) {
                Some(slots) => { let declared = !slots.is_empty(); slots.retain(known_slot); !declared || !slots.is_empty() }
                None => true,
            },
            "associated-section" => row.get("section").is_some_and(|section| AssociatedSection::deserialize(section).is_ok()),
            "body" | "separator" | "gap" => true,
            _ => false,
        };
        if known { rows.push(RowRecipe::deserialize(row).map_err(serde::de::Error::custom)?); }
    }
    Ok(rows)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct Recipe {
    layouts: Layouts,
    #[serde(default,deserialize_with="present_options",skip_serializing_if="Option::is_none")]
    options:Option<Options>,
    #[serde(default,deserialize_with="present_subtypes",skip_serializing_if="Option::is_none")]
    subtypes:Option<SubtypeRecipes>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct SubtypeRecipe {
    layouts:Layouts,
    #[serde(default,deserialize_with="present_options",skip_serializing_if="Option::is_none")]
    options:Option<Options>,
}

fn present_subtype<'de,D:Deserializer<'de>>(decoder:D)->Result<Option<SubtypeRecipe>,D::Error> {
    SubtypeRecipe::deserialize(decoder).map(Some)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all="kebab-case")]
struct SubtypeRecipes {
    #[serde(default,deserialize_with="present_subtype",skip_serializing_if="Option::is_none")]
    compaction:Option<SubtypeRecipe>,
    #[serde(default,deserialize_with="present_subtype",skip_serializing_if="Option::is_none")]
    branch_summary:Option<SubtypeRecipe>,
}

impl SubtypeRecipes {
    fn get(&self,subtype:LifecycleSubtype)->Option<&SubtypeRecipe> {
        match subtype {LifecycleSubtype::Compaction=>self.compaction.as_ref(),LifecycleSubtype::BranchSummary=>self.branch_summary.as_ref()}
    }
}

fn present_subtypes<'de,D:Deserializer<'de>>(decoder:D)->Result<Option<SubtypeRecipes>,D::Error> {
    SubtypeRecipes::deserialize(decoder).map(Some)
}

fn present_recipe<'de, D: Deserializer<'de>>(decoder: D) -> Result<Option<Recipe>, D::Error> {
    Recipe::deserialize(decoder).map(Some)
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
struct Recipes {
    #[serde(default, deserialize_with = "present_recipe", skip_serializing_if = "Option::is_none")]
    execution: Option<Recipe>,
    #[serde(default, deserialize_with = "present_recipe", skip_serializing_if = "Option::is_none")]
    observation: Option<Recipe>,
    #[serde(default, deserialize_with = "present_recipe", skip_serializing_if = "Option::is_none")]
    file_change: Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    tool:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    web:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    plan:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    task:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    turn_outcome:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    divider:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    model_change:Option<Recipe>,
    #[serde(default,deserialize_with="present_recipe",skip_serializing_if="Option::is_none")]
    diagnostics:Option<Recipe>,
}

impl Recipes {
    fn get(&self, family: Family) -> Option<&Recipe> {
        match family { Family::Execution => self.execution.as_ref(), Family::Observation => self.observation.as_ref(), Family::FileChange => self.file_change.as_ref(),
            Family::Tool=>self.tool.as_ref(),Family::Web=>self.web.as_ref(),Family::Plan=>self.plan.as_ref(),
            Family::Task=>self.task.as_ref(),Family::TurnOutcome=>self.turn_outcome.as_ref(),
            Family::Divider=>self.divider.as_ref(),Family::ModelChange=>self.model_change.as_ref(),Family::Diagnostics=>self.diagnostics.as_ref() }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
struct PackDefinition {
    schema: String,
    id: String,
    name: String,
    version: String,
    renderer_abi: String,
    requires: Vec<Capability>,
    #[serde(deserialize_with = "known_or_default")]
    marks: MarkProfile,
    recipes: Recipes,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ValidatedPack { definition: PackDefinition, digest: String, bytes: Arc<[u8]> }

impl ValidatedPack {
    pub fn decode(bytes: &[u8]) -> Result<Self, CardError> {
        let definition: PackDefinition = decode_closed(bytes, MAX_DEFINITION_BYTES, CARD_PACK_SCHEMA, pack_shapes)?;
        if !pack_id(&definition.id) { return Err(invalid("/id", "expected a lowercase pack id of at most 64 ASCII characters")); }
        if !display_name(&definition.name) { return Err(invalid("/name", "expected 1..64 trimmed Unicode scalars without controls, line separators or bidi formatting")); }
        if !exact_version(&definition.version) { return Err(invalid("/version", "expected an exact bounded semantic version")); }
        let v3=definition.schema==CARD_PACK_SCHEMA_V3;
        let v2=definition.schema==CARD_PACK_SCHEMA_V2 || v3;
        if !v2 && definition.marks==MarkProfile::Robin {return Err(unsupported("/marks","Robin marks require card pack v2"));}
        let abi=if v3 {CARD_RENDERER_ABI_V3}else if v2 {CARD_RENDERER_ABI_V2}else{CARD_RENDERER_ABI};
        if definition.renderer_abi != abi { return Err(unsupported("/renderer_abi", "unsupported card renderer ABI")); }
        let capabilities: BTreeSet<_> = definition.requires.iter().copied().collect();
        let body=if v3 {Capability::NativeBodyV3}else if v2 {Capability::NativeBodyV2}else{Capability::NativeBodyV1};
        if definition.requires.len() != 2 || capabilities != BTreeSet::from([Capability::MappedSourceV1, body]) {
            return Err(invalid("/requires", "mapped-source-v1 and the schema's native-body capability are required"));
        }
        let mut covered = false;
        for family in Family::ALL {
            if let Some(recipe) = definition.recipes.get(family) {
                if !v2 && (!Family::V1.contains(&family)||recipe.options.is_some()) {
                    return Err(unsupported("/recipes","new families and options require card pack v2"));
                }
                covered = true;
                validate_layout(family, &recipe.layouts.regular, "regular", v3)?;
                validate_layout(family, &recipe.layouts.narrow, "narrow", v3)?;
                let task_slots = |rows: &[RowRecipe]| rows.iter().any(|row| matches!(row,
                    RowRecipe::Fields {slots,..} if slots.iter().any(|field|field.slot.is_task_metadata())));
                if task_slots(&recipe.layouts.regular) != task_slots(&recipe.layouts.narrow) {
                    return Err(invalid("/recipes/task/layouts", "task metadata placement must agree across widths"));
                }
                if let Some(subtypes)=&recipe.subtypes {
                    if !v3 || family!=Family::Divider {
                        return Err(unsupported("/recipes", "lifecycle subtypes require a v3 divider recipe"));
                    }
                    if subtypes.compaction.is_none()&&subtypes.branch_summary.is_none() {
                        return Err(invalid("/recipes/divider/subtypes", "at least one known lifecycle subtype is required"));
                    }
                    for (name,subtype) in [("compaction",LifecycleSubtype::Compaction),("branch-summary",LifecycleSubtype::BranchSummary)] {
                        if let Some(selected)=subtypes.get(subtype) {
                            validate_layout(family,&selected.layouts.regular,&format!("subtypes/{name}/regular"),true)?;
                            validate_layout(family,&selected.layouts.narrow,&format!("subtypes/{name}/narrow"),true)?;
                        }
                    }
                }
            }
        }
        if !covered { return Err(invalid("/recipes", "at least one admitted family is required")); }
        Ok(Self { definition, digest: revision(bytes), bytes: Arc::from(bytes) })
    }
    pub fn id(&self) -> &str { &self.definition.id }
    pub fn schema(&self) -> &str { &self.definition.schema }
    pub fn name(&self) -> &str { self.definition.name.trim() }
    pub fn version(&self) -> &str { &self.definition.version }
    pub fn renderer_abi(&self) -> &str { &self.definition.renderer_abi }
    pub fn definition_digest(&self) -> &str { &self.digest }
    pub fn definition_bytes(&self) -> &[u8] { &self.bytes }
    pub fn marks(&self) -> MarkProfile { self.definition.marks }
    pub fn capabilities(&self) -> &[Capability] { &self.definition.requires }
    pub fn supports(&self, family: Family) -> bool { self.definition.recipes.get(family).is_some() }
    pub fn options(&self,family:Family)->Options {
        self.options_for(family,None)
    }
    pub fn options_for(&self,family:Family,subtype:Option<LifecycleSubtype>)->Options {
        self.selected(family,subtype).and_then(|(_,options)|options).unwrap_or_default()
    }
    fn selected(&self,family:Family,subtype:Option<LifecycleSubtype>)->Option<(&Layouts,Option<Options>)> {
        let recipe=self.definition.recipes.get(family)?;
        if family==Family::Divider {
            if let Some(selected)=subtype.and_then(|subtype|recipe.subtypes.as_ref()?.get(subtype)) {
                return Some((&selected.layouts,selected.options.or(recipe.options)));
            }
        }
        Some((&recipe.layouts,recipe.options))
    }
    pub fn recipe(&self, family: Family, width: usize) -> Option<&[RowRecipe]> {
        self.recipe_for(family,None,width)
    }
    pub fn recipe_for(&self,family:Family,subtype:Option<LifecycleSubtype>,width:usize)->Option<&[RowRecipe]> {
        let (layouts,_)=self.selected(family,subtype)?;
        Some(if width<NARROW_CONTENT_CELLS {&layouts.narrow}else{&layouts.regular})
    }
    pub fn layout(&self, family: Family, width: LayoutWidth) -> Option<&[RowRecipe]> {
        self.definition.recipes.get(family).map(|recipe| match width {
            LayoutWidth::Regular => recipe.layouts.regular.as_slice(),
            LayoutWidth::Narrow => recipe.layouts.narrow.as_slice(),
        })
    }
}

fn validate_layout(family: Family, rows: &[RowRecipe], layout: &str, v3: bool) -> Result<(), CardError> {
    let path = format!("/recipes/{}/layouts/{layout}", family.as_str());
    if rows.is_empty() || rows.len() > MAX_LAYOUT_ROWS { return Err(invalid(&path, "a layout requires 1..12 row declarations")); }
    let mut seen = BTreeSet::new();
    let mut body = None;
    let mut positions = Vec::new();
    let mut gaps = 0;
    let mut associated = false;
    for (index, row) in rows.iter().enumerate() {
        let row_path = format!("{path}/{index}");
        match row {
            RowRecipe::Fields { slots, gap, inset } => {
                if slots.is_empty() || slots.len() > MAX_ROW_SLOTS { return Err(invalid(&row_path, "fields rows require 1..6 slots")); }
                if *gap > 3 || *inset > 4 { return Err(invalid(&row_path, "gap must be 0..3 cells and inset 0..4 cells")); }
                let mut end_seen = false;
                for (column, field) in slots.iter().enumerate() {
                    let slot_path = format!("{row_path}/slots/{column}");
                    let allowed = family.required_slots().contains(&field.slot)
                        || (v3 && family == Family::Task && field.slot.is_task_metadata());
                    if !allowed || !seen.insert(field.slot) {
                        return Err(invalid(&slot_path, "every family slot must appear exactly once; foreign slots are forbidden"));
                    }
                    if field.slot.is_semantic() && field.emphasis.is_some() { return Err(invalid(&slot_path, "state and completeness emphasis belongs to the host")); }
                    if field.align == Alignment::End {
                        end_seen = true;
                        if field.slot.is_source_bearing() { return Err(invalid(&slot_path, "source-bearing slots must be start aligned")); }
                    } else if end_seen { return Err(invalid(&slot_path, "end-aligned metadata must form a row suffix")); }
                    positions.push((field.slot, index, column));
                }
            }
            RowRecipe::Body { primitive, inset } => {
                if *inset > 4 { return Err(invalid(&row_path, "body inset must be 0..4 cells")); }
                if *primitive != family.body_primitive() || body.replace(index).is_some() { return Err(invalid(&row_path, "exactly one matching host-native body is required")); }
            }
            RowRecipe::Gap {} => { gaps += 1; }
            RowRecipe::Separator {} => {}
            RowRecipe::AssociatedSection {section: AssociatedSection::Diagnostics, inset} => {
                if !v3 { return Err(unsupported(&row_path, "associated sections require card pack v3")); }
                if *inset > 4 || associated || !matches!(family, Family::Execution | Family::FileChange | Family::Tool | Family::Web | Family::Plan | Family::Task) {
                    return Err(invalid(&row_path, "one diagnostics section with inset 0..4 is allowed on admitted parents"));
                }
                associated = true;
            }
        }
    }
    if !family.required_slots().iter().all(|slot|seen.contains(slot)) { return Err(invalid(&path, "the family requires complete exact-once slot coverage")); }
    let task_count = seen.iter().filter(|slot|slot.is_task_metadata()).count();
    if task_count != 0 && task_count != 3 { return Err(invalid(&path, "task-model, task-usage and task-age must be placed together")); }
    let body = body.ok_or_else(|| invalid(&path, "the family requires its host-native body"))?;
    let last_identity = positions.iter().filter(|(slot,_,_)|slot.must_precede_body()).map(|(_,row,_)|*row).max().unwrap_or(0);
    if rows.iter().enumerate().any(|(index,row)| matches!(row,RowRecipe::AssociatedSection {..}) && index <= last_identity) {
        return Err(invalid(&path, "associated sections must follow the parent identity and completeness"));
    }
    if positions.iter().any(|(slot, row, _)| slot.must_precede_body() && *row >= body) {
        return Err(invalid(&path, "state, verb, subject, completeness and move-target must precede the body"));
    }
    let position = |target| positions.iter().find(|(slot, _, _)| *slot == target).map(|(_, row, column)| (*row, *column));
    if let Some(target) = position(Slot::MoveTarget) {
        if Some(target) <= position(Slot::Subject) { return Err(invalid(&path, "move-target must follow its source subject")); }
    }
    if gaps > 2 { return Err(invalid(&path, "at most two explicit blank gap rows are allowed")); }
    Ok(())
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct PackageRef {
    pub package: String,
    pub version: String,
    pub build: String,
    pub manifest_digest: String,
    pub logical_key: String,
    pub definition_digest: String,
    pub renderer_abi: String,
}

impl PackageRef {
    pub fn validate(&self) -> Result<(), CardError> {
        if !identity_token(&self.package, 255) { return Err(invalid("/selection/reference/package", "expected a closed OpenCLIs package name")); }
        if !exact_version(&self.version) { return Err(invalid("/selection/reference/version", "selection requires an exact semantic version")); }
        if !identity_token(&self.build, 255) { return Err(invalid("/selection/reference/build", "selection requires a bounded exact build id")); }
        if !identity_token(&self.logical_key, 255) { return Err(invalid("/selection/reference/logical_key", "definition logical key must be a bounded name, not a path")); }
        Ok(())
    }
    pub fn exact_ref_key(&self) -> String {
        revision(&serde_json::to_vec(self).expect("PackageRef contains only JSON strings"))
    }
    pub fn matches_definition(&self, definition: &ValidatedPack) -> bool {
        self.definition_digest == definition.definition_digest()
            && self.version == definition.version()
            && self.renderer_abi == definition.renderer_abi()
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Selection {
    #[default] BuiltinClassic,
    Imported { reference: PackageRef },
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum SelectionWire { BuiltinClassic {}, Imported { reference: PackageRef } }

impl<'de> Deserialize<'de> for Selection {
    fn deserialize<D: Deserializer<'de>>(decoder: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(decoder)?;
        if !value.is_object() { return Err(serde::de::Error::custom("selection must be an object")); }
        if !matches!(value.get("kind").and_then(Value::as_str), Some("builtin-classic" | "imported")) { return Ok(Self::BuiltinClassic); }
        if value.get("reference").is_some_and(|reference| !reference.is_object()) {
            return Err(serde::de::Error::custom("selection reference must be an object"));
        }
        let wire: SelectionWire = serde_json::from_value(value).map_err(serde::de::Error::custom)?;
        Ok(match wire {
            SelectionWire::BuiltinClassic {} => Self::BuiltinClassic,
            SelectionWire::Imported { reference } => Self::Imported { reference },
        })
    }
}

impl Selection {
    pub fn validate(&self) -> Result<(), CardError> {
        match self { Self::BuiltinClassic => Ok(()), Self::Imported { reference } => reference.validate() }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardSelectionDocument { pub schema: String, pub selection: Selection }

impl Default for CardSelectionDocument {
    fn default() -> Self { Self { schema: CARD_SELECTION_SCHEMA.into(), selection: Selection::BuiltinClassic } }
}

impl CardSelectionDocument {
    pub fn decode(bytes: &[u8]) -> Result<Self, CardError> {
        let document: Self = decode_closed(bytes, MAX_SELECTION_BYTES, CARD_SELECTION_SCHEMA, selection_shapes)?;
        document.validate()?;
        Ok(document)
    }
    pub fn validate(&self) -> Result<(), CardError> {
        if self.schema != CARD_SELECTION_SCHEMA { return Err(unsupported("/schema", "unsupported card selection schema; requested bytes retained")); }
        self.selection.validate()
    }
    pub fn encode(&self) -> Result<Vec<u8>, CardError> {
        self.validate()?;
        serde_json::to_vec_pretty(self).map_err(|error| invalid("", &error.to_string()))
    }
}

fn decode_closed<T: DeserializeOwned>(bytes: &[u8], limit: usize, schema: &str, shapes: fn(&Value) -> Result<(), CardError>) -> Result<T, CardError> {
    if bytes.len() > limit { return Err(Diagnostic::new(Code::SizeLimit, "", format!("document exceeds {limit} bytes"))); }
    std::str::from_utf8(bytes).map_err(|_| Diagnostic::new(Code::MalformedJson, "", "card document must be UTF-8"))?;
    let value = strict_json::decode(bytes, limit)?;
    match value.get("schema").and_then(Value::as_str) {
        Some(value) if value == schema || (schema==CARD_PACK_SCHEMA&&matches!(value,CARD_PACK_SCHEMA_V2|CARD_PACK_SCHEMA_V3)) => {}
        Some(_) => return Err(unsupported("/schema", "unsupported card schema; requested bytes retained")),
        None => return Err(invalid("/schema", "card schema is required")),
    }
    shapes(&value)?;
    let mut decoder = serde_json::Deserializer::from_slice(bytes);
    let decoded = serde_path_to_error::deserialize(&mut decoder).map_err(|error| {
        let detail = error.inner();
        let mut issue = Diagnostic::new(Code::InvalidValue, error.path().to_string(), detail.to_string());
        issue.line = Some(detail.line()); issue.column = Some(detail.column()); issue
    })?;
    decoder.end().map_err(|error| Diagnostic::new(Code::MalformedJson, "", error.to_string()))?;
    Ok(decoded)
}

fn object(value: &Value, path: &str) -> Result<(), CardError> {
    if value.is_object() { Ok(()) } else { Err(invalid(path, "expected a JSON object")) }
}
fn array<'a>(value: &'a Value, path: &str) -> Result<&'a [Value], CardError> {
    value.as_array().map(Vec::as_slice).ok_or_else(|| invalid(path, "expected a JSON array"))
}
fn pack_shapes(value: &Value) -> Result<(), CardError> {
    object(value, "")?;
    object(&value["recipes"], "/recipes")?;
    for (family, recipe) in value["recipes"].as_object().expect("object checked") {
        if !Family::ALL.iter().any(|known| family == known.as_str()) { continue; }
        let path = format!("/recipes/{}", strict_json::escape(family));
        recipe_shapes(recipe,&path)?;
        if let Some(subtypes)=recipe.get("subtypes") {
            object(subtypes,&format!("{path}/subtypes"))?;
            for (subtype,recipe) in subtypes.as_object().expect("object checked") {
                if !matches!(subtype.as_str(),"compaction"|"branch-summary") { continue; }
                recipe_shapes(recipe,&format!("{path}/subtypes/{}",strict_json::escape(subtype)))?;
            }
        }
    }
    Ok(())
}
fn recipe_shapes(recipe:&Value,path:&str)->Result<(),CardError> {
        object(recipe, path)?;
        if let Some(options)=recipe.get("options"){object(options,&format!("{path}/options"))?;}
        let path = format!("{path}/layouts");
        object(&recipe["layouts"], &path)?;
        for (width, rows) in recipe["layouts"].as_object().expect("object checked") {
            if !matches!(width.as_str(), "regular" | "narrow") { continue; }
            array(rows, &format!("{path}/{}", strict_json::escape(width)))?;
        }
    Ok(())
}
fn selection_shapes(value: &Value) -> Result<(), CardError> {
    object(value, "")?;
    object(&value["selection"], "/selection")?;
    if let Some(reference) = value["selection"].get("reference") { object(reference, "/selection/reference")?; }
    Ok(())
}

fn pack_id(value: &str) -> bool {
    (1..=64).contains(&value.len()) && value.as_bytes()[0].is_ascii_lowercase()
        && value.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
}
fn display_name(value: &str) -> bool {
    let length = value.trim().chars().count();
    (1..=64).contains(&length) && !value.chars().any(|c| c.is_control()
        || matches!(c, '\u{061c}' | '\u{200e}' | '\u{200f}' | '\u{2028}' | '\u{2029}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
}
fn exact_version(value: &str) -> bool {
    if value.is_empty() || value.len() > 64 || !value.is_ascii() { return false; }
    let (core, prerelease) = value.split_once('-').map_or((value, None), |(core, pre)| (core, Some(pre)));
    let parts: Vec<_> = core.split('.').collect();
    let numeric = |part: &str| !part.is_empty() && part.bytes().all(|c| c.is_ascii_digit()) && (part.len() == 1 || !part.starts_with('0'));
    parts.len() == 3 && parts.iter().all(|part| numeric(part)) && prerelease.map_or(true, |pre| {
        !pre.is_empty() && pre.split('.').all(|part| !part.is_empty()
            && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
            && (!part.bytes().all(|c| c.is_ascii_digit()) || numeric(part)))
    })
}
fn identity_token(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && value.as_bytes()[0].is_ascii_alphanumeric() && !value.contains("..")
        && value.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'.' | b'_' | b'-'))
}
fn invalid(path: &str, message: &str) -> Diagnostic { Diagnostic::new(Code::InvalidValue, path, message) }
fn unsupported(path: &str, message: &str) -> Diagnostic { Diagnostic::new(Code::UnsupportedVersion, path, message) }

