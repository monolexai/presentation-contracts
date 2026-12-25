# openssl-src 300.5.9+3.5.9 (vendored)

Why it is here: crates.io's `openssl-src` stops at 300.5.5+3.5.5 for the
OpenSSL 3.5 LTS line (and 300.6.1+3.6.3 for 3.6, whose support ends
2026-11-01). OpenSSL 3.5.6 to 3.5.9 fix 45 CVEs that affect 3.5.5, among them
the DTLS and certificate-parsing issues a WebRTC peer can reach.
`datachannel-sys` (libdatachannel, the P2P transport) and `openssl-sys`'s
`vendored` feature both build OpenSSL from this crate, so the workspaces that
build them patch crates.io's `openssl-src` with this directory:

    [patch.crates-io]
    openssl-src = { path = "<this directory>" }

Contents:

- `src/`, `LICENSE-*`, `README.md`: openssl-src-rs 300.5.5+3.5.5 as published
  on crates.io (the build driver does not depend on the patch release), with
  one addition in `src/lib.rs`: `align_configure_outputs`, called right after
  Configure. It gives configdata.pm, Makefile.in, Makefile and
  include/openssl/configuration.h the newest mtime in the build tree.
  OpenSSL's Makefile remakes itself and stops ("Please run the same make
  command again") when configdata.pm looks newer than the Makefile. The WSL2
  build boxes step their clock back under load (journald: "Time jumped
  backwards"), so a fresh target failed `make depend` once and only the next
  cargo run passed. `Cargo.toml` is that release's manifest with the version
  set to 300.5.9+3.5.9 and its own `[workspace]` table removed.
- `openssl/`: the OpenSSL 3.5.9 release tarball
  (https://github.com/openssl/openssl/releases/download/openssl-3.5.9/openssl-3.5.9.tar.gz,
  SHA-256 603f5602e2eef00d77fbd429d34dcd5822bb301757a1bc9cdb24c670f1eb859a,
  signature verified against https://openssl-library.org/source/pubkeys.asc:
  "OpenSSL <openssl@openssl.org>", subkey C46ED3F2CBEFDA1FDAADA44264ED7B1DCCE71CB2),
  reduced by openssl-src's own `exclude` list (tests, fuzz corpora, docs,
  demos), keeping every `build.info` the way the published 300.5.5 crate does.

Updating to the next 3.5.x: take its tarball, verify the checksum and the
signature the same way, replace `openssl/` with the same file selection, and
move the version in `Cargo.toml` and in each workspace lock. Drop this
directory once crates.io publishes an `openssl-src` with a current 3.5.x.
