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

None yet. The parts each screen is made of are written here when the screen plan is in `docs/SPEC.md`.
