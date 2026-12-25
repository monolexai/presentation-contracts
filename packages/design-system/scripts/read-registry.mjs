#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const source = process.argv[2];
if (!source) {
  process.stderr.write("read-registry.mjs: expected a path to registry.ts\n");
  process.exit(2);
}

const registry = await import(pathToFileURL(source).href);
const tabs = registry.SIDEBAR_TABS;
if (!Array.isArray(tabs)) {
  process.stderr.write("read-registry.mjs: SIDEBAR_TABS is not an array\n");
  process.exit(2);
}

const nodes = tabs.map((node) => {
  const parts = node.address.split("/");
  const parent = parts.length > 2 ? parts.slice(0, -1).join("/") : null;
  return {
    address: node.address,
    label: node.label,
    sidebar: parts[0],
    level: parts.length - 1,
    parent,
    default: node.default === true,
    collapsed: node.collapsed === true,
    panel: node.panel ?? null,
    sections: node.sections ?? null,
    keywords: node.keywords ?? [],
    shortcuts: node.shortcuts ?? [],
    destinations: node.destinations ?? [],
  };
});

process.stdout.write(JSON.stringify({ nodes }, null, 2));
