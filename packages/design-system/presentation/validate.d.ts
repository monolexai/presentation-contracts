import type { PresentationDocument, SchemaIssue } from './model.ts';
declare const validate: { (value: unknown): value is PresentationDocument; errors: readonly SchemaIssue[] | null };
export default validate;
