#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { presentationOutputs } from './generate-presentation.mjs';
import { contrast, toLinear } from '../presentation/color-math.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = join(root, '..', '..', 'tauri-apps', 'lib-theme', 'palettes.json');
const STANDARD = join(root, '..', '..', 'tauri-apps', 'lib-theme', 'web_themes.json');
const TOKENS = join(root, 'tokens', 'tokens.css');
const OUTPUT = join(root, 'themes', 'themes.css');
const PAGE_ROLES = join(root, 'themes', 'page-roles.json');
const pageRoles = {};
const tonesOf = (roles) => Object.fromEntries(roles.tones.map(({ spec, rgb }) => [spec.token.slice('--color-'.length), hexOf(rgb)]));
const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

function rgb(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffff) throw new Error(`invalid surface RGB: ${value}`);
  return `#${value.toString(16).padStart(6, '0')}`;
}

const standard = JSON.parse(readFileSync(STANDARD, 'utf8'));
if (standard.schema !== 'monolex.web-themes.v2' || !Array.isArray(standard.surfaces) || standard.surfaces.length === 0) throw new Error('invalid shared theme export');
const surfaces = standard.surfaces;
const surfaceById = new Map();
for (const surface of surfaces) {
  if (surfaceById.has(surface.id) || !Array.isArray(surface.ansi) || surface.ansi.length !== 256) throw new Error(`invalid surface: ${surface.id}`);
  surface.ansi.forEach(rgb);
  Object.values(surface.roles).forEach(rgb);
  surfaceById.set(surface.id, surface);
}

const SYNTAX_ROLES = {
  '--syntax-keyword': 'keyword',
  '--syntax-function': 'function',
  '--syntax-string': 'string',
  '--syntax-variable': 'attribute',
  '--syntax-number': 'number',
  '--syntax-builtin': 'typeName',
  '--syntax-meta': 'keyword',
  '--syntax-tag': 'keyword',
  '--syntax-tag-name': 'typeName',
  '--syntax-attribute': 'attribute',
  '--syntax-comment': 'comment',
  '--syntax-operator': 'punctuation',
  '--syntax-delimiter': 'punctuation',
  '--syntax-regexp': 'string',
  '--syntax-escape': 'number',
  '--syntax-annotation': 'function',
};

function surfaceTokens(surface) {
  const r = surface.roles;
  const roles = {
    ...Object.fromEntries(Object.entries(SYNTAX_ROLES).map(([token, role]) => [token, r[role]])),
    '--color-code-background': r.codeBackground,
    '--session-chat-code-surface': r.codeBackground,
    '--color-diff-add-bg': r.diffAddBackground,
    '--color-diff-remove-bg': r.diffRemoveBackground,
    '--color-diff-add-background': r.diffAddBackground,
    '--color-diff-remove-background': r.diffRemoveBackground,
    '--color-diff-add-word-bg': r.diffAddWordBackground,
    '--color-diff-remove-word-bg': r.diffRemoveWordBackground,
    '--color-diff-remove-text': r.diffRemoveText,
    ...(surface.diffRemoveSyntax ? {} : { '--color-diff-remove-ink': r.diffRemoveText }),
    '--status-working': r.working,
    '--status-current': r.current,
    '--status-attention': r.warning,
    '--status-complete': r.success,
    '--status-interrupted': r.error,
  };
  return [...Object.entries(roles).map(([name, value]) => `${name}: ${rgb(value)};`),
    ...surface.ansi.map((color, index) => `--theme-ansi-${index}: ${rgb(color)};`)];
}

function hex(value, what) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/.test(value)) throw new Error(`${what}: not a six-digit lowercase hex colour: ${JSON.stringify(value)}`);
  return value;
}

function lightBase(tokens) {
  const open = ':root[data-theme="light"] {';
  const start = tokens.indexOf(open);
  if (start < 0) throw new Error('tokens.css: no :root[data-theme="light"] block');
  const end = tokens.indexOf('\n}', start);
  return tokens.slice(start + open.length, end)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('--'))
    .filter((line) => !/^--core-(bg|text)-anchor:|^--color-(black|white):/.test(line));
}

function block(theme, light) {
  const id = theme.id;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error(`theme id must be kebab-case: ${id}`);
  if (theme.mode !== 'dark' && theme.mode !== 'light') throw new Error(`${id}: mode must be dark or light`);
  if (!Array.isArray(theme.ansi) || theme.ansi.length !== 16) throw new Error(`${id}: ansi must hold sixteen colours`);
  const ansi = theme.ansi.map((value, index) => hex(value, `${id}.ansi[${index}]`));
  const accentNames = [...NAMES, ...NAMES.map((name) => `bright-${name}`)];
  const accent = accentNames.indexOf(theme.accent);
  if (accent < 0) throw new Error(`${id}: accent must name an ANSI slot (${accentNames.join(', ')})`);
  const brightAccent = accent < 8 ? accent + 8 : accent;
  const background = hex(theme.background, `${id}.background`);
  const fg = rgbOf(hex(theme.foreground, `${id}.foreground`));
  const bg = rgbOf(background);
  const bg2 = mixOklab(fg, bg, TINT.secondary / 100);
  const [scaleL, scaleC] = theme.mode === 'light' ? [0.45, 0.15] : [0.55, 0.115];
  const { sidebar, share, roles } = withSidebar({
    mode: theme.mode,
    bg,
    fg,
    bg2,
    bg3: mixOklab(fg, bg, TINT.tertiary / 100),
    neutrals: [0, 7, 8, 15].map((index) => rgbOf(ansi[index])),
    accents: () => paletteAccents(rgbOf(ansi[accent]), theme.mode),
    tiers: [mixOklab(fg, bg, 0.71), mixOklab(fg, bg, 0.62)],
    toneRow: (test) => paletteTones(TONES.map((spec) => [rgbOf(ansi[spec.ansi]), rgbOf(ansi[spec.ansi + 8])]),
      (hue) => oklchFit(scaleL, scaleC, hue), test, theme.mode),
  }, statusMarks(id));
  pageRoles[id] = { accent: { color: hexOf(roles.accent.rgb) }, tones: tonesOf(roles) };
  const lines = [`color-scheme: ${theme.mode};`];
  if (theme.mode === 'light') lines.push(...light);
  lines.push(
    `--core-bg-anchor: ${background};`,
    `--core-text-anchor: ${hex(theme.foreground, `${id}.foreground`)};`,
    `--color-sidebar-ground: ${hexOf(sidebar)};`,
  );
  if (roles.text.moved) lines.push(`--color-text-primary: ${hexOf(roles.text.rgb)};`, '--color-terminal-fg: var(--core-text-anchor);');
  NAMES.forEach((name, index) => {
    lines.push(`--color-${name}: ${ansi[index]};`, `--color-bright-${name}: ${ansi[index + 8]};`);
  });
  lines.push(
    `--color-purple: ${ansi[5]};`,
    `--color-bright-purple: ${ansi[13]};`,
    `--color-orange: color-mix(in oklab, ${ansi[1]} 45%, ${ansi[3]});`,
    `--color-bright-orange: color-mix(in oklab, ${ansi[9]} 45%, ${ansi[11]});`,
    `--color-accent: ${hexOf(roles.accent.rgb)};`,
    `--color-bright-accent: ${ansi[brightAccent]};`,
    `--color-primary: ${hexOf(roles.accent.rgb)};`,
    `--color-primary-hover: ${ansi[brightAccent]};`,
    `--color-bright-error: ${ansi[9]};`,
    `--color-text-on-accent: ${background};`,
    `--color-terminal-cursor: ${hex(theme.cursor, `${id}.cursor`)};`,
    `--xterm-cursor: ${hex(theme.cursor, `${id}.cursor`)};`,
    `--color-selection: ${hex(theme.selection, `${id}.selection`)};`,
    `--xterm-selection: ${hex(theme.selection, `${id}.selection`)};`,
    ...roles.lines,
    ...surfaceTokens(surfaceById.get(id)),
  );
  const syntax = surfaceSyntax(surfaceById.get(id), { canvas: bg, paper: bg2, ink: roles.text.moved ? roles.text.rgb : fg }, theme.mode);
  lines.push(...syntax.lines);
  const accentNote = roles.accent.moved
    ? `accent ${ansi[accent]} -> ${hexOf(roles.accent.rgb)} to read ${contrast(roles.accent.rgb, bg).toFixed(2)}:1; `
    : '';
  return `/* ${theme.name} — ${theme.family}, ${theme.mode}; ${accentNote}${roles.note}${syntax.note}${sidebarNote(share)}. Source: ${theme.source}. License: ${theme.license}. */\n:root[data-theme="${id}"] {\n  ${lines.join('\n  ')}\n}\n`;
}

function rgbOf(value) {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
}

const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clip = (c) => Math.min(1, Math.max(0, c));

function oklchRgb(l, c, h) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
    -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
    -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
  ].map((channel) => toGamma(clip(channel)));
}

const SRGB_TO_XYZ = [[0.4123907993, 0.3575843394, 0.1804807884], [0.2126390059, 0.7151686788, 0.0721923154], [0.0193308187, 0.1191947798, 0.9505321522]];
const LMS_TO_XYZ = [[1.2270138511, -0.5577999807, 0.281256149], [-0.0405801784, 1.1122568696, -0.0716766787], [-0.0763812845, -0.4214819784, 1.5861632204]];
const XYZ_TO_P3 = [[2.4934969119, -0.9313836179, -0.4027107845], [-0.8294889696, 1.7626640603, 0.0236246858], [0.0358458302, -0.0761723893, 0.956884524]];
const times = (matrix, vector) => matrix.map((row) => row[0] * vector[0] + row[1] * vector[1] + row[2] * vector[2]);

const p3OfRgb = (rgb) => times(XYZ_TO_P3, times(SRGB_TO_XYZ, rgb.map(toLinear))).map((channel) => toGamma(clip(channel)));

function p3OfOklch(l, c, h) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const lms = [(l + 0.3963377774 * a + 0.2158037573 * b) ** 3, (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, (l - 0.0894841775 * a - 1.291485548 * b) ** 3];
  return times(XYZ_TO_P3, times(LMS_TO_XYZ, lms)).map((channel) => toGamma(clip(channel)));
}

function contrastP3(one, two) {
  const luminance = (p3) => {
    const [r, g, b] = p3.map(toLinear);
    return 0.2289745641 * r + 0.6917385218 * g + 0.0792869141 * b;
  };
  const [hi, lo] = [luminance(one), luminance(two)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const ACCENT_HUE = 175;

function* standardAccents(lMid, cMid, mode) {
  const step = mode === 'dark' ? 1 : -1;
  for (let l = lMid; l >= 0 && l <= 100; l += step) {
    yield { rgb: oklchRgb(l / 100, cMid, ACCENT_HUE), p3: p3OfOklch(l / 100, cMid, ACCENT_HUE), l };
  }
}

const plain = (value) => String(Number(value));

const TEXT_FLOOR = 4.5;
const FLOOR_MARGIN = 0.05;
const TONE_CHROMA = 0.04;
const TINT = { secondary: 6, tertiary: 12, hover: 6, chatHover: 8, current: 9, toneSoft: 12, accentSoft: 18 };

function oklabOf([r, g, b]) {
  const [R, G, B] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function rgbOfOklab([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => toGamma(clip(channel)));
}

function lchOf(rgb) {
  const [L, A, B] = oklabOf(rgb);
  const H = (Math.atan2(B, A) * 180) / Math.PI;
  return { L, C: Math.hypot(A, B), H: H < 0 ? H + 360 : H };
}

function mixOklab(a, b, p) {
  const [x, y] = [oklabOf(a), oklabOf(b)];
  return rgbOfOklab(x.map((value, index) => value * p + y[index] * (1 - p)));
}

const over = (color, alpha, ground) => color.map((value, index) => value * alpha + ground[index] * (1 - alpha));

const hexOf = (rgb) => `#${rgb.map((value) => Math.round(clip(value) * 255).toString(16).padStart(2, '0')).join('')}`;

const reads = (color, grounds) => grounds.every((ground) => contrast(color, ground) >= TEXT_FLOOR + FLOOR_MARGIN);

const readsP3 = (color, grounds) => grounds.every((ground) => contrastP3(color, ground) >= TEXT_FLOOR + FLOOR_MARGIN);

function oklchFit(l, c, h) {
  const linear = (chroma) => {
    const a = chroma * Math.cos((h * Math.PI) / 180);
    const b = chroma * Math.sin((h * Math.PI) / 180);
    const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
      -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
      -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
    ];
  };
  const fits = (rgb) => rgb.every((channel) => channel >= -1e-6 && channel <= 1 + 1e-6);
  let low = 0;
  let high = c;
  if (!fits(linear(high))) {
    for (let i = 0; i < 30; i++) {
      const mid = (low + high) / 2;
      if (fits(linear(mid))) low = mid;
      else high = mid;
    }
    high = low;
  }
  return linear(high).map((channel) => toGamma(clip(channel)));
}

function moveToRead(color, test, mode) {
  const { L, C, H } = lchOf(color);
  const step = mode === 'light' ? -0.005 : 0.005;
  for (let l = L; l >= 0 && l <= 1; l += step) {
    const moved = oklchFit(l, C, H);
    if (test(moved)) return moved;
  }
  return null;
}

function tintFor(base, words, at, readsOn = reads) {
  for (let tint = base; tint > 0; tint--) {
    const grounds = at(tint);
    if (words.every((word) => readsOn(word, grounds))) return tint;
  }
  return 0;
}

function tier(own, text, test, also = () => true) {
  for (let point = 0; point <= 100; point++) {
    const color = point === 0 ? own : mixOklab(text, own, point / 100);
    if (test(color) && also(color)) return { rgb: color, moved: point };
  }
  return { rgb: text, moved: 100 };
}

const TIER_STEP = 0.06;

function textTiers(fg, strong, own, test, mode) {
  const out = (color, from) => (oklabOf(color)[0] - oklabOf(from)[0]) * (mode === 'light' ? -1 : 1);
  for (let point = 0; point <= 100; point++) {
    const text = point === 0 ? fg : mixOklab(strong, fg, point / 100);
    if (!test(text)) continue;
    const third = tier(own[1], text, test);
    if (point < 100 && out(text, third.rgb) < TIER_STEP) continue;
    const second = tier(own[0], text, test, (color) => out(color, third.rgb) >= TIER_STEP / 2);
    return { text: { rgb: text, moved: point }, second, third };
  }
  throw new Error('no text reads on every ground');
}

const TONES = [
  { token: '--color-success', tone: '--tone-good', ansi: 2, hue: 130 },
  { token: '--color-warning', tone: '--tone-caution', ansi: 3, hue: 85 },
  { token: '--color-danger', tone: '--tone-danger', ansi: 1, hue: 25 },
  { token: '--color-info', tone: '--tone-info', ansi: 4, hue: 240 },
];

function paletteTone(spec, own, scale, test, mode) {
  const colours = own.filter((color) => lchOf(color).C >= TONE_CHROMA);
  const reading = colours.find(test);
  if (reading) return { rgb: reading, how: 'own' };
  const [base, how] = colours.length > 0 ? [colours[0], 'lightness'] : [scale(spec.hue), 'scale'];
  if (test(base)) return { rgb: base, how };
  const moved = moveToRead(base, test, mode);
  if (!moved) throw new Error(`${spec.token}: no lightness of its hue reads on every ground`);
  return { rgb: moved, how: how === 'scale' ? 'scale, lightness' : how };
}

const TONE_GAP = 20;

function wheelOrdered(tones) {
  const [success, warning, danger, info] = tones.map((entry) => lchOf(entry.rgb).H);
  const from = (hue) => (hue - danger + 360) % 360;
  const [caution, good, blue] = [from(warning), from(success), from(info)];
  return caution >= TONE_GAP && good - caution >= TONE_GAP && blue - good >= TONE_GAP && 360 - blue >= TONE_GAP;
}

function paletteTones(own, scale, test, mode) {
  const tones = TONES.map((spec, index) => paletteTone(spec, own[index], scale, test, mode));
  const turnable = TONES.map((spec, index) => index)
    .sort((a, b) => hueDistanceOf(tones[b], TONES[b]) - hueDistanceOf(tones[a], TONES[a]));
  for (const index of turnable) {
    if (wheelOrdered(tones)) break;
    const spec = TONES[index];
    const source = own[index].find((color) => lchOf(color).C >= TONE_CHROMA) ?? scale(spec.hue);
    const { L, C } = lchOf(source);
    const turned = oklchFit(L, C, spec.hue);
    tones[index] = { rgb: test(turned) ? turned : moveToRead(turned, test, mode), how: 'hue' };
  }
  if (!wheelOrdered(tones)) throw new Error('the tones do not keep the wheel\'s order');
  return tones;

  function hueDistanceOf(entry, spec) {
    const d = Math.abs(lchOf(entry.rgb).H - spec.hue) % 360;
    return d > 180 ? 360 - d : d;
  }
}

function scaleTones(lMid, cMid, test, mode) {
  const step = mode === 'light' ? -0.005 : 0.005;
  for (let l = lMid; l >= 0 && l <= 1; l += step) {
    const chroma = Math.min(...TONES.map((spec) => lchOf(oklchFit(l, cMid, spec.hue)).C));
    const row = TONES.map((spec) => oklchFit(l, chroma, spec.hue));
    const how = `the scale's row at L ${(l * 100).toFixed(1)}% C ${chroma.toFixed(3)}`;
    if (row.every(test)) return row.map((rgb) => ({ rgb, how }));
  }
  throw new Error('no row of the chromatic scale reads on every ground');
}

function* paletteAccents(own, mode) {
  yield { rgb: own };
  const { L, C, H } = lchOf(own);
  const step = mode === 'light' ? -0.005 : 0.005;
  for (let l = L + step; l >= 0 && l <= 1; l += step) yield { rgb: oklchFit(l, C, H) };
}

function pageGrounds({ mode, bg, anchor, bg2, bg3, sidebar }, accent) {
  return [
    bg,
    bg2,
    bg3,
    over(anchor, TINT.hover / 100, bg),
    over(anchor, TINT.hover / 100, bg2),
    over(anchor, TINT.chatHover / 100, bg),
    over(anchor, TINT.current / 100, bg),
    sidebar,
    over(anchor, TINT.hover / 100, sidebar),
    over(anchor, TINT.current / 100, sidebar),
  ];
}

const MARK_FLOOR = 3;
const MARK_ROLES = ['working', 'current', 'warning', 'success', 'error'];

function statusMarks(id) {
  const surface = surfaceById.get(id);
  if (!surface) throw new Error(`${id}: no surface in lib-theme's shared export`);
  return MARK_ROLES.map((role) => rgbOf(rgb(surface.roles[role])));
}

function markGrounds({ mode, bg, anchor, sidebar }, accent) {
  return [sidebar, bg].flatMap((ground) => [ground, over(anchor, TINT.hover / 100, ground), over(anchor, TINT.current / 100, ground)]);
}

function marksHold(marks, surface, accent) {
  const floor = MARK_FLOOR + FLOOR_MARGIN;
  const surfaceP3 = { mode: surface.mode, ...Object.fromEntries(['bg', 'anchor', 'sidebar'].map((key) => [key, p3OfRgb(surface[key])])) };
  return marks.every((mark) => markGrounds(surface, accent.rgb).every((ground) => contrast(mark, ground) >= floor)
    && markGrounds(surfaceP3, accent.p3).every((ground) => contrastP3(p3OfRgb(mark), ground) >= floor));
}

function withSidebar(args, marks) {
  for (let share = 100; share >= 0; share -= 5) {
    const sidebar = share === 100 ? args.bg2 : mixOklab(args.bg2, args.bg, share / 100);
    const roles = rolesOf({ ...args, accents: args.accents(), sidebar });
    if (marksHold(marks, { mode: args.mode, bg: args.bg, anchor: args.fg, sidebar }, roles.accent)) return { sidebar, share, roles };
  }
  throw new Error('02\'s status marks hold on no sidebar ground');
}

const sidebarNote = (share) => (share === 100 ? '' : `; sidebar step ${share}% for 02's marks`);

function accentRole(candidates, surface) {
  const surfaceP3 = { mode: surface.mode, ...Object.fromEntries(['bg', 'anchor', 'bg2', 'bg3', 'sidebar'].map((key) => [key, p3OfRgb(surface[key])])) };
  let first = true;
  for (const candidate of candidates) {
    const p3 = candidate.p3 ?? p3OfRgb(candidate.rgb);
    const grounds = pageGrounds(surface, candidate.rgb);
    const groundsP3 = pageGrounds(surfaceP3, p3);
    if (reads(candidate.rgb, grounds) && readsP3(p3, groundsP3)) return { ...candidate, p3, grounds, groundsP3, moved: !first };
    first = false;
  }
  throw new Error('no lightness of the accent reads on every ground');
}

function strongText(neutrals, fg, bg, mode) {
  const strongest = [...neutrals].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0];
  if (strongest && contrast(strongest, bg) > contrast(fg, bg)) return strongest;
  return mode === 'light' ? [0, 0, 0] : [1, 1, 1];
}

function rolesOf({ mode, bg, fg, bg2, bg3, sidebar, neutrals, accents, tiers, toneRow }) {
  const accent = accentRole(accents, { mode, bg, anchor: fg, bg2, bg3, sidebar });
  const test = (color) => reads(color, accent.grounds) && readsP3(p3OfRgb(color), accent.groundsP3);
  const { text, second, third } = textTiers(fg, strongText(neutrals, fg, bg, mode), tiers, test, mode);
  const tones = toneRow(test).map((entry, index) => ({ spec: TONES[index], ...entry }));
  const texts = [text.rgb, second.rgb, third.rgb];
  const bgP3 = p3OfRgb(bg);
  const soft = (color, colorP3, base) => Math.min(
    tintFor(base, [color, ...texts], (tint) => [over(color, tint / 100, bg)]),
    tintFor(base, [colorP3, ...texts.map(p3OfRgb)], (tint) => [over(colorP3, tint / 100, bgP3)], readsP3),
  );
  const accentSoft = soft(accent.rgb, accent.p3, TINT.accentSoft);
  tones.forEach((entry) => {
    entry.soft = soft(entry.rgb, p3OfRgb(entry.rgb), TINT.toneSoft);
  });
  const lines = [
    `--color-text-secondary: ${hexOf(second.rgb)};`,
    `--color-text-tertiary: ${hexOf(third.rgb)};`,
    ...tones.map(({ spec, rgb }) => `${spec.token}: ${hexOf(rgb)};`),
    `--color-error: ${hexOf(tones[2].rgb)};`,
  ];
  if (accentSoft !== TINT.accentSoft) lines.push(`--color-accent-bg: color-mix(in oklab, var(--color-accent) ${accentSoft}%, transparent);`);
  tones.filter((entry) => entry.soft !== TINT.toneSoft).forEach(({ spec, soft: tint }) => {
    lines.push(`${spec.tone}-soft: color-mix(in oklab, var(${spec.tone}) ${tint}%, transparent);`);
  });
  const moved = [
    text.moved ? `text +${text.moved} toward ${hexOf(strongText(neutrals, fg, bg, mode))}` : '',
    second.moved ? `text2 +${second.moved}` : '',
    third.moved ? `text3 +${third.moved}` : '',
    ...(new Set(tones.map((entry) => entry.how)).size === 1 && tones[0].how !== 'own'
      ? [`tones ${tones[0].how}`]
      : tones.filter((entry) => entry.how !== 'own').map((entry) => `${entry.spec.token.slice(8)} ${entry.how}`)),
    accentSoft !== TINT.accentSoft ? `accent soft ${TINT.accentSoft}% -> ${accentSoft}%` : '',
    ...tones.filter((entry) => entry.soft !== TINT.toneSoft).map((entry) => `${entry.spec.tone.slice(7)} soft ${TINT.toneSoft}% -> ${entry.soft}%`),
  ].filter(Boolean);
  return { lines, note: moved.length > 0 ? `roles: ${moved.join(', ')}` : 'roles as the theme gives them', accent, text, tones };
}

function codeGrounds({ canvas, paper, ink, code, diff }) {
  const raised = over(paper, 0.96, canvas);
  const well = mixOklab(ink, raised, 0.07);
  return [canvas, paper, raised, well, code, ...diff(well)];
}

function syntaxToRead(colors, grounds, mode) {
  const groundsP3 = grounds.map(p3OfRgb);
  const test = (color) => reads(color, grounds) && readsP3(p3OfRgb(color), groundsP3);
  const lines = [];
  const moved = new Map();
  for (const [token, value] of Object.entries(colors)) {
    if (!moved.has(value)) {
      const own = rgbOf(value);
      moved.set(value, test(own) ? null : moveToRead(own, test, mode));
    }
    const to = moved.get(value);
    if (to) lines.push(`${token}: ${hexOf(to)};`);
  }
  const count = [...moved.values()].filter(Boolean).length;
  return { lines, note: count > 0 ? `; code ${count} of ${moved.size} to read on the Chat's grounds` : '' };
}

function lightSyntaxBlock(tokens) {
  const open = ':root[data-theme="light"] {';
  const start = tokens.indexOf(open);
  const text = tokens.slice(start, tokens.indexOf('\n}', start));
  const value = (source, name, pattern) => {
    const match = source.match(new RegExp(`^\\s*${name}:\\s*(${pattern});`, 'm'));
    if (!match) throw new Error(`tokens.css: no ${name} to read`);
    return match[1];
  };
  const canvas = rgbOf(value(text, '--core-bg-anchor', '#[0-9a-f]{6}'));
  const ink = rgbOf(value(text, '--core-text-anchor', '#[0-9a-f]{6}'));
  const ratio = Number.parseFloat(value(tokens, '--theme-bg-secondary-ratio', '[0-9.]+%')) / 100;
  const paper = mixOklab(canvas, ink, ratio);
  const tint = (name) => {
    const [l, c, h] = value(text, name, 'oklch\\([^)]*\\)').match(/[0-9.]+/g).map(Number);
    return (well) => over(oklchFit(l / 100, c, h), 0.15, well);
  };
  const [add, remove] = [tint('--color-diff-add'), tint('--color-diff-remove')];
  const colors = Object.fromEntries(Object.keys(SYNTAX_ROLES).map((token) => [token, value(text, token, '#[0-9a-f]{6}')]));
  const syntax = syntaxToRead(colors, codeGrounds({
    canvas, paper, ink,
    code: mixOklab(paper, canvas, 0.92),
    diff: (well) => [add(well), remove(well)],
  }), 'light');
  if (syntax.lines.length === 0) return '';
  return `html:root[data-theme="light"] {\n  ${syntax.lines.join('\n  ')}\n}\n`;
}

function surfaceSyntax(surface, { canvas, paper, ink }, mode) {
  const r = surface.roles;
  const colors = Object.fromEntries(Object.entries(SYNTAX_ROLES).map(([token, role]) => [token, rgb(r[role])]));
  return syntaxToRead(colors, codeGrounds({
    canvas, paper, ink,
    code: rgbOf(rgb(r.codeBackground)),
    diff: () => [rgbOf(rgb(r.diffAddBackground)), rgbOf(rgb(r.diffRemoveBackground))],
  }), mode);
}

function standardBlock(theme, light) {
  const id = theme.id;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error(`theme id must be kebab-case: ${id}`);
  if (theme.mode !== 'dark' && theme.mode !== 'light') throw new Error(`${id}: mode must be dark or light`);
  if (!Array.isArray(theme.ansi) || theme.ansi.length !== 16) throw new Error(`${id}: ansi must hold sixteen colours`);
  const ansi = theme.ansi.map((value, index) => hex(value, `${id}.ansi[${index}]`));
  const at = (name) => hex(theme[name], `${id}.${name}`);
  const cMid = (theme.cMid / 100).toFixed(2);
  const cBright = (theme.cBright / 100).toFixed(2);
  const bg = rgbOf(at('bgPrimary'));
  const { sidebar, share, roles } = withSidebar({
    mode: theme.mode,
    bg,
    fg: rgbOf(at('textPrimary')),
    bg2: rgbOf(at('bgSecondary')),
    bg3: rgbOf(at('bgTertiary')),
    neutrals: [0, 7, 8, 15].map((index) => rgbOf(ansi[index])),
    accents: () => standardAccents(theme.lMid, Number(cMid), theme.mode),
    tiers: [rgbOf(at('textSecondary')), rgbOf(at('textTertiary'))],
    toneRow: (test) => scaleTones(theme.lMid / 100, Number(cMid), test, theme.mode),
  }, statusMarks(id));
  const accent = { l: roles.accent.l, ratio: contrast(roles.accent.rgb, bg) };
  pageRoles[id] = { accent: { lightness: Number(plain(accent.l)) }, tones: tonesOf(roles) };
  const lines = [`color-scheme: ${theme.mode};`];
  if (theme.mode === 'light') lines.push(...light);
  lines.push(
    `--core-bg-anchor: ${at('bgPrimary')};`,
    `--core-text-anchor: ${at('textPrimary')};`,
    `--color-bg-primary: ${at('bgPrimary')};`,
    `--color-bg-secondary: ${at('bgSecondary')};`,
    `--color-bg-tertiary: ${at('bgTertiary')};`,
    `--color-sidebar-ground: ${share === 100 ? at('bgSecondary') : hexOf(sidebar)};`,
    `--color-text-primary: ${roles.text.moved ? hexOf(roles.text.rgb) : at('textPrimary')};`,
    `--color-border-primary: ${at('borderPrimary')};`,
    `--color-border-secondary: ${at('borderSecondary')};`,
    `--color-border-light: ${at('borderLight')};`,
    `--core-L-mid: ${plain(theme.lMid)}%;`,
    `--core-C-mid: ${cMid};`,
    `--core-L-bright: ${plain(theme.lBright)}%;`,
    `--core-C-bright: ${cBright};`,
    `--core-dark: ${at('coreDark')};`,
    `--core-bright: ${at('coreLight')};`,
    `--core-L-accent: ${plain(accent.l)}%;`,
  );
  NAMES.forEach((name, index) => {
    lines.push(`--color-ansi-${name}: ${ansi[index]};`, `--color-ansi-bright-${name}: ${ansi[index + 8]};`);
  });
  const cursor = theme.mode === 'light' ? 'var(--color-border-light)' : 'var(--color-bright-accent)';
  lines.push(
    `--color-terminal-cursor: ${cursor};`,
    `--xterm-cursor: ${cursor};`,
    ...roles.lines,
  );
  if (roles.text.moved) lines.push('--color-terminal-fg: var(--core-text-anchor);');
  lines.push(...surfaceTokens(surfaceById.get(id)));
  const syntax = surfaceSyntax(surfaceById.get(id), {
    canvas: bg, paper: rgbOf(at('bgSecondary')), ink: roles.text.moved ? roles.text.rgb : rgbOf(at('textPrimary')),
  }, theme.mode);
  lines.push(...syntax.lines);
  return `:root[data-theme="${id}"] {\n  ${lines.join('\n  ')}\n}\n`;
}

const catalogue = JSON.parse(readFileSync(CATALOGUE, 'utf8'));
for (const theme of catalogue.themes) {
  const surface = surfaceById.get(theme.id);
  if (!surface || surface.background !== Number.parseInt(theme.background.slice(1), 16)
    || surface.mode !== theme.mode || theme.ansi.some((color, i) => color !== rgb(surface.ansi[i]))) {
    throw new Error(`${theme.id}: stale Rust web export; run lib-theme example export-surfaces`);
  }
}
for (const theme of standard.themes) {
  const surface = surfaceById.get(theme.id);
  if (!surface || rgb(surface.background) !== theme.bgPrimary
    || theme.ansi.some((color, i) => color !== rgb(surface.ansi[i]))) throw new Error(`${theme.id}: inconsistent native/web theme`);
}
const light = lightBase(readFileSync(TOKENS, 'utf8'));
const seen = new Set();
const claim = (id) => {
  if (seen.has(id)) throw new Error(`duplicate theme id: ${id}`);
  seen.add(id);
};
const standardBlocks = standard.themes.map((theme) => {
  claim(theme.id);
  return standardBlock(theme, light);
});
const blocks = catalogue.themes.map((theme) => {
  claim(theme.id);
  return block(theme, light);
});
const themeCount = standard.themes.length + catalogue.themes.length;
const output = `${[...standardBlocks, ...blocks].join('\n')}
${lightSyntaxBlock(readFileSync(TOKENS, 'utf8'))}
:where([data-terminal-palette="theme"]) {
${Array.from({ length: 240 }, (_, i) => `  --color-ansi-${i + 16}: var(--theme-ansi-${i + 16});`).join('\n')}
}
`;

const LIST = join(root, 'themes', 'catalogue.ts');
const roleFields = Object.keys(surfaces[0].roles);
const row = (theme, family) => `  { id: ${JSON.stringify(theme.id)}, name: ${JSON.stringify(theme.name)}, family: ${JSON.stringify(family)}, mode: ${JSON.stringify(theme.mode)} },`;
const rows = [
  ...standard.themes.map((theme) => row(theme, 'Monolex')),
  ...catalogue.themes.map((theme) => row(theme, theme.family)),
];
const list = `export type CatalogueThemeMode = 'dark' | 'light';

export interface CatalogueTheme {
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly mode: CatalogueThemeMode;
}

export interface CataloguePalette {
  readonly background: string;
  readonly foreground: string;
  readonly cursor: string;
  readonly selection: string;
  readonly ansi: readonly string[];
  readonly extendedAnsi: readonly string[];
  readonly roles: CatalogueRoles;
}

export interface CatalogueRoles {
${roleFields.map((name) => `  readonly ${name}: string;`).join('\n')}
}

export const CATALOGUE: readonly CatalogueTheme[] = [
${rows.join('\n')}
];

export interface ThemeSurface {
  readonly ansi: readonly string[];
  readonly roles: CatalogueRoles;
}
export const THEME_SURFACES: Readonly<Record<string, ThemeSurface>> = {
${surfaces.map((surface) => `  ${JSON.stringify(surface.id)}: { ansi: ${JSON.stringify(surface.ansi.map(rgb))}, roles: ${JSON.stringify(Object.fromEntries(Object.entries(surface.roles).map(([name,value])=>[name,rgb(value)])))} },`).join('\n')}
};

export const PALETTES: Readonly<Record<string, CataloguePalette>> = {
${catalogue.themes.map(paletteRow).join('\n')}
};
`;

function paletteRow(theme) {
  const text = (value) => JSON.stringify(value);
  return `  ${text(theme.id)}: { background: ${text(theme.background)}, foreground: ${text(theme.foreground)}, cursor: ${text(theme.cursor)}, selection: ${text(theme.selection)},\n`
    + `    ansi: [${theme.ansi.map(text).join(', ')}],\n`
    + `    extendedAnsi: THEME_SURFACES[${text(theme.id)}].ansi.slice(16),\n`
    + `    roles: THEME_SURFACES[${text(theme.id)}].roles },`;
}

function stale(path, wanted) {
  try {
    return readFileSync(path, 'utf8') !== wanted;
  } catch {
    return true;
  }
}

const rolesOutput = `${JSON.stringify({ schema: 'monolex.page-roles.v1', themes: pageRoles }, null, 2)}\n`;
const designContract = JSON.parse(readFileSync(join(root, '..', '..', 'tauri-apps', 'lib-presentation', 'design_contract.json'), 'utf8'));
if (designContract.schema !== 'monolex.design-contract.v1' || designContract.contractVersion !== 1
    || designContract.packSchema !== 'monolex.design-pack.v1' || !designContract.roles) throw new Error('invalid design contract');
const designOutput = `export const DESIGN_CONTRACT = ${JSON.stringify(designContract, null, 2)} as const;\n`;
const outputs = [[OUTPUT, output], [LIST, list], [PAGE_ROLES, rolesOutput],
  [join(root, 'presentation', 'design-contract.ts'), designOutput], ...await presentationOutputs(root)];
if (process.argv.includes('--check')) {
  const staleFiles = outputs.filter(([path, wanted]) => stale(path, wanted)).map(([path]) => path.slice(root.length + 1));
  if (staleFiles.length > 0) {
    console.error(`stale: ${staleFiles.join(', ')} — run node scripts/build-themes.mjs`);
    process.exit(1);
  }
  console.log(`theme and presentation assets are current (${themeCount} themes)`);
} else {
  for (const [path, wanted] of outputs) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, wanted); }
  console.log(`wrote theme and presentation assets (${themeCount} themes)`);
}
