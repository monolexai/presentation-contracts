#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = resolve(PACKAGE_ROOT, "..", "..");
const REGISTRY_TS = join(REPO_ROOT, "tauri-apps", "app-monolex", "src", "modules", "sidebar", "registry.ts");
const READER = join(PACKAGE_ROOT, "scripts", "read-registry.mjs");
const SNAPSHOT = join(PACKAGE_ROOT, "twin", "registry.snapshot.json");

function runReader() {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--experimental-strip-types", READER, REGISTRY_TS], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", (error) => done({ ok: false, reason: error.message }));
    child.once("close", (code) => {
      if (code !== 0) {
        done({ ok: false, reason: `reader exited ${code}: ${stderr.trim().split("\n").slice(-3).join(" | ")}` });
        return;
      }
      try {
        done({ ok: true, value: JSON.parse(stdout) });
      } catch (error) {
        done({ ok: false, reason: `reader output is not JSON: ${String(error)}` });
      }
    });
  });
}

export function assembleAppPage() {
  throw new Error("assembleAppPage is wave W5; surfaces/*.html do not exist yet");
}

const result = await runReader();
let snapshot;
let origin;

if (result.ok) {
  snapshot = {
    generated_from: "tauri-apps/app-monolex/src/modules/sidebar/registry.ts",
    generated_by: "packages/design-system/scripts/build-app.mjs",
    node_count: result.value.nodes.length,
    nodes: result.value.nodes,
  };
  origin = "registry.ts";
} else {
  let previous;
  try {
    previous = JSON.parse(await readFile(SNAPSHOT, "utf8"));
  } catch {
    process.stderr.write(`build-app: could not read the registry (${result.reason}) and no snapshot exists\n`);
    process.exit(1);
  }
  process.stderr.write(`build-app: WARNING falling back to the committed snapshot (${result.reason})\n`);
  snapshot = previous;
  origin = "existing snapshot";
}

await writeFile(SNAPSHOT, `${JSON.stringify(snapshot, null, 2)}\n`);
process.stdout.write(`registry snapshot: ${snapshot.node_count} nodes from the ${origin}\n`);
process.stdout.write(`  ${SNAPSHOT}\n`);
