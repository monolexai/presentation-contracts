use crate::{strict_json,Code,Diagnostic};
use serde::{Deserialize,Serialize};
use std::collections::BTreeMap;

pub const SCHEMA:&str="monolex.composer-pack.v1";
pub const ABI:&str="native.composer.v1";
pub const SCHEMA_V2:&str="monolex.composer-pack.v2";
pub const ABI_V2:&str="native.composer.v2";
pub const MAX_BYTES:usize=16*1024;

pub fn is_schema(schema:&str)->bool {matches!(schema,SCHEMA|SCHEMA_V2)}

macro_rules! vocabulary {
    ($name:ident {$($variant:ident),+}) => {
        #[derive(Clone,Copy,Debug,Default,PartialEq,Eq,Serialize,Deserialize)]
        #[serde(rename_all="kebab-case")]
        pub enum $name {#[default] Legacy,$($variant),+}
        impl $name {fn is_legacy(&self)->bool {*self==Self::Legacy}}
    };
}
vocabulary!(Top {None,Rule,RuleChip,Rounded,Band});
vocabulary!(Bottom {None,Rule,Merged});
vocabulary!(Lead {None,Chevron,Curve,Caps,Rail});
vocabulary!(StatusSeat {Above,Below,OnRule,Split});
vocabulary!(Fill {Theme,Subtle,None});
vocabulary!(Separator {Off,Bottom,Lower,Center});
fn is_false(value:&bool)->bool {!value}

#[derive(Clone,Copy,Debug,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum Border {None,Rule,Box}
#[derive(Clone,Copy,Debug,PartialEq,Eq,Serialize,Deserialize)]
#[serde(rename_all="kebab-case")]
pub enum Marker {Chevron,Dot,Plain}
#[derive(Clone,Copy,Debug,PartialEq,Eq,PartialOrd,Ord,Serialize,Deserialize)]
#[serde(rename_all="snake_case")]
pub enum Action {
    Submit,Newline,WordLeft,WordRight,DeleteWordLeft,DeleteWordRight,
    KillToStart,KillToEnd,Yank,YankRotate,Undo,Redo,HistoryPrevious,HistoryNext,
    CycleModel,CycleThinking,ToggleTools,ExpandTools,ExternalEditor,
    CursorLeft,CursorRight,LineStart,LineEnd,ScrollPageUp,ScrollPageDown,
    PreviousPrompt,NextPrompt,JumpForward,JumpBackward,OpenModelSelector,
    CopyResponse,QueueFollowUp,RestoreQueued,ToggleThinking,InspectResponse,PreviousModel,
}
#[derive(Clone,Debug,PartialEq,Eq,Serialize,Deserialize)]
pub struct Chrome {
    pub border:Border,
    pub marker:Marker,
    pub inset:u8,
    pub min_rows:u8,
    pub max_rows:u8,
    pub hints:bool,
    #[serde(default,skip_serializing_if="Top::is_legacy")]
    pub top:Top,
    #[serde(default,skip_serializing_if="Bottom::is_legacy")]
    pub bottom:Bottom,
    #[serde(default,skip_serializing_if="Lead::is_legacy")]
    pub lead:Lead,
    #[serde(default,skip_serializing_if="StatusSeat::is_legacy")]
    pub status_seat:StatusSeat,
    #[serde(default,skip_serializing_if="is_false")]
    pub gap:bool,
    #[serde(default,skip_serializing_if="Fill::is_legacy")]
    pub fill:Fill,
    #[serde(default,skip_serializing_if="Fill::is_legacy")]
    pub composer_background:Fill,
    #[serde(default,skip_serializing_if="Separator::is_legacy")]
    pub workzone_separator:Separator,
}
#[derive(Clone,Debug,PartialEq,Eq,Serialize,Deserialize)]
pub struct Pack {
    pub schema:String,
    pub renderer_abi:String,
    pub id:String,
    pub name:String,
    pub version:String,
    pub chrome:Chrome,
    #[serde(default)]
    pub keys:BTreeMap<Action,Vec<String>>,
}
impl Pack {
    pub fn decode(bytes:&[u8])->Result<Self,Diagnostic> {
        let value=strict_json::decode(bytes,MAX_BYTES)?;
        if !value.is_object()||!value["chrome"].is_object()
            ||value.get("keys").is_some_and(|keys|!keys.is_object()) {
            return Err(invalid("pack, chrome and keys must be objects"));
        }
        if value["schema"]==SCHEMA && ["top","bottom","lead","status_seat","gap","fill","composer_background","workzone_separator"]
            .iter().any(|field|value["chrome"].get(field).is_some()) {
            return Err(invalid("extended composer chrome requires schema v2"));
        }
        let pack:Self=serde_json::from_value(value).map_err(|error|invalid(&error.to_string()))?;
        if !((pack.schema==SCHEMA&&pack.renderer_abi==ABI)||(pack.schema==SCHEMA_V2&&pack.renderer_abi==ABI_V2)) {
            return Err(Diagnostic::new(Code::UnsupportedVersion,"schema","unsupported composer schema or renderer"));
        }
        if pack.id.is_empty()||pack.id.len()>64||!pack.id.as_bytes()[0].is_ascii_lowercase()
            ||!pack.id.bytes().all(|byte|byte.is_ascii_lowercase()||byte.is_ascii_digit()||byte==b'-') {
            return Err(invalid("invalid composer pack id"));
        }
        if pack.name.trim().is_empty()||pack.name.chars().count()>64||pack.name.chars().any(|c|c.is_control()
            ||matches!(c,'\u{061c}'|'\u{200e}'|'\u{200f}'|'\u{2028}'|'\u{2029}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')) {
            return Err(invalid("invalid composer pack name"));
        }
        let parts:Vec<_>=pack.version.split('.').collect();
        if parts.len()!=3||parts.iter().any(|part|part.is_empty()||part.len()>10
            ||!part.bytes().all(|byte|byte.is_ascii_digit())||(part.len()>1&&part.starts_with('0'))) {
            return Err(invalid("composer version must be an exact numeric semantic version"));
        }
        if pack.chrome.inset>4||pack.chrome.min_rows==0||pack.chrome.max_rows<pack.chrome.min_rows||pack.chrome.max_rows>16 {
            return Err(invalid("composer chrome exceeds its cell bounds"));
        }
        if pack.chrome.fill!=Fill::Legacy && pack.chrome.composer_background!=Fill::Legacy
            && pack.chrome.fill!=pack.chrome.composer_background {
            return Err(invalid("fill and composer_background must agree when both are explicit"));
        }
        if pack.chrome.status_seat==StatusSeat::OnRule
            && matches!(pack.chrome.top,Top::None|Top::Legacy) {
            return Err(invalid("on-rule status requires an explicit top chrome row"));
        }
        if pack.chrome.bottom==Bottom::Merged && pack.chrome.top!=Top::Rounded {
            return Err(invalid("merged bottom requires rounded top chrome"));
        }
        let mut used=std::collections::BTreeSet::new();
        for chords in pack.keys.values() {
            if chords.len()>3 {return Err(invalid("at most three keys per composer action"));}
            for chord in chords {
                let mut parts:Vec<_>=chord.split('+').collect();
                let key=parts.pop().unwrap_or("");parts.sort_unstable();
                let normalized=format!("{}+{key}",parts.join("+"));
                if !key_syntax(chord)||!used.insert(normalized) {
                    return Err(invalid("invalid or duplicate composer key"));
                }
            }
        }
        Ok(pack)
    }
}
pub fn key_syntax(value:&str)->bool {
    if value.is_empty()||value.len()>48||!value.is_ascii(){return false;}
    let mut parts=value.split('+').peekable();
    let mut modifiers=std::collections::BTreeSet::new();
    while let Some(part)=parts.next() {
        if parts.peek().is_some() {
            if !matches!(part,"ctrl"|"alt"|"shift")||!modifiers.insert(part){return false;}
        } else {
            return matches!(part,"enter"|"tab"|"backspace"|"delete"|"left"|"right"|"up"|"down"|"home"|"end"|"pageup"|"pagedown"|"space")
                ||part.len()==1&&part.bytes().all(|byte|byte.is_ascii_graphic()&&byte!=b'+')
                ||part.strip_prefix('f').filter(|number|!number.starts_with('0')).and_then(|number|number.parse::<u8>().ok()).is_some_and(|number|(1..=12).contains(&number));
        }
    }
    false
}
fn invalid(message:&str)->Diagnostic {Diagnostic::new(Code::InvalidValue,"composer",message)}

