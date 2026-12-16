# ADR-015 One long-lived Rust child per program

Status: accepted, 2026-12-16 (the user's go for the build)

## Context

Opening the database and loading the model per request would add to every search. Follow-ups also need a live AI session (ADR-014).

## Decision

The TypeScript server starts the program's Rust executable and keeps it running. They exchange only JSON lines with request ids over stdin and stdout. The core owns [the message schema](../../contracts/core.schema.json) and references the server's OpenAPI payloads. This settles the library boundary left open in ADR-011 and places the answer call from ADR-006 in the core. The keeper can use the same search for candidates without a running reader.

## Consequences

Both programs can be built separately. A stop can reach the child during work. The server can restore a lost session from the question log and must fail pending requests if the child exits.
