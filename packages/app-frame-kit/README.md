# @monolex/app-frame-kit

Host API 1.2 adds registered package dialogs. Declare a `dialog` contribution
with `id`, `label`, bundle-relative HTML `entry` and `size` (sm/md/lg), and require
the appropriate `ui.openDialog`, `ui.closeDialog`, `ui.setDialogDirty`,
`ui.dialogKey`, `context` and `lifecycle.focus` verbs with `minMinor: 2`.

```ts
// An existing package frame:
const outcome = await kit.ui.openDialog({
  contribution: "harness-settings",
  input: { harness: "claude" },
});

// The registered dialog frame, after its engine saved the user's settings:
await kit.ui.setDialogDirty(false);
kit.ui.closeDialog({ saved: true });
```

The opener receives `{reason,result}`. Close is terminal for the child page;
await the opener's result instead of awaiting a closing page. Form edits call
`kit.ui.setDialogDirty(true,label)`. The host owns dismissal confirmation,
keyboard/focus and teardown; the kit forwards bare Escape and Tab-edge focus.
Dialog frames never forward global host chords. Use explicit type=button click
handlers: the sandbox intentionally permits scripts without native form submission.
The manager must advertise `openclis.ui-dialogs.v1`; CLI operation remains separate
when an older app/manager cannot mount the UI.

The package-side client of the Monolex app host: what a UI package's web bundle (an OpenCLIs
package's `ui/web/**`) uses to talk to the app from its sandboxed frame.
See the [frame protocol](../../tauri-apps/lib-ui-package/PROTOCOL-V2.md).

This package is standalone. The app does not import it; a package bundle does, at build time.

## Use

```ts
import { createFrameKit } from "@monolex/app-frame-kit";

const kit = await createFrameKit({
  prefsKeys: ["layout"],                 // loaded before the kit resolves
  beforeReload: () => saveDraft(),       // up to 2 s before a Restart, update or uninstall
});

const status = await kit.engine.result("git_status", { repoPath: kit.context.project?.path ?? "" });
const stop = await kit.engine.on("rebuild.progress", (notify) => draw(notify.payload));
kit.onContext((context) => render(context));             // project, document, subtab, input…
await kit.tabs.open({ contribution: "blame", input: { path }, title: `Blame ${name}`, reuse: "family" });
await kit.tabs.setDirty(true, "commit message draft");
kit.prefs?.setItem("layout", "wide");                     // localStorage-shaped, host-backed
```

## What it does

| Part | Module | Behaviour |
|---|---|---|
| Handshake | `client.ts` `connect` | posts `{type:"ready"}` to the parent (again every 500 ms), takes the first `port` message from the parent window with one transferred MessagePort; 15 s timeout |
| Verb client | `client.ts` `HostClient`, `index.ts` | frame-local ids from 1; `granted(verb)`; undeclared verbs are refused locally (`not_granted`); host refusals throw `HostError` with the bridge code |
| Engine | `engine.ts` | `call` resolves the whole `EngineReply` (`ok`, `partial`, `error`, `timeout`, `unknown`); `result` resolves `ok`/`partial` and throws otherwise; an `AbortSignal` sends `engine.cancel`; `on(topic)` follows `engine.notify` bytes; `onStream` follows `engine.stream` payloads, the binary stream records of the sink the host assigned this frame (the agent browser's `SURF` frames) |
| Theme | `theme.ts` | puts the host's resolved token values on the frame root, sets `data-theme`, `color-scheme` and the UI/MD font variables; package CSS uses the house token names unchanged |
| Prefs | `prefs.ts` | `getItem/setItem/removeItem/clear/key/length` over `prefs.get`/`prefs.set`; keys that are not local ids are stored as `b.<base64url>`; `flush()` waits for writes |
| Shortcuts | `keys.ts` | a keydown that is one of the host's chords (`context.chords`: tab navigation, Spotlight, new and close tab) goes to `keys.forward` and no further; nothing else is forwarded |
| Terminal, slot (host API 1.1) | `index.ts` | `kit.terminal.open({title, command})` asks the host for a new terminal tab running one argv (the host shows the line and asks); `kit.slot.select(subtab)` selects one of the frame's own slot's declared subtabs; declare them with `hostApi.minMinor: 1` |
| Lifecycle | `lifecycle.ts` | `lifecycle.beforeReload` runs your save, flushes prefs, answers `{ready:true}`; `lifecycle.focus` focuses the first stop; Tab past the last stop (Shift+Tab before the first) hands the keyboard back |

## Rules a package keeps

- Declare every verb you call in the descriptor's `hostApi` (`requires` or `optional`); the
  host refuses the rest.
- No `localStorage`, no network: the frame's origin is opaque and its CSP has
  `connect-src 'none'`. Data comes from your engine through `kit.engine`.
- Icons are Lucide names in the descriptor; the host draws tab and slot icons.
- Run the house grammar ratchet on your CSS (`openclis ui check <dir>`, §4.14).

## Tests

```sh
npm install
npm test          # vitest; test/keys-theme.test.ts runs under jsdom
npm run typecheck
```

Not run in the change that added this package (user build ban); queued for the build controller.
