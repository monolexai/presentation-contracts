# Windows updater ZIP dependency

Source: crates.io tauri-plugin-updater 2.14.0 archive.
SHA-256: 7259989d4fe11b2bf51f7d671642249b1837c4ae2da1430dc713ae38f98ceeec.

The published stable updater still requires zip 4 on Windows and calls
ZipArchive::extract for installer archives. RUSTSEC-2026-0367, 0368 and 0369
are fixed in zip 9. Change only this dependency requirement in Cargo.toml and
Cargo.toml.orig from 4 to 9. Preserve default-features=false and optional=true.
No updater Rust code, signature verification or installer selection changes.
All original licenses and packaged resources are retained.

zip 9.0.5 still provides ZipArchive::new, extract and result::ZipError used here.
The consuming workspace lock resolves zip 9. The upstream packaged Cargo.lock
is omitted because this is a patched library consumed by that workspace, not an
independent locked product. The archive hash preserves its provenance.
Remove this patch after a stable
upstream updater requires the patched ZIP line.

Validation is source/API and locked graph review only. The build controller
must compile and exercise Windows signed update ZIP extraction, invalid archive
handling and updater regression before release; no local build/test was run.

References:
- https://rustsec.org/advisories/RUSTSEC-2026-0367.html
- https://rustsec.org/advisories/RUSTSEC-2026-0368.html
- https://rustsec.org/advisories/RUSTSEC-2026-0369.html
