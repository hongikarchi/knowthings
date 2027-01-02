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
- The default look is light. Dark is the preset's theme: `data-theme="dark"` on the root element. Neither program sets it.
- The reader's and the keeper's screens use the same values and parts.

## Screens

What each screen holds is in `docs/SPEC.md`, "Screens". Both programs stand in `ProgramFrame` (the preset's AppFrame), which holds `ProgramMenu` (the preset's SideNav, folded to its icons at the rail's width). A screen with documents is a `Workspace` (the preset's SplitView): the screen and the right column, which holds `MaterialPanel` (DetailPanel, the list in `DocumentList`) or one document in `PassagePanel` (DetailPanel, PageHeader, KeyValueList, FilePath; its text in `DocumentText`, whose tables are the preset's Table, compact, with a hairline round every cell so that merged cells can be told apart).

| Screen | Made of |
|---|---|
| Ask | OfficeLogo (the preset's brand pictures, the white one in the dark theme), AskBox, StepList, AnswerView, Spinner, MaterialPanel, Button, Banner |
| Projects | SearchBar, Table, NoSearchResults; one project: KeyValueList, FileTable, PassagePanel |
| Questions | SearchBar, Select, DateRangePicker, Table, Tag, NoFilterResults; one question: AnswerView, MaterialPanel |
| First start, Settings | SettingsFields (TextField), SignedIn (StatusDot), CopyBar (ProgressBar); first start: SingleColumnFrame, Button; settings: Switch, ButtonLoading |
| Guide, over any screen of the reader | Modal, Button |
| Archive | StatRow, StatTile, SearchBar, Table; one project: FileTable, PassagePanel |
| Update | Accordion, StepList, ProgressBar, Table, Banner, AlertDialog |
| Bad answers | Box, List, AnswerView, MaterialPanel, AllDone |
| Settings (keeper) | TextArea, TextField, ButtonLoading |

Every screen but Ask and First start begins with PageHeader, and one that opens from a list with BackNavigation. Waiting is Spinner; what went wrong is ErrorState for a whole screen and InlineError beside a button.

The project's own parts, beside the preset's in `web/src/components/`: `program-frame`, `program-menu`, `conversation-list`, `workspace`, `material-panel`, `passage-panel`, `document-text`, `office-logo`, `ask-box`, `answer-view`, `step-list`, `document-list`, `file-table`, `settings-fields`, `signed-in`, `copy-bar`, `dev-switch`. The preset draws a prompt input, citations and agent steps but has no React part for them; `ask-box`, `answer-view` and `step-list` give them one with the preset's own classes.
