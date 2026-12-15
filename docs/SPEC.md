# knowthings specification

How the project behaves. A behaviour change is written here before the code that implements it.

## Parts

Two programs (ADR-002).

| Part | Runs | Does |
|---|---|---|
| Builder | on one office PC that can read the archive | reads the new, changed, moved and removed files of the archive, takes their text, and writes the database to the office's file server |
| Reader | installed on each office PC | takes the database from the file server, finds documents and answers questions. It never writes to the archive or to the database |

Not specified yet: the database's layout, how the reader takes the database, how and when the builder runs.

## Answering a question

AI is called once per question, to write the answer (ADR-003).

| Step | Done by | What happens |
|---|---|---|
| 1. Read the question | code | the sentence is split into word parts on the PC; project names and their aliases, years and kinds of document are recognized |
| 2. Find candidates | code | documents are ranked by how well their words match the question's |
| 3. Reorder the candidates | not specified yet | whether a model reorders the top candidates, and which one, is chosen by measurement (`docs/PLAN.md`) |
| 4. Pick passages | code | the passages of the top candidates that carry the question's words are cut out |
| 5. Write the answer | AI | one call: the question and the passages go in; sentences come out, each naming the document it rests on. When the passages do not hold the answer, the answer says so |
| 6. Check the quotes | code | every quoted passage is looked up word for word in its document |

Nothing judges who may see a document: everyone sees every document (`docs/PRD.md`).

Not specified yet: how words that differ but mean the same are matched, what happens to a quote that is not found, what a person sees.

## Conversations

- A person can go on asking after an answer. The earlier questions and answers of the conversation are taken into account, and every follow-up question is searched again.
- Every question and its answer are kept in one record for the whole office: everyone can read what was asked, by whom and when, and the answer given.

Not specified yet: where the record is kept and for how long, how many earlier turns a follow-up carries.
