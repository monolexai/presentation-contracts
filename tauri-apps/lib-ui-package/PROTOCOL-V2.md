# UI package v2 Rust and wire binding

The `lib_ui_package::v2` module defines descriptors, the engine protocol,
the frame bridge and entitlement handling.

v2 is additive. Every v1 type, constant and behaviour in `PROTOCOL.md` is
unchanged, and nothing from v2 is re-exported at the crate root (v1 already
exports `HostMessage`, `Shutdown` and `ResourceKind` there). Import paths:

| Module | Layer | Contents |
|---|---|---|
| `lib_ui_package::v2::descriptor` | L1 | `UiPackageV2` and its parts, path/icon/env grammars |
| `lib_ui_package::v2::engine` | L2 | `monolex.app-engine` major 1 messages, limits, line codec |
| `lib_ui_package::v2::host_api` | L3 | `HostVerb` catalog, `HostOffer`, `admit`, frame bridge messages, `EngineReply` |
| `lib_ui_package::v2::compat` | L1/L3 | UI rollback candidate filter |
| `lib_ui_package::v2::conformance` | L2 | ordered `serve-app-v1` checks, pure evaluators, report |
| `lib_ui_package::v2::supply` | L1 | manager supply v2: `UiFacetV2`, `bundle_digest`/`summarize`, `SelectionV2`, `CatalogV2`, `CandidatesV2`, `ResourceObservationV2`, `Binding`, `ManagerError` |

The crate stays pure: no process, OS or UI IO. The only IO is the conformance
runner binary, built only with the non-default `conformance` feature. All JSON
structs reject unknown fields and use camelCase; error strings are stable and
parse errors append Serde diagnostics, as in v1.

## Versioning and admission (§4.3)

| Side | Declares |
|---|---|
| descriptor | `engineProtocol {major, minMinor}`, `hostApi {major, minMinor, requires[], optional[]}` |
| host | `HostOffer {major, minor, verbs[]}` in the port handoff; `{major, minor}` in `hello.hostApi` |
| engine | `ready.protocol {major, minor}` and `ready.methods[]` |

`admit(&UiPackageV2, &HostOffer) -> Result<Admission, Refusal>` checks, in order:

1. `HostOffer::validate` and `UiPackageV2::validate` (else `Refusal::Invalid(error)`).
2. `hostApi` against the offer, then `engineProtocol` against this SDK
   (`ENGINE_PROTOCOL_MAJOR` 1, `ENGINE_PROTOCOL_MINOR` 0):
   - package major above the host's, or `minMinor` above the host's minor:
     `NeedsHost {major, minor}` / `NeedsEngineProtocol {major, minor}` (the
     visible state "needs Monolex ≥ X"; the CLI half keeps working);
   - package major below the host's: `NeedsPackageUpdate {layer, major}`.
3. Every `requires` entry expands to verbs the offer lists, else
   `MissingVerb(<verb>)`.
4. `optional` entries are intersected with the offer; what is not offered is
   listed in `Admission.unavailable`.

`Admission {host, granted, unavailable}`: `granted` is the sorted verb set the
frame may call (`Admission::allows(verb)`). `Refusal` displays as
`app_host_needs_host_api: M.m`, `app_host_needs_engine_protocol: M.m`,
`app_host_needs_package_update: hostApi|engineProtocol M`,
`app_host_missing_verb: <verb>`, or the validation error itself.

Rollback (`compat`): `classify(&[Option<&[u8]>], &HostOffer)` returns one
`CandidateVerdict` per generation (`Admissible(Admission)`, `NoFacet` for a
generation without a `ui` facet, `Undecodable(error)` for bytes that are not a
valid v2 descriptor, including v1, `Refused(Refusal)`).
`rollback_targets(..)` returns the admissible indices. Only those are offered
as UI rollback targets.

## L1 — descriptor `monolex.ui-package.v2`

```json
{
  "schema": "monolex.ui-package.v2",
  "package": "work-wiki",
  "publisher": "@openclis",
  "engineProtocol": {"major": 1, "minMinor": 0},
  "hostApi": {"major": 1, "minMinor": 0,
              "requires": ["engine", "tabs.open", "context", "ui.toast"],
              "optional": ["session.resume", "prefs"]},
  "executable": "engine",
  "resources": [
    {"key": "engine", "kind": "executable", "command": "primary"},
    {"key": "web", "kind": "webBundle", "root": "ui/web"},
    {"key": "settings", "kind": "settingsSchema", "path": "ui/settings.json"}
  ],
  "environment": {"request": ["LANG", "TMPDIR"]},
  "entitlement": null,
  "uses": [],
  "contributions": [
    {"id": "wiki", "kind": "sidebarSlot", "slot": "agent/wiki", "label": "Wiki", "icon": "book-open",
     "entry": "sidebar.html", "subtabs": [{"id": "working", "label": "Working"},
                                          {"id": "accepted", "label": "Accepted"}]},
    {"id": "card", "kind": "contentViewer", "viewerType": "work-wiki/card", "family": "work-wiki",
     "label": "Card", "icon": "file-text", "entry": "viewer.html"}
  ]
}
```

The descriptor stays at `ui/manifest.json` (v1 `DESCRIPTOR_PATH`). The manager
capability a host probes is `MANAGER_CAPABILITY_V2` = `openclis.ui-packages.v2`.

Rust types: `UiPackageV2 {schema, package, publisher, engine_protocol:
VersionRequirement, host_api: HostApiRequirement, executable, resources:
Vec<ResourceV2>, environment: Environment, entitlement: Option<Entitlement>,
uses: Vec<PackageUse>, contributions: Vec<ContributionV2>}`.
`ResourceV2` is `Executable(ExecutableResource {key, command})`,
`WebBundle(WebBundleResource {key, root})` or
`SettingsSchema(SettingsSchemaResource {key, path})`, tagged by `kind`.
`ContributionV2` is `SidebarSlot(SidebarSlot {id, slot, label, icon, entry,
subtabs})`, `ContentViewer(ContentViewer {id, viewerType, family, label, icon,
entry})` or `FileAction(FileAction {id, label, targets, opens})`, tagged by
`kind`. `EntitlementScope` is `surface|engine`; `FileTarget` is `file|folder`.

`UiPackageV2::decode(&[u8])` (64 KiB bound before parsing), `validate()`,
`validate_ownership(&Ownership)` (the v1 `Ownership` record), and accessors
`launch_argument()`, `executable_resource()`, `web_bundle()`,
`settings_schema()`, `contribution(id)`.

Rules (error string in parentheses):

- Bytes and serialized form at most 64 KiB (`ui_v2_descriptor_limit`); unknown
  fields, unknown `kind` values and malformed JSON (`ui_v2_descriptor_invalid: …`).
- `schema` exact, `package` and `publisher` in the v1 grammars,
  `engineProtocol.major` ≥ 1, `executable` a v1 local ID, at least one
  contribution (`ui_v2_package_invalid`).
- `hostApi`: `major` ≥ 1 (`ui_v2_host_api_invalid`).
  An entry is a verb (`tabs.open`) or a verb family (`engine` = every
  `engine.*` verb); grammar `family` or `family.member`, each segment
  `[a-z][A-Za-z0-9]*`, at most 64 bytes. Entries are unique within each list and
  the two lists are disjoint (`ui_v2_host_api_verb_invalid_or_duplicate`). A
  verb reached both by a family and by name is the union: a required verb stays
  required, and `Admission.unavailable` names each missing verb once. When the declared
  `{major, minMinor}` is one this SDK speaks (major 1, minMinor ≤ 0), every
  required entry must be in the catalog (`ui_v2_host_api_verb_unknown`).
  Optional entries, and required entries of a newer declared version, are
  grammar-checked only, so a newer package decodes and reads "needs Monolex".
- Exactly one `executable` resource, `command` `primary`, key equal to
  `executable` (`ui_v2_executable_resource_invalid`). At most one `webBundle`
  and one `settingsSchema`; keys are v1 local IDs and unique; `command` only on
  executables, `root` only on bundles, `path` only on schemas
  (`ui_v2_resource_invalid_or_duplicate`).
- `root`, `path` and every `entry`: `/`-separated segments of ASCII letters,
  digits, `.`, `_`, `-`; no empty, `.` or `..` segment (so no leading `/`, no
  trailing `/`, no `//`, no backslash, no drive prefix).
  `root` and `path` are relative to the slot; `entry` is relative to the
  webBundle root, so it is inside that root by construction.
- `environment.request`: keys each `^[A-Z_][A-Z0-9_]*$`, unique
  (`ui_v2_environment_invalid`). The descriptor never carries values.
- `entitlement`: null/absent or `{id, scope}` with `id` a v1 local ID
  (`ui_v2_entitlement_invalid`).
- `uses`: `package` valid, not this package, unique; `methods` and
  `contributions` unique v1 local IDs (`ui_v2_uses_invalid`).
- Contributions: unique v1 local IDs
  (`ui_v2_contribution_invalid_or_duplicate`).
  - `sidebarSlot`: `slot` a relative path (a host places the slots it knows,
    such as `agent/work/dashboard` or `agent/setting/tools/mcp`, and skips the
    others), each slot at most once per package
    (one frame per slot), Lucide-style `icon` `[a-z0-9]+(-[a-z0-9]+)*`, a valid
    `entry`, a webBundle present, optional `subtabs` (unique local IDs)
    (`ui_v2_sidebar_slot_invalid`).
  - `contentViewer`: `viewerType` exactly `<package>/<id>`, `family` a local ID,
    icon and entry as above, a webBundle present (`ui_v2_content_viewer_invalid`).
  - `fileAction`: nonempty unique `targets`, `opens` names a `contentViewer` of
    this package (`ui_v2_file_action_invalid`).
- Publishing adds limits a reader does not apply: the registry and
  `openclis ui check` refuse more than 32 contributions, 16 subtabs, 16 `uses`
  (256 methods and 32 contributions each), 64 `hostApi` entries per list,
  64 environment keys and icon names over 64 bytes (`MAX_*` constants).
- `validate_ownership`: `ui_ownership_invalid` (v1) or
  `ui_v2_package_ownership_mismatch`.

## L1 — manager supply v2 (`v2::supply`)

What the OpenCLIs manager (feature `ui-v2`) prints and a v2 host decodes; the
manager side and the CLI verbs are in
`rust-src/openclis/src/initiate/ui-packages.v2.md` ("Manager"). Custody is v1:
reservations and retentions bind the v1 `UiActivation`.

| Type | Schema | Rules |
|---|---|---|
| `UiFacetV2` | `openclis.ui-facet.v2` | v1 facet fields plus `bundle: BundleSummary {sha256, files ≥ 1, bytes ≥ 1}`; `validate(package)` (`ui_v2_facet_invalid`, `ui_v2_bundle_invalid`) |
| `bundle_digest(&[BundleFile])` | `openclis.ui-bundle-digest.v1` | lines `path\tbytes\tsha256\n` sorted by path bytes, SHA-256 of the concatenation (as `ui-package.py`); `summarize` adds unique relative paths |
| `Binding` | — | `{manifestSha256, descriptorSha256, executableSha256, bundleSha256}`; `validate_for(activation)` (`ui_v2_binding_invalid`) |
| `SelectionV2` | `openclis.ui-selection.v2` | `{activation, descriptor: UiPackageV2, bundle, binding}` (`ui_v2_selection_invalid`) |
| `CatalogV2` | `openclis.ui-catalog.v2` | as the v1 catalog, with `SelectionV2` rows |
| `CandidatesV2` | `openclis.ui-candidates.v2` | `from_registry(bytes)` keeps the v2 candidates of the registry's v1 envelope, isolates malformed ones and duplicates as issues |
| `ResourceObservationV2` | `openclis.ui-resource.v2` | `kind` `executable`/`webBundle`/`settingsSchema`; absolute `path`; bundle `files` root-relative with `sha256 = bundle_digest(files)`; schema `text` a JSON object (`ui_v2_resource_invalid`) |
| `ManagerError` | `openclis.ui-error.v1` | `{class: busy\|stale\|floor_missing\|other, code, message}`; `new` keeps the message displayable and at most 4096 bytes |

## L2 — engine protocol `monolex.app-engine` major 1

Launch: the host derives the argument from `engineProtocol.major`
(`engine::launch_argument(1)` = `LAUNCH_ARGUMENT` = `serve-app-v1`); the
descriptor cannot add arguments. The handshake is mandatory: the binary is also
a global command, so `serve-app-v1` writes nothing before `hello`.

Transport: UTF-8 JSON lines over stdin/stdout, flat `type` tag; stderr is
bounded diagnostics. The design transcript, verbatim, which the tests decode
line by line:

```jsonl
{"type":"hello","protocol":{"major":1,"minor":0},"instance":"7f3c…","hostApi":{"major":1,"minor":0},"settings":{"revision":"…","values":{}},"stream":false}
{"type":"ready","package":"work-wiki","protocol":{"major":1,"minor":0},"instance":"7f3c…","methods":[{"name":"wiki_work_projects","deadlineMs":120000,"effect":false,"maxResponseBytes":8388608},{"name":"wiki_publish","deadlineMs":60000,"effect":true,"maxResponseBytes":65536}],"topics":["rebuild.progress"],"stores":[{"id":"work-wiki","schema":7}]}
{"type":"request","id":41,"method":"wiki_work_find","params":{"request":{"query":"tab"}}}
{"type":"response","id":41,"outcome":"ok","result":{}}
{"type":"response","id":42,"outcome":"partial","result":{}}
{"type":"response","id":43,"outcome":"error","error":{"code":"too_large","message":"…"}}
{"type":"cancel","id":44}
{"type":"notify","topic":"rebuild.progress","job":"j-12","payload":{"done":1200,"total":39802}}
{"type":"settings","revision":"…","values":{}}
{"type":"ping","seq":9}
{"type":"pong","seq":9}
{"type":"shutdown","reason":"app exit","drainMs":5000}
```

| Direction | `type` | Rust | Fields and rules |
|---|---|---|---|
| host → engine | `hello` | `Hello` | `protocol {major: 1, minor}` (host's highest minor), `instance` (v1 identifier), `hostApi {major ≥ 1, minor}`, `settings`, `stream` (an inherited stream channel is attached) |
| host → engine | `request` | `Request` | `id` ≥ 1 (host-assigned, engine-wide), `method` (v1 local ID), `params` (object) |
| host → engine | `cancel` | `Cancel` | `id` ≥ 1 |
| host → engine | `settings` | `SettingsSnapshot` | `revision` (identifier), `values` (object, identifier keys) — also the shape of `hello.settings` |
| host → engine | `ping` | `Ping` | `seq` |
| host → engine | `shutdown` | `ShutdownRequest` | `reason` (bounded label), `drainMs` ≤ 60000 |
| engine → host | `ready` | `Ready` | `package`, `protocol {major: 1, minor}`, `instance`, `methods` (`MethodSpec`, unique names), `topics` (unique local IDs), `stores` (`StoreSpec {id, schema}`, unique ids) |
| engine → host | `response` | `Response` | `id` ≥ 1, `outcome` `ok`/`partial` with optional `result` (absent = null) and no `error`; `error` with `error {code, message}` and no `result` |
| engine → host | `notify` | `Notify` | `topic` (local ID), optional `job` (local ID; holds the idle timer), `payload` (required, any JSON) |
| engine → host | `pong` | `Pong` | `seq` |

`HostMessage` = `Hello | Request | Cancel | Settings | Ping | Shutdown`;
`EngineMessage` = `Ready | Response | Notify | Pong`; each has `kind()`, and
`EngineMessage` has `validate()`. A message in the wrong direction is an
unknown `type` and fails decode.

`MethodSpec {name, deadlineMs, effect, maxResponseBytes}`: `deadlineMs` in
1..=600000; `maxResponseBytes` in 8192..=33554432 (the floor keeps room for a
`too_large` refusal with a full message); `line_limit()` returns it as bytes.

Outcomes: `Outcome` = `ok|partial|error` is all an engine may write.
`HostOutcome` = `ok|partial|error|timeout|unknown` is what a frame receives;
`timeout` and `unknown` are host-decided and fail decode on the engine pipe.
`HostOutcome::on_deadline(effect)` is `unknown` for an effect call, else
`timeout`.

`ErrorCode`: `too_large`, `busy`, `store_newer`, `invalid_params`, `not_found`
(also: a method not declared in `ready`), `internal`, or an engine-defined
`Engine(code)` with `[a-z][a-z0-9_]*`, at most 64 bytes, never spelling a
reserved code. `EngineError.message` is passed on as it is; the host cleans and
cuts it where it shows it. Engines cut their own messages to
`MAX_ERROR_MESSAGE_BYTES` (4096).

Handshake: `Ready::validate_for(&Hello, expected_package)` requires both valid,
the exact package and instance, the same major, and `ready.protocol.minor` ≤
`hello.protocol.minor` (the engine never speaks a minor the host lacks)
(`app_engine_handshake_mismatch`). `Ready::method(name)` finds a spec.

Line codec (limits include the LF; `LINE_LIMIT_ERROR` = `app_engine_line_limit`):

| Function | Bound | Notes |
|---|---|---|
| `encode_line(&T, limit)` | `limit` | serializes and appends one LF |
| `encode_host_line(&HostMessage)` | `MAX_REQUEST_LINE` 2 MiB | serializes and appends one LF |
| `encode_engine_line(&EngineMessage)` | `MAX_RESPONSE_LINE` 32 MiB | validates first |
| `encode_response_within(Response, &MethodSpec)` | `maxResponseBytes` | an over-limit answer becomes `error {code:"too_large"}` for the same id; the oversize line is never produced |
| `decode_host_line(&[u8])` | any length | one line with or without its LF |
| `decode_engine_line(&[u8])` | 32 MiB | the caller then holds a response to its method's `line_limit()` |
| `oversize_line_id(prefix, type)` | — | best-effort id of a line discarded for size, from its first bytes (`{"type":"<type>","id":N` as this SDK writes it), so the reader fails only that id |

Decode rejects an empty input, unknown fields, unknown `type`s and
invalid payloads (`app_engine_line_invalid: …`, then the record error
`app_engine_ready_duplicate`).

Timing constants the host and the suite share: `HANDSHAKE_TIMEOUT_MS` 5000,
`COLD_HANDSHAKE_TIMEOUT_MS` 15000, `PING_INTERVAL_MS` 15000, `PONG_TIMEOUT_MS`
10000, `MAX_CONSECUTIVE_EXPIRIES` 3, `EOF_EXIT_MS` 2000,
`MAX_IN_FLIGHT_PER_FRAME` 64. Coalescing, shed windows, id mapping, deadline
re-arming on wake and process custody are host behaviour (P2), not types here.

Binary stream (§4.5 "Binary streams"; Unix only, `hello.stream: true`): the
engine writes records on the inherited fd 3 socketpair end and never reads it.
One record is a 16-byte header, then exactly `length` payload bytes:

| Offset | Size | Field |
|---|---|---|
| 0 | 4 | magic `STRM` |
| 4 | 1 | version 1 |
| 5 | 1 | kind 1 (one frame) |
| 6 | 2 | flags, `u16` LE; bit 0 replay (the cached latest frame, sent on attach); other bits 0 |
| 8 | 4 | sink, `u32` LE, ≥ 1 |
| 12 | 4 | length, `u32` LE, ≤ 16 MiB |

The agent browser's payload is the app's frame record: magic `SURF`, seq `u32`
LE, width `u16` LE, height `u16` LE, then the JPEG. The writer
(monolex/monosurf `core/src/serve_app/stream.rs`) and the app host's reader
(`app-monolex/src-tauri/src/modules/ui_packages/engine.rs`
`decode_stream_header`) apply the same rules. Sinks belong to the host: it
assigns one per attached frame and replaces any non-null `sink` in that frame's
sink-attach call (monosurf `agent_browser_set_frame_sink`) with it, so a record
reaches only the frame whose sink it names; a frame cannot name another frame's
sink. Windows has no stream yet (no handle-list adoption on either side).

## L3 — frame bridge `monolex.app-host` major 1

`HOST_API_PROTOCOL` = `monolex.app-host`, `HOST_API_MAJOR` 1,
`HOST_API_MINOR` 2. `HostVerb` serializes as its wire name;
`HostVerb::ALL`, `as_str()`, `from_name()`, `family()`. `catalog_entry(entry)`
expands a verb or family; `verb_entry(entry)` is the grammar.
`HostOffer::sdk()` offers all 33 at 1.2. Minor 1 added `terminal.open` and
`slot.select`; a package that requires either declares `minMinor: 1`, and a 1.0
host answers it "needs Monolex".

### Contributed dialogs (host API 1.2)

Descriptor v2 adds `{kind:"dialog", id, label, entry, size:"sm"|"md"|"lg"}`.
Entry is a verified bundle-relative HTML path and requires a web bundle. A
dialog-bearing descriptor declares hostApi.minMinor >=2 (major 1). Managers
advertise `openclis.ui-dialogs.v1`; the registry returns dialog facets/candidates
only to callers announcing both this and `openclis.ui-packages.v2`. Older managers
receive plain CLI metadata. V1 contributions and old v2 surfaces stay unchanged.

- `ui.openDialog({contribution,input?})`: opens only this frame's package's
  registered dialog; at most one contributed dialog per app window. Resolves
  once with `{reason,result}`. Input/result JSON are bounded to 64 KiB UTF-8.
- `ui.closeDialog({result?})`: only the actual dialog frame may close itself.
  Dirty state is checked first. A host-private post-reply callback disposes the
  frame after posting its acknowledgement. The kit helper is terminal/void;
  the opener, not the closing page, awaits the result.
- `ui.setDialogDirty({dirty,label?})`: updates only a dialog frame's dirty state;
  that frame joins the package action's dirty check and beforeReload inventory.
- `ui.dialogKey({key:"Escape"|"Tab"|"Shift+Tab"})`: focused dialog frame only;
  handles dismissal or returns edge focus to the host close control.

Reasons: submitted, escape, outside, close, owner-disposed, package-gone,
updated, host-disposed. Owner session disposal cancels its dialog even when the
same FrameHost object is reused. Foreign closes and nested/competing opens fail.
Dirty generation changes keep the current page; disable/removal and host teardown
settle cancellation. Ordinary host key forwarding is refused from modal frames.

The frame kit forwards unconsumed bare Escape and returns focus at Tab edges;
host close-control traversal selects the frame's first or last field through
`lifecycle.focus {edge}`. UI actions use type=button handlers: sandbox frames
still have only allow-scripts, never allow-forms, same-origin or popup authority.

| Family | Verbs |
|---|---|
| `engine` | `engine.call`, `engine.cancel`, `engine.on` |
| `peer` | `peer.call`, `peer.open` |
| `tabs` | `tabs.open`, `tabs.setDirty` |
| `lifecycle` | `lifecycle.beforeReload`, `lifecycle.focus` |
| `files` | `files.open` |
| `context` | `context.get`, `context.changed` |
| `ui` | `ui.toast`, `ui.confirm`, `ui.prompt`, `ui.pickFile`, `ui.pickFolder` |
| `os` | `os.reveal`, `os.openPath`, `os.openUrl` |
| `clipboard` | `clipboard.writeText` |
| `prompt` | `prompt.insert` |
| `session` | `session.resume` |
| `prefs` | `prefs.get`, `prefs.set` |
| `entitlement` | `entitlement.query` |
| `keys` | `keys.forward` |
| `terminal` (1.1) | `terminal.open` |
| `slot` (1.1) | `slot.select` |

Per-verb policies (§4.6 table) and per-frame rate limits are host behaviour.

Messages (flat `type` tag; JSON bound `MAX_BRIDGE_MESSAGE_BYTES` 2 MiB, because
an `engine.call` carries params for a 2 MiB request line):

```jsonl
{"type":"ready","protocol":"monolex.app-host"}
{"type":"port","protocol":"monolex.app-host","offer":{"major":1,"minor":0,"verbs":["engine.call","ui.toast"]},"granted":["engine.call"]}
{"type":"request","id":7,"verb":"engine.call","args":{"method":"git_status","params":{}}}
{"type":"response","id":7,"ok":{"active":true}}
{"type":"response","id":8}
{"type":"response","id":9,"error":{"code":"not_granted","message":"prompt.insert is not declared"}}
{"type":"event","topic":"context.changed","payload":{"subtab":"working"}}
```

| Direction | `type` | Rust | Rules |
|---|---|---|---|
| frame → host (`window.parent.postMessage`) | `ready` | `FrameReady {protocol}` | exact protocol (`app_host_ready_invalid`) |
| host → frame (one MessagePort transferred, `targetOrigin "*"` for this message only) | `port` | `PortHandoff {protocol, offer, granted}` | valid offer; `granted` unique and a subset of the offer (`app_host_port_invalid`) |
| frame → host (port) | `request` | `FrameRequest {id, verb, args}` | `id` ≥ 1 (frame-local); `verb` a catalog verb; `args` an object (`app_host_request_invalid`) |
| host → frame (port) | `response` | `FrameResponse {id, ok?, error?}` | `ok` (absent = null) or `error`, never both (`app_host_response_invalid`) |
| host → frame (port) | `event` | `FrameEvent {topic, payload}` | `topic` a local ID: `context.changed`, `lifecycle.beforeReload`, `lifecycle.focus` (`app_host_event_invalid`) |

`FrameMessage` = `Ready | Request`; `HostFrameMessage` = `Port | Response |
Event`. `decode_frame_message`, `decode_host_frame_message` (bound, then
validate); `encode_bridge_message(&T)` (bound only, so fixtures can encode what
a decoder must refuse). Over-bound: `app_host_message_limit`; parse:
`app_host_message_invalid: …`.

`FrameError {code, message}`: `code` follows the engine-code grammar; host codes
are `BRIDGE_NOT_GRANTED` `not_granted`, `BRIDGE_RATE_LIMITED` `rate_limited`,
`BRIDGE_INVALID_ARGS` `invalid_args`, `BRIDGE_NEEDS_PACKAGE` `needs_package`
("needs <package>"), `BRIDGE_REFUSED` `refused` (`app_host_error_invalid`).

Engine payloads never become JSON in the main webview: for `engine.call` the
response's `ok` is a transferred ArrayBuffer holding one `EngineReply`
document. `peer.call` is the exception: the host checks the caller's `uses`,
decodes the target engine's reply and answers the method's result as a JSON
value (`ui_package_peer_call`). `engine.on` subscribers receive the bytes of the
engine's `notify` line (event topic `engine.notify`). A frame with `engine.call`
granted receives the stream payloads of its own sink as event topic
`engine.stream`, one transferred ArrayBuffer per record without the 16-byte
header (L2 "Binary stream"), latest wins; the frame kit's `engine.onStream`
follows them. `EngineReply {id, outcome: HostOutcome, result?,
error?}`: `EngineReply::from_response(frame_id, Response)`,
`EngineReply::host(frame_id, HostOutcome)` for `timeout`/`unknown` (neither
result nor error), `validate()`, `encode()`, `decode()` (32 MiB bound;
`app_host_engine_reply_invalid`, `app_host_engine_reply_limit`).

## Conformance suite (§4.14)

`conformance::CheckId::ORDER` is the run and report order:

| # | Check | Passes when |
|---|---|---|
| 1 | `silentBeforeHello` | no line and no exit during `SILENT_GRACE_MS` (500 ms) after launch, before `hello` |
| 2 | `handshake` | the first output after `hello` is a `ready` within 5 s (`--cold` 15 s) and `ready.validate_for(hello, --package)` passes |
| 3 | `ping` | `pong` with the same `seq` within `PONG_TIMEOUT_MS` |
| 4 | `ids` | each of two requests for `conformance_unknown_method` (ids 101, 102) is answered exactly once with `error not_found`; across the whole run no id is answered twice and no response carries an id the host never sent |
| 5 | `deadline` | the `slow` probe answers within its declared `deadlineMs` |
| 6 | `cancel` | after `cancel` for a running `slow` probe, the engine answers a `ping` within 10 s and answers that id at most once (`skipped` if the probe finished before the cancel) |
| 7 | `oversizeRequest` | a 2 MiB + 1 KiB request line is read and answered for its id (`not_found` for the probe's method), or answered `too_large` or not at all, and the engine still answers a `ping` |
| 8 | `tooLarge` | the `large` probe answers `too_large` in a line within its `maxResponseBytes`; no over-limit line is written |
| 9 | `busy` | the `busy` probe answers `error busy` |
| 10 | `storeNewer` | the `storeNewer` probe answers `error store_newer` |
| 11 | `exitOnEof` | the engine exits within `EOF_EXIT_MS` of stdin EOF |

Pure API: `Transcript {events}` of `Event::{Sent, SentOversize, Received,
Rejected, StdinClosed, Exited}` (order is sequence, `at_ms` is duration from
launch); evaluators `silent_before_hello`, `handshake`, `ping`, `ids`,
`deadline`, `cancel`, `oversize_request`, `too_large`, `busy`, `store_newer`,
`exit_on_eof`, each returning `CheckResult {check, status: pass|fail|skipped,
detail}`; `probe_method` (missing probe → `skipped`, undeclared probe method →
`fail`); `oversize_request_line(id)`; `Report::new(package, engine, strict,
checks)` and `Report::validate()`.

Probes file (written by the engine's CI after it set up the fixture: a method
that runs at least a second, a method whose answer exceeds its
`maxResponseBytes`, a held lock or busy store, a newer store schema):

```json
{"slow": {"method": "wiki_work_projects", "params": {"request": {}}},
 "large": {"method": "git_blame_range", "params": {"path": "fixtures/huge.txt", "start": 1, "end": 100000}},
 "busy": {"method": "wiki_publish", "params": {}},
 "storeNewer": {"method": "wiki_work_projects", "params": {}}}
```

Every key is optional; `params` defaults to `{}`; each probe must form a valid
request line (`conformance_probes_invalid: …`, `conformance_probe_invalid: …`).

Runner (std only; spawns `<engine> serve-app-v1` in the home directory with
stdin/stdout piped and stderr passed through):

```sh
cargo build --manifest-path tauri-apps/lib-ui-package/Cargo.toml --features conformance --bin ui-engine-conformance
ui-engine-conformance --engine <path> --package <name> [--probes <file.json>] [--cold] [--strict]
```

It prints one `Report` on stdout:

```json
{"schema": "monolex.app-engine-conformance.v1", "protocol": "monolex.app-engine",
 "launchArgument": "serve-app-v1", "package": "work-wiki", "engine": "/path/work-wiki",
 "strict": true, "passed": true,
 "checks": [{"check": "silentBeforeHello", "status": "pass", "detail": "no output before hello"}]}
```

`passed` is false on any `fail`, and with `--strict` also on any `skipped`.
Exit 0 passed, 1 not passed, 2 usage, probes or report error. Engine CI (A28)
runs it with `--strict` and a full probes file.

The runner records engine output that already arrived before each send, so the
transcript order is the real order; the writer queues `StdinClosed` before it
closes stdin, so the event always precedes an exit the EOF caused; `ids` is
judged after the EOF phase over the whole run. Every wait is bounded and a
child still alive at the end is killed, so the runner always terminates. An
engine that never reads stdin blocks the writer on the oversize line; each later
probe then waits its full deadline before it fails.

## Contradictions in the design and how this binding resolves them

- **Verb families.** §4.4's example lists `engine`, `context` and `prefs` in
  `hostApi`, while §4.6 names individual verbs (`engine.call`, `context.get`,
  `prefs.get/set`). Both are accepted: a family entry stands for every verb of
  that family, so the design example is valid as written. A family in
  `requires` requires all of its verbs.
- **Catalog membership vs "needs Monolex".** "Every hostApi verb is in the
  catalog" would make a package that requires a verb from a newer host minor
  fail to decode on an older host, contradicting §4.3 and A13 ("needs Monolex ≥
  X"). Required entries are catalog-checked only when the declared version is
  one this SDK speaks; optional entries are grammar-checked only (an optional
  verb from a later minor is simply not granted).
- **`hello.hostApi` vs "advertises {major, minor, verbs} in hello".** §4.3 says
  the host advertises verbs in the port handoff and in `hello`; §4.5's `hello`
  carries only `{major, minor}`. The engine never calls host verbs, so `hello`
  keeps the §4.5 shape and the verb list travels in `PortHandoff.offer`.
- **"minor ≥ host requirement" in the handshake.** `ready` names the minor the
  engine speaks; the rule applied is the §4.3 one with the roles of the
  handshake: the host's minor (`hello`) must be at least the engine's (`ready`).
  The descriptor's `engineProtocol.minMinor` is checked earlier, at admission,
  against this SDK's `ENGINE_PROTOCOL_MINOR`.
- **Unknown methods.** §4.5 names no code for a method absent from `ready`;
  this binding uses `not_found`, and the conformance `ids` check depends on it.
- **Oversize lines and "fails only that id".** A line discarded before parsing
  has no parsed id; `oversize_line_id` recovers it from the line's first bytes
  in the field order this SDK writes. For an oversize request the engine may
  answer `too_large` or nothing; both conform.
- **Registry parity.** The registry (`cloudflare/openclis-api/src/ui-packages.ts`)
  and the publish stager (`rust-src/openclis/scripts/ui-package.py`) apply the
  same descriptor rules as this decoder or narrower ones, with one documented
  exception: they check `hostApi` entry grammar only, while this decoder also
  refuses a required entry that its 1.0 catalog does not know when the declared
  version is 1.0. Literal entry uniqueness and disjoint lists are the same on
  both sides.
- **Null results.** A method may return null (a Tauri command returning unit).
  `result` absent and `result: null` are the same value; `Response::ok` and
  `FrameResponse::ok` normalize null to absent so a round trip is exact.

## Queued infrastructure validation

No local Cargo build or test was run for this change (user build ban). Queue on
infrastructure through the build controller:

```sh
cargo test --manifest-path tauri-apps/lib-ui-package/Cargo.toml --jobs 1
cargo build --manifest-path tauri-apps/lib-ui-package/Cargo.toml --features conformance --bin ui-engine-conformance
```

`rust-src/openclis` and `rust-src/monolex-ui-scroll-navigation` compile this
crate as a path dependency; v2 adds no dependency and changes no `Cargo.lock`.
Source, tests, product build, installation and runtime acceptance remain
separate evidence.
