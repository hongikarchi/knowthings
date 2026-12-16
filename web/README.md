# web

The screens of both programs, the reader's and the keeper's (ADR-006). The builds in `dist/reader/` and `dist/keeper/` use their [local servers](../server/README.md) at the same origin. Development uses made-up samples (`src/lib/sample/`) in the contracts' shapes. How it looks: `docs/DESIGN.md`.

Needs Node 22 or newer. Run in this folder:

| To | Command |
|---|---|
| install, once per worktree | `npm ci` |
| open both while working | `npm run dev`, then `http://127.0.0.1:47200/` (reader) and `http://127.0.0.1:47200/keeper.html` (keeper) |
| build both, or one | `npm run build`, `npm run build:reader`, `npm run build:keeper` |
| check types, tests and format | `npm run check` |

While working, the small tab at the top of the reader (견본) shows each state of an answer. It is not in a build.
