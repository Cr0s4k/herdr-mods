# Tab bar: GitHub, feature toggles and the upgrade notice

## Upgrade clones

After Herdr updates, **Upgrade clones** appears before GitHub while any clone of Herdr's mods or
layout (a `mod.json` or layout with `cloned_from`) was made from another Herdr version than the
one running. Its tooltip says how many and from which version. A click opens a tab in the
herdr-mods folder with Claude running `/herdr-mods-upgrade`; `./upgrade.sh` there does the same
merge by hand, and **Upgrade clones** in the command palette starts it at any time. The button
goes within half a minute of the merged clones being installed.

## GitHub

**GitHub** in the tab bar opens the current project on GitHub: in a new Firefox tab when
Firefox is installed, otherwise in your default browser. It follows the focused terminal's
folder, including subfolders and worktrees, and reads HTTPS or SSH GitHub remotes. It prefers
`origin`, then the first GitHub fetch remote. Remote spaces read Git on their machine and
open the browser on this computer.

## Feature toggles

The switch icon in the tab bar, after GitHub, opens **Features**: on/off switches for parts
of the mods. Everything is on until you switch it off, and changes apply at once.

- **Commit message box**: the message field and Commit button at the bottom of Git's Changes tab.
- **Push and pull**: the branch bar with ahead/behind counts and Push/Pull in Git.
- **Loops**: the Loops button in the tab bar and its side panel.
- **Skills**: the Skills button in the tab bar and its side panel.
- **Watchers**: the Watchers button in the tab bar and its side panel. Off, watchers still
  check and notify.
- **Home tab**: the [Home](spaces.md#home) tab first in every space. Off, the Home tabs close,
  and closing a space's last tab closes the space again.
- **Needs you**: the filter button at the top of the Spaces sidebar. Off, the sidebar always
  shows every space.
- **Terminals in the sidebar**: the terminals listed under their space, after its agents.
- **Recent conversations**: the Recent row under each space, with its folder's closed conversations.
- **Briefs from last replies**: [Since you left](brief.md#when-the-agent-leaves-no-brief) takes an agent's last
  reply as a brief when it finishes while you're away and left none.
- **Usage log**: the local note of which panels, popups and actions you use (`herdr-usage` reads it) and which
  Pipeline buttons you press (`herdr-pipeline --usage`).

Switches live in Herdr's shared state (`features`), so they survive restarts. To add one,
add a row to `FEATURES` in `mods/toggles/main.js` and check
`shared("features")?.<key> !== false` where the feature is drawn. The popup grows to fit
the new row.
