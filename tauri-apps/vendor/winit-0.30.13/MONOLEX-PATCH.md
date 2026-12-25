# macOS input method: hand the IME the original NSEvent

Upstream: winit 0.30.13, Apache-2.0 (LICENSE retained).
Registry archive: https://static.crates.io/crates/winit/winit-0.30.13.crate
Archive SHA-256: a6755fa58a9f8350bd1e472d4c3fcc25f824ec358933bba33306d0b63df5978d

Only src/platform_impl/macos/view.rs is modified, in one place:
`replace_event` returned `event.copy()` when option-as-alt did not apply;
it now returns `event.retain()`, the same NSEvent object AppKit delivered.

Why. `keyDown:` runs the event through `interpretKeyEvents:` so the input
method can compose. With the Korean input method (2-Set) the very first
keystroke after the view gains focus never reached `setMarkedText:` when the
event was a copy: the jamo arrived as a plain `KeyboardInput` with text, and
only the second keystroke opened a composition, so "마" came out as "ㅁㅏ".
TextEdit composes the same synthesized keystrokes correctly. Ghostty's AppKit
view carries the same finding ("we MUST reuse the old event if they're equal
because this keeps things like Korean input working"). With the original
object handed over, the first keystroke opens the composition:

    Ime::Enabled, Preedit("ㅁ"), Preedit("마"), Preedit("마 "), Commit("마 ")

Verified 2026-09-18 on macOS 27.0 with app-monoscene (winit 0.30 event loop),
both from a `cargo run` process and from a Finder-style `.app` launch, with
synthesized key codes and with human keystrokes. Nothing else changes: the
option-as-alt rewrite path still builds its replacement event.

Research row: app-monoscene dossier FINDINGS F16.
