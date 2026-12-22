# Arc Relay

Open a compact file console over your current workspace. Pick up recent work, pin destinations, or jump straight to a file referenced by the active note. Arc Relay 1.1.0 includes Signal, an optional blue workspace palette. It’s off by default and needs no separate theme or download.

![The Linked filter showing files referenced by a sample flight brief](./preview.png)

## Install

1. For Obsidian 1.6.7 or later, download `arc-relay.zip` from the [latest release](https://github.com/Karmani-MR/arc-relay/releases/latest). Extract the `arc-relay` folder into `<vault>/.obsidian/plugins/` (substitute your configuration folder if different). Alternatively, download `main.js`, `manifest.json` and `styles.css` individually. Either way, the three files belong directly inside `<vault>/.obsidian/plugins/arc-relay/`.
2. Restart Obsidian or reload community plugins. In **Settings → Community plugins**, review the local plugin and enable **Arc Relay**.
3. Click the orbit icon or run **Arc Relay: Open console**. For a shortcut, assign your own under **Settings → Hotkeys**. No default shortcut is reserved.

## Signal workspace colors

Click **Signal** in the console, use **Settings → Arc Relay → Signal workspace colors**, or run **Arc Relay: Toggle Signal workspace colors**. Turning Signal off or disabling the plugin restores your theme’s colors and keeps your pins.

If you use the standalone Arc Relay Signal theme, first switch back to your previous theme or Obsidian’s default under **Settings → Appearance**. The toggle controls only the built-in palette.

## Find a file

Type a name, an extension, or several words from anywhere in a path. For example, `plans september` matches `Plans/2026/September.md`. Search ignores case and treats punctuation literally. Results include attachments; a second line shows the parent folder, with `/` for the vault root.

| Filter | What it shows |
| --- | --- |
| All | Pins first, then recent files and the most recently modified files, without duplicates. Typing prioritizes exact titles and title prefixes. |
| Pinned | Your Arc Relay pins, newest pin first. These are separate from Bookmarks and pinned tabs. |
| Recent | Files in Obsidian’s recent history, in the order provided by the workspace. |
| Edited | All files ordered by last modification time, even while searching. |
| Linked | Unique, resolved outgoing destinations of the active file, including linked attachments. Unresolved references and backlinks are not included. |

The active strip shows the current file and, for indexed Markdown, its cached heading and ordinary link counts. These counts are not a count of distinct resolved destinations; a note can mention a target repeatedly or contain unresolved links. Reopen the console to refresh metadata after indexing or edits.

## Controls

| Action | From the search field |
| --- | --- |
| Select a result | Up or Down |
| Open in the current workspace leaf | Enter or click the file name |
| Open in a new tab | Command/Ctrl + Enter or Command/Ctrl + click |
| Open in a split | Shift + Enter or Shift + click |
| Toggle a pin | Option/Alt + P or the pin button |
| Close | Escape or the modal close control |

On touchscreens, tap the file name to open it or tap the circle beside a result to select it for **New tab** or **Split**. Use **Arc Relay: Toggle pin for active file** to save a destination without opening the console. In **Settings → Arc Relay**, hide the active strip or change the maximum number of visible results to 8, 16 or 32. Search still considers the full collection.

## Privacy and removal

Arc Relay runs locally without network calls, external assets, analytics or direct reads of note bodies. It uses vault file names, paths, modification times, workspace history and Obsidian’s existing metadata cache. It searches files exposed by the vault API and does not apply the separate Excluded files preference. Do not rely on search exclusions to hide sensitive names.

Only preferences and pinned paths are saved through the plugin data API (`data.json`). Paths may sync with plugin settings if your configuration syncs. Renames and deletions reported while the plugin is active update pins, including folder moves. Missing paths are skipped, not silently purged at startup. The console does not edit notes, replace workspace leaves at startup or change themes.

Disable the plugin to close the console and remove its commands and ribbon action. Delete the plugin folder only if you also want to remove its local preferences and pins.

## Build from source

With Node.js 20 and npm installed, run `npm ci`, `npm test`, then `npm run build` in this folder. The build type-checks TypeScript and bundles `main.js` with esbuild, leaving the host-provided Obsidian API external. For local watch builds use `npm run dev`. Distribute only the three runtime files listed above; retain the MIT license with redistributed copies.
