import { CORE_ACTIONS, buildCatalogMap } from './catalog.ts';
import {
  canonicalStepKey,
  canonicalTriggerKey,
  deriveLiteralStep,
  parseTrigger,
  resolveConcreteStep,
} from './grammar.ts';
import { KEYBINDING_SCHEMA_V1 } from './schema.ts';
import type {
  ActionSpec,
  BindingEntry,
  ConcreteStep,
  Diagnostic,
  KeybindingDocumentV1,
  LayerKind,
  ModeEntry,
  PlatformId,
  ResolvedBinding,
  ResolvedKeymap,
  ResolvedMode,
  SurfaceId,
} from './types.ts';

export const ROOT_MODE_KEY = '';
export const DEFAULT_LEADER = 'ctrl+\\';
export const DEFAULT_LEADER_TIMEOUT_MS = 3000;

export interface ResolveOptions {
  surface: SurfaceId;
  platform: PlatformId;
  defaults: KeybindingDocumentV1;
  shared?: KeybindingDocumentV1 | null;
  local?: KeybindingDocumentV1 | null;
  catalog?: readonly ActionSpec[];
}

function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function modeKeyOf(mode: string | null): string {
  return mode ?? ROOT_MODE_KEY;
}

function resolveLeaderStep(raw: string, platform: PlatformId): ConcreteStep {
  const parsed = parseTrigger(raw);
  if (parsed.steps.length === 1) {
    const concrete = resolveConcreteStep(parsed.steps[0], platform);
    if (concrete) return concrete;
  }
  const fallback = parseTrigger(DEFAULT_LEADER);
  return resolveConcreteStep(fallback.steps[0], platform) ?? {
    ctrl: true,
    alt: false,
    shift: false,
    super: false,
    atom: { kind: 'logical', key: '\\' },
  };
}

function resolveModeDef(entry: ModeEntry, platform: PlatformId): ResolvedMode {
  const exitRaw = entry.exit_keys && entry.exit_keys.length > 0 ? entry.exit_keys : ['escape'];
  const exitSteps: ConcreteStep[] = [];
  const exitStepKeys: string[] = [];
  for (const keyText of exitRaw) {
    const parsed = parseTrigger(keyText);
    if (parsed.steps.length === 1) {
      const concrete = resolveConcreteStep(parsed.steps[0], platform);
      if (concrete) {
        exitSteps.push(concrete);
        exitStepKeys.push(canonicalStepKey(concrete));
      }
    }
  }
  return {
    id: entry.id.toLowerCase(),
    exclusive: entry.exclusive,
    oneShot: entry.one_shot === true,
    timeoutMs: typeof entry.timeout_ms === 'number' && entry.timeout_ms > 0 ? entry.timeout_ms : 0,
    exitSteps,
    exitStepKeys,
    blocked: new Set<string>(),
    label: entry.label && entry.label.trim() ? entry.label.trim() : entry.id.toUpperCase(),
  };
}

function expandTriggerSteps(
  rawKey: string,
  platform: PlatformId,
  leader: ConcreteStep,
  leaderLiteral: ConcreteStep | null,
): {
  mode: string | null;
  performable: boolean;
  unconsumed: boolean;
  variants: Array<{ steps: ConcreteStep[]; digitIndex?: number }>;
  unknownTokens: string[];
} {
  const parsed = parseTrigger(rawKey);
  if (parsed.unknownTokens.length > 0 || parsed.steps.length === 0) {
    return {
      mode: parsed.mode,
      performable: parsed.flags.performable,
      unconsumed: parsed.flags.unconsumed,
      variants: [],
      unknownTokens: parsed.unknownTokens.length > 0 ? parsed.unknownTokens : [rawKey],
    };
  }

  let variants: Array<{ steps: ConcreteStep[]; digitIndex?: number }> = [{ steps: [] }];
  for (const step of parsed.steps) {
    if (step.atom.kind === 'leader') {
      variants = variants.map((v) => ({ ...v, steps: [...v.steps, leader] }));
      continue;
    }
    if (step.atom.kind === 'literal') {
      if (!leaderLiteral) {
        return {
          mode: parsed.mode,
          performable: parsed.flags.performable,
          unconsumed: parsed.flags.unconsumed,
          variants: [],
          unknownTokens: ['literal'],
        };
      }
      variants = variants.map((v) => ({ ...v, steps: [...v.steps, leaderLiteral] }));
      continue;
    }
    if (step.atom.kind === 'digit_range') {
      const next: Array<{ steps: ConcreteStep[]; digitIndex?: number }> = [];
      for (const variant of variants) {
        for (let d = 1; d <= 9; d += 1) {
          const digitStep = resolveConcreteStep(
            {
              mods: step.mods,
              atom: parsed.flags.physical
                ? { kind: 'physical', code: `Digit${d}` }
                : { kind: 'logical', key: String(d) },
            },
            platform,
          );
          if (digitStep) {
            next.push({ steps: [...variant.steps, digitStep], digitIndex: d });
          }
        }
      }
      variants = next;
      continue;
    }
    const concrete = resolveConcreteStep(step, platform);
    if (!concrete) {
      return {
        mode: parsed.mode,
        performable: parsed.flags.performable,
        unconsumed: parsed.flags.unconsumed,
        variants: [],
        unknownTokens: [rawKey],
      };
    }
    variants = variants.map((v) => ({ ...v, steps: [...v.steps, concrete] }));
  }

  return {
    mode: parsed.mode,
    performable: parsed.flags.performable,
    unconsumed: parsed.flags.unconsumed,
    variants,
    unknownTokens: [],
  };
}

function isReservedAbortStep(step: ConcreteStep): boolean {
  if (step.atom.kind === 'logical') {
    if (!step.ctrl && !step.alt && !step.shift && !step.super && step.atom.key === 'escape') return true;
    if (step.ctrl && !step.alt && !step.shift && !step.super && (step.atom.key === 'c' || step.atom.key === 'd')) return true;
  }
  if (step.atom.kind === 'physical') {
    if (!step.ctrl && !step.alt && !step.shift && !step.super && step.atom.code === 'Escape') return true;
    if (step.ctrl && !step.alt && !step.shift && !step.super && (step.atom.code === 'KeyC' || step.atom.code === 'KeyD')) return true;
  }
  return false;
}

function targetMatches(entry: BindingEntry, surface: SurfaceId, platform: PlatformId): boolean {
  const target = entry.target;
  if (!target) return true;
  if (target.surface && target.surface !== 'all' && target.surface !== surface) return false;
  if (target.platform && target.platform !== 'all' && target.platform !== platform) return false;
  return true;
}

function sortLayerEntries(entries: Record<string, BindingEntry>): BindingEntry[] {
  return Object.values(entries).sort((a, b) => {
    const ta = a.updated_at_ms ?? 0;
    const tb = b.updated_at_ms ?? 0;
    if (ta !== tb) return ta - tb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function resolveKeymap(options: ResolveOptions): ResolvedKeymap {
  const { surface, platform } = options;
  const catalog = buildCatalogMap(options.catalog ?? CORE_ACTIONS);
  const diagnostics: Diagnostic[] = [];

  const layers: Array<{ kind: LayerKind; doc: KeybindingDocumentV1 }> = [
    { kind: 'defaults', doc: options.defaults },
  ];
  if (options.shared) layers.push({ kind: 'shared', doc: options.shared });
  if (options.local) layers.push({ kind: 'local', doc: options.local });

  for (const { kind, doc } of layers) {
    if (doc.schema && doc.schema !== KEYBINDING_SCHEMA_V1) {
      diagnostics.push({
        level: 'info',
        code: 'newer_schema',
        message: `Schema ${doc.schema} loaded best-effort`,
        layer: kind,
      });
    }
  }

  let leaderRaw = DEFAULT_LEADER;
  let leaderTimeoutMs = DEFAULT_LEADER_TIMEOUT_MS;
  let preset = 'monolex';
  for (const { doc } of layers) {
    if (doc.prefs?.leader?.value) leaderRaw = doc.prefs.leader.value;
    if (typeof doc.prefs?.leader_timeout_ms?.value === 'number' && doc.prefs.leader_timeout_ms.value > 0) {
      leaderTimeoutMs = doc.prefs.leader_timeout_ms.value;
    }
    if (doc.prefs?.preset?.value) preset = doc.prefs.preset.value;
  }

  const leader = resolveLeaderStep(leaderRaw, platform);
  const leaderLiteral = deriveLiteralStep(leader);

  const modes = new Map<string, ResolvedMode>();
  for (const { doc } of layers) {
    if (!doc.modes) continue;
    for (const rawMode of Object.values(doc.modes)) {
      const id = rawMode.id.toLowerCase();
      if (rawMode.deleted) {
        modes.delete(id);
      } else {
        modes.set(id, resolveModeDef(rawMode, platform));
      }
    }
  }

  const byMode = new Map<string, Map<string, ResolvedBinding[]>>();
  const ensureModeMap = (modeKey: string): Map<string, ResolvedBinding[]> => {
    let map = byMode.get(modeKey);
    if (!map) {
      map = new Map<string, ResolvedBinding[]>();
      byMode.set(modeKey, map);
    }
    return map;
  };

  for (const { kind: layer, doc } of layers) {
    const ordered = sortLayerEntries(doc.entries);
    for (const entry of ordered) {
      if (entry.deleted) continue;
      if (!targetMatches(entry, surface, platform)) continue;

      const expanded = expandTriggerSteps(entry.key, platform, leader, leaderLiteral);
      if (expanded.unknownTokens.length > 0 || expanded.variants.length === 0) {
        diagnostics.push({
          level: 'warning',
          code: 'unknown_key',
          message: `Unrecognized key token in ${entry.key}`,
          layer,
          entryId: entry.id,
          key: entry.key,
          action: entry.action,
        });
        continue;
      }

      const modeKey = modeKeyOf(expanded.mode);
      const modeMap = ensureModeMap(modeKey);
      const spec = catalog.get(entry.action);
      const when = entry.target?.when ?? spec?.defaultWhen ?? 'global';

      if (entry.action === 'unbind') {
        const onlyAction = typeof entry.args?.action === 'string' ? entry.args.action : null;
        for (const variant of expanded.variants) {
          const triggerKey = canonicalTriggerKey(variant.steps);
          const stack = modeMap.get(triggerKey);
          if (stack) {
            const kept = stack.filter((existing) => {
              if (existing.layer === layer) return true;
              const scopeMatches = when === 'global' || existing.when === when;
              const actionMatches = onlyAction === null || existing.action === onlyAction;
              return !(scopeMatches && actionMatches);
            });
            if (kept.length > 0) modeMap.set(triggerKey, kept);
            else modeMap.delete(triggerKey);
          }
          if (expanded.mode !== null && onlyAction === null) {
            modes.get(expanded.mode)?.blocked.add(triggerKey);
          }
        }
        continue;
      }

      if (entry.action !== 'ignore' && !spec) {
        diagnostics.push({
          level: 'info',
          code: 'unknown_action',
          message: `Unknown action ${entry.action} skipped on ${surface}`,
          layer,
          entryId: entry.id,
          key: entry.key,
          action: entry.action,
        });
        continue;
      }

      for (const variant of expanded.variants) {
        if (variant.steps.length > 1 && isReservedAbortStep(variant.steps[variant.steps.length - 1])) {
          diagnostics.push({
            level: 'warning',
            code: 'reserved_chord_key',
            message: `Reserved abort key in sequence ${entry.key}`,
            layer,
            entryId: entry.id,
            key: entry.key,
            action: entry.action,
          });
          continue;
        }

        const stepKeys = variant.steps.map(canonicalStepKey);
        const triggerKey = stepKeys.join('>');
        const stack = modeMap.get(triggerKey) ?? [];

        if (!expanded.performable && entry.action !== 'ignore') {
          const dup = stack.find(
            (existing) =>
              existing.layer === layer &&
              existing.when === when &&
              !existing.performable &&
              existing.action !== entry.action,
          );
          if (dup) {
            diagnostics.push({
              level: 'warning',
              code: 'duplicate_binding',
              message: `${triggerKey} bound to both ${dup.action} and ${entry.action} in ${layer}`,
              layer,
              entryId: entry.id,
              key: triggerKey,
              action: entry.action,
            });
          }
        }

        const args =
          variant.digitIndex !== undefined
            ? { ...(entry.args ?? {}), index: variant.digitIndex }
            : entry.args
              ? { ...entry.args }
              : undefined;

        const resolved: ResolvedBinding = {
          id: variant.digitIndex !== undefined ? `${entry.id}#${variant.digitIndex}` : entry.id,
          layer,
          mode: expanded.mode,
          steps: variant.steps,
          stepKeys,
          triggerKey,
          when,
          action: entry.action,
          ...(args ? { args } : {}),
          performable: expanded.performable,
          unconsumed: expanded.unconsumed,
        };

        stack.unshift(resolved);
        modeMap.set(triggerKey, stack);
      }
    }
  }

  const prefixesByMode = new Map<string, Set<string>>();
  const allBindings: ResolvedBinding[] = [];

  for (const [modeKey, modeMap] of byMode.entries()) {
    const prefixes = new Set<string>();
    for (const stack of modeMap.values()) {
      for (const binding of stack) {
        allBindings.push(binding);
        if (binding.stepKeys.length > 1) {
          for (let i = 1; i < binding.stepKeys.length; i += 1) {
            prefixes.add(binding.stepKeys.slice(0, i).join('>'));
          }
        }
      }
    }
    prefixesByMode.set(modeKey, prefixes);

    for (const [triggerKey, stack] of modeMap.entries()) {
      if (prefixes.has(triggerKey) && stack.length > 0) {
        diagnostics.push({
          level: 'warning',
          code: 'prefix_conflict',
          message: `${triggerKey} is both a single binding and a sequence prefix`,
          layer: stack[0].layer,
          key: triggerKey,
          action: stack[0].action,
        });
      }
    }
  }

  const hashPayload = allBindings
    .map((b) => `${b.mode ?? ''}|${b.triggerKey}|${b.when}|${b.action}|${b.layer}|${b.performable ? 1 : 0}|${b.unconsumed ? 1 : 0}`)
    .sort()
    .join('\n');

  return {
    surface,
    platform,
    leader,
    leaderRaw,
    leaderLiteral,
    leaderTimeoutMs,
    preset,
    modes,
    bindings: allBindings,
    byMode,
    prefixesByMode,
    catalog,
    diagnostics,
    hash: fnv1a(`${leaderRaw}\n${hashPayload}`),
  };
}
