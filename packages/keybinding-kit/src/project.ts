import { canonicalStepKey, formatStep, formatTrigger } from './grammar.ts';
import { ROOT_MODE_KEY } from './resolver.ts';
import type {
  HelpRow,
  HelpSection,
  HintItem,
  LayerKind,
  PlatformId,
  ResolvedBinding,
  ResolvedKeymap,
} from './types.ts';

const DOMAIN_TITLES: Readonly<Record<string, string>> = {
  view: 'View',
  sidebar: 'Sidebar',
  pane: 'Panes',
  session: 'Sessions',
  composer: 'Composer',
  terminal: 'Terminal',
  mode: 'Modes',
  palette: 'Menus & Palette',
  layout: 'Layout',
  help: 'Help',
  command: 'Local Commands',
};

const DOMAIN_ORDER: readonly string[] = [
  'view',
  'sidebar',
  'pane',
  'session',
  'composer',
  'terminal',
  'mode',
  'palette',
  'layout',
  'help',
  'command',
];

const LAYER_RANK: Readonly<Record<LayerKind, number>> = {
  defaults: 0,
  shared: 1,
  local: 2,
};

export function projectHelp(resolved: ResolvedKeymap, platform: PlatformId = resolved.platform): HelpSection[] {
  const bindingsByAction = new Map<string, ResolvedBinding[]>();
  for (const binding of resolved.bindings) {
    if (binding.action === 'ignore') continue;
    const list = bindingsByAction.get(binding.action) ?? [];
    list.push(binding);
    bindingsByAction.set(binding.action, list);
  }

  const byDomain = new Map<string, HelpRow[]>();

  for (const spec of resolved.catalog.values()) {
    if (!spec.surfaces.includes(resolved.surface)) continue;
    const list = bindingsByAction.get(spec.id) ?? [];
    const triggerSet = new Set<string>();
    let highestLayer: LayerKind = 'defaults';
    let when: string = spec.defaultWhen;

    for (const binding of list) {
      triggerSet.add(formatTrigger(binding.steps, binding.mode, platform));
      if (LAYER_RANK[binding.layer] > LAYER_RANK[highestLayer]) highestLayer = binding.layer;
      when = binding.when;
    }

    const row: HelpRow = {
      action: spec.id,
      title: spec.title,
      triggers: Array.from(triggerSet),
      when,
      layer: highestLayer,
      unbound: triggerSet.size === 0,
    };

    const rows = byDomain.get(spec.domain) ?? [];
    rows.push(row);
    byDomain.set(spec.domain, rows);
  }

  const sections: HelpSection[] = [];
  for (const domain of DOMAIN_ORDER) {
    const rows = byDomain.get(domain);
    if (!rows || rows.length === 0) continue;
    sections.push({
      domain,
      title: DOMAIN_TITLES[domain] ?? domain,
      rows,
    });
  }
  return sections;
}

export function projectLeaderHints(resolved: ResolvedKeymap, platform: PlatformId = resolved.platform): HintItem[] {
  const rootMap = resolved.byMode.get(ROOT_MODE_KEY);
  if (!rootMap) return [];
  const leaderPrefix = `${canonicalStepKey(resolved.leader)}>`;
  const hints: HintItem[] = [];
  const seen = new Set<string>();

  for (const [triggerKey, stack] of rootMap.entries()) {
    if (!triggerKey.startsWith(leaderPrefix)) continue;
    const top = stack[0];
    if (!top || top.action === 'ignore' || top.steps.length !== 2) continue;
    const dedupe = `${top.action}:${typeof top.args?.mode === 'string' ? top.args.mode : ''}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const spec = resolved.catalog.get(top.action);
    const label =
      top.action === 'mode.enter' && typeof top.args?.mode === 'string'
        ? top.args.mode
        : spec?.shortLabel ?? spec?.title ?? top.action;
    hints.push({
      key: formatStep(top.steps[1], platform),
      label,
      action: top.action,
      ...(top.args ? { args: top.args } : {}),
    });
  }
  return hints;
}

export function projectModeHints(
  resolved: ResolvedKeymap,
  modeId: string,
  platform: PlatformId = resolved.platform,
): HintItem[] {
  const modeMap = resolved.byMode.get(modeId.toLowerCase());
  if (!modeMap) return [];
  const hints: HintItem[] = [];
  for (const stack of modeMap.values()) {
    const top = stack[0];
    if (!top || top.action === 'ignore') continue;
    const spec = resolved.catalog.get(top.action);
    const label =
      typeof top.args?.direction === 'string'
        ? `${spec?.shortLabel ?? top.action} ${top.args.direction}`
        : spec?.shortLabel ?? spec?.title ?? top.action;
    hints.push({
      key: formatTrigger(top.steps, null, platform),
      label,
      action: top.action,
      ...(top.args ? { args: top.args } : {}),
    });
  }
  return hints;
}

export function projectHostForwardChords(resolved: ResolvedKeymap): string[] {
  const rootMap = resolved.byMode.get(ROOT_MODE_KEY);
  if (!rootMap) return [];
  const chords = new Set<string>();
  for (const stack of rootMap.values()) {
    const top = stack[0];
    if (!top || top.action === 'ignore' || top.steps.length !== 1) continue;
    const step = top.steps[0];
    if (!step.ctrl && !step.alt && !step.super) continue;
    const parts: string[] = [];
    if (step.super) parts.push('Meta');
    if (step.ctrl) parts.push('Ctrl');
    if (step.alt) parts.push('Alt');
    if (step.shift) parts.push('Shift');
    if (step.atom.kind === 'physical') {
      const code = step.atom.code;
      if (code.startsWith('Key') && code.length === 4) parts.push(code.slice(3).toLowerCase());
      else if (code.startsWith('Digit') && code.length === 6) parts.push(code.slice(5));
      else if (code === 'BracketLeft') parts.push('[');
      else if (code === 'BracketRight') parts.push(']');
      else if (code === 'Backslash') parts.push('\\');
      else if (code === 'Tab') parts.push('Tab');
      else continue;
    } else {
      const k = step.atom.key;
      if (k === 'tab') parts.push('Tab');
      else if (k.length === 1) parts.push(k.toLowerCase());
      else continue;
    }
    chords.add(parts.join('+'));
  }
  return Array.from(chords);
}
