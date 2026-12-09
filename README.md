# herdr-mods

Mods for [Herdr](https://herdr.dev), the terminal app for running coding agents side by side:
a task pipeline, panels for screenshots, tickets, goals and watchers, a sidebar that shows
agents under their spaces, and the agent skills that go with them.

This is an unofficial, personal setup, shared as is. It isn't affiliated with Herdr. It
follows the newest Herdr release (0.1.16 at the time of writing) and is used daily on macOS
only; read [Things to know](#things-to-know) before installing. Take the whole thing, or copy
the mods you like.

https://github.com/user-attachments/assets/3936e8f8-3868-4cce-b914-343cce7adda6

Real runs, sped up, on a throwaway repository: Pipeline first, then a few seconds of each panel.

## What you get

| Feature | What it does | Guide |
|---|---|---|
| **Pipeline** | Queue tasks, typed, from a terminal (`herdr-pipeline add`) or from Plane and Linear tickets. Each one gets its own Git worktree and agent (Claude Code, Codex or OpenCode), is checked, then waits for your review and merges or opens a pull request. Includes a planner, usage-limit holds, a schedule and a demo mode. | [pipeline.md](docs/features/pipeline.md) |
| **Show** | Agents post screenshots to a panel; you draw on them and send them back. | [show.md](docs/features/show.md) |
| **Files and Git** | Files and diffs open in a large dialog with Vim keys (`10j`, `⌃D`, `gg`, `]c`) and, for diffs, a list of every changed file beside them, with push and pull counts, image previews and Material file icons. ⇧⌘N finds a file by name, like VS Code's ⌘P. Git's History tab graphs every branch's commits, with copy, GitHub and revert. Notes left on a diff's lines go to the agent as one message. A dialog lists the repository's worktrees with what removing each would lose, and removes the ticked ones. Any panel can move into a normal pane. | [files-and-changes.md](docs/features/files-and-changes.md) |
| **Tasks** | Plane and Linear tickets beside your terminals, with handoff to an agent or a batch launch into worktrees. | [tasks.md](docs/features/tasks.md) |
| **Spaces and agents** | One sidebar tree of spaces, their agents and terminals, with pins, a Needs you filter, recent conversations to resume and a search of everything said in them (⇧⌘F), focus, timed hiding, Tidy and keyboard control. Each space has a Home tab that lists what is open in it and keeps it open when its other tabs close. Suggest cleanup lists idle agents, shells and panels to close, keeping the spaces. | [spaces.md](docs/features/spaces.md) |
| **Since you left** | A per-space feed of what agents finished and what they need from you, taken from their last reply when they leave no brief. | [brief.md](docs/features/brief.md) |
| **Watchers** | Get told when a pull request is reviewed, checked or merged, or when a shell command succeeds. | [watchers.md](docs/features/watchers.md) |
| **Loops** | Lists Codex, Claude and OpenCode `/goal` goals and Claude's scheduled `/loop` tasks. | [loops.md](docs/features/loops.md) |
| **Skills** | A searchable inventory of the agent skills available in a folder and on the machine. | [skills.md](docs/features/skills.md) |
| **Tab bar** | A GitHub button for the current project, on/off switches for most of the above, and a notice when a Herdr update leaves the clones behind. | [tab-bar.md](docs/features/tab-bar.md) |
| **Command palette** | `cmd-shift-p` lists the panels, Pipeline, review and space actions beside Herdr's own commands. | [palette.md](docs/features/palette.md) |

## Install

You need Herdr with its `herdr-app` command, macOS, Git, Python 3 and `jq`. Some features need
more:

- pull requests and Watchers: GitHub's `gh`, signed in
- Show: the Swift toolchain (Xcode command line tools)
- highlighted diffs: [`bat`](https://github.com/sharkdp/bat)

```sh
git clone https://github.com/Cr0s4k/herdr-mods.git
cd herdr-mods
./install.sh           # copy everything into Herdr and switch to the main-custom layout
./install.sh --watch   # keep copying while you edit; Herdr reloads mods live
```

Install does four things:

- copies `mods/*` and `layouts/*` into `~/.config/herdr-app`, replacing mods of the same name
  that are already there
- links any executable at the top of a mod folder (`herdr-show`, `herdr-watch`,
  `herdr-pipeline`, …) into `~/.local/bin`
- links each `skills/*` into `~/.claude/skills` (Claude Code) and `~/.agents/skills` (Codex)
- adds the shortcuts in `keys.json` to Herdr's `keys.json`: `cmd-shift-p` for the
  [command palette](docs/features/palette.md) on the main-custom layout, `cmd-shift-n` for
  [Find file](docs/features/files-and-changes.md#find-file) and `cmd-shift-f` for
  [Find conversation](docs/features/spaces.md#find-conversation). A key you already bound in the same
  section stays yours, and an action you already gave a key gets no second one.

`ctrl-shift-l` switches back to Herdr's own layouts at any time. To remove everything, switch
layout, then delete those copies and links, and the keys from `keys.json`.

## Things to know

**Credentials.** Nothing here sends data anywhere except the services you connect, and there
is no telemetry. Three features read credentials on your machine:

- **Pipeline's usage limits** read Claude Code's own login from the macOS keychain (or
  `~/.claude/.credentials.json`) and send it only to Anthropic's usage endpoint, which is
  undocumented and may change. The token is kept in memory and never written anywhere.
- **Linear** reuses Claude Code's Linear MCP login when there is one, read from the same
  places and sent only to Linear's MCP server. You can give it its own API key instead, saved
  with owner-only permissions in `~/.config/herdr-app/linear/credentials.json`.
- **Plane** saves your instance URL and access token with owner-only permissions in
  `~/.config/herdr-app/plane/credentials.json`.

Loops, Skills, the sidebar's Recent row and Pipeline's token counts also read your agents'
local session files (Claude Code, Codex, OpenCode), read-only.

**A local log.** The mods note what you open and press, so you can see later what you use
and what you don't. It never leaves your computer.

- The panels, popups and their main actions go in `~/.config/herdr-app/usage/mods.jsonl`: the
  time, the feature and the action's name (`find-chat`, `resume`), never a title, path or
  text. `herdr-usage` counts the last 14 days, most used first, and lists what was never used.
- Pipeline notes which of its buttons you press (the action's name, the task's id and status)
  in `~/.config/herdr-app/pipeline/usage.jsonl`: `herdr-pipeline --usage`.

Turn both off under the tab bar's switches (**Usage log**), and delete the files whenever you like.

**Agents act on your repositories.** Live Pipeline starts real agents, creates worktrees and
branches, and merges or pushes when you approve (or by itself, if you turn that on). Try the
demo first: Pipeline's Settings, General, **Try a demo**.

## Working on it

Herdr runs a copy, so edit the files here and let `./install.sh --watch` copy them over.
Tests need no setup:

```sh
node --test tests/*.test.mjs
python3 -m pytest tests
```

[docs/pipeline.md](docs/pipeline.md) explains Pipeline's code. [CLAUDE.md](CLAUDE.md) holds
the working notes agents follow in this repository; they are useful to people too.

## What is in here

| Path | What it is |
|---|---|
| `mods/show/main.js` | Show: the panel and the markup editor |
| `mods/show/herdr-show` | Show: the command that posts images and saves markups (Python) |
| `mods/show/render.swift` | Show: burns the drawn marks into a PNG; compiled on first use to `~/.cache/herdr-show/render` |
| `mods/files-modal/` | Herdr's Files panel, cloned: the panel is the tree, a file opens in a dialog |
| `mods/files-modal/icons.js` | File and folder icon lookup, shared with Git (`mods/changes-modal/icons.js` is a symlink; install copies it) |
| `scripts/icons.sh` | Downloads Material Icon Theme into `mods/files-modal/icons/` at a pinned version |
| `mods/worktree-cleanup/` | Clean up worktrees: the dialog, and `cleanup.py`, which reads each worktree's state and removes without forcing Git |
| `mods/find-chat/` | Find conversation: the ⇧⌘F popup that searches what was said in past conversations and resumes one; the search itself is in `mods/spaces-pin/recent.py` |
| `mods/find-file/` | Find file: the ⇧⌘N popup, and `match.js`, its fzf-style matcher |
| `scripts/pipeline-shots.mjs` | Screenshots Pipeline's inspector for one made-up task per state, to check its layout by eye |
| `keys.json`, `scripts/keys.sh` | The shortcuts install adds to Herdr's `keys.json`, and the script that adds them without replacing yours |
| `mods/changes-modal/` | Herdr's Changes panel, cloned and named Git: the Changes tab lists files, the History tab (`history.js`) lists commits, diffs open in a dialog |
| `mods/changes-modal/notes.js` | Notes on a diff's lines: where they are kept, how they follow their line, and the list sent to the agent (`skills/herdr-pipeline/procedures/review-notes.md` is the message) |
| `mods/review-pane/` | Git inside a normal pane, sharing the existing view through a symlink |
| `mods/files-pane/`, `mods/show-pane/`, `mods/loops-pane/` | Normal pane versions of the existing panels, sharing their views through symlinks |
| `mods/tabs-show/panel-actions.js` | Shared Move to pane action and keyboard-focus handling |
| `mods/pane-titles/` | Herdr's sheet pane header (`sheet-pane`), cloned, with readable titles for panel panes and the Git summary for review panes |
| `mods/tabs-show/` | Herdr's sheet tab bar (`sheet-tabs`), cloned, with the Home tab, GitHub, Pipeline, feature toggles, Changes + terminal and our panels' buttons, and an Upgrade clones notice when a Herdr update leaves the clones behind; they drop to icons when the row is short of room |
| `mods/loops/` | Codex, Claude and OpenCode goals and scheduled loops panel, with Python readers |
| `mods/skills/`, `mods/skills-pane/` | Skills inventory and reader, with shared-file deduplication, scope and agent filters, and a normal pane view |
| `mods/brief/`, `mods/brief-pane/` | Since you left: per-space activity, persistent handoffs, unread history and pane view |
| `mods/watchers/`, `mods/watchers-pane/` | Watchers: the panel, the checker running in the tab bar (`watchers-tracker.js`), the `herdr-watch` command (Python) and a pane view |
| `skills/herdr-watch/` | tells agents how to set a watcher with `herdr-watch` instead of polling |
| `skills/herdr-brief/` | tells agents how to post results, validation and open questions using `herdr-brief` |
| `mods/spaces-pin/` | Herdr's `sheet-side` sidebar, cloned: its Spaces list becomes one Spaces and Agents tree, with pinned spaces, agent statuses and a Needs you filter |
| `mods/spaces-pin/recent.py`, `recent.js` | The Recent row: reads a folder's Claude Code, Codex and OpenCode conversations and resumes one |
| `mods/space-new/` | Space creation menu, searchable `~/Projects` picker and New project dialog, sharing the Changes + terminal layout |
| `mods/menu-pin/` | Herdr's right-click menu, cloned, with Hide, Pin / Unpin and Focus this space |
| `mods/toggles/usage.js`, `herdr-usage` | The local usage log the mods write to (linked into each as `usage.js`) and the command that counts it |
| `mods/toggles/` | Feature toggles popup, opened from the tab bar; it sizes itself to its rows (`mods/tabs-show/toggles.js` is a symlink) |
| `mods/space-hide/` | Timed hiding, custom local deadlines and early restoration of spaces |
| `mods/space-cleanup/` | Suggest cleanup: the dialog, and `model.js`, which decides what is unused; the sidebar notes each terminal's last use through it (`mods/spaces-pin/cleanup-model.js` is a symlink) |
| `mods/palette-plus/` | Herdr's command palette, cloned from `frame/palette`, with the mods' actions added (`more.js`) and Pipeline's tasks (`jump.js`) |
| `mods/workspace-status-git/` | Herdr's bottom status bar, cloned, with commits to push and pull beside the branch |
| `mods/changes-modal/sync.js` | Reads the branch's ahead/behind counts, shared with the status bar and review pane through symlinks |
| `layouts/main-custom.json` | Herdr's default layout, cloned: its sheet frame with `spaces-pin` in place of `sheet-side`'s Spaces and Agents lists (the sidebar's top row and footer stay Herdr's `sheet-side`), `tabs-show` and `pane-titles` in place of `sheet-tabs` and `sheet-pane` (`files-modal` and `changes-modal` replace `files` and `changes`; every side panel is `bare`), and our status bar below the sheet |
| `skills/herdr-pipeline/` | what Pipeline and the ticket panels tell agents (summary, screenshots, pull request description, implementer, follow-up requests), one Markdown file each in `procedures/`; `examples.md` shows every message in full and `preview.mjs` regenerates it. `mods/pipeline/procedures` is a symlink to the files and `mods/pipeline/procedures.js` fills them in |
| `skills/herdr-show/` | tells Claude and Codex to post images with `herdr-show` and how to handle send-backs |
| `upgrade.sh` | merges a new Herdr version's originals into the clones (see Upgrading with Herdr) |
| `video/` | The README's video: scripts that record a real Pipeline run and the other mods on a throwaway repository, and the Hyperframes composition that turns them into `docs/herdr-mods.mp4` |
| `skills/herdr-mods-video/` | `/herdr-mods-video`: re-records and re-renders that video |
| `skills/herdr-mods-upgrade/` | `/herdr-mods-upgrade`: runs `upgrade.sh`, resolves conflicts, checks the result in Herdr |
| `upstream` branch | Herdr's originals of every clone, one commit per Herdr version |

## Upgrading with Herdr

Clones don't follow Herdr's updates by themselves. The `upstream` branch keeps Herdr's original of
every clone, one commit per Herdr version, so git can merge Herdr's changes into ours.

When Herdr updates, `./install.sh` lists the clones that are behind. Then:

```sh
./upgrade.sh                       # snapshot Herdr's new originals onto upstream, merge into main
git push origin main upstream
```

Conflicts are left for you, or run `/herdr-mods-upgrade` in Claude to resolve and verify them.
`git diff upstream main -- <path>` shows what a clone changes from Herdr's original.

## Adding a mod

1. Make `mods/<name>/` with `main.js` and `mod.json` (or `herdr-app do mod.clone '{"name":"<shipped mod>","as":"<name>"}'` and move the copy here).
2. If it belongs in the window, point a block in `layouts/main-custom.json` at it.
3. `./install.sh`. For a feature, add a guide in `docs/features/` and a row in the table above.
4. For a clone: sort its `mod.json` (`jq -S`), commit, then `./upgrade.sh` records Herdr's original on `upstream`.

## Licence

Apache 2.0, the licence Herdr's own mods carry; see [LICENSE](LICENSE). [NOTICE](NOTICE) lists what
comes from Herdr and from Material Icon Theme.
