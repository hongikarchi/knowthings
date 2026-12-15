# ADR-008 Kiwi and the 8-bit bge-m3 inside Rust give the study's results

Status: accepted, 2026-12-16 (the user, issue #16): Kiwi through a small binding of our own, not the kiwi-rs crate.

## Context

- The search study (ADR-005) split text with kiwipiepy 0.26.0 and embedded questions with bge-m3 as an 8-bit ONNX file in Python. The product's core is Rust (ADR-006), so both must give the same results there before the first search code (`docs/PLAN.md`, "Before the first code"; issue #16).
- ADR-006 named the `kiwi-rs` crate "at 0.1" and asked for two checks: the same word parts as kiwipiepy 0.26.0, and the same question vectors from the 8-bit model through ONNX Runtime in Rust.

## How it was measured

Same PC as ADR-005 (Intel Core Ultra 7 265K, Windows 11), Rust 1.98.1 (MSVC). Probe code only, deleted afterwards.

| Item | Value |
|---|---|
| Passages | 2,436 windows of 400 characters, up to 7 per project from 459 of the 507 projects of handover v0.7b, chosen at random (seed fixed). Each window split into non-empty lines and analysed line by line, as the study did |
| Python side | kiwipiepy 0.26.0 with kiwipiepy_model 0.26.0 (CoNg model), `Kiwi(num_workers=1).tokenize()` with its defaults, the study's own filter (tags starting with NNG, NNP, XR, SL, SH, SN, VV, VA; lower case; commas removed from numbers) and bigram rule |
| Rust side | `kiwi-rs` 2026.10.17 (the crate's current version; it no longer numbers 0.x) loading Kiwi's official v0.26.0 Windows library (`kiwi.dll`, 24 MB) and model (121 MB) from the Kiwi release; the same filter and bigram rule written in Rust |
| Compared | per passage, the ordered list of (word part, bigram); tags separately |
| Questions | the 406 made questions (`data/questions/made-v1/`) |
| Model | the study's 8-bit dynamic file (`int8pc`, 0.57 GB) and its `tokenizer.json`; Python reference vectors are the ones the study scored |
| Rust model side | `ort` 2.0.0-rc.15 (ONNX Runtime 1.31, downloaded by the crate and linked into the program), `tokenizers` 0.23.2; 4 intra-op threads, full graph optimization; output `sentence_embedding`, normalized |

## Findings

### Kiwi

| Check | Result |
|---|---|
| Model files | the v0.26.0 release model is byte-identical (SHA-256) to kiwipiepy_model 0.26.0, file by file |
| `kiwi-rs` as published, with Kiwi 0.26.0 | crashes while starting. It asks Kiwi for the name of all 256 tag ids; Kiwi 0.26.0 returns a bad pointer for id 127 (ids past 60 read outside its table). Restricting that loop to the real tags (0 to 59, 128 to 187) in a local copy fixed it |
| `kiwi-rs` default options, after the fix | 40.5% of passages identical |
| Options matching the study | 91.2% identical including tags; **100% identical word parts, in order**; bigrams identical in 2,433 of 2,436 passages (99.9%) |
| Remaining tag difference | kiwipiepy marks regular verbs and adjectives `VV-R` and `VA-R`, the C library plain `VV` and `VA` (307 tokens). Tags are not indexed, so word parts do not change |
| Remaining bigram difference | 3 passages, 10 bigrams: lines holding a private-use character outside the basic plane (U+F02xx, left by PDF fonts). `kiwi-rs` passes on Kiwi's UTF-16 positions as if they were character positions, so the probe cut the bigram text one place off after that character; Python's were right. Word parts are unaffected |
| Speed, one thread, all 2,436 passages | Rust 8.1 to 9.6 s, Python 9.5 s (the PC was fully loaded by other work, so only the order of size holds) |

Why the default options differ. kiwipiepy's `tokenize()` analyses with `URL | EMAIL | HASHTAG | MENTION | SERIAL | EMOJI | Z_CODA | OOV_CHR_MODEL` (match value `0x80013F`): its `oov_handling=None` turns on Kiwi's character model for unknown words, which keeps unseen compound nouns whole. `kiwi-rs`' default is `KIWI_MATCH_ALL_WITH_NORMALIZING` without the character model, which cuts those nouns into known pieces. The character model accounts for all of the 59% that differed; turning coda normalization on or off changed nothing on this sample.

Licences. Kiwi, its model and kiwipiepy are Apache-2.0 (checked at tag v0.26.0). Only the `kiwi-rs` crate is LGPL-2.1-or-later. Kiwi itself is loaded at run time from `kiwi.dll`, but the crate is Rust code and is compiled into our program. Shipping it means giving every recipient the means to rebuild the program against a changed `kiwi-rs` (our source or object files, the LGPL notice and text). The crate has one maintainer, 4 stars and its last change on 2026-10-17, and it is behind Kiwi 0.26.0 (the crash above).

What the core needs from Kiwi is small: create the analyser from a model folder, analyse a line with given options, read each token's form, tag, position and length, and free the result. Those are about ten functions of Kiwi's C header (`capi.h`), which ships with the release.

### The 8-bit model

| Check | Result |
|---|---|
| Token ids, Rust `tokenizers` against Python `tokenizers` 0.23.3 | identical for 406 of 406 questions |
| Question vectors, Rust against the study's Python vectors | cosine 1.000000 for every question (mean and lowest); largest difference in any number 1.6 × 10⁻⁷ |
| Against full precision | Rust and Python both mean 0.9874, lowest 0.9767, as ADR-005 section 7 recorded |
| ONNX Runtime | Rust 1.31 (inside `ort` 2.0.0-rc.15, still a release candidate), Python 1.32.0: same vectors |
| Load time | 2.6 s |
| Time per question, 4 threads, median / 95th percentile | Rust 58 to 66 ms / 95 to 115 ms; Python in alternating runs at the same time 48 to 98 ms / 170 to 286 ms. ADR-005 measured 32 ms in Python on an idle PC. The PC was fully loaded by other work throughout, so absolute times were not re-measured; Rust was not slower than Python under the same load |
| What the build ships | the program itself (27 MB, ONNX Runtime linked in) and `DirectML.dll` (19 MB), copied by `ort`'s default features although only the CPU is used |

## Decision

Proposed; the user decides.

1. **The meaning model: ADR-006 holds as written.** The 8-bit bge-m3 through `ort` and `tokenizers` gives the study's question vectors. Pin `ort` to the exact release candidate and turn off its DirectML part for the reader.
2. **Kiwi: ADR-006 holds for Kiwi itself, not for the `kiwi-rs` crate.** `common` calls Kiwi's C library (`kiwi.dll` 0.26.0, Apache-2.0) through a small binding of its own, instead of `kiwi-rs`. Reasons: the published crate crashes with Kiwi 0.26.0, its defaults differ from the study's, and it is LGPL while everything it wraps is Apache-2.0. The alternative is a fixed copy of `kiwi-rs` kept in the repository, which keeps the LGPL duty for every release.
3. **Fixed analyser settings,** written once in `common` and recorded in the database's `meta` (ADR-005) with Kiwi's version: match value `0x80013F` (the six patterns, `Z_CODA`, `OOV_CHR_MODEL`; no coda normalization), standard dialect only, no typo correction, the CoNg model of the same release. The build and the reader must use the same.
4. **Positions in one unit.** Kiwi counts positions in UTF-16 units; the binding cuts bigram text from the line in the same units (or converts them to characters), so characters outside the basic plane no longer shift it. Python's bigrams were the right ones in the 3 passages above, so this makes the Rust output equal to the study's there too.

What changes in ADR-006 once accepted: its consequence "`kiwi-rs` is at 0.1: before the first search code, check..." is answered here, and the Kiwi row of `core/` reads "Kiwi through its C library". The reader's install carries `kiwi.dll` (24 MB) and the model (121 MB, as ADR-005 counted).

## Consequences

- `common` holds about ten `extern "C"` functions over `kiwi.dll` and a test that a made-up sentence gives the expected word parts with the settings above.
- The install carries Kiwi's Apache-2.0 notice; no LGPL text is needed.
- Updating Kiwi means rebuilding the word index, since a new model can change word parts; the version in `meta` tells the reader which one the database was built with.
- `ort` is still a release candidate; moving to a stable 2.0 needs this vector check again (406 questions, cosine 1.000).
