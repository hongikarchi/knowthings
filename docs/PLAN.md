# knowthings plan

The order of the work and how each step is verified. Tasks and their status live only in the issues, never here.

## Before a pull request

`node scripts/check-structure.mjs` passes.

For [block copies](adr/ADR-018-copy-by-blocks.md), test publication, an
interrupted first copy, changed and skipped versions, damaged or missing blocks
and packs, a full disk, and a question that holds its version while a new one is
published. Compare the reader's byte counts with actual range reads on throttled
local copies, and the received parts with the published ones byte for byte.

## Before the first code

Checks that come before the parts they concern are built (ADR-006, SPEC "Settings of the search"):

| Check | Passes when |
|---|---|
| Settings of the search | a multi-objective search on the made set, tuned on one half and judged on the other, shows the trade-off between answering documents picked and time; the chosen settings and their margins are recorded in an ADR |
| Kiwi in Rust | `kiwi-rs` gives the same word parts as kiwipiepy 0.26.0 on a sample of the corpus |
| The meaning model in Rust | the 8-bit model in the ONNX runtime gives the study's question vectors |
| Office files | kordoc reads a sample of the office's HWP files and scans; ACadSharp reads a sample of old and new DWG with Korean text |
| The signed-in AI program | `claude -p` and `codex exec` can be called with the reader's own instruction and without the person's settings and skills, and answer a question from about 20,000 characters of passages within the 30 seconds left after the search |
| Passages cut on line ends | the search settings hold when passages are cut on line ends instead of the study's fixed 400-character windows |
| Cost of a full build | the time to extract text from a sample of the archive, scans and drawings included, scaled to the whole archive |

## Milestones

In order. The contracts and the core verification (milestones 4 and 5) come before the screens, as an exception to the stages (AGENTS.md); the rest of the back end (milestones 7 to 9) starts only after the user has confirmed the screens (milestone 6). Each milestone is a GitHub milestone; its issues name the SPEC section they serve.

| # | Milestone | SPEC sections | Verified by |
|---|---|---|---|
| 1 | Promise | — | the user approved `docs/PRD.md` (done, 2026-12-15) |
| 2 | Behaviour | all | the user approved `docs/SPEC.md` and ADR-002 to ADR-006 (done, 2026-12-16) |
| 3 | Checks before the first code | Answering a question, Settings of the search, Who calls the AI, Parts | every row of "Before the first code" passes, or its finding has changed SPEC or an ADR and the user has seen it |
| 4 | Contracts | The database, API and MCP tools | the database layout and the API operations are written once in `contracts/`; every part that will use them reads them from there |
| 5 | Core verified | Answering a question, Settings of the search, Who calls the AI, The database | without a screen, the real core in Rust builds the database from the corpus and answers the made set's judging half end to end: search, the answer call and the quote check; the share of answering documents picked is the study's within its margin, search takes about a second on a PC without a graphics card, the answer comes within 30 seconds or the sources are shown, and no unchecked quote is shown (issue #39)
| 6 | Screens | Answering a question, Conversations, Parts (the keeper's screen) | the screen plan is in SPEC; the design system is connected; the front is built directly in code with sample data, without wireframes or mockups (AGENTS.md); **the user confirms the front** |
| 7 | The keeper's program | Parts (Builder), The database, Taking the database, Conversations (bad answers) | on a copy of the archive it builds the database from nothing and then from a day's change; the archive screen shows every file's state and reason; the database is published under a new name with its pointer file; bad answers can be resolved |
| 8 | The reader | Answering a question, Settings of the search, Taking the database, Conversations, Who calls the AI | on the made set's judging half the reader reaches the chosen settings' share within 30 seconds on an ordinary office PC without a graphics card; every quote is checked; the log, ratings and follow-up questions work; a new database version is taken while answering |
| 9 | AI access | API and MCP tools | both MCP servers answer on their ports with the tools of SPEC; the skills are shipped through AccountSwitch; Claude Code and Codex find a document and check a quote through them |
| 10 | Packing and release | Parts | [Reader beta](adr/ADR-017-packed-reader.md) first, keeper later. Check the packed files and contracts, install, copy, ask twice, reopen, compare local and shared diagnostics. Check background launch, tray and settings, window restoration, busy refusal, update with restart and on quit, and uninstall. Beta diagnostics replace a separate second-PC trial. |
| 11 | Beta | every Success item | the reader is installed on the office's PCs; once the staff set holds at least 50 answerable and 20 unanswerable questions, every Success item of the PRD is measured on it as "Measuring the Success items" says and holds |

Milestone 3's rows that touch different things run at the same time: the search settings, Kiwi and the model in Rust, office files, the AI program, and the cost of a full build. Passages cut on line ends waits for the search settings.

## Packed parts

The order in which [ADR-020](adr/ADR-020-packed-parts-on-the-pc.md) is built, inside milestone 11. Each step goes to `main` by itself and leaves it working. Rows 1 to 3 do not depend on the byte layout of the parts.

| # | Step | Needs | Verified by |
|---|---|---|---|
| 1 | The search asks for vectors, word lists, texts and names through one interface | – | the harness gives the same documents and passages in the same order as before on every made question |
| 2 | Publishing parts as blocks, receiving them, reading a range that has not arrived yet, one version per question | – | "Before a pull request", block copies |
| 3 | The meaning model outside the data, with its word table at 8 bits | – | the same vector as the whole model on every made question; a download from a local web server that is cut off, damaged or replaced |
| 4 | The byte layout of the parts, in `contracts/` | the measurements of #100 | the comparison is in issue #100 |
| 5 | Making the parts, and the search over them | 1, 2, 4 | in pairs on the made questions, not worse than the search on the working database, and with the warning of a weak match on the same questions; every document's text comes back byte for byte |
| 5a | Updating the parts: numbers that stay, word lists in layers, the catalogue changed in place | 5 | the same ranking as from parts made anew, on the made questions and on a small made-up database; the bytes of an update of 300 documents |
| 6 | Answering from the file server while the parts arrive | 2, 5 | the made questions with only the first part and the model on the PC, against the values of ADR-020 |
| 7 | First start, settings and the states of an answer | 2 | the user confirms the screens with sample data |
| 8 | The built program as a whole | all | ADR-020's tables of quality and time again on the packed program, the size of a usual update, and a 0.9.2 PC with old data that is updated |

Publishing the parts for the staff and releasing the reader that follows them wait for the user's yes, in the order of SPEC "Changing the layout".

## Measuring the Success items

The question sets live in `data/questions/`, outside git. A set that changes gets a new version, and scores of different versions are not compared.

| Set | Built from | Used for |
|---|---|---|
| Made | questions written from the archive (`data/questions/made-v1/`) | tuning the search |
| Staff | the beta's question log: a question rated good counts its cited sources as its answer; a question rated bad counts the document the keeper picked, or no answer when the keeper marked it so | judging the Success items only. The search is never tuned on it; if it must be, half is set aside and only the other half is used |

| Success item | Measured as |
|---|---|
| Finding a document | the staff set's answerable questions are run again on the release as installed; a question counts when a source of the answer is its answering document, an exact copy of it, or a version of it. Counting the cited sources of a good-rated answer as its answer misses better documents the asker did not know, so this number runs somewhat high |
| Staff find the answers useful | good ratings ÷ all ratings during the beta |
| Saying it does not know | the staff set's no-answer questions run again; a made-up answer is one that answers instead of saying the archive does not hold it |

It is measured before every release once the staff set is large enough, and the result is written in that release's issue.

