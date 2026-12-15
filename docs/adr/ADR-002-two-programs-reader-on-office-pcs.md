# ADR-002 Two programs: a builder, and a reader installed on each office PC

Status: accepted, 2026-12-15.

## Context

- The archive keeps growing, and the PRD promises that a change is reflected within 24 hours. The first 알것 had no way left to take in new documents.
- Considered and not chosen: one always-on office PC that serves everyone through a browser; a web deployment reachable from outside the office.
- The database holds the text of contracts and minutes, with real names.

## Decision

- Two programs: a builder that makes and updates the database, and a reader that searches it and answers.
- The database lives on the office's file server.
- The reader is installed on each office PC, delivered the way the office's other programs are (AccountSwitch, Design System).
- Nothing is served on the web, inside or outside the office.

## Consequences

- The two programs meet only through the database, so its layout is a contract between them.
- Every PC needs its own install, its own updates, and the key of the AI service.
- The reader must keep working while the builder updates the database.
- A phone, or use from outside the office, needs a new decision; the PRD lists it as not in scope.
