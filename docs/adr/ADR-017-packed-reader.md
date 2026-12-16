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

The optional repository variable `KNOWTHINGS_DATABASE_FOLDER` uses the
[reader's address list](../SPEC.md#taking-the-database), for example
`\\server\share\folder;Z:\folder`, without quotes or trailing slashes.
Only supply office network paths. The build cannot verify drive mappings on
staff PCs. The public installer contains these addresses in clear text.
Never supply credentials.

The [diagnostics contract](../../contracts/diagnostics.schema.json) separates beta
measurements from the office question log so staff can send a copy without content.
AccountSwitch installs and updates the reader using the installer name `KnowThings.Reader-win-Setup.exe`, package ID `KnowThings.Reader`, executable `KnowThings.exe` and tag format `vX.Y.Z`. Update AccountSwitch first before changing any of them.
