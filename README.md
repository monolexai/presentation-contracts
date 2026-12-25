# Shared presentation libraries

These libraries handle terminal input, rendering, keyboard bindings, themes
and presentation settings for [OSOX](https://github.com/monolexai/OSOX).
To run a complete application, start with [OX](https://github.com/monolexai/OXv0)
or [OXnet](https://github.com/monolexai/OXnet).

## Build

Use stable Rust and a native toolchain. To build just the terminal input
and output library, run

```sh
cargo build --locked -p lib-terminal-io
```

Building the complete workspace on Linux also requires GTK development files.

## Find a component

| Area | Entry point |
| --- | --- |
| Terminal input, events and output | [lib-terminal-io](tauri-apps/lib-terminal-io) |
| Key bindings | [lib-keybinding](tauri-apps/lib-keybinding) |
| Screen cells and ANSI output | [lib-tui-render](tauri-apps/lib-tui-render) |
| Theme selection | [lib-theme](tauri-apps/lib-theme) |
| Viewer preferences | [lib-presentation](tauri-apps/lib-presentation) |
| Frame bridge | [App frame kit](packages/app-frame-kit) |
| UI packages | [Protocol](tauri-apps/lib-ui-package/PROTOCOL.md) and [v2](tauri-apps/lib-ui-package/PROTOCOL-V2.md) |

The [design system](packages/design-system) supplies shared styles and icons.
The [layout packs](rust-src) describe cards, composers and workspace views.
Hosts handle input, selection and actions. Each pack has a manifest and a
data directory. Installing a pack leaves the current selection unchanged.

[Apache-2.0](LICENSE) · [Third-party licenses](LICENSES.md)
