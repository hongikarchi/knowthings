# core

The search core in Rust (ADR-006): `common` (Kiwi binding, word parts, meaning model, layout),
`ingest` (builds the database), `parts` (the packed form a reader's PC holds, ADR-020), `search`
(steps 1 to 9 of SPEC "Answering a question"), and `harness`, a command line that drives them
without a screen. Tunable numbers are in `search/settings.json`.

## What it needs

In one folder (here `data\build`, outside git):

| Path | What |
|---|---|
| `kiwi\kiwi.dll`, `kiwi\model\` | Kiwi 0.26.0 for Windows x64 and its model (ADR-008) |
| `model\bge-m3-int8.onnx`, `model\tokenizer.json` | the reader's 8-bit bge-m3 and its tokenizer |
| `model\fp32\model.onnx` (+ `model.onnx_data`) | full-precision bge-m3, only for building vectors |

Claude Code (`claude`) and Codex (`codex`) signed in, for the answer call.

## Keeper child

Prepare [both extractors](../extract/README.md) and keep the drawing command in the environment
as described there. From the repository root on Windows, with a writable local build folder:

```powershell
cargo build --manifest-path core/Cargo.toml --release -p ingest -p search --features ingest/gpu --target-dir core/target-gpu
core/target-gpu/release/ingest.exe $env:KNOWTHINGS_BUILD
```

Set `KNOWTHINGS_BUILD` to the build folder before starting the child.
Use [the keeper messages](../contracts/core.schema.json) on standard input and output. Set
`KNOWTHINGS_EXTRACT` to the absolute path to the Node entry point when starting elsewhere.
Keep `search.exe` beside the keeper for candidate lookup. The build folder and publication
folder must be separate from the folders being scanned. Use a separate build folder per archive.
An optional `knowthings-v1.sqlite` seeds the first update. Keep `working.sqlite` and
`cache.sqlite` together between runs. A preview leaves them alone. Diagnostics on standard
error include the count of new projects without cards. See [the update rules](../docs/SPEC.md#taking-the-database).

After building the keeper above, add compressed blocks to an existing publication once,
between updates. Use the folder containing [the pointer](../contracts/current.schema.json) as `$folder`. This leaves the pointer
and whole files unchanged. Subsequent updates publish both forms automatically.

```powershell
core/target-gpu/release/ingest.exe pack-current $folder
```

For offline maintenance only, with all readers and the keeper stopped (including suspended
sessions), `core/target-gpu/release/ingest.exe prune-packs $folder` rebuilds the keeper's
`pack-index.json` and removes packs referenced by no retained manifest. It keeps all
versions. See [the retention rule](../docs/adr/ADR-018-copy-by-blocks.md).

### Converting a layout 1 database

The keeper refuses a `working.sqlite` of layout 1. With the keeper stopped, convert it once
([why](../docs/adr/ADR-019-shared-passages.md)). The old files are only read, and the output folder
must hold no database yet:

```powershell
core/target-gpu/release/ingest.exe convert <old>\working.sqlite <old>\cache.sqlite $env:KNOWTHINGS_BUILD\kiwi <new folder>
```

Then put the new `working.sqlite` and `cache.sqlite` in the build folder in place of the old pair.
Text and vectors come from the old database. The next update embeds the passages left without a vector.

To give them their vectors without an update, fill the build folder, which must hold `model` too. A
second database of the same layout and model gives those it has for the same text and is only read;
the graphics card computes the rest. A stopped run goes on where it was:

```powershell
core/target-gpu/release/ingest.exe fill-vectors <build folder> [<other>\working.sqlite]
```

The GPU integration test uses made-up files. From `core`, set `KNOWTHINGS_TEST_MODELS` to the
absolute path of the local model folder containing `kiwi` and `model` on the worktree volume. Build the
`search` program that `ingest` starts, then run the test:

```powershell
cargo build --release --target-dir target-gpu -p search
cargo test --release --target-dir target-gpu -p ingest --features gpu --test keeper resume_with_real_models
```

## Running the harness alone

From `core\`:

```
cargo build --release -p harness                       # reader side, CPU only
cargo build --release -p harness --features gpu --target-dir target-gpu   # builder with DirectML

harness build <corpus dir> <build>\kiwi <out.sqlite> "import|<vectors.npy>|<order.tsv>"
harness build <corpus dir> <build>\kiwi <out.sqlite> "model|<model.onnx>|<tokenizer.json>|gpu|32"
harness ask <data> <build> <claude|codex|both> "<question>"
harness judge <data> <build> <questions dir> <budget> <none|claude|codex|both> <out.jsonl> [half] [first n]
harness report <out.jsonl> ...
harness vector-check <db> <build> <count> <cpu|gpu>
harness passages <data> <build> <questions dir> <gold spans.tsv> <budget> <out.jsonl>  # where the answering passage ranks (ADR-012)
harness recall <data> <build> <questions dir> <out.jsonl>                              # where the answering document ranks (ADR-013)
harness results <data> <build> <questions dir> <out.jsonl>                             # the whole search result of every question, to compare two searches
harness parts <db> <folder> <model.onnx> [anew]                                        # publishes the packed parts into a folder of this PC, going on from what is there (ADR-020)
harness receive <folder> <home>                                                        # receives the published parts into a folder of this PC, or goes on receiving (ADR-020)
harness small-model <model.onnx> <tokenizer.json> <questions dir> <out folder>         # the meaning model for office PCs, and whether it gives the same vectors (ADR-020)
```

`<data>` is the working database `<db>`. `<db>|<home>` searches the parts in `<home>` instead (quoted,
because of the bar); the working database then only says which document answers a question.
`<db>|<home>|<folder>|<part>` searches as a PC does on which the parts have arrived only up to
`<part>` (`first`, `scale`), and reads the rest from the folder they are published in.

`judge` appends one JSON line per question and skips questions already in the file, so a run
that stops can be started again. The Kiwi test runs when `KNOWTHINGS_KIWI_DIR` names the Kiwi folder.
