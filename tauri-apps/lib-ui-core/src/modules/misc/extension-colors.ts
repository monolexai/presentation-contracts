import { styleLayer } from "../core/style-layers";
import {
  getExtensionColorOklch,
  toOklchCSS,
  OKLCH,
  getColorFromCube,
  getCachedFullCube,
  hue360ToCubeIndex,
} from "../theme/coreflow-color-system";

const EXTENSION_HUE_MAP: Record<string, number> = {
  js: 60,
  ts: 210,
  jsx: 190,
  tsx: 190,
  css: 200,
  scss: 200,
  sass: 200,
  less: 200,
  html: 20,
  xml: 20,
  json: 0,
  md: 360,
  py: 120,
  sh: 140,
  bash: 140,
  zsh: 140,
  sql: 200,
  yml: 90,
  yaml: 90,
  toml: 90,
  ini: 90,
  env: 90,
  gitignore: 0,
  dockerfile: 30,
  rs: 25,
  go: 180,
  java: 25,
  c: 240,
  cpp: 240,
  h: 240,
  hpp: 240,
  cs: 270,
  rb: 0,
  php: 260,
  swift: 30,
  kt: 285,
  vue: 120,
  svelte: 25,
  niia: 330,
  aiin: 330,
  mn: 300,
  mono: 300,
  monolex: 280,
};

const EXTENSION_ANSI_MAP: Record<string, string> = {
  js: "yellow",
  ts: "blue",
  jsx: "cyan",
  tsx: "cyan",
  py: "green",
  rb: "red",
  go: "cyan",
  rs: "red",
  java: "red",
  kt: "magenta",
  swift: "red",
  c: "blue",
  cpp: "blue",
  cs: "magenta",
  php: "magenta",
  html: "red",
  xml: "red",
  css: "blue",
  scss: "blue",
  sass: "blue",
  less: "blue",
  vue: "green",
  svelte: "red",
  sh: "green",
  bash: "green",
  zsh: "green",
  yml: "yellow",
  yaml: "yellow",
  toml: "yellow",
  ini: "yellow",
  env: "yellow",
  json: "cyan",
  sql: "cyan",
  md: "primary",
  niia: "magenta",
  aiin: "magenta",
  mn: "magenta",
  mono: "magenta",
  monolex: "magenta",
  dockerfile: "red",
  h: "blue",
  hpp: "blue",
  gitignore: "black",
};

function isLightMode(): boolean {
  if (document.body.classList.contains("light-mode")) {
    return true;
  }
  const bgColor = getComputedStyle(document.body).getPropertyValue("--color-bg-primary").trim();
  return bgColor === "#f5f5f5" || bgColor === "#fafafa" || bgColor === "#ffffff";
}

function isAnsiTheme(): boolean {
  const bodyClass = document.body.className;
  return bodyClass.includes("-ansi");
}

let useOklchMode = true;

const BADGE_CONFIG = {
  bgRow: 2,
  bgRowLight: 2,
  hoverRow: 3,
  hoverRowLight: 3,
} as const;

function getExtensionBadgeColors(ext: string): { text: string; bg: string; hoverBg: string } | null {
  const cube = getCachedFullCube();
  if (!cube || cube.length < 216) return null;

  const hue360 = EXTENSION_HUE_MAP[ext];
  if (hue360 === undefined) return null;

  const hueIndex = hue360ToCubeIndex(hue360);
  const lightMode = isLightMode();

  const bgRow = lightMode ? BADGE_CONFIG.bgRowLight : BADGE_CONFIG.bgRow;
  const bg = getColorFromCube(bgRow, hueIndex);

  const hoverRow = lightMode ? BADGE_CONFIG.hoverRowLight : BADGE_CONFIG.hoverRow;
  const hoverBg = getColorFromCube(hoverRow, hueIndex);

  const text = "var(--color-bg-primary)";

  if (!bg || !hoverBg) return null;

  return { text, bg, hoverBg };
}

function getExtensionColor(ext: string): string {
  if (isAnsiTheme()) {
    const ansiColor = EXTENSION_ANSI_MAP[ext];
    if (ansiColor) {
      if (ansiColor === "primary") {
        return isLightMode() ? "hsl(0, 70%, 30%)" : "hsl(0, 70%, 60%)";
      }
      return `var(--color-ansi-${ansiColor})`;
    }
    return "var(--color-ansi-black)";
  }

  const hue = EXTENSION_HUE_MAP[ext] || 0;
  const lightMode = isLightMode();


  if (hue === 0) {
    return lightMode ? "#999" : "#666";
  }

  const hueIndex = hue360ToCubeIndex(hue);
  const row = lightMode ? 2 : 2;
  const color = getColorFromCube(row, hueIndex);
  return color || (lightMode ? "#999" : "#666");
}

function getExtensionColorAsOklch(ext: string): OKLCH | null {
  const hue = EXTENSION_HUE_MAP[ext];
  if (hue === undefined) return null;

  const isDark = !isLightMode();
  return getExtensionColorOklch(hue, isDark);
}

function getExtensionClass(ext: string): string {
  return `ext-${ext}`;
}

function generateExtensionCSS(): string {
  const lightMode = isLightMode();
  const ansiTheme = isAnsiTheme();
  let css = "/* Extension color classes */\n";

  const allExtensions = new Set([...Object.keys(EXTENSION_HUE_MAP), ...Object.keys(EXTENSION_ANSI_MAP)]);

  for (const ext of allExtensions) {
    let color: string;

    if (ansiTheme) {
      const ansiColor = EXTENSION_ANSI_MAP[ext];
      if (ansiColor) {
        if (ansiColor === "primary") {
          color = lightMode ? "hsl(0, 70%, 30%)" : "hsl(0, 70%, 60%)";
        } else {
          color = `var(--color-ansi-${ansiColor})`;
        }
      } else {
        color = "var(--color-ansi-black)";
      }
    } else {
      const hue = EXTENSION_HUE_MAP[ext] || 0;
      if (hue === 0) {
        color = lightMode ? "#999" : "#666";
      } else {
        const hueIndex = hue360ToCubeIndex(hue);
        const row = lightMode ? 2 : 2;
        color = getColorFromCube(row, hueIndex) || (lightMode ? "#999" : "#666");
      }
    }

    css += `.ext-${ext} { color: ${color}; }\n`;
    css += `.ext-dot-${ext}::before {
      content: "";
      display: inline-block;
      width: 4px;
      height: 4px;
      background: ${color};
      border-radius: 50%;
      margin-right: 4px;
    }\n`;

    const badgeColors = getExtensionBadgeColors(ext);
    if (badgeColors) {
      css += `.file-ext.ext-${ext} { color: ${badgeColors.bg}; }\n`;
      css += `.file-ext.ext-${ext}:hover { color: ${badgeColors.hoverBg}; }\n`;
    }
  }

  return css;
}

function updateExtensionColors(): void {
  const styleElement = document.getElementById("extension-colors-css");
  if (styleElement) {
    styleElement.textContent = styleLayer("surface", generateExtensionCSS());
  }
}

function injectExtensionCSS(): void {
  if (document.getElementById("extension-colors-css")) {
    return;
  }

  const style = document.createElement("style");
  style.id = "extension-colors-css";
  style.textContent = styleLayer("surface", generateExtensionCSS());
  document.head.appendChild(style);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", injectExtensionCSS);
} else {
  injectExtensionCSS();
}

const observer = new MutationObserver((mutations) => {
  mutations.forEach((mutation) => {
    if (mutation.type === "attributes" && mutation.attributeName === "class") {
      updateExtensionColors();
    }
  });
});

observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });

window.addEventListener("themechange", updateExtensionColors);
window.addEventListener("theme-changed", updateExtensionColors);

export const ExtensionColors = {
  getColor: getExtensionColor,
  getClass: getExtensionClass,
  getHue: (ext: string) => EXTENSION_HUE_MAP[ext] || 0,
  getAnsiColor: (ext: string) => EXTENSION_ANSI_MAP[ext] || "black",
  generateCSS: generateExtensionCSS,
  injectCSS: injectExtensionCSS,
  updateColors: updateExtensionColors,
  isLightMode,
  isAnsiTheme,
  EXTENSION_MAP: EXTENSION_HUE_MAP,
  ANSI_MAP: EXTENSION_ANSI_MAP,

  getColorAsOklch: getExtensionColorAsOklch,
  setOklchMode: (enabled: boolean) => { useOklchMode = enabled; },
  isOklchMode: () => useOklchMode,

  getBadgeColors: getExtensionBadgeColors,
};

window.ExtensionColors = ExtensionColors;

export default ExtensionColors;
