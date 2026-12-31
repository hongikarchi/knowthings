# ADR-015 One long-lived Rust child per program

Status: accepted, 2026-12-16 (the user's go for the build). [ADR-022](ADR-022-server-in-rust.md) moves the server from TypeScript to Rust; it still starts the core as its child.

## Context

Opening the database and loading the model per request would add to every search. Follow-ups also need a live AI session (ADR-014).

## Decision

The TypeScript server starts the program's Rust executable and keeps it running. They exchange only JSON lines with request ids over stdin and stdout. The core owns [the message schema](../../contracts/core.schema.json) and references the server's OpenAPI payloads. This settles the library boundary left open in ADR-011 and places the answer call from ADR-006 in the core. The keeper can use the same search for candidates without a running reader.

## Consequences

Both programs can be built separately. A stop can reach the child during work. The server can restore a lost session from the question log and must fail pending requests if the child exits.

## The start

Status: accepted, 2026-12-29 (chosen by the user among the candidates of #100)

Until version 0.10.0 the server gave its address to the window only after the data and then the model were open, and the window made its page only after that. So the page came last. Now three things run at the same time:

- The window makes its page while the server starts, once it is itself on the screen.
- The server listens and gives its address at once, and asks the core for the data and the model together.
- The core reads the model while it opens the data, and lets every request that needs the data wait. It says which version will answer before it opens it. The core waits, not the server, because it already knows how to let a question wait, say so and be stopped.

Measured on one PC with about 5.3 million passages, half of its cores (10 of 20) at a priority below normal, files read before (not the first start after the PC was turned on), the same code without and with this change, five runs each in turn, the rest of the PC 19 to 46 percent busy. Median (least to most) in milliseconds from the start of the program:

| Step | Before | Now |
|---|---|---|
| Bare window (nine runs each) | 204 (200-343) | 205 (171-282) |
| Page usable, a question can be typed | 4225 (3904-5822) | 1240 (933-1906) |
| Question accepted | 4284 (3936-5882) | 1288 (990-1959) |
| Documents of that first question found | 4597 (4191-6176) | 3527 (3049-5109) |

With four cores (five runs each) the page was usable after 1611 instead of 4696, and the documents were found after 3653 instead of 5127. All 406 made questions gave the same search results as before, byte for byte.

- The bare window was never what took long, so nothing was changed to make it earlier.
- Of the opening, the word analyzer takes about 1.8 s, the model 1.0 s, the rest 0.2 s. Side by side the model costs nothing, so the analyzer is what is left to wait for.
- **Dropped: opening the previous data only when an old citation asks.** It has been so since the parts of [ADR-020](ADR-020-packed-parts-on-the-pc.md): an earlier version is opened, in 0.09 s, only when a citation names it. Keeping one costs the start about 0.015 s. The copy from before the parts is never opened and is deleted when the first part has arrived.
