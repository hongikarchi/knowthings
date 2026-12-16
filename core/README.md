# core

The search core in Rust (ADR-006): `common` (Kiwi binding, word parts, meaning model, layout),
`ingest` (builds the database), `search` (steps 1 to 9 of SPEC "Answering a question"), and
`harness`, a command line that drives them without a screen. Tunable numbers are in
`search/settings.json`.

## What it needs

In one folder (here `data\build`, outside git):

| Path | What |
|---|---|
| `kiwi\kiwi.dll`, `kiwi\model\` | Kiwi 0.26.0 for Windows x64 and its model (ADR-008) |
| `model\bge-m3-int8.onnx`, `model\tokenizer.json` | the reader's 8-bit bge-m3 and its tokenizer |
| `model\fp32\model.onnx` (+ `model.onnx_data`) | full-precision bge-m3, only for building vectors |

Claude Code (`claude`) and Codex (`codex`) signed in, for the answer call.

## Running the harness alone

From `core\`:

```
cargo build --release -p harness                       # reader side, CPU only
cargo build --release -p harness --features gpu --target-dir target-gpu   # builder with DirectML

harness build <corpus dir> <build>\kiwi <out.sqlite> "import|<vectors.npy>|<order.tsv>"
harness build <corpus dir> <build>\kiwi <out.sqlite> "model|<model.onnx>|<tokenizer.json>|gpu|32"
harness ask <db> <build> <claude|codex|both> "<question>"
harness judge <db> <build> <questions dir> <budget> <none|claude|codex|both> <out.jsonl> [half] [first n]
harness report <out.jsonl> ...
harness vector-check <db> <build> <count> <cpu|gpu>
harness passages <db> <build> <questions dir> <gold spans.tsv> <budget> <out.jsonl>   # where the answering passage ranks (ADR-012)
harness recall <db> <build> <questions dir> <out.jsonl>                                # where the answering document ranks (ADR-013)
```

`judge` appends one JSON line per question and skips questions already in the file, so a run
that stops can be started again. The Kiwi test runs when `KNOWTHINGS_KIWI_DIR` names the Kiwi folder.
