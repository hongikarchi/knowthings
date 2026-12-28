# ADR-014 One conversation is one session of the AI program

Status: accepted, 2026-12-16 (the user, issue #19).

## Context

- SPEC let a follow-up question carry the last three questions and answers. The user asked for a conversation whose context goes on, not single calls.
- ADR-010's answer call starts Claude Code for every question and keeps no session.

## Decision

- The reader starts Claude Code once per conversation with ADR-010's flags and `--input-format stream-json`, and writes each question with its new passages to the same process. The session lives in that process only; nothing is written to the person's Claude history.
- [ADR-021](ADR-021-sentences-while-written.md) starts that process before the question and ends it after a long idle time.
- Codex, the fallback, continues a conversation with `codex exec resume`.
- The question log stays the lasting record. A conversation opened again, or moved to the other program, starts a session from the log's questions and answers, without their old passages.
- A follow-up is first rewritten by the AI, in the session, into a question that stands alone, and that question is searched.

## Checked

Three turns with made-up text in one Claude Code process with ADR-010's flags: the second and third answers used text given only in the first turn; 1.6, 0.8 and 2.9 seconds.

Tested with a made-up memory task on Windows. With ADR-010's flags including `--ephemeral`, the first Codex call succeeded but `resume <thread_id> -` exited 1. With only `--ephemeral` removed, it returned the same thread id and remembered the word. The reader therefore omits that flag for Codex conversations. Codex keeps its own local transcript including passages. The reader never searches that history or resumes by "last". It holds the exact id in memory only and restores reopened conversations from the question log.

### Reader pilot (issue #32)

This was a continuity check, not a new quality estimate. Start with made judging questions for which the expected document ranks first. Ask short follow-ups about the same evidence (date, quotation, project, detail or summary) without repeating its name. A hit means that the expected document or an exact copy appears in the passages sent for the new question. The sample is deliberately easy and correlated within conversations. Wilson 95% intervals below are descriptive only.

| Request | Median to documents | Median to a completed answer | Answer within 30 s |
|---|---|---|---|
| First | 1.6 s (2) | 4.9 s (3) | 3/3 (44–100%) |
| Follow-up | 12.9 s (9) | 17.0 s (8) | 8/10 (49–94%) |

The two browser turns timed only the complete reply. The other turns timed the streamed documents as well. The rewrite retrieved the expected document 10/10 times (72–100%). The two timeouts still showed the documents. A separate interrupted copy trial was excluded. Search parity was checked separately with AI unavailable. Ordered document ids matched the original harness for 10/10 questions (72–100%).

## Consequences

The eight-turn Codex conversation had one timeout in each half. Median time to a terminal reply increased from 16.0 to 23.4 seconds. A timeout discards the live session. The next turn restores questions and answers without the previous passages. This run therefore does not establish that eight uninterrupted turns fit or identify a safe turn count for pruning. Keep the full live context until interruption or reopening. Measure again on varied staff questions.
