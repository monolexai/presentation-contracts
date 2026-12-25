# UI package v1 Rust and wire binding

The crate has no OS, UI toolkit, provider or process-launch dependencies. Its Rust
import is `lib_ui_package`; descriptor, protocol and supply types are also
re-exported at its root. This standalone Cargo workspace is excluded from the
parent `tauri-apps` workspace, following `lib-runtime-package` ownership.

## Descriptor and custody

The v1 primary executable is launched with exactly the fixed argument `serve`.
Descriptor resources do not accept caller-defined launch arguments or hooks.
The descriptor at `ui/manifest.json` is:

```json
{"schema":"monolex.ui-package.v1","package":"monolex-ui-scroll-navigation","publisher":"@openclis","protocol":"monolex.ui-extension.v1","executable":"plugin","resources":[{"key":"plugin","kind":"executable","command":"primary"}],"capabilities":["canonicalNavigation","surface","passivePreview"],"contributions":[{"id":"navigation","kind":"surface","label":"Navigation"}]}
```

`UiPackage::decode(&[u8])`, `validate()` and
`validate_ownership(&Ownership)` reject invalid structure and identity. All JSON
structs reject unknown fields and use camelCase; enum values use camelCase.
Exactly one primary executable resource is admitted. The executable field equals
its resource key. Contributions are nonempty, with unique package-local
IDs. Capabilities are nonempty and unique; a package requires `surface`.
Package names start with a lowercase ASCII letter and contain only lowercase
letters, digits, hyphen or underscore, up to 128 bytes. Publishers are `@` plus
that grammar. Local contribution/resource IDs accept ASCII letters, digits,
period, underscore or hyphen, up to 128 bytes, without a leading hyphen.
Descriptor bytes are limited to 64 KiB.

`Ownership { package, publisher }` is authenticated manager/registry evidence,
not a grant established by the descriptor's own publisher claim. Trusted publisher
policy belongs to the executable host. This library does not hardcode a trusted
publisher. Its tests use `@openclis` only as a fixture.

`supply` defines `UiFacet`, `UiActivation`, `UiCandidate`, `UiCandidates`,
`SelectedPackage`, `Catalog`, `Issue`, `ResourceObservation`, `Consumer`,
`UiReservation`, `UiRetention`, `ReserveRequest`, `ReservationRequest`,
`AttachRequest`, `ReservationObservation` and `RetentionObservation`.
`Candidate`/`Candidates` are aliases. Every record has `validate()` except `Issue`;
`UiFacet::validate(package)` binds the expected package. All constants and field
definitions in `supply.rs` are the exact public JSON binding.

Facet fields are schema, descriptor, descriptorSha256, ownership. Activation fields
are schema, storeScope, package, version, build, generation, manifestSha256,
descriptorSha256, executable, executableSha256, ownership. SHA256 values are exactly
64 lowercase hex characters; reservation IDs are exactly 32. `Consumer` contains
pid and startIdentity, observed by the manager. `UiReservation::sha256()` hashes
serialization of its entire original record, including activation, consumer and
state, with JSON objects recursively sorted by key before hashing. Commit/cancel
expectations use that digest. Retention observations carry
the manager's digest of its immutable binding; the contract validates its format,
while the manager verifies its derivation and operation authority.

Candidate discovery validates structural ownership and isolates malformed records;
duplicate package identities are all withdrawn. The candidate's parsed descriptor
cannot recreate the hash of original formatting. Installation must verify the
original descriptor bytes against facet descriptorSha256, and host admission must
verify selected activation/descriptor/image bindings. No record here proves a
process was launched or departed. An uncertain mutation must be resolved by the
original reservation ID, without another spawn.

## Exact transport transcript

Direct child's stdin/stdout is UTF-8 JSON lines. stderr is bounded host diagnostics.
The following four lines form a valid hello/ready/snapshot/model exchange, with
the sender alternating host, plugin, host, plugin:

```jsonl
{"type":"hello","payload":{"protocol":"monolex.ui-extension.v1","instanceEpoch":"instance-1","capabilities":["canonicalNavigation","surface","passivePreview"]}}
{"type":"ready","payload":{"package":"monolex-ui-scroll-navigation","protocol":"monolex.ui-extension.v1","instanceEpoch":"instance-1","capabilities":["canonicalNavigation","surface","passivePreview"]}}
{"type":"snapshot","payload":{"instanceEpoch":"instance-1","scope":{"logicalSession":"codex/session-1","viewEpoch":1},"revision":1,"complete":false,"facts":[{"id":"prompt-1","parentId":null,"kind":"prompt","origin":"message-1","label":"Explain this change","detail":null,"status":null,"preview":"Explain this change"}]}}
{"type":"model","payload":{"instanceEpoch":"instance-1","scope":{"logicalSession":"codex/session-1","viewEpoch":1},"revision":1,"snapshotRevision":1,"contributionId":"navigation","presentation":"compact","nodes":[{"id":"prompt-1","parentId":null,"label":"1","detail":null,"status":null,"preview":"Explain this change","sourceOrigin":"message-1"}]}}
```

Host termination request:

```jsonl
{"type":"shutdown","payload":{"instanceEpoch":"instance-1","reason":"navigation disabled"}}
```

`HostMessage` variants are `Hello(HostHello)`, `Snapshot(CanonicalSnapshot)`,
`Shutdown(Shutdown)`. `PluginMessage` variants are `Ready(PluginReady)`,
`Model(SurfaceModel)`. Both use adjacent `type` / `payload` tagging and reject
unknown envelope and payload fields. `encode_frame(&impl Serialize)` returns bytes
including one LF. `decode_host_message(&[u8])` and
`decode_plugin_message(&[u8])` accept one frame with or without its LF and validate
the payload; multiline previews use escaped JSON `\n`.

`FactKind` is prompt/run/tool. `NodeStatus` is pending/running/succeeded/failed/
cancelled/unavailable. `Presentation` is compact/expanded. Presentation is a host
allocation choice; a model cannot take another owner's space. The host may change
presentation without restarting the child.

`CanonicalSnapshot` contains instanceEpoch, scope, revision, complete, facts.
`ViewScope` contains logicalSession and nonzero viewEpoch. Each fact contains id,
parentId, kind, origin, label, detail, status, preview. Optional fields may be null
or absent. Facts retain canonical input order and stable attempt IDs. A snapshot
is a replacement window, not an event stream. The host includes missing ancestor
facts or explicitly re-roots its bounded window. `complete:false` states the
partial-history boundary. Missing origin is explicitly unavailable. Multiple facts
may reveal the same origin; origin identity is not entity identity.

`SurfaceModel` contains instanceEpoch, scope, revision, snapshotRevision,
contributionId, presentation, nodes. Each node contains id, parentId, label,
detail, status, preview, sourceOrigin. Informational nodes may use null
sourceOrigin. A plugin must allocate synthetic IDs without colliding with its
other nodes. Models carry no executable commands or provider actions.

## Ingress and rejection rules

The host validates its own hello and snapshot before writing. It calls
`ready.validate_for(&hello, expected_package)` before accepting models; this
checks exact package, protocol, instance and capability subset. After each
decode it calls `model.validate_for(&snapshot, expected_contribution_id,
previous_model_revision)` before replacing any rendered state. Descriptor
contribution identity comes from admission, not an untrusted model. A host accepts
no snapshot/model flow before successful ready. The host's state machine owns
timeouts, exactly-once spawn, active view lifetime, supported capability choices,
and per-instance withdrawal. `snapshot.validate_after(&previous)` checks increasing
revisions in the same instance/view; a new view is admitted explicitly by the host.

Every snapshot/model revision is nonzero. Model revision must exceed the last
accepted model revision, snapshotRevision must equal the current input revision,
and scope/instance must match exactly. Every non-null model sourceOrigin must
belong to the current visible snapshot. Forest validation rejects duplicate IDs,
cycles, missing parents, more than 2048 nodes or paths deeper than eight nodes.
The same local contribution ID in two packages is valid: renderer resource keys
must include admitted package, instance and contribution ID.

Frame limit is 256 KiB including LF; item count is additionally bounded by frame
size. Identifiers are nonblank and at most 128 UTF-8 bytes. Labels are nonblank
and at most 512 bytes; detail is at most 512 bytes; preview at most 4096 bytes.
Display text rejects controls, ESC, C1 and bidi override/isolate characters.
Only preview permits LF. Labels never permit tabs/newlines. UTF-8 byte truncation
helper `validation::truncate_utf8` preserves character boundaries; the painter
owns cell width and clipping. Validation rejects oversized input instead of
silently truncating identities or anchors.

Errors are stable descriptive strings (`ui_frame_limit`, `ui_frame_invalid`,
`ui_model_stale_scope_or_revision`, `ui_model_unknown_origin`, forest errors and
record-specific errors). Parse errors append Serde diagnostics. A failed model
is rejected as a whole. The executable host withdraws this instance's UI, records
truthful status and preserves the main conversation on malformed/oversized input,
timeout or child departure. No library decode function performs process IO.

## Queued infrastructure validation

No local Cargo build or test is authorized for this task. Run on infrastructure:

```sh
cargo test --manifest-path tauri-apps/lib-ui-package/Cargo.toml --jobs 1
```

Focused tests cover ownership, primary-only execution, unknown fields, capability
escalation, stale view/instance/input/model revisions, origin authority, shared
origins, cycles/parents/depth/items, CJK/emoji, escape input, frame bounds and
original-record reservation digest sensitivity. Source, tests, product build,
installation and runtime acceptance remain separate evidence.
