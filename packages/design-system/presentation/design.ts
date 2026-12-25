import { DESIGN_CONTRACT } from './design-contract.ts';
import { strictJson } from './strict-json.ts';
import type { JsonValue } from './model.ts';

export { DESIGN_CONTRACT } from './design-contract.ts';
export type DesignSurface = typeof DESIGN_CONTRACT.surfaces[number];
export interface DesignAsset { readonly fileKey: string; readonly sha256: string; readonly bytes: number }
export interface DesignPack {
  readonly schema: typeof DESIGN_CONTRACT.packSchema;
  readonly contractVersion: typeof DESIGN_CONTRACT.contractVersion;
  readonly id: typeof DESIGN_CONTRACT.id;
  readonly version: string;
  readonly roles: Readonly<Record<string, string>>;
  readonly surfaces: Readonly<Partial<Record<DesignSurface, Readonly<Record<string, string>>>>>;
  readonly stylesheet: DesignAsset;
  readonly icons: DesignAsset;
  readonly tokens: readonly string[];
  readonly iconIds: readonly string[];
}
interface RoleSpec {
  readonly kind: 'font' | 'px' | 'number' | 'duration' | 'shape' | 'keyword' | 'shadow';
  readonly min: number;
  readonly max: number;
  readonly choices: readonly string[];
  readonly target: string;
}
const roleSpecs: Readonly<Record<string, RoleSpec>> = DESIGN_CONTRACT.roles;
const shapePresets: Readonly<Record<string, string>> = DESIGN_CONTRACT.shapePresets;
const shadowPresets: Readonly<Record<string, string>> = DESIGN_CONTRACT.shadowPresets;
const encoder = new TextEncoder();
const bytes = (value: string): number => encoder.encode(value).length;
function invalid(message: string): never { throw new Error(message); }
function record(value: JsonValue | undefined): { [key: string]: JsonValue } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return invalid('design_pack_invalid');
  return value;
}
function fields(value: { [key: string]: JsonValue }, required: readonly string[]): void {
  if (required.some((key) => !Object.hasOwn(value, key))) invalid('design_pack_fields_invalid');
}
function text(value: JsonValue | undefined): string {
  if (typeof value !== 'string') return invalid('design_pack_string_required');
  return value;
}
function part(value: string): boolean {
  return bytes(value) <= DESIGN_CONTRACT.maxKeyBytes && /^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(value) && !value.includes('..');
}
function decimal(value: string): number | null {
  if (!/^[0-9]+(?:\.[0-9]+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function font(value: string): boolean {
  return value.split(',').every((family) => {
    family = family.trim();
    if (family === '') return false;
    const quote = family[0];
    const quoted = quote === "'" || quote === '"';
    if (quoted && (family.length < 3 || family.at(-1) !== quote)) return false;
    const name = quoted ? family.slice(1, -1) : family;
    return name.trim() !== '' && (quoted || /^[A-Za-z_-]/.test(name))
      && [...name].every((character) => /^[A-Za-z0-9 _-]$/.test(character)
        || (quoted && !/^[\x00-\x7f]$/.test(character) && /^[\p{Alphabetic}\p{Number}]$/u.test(character)));
  });
}
function roleValue(id: string, spec: RoleSpec, value: string): string {
  if (bytes(value) > 256 || value.trim() !== value || /\p{Cc}/u.test(value)) return invalid(`design_role_invalid: ${id}`);
  let number: number | null = null;
  switch (spec.kind) {
    case 'px': number = value.endsWith('px') ? decimal(value.slice(0, -2)) : null; break;
    case 'number': number = decimal(value); break;
    case 'duration': {
      if (value.endsWith('ms')) number = decimal(value.slice(0, -2));
      else if (value.endsWith('s')) { const seconds = decimal(value.slice(0, -1)); number = seconds === null ? null : seconds * 1000; }
      break;
    }
    case 'font': if (bytes(value) >= spec.min && bytes(value) <= spec.max && font(value)) return value; break;
    case 'keyword': if (spec.choices.includes(value)) return value; break;
    case 'shadow': case 'shape': {
      const presets = spec.kind === 'shadow' ? shadowPresets : shapePresets;
      const projected = presets[value];
      if (spec.choices.includes(value) && projected !== undefined) return projected;
      break;
    }
  }
  if (number !== null && Number.isFinite(number) && number >= spec.min && number <= spec.max) return value;
  return invalid(`design_role_invalid: ${id}`);
}
function roles(value: JsonValue | undefined): Readonly<Record<string, string>> {
  const source = record(value);
  return Object.fromEntries(Object.entries(source).flatMap(([id, input]) => {
    const spec = roleSpecs[id];
    if (spec === undefined) return [];
    const value = text(input); roleValue(id, spec, value); return [[id, value]];
  }));
}
function surface(value: string): value is DesignSurface { return DESIGN_CONTRACT.surfaces.some((surface) => surface === value); }
function asset(value: JsonValue | undefined, limit: number, path: string, floating: ReadonlySet<string>): DesignAsset {
  const source = record(value); fields(source, ['fileKey', 'sha256', 'bytes']);
  const fileKey = text(source.fileKey); const sha256 = text(source.sha256); const count = source.bytes;
  if (!part(fileKey) || fileKey.includes('+') || !/^[a-f0-9]{64}$/.test(sha256) || typeof count !== 'number' || !Number.isSafeInteger(count)
      || count <= 0 || count > limit || floating.has(`${path}/bytes`)) return invalid('design_asset_invalid');
  return { fileKey, sha256, bytes: count };
}
function inventory(value: JsonValue | undefined, limit: number, pattern: RegExp): readonly string[] {
  if (!Array.isArray(value) || value.length > limit) return invalid('design_inventory_invalid');
  const items = value.map(text);
  if (new Set(items).size !== items.length || items.some((id) => bytes(id) > DESIGN_CONTRACT.maxKeyBytes || !pattern.test(id))) return invalid('design_inventory_invalid');
  return items;
}

export function decodeDesignPack(source: string): DesignPack {
  if (bytes(source) > DESIGN_CONTRACT.maxManifestBytes) return invalid('design_manifest_limit');
  const parsed = strictJson(source); const value = record(parsed.value);
  fields(value, ['schema', 'contractVersion', 'id', 'version', 'roles', 'surfaces', 'stylesheet', 'icons', 'tokens', 'iconIds']);
  const schema = value.schema; const contractVersion = value.contractVersion; const id = value.id; const version = text(value.version);
  if (schema !== DESIGN_CONTRACT.packSchema || contractVersion !== DESIGN_CONTRACT.contractVersion || parsed.floatingSyntax.has('/contractVersion')
      || id !== DESIGN_CONTRACT.id || !part(version)) return invalid('design_identity_invalid');
  const common = roles(value.roles);
  const surfaces: Partial<Record<DesignSurface, Readonly<Record<string, string>>>> = {};
  for (const [id, input] of Object.entries(record(value.surfaces))) if (surface(id)) surfaces[id] = roles(input);
  const stylesheet = asset(value.stylesheet, DESIGN_CONTRACT.maxStylesheetBytes, '/stylesheet', parsed.floatingSyntax);
  const icons = asset(value.icons, DESIGN_CONTRACT.maxIconsBytes, '/icons', parsed.floatingSyntax);
  if (stylesheet.fileKey === icons.fileKey) return invalid('design_asset_key_duplicate');
  const tokens = inventory(value.tokens, DESIGN_CONTRACT.maxTokens, /^--[A-Za-z][A-Za-z0-9_-]*$/);
  if (tokens.some((token) => DESIGN_CONTRACT.internalTokens.some((internal) => internal === token))) return invalid('design_inventory_private_token');
  const iconIds = inventory(value.iconIds, DESIGN_CONTRACT.maxIconIds, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
  if (iconIds.some((id) => bytes(id) > 64)) return invalid('design_inventory_invalid');
  return { schema, contractVersion, id, version, roles: common, surfaces, stylesheet, icons, tokens, iconIds };
}

export function designRoleDeclarations(pack: DesignPack, targetSurface: string): Readonly<Record<string, string>> {
  const checked = decodeDesignPack(JSON.stringify(pack));
  if (!surface(targetSurface)) return invalid('design_surface_invalid');
  const values = { ...checked.roles, ...checked.surfaces[targetSurface] };
  return Object.fromEntries(Object.entries(values).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).flatMap(([id, value]) => {
    const spec = roleSpecs[id];
    return spec === undefined ? [] : [[spec.target, roleValue(id, spec, value)]];
  }));
}
