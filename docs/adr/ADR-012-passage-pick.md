# ADR-012 More passages of the first documents, and the AI may ask once for more

Status: accepted, 2026-12-16 (the user, issue #45): the first 3 documents get 5 passages each and the AI may ask once for more. Its share is the ask-for-more-only option's within chance (81.4% against 82.5%, 8 / 6 questions, p 0.79), it needs fewer AI calls (1.13 against 1.35 per question), and every answer came within 30 seconds.

## Context

- ADR-011 ran the core end to end: the answering document was inside what the AI reads for 89.6% of the 183 answerable judging questions, but the AI named it as a source for only 62.8%. For 36 questions the AI read the answering document, got a passage of it without the answer, and said the sources do not hold the answer (issue #45).
- The candidates are compared by the rule of SPEC "Settings of the search": the share of answerable questions whose answering document the AI names as a source; a candidate qualifies when at least 95% of its answers come within 30 seconds; pairs by McNemar's exact test on the same questions; the simplest candidate not more than 2 points below the best qualifying one is chosen.
- The repository is public: this record holds counts, rates and times only.

## How it was measured

| Item | Value |
|---|---|
| Database, settings | ADR-011's database; ADR-007's settings with a reading budget of 30,000 characters |
| Questions | the judging half of the made set: 183 answerable (102 own words, 26 reusing wording, 30 name plus topic, 25 project facts) and 20 unanswerable, the same questions for every candidate |
| Answering passage | the passage the question was made from, or a twin of it (only the 128 own-words and wording-reuse questions have one), carried over to the line-end passages by its character span |
| Answer call | Codex (`codex exec`, ADR-010's flags), one question after another; Claude Code (`claude -p`, ADR-010's flags) on the first 20 questions for the chosen candidate's time |
| Time | from the question to the checked answer: search, every AI call of the candidate (second call, the retry's word call and second search), the quote check |
| Baseline | ADR-011's Codex run at 30,000 characters (same code path; one best passage per document) |

## Diagnosis (no AI calls)

At 30,000 characters, the answering passage inside what the AI reads, by kind of question:

| Kind | Answering document read | Answering passage read |
|---|---|---|
| Own words (102) | 88.2% | 53.9% |
| Reusing wording (26) | 100% | 84.6% |
| Name plus topic (30) | 90.0% | – |
| Project facts (25) | 84.0% | – |

Of the 116 questions with a gold passage whose answering document was read, the passage was missed for 39. For those 39:

| Where the answering passage was | Questions |
|---|---|
| 2nd in its document's passage order | 14 |
| 3rd | 12 |
| 4th or 5th | 7 |
| 6th or later | 6 |
| Next to the handed passage | 12 |
| Its document among the first 5 of the fused order | 31 |

The passage is usually near the top of a document's order, and the document near the top of the fused order: the answer is one or two passages away, not lost.

## Cheap filter: the answering passage inside what the AI reads

Same 30,000 characters; 128 questions with a gold passage; McNemar against the baseline:

| Candidate | Document read (of 183) | Passage read (of 128) | Only baseline / only candidate, p |
|---|---|---|---|
| Baseline: best passage of each document | 164 | 77 | – |
| Passage order: meaning first, words on ties | 164 | 82 | 4 / 9, 0.27 |
| Passage order: words first, meaning on ties | 164 | 77 | – |
| First 3 documents 5 passages, the rest 1 | 163 | 99 | 0 / 22, < 0.001 |
| First 5 documents 3 passages | 162 | 94 | 1 / 18, < 0.001 |
| First 5 documents 5 passages | 160 | 101 | 1 / 25, < 0.001 |
| First 10 documents 3 passages | 159 | 96 | – |
| Neighbours: the chosen passage with the one before and after | 150 | 83 | 6 / 12, 0.24 (and 14 documents lost) |
| First 5 × 3 with neighbours | 147 | 91 | – |

- Neighbours cost more documents than they bring passages; the meaning-first order gains little. Neither went on to the AI.
- The reordering model on passages was not run: ADR-005 timed bge-reranker-v2-m3 on this PC's CPU at 24.8 s for 50 pairs (4 threads), and the passages of even the first 3 documents are about 50 pairs, so it cannot fit within 30 seconds on a PC without a graphics card.
- "First 3 documents, 5 passages" went on to the AI: nearly all of the gain with one document lost.

## End to end

Codex, 183 answerable and 20 unanswerable questions each:

| Candidate | Answering document named as a source (95% interval) | Within 30 s | Answer time median / 95th / slowest | AI calls per question | Unanswerable said so |
|---|---|---|---|---|---|
| Baseline | 62.8% [55.7–69.9] | 203 of 203 | 7.9 / 12.6 / 16.7 s | 1.00 | 20 of 20 |
| Retry with wider words when the AI says the sources do not hold it | 63.4% [56.3–70.5] | 203 of 203 | 10.1 / 20.3 / 26.5 s | 1.67 | 20 of 20 |
| First 3 documents 5 passages | 77.0% [70.5–83.1] | 203 of 203 | 8.3 / 14.2 / 17.2 s | 1.00 | 20 of 20 |
| **The AI may ask once for more of up to 3 documents** | **82.5% [77.0–88.0]** | 202 of 203 (one call failed) | 9.6 / 16.7 / 28.5 s | 1.35 | 20 of 20 |
| First 3 documents 5 passages, and may ask once for more | 81.4% [75.4–86.9] | 203 of 203 | 9.0 / 14.4 / 25.1 s | 1.13 | 20 of 20 |

Pairs (McNemar, 183 questions; only first / only second, p):

| | Retry | First 3 × 5 | Ask for more | First 3 × 5 and ask |
|---|---|---|---|---|
| Baseline | 1 / 2, 1.0 | 4 / 30, < 0.001 | 1 / 37, < 0.001 | 5 / 39, < 0.001 |
| First 3 × 5 | | | 4 / 14, 0.031 | 1 / 9, 0.022 |
| Ask for more | | | | 8 / 6, 0.79 |

By kind, answering document named (baseline → ask for more): own words 48 → 81 of 102, reusing wording 23 → 26 of 26, name plus topic 25 → 25 of 30, project facts 19 → 19 of 25. Questions where the AI read the answering document and said the sources do not hold it: 36 → 4.

**The rule chooses "the AI may ask once for more".** Every candidate qualifies. It is the best (82.5%) and the simplest of the two within 2 points of it; the combination is 1.1 points below (8 / 6 questions, p 0.79). Both are clearly better than more passages up front alone and than the baseline. The judging half is not enlarged: the choice does not rest on a difference near 2 points.

How it works: the AI's instruction lets it reply, instead of saying the sources do not hold the answer, with the ids of at most 3 sources it wants more of. The reader adds their next best passages (5 each, in the passage order of step 7, kept from the search) and asks again with the plain instruction, inside the same 30 seconds. In 71 of 203 questions the AI asked; quotes stayed checked (332 of 334 word for word, 2 removed and marked, as before).

Claude Code, the same rule, first 20 judging questions: answering document named 17 of 20 (Codex 16 of the same 20; Claude without the rule 10 of 20), answer in 8.1 s at the median, 12.9 s at worst, first text after 2.8 s, 9 of 20 asked for more, 20 of 20 within 30 s.

## Decision

The rule above picks the ask-for-more option alone; the user chose the combination instead, for the reasons in the status line.

- Step 7 of SPEC: the first 3 documents of the fused order get their 5 best passages, every further document its best passage, until 30,000 characters.
- Step 8 of SPEC: the AI may ask once for more passages of up to 3 of the documents it was given, and then answers in a second call within the same time limit.
- The numbers (3 and 5 up front; 3 documents and 5 passages each on request) are settings in `core/search/settings.json`. The passage order and neighbours remain settings of the core, off, for later measurement.
- The retry with wider words stays as SPEC has it (offered to the person), but it does not find the answering document more often on this set.

## Consequences

- About one question in eight makes a second AI call (1.13 calls per question on the made set).
- The slowest answer was 25.1 s against 16.7 s before: the second call eats into the 30 seconds, and the screen's fallback (sources without an answer) will be met more often on a slow day.
- The Claude Code timing sample was taken with the ask-for-more option alone, not the combination.
- The screen can say that the AI asked for more of a document; nothing in the contracts has to change, since a document's passages are already a list.
- The made set still falls short of the PRD's 90%: of the 34 answerable questions the chosen combination still misses, 20 never had the answering document read, and the rest the AI read and named other sources.
