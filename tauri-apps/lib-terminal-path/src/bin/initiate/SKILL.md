---
name: monotty-path
description: Resolve a filesystem path from wrapped terminal rows. Use when Open File/Folder must join the unused neighbor line, or when proving a Claude Read() wrap against a real file.
allowed-tools: Bash
---

# monotty-path

Use when a terminal path is split across rows and must be reconstructed
before opening.

```bash
printf '%s\n' 'first-row-fragment' '  continuation' | monotty-path --row 0 --check
printf '%s\n' '⏺ Read(/abs/path.md)' | monotty-path --feed --cols 80 --row 0 --check
```

The same function backs the Monolex Open File/Folder command
(`niia_resolve_terminal_path`). Full flags: `initiate.md`.
