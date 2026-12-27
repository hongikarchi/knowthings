# ADR-019 A repeated passage is stored once

Status: proposed for #67, 2026-12-25. The user decided the goal. Publishing data in this layout is asked separately.

This record decides the keeper's working database. Whether staff receive the same file or parts made from it (#68) is still open; the office gets one change, not two. The working database keeps the byte vectors in either case, because computing them again takes hours.

## Context

- The full archive as the keeper reads it is 502,753 documents with 9.7 GB of text, 6.8 times the published data (73,584 documents). In layout 1 it takes 38 GB with 56% of its vectors, too much to copy to every PC.
- Most of that text repeats: drawings saved again and again, versions, copies in several folders. ADR-004 stores each copy's text, words and vector anew.
- A quote is checked word for word and a document's text is its passages in order, so nothing may be lost.
- The repository is public: this record holds counts, sizes and times only.

## What repeats

Counted over the whole text of the trial copy (16,555,199 passages, 9,712 MB) and of the published data (1,291,253 passages, 907 MB):

| What counts as the same passage | Distinct passages | Their text |
|---|---|---|
| Nothing shared | 16,555,199 | 9,712 MB |
| Only whole documents with the same bytes | – | 4,839 MB (246,504 texts) |
| **The same bytes** | **4,855,457 (29%)** | **2,910 MB** |
| Bytes, spaces around it aside | 4,852,767 | – |
| Words, all spacing folded | 4,844,275 | 2,901 MB |
| Cuts chosen by content, four settings | 2,950,000 to 4,350,000 | 2,538 to 2,703 MB |
| Published data, the same bytes | 844,804 (65%) | 582 MB |

A distinct passage stands in 2 places at the median, 6 at the 90th percentile, 24 at the 99th and 32,728 at most.

## Decision

1. **Two passages are one when their bytes are the same.** Folding spaces gains 0.2% and would need the lost spacing kept elsewhere.
2. **The line-end cut of ADR-007 stays.** Cuts chosen by content would survive a line added at the top of a document, but save only another 7 to 13% of the text, while every passage would have to be embedded again and the cut's measured quality (ADR-007) would no longer hold. A line-end cut finds its way back by itself: after a change the next line ends soon fall together again.
3. **Three levels.** A document names its text (`document_text`), a text is an ordered list of places (`passage_place`), and a place names a passage (`passage`). Documents with the same bytes share one text, so 502,753 documents need the places of 246,504 texts only.
4. **Project and date stay with the document.** A passage in many places has many of them. The reader holds the lists from passage to texts to documents in memory and never asks the database per hit.
5. **The body leaves `document_index`.** A document's words are those of its passages, so the second word index over the same text (5.2 GB of the 38) goes. The reader adds up a document's count of a word from its passages.
6. **Scores stay those of layout 1.** The reader computes BM25 itself, the formula and constants of FTS5's `bm25()`, from the words' places (`fts5vocab`) and the row lengths (`*_docsize`), and counts every place of a passage in every document. Otherwise a word common in copied drawings would look rare.
7. **The search's lists count distinct passages.** The best 3,000 passages by words, 5,000 by bits and 1,000 by meaning (ADR-007) used to fill up with copies of one passage. This is the only intended change of what a search finds.
8. **A passage goes with its last place.** The keeper's cache keeps a hash per text and per passage (`text_key`, `passage_key`). Removing or changing a file marks the passages that lost a place; at the end of the batch those with no place left are deleted, with their words, vector and bits. An edited or moved file so keeps the vectors of the passages it still holds.
9. **Pages of 16 KB.** The same rows take 2,052 MB instead of 2,346 MB with 4 KB pages, because 15 vectors fit a page with little left over.
10. **Each layout has its own pointer** (SPEC "Changing the layout"; decided with the coordinator, 2026-12-25). A 0.9.x reader handed a layout 2 database refuses it, but only after receiving it whole, and tries again every hour.

A shared passage has the word parts of the document that brought it first. The analyzer reads a whole text, so another document's could differ by a word at its edges.

## Compared on the published data

The same 73,584 documents in both layouts, 366 answerable made questions (made-v1), search only, no AI calls. Intervals are 95%, from resampling the paired questions.

| The answering document | Layout 1 | Layout 2 | Won, lost | Difference |
|---|---|---|---|---|
| **is read by the AI** | **325 (88.8%)** | **325 (88.8%)** | 1, 1 | -0.8 to +0.8 points |
| is first after fusion | 145 | 146 | 4, 3 | -1.1 to +1.6 |
| is in the first 10 | 257 | 261 | 7, 3 | -0.5 to +2.7 |
| is in the first 30 | 306 | 306 | 2, 2 | -1.1 to +1.1 |

Why a question changes, found by running layout 2 with the old limits, which count every copy:

- **Ties.** Documents that share their best passage get exactly the same meaning score. Layout 1 left their order to chance; layout 2 orders them by id. With the old limits the word lists are the same for 400 of all 406 questions, and the meaning lists differ first at such a tie for 359 of the 401 that differ. Whether the answering document is read stays the same for every question. Ties alone move 6 of the 10 questions that enter or leave the first 10, and 5 of the 7 at the first place.
- **Limits that count distinct passages** (decision 7) move the rest: 4 of those 10, 2 of those 7, and both questions whose reading changes. The answering document of the one won was in neither list before. That of the one lost stood at place 55 and now stands at 59, just past the reading budget.

Size and speed on the same data (40 questions, each run twice, both layouts in turn on a PC that was also doing other work; "4 cores" keeps the process on four fast cores with four threads; "cold" empties the system's file cache first):

| | Layout 1 | Layout 2 |
|---|---|---|
| Size | 4,101 MB | 2,052 MB |
| Search, warm: median, 90th percentile | 2.19 s, 3.85 s | 0.43 s, 0.59 s |
| Search, cold | 2.29 s, 4.21 s | 0.48 s, 0.64 s |
| Search, warm, 4 cores | 2.63 s, 5.39 s | 0.46 s, 0.76 s |
| Search, cold, 4 cores | 3.17 s, 6.49 s | 0.55 s, 0.96 s |
| Opening | 5 to 31 s | 4 to 10 s |
| Memory at most | 1.7 GB | 1.8 GB |

A question takes 0.17 to 0.19 of its former time at the median (95% 0.16 to 0.22), and none got slower. Two things changed together: there is half as much to read, and the new reader reads words and vectors side by side. The four-core runs gain as much as the others.

## The full archive in layout 2

The trial copy (502,753 documents, about 39,000 files missing because of #66), converted in 35 minutes from the 38.0 GB working database. 2,045,834 distinct passages had no vector in any copy; at 163 a second that is 3.5 hours of the graphics card (it took 5, because the keeper's text recognition shared the card). Every passage has its vector now.

| Table | Rows | Layout 1, MB | Layout 2, MB |
|---|---|---|---|
| Vectors | 4,855,457 | 12,693 (56% of the passages) | 5,307 |
| Passage text | 4,855,457 | 10,830 | 3,033 |
| Word index of passages, with row lengths | 4,855,457 | 4,653 | 1,480 |
| Word index of documents | 502,753 | 5,176 | 137 |
| File list and its indexes | 2,183,145 | 1,604 | 1,421 |
| Bits | 4,855,457 | 1,191 | 624 |
| Places (layout 1: passage table and indexes) | 8,153,627 | 1,792 | 286 |
| The rest | | 98 | 108 |
| **Total** | | **38,036** | **12,395** |

Passages that stand only in drawings are 1,284,722 (26%), with 722 MB of the text.

As a check of the converted file, the search was limited to the documents of the published data inside it: 321 answering documents are read instead of 325. The 4 lost ones, and one that was not read before either, have no answering document in the trial copy (#66), so 361 questions can be compared on the full data.

### Answers found

The same 361 questions, search only, all in the same file. Intervals are 95%, from resampling the paired questions.

| The answering document | Today's documents | All documents | All but drawings |
|---|---|---|---|
| **is read by the AI** | **321 (88.9%)** | **295 (81.7%)** | **301 (83.4%)** |
| difference from today's documents | | -10.0 to -4.7 points | -8.0 to -3.3 |
| is first after fusion | 143 | 114 | 116 |
| is in the first 10 | 256 | 236 | 237 |
| is in the first 30 | 300 | 274 | 282 |

26 questions are lost and none is won. The layout has no part in it: the same reader on the same file finds 321 when only today's documents are switched on. All 51 questions that reuse words of their document are still found; the losses are among those asked in other words (17 of 202) and by project and topic (9 of 108).

Not every loss is a loss for the person who asks, because a question names one answering document and another may say the same:

- Read one by one, 10 of the 26 still have their answer among what is read: another draft, the PDF of the same report, or a mail with the same figures. 16 do not.
- One rule in code, applied to both sides (the answering document, a near-identical passage, another passage with the answer's words and numbers, or a document with 80% of its text), counts 327 today and 307 with everything: -8.0 to -3.0 points.

What is read instead, for the 26: 53% are documents that today's data does not hold, 16% drawings among them; the rest are documents of today that moved up. Copies and versions of the answering document are 4 of 1,390, so folding more of them would not help. The 16 real losses have two forms:

- In 6 the project was recognised, and it now holds 4 to 21 times as many documents. They fill the word list (100 places) and the meaning list, and the answer falls from about place 10 to 30 or out of one list.
- In 10 the project was not recognised (8) or holds under ten documents (2). Documents of other projects on the same subject stand in front.

### Remedies tried

None of them needs a change of the layout. Only the shared passage written out once was adopted. Each was computed from the recorded lists of every question; the computation gives the real reader's order and reading exactly. The rule in code above judges both sides. A remedy was chosen on the tuning half (181 questions) and confirmed on the judging half (180).

Three sets of questions:

- **All documents:** the 361 questions, 307 with their answer read.
- **Today's documents alone:** the 366 questions of the published data, 331. It holds no drawings.
- **Drawings:** 120 questions that look for a drawing of a project by a title in it or by its file name, 91 with a right drawing read. They were made in code without AI, and each says that it wants a drawing, so they are the easy kind.

| Won and lost questions, 95% interval in points | All documents | Today's documents alone | Drawings |
|---|---|---|---|
| Drawings weigh half in the fusion, a shared passage written out once | +4 -0 (+0.3 to +2.2) | +2 -0 | **+0 -31** (-34.2 to -18.3) |
| The same, but full weight when the question has a word for drawings | +3 -0 (0.0 to +1.9) | +2 -0 | +2 -1 |
| A shared passage written out once, nothing else | +0 -0 | +2 -0 (0.0 to +1.4) | +2 -0 (0.0 to +4.2) |
| Reading budget 40,000 characters | +10 -0 (+1.4 to +4.4) | +7 -0 (+0.5 to +3.6) | +7 -0 (+1.7 to +10.0) |
| Reading budget 40,000, a shared passage written out once | +11 -0 (+1.4 to +5.0) | +8 -0 (+0.8 to +3.8) | +10 -0 (+4.2 to +13.3) |

- **Drawings keep their weight.** Half weight was the best change of the ranking on the tuning half (+2 -0) and held on the judging half (+2 -0), but it loses a third of the drawings that are found now. Sparing the questions with a word for drawings rests on a list of words, and a question about what a drawing shows need not have one.
- **One question won at most, or a loss, on the tuning half:** the newest version in front, a cap per folder, longer lists, another fusion constant, other weights for words, a list of the recognised project's documents, fewer passages of the first documents, and leaving out nearly identical passages.
- **The reading budget is the one clear gain.** It makes up for about half of the 20 questions that the full archive loses. SPEC lets it change only after answers from the AI on the judging half ("Settings of the search"), because a longer reading takes longer and may be read less well; ADR-011 chose 30,000 on the published data that way. The test of 30,000 against 40,000 (about 460 calls) runs once, on the final data and search: after the second reading of the 39,015 failed files (#66) and after the user's choice on #68, which may shorten the vectors. The user is asked before it starts. Until then 30,000 stays.
- **The ranking stays as it is** (2026-12-26).
- **A shared passage is written out once** for the AI. The later documents name the source that has it, so they stay sources and can be cited. It lost no question in any set and leaves room for about 6 more documents. How the AI treats such a reference was not measured; the postponed test of the reading budget includes it.

### Speed

40 questions, each run twice, all three in turn, on ten cores (four for "4 cores") and below normal priority; "cold" empties the system's file cache first. The two columns on the right are today's data.

| Median, 90th percentile | Full archive, layout 2 | Published data, layout 2 | Published data, layout 1 |
|---|---|---|---|
| Search, warm | 0.77 s, 2.7 s | 0.34 s, 0.61 s | 1.8 s, 3.0 s |
| Search, cold | 0.97 s, 2.9 s | 0.39 s, 0.68 s | 1.9 s, 3.2 s |
| Search, warm, 4 cores | 0.89 s, 2.4 s | 0.38 s, 0.52 s | 1.3 s, 2.5 s |
| Search, cold, 4 cores | 1.2 s, 2.9 s | 0.50 s, 0.65 s | 2.4 s, 4.1 s |
| Opening | 8 to 32 s | 4 to 6 s | 4 to 11 s |
| Memory at most | 2.6 GB | 1.7 GB | 1.7 GB |

The archive is seven times larger and a question takes 2.5 times as long (95% 2.2 to 3.2 in the four cases), still less than today's data takes in layout 1. The slow tenth spend most of it in the word search. Opening reads the bits and the lists of places. The four cores are fast ones; an office PC with a slow disk was not measured.

## The gap when a PC is updated

Publishing the data first and releasing the program second (SPEC "Changing the layout") keeps old programs working. It does not cover the PC that has just been updated: it holds a layout 1 database only, and cannot search until its copy of the new one is complete.

| Way out | Work | What the person notices |
|---|---|---|
| a. The new reader also opens layout 1, until the switch | Small: temporary views give the old tables the new names (`passage`, `passage_place`, `document.text_id`), and the body columns of the old document index are left out. About 30 lines and a test, removed one release later. The server already opens the version its manifest names | Nothing |
| b. The program asks a server until its copy is there (#68) | Large: a search service, its address, its upkeep and its load | A slower answer; also helps on the first installation |
| c. Accept it | None | No search for about 15 minutes per PC: 6.8 GB to receive (12.4 GB as compressed blocks) at the 7.7 MB/s measured in the office, longer when several PCs are updated at once |

## Consequences

- The keeper's working database is converted once, with the keeper stopped ([core guide](../../core/README.md#converting-a-layout-1-database)). The converter needs room for the new files beside the old ones. The next update embeds what has no vector.
- An update adds a passage only when no file holds it yet, so new versions of old files cost little to index and embed.
- The reader keeps the lists of places, and 128 bytes per passage id, in memory. That is 0.6 GB of bits on the full archive.
- A freed passage id stays a gap, except that the highest ids are given again when the last passages go. Parts that only grow at the end (#68) would need ids that are never reused: `AUTOINCREMENT` on `passage` and the last id read from it.
- The file list is 1.4 GB, because it names all 2,183,145 files of the archive and 1.7 million of them were not read. Making it smaller is not part of this change.

## Rejected

- **Whole documents only.** It leaves 4.8 GB of text instead of 2.9.
- **Folding spaces, or cuts chosen by content**: see decisions 1 and 2.
- **Project and date on the passage**, once per place: it brings back a row per copy, which decision 4 avoids.
- **FTS5's own `bm25()`.** It counts rows, so a passage in 1,000 drawings would weigh as one, and a document's words would need the second index again.
- **One pointer for all layouts.** Old readers would receive gigabytes they cannot open, every hour.
