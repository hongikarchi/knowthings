# knowthings plan

The order of the work and how each step is verified. Tasks and their status live only in the issues, never here.

## Before a pull request

`node scripts/check-structure.mjs` passes.

## Milestones

None yet. Each milestone is one row, in order. In a product with `docs/PRD.md`, they follow the stages promise, behaviour, order, screens, features, and the back end starts only after the user has confirmed the screens.

| Milestone | Verified by |
|---|---|
| Promise | every promised feature has a Success item in `docs/PRD.md`; the user approves it |
| Question set | at least 50 questions staff really ask, each with the documents that answer it, and at least 20 the archive cannot answer, are collected from the office and kept in `data/` |
| Behaviour | each Success item is served by a section of `docs/SPEC.md`; the open choices of SPEC (how candidates are reordered, the database) are settled by measuring on the question set and recorded as ADRs; the user approves it |
| Order | every SPEC section has a milestone here and an issue |
| Screens | the user confirms the front |
| Features | every Success item of the PRD is measured on the question set and holds |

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

