import validate from './validate.js';
import { CONTRACT } from './contract.ts';
import { strictJson } from './strict-json.ts';
import { escapeKey, fail, knownRole, result, type Appearance, type Color, type Foreground, type PresentationDocument,
  type Result, type ThemeOverrides, type ThemeSelection } from './model.ts';

export function validId(value: string): boolean {
  return value.length > 0 && new TextEncoder().encode(value).length <= 256 && !/[/\\\p{Cc}]/u.test(value);
}
export function themeReference(value: string, path: string, qualified = false): void {
  const separator = value.indexOf(':');
  const namespace = separator < 0 ? null : value.slice(0, separator);
  const name = separator < 0 ? value : value.slice(separator + 1);
  if ((qualified && namespace === null) || (namespace !== null && !validId(namespace))
      || !validId(name) || name.includes(':') || name === '.' || name === '..') fail('invalidValue', path, 'invalid theme reference');
}
export function selection(value: ThemeSelection, path = '/appearance/theme'): void {
  if (typeof value === 'string') themeReference(value, path);
  else { themeReference(value.light, `${path}/light`); themeReference(value.dark, `${path}/dark`); }
}
export function knownSelection(value: ThemeSelection | null | undefined): ThemeSelection | null | undefined {
  return value === null || value === undefined || typeof value === 'string' || value.kind === 'appearance' ? value : undefined;
}
export function selected(value: ThemeSelection, light: boolean): string {
  if (typeof value === 'string') return value;
  return (value.mode === 'light' || (value.mode !== 'dark' && light)) ? value.light : value.dark;
}
export function legacySelection(value: string): Result<ThemeSelection> {
  return result(() => {
    const slash = value.indexOf('/');
    const output: ThemeSelection = slash < 0 ? value : { kind: 'appearance', mode: 'system', light: value.slice(0, slash), dark: value.slice(slash + 1) };
    selection(output); return output;
  });
}
export function emptyDocument(): PresentationDocument { return { schema: CONTRACT.documentSchema }; }

export function validateColor(value: Color | Foreground, path: string, auto = false): void {
  if (value === 'auto' && !auto) fail('invalidValue', path, 'auto is only valid for runtime foregrounds');
  if (typeof value === 'string' && value !== 'terminal' && value !== 'auto' && !/^#[0-9a-fA-F]{6}$/.test(value)) fail('invalidValue', path, 'expected six-digit RGB');
  if (typeof value !== 'string' && 'ansi' in value && 'ref' in value) fail('invalidValue', path, 'expected either ansi or ref, not both');
  if (typeof value !== 'string' && 'ansi' in value && (!Number.isInteger(value.ansi) || value.ansi < 0 || value.ansi > 255)) fail('invalidValue', path, 'physical index must fit0..255');
  if (typeof value !== 'string' && 'ref' in value && !knownRole(value.ref)) fail('missingReference', path, `unknown role reference ${value.ref}`);
}
function overrides(value: ThemeOverrides, path: string): void {
  for (const [id, color] of Object.entries(value.roles ?? {})) {
    if (!knownRole(id)) continue;
    if (color !== null) validateColor(color, `${path}/roles/${escapeKey(id)}`);
  }
  for (const [id, badge] of Object.entries(value.runtimeColors ?? {})) {
    const at = `${path}/runtimeColors/${escapeKey(id)}`;
    if (badge?.foreground !== undefined && badge.foreground !== null) validateColor(badge.foreground, `${at}/foreground`, true);
    if (badge?.background !== undefined && badge.background !== null) validateColor(badge.background, `${at}/background`);
  }
}
function semantic(value: PresentationDocument): void {
  const appearance: Appearance = value.appearance ?? {};
  const theme = knownSelection(appearance.theme);
  if (theme !== undefined && theme !== null) selection(theme);
  overrides(appearance, '/appearance');
  for (const [name, scope] of Object.entries(appearance.byTheme ?? {})) {
    themeReference(name, '/appearance/byTheme', true);
    if (scope !== null) overrides(scope, `/appearance/byTheme/${escapeKey(name)}`);
  }
}
function record(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function decode(value: unknown, floatingSyntax: ReadonlySet<string>): PresentationDocument {
  if (value === null || typeof value !== 'object' || !('schema' in value) || typeof value.schema !== 'string') fail('invalidValue', '/schema', 'presentation schema is required');
  if (value.schema !== CONTRACT.documentSchema) fail('unsupportedVersion', '/schema', 'unsupported presentation schema; document retained');
  if (!validate(value)) {
    const error = validate.errors?.[0];
    fail('invalidValue', error?.instancePath ?? '', error?.message ?? 'invalid presentation value');
  }
  const floating = floatingSyntax.values().next().value;
  if (floating !== undefined) fail('invalidValue', floating, 'expected an integer JSON token');
  semantic(value);
  return structuredClone(value);
}
export function readDocument(value: unknown): Result<PresentationDocument> {
  const checked = result(() => {
    const active = new Set<object>();
    let visits = 0, bytes = 0;
    const text = (value: string, path: string): void => {
      if (value.length > CONTRACT.maxDocumentBytes) fail('sizeLimit', path, 'document exceeds byte budget');
      bytes += new TextEncoder().encode(value).length;
      if (bytes > CONTRACT.maxDocumentBytes) fail('sizeLimit', path, 'document exceeds byte budget');
    };
    const walk = (value: unknown, path: string, depth: number): void => {
      visits += 1;
      if (visits > CONTRACT.maxVisits) fail('visitLimit', path, 'JSON value budget exceeded');
      if (depth > 64) fail('depthLimit', path, 'JSON nesting exceeds64 levels');
      if (typeof value === 'string') { text(value, path); return; }
      if (value === null || typeof value === 'boolean') return;
      if (typeof value === 'number') { if (!Number.isFinite(value)) fail('invalidValue', path, 'non-finite value is not JSON'); return; }
      if (typeof value !== 'object') fail('invalidValue', path, 'value is not JSON');
      if (active.has(value)) fail('malformedJson', path, 'cyclic value is not JSON');
      active.add(value);
      if (Array.isArray(value)) {
        const entries: readonly unknown[] = value;
        for (let index = 0; index < entries.length; index += 1) walk(entries[index], `${path}/${index}`, depth + 1);
      } else if (record(value)) {
        const prototype: unknown = Object.getPrototypeOf(value);
        if (prototype !== null && prototype !== Object.prototype) fail('invalidValue', path, 'expected a JSON record');
        for (const [key, child] of Object.entries(value)) { text(key, path); walk(child, `${path}/${escapeKey(key)}`, depth + 1); }
      }
      active.delete(value);
    };
    walk(value, '', 0);
    const encoded = JSON.stringify(value);
    if (encoded === undefined) fail('invalidValue', '', 'presentation is not JSON');
    const captured = strictJson(encoded);
    return decode(captured.value, captured.floatingSyntax);
  });
  if (!checked.ok) {
    const { line, column, ...error } = checked.error;
    return { ok: false, error };
  }
  return checked;
}
export function parseDocument(source: string): Result<PresentationDocument> {
  return result(() => { const captured = strictJson(source); return decode(captured.value, captured.floatingSyntax); });
}
