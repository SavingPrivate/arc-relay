# Arc Relay

Arc Relay is a JARVIS-inspired workspace for Obsidian. Spin a globe of your linked notes, trace a path between ideas, or jump straight to a file from the keyboard. One plugin includes the **Orb** graph, the **Signal** theme and the **file console**.

![The Orb in Ion blue, with 656 notes clustered into labeled research folders](./images/orb.webp)

## Explore your vault in 3D

Click the radar icon or run **Arc Relay: Open Orb**. Drag to turn the globe, flick to let it coast, and scroll or pinch to zoom. Each point is a note. The curves show links, and folder labels show where notes cluster. The glowing clouds are decorative.

- Switch from **Ion** to **Folders** to distinguish groups by color. Click a folder to focus on it, or choose **Isolated notes** to find notes without any resolved Markdown neighbors.
- Press **/** to search titles, paths, aliases and tags. Select a note to inspect its links and backlinks. Double-click a point to open the note in a new tab.
- Choose **Trace path**, then select another note to find the shortest route between them. The route follows real links in either direction, not inferred similarity.

![The route from Twilight reef survey through Fish calls to Grouper spawning, with each step in the inspector](./images/path.webp)

## Get back to a file

Run **Arc Relay: Open console**. Search by name or path, pin a destination, or switch to **Linked** to see the active note’s outgoing links. For example, type `reef map` to find a map in a research folder without remembering the full file name.

![The console filtered to files linked from a marine field note, with Orb, Signal and settings within reach](./images/console.webp)

| From the search box | Action |
| --- | --- |
| Up / Down | Move between results |
| Enter | Open the selection |
| Command or Ctrl + Enter | Open in a new tab |
| Shift + Enter | Open in a split |
| Option or Alt + P | Toggle a pin |
| Escape | Close the console |

## Make it yours

Select **Signal** in the console for ink-blue panels and cyan highlights in dark mode, or a light drafting-paper palette in light mode. Signal starts off. Turn it off at any time to return to your own theme.

![Signal in dark mode with tab highlights, a fieldwork callout, table and task list](./images/signal.webp)

Use the gear in the console or Orb, or open **Settings → Arc Relay**. Choose folder colors, hide labels, adjust the glow or rotation speed, or turn off auto-rotation. The globe respects your device’s reduced-motion preference. **Reset Orb** leaves your pins and theme choice intact. The console can display 8, 16 or 32 results and an optional active-file summary.

![Orb folder colors reveal separate groups of linked notes](./images/folders.webp)

## Install or update

In Obsidian 1.10.6 or newer, open **Settings → Community plugins → Browse**, find [Arc Relay](https://community.obsidian.md/plugins/arc-relay) and select **Install**, then **Enable**. If you already have Arc Relay, check for plugin updates. No separate theme or graph plugin is required.

For a manual installation, extract `arc-relay.zip` from the [latest GitHub release](https://github.com/SavingPrivate/arc-relay/releases/latest) into your vault’s `.obsidian/plugins/` folder. The `arc-relay` folder should directly contain `main.js`, `manifest.json` and `styles.css`. Keep your existing `data.json` when upgrading. Restart Obsidian and enable the plugin.

**Moving from the standalone builds?** Disable the separate Arc Relay Orb plugin to avoid duplicate controls. If Arc Relay Signal was installed as an independent theme, choose your previous theme or **Default** in **Settings → Appearance** first. The integrated Signal switch does not manage separately installed themes.

## How it works

Orb uses cached Markdown links. Repeated links count once per direction. Unresolved links, attachments and self-links are not neighbors. For large vaults the overview prioritizes up to 1,800 markers and 3,000 links; pathfinding, search and the inspector use the full graph. Folder colors follow supported literal folder rules from the native graph when available, with fallback colors for unmatched folders. Run **Refresh graph colors and links** after changing the native color rules.

The console includes attachments and matches across file paths. **Pinned** is independent of Bookmarks. **Recent** uses workspace history, **Edited** sorts by modification time and **Linked** lists distinct resolved outgoing destinations. Excluded files can still appear.

## Privacy and removal

Arc Relay runs locally. It uses file paths, modification dates, workspace history, cached metadata and optional color rules in the vault’s graph settings. It does not read note bodies directly, edit notes, rewrite the native graph, make network requests or collect analytics. Preferences and pinned file paths are saved in the plugin’s `data.json` and may sync if your configuration syncs.

Disabling the plugin removes the integrated colors, views and shortcuts. It does not install a separate theme or modify your selected theme. All screenshots use a fictional demonstration vault.

## Build

With Node.js 20 and npm installed, run `npm ci`, `npm test` and `npm run build`. The build type-checks TypeScript and bundles the plugin with esbuild. Only the Obsidian API is external. Released under the [MIT license](./LICENSE).
