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
