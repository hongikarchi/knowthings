# ADR-007 Settings of the search, chosen by a multi-objective search

Status: accepted, 2026-12-16 (the user, issue #14): these values are the core's starting values. The reading budget was then chosen by SPEC's rule on the named source, not by the reasoning below (ADR-011), and how it is filled was changed by ADR-012.

## Context

- `docs/SPEC.md` ("Answering a question", "Settings of the search") cuts each step by what is scarce in it, never by a score: the word and meaning lists by a number of documents, what the AI reads by a number of characters filled in the fused order, the sources shown by what the AI used, at most 10. Its starting values (200, 200, about 20,000 characters) came from ADR-005, where they were set by hand. Issue #14 asks for them to be chosen by measurement.
- The values are to be chosen on the made question set split into a tuning half and a judging half: the settings on the best trade-off between the share of answering documents that reach the AI and the time to answer are kept, the one within 30 seconds with the highest share is chosen, and every share carries its margin of error.
- ADR-005 measured on the old system's fixed 400-character windows. The reader cuts passages on line ends (ADR-004). Issue #15 asks whether the result holds with that cut.
- The repository is public: this record holds aggregate numbers only.

## How it was measured

| Item | Value |
|---|---|
| Corpus, formulas | as in ADR-005: handover corpus v0.7b, BM25F word list with project lift and copy folding, bge-m3 meaning list (question embedded by the 8-bit ONNX form of ADR-005 section 7, passages at full precision), reciprocal rank fusion |
| Question set | the made set (`data/questions/made-v1/`, outside git), split per question type with a fixed seed (20261216) into two halves of 203; the split is recorded beside the set. Each half holds 183 answerable questions (102 own words, 26 reusing wording, 30 name plus topic, 25 project facts) and 20 the archive cannot answer |
| First objective | share of the answerable questions whose answering document (or an exact copy or near-identical twin, as in ADR-005) has at least one passage inside the reading budget, that is, in what the AI reads |
| Second objective | time to answer = search time + the AI's time. Search time 0.3 s (ADR-005, CPU, 4 threads; the settings here barely change it). AI time first assumed as 10 s + 0.25 s per 1,000 characters, then measured (below) as about 14 s + 0.3 s per 1,000 characters. Both are linear in the characters read, so the front is the same under either; only the times printed beside it change |
| Tool | Optuna 5.1.0, TPE sampler, multivariate, multi-objective, 60 random start trials, seed 1; 800 trials on the tuning half; the old values were queued as the first trials at three budgets |
| Margins | bootstrap over the questions of a half, 4,000 resamples, 95% interval |

Settings searched, with their ranges:

| Setting | Range |
|---|---|
| Word list, documents | 20 to 400 (log scale) |
| Meaning list, documents | 20 to 400 (log scale) |
| Fusion constant | 1 to 100 (log scale) |
| Reading budget, characters | 8,000 to 40,000, step 1,000; each passage counts its text and a header line of project, file name and date |
| Filling the budget | 1, 2, 3 or 4 passages per document, going down the fused order until the next passage does not fit; or round by round (the first passage of every document, then the second, and so on) |
| Field weights | file name 1 to 10, folder 0.5 to 5, first line 0 to 3 (body 1) |
| Bigram weight | 0, 0.25, 0.5, 1 |
| Best-passage weight in the word score | 0 to 2 |
| Project lift, word list | 0 to 5 |
| Project lift, meaning list | 0 to 0.3 |

Fixed: BM25 k1 1.2 and b (0.75 body, 0.3 short fields), the year bonus, the passage order inside a document (rank fusion of word score and cosine, as in ADR-005).

## The front on the tuning half

15 of the 800 trials are on the front. Share of the 183 answerable tuning questions with the answering document inside what the AI reads; time with the measured AI figure:

| Characters read (mean) | Share | Documents read (median) | Time to answer, estimated |
|---|---|---|---|
| 7,800 | 83.6% | 18 | 16.8 s |
| 9,800 | 85.2% | 22 | 17.4 s |
| 10,000 | 86.9% | 22 | 17.5 s |
| 14,800 | 87.4% | 33 | 18.9 s |
| 16,800 | 89.6% | 38 | 19.5 s |
| 22,800 | 90.7% | 52 | 21.3 s |
| 27,800 | 91.8% | 63 | 22.8 s |
| 33,800 | 92.9% | 77 | 24.6 s |

- **One passage per document wins.** 99 of the 100 trials with the highest share fill the budget with one passage per document: reaching more documents pays more than reading more of each.
- The share keeps rising with the budget and flattens above about 30,000 characters (best trial at each budget: 87% at 10,000, 90% at 20,000, 92% at 30,000, 93% at 35,000 and at 40,000).
- The bigram weight 0.5 of ADR-005 is on almost every front point. The other weights vary along the front without a clear pattern; differences under about 2 points are within the noise of 183 questions (one question is 0.55 points).
- The old values (word and meaning lists 200, fusion constant 10, 30 documents with 2 passages each, about 25,300 characters) give 85.2% on the tuning half; the front gives about 91% at the same length.

## Judged on the judging half

The front points were rounded to one setting that changes only the budget: word list 100, meaning list 300, fusion constant 50, one passage per document, file name 3, folder 3.5, first line 1.5, bigram 0.5, best passage 1.4, project lift 1.6 (words) and 0.12 (meaning). Share with 95% interval on the 183 answerable judging questions:

| Setting | Characters read | Documents read | Share inside what the AI reads | Answering passage inside | Answering document in the first 10 |
|---|---|---|---|---|---|
| Old values (200, 200, 30 documents × 2 passages) | 25,500 | 30 | 87.4% [82.5–91.8] | 71.9% | 78.1% |
| Rounded setting, 10,000 | 9,800 | 22 | 80.3% [74.3–86.3] | 52.3% | 74.3% |
| Rounded setting, 20,000 | 19,800 | 45 | 88.5% [84.2–92.9] | 56.2% | 74.3% |
| **Rounded setting, 30,000** | **29,800** | **67** | **92.9% [89.1–96.2]** | **59.4%** | **74.3%** |
| Rounded setting, 40,000 | 39,800 | 90 | 94.0% [90.2–97.3] | 62.5% | 74.3% |
| Old weights and lists, 2 passages, 20,000 | 19,800 | 23 | 85.2% [79.8–90.2] | 70.3% | 78.1% |
| Old weights and lists, 2 passages, 30,000 | 29,800 | 35 | 88.5% [84.1–93.4] | 71.9% | 78.1% |
| Old weights and lists, 2 passages, 40,000 | 39,800 | 46 | 89.6% [85.2–94.0] | 73.4% | 78.1% |
| Front trial at 10,000 as found | 10,000 | 22 | 86.9% [82.0–91.3] | 54.7% | 79.8% |
| Front trial at 22,800 as found | 22,800 | 51 | 90.7% [86.3–94.5] | 58.6% | 75.4% |
| Front trial at 33,800 as found | 33,800 | 77 | 94.0% [90.2–97.3] | 61.7% | 73.8% |

"Answering passage inside" counts own-words and wording-reuse questions only (the ones made from a passage).

- The front holds on the judging half: every judged point is within its interval of its tuning value. The settings are not fitted to the tuning half's questions.
- At the same length, one passage over many documents beats two passages over fewer documents: 92.9% against 88.5% at 30,000.
- The price is the exact passage: with one passage per document the AI gets the very passage the question was made from less often (59% against 72%), though it gets the document more often. Where the answer sits in another passage of a document already read, the AI does not see it. This matters for the answer, not for the sources; see below.
- The order of the first 10 does not matter any more for the reader's main way: the AI reads all of the budget and chooses its sources.

## The AI as the chooser

Run once, for the rounded setting at 30,000 characters, on 40 answerable judging questions drawn per type with a fixed seed. Each call went through the signed-in Claude program (`claude -p`, model Sonnet, no tools, no MCP servers, its own system prompt: answer in Korean from the numbered sources, cite them, say so when they do not hold the answer, end with the sources used, at most 10). A further 7 calls at 10,000 characters measured how the time grows.

| Measure | Value |
|---|---|
| Answering document inside what the AI read | 36 of 40 |
| The AI cited the answering document, when it had it | 35 of 36 (97%) |
| Answering document among the cited sources, of all 40 | 35 (87.5%) |
| Sources cited per answer | median 3, at most 7 |
| Wall time per call, 30,000 characters (about 34,000 tokens in) | median 23.5 s, 95th percentile 31.4 s, slowest 45.5 s |
| Wall time per call, 10,000 characters (about 15,000 tokens in) | median 17.2 s |
| Of which the model's own processing (reported by the program) | median 6.4 s at 30,000, 5.7 s at 10,000 |
| Answers that said the sources do not hold the answer | 1 of 40 |

- Most of the call is the program starting and connecting (about 17 s at the median), not reading. From the two budgets, the AI's time is about 14 s + 0.3 s per 1,000 characters; issue #18 measures it properly and the front's times can be recomputed with that figure.
- With the search at 0.3 s, 30,000 characters answer in about 24 s at the median and 31 s at the 95th percentile; 40,000 would be about 27 s and 34 s.

## Decision

Proposed; the user decides.

| Setting | SPEC starting value now | Proposed |
|---|---|---|
| Word list | 200 documents | 100 |
| Meaning list | 200 documents | 300 |
| Fusion constant | (ADR-005: 10) | 50 |
| Reading budget | about 20,000 characters | 30,000 characters |
| Filling | the best passages of the documents, in their order | one passage per document, the best one, down the fused order until the budget is full |
| Field weights | file name 5, folder 2, first line 1, body 1 | file name 3, folder 3.5, first line 1.5, body 1 |
| Best-passage weight | 1 | 1.4 |
| Project lift | 2 (words), 0.1 (meaning) | 1.6 (words), 0.12 (meaning) |
| Bigram weight | 0.5 | 0.5 |
| Sources shown | what the AI used, at most 10 | unchanged |

Why 30,000 and not 40,000: SPEC's rule is the highest share within 30 seconds. At the median both fit; at the 95th percentile 30,000 is at the limit and 40,000 is over it, and 40,000 adds 1.1 points, inside the margin. A long text also gets its middle overlooked (SPEC), which these measurements do not test.

If this is accepted, SPEC's "Answering a question" takes the values above as its starting values and step 7 reads "the best passage of each document, in the fused order, until the reading budget is full".

## Passages cut on line ends (issue #15)

Every document was cut again: a passage closes at the first line end once it holds at least 400 characters; a line over 800 characters is cut at a space near 400; a short tail joins the passage before it. The passages were tokenized and indexed again, embedded again with full-precision bge-m3 on this PC's GPU (69 minutes), and searched with the question vectors of the 8-bit form. The same settings were then judged on the same judging half. Gold passages were carried over by their character spans in the document.

| | Old 400-character windows | Line ends |
|---|---|---|
| Passages | 1,592,230 (40 characters overlap) | 1,291,253 (none); ADR-004 counted 1,303,979 with its own cut |
| Length | 400 | median 421, 5th percentile 400, 95th percentile 549, longest 1,596 |
| Characters held | 623 million | 561 million |
| Passage word index with bigrams (FTS5) | 416 MB | 372 MB |
| Passage vectors as bytes / as bits | 1.63 GB / 0.20 GB | 1.32 GB / 0.17 GB |
| Database, ADR-005's estimate | about 3.7 GB | about 3.3 GB |

Share of the 183 answerable judging questions with the answering document inside what the AI reads, 95% intervals:

| Setting | Windows | Line ends | Line ends minus windows, paired |
|---|---|---|---|
| Rounded setting, 30,000 (proposed) | 92.9% [89.1–96.2] | 91.8% [87.4–95.6] | −1.1 points [−3.8, +1.6]; 2 questions gained, 4 lost |
| Rounded setting, 20,000 | 88.5% [84.2–92.9] | 86.9% [82.0–91.3] | −1.6 points [−4.4, +1.1] |
| Rounded setting, 40,000 | 94.0% [90.2–97.3] | 94.0% [90.2–97.3] | 0 |
| Old values (30 documents × 2 passages) | 87.4% [82.5–91.8] | 88.5% [84.2–92.9] | +1.1 points [−1.6, +3.8] |

- The result holds within the margin: every paired difference includes zero. Answering passage inside, at 30,000: 61.7% with line ends against 59.4% with windows.
- At the same budget a line-end passage is a little longer (421 against 400 characters), so 30,000 characters reach 63 documents instead of 67.
- Nothing in ADR-005 or in the settings above needs to change for the line-end cut. The database shrinks by about 0.4 GB.

## Consequences

- The AI reads about 30,000 characters, about 63 to 67 documents with one passage each, instead of about 20,000. The answer call costs about 1.5 times the tokens of SPEC's starting value.
- The reader shows the AI many short excerpts. Where an answer needs more than one passage of a document, the AI sees only the best one; the retry with wider words (SPEC) and the AI-program way of asking remain for those.
- The settings were tuned on made questions. They are searched again on the staff question set (SPEC, `docs/PLAN.md`).

## What stays unknown

- The real AI reading time on office PCs and in Codex (issue #18).
- Whether the AI's choice holds on more than 40 questions and with another model.
- Whether a long input makes the AI overlook what is in its middle; the 35 of 36 above say it rarely did at 30,000 characters.
- The staff question set.
