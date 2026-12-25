#!/usr/bin/env node
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO_ROOT = resolve(PACKAGE_ROOT, "..", "..");
const DEFAULT_PORT = 4173;

export const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

export function contentTypeOf(path) {
  return MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
}

export function resolveWithinRoot(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  } catch {
    return null;
  }
  const candidate = resolve(root, `.${normalize(decoded)}`);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  return candidate;
}

export async function serveFile(root, urlPath, response) {
  let file = resolveWithinRoot(root, urlPath);
  if (file === null) {
    response.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    response.end("forbidden\n");
    return;
  }
  let info;
  try {
    info = await stat(file);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("not found\n");
    return;
  }
  if (info.isDirectory()) {
    file = join(file, "index.html");
    try {
      await stat(file);
    } catch {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("not found\n");
      return;
    }
  }
  response.writeHead(200, { "content-type": contentTypeOf(file), "cache-control": "no-store" });
  createReadStream(file).pipe(response);
}

export function createStaticServer(root = REPO_ROOT, rewrite = null) {
  return createServer(async (request, response) => {
    const urlPath = request.url ?? "/";
    if (rewrite !== null) {
      const handled = await rewrite(urlPath, response);
      if (handled === true) return;
    }
    await serveFile(root, urlPath, response);
  });
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  const portFlag = process.argv.indexOf("--port");
  const port = portFlag === -1 ? DEFAULT_PORT : Number(process.argv[portFlag + 1]);
  const server = createStaticServer();
  server.listen(port, "127.0.0.1", () => {
    const base = `http://127.0.0.1:${port}`;
    process.stdout.write(`design-system twin server\n`);
    process.stdout.write(`  root    ${REPO_ROOT}\n`);
    process.stdout.write(`  catalog ${base}/packages/design-system/twin/index.html\n`);
    process.stdout.write(`  tokens  ${base}/packages/design-system/twin/_smoke/tokens.html\n`);
  });
}
