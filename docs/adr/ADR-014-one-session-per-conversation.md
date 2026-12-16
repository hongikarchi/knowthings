# ADR-014 One conversation is one session of the AI program

Status: accepted, 2026-12-16 (the user, issue #19).

## Context

- SPEC let a follow-up question carry the last three questions and answers. The user asked for a conversation whose context goes on, not single calls.
- ADR-010's answer call starts Claude Code for every question and keeps no session.

## Decision

- The reader starts Claude Code once per conversation with ADR-010's flags and `--input-format stream-json`, and writes each question with its new passages to the same process. The session lives in that process only; nothing is written to the person's Claude history.
- Codex, the fallback, continues a conversation with `codex exec resume`.
- The question log stays the lasting record. A conversation opened again, or moved to the other program, starts a session from the log's questions and answers, without their old passages.
- A follow-up is first rewritten by the AI, in the session, into a question that stands alone, and that question is searched.

## Checked

Three turns with made-up text in one Claude Code process with ADR-010's flags: the second and third answers used text given only in the first turn; 1.6, 0.8 and 2.9 seconds.

Tested with a made-up memory task on Windows. With ADR-010's flags including `--ephemeral`, the first Codex call succeeded but `resume <thread_id> -` exited 1. With only `--ephemeral` removed, it returned the same thread id and remembered the word. The reader therefore omits that flag for Codex conversations. Codex keeps its own local transcript including passages. The reader never searches that history or resumes by "last". It holds the exact id in memory only and restores reopened conversations from the question log.

## Consequences

- A conversation grows by about 30,000 characters of passages per question. How many questions fit before answers slow down or lose the middle, and what is dropped then, is measured when the reader is built (issue #32).
- The rewrite adds a short call to follow-up questions, inside the 30 seconds. Its effect on finding the document is measured with made follow-up questions (issue #32).
