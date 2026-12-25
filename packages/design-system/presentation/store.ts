import { emptyDocument, readDocument } from './document.ts';
import { escapeKey, type Diagnostic, type JsonValue, type PresentationDocument } from './model.ts';

export interface Observation { revision: string; document: JsonValue | null }
export interface Capture { source: string; observation: Observation }
export type StoreErrorKind = 'conflict' | 'invalidDocument' | 'unavailable' | 'io';
export class StoreFailure extends Error {
  readonly kind: StoreErrorKind;
  readonly diagnostic: Diagnostic | undefined;
  constructor(kind: StoreErrorKind, message: string, diagnostic?: Diagnostic) { super(message); this.kind = kind; this.diagnostic = diagnostic; }
}
export interface PreferenceStore {
  read(): Promise<Capture>;
  commit(expected: Observation, proposed: PresentationDocument): Promise<Capture>;
  subscribe?(invalidate: () => void): () => void;
  close?(): void;
}
function object(value: JsonValue | undefined): value is { [key: string]: JsonValue } {
  return value !== null && value !== undefined && typeof value === 'object' && !Array.isArray(value);
}
export function jsonValue(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map((item: unknown) => jsonValue(item));
  if (typeof value === 'object') {
    const copy: { [key: string]: JsonValue } = {};
    for (const [key, child] of Object.entries(value)) Object.defineProperty(copy, key, { value: jsonValue(child), enumerable: true, writable: true, configurable: true });
    return copy;
  }
  throw new StoreFailure('invalidDocument', 'expected a finite JSON value');
}
export function checkedDocument(value: unknown): PresentationDocument {
  const checked = readDocument(value);
  if (!checked.ok) throw new StoreFailure('invalidDocument', checked.error.message, checked.error);
  return checked.value;
}
function same(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  if (a === b) return true;
  if (object(a) && object(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
  }
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, at) => same(item, b[at]));
}
interface Change { path: string[]; after: JsonValue | undefined }
function differences(before: JsonValue, after: JsonValue, path: string[], changes: Change[]): void {
  if (!object(before) || !object(after)) return;
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = Object.hasOwn(before, key) ? before[key] : undefined, b = Object.hasOwn(after, key) ? after[key] : undefined;
    if (same(a, b)) continue;
    const next = [...path, key];
    if (object(b) && (object(a) || (a === undefined && Object.keys(b).length > 0))) differences(a ?? {}, b, next, changes);
    else changes.push({ path: next, after: b });
  }
}
function at(document: JsonValue, path: readonly string[]): JsonValue | undefined {
  let value: JsonValue | undefined = document;
  for (const key of path) value = object(value) && Object.hasOwn(value, key) ? value[key] : undefined;
  return value;
}
function put(document: JsonValue, change: Change): void {
  let value = document;
  for (const [index, key] of change.path.entries()) {
    if (!object(value)) throw new StoreFailure('conflict', `configuration parent changed at /${change.path.slice(0, index).map(escapeKey).join('/')}`);
    if (index === change.path.length - 1) {
      if (change.after === undefined) delete value[key];
      else Object.defineProperty(value, key, { value: structuredClone(change.after), enumerable: true, writable: true, configurable: true });
    } else {
      if (!Object.hasOwn(value, key)) Object.defineProperty(value, key, { value: {}, enumerable: true, writable: true, configurable: true });
      const child = value[key];
      if (child === undefined) throw new StoreFailure('conflict', 'configuration parent is absent');
      value = child;
    }
  }
}
export function rebase(expected: Observation, proposed: PresentationDocument, current: Observation): PresentationDocument {
  const before = expected.document === null ? emptyDocument() : checkedDocument(expected.document);
  const present = current.document === null ? emptyDocument() : checkedDocument(current.document);
  const after = checkedDocument(proposed);
  const changes: Change[] = [];
  differences(jsonValue(before), jsonValue(after), [], changes);
  const merged = jsonValue(present);
  for (const change of changes) {
    const value = at(merged, change.path);
    if (same(value, change.after)) continue;
    put(merged, change);
  }
  return checkedDocument(merged);
}
