# Presentation contract

Pure versioned viewer preferences over existing lib-theme defaults and runtime
presentation facts. Storage, runtime capabilities and device projection have
separate owners.

`schema::document_schema` and `web_export` own the generated desktop/browser
contract. On the build estate, run the `export-contract` example and retain its
stdout as `presentation_contract.json`; its freshness test guards drift. The
existing design-system `build:themes` / `check:themes` owner consumes that file,
emits standalone ESM validation and portable fixtures, and keeps the original
theme CSS/catalogue outputs stable. Shared consumer API and conformance live in
`packages/design-system/presentation` and `scripts/presentation-conformance.mjs`.

- Decode a `monolex.presentation.v1` document with `Document::decode`.
- Normalize old theme selection with `ThemeSelection::legacy`; bare names keep
  file-first meaning. The surface adapter resolves the selected theme before
  constructing `Base`, including its qualified theme identity.
- Supply all canonical base roles, source runtime badge defaults and stable New
  descriptors. `roles::surface_defaults` reuses lib-theme; native terminal mode
  and deliberate web ground policy provide their own compatible base.
- Call `resolve` with ordered legacy, user and preview layers. Exact-theme
  values apply within each layer. Missing leaf fields inherit; null leaf fields
  or map entries reset to the computed base. Structural containers are objects.
- Keep the immutable `Snapshot` until a complete valid replacement is ready.
  `SnapshotSlot` rejects stale results, retains the committed snapshot on error,
  and restores the latest external commit when a preview is canceled.
- New ordering returns a permutation of source indices. Opaque action keys stay
  with their source; dormant preferences cannot add an offer or capability.

Colors preserve RGB, physical ANSI, terminal-default and alias identity. Auto
ink requires known background RGB to make a measured choice; otherwise it uses
source fallback ink and reports unmeasured contrast. Canonical explicit colors
are retained, including low-contrast pairs, with diagnostics. The output adapter
owns requested-to-device projection and retains its policy identity in Context.

`roles::contract()` exports the single role/default inventory. The fixtures in
tests/fixtures/presentation-v1.json are portable behavioral expectations for
other surface adapters, rather than a second provider or palette table.

The crate is independently locked and versioned 0.0.0. Tests run on the estate
build hosts. This library alone does not install a new settings UI or change an
existing user's files.
