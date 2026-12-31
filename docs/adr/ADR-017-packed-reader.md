# ADR-017 Packed reader

Accepted for the Windows beta, issue #34. The publication pair is superseded by the parts and the downloaded model of [ADR-020](ADR-020-packed-parts-on-the-pc.md). Data that is arriving no longer keeps the reader from quitting ([SPEC](../SPEC.md#reader)). The server is a Rust program instead of a Node single executable ([ADR-022](ADR-022-server-in-rust.md)).

Use the Design System pattern from ADR-006. A per-user Velopack install owns a
WebView2 window and a Windows job for the Node single executable and its children.
Only reader entry points and public, hash-checked language assets enter the build.
ONNX Runtime is linked into search. The publication pair stays on the file server.
Settings and copies live outside the installation so an update preserves them.

Use the [reader's tray and settings](../SPEC.md#reader) as two views of one
Windows state. Only the local reader origin can exchange WebView2 messages.
The per-user Run value points to the stable launcher beside `current`.
Disable Velopack's automatic apply on launch so a second launch cannot bypass
the running reader. On its private standard input the first line starts the
server inside the job. Each subsequent line asks to exit. The server answers
`busy` or atomically closes admission to new work and answers `ok`. This
covers automatic copies even when no window has opened. Only after server
shutdown does Velopack apply the download, with restart chosen by the action.

The [icon artwork](../../desktop/windows/assets/) uses the office mark's
outlines. Use the app-icons skill's resvg renderer and ICO encoder with its
Windows sizes. Render small.svg below 48 px and app.svg otherwise. For both
tray sets use the small drawing in colour (the monochrome mode loses the
white disc), lightening its edge from #999999 to #bbbbbb on dark taskbars.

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

The repository variable `KNOWTHINGS_MODEL_ADDRESS` is required: the web address, without the file's
name, from which the reader downloads the meaning model
([ADR-020](ADR-020-packed-parts-on-the-pc.md)). It points to the pre-release `models`, which holds
every packed model. Its tag must not change, because installed readers have the address built in.
Add a new model to it and never replace or remove one: a pointer names its model by file and SHA-256.

The [diagnostics contract](../../contracts/diagnostics.schema.json) separates beta
measurements from the office question log so staff can send a copy without content.
AccountSwitch installs and updates the reader using the installer name `KnowThings.Reader-win-Setup.exe`, package ID `KnowThings.Reader`, executable `KnowThings.exe` and tag format `vX.Y.Z`. Update AccountSwitch first before changing any of them.
