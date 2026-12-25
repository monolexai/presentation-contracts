import { CONTRACT } from './contract.ts';
import { PresentationFailure, escapeKey, type Code, type JsonValue } from './model.ts';

export interface JsonCapture { value: JsonValue; floatingSyntax: ReadonlySet<string> }

export function strictJson(source: string): JsonCapture {
  let at = 0;
  let visits = 0;
  const floatingSyntax = new Set<string>();
  const issue = (code: Code, path: string, message: string): never => {
    const error = new PresentationFailure(code, path, message);
    const prefix = source.slice(0, at);
    error.diagnostic.line = prefix.split('\n').length;
    error.diagnostic.column = new TextEncoder().encode(prefix.slice(prefix.lastIndexOf('\n') + 1)).length + 1;
    throw error;
  };
  if (source.length > CONTRACT.maxDocumentBytes || new TextEncoder().encode(source).length > CONTRACT.maxDocumentBytes) issue('sizeLimit', '', `document exceeds ${CONTRACT.maxDocumentBytes} bytes`);
  const peek = (): string => source[at] ?? '';
  const whitespace = (): void => { while (at < source.length && /[\x20\t\r\n]/.test(peek())) at += 1; };
  const string = (path: string): string => {
    const start = at;
    if (peek() !== '"') issue('malformedJson', path, 'expected JSON string');
    at += 1;
    while (at < source.length) {
      const character = peek();
      at += 1;
      if (character === '\\') { at += 1; continue; }
      if (character !== '"') continue;
      let decoded: unknown;
      try { decoded = JSON.parse(source.slice(start, at)); }
      catch (error) { return issue('malformedJson', path, error instanceof Error ? error.message : 'invalid JSON string'); }
      if (typeof decoded !== 'string') return issue('malformedJson', path, 'expected decoded string');
      for (let index = 0; index < decoded.length; index += 1) {
        const code = decoded.charCodeAt(index);
        if (code >= 0xd800 && code <= 0xdbff) {
          const next = decoded.charCodeAt(index + 1);
          if (!(next >= 0xdc00 && next <= 0xdfff)) issue('malformedJson', path, 'unpaired Unicode surrogate');
          index += 1;
        } else if (code >= 0xdc00 && code <= 0xdfff) issue('malformedJson', path, 'unpaired Unicode surrogate');
      }
      return decoded;
    }
    return issue('malformedJson', path, 'unterminated JSON string');
  };
  const value = (path: string, depth: number): JsonValue => {
    visits += 1;
    if (visits > CONTRACT.maxVisits) issue('visitLimit', path, 'JSON value budget exceeded');
    if (depth > 64) issue('depthLimit', path, 'JSON nesting exceeds64 levels');
    whitespace();
    if (peek() === '"') return string(path);
    if (peek() === '{') {
      at += 1;
      const output: { [key: string]: JsonValue } = {};
      const keys = new Set<string>();
      whitespace();
      if (peek() === '}') { at += 1; return output; }
      while (at < source.length) {
        whitespace();
        const key = string(path);
        const child = `${path}/${escapeKey(key)}`;
        if (keys.has(key)) issue('duplicateKey', child, 'duplicate object key');
        keys.add(key);
        whitespace();
        if (peek() !== ':') issue('malformedJson', child, 'expected colon');
        at += 1;
        const item = value(child, depth + 1);
        Object.defineProperty(output, key, { value: item, enumerable: true, writable: true, configurable: true });
        whitespace();
        const next = peek(); at += 1;
        if (next === '}') return output;
        if (next !== ',') issue('malformedJson', child, 'expected comma or closing object');
      }
      return issue('malformedJson', path, 'unterminated JSON object');
    }
    if (peek() === '[') {
      at += 1;
      const output: JsonValue[] = [];
      whitespace();
      if (peek() === ']') { at += 1; return output; }
      while (at < source.length) {
        output.push(value(`${path}/${output.length}`, depth + 1));
        whitespace();
        const next = peek(); at += 1;
        if (next === ']') return output;
        if (next !== ',') issue('malformedJson', path, 'expected comma or closing array');
      }
      return issue('malformedJson', path, 'unterminated JSON array');
    }
    for (const [token, result] of [['true', true], ['false', false], ['null', null]] satisfies readonly (readonly [string, JsonValue])[]) {
      if (source.startsWith(token, at)) { at += token.length; return result; }
    }
    const token = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(at))?.[0];
    if (!token) return issue('malformedJson', path, 'expected JSON value');
    const number = Number(token);
    if (!Number.isFinite(number)) issue('malformedJson', path, 'number outside finite JSON range');
    if (/[.eE]/.test(token) || Object.is(number, -0)) floatingSyntax.add(path);
    at += token.length;
    return number;
  };
  const output = value('', 0);
  whitespace();
  if (at !== source.length) issue('malformedJson', '', 'trailing input after JSON value');
  return { value: output, floatingSyntax };
}
