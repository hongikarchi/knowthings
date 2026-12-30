# ADR-004 The database is one SQLite file with a full-text index

Status: accepted, 2026-12-15 (the user, issue #8 and #10). ADR-005 adds the meaning vectors to this file; its "What changes in ADR-004" list amends this record. Its table layout is superseded by [ADR-019](ADR-019-shared-passages.md), and the whole file that each PC copied by [ADR-020](ADR-020-packed-parts-on-the-pc.md).

## Context

- The builder and the reader meet only through the database (ADR-002), so its engine and layout are the contract that is hardest to change later.
- The user doubted that SQLite suits search with ranking and asked whether PostgreSQL could be packed inside the reader and started when it loads (issue #8).
- Promises that bear on the choice (`docs/PRD.md`): an answer within 30 seconds on an ordinary PC, a change reflected within 24 hours with nobody doing anything, install by a non-builder in under 30 minutes, a read state and reason for every file, a project reached by any of its names.
- Code ranks by word match on terms we tokenize ourselves; a model may reorder the top candidates later (ADR-003). Vector search is not planned at the start.
- There is no staff question set yet. **Ranking quality could not be judged**; what follows measures speed, size, delivery and what each engine lets us do.

## How it was measured

One PC (Intel Core Ultra 7 265K, 20 threads, 31 GB RAM, NVMe disk, Windows 11, no GPU used), the handover corpus v0.7b, the same tokens and the same queries for every candidate.

| Item | Value |
|---|---|
| Corpus | 507 projects, 130,388 files, 73,584 documents with text, 562 million characters |
| Passages | 1,303,979, cut on line ends at about 400 characters, each with its byte offset |
| Tokens | kiwipiepy 0.26.0 (installed on Python 3.14 without trouble): content morphemes only (nouns, verb and adjective stems, roots, foreign words, numbers), lower case. No n-grams. 132 million tokens, 934 thousand distinct terms |
| Tokenizing the whole corpus | 328 s on 18 processes (2,977 CPU seconds). It is the same for every candidate and larger than any index build |
| Feeding tokens | space-joined tokens through each engine's whitespace-style tokenizer |
| Queries | 100 rare terms (in 5 to 50 passages), 100 middle terms (1,000 to 10,000), the 50 commonest (in 7% to 19% of all passages), 100 three-word, 100 project name plus topic word, 50 long questions of 12 words (3 of them common), filters by project and by a two-year date range, 200 known-item. Top 10 asked each time. DuckDB ran the first 30 of each group |
| Versions | SQLite 3.50.4 (current 3.55.0), PostgreSQL 18.3 (current 19.0), Tantivy 0.27.0, DuckDB 2.0.1, LanceDB 0.42.1. Current documentation was read on 2026-12-15 |

Limits of the measurement:

- Index builds partly ran at the same time, so build times are upper bounds.
- "Fresh process" is the first query of a new process after an attempt to drop the files from the Windows file cache; the drop could not be verified, and a start after a reboot was not measured.
- The office file server was not touched, so the speed of the share is not measured. Network-path behaviour was tried on a loopback path of this PC only.
- The 12-word questions and the PostgreSQL dump ran after the daily-change runs.

## Measured comparison

A: SQLite FTS5. B: PostgreSQL started as a child process, built-in full-text search (tsvector, GIN, `ts_rank`). C: Tantivy for the word index, SQLite for the relations. D: DuckDB with its `fts` extension. E: LanceDB, added because current documentation shows native BM25 with vectors.

Query time, warm, in milliseconds, median / 95th percentile:

| Query | A SQLite | B PostgreSQL | C Tantivy | D DuckDB | E LanceDB |
|---|---|---|---|---|---|
| Passages: rare word | 0.11 / 0.21 | 0.20 / 0.29 | 0.04 / 0.06 | 72 / 95 | 0.9 / 1.2 |
| Passages: middle word | 3.2 / 9.6 | 2.6 / 8.9 | 0.06 / 0.09 | 82 / 103 | 1.0 / 1.4 |
| Passages: common word | 57 / 95 | 138 / 187 | 0.49 / 0.86 | 123 / 147 | 1.0 / 1.4 |
| Passages: three words, any | 46 / 113 | 111 / 262 | 0.50 / 1.2 | 122 / 158 | 1.3 / 2.2 |
| Passages: three words, all | 2.0 / 10 | 41 / 140 | 0.09 / 0.62 | 100 / 125 | 1.1 / 1.7 |
| Passages: project name + topic | 4.8 / 38 | 58 / 152 | 0.11 / 0.55 | 99 / 133 | 1.1 / 1.5 |
| Passages: 12-word question | 241 / 354 | 816 / 1,116 | 2.1 / 3.1 | 159 / 222 | 4.6 / 8.3 |
| Passages: word within one project | 0.78 / 2.3 | 0.46 / 2.0 | 0.01 / 0.06 | 86 / 117 | 1.0 / 2.4 |
| Passages: common word within two years | 30 / 41 | 105 / 142 | 1.4 / 2.5 | 120 / 167 | 7.5 / 8.6 |
| Documents: common word | 11 / 17 | 94 / 124 | 0.09 / 0.14 | 75 / 95 | 1.2 / 1.6 |
| Documents: 12-word question | 47 / 88 | 352 / 419 | 0.29 / 0.42 | 71 / 101 | 1.3 / 1.6 |
| Documents: weighted fields (name 8, folder 3, project 3, body 1) | 26 / 51 | 220 / 300 | 0.35 / 0.56 | 293 / 347 | 2.3 / 3.3 |
| Fresh process: open | 1.5 | 420 (start the server, connect) | 5 | 62 to 72 | 3.5 |
| Fresh process: common word, passages | 331 / 364 | 575 / 600 | 5.6 / 6.0 | 476 / 505 | 35 / 36 |

The slowest single query of A in any group was 390 ms.

Build, size, change:

| Item | A SQLite | B PostgreSQL | C Tantivy + SQLite | D DuckDB | E LanceDB |
|---|---|---|---|---|---|
| Build after tokenizing | 53 s | 114 s | 30 s + 11 s for the relations | 69 s | 25 s |
| Size on disk | 1.77 GB: relations and passage text 1.13, passage index 0.33, document index 0.30 | database 3.23 GB; data directory 6.3 GB with its log | 0.56 GB index + 1.13 GB SQLite | 1.17 GB without the passage text | 0.99 GB without the passage text |
| Daily change: 300 documents out, 300 in (about 5,400 passages), word index only | 0.15 to 0.27 s; 48 to 65 MB of the file's 64 KB blocks differ, scattered | 2.9 s | 0.2 to 0.9 s; 3 to 16 MB of new files, old files untouched. 1 of 9 runs failed ("index writer was killed") and passed when repeated; cause not found | not measured; kept by triggers with `incremental = 1`, else a rebuild of 43 s | not measured |
| Added to the installer | about 1.6 MB | 146 MB (bin, lib, share; 50 to 68 MB zipped) | about 12 MB | not measured | 287 MB as a Python extension |

Delivery and running readers:

| Item | A SQLite | B PostgreSQL | C Tantivy | D DuckDB |
|---|---|---|---|---|
| Open through a network path | worked (read-only, and with `immutable=1`) | not possible: one server process owns a data directory | worked | worked |
| What reaches each PC | one file, 1.77 GB | a dump (856 MB; 105 s to dump, 55 s to restore here with safe-write off, 3.2 GB on disk after) or a stopped data directory (3.1 GB, same version only) | a folder of files plus the SQLite file | one file |
| Replace while a reader has it open | refused by Windows (delete and overwrite both fail); the reader keeps answering | each PC changes its own copy | allowed: segment files deleted and the index list replaced while open, the reader kept its snapshot | rename allowed |

Ranking, Korean, relations, vectors, risk:

| Item | A SQLite | B PostgreSQL | C Tantivy | D DuckDB | E LanceDB |
|---|---|---|---|---|---|
| Scoring | BM25, a weight per column; constants fixed; own ranking function only through the C interface | `ts_rank` is not BM25 (no corpus statistics); four weight classes. Positions above 16,383 are dropped, so long documents are scored wrongly. No document exceeded the 1 MB limit | BM25 per field with boosts; own scoring in Rust | BM25 through a SQL macro; no field weights (four calls were summed) | BM25, boosts across columns |
| Top 10 without scoring every match | no: time grows with the number of matches (0.1 ms rare, 57 ms common, 241 ms for 12 words) | no | yes (block-max WAND) | no; about 70 ms even for a rare word | yes |
| BM25 for B | — | `pg_textsearch` (PostgreSQL licence): Windows is build-from-source only. `pg_search`: no Windows, AGPL. `VectorChord-bm25`: AGPL or ELv2, Windows not mentioned. None was set up: no Windows binary exists to download | — | — | — |
| Our own tokens | yes, with no custom tokenizer: a contentless table fed space-joined tokens | yes (`simple` configuration, C locale kept Hangul) | yes (whitespace tokenizer or pre-tokenized input) | yes, after changing `ignore`; the default drops Hangul | yes (`whitespace`) |
| Filters | join or extra index terms | SQL | indexed fields | SQL | SQL-like filter |
| Relations | SQL | SQL | needs SQLite beside it | SQL | tables without joins; needs SQLite beside it |
| Known-item check, 200 documents: first / in top 10 | 161 / 188 | 168 / 196 | 175 / 195 | 28 / 30 of 30 | 179 / 195 |
| Vectors later | extension: `sqlite-vec` 0.1.9 (exact search; approximate search is alpha) or the SQLite team's `vec1` 0.8; both before 1.0 | `pgvector` 1.0.0, Windows is build-from-source | none; a second store | `vss`, persistence still experimental | built in |
| Licence, state | public domain; decades old | PostgreSQL licence; mature | MIT; 0.27.0, four releases in 2026 | MIT; 2.0.1 LTS | Apache-2.0; 0.42.1, before 1.0 |
| Bindings: Rust / TypeScript | `rusqlite` (bundled build has FTS5) / `better-sqlite3` (has FTS5); `node:sqlite` is a release candidate | `postgresql_embedded` / `embedded-postgres`, both download or bundle the server | native / none maintained | `duckdb` / `@duckdb/node-api` | `lancedb` / `@lancedb/lancedb` |

Checks on SQLite's relations: finding a 60-character quote in a document and returning its byte offset took 0.10 ms median, 3.7 ms at worst, 300 of 300 found; the read state of one file by its id 0.06 ms; a project's files counted by state 0.25 ms.

The known-item check is a sanity check, not ranking quality. The BM25 engines agree with each other: the top 10 of A and C share 85% to 98% in single-field queries.

## Decision

Proposed; the user decides.

- The database is **one SQLite file**. Its word index is SQLite's full-text index (FTS5) at two levels, documents and passages, fed with the terms our code produces.
- The builder writes each version under a new file name on the file server and then updates a small pointer file. It never changes a published file.
- The reader copies the current version to its own disk and opens it read-only. It does not search the file on the share.
- The word index is derived data and stays replaceable: if a measurement on the staff question set shows that search time or control over ranking falls short, only the word index moves to Tantivy (candidate C). The relations and the delivery stay as they are.

Why: on the whole corpus SQLite answered every query in under 0.4 s, against a promise of 30 s in which the AI call takes most of the time. It is one file that any SQLite tool can open, adds about 1.6 MB, has no process to start or repair, and has bindings for both languages the reader may use. The doubt is right in one respect: SQLite scores every matching row, and Tantivy was about 100 times faster. At this size the difference is 0.2 s per question.

## Consequences

- The reader needs about 1.8 GB of disk for one version, twice that while a new version arrives.
- A daily change reaches each PC as a whole new file unless a block-wise copy is written: 1.77 GB per PC per day. The speed of the share decides whether that is acceptable; it is not measured.
- A reader that is running during a refresh keeps its old file and switches when the new copy is complete. Windows refuses to replace an open file, so a version is a new file, never an overwrite.
- Search time grows with the corpus and with the number of words in a question. Twice the corpus or n-grams added to the terms roughly doubles it or more.
- The builder and the reader must use the same morphological analyzer and version; the database records which.
- Ranking in steps (project, then file, then passage) is several queries plus code; the engine does not do it.
- The layout below is the contract between builder and reader; it moves to `docs/SPEC.md` after the decision.

### Table layout (sketch)

| Table | One row is | Main columns |
|---|---|---|
| `meta` | a fact about this build | key, value: layout version, build time, analyzer name and version, counts |
| `project` | a project | project_id, folder name, name, start month, period, use, size, kind of client |
| `project_alias` | a name the office uses for a project | alias (normalized), alias as written, project_id, source |
| `card` | one field of a project's summary card | project_id, field, text, ids of the documents it rests on |
| `file` | every file of the archive, read or not | file_id (stable hash of its address), project_id, path, folder, name, extension, state (read, not read), reason (drawing, scan without text, duplicate, too large, error, no parser, empty), date, date precision |
| `document` | a file whose text was read | doc_id = file_id, project_id, date, kind, origin (ours, received, third party), pages, truncated at, character count |
| `passage` | a cut of a document | passage_id, doc_id, project_id, date, start byte, byte length |
| `passage_text` | the text of a passage, as extracted | passage_id, text. A document's text is its passages in order; quotes are checked against it |
| `document_index` | word index of a document | FTS5 without stored content: file name, folder path, project name and aliases, body. Row id = doc_id |
| `passage_index` | word index of a passage | FTS5 without stored content: body. Row id = passage_id |

- `passage` is kept narrow and apart from its text, so a filter on project or date does not read text pages.
- Both indexes are contentless with deletes enabled, so a document is removed by its id without the original terms.
- The token text is the builder's working data and is not shipped.

## Rejected

| Candidate | Reason |
|---|---|
| B PostgreSQL inside the reader | It can be packed and started (146 MB, 0.4 s), but its built-in ranking is not BM25 and was 2 to 9 times slower than SQLite on common words and long questions; the BM25 extensions have no Windows binaries; and a data directory cannot be read from the share, so every PC restores or replays its own 3.2 GB copy |
| B in-process build (PGlite) | Not measured. One connection, runs in WebAssembly; read-only open, size limit and speed are not documented. Same ranking limits as B |
| C Tantivy + SQLite | The best search engine measured, kept as the named next step. Not first: two stores to publish as one, no maintained TypeScript binding, an index only the library can read, one unexplained writer failure, and speed that the 30-second promise does not need yet |
| D DuckDB | Its full-text search is a SQL macro: about 70 ms even for a rare word, no field weights, no top-k. Nothing it does better for this job |
| E LanceDB | Fast and the only one with vectors built in, but before 1.0, a 287 MB library, and it still needs SQLite for the relations. Worth a new look if vector search is added |

## Open questions

- How fast is the office share? One timed copy of a 1.8 GB file from the file server to an office PC settles whether a whole-file copy per day is acceptable.
- Ranking quality waits for the staff question set (`docs/PRD.md`, Success).
- Whether terms include n-grams, as the first 알것 did: not measured; it enlarges the index and slows common-word queries.
- Extracting text from 130,388 files, the true cost of a full build, was not measured: the handover corpus already holds the text.
- Whether the reader's language has a Korean morphological analyzer as good as the one measured.
