# ADR-010 The answer is written through the AI program signed in on the PC

Status: accepted, 2026-12-16 (the user, issue #18): Claude Code first, Codex when Claude Code is missing or fails, with the office's shared global instructions accepted and no separate sign-in; the instruction asks for quotes exact to spacing and punctuation, never shortened; at 30 seconds the reader shows the sources without an answer. The quote difference (35 of 39 against 38 of 38) is within chance (Fisher's exact test, two-sided p about 0.12).

## Context

- ADR-003: in the reader's window, one AI call per question writes the answer, through the AI program the person has signed in on the PC, so no key of an AI service is needed to start with.
- SPEC "Who calls the AI" left open whether that program can be called without the person's own settings, memory, instructions, skills, hooks and MCP servers; if not, that call uses a key of the office.
- PRD: an answer within 30 seconds. The answer call gets what is left after the search.
- Issue #18 asked, for `claude -p` (Claude Code) and `codex exec` (Codex CLI), both installed and signed in with a subscription on one office PC: can they run on the reader's own instruction only, how long do they take on about 10,000, 20,000 and 30,000 characters of passages, and do they keep the answer form.

## How it was measured

- One PC (the ADR-004 PC), Windows 11, Claude Code 2.1.347, Codex CLI 0.177.4, both signed in with a subscription; no API key in the environment. Current CLI help and documentation were read on 2026-12-16.
- 48 made questions with their fused first 30 documents (ADR-005's chooser test). Each passage was widened around the chosen passage to 1/30 of the budget and given an id `S1`..`S30` with project, file name and date in front. Bundles measured about 11,700, 21,400 and 30,600 characters.
- Per program, in sequence: 10 questions at each of the three sizes, 10 unanswerable questions (a question with the passages of another project's question, the answering document not among them) at 20,000, and 5 questions at 20,000 for each model or effort variant. 50 calls per program; the two programs ran at the same time.
- The instruction asked for one JSON object: `found`, a short Korean answer, `sources` (ids used, at most 10) and `quotes` (`source` and word-for-word `text`).
- "First output" is the first answer text on stdout; "full" is when the process ends. Both include the start of the program. Quotes were checked after collapsing white space.
- Isolation was checked in a folder with marker files that must not be seen: a `CLAUDE.md` and an `AGENTS.md` with code words, a project skill for each program, a project `.mcp.json`, and project settings with a hook that writes a file. The person's global instructions name tools that only they would mention, so a mention of them shows those instructions were loaded.
- Quality numbers on 10 questions per row are rough; the slow calls came in runs of neighbouring calls, which points to the service rather than the size.

## Commands

Claude Code (run in an empty folder, the question and passages on stdin):

```
claude -p --safe-mode --tools "" --strict-mcp-config --setting-sources "" --disable-slash-commands
  --no-session-persistence --system-prompt "<reader instruction>"
  --output-format stream-json --verbose --include-partial-messages --model sonnet
```

- `--bare` is not usable: it reads only `ANTHROPIC_API_KEY` or an `apiKeyHelper`, never the subscription login.
- `--safe-mode` turns off CLAUDE.md, the person's skills, plugins, hooks, MCP servers, commands, agents and output styles; auth works normally. `--setting-sources ""` drops user, project and local settings; `--strict-mcp-config` drops MCP; `--tools ""` leaves no tool; `--disable-slash-commands` removes the built-in skills; `--system-prompt` replaces Claude Code's own prompt, so no folder, git or memory text is sent.
- Proven: the start event lists no tools, no MCP servers and no skills; `apiKeySource` is `none` (the subscription); no code word was known; the hook never wrote its file; no call used a tool or wrote a file.

Codex CLI (run in an empty folder, the reader's instruction in a file, the question and passages on stdin):

```
codex exec --ignore-user-config --ignore-rules --ephemeral --skip-git-repo-check -s read-only
  --disable hooks --disable plugins --disable apps --disable memories --disable shell_tool
  --disable multi_agent --disable goals --disable view_image --disable image_generation
  --disable tool_suggest --disable sleep_tool
  -c project_doc_max_bytes=0 -c model_instructions_file="<reader instruction file>"
  -c skills.bundled.enabled=false -c skills.include_instructions=false
  -c web_search="disabled" -c approval_policy="never" --json -
```

- Without the person's `config.toml` the model is `gpt-6.3-astra` with reasoning effort `none`; the login is the ChatGPT one in `CODEX_HOME`.
- Turned off and proven: the person's config, MCP servers and plugins, the person's and the project's skills, the project `AGENTS.md` (its code word was not known), hooks, memories, the shell; no call used a tool or wrote a file.
- **Not turned off: the person's global instructions file `$CODEX_HOME/AGENTS.md`.** It is loaded even with `model_instructions_file` and `project_doc_max_bytes=0`, and no documented key skips it. A few built-in tools (`apply_patch`, code-mode `exec`, agent collaboration) stay listed; the read-only sandbox and `approval_policy="never"` keep them from changing anything, and none was called.
- The only way found to drop the global file is a `CODEX_HOME` of the reader's own, which needs its own Codex sign-in (`codex login` once with that `CODEX_HOME`). Linking or copying the person's `auth.json` is not done: the login refreshes itself and two copies would drift apart.
- `codex exec --json` gives the answer as one finished message, not in pieces, so the first output is the full answer.

## Measured

Time in seconds, median / slowest, 10 calls per row unless noted:

| Program, model | Passages | First output | Full answer | Said "found" (answerable) | Answering document cited | Quotes word for word |
|---|---|---|---|---|---|---|
| Claude Sonnet 5.5 | 10,000 | 6.1 / 8.8 | 9.1 / 11.5 | 4 of 10 | 4 | 8 of 9 |
| Claude Sonnet 5.5 | 20,000 | 6.6 / 28.2 | 11.7 / 30.7 | 7 of 10 | 7 | 13 of 14 |
| Claude Sonnet 5.5 | 30,000 | 5.6 / 8.0 | 7.9 / 10.3 | 7 of 10 | 7 | 14 of 16 |
| Codex gpt-6.3-astra, effort none | 10,000 | 9.6 / 15.9 | 10.2 / 16.6 | 5 of 10 | 5 | 9 of 9 |
| Codex gpt-6.3-astra, effort none | 20,000 | 9.7 / 26.3 | 10.4 / 31.4 | 8 of 10 | 8 | 14 of 14 |
| Codex gpt-6.3-astra, effort none | 30,000 | 7.8 / 8.9 | 8.7 / 9.5 | 8 of 10 | 8 | 15 of 15 |

Over all 40 main calls (three sizes and the unanswerable ones), full answer: Claude median 8.1, 90th percentile 14.3, slowest 30.7, 2 over 20; Codex median 8.4, 90th percentile 18.2, slowest 31.4, 3 over 20.

Answer form, all 100 calls:

| Item | Claude Sonnet | Codex |
|---|---|---|
| One JSON object as asked | 40 of 40 | 40 of 40 |
| Sources: only given ids, at most 10 | yes (most 3) | yes (most 2) |
| Quotes found word for word in the cited passage | 35 of 39 (90%) | 38 of 38 (100%) |
| Unanswerable: said the passages do not hold the answer | 10 of 10 | 10 of 10 |
| Tool use, files written | none | none |

Model and effort, 5 questions at 20,000 characters:

| Choice | Full answer, median / slowest | JSON as asked | Quotes word for word | Use cost reported by the program |
|---|---|---|---|---|
| Claude Sonnet 5.5 (main rows) | 11.7 / 30.7 | 10 of 10 | 93% | 0.09 USD |
| Claude Opus 5.5 | 7.9 / 10.1 | 5 of 5 | 13 of 13 | 0.18 USD |
| Claude Haiku 5.5 | 7.9 / 42.0 | 3 of 5 | 7 of 7 | 0.007 USD |
| Codex, effort none (main rows) | 10.4 / 31.4 | 10 of 10 | 100% | not reported |
| Codex, effort medium | 8.0 / 10.1 | 5 of 5 | 7 of 7 | not reported |
| Codex, service tier fast | 7.2 / 7.8 | 5 of 5 | 7 of 7 | not reported |

- Size barely changes time between 10,000 and 30,000 characters; the start of the program and the service's own delay dominate. The slowest calls (25 to 31 seconds) came at the same minutes for both programs.
- At 10,000 characters each passage is cut to about 330 characters and the answer is found less often (4 and 5 of 10, against 7 and 8 of 10 at 20,000 and 30,000).
- Codex with medium effort did no reasoning on these questions (0 reasoning tokens), so it is not slower.
- Haiku twice wrote plain text instead of the JSON asked for; it is not fit for the answer call.
- The cost Claude Code reports is the price the same call would have with a key; on a subscription it counts against the person's usage instead.

## Decision (proposed)

- The answer call uses `claude -p` with the flags above and Sonnet as the model. It runs on the subscription with none of the person's settings, memory, instructions, skills, hooks or MCP servers, uses no tool, and writes no file.
- `codex exec` with the flags above is the second program. It keeps the form best, but the person's global `AGENTS.md` still reaches it. Either the reader keeps its own `CODEX_HOME` with one extra Codex sign-in, or the person's global instructions are accepted for this call (the user's choice).
- The reader's instruction asks for one JSON object; code checks it, and the quotes, as SPEC step 9 says.
- The reader waits at most 30 seconds for the answer call and then shows the ranked sources without an answer, saying the AI did not answer in time. About 1 call in 20 came close to that limit.
- Time does not limit the reading budget between 10,000 and 30,000 characters; the settings search (SPEC "Settings of the search") may choose up to 30,000.

## What it changes in SPEC

On acceptance:

- "Who calls the AI": the open question is answered: Claude Code can be called without the person's settings and skills on the subscription; Codex only with a separate sign-in of the reader's, or with the person's global instructions accepted.
- An office key as the fallback is not needed for the answer to work. If one is added for PCs without either program, the price of a Sonnet call over 20,000 characters (about 0.09 USD) is above the PRD's 100 won average; it would need prompt caching or a smaller model that keeps the form, measured first.
- "Answering a question", step 8: a 30-second limit on the answer call and what the screen shows when it passes.
- "Settings of the search": the reading budget is searched up to 30,000 characters.

## Consequences

- The answer works on any PC where the person has Claude Code signed in, with no office key and no change to the person's own setup.
- Each question uses the person's subscription; a busy service can push a single answer near 30 seconds, so the reader must handle the limit.
- A future Claude Code or Codex release can change these flags; for Claude Code the reader checks that the start event of each call shows no tools, MCP servers or skills, and drops the answer otherwise; Codex shows no such event, so its flags are checked again with each new Codex release. A reply of Codex counts when its run reported nothing but writing; the names of the reported items are compared again with each release too (last with Codex CLI 0.178.0).
