# ADR-011 The core in Rust builds the database and answers end to end; the reading budget is 30,000 characters

Status: accepted, 2026-12-16 (the user, issue #39). The build from the handover corpus is gone since 2026-12-31 (the user, issue #76): the keeper's updates make the database ([ADR-016](ADR-016-keeper-updates.md)).

The share of answering documents named below (62.8%) is from before the passage pick changed: ADR-012 raised it to 81.4%, and ADR-013 says why the document lists stay as they are.

## Context

- Milestone 5 (`docs/PLAN.md`, issue #39): before the screens, the real core in Rust builds the database from the corpus and answers the made set's judging half end to end, with no screen: search, the answer call and the quote check. AGENTS.md records this as an exception to the stages.
- The search settings come from ADR-007 (proposed, branch `knowthings_search-settings`), except the reading budget, which SPEC "Settings of the search" step 2 chooses end to end among 20,000, 30,000 and 40,000 characters (the coordinator's addition to issue #39 and issue #14).
- The repository is public: this record holds counts, rates and times only.

## What was built

`core/` is a Rust workspace (ADR-006), recorded in `structure.json` with its checks (clippy, tests).

| Crate | What |
|---|---|
| `common` | our own binding to `kiwi.dll` 0.26.0 loaded at run time (twelve C functions, UTF-16 positions, ADR-008's fixed settings); the word-part filter and the surface-bigram rule; bge-m3 through `ort` 2.0.0-rc.15 and `tokenizers` 0.23.2 (DirectML behind the feature `gpu`, for the builder only); the layout, read from `contracts/database.sql` at compile time; the byte form (per-vector scale to 127) and bit form (sign) of vectors |
| `ingest` | the builder: projects, aliases (folder, name, `names_v1`), cards from `cq` with the documents they rest on, every file with its read state and reason, documents, passages cut on line ends and widened to cover the text, both word indexes, vectors as bytes and bits, `meta` |
| `search` | steps 1 to 9: question, project score, word list in FTS5, meaning list (bit scan, then bytes), fusion, one best passage per document until the budget is full, project facts; the answer call (`claude -p` or `codex exec` with ADR-010's flags, 30-second limit from the question), the word-for-word quote check, one correction call, removed quotes marked. Every tunable number is in `search/settings.json` |
| `harness` | the command line that builds, asks and measures (`core/README.md`) |

Not built here: the server, the screens, the packing (they wait for the screens), and text extraction from the office's files (the handover corpus already holds the text).

## How it was measured

| Item | Value |
|---|---|
| PC | the ADR-004 PC (Intel Core Ultra 7 265K, 20 threads, RTX 5070 Ti, Windows 11), Rust 1.98.1. Other sessions ran on the PC at the same time |
| Corpus | handover v0.7b |
| Questions | the judging half of the made set (split `data/questions/made-v1/split-v1.json`, seed 20261216): 183 answerable, 20 unanswerable |
| Reader side | the 8-bit bge-m3 on the CPU with 4 threads; everything else of the search on one thread |
| Answer call | Codex (`codex exec`, ADR-010's flags), one question after another, for all three budgets (the user's Claude usage was tight). Claude Code (`claude -p`, ADR-010's flags, Sonnet) on the first 20 judging questions at the chosen budget, for its time |
| Gold | the gold document, an exact copy (same copy group) or a twin, as in ADR-005 |
| Margins | bootstrap, 4,000 resamples, 95%; pairs by McNemar's exact test |

## Results

### The database

| Item | Value |
|---|---|
| Rows | 507 projects, 127,565 files (macOS resource forks skipped by path), 73,584 documents, 1,291,253 passages |
| Passages | identical to the study's line-end cut: all 1,291,253 matched the study's spans by document and character offsets |
| Time | 15.8 minutes on 20 threads: text, word parts and both word indexes 905 s; vectors 17 s (imported, below); the rest writing and compacting |
| Size | 4.10 GB (ADR-007 estimated 3.3 GB; the split by table was not measured) |
| Vectors | the full build took the passage vectors the study made with bge-m3 on the GPU for the same passages. The Rust path was checked on 2,000 passages: full-precision bge-m3 through `ort` and DirectML gives the same vectors (cosine to the stored bytes: mean 0.9999, lowest 0.9997), at 79 to 92 passages a second, so the whole corpus would take about 4 to 4.5 hours this way against the study's 69 minutes in PyTorch on CUDA |

Files the corpus does not record are filled as follows, to be replaced by the real builder: `size_bytes` 0, `modified_at` the corpus' build time; a reason `render` is never given (the corpus cannot tell a render from a photograph), and files deferred as drawings get `no_reader`.

### The search alone, against the study's Python

Share of the 183 answerable questions whose answering document is inside what the AI reads; the Python column is ADR-007's judged line-end result for the same settings, paired question by question:

| Budget | Rust | Python (ADR-007) | Only Python / only Rust | McNemar p |
|---|---|---|---|---|
| 20,000 | 84.7% [79.2–89.6] | 86.9% | 4 / 0 | 0.13 |
| 30,000 | 89.6% [84.7–94.0] | 91.8% | 6 / 2 | 0.29 |
| 40,000 | 90.7% [86.3–94.5] | 94.0% | 7 / 1 | 0.07 |

- Rust is within the margin of the study at every budget, but 2 to 3 points lower each time. Two causes were found. The meaning list scans the bits and re-scores the best 5,000 passages as bytes (ADR-005's design), where the study scored every passage exactly: with 40,000 candidates Rust reaches 91.8% at 40,000 characters (2 questions back), at 2.6 times the search time, so 5,000 is kept. The word score is FTS5's `bm25()`, a weighted sum of per-column BM25 with b 0.75 for every column, where the study used BM25F with b 0.3 for the short fields; ADR-005 said the weights were to be tuned again in FTS5, and that was not done here.

Search time per question (CPU, 4 threads for the model):

| Budget | Median | 95th percentile | Slowest |
|---|---|---|---|
| 20,000 | 0.89 s | 2.0 s | 2.6 s |
| 30,000 | 1.13 s | 2.7 s | 3.6 s |
| 40,000 | 1.24 s | 3.0 s | 4.2 s |

Of a typical second: embedding the question 21 to 30 ms, the word list 60 to 150 ms, the meaning list about 275 ms (mostly reading 5,000 byte vectors one by one), picking passages 100 to 400 ms (a word-index query and the vectors of each document read). ADR-005 estimated 0.4 s; the remaining time is in SQLite reads that can be batched.

### End to end, and the choice of the reading budget

Codex, the same 203 questions at each budget:

| Budget | Answering document among the sources the AI names | Answers within 30 s | Answer time (search included), median / 95th / slowest | 30-second fallback |
|---|---|---|---|---|
| 20,000 | 57.9% [50.8–65.0] | 203 of 203 | 7.4 / 11.7 / 16.3 s | 0 |
| 30,000 | **62.8% [55.7–69.9]** | 203 of 203 | 7.9 / 12.6 / 16.7 s | 0 |
| 40,000 | 63.9% [56.8–70.5] | 203 of 203 | 8.2 / 13.5 / 18.3 s | 0 |

Pairs (McNemar, 183 questions):

| Pair | Inside what the AI reads: only first / only second, p | Named as a source: only first / only second, p |
|---|---|---|
| 20,000 / 30,000 | 0 / 9, 0.004 | 0 / 9, 0.004 |
| 20,000 / 40,000 | 0 / 11, 0.001 | 0 / 11, 0.001 |
| 30,000 / 40,000 | 0 / 2, 0.50 | 1 / 3, 0.63 |

**The rule chooses 30,000.** Every budget qualifies (all answers within 30 seconds); the best is 40,000 at 63.9%; 30,000 is 1.1 points below it, inside the 2 points; 20,000 is 6.0 points below and significantly worse.

Power: 183 questions cannot reliably tell 2 points apart. With 2 to 5% of questions differing between two budgets, a true difference of 2 points is found by McNemar's test at the 5% level about 25 to 40% of the time; 80% needs about 600 to 1,000 answerable questions, that is 400 to 800 more made questions and two to three thousand more answer calls. The 95% interval of the 30,000 to 40,000 difference is about −1 to +3 points, so a gain of more than 2 points at 40,000 is not ruled out. The judging half was **not** enlarged in this time box (writing the questions and the calls would take most of a day of the user's AI usage); this is left to the user (below).

Quotes and unanswerable questions (Codex):

| Budget | Quotes | Word for word | Corrected by the second call | Removed and marked | Unanswerable: said the sources do not hold it |
|---|---|---|---|---|---|
| 20,000 | 255 | 253 | 0 | 2 | 20 of 20 |
| 30,000 | 272 | 270 | 0 | 2 | 20 of 20 |
| 40,000 | 273 | 271 | 0 | 2 | 20 of 20 |

No unchecked quote reached the answer: the two per budget came from one answer to the same project-fact question at each budget, whose correction call did not find them either, so they were removed and marked.

### Why the end share is low

At 30,000, of the 183 answerable questions: 115 the AI read and named; 13 it read, answered, and named other sources; 36 it read and said the sources do not hold the answer; 19 it did not read. Own-words questions fare worst (47% named, against 76 to 88% for the other kinds).

- The program is not the cause: on the same 20 questions Claude named the answering document 10 times and Codex 11 times.
- Two passages per document instead of one changed nothing on 40 questions (24 against 23 named).
- The likely cause is the passage: ADR-007 found the answering passage inside what the AI reads for only about 60% of own-words questions, against about 90% for the document. Reading a document's wrong passage, the AI rightly says the sources do not hold the answer, and names nothing.
- ADR-007's one sample with Claude (40 questions) found 87.5%. Its instruction asked for the sources used without a `found` flag that empties them; the reader's instruction (ADR-010) asks for no sources when the answer is not there. The two numbers measure different instructions.

### Claude Code's time (issue #18's question)

On the first 20 judging questions at 30,000, with ADR-010's flags and no GPU build running: answer in 6.4 s at the median, 11.6 s at the 95th percentile, 14.7 s at worst, first text after 2.5 s; 19 of 20 within 30 s, and the 20th failed only because its JSON held a raw line break inside a string (the parser now accepts that). This is faster than issue #18's 8.1 s and Codex's 7.9 s here. The about 17 s of program start that the search-settings run saw came from that run itself: it called `claude -p` without `--safe-mode` and `--setting-sources ""`, so the person's settings, hooks and plugins loaded, and it ran while the GPU was embedding every passage.

## Where it differs from ADR-005 and ADR-007

| Point | ADR-005 / ADR-007 | Here | Why |
|---|---|---|---|
| Word score | BM25F, b 0.3 for short fields | FTS5 `bm25()` with column weights | the engine of ADR-004; 2 to 3 points of the gap above, to be tuned in FTS5 |
| Meaning list | exact scan in the study | bits, then 5,000 as bytes | ADR-005's design for the reader's memory and time |
| Passage vectors | PyTorch on CUDA | the same vectors, imported; the Rust path checked on a sample | DirectML in Rust is 4 to 5 times slower than the study's run |
| Passages | windows of characters | each stored passage runs to the next one, so the text is the passages in order (`contracts/database.sql`); the embedded text is the study's span, and the AI reads the passage with white space trimmed at both ends | the contract asks for no gaps |
| Search time | 0.4 s estimated | about 1 s at the median, 3 s at the 95th percentile | SQLite reads one row at a time |
| Year words | 올해 and 작년 fixed to 2026 | counted from the current year | |

## Decision (proposed)

- The core is accepted as the base for the reader and the keeper's program: it builds the database of the contract and answers within 30 seconds, every quote checked.
- The reading budget is 30,000 characters, chosen by SPEC's rule; with ADR-007's other values, in `core/search/settings.json`.
- The search keeps 5,000 bit candidates; the FTS5 weights are tuned again before the reader's milestone.
- Open for the user: whether to enlarge the judging half (about 400 to 800 more made questions) to tell 2 points apart, and whether the passage pick should be revisited (more passages of the first documents, or the retry with wider words), since that is where most answers are lost.

## What the screens must show

| Case | Seen here | Screen |
|---|---|---|
| No answer within 30 seconds | 0 of 609 with Codex, 0 of 20 with Claude | the ranked sources without an answer, saying the AI did not answer in time |
| The AI program failed or gave a broken answer | 1 of 20 with Claude (now parsed); Codex is the fallback | the sources, and that the answer could not be written |
| The sources do not hold the answer | 20 of 20 unanswerable, and 36 of 183 answerable | that the archive's passages do not hold it, the sources found, and the offer to try again with wider words |
| A quote not found word for word | 2 of 272 | the quote taken out, its sentence marked as not checked against the source |
| Database date | — | the date up to which the archive was read (`meta.read_up_to`) |

## Consequences

- The server reaches the core as a Rust library; how it is called from the TypeScript server is decided with the server.
- A full build on the keeper's PC with DirectML takes hours for the vectors; CUDA in `ort`, or batching by length, is to be tried before the keeper's milestone.
- The end measure on the made set (63%) is far below the PRD's 90%; whether real questions fare better is not known until the staff set exists.
