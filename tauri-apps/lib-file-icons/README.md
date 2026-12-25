# lib-file-icons

File extension icons from vscode-icons (MIT License).

## License

MIT License - https://github.com/vscode-icons/vscode-icons

## Contents

- `svgs/` - 1089 SVG icons (32x32, file tree optimized)
- `extension-map.json` - Extension → icon mapping (~100 common extensions)

## Usage

```typescript
import extensionMap from 'lib-file-icons/extension-map.json';

function getIconName(filename: string, isFolder = false): string {
  if (isFolder) {
    return extensionMap.folders[filename] || 'folder';
  }

  // Check exact filename match first
  if (extensionMap.filenames[filename]) {
    return extensionMap.filenames[filename];
  }

  // Check extension
  const ext = '.' + filename.split('.').pop()?.toLowerCase();
  if (extensionMap.extensions[ext]) {
    return extensionMap.extensions[ext];
  }

  return extensionMap.default; // 'file'
}

// SVG path: `lib-file-icons/svgs/${iconName}.svg`
```

## Mapped Extensions (~100)

### Languages
typescript, javascript, python, rust, go, java, kotlin, swift, ruby,
php, c, cpp, csharp, fsharp, lua, perl, r, scala, haskell, elixir,
erlang, clojure, zig, nim, julia, dart, groovy, objectivec, coffeescript

### Web/Frontend
html, css, scss, sass, less, vue, svelte, angular, react, reactts

### Data/Config
json, yaml, toml, xml, graphql, sql, markdown

### Tools
docker, git, npm, yarn, pnpm, bun, deno, vite, webpack, rollup,
nextjs, nuxtjs, jest, eslint, prettier, tauri, electron, flutter

### Generic
file, folder, folder-open, text, log, image, video, audio, pdf, zip

## All Icons (1089)

Full vscode-icons set available in `svgs/`. Unmapped extensions fallback to `file.svg`.

## Source

vscode-icons: https://github.com/vscode-icons/vscode-icons
