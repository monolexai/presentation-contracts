import { DESIGN_CONTRACT } from './design-contract.ts';

const SVG = 'http://www.w3.org/2000/svg';
const XMLNS = 'http://www.w3.org/2000/xmlns/';
const MAX_ATTRIBUTE = 32768;
const MAX_NODES = 8192;
const symbolAttributes = new Set(['id', 'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']);
const shapeAttributes: Readonly<Record<string, readonly string[]>> = {
  path: ['d', 'fill'], circle: ['cx', 'cy', 'r', 'fill'],
  line: ['x1', 'y1', 'x2', 'y2', 'fill'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'fill'],
  polyline: ['points', 'fill'], polygon: ['points', 'fill'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill'],
};
const encoder = new TextEncoder();
function fail(): never { throw new Error('design_icon_sprite_invalid'); }
function number(value: string): number {
  if (!/^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)) return fail();
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || Math.abs(parsed) > 4096) return fail();
  return parsed;
}
function numbers(value: string): readonly number[] {
  if (value.trim() === '') return fail();
  return value.trim().split(/[\s,]+/).map(number);
}
function passiveNode(node: Node): boolean {
  return node.nodeType === 8 || (node.nodeType === 3 && node.textContent?.trim() === '');
}
function element(node: Node): Element {
  if (node.nodeType !== 1 || !('localName' in node) || !('attributes' in node)) return fail();
  const parent = node.parentElement;
  const found = parent ? Array.from(parent.children).find((child) => child === node) : node.ownerDocument?.documentElement;
  if (!found || found !== node || found.namespaceURI !== SVG || found.prefix !== null) return fail();
  return found;
}
function checkAttributes(node: Element, allowed: ReadonlySet<string>): void {
  for (const attribute of Array.from(node.attributes)) {
    if (attribute.namespaceURI !== null || !allowed.has(attribute.name) || attribute.value.length > MAX_ATTRIBUTE) fail();
  }
}
function checkSymbol(node: Element): string {
  checkAttributes(node, symbolAttributes);
  const id = node.getAttribute('id');
  if (!id || !/^lucide-[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) || id.length > 71) return fail();
  const viewBox = numbers(node.getAttribute('viewBox') ?? '');
  if (viewBox.length !== 4 || (viewBox[2] ?? 0) <= 0 || (viewBox[3] ?? 0) <= 0) fail();
  const fill = node.getAttribute('fill'); const stroke = node.getAttribute('stroke');
  if (!(fill === 'none' && stroke === 'currentColor') && !(fill === 'currentColor' && (stroke === null || stroke === 'none'))) fail();
  const width = node.getAttribute('stroke-width');
  if (width !== null && (number(width) < 0.5 || number(width) > 4)) fail();
  for (const name of ['stroke-linecap', 'stroke-linejoin']) {
    const value = node.getAttribute(name);
    if (value !== null && value !== 'round') fail();
  }
  return id.slice('lucide-'.length);
}
function checkShape(node: Element): void {
  if (!Object.hasOwn(shapeAttributes, node.localName)) fail();
  const attributes = shapeAttributes[node.localName];
  if (attributes === undefined || node.children.length !== 0) return fail();
  checkAttributes(node, new Set(attributes));
  for (const child of Array.from(node.childNodes)) if (!passiveNode(child)) fail();
  for (const attribute of Array.from(node.attributes)) {
    const value = attribute.value;
    switch (attribute.name) {
      case 'fill': if (value !== 'none' && value !== 'currentColor') fail(); break;
      case 'd': {
        if (!/[Mm]/.test(value) || !/^[MmZzLlHhVvCcSsQqTtAa0-9+.,\-\s]+$/.test(value)) fail();
        const coordinates = value.match(/[-+]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)/g);
        if (!coordinates || coordinates.some((coordinate) => !Number.isFinite(Number(coordinate)) || Math.abs(Number(coordinate)) > 4096)) fail();
        break;
      }
      case 'points': { const coordinates = numbers(value); if (coordinates.length < 4 || coordinates.length % 2 !== 0) fail(); break; }
      default: {
        const coordinate = number(value);
        if (['r', 'rx', 'ry', 'width', 'height'].includes(attribute.name) && coordinate < 0) fail();
      }
    }
  }
  if ((node.localName === 'path' && !node.hasAttribute('d'))
      || (['polyline', 'polygon'].includes(node.localName) && !node.hasAttribute('points'))) fail();
}

export function iconStrokeDeclarations(sprite: string, stroke: number): Readonly<Record<string, string>> {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') throw new Error('design_icon_dom_unavailable');
  if (typeof sprite !== 'string' || encoder.encode(sprite).length > DESIGN_CONTRACT.maxIconsBytes || /<!DOCTYPE|<!ENTITY|<\?/i.test(sprite)) fail();
  const document = new DOMParser().parseFromString(sprite, 'image/svg+xml');
  if (document.getElementsByTagNameNS('*', 'parsererror').length > 0) fail();
  const root = element(document.documentElement);
  if (root.localName !== 'svg') fail();
  for (const attribute of Array.from(root.attributes)) {
    if (attribute.name !== 'xmlns' || attribute.namespaceURI !== XMLNS || attribute.value !== SVG) fail();
  }
  for (const node of Array.from(document.childNodes)) if (node !== root && !passiveNode(node)) fail();
  const symbols: { id: string; node: Element }[] = [];
  const seen = new Set<string>();
  const walker = document.createTreeWalker(document);
  let visits = 0;
  while (walker.nextNode()) { visits += 1; if (visits > MAX_NODES) fail(); }
  for (const child of Array.from(root.childNodes)) {
    if (passiveNode(child)) continue;
    const symbol = element(child);
    if (symbol.localName !== 'symbol') fail();
    const id = checkSymbol(symbol);
    if (seen.has(id) || symbols.length >= DESIGN_CONTRACT.maxIconIds) fail();
    seen.add(id);
    let shapes = 0;
    for (const child of Array.from(symbol.childNodes)) {
      if (passiveNode(child)) continue;
      checkShape(element(child)); shapes += 1;
      if (shapes > 128) fail();
    }
    if (shapes === 0) fail();
    symbols.push({ id, node: symbol });
  }
  if (symbols.length === 0) fail();
  const serializer = new XMLSerializer();
  return Object.freeze(Object.fromEntries(symbols.map(({ id, node }) => {
    const svg = document.createElementNS(SVG, 'svg');
    for (const attribute of Array.from(node.attributes)) if (attribute.name !== 'id') svg.setAttribute(attribute.name, attribute.value);
    if (node.getAttribute('stroke') === 'currentColor') svg.setAttribute('stroke-width', String(stroke));
    else { svg.setAttribute('stroke', 'none'); svg.removeAttribute('stroke-width'); }
    for (const shape of Array.from(node.children)) svg.appendChild(shape.cloneNode(true));
    const encoded = encodeURIComponent(serializer.serializeToString(svg)).replaceAll("'", '%27');
    return [`--ui-icon-${id}`, `url("data:image/svg+xml,${encoded}")`];
  })));
}
