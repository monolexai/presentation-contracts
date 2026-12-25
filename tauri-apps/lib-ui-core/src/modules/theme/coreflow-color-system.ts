const builtinThemeAnchorRegistry: Map<string, ThemeAnchorData> = new Map();

export function setBuiltinThemeAnchorRegistry(
  themes: Array<{
    id: string;
    mode: string;
    darkAnchorHue: number;
    lightAnchorHue: number;
    headingHueRotation: number | null;
  }>,
): void {
  builtinThemeAnchorRegistry.clear();
  for (const t of themes) {
    builtinThemeAnchorRegistry.set(t.id, {
      mode: t.mode,
      darkAnchorHue: t.darkAnchorHue,
      lightAnchorHue: t.lightAnchorHue,
      headingHueRotation: t.headingHueRotation ?? undefined,
    });
  }
}

export interface OKLCH {
  l: number;
  c: number;
  h: number;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

interface ExtensionColorsInstance {
  updateColors: () => void;
}

interface TerminalManagerForTheme {
  getActiveTerm: () => { options: { theme: Record<string, unknown> } } | null;
}

export const GOLDEN_ANGLE = 137.5077640500378;

export const AGENT_GOLDEN_ANGLE = 27.5;

export function hexToRgb(hex: string): RGB | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return null;
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  };
}

import { rgbToOklch, hexToOklch } from "./oklab-primitives";

export { hexToOklch };

export function toOklchCSS(oklch: OKLCH): string {
  return `oklch(${oklch.l.toFixed(2)}% ${oklch.c.toFixed(3)} ${oklch.h.toFixed(2)})`;
}

export const GC_FLOWS_PER_CORE = 16;

export const GC_FLOW_STEP = GOLDEN_ANGLE / GC_FLOWS_PER_CORE;

export function getGcAgentHue(index: number, baseHue: number = 220): number {
  if (index < 1) index = 1;

  const coreIndex = Math.floor((index - 1) / GC_FLOWS_PER_CORE);
  const flowIndex = (index - 1) % GC_FLOWS_PER_CORE;

  const coreHue = baseHue + coreIndex * GOLDEN_ANGLE;
  const flowOffset = flowIndex * GC_FLOW_STEP;

  return (coreHue + flowOffset) % 360;
}

export const GC_SEMANTIC_WIKI = {
  unified:  null,
  worked:   { core: 0,  flow: 1,  index: 2   },
  docs:     { core: 2,  flow: 1,  index: 34  },
  research: { core: 1,  flow: -1, index: 18  },
  prepare:  { core: 4,  flow: -1, index: 66  },
  prove:    { core: 11, flow: 1,  index: 178 },
} as const;

export type GcWikiCategory = keyof typeof GC_SEMANTIC_WIKI;

export function getGcWikiCategoryHue(
  category: GcWikiCategory,
  baseHue: number = 220
): number | null {
  const mapping = GC_SEMANTIC_WIKI[category];
  if (!mapping) return null;
  return getGcAgentHue(mapping.index, baseHue);
}

export function getGcWikiCategoryColor(
  category: GcWikiCategory,
  isDark: boolean = true,
  baseHue: number = 220
): OKLCH | null {
  const hue = getGcWikiCategoryHue(category, baseHue);
  if (hue === null) return null;

  return {
    l: isDark ? 70 : 40,
    c: isDark ? 0.12 : 0.14,
    h: hue,
  };
}

export function getAgentColorOklch(
  index: number,
  baseHue: number = 180,
  isDark: boolean = true
): OKLCH {
  const hue = (baseHue + index * AGENT_GOLDEN_ANGLE) % 360;

  const lightness = isDark ? 70 : 40;
  const chroma = isDark ? 0.1 : 0.12;

  return { l: lightness, c: chroma, h: hue };
}

export function getExtensionColorOklch(
  hue: number,
  isDark: boolean = true
): OKLCH {
  const lightness = isDark ? 55 : 45;
  const chroma = isDark ? 0.08 : 0.1;

  return { l: lightness, c: chroma, h: hue };
}

export const SEMANTIC_HUE = {
  red: 2,

  orange: 4,

  yellow: 8,

  green: 14,

  cyan: 20,

  blue: 26,

  magenta: 32,
  purple: 29,
} as const;

export const SEMANTIC_COLORS = {
  diffAdd:    { hue: SEMANTIC_HUE.green,  rows: [3] },
  diffRemove: { hue: SEMANTIC_HUE.red,    rows: [3] },
  diffChange: { hue: SEMANTIC_HUE.yellow, rows: [3] },

  heat: {
    hue: SEMANTIC_HUE.red,
    rows: [1, 2, 3, 4, 5],
  },

  contribution: {
    hue: SEMANTIC_HUE.green,
    rows: [1, 2, 3, 4, 5],
  },

  blameAge: {
    hue: SEMANTIC_HUE.blue,
    rows: [5, 4, 3, 2, 1],
  },

  impact: {
    hue: SEMANTIC_HUE.orange,
    rows: [1, 2, 3, 4, 5],
  },

} as const;

export const HEADING_CONFIG = {
  hueOffset: -5,
  rows: [5, 4, 3, 2, 2, 2] as const,
} as const;

export const MD_HEADING_HUE_ROTATION_STORAGE_KEY = "mdViewerHeadingHueRotation";

export const SYNTAX_CONFIG = {
  group0: {
    hueOffset: -5,
    rows: [5, 4, 3, 2] as const,
  },
  group1: {
    hueOffset: -4,
    rows: [5, 4, 3] as const,
  },
  group2: {
    hueOffset: -3,
    rows: [5, 4, 3] as const,
  },
} as const;

function isLightMode(): boolean {
  return document.body.classList.contains("light-mode") ||
         document.body.getAttribute("data-theme") === "light";
}

function shouldFlipRows(): boolean {
  if (!isLightMode()) return false;
  const val = localStorage.getItem('lightThemeFlipUI');
  return val !== 'false';
}

function flipRow(row: number): number {
  return 5 - row;
}

export type SemanticColorName = keyof typeof SEMANTIC_COLORS;

let cachedFullCube: string[] | null = null;

let cachedTabColors: string[] | null = null;
let cachedThemeId: string | null = null;

export function getTabColorFromCube(terminalNumber: number): string | null {
  if (!cachedTabColors || cachedTabColors.length === 0) {
    return null;
  }
  const index = ((terminalNumber - 1) % 36);
  return cachedTabColors[index];
}

export function getTabColorFromCubeRow(terminalNumber: number, row: number): string | null {
  if (!cachedFullCube || cachedFullCube.length === 0) {
    return null;
  }
  if (row < 0 || row > 5) row = 2;
  const hueIndex = ((terminalNumber - 1) % 36);
  const cubeIndex = row * 36 + hueIndex;
  return cachedFullCube[cubeIndex];
}

export function updateTabColorsFromCube(cubeColors: string[], themeId: string): void {
  cachedFullCube = cubeColors;

  const tabRow = shouldFlipRows() ? flipRow(2) : 2;
  cachedTabColors = cubeColors.slice(tabRow * 36, (tabRow + 1) * 36);
  cachedThemeId = themeId;

  updateSemanticCSSVariables();

  updateExistingTabColors();

  if (window.ExtensionColors) {
    window.ExtensionColors.updateColors();
  }
}

function updateSemanticCSSVariables(): void {
  if (!cachedFullCube) return;

  const root = document.documentElement;

  for (let i = 0; i < 5; i++) {
    const heat = getHeatColor(i);
    if (heat) {
      root.style.setProperty(`--color-heat-${i}`, heat);
    }
  }

  for (let i = 0; i < 5; i++) {
    const contribution = getContributionColor(i);
    if (contribution) {
      root.style.setProperty(`--color-contribution-${i}`, contribution);
    }
  }
}

export function getColorFromCube(row: number, hueIndex: number): string | null {
  if (!cachedFullCube || cachedFullCube.length < 216) {
    return null;
  }
  const clampedRow = Math.max(0, Math.min(5, row));
  const clampedHue = ((hueIndex % 36) + 36) % 36;
  const index = clampedRow * 36 + clampedHue;
  return cachedFullCube[index] || null;
}

export function getSemanticColor(name: SemanticColorName, level: number = 0): string | null {
  const def = SEMANTIC_COLORS[name];
  if (!def) return null;

  const rowIndex = Math.max(0, Math.min(level, def.rows.length - 1));
  const row = def.rows[rowIndex];

  return getColorFromCube(row, def.hue);
}

export function getDiffColor(type: 'add' | 'remove' | 'change'): string | null {
  const name = `diff${type.charAt(0).toUpperCase() + type.slice(1)}` as SemanticColorName;
  return getSemanticColor(name);
}

export function getHeatColor(level: number): string | null {
  return getSemanticColor('heat', level);
}

export function getContributionColor(level: number): string | null {
  return getSemanticColor('contribution', level);
}

export function getBlameAgeColor(level: number): string | null {
  return getSemanticColor('blameAge', level);
}

export function hue360ToCubeIndex(hue: number): number {
  const normalizedHue = ((hue % 360) + 360) % 360;
  return Math.round(normalizedHue / 360 * 36) % 36;
}

let cachedHueIndices: Record<string, number> = {};
let cachedHueFrame: number = 0;

function getHueIndexFromCssVar(cssVar: string, defaultIndex: number = 18): number {
  const currentFrame = typeof requestAnimationFrame !== 'undefined' ? performance.now() : 0;
  if (currentFrame - cachedHueFrame > 100) {
    cachedHueIndices = {};
    cachedHueFrame = currentFrame;
  }

  if (cachedHueIndices[cssVar] !== undefined) {
    return cachedHueIndices[cssVar];
  }

  const hex = getComputedStyle(document.body).getPropertyValue(cssVar).trim();
  let hueIndex = defaultIndex;

  if (hex) {
    const rgb = hexToRgb(hex);
    if (rgb) {
      const oklch = rgbToOklch(rgb);
      hueIndex = hue360ToCubeIndex(oklch.h);
    }
  }

  cachedHueIndices[cssVar] = hueIndex;
  return hueIndex;
}

export function getTextHueIndex(): number {
  return getHueIndexFromCssVar('--color-text-primary', 18);
}

interface ThemeAnchorData {
  mode?: string;
  darkAnchorHue?: number;
  lightAnchorHue?: number;
  headingHueRotation?: number;
}

function normalizeHueDegrees(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

function parseHeadingHueRotation(raw: string | null): number | null {
  if (raw === null) return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;

  return normalizeHueDegrees(parsed);
}

function getThemeAnchorData(themeId: string | null): ThemeAnchorData | null {
  if (!themeId) return null;
  return builtinThemeAnchorRegistry.get(themeId) ?? null;
}

function getHeadingHueRotationOverrideDegrees(): number | null {
  return parseHeadingHueRotation(localStorage.getItem(MD_HEADING_HUE_ROTATION_STORAGE_KEY));
}

function getThemeHeadingHueRotationDegrees(themeId: string | null): number | null {
  const themeData = getThemeAnchorData(themeId);
  if (!themeData) return null;

  if (typeof themeData.headingHueRotation !== "number") return null;
  if (!Number.isFinite(themeData.headingHueRotation)) return null;

  return normalizeHueDegrees(themeData.headingHueRotation);
}

function getThemeAnchorHue(themeId: string | null): number | null {
  const themeData = getThemeAnchorData(themeId);
  if (!themeData) return null;

  const darkAnchorHue = typeof themeData.darkAnchorHue === "number" ? themeData.darkAnchorHue : null;
  const lightAnchorHue = typeof themeData.lightAnchorHue === "number" ? themeData.lightAnchorHue : null;

  const preferLightAnchor = isLightMode() || themeData.mode === "light";
  return preferLightAnchor
    ? (lightAnchorHue ?? darkAnchorHue)
    : (darkAnchorHue ?? lightAnchorHue);
}

function getHeadingBaseHueIndex(): number {
  const activeThemeId = cachedThemeId || localStorage.getItem("selectedTheme");
  const headingHueRotation = getHeadingHueRotationOverrideDegrees()
    ?? getThemeHeadingHueRotationDegrees(activeThemeId);

  if (headingHueRotation === null) {
    return getTextHueIndex();
  }

  const anchorHue = getThemeAnchorHue(activeThemeId);
  if (anchorHue === null) return getTextHueIndex();

  return hue360ToCubeIndex(anchorHue + headingHueRotation);
}

export function getHeadingColor(level: number): string | null {
  if (!cachedFullCube) return null;

  const baseHueIndex = getHeadingBaseHueIndex();
  const hueIndex = ((baseHueIndex + HEADING_CONFIG.hueOffset) % 36 + 36) % 36;

  const levelIndex = Math.max(0, Math.min(5, level - 1));
  const baseRow = HEADING_CONFIG.rows[levelIndex];

  const row = shouldFlipRows() ? flipRow(baseRow) : baseRow;
  return getColorFromCube(row, hueIndex);
}

const SYNTAX_TOKEN_MAP: Record<string, { group: 0 | 1 | 2; level: number }> = {
  keyword:  { group: 0, level: 0 },
  function: { group: 0, level: 1 },
  number:   { group: 0, level: 2 },
  builtin:  { group: 0, level: 3 },
  variable: { group: 0, level: 2 },
  comment:  { group: 0, level: 3 },

  meta:      { group: 1, level: 0 },
  tag:       { group: 1, level: 1 },
  string:    { group: 1, level: 2 },

  tagName:   { group: 2, level: 0 },
  attribute: { group: 2, level: 1 },

  operator:   { group: 0, level: 1 },
  delimiter:  { group: 0, level: 2 },
  regexp:     { group: 1, level: 1 },
  escape:     { group: 1, level: 0 },
  annotation: { group: 2, level: 2 },
};

export type SyntaxTokenType = keyof typeof SYNTAX_TOKEN_MAP;

export function getSyntaxColor(tokenType: SyntaxTokenType): string | null {
  if (!cachedFullCube) return null;

  const mapping = SYNTAX_TOKEN_MAP[tokenType];
  if (!mapping) return null;

  const baseHueIndex = getHeadingBaseHueIndex();

  const groupDef = mapping.group === 0
    ? SYNTAX_CONFIG.group0
    : mapping.group === 1
      ? SYNTAX_CONFIG.group1
      : SYNTAX_CONFIG.group2;

  const hueIndex = ((baseHueIndex + groupDef.hueOffset) % 36 + 36) % 36;

  const baseRow = groupDef.rows[mapping.level];

  const row = shouldFlipRows() ? flipRow(baseRow) : baseRow;
  return getColorFromCube(row, hueIndex);
}

export function getCachedFullCube(): string[] | null {
  return cachedFullCube;
}

export function updateExistingTabColors(): void {
  if (!cachedTabColors) return;

  document.querySelectorAll('.terminal-tab .tab-name.gc-agent').forEach((el) => {
    const tab = el.closest('.terminal-tab') as HTMLElement;
    if (!tab) return;

    let terminalNumber = parseInt(tab.dataset.terminalNumber || '0', 10);
    if (!terminalNumber) {
      const sessionId = tab.dataset.sessionId;
      if (sessionId) {
        const terminalManager = window.terminalManager;
        if (terminalManager?.sessions) {
          const session = terminalManager.sessions.get(sessionId);
          terminalNumber = session?.number || 1;
        }
      }
    }
    if (!terminalNumber) return;

    const tabColor = getTabColorFromCube(terminalNumber);
    if (tabColor) {
      (el as HTMLElement).style.setProperty("--tab-color", tabColor);
    }
  });

  document.querySelectorAll('.gc-agent[data-agent-number]').forEach((el) => {
    const agentNumber = parseInt((el as HTMLElement).dataset.agentNumber || '0', 10);
    if (!agentNumber) return;

    const tabColor = getTabColorFromCube(agentNumber);
    if (tabColor) {
      (el as HTMLElement).style.color = tabColor;
    }
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("themechange", () => {
    setTimeout(() => {
      updateExistingTabColors();
    }, 50);
  });
}
