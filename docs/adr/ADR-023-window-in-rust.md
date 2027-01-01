# ADR-023 The window in Rust

Status: proposed, 2027-01-02 (issue #144; the user decided the move on 2026-12-31). It is accepted once the released 0.11.0 has updated itself to it and both windows are measured. Amends [ADR-006](ADR-006-parts-and-languages.md) (the language of `desktop/windows/`) and [ADR-017](ADR-017-packed-reader.md) (the window's libraries).

## Context

- The window was the last part of the reader on .NET. The office's table of languages (code-manager `references/languages.md`) gives Rust for a desktop shell.
- Design System made the same move from the same kind of window (its ADR-013). Its released versions updated themselves to the new window.
- Installed readers update themselves through Velopack. A next version that they cannot take, or that does not start, leaves a person on an old program or without one.

## Decision

1. **The same program to a person and to Windows.** What it does and says stays. A list of every behaviour of the C# window, with what checks it, is in the pull request. Nothing is added.
2. **The same package for Velopack**, as its next version: package id, file names, tags and feed stay. Nobody is moved to another updater.
3. **`desktop/windows/` stays the folder**, with a manifest and lock file of its own, like `server/`. The program is for Windows only.
4. **The program carries the C runtime** (`desktop/windows/.cargo/config.toml`), like `server.exe`.
5. **What one version hands to the next stays**, since an old and a new one meet during an update: the arguments, the names of the mutex, the events and the Run value, `window.json`, the folder `webview`, the two environment variables.
6. **With `KNOWTHINGS_HOME` the names end in an FNV-1a hash of the folder in lowercase** instead of .NET's string hash, which is not worth rebuilding. Only trials set that variable: an old and a new copy on one trial folder do not see each other, and a startup entry made by the old one has to be removed by hand.
7. **The notification-area icon keeps the number 1.** Windows remembers by program path and number whether a person has put the icon on the taskbar. `TrayIconBuilder` uses up 1 for the icon's name and gives the icon 2, which would hide it again and was why Design System's notices did not show. `TrayIcon::with_id` leaves 1 to the icon.

### Crates

| Crate | For | Instead of |
|---|---|---|
| `tao` | the window and the event loop | the Windows API alone: more code of our own for what Design System has tried |
| `wry` | WebView2 in the window | `webview2-com` alone: its start and the resizing by hand |
| `tray-icon` | the icon and its menu, also after Explorer restarts | `Shell_NotifyIcon` by hand |
| `velopack`, the version of `vpk` | hooks, looking, fetching, applying | none: installed readers have Velopack |
| `serde`, `serde_json` | `window.json`, the messages to the page | |
| `windows`, the version that the others bring | mutex, events, job, registry, notices, place of the window | `windows-sys` as in `server/`: a second copy of the same interfaces |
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

## Consequences

- .NET stays only for `vpk`, the packing tool, and for `extract-dwg/`. The window needs none of it on a staff PC.
- Velopack's Rust library brings its own TLS and root certificates. It uses neither the certificates nor the proxy set in Windows, which .NET did. A PC that reaches GitHub only through one of these would no longer update.
- The checks of the packed files know fewer libraries: everything of the window is in `KnowThings.exe`.
