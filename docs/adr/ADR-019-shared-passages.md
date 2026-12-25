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

Still open: what the whole archive does to the share of answering documents read, and the speed on it.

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
