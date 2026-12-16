# Fonts

The one set of fonts of every system and page in this repository, kept beside the styles so a page opens from disk without a network. A page links `fonts.css` here first (`docs/ui.md`, "Systems").

| Folder | Family | Source | Licence |
|---|---|---|---|
| `noto-sans-kr/` | Noto Sans KR Variable (split by Unicode range) | fontsource `@fontsource-variable/noto-sans-kr` | SIL Open Font License 1.1 (`LICENSE` in the folder) |
| `inter/` | Inter Variable (Latin, Latin Extended) | fontsource `@fontsource-variable/inter` | SIL Open Font License 1.1 (`LICENSE` in the folder) |
| `jetbrains-mono/` | JetBrains Mono Variable (Latin, Latin Extended) | fontsource `@fontsource-variable/jetbrains-mono` | SIL Open Font License 1.1 (`LICENSE` in the folder) |

Noto Sans KR for Hangul, Inter for Latin and figures, JetBrains Mono for aligned numbers and codes. The font stacks that name them are the shared raw values `--raw-font-sans` and `--raw-font-mono` (`src/tokens/ui/tokens.raw.css`).

`fonts.css` holds the `@font-face` rules of the fontsource packages with the paths made relative; do not edit it by hand.
