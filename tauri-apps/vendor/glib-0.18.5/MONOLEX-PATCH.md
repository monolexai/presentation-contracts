# GLib iterator and StrV soundness backports

Owner: dependency-maintenance / Codex01a168be, 2026-10-24.
Temporary source patch, not an upstream LTS branch or a version downgrade.

The GTK3 parent closure still requires glib0.18. Upgrading only this crate to
the fixed0.20 series would change its type identity and violate parent bounds.
Keep the actual GTK/Tauri implementation and all existing feature selections.

## Provenance and exact change

- Official archive: https://static.crates.io/crates/glib/glib-0.18.5.crate
- SHA256:233daaf6e83ae6a12a52055f568f9d7cf4671dabb78ff9560ab6da230ce00ee5
- Original VCS:42b9caf98e03ded086362d9653ca58fe94dc8658, path glib.
- Upstream fix:https://github.com/gtk-rs/gtk-rs-core/pull/1343
- Fix commit:b5a4071e439bef2b5eea76c3aa25e5ae84839e34;
  merge:05dff0ee696f9bcd8617cd48c4b812d046d440cb (2024-03-30).
- RustSec:https://rustsec.org/advisories/RUSTSEC-2024-0429.html

The complete published archive is retained with LICENSE, COPYRIGHT and VCS
metadata. In src/variant_iter.rs, the g_variant_get_child out-pointer local is
mutable and passed as &mut p. No API, compiler floor, native engine, feature,
backend or production error path is changed. This file is added.

The wider upstream library test suite exposed old test-only UB in
collections/strv.rs: get_unchecked(4) on a four-element slice attempted to check
the native allocation's extra NULL terminator. Backport the exact five assertion
operand changes from upstream107ad15cce3a3292c3d5a3a64b09e0017d28275a
(2024-03-19), using the allocation pointer. All NULL/length/content assertions
remain. Do not disable UB checks or skip the failing test.

Upstream4a7463e84dd8edaa66553e9d933d2d7fc533613b (2026-09-04) fixes
StrV::clear double-free. A separate safe public-API reproducer on unmodified
0.18.5 aborts with libc's double-free diagnostic, exit134. Backport its exact
four-line NULL-terminator repair and upstream clear/drop regression to
collections/strv.rs. The same product types/backends and test assertions remain.
The upstream commit references GHSA-v2q8-hw84-6vx8, but the public GitHub advisory
endpoint returned404 at review time; no independently published advisory range
is inferred. The verified upstream source and actual reproduction are evidence.

The expanded candidate passes all227 upstream library tests (zero ignored),
the three public iterator regressions and the safe clear/drop reproducer on
native Linux/GLib2.80.0/Cargo1.98.1 with test optimization2. The clear/drop case
now exits0 and prints STRV_CLEAR_DROP_OK. Original failing logs remain.
Default Linux Desktop cargo check also passes with its existing platform
configuration and real same-source sidecars (11m48s, exact source1a771a1e).
Native GUI runtime and publication/installation acceptance remain separate.
These targeted repairs are not a proof that all GLib soundness issues are closed.

The package keeps its real upstream0.18.5 version. cargo-audit0.22.2 does not
match this local-path source against the registry advisory, so its GLib warning
disappears from the raw product report. This is a source-matching limitation,
not proof that the finding was closed. Keep RustSec2024-0429 explicitly in this
source-exception record and retain the original registry audit beside the path
audit. No advisory ignore is added. Do not represent the registry release as
fixed or treat the absent warning as independent acceptance of this patch.
Review this exact source exception before release.

## Acceptance and removal

The standalone optimized public-API regression first aborts on the unmodified
registry crate (SIGABRT/null-pointer precondition). The same three tests pass
with exactly these two source changes on Linux/GLib2.80.0/Cargo1.98.1. The
regression checks UTF8/empty strings, forward/reverse/nth/last and bounds/type
handling. Raw evidence is retained outside the checkout under
artifacts/dependency-remediation-20261024/tests/glib-linux-*.

Native GUI runtime acceptance remains required. The iterator/StrV tests and
actual product compilation do not prove whole-GTK soundness.
The source patch has no independent permission to publish or restart apps.

Review on each GTK/Tauri update and weekly advisory review. Remove the local
patch once the actual GTK/webview parents select an upstream-fixed compatible
GLib series and product compilation plus native runtime acceptance pass.
Rollback is a reviewed commit reverting this patch and its owner lock; the
unmodified0.18.5 iterator defect would return, so do not roll back silently.
