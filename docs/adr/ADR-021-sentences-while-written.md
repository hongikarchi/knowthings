# ADR-021 Checked sentences are shown while the answer is written

Status: proposed, 2026-12-29 (issue #123). The user asked for text that flows in as in chat programs instead of an answer that appears at once.

## Context

- The window showed nothing of the answer until the whole of it was written and checked, 4 to 12 seconds after the question.
- Claude Code gives its text in pieces (`--include-partial-messages`, already among ADR-010's flags). Codex gives one finished message.
- SPEC promises that a quote is shown only when it is word for word in its document. Text shown as the AI writes it would break that until the check.
- The first question of a conversation also waited for Claude Code to start (issue #100, candidate 8).

## Options

| Option | First text | Verdict |
|---|---|---|
| Letters as the AI writes them, quotes checked at the end | earliest | shows unchecked text, and a corrected quote would change before the reader's eyes |
| Sentences without their quotes first, quotes later | a little earlier than whole sentences | a sentence would stand there before anyone knows whether its source holds it |
| **Whole sentences, each once its quotes are checked, and a flow of words in the window** | **after the first sentence** | **chosen** |

## Decision

1. **The unit is a sentence with its sources and quotes.** The core reads the finished objects out of the unfinished JSON. It starts only when the reply begins with `{"found":true,"sentences":[`, the form the instruction asks for. Any other beginning is read when it is complete, as before.
2. **What is shown stays.** A sentence with a wrong quote holds back those after it instead of leaving a gap that is filled later. Once a sentence is out, a failure ends the answer instead of handing the question to Codex: a second writer would word the shown sentences differently. SPEC "While the answer is written" lists every case.
3. **An answer that ends early keeps its status** (`ai_late`, `ai_failed`) and now has sentences. No new status is needed, and the forms of the log and the answer stay as they are.
4. **The flow is the window's alone.** All text is in the page when it arrives, and only its opacity is animated. Copying and screen readers therefore never meet half a sentence.
5. **Claude Code is started when the person begins to type**, with ADR-010's flags and no text of the question. Its start event comes only with the first question, so the check for tools, MCP servers and skills runs there, before any of its text is used. After 30 minutes without use (`ai_idle_minutes`) it is ended.

## Measured

2026-12-29, half the cores of an office PC, the whole archive on the PC. 8 questions, each asked once to the program before and once to the one after, in turns, each in a new conversation. "After" had 3 seconds of typing in which Claude Code started. 7 of the 8 were answered, with 1 to 4 sentences.

| Seconds after the question, median of the 7 answered | Before | After |
|---|---|---|
| First text | 6.4 | 4.4 |
| Whole answer | 6.4 | 5.0 |

- The first text came 1.4 to 2.9 seconds earlier in 5 of the 7 pairs and at the same time in one. In the last one the AI took long both times, 11 seconds before and 17 after.
- 0 to 2.2 seconds lie between the first sentence and the whole answer. An answer of one sentence gains nothing from decision 1.
- The whole answer can come earlier only by the start of Claude Code, 0.7 seconds (issue #100). The median difference within the pairs is the same 0.7 seconds; single pairs differ by more, because the AI's own time varies.
- What is left of the wait, 2.6 seconds and more, is the AI before the end of its first sentence. The search takes 0.2 seconds.
- Claude Code waiting for a question holds 158 MB.

## Consequences

- The first text comes earlier, but not at once. Only the AI could shorten the rest.
- When Claude Code fails after its first sentence, the reader sees a part of an answer and a button that asks again. Before, Codex would have written the whole one.
- A person who types and does not ask has started a program that ends after 30 minutes.
