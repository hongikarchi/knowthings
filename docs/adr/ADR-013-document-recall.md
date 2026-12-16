# ADR-013 Document recall: no change to the lists, the fusion or the project lift

Status: accepted, 2026-12-16 (the user, issue #47): the search settings stay as they are and only the diagnosis tool is kept. Milestone 5 closes at 81.4% on the made set; the PRD's 90% is judged on the staff questions of the beta.

## Context

- After ADR-012 the AI names the answering document for 81.4% of the 183 answerable judging questions. Of the misses, about 20 never had the answering document in what the AI reads (issue #47).
- Candidates are judged by the rule of SPEC "Settings of the search"; they are first filtered on the intermediate measure, the answering document inside what the AI reads. The AI can only name a document it read, so that measure is the ceiling of the end measure.
- The repository is public: this record holds counts, rates and times only.

## How it was measured

ADR-011's database, the settings of `core/search/settings.json` after ADR-012 (30,000 characters, the first 3 documents with 5 passages), the 183 answerable judging questions. No AI calls. The harness's `recall` command records, per question, where the answering document (or an exact copy) ranks in the word list, the meaning list and the fused order, whether it is read, whether a version of it is read, and whether step 2's best project is the answering document's.

## Diagnosis

163 of 183 answering documents are read; 20 are not. Every answering document is in the database.

| Item | Missed (20) | All (183) |
|---|---|---|
| Own-words questions | 13 | 102 |
| Name plus topic | 3 | 30 |
| Project facts | 4 | 25 |
| Reusing wording | 0 | 26 |
| Step 2's best project is the right one | 14 | 111 |
| A version of the answering document is read instead | 1 | – |

Where the missed answering documents rank (0 is first; the AI reads about 54 documents at the median):

| List | Under 50 | 50 to 99 | 100 to 299 | 300 to 999 | Not in the list |
|---|---|---|---|---|---|
| Fused order, current lists | – | 5 | 4 | – | 11 (in neither list) |
| Word list, 1,000 kept | 1 | 6 | 5 | 3 | 5 |
| Meaning list, up to 1,000 kept, from the best 5,000 passages | 4 | – | 4 | 5 | 7 |

- The project step is not the main cause: it picks the right project for 14 of the 20.
- Copies and versions are not the cause: a version replaced the answering document once.
- With the current lists (100 by words, 300 by meaning), 11 of the 20 are in neither list, 8 in only one, and 1 in both. A document that only one list holds gets at most half the fusion score of one at the top of both, and these ended below what the AI reads.
- Longer lists do hold 19 of the 20, but too deep to be read.

## Candidates, on the intermediate measure

Answering document inside what the AI reads, of 183; McNemar against the current settings:

| Candidate | Read | Only current / only candidate | p |
|---|---|---|---|
| Current settings | 163 | – | – |
| Fusion constant 10 | 162 | 2 / 1 | 1.0 |
| Fusion constant 20 | 161 | 3 / 1 | 0.63 |
| Project lift on the meaning list 0.3 | 164 | 0 / 1 | 1.0 |
| Project lift on the meaning list 0.6 | 163 | 1 / 1 | 1.0 |
| Project lift on the word list 3 | 166 | 0 / 3 | 0.25 |
| Project lift on the word list 5 | 165 | 3 / 5 | 0.73 |
| Fusion constant 20 and meaning lift 0.3 | 164 | 1 / 2 | 1.0 |
| Larger lists before fusion (1,000 and 1,000, meaning from 5,000 passages) | 161 | 3 / 1 | 0.63 |
| Exact re-score of 40,000 passages instead of 5,000 | 163 | 2 / 2 | 1.0 |
| Two more lists inside the named project (words and meaning), 50 documents each | 165 | 4 / 6 | 0.75 |
| The same, 100 documents each | 166 | 4 / 7 | 0.55 |
| The same with word lift 3 | 165 | 5 / 7 | 0.77 |
| A third list from one vector per document (the old system's whole-document bge-m3 vectors), 100 documents | 164 | 2 / 3 | 1.0 |
| The same, 300 documents | 164 | 2 / 3 | 1.0 |
| One passage per document (ADR-012 undone, more documents read) | 164 | 0 / 1 | 1.0 |

- No candidate gains more than 3 questions net (1.6 points), and all differences are within chance. Ten of the 20 misses are reached by at least one candidate and ten by none; the candidate that reaches most reaches 7 and loses 4 others.
- The word lift of 3 gains 3 and loses none, the best of the candidates. Picked as the best of 15 tries, with p 0.25, it is no evidence of a real gain.
- ADR-011 found that the exact re-score of 40,000 passages gained 2 questions at 40,000 characters with one passage per document; with the settings now in use it gains nothing.
- Widening the question only when the lists disagree was not run: it is the retry of ADR-012 moved earlier, and that retry, run on exactly the questions the AI could not answer, found 2 answering documents and lost 1.
- None was run with the AI. No candidate raises the ceiling by 2 points, the difference the office treats as the same, so the current settings stay as the simplest choice. This is a judgement from the intermediate measure, not an end-to-end result.

## Decision

- No change to the word list, the meaning list, the fusion constant or the project lift; `settings.json` stays as ADR-007 and ADR-012 left it. The candidates were not kept in the code.
- The harness keeps the `recall` diagnosis, and the search result keeps its word list, meaning list and step 2's best project, so the same diagnosis runs on the staff question set.

## Consequences

- On the made set the reader stays at about 81%; the PRD's 90% is not reached by tuning the lists. 183 questions cannot tell 2 points apart in any case.
- The 81.4% may run a little high: the reading budget (ADR-011) and the passage pick (ADR-012) were chosen on the same judging questions that give the share. Only new questions, the staff set, give a share that no choice was made on.

## If the beta falls short of 90%

Run `recall` and `passages` on the staff questions first, since they may miss for other reasons than the made ones. If the answering documents again stay out of what the AI reads, tuning the same two lists is not the way; the structure has to change. None of these was measured here:

| Step | What it changes | Cost |
|---|---|---|
| First: a short description of each document, written by an AI when the database is built and put into both lists | the document can be found by what it is about, in words its own text does not use. Project summaries added to the names gave 3 points on own-words questions in ADR-005 | one AI call per document in the first build (64,328 distinct texts) and for each new one; a larger database; a layout change |
| Second: the AI searches again in its own words when what it read does not lead to the answer | several different searches instead of one. The retry with one set of wider words found almost nothing (ADR-012), so it must be a search the AI directs | more AI calls per question, inside 30 seconds |
| On PCs with a graphics card: the reordering model over a longer fused list (SPEC step 6) | brings up documents that longer lists hold too deep | only some PCs have the card |
