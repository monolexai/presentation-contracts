export type SurfaceId = 'web' | 'tui' | 'desktop';
export type PlatformId = 'mac' | 'win' | 'linux';
export type LayerKind = 'defaults' | 'shared' | 'local';

export type ContextScope =
  | 'global'
  | 'terminal'
  | 'composer'
  | 'composer_empty'
  | 'chat'
  | 'sidebar'
  | 'file_viewer'
  | 'overlay';

export interface RuleTarget {
  surface?: SurfaceId | string;
  platform?: PlatformId | string;
  when?: ContextScope | string;
}

export interface BindingEntry {
  id: string;
  key: string;
  action: string;
  args?: Record<string, unknown>;
  target?: RuleTarget;
  updated_at_ms?: number;
  actor?: string;
  deleted?: boolean;
  extra?: Record<string, unknown>;
}

export interface ModeEntry {
  id: string;
  exclusive: boolean;
  one_shot?: boolean;
  timeout_ms?: number;
  exit_keys?: string[];
  label?: string;
  updated_at_ms?: number;
  actor?: string;
  deleted?: boolean;
  extra?: Record<string, unknown>;
}

export interface StampedValue<T> {
  value: T;
  updated_at_ms?: number;
  actor?: string;
  extra?: Record<string, unknown>;
}

export interface KeybindingPrefs {
  leader?: StampedValue<string>;
  leader_timeout_ms?: StampedValue<number>;
  preset?: StampedValue<string>;
  extra?: Record<string, unknown>;
}

export interface KeybindingDocumentV1 {
  schema: string;
  prefs?: KeybindingPrefs;
  modes?: Record<string, ModeEntry>;
  entries: Record<string, BindingEntry>;
  extra?: Record<string, unknown>;
}

export interface ActionSpec {
  id: string;
  domain: string;
  title: string;
  shortLabel?: string;
  surfaces: readonly SurfaceId[];
  localOnly?: boolean;
  repeatable?: boolean;
  defaultWhen: ContextScope;
}

export interface TriggerFlags {
  performable: boolean;
  unconsumed: boolean;
  physical: boolean;
}

export type KeyAtom =
  | { kind: 'logical'; key: string }
  | { kind: 'physical'; code: string }
  | { kind: 'digit_range' }
  | { kind: 'leader' }
  | { kind: 'literal' }
  | { kind: 'opaque'; raw: string };

export interface Modifiers {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  super: boolean;
  primary: boolean;
}

export interface ParsedStep {
  mods: Modifiers;
  atom: KeyAtom;
}

export interface ParsedTrigger {
  flags: TriggerFlags;
  mode: string | null;
  steps: ParsedStep[];
  unknownTokens: string[];
}

export interface ConcreteStep {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  super: boolean;
  atom:
    | { kind: 'logical'; key: string }
    | { kind: 'physical'; code: string };
}

export type DiagnosticLevel = 'info' | 'warning';

export type DiagnosticCode =
  | 'unknown_action'
  | 'unknown_key'
  | 'prefix_conflict'
  | 'duplicate_binding'
  | 'reserved_chord_key'
  | 'newer_schema';

export interface Diagnostic {
  level: DiagnosticLevel;
  code: DiagnosticCode;
  message: string;
  layer: LayerKind;
  entryId?: string;
  key?: string;
  action?: string;
}

export interface ResolvedBinding {
  id: string;
  layer: LayerKind;
  mode: string | null;
  steps: ConcreteStep[];
  stepKeys: string[];
  triggerKey: string;
  when: string;
  action: string;
  args?: Record<string, unknown>;
  performable: boolean;
  unconsumed: boolean;
}

export interface ResolvedMode {
  id: string;
  exclusive: boolean;
  oneShot: boolean;
  timeoutMs: number;
  exitSteps: ConcreteStep[];
  exitStepKeys: string[];
  blocked: Set<string>;
  label: string;
}

export interface ResolvedKeymap {
  surface: SurfaceId;
  platform: PlatformId;
  leader: ConcreteStep;
  leaderRaw: string;
  leaderLiteral: ConcreteStep | null;
  leaderTimeoutMs: number;
  preset: string;
  modes: Map<string, ResolvedMode>;
  bindings: ResolvedBinding[];
  byMode: Map<string, Map<string, ResolvedBinding[]>>;
  prefixesByMode: Map<string, Set<string>>;
  catalog: Map<string, ActionSpec>;
  diagnostics: Diagnostic[];
  hash: string;
}

export interface NormalizedKeyEvent {
  key: string;
  code?: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  super: boolean;
  repeat: boolean;
  isComposing: boolean;
}

export interface EvalContext {
  activeContexts: ReadonlySet<string>;
  isPerformable: (action: string, args?: Record<string, unknown>) => boolean;
}

export interface HintItem {
  key: string;
  label: string;
  action: string;
  args?: Record<string, unknown>;
}

export type MachineDecision =
  | { kind: 'passthrough' }
  | {
      kind: 'pending';
      steps: ConcreteStep[];
      mode: string | null;
      expiresAtMs: number | null;
      hints: HintItem[];
    }
  | {
      kind: 'dispatch';
      action: string;
      args?: Record<string, unknown>;
      consume: boolean;
      mode: string | null;
    }
  | {
      kind: 'swallow';
      reason: 'ignore' | 'mode_exclusive' | 'mode_blocked' | 'unknown_chord' | 'cancel';
      mode: string | null;
    };

export interface HelpRow {
  action: string;
  title: string;
  triggers: string[];
  when: string;
  layer: LayerKind;
  unbound: boolean;
}

export interface HelpSection {
  domain: string;
  title: string;
  rows: HelpRow[];
}
