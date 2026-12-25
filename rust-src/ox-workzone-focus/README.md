# Focus Workzone pack

Focus is a non-executable Workzone layout definition derived from the reviewed
Workzone v1 example. Compact mode keeps six result rows and no descriptions.
Browser mode offers descriptions, two visible detail columns, wider spacing,
and categories when the actual work area is wide enough. Host-owned viewport
bounds and narrow-screen fallback still apply.

The package version and definition version are both `1.0.0`. The definition's
identity is `monolex.focus`; the OpenCLIs supplier is `ox-workzone-focus`.
These are separate identities. Installing this DATA package never selects it.
Open the native Packs manager, import the exact verified definition, preview it,
then explicitly save the Workzone selection. Local JSON packs remain supported.

The source manifest omits publication-generated hashes and sizes. Publish only
through `rust-src/openclis/scripts/publish-dataset.sh`; that owner computes and
verifies the archive and individual declared files. Source presence is not proof
of registry publication or installed/running product acceptance.
