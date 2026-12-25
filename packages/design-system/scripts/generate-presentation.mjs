import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';
import { build } from 'esbuild';

const validatorSectionMarkers = new Set([
  '// node_modules/ajv/dist/runtime/ucs2length.js',
  '// node_modules/fast-deep-equal/index.js',
  '// node_modules/ajv/dist/runtime/equal.js',
  '// presentation-validator.mjs',
]);

export async function presentationOutputs(root) {
  const path = join(root, '..', '..', 'tauri-apps', 'lib-presentation', 'presentation_contract.json');
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (data.schema !== 'monolex.presentation-web.v1' || data.contract?.documentSchema !== 'monolex.presentation.v1'
      || !Array.isArray(data.contract.roles) || !Array.isArray(data.bases) || !Array.isArray(data.fixtures?.cases)) {
    throw new Error('invalid Rust presentation export');
  }
  const ids = data.contract.roles.map((role) => role.id);
  if (new Set(ids).size !== ids.length || Object.keys(data.documentSchema.$defs.roles.properties).join('\n') !== [...ids].sort().join('\n')) {
    throw new Error('presentation schema/inventory disagreement');
  }
  const ajv = new Ajv({ strict: true, allErrors: true, ownProperties: true, inlineRefs: false, code: { source: true, esm: true } });
  const validate = ajv.compile(data.documentSchema);
  const generated = standaloneCode(ajv, validate);
  const bundled = await build({ absWorkingDir: root, stdin: { contents: generated, resolveDir: root, sourcefile: 'presentation-validator.mjs' },
    bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022', legalComments: 'none' });
  const code = bundled.outputFiles[0]?.text.split('\n')
    .filter((line) => !validatorSectionMarkers.has(line)).join('\n');
  if (!code || /\bnew Function\s*\(|\beval\s*\(/.test(code)) throw new Error('presentation validator requires runtime schema compilation');
  const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
  const defs = data.documentSchema.$defs;
  const fields = { root: Object.keys(data.documentSchema.properties), appearance: Object.keys(defs.appearance.properties),
    scope: Object.keys(defs.scope.properties), badge: Object.keys(defs.badge.properties),
    navigation: Object.keys(data.documentSchema.properties.navigation.properties), new: Object.keys(defs.new.properties) };
  const declaration = `import type { PresentationDocument, SchemaIssue } from './model.ts';\n` +
    'declare const validate: { (value: unknown): value is PresentationDocument; errors: readonly SchemaIssue[] | null };\nexport default validate;\n';
  return [
    [join(root, 'presentation', 'contract.ts'), `export const CONTRACT = ${JSON.stringify(data.contract, null, 2)} as const;\nexport const SCHEMA_FIELDS = ${JSON.stringify(fields, null, 2)} as const;\n`],
    [join(root, 'presentation', 'bases.ts'), `export const BASES = ${JSON.stringify(data.bases, null, 2)} as const;\n`],
    [join(root, 'presentation', 'document.schema.json'), json(data.documentSchema)],
    [join(root, 'presentation', 'fixtures.json'), json(data.fixtures)],
    [join(root, 'presentation', 'validate.js'), code],
    [join(root, 'presentation', 'validate.d.ts'), declaration],
  ];
}
