pub mod catalog;
pub mod grammar;
pub mod legacy;
pub mod machine;
pub mod project;
pub mod resolver;
pub mod schema;
pub mod types;

pub use catalog::{build_catalog_map, is_local_only_action, CORE_ACTIONS};
pub use grammar::{
    canonical_step_key, canonical_trigger_key, derive_literal_step, event_matches_step,
    format_step, format_trigger, is_bare_modifier_key, normalize_event_logical_key, parse_trigger,
    resolve_concrete_step,
};
pub use legacy::{key_id, AppAction, KeyResult, KeybindingConfig, KeybindingEngine};
pub use machine::KeymapMachine;
pub use project::{
    project_help, project_host_forward_chords, project_leader_hints, project_mode_hints,
};
pub use resolver::{resolve_keymap, ResolveOptions, DEFAULT_LEADER, DEFAULT_LEADER_TIMEOUT_MS, ROOT_MODE_KEY};
pub use schema::{
    action_slot_id, delete_entry, empty_document, export_shared_document, next_updated_at_ms,
    parse_document, parse_document_str, serialize_document, trigger_slot_id, upsert_entry,
    KEYBINDING_SCHEMA_V1,
};
pub use types::{
    ActionSpec, BindingEntry, ConcreteAtom, ConcreteStep, Diagnostic, DiagnosticCode,
    DiagnosticLevel, EvalContext, HelpRow, HelpSection, HintItem, KeyAtom, KeybindingDocumentV1,
    KeybindingPrefs, LayerKind, MachineDecision, ModeEntry, Modifiers, NormalizedKeyEvent,
    ParsedStep, ParsedTrigger, PlatformId, ResolvedBinding, ResolvedKeymap, ResolvedMode,
    RuleTarget, StampedValue, SurfaceId, SwallowReason, TriggerFlags,
};
