# lib-ui-core

Shared frontend source (TypeScript + CSS) for the Monolex app family
(app-monolex, app-monolex-studio, app-monolex-browser).

Rust lib-* equivalent for the frontend: source-shared, consumed via Vite
`resolve.alias` (`@ui-core`) + tsconfig `paths` (`@ui-core/*`). Each app keeps
a thin re-export shim at the old module path so existing relative imports keep
resolving:

    // app/src/modules/utils/path-utils.ts
    export * from "@ui-core/path-utils";

Verify: `npx tsc --noEmit` per app.
