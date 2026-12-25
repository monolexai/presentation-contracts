#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, delimiter, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "./serve.mjs";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = resolve(PACKAGE_ROOT, "..", "..");
const WIDTHS = [300, 520, 880, 1280];
const THEMES = ["dark", "light"];
const CATALOGUE_CSS = join(PACKAGE_ROOT, "themes", "themes.css");
const CHROME_CANDIDATES = [
  process.env.MONOLEX_GEOMETRY_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "google-chrome",
].filter(Boolean);

const ELEMENT_DATA_PROPERTIES = new Set([
  "--mark-brand",
  "--mark-ink",
  "--session-depth",
  "--w-s",
  "--w-m",
  "--w-w",
  "--badge-bg",
  "--badge-fg",
  "--rails-w",
  "--row-h",
]);

const TYPED_GLYPHS = ["\u21bb", "\u2715", "\u25be", "\u25b2", "\u2b07", "\u2b06", "\u25d0", "\u21c4", "\u270e", "\u2039", "\u203a"];

const failures = [];
const notes = [];

function fail(section, where, message) {
  failures.push({ section, where, message });
}

async function walk(dir, predicate, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".shots")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, predicate, out);
    else if (predicate(full)) out.push(full);
  }
  return out;
}

const rel = (file) => relative(PACKAGE_ROOT, file).split(sep).join("/");

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === "\n") line += 1;
  return line;
}

function declaredTokens(text) {
  const names = new Set();
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of stripped.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)) names.add(match[1]);
  return names;
}

async function checkTokens(systemFiles, twinFiles) {
  const tokenFiles = await walk(join(PACKAGE_ROOT, "tokens"), (f) => f.endsWith(".css"));
  const defined = new Set(ELEMENT_DATA_PROPERTIES);
  for (const file of tokenFiles) {
    for (const name of declaredTokens(await readFile(file, "utf8"))) defined.add(name);
  }
  let used = 0;
  for (const file of [...systemFiles, ...twinFiles]) {
    const text = await readFile(file, "utf8");
    const stripped = text.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of stripped.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) {
      used += 1;
      if (!defined.has(match[1])) {
        fail("tokens", `${rel(file)}:${lineOf(stripped, match.index)}`, `undefined token ${match[1]}`);
      }
    }
  }
  return { defined: defined.size - ELEMENT_DATA_PROPERTIES.size, used };
}

const PATTERNS = ["shadow", "left_accent", "card", "kicker", "pill", "px_font_le11", "scrollbar_pseudo", "hex_color"];

const BLOCK_SELECTOR = {
  dialog: "dialog",
  menu: "menu",
  popover: "popover",
  toast: "toast",
  "drag-ghost": "drag-ghost",
  spotlight: "spotlight",
  tooltip: "tooltip|data-tip",
  notice: "notice",
  kbd: "kbd",
  "code-inset": "code-inset",
  field: "field",
  select: "select",
  switch: "switch",
  capsule: "capsule",
  "tool-row": "tool-row",
  chip: "chip",
  "mono-zone": "mono-zone",
  mark: "mark",
};

function exemption(blocks) {
  return new RegExp(`(${blocks.map((b) => BLOCK_SELECTOR[b]).join("|")})`, "i");
}

const SHADOW_EXEMPT = exemption(["dialog", "menu", "popover", "toast", "drag-ghost", "spotlight", "tooltip"]);
const CARD_EXEMPT = exemption([
  "dialog", "menu", "popover", "toast", "notice", "kbd", "code-inset",
  "field", "select", "switch", "capsule", "tool-row", "chip", "mono-zone",
]);
const PILL_EXEMPT = exemption(["chip", "switch", "mark"]);
const KICKER_EXEMPT = /(caption|ledger-label|section__title)/i;
const LEFT_ACCENT_EXEMPT = /(is-active|\.active|\.current|\.selected|::before|blockquote|drop-line)/;

function cssRules(text) {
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

function cssProps(body) {
  const map = new Map();
  for (const decl of body.split(";")) {
    const i = decl.indexOf(":");
    if (i === -1) continue;
    map.set(decl.slice(0, i).trim().toLowerCase(), decl.slice(i + 1).trim().toLowerCase());
  }
  return map;
}

function censusFile(text) {
  const counts = Object.fromEntries(PATTERNS.map((p) => [p, 0]));
  const hits = [];
  counts.scrollbar_pseudo = (text.match(/::-webkit-scrollbar/g) ?? []).length;
  if (counts.scrollbar_pseudo > 0) hits.push(["scrollbar_pseudo", "::-webkit-scrollbar"]);
  for (const [sel, body] of cssRules(text)) {
    const p = cssProps(body);
    const shadow = p.get("box-shadow") ?? "";
    if (shadow && shadow !== "none" && !shadow.includes("inset") && !SHADOW_EXEMPT.test(sel)) {
      counts.shadow += 1;
      hits.push(["shadow", sel]);
    }
    for (const key of ["border-left", "border-inline-start"]) {
      const m = /^(\d+)px/.exec(p.get(key) ?? "");
      if (m && Number(m[1]) >= 2 && !LEFT_ACCENT_EXEMPT.test(sel)) {
        counts.left_accent += 1;
        hits.push(["left_accent", sel]);
        break;
      }
    }
    const border = p.get("border") ?? "";
    if (
      border &&
      border !== "0" &&
      border !== "none" &&
      p.has("border-radius") &&
      (p.has("background") || p.has("background-color") || p.has("padding")) &&
      !CARD_EXEMPT.test(sel)
    ) {
      counts.card += 1;
      hits.push(["card", sel]);
    }
    if (/text-transform\s*:\s*uppercase/.test(body) && /letter-spacing\s*:\s*0?\.\d+em/.test(body) && !KICKER_EXEMPT.test(sel)) {
      counts.kicker += 1;
      hits.push(["kicker", sel]);
    }
    const radius = p.get("border-radius") ?? "";
    if (["999px", "9999px", "100px", "999em"].includes(radius) && !PILL_EXEMPT.test(sel)) {
      counts.pill += 1;
      hits.push(["pill", sel]);
    }
    const font = /^(\d+(?:\.\d+)?)px/.exec(p.get("font-size") ?? "");
    if (font && Number(font[1]) <= 11) {
      counts.px_font_le11 += 1;
      hits.push(["px_font_le11", sel]);
    }
    const chosen = body.replace(/var\(\s*--[^,()]+(?:,(?:[^()]|\([^()]*\))*)?\)/g, "");
    const hex = (chosen.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length + (chosen.match(/\brgba?\(/g) ?? []).length;
    if (hex > 0) {
      counts.hex_color += hex;
      hits.push(["hex_color", sel]);
    }
  }
  return { counts, hits };
}

async function checkShapes(systemFiles) {
  const totals = Object.fromEntries(PATTERNS.map((p) => [p, 0]));
  for (const file of systemFiles) {
    const { counts, hits } = censusFile(await readFile(file, "utf8"));
    for (const p of PATTERNS) totals[p] += counts[p];
    for (const [pattern, selector] of hits) {
      fail("shapes", rel(file), `${pattern}: ${selector.replace(/\s+/g, " ").slice(0, 90)}`);
    }
  }
  return totals;
}

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);

function parseHtml(text) {
  const root = { tag: "#root", attrs: {}, children: [], parent: null, line: 1, text: "" };
  let node = root;
  let i = 0;
  while (i < text.length) {
    const lt = text.indexOf("<", i);
    if (lt === -1) {
      node.text += text.slice(i);
      break;
    }
    if (lt > i) node.text += text.slice(i, lt);
    if (text.startsWith("<!--", lt)) {
      const end = text.indexOf("-->", lt);
      i = end === -1 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith("<!", lt)) {
      const end = text.indexOf(">", lt);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    const gt = text.indexOf(">", lt);
    if (gt === -1) break;
    const raw = text.slice(lt + 1, gt);
    if (raw.startsWith("/")) {
      const name = raw.slice(1).trim().toLowerCase();
      let target = node;
      while (target !== root && target.tag !== name) target = target.parent;
      if (target !== root) node = target.parent;
      i = gt + 1;
      continue;
    }
    const nameMatch = /^([A-Za-z][A-Za-z0-9-]*)/.exec(raw);
    if (!nameMatch) {
      i = gt + 1;
      continue;
    }
    const tag = nameMatch[1].toLowerCase();
    const attrs = {};
    for (const m of raw.slice(nameMatch[0].length).matchAll(/([A-Za-z_:@.-][-A-Za-z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
    }
    const child = { tag, attrs, children: [], parent: node, line: lineOf(text, lt), text: "" };
    node.children.push(child);
    if (!VOID_TAGS.has(tag) && !raw.trimEnd().endsWith("/")) {
      node = child;
      if (tag === "script" || tag === "style") {
        const close = text.toLowerCase().indexOf(`</${tag}`, gt);
        const end = close === -1 ? text.length : close;
        child.text += text.slice(gt + 1, end);
        i = end;
        node = child.parent;
        const closeGt = text.indexOf(">", end);
        i = closeGt === -1 ? text.length : closeGt + 1;
        continue;
      }
    }
    i = gt + 1;
  }
  return root;
}

function* everyNode(node) {
  for (const child of node.children) {
    yield child;
    yield* everyNode(child);
  }
}

function classesOf(node) {
  return (node.attrs.class ?? "").split(/\s+/).filter(Boolean);
}

function hasClass(node, name) {
  return classesOf(node).some((c) => c === name || c.startsWith(`${name}--`));
}

function ancestorMatches(node, predicate) {
  let cursor = node.parent;
  while (cursor) {
    if (predicate(cursor)) return true;
    cursor = cursor.parent;
  }
  return false;
}

function textOf(node) {
  let out = node.text;
  for (const child of node.children) out += textOf(child);
  return out;
}

const EMOJI = /\p{Extended_Pictographic}/u;

function checkHtmlPage(file, text) {
  const root = parseHtml(text);
  const where = (node) => `${rel(file)}:${node.line}`;
  const inMonoZone = (node) => hasClass(node, "mono-zone") || ancestorMatches(node, (n) => hasClass(n, "mono-zone"));
  let mainSurfaces = 0;

  for (const node of everyNode(root)) {
    if (node.tag === "main" && "data-surface" in node.attrs) mainSurfaces += 1;

    if ("style" in node.attrs && !hasClass(node, "mark") && !inMonoZone(node)) {
      fail("html", where(node), `style= on <${node.tag}> outside .mark and .mono-zone`);
    }

    if (hasClass(node, "scroll") && ancestorMatches(node, (n) => hasClass(n, "scroll"))) {
      fail("html", where(node), "a .scroll inside another .scroll (one scroll owner per panel)");
    }

    if (node.attrs.role === "tab" && !ancestorMatches(node, (n) => n.attrs.role === "tablist")) {
      fail("html", where(node), '[role="tab"] outside a [role="tablist"]');
    }

    if ((node.attrs.role === "dialog" || node.tag === "dialog") && !node.attrs["aria-labelledby"] && !node.attrs["aria-label"]) {
      fail("html", where(node), "dialog without aria-labelledby");
    }

    if (node.tag === "button" || (node.tag === "a" && "href" in node.attrs)) {
      const named =
        textOf(node).replace(/\s+/g, "").length > 0 || node.attrs["aria-label"] || node.attrs["aria-labelledby"];
      if (!named) fail("html", where(node), `<${node.tag}> with no text and no aria-label`);
    }

    if (node.tag === "input" || node.tag === "textarea" || node.tag === "select") {
      const type = (node.attrs.type ?? "").toLowerCase();
      const needsName = !["hidden", "submit", "button", "reset", "image"].includes(type);
      if (needsName) {
        const labelled =
          node.attrs["aria-label"] ||
          node.attrs["aria-labelledby"] ||
          ancestorMatches(node, (n) => n.tag === "label") ||
          (node.attrs.id && new RegExp(`<label[^>]*\\sfor=["']${node.attrs.id}["']`).test(text));
        if (!labelled) fail("html", where(node), `<${node.tag}> with no label and no aria-label`);
      }
    }

    const ownText = node.text;
    if (ownText) {
      if (!inMonoZone(node) && EMOJI.test(ownText)) {
        fail("html", where(node), `pictographic glyph outside .mono-zone: ${ownText.match(EMOJI)[0]}`);
      }
      for (const glyph of TYPED_GLYPHS) {
        if (ownText.includes(glyph)) fail("html", where(node), `typed glyph icon ${glyph} (icons come from the sprite)`);
      }
    }
  }

  if (rel(file).startsWith("twin/surfaces/") && mainSurfaces !== 1) {
    fail("html", rel(file), `a surfaces page needs exactly one main[data-surface] (found ${mainSurfaces})`);
  }
  return root;
}

async function catalogueThemes() {
  let css;
  try {
    css = await readFile(CATALOGUE_CSS, "utf8");
  } catch {
    fail("themes", rel(CATALOGUE_CSS), "missing; run node scripts/build-themes.mjs");
    return [];
  }
  const themes = [...css.matchAll(/:root\[data-theme="([a-z0-9-]+)"\] \{\n {2}color-scheme: (dark|light);/g)]
    .map(([, id, mode]) => ({ id, mode }));
  if (themes.length === 0) fail("themes", rel(CATALOGUE_CSS), "no theme block found");
  return themes;
}

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (candidate.includes("/")) {
      if (existsSync(candidate)) return candidate;
    } else {
      for (const directory of (process.env.PATH ?? "").split(delimiter)) {
        const executable = resolve(directory, candidate);
        if (existsSync(executable)) return executable;
      }
    }
  }
  return null;
}

function probeScript(catalogue) {
  return `<pre id="ds-check-result" hidden></pre><script>
(() => {
  const CATALOGUE = ${JSON.stringify(catalogue)};
  const errors = [];
  addEventListener("error", (event) => errors.push(String(event.message || event.type)));
  const main = document.querySelector("main") || document.body;
  const scroller = document.scrollingElement;
  const horizontalOwner = (node) => {
    let cursor = node.parentElement;
    while (cursor && cursor !== main) {
      const ox = getComputedStyle(cursor).overflowX;
      if (ox === "auto" || ox === "scroll" || ox === "hidden") return true;
      cursor = cursor.parentElement;
    }
    return false;
  };
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d");
  const resolve = (token) => {
    const probe = document.createElement("span");
    probe.style.cssText = "position:fixed;left:-10000px;top:-10000px;width:1px;height:1px";
    probe.style.backgroundColor = "var(" + token + ")";
    document.body.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000000";
    ctx.fillStyle = value;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return "rgba(" + r + ", " + g + ", " + b + ", " + (a / 255).toFixed(3) + ")";
  };
  const measure = () => {
    const mainRect = main.getBoundingClientRect();
    const overflowing = [];
    for (const node of main.querySelectorAll("*")) {
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.right > mainRect.right + 0.5 && !horizontalOwner(node)) {
        overflowing.push(node.tagName.toLowerCase() + "." + (node.className || "").toString().split(" ")[0] + " right=" + rect.right.toFixed(1));
        if (overflowing.length > 4) break;
      }
    }
    return {
      scrollWidth: scroller.scrollWidth,
      clientWidth: scroller.clientWidth,
      documentHeight: Math.max(scroller.scrollHeight, document.body.scrollHeight),
      mainWidth: mainRect.width,
      overflowing,
      colors: {
        textAnchor: resolve("--core-text-anchor"),
        bgAnchor: resolve("--core-bg-anchor"),
        accent: resolve("--color-accent"),
        bgPrimary: resolve("--color-bg-primary"),
      },
    };
  };
  const result = {
    ...measure(),
    nestedScroll: document.querySelectorAll(".scroll .scroll").length,
    fontFamily: getComputedStyle(document.body).fontFamily,
    errors,
    catalogue: {},
  };
  const root = document.documentElement;
  const own = root.getAttribute("data-theme");
  for (const id of CATALOGUE) {
    root.setAttribute("data-theme", id);
    result.catalogue[id] = measure();
  }
  if (own !== null) root.setAttribute("data-theme", own);
  document.querySelector("#ds-check-result").textContent = JSON.stringify(result);
})();
</script>`;
}

export function rewritePage(text, theme, width, catalogue) {
  let out = text;
  out = out.replace(/<html\b[^>]*>/i, (tag) =>
    /\sdata-theme\s*=/.test(tag)
      ? tag.replace(/(\sdata-theme\s*=)("[^"]*"|'[^']*')/, `$1"${theme}"`)
      : tag.replace(/<html\b/i, `<html data-theme="${theme}"`));
  const widthStyle = `<style id="ds-check-width">html, body { width: ${width}px; max-width: ${width}px; margin: 0; }</style>`;
  const themesLink = catalogue.length > 0
    ? `<link rel="stylesheet" href="/${relative(REPO_ROOT, CATALOGUE_CSS).split(sep).join("/")}">`
    : "";
  const icon = /<link\b[^>]*\brel\s*=\s*["'][^"']*\b(?:shortcut\s+)?icon\b/i.test(out)
    ? "" : '<link rel="icon" href="data:,">';
  if (out.includes("</head>")) out = out.replace("</head>", `${widthStyle}${themesLink}${icon}</head>`);
  else out = `${widthStyle}${themesLink}${icon}${out}`;
  const probe = probeScript(catalogue);
  if (out.includes("</body>")) return out.replace("</body>", `${probe}</body>`);
  return out + probe;
}

function decodeEntities(value) {
  return value.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
}

export async function createBrowserRunner(chrome, chromium, { closeTimeout = 5000 } = {}) {
  if (chromium === undefined) {
    const requireWeb = createRequire(new URL("../../../cloudflare/app-monolex-web/package.json", import.meta.url));
    ({ chromium } = requireWeb("playwright"));
  }
  const browserServer = await chromium.launchServer({
    executablePath: chrome, headless: true, timeout: 30_000,
    args: ["--disable-gpu", "--no-sandbox", "--no-first-run", "--disable-extensions",
      "--disable-background-networking", "--disable-default-apps",
      "--force-device-scale-factor=1", "--hide-scrollbars", "--enable-logging=stderr", "--log-level=0"],
  });
  let browserStderr = "";
  let stderrCursor = 0;
  const errors = browserServer.process().stderr;
  errors?.setEncoding("utf8");
  errors?.on("data", (chunk) => { browserStderr += chunk; });
  const takeStderr = () => {
    const result = browserStderr.slice(stderrCursor);
    stderrCursor = browserStderr.length;
    return result;
  };
  let browser;
  try { browser = await chromium.connect(browserServer.wsEndpoint(), { timeout: 30_000 }); }
  catch (error) { await browserServer.kill(); throw error; }
  const closeBrowser = async () => {
    let timer;
    try {
      await Promise.race([
        browserServer.close(),
        new Promise((done, failed) => {
          timer = setTimeout(() => { browserServer.kill().then(done, failed); }, closeTimeout);
        }),
      ]);
    } catch (error) { await browserServer.kill(); throw error; }
    finally { clearTimeout(timer); }
    return takeStderr();
  };
  const withinPage = async (width, height, run) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    try { return await run(await context.newPage()); }
    finally {
      let timer;
      let timedOut = false;
      try {
        await Promise.race([
          context.close(),
          new Promise((_done, failed) => {
            timer = setTimeout(() => {
              timedOut = true;
              failed(new Error("Audit context close timed out"));
            }, closeTimeout);
          }),
        ]);
      } catch (error) {
        if (timedOut) await browserServer.kill();
        throw error;
      } finally { clearTimeout(timer); }
    }
  };
  return {
    async measure(url, width) {
      const result = await withinPage(width, 900, async (page) => {
        const diagnostics = [];
        page.on("pageerror", (error) => diagnostics.push(`Uncaught ${error.message}`));
        page.on("console", (message) => {
          if (message.type() === "error") {
            const location = message.location();
            diagnostics.push(`ERROR:CONSOLE ${message.text()} ${location.url}:${location.lineNumber + 1}`);
          }
        });
        page.on("response", (response) => {
          if (response.status() >= 400) diagnostics.push(`ERROR:CONSOLE HTTP ${response.status()} ${response.url()}`);
        });
        await page.goto(url, { waitUntil: "load", timeout: 30_000 });
        return { stdout: await page.content(), stderr: diagnostics.join("\n") };
      });
      return { stdout: result.stdout, stderr: [takeStderr(), result.stderr].filter(Boolean).join("\n") };
    },
    screenshot(url, width, height, output) {
      return withinPage(width, height, async (page) => {
        await page.goto(url, { waitUntil: "load", timeout: 30_000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: output, timeout: 30_000 });
      });
    },
    close: closeBrowser,
  };
}

export async function closeAuditServer(server) {
  await new Promise((done, failed) => {
    server.close((error) => error ? failed(error) : done());
    server.closeAllConnections();
  });
}

function srgbLuminance(rgb) {
  const channels = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function parseRgb(value) {
  const nums = (value.match(/-?\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
  return nums.length === 3 ? nums : null;
}

function contrast(a, b) {
  const first = parseRgb(a);
  const second = parseRgb(b);
  if (!first || !second) return null;
  const l1 = srgbLuminance(first);
  const l2 = srgbLuminance(second);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function overflowFailures(measured) {
  const messages = [];
  if (measured.scrollWidth > measured.clientWidth) {
    messages.push(`horizontal overflow: scrollWidth ${measured.scrollWidth} > clientWidth ${measured.clientWidth}`);
  }
  for (const item of measured.overflowing) messages.push(`past main's right edge: ${item}`);
  return messages;
}

async function runBrowserPasses(pages, catalogue, { writeShots = false } = {}) {
  const chrome = findChrome();
  if (chrome === null) {
    notes.push("Chrome was not found; the geometry, console and contrast passes did not run");
    return { rows: [], catalogueRows: [] };
  }
  const underTest = new Map();
  const server = createStaticServer(REPO_ROOT, async (urlPath, response) => {
    const [path, query = ""] = urlPath.split("?");
    if (!query.includes("dscheck=1")) return false;
    const entry = underTest.get(path);
    if (!entry) return false;
    const theme = /theme=(dark|light)/.exec(query)?.[1] ?? "dark";
    const width = Number(/width=(\d+)/.exec(query)?.[1] ?? 1280);
    const measured = query.includes("catalogue=1") ? catalogue.map(({ id }) => id) : [];
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(rewritePage(entry, theme, width, measured));
    return true;
  });
  await new Promise((done, failed) => {
    server.once("error", failed);
    server.listen(0, "127.0.0.1", done);
  });
  const { port } = server.address();
  const shotsDir = join(PACKAGE_ROOT, "twin", ".shots");
  const rows = [];
  const catalogueRows = new Map(catalogue.map(({ id, mode }) => [
    id,
    { id, mode, pages: new Set(), runs: 0, geometry: 0, sameAsDark: 0, anchor: null, accent: null },
  ]));
  let runner;
  try {
    if (writeShots) await mkdir(shotsDir, { recursive: true });
    runner = await createBrowserRunner(chrome);
    process.stderr.write(`browser audit: ${pages.length} pages × ${THEMES.length} themes × ${WIDTHS.length} widths = ${pages.length * THEMES.length * WIDTHS.length} cases; ${catalogue.length} catalogue themes in every dark case; one isolated browser\n`);
    for (const page of pages) {
      const urlPath = `/${relative(REPO_ROOT, page).split(sep).join("/")}`;
      underTest.set(urlPath, await readFile(page, "utf8"));
      for (const theme of THEMES) {
        for (const width of WIDTHS) {
          const withCatalogue = theme === THEMES[0] && catalogue.length > 0 ? "&catalogue=1" : "";
          const url = `http://127.0.0.1:${port}${urlPath}?dscheck=1&theme=${theme}&width=${width}${withCatalogue}`;
          const { stdout, stderr } = await runner.measure(url, Math.max(width, 520));
          const match = stdout.match(/<pre id="ds-check-result" hidden="">([^<]*)<\/pre>/);
          if (match === null) {
            fail("geometry", `${rel(page)} ${width}px ${theme}`, "no measurement receipt (page did not render)");
            continue;
          }
          const receipt = JSON.parse(decodeEntities(match[1]));
          if (writeShots) {
            const group = relative(join(PACKAGE_ROOT, "twin"), page).split(sep);
            const shotName = [...group.slice(0, -1), group.at(-1).replace(/\.html$/, "")].join("-");
            const output = join(shotsDir, `${shotName}-${width}-${theme}.png`);
            try {
              if (receipt.documentHeight > 12_000) {
                throw new Error(`document is ${receipt.documentHeight}px tall; paginate the review specimen`);
              }
              await rm(output, { force: true });
              await runner.screenshot(
                url, Math.max(width, 520),
                Math.max(2200, Math.ceil(receipt.documentHeight) + 100),
                output,
              );
            } catch (error) {
              fail("screenshots", `${rel(page)} ${width}px ${theme}`, error.message);
            }
          }
          const ownOverflow = overflowFailures(receipt);
          for (const message of ownOverflow) {
            fail("geometry", `${rel(page)} ${width}px ${theme}`, message);
          }
          if (receipt.nestedScroll > 0) {
            fail("geometry", `${rel(page)} ${width}px ${theme}`, `${receipt.nestedScroll} nested .scroll owners`);
          }
          for (const message of receipt.errors) {
            fail("console", `${rel(page)} ${width}px ${theme}`, message);
          }
          for (const line of stderr.split("\n")) {
            if (/ERROR:CONSOLE|Uncaught|SEVERE:/.test(line)) {
              fail("console", `${rel(page)} ${width}px ${theme}`, line.trim().slice(0, 1024));
            }
          }
          const anchorRatio = contrast(receipt.colors.textAnchor, receipt.colors.bgAnchor);
          const accentRatio = contrast(receipt.colors.accent, receipt.colors.bgPrimary);
          if (width === WIDTHS[0]) {
          if (anchorRatio !== null && anchorRatio < 4.5) {
            fail("contrast", `${rel(page)} ${theme}`, `--core-text-anchor on --core-bg-anchor is ${anchorRatio.toFixed(2)}:1`);
          }
          if (accentRatio !== null && accentRatio < 4.5) {
            fail("contrast", `${rel(page)} ${theme}`, `--color-accent on --color-bg-primary is ${accentRatio.toFixed(2)}:1`);
          }
          }
          rows.push({
            page: rel(page),
            theme,
            width,
            main: Math.round(receipt.mainWidth),
            anchor: anchorRatio === null ? "-" : anchorRatio.toFixed(2),
            accent: accentRatio === null ? "-" : accentRatio.toFixed(2),
          });
          for (const [id, measured] of Object.entries(receipt.catalogue ?? {})) {
            const row = catalogueRows.get(id);
            if (row === undefined) continue;
            for (const message of overflowFailures(measured)) {
              if (ownOverflow.includes(message)) {
                row.sameAsDark += 1;
              } else {
                fail("geometry", `${rel(page)} ${width}px ${id}`, message);
                row.geometry += 1;
              }
            }
            row.runs += 1;
            row.pages.add(rel(page));
            const ratios = [
              ["anchor", contrast(measured.colors.textAnchor, measured.colors.bgAnchor)],
              ["accent", contrast(measured.colors.accent, measured.colors.bgPrimary)],
            ];
            for (const [pair, ratio] of ratios) {
              if (ratio !== null && (row[pair] === null || ratio < row[pair].ratio)) {
                row[pair] = { ratio, page: rel(page) };
              }
            }
          }
        }
      }
      underTest.delete(urlPath);
      process.stderr.write(`browser audit: ${rows.length}/${pages.length * THEMES.length * WIDTHS.length} receipts; ${rel(page)} complete\n`);
    }
  } finally {
    try {
      const diagnostics = await runner?.close();
      for (const line of (diagnostics ?? "").split("\n")) {
        if (/ERROR:CONSOLE|Uncaught|SEVERE:/.test(line)) fail("console", "browser shutdown", line.trim().slice(0, 160));
      }
    }
    finally { await closeAuditServer(server); }
  }
  for (const row of catalogueRows.values()) {
    if (row.anchor !== null && row.anchor.ratio < 4.5) {
      fail("contrast", `${row.anchor.page} ${row.id}`, `--core-text-anchor on --core-bg-anchor is ${row.anchor.ratio.toFixed(2)}:1`);
    }
    if (row.accent !== null && row.accent.ratio < 4.5) {
      fail("contrast", `${row.accent.page} ${row.id}`, `--color-accent on --color-bg-primary is ${row.accent.ratio.toFixed(2)}:1`);
    }
  }
  return { rows, catalogueRows: [...catalogueRows.values()] };
}

async function collectPages(targets) {
  const pages = [];
  for (const target of targets) {
    const full = resolve(PACKAGE_ROOT, target);
    const info = await stat(full).catch(() => null);
    if (info === null) {
      fail("input", target, "no such file or directory");
      continue;
    }
    if (info.isDirectory()) {
      pages.push(...(await walk(full, (f) => extname(f) === ".html" && !basename(f).startsWith("_"))));
    } else if (extname(full) === ".html") pages.push(full);
    else fail("input", target, "not an .html page");
  }
  return pages.sort();
}

async function main() {
const args = process.argv.slice(2);
const noChrome = args.includes("--no-chrome");
const writeShots = args.includes("--shots");
if (noChrome && writeShots) fail("input", "--shots", "cannot combine with --no-chrome");
const targets = args.filter((a) => !a.startsWith("--"));
const pages = await collectPages(targets.length > 0 ? targets : ["twin"]);

const systemFiles = (await walk(join(PACKAGE_ROOT, "system"), (f) => f.endsWith(".css"))).sort();
const twinFiles = (await walk(join(PACKAGE_ROOT, "twin"), (f) => f.endsWith(".css") || f.endsWith(".html"))).sort();

const tokenStats = await checkTokens(systemFiles, twinFiles);
const shapeTotals = await checkShapes(systemFiles);
for (const page of pages) checkHtmlPage(page, await readFile(page, "utf8"));
const browser = noChrome
  ? { rows: [], catalogueRows: [] }
  : await runBrowserPasses(pages, await catalogueThemes(), { writeShots });
const geometryRows = browser.rows;

const lines = [];
lines.push(`design-system check — ${pages.length} page(s), ${systemFiles.length} system stylesheet(s)`);
lines.push("");
lines.push(`tokens    ${tokenStats.defined} defined in tokens/, ${tokenStats.used} var() references resolved`);
lines.push(`shapes    ${PATTERNS.map((p) => `${p}=${shapeTotals[p]}`).join("  ")}`);
if (geometryRows.length > 0) {
  lines.push("");
  lines.push("page                                    theme  width  main  anchor  accent");
  for (const row of geometryRows) {
    lines.push(
      `${row.page.padEnd(40)}${row.theme.padEnd(7)}${String(row.width).padStart(5)}${String(row.main).padStart(6)}${row.anchor.padStart(8)}${row.accent.padStart(8)}`,
    );
  }
}
if (browser.catalogueRows.length > 0) {
  const ratio = (lowest) => (lowest === null ? "-" : lowest.ratio.toFixed(2));
  lines.push("");
  lines.push(`catalogue themes (${rel(CATALOGUE_CSS)}), measured in each page's dark run; the lowest ratio of any page`);
  lines.push("theme                   mode   pages  anchor  accent  geometry");
  for (const row of browser.catalogueRows) {
    const geometry = row.runs === 0 ? "not measured"
      : row.geometry > 0 ? `${row.geometry} failure(s)`
      : row.sameAsDark > 0 ? `same as dark (${row.sameAsDark})`
      : "ok";
    lines.push(
      `${row.id.padEnd(24)}${row.mode.padEnd(7)}${String(row.pages.size).padStart(5)}${ratio(row.anchor).padStart(8)}${ratio(row.accent).padStart(8)}  ${geometry}`,
    );
  }
}
if (notes.length > 0) {
  lines.push("");
  for (const note of notes) lines.push(`note      ${note}`);
}
lines.push("");
if (failures.length === 0) {
  lines.push("PASS      no undefined token, no rejected shape, no geometry or console failure");
} else {
  lines.push(`FAIL      ${failures.length} failure(s)`);
  for (const item of failures) lines.push(`  [${item.section}] ${item.where} — ${item.message}`);
}
process.stdout.write(`${lines.join("\n")}\n`);
process.exit(failures.length === 0 ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
