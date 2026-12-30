# ADR-003 Code does the search; AI writes the answer

Status: accepted, 2026-12-15. [ADR-012](ADR-012-passage-pick.md) replaced "one call per question": the AI may ask once for more passages.

## Context

- The first 알것 called AI models many times per question (to read the question, to search in a loop, to write, to judge the result) and ran a reordering model that needed a graphics card. A question was slow and could cost up to about 1.8 US dollars.
- The PRD promises an answer within 30 seconds, under 100 won on average, on a PC with no special hardware.

## Decision

- Reading the question, finding and ranking candidates, picking passages and checking quotes are code that runs on the PC.
- In the reader's window, AI writes the answer, in one call per question. It is the AI program the person has signed in on the PC, so no key of an AI service is needed to start with.
- The same search is also open to that AI program as tools. There the AI is in charge and nothing is promised: what is searched, how often, and whether quotes are checked vary with the model and the person's settings, which is why the window is the main way.
- A model that reorders candidates is added only if a measurement on the question set shows that ranking by code falls short of the PRD's numbers. Code ranks first, and the model sees only the top candidates. Which model, and whether it runs on every question or only on unclear ones, is a later ADR.
- No AI judges whether a document may be shown.

## Consequences

- The answer rests on the ranking by code: what code does not bring to the top, the AI never reads.
- Words that differ but mean the same (설계비, 용역비) are not matched by code alone; SPEC has to say how they are handled.
- A question costs one call, and the number of passages sent sets its price.
