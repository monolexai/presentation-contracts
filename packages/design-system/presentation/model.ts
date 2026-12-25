import { CONTRACT } from './contract.ts';

export type RoleId = typeof CONTRACT.roles[number]['id'];
export const ROLE_IDS: readonly RoleId[] = CONTRACT.roles.map((role) => role.id);
export type Rgb = `#${string}`;
export type LiteralColor = Rgb | 'terminal' | { ansi: number };
export type Color = LiteralColor | { ref: string };
export type Foreground = Color | 'auto';
export type ColorDepth = typeof CONTRACT.colorDepths[number];
export type CompactPolicy = typeof CONTRACT.compactPolicies[number];
export type ThemeSelection = string | { kind: 'appearance'; mode?: 'system' | 'light' | 'dark'; light: string; dark: string };
export interface BadgeOverride { foreground?: Foreground | null; background?: Color | null }
export interface ThemeOverrides {
  roles?: Readonly<Record<string, Color | null>>;
  runtimeColors?: Readonly<Record<string, BadgeOverride | null>>;
}
export interface Appearance extends ThemeOverrides {
  theme?: ThemeSelection | null;
  colorDepth?: ColorDepth | null;
  byTheme?: Readonly<Record<string, ThemeOverrides | null>>;
}
export interface NewPreferences {
  groups?: readonly string[] | null;
  compact?: CompactPolicy | null;
  ranks?: Readonly<Record<string, number | null>>;
}
export interface PresentationDocument {
  schema: typeof CONTRACT.documentSchema;
  appearance?: Appearance;
  navigation?: { new?: NewPreferences };
}
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export interface SchemaIssue {
  instancePath: string;
  schemaPath: string;
  keyword: string;
  params: Readonly<Record<string, JsonValue>>;
  message?: string;
}
export type Code = 'malformedJson' | 'duplicateKey' | 'unknownKey' | 'unsupportedVersion' | 'invalidValue' |
  'sizeLimit' | 'depthLimit' | 'visitLimit' | 'aliasCycle' | 'missingReference' | 'dormantPreference' |
  'unmeasuredContrast' | 'lowContrast' | 'invalidBase';
export interface Diagnostic { code: Code; path: string; message: string; line?: number; column?: number }
export type Result<T> = { ok: true; value: T } | { ok: false; error: Diagnostic };
export type LayerKind = 'base' | 'legacy' | 'user' | 'preview';
export interface Origin { layer: LayerKind; source: string; revision: string; path: string; reset: boolean }
export interface Effective<T> { value: T; origin: Origin }
export interface ResolvedColor<C = Color> { base: LiteralColor; requested: C; value: LiteralColor; origin: Origin; references: readonly string[] }
export interface Badge { foreground: ResolvedColor<Foreground>; background: ResolvedColor; contrast: Measurement }
export type Measurement = { state: 'known'; ratio: number } | { state: 'unmeasured' };
export interface Placement { key: string; group: string | null; rank: number }
export interface RuntimeDefault { foreground: Color; background: Color }
export interface Base {
  themeRef: string;
  source: string;
  revision: string;
  colorDepth: ColorDepth;
  roles: Readonly<Record<string, Color>>;
  runtimes: Readonly<Record<string, RuntimeDefault>>;
  groups: readonly (string | null)[];
  compact: CompactPolicy;
  offers: readonly Placement[];
}
export interface Context {
  physicalPalette?: Readonly<Record<number, number>>;
  terminalForeground?: number | null;
  terminalBackground?: number | null;
  projectionKey?: string;
}
export interface Layer { kind: Exclude<LayerKind, 'base'>; source: string; revision: string; document: PresentationDocument }
export interface Snapshot {
  revision: string;
  themeRef: string;
  colorDepth: Effective<ColorDepth>;
  roles: Readonly<Record<string, ResolvedColor>>;
  runtimes: Readonly<Record<string, Badge>>;
  groups: Effective<readonly (string | null)[]>;
  compact: Effective<CompactPolicy>;
  ranks: Readonly<Record<string, Effective<number>>>;
  offerOrder: readonly number[];
  diagnostics: readonly Diagnostic[];
}

export class PresentationFailure extends Error {
  readonly diagnostic: Diagnostic;
  constructor(code: Code, path: string, message: string) { super(message); this.diagnostic = { code, path, message }; }
}
export function fail(code: Code, path: string, message: string): never { throw new PresentationFailure(code, path, message); }
export function result<T>(work: () => T): Result<T> {
  try { return { ok: true, value: work() }; }
  catch (error) { return { ok: false, error: error instanceof PresentationFailure ? error.diagnostic : { code: 'invalidValue', path: '', message: error instanceof Error ? error.message : String(error) } }; }
}
export function escapeKey(key: string): string { return key.replaceAll('~', '~0').replaceAll('/', '~1'); }
export function knownRole(value: string): value is RoleId { return ROLE_IDS.some((role) => role === value); }
