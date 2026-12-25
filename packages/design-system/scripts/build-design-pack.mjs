import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIcons, compileIcons } from './build-icons.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const repo = resolve(root, '../..');
const packages = resolve(repo, 'packages');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function flatten(path, stack = []) {
  const physical = await realpath(path);
  const local = relative(packages, physical);
  if (local.startsWith('..') || isAbsolute(local) || !physical.endsWith('.css')) throw new Error('CSS import outside package sources');
  if (stack.includes(physical) || stack.length >= 16) throw new Error('CSS import cycle/depth limit');
  const source = await readFile(physical, 'utf8');
  const pattern = /^\s*@import\s+["']([^"']+)["'](?:\s+layer\(([a-z][a-z0-9-]*)\))?;\s*$/gm;
  let result = '';
  let at = 0;
  for (const match of source.matchAll(pattern)) {
    if (!match[1].startsWith('.')) throw new Error('Factory imports must be local relative CSS');
    result += source.slice(at, match.index);
    const imported = await flatten(resolve(dirname(physical), match[1]), [...stack, physical]);
    result += match[2] ? `@layer ${match[2]} {\n${imported}\n}\n` : imported;
    result += '\n';
    at = match.index + match[0].length;
  }
  return result + source.slice(at);
}

export function checkPackCss(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@import\b|@font-face\b|<\/style|\\/i.test(text)) throw new Error('Pack CSS must be flat, font-free and unescaped');
  for (const match of text.matchAll(/url\(\s*["']?([^)]*)/gi)) {
    if (!match[1].toLowerCase().startsWith('data:image/svg+xml')) throw new Error('Pack CSS may reference only embedded SVG icons');
  }
}

export async function buildDesignPack({ outDir = resolve(root, 'dist/design-pack'), check = false } = {}) {
  await buildIcons({ check });
  const card = JSON.parse(await readFile(resolve(root, 'openclis.json'), 'utf8'));
  const css = await flatten(resolve(root, 'ui/complete.css'));
  checkPackCss(css);
  const sourceIcons = await readFile(resolve(root, 'system/icons.svg'), 'utf8');
  const compiled = compileIcons(sourceIcons);
  const icons = await readFile(resolve(root, 'icons/dist/icons.svg'), 'utf8');
  const contract = await readFile(resolve(repo, 'tauri-apps/lib-presentation/design_contract.json'), 'utf8');
  const contractValue = JSON.parse(contract);
  const tokens = new Set(css.match(/--[A-Za-z0-9_-]+/g) ?? []);
  for (const role of Object.values(contractValue.roles)) tokens.add(role.target);
  for (const name of contractValue.internalTokens) tokens.delete(name);
  if (tokens.size > 2048 || compiled.ids.length > 512) throw new Error('Design contract inventory limit');
  const asset = (fileKey, text) => ({ fileKey, sha256: digest(text), bytes: Buffer.byteLength(text) });
  const manifest = {
    schema: 'monolex.design-pack.v1', contractVersion: 1, id: card.name, version: card.version,
    roles: {}, surfaces: {
      desktop: { 'type.base': '13px', 'control.regular': '28px' },
      web: { 'type.base': '14px', 'control.regular': '32px', 'control.touch': '44px' },
    }, stylesheet: asset('components', css), icons: asset('icons', icons),
    tokens: [...tokens].sort(), iconIds: compiled.ids,
  };
  const themes = JSON.stringify({ schema: 'monolex.design-themes.v1',
    palettes: JSON.parse(await readFile(resolve(repo, 'tauri-apps/lib-theme/palettes.json'), 'utf8')),
    standard: JSON.parse(await readFile(resolve(repo, 'tauri-apps/lib-theme/web_themes.json'), 'utf8')) }, null, 2) + '\n';
  const outputs = new Map([
    ['data/design.json', JSON.stringify(manifest, null, 2) + '\n'],
    ['data/components.css', css], ['data/icons.svg', icons],
    ['data/contract.json', contract], ['data/themes.json', themes],
  ]);
  const bytes = [...outputs.values()].reduce((sum, text) => sum + Buffer.byteLength(text), 0);
  if (Buffer.byteLength(outputs.get('data/design.json')) > 256 * 1024 || Buffer.byteLength(css) > 2 * 1024 * 1024
      || Buffer.byteLength(icons) > 1024 * 1024 || outputs.size > 16 || bytes > 8 * 1024 * 1024) throw new Error('Design DATA bounds exceeded');
  for (const [path, content] of outputs) {
    const destination = resolve(outDir, path);
    if (!check) {
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, content);
    }
  }
  return { manifest, bytes, outDir };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    let outDir;
    let check = false;
    for (let at = 0; at < args.length; at++) {
      if (args[at] === '--check') check = true;
      else if (args[at] === '--out' && args[at + 1]) outDir = resolve(args[++at]);
      else throw new Error('Usage: build-design-pack.mjs [--check] [--out directory]');
    }
    const pack = await buildDesignPack({ outDir, check });
    console.log(`Design ${pack.manifest.version}: ${pack.bytes} bytes, ${pack.manifest.tokens.length} tokens, ${pack.manifest.iconIds.length} icons`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
