# knowthings design

How the screens look: where the values come from and how they are used. The values themselves live in the code and are not repeated here.

Design system: Design System, the office preset.

## Where it comes from

- The preset of the office's Design System program, brought whole into `web/` with the `code-manager` skill's `design-system add`. `web/design-system.json` records the version taken (the source's commit), and where each file came from with its hash.
- The program and that command read and write the same record. Change a value or a part through the program (the `design-system` skill; the connection is in `.mcp.json` and `.codex/config.toml`), not by hand in the value files. In the program the project is the folder `web/`, not the repository's root.

| What | Where in `web/` |
|---|---|
| Values: colour, type, spacing, radii | `src/tokens/`; `tokens.css` loads them all with the fonts, `tokens.ts` names them for code |
| React parts | `src/components/<name>/` |
| Styles and behaviour of the parts; the drawing and layout systems and the page templates | `src/lib/` |
| Fonts with their licences | `public/fonts/` |
| The office's mark | `public/images/brand/` |

## How it is used

- A screen is made of the preset's parts. Its own styles name values only with `var(--…)`: no literal colour, size or gap, and only the roles, never the `--raw-…` values.
- The default look is light. Dark is the preset's theme: `data-theme="dark"` on the root element. Whether the product offers it is decided with the screens.
- The reader's and the keeper's screens use the same values and parts.

## Screens

What each screen holds is in `docs/SPEC.md`, "Screens". Both programs stand in `ProgramFrame` (the preset's AppFrame and TopTabs), which puts `PassagePanel` (DetailPanel, PageHeader, KeyValueList, FilePath) beside the screen, or over it where the window has no room.

| Screen | Made of |
|---|---|
| Ask | AskBox, StepList, AnswerView, DocumentList, Button, Banner; the earlier conversations in SideNav |
| Projects | SearchBar, Table, NoSearchResults; one project: PageHeader, KeyValueList, FileTable |
| Questions | SearchBar, Select, DateRangePicker, Table, Tag; one question: AnswerView, DocumentList |
| First start, Settings | SingleColumnFrame (first start), TextField, StatusDot, ProgressBar, ButtonLoading |
| Archive | StatRow, StatTile, Table; one project: FileTable |
| Update | Accordion, StepList, ProgressBar, Table, Banner, AlertDialog |
| Bad answers | Box, List, AnswerView, DocumentList, AllDone |
| Settings (keeper) | TextArea, TextField, ButtonLoading |

The project's own parts, beside the preset's in `web/src/components/`: `program-frame`, `passage-panel`, `ask-box`, `answer-view`, `step-list`, `document-list`, `file-table`, `dev-switch`. The preset draws a prompt input, citations and agent steps but has no React part for them; `ask-box`, `answer-view` and `step-list` give them one with the preset's own classes.
