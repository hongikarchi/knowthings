# ADR-022 The server in Rust

Status: accepted, 2026-12-31 (issue #143; the user decided the move). Amends [ADR-006](ADR-006-parts-and-languages.md) (the language of `server/`) and [ADR-015](ADR-015-server-and-core.md) (which program starts the core).

## Context

- The server was written in TypeScript as a thin layer over the Rust core. Since then the office's table of languages (code-manager `references/languages.md`) gives Rust for a new server.
- Every staff PC carries Node for it: a `server.exe` of 88 MB that uses 53 MB and reserves 81 MB while it waits (version 0.11.0, 2026-12-31).
- The search is in the core already, so searching is not expected to become faster.
- Design System made the same move from the same versions of the MCP SDK. Its method and its MCP code are the model here.

## Decision

1. **Both programs in one step, with the same behaviour.** Reader and keeper move together and the TypeScript is deleted in the same pull request. A black-box comparison sends both servers the same requests. A difference is repaired or named in the pull request.
2. **The crate stays in `server/`, with its own manifest and lock file**, not in the workspace of `core/`:
   - Log lines, settings and answers keep the order of their keys, so the server needs `serde_json` with `preserve_order`. Cargo joins the features of a workspace that is built together, which would change the order in what the core writes.
   - The server is checked without building the ONNX runtime.
3. **One crate, two programs.** `shared`, `reader` and `keeper` are modules of one library, with the programs `server` and `keeper` on top. Packing still proves that nothing of the keeper is in the reader. The contracts are built in; the reader gets the core's messages without those of the keeper.
4. **One thread runs all requests**, and only file work and other blocking calls leave it. A check and the step that depends on it (closing to new work, the turn of a copy) then cannot be interleaved, as in Node, and the code can be ported function by function.
5. **MCP is our own small module**, not `rmcp`. Claude Code and Codex must get today's answers. Design System measured `rmcp` 3.17.0 against its Node server: nearly every answer differed, down to the type of the body. The server offers only tools, so what is needed is small: both forms of the protocol the SDK speaks (`initialize` with event streams, and 2026-07-28 with plain JSON). Look at `rmcp` again when a client needs a version of the protocol that this module does not speak, or when more than tools is to be offered.
6. **Inputs are checked against the contracts by our own small check** of the keywords the contracts use, with the wording of today's messages, because an AI program reads them to correct its call.
7. **The programs carry the C runtime** (`server/.cargo/config.toml`), so that `server.exe` starts on a Windows without the files of Visual C++. The core cannot ([ADR-017](ADR-017-packed-reader.md)).

### Crates

Preferred: what `core/` uses already. Both programs build in 38 s on half of the cores. Of the 110 packages in its lock file, 89 are in the core's too.

| Crate | For | Instead of |
|---|---|---|
| `tokio` | requests, child processes, time limits, Ctrl+C | threads: every stop and time limit would need its own signalling |
| `hyper`, `hyper-util`, `http-body-util` | HTTP, as server and for the model's download | `axum`: there is one dispatch function and nothing to route. Our own parser: a risk without a gain |
| `futures-util` | waiting for several things at once, and one result for everyone who waits for it | writing both by hand |
| `hyper-tls` | https with the certificates of Windows, through `native-tls`, which the core has | `reqwest`: more packages for one download. `ureq`: a stalled read cannot be stopped |
| `serde_json` (`preserve_order`) | JSON in today's byte form | |
| `regex`, `sha2`, `zstd`, `chrono`, `windows-sys` | patterns of the contracts, the model's check and unpacking, dates, facts about the PC; all as in the core | |
| `tempfile` | tests only | |

## What stays

- The core is a child process of its own, and the keeper runs two.
- The window, the screens, `extract/`, `extract-dwg/`, the contracts and the core's messages.
- `server.exe` and how the window starts, addresses and ends it; ports, environment variables, settings files; the files of the log and the diagnostics, byte for byte; package id, installer name, `KnowThings.exe` and the form of the tags.
- PowerShell for opening originals and for asking Windows about mapped drives and graphics cards.

Node is still needed for building `web/`, for reading documents in the keeper's program (`extract/`, kordoc), and for the checks and the packing scripts. None of it reaches a staff PC.

## Not decided here: one program for server and core

It would save a process and the JSON lines between the two. It would lose that the server outlives a crash in one of the core's native libraries and starts it again. The keeper would still need a second process ([ADR-016](ADR-016-keeper-updates.md)).

## Measured

Both servers in turn on the same PC, 2026-12-31, on made-up data with a stand-in for the core where only the server counts. Middle value of 9 starts and of 5 runs for the rest.

| | TypeScript | Rust |
|---|---|---|
| Reader: private bytes at rest | 93 MB | 2.5 MB |
| Reader: working set at rest | 87 MB | 11 MB |
| Reader: private bytes at their highest, first copy with a model of 400 MB and ten questions | 193 MB | 7 MB |
| Reader: processor time of the same | 5.4 s | 1.1 s |
| Reader: that first copy | 5.5 s | 3.5 s |
| Reader: start to the page | 319 ms | 81 ms |
| Reader: the server's own share of a search | 1.4 ms | 1.7 ms |
| Reader: the server's own share of a question | 9.8 ms | 10.7 ms |
| Reader: `server.exe` | 93 MB | 5.9 MB |
| Keeper: private bytes at rest | 59 MB | 2.3 MB |
| Keeper: start to the page | 582 ms | 35 ms |

The core is as large as before: up to 1.7 GB in the same run.

## Consequences

- Memory, start and size are better. Searching is not faster, as expected: the server's own share is up to 1 ms longer, which nobody notices beside the search itself.
- A new version of the MCP protocol is our own work instead of an update of a package.
