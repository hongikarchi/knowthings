# knowthings plan

The order of the work and how each step is verified. Tasks and their status live only in the issues, never here.

## Before a pull request

`node scripts/check-structure.mjs` passes, and so do the checks of the changed parts (`structure.json`). A change to the packed parts also needs its row of "Packed parts".

## Milestones

In order, except that 4 and 5 came before the screens (the user, 2026-12-16). Each milestone is a GitHub milestone; its issues name the SPEC section they serve.

| # | Milestone | SPEC sections | Verified by |
|---|---|---|---|
| 1 | Promise | — | the user approved `docs/PRD.md` |
| 2 | Behaviour | all | the user approved `docs/SPEC.md` and ADR-002 to ADR-006 |
| 3 | Checks before the first code | Answering a question, Settings of the search, Who calls the AI, Parts | each choice that the code rests on was measured on the office's own files and questions, and is recorded in ADR-007 to ADR-010 |
| 4 | Contracts | The database, API and MCP tools | the database layout and the API operations are written once in `contracts/`; every part that uses them reads them from there |
| 5 | Core verified | Answering a question, Settings of the search, Who calls the AI, The database | without a screen, the real core in Rust builds the database from the corpus and answers the made set's judging half end to end: search, the answer call and the quote check; the share of answering documents picked is the study's within its margin, search takes about a second on a PC without a graphics card, the answer comes within 30 seconds or the sources are shown, and no unchecked quote is shown (issue #39) |
| 6 | Screens | Answering a question, Conversations, Screens | the screen plan is in SPEC; the design system is connected; the front is built directly in code with sample data, without wireframes or mockups (AGENTS.md); **the user confirms the front** |
| 7 | The keeper's program | Parts (Builder), The database, Taking the database, Conversations (bad answers) | on a copy of the archive it builds the database from nothing and then from a day's change; the archive screen shows every file's state and reason; the data is published under a new name with its pointer file; bad answers can be resolved |
| 8 | The reader | Answering a question, Settings of the search, Taking the database, Conversations, Who calls the AI | on the made set's judging half the reader reaches the chosen settings' share within 30 seconds on an ordinary office PC without a graphics card; every quote is checked; the log, ratings and follow-up questions work; a new version of the data is taken while answering |
| 9 | AI access | API and MCP tools | both MCP servers answer on their ports with the tools of SPEC; the skills are shipped through AccountSwitch; Claude Code and Codex find a document and check a quote through them |
| 10 | Packing and release | Parts | the reader first, the keeper later: "Releasing" below |
| 11 | Beta | every Success item | the reader is installed on the office's PCs; once the staff set holds at least 50 answerable and 20 unanswerable questions, every Success item of the PRD is measured on it as "Measuring the Success items" says and holds |

## Packed parts

How a change to the parts of [ADR-020](adr/ADR-020-packed-parts-on-the-pc.md) is verified. The made questions are those of "Measuring the Success items".

| What changes | Verified by |
|---|---|
| The search | in pairs on the made questions, not worse than the search on the working database, and with the warning of a weak match on the same questions. A change that is to find the same gives the same documents and passages in the same order on every one of them |
| Making the parts | every document's text comes back byte for byte |
| Updating the parts | the same ranking as from parts made anew, on the made questions and on a small made-up database; the bytes of an update of 300 documents |
| [Block copies](adr/ADR-018-copy-by-blocks.md) | publication, an interrupted first copy, changed and skipped versions, damaged or missing blocks and packs, a full disk, and a question that holds its version while a new one is published. The reader's byte counts match the actual range reads on throttled local copies, and the received parts match the published ones byte for byte |
| Answering while the parts arrive | the made questions with only the first part and the model on the PC, against the values of ADR-020 |
| The meaning model | the same vector as the whole model on every made question; a download from a local web server that is cut off, damaged or replaced |
| The built program as a whole | ADR-020's tables of quality and time on the packed program, the size of a usual update, and a PC with the data of an earlier release that is updated |

## Releasing

The user says yes to every release and to every publication of data. When both change their form, the order is that of SPEC "Changing the layout". How a version is built and published is in [ADR-017](adr/ADR-017-packed-reader.md).

1. Try the packed reader before the tag. Check the packed files and contracts, install, copy, ask twice, reopen, compare local and shared diagnostics. Check background launch, tray and settings, window restoration, busy refusal, update with restart and on quit, and uninstall. Beta diagnostics replace a separate second-PC trial.
2. After each public release, enter it in the office's project-manager with `create_release`.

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

