import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildIcons } from "./build-icons.mjs";

const requireWeb = createRequire(new URL("../../../cloudflare/app-monolex-web/package.json", import.meta.url));
const { chromium } = requireWeb("playwright");
const { build } = requireWeb("esbuild");
await buildIcons({ check: true });
const bundle = await build({
  entryPoints: [new URL("../ui/icon.css", import.meta.url).pathname],
  bundle: true, write: false, minify: true,
});
const css = bundle.outputFiles[0].text;
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 220 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>${css}
    body { margin: 0; background: white; color: rgb(200, 30, 50); }
    .probe { position: absolute; display: block; width: 32px; height: 32px; }
    #close { left: 10px; top: 10px; } #small { left: 50px; top: 10px; }
    #large { left: 90px; top: 10px; --ui-icon-size: 24px; }
    #unknown { left: 130px; top: 10px; }
    button { position: absolute; left: 10px; top: 60px; }
    iframe { position: absolute; left: 10px; top: 110px; border: 0; width: 80px; height: 60px; }
  </style><span id="close" class="probe icon-close" aria-hidden="true"></span>
  <span id="small" class="probe icon-check icon-sm" aria-hidden="true"></span>
  <span id="large" class="probe" data-icon="arrow-up" aria-hidden="true"></span>
  <span id="unknown" class="probe" data-icon="unknown-catalogue-id" aria-hidden="true"></span>
  <button aria-label="Close preview"><span class="icon-close" aria-hidden="true"></span></button>
  <iframe id="frame" sandbox="allow-scripts" title="Icon frame"></iframe>`);
  await page.locator("#frame").evaluate((frame, stylesheet) => {
    frame.srcdoc = `<style>${stylesheet}body{margin:0;color:rgb(200,30,50);background:white}</style><span class="icon-x" aria-hidden="true"></span>`;
  }, css);
  await page.frameLocator("#frame").locator(".icon-x").waitFor();
  assert.equal(await page.getByRole("button", { name: "Close preview" }).count(), 1);
  const styles = await page.evaluate(() => Object.fromEntries(["close", "small", "large", "unknown"].map((id) => {
    const style = getComputedStyle(document.getElementById(id), "::before");
    return [id, { width: style.width, color: style.backgroundColor, mask: style.maskImage }];
  })));
  assert.equal(styles.close.width, "16px"); assert.equal(styles.small.width, "12px"); assert.equal(styles.large.width, "24px");
  assert.equal(styles.close.color, "rgb(200, 30, 50)");
  assert.match(styles.close.mask, /data:image\/svg\+xml/);
  const screenshot = await page.screenshot();
  const ink = await page.evaluate(async (base64) => {
    const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode();
    const canvas = document.createElement("canvas"); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
    function count(left, top, width, height) {
      const pixels = context.getImageData(left, top, width, height).data;
      let ink = 0;
      for (let index = 0; index < pixels.length; index += 4) if (pixels[index] < 230 && pixels[index + 1] < 160 && pixels[index + 2] < 160) ink++;
      return ink;
    }
    return { close: count(10, 10, 16, 16), small: count(50, 10, 12, 12), large: count(90, 10, 24, 24), unknown: count(130, 10, 16, 16), frame: count(10, 110, 20, 22) };
  }, screenshot.toString("base64"));
  for (const id of ["close", "small", "large", "frame"]) assert.ok(ink[id] > 5 && ink[id] < 180, `${id} must paint a glyph, not a square: ${ink[id]}`);
  assert.equal(ink.unknown, 0, "unknown id must stay transparent");
  await page.locator("body").evaluate((body) => { body.style.color = "rgb(20, 210, 180)"; body.style.background = "rgb(20, 20, 20)"; });
  assert.equal(await page.locator("#close").evaluate((node) => getComputedStyle(node, "::before").backgroundColor), "rgb(20, 210, 180)");
  console.log(JSON.stringify({ status: "passed", browser: "chromium", glyphPixels: ink, sizes: [16, 12, 24], color: "currentColor updates", frame: "opaque-origin own stylesheet", semantics: "named button retained" }));
} finally { await browser.close(); }
