import { isLocalOnlyAction } from './catalog.ts';
import type {
  ActionSpec,
  BindingEntry,
  KeybindingDocumentV1,
  KeybindingPrefs,
  ModeEntry,
  RuleTarget,
  StampedValue,
} from './types.ts';

export const KEYBINDING_SCHEMA_V1 = 'monolex.keybindings.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function collectExtra(obj: Record<string, unknown>, known: ReadonlySet<string>): Record<string, unknown> | undefined {
  let extra: Record<string, unknown> | undefined;
  for (const [k, v] of Object.entries(obj)) {
    if (!known.has(k)) {
      if (!extra) extra = {};
      extra[k] = v;
    }
  }
  return extra;
}

function parseStampedString(raw: unknown): StampedValue<string> | undefined {
  if (typeof raw === 'string' && raw.trim()) return { value: raw.trim() };
  if (!isRecord(raw) || typeof raw.value !== 'string' || !raw.value.trim()) return undefined;
  const result: StampedValue<string> = { value: raw.value.trim() };
  if (typeof raw.updated_at_ms === 'number' && Number.isFinite(raw.updated_at_ms)) result.updated_at_ms = raw.updated_at_ms;
  if (typeof raw.actor === 'string') result.actor = raw.actor;
  const extra = collectExtra(raw, new Set(['value', 'updated_at_ms', 'actor']));
  if (extra) result.extra = extra;
  return result;
}

function parseStampedNumber(raw: unknown): StampedValue<number> | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return { value: raw };
  if (!isRecord(raw) || typeof raw.value !== 'number' || !Number.isFinite(raw.value)) return undefined;
  const result: StampedValue<number> = { value: raw.value };
  if (typeof raw.updated_at_ms === 'number' && Number.isFinite(raw.updated_at_ms)) result.updated_at_ms = raw.updated_at_ms;
  if (typeof raw.actor === 'string') result.actor = raw.actor;
  const extra = collectExtra(raw, new Set(['value', 'updated_at_ms', 'actor']));
  if (extra) result.extra = extra;
  return result;
}

function parseTarget(raw: unknown): RuleTarget | undefined {
  if (!isRecord(raw)) return undefined;
  const target: RuleTarget = {};
  if (typeof raw.surface === 'string' && raw.surface.trim()) target.surface = raw.surface.trim();
  if (typeof raw.platform === 'string' && raw.platform.trim()) target.platform = raw.platform.trim();
  if (typeof raw.when === 'string' && raw.when.trim()) target.when = raw.when.trim();
  return Object.keys(target).length > 0 ? target : undefined;
}

function parseEntry(id: string, raw: unknown): BindingEntry | null {
  if (!isRecord(raw)) return null;
  const key = typeof raw.key === 'string' ? raw.key : '';
  const action = typeof raw.action === 'string' ? raw.action : '';
  if (!key || !action) return null;
  const entry: BindingEntry = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : id,
    key,
    action,
  };
  if (isRecord(raw.args)) entry.args = { ...raw.args };
  const target = parseTarget(raw.target);
  if (target) entry.target = target;
  if (typeof raw.updated_at_ms === 'number' && Number.isFinite(raw.updated_at_ms)) entry.updated_at_ms = raw.updated_at_ms;
  if (typeof raw.actor === 'string') entry.actor = raw.actor;
  if (typeof raw.deleted === 'boolean') entry.deleted = raw.deleted;
  const extra = collectExtra(raw, new Set(['id', 'key', 'action', 'args', 'target', 'updated_at_ms', 'actor', 'deleted']));
  if (extra) entry.extra = extra;
  return entry;
}

function parseMode(id: string, raw: unknown): ModeEntry | null {
  if (!isRecord(raw)) return null;
  const mode: ModeEntry = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : id,
    exclusive: raw.exclusive === true,
  };
  if (typeof raw.one_shot === 'boolean') mode.one_shot = raw.one_shot;
  if (typeof raw.timeout_ms === 'number' && Number.isFinite(raw.timeout_ms)) mode.timeout_ms = raw.timeout_ms;
  if (Array.isArray(raw.exit_keys)) {
    mode.exit_keys = raw.exit_keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0);
  }
  if (typeof raw.label === 'string') mode.label = raw.label;
  if (typeof raw.updated_at_ms === 'number' && Number.isFinite(raw.updated_at_ms)) mode.updated_at_ms = raw.updated_at_ms;
  if (typeof raw.actor === 'string') mode.actor = raw.actor;
  if (typeof raw.deleted === 'boolean') mode.deleted = raw.deleted;
  const extra = collectExtra(raw, new Set(['id', 'exclusive', 'one_shot', 'timeout_ms', 'exit_keys', 'label', 'updated_at_ms', 'actor', 'deleted']));
  if (extra) mode.extra = extra;
  return mode;
}

export function emptyDocument(): KeybindingDocumentV1 {
  return { schema: KEYBINDING_SCHEMA_V1, entries: {} };
}

export function parseDocument(raw: unknown): KeybindingDocumentV1 {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return emptyDocument();
    }
  }
  if (!isRecord(value)) return emptyDocument();

  const schema = typeof value.schema === 'string' && value.schema ? value.schema : KEYBINDING_SCHEMA_V1;
  const doc: KeybindingDocumentV1 = { schema, entries: {} };

  if (isRecord(value.prefs)) {
    const prefs: KeybindingPrefs = {};
    const leader = parseStampedString(value.prefs.leader);
    if (leader) prefs.leader = leader;
    const timeout = parseStampedNumber(value.prefs.leader_timeout_ms);
    if (timeout) prefs.leader_timeout_ms = timeout;
    const preset = parseStampedString(value.prefs.preset);
    if (preset) prefs.preset = preset;
    const prefsExtra = collectExtra(value.prefs, new Set(['leader', 'leader_timeout_ms', 'preset']));
    if (prefsExtra) prefs.extra = prefsExtra;
    if (Object.keys(prefs).length > 0) doc.prefs = prefs;
  }

  if (isRecord(value.modes)) {
    const modes: Record<string, ModeEntry> = {};
    for (const [id, rawMode] of Object.entries(value.modes)) {
      const mode = parseMode(id, rawMode);
      if (mode) modes[id] = mode;
    }
    if (Object.keys(modes).length > 0) doc.modes = modes;
  }

  if (isRecord(value.entries)) {
    for (const [id, rawEntry] of Object.entries(value.entries)) {
      const entry = parseEntry(id, rawEntry);
      if (entry) doc.entries[id] = entry;
    }
  } else if (Array.isArray(value.bindings)) {
    value.bindings.forEach((rawEntry, index) => {
      const id = `legacy:${index}`;
      const entry = parseEntry(id, rawEntry);
      if (entry) doc.entries[entry.id] = entry;
    });
  }

  const extra = collectExtra(value, new Set(['schema', 'prefs', 'modes', 'entries']));
  if (extra) doc.extra = extra;
  return doc;
}

function serializeStamped<T>(stamped: StampedValue<T>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(stamped.extra ?? {}), value: stamped.value };
  if (stamped.updated_at_ms !== undefined) out.updated_at_ms = stamped.updated_at_ms;
  if (stamped.actor !== undefined) out.actor = stamped.actor;
  return out;
}

export function serializeDocument(doc: KeybindingDocumentV1): Record<string, unknown> {
  const out: Record<string, unknown> = {
    ...(doc.extra ?? {}),
    schema: doc.schema || KEYBINDING_SCHEMA_V1,
  };

  if (doc.prefs) {
    const prefsOut: Record<string, unknown> = { ...(doc.prefs.extra ?? {}) };
    if (doc.prefs.leader) prefsOut.leader = serializeStamped(doc.prefs.leader);
    if (doc.prefs.leader_timeout_ms) prefsOut.leader_timeout_ms = serializeStamped(doc.prefs.leader_timeout_ms);
    if (doc.prefs.preset) prefsOut.preset = serializeStamped(doc.prefs.preset);
    if (Object.keys(prefsOut).length > 0) out.prefs = prefsOut;
  }

  if (doc.modes && Object.keys(doc.modes).length > 0) {
    const modesOut: Record<string, unknown> = {};
    for (const [id, mode] of Object.entries(doc.modes)) {
      const m: Record<string, unknown> = { ...(mode.extra ?? {}), id: mode.id, exclusive: mode.exclusive };
      if (mode.one_shot !== undefined) m.one_shot = mode.one_shot;
      if (mode.timeout_ms !== undefined) m.timeout_ms = mode.timeout_ms;
      if (mode.exit_keys !== undefined) m.exit_keys = [...mode.exit_keys];
      if (mode.label !== undefined) m.label = mode.label;
      if (mode.updated_at_ms !== undefined) m.updated_at_ms = mode.updated_at_ms;
      if (mode.actor !== undefined) m.actor = mode.actor;
      if (mode.deleted !== undefined) m.deleted = mode.deleted;
      modesOut[id] = m;
    }
    out.modes = modesOut;
  }

  const entriesOut: Record<string, unknown> = {};
  for (const [id, entry] of Object.entries(doc.entries)) {
    const e: Record<string, unknown> = { ...(entry.extra ?? {}), id: entry.id, key: entry.key, action: entry.action };
    if (entry.args !== undefined) e.args = { ...entry.args };
    if (entry.target !== undefined) e.target = { ...entry.target };
    if (entry.updated_at_ms !== undefined) e.updated_at_ms = entry.updated_at_ms;
    if (entry.actor !== undefined) e.actor = entry.actor;
    if (entry.deleted !== undefined) e.deleted = entry.deleted;
    entriesOut[id] = e;
  }
  out.entries = entriesOut;
  return out;
}

export function nextUpdatedAtMs(previousMs: number | undefined, nowMs: number = Date.now()): number {
  const prev = previousMs ?? 0;
  return nowMs > prev ? nowMs : prev + 1;
}

export function exportSharedDocument(
  doc: KeybindingDocumentV1,
  catalog: ReadonlyMap<string, ActionSpec>,
): KeybindingDocumentV1 {
  const entries: Record<string, BindingEntry> = {};
  for (const [id, entry] of Object.entries(doc.entries)) {
    if (entry.deleted) continue;
    if (isLocalOnlyAction(entry.action, catalog)) continue;
    entries[id] = { ...entry };
  }
  const modes: Record<string, ModeEntry> = {};
  if (doc.modes) {
    for (const [id, mode] of Object.entries(doc.modes)) {
      if (mode.deleted) continue;
      modes[id] = { ...mode };
    }
  }
  return {
    schema: doc.schema || KEYBINDING_SCHEMA_V1,
    ...(doc.prefs ? { prefs: { ...doc.prefs } } : {}),
    ...(Object.keys(modes).length > 0 ? { modes } : {}),
    entries,
    ...(doc.extra ? { extra: { ...doc.extra } } : {}),
  };
}

export function actionSlotId(action: string, target?: RuleTarget, slot = 0): string {
  const surface = target?.surface ?? 'all';
  const platform = target?.platform ?? 'all';
  const when = target?.when ?? 'global';
  return slot > 0 ? `act:${surface}:${platform}:${when}:${action}#${slot}` : `act:${surface}:${platform}:${when}:${action}`;
}

export function triggerSlotId(canonicalTrigger: string, target?: RuleTarget): string {
  const surface = target?.surface ?? 'all';
  const platform = target?.platform ?? 'all';
  const when = target?.when ?? 'global';
  return `trg:${surface}:${platform}:${when}:${canonicalTrigger}`;
}

export function upsertEntry(doc: KeybindingDocumentV1, entry: BindingEntry, nowMs: number = Date.now()): KeybindingDocumentV1 {
  const prev = doc.entries[entry.id];
  const updated_at_ms = nextUpdatedAtMs(prev?.updated_at_ms, nowMs);
  const nextEntry: BindingEntry = {
    ...(prev?.extra ? { extra: { ...prev.extra } } : {}),
    ...entry,
    updated_at_ms,
    deleted: false,
  };
  return {
    ...doc,
    entries: {
      ...doc.entries,
      [entry.id]: nextEntry,
    },
  };
}

export function deleteEntry(doc: KeybindingDocumentV1, id: string, actor?: string, nowMs: number = Date.now()): KeybindingDocumentV1 {
  const prev = doc.entries[id];
  if (!prev) return doc;
  const updated_at_ms = nextUpdatedAtMs(prev.updated_at_ms, nowMs);
  return {
    ...doc,
    entries: {
      ...doc.entries,
      [id]: {
        ...prev,
        deleted: true,
        updated_at_ms,
        ...(actor ? { actor } : {}),
      },
    },
  };
}
