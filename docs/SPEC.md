# knowthings specification

How the project behaves. A behaviour change is written here before the code that implements it.

## Parts

Two programs (ADR-002), both for Windows only. Which part of the code goes into which program, and in which language, is ADR-006.

| Part | Runs | Does |
|---|---|---|
| Builder | on the keeper's PC, with a screen of its own | shows what the archive holds: per project, how many files, how many were read, why the others were not, and the date of the last update. On the keeper's action it reads the new, changed, moved and removed files of the archive and the office's shared budget and schedule spreadsheet, takes their text (scans by character recognition, drawings by their titles, title blocks and notes, mail files with their attachments; macOS resource-fork files are skipped; ADR-009), keeps it in its database, and publishes the packed parts made from it on the office's file server |
| Reader | installed on each office PC | takes the packed parts from the file server, finds documents and answers questions. Until the parts have arrived it reads what a question needs from the file server. It never writes to the archive or to a published part |

## The database

An archive path starts with the share name, never a server or drive letter
([layout](../contracts/database.sql)). Both programs prepend the server of the
reachable publication folder when opening an original or its folder. Resolve a
mapped drive to UNC first. Reject traversal, absolute paths and nested servers.

One SQLite file (ADR-004) with a word index and meaning vectors (ADR-005). It is the keeper's and stays on the keeper's PC; an office PC holds [packed parts](#packed-parts) made from it. Its exact form is `contracts/database.sql`, which follows this table. Ids of projects, files and documents are stable across versions; the ids of a passage and of a text are not and never leave one version.

| Table | One row is | Main columns |
|---|---|---|
| `meta` | a fact about this build | key, value: layout version, build time, the date up to which the archive was read, the archive's root folder, analyzer name and version, meaning model name and version, how vectors were cut to bytes and bits, counts |
| `project` | a project | project_id, folder name, name, start month, period, use, size, kind of client |
| `project_alias` | a name the office uses for a project | alias (normalized), alias as written, project_id, source |
| `card` | one basic fact of a project | project_id, field, text; the documents it rests on are rows of `card_source` (card, document) |
| `file` | every file of the archive, read or not | file_id (stable hash of its address), project_id, path, folder, name, extension, size, modification time, state (read, not read), reason (model, photograph, render, duplicate, too large, error, no reader, empty), date, date precision |
| `partial_file` | a read file for which the extractor returned only part of the text | file_id. The keeper lists these paths separately from failures. Exclude documents marked `broken_korean` before indexing. If no usable document remains, record an error. |
| `document_text` | a distinct text: documents with the same bytes share one | text_id, character count, byte count |
| `document` | a file whose text was read, or one part of a file: a sheet of the shared spreadsheet, an attachment of a mail | doc_id (= file_id for a whole file, a stable hash of the file and the part's name for a part), file_id, part, project_id, date, kind, pages, text_id, copy_group (same words, spacing apart), version_group (same project and file-name skeleton) |
| `passage` | a distinct cut of the texts | passage_id, text as extracted. Quotes are checked against it |
| `passage_place` | a place where a passage stands in a text | text_id, start byte, passage_id. A text is the passages of its places in order |
| `document_index` | word index of a document outside its text | full-text index without stored content: file name, folder path, first line |
| `passage_index` | word index of a passage | full-text index without stored content: body, body bigrams |
| `passage_vector` | the meaning vector of a passage | passage_id, 1,024 bytes |
| `passage_bits` | the same vectors as bits, in blocks | first passage_id of the block, bits of 4,096 passages; read once when the reader starts |

### One passage, many places

A passage is stored, indexed and embedded once, however many files hold it, and every place it stands in stays known (ADR-019).

- A passage runs to the start of the next one, so it holds the blanks after its words. It has at most 65,535 bytes: a longer run of blanks is split into several passages, and no word is cut. When the builder still meets a longer passage, it publishes nothing and names the file in the local log.
- Two passages are one when their bytes are the same. Nothing is folded, so a document's text comes back to the byte.
- A passage the search finds stands for every document whose text holds it. Project, date, file name and folder are read from those documents, never from the passage.
- Sharing changes no score: a word is weighed as if every copy were stored.
- The lists of the search count distinct passages, so copies no longer use up their places.
- A passage repeated inside one document is given to the AI once, at its first place there. A passage that several of the picked documents share is written out in the first of them; the others stay sources and name that one in its place.
- When a file changes or goes, a text goes with its last document and a passage with its last place. A passage that stays or comes back during one update keeps its vector.

### Packed parts

What an office PC holds instead of the database (ADR-020, which also has the sizes). The parts hold the same documents, texts and passages, and the search over them takes the same steps.

| Part | Holds |
|---|---|
| First part | what every question needs: which passages make up which document, lengths, the groups' centres, and where each block of the dictionary and the text starts |
| Catalogue | projects with their names and basic facts, documents, and files. Of a file that was not read everything the tools and screens show, packed. The time a file was changed is kept to the second |
| Short vectors | 256 bytes per passage, 2 bits per dimension, in two halves: the high bits, which alone already find nearly as much, and the low bits. The fine vectors stay with the keeper |
| Word lists and dictionary | the word index of documents and passages |
| Text | every passage. Unpacked it is the original byte for byte, and quotes are checked against it |
| Vector groups | the short vectors a second time, ordered by nearness. They stay on the file server and are read only until a PC has the high bits |

Their bytes are in [`contracts/parts.md`](../contracts/parts.md).

An update adds to the parts and does not make them anew, so that a PC receives little:

- Passages, texts and documents keep the numbers they were first given. New ones follow at the end, and new words come as a small word list beside the large one.
- The keeper takes the numbers from the version it published last, by comparing the texts themselves. When that version is damaged or incomplete, or was made with another analyzer or other vectors, it makes everything anew and says so: every PC then receives everything again. The same happens when more than 5 % of the passages belong to no document any more. A file server that is out of reach is no reason to make anything anew: the run ends, publishes nothing, and the next one tries again.
- The text of a removed document stays in the packed text until everything is made anew. No search, tool, screen or citation of the newer version shows it.
- The keeper publishes nothing when the passages of a text do not make up that text to the byte.

### Changing the layout

The working database has a layout version, and the packed parts have a form with a number of its own. Each form has its own pointer in the publication folder, `parts-<form>.json`, and a reader follows only the pointer of the form it knows. The readers from before the parts (0.9.x) follow `current.json`. It keeps naming the last layout 1 database, so they go on searching that one. Layout 2 is only the keeper's and is never given to readers as a file.

The parts reach the office in this order, and so does every later form:

1. The working database is moved to the layout the parts are made from, once and without reading the archive again. The converter for layout 2 has done its work and is gone. The keeper refuses a working database of another layout.
2. The keeper publishes the parts behind their pointer. No reader in use follows that one yet.
3. The reader that knows the form is released.

A reader that has just been updated holds only data of the old form, which it cannot open. It goes on like a new PC and can answer as soon as the first part and the meaning model have arrived. It deletes the old copy when the first part is there, so a PC never needs room for both. The person's name, the settings and the entries that still wait for the file server stay.

A reader that is handed another form refuses it and goes on with the data it has. Old files and packs stay in the folder until no reader of the old form is left. The question logs and diagnostics are shared by all forms.

## Taking the database

The reader accepts an ordered, semicolon-separated list of addresses for the same
publication folder in both the installer default and settings. Try the last working
address first, including after a restart, then the alternatives in order with short
timeouts. Copies, question logs, diagnostics and originals share this choice. Keep
waiting records local when offline and say only that the office network is needed.

The keeper checkpoints completed batches locally, including their file stamps. A restart lists the folders again and finishes the remaining changes. Files outside the configured folders are left alone. Scanning a whole share excludes its recycle bin. A move needs matching content when a previous fingerprint exists. New projects get folder aliases and no generated card. The keeper reports their count in its local log. The spreadsheet setting is reserved until the sheet is identified.

- The builder writes every version of the parts under new names in one folder on the file server, then atomically replaces their pointer. Windows can refuse that for a moment while a reader has the pointer open, so the builder tries again. It never changes a file it has published, and an update deletes none: a reader may still hold an earlier version.
- The parts are published as blocks ([ADR-018](adr/ADR-018-copy-by-blocks.md)): each a byte range of an immutable pack, listed with its hash in the version's file. How large the blocks of a part are and whether they are compressed depends on the part. A PC keeps a block in the form in which it was sent. A block that an earlier version already has is not written again. No whole files lie beside them.
- A PC keeps the blocks it has received in one store, which the background copy and the questions fill together. A block that a question had to read from the file server is not received again. Every block is checked against its hash when it arrives. One that fails is read once more, and then counts as a failed check. A compressed block is checked again each time it is used. One that went bad on the PC is received again, by the question that needs it.
- The parts arrive in the order in which they help most: first part, catalogue, high bits of the vectors, dictionary and word lists, low bits, text. The copy waits while a question reads from the file server. A copy that was cut off, also by closing the program, goes on with what is missing.
- When the file server cannot be reached or a copy is cut off, try again after one minute, doubling the wait up to an hour. A failed check, a version the core cannot open and a full disk wait for the hourly refresh or the person.
- Before receiving, check that what is missing fits on the disk. If it does not, or the disk fills up on the way, say that space is short (`no_space`) and how much is missing, not that the network is. When the first part and the meaning model are there, the reader goes on answering from the file server.
- The reader reads the pointer when it starts and every hour, and follows it between questions only. When it names a new version, a reader that holds a complete one receives the changed blocks in the background, keeps answering from the version it has, and switches when the new one is complete. A reader that holds none complete goes on with the new version at once and keeps the blocks both have. One older complete version is kept, so that its citations still open. A block that both use is there once, and blocks that neither uses make room.
- The meaning model is not on the file server. The pointer names its file with size and SHA-256, and the reader downloads it from an address that packing supplies: this project's release page. A download that was cut off goes on where it stopped, and a file that fails its check is thrown away and loaded again. While the pointer names the same model, nothing is loaded again.
- Settings and the row at the foot of the menu show how much of the data has arrived, in percent of the bytes to receive; settings also the estimated minutes left. The screen shows the date up to which the archive was read, and while a new version is being received, that it is. Copy diagnostics count received bytes and elapsed seconds.

A preview lists the errors due for their second reading apart from edits. For very large additions it shows the total and a sample of paths. Each configured folder must answer. If an individual subfolder is inaccessible, report the count and preserve its existing records. A live update may reuse the listing from the preceding preview for ten minutes after it finishes if the folders are unchanged. Its read-through date is the day the listing started.

The keeper checks the working drive before and during an update. With less than 15 GiB free, it stops as for a manual stop, reports the shortage and offers to resume once space is available.

An unreadable file, invalid extractor reply, crashed worker or worker exceeding the extraction deadline counts as one file error. Replace a failed worker before the next file. A valid reply that cannot be stored, such as two parts of one name or a text too long for one reply, is an error of that file and says nothing about the extractor. A file recorded as `error` is read once more in the next update, even when its size and time match. If it fails again, leave it until it changes.

macOS resource forks and the lock files Office leaves beside an open document (`~$`) are not documents. They are skipped by path and have no row; the next update removes the row of one recorded before.

A file is read as what its name says, with one exception: a file named `pdf` that begins as a PNG is read as a picture. A picture in which character recognition finds no text is `empty`. It is an `error` only when it cannot be opened or the recognition itself fails.

Recognizing one picture can take minutes and shows no progress before it ends, so a picture file may go longer without progress than other files (`contracts/extract-limits.json`). A tif can hold several pages. It is read page by page like a PDF: each page counts as progress, and the pages read before a stall are kept and marked `partial`.

Equal sheet names in one workbook are numbered like equal attachment names in one mail: `A`, `A (2)`.

Drawings saved before Unicode name one Korean code (949) whatever their old fonts hold, and newer drawings converted from them keep the misread text. Read them by what the fonts hold:

- **Combination code (1361).** Many old fonts hold it, some with the lead bytes from BB on moved up by 1C, 1D or 2C. A font of a drawing (its big font, otherwise its style and font file) keeps to one code and one distance, so its strings are judged together: the strings that code 949 cannot read as common Korean decide the distance. It counts only when it leaves at most a third of their faults and no other distance does as well with a different reading.
- **A string that both codes read** follows its font's code when that gives common Korean only and either nearly all of the font is in it or the named code gives Chinese characters.
- **A string that code 949 cannot read as common Korean** takes the reading with the fewest faults: the named code, or the combination code with its font's distance, unmoved or moved by 2C, if that gives common syllables only. Unknown bytes, rare syllables and Chinese characters are faults.
- **Second bytes moved down by 94** (27 to 3F, which neither code uses) are moved back in a combination-code reading.
- **Letter parts.** One old font numbers the shapes of the parts of a syllable and writes `|` before the initial and the vowel and `~` before the final. Put the syllables together, unless a part of the string stays unread.
- A letter that was already lost when the drawing was saved is shown as `?`. Every other string stays as the named code gives it, so typing errors, symbol fonts and texts in Western languages are left as they are.

A format code without its end in a text of a drawing is kept as text.

Reading a drawing takes many times the size of its file in memory, so its memory limit grows with that size, up to a fixed most (`contracts/extract-limits.json`). A drawing past the limit is an error of that file, and the same extractor reads the next one. The drawing files read at once share one memory total: the next one in the list starts when its limit, from its size in the listing, fits beside the limits of the others. Waiting for that does not count toward its time.

A broken extractor is not a file error. Each extractor must recognize an empty file of the keeper's own when it starts and after every failure. When it cannot in three starts, or when it gives no valid reply for 20 files in a row, stop the update, leave those files unrecorded and say which extractor does not work. Also stop when a file failed and its archive folder no longer answers.

Files with the same content are read once. A file to read whose type and size match a file already read whole is hashed first. When every byte is the same, it takes that file's text, parts, pages and document date and keeps its own path, file time and project. Only a complete reading by the same extractor version and settings is taken over, never a failed or partial one, nor one with a page whose text recognition failed, nor a mail with an attachment that could not be read. Pictures always go to the extractor, because their names decide whether they are read. Among the files to read, those that share type and size with an earlier one come after it.

Up to four extractors of each kind run at once. When the PC runs short of memory, all but one of each kind end after their current file and start again once enough is free.

Stop on infrastructure or database errors and record the error chain only in the local keeper.log. The keeper server carries the previous counts and file results forward when resuming a stopped or failed run with the same folders. A failure that the resumed run reads again is counted once, with its new result. Only committed batches count.

## Answering a question

AI is called once per question to write the answer, and a second time when it asks for more passages (ADR-003, ADR-012). The formulas are ADR-005's. Every number in the steps below is a setting with its starting value; how the settings are cut and chosen is under "Settings of the search".

| Step | Done by | What happens |
|---|---|---|
| 1. Read the question | code | the sentence is split into word parts; years are recognized (also 올해, 작년, 재작년) |
| 2. Find the project | code | project names and aliases in the question give each project a score, which lifts its documents |
| 3. Word list | code | the best documents by word match (starting value 100, ADR-007) on file name, folder, first line and body, whose words are those of its passages; copies of one text count once |
| 4. Meaning list | code and the meaning model | the question is turned into a vector on the PC; the nearest passages give the best documents (starting value 300, ADR-007) |
| 5. Fuse | code | the two lists are merged into one order |
| 6. Reorder | code, on a PC with a graphics card only | a reordering model sorts the first documents again; a PC without one skips this step |
| 7. Pick passages | code | the best passages of the first 3 documents of the fused order (starting value 5 each) and the best passage of each further document (ADR-007, ADR-012), with project, file name and date in front, until the reading budget is full (30,000 characters, ADR-011); the project's basic facts are added when the question names a project |
| 8. Write the answer | AI | one call reads the passages, answers, and names only the sources it used, at most 10 (`docs/PRD.md`). When the passages do not hold the answer, it says so. Instead of saying so, it may ask once for more of up to 3 documents it was given; it then gets their next best passages (starting value 5 each, in the order of step 7) and answers in a second call, inside the same time limit (ADR-012) |
| 9. Check the quotes | code | every quoted passage is looked up word for word in its document |

Nothing judges who may see a document: everyone sees every document (`docs/PRD.md`).

The answer is short first: the point in a few sentences, with its sources. More detail comes when the person asks for it.

Each citation locates a UTF-8 byte range in the answer's database version even without a quote. When reopening a citation, request that version. If it is unavailable, report the missing version instead of marking the same offsets in another one. A source opens the passage the sentence rests on, and from there the original file and its folder on the file server.

The reader's screen shows the date up to which the archive was read.

### While the data arrives

A person can ask from the first minute. What a question does depends on what the PC has:

| On the PC | A question |
|---|---|
| The first part or the meaning model is still missing | waits for it, and the screen says what it waits for |
| The first part is there, but the model takes longer than 12 seconds from the question on (a setting) | is answered with the documents found by words alone, and the answer says so. When the model is ready, the reader asks the same question again by itself and puts the new answer in place of the first |
| The first part and the model | is searched in full steps. What has not arrived is read from the file server: the words of the question, the passages in the vector groups nearest to it (starting value 64 of 8,192 groups), and the names and texts of the documents that are picked. Once the high bits have arrived, they take the place of the groups |
| A complete version | is searched on the PC alone. The office network is not needed, except for the question log and originals |

- A question runs on one version from start to end, and so do its citations and the quote check. A new version, or a part that finishes arriving, counts from the next question on.
- A read that fails is tried again for a few seconds. When the file server stays away, the question ends with `no_server`. It is never answered from the pieces that happen to be there.
- Quotes are checked word for word against the original text in every row of the table.
- An answer found by words alone goes into the question log like any other. The new answer takes its place there too, and the question keeps the time at which it was first answered. Until then a follow-up goes on from the first answer.
- When the AI wrote the first answer but fails or is late with the new one, the first answer stays, on the screen and in the log. The same holds when the new search ends with an error.
- `search_documents` of the tools waits for the model in the same way, and then says in its result that only the words were searched. It does not search again by itself.

### While the program starts

The window does not wait for the data. The page shows as soon as the server listens. The data on this PC and the meaning model open behind it, side by side ([ADR-015](adr/ADR-015-server-and-core.md#the-start)).

- Settings, the connection, the question log and the conversations work at once. The date up to which the archive was read shows as soon as it is known which version will answer, before that version is open.
- Everything that needs the data waits until it is open: a question, a tool, a project, a document. A question says meanwhile that the search is being prepared, in the words for a meaning model that is not ready, and can be stopped. It is then answered without being asked again.
- The wait counts as part of the 12 seconds after which a question is answered by words alone.
- The reader looks for a new version only when the data is open.

### While the answer is written

The window shows the answer sentence by sentence, as it is written (ADR-021). As soon as the AI has finished a sentence with its sources and quotes, the reader checks its quotes (step 9) and passes it on.

- No sentence or quote is shown before its check, not for a moment. When a quote is not in its document, the sentence is held back, and so are those after it, so that the order stays. They come when the writing has ended and the correction call has settled them.
- A sentence that is shown does not change and does not vanish. Once one is shown, no other call writes the answer from the start.
- The last event is the whole checked answer. It holds the sentences that were shown, and it is what the log gets.

| When | What is shown |
|---|---|
| The AI asks for more passages (step 8) | nothing yet: such a reply holds no sentence |
| Claude Code fails, or its reply breaks the form, before a sentence is shown | nothing yet: Codex writes the answer |
| The same after a sentence is shown | the sentences stay, and the answer ends there as one the AI failed to write |
| The 30 seconds pass | the sentences stay, and the answer ends there as late. A sentence still held back is left out |
| The answer is stopped, or ends with an error such as a lost file server | the sentences stay on the screen with the error under them. Nothing is logged |
| Codex writes | its message comes in one piece and is used once its run has ended, so the checked sentences come together |
| The answer was found by words alone | its sentences come one by one, marked as that from the first on. They stay while the new answer is written, which takes their place in one step when it is complete. This is the only text that is ever replaced |

An answer that ended early is logged with the sentences that were shown and with its status. It is not rated. A follow-up starts a new session that is given those sentences, as after reopening.

In the window, text that has arrived flows in word by word at an even pace, with the source numbers and quotes of a sentence after its words. The flow never holds the end back: once the answer is complete, the rest appears within half a second. The whole text is in the page from the moment it arrives, so copying takes all of it and a screen reader is told whole sentences. With reduced motion, in a reopened conversation and after a change of screen, the text is there at once.

### Settings of the search

Each step is cut by what is scarce in it, never by a score: a score's size differs from question to question, and no score was found that tells a question with an answer from one without (ADR-005).

| Step | What is scarce | Cut by |
|---|---|---|
| Word list, meaning list | time, which is cheap | a number of documents |
| What the AI reads | the AI's reading: longer is slower, and a long text gets its middle overlooked | a number of characters, filled in the fused order |
| Sources shown | the person's attention | the sources the AI used, at most 10 |

The values are chosen in two steps, with the rule fixed before the numbers are seen (user, 2026-12-16):

1. A multi-objective search over the settings (list sizes, reading budget, weights) on the tuning half of the made question set keeps the settings on the best trade-off between the share of answering documents inside what the AI reads and the time, and narrows the reading budget to a few candidates.
2. The candidates are run end to end on the judging half, every candidate on the same questions. The measure is the share of answerable questions whose answering document the AI names as a source. A candidate qualifies when at least 95% of its answers come within 30 seconds. Candidates are compared in pairs on the same questions (McNemar's test). The chosen value is the smallest reading budget whose share is not more than 2 points below the best qualifying candidate's, the 2 points being the difference the office treats as the same. The judging half is enlarged when it is too small to tell 2 points apart.

Every share is reported with its 95% interval. The search runs again on the staff question set when the beta has built it (`docs/PLAN.md`).

Words that differ but mean the same are found by the meaning list; no dictionary is kept. When the answer says the passages do not hold the answer, the reader offers to try again: one more AI call writes about 8 other words for the question, they are added to the word list at a lower weight, and steps 3 to 9 run again.

A quote that is not found word for word in its document is not shown as a quote. The reader asks the AI once to correct it from the passages; if it is still not found, the quote is taken out and its sentence is marked as not checked against the source.

The extractor writes a line break inside a table cell as `<br>`, and `&`, `<`, `>` and `|` in a cell as `&amp;`, `&lt;`, `&gt;` and `\|`. They stay in the stored text, in quotes and in what the API and the MCP tools give. Only the window shows the sign that is meant.

### Tables of a document

The extractor writes a table in the text in one of two forms: HTML when cells are merged or hold a table (`<table>`, `<tr>`, `<th>`, `<td>`, with `colspan` and `rowspan`), else Markdown (rows between `|`, a row of `---` under the first). The passage column shows both as tables. Only the display does: places in the text still count its bytes, signs included.

- Only these signs and the two span attributes are read, and the page gets elements of its own for them. Everything else in the text is shown as text, whatever it looks like.
- What is not a whole table in one of the two forms is shown as the text it is: a table without its end, words between two cells, a Markdown row whose number of cells differs from the first. So is a row of more than 1,000 columns and a table more than 5 tables deep. A cell reaches over at most 1,000 rows. No word of the document is left out.
- The first row is read as the head of the columns, as the extractor writes it.
- The marked place is marked in every cell it touches, and its beginning is scrolled to. When it begins or ends inside a sign, only words are marked.
- A table wider than the column scrolls inside itself.
- In a long document the rows far from the marked place, or from the start when none is marked, first stand there as plain words and become rows of the table shortly before they come into view.

When no document matches at all, the reader says so without calling the AI.

What a person sees is under "Screens".

## Who calls the AI

No key of an AI service is needed to start with: the answer is written by the AI program the person already has signed in on the PC.

There are two ways to ask, over the same search:

| Way | Who is in charge | What is promised |
|---|---|---|
| In the reader's window: the main way | code runs the fixed steps of "Answering a question"; the AI program is called only to write the answer, with the reader's own instruction | the Success items of `docs/PRD.md` are measured and kept here |
| From the AI program (Claude, Codex) | the AI calls the reader's search, document and quote-check operations as tools, as often as it chooses | nothing is promised: it is for looking into something over several searches, or for going on to other work with the answer |

The reader opens itself to the AI program as the office rule says (code-manager skill, `references/ai-access.md`): one API that its own window also uses, an MCP server that wraps it, and a skill. It has no command for a terminal: people ask in the window and the AI program uses the MCP tools, so nobody needs one.

The answer call uses Claude Code with none of the person's settings, memory, skills, hooks or MCP servers and no tools; when Claude Code is missing or fails, Codex, which also reads the office's shared global instructions (ADR-010). A reply of Codex counts when its run did nothing but write. Otherwise the call has failed, and the next one starts a new session. The instruction asks for quotes exact to spacing and punctuation and never shortened. When no answer has come after 30 seconds, the reader shows the sources it found and says that the AI did not answer in time.

## API and MCP tools

Each program serves its API and its MCP server on `127.0.0.1` only, checks the `Origin` header, and has no sign-in (ADR-006). The page of a program runs only its own scripts and is shown only in a window of its own, never inside another page. The server owns the two OpenAPI files in `contracts/`. Each operation with `x-mcp` in those files is also a Streamable HTTP MCP tool of the same name with the same input and output. The tables below list those tools. All other operations are window only. Every reader tool only reads.

| Program | Port | MCP server |
|---|---|---|
| Reader | 47190 | `knowthings` |
| Keeper's program | 47191 | `knowthings-admin` |

The Streamable HTTP endpoint is `/mcp`. Tool calls use the same handlers, limits and continuation fields as the API. A failed operation returns its API error as a tool error.

Reader:

| Tool | Does |
|---|---|
| `search_documents` | runs steps 1 to 7 for a question and returns the ranked documents with their passages, project and date |
| `get_document` | a document's facts and text, or a range of it by byte offset |
| `list_projects` | projects whose names or aliases match a text, or every project when no text is given, with their basic facts |
| `get_project` | a project's facts, aliases, and counts of files by state |
| `list_project_files` | a page of a project's files with read state and reason, continuing with the returned cursor |
| `get_file` | whether a file of the archive was read, and why not if it was not |
| `check_quote` | whether a text occurs word for word in a document, and where |
| `list_questions` | entries of the office's question log, by text, date, person or rating |
| `get_database` | the version the reader answers from, whether it is complete on this PC or still read from the file server, the date up to which the archive was read, and the progress of the first or a later copy |
| `get_connection` | which AI program is signed in and whether the file server can be reached |

In the reader window, `create_answer` streams newline-delimited JSON. Progress gives the step, the stand-alone question when rewritten, the documents as soon as they are found and each sentence as soon as it is checked. The stream ends with the checked answer or an error. `prepare_answer` starts the AI program for the next question. `stop_answer` cancels the matching request before completion without logging a partial answer. The window rates with `update_answer`. An AI using the tools writes its own answer. The window lists the configured person's conversations with `list_conversations`, reopens one with `get_conversation` and continues it by its id. `copy_database` starts receiving the data and ends when the file server has answered and the first part is there. The rest, and every later copy, reports its progress through `get_database`.

Both windows use `get_settings` and `update_settings` for their own local settings and `open_file` for the original or its folder. An original opens when its ending is that of a plain document, drawing or picture (`server/src/shared/open.rs`). For any other kind the window says so and names the folder button, which works for every file. Packing supplies the initial database folder and the model's address. The folder's address stays out of the repository.

Keeper's program:

| Tool | Does |
|---|---|
| `get_archive` | the state of the archive per project: files, read, not read and why, the date of the last update |
| `update_database` | starts an update; `dry_run` returns what would be added, changed, moved and removed and the estimated minutes |
| `get_update` | the running step, file counts and seconds left, or the last result including failures and reasons |
| `list_project_files` | a page of files by archive folder, with read state and reason |
| `get_document` | opens the indexed text as in the reader |
| `list_candidates` | candidate documents for an unresolved bad answer, using the same search as the reader |
| `list_bad_answers` | answers rated bad that the keeper has not resolved |
| `update_bad_answer` | records the document that answers a question, or that the archive has no answer |

The keeper window can also call `stop_update`. Closing the window leaves the update running. Only a completed publication counts as done.

A skill for each program tells the AI program when to use which tool. The [reader skill in AccountSwitch](https://github.com/hongikarchi/AccountSwitch/blob/main/setup-content/claude/skills/knowthings/SKILL.md) also tells it to cite every sentence and to check quotes with `check_quote`.

### Server and core

Each server starts its own core executable as a long-lived child (ADR-015). The keeper's starts a second one, the reader's: it receives what is published as an office PC does, and the archive screen, the tools and the candidates for a bad answer show that, not the working database. Only UTF-8 JSON lines cross the boundary, requests on stdin and progress, results or errors on stdout, matched by id as defined in the core's `contracts/core.schema.json`. The server handles settings, local file opening, the log, and when the reader looks for a new version. The reader's server also downloads the meaning model. The core keeps the data, model and AI session open, receives the parts, because questions and the copy fill the same store, runs the search and answer or the keeper's build and publication, and accepts stops while work is running. A reader switch leaves in-flight answers on their original version.

## Conversations

- A person can go on asking after an answer. One conversation is one session of the AI program, kept open while the conversation is: the AI still has every earlier question, answer and passage of it (ADR-014). Every follow-up question is searched again, and only its new passages are added.
- A follow-up such as "and when did it start?" holds no words to search by. Before the search the AI turns it, inside the same session, into a question that stands alone; the person sees that question.
- The AI program is started when the person begins to type, and at the latest together with the search, so that the question does not wait for it (ADR-021). It is given nothing before the question. After 30 minutes without a question or typing (a setting) it is ended. The conversation then goes on like one opened again.
- A conversation opened again later, or one that moves from Claude Code to Codex because a call failed, starts a new session that is first given the conversation's questions and answers from the log.
- Every question and its answer are kept in one record for the whole office: everyone can read what was asked, by whom and when, and the answer given. It is a log on the file server: entries are only added, never changed.
- While the file server is unreachable, completed entries wait on this PC for the same database folder to return. The reader never sends them to a different folder.
- Every answer can be rated good or bad, once, by the person who asked. Nothing else is asked of them.
- The keeper's program lists the answers rated bad. For each, the keeper either picks the document that answers it, from the candidates that the same search as the reader's finds for the question, or marks it as having no answer in the archive. The keeper's choice is added to the log as a new entry.

The log lives in the `questions/` subfolder of the database folder with one file per PC per day, so that no two PCs write the same file. Its entries are a question with its answer, a rating, and the keeper's resolution, each a line of JSON in the form of `contracts/question-log.schema.json`, which also says how the files are named and how the entries of one question are read together. It is kept as long as the archive is.

## Screens

What each screen holds and how a person moves between them. The components a screen is made of are in `docs/DESIGN.md`.

Each program has one side menu at the left and no header bar; the program's name stands in the window's title only. It folds to its icons, whose names show on hover and are read by a screen reader; the PC remembers whether it is folded. In a narrow window, and beside an open right column where the window has no room for both, it is folded and opens over the screen. Its foot is one row that opens the settings; folded, the row is the settings icon alone.

A screen that shows documents has three columns: the menu, the screen itself, and at the right the material, the one place where documents show. The border between the screen and the right column can be dragged, and the right column folds; the PC remembers both. In a narrow window the right column opens over the screen.

### Reader

Three screens, and the first start. The menu holds, from the top: a new conversation, which opens Ask at its start and is the marked row there; Projects; Questions; and the person's own conversations, the running one included, each of which opens again and goes on. An open conversation is marked in that list. The row at its foot shows the person's name and, under it, the date up to which the archive was read, or how much of the data has arrived, or that the file server cannot be reached.

| Screen | Holds | Leads to |
|---|---|---|
| Ask (opens first) | at the start only the office's logo with the question box under it, a little above the middle of an otherwise empty screen; once a question is asked, the conversation with its answers and the box below it; after each sentence the numbers of its sources; under each answer, also one that says the archive does not hold it, how many documents it has and the good and bad buttons | a source number opens its passage in the right column |
| Right column of Ask, from the first question on | the question it belongs to: the one whose answer the person last pressed, else the newest; the documents found while the answer is written, then the answer's sources | a document opens its passage |
| Passage, in the right column | the passage the sentence rests on, marked, with the text around it, its [tables](#tables-of-a-document) as tables; the question; project, file name, date; buttons that open the original file and its folder | back to the list of documents |
| Projects | the list of all projects, the latest first, with a box that narrows it by any of a project's names; for one project its basic facts with the documents they rest on, its other names, and its files: read or not read, and why not | a document opens in the right column, which closes again; "ask about this project" opens Ask with the project named |
| Questions | the office's question log, newest first: question, person, date, rating; filters by person, date and rating, and a text search | one entry opens its answer, with its sources in the right column, as they were; "ask again" opens Ask with the question |
| First start | the person's name for the question log, the publication folder only if the installer has no default, a check that Claude Code or Codex is signed in, and one button that begins to receive the data | Ask, as soon as the first part is there |

The first start's values can be changed later under settings, which the menu opens.

A short guide lies over whatever screen is open until it is closed, by its button or in any other way. The PC remembers that, so it shows by itself once on every PC, also on one that used the reader before the guide existed. Settings opens it again; that changes nothing the PC remembers, and the guide goes when the person leaves settings. It says how to ask, how to reach the original behind a sentence, that answers can be rated, that everyone in the office can read the question log, what the reader needs (an AI program signed in, the office network), and, only in the Windows window, that closing the window does not quit.

The Windows reader (ADR-017) has one window per user. Another launch brings it forward.
It remembers its position, size and maximized state. Closing hides it in the tray,
with a notice the first time. The tray menu offers **알것 열기**, 설정, PC를 켤 때 같이 켜기
(off by default), the update, then 종료. Starting with Windows runs the server
without showing the window. Uninstalling removes that startup entry.
The icon is the ink mark on a white disc with a fine grey edge, just 삶 below 48 px.
The tray follows the taskbar theme and display scale.

Only in the Windows window, settings shows the version and shares the tray's
startup switch and update action. The reader checks GitHub Releases a minute
after launch, every six hours and on demand. The action shows checking and
downloading while disabled, allows another check when current or after failure,
and offers to update and restart once downloaded, with one notification.
Quit stops the server and its children and applies a downloaded update without
restarting. If an answer is under way, the reader explains that it must finish
before quitting or restarting. Data or a meaning model that is arriving holds
nothing back: both end at once, the version in use stays, and the next start goes
on with what is missing. Diagnostics do not count this as a failure.

Settings explains automatic diagnostics in one sentence and saves a local copy on request.
The reader keeps a daily JSON-lines file per PC locally and sends missing records to
`diagnostics/` in the publication folder, retrying after disconnection and restart.
[The diagnostic contract](../contracts/diagnostics.schema.json) records each start and time,
app and Windows versions, CPU, RAM, GPU, free disk, both AI programs' presence and sign-in,
first and later copies (bytes and seconds), question id, whether it was read from the file server or found by words alone, step seconds, AI used and outcome
(answer, timeout or error), and failures with stack locations. When writing fails the
core reports the last AI program tried to diagnostics only. Never include questions,
answers, document text, file paths or raw error messages in diagnostics.

States of an answer on the Ask screen:

| State | The person sees |
|---|---|
| Searching and writing | which step is running, and the documents found as soon as the search has them (about a second), before the answer |
| Being written | each sentence as soon as it is checked, in place of the steps, and under it that the answer is still being written. The documents found stay in the right column |
| Answered | the short answer; each sentence with the numbers of its sources; quotes set apart. The good and bad buttons come now |
| A quote not found in its document | the sentence marked as not checked against the original |
| The archive does not hold it | that it does not, the documents found, and a button that tries again with wider words |
| No document matches | that nothing was found; the AI is not called |
| No answer within 30 seconds, or the AI failed | that the answer could not be written, the documents found, and a button that asks again. When sentences were shown, they stay, and it says that the answer stopped there |
| No AI program is signed in | how to sign in, and the documents found |
| The program has just started | that the question waits until the search is ready, for a few seconds. The answer looks as always |
| The data is still arriving | next to the question box, one line: how much has arrived, and that asking works already but takes a little longer. The answer looks as always |
| The meaning model is not ready | that the question waits for it; after the wait of "While the data arrives", the answer found by words alone, marked as that, and later the new answer in its place |
| The disk is too small for the data | how much room is missing; asking goes on from the file server |
| The file server cannot be reached | with a complete version on the PC nothing changes for asking. Without one, that the office network is needed until the data has arrived; it goes on by itself when the network is back |

### Keeper's program

| Screen | Holds | Leads to |
|---|---|---|
| Archive (opens first) | under the title, the date through which the archive was read, then the last update time; totals of files, read and not read; a table of projects with the same counts, sortable; the reasons for not reading, each with its count | a project opens its files with their state and reason |
| Update | a preview of what would be added, changed, moved and removed, with an estimate of the time; a button that starts it; while it runs, the step, the count and the time left; at the end what was read, what failed and why, and that the new version is published | Archive |
| Bad answers | the answers rated bad that are not resolved: the list of their questions and, for the open one, its answer; in the right column the candidate documents found by the same search as the reader's; two actions: "this document answers it", on an opened document, and "the archive has no answer" | the next one |
| Settings | the archive's folders, the folder on the file server where the database is published, and the shared spreadsheet | — |

The menu holds Archive, Update, and Bad answers with their number; the row at its foot shows the same read-through date as the reader.

An update goes on when the window is closed, and can be stopped; a stopped or failed update publishes nothing. During a live update only, the keeper asks Windows to prevent automatic sleep. Reopening the window shows the current progress or last result. After a program interruption the keeper offers to continue a stopped run by previewing the remaining changes and starting again. Long estimates show days and hours. The archive and update result distinguish partially read files from failures.
