import { CONTRACT } from './contract.ts';
import { contrastRgb } from './color-math.mjs';
import { knownSelection, readDocument, selection, themeReference, validateColor } from './document.ts';
import { orderValue } from './navigation.ts';
import { PresentationFailure, ROLE_IDS, escapeKey, fail, result, type Badge, type Base, type Color, type ColorDepth, type CompactPolicy,
  type Context, type Diagnostic, type Effective, type Foreground, type Layer, type LiteralColor, type Origin,
  type ResolvedColor, type Result, type Snapshot, type ThemeOverrides, type ThemeSelection } from './model.ts';

type Colors = Map<string, Effective<Color>>;
interface RuntimeSlots { foreground: Effective<Foreground>; background: Effective<Color> }
interface Follow<T> { value: T; references: string[] }
const level = { base: 0, legacy: 1, user: 2, preview: 3 };
const clone = <T>(value: T): T => structuredClone(value);
function canonical(value: Color): Color;
function canonical(value: Foreground): Foreground;
function canonical(value: Foreground): Foreground { return typeof value === 'string' && value.startsWith('#') ? `#${value.slice(1).toLowerCase()}` : typeof value === 'string' ? value : 'ansi' in value ? { ansi: value.ansi } : { ref: value.ref }; }
const origin = (layer: Layer, path: string, reset = false): Origin => ({ layer: layer.kind, source: layer.source, revision: layer.revision, path, reset });
const baseOrigin = (base: Base, path: string): Origin => ({ layer: 'base', source: base.source, revision: base.revision, path, reset: false });
function apply<T>(current: Effective<T>, value: T | null | undefined, base: T, layer: Layer, path: string): Effective<T> {
  return value === undefined ? current : { value: clone(value === null ? base : value), origin: origin(layer, path, value === null) };
}
function known<T>(value: T | null | undefined, values: readonly T[]): T | null | undefined {
  return value === null || value === undefined || values.includes(value) ? value : undefined;
}
function get<T>(values: ReadonlyMap<string, T>, key: string, path = '/base'): T {
  const value = values.get(key);
  if (value === undefined) fail('invalidBase', path, `missing source value ${key}`);
  return value;
}
function layers(input: readonly Layer[]): Layer[] {
  let previous = level.legacy;
  return input.map((layer) => {
    const current = level[layer.kind];
    if (current < previous) fail('invalidValue', '/layers', 'expected legacy, user, then preview layers');
    previous = current;
    const decoded = readDocument(layer.document);
    if (!decoded.ok) {
      const error = new PresentationFailure(decoded.error.code, decoded.error.path, decoded.error.message);
      Object.assign(error.diagnostic, decoded.error); throw error;
    }
    return { ...layer, document: decoded.value };
  });
}
export function selectTheme(factory: ThemeSelection, input: readonly Layer[]): Result<Effective<ThemeSelection>> {
  return result(() => {
    selection(factory, '/factory/theme');
    let chosen: Effective<ThemeSelection> = { value: clone(factory), origin: { layer: 'base', source: 'factory', revision: '', path: '/appearance/theme', reset: false } };
    for (const layer of layers(input)) chosen = apply(chosen, knownSelection(layer.document.appearance?.theme), factory, layer, '/appearance/theme');
    return chosen;
  });
}
function dormant(path: string, id: string): Diagnostic {
  return { code: 'dormantPreference', path, message: `${id} is absent from this source; preference retained without creating an action` };
}
function overlay(colors: Colors, runtimes: Map<string, RuntimeSlots>, base: Colors, runtimeBase: Map<string, RuntimeSlots>,
  value: ThemeOverrides, layer: Layer, path: string, diagnostics: Diagnostic[]): void {
  for (const [id, color] of Object.entries(value.roles ?? {})) {
    const original = base.get(id);
    if (original === undefined) continue;
    colors.set(id, { value: clone(color ?? original.value), origin: origin(layer, `${path}/roles/${id}`, color === null) });
  }
  for (const [id, override] of Object.entries(value.runtimeColors ?? {})) {
    const at = `${path}/runtimeColors/${escapeKey(id)}`, current = runtimes.get(id);
    if (!current) { diagnostics.push(dormant(at, id)); continue; }
    const original = get(runtimeBase, id);
    if (override === null) {
      current.foreground = { value: clone(original.foreground.value), origin: origin(layer, `${at}/foreground`, true) };
      current.background = { value: clone(original.background.value), origin: origin(layer, `${at}/background`, true) };
    } else {
      current.foreground = apply(current.foreground, override.foreground, original.foreground.value, layer, `${at}/foreground`);
      current.background = apply(current.background, override.background, original.background.value, layer, `${at}/background`);
    }
  }
}
function follow(color: Color, colors: Colors, visits: { count: number }, stack?: Set<string>, depth?: number): Follow<LiteralColor>;
function follow(color: Foreground, colors: Colors, visits: { count: number }, stack?: Set<string>, depth?: number): Follow<LiteralColor | 'auto'>;
function follow(color: Foreground, colors: Colors, visits: { count: number }, stack = new Set<string>(), depth = 0): Follow<LiteralColor | 'auto'> {
  visits.count += 1;
  if (visits.count > CONTRACT.maxVisits) fail('visitLimit', '/roles', 'alias visit budget exceeded');
  if (typeof color === 'string' || 'ansi' in color) return { value: typeof color === 'string' && color.startsWith('#') ? `#${color.slice(1).toLowerCase()}` : typeof color === 'string' ? color : { ansi: color.ansi }, references: [] };
  const id = color.ref;
  if (stack.has(id)) fail('aliasCycle', `/roles/${id}`, 'cyclic semantic color alias');
  if (depth >= CONTRACT.maxAliasLevels) fail('depthLimit', `/roles/${id}`, 'alias chain exceeds64 levels');
  const target = colors.get(id);
  if (!target) fail('missingReference', `/roles/${id}`, 'semantic color reference is missing');
  stack.add(id);
  const resolved = follow(target.value, colors, visits, stack, depth + 1);
  stack.delete(id);
  return { value: resolved.value, references: [id, ...resolved.references] };
}
function rgb(color: LiteralColor, background: boolean, context: Context): number | null {
  if (color === 'terminal') return (background ? context.terminalBackground : context.terminalForeground) ?? null;
  if (typeof color === 'string') return Number.parseInt(color.slice(1), 16);
  return context.physicalPalette?.[color.ansi] ?? null;
}
function revision(value: unknown): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(JSON.stringify(value))) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return `view:${hash.toString(16).padStart(16, '0')}`;
}

export function resolve(base: Base, input: readonly Layer[], context: Context = {}): Result<Snapshot> {
  return result(() => {
    const ordered = layers(input);
    themeReference(base.themeRef, '/base/themeRef', true);
    if (Object.keys(base.roles).length !== ROLE_IDS.length || ROLE_IDS.some((id) => !Object.hasOwn(base.roles, id))) fail('invalidBase', '/base/roles', 'base must supply every canonical role');
    const colors: Colors = new Map();
    for (const [id, color] of Object.entries(base.roles)) { validateColor(color, id); colors.set(id, { value: clone(color), origin: baseOrigin(base, `/roles/${id}`) }); }
    const baseColors = clone(colors);
    const runtimes = new Map<string, RuntimeSlots>();
    for (const [id, badge] of Object.entries(base.runtimes)) {
      validateColor(badge.foreground, id); validateColor(badge.background, id);
      runtimes.set(id, { foreground: { value: clone(badge.foreground), origin: baseOrigin(base, `/runtimeColors/${id}/foreground`) },
        background: { value: clone(badge.background), origin: baseOrigin(base, `/runtimeColors/${id}/background`) } });
    }
    const runtimeBase = clone(runtimes);
    let colorDepth: Effective<ColorDepth> = { value: base.colorDepth, origin: baseOrigin(base, '/colorDepth') };
    let groups: Effective<readonly (string | null)[]> = { value: [...base.groups], origin: baseOrigin(base, '/navigation/new/groups') };
    let compact: Effective<CompactPolicy> = { value: base.compact, origin: baseOrigin(base, '/navigation/new/compact') };
    const ranks = new Map<string, Effective<number>>(base.offers.map((offer) => [offer.key, { value: offer.rank, origin: baseOrigin(base, `/navigation/new/ranks/${offer.key}`) }]));
    const diagnostics: Diagnostic[] = [];
    for (const layer of ordered) {
      const appearance = layer.document.appearance ?? {};
      colorDepth = apply(colorDepth, known(appearance.colorDepth, CONTRACT.colorDepths), base.colorDepth, layer, '/appearance/colorDepth');
      overlay(colors, runtimes, baseColors, runtimeBase, appearance, layer, '/appearance', diagnostics);
      if (appearance.byTheme && Object.hasOwn(appearance.byTheme, base.themeRef)) {
        const scoped = appearance.byTheme[base.themeRef], at = `/appearance/byTheme/${escapeKey(base.themeRef)}`;
        if (scoped === null) {
          for (const [id] of colors) colors.set(id, { value: clone(get(baseColors, id).value), origin: origin(layer, `${at}/roles/${id}`, true) });
          for (const [id, badge] of runtimes) {
            const original = get(runtimeBase, id);
            badge.foreground = { value: clone(original.foreground.value), origin: origin(layer, `${at}/runtimeColors/${id}/foreground`, true) };
            badge.background = { value: clone(original.background.value), origin: origin(layer, `${at}/runtimeColors/${id}/background`, true) };
          }
        } else if (scoped !== undefined) overlay(colors, runtimes, baseColors, runtimeBase, scoped, layer, at, diagnostics);
      }
      const preferences = layer.document.navigation?.new ?? {};
      if (preferences.groups === null) groups = { value: [...base.groups], origin: origin(layer, '/navigation/new/groups', true) };
      else if (preferences.groups !== undefined) {
        const value: (string | null)[] = [];
        for (const id of preferences.groups) {
          if (base.groups.includes(id) || base.offers.some((offer) => offer.group === id)) value.push(id);
          else diagnostics.push(dormant('/navigation/new/groups', id));
        }
        for (const group of [...base.groups, ...base.offers.map((offer) => offer.group)]) if (!value.includes(group)) value.push(group);
        groups = { value, origin: origin(layer, '/navigation/new/groups') };
      }
      compact = apply(compact, known(preferences.compact, CONTRACT.compactPolicies), base.compact, layer, '/navigation/new/compact');
      for (const [id, rank] of Object.entries(preferences.ranks ?? {})) {
        const at = `/navigation/new/ranks/${escapeKey(id)}`, original = base.offers.find((offer) => offer.key === id);
        if (ranks.has(id) && original) ranks.set(id, { value: rank ?? original.rank, origin: origin(layer, at, rank === null) });
        else diagnostics.push(dormant(at, id));
      }
    }
    const visits = { count: 0 }, resolved = new Map<string, ResolvedColor>();
    for (const [id, color] of colors) {
      const final = follow(color.value, colors, visits), original = follow(get(baseColors, id).value, baseColors, visits);
      resolved.set(id, { base: original.value, requested: canonical(color.value), value: final.value, origin: color.origin, references: final.references });
    }
    const badges = new Map<string, Badge>();
    for (const [id, current] of runtimes) {
      const original = get(runtimeBase, id), background = follow(current.background.value, colors, visits), foreground = follow(current.foreground.value, colors, visits);
      const originalBg = follow(original.background.value, baseColors, visits), originalFg = follow(original.foreground.value, baseColors, visits);
      if (originalFg.value === 'auto') fail('invalidBase', '/base/runtimes', 'source auto ink is not a literal default');
      let foregroundValue = foreground.value;
      const bgRgb = rgb(background.value, true, context);
      if (foregroundValue === 'auto') {
        if (bgRgb !== null) foregroundValue = contrastRgb(0, bgRgb) >= contrastRgb(0xffffff, bgRgb) ? '#000000' : '#ffffff';
        else { foregroundValue = originalFg.value; diagnostics.push({ code: 'unmeasuredContrast', path: `/runtimeColors/${id}`, message: 'auto ink uses the source fallback; actual terminal background RGB is unmeasured' }); }
      }
      const fg: ResolvedColor<Foreground> = { base: originalFg.value, requested: canonical(current.foreground.value), value: foregroundValue, origin: current.foreground.origin, references: foreground.references };
      const bg: ResolvedColor = { base: originalBg.value, requested: canonical(current.background.value), value: background.value, origin: current.background.origin, references: background.references };
      const fgRgb = rgb(fg.value, false, context);
      let contrast: Badge['contrast'] = { state: 'unmeasured' };
      if (fgRgb !== null && bgRgb !== null) {
        const ratio = contrastRgb(fgRgb, bgRgb); contrast = { state: 'known', ratio };
        if (ratio < 4.5 && (level[fg.origin.layer] >= level.user || level[bg.origin.layer] >= level.user)) diagnostics.push({ code: 'lowContrast', path: `/runtimeColors/${id}`, message: `requested badge pair has contrast ${ratio.toFixed(2)}:1; explicit colors retained` });
      }
      badges.set(id, { foreground: fg, background: bg, contrast });
    }
    const offerOrder = orderValue(base.offers, groups.value, new Map([...ranks].map(([id, rank]) => [id, rank.value])));
    return { revision: revision([base, ordered, context]), themeRef: base.themeRef, colorDepth, roles: Object.fromEntries(resolved), runtimes: Object.fromEntries(badges),
      groups, compact, ranks: Object.fromEntries(ranks), offerOrder, diagnostics };
  });
}
