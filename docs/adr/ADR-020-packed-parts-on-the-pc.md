# ADR-020 The reader keeps packed parts and answers while they arrive

Status: accepted, 2026-12-28 (the user, issue #68): 256 bytes per passage, and answers from the office server until the parts have arrived. Publishing data or a program to the staff is asked separately. The numbers below were measured with throwaway programs on 2026-12-26, before anything was built.

[ADR-019](ADR-019-shared-passages.md) stores a repeated passage once in the keeper's database (layout 2). This record is about what a reader's PC receives, made from that database.

## Context

- A new PC copies the whole database before it can answer. The published data takes 4.1 GB in layout 1 and arrived as 2.5 GB in 5.5 minutes. The full archive (502,753 documents, 4,855,457 distinct passages) takes 12.4 GB in layout 2.
- The published SQLite file cannot simply be read on the file server: opening it took 272 s and the first question 660 s, in 105,743 small reads.
- The server gives one PC between under 1 and 11.6 MB/s, and one small read takes 6 to 144 ms at the median, depending on the hour.
- The repository is public: this record holds counts, sizes and times only.

## Options

For the full archive:

| Option | On the PC | First answer after install | Verdict |
|---|---|---|---|
| Today's way, layout 2 | 12.4 GB | 11 to 33 minutes (calculated) | what the user wants to leave |
| a. Nearly everything read from the server | 0.4 GB | about a minute | every question needs the office network and is as slow as the server |
| **b with c. Smaller data, answering from the server until it has arrived** | **3.0 GB** | **about a minute** | **chosen** |
| c alone. Smaller data, copied first | 3.0 GB | 4 to 11 minutes (calculated) | possible as a first release |
| d. Only a person's projects | not measured | not measured | the ten largest of 461 projects hold 53% of the data, and searching all projects is what the product is for |
| e. One office PC that answers for all | almost nothing | not measured | decided against in ADR-002: it must always run, and everyone stops when it does |

## Decision

1. **A PC holds parts, not one SQLite database.** Short vectors, word lists, dictionary, packed text, and a small SQLite catalogue of projects, files and documents. The publisher makes them from the working database. Of files that were not read the catalogue keeps only folder, name, date and reason.
2. **The fine vectors stay with the keeper.** On the PC a passage has 2 bits per dimension, measured from the mean of all vectors (258 bytes instead of 1,024). Nothing is scored again with finer numbers. 1 bit would save another 0.6 GB but finds less (below). Learned codes of the same 256 bytes gain nothing and need training.
3. **Text is packed in blocks of 64 KB.** The unpacked text is byte for byte the original, so quotes are checked as today.
4. **A first part of 18 MB comes first.** It holds what every question needs: which passages make up which document, lengths, and where each block of the dictionary starts. With it a reader can find everything else on the server.
5. **Until the short vectors have arrived, the reader asks the server only for passages near the question.** For this the server keeps the vectors a second time, at 1 bit, ordered in 8,192 groups. A question reads the nearest 128 groups (11.8 MB). This copy never goes to a PC.
6. **A question runs on one version from start to end.** A published part is never changed or deleted while a program may read it. The reader follows the pointer between questions only.
7. **The meaning model leaves the database copy.** Its word table is kept at 8 bits. It is downloaded from the release page, not from the file server.
8. **No answers by words alone.** A question asked before the model is ready waits for it. Only if that takes longer than 10 to 15 seconds does the reader answer by words, say so, and search again by itself.
9. **The parts have their own pointer** (SPEC "Changing the layout"), so a 0.9.x reader never receives them.

## Decided for the build, 2026-12-28

- **The byte layout is that of #100**, below under "The form". It replaces what decisions 2, 3 and 5 say about block sizes, about 1 bit for the groups and about 128 groups. The sizes and times further down were measured with the layout before it.
- **The parts are published as ADR-018's blocks**, without whole files beside them. A block is also the smallest piece a question reads from the server, so copying, updating and answering during the download share one mechanism and one check.
- **The core receives the parts, not the server program** (this changes ADR-015's split). A question and the background copy need the same blocks at the same time. With one store, filled by both, nothing is received twice.
- **The model is one file.** Its word table keeps only the rows that Korean, English, Chinese characters, digits and signs use (106,467 of 250,002), and the tokenizer that fits those rows travels inside. So a model and a tokenizer that do not belong together cannot meet. Built, it takes 419 MB on the PC and 349 MB to download, and gives the same vector on 406 of 406 made questions. A word in another script falls apart into what is left of it or becomes an unknown one.
- **The PC keeps blocks, not files.** Two versions share the blocks they have in common, so an update needs room only for what changed, and the version before can stay for its citations.

## The form, 2026-12-28

#100 measured the candidates on 4,855,457 passages and the same 361 questions, because a later change would make every PC receive everything again. The bytes are in [`contracts/parts.md`](../../contracts/parts.md).

| | Layout above | Form 1 |
|---|---|---|
| On the PC, without the model | 2.78 GB | 2.41 GB |
| Found | 303 | 304 |
| Found while the data arrives | 286 | 293 |
| Going through the vectors, 4 threads and 1 | 97 and 364 ms | 31 and 76 ms |
| Before the first answer | about 20 MB, and 4 to 8 MB of block list (calculated) | 10 MB, and 0.9 MB of block list (calculated) |
| An update of 300 documents | 342 MB for the word lists alone | about 12 MB (added up) |

What makes the difference:

- **High bits and low bits stand apart.** A question goes through the high bits of all passages by counting common bits and scores only the best 10,000 with both. While only the high bits are there, they alone find 297. Hence `high` arrives before `low`.
- **Numbers stay, and new things come at the end.** Then only the ends of the parts change. Word lists cannot grow at their ends, so new passages bring a small dictionary and small lists of their own (a layer).
- **One packing, block sizes by part.** Text in 256 KB blocks takes 505 MB instead of 590. Vectors do not shrink and lie unpacked, so that they can be gone through where they are. Everything else stays packed on the PC too.
- **The block list is binary**, 28 bytes a block, because it has to arrive before the first answer.
- **The groups hold both bits, and a question reads 64 of them.** That finds as much as 128 groups at 1 bit, and the passages of a document are ordered by the vectors already read, so nothing else is fetched for them. #100 proposed 96; the built program finds the document of one question more with them, and takes a quarter longer (see "Built").

Rejected, because the gain was small or a loss: parts per project or per year (an update sends more), near passages side by side, word lists by document, a best score per block of a list, ordering by path, a shared dictionary for packing the text.

Settled while building:

- **The numbers have no store of their own.** The publisher reads the version it published last and compares its texts with the working database by hash. An assignment that could be lost or belong to another version does not exist.
- **Equal scores are decided by the document's id**, today's rule. Its top 16 bits are therefore in the first part (1.1 MB). Without them the order of equal documents would depend on when they arrived, and layers would not rank like parts made anew.
- **A cut keeps equal scores together.** Where the search keeps the best 3,000 passages by words or the best 1,000 by meaning, every passage as good as the last of them stays in. A cut to the exact number would let the passages' numbers decide, and layers would not rank like parts made anew.
- **The times of going through the vectors, 31 and 76 ms, were measured with a program compiled for AVX2.** The released program is compiled for every PC, and would take about 51 ms with 4 threads. So both scores exist twice, and the program takes the AVX2 one when the processor has it. A test holds both to the same numbers, to the last bit.
- **Unpacked blocks are not checked again on the PC.** Bytes of `high`, `low` or `scale` that go bad after they arrived only shift the order of a few passages; text and quotes lie packed and are checked at every use. A check in the background after the start (1.65 s of one core for 1.38 GB) was weighed and left out. A power cut is covered already: the index names a block only once its bytes are on the disk.
- **Nothing the tools show is lost for files that were not read.** Name and reason alone would take 8.6 MB for 1,722,553 files, everything 13.7 MB. Only fractions of a second of the time a file was changed are gone.

## Quality

Search only, no AI calls. A question counts when the document that answers it is among what the AI reads. The same questions are compared in pairs; intervals are 95%, from resampling them. The throwaway search gave the same result as the real reader on 183 of 183 questions in layout 1 and as #67's reader on 366 of 366 in layout 2.

**Full archive, every passage with its vector, 361 made questions:**

| What the PC holds per passage | PC in total | Found | Lost, won | Difference | Drawings left out |
|---|---|---|---|---|---|
| Fine vectors (today's way) | 12.4 GB | 294 (81.4%) | – | – | 300 |
| **2 bit** | **3.0 GB** | **301 (83.4%)** | **2, 9** | **+0.3 to +3.9 points** | **304** |
| Learned codes, 256 bytes | 3.0 GB | 294 | 3, 3 | -1.4 to +1.4 | 298 |
| 1 bit | 2.3 GB | 288 | 12, 6 | -3.9 to +0.6 | 296 |
| Learned codes, 128 bytes | 2.3 GB | 284 | 15, 5 | -5.3 to -0.3 | 293 |
| Words only | 1.7 GB | 261 | 39, 6 | -12.7 to -5.8 | 265 |
| From the server, 128 groups (decision 5) | first part and model | 287 | 16, 9 | -4.7 to +0.8 | not measured |
| From the server, 64 groups | first part and model | 285 | 19, 10 | -5.5 to +0.6 | not measured |

- 2 bit is not worse than the fine vectors. The gain is no reason to expect more: several forms were compared on the same questions, and without drawings the interval includes zero (-0.6 to +3.0).
- On the published data alone (366 questions, 844,804 passages) all short forms looked equal: fine 325, 2 bit 327, 1 bit 326, words only 284. Only the larger archive tells them apart.
- **The larger archive itself costs more than any choice here.** With only today's documents switched on in the same file, #67 finds 321 of the 361; with all of them today's way finds 294. Leaving drawings out brings back 6 of those 27. This is not solved by this record.

### Built, 2026-12-28

The parts of the whole archive of that day (552,470 documents, 5,299,761 passages) and the reader's own search over them, with half of the cores of the keeper's PC. The word lists, the project, its facts and the warning of a weak match are those of today's search on 406 of 406 made questions. Every passage, document and name is byte for byte that of the working database. Of the 366 questions with an answer, 361 have their document in this archive, the same as above; the other 5 rest on documents that only the published data of that time holds:

| On the PC | Found | Lost, won against today | From the 100 nearest passages by fine vectors, among its own 100 |
|---|---|---|---|
| Working database (today) | 294 (81.4%) | – | 93% |
| **All parts** | **295 (81.7%)** | **3, 4** | **75%** |
| Up to `scale`: the high bits alone, texts from the server | 290 (80.3%) | 9, 5 | not measured |
| Only `first`: 96 groups, the rest from the server | 286 (79.2%) | 15, 7 | not measured |
| **The same with 64 groups** | **285 (78.9%)** | 16, 7 | not measured |
| The same with 48 | 283 (78.4%) | 19, 8 | not measured |
| The same with 32 | 277 (76.7%) | 23, 6 | not measured |

- **The parts are not worse than today, and not better either.** The 301 to 304 above were partly luck: 2 bits cannot know more than the fine vectors, and those found 297 there when every passage was compared. The built codes are as exact as the throwaway ones, which had 76% of the 100 nearest and the same error (0.0095).
- A question takes 146 ms at the median instead of 595. Going through the vectors takes 36 ms of it with 4 threads and 92 with 1, the second score included. The parts open in 0.1 s.
- A PC receives 2.38 GB. The groups take another 1.40 GB on the server. Making everything anew takes the keeper 10 minutes and 2.6 GB of memory.

Asking while the parts arrive. The search of the built program read a local folder through one wire of 11.5 MB/s with 10 ms before each read, and all PCs shared it. They began in the same second with nothing, and asked again 4 s after each result:

| PCs | First part | First search | Later ones |
|---|---|---|---|
| One | 1.6 s | 2.7 s | 1.6 to 2.3 s, median 2.2 |
| Three | 3.8 s | 6.6 to 6.7 s | 5.1 to 5.5 s |
| Ten | 11.8 s | 18.8 to 31.0 s, median 21.6 | 17.6 to 36.8 s, median 28.8 |

- **Bytes decide, not the number of reads.** The first search reads about 25 MB, 19 of them groups. With 96 groups, a catalogue in blocks of 65,536 bytes and `passage-bytes` in blocks of 262,144 it read about 40 MB, and ten PCs waited 27 to 62 s. The smaller blocks add 0.2 MB to the block list, and the catalogue still gets smaller, because it is packed harder now.
- One PC gained most from asking for the names of all documents side by side: one after another, 170 small reads took 1.7 s.

Updates of the same archive, first made without its 336 newest documents:

| Update | The keeper takes | Every PC receives |
|---|---|---|
| Those 336 documents added (3,425 passages) | 65 s | 9.1 MB |
| Then 5 files in 100 taken away (27,730 documents, 127,747 passages) | 53 s | 43.4 MB |

- **Layers and dead numbers do not change an answer.** After both updates, the parts were made anew from the same content with the same learned values. Lists, order, passages and texts were equal on 406 of 406 questions.
- The learned values come from a sample of the passages, so parts made anew from another content have others. Then the lists by meaning share 97.5% of their documents, and the same 295 questions find their document.

The packed program: the files of an installer built from `main`, in a folder of their own, started with empty settings. The parts came through the same throttled wire, the model from a web server on the same PC at 30 MB/s:

| From the start of the program | After |
|---|---|
| The first part is there, and the question is asked | 4.2 s |
| Answer from the documents found by words | 24 s, 12 of them waiting for the model |
| Answer from the whole search | 35 s |
| All parts are there | 3 min 35 s |

- **The goal of about one minute from installing to the first answer holds.** The download of the installer (175 MB) and the name screen add about 15 s at 30 MB/s. With the model at 8 MB/s the words-only answer came 19 s after the question and the full one 50 s after it. Then the download of the installer takes 22 s, and the full answer comes after about a minute and a half.
- **The data on the PC takes 2.80 GB**: 2.385 for the parts and 0.419 for the model. The program takes another 0.33, as it does today, and the updater keeps the last package (0.17).
- The search of the package gives the same documents and the same warning on 406 of 406 questions.
- A folder of settings in the shape of a 0.9.2 PC answered 13 to 16 s after the start, from an unthrottled folder, and the old copy was gone. In a publication folder without parts such a PC keeps its old copy but cannot answer. So the parts are published before the reader is released, as SPEC "Changing the layout" says.

## Size

Full archive, measured:

| Part | MB on the PC | of it for passages that stand only in drawings |
|---|---|---|
| Short vectors, 2 bit | 1,253 | 331 |
| Text, packed | 590 | 140 |
| Word lists | 445 | 128 |
| Model | 397 | – |
| Catalogue | 188 | not measured |
| Dictionary | 54 | not measured |
| First part | 18 | not measured |
| **Together** | **about 2,950** | **about 600** |

A PC receives 2.4 GB from the server. Three hundred more documents cost 9 MB instead of 87 MB (measured, see "Built").

## Time

| What | Time | How it was measured |
|---|---|---|
| Install to first answer | 40 to 70 s | added up: download 10 to 16 s, unpacking 2 s, model 4 to 30 s (calculated), first search 2 to 4 s, AI about 7 s (ADR-011), name screen 5 to 10 s (assumed) |
| First part, one PC | 1.6 s | real server at 11.5 MB/s, files of the real size |
| Search while copying, one PC | 1.5 to 2.4 s, median 2.2 | same; 128 groups of the final vectors, 14 to 25 MB per question, 16 questions |
| The same, three PCs that start in the same second | first part 4.9 s, first search 4.9 to 5.0 s, later ones 2.3 to 9.2 s | same |
| The same, ten PCs | first part 15.6 s, first search 12 to 37 s, later ones 15 to 24 s | same |
| Start to first list of documents, slow PC | 8.1 to 12.4 s | published data, 4 cores of a fast PC, no GPU, nothing in memory, four runs |
| Going through all vectors and word lists after the copy | 0.13 s with 4 threads, 0.42 s with 1 | full size, quiet PC, medians. Busy at 100%: 0.27 and 0.60 s. Embedding the question (0.1 s) and reading the texts come on top |
| Whole copy, one PC | 4 to 11 minutes | calculated for 11.5 and 3.8 MB/s |

The ten PCs were played by one PC over its one connection. Reading 64 groups instead of 128 brings the first search of ten PCs down to 10 to 18 s and one PC's to 1.3 to 2.3 s, and finds 285 instead of 287. If many PCs start together often, that is the setting to try first.

Publishing while a program reads was tried on a Windows share: 11,719 reads of the old version, none wrong, and the new pointer took effect within 0.1 s. Replacing the pointer was refused five times for a moment, so a publisher has to retry.

## Open

| Not known yet | Waits for |
|---|---|
| Quality of questions about drawings. 1,284,722 passages stand only in drawings, and none of the made questions asks about one | about 100 drawing questions, planned in #71 |
| Search time while copying in office hours. The runs above were at 06:25 on a Saturday, when the server gave its full 11.5 MB/s | a working day |
| Search time at full size on a real office PC with a slow disk (1.25 GB is read once after a restart) | an office PC |
| The office server's own behaviour when a part is replaced, a PC sleeps or the network drops | the first publication |
| The installer's own steps. The package was unpacked and not installed, because its id is that of the reader in use on the keeper's PC | the release |

## Consequences

- The core reads its own formats beside SQLite. `core/search/src/reader.rs` changes most. The working database, the extraction and the checks of an answer stay.
- The server holds the parts and the grouped vectors beside the working database, about 3 GB for a full version.
- A PC that has finished its copy answers without the office network. One that has not cannot.
- Decision 5 can come in a second release. Until then the first answer comes after the copy.
- Before the switch, the harness compares the built search with today's on the same questions, as here. How a change to the parts is checked is in `docs/PLAN.md`, "Packed parts".
