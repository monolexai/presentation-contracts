# vte 0.15.0: read-only parser state for an exact seed cut

Upstream: vte 0.15.0, MIT OR Apache-2.0 (LICENSE-MIT and LICENSE-APACHE retained).
Registry archive: https://static.crates.io/crates/vte/vte-0.15.0.crate
Archive SHA-256: a5924018406ce0063cd67f8e008104968b74b563ee1b85dde3ed1f7cb87d3dbd
That is the `checksum` this package had in `tauri-apps/Cargo.lock` before the
patch; `[patch.crates-io]` drops it. The tree is the archive as extracted,
plus the two insertions below and this file. Git leaves out one file: the
archive's own `.gitignore` excludes its `Cargo.lock`, which Cargo does not
read for a dependency.

## What differs

- `src/lib.rs`: one insertion before `impl Parser { pub fn new`, an
  `impl<const OSC_RAW_BUF_SIZE: usize> Parser<OSC_RAW_BUF_SIZE>` block with
  `is_ground()`. It returns true for the ground state with no partial UTF-8
  bytes.
- `src/ansi.rs`: one insertion after `Processor::sync_bytes_count`, with
  `Processor::is_ground()` and `Processor::preceding_char()`. `is_ground()`
  means no synchronized update is open, the sync buffer is empty and the
  parser is at ground. `preceding_char()` is the character REP repeats.

Those insertions delete or rewrite no line. All three take `&self`.

- `src/lib.rs`, `advance_partial_utf8`: one line rewritten, with a
  `// MONOLEX:` comment. When the buffered bytes hold the first character
  and more valid bytes after it, the parser printed only that character but
  returned `valid_bytes - old_bytes`, so it consumed the rest unprinted: `é`
  split across reads, then `A`, then `€` split, printed `é€`. It now returns
  `c.len_utf8() - old_bytes`, as the branch for a fully valid buffer does, and
  the bytes after the character are parsed again (research atomic-stream
  W21; test `lib-atomic-renderer` `vte_prints_a_byte_between_two_split_characters_in_both_engines_alike`).

- `src/ansi.rs`, 2026-12-06: four `Handler` methods with empty default
  bodies after `set_mouse_cursor_icon` (`prompt_start`,
  `desktop_notification`, `program_status`, `program_resume`), a local
  `joined` helper in `osc_dispatch`, and five arms before its
  `_ => unhandled(params)`:
  - `133` whose first parameter starts with `A` calls `prompt_start`;
  - `9` whose first parameter is not a ConEmu command number (1 to 12) calls
    `desktop_notification(None, text)`;
  - `777;notify;title;body` calls `desktop_notification(Some(title), body)`;
  - `7501` and `7577` hand the rest of the sequence to `program_status` and
    `program_resume`.
  The parameters after the number are joined with `;` again. No other arm
  changes, and a handler without the new methods ignores these sequences as
  before, so every follower that patches this vte prints the same.

- `src/ansi.rs`, 2026-12-27: the buffer of a synchronized update begins empty
  and is given back when the update ends (`SyncState::default`,
  `stop_sync_internal`). It was asked for with 2 MB at once and kept for every
  terminal: 38 terminals of the Desktop asked for 76 MB and held 11 of them.
  The limit of 2 MB at which an update ends by itself is as it was.

## Why

Headless's pane stream (research events-and-push S29, atomic-stream W20)
cuts a seed of an engine only where the engine holds no input outside its
grid. vte keeps its parser state private. A mirror of its transitions kept
outside the crate cannot follow the processor's synchronized-update
batching. That batching re-splits the parser's calls, and vte's
`advance_partial_utf8` is split-dependent. In review round 1 the mirror
reported ground while the real parser was inside an OSC. These getters read
the real state.

Only lib-atomic-renderer's `exact-cut` feature calls the getters, and only
lib-headless-session enables that feature.

The `advance_partial_utf8` fix changes what is printed, so every engine that
follows Headless takes it in the same window: Headless, VI02, OSOX and OX
patch crates.io's `vte` to this copy. Otherwise a follower and Headless would
part on such input.

Wired up in the root `Cargo.toml`: `tauri-apps/vendor/vte-0.15.0` is in the
workspace `exclude` list, and `vte = { path = "tauri-apps/vendor/vte-0.15.0" }`
is under `[patch.crates-io]`, next to alacritty_terminal.
