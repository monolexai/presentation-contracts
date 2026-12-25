#!/usr/bin/env node
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = join(APP_ROOT, "..", "..");
export const BASELINE_PATH = join(APP_ROOT, "src", "styles", "grammar-baseline.json");
const ROOTS = [
  join(APP_ROOT, "src"),
  join(REPO_ROOT, "packages", "session-chat-app", "src"),
  join(REPO_ROOT, "packages", "session-chat-renderer", "src"),
  join(REPO_ROOT, "packages", "design-system", "tokens"),
];
const EXCLUDED = new Set(["src/styles/variable-md-editor.css"]);

export const PATTERNS = [
  "shadow",
  "left_accent",
  "card",
  "kicker",
  "pill",
  "px_font_le11",
  "scrollbar_pseudo",
  "hex_color",
];

const BOX_ALLOWED = /(menu|dropdown|popup|dialog|modal|tooltip|toast|swipe-note|input|select|textarea|search|chip|btn|button|swatch|thumb|checkbox|radio|slider|range|form-|-control|scope-|drag-|-drop\b|snippet|code|pre\b|-command|json-text|renderer-text|legacy-content|preview|-run\b|disclosure|details|resume-notice)/i;
const SHADOW_ALLOWED = /(menu|dropdown|popup|dialog|modal|tooltip|toast|swipe-note|overlay|preview|:focus|swatch|thumb|-actions|panel\b|row-actions|is-head|-track|drag-|resume-notice__reason)/i;

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === "dist") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

function rules(text) {
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const stack = [];
  const out = [];
  let cur = "";
  for (const ch of stripped) {
    if (ch === "{") {
      stack.push(cur.trim());
      cur = "";
    } else if (ch === "}") {
      const sel = stack.pop() ?? "";
      if (sel && !sel.startsWith("@")) out.push([sel, cur]);
      cur = "";
    } else {
      cur += ch;
    }
  }
  return out;
}

function props(body) {
  const map = new Map();
  for (const decl of body.split(";")) {
    const i = decl.indexOf(":");
    if (i === -1) continue;
    map.set(decl.slice(0, i).trim().toLowerCase(), decl.slice(i + 1).trim().toLowerCase());
  }
  return map;
}

export function censusFile(path, text) {
  const counts = Object.fromEntries(PATTERNS.map((p) => [p, 0]));
  counts.scrollbar_pseudo = (text.match(/::-webkit-scrollbar/g) ?? []).length;
  const isVariables = path.endsWith("variables.css") || path.endsWith("theme.css")
    || path.split(sep).join("/").includes("packages/design-system/tokens/");
  const isScrollbarContract = path.endsWith("scrollbar.css") || path.endsWith("terminal.css");
  if (isScrollbarContract) counts.scrollbar_pseudo = 0;
  for (const [sel, body] of rules(text)) {
    const p = props(body);
    const shadow = p.get("box-shadow") ?? "";
    if (shadow && shadow !== "none" && !shadow.includes("inset") && !SHADOW_ALLOWED.test(sel)) counts.shadow += 1;
    for (const key of ["border-left", "border-inline-start"]) {
      const m = /^(\d+)px/.exec(p.get(key) ?? "");
      if (m && Number(m[1]) >= 2 && !/(is-active|\.active|\.current|\.selected|::before|blockquote)/.test(sel)) {
        counts.left_accent += 1;
        break;
      }
    }
    const border = p.get("border") ?? "";
    if (border && border !== "0" && border !== "none" && p.has("border-radius") && (p.has("background") || p.has("background-color") || p.has("padding")) && !BOX_ALLOWED.test(sel)) {
      counts.card += 1;
    }
    if (/text-transform\s*:\s*uppercase/.test(body) && /letter-spacing\s*:\s*0?\.\d+em/.test(body) && !/(group|caption|section-title|section__title|h3|h4)/.test(sel)) {
      counts.kicker += 1;
    }
    const radius = p.get("border-radius") ?? "";
    if (["999px", "9999px", "100px", "999em"].includes(radius) && !/(chip|thumb|dot|avatar|swatch)/.test(sel)) counts.pill += 1;
    const font = /^(\d+(?:\.\d+)?)px/.exec(p.get("font-size") ?? "");
    if (font && Number(font[1]) <= 11) counts.px_font_le11 += 1;
    if (!isVariables) {
      const chosen = body.replace(/var\(\s*--[^,()]+(?:,(?:[^()]|\([^()]*\))*)?\)/g, "");
      counts.hex_color += (chosen.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length
        + (chosen.match(/\brgba?\(/g) ?? []).length;
    }
  }
  return counts;
}

export function census() {
  const files = ROOTS.flatMap((root) => walk(root, []));
  const result = {};
  for (const file of files.sort()) {
    const rel = relative(REPO_ROOT, file).split(sep).join("/").replace(/^tauri-apps\/app-monolex\//, "");
    if (EXCLUDED.has(rel)) continue;
    const counts = censusFile(file, readFileSync(file, "utf8"));
    if (PATTERNS.some((p) => counts[p] > 0)) result[rel] = counts;
  }
  return result;
}

export function readBaseline() {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    return {};
  }
}

function table(result) {
  const head = ["file", ...PATTERNS.map((p) => p.slice(0, 9))];
  const lines = [head.map((h, i) => (i === 0 ? h.padEnd(48) : h.padStart(10))).join("")];
  const totals = Object.fromEntries(PATTERNS.map((p) => [p, 0]));
  for (const [file, counts] of Object.entries(result)) {
    for (const p of PATTERNS) totals[p] += counts[p];
    lines.push([file.padEnd(48), ...PATTERNS.map((p) => String(counts[p]).padStart(10))].join(""));
  }
  lines.push(["TOTAL".padEnd(48), ...PATTERNS.map((p) => String(totals[p]).padStart(10))].join(""));
  return lines.join("\n");
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  const result = census();
  if (process.argv.includes("--write")) {
    writeFileSync(BASELINE_PATH, `${JSON.stringify(result, null, 2)}\n`);
    console.log(`baseline written: ${relative(APP_ROOT, BASELINE_PATH)}`);
  } else if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(table(result));
  }
}
