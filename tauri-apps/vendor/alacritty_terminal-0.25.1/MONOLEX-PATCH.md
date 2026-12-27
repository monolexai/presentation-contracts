# wasm32: the grid/term core without the PTY modules

Upstream: alacritty_terminal 0.25.1, Apache-2.0 (LICENSE-APACHE retained).
Registry archive: https://static.crates.io/crates/alacritty_terminal/alacritty_terminal-0.25.1.crate
Archive SHA-256: 46319972e74179d707445f64aaa2893bbf6a111de3a9af29b7eb382f8b39e282

(The same SHA-256 was the `checksum` line for this package in
`tauri-apps/Cargo.lock` before the patch; `[patch.crates-io]` drops it.)

Exactly nine files differ from the crates.io source, and one is added:
- `src/lib.rs` and `Cargo.toml`, for the wasm32 build (below);
- `src/grid/mod.rs`, for the rotation counter and one read-only getter
  (below);
- `src/term/mod.rs`, `src/grid/row.rs` and `src/grid/storage.rs`, for
  read-only getters (below);
- `src/term/mod.rs`, `src/term/cell.rs` and `src/event.rs`, for prompt marks
  and terminal signals (below);
- `src/grid/console.rs` (added), `src/grid/resize.rs`, `src/grid/mod.rs`,
  `src/grid/storage.rs`, `src/term/mod.rs` and `src/term/cell.rs`, for the
  size of a terminal on Windows (below);
- the same six and `src/grid/row.rs`, for short rows (below);
- `src/grid/resize.rs` and `src/term/mod.rs`, for a screen that ends above its
  last line (below).

Everything else is byte for byte upstream: the rest of `src/term/**` and
`src/grid/**`, `src/index.rs`, `src/sync.rs`, `src/selection.rs`,
`src/vi_mode.rs`, and the whole `tests/ref` corpus.

## Prompt marks and terminal signals, 2026-12-06

- `src/term/cell.rs`: `Flags::PROMPT`, bit 15, which upstream leaves unused.
  It is also in `Cell::is_empty`'s list, so a marked cell is never taken for
  a blank one.
- `src/event.rs`: `Event::PromptStart`, `Notification`, `ProgramStatus` and
  `ProgramResume`, with their `Debug` arms.
- `src/term/mod.rs`: a `prompt_pending` field, cleared by `reset_state`. The
  vte methods `prompt_start`, `desktop_notification`, `program_status` and
  `program_resume` send those events, and `prompt_start` also sets the field.
  `Term::input` then sets `Flags::PROMPT` on the cell the next character went
  to.

The flag never changes how a cell looks. lib-atomic-renderer turns it into
`SourceLine::prompt`, and Headless finds a pane's prompts in its history by
it. A follower engine that does not set it shows the same screen.

lib-atomic-renderer reads the flag and the four events only under its
`terminal-signals` feature, which lib-headless-session turns on. Desktop,
VI02, OSOX and OX patch in this same copy and leave the feature off.

## The size of a terminal on Windows, 2026-12-25

On Windows the console holds the screen of a terminal too. When the size
changes it lays its own rows out again and then draws the whole screen, and
its rule differs from upstream's:

- The rows of the screen stay at the top. What a taller screen gains are
  empty rows at the bottom; no row comes back from history. Upstream pulls
  history rows down, the console draws over them, and they are gone.
- Rows go to history only when the text down to the last written row, or the
  cursor, no longer fits.
- The first row of the screen is never joined to the last row of history.
- While the second screen is shown (vim, less) the first one is laid out once,
  when the program leaves it.

`src/grid/console.rs` lays the rows out by that rule. `Grid::resize` takes it
under `cfg(windows)` for the grid that reflows; the second screen keeps the
upstream rule, which is the console's too. `Grid::kept` counts the rows a
hidden first screen has above it, and is zero once it is shown again.
`GridCell::is_blank` is a space of any colour, which is what the console trims.
`Storage::replace_all` puts the rows back together with the new height.

The rule was held against the console itself (Windows 10.0.26300): 500 random
texts with random changes of size, 1,711 of 1,731 screens the same to the
character and the cursor. The rest are texts below the cursor longer than the
screen, and wide letters written over wide letters at the edge. Records of
PowerShell, cmd and Git Bash with eight changes of size keep 90 of 90 lines;
upstream's rule kept 40.

A program of another system is not concerned: the engine runs on the computer
whose terminal it draws.

## src/lib.rs — three `#[cfg(not(target_arch = "wasm32"))]` lines

    pub mod event;
   +#[cfg(not(target_arch = "wasm32"))]
    pub mod event_loop;
    pub mod grid;
    pub mod index;
    pub mod selection;
    pub mod sync;
    pub mod term;
   +#[cfg(not(target_arch = "wasm32"))]
    pub mod thread;
   +#[cfg(not(target_arch = "wasm32"))]
    pub mod tty;
    pub mod vi_mode;

Three inserted attribute lines (before `pub mod event_loop`, `pub mod thread`,
`pub mod tty`). No line is deleted or rewritten. `pub use crate::grid::Grid;`,
`pub use crate::term::Term;` and `pub use vte;` are untouched — none of them
names a gated module.

## Cargo.toml — `home` and `polling` become non-wasm32 dependencies

`[dependencies.home]` (was lines 56-57) and `[dependencies.polling]` (was lines
68-69) are removed from the unconditional table and re-added, same versions,
after `[dev-dependencies.serde_json]` as

    [target."cfg(not(target_arch = \"wasm32\"))".dependencies.home]
    version = "0.5.5"

    [target."cfg(not(target_arch = \"wasm32\"))".dependencies.polling]
    version = "3.8.0"

with a three-line `# MONOLEX:` comment above them. No other dependency moves:
`base64`, `bitflags`, `libc`, `log`, `parking_lot`, `regex-automata`, `serde`,
`unicode-width`, `vte` and the `cfg(unix)` / `cfg(windows)` tables are as
published. `libc` stays unconditional because it compiles for wasm32.

## Why

`cargo check -p alacritty_terminal --target wasm32-unknown-unknown` on the
unpatched crate fails in two dependencies, not in alacritty's own code:

- `polling` — `compile_error!("polling does not support this target OS")`
- `home` — no `home_dir_inner` for this target

Both are reached only from the PTY-owning modules, which is why gating the
modules is enough:

| crate     | only used by                                                      |
|-----------|-------------------------------------------------------------------|
| `polling` | `src/tty/mod.rs`, `src/tty/unix.rs`, `src/tty/windows/*`, `src/event_loop.rs` |
| `home`    | `src/tty/mod.rs`                                                  |
| `libc`    | `src/tty/unix.rs`, `src/event_loop.rs` (compiles for wasm32 anyway) |

Nothing outside `tty/`, `event_loop.rs` and `thread.rs` refers to those three
modules — `grep -rn "crate::tty\|crate::event_loop\|crate::thread" src` only
matches inside them — so on wasm32 the crate loses the PTY surface and keeps the
parser, the grid, `Term`, search, selection and vi mode, which is the whole of
what `lib-atomic-renderer` uses.

No workspace crate imports `alacritty_terminal::tty`, `::event_loop` or
`::thread`, so on native targets the gate is unobservable: the modules still
compile and are still public.

## `Instant` is not needed by `term` or `grid`

`std::time::Instant` appears in exactly two places in this crate, both gated
off on wasm32 by the change above:

- `src/event_loop.rs:12` (`use std::time::Instant;`) and `:231`
- `src/tty/windows/child.rs:138` imports `Duration`, not `Instant`

`Term` therefore needs no clock on wasm32. There is no `Timeout` trait in this
crate at all (`grep -rn Timeout src` is empty in 0.25.1) — the synchronized
update timeout is `vte::ansi::Timeout` in the vte 0.15 dependency, and the
*caller* supplies the implementation: `lib-atomic-renderer` passes its own
`ObservedSyncTimeout` (`lib-atomic-renderer/src/atomic_state/sync_observer.rs`)
rather than vte's default `StdSyncHandler`, so the only `Instant::now()` on the
sync path is the caller's own.

`std::thread` likewise appears only in `src/thread.rs`,
`src/event_loop.rs` and `src/tty/windows/blocking.rs`. `std::fs`,
`std::process` and `std::env` appear only under `src/tty/` and in
`src/event_loop.rs`.

## src/grid/mod.rs — `Grid::scrolled_into_history_total`, one `u64` field

Three insertions, no deletion and no rewritten line. Upstream line numbers are
the ones the patched file now carries.

    :138-150  the field, after `max_scroll_limit`

        /// Maximum number of lines in history.
        max_scroll_limit: usize,
       +
       +    /// MONOLEX: rows this grid has scrolled off the top of the active
       +    /// area toward history, ever.  ...
       +    #[cfg_attr(feature = "serde", serde(default))]
       +    scrolled_into_history_total: u64,
        }

    :163      the initializer, in `Grid::new`'s struct literal

            columns,
       +        scrolled_into_history_total: 0,
        }

    :287-293  the increment, inside `scroll_up`'s `if region.start == 0` branch,
              immediately before `self.increase_scroll_limit(positions)`

        if region.start == 0 {
       +        self.scrolled_into_history_total =
       +            self.scrolled_into_history_total.saturating_add(positions as u64);
       +
            // Create scrollback for the new lines.
            self.increase_scroll_limit(positions);

    :456-467  the accessor, in the unbounded `impl<T> Grid<T>` block, after
              `display_offset()` (which ends at :456)

       +    #[inline]
       +    pub fn scrolled_into_history_total(&self) -> u64 {
       +        self.scrolled_into_history_total
       +    }

### Why

`lib-atomic-renderer` captures an immutable snapshot of the whole buffer on
every commit. A history row is immutable once it leaves the viewport, so the
previous snapshot's `Arc` for that row can be reused — but only if the engine
knows how far the ring rotated, because at the scrollback cap every surviving
row slides toward index zero. It used to discover that by comparing every cell
of every history row against the live grid until an offset explained them all:
O(history x columns) per commit, ~33 ms at 200x60 with 10,000 lines of history.

The grid already knows. `scroll_up` is the only function that moves a row
toward history, and it moves exactly `positions` of them on the branch that
rotates the whole buffer. Counting them turns the rotation into arithmetic:

    rotated_since(previous) = pushed_since(previous) - history_size_growth

which is 0 below the cap and the whole push at the cap.

### What deliberately does NOT advance it

`update_history` (the user's scrollback setting), `clear_history`, `reset`,
`truncate`, `initialize_all` and `scroll_down`. Those change `history_size`
without a row travelling toward history: rows are dropped by truncation, not
evicted by the ring, and every one of those paths is already a canonical
barrier downstream (`full_fallback` in `capture_snapshot`, `Cleared` /
`Replaced` / `Reflowed` history damage), so a shift would be ignored anyway.

Two consequences worth naming:

- `grid/resize.rs`'s `shrink_lines` and `Grid::clear_viewport` reach
  `scroll_up` with a region starting at line 0, so they do advance the counter.
  That is correct — rows really do travel into history there — and both are
  geometry or barrier events that the caller treats as a full rebuild anyway.
- The alternate screen is a `Grid` with `max_scroll_limit == 0`. `scroll_up`
  still counts the rows it immediately throws away, so the counter climbs while
  `history_size()` stays 0. The caller guards on `history_size > 0` before
  reading a rotation out of it.

`Grid` derives `Serialize`/`Deserialize` under the `serde` feature, which the
`tests/ref` corpus uses to load recorded grids; `#[serde(default)]` keeps every
recorded file loadable without a re-record.

## src/term/mod.rs — read-only getters, 2026-11-06

One insertion after `Term::colors`, no deletion and no rewritten line. It adds
nine `pub fn`s, each returning a private field as it is:
- `inactive_grid`
- `active_charset`
- `is_tab_stop`
- `scroll_region`
- `title`
- `title_stack`
- `keyboard_mode_stack`
- `inactive_keyboard_mode_stack`
- `program_cursor_style`

None takes `&mut self`.

Headless's pane stream (research events-and-push S29, atomic-stream W20) writes
an engine's whole state back out as VT sequences. Without these, the screen
behind the alternate screen, the tab stops, the scroll region, the charset
slot, the title stack and the kitty stacks cannot be read.

`src/grid/row.rs` gets one more, `Row::occupied`, returning `occ` (one
insertion after `Row::len`).

`occ` is meant to be an optimization only. Its doc says all cells after it
are equal. Upstream 0.25.1 broke that: `Row::grow` appended default cells
after cells a coloured reset left, and a later reset whose template matched
the new last cell cleared only the cells before `occ`, so the old colour
stayed. `Row::grow` is now fixed here (below), so the getter only reads where
the writes since the last reset end.

`src/grid/storage.rs` gets `Storage::cached` (one insertion after
`Storage::len`), and `src/grid/mod.rs` gets `Grid::cached_rows` (one
insertion after `scrolled_into_history_total`), which returns it. They read
the rows the storage keeps past its active ones: a screen made shorter or
history cleared leaves them there, and a later grow takes them back as they
are, nearest first. A reset then clears such a row only up to its `occ`, so
the same hidden extent can come back from there. A follower keeps no such
rows. With `Row::grow` fixed, such a row's cells past its `occ` hold the
template its last reset left, so the reset on its return clears it as a new
row would be.

None of these getters takes `&mut self`. Only `lib-headless-session` calls
them. VI02, OSOX and OX patch in this same copy and do not call them; their
behaviour is the same with or without them.

## Short rows, 2026-12-27

With `Config::short_rows` a terminal keeps the rows that are not written
without their repeated end: a row stores its cells up to the first one of the
equal cells at its right edge, and `omitted` says how many more of them follow.
A row of 80 letters in a terminal of 191 columns takes 1.9 KB instead of 4.5, a
blank one 32 bytes. A row goes short when it enters history, and every row of
the screen when a seed was read, when the size changed and when its screen is
put aside for the other one. Without the setting nothing changes, and a program
that reads rows as slices (`row[..]`) must leave it off: a slice of a short row
holds the stored cells only. `Row::cells`, an index by column and `Row::len`
give the whole row, `Row::stored` says that it is the short form.

- `src/grid/row.rs`: the field `omitted`; `stored`, `cells`, `fill`, `shorten`,
  `take_dense`, `blank`. An index past the stored cells answers with the last
  one. A change through an index fills the row first. `reset` makes a short row
  whole again. A row that ends with half of a wide letter stays whole.
- `src/grid/mod.rs`: `short_rows`; `scroll_up` gives the wide buffer of a row
  that goes to history to the new row at the bottom, so a scrolled line makes
  one small block and frees one; `settle_rows` shortens every row, `settle_row`
  one of history after a mirrored write. `GridCell` asks for `Clone`.
- `src/term/mod.rs`: `Config::short_rows`, `settle_rows`; `swap_screens` settles
  the screen that is put aside; `input_ascii` fills its row before it reads a
  piece of it.
- `src/grid/storage.rs`: `with_rows` and `initialize` make blank short rows for
  such a terminal; `swap` is the one of the slice, a row is five words now;
  `MAX_CACHE_SIZE` is 100 instead of 1,000 rows for every terminal, 0.5 MB of
  unused rows at most instead of 4.6.
- `src/grid/resize.rs`, `src/grid/console.rs`: a row is made whole when it is
  laid out anew and short when the next one is put down after it.
- `src/term/cell.rs`: `line_length` reads the whole row.

Held against the same terminal without it (`lab/rows/shortcheck.rs` of the
memory work): 230,880 comparisons of every cell, of the pictures made from them
and of a mirrored terminal, with random output, sizes, seeds, screens and
scroll regions, none different. 200,000 lines take 0.16 instead of 0.17 s plain,
0.28 instead of 0.25 s coloured; a change of width with 10,000 lines 13 to 18 ms
instead of 3; the picture of the whole history that follows it 35 to 60 ms
instead of 55 to 80.

## A screen that ends above its last line, 2026-12-27

`src/grid/resize.rs`: a taller screen takes rows back from history only when it
is full, that is when its last line has content or holds the cursor. When it
ends above, the new lines are added below it and nothing moves. Upstream always
takes rows back. A screen cleared with Ctrl+L then got its cleared lines back,
more of them with every change of height, and in Monolex the prompt box beneath
a terminal makes such a change whenever it grows and shrinks. Ghostty and
xterm.js take rows back only for a cursor on the last line, kitty and the
Windows console never do.

`src/term/mod.rs`: how far the rows moved is read from the cursor on every
system, as it was on Windows.

200,000 random terminals made taller: 103,699 ended above their last line and
kept every row and the cursor, 96,301 came out as upstream's.

## src/grid/row.rs — `Row::grow` counts the old cells as written, 2026-11-06

One inserted line, with a `// MONOLEX:` comment, before `resize_with` in
`Row::grow`:

    self.occ = self.inner.len();

The cells past `occ` hold the last reset's template, and `grow` appends
default cells. When those differ (a clear with a coloured pen, then a widen),
a reset whose template matches the new last cell cleared only up to `occ` and
left the old colour. Counting the old cells as written makes that reset clear
them too. The cost is one reset of the old cells after a widen.

Headless, VI02, OSOX and OX patch in this same copy, so Headless's engine and
every follower reset alike (research atomic-stream W22). Test:
`lib-headless-session` `a_row_cleared_in_colour_then_widened_clears_in_both_engines`.

## Verified 2026-09-18, rustc 1.92.0

    cargo check -p alacritty_terminal --target wasm32-unknown-unknown
        Checking alacritty_terminal v0.25.1 (vendor/alacritty_terminal-0.25.1)
        Finished `dev` profile [unoptimized + debuginfo] target(s) in 11.69s

Native unchanged: `cargo test -p lib-atomic-renderer` 167 passed / 0 failed /
6 ignored, `cargo check -p lib-grid-painter` and `cargo check -p monoscene`
both Finished.

Re-verified 2026-09-18 after the `src/grid/mod.rs` counter was added:
`cargo test -p lib-atomic-renderer` 171 passed / 0 failed / 7 ignored,
`cargo test -p lib-session-actor` 75 passed / 0 failed,
`wasm-pack test --node --release lib-atomic-renderer` 2 passed / 0 failed.
The upstream `tests/ref` corpus was not re-run (this workspace builds only
`lib-atomic-renderer` and `lib-session-actor`); `#[serde(default)]` is what
keeps those recorded grids loadable across the added field.

Wired up in the root `Cargo.toml`: `tauri-apps/vendor/alacritty_terminal-0.25.1`
is in the workspace `exclude` list, and `alacritty_terminal = { path =
"tauri-apps/vendor/alacritty_terminal-0.25.1" }` is under `[patch.crates-io]`
next to the `winit` line.

Research row: the painter/scene-render wasm32 probe (scene-render-20260917).

## Maintenance review 2026-10-24

Owner: Monolex terminal/renderer dependency maintenance. Review weekly and when
the upstream terminal or coordinated OSOX/VI02/OX pins change. This is a source
exception, not an upstream LTS designation.

The current upstream registry release reviewed is 0.26.0 (archive SHA256
bda177466b9524d59f1b12f0dd30b68696788e9992a7e959021c4a0ed96fcf59):
https://static.crates.io/crates/alacritty_terminal/alacritty_terminal-0.26.0.crate.
Its changelog changes ChildEvent::Exited/Event::ChildExit from i32 to
std::process::ExitStatus, adds Windows tty::Options::escape_args and changes
macOS login handling. Its grid/mod.rs and lib.rs remain identical to the
unpatched 0.25.1 versions: upstream still supplies neither this rotation counter
nor the wasm32 module/dependency boundary. Advancing only the version would
lose both local contracts. Native PTY modules must remain available on native
targets; do not remove them to make a migration compile.

Retain 0.25.1 while the coordinated terminal owner ports these minimal patches
to 0.26 and validates the changed public native exit/options contracts in every
selected consumer. This review does not establish an inherent0.26
incompatibility, and pending cross-platform acceptance is still pending.
The crates.io archive 0.25.1 provenance above and Apache license remain exact.

Retire the local source only when upstream provides the wasm32 grid-only
boundary and an equivalent rotation witness (or the consumer no longer needs
one), with native PTY/renderer tests, upstream reference grids, serde loading,
history-cap/alternate-screen/reset/reflow fixtures and real Wasm acceptance.
A rebase keeps the exception until those features are upstream; a newer
version number alone never closes it. Preserve coordinated Git source identity
for OSOX/VI02/OX consumers of this crate.
