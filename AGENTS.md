# Working notes

knowthings: a from-scratch rebuild of 알것 (KnowThings), the in-house search and Q&A system over Lifethings' NAS archive (project documents, minutes, contracts, proposals). Used by the office's staff to find past documents and get cited answers.

The office's documents never go into git: the source corpus lives in the git-ignored `data/` folder. The old system, kept read-only on the NAS at `\\Lifethings\Lifethings_02\알것`, is reference only; no code is copied from it.

| Need | Read |
|---|---|
| Why it exists, for whom, what success is, what it does not do | `docs/PRD.md` |
| How it behaves | `docs/SPEC.md` |
| How it looks, where the design values come from | `docs/DESIGN.md` |
| Order, milestones, how to verify | `docs/PLAN.md` |
| Why a decision was made | `docs/adr/` |
| Which common skills the project uses, and their values | `SKILLS.md` |
| What it is, for people | `README.md` |

## Language

- Agent-facing documents (these notes, SPEC, PLAN, ADRs), code comments and commits are in English.
- People-facing text (README, every string a user sees, issues) is in the user's language.

## Rules

- The user's current request comes first.
- **Docs first.** A behaviour change updates SPEC before code. Order and verification go to PLAN, reasons to `docs/adr/`.
- **Promise.** A change of who the product is for, why it exists, what success is or what it does not do updates `docs/PRD.md` before SPEC and code. Behaviour stays in SPEC; neither repeats the other.
- **Structure.** Folders, file names and where tests live follow the `code-manager` skill (`references/structure.md`); this project's parts and exceptions are in `structure.json`. `node scripts/check-structure.mjs` checks it before a pull request.
- Throwaway probes and notes go into `.scratch/` and are deleted when the task ends.
- **The repository is public.** No text of an office document, no project, file or person's name from the archive, and no measured result tied to one, goes into a commit, an issue, a pull request or a test. Examples and test data are made up. Question sets and anything built from the archive stay in `data/`.
- **Stages.** The product is built in the `code-manager` stages (promise, behaviour, order, screens, features). Each stage ends with the user's review: the next stage starts only after the user has approved the last one.
- **Exception to the stages (user, 2026-12-16).** The core search is verified before the screens: the contracts and a headless run of the real core, from building the database to the checked answer, come before the screens stage. The rest of the back end still waits for the user's yes on the screens.
- **Exception to the stages (user, 2026-12-16).** No wireframes or mockups in Figma: the screens are built directly in code, in `web/` with sample data and no back end, and the user reviews them there.
- **Design system.** The office preset of the Design System program, in `web/` (`docs/DESIGN.md`). Every colour, size and gap comes from it; none is invented. No screen beyond the skeleton before the screen plan (`docs/PLAN.md`, milestone 6).

## Work tracking

Work is tracked in GitHub issues (`hongikarchi/knowthings`), written in easy Korean as the global instructions say.

## Workspaces (Paseo)

- Branch prefix `knowthings`. Direct flow: task branches `knowthings_<task>` start from `origin/main` and their PRs target `main`. Other names follow the naming table in the `paseo-workflow` skill.
- The coordinator works in the main checkout on `main`, changes no code there, and never stashes, resets or switches branches there.
- Each task gets a Paseo workspace on a new worktree branched off `origin/main`; an agent already in a worktree works in place and opens its PR from it.
- Archiving a workspace backs up what git does not keep (`paseo.json` teardown) into the folder each PC sets with `git config paseo-workflow.backupDir`, usually `%USERPROFILE%\Desktop\knowthings-backup`.

## Environment

To build, configure and run the [reader](server/README.md#시작과-종료) or [keeper](server/README.md#관리-프로그램) on this PC, follow the server guide. Use separate local settings folders. For the core alone see [core/README.md](core/README.md), and for the sample screens see [web/README.md](web/README.md).

Big jobs on this PC (archive reads, embedding, builds, measuring) use at most half of the cores (affinity `0x3FF` of 20) at priority below normal, set on the parent process so that its children inherit it and checked on the running process. Only one such job runs at a time over all knowthings agents.
