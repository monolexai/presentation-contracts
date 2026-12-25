# Icon catalogue

`../system/icons.svg` is the single authored geometry source. `catalogue.mjs`
contains only aliases, cropped viewBox variants and compatibility names. The
existing `lucide-*` sprite fragment API remains valid. Add a missing glyph to
the sprite once, then run:

```sh
node packages/design-system/scripts/build-icons.mjs
node packages/design-system/scripts/build-icons.mjs --check
node --test packages/design-system/scripts/icons.test.mjs
node packages/design-system/scripts/icons.browser.mjs
```

The build writes ignored `icons/dist/icons.css` and `icons/dist/icons.svg`, each
including the Lucide/Feather license from `icons/LICENSE`. The browser check
uses the web app's existing Playwright/esbuild installation and Chromium.
These are release assets, not authored source and not a source codemod. Build
them before bundling a consumer or packaging the frame host's design supply.
The CSS is self-contained (embedded SVG URLs); the generated sprite has no
external resources. Neither output records timestamps or machine paths.

Import `ui/icon.css` for CSS masks and class compatibility. Consumers may use
`--ui-icon-<id>` directly in `mask-image`, or retain `.icon-<id>::before` and
`[data-icon="<id>"]::before`; all `--icon-<id>` spellings are compatibility
aliases. Web `--w-*` names are also retained. New SVG sites can use the sprite
with `<svg aria-hidden="true"><use href="icons.svg#lucide-x"/></svg>` instead.
The desktop `svg-icons.css` is only an import shim.

The canonical stroke is 1.75. Existing desktop stroke masks converge from 2
to that shared weight; the old filled refresh, pause, stop and play remain
explicit compatibility geometry. `--icon-play` selects filled play while
`--ui-icon-play` is the outlined web play. `back-ink` and `panel-left-ink`
preserve the web header's cropped ink frames without duplicating paths.

Mask colour follows the element's `currentColor` through its background; size
uses `--ui-icon-size` (16px default), with existing xs/sm/lg/xl class variants.
An embedded SVG is a separate image: outer CSS custom properties cannot change
its stroke width or its path data. The optional `presentation/design-icons.ts`
exports `iconStrokeDeclarations(sprite, stroke)` for a real live stroke axis:
it validates the generated sprite's passive shape grammar, serializes the same
geometry with a bounded 0.5–4 stroke, and returns `--ui-icon-*` image overrides.
Filled marks retain `stroke="none"`. It rejects active XML, foreign namespaces,
handlers, references and unknown attributes. It never fetches, attaches SVG to
the DOM, or applies properties; the host owns verified bytes, application and
frame transport budgets. Test it with `node --experimental-strip-types --test
packages/design-system/scripts/design-icons.test.mjs` (the app's existing jsdom).
To change paths, author the source and rebuild. Root-level aliases resolve at the root;
for a scoped override, override the consumed token on that element too.

The glyph never supplies a control's name. Keep visible labels or `aria-label`
on controls and `aria-hidden="true"` on decorative glyphs. This catalogue does
not rewrite DOM, labels, events, focus, roles or terminal content.

No IDs were deleted: point-menu names are converted dynamically from camelCase
to kebab-case by `pointMenuIconClass`, while viewer registries and frame content
can name glyphs at runtime. A textual zero count is insufficient dead-ID proof.
Frame documents must import the supplied design CSS/sprite themselves; parent
document CSS and a host token snapshot cannot transmit stylesheet selectors
across an iframe boundary. `app-frame-kit` currently supplies theme token
application and feedback controls, not a competing glyph catalogue.
