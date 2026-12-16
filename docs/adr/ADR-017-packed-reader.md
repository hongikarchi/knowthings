# ADR-017 Packed reader

Accepted for the Windows beta, issue #34.

Use the Design System pattern from ADR-006. A per-user Velopack install owns a
WebView2 window and a Windows job for the Node single executable and its children.
Only reader entry points and public, hash-checked language assets enter the build.
ONNX Runtime is linked into search. The publication pair stays on the file server.
Settings and copies live outside the installation so an update preserves them.

[The workflow](../../.github/workflows/release.yml) builds on manual dispatch and
publishes only tags on main. Use ordinary releases v0.9.0, v0.9.1 and so on, then
v1.0.0, so one stable feed covers both beta and general use. No signing key.
The keeper will need its own package id and feed channel.

The optional repository variable `KNOWTHINGS_DATABASE_FOLDER` is a literal UNC
path like `\\server\share\folder`, without quotes or a trailing slash. The
installer contains this address in clear text and is public. Never supply credentials.
The [diagnostics contract](../../contracts/diagnostics.schema.json) separates beta
measurements from the office question log so staff can send a copy without content.
