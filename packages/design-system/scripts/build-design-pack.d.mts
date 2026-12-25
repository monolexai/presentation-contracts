import type { DesignPack } from '../presentation/design.ts';
export function buildDesignPack(options?: { readonly outDir?: string; readonly check?: boolean }): Promise<{
  readonly manifest: DesignPack;
  readonly bytes: number;
  readonly outDir: string;
}>;
export function checkPackCss(css: string): void;
