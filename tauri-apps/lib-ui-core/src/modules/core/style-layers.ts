export const STYLE_LAYER_ORDER = "monolex-factory-fallback, tokens, reset, base, components, pack, surface";
export type AuthoredStyleLayer = "tokens" | "reset" | "base" | "components" | "pack" | "surface";

export function styleLayer(layer: AuthoredStyleLayer, css: string): string {
    return `@layer ${STYLE_LAYER_ORDER};\n@layer ${layer} {\n${css}\n}`;
}
