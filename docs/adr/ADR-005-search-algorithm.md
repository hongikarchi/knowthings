# ADR-005 Search fuses a word index with meaning vectors; the answer call chooses among 30 documents

Status: accepted, 2026-12-15 (the user, issue #10): words with structure, meaning vectors from bge-m3 with the question embedded by its 8-bit form, fused, the first 30 to one answer call; the AI widening only as the retry. Amended the same day (the user): on a staff PC that has a graphics card, bge-reranker-v2-m3 reorders the fused candidates before the answer call; a PC without one skips it. The vectors on a staff PC are superseded by [ADR-020](ADR-020-packed-parts-on-the-pc.md).

## Context

- The user corrected the order of work (issue #10): the search algorithm is planned first and the database is shaped to fit it. Whether meaning-based (vector) search is used is decided by measured search quality, not by how mature a tool is.
- The promise that matters here (`docs/PRD.md`, Success): the document that holds the answer is among the sources given with the answer, 10 at most, for at least 90% of the question set; an answer within 30 seconds on an ordinary office PC with no GPU.
- Decided before: two programs, the reader on office PCs without GPU and the database copied to its disk (ADR-002); code runs fixed steps and one AI call writes the answer (ADR-003). ADR-004 measured engines for speed, size and delivery and proposed one SQLite file; it could not judge ranking quality. Its speed, size and delivery numbers stand and are not repeated here.
- The user's direction: code does as much as possible, AI is used where it earns its place. If word matching alone does not reach the target, this record says what has to be added and what it costs.
- There is still no staff question set. Every quality number below is provisional.

## How it was measured

One PC (Intel Core Ultra 7 265K, 31 GB RAM, NVMe disk, Windows 11, RTX 5070 Ti used for building only). Every query-time number is CPU-only and limited to 4 threads unless said otherwise; an ordinary office PC is slower per thread by a factor that was not measured.

| Item | Value |
|---|---|
| Corpus | handover v0.7b: 507 projects, 73,584 documents with text, 64,328 distinct texts (12.6% of the documents are exact copies of another) |
| Passages | the old system's 1,592,230 chunks of 400 characters with 40 overlap, so that its stored vectors line up one to one. The new design cuts on line ends (ADR-004); this difference is not measured |
| Word parts | kiwipiepy 0.26.0 content morphemes (nouns, verb and adjective stems, roots, foreign words, numbers), lower case: 122 million tokens, 1.25 million distinct terms. Surface bigrams (two adjacent content word parts that touch, written as they stand in the text; the old system's scheme, written anew): 20 million more tokens, 0.57 million terms |
| Scoring engine | the study's own BM25 over sparse matrices (k1 1.2, b 0.75), so that every formula could be changed freely. Index size and query time were measured separately in SQLite FTS5 3.50.4 built from the same counts |
| Vectors | the old system's bge-m3 vectors, 1,024 numbers each: one per document (first 4,000 characters) and one per chunk. Re-embedding a sample here reproduced them (cosine 1.000). A second model, multilingual-e5-small (384 numbers), was run over all chunks for this study |
| Reorderer | bge-reranker-v2-m3 over the best passages of the first 25, 50 or 100 documents (two passages each, with project and file name in front), run on the GPU for quality and timed on CPU. bge-reranker-base as a smaller one |

Question sets, all run through every method:

| Set | Questions | Origin | Gold |
|---|---|---|---|
| made A-own | 204 | written for this study by an AI model from a sampled passage, in the asker's own words. 24% of a question's word parts occur in its passage | that document and passage |
| made A-reuse | 52 | same, deliberately reusing the passage's wording (55% overlap): contrast group | same |
| made B | 60 | short "project name or alias + topic" | one document |
| made C | 50 | a basic fact of a project (period, use, size, kind of client) | the project, and the documents its summary card cites |
| made D | 40 | not answerable from the archive | none |
| old 395 | 395 | found in the old program: 4 to 5 machine-made questions for each of 99 documents; one level names no project and is ambiguous by construction | one document |
| old 36 | 36 | found in the old program: human-asked, short (5 word parts against 15 in the made set), many of the kind "which projects did X"; 1 to 47 judged documents each | any judged document |

The made set and its README (how it was made, known biases) are in `data/questions/made-v1/`, outside git.

Scoring rules:

- A hit is the gold document, an exact copy of it, or a twin: a near-identical version (old document vectors at cosine 0.9 or more and 80% of distinct word parts shared) or a document holding a near-identical passage. 172 of the 406 made questions and 181 of the old 395 have a twin. Counting only the one gold document, the numbers on all made questions are about 4 points lower (more in the wording-reuse group); the order of the methods does not change.
- "Top 10" is the share of questions with a hit among the first 10 documents. "Made, all" is the 366 answerable made questions together. Passage level: the gold passage, or a twin of it, is among the passages that would be handed to the answer call.
- Weights were chosen from a coarse grid on these same questions, so they are tuned to them.
- Quality numbers for vectors come from an exact scan of the full-precision vectors. The bit scan proposed below keeps 98% of the exact first 10 and 89% of the exact first 100; its effect on the end result was not measured.
- The AI-written widening was made by Claude Sonnet, given the questions only, in batches.

## Measured comparison

### 1 to 4. The word index, and what each part adds

Share of questions with the answering document in the first 10, in percent:

| Method | A-own | A-reuse | B | C | Made, all | Old 36 | Old 395 |
|---|---|---|---|---|---|---|---|
| 1. BM25 on documents | 36 | 92 | 52 | 38 | 47 | 42 | 43 |
| 1. Documents plus their best passage | 41 | 88 | 57 | 34 | 49 | 36 | 47 |
| 2. + weighted fields (file name 5, folder 2, first line 1, body 1) | 46 | 92 | 60 | 50 | 55 | 36 | 48 |
| 2. + project step (names and aliases found in the question lift that project's documents) | 57 | 100 | 68 | 76 | 68 | 33 | 47 |
| 2. + year in the question | 57 | 100 | 68 | 76 | 68 | 33 | 47 |
| 2. + exact copies shown once: **word index with structure** | 59 | 100 | 68 | 76 | 69 | 33 | 48 |
| 3. + surface bigrams at weight 0.5 | 58 | 100 | 72 | 76 | 69 | 33 | 51 |
| 3. + surface bigrams at weight 1.0 | 55 | 100 | 72 | 74 | 67 | 33 | 53 |
| 4. + dictionary mined from the corpus (words that share passages) | 56 | 98 | 70 | 68 | 66 | 42 | 44 |
| 4. + words taken from the first results (feedback) | 55 | 100 | 62 | 64 | 64 | 39 | 44 |
| 4. + AI-written widening, one more AI call | 72 | 94 | 75 | 72 | 76 | 42 | 52 |

- **Wording decides.** The same passages are found 100% of the time when the question reuses their words and 59% when it does not. Word matching alone does not reach the target for people who ask in their own words.
- **The project step is the largest gain that costs nothing at query time**: the right project is ranked first for 74% of A-own, 95% of B and 88% of C questions (56%, 65%, 50% without it). Using only that project's documents (a hard filter) was worse than lifting them (56 against 57, and 90 against 100 on A-reuse). Adding AI-written project summaries to the names gave 3 more points on A-own.
- **Year and kind of document gave nothing measurable** on these sets (96 of the 256 passage questions carry a date). Words for a kind of document already match file names through the file-name weight.
- **Near versions.** Folding documents with the same file-name skeleton into one moved A-own +1, B +4 and C −6: not adopted for ranking.
- **Bigrams** help the old 395 (+3 to +5) and are neutral on the made set. They enlarge the word index by 20%: documents 267 to 325 MB, passages 347 to 416 MB in FTS5, with no measurable query time (30 against 29 ms, 177 against 179 ms).
- **Widening.** Both code-only ways lowered the result. The AI-written one (a second, small AI call given only the question: 8 terms on average) added 13 points on A-own and 7 on all made questions.
- Taking the best passage of a document from only the 3,000 best passages, as FTS5 would return them, changes nothing (58 against 59 on A-own).

### 5 and 6. Meaning vectors, fusion, reordering

First 10 / first 30 / first 50 documents, in percent. Fusion is reciprocal rank fusion of the structured word list with the passage-vector list; both lists carry the project step.

| Method | A-own | Made, all | Old 36 | Old 395 |
|---|---|---|---|---|
| Word index with structure (from above) | 59 / 71 / 74 | 69 / 79 / 82 | 33 / 53 / 61 | 48 / 59 / 61 |
| bge-m3, one vector per document | 57 / – / 72 | 58 / – / – | 36 / – / 58 | 34 / – / 46 |
| bge-m3, passage vectors | 55 / – / 75 | 58 / – / – | 50 / – / 72 | 41 / – / 58 |
| bge-m3, passage vectors with the project step | 70 / – / 87 | 71 / – / – | 50 / – / 75 | 42 / – / 58 |
| e5-small, passage vectors | 37 / – / 54 | 45 / – / – | 47 / – / 69 | 36 / – / 50 |
| Word index + e5-small, fused | 60 / 73 / 79 | 67 / 80 / 85 | 44 / 56 / 58 | 45 / 59 / 64 |
| **Word index + bge-m3 passages, fused (constant 10)** | **72 / 83 / 89** | **76 / 87 / 90** | **50 / 61 / 72** | **53 / 65 / 69** |
| same, fusion constant 60 | 68 / 81 / 89 | 71 / 83 / 90 | 47 / 61 / 72 | 48 / 62 / 67 |
| same + bigrams in the word list | 73 / 83 / 87 | 76 / 87 / 89 | 50 / 61 / 72 | 55 / 66 / 71 |
| Word index with AI widening, no vectors | 72 / 82 / 87 | 75 / 85 / 89 | 42 / 56 / 67 | 52 / 63 / 66 |
| Word index with AI widening + bge-m3, fused | 79 / 87 / 92 | 80 / 89 / 93 | 56 / 67 / 72 | 56 / 67 / 70 |

Reordering by bge-reranker-v2-m3 (first 10, percent; "pairs" is how many question-passage pairs are scored per question):

| Candidates | Pairs | A-own | Made, all | Old 36 | Old 395 |
|---|---|---|---|---|---|
| Word index only | 100 | 71 | 79 | 58 | 55 |
| Word index with AI widening | 100 | 83 | 86 | 58 | 58 |
| bge-m3 vectors only | 100 | 82 | 82 | 64 | 54 |
| Word index + e5-small | 100 | 76 | 82 | 56 | 57 |
| Word index + bge-m3 | 50 | 76 | 79 | 61 | 58 |
| Word index + bge-m3 | 100 | 82 | 85 | 69 | 61 |
| Word index + bge-m3 | 200 | 85 | 87 | 67 | 63 |
| Word index with AI widening + bge-m3 | 100 | 85 | 87 | 69 | 61 |
| Word index with AI widening + bge-m3 | 200 | 87 | 89 | 67 | 62 |
| Word index + bge-m3, reordered by bge-reranker-base | 50 | 76 | 78 | 61 | 54 |

- **Nothing reaches 90% in the first 10 on the made set.** The best that fits the reader's time is 76% (words + bge-m3) or 80% (with the AI widening call). The best measured at all is 89%, with 200 pairs of a reorderer that a PC without GPU cannot run in time (below).
- **Vectors earn their place**: +13 points on A-own in the first 10 and +15 in the first 50 over the word index, for questions in the asker's own words. Alone they are no better than words (58 against 69 on all made questions) and they lose the questions that quote the document.
- The smaller model does not: fused with words it adds 1 point on A-own in the first 10. Vectors of whole documents add nothing over passage vectors once fused.
- The old system's shipped mix (word index with bigrams, both vector lists, fusion) measured 53% on the old 395 by its own scoring; the proposed mix gives 50% by that scoring (one gold document) and 53% with twins; with 100 pairs reordered, 58% and 61%.

The answer call as the chooser. For 48 A-own questions, an AI model (Claude Sonnet) was given the question and the first 30 documents of the fused list, one passage each (about 13,500 characters), and asked for up to 10:

| Order | Answering document among the 10 | It is the first one |
|---|---|---|
| Fused order, cut at 10 | 79% | 44% |
| bge-reranker-v2-m3 over the same 30 passages | 77% | 44% |
| The AI model's choice (6.1 documents on average) | 85% | 81% |

The gold document was among the 30 for 85% of these questions: the model lost none that it was given. This is one sample of 48, with 12 questions read in one call.

Passage level, A-own: the gold passage is among the passages handed over for 62% of questions (first 10 documents, 3 passages each), 70% (20 documents, 3 each), 68% (30 documents, 2 each); with AI widening 71%, 75%, 75%. The document is found more often than the exact passage in it.

Questions the archive cannot answer (40): no score separates them. Keeping 95% of the answerable questions, a floor on the best word score catches 25% of the unanswerable ones, a floor on the best cosine 10%, a floor on the reorderer's best score 30 to 38%.

### Time, build cost, install and disk

Per question on CPU, median / 95th percentile:

| Step | Time |
|---|---|
| Split the question into word parts | 0.7 / 1.3 ms |
| Word index in FTS5: documents, 4 weighted fields | 29 / 78 ms (11 / 19 ms for the short human questions) |
| Word index in FTS5: best 3,000 passages | 179 / 483 ms (56 / 133 ms for the short human questions) |
| The same two with AI widening (19 terms instead of 12) | 53 / 114 ms and 287 / 594 ms |
| Embed the question, bge-m3 | 121 / 147 ms (8 threads: 92 / 128 ms); model loads in 2 s |
| Embed the question, e5-small | 13 / 16 ms |
| 1.59 million vectors, full numbers (6.5 GB in memory) | 273 / 328 ms |
| the same as one byte per number (1.63 GB), every vector scored | 944 / 1,046 ms |
| the same as one bit per number (204 MB), then the best 5,000 re-scored with the bytes | 29 / 39 ms; keeps 98% of the exact first 10 |
| Approximate index (2,048 cells, bytes), 64 cells read | 34 / 46 ms; keeps 87% of the exact first 10; built in 25 s |
| Reorder 50 pairs, bge-reranker-v2-m3 | 24.8 s (8 threads: 13.9 s; weights cut to bytes: 10.0 s, quality not measured) |
| Reorder 50 pairs, bge-reranker-base | 5.3 s (weights cut to bytes: 2.2 s, quality not measured) |

The proposed steps without the AI call take about 0.4 s at the median and under 1 s at the 95th percentile on this PC.

| Cost | Value |
|---|---|
| Splitting the whole corpus into word parts, with bigrams and fields | 437 s on 18 processes (4,408 CPU seconds) |
| Building one FTS5 index from the counts | 27 to 52 s |
| bge-m3 vectors for 1.59 million passages | 65 minutes on this GPU (406 passages a second). On CPU 2.4 passages a second: 38 minutes for a day's change of 5,400 passages, about 8 days for everything |
| e5-small vectors for 1.59 million passages | 10 minutes on this GPU |
| Added to the database | vectors as bytes 1.63 GB, as bits 0.20 GB; bigrams 0.13 GB |
| Added to the reader's install | bge-m3 weights 2.27 GB as they are; 0.57 GB as the 8-bit ONNX file proposed in section 7, its tokenizer 22 MB, a runtime for the model (54 MB for ONNX Runtime in the study's Python), the analyzer's model 121 MB |
| Added to the reader's memory | about 2.3 GB for the full model in PyTorch (1.5 GB in ONNX, 0.86 GB for the 8-bit file) and 0.2 GB for the bits |
| For comparison, e5-small | weights 0.47 GB, vectors 0.61 GB as bytes |

### 7. How the meaning vectors are made: from no model to bge-m3 (added 2026-12-15)

The user asked whether turning text into numbers needs a learned model at all, and questioned a 2.3 GB model on every office PC. Every way below was run through the same pipeline as the proposal: the structured word list fused with one meaning list (constant 10), the project lift on the meaning list, the first 10 and the first 30 documents. The project lift was tried at 0, at the proposal's 0.1 and at 0.1 scaled to each level's own spread of cosines; the best is shown. Levels 1 to 3 were also fused at a quarter and a half of the meaning list's weight, since a weak list can still help if it counts less.

Versions, checked on 2026-12-15: scikit-learn 1.10.0, gensim 4.4.0, model2vec 0.13.0, sentence-transformers 6.3.0, transformers 5.27.1, onnxruntime 1.32.0, onnx 1.23.2. Model revisions: `minishlab/blink-multilingual-64M` 6107aafa (MIT, 2026-11-17), `hotchpotch/bekko-static-embedding-v1` c18167b8 (MIT, 2026-09-14), `intfloat/multilingual-e5-base` (MIT), `ibm-granite/granite-embedding-311m-multilingual-r2` 44399559 (Apache-2.0, 2026-04), `BAAI/bge-m3` (MIT) and its own ONNX export.

Percent of the 366 answerable made questions with the answering document in the first 10 / first 30; own-words questions (A-own, 204); the 36 human questions of the old system:

| Level | Way | Alone, made | Fused, made | Fused, own words | Fused, old 36 |
|---|---|---|---|---|---|
| – | Word list with structure, no meaning list | – | 69 / 79 | 59 / 71 | 33 / 53 |
| 1 | No model: latent semantic analysis (word counts of our corpus, IDF, reduced to 300 numbers by SVD) | 22 / 30 | 61 / 74 at full weight, 69 / 79 at a quarter | 58 / 71 | 33 / 50 |
| 1 | the same with 1,000 numbers | 26 / 39 | 62 / 76 | 51 / 68 | 28 / 44 |
| 2 | Word table learned from our corpus (word2vec, 300 numbers per word), averaged | 35 / 46 | 63 / 76 at full weight, 70 / 78 at half | 60 / 71 | 31 / 47 |
| 2 | the same table used only to widen the question's words (nearest terms, weight 0.3) | – | 66 in the first 10 (word list alone 69) | 56 | 39 |
| 3 | Pretrained static table, blink-multilingual-64M (256 numbers) | 39 / 50 | 66 / 76; 69 / 79 at a quarter | 60 / 72 | 33 / 53 |
| 3 | Pretrained static table, bekko-static-embedding-v1 (1,024 numbers) | 44 / 56 | 67 / 79; 69 / 80 at a quarter | 60 / 73 | 33 / 56 |
| 3 | bge-m3 distilled into a static table (512 numbers), with and without our corpus's words | 24 / 31 | 61 / 74 | 52 / 64 | 31 / 47 |
| 4 | e5-small (118M parameters, measured before) | – | 67 / 80 | 60 / 73 | 44 / 56 |
| 4 | e5-base (278M) | 61 / 73 | 72 / 84 | 66 / 79 | 44 / 53 |
| 4 | granite-embedding-311m-multilingual-r2 (311M) | 64 / 73 | 75 / 86 | 69 / 82 | 47 / 61 |
| 5 | bge-m3 (568M), full precision | about 71 / – | 76 / 87 | 72 / 83 | 50 / 61 |
| 5 | bge-m3, half precision (fp16) ONNX | – | 76 / 87 | 72 / 83 | 50 / 61 |
| 5 | bge-m3, weights 8-bit in blocks (MatMulNBits) | – | 76 / 87 | 72 / 83 | 50 / 64 |
| 5 | **bge-m3, weights and arithmetic 8-bit (ONNX dynamic quantization, per channel)** | – | **77 / 87** | **74 / 83** | **47 / 58** |
| 5 | bge-m3, weights 4-bit in blocks | – | 74 / 86 | 70 / 82 | 50 / 58 |
| – | Word list with AI widening, no meaning list (measured before) | – | 75 / 85 | 72 / 82 | 42 / 56 |

In the smaller bge-m3 forms only the question is embedded by the smaller form; the passages keep the vectors the keeper built at full precision. The question vectors' cosine to full precision: fp16 1.0000, 8-bit blocks 0.9993, 8-bit dynamic 0.988 (lowest 0.977), 4-bit 0.961 (lowest 0.904). One question of the 36 is 2.8 points, so the 47 against 50 on the old 36 is one question. Static (calibrated) quantization failed to save the model (a serialization error of the 2.3 GB graph); ONNX Runtime's documentation recommends dynamic quantization for transformer models anyway.

What the reader PC carries, and what the keeper needs (CPU times on 4 threads; question time on the made questions, median):

| Way | File on the reader | Memory | One question | Vector per passage | Build of all passages | Inside a Rust program |
|---|---|---|---|---|---|---|
| Latent semantic analysis, 300 | table 0.22 GB | 0.27 GB | 0.7 ms | 300 numbers | 95 s on CPU, no GPU | yes: a table and our own analyzer |
| Word table from our corpus | table 0.22 GB | about 0.3 GB | about 1 ms | 300 numbers | 16 min training + 5 min on CPU (12 threads) | yes, same |
| blink-multilingual-64M | 0.26 GB (an 8-bit form 64 MB) | 0.41 GB | under 0.1 ms | 256 numbers | 19 s on CPU | yes, model2vec-rs 0.6.1 |
| bekko-static-embedding-v1 | 0.41 GB | under 0.4 GB | 1.9 ms | 1,024 numbers | 7 min on CPU | yes: a table and its tokenizer through the `tokenizers` crate |
| e5-base | 1.1 GB (8-bit form not measured) | 1.5 GB | 40 ms | 768 numbers | 31 min on this GPU | yes, ONNX through `ort`; fastembed-rs ships it |
| granite-embedding-311m-multilingual-r2 | 1.25 GB; its own 8-bit ONNX 0.31 GB | – | 40 ms; 8-bit ONNX 18 ms | 768 numbers | 68 min on this GPU | yes, ONNX through `ort` (an 8-bit ONNX ships with it) |
| bge-m3 full precision, ONNX | 2.27 GB | 1.50 GB | 78 ms | 1,024 numbers | 65 min on this GPU | yes, ONNX through `ort` |
| bge-m3 8-bit blocks | 0.61 GB | 0.97 GB | 110 ms | same | same | yes |
| **bge-m3 8-bit dynamic** | **0.57 GB** | **0.86 GB** | **32 ms** | **same** | **same** | **yes** |
| bge-m3 4-bit blocks | 0.46 GB | 0.82 GB | 81 ms | same | same | yes |

The tokenizer of bge-m3 adds 17 MB. `ort` is at 2.0.0-rc.15 (no stable 2.0 yet), bundling ONNX Runtime 1.31; `tokenizers` 0.23.2. A day's change (about 5,400 passages) costs seconds for levels 1 to 3; the tables of levels 1 and 2 are learned from the corpus and would be relearned now and then, not daily. For bge-m3 a day's change on CPU stays as measured before (about 40 minutes at full precision; the 8-bit form's passage speed was not measured, and passages are kept at full precision on purpose).

Why each level does or does not work, in one sentence:

- No model (latent semantic analysis): it only knows which words appear together in our documents, so it finds what the word list already finds, only more blurred.
- A word table learned from our documents: it learns which words are used alike, but a question becomes the average of its words, and the average washes out what is actually asked; used to widen the question it brings in neighbours that drift off topic.
- Pretrained static tables: they carry a large model's knowledge of single words, but every word has one fixed meaning whatever the sentence, so a question is still a bag of words.
- Mid-size neural models: they read the whole sentence; e5-base recovers about half of what bge-m3 adds and granite nearly all of it.
- bge-m3 in a smaller form: the same model with its numbers rounded to fewer digits; the result does not change.

What this changes in the proposal: an AI model that reads the whole sentence is needed for the meaning list to add anything (levels 1 to 3 add nothing over the word list with structure, and at full weight they lower it). It does not need to be 2.3 GB: the reader carries bge-m3 as an 8-bit ONNX file of 0.57 GB that answers in 32 ms and needs 0.86 GB of memory, with the same result. The keeper keeps building the passage vectors with full-precision bge-m3 on a GPU.

granite-embedding-311m-multilingual-r2 comes within one point (75 / 86 against 76 / 87) with 768 numbers per passage, which would make the passage vectors a quarter smaller in the database; its 8-bit file was timed but not scored, and switching models means re-embedding all passages (68 minutes on this GPU). bge-m3 stays proposed because its vectors already exist and its 8-bit form was scored end to end. A Korean-tuned e5-small (`dragonkue/multilingual-e5-small-ko-v2`) was started and stopped at the time box: not measured.

## Decision

Proposed; the user decides.

The reader ranks by words and by meaning, fuses the two, and hands the first 30 documents to the one AI call, which chooses and cites at most 10. No model reorders on the reader's PC.

Why: words with structure find 69% of the made questions in the first 10 and 79% in the first 30; with bge-m3 passage vectors 76% and 87%, in 0.4 s. The first 30 is the number that counts, because the answer call reads them all and lost none in the sample, where a local reorderer needs 25 s for a smaller gain. The 90% target is not reached on the made set: 87% of the answering documents reach the answer call, 89% with the widening call. Whether the real questions do better or worse is not known.

### The steps, from the question to the passages

| Step | What code does | Measured reason |
|---|---|---|
| 1. Read the question | Content word parts and surface bigrams, the same analyzer and version as the build. Years: four digits, two digits before 년, and 올해, 작년, 재작년 counted from today | 0.7 ms |
| 2. Project step | For each of the projects, a name score P (formula below) from the names and aliases the office uses. No AI | right project first: 56% to 74% (A-own), 50% to 88% (C) |
| 3. Word list | The 200 best documents by W (below), exact copies folded into one | 69% in the first 10 |
| 4. Meaning list | The question is embedded with bge-m3 as an 8-bit ONNX file (section 7); all passage vectors are scanned as bits, the best 5,000 re-scored as bytes, the best 1,000 kept and scored by V (below); a document takes its best passage; 200 documents | 32 ms to embed, 29 ms to scan; alone 71% in the first 10 with the project step |
| 5. Fuse | F(d) = 1/(10 + rank in the word list) + 1/(10 + rank in the meaning list); a document missing from a list gets nothing from it. Keep 30 | constant 10 against 60: 76 against 71 in the first 10 |
| 6. Pick passages | In each kept document, passages are ordered by 1/(10 + rank by word score), only if a word matched, + 1/(10 + rank by cosine). Two passages per document, with project, file name and date in front; about 24,000 characters in all | gold passage handed over for 68% of A-own |
| 7. Project facts | When step 2 finds a project (P at least 8), its basic facts are added to what the answer call reads | C questions are about the project, not a document |
| 8. Answer | One AI call reads the 30 documents' passages, answers, and names at most 10 sources. Code checks every quote word for word (ADR-003) | the model kept every answering document it was given: 85% against 79% for the fused order |

Formulas, with the weights as measured:

- Name score of project j: P(j) = Σ over the question's word parts t that occur in a name or alias of j of ln(1 + (N − n_t + 0.5)/(n_t + 0.5)), where N is the number of projects and n_t the number of projects whose names hold t; plus 6 + 0.5 × length when a whole name or alias of at least 3 characters occurs in the question with spaces and punctuation removed.
- Word score of document d, for documents matching at least one word part: W(d) = BM25F(file name × 5, folder path × 2, first line × 1, body × 1; k1 1.2; b 0.75 for the body and 0.3 for the short fields) + 0.5 × BM25 of the body's bigrams + the best passage score of d (BM25 of the passage + 0.5 × BM25 of its bigrams) + 2 × P(project of d) + 3 if the document's year is a year of the question.
- Meaning score of passage p: V(p) = cosine(question, p) + 0.1 × min(P(project of p), 30)/30 + 0.03 if the year matches.

FTS5's `bm25()` with a weight per column is the nearest built-in form of the field formula; the weights are to be tuned again in it.

How the cases in the brief are handled:

| Case | Handling |
|---|---|
| Words that differ but mean the same | by the meaning list. No dictionary: both code-only ways lowered the result |
| Dates | the year adds to both lists; a document without a date is neither lifted nor dropped. Unproven on this set, kept because it costs nothing |
| Kinds of document | no rule. The file-name field carries the words people use for a kind of document |
| Exact copies | grouped at build time by a hash of the text with spaces normalized; one of a group is ranked, the others are listed under it as other places of the same document |
| Versions | ranked as separate documents; shown as related versions of a source (same project, same file-name skeleton). Not folded |
| A project asked by any of its names | step 2. A hard filter on the project is not used |
| Nothing found | code never refuses by score. With no candidate at all it says so without calling AI. With weak signals (best passage word score under 21.5 and best cosine under 0.54; 5% of the answerable questions fall under each) the answer call is told so. When the answer call reports that the passages do not hold the answer, the reader offers to try again with wider words: one small AI call that writes about 8 other terms for the question, added to the word query at weight 0.6 |

### Database layout

One SQLite file still fits; nothing has to stand beside it. No vector extension is needed: the reader loads the bits into memory at start and scans them in its own code, then reads the byte vectors of the best 5,000 by id.

| Table | One row is | Columns, and what changes from ADR-004's sketch |
|---|---|---|
| `meta` | a fact about this build | as in ADR-004, plus the embedding model's name and version, the vector length and how the bytes and bits were made |
| `project`, `project_alias` | a project; a name the office uses for it | as in ADR-004. The aliases are read by step 2 in code; they are no longer a column of the word index |
| `card` | a basic fact of a project | as in ADR-004; read by step 7 |
| `file` | every file of the archive | as in ADR-004 |
| `document` | a file whose text was read | as in ADR-004, plus `copy_group` (documents with the same text) and `version_group` |
| `passage`, `passage_text` | a cut of a document; its text | as in ADR-004 |
| `document_index` | word index of a document | FTS5 without stored content. Columns: file name, folder path, first line, body, body bigrams. 325 MB measured |
| `passage_index` | word index of a passage | FTS5 without stored content. Columns: body, body bigrams. 416 MB measured |
| `passage_vector` | the meaning vector of a passage | passage_id, 1,024 bytes. 1.63 GB |
| `passage_bits` | the same vectors as bits, in blocks | first passage_id of the block, bits of 4,096 passages. 0.20 GB, read once at start |

Size: about 3.7 GB (ADR-004's 1.77 GB + bigrams 0.13 + vectors 1.83).

What changes in ADR-004:

- "Vector search is not planned at the start" no longer holds.
- The file is about twice as large, so everything ADR-004 says about copying a whole new file to every PC each day counts double.
- The word index gains a first-line column and bigram columns and loses the project-names column.
- Its open question on n-grams is answered: bigrams, at half weight, for 0.13 GB.
- Its engine choice stands. The word index took 0.2 s at the median and 0.5 s at the 95th percentile for 12-term questions here, inside the budget; Tantivy stays the named next step.

## Consequences

- The reader carries a 0.57 GB model (bge-m3 as 8-bit ONNX, section 7) and needs about 1.1 GB of memory for it and the bits.
- The first build of the vectors needs a GPU on the keeper's PC (65 minutes against 8 days). A day's change can run on CPU in about 40 minutes.
- The builder and the reader must use the same analyzer, the same embedding model and the same way of cutting vectors to bytes and bits; the database records all three.
- The answer call reads about 24,000 characters per question instead of the passages of 10 documents. Its cost and its time in the signed-in AI program are not measured.
- The made set says the 90% target is missed by 3 points at the answer call's input, and by more in the reader's own order (76% in the first 10). The source list a person sees is what the answer call cites; the reader's own order is only what a plain document search without an answer would show.
- The exact passage is harder to find than the document: for about a third of own-words questions the answer call would get the right document but not the passage the question was made from.

## Rejected

| Candidate | Reason |
|---|---|
| Word index only | 69% in the first 10 and 79% in the first 30 on the made set; 59% for own-words questions. The cheapest to build and install, and what remains if the model is too heavy for office PCs |
| Word index + AI widening on every question, no vectors | 75% and 85%: close to the proposal without a model on the PC, but two AI calls for every question. Kept as the retry |
| The small embedding model | adds 1 point to the word index on own-words questions |
| Vectors alone | lose the questions that quote the document (85% against 100%) and the project facts |
| Whole-document vectors beside passage vectors | no gain once fused |
| A reorderer on the reader's PC | bge-reranker-v2-m3 needs 25 s for 50 pairs; the smaller one takes 5 s and reaches 78% on all made questions, against 76% for the fused order alone. On a PC with a GPU, 100 pairs of the large one would add 9 points |
| A dictionary mined from the corpus, feedback words | both lowered the result |
| Filtering to the named project; folding versions | measured worse or mixed |
| Refusing by score | no score separates unanswerable questions |
| An approximate vector index | no faster than the bit scan and loses 13% of the exact first 10 |

## What stays unknown

- The real questions. The made questions are long, specific and written by a model that saw the passage; the human questions of the old system are a third as long, and every method is 20 to 35 points lower on them, though their gold is of another kind. All weights here are tuned to the made set.
- The answer call as chooser: one sample of 48 questions with one model. Whether Claude and Codex, signed in on a PC, choose as well among 30 documents, how long they take and what it costs.
- Time on a real office PC, and whether its memory holds the model.
- The 8-bit model was measured in Python's ONNX Runtime; in a Rust program through `ort` it should give the same vectors, not checked. Whether the analyzer runs in the reader's language.
- Passages cut on line ends instead of fixed windows, and vectors made for them.
- A wider or smarter passage pick, since the passage is found less often than the document.
- Mail and other kinds the old system left out of its vectors behave as measured here only as far as they are in v0.7b.
- The 40 unanswerable questions were not checked against the whole archive.
