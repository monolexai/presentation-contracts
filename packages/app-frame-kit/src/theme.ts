import { isRecord } from "./protocol";

export interface ThemeSnapshot {
  readonly mode: string;
  readonly themeId: string | null;
  readonly tokens: Readonly<Record<string, string>>;
  readonly design?: DesignReference | null;
}

export type DesignReference = {
  readonly stylesheet: string;
  readonly revision: string;
  readonly contractVersion: 1;
};

export interface FontsSnapshot {
  readonly ui: { readonly family: string; readonly size: string };
  readonly md: { readonly ui: string; readonly editor: string; readonly mono: string; readonly heading: string };
}

const TOKEN_NAME = /^--[A-Za-z0-9_-]{1,126}$/;
const DESIGN_REVISION = /^[0-9a-f]{64}$/;
const DESIGN_STYLESHEET = /^(?:monolex-ui:\/\/localhost|http:\/\/monolex-ui\.localhost)\/_host\/design\/[0-9a-f]{64}\.css$/;

function parseDesign(value: unknown): DesignReference | null {
  if (!isRecord(value) || Object.keys(value).length !== 3
    || !Object.keys(value).every((name) => name === "stylesheet" || name === "revision" || name === "contractVersion")
    || value.contractVersion !== 1
    || typeof value.stylesheet !== "string" || value.stylesheet !== value.stylesheet.trim() || !DESIGN_STYLESHEET.test(value.stylesheet)
    || typeof value.revision !== "string" || value.revision.length !== 64 || !DESIGN_REVISION.test(value.revision)) return null;
  return { stylesheet: value.stylesheet, revision: value.revision, contractVersion: 1 };
}

export function parseTheme(value: unknown): ThemeSnapshot | null {
  if (!isRecord(value)) return null;
  const mode = value.mode;
  const themeId = value.themeId;
  const source = value.tokens;
  if (typeof mode !== "string" || !isRecord(source)) return null;
  const design = value.design == null ? null : parseDesign(value.design);
  if (value.design != null && design === null) return null;
  const tokens: Record<string, string> = {};
  for (const [name, token] of Object.entries(source)) {
    if (TOKEN_NAME.test(name) && typeof token === "string") tokens[name] = token;
  }
  const theme = { mode, themeId: typeof themeId === "string" ? themeId : null, tokens };
  return value.design === undefined ? theme : { ...theme, design };
}

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

export function parseFonts(value: unknown): FontsSnapshot | null {
  if (!isRecord(value)) return null;
  const ui = value.ui;
  const md = value.md;
  if (!isRecord(ui) || !isRecord(md)) return null;
  return {
    ui: { family: text(ui, "family"), size: text(ui, "size") },
    md: { ui: text(md, "ui"), editor: text(md, "editor"), mono: text(md, "mono"), heading: text(md, "heading") },
  };
}

export class ThemeApplier {
  private applied = new Map<string, string>();
  private legacyFonts = new Map<string, string>();
  private contract = false;

  constructor(private readonly root: HTMLElement = document.documentElement) {}

  applyTheme(theme: ThemeSnapshot): void {
    const design = parseDesign(theme.design);
    if (theme.design != null && design === null) return;
    const contract = design !== null;
    const legacyOwned = new Set(this.legacyFonts.keys());
    if (contract && !this.contract) {
      for (const [name, value] of this.legacyFonts) {
        if (!Object.prototype.hasOwnProperty.call(theme.tokens, name)
          && this.root.style.getPropertyValue(name) === value
          && this.root.style.getPropertyPriority(name) === "") this.root.style.removeProperty(name);
      }
      this.legacyFonts.clear();
    }
    const next = new Map<string, string>();
    for (const [name, value] of Object.entries(theme.tokens)) {
      const current = this.root.style.getPropertyValue(name);
      const priority = this.root.style.getPropertyPriority(name);
      if (current !== value || priority !== "") {
        this.root.style.setProperty(name, value);
        next.set(name, this.root.style.getPropertyValue(name));
      } else if (this.applied.get(name) === current) {
        next.set(name, current);
      }
      this.legacyFonts.delete(name);
    }
    for (const [name, value] of this.applied) {
      if (next.has(name)) continue;
      if (contract) {
        if (!legacyOwned.has(name) && this.root.style.getPropertyValue(name) === value
          && this.root.style.getPropertyPriority(name) === "") this.root.style.removeProperty(name);
      } else if (name.startsWith("--vmd-user-")) {
        if (this.root.style.getPropertyValue(name) === value
          && this.root.style.getPropertyPriority(name) === "") this.root.style.removeProperty(name);
      } else if (!name.startsWith("--ui-font") && !name.startsWith("--vmd-")) {
        this.root.style.removeProperty(name);
        this.legacyFonts.delete(name);
      }
    }
    this.applied = next;
    this.contract = contract;
    if (design !== null) {
      const link = this.root.ownerDocument.querySelector<HTMLLinkElement>("link[data-monolex-design]");
      if (link !== null && link.getAttribute("href") !== design.stylesheet) link.setAttribute("href", design.stylesheet);
    }
    this.root.dataset.theme = theme.mode;
    if (theme.themeId !== null) this.root.dataset.themeId = theme.themeId;
    else delete this.root.dataset.themeId;
    this.root.style.colorScheme = theme.mode === "light" ? "light" : "dark";
  }

  applyFonts(fonts: FontsSnapshot): void {
    if (this.contract) return;
    for (const [name, value] of [
      ["--ui-font-family", fonts.ui.family], ["--ui-font-size", fonts.ui.size], ["--type-base", fonts.ui.size],
      ["--vmd-font-ui", fonts.md.ui], ["--vmd-font-editor", fonts.md.editor],
      ["--vmd-font-mono", fonts.md.mono], ["--vmd-heading-font", fonts.md.heading],
    ]) {
      if (value === "") {
        this.root.style.removeProperty(name);
        this.legacyFonts.delete(name);
      } else {
        const current = this.root.style.getPropertyValue(name);
        if (current !== value) {
          this.root.style.setProperty(name, value);
          this.legacyFonts.set(name, this.root.style.getPropertyValue(name));
        } else if (this.legacyFonts.get(name) !== current) {
          this.legacyFonts.delete(name);
        }
      }
    }
  }
}
