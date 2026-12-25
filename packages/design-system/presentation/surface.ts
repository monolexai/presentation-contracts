import { BASES } from './bases.ts';
import { result, fail, type Base, type Context, type LiteralColor, type Placement, type RoleId, type RuntimeDefault, type Snapshot } from './model.ts';

export function surfaceBase(themeRef: string, runtimes: Readonly<Record<string, RuntimeDefault>> = {}, offers: readonly Placement[] = []) {
  return result(() => {
    const theme = BASES.find((candidate) => candidate.themeRef === themeRef);
    if (!theme) fail('missingReference', '/appearance/theme', `theme ${themeRef} is unavailable on this surface`);
    const base: Base = { themeRef, source: 'generated-theme-catalogue', revision: 'monolex.presentation-bases.v1',
      colorDepth: 'truecolor', roles: theme.roles, runtimes, offers, groups: ['shell', 'leashed', 'unleashed'], compact: 'recent' };
    const palette: string[] = [...theme.palette];
    const context: Context = { physicalPalette: Object.fromEntries(palette.map((color, at) => [at, Number.parseInt(color.slice(1), 16)])),
      terminalForeground: Number.parseInt(theme.foreground.slice(1), 16), terminalBackground: Number.parseInt(theme.background.slice(1), 16) };
    return { base, context, palette };
  });
}
const TARGETS: Readonly<Record<RoleId, readonly string[]>> = {
  'ui.background': ['--color-bg-primary', '--session-chat-surface'], 'ui.cursor': ['--color-terminal-cursor'],
  'ui.text.primary': ['--color-text-primary', '--session-chat-text'], 'ui.text.secondary': ['--color-text-secondary', '--session-chat-text-muted'], 'ui.text.tertiary': ['--color-text-tertiary', '--session-chat-text-faint'],
  'ui.accent': ['--color-accent', '--session-chat-accent'], 'ui.border': ['--color-border-primary', '--session-chat-border'], 'ui.border.focus': ['--color-focus-ring', '--session-chat-focus-ring'],
  'ui.selection.foreground': ['--color-selection-text'], 'ui.selection.background': ['--color-selection', '--row-selected'],
  'ui.success': ['--color-success'], 'ui.error': ['--color-error', '--session-chat-error'],
  'ui.scrollbar.track': ['--color-scrollbar-track'], 'ui.scrollbar.thumb': ['--color-scrollbar-thumb'],
  'composer.border.off': [], 'composer.border.minimal': [], 'composer.border.low': [], 'composer.border.medium': [],
  'composer.border.high': [], 'composer.border.xhigh': [], 'composer.border.max': [], 'composer.border.bash': [],
  'composer.background': ['--presentation-composer-background'],
  'message.user.background': ['--session-chat-user-bg', '--presentation-message-user-background'],
  'state.working': ['--status-working'], 'state.current': ['--status-current'],
  'state.complete': ['--status-complete'], 'state.attention': ['--status-attention'],
  'state.interrupted': ['--status-interrupted'], 'state.ready': ['--status-ready'],
  'state.unavailable': ['--status-unavailable'],
  'code.background': ['--session-chat-code-surface', '--code-bg'], 'code.keyword': ['--syntax-keyword'],
  'code.string': ['--syntax-string'], 'code.number': ['--syntax-number'], 'code.function': ['--syntax-function'],
  'code.type': ['--syntax-type', '--syntax-builtin', '--syntax-tag-name'], 'code.attribute': ['--syntax-attribute'],
  'code.comment': ['--syntax-comment'], 'code.punctuation': ['--syntax-operator', '--syntax-delimiter'],
  'code.diff.add.background': ['--color-diff-add-bg'], 'code.diff.remove.background': ['--color-diff-remove-bg'],
  'code.diff.add.word.background': ['--color-diff-add-word-bg'],
  'code.diff.remove.word.background': ['--color-diff-remove-word-bg'],
  'code.diff.remove.text': ['--color-diff-remove-text'],
};
export function cssColor(value: LiteralColor, palette: readonly string[], terminal: { foreground: string; background: string }, background = false): string {
  if (value === 'terminal') return background ? terminal.background : terminal.foreground;
  if (typeof value === 'string') return value;
  return palette[value.ansi] ?? (background ? terminal.background : terminal.foreground);
}
export function htmlSnapshot(snapshot: Snapshot): Snapshot {
  const diagnostics = [...snapshot.diagnostics];
  for (const [id, role] of Object.entries(snapshot.roles)) if (id.startsWith('composer.border.') && role.origin.layer !== 'base') {
    diagnostics.push({ code: 'dormantPreference', path: role.origin.path,
      message: `${id} is retained; this surface has no reasoning-level composer border` });
  }
  if (!['auto', 'truecolor'].includes(snapshot.colorDepth.value) && snapshot.colorDepth.origin.layer !== 'base') {
    diagnostics.push({ code: 'dormantPreference', path: snapshot.colorDepth.origin.path,
      message: 'Terminal output depth is retained; HTML preserves literal and indexed color identities' });
  }
  return { ...snapshot, diagnostics };
}
export function roleDeclarations(snapshot: Snapshot, palette: readonly string[], terminal: { foreground: string; background: string }): ReadonlyMap<string, string> {
  const declarations = new Map<string, string>();
  for (const [id, targets] of Object.entries(TARGETS)) {
    const role = snapshot.roles[id];
    for (const target of targets) {
      if (role && role.origin.layer !== 'base') declarations.set(target, cssColor(role.value, palette, terminal, id.endsWith('background')));
    }
  }
  return declarations;
}
const owned = new WeakMap<CSSStyleDeclaration, readonly string[]>();
export function projectRoles(style: CSSStyleDeclaration, snapshot: Snapshot, palette: readonly string[], terminal: { foreground: string; background: string }): void {
  for (const target of owned.get(style) ?? []) style.removeProperty(target);
  const declarations = roleDeclarations(snapshot, palette, terminal);
  for (const [target, value] of declarations) style.setProperty(target, value);
  owned.set(style, [...declarations.keys()]);
}
