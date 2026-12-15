# Working notes

knowthings: a from-scratch rebuild of 알것 (KnowThings), the in-house search and Q&A system over Lifethings' NAS archive (project documents, minutes, contracts, proposals). Used by the office's staff to find past documents and get cited answers.

The office's documents never go into git: the source corpus lives in the git-ignored `data/` folder. The old system, kept read-only on the NAS at `\\Lifethings\Lifethings_02\알것`, is reference only; no code is copied from it.

| Need | Read |
|---|---|
| Why it exists, for whom, what success is, what it does not do | `docs/PRD.md` |
| How it behaves | `docs/SPEC.md` |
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

## Environment

Not described yet. Say what must be installed and how the project is run.
