# knowthings specification

How the project behaves. A behaviour change is written here before the code that implements it.

## Parts

Two programs (ADR-002), both for Windows only. Which part of the code goes into which program, and in which language, is ADR-006.

| Part | Runs | Does |
|---|---|---|
| Builder | on the keeper's PC, with a screen of its own | shows what the archive holds: per project, how many files, how many were read, why the others were not, and the date of the last update. On the keeper's action it reads the new, changed, moved and removed files of the archive and the office's shared budget and schedule spreadsheet, takes their text (scans by character recognition, drawings by their titles, title blocks and notes), and writes the database to the office's file server |
| Reader | installed on each office PC | takes the database from the file server, finds documents and answers questions. It never writes to the archive or to the database |

Not specified yet: the database's layout, how the reader takes the database.

## Answering a question

AI is called once per question, to write the answer (ADR-003).

| Step | Done by | What happens |
|---|---|---|
| 1. Read the question | code | the sentence is split into word parts on the PC; project names and their aliases, years and kinds of document are recognized |
| 2. Find candidates | code | documents are ranked by how well their words match the question's |
| 3. Reorder the candidates | code, on a PC with a graphics card only | a reordering model sorts the top candidates again; a PC without one skips this step (ADR-005) |
| 4. Pick passages | code | the passages of the top candidates that carry the question's words are cut out |
| 5. Write the answer | AI | one call: the question and the passages go in; sentences come out, each naming the document it rests on. When the passages do not hold the answer, the answer says so |
| 6. Check the quotes | code | every quoted passage is looked up word for word in its document |

Nothing judges who may see a document: everyone sees every document (`docs/PRD.md`).

The answer is short first: the point in a few sentences, with its sources. More detail comes when the person asks for it.

A source opens the passage the sentence rests on, and from there the original file and its folder on the file server.

The reader's screen shows the date up to which the archive was read.

Not specified yet: how words that differ but mean the same are matched, what happens to a quote that is not found, what a person sees.

## Who calls the AI

No key of an AI service is needed to start with: the answer is written by the AI program the person already has signed in on the PC.

There are two ways to ask, over the same search:

| Way | Who is in charge | What is promised |
|---|---|---|
| In the reader's window: the main way | code runs the fixed steps of "Answering a question"; the AI program is called only to write the answer, with the reader's own instruction | the Success items of `docs/PRD.md` are measured and kept here |
| From the AI program (Claude, Codex) | the AI calls the reader's search, document and quote-check operations as tools, as often as it chooses | nothing is promised: it is for looking into something over several searches, or for going on to other work with the answer |

The reader opens itself to the AI program as the office rule says (code-manager skill, `references/ai-access.md`): one API that its own window also uses, an MCP server that wraps it, and a skill. It has no command for a terminal: people ask in the window and the AI program uses the MCP tools, so nobody needs one.

Not specified yet: the API's operations; whether the AI program can be called without the person's own settings and skills (if it cannot, that call uses a key of the office).

## Conversations

- A person can go on asking after an answer. The earlier questions and answers of the conversation are taken into account, and every follow-up question is searched again.
- Every question and its answer are kept in one record for the whole office: everyone can read what was asked, by whom and when, and the answer given. It is a log on the file server: entries are only added, never changed.
- Every answer can be rated good or bad, once, by the person who asked. Nothing else is asked of them.
- The keeper's program lists the answers rated bad. For each, the keeper either picks the document that answers it, from candidates an AI program finds with the reader's search, or marks it as having no answer in the archive. The keeper's choice is added to the log as a new entry.

Not specified yet: where the record is kept and for how long, how many earlier turns a follow-up carries.
