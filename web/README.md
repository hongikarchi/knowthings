# web

The screens of both programs, the reader's and the keeper's (ADR-006). There is no server yet: `src/lib/reader-api.ts` and `src/lib/keeper-api.ts` are the one place each program gets its data from, and they give made-up samples (`src/lib/sample/`) in the contracts' shapes. How it looks: `docs/DESIGN.md`.

Needs Node 22 or newer. Run in this folder:

| To | Command |
|---|---|
| install, once per worktree | `npm ci` |
| open both while working | `npm run dev`, then `http://127.0.0.1:47200/` (reader) and `http://127.0.0.1:47200/keeper.html` (keeper) |
| build both, or one | `npm run build`, `npm run build:reader`, `npm run build:keeper` |
| check types, tests and format | `npm run check` |

While working, the button at the top right of the reader (견본) shows each state of an answer. It is not in a build.
