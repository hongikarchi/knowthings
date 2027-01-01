# ADR-023 The window in Rust

Status: accepted, 2027-01-02 (issue #144; the user decided the move on 2026-12-31). The released 0.11.0 has updated itself to it in Windows Sandbox, and both windows are measured (below). Amends [ADR-006](ADR-006-parts-and-languages.md) (the language of `desktop/windows/`) and [ADR-017](ADR-017-packed-reader.md) (the window's libraries).

## Context

- The window was the last part of the reader on .NET. The office's table of languages (code-manager `references/languages.md`) gives Rust for a desktop shell.
- Design System made the same move from the same kind of window (its ADR-013). Its released versions updated themselves to the new window.
- Installed readers update themselves through Velopack. A next version that they cannot take, or that does not start, leaves a person on an old program or without one.

## Decision

1. **The same program to a person and to Windows.** What it does and says stays. A list of every behaviour of the C# window, with what checks it, is in the pull request. Nothing is added.
2. **The same package for Velopack**, as its next version: package id, file names, tags and feed stay. Nobody is moved to another updater. Velopack looks, checks and applies; **the connection is our own, over Windows' HTTP client** (WinHTTP), because Velopack's Rust sources bring their own certificates and know no proxy of Windows. An office PC may need either, and one that stops updating cannot be reached again.
3. **`desktop/windows/` stays the folder**, with a manifest and lock file of its own, like `server/`. The program is for Windows only.
4. **The program carries the C runtime** (`desktop/windows/.cargo/config.toml`), like `server.exe`.
5. **What one version hands to the next stays**, since an old and a new one meet during an update: the arguments, the names of the mutex, the events and the Run value, `window.json`, the folder `webview`, the two environment variables.
6. **With `KNOWTHINGS_HOME` the names end in an FNV-1a hash of the folder in lowercase** instead of .NET's string hash, which is not worth rebuilding. Only trials set that variable: an old and a new copy on one trial folder do not see each other, and a startup entry made by the old one has to be removed by hand.
7. **The notification-area icon keeps the number 1.** Windows remembers by program path and number whether a person has put the icon on the taskbar. `TrayIconBuilder` uses up 1 for the icon's name and gives the icon 2, which would hide it again and was why Design System's notices did not show. `TrayIcon::with_id` leaves 1 to the icon.

### The source of updates

The feed is `releases/latest/download/releases.win.json` of the repository on GitHub, the package `releases/download/v<version>/<file name>`. Against .NET's `GithubSource` of Velopack:

| | `GithubSource` | Ours |
|---|---|---|
| Which release | asks GitHub's API for the last ten, leaves prereleases out, takes the highest version in their feeds | the one that GitHub calls "Latest" |
| A release without a feed | is passed over | would hide the reader's: only a reader release may be "Latest" (`release.yml` sets it; `models` is a prerelease) |
| An older version released later | changes nothing | would be "Latest" unless released with `--latest=false`; installed readers then see no newer one |
| How often | 60 requests an hour for a whole office behind one address | no such limit |
| Proxy and certificates | Windows' | Windows' |
| Nothing comes any more | ends after 30 minutes in all | ends after 5 minutes of silence |

Both follow redirects, never from https to http, and ask for no stored copy. Velopack compares size and SHA-256 of the package with the feed before it takes it. `KNOWTHINGS_TEST_UPDATES` is still a folder or an address.

### Crates

| Crate | For | Instead of |
|---|---|---|
| `tao` | the window and the event loop | the Windows API alone: more code of our own for what Design System has tried |
| `wry` | WebView2 in the window | `webview2-com` alone: its start and the resizing by hand |
| `tray-icon` | the icon and its menu, also after Explorer restarts | `Shell_NotifyIcon` by hand |
| `velopack`, the version of `vpk` | hooks, looking, checking, applying | none: installed readers have Velopack |
| `serde`, `serde_json` | `window.json`, the messages to the page | |
| `windows`, the version that the others bring | mutex, events, job, registry, notices, place of the window, WinHTTP for the updates | `windows-sys` as in `server/`: a second copy of the same interfaces |
| `embed-resource` (build) | icons, manifest and version details in the program | |

Not taken: Tauri. The page comes from our server and needs four messages, so its bridge, permissions and bundler would have nothing to do.

### What tao and wry do differently and is set back

- The title bar stays light when Windows is dark.
- Zoom by Ctrl and wheel, and the swipe back, are on. SmartScreen stays on: wry would turn all three off.
- A change of the scale does not resize the window. tao would, also while the kept place is put back on a second screen, so that the window would grow at each start.
- Only the cross and Alt+F4 hide the window. A close that another program sends (`taskkill` without `/F`) ends the reader in order, as before; tao does not tell the two apart.
- tao's helper window does not count as visible while a minimised window is brought back. Otherwise Windows leaves it behind when a program in the background asks for it.

## What a person could notice

- The tray menu is drawn by Windows itself and no longer by .NET. Its lines, their order, the tick and the bold first line are the same; margins and font are those of Windows' own menus.
- The first notice about the tray counts as shown only when Windows took it.
- When the server died while the reader was only in the tray, opening the window shows our text and no longer the browser's own error page.

## Measured

Windows Sandbox on one PC, 2027-01-02: the window of 0.11.0 and this one in turn with the same made-up server, five starts each after one that is not counted. Medians, with the lowest and highest.

| | 0.11.0 | Rust |
|---|---|---|
| Start to the visible window | 1,218 ms (1,144 to 1,624) | 77 ms (59 to 95) |
| Start to the page | 1,903 ms (1,837 to 2,398) | 789 ms (639 to 1,139) |
| Private memory of `KnowThings.exe`, page open | 18.1 MB | 3.7 MB |
| Files of the window | 2.3 MB, 9 files | 2.3 MB, one file |

The page counts as there when the opening text is gone. The browser's own processes are not counted.

## Consequences

- .NET stays only for `vpk`, the packing tool, and for `extract-dwg/`. The window needs none of it on a staff PC.
- The addresses of the releases are part of each installed reader: the repository's name, the tag form `vX.Y.Z` and the file names must stay, or the old addresses must lead on.
- `scripts/program/check-window.mjs` drives the window of a packed reader, the old one too. It brings windows to the front, so it is run by hand, in Windows Sandbox.
- The checks of the packed files know fewer libraries: everything of the window is in `KnowThings.exe`.
