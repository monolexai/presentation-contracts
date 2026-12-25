# Presentation file adapter

`JsonStore::read` captures a bounded, duplicate-free JSON object and its opaque
byte revision without creating an absent file or parent. Read/parse failures
remain errors; they never become an empty document.

`commit(captured, proposed, validate)` computes changed fields, locks a stable
neighboring lock file, rereads and validates the current document, and rebases
disjoint changes. Same-field conflicts retain the current file. Use
`validate_presentation` for the canonical presentation schema; another document
owner supplies its own validator and keeps its own settings authority.

The writer preserves unrelated values, stages in the same directory, flushes
the stage, rechecks the captured current revision, atomically replaces and
flushes the parent directory on Unix. Windows uses replacement with
MOVEFILE_WRITE_THROUGH after closing the flushed stage. A post-replacement
durability error includes the committed revision and must not be retried as a
fresh write. Stable locks are retained after use.

Locks coordinate participating writers. The final reread catches an observed
external edit but is not atomic exclusion of arbitrary filesystem editors.
Malformed, unsupported-schema, nonregular and unreadable source files are
retained. A symbolic configuration path must be resolved by its owning adapter
to an explicit real target before using this store, so atomic replacement never
silently replaces the symbolic link itself.

Tests use isolated directories, including real process exit before replacement,
malformed/future input, interleaved field updates and permission failures. No
user configuration is a test fixture.
