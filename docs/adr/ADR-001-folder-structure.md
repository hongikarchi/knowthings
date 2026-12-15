# ADR-001 Folders and file names follow the code-manager rules

Status: accepted, 2026-12-15.

## Context

- A project whose folders are made up as the work goes ends with loose files at the root, leftover probes and the same file in two places.

## Decision

- Folders, file names, the scratch folder and where tests live follow the `code-manager` skill's `references/structure.md`.
- `scripts/check-structure.mjs` checks it. An exception is written into `structure.json`, under `allow`, with its reason.

## Consequences

- A new kind of file gets a place in the tree, or an exception with a reason, before it is committed.
