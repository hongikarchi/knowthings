# ADR-006 Parts and languages

Status: accepted, 2026-12-16 (the user, issue #6). [ADR-015](ADR-015-server-and-core.md) moved the calls to the signed-in AI program from `server/` into `core/`. [ADR-022](ADR-022-server-in-rust.md) moves `server/` from TypeScript to Rust. [ADR-023](ADR-023-window-in-rust.md) moves `desktop/windows/` from C# to Rust.

## Context

- Two programs for Windows (ADR-002): the reader on every staff PC and the keeper's program on one PC. Both come from this repository.
- The search runs Kiwi, a meaning model and, on PCs with a graphics card, a reordering model (ADR-005); the database is one SQLite file (ADR-004).
- The keeper's program reads Korean office files and scans (by character recognition) and the text of drawings (PRD, Not in scope).
- Languages follow the code-manager skill's table (`references/languages.md`); a choice off the table is recorded here.
- The office's other desktop programs (Design System, AccountSwitch) are a local server with a React screen inside a small C# window, packed with Velopack and released on GitHub Releases.

## Decision

| Part | Does | Language | In which program |
|---|---|---|---|
| `core/` | word parts (Kiwi), word index, meaning vectors, reordering, quote check, writing the database. One workspace of crates: `common` (analyzer, model, table layout), `search`, `ingest` | Rust: long-lived core logic | `common` and `search` in the reader; `common` and `ingest` in the keeper's program |
| `server/` | the local server on `127.0.0.1`: the API for the screen and the MCP tools, calls into `core` and the signed-in AI program | TypeScript: the thin server | both |
| `web/` | the reader's screen and the keeper's screen | TypeScript, the web template | each program its own screen |
| `extract/` | text from HWP, HWPX, PDF, DOCX, XLSX, and character recognition of scans | TypeScript: `kordoc` reads Korean office files and recognises Korean scans locally, and exists only for Node. Off the table's rows, decided here | keeper's program only |
| `extract-dwg/` | text, multi-line text, block attributes and layout names from DWG | C#: `ACadSharp` reads DWG without a CAD program and is a .NET library; the office's `rhino-to-dwg` skill already uses it. Off the table's rows, decided here | keeper's program only |
| `desktop/windows/` | the window and the tray icon around the local server | C#, as in Design System and AccountSwitch | both |
| `contracts/` | the database layout and the API operations, written once | — | read by every part |

- Windows only.
- AI access follows the office rule (code-manager `references/ai-access.md`): one API, an MCP server over Streamable HTTP on `127.0.0.1` on a fixed port, and a skill. No CLI. The port and the tools are in SPEC.
- Releases: both programs on GitHub Releases, updated by Velopack, as Design System does. Whether this repository becomes public before the first release is still the user's to decide.

## Consequences

- A packing step must keep the keeper's parts out of the reader; the release checks the packed files.
- `kiwi-rs` is at 0.1: before the first search code, check that it gives the same word parts as kiwipiepy 0.26.0, which built the study's numbers.
- Before the extraction code, measure on a sample of the office's files: kordoc on HWP and scans, ACadSharp on old and new DWG with Korean text.
- The 8-bit meaning model must give the same vectors inside Rust (ONNX runtime) as in the study.
- Four toolchains (Rust, Node, .NET, and the checker's Node) on the developer's PC and in CI.
