# ADR-019 A repeated passage is stored once

Status: proposed for #67, 2026-12-25. The user decided the goal. Publishing data in this layout is asked separately.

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
