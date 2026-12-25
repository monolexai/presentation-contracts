import type {
  ConcreteStep,
  KeyAtom,
  Modifiers,
  NormalizedKeyEvent,
  ParsedStep,
  ParsedTrigger,
  PlatformId,
  TriggerFlags,
} from './types.ts';

const NAMED_LOGICAL_KEYS: Readonly<Record<string, string>> = {
  up: 'arrowup',
  arrowup: 'arrowup',
  '↑': 'arrowup',
  down: 'arrowdown',
  arrowdown: 'arrowdown',
  '↓': 'arrowdown',
  left: 'arrowleft',
  arrowleft: 'arrowleft',
  '←': 'arrowleft',
  right: 'arrowright',
  arrowright: 'arrowright',
  '→': 'arrowright',
  tab: 'tab',
  backtab: 'backtab',
  enter: 'enter',
  return: 'enter',
  esc: 'escape',
  escape: 'escape',
  space: ' ',
  backspace: 'backspace',
  del: 'delete',
  delete: 'delete',
  ins: 'insert',
  insert: 'insert',
  home: 'home',
  end: 'end',
  pgup: 'pageup',
  pageup: 'pageup',
  pgdn: 'pagedown',
  pagedown: 'pagedown',
  plus: '+',
  minus: '-',
};

const LOGICAL_TO_PHYSICAL: Readonly<Record<string, string>> = {
  '\\': 'Backslash',
  '`': 'Backquote',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '-': 'Minus',
  '=': 'Equal',
  ' ': 'Space',
  tab: 'Tab',
  enter: 'Enter',
  escape: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
};

const PHYSICAL_DISPLAY: Readonly<Record<string, string>> = {
  Backslash: '\\',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Minus: '-',
  Equal: '=',
  Space: 'Space',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

function emptyMods(): Modifiers {
  return { ctrl: false, alt: false, shift: false, super: false, primary: false };
}

function splitStepToken(raw: string): { modParts: string[]; keyPart: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === '+') return { modParts: [], keyPart: '+' };
  const lastPlus = trimmed.lastIndexOf('+');
  if (lastPlus === -1) return { modParts: [], keyPart: trimmed };
  if (lastPlus === trimmed.length - 1) {
    if (lastPlus >= 1 && trimmed[lastPlus - 1] === '+') {
      const prefix = trimmed.slice(0, lastPlus - 1);
      return { modParts: prefix ? prefix.split('+').filter(Boolean) : [], keyPart: '+' };
    }
    return null;
  }
  const modRaw = trimmed.slice(0, lastPlus);
  const keyPart = trimmed.slice(lastPlus + 1);
  return { modParts: modRaw.split('+').filter(Boolean), keyPart };
}

function logicalToPhysicalCode(key: string): string | null {
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (/^f([1-9]|1[0-2])$/.test(key)) return key.toUpperCase();
  return LOGICAL_TO_PHYSICAL[key] ?? null;
}

function parseKeyAtom(keyPart: string, forcePhysical: boolean, mods: Modifiers): KeyAtom {
  if (keyPart === '<leader>') return { kind: 'leader' };
  if (keyPart === 'literal') return { kind: 'literal' };
  if (keyPart === '1-9') return { kind: 'digit_range' };

  if (keyPart.startsWith('[') && keyPart.endsWith(']') && keyPart.length > 2) {
    return { kind: 'physical', code: keyPart.slice(1, -1) };
  }

  const lower = keyPart.toLowerCase();
  const named = NAMED_LOGICAL_KEYS[lower];
  if (named !== undefined) {
    if (forcePhysical) {
      const code = logicalToPhysicalCode(named);
      if (code) return { kind: 'physical', code };
    }
    return { kind: 'logical', key: named };
  }

  if (/^f([1-9]|1[0-2])$/.test(lower)) {
    if (forcePhysical) return { kind: 'physical', code: lower.toUpperCase() };
    return { kind: 'logical', key: lower };
  }

  const chars = Array.from(keyPart);
  if (chars.length === 1) {
    const ch = chars[0];
    if (forcePhysical) {
      const code = logicalToPhysicalCode(ch);
      if (code) return { kind: 'physical', code };
    }
    const hasNonShiftMod = mods.ctrl || mods.alt || mods.super || mods.primary;
    if (!hasNonShiftMod && mods.shift && ch >= 'a' && ch <= 'z') {
      mods.shift = false;
      return { kind: 'logical', key: ch.toUpperCase() };
    }
    if (hasNonShiftMod && ch >= 'A' && ch <= 'Z') {
      return { kind: 'logical', key: ch.toLowerCase() };
    }
    return { kind: 'logical', key: ch };
  }

  return { kind: 'opaque', raw: keyPart };
}

function splitSequenceSteps(input: string): string[] {
  const steps: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '<') {
      depth += 1;
      current += ch;
    } else if (ch === '>') {
      if (depth > 0) {
        depth -= 1;
        current += ch;
      } else {
        steps.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  steps.push(current);
  return steps;
}

export function parseTrigger(raw: string): ParsedTrigger {
  let rest = raw.trim();
  const flags: TriggerFlags = { performable: false, unconsumed: false, physical: false };
  const unknownTokens: string[] = [];

  while (true) {
    const colon = rest.indexOf(':');
    if (colon <= 0) break;
    const prefix = rest.slice(0, colon).toLowerCase();
    if (prefix === 'performable') {
      flags.performable = true;
      rest = rest.slice(colon + 1);
    } else if (prefix === 'unconsumed') {
      flags.unconsumed = true;
      rest = rest.slice(colon + 1);
    } else if (prefix === 'physical') {
      flags.physical = true;
      rest = rest.slice(colon + 1);
    } else {
      break;
    }
  }

  let mode: string | null = null;
  const slash = rest.indexOf('/');
  if (slash > 0) {
    const candidate = rest.slice(0, slash);
    if (/^[a-z0-9_-]+$/i.test(candidate)) {
      mode = candidate.toLowerCase();
      rest = rest.slice(slash + 1);
    }
  }

  const rawSteps = splitSequenceSteps(rest);
  const steps: ParsedStep[] = [];
  for (const rawStep of rawSteps) {
    const parts = splitStepToken(rawStep);
    if (!parts) {
      unknownTokens.push(rawStep);
      steps.push({ mods: emptyMods(), atom: { kind: 'opaque', raw: rawStep } });
      continue;
    }
    const mods = emptyMods();
    let badMod = false;
    for (const mod of parts.modParts) {
      switch (mod.toLowerCase()) {
        case 'ctrl':
        case 'control':
          mods.ctrl = true;
          break;
        case 'alt':
        case 'opt':
        case 'option':
          mods.alt = true;
          break;
        case 'shift':
          mods.shift = true;
          break;
        case 'super':
        case 'cmd':
        case 'meta':
        case 'win':
          mods.super = true;
          break;
        case 'primary':
          mods.primary = true;
          break;
        default:
          unknownTokens.push(mod);
          badMod = true;
          break;
      }
    }
    if (badMod) {
      steps.push({ mods, atom: { kind: 'opaque', raw: rawStep } });
      continue;
    }
    const atom = parseKeyAtom(parts.keyPart, flags.physical, mods);
    if (atom.kind === 'opaque') unknownTokens.push(atom.raw);
    if (atom.kind === 'logical' && atom.key === 'tab' && mods.shift && !mods.ctrl && !mods.alt && !mods.super && !mods.primary) {
      steps.push({ mods: emptyMods(), atom: { kind: 'logical', key: 'backtab' } });
    } else {
      steps.push({ mods, atom });
    }
  }

  return { flags, mode, steps, unknownTokens };
}

export function resolveConcreteStep(step: ParsedStep, platform: PlatformId): ConcreteStep | null {
  if (step.atom.kind !== 'logical' && step.atom.kind !== 'physical') return null;
  const isMac = platform === 'mac';
  const ctrl = step.mods.ctrl || (step.mods.primary && !isMac);
  const superKey = step.mods.super || (step.mods.primary && isMac);
  const alt = step.mods.alt;
  let shift = step.mods.shift;
  let atom = step.atom;

  if (atom.kind === 'logical') {
    if (atom.key === 'backtab') {
      return { ctrl: false, alt: false, shift: false, super: false, atom: { kind: 'logical', key: 'backtab' } };
    }
    const hasMod = ctrl || alt || superKey;
    if (!hasMod && atom.key.length === 1) {
      shift = false;
    } else if (hasMod && atom.key.length === 1 && atom.key >= 'A' && atom.key <= 'Z') {
      atom = { kind: 'logical', key: atom.key.toLowerCase() };
    }
  }

  return { ctrl, alt, shift, super: superKey, atom };
}

export function canonicalStepKey(step: ConcreteStep): string {
  const parts: string[] = [];
  if (step.ctrl) parts.push('ctrl');
  if (step.alt) parts.push('alt');
  if (step.shift) parts.push('shift');
  if (step.super) parts.push('super');
  if (step.atom.kind === 'physical') {
    parts.push(`[${step.atom.code}]`);
  } else {
    parts.push(step.atom.key === ' ' ? 'space' : step.atom.key);
  }
  return parts.join('+');
}

export function canonicalTriggerKey(steps: readonly ConcreteStep[]): string {
  return steps.map(canonicalStepKey).join('>');
}

export function deriveLiteralStep(leader: ConcreteStep): ConcreteStep | null {
  if (leader.atom.kind === 'logical') {
    return { ctrl: false, alt: false, shift: false, super: false, atom: { kind: 'logical', key: leader.atom.key } };
  }
  return { ctrl: false, alt: false, shift: false, super: false, atom: { kind: 'physical', code: leader.atom.code } };
}

export function normalizeEventLogicalKey(key: string): string {
  if (key.length === 1) return key;
  const lower = key.toLowerCase();
  return NAMED_LOGICAL_KEYS[lower] ?? lower;
}

export function isBareModifierKey(key: string): boolean {
  return key === 'Shift' || key === 'Control' || key === 'Alt' || key === 'Meta' || key === 'Super';
}

export function eventMatchesStep(event: NormalizedKeyEvent, step: ConcreteStep): boolean {
  if (step.atom.kind === 'logical' && step.atom.key === 'backtab') {
    const isTab = event.key === 'Tab' || event.code === 'Tab' || event.key === 'BackTab';
    return isTab && event.shift && !event.ctrl && !event.alt && !event.super;
  }

  if (step.atom.kind === 'physical') {
    if (!event.code || event.code !== step.atom.code) return false;
    return event.ctrl === step.ctrl && event.alt === step.alt && event.shift === step.shift && event.super === step.super;
  }

  if (event.ctrl !== step.ctrl || event.alt !== step.alt || event.super !== step.super) return false;

  const evKey = normalizeEventLogicalKey(event.key);
  const hasMod = step.ctrl || step.alt || step.super;

  if (step.atom.key.length === 1 && !hasMod) {
    return evKey === step.atom.key;
  }

  if (event.shift !== step.shift) return false;
  if (evKey.toLowerCase() === step.atom.key.toLowerCase()) return true;

  if (event.code) {
    const expectedCode = logicalToPhysicalCode(step.atom.key);
    if (expectedCode && event.code === expectedCode) return true;
  }
  return false;
}

export function formatStep(step: ConcreteStep, platform: PlatformId): string {
  const mac = platform === 'mac';
  const parts: string[] = [];
  if (step.ctrl) parts.push(mac ? 'Ctrl' : 'Ctrl');
  if (step.alt) parts.push(mac ? 'Option' : 'Alt');
  if (step.shift) parts.push('Shift');
  if (step.super) parts.push(mac ? 'Cmd' : 'Super');

  if (step.atom.kind === 'physical') {
    const code = step.atom.code;
    if (code.startsWith('Key') && code.length === 4) parts.push(code.slice(3));
    else if (code.startsWith('Digit') && code.length === 6) parts.push(code.slice(5));
    else parts.push(PHYSICAL_DISPLAY[code] ?? code);
  } else {
    const k = step.atom.key;
    switch (k) {
      case 'arrowup': parts.push('↑'); break;
      case 'arrowdown': parts.push('↓'); break;
      case 'arrowleft': parts.push('←'); break;
      case 'arrowright': parts.push('→'); break;
      case ' ': parts.push('Space'); break;
      case 'enter': parts.push('Enter'); break;
      case 'escape': parts.push('Esc'); break;
      case 'tab': parts.push('Tab'); break;
      case 'backtab': parts.push('Shift+Tab'); break;
      case 'backspace': parts.push('Backspace'); break;
      case 'delete': parts.push('Delete'); break;
      case 'pageup': parts.push('PgUp'); break;
      case 'pagedown': parts.push('PgDn'); break;
      case 'home': parts.push('Home'); break;
      case 'end': parts.push('End'); break;
      default:
        parts.push(k.length === 1 ? k : k.toUpperCase());
        break;
    }
  }
  return parts.join('+');
}

export function formatTrigger(steps: readonly ConcreteStep[], mode: string | null, platform: PlatformId): string {
  const seq = steps.map((s) => formatStep(s, platform)).join(' ');
  return mode ? `${mode} / ${seq}` : seq;
}
