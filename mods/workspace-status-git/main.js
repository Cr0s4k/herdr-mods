import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, exec, shared } from "herdr";
import { track } from "./usage.js";
import { parseBranch, remoteGit } from "./sync.js";
import { brighter } from "./ui.js";

const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false"];
const where = () => { const s = spaces().find(s => s.active); return { folder: shared("space.homes")?.[s?.id] || s?.folder, on: s?.machine ?? null }; };

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

export default class WorkspaceStatus extends View {
  init(_props, cx) {
    this.sync = null;
    cx.timer.every(10000, cx => this.check(cx, false));
    cx.timer.every(180000, cx => this.check(cx, true));
  }

  check(cx, fetch) {
    const { folder, on } = where(), key = JSON.stringify([folder, on]);
    if (key !== this.key) { this.key = key; this.sync = null; fetch = true; }
    if (!folder || this.checking) return;
    this.checking = true;
    cx.spawn(async cx => {
      try {
        if (fetch) await remoteGit(["fetch", "--quiet"], folder, on, 30000).catch(() => null);
        const r = await exec("git", [...READ, "status", "--porcelain=v1", "--branch", "-z", "--untracked-files=no"], { cwd: folder, on });
        if (this.key === key) this.sync = r.code === 0 ? parseBranch(r.stdout.split("\0")[0]) : null;
      } finally { this.checking = false; cx.notify(); }
    });
  }

  runSync(args, label, cx) {
    const { folder, on } = where();
    if (!folder || this.syncing) return;
    track("status-bar", "sync");
    this.syncing = label; this.error = null;
    cx.spawn(async cx => {
      try {
        const r = await remoteGit(args, folder, on, 120000);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop());
      } catch (e) {
        const error = this.error = `${label} failed: ${e.message ?? e}`;
        cx.timer.after(15000, cx => { if (this.error === error) { this.error = null; cx.notify(); } });
      } finally { this.syncing = null; this.check(cx, false); cx.notify(); }
    });
    cx.notify();
  }

  counts(t) {
    if (this.syncing) return div().text_color(t.muted).child(`${this.syncing === "Pull" ? "Pulling" : "Pushing"}…`);
    const { ahead, behind } = this.sync;
    const count = (id, text, args, label) => div().id(id).px(4).rounded(4).cursor_pointer().hover(s => s.bg(t.hover))
      .on_click((_e, cx) => this.runSync(args, label, cx)).child(text);
    return h_flex().gap(2).text_color(t.foreground)
      .when(behind > 0, el => el.child(count("branch-pull", `↓${behind}`, ["pull"], "Pull")))
      .when(ahead > 0 && !this.sync.gone, el => el.child(count("branch-push", `↑${ahead}`, ["push"], "Push")));
  }

  // The palette key as actually bound, not a hardcoded one; without a
  // binding the hint stays useful ("commands") instead of lying.
  hint(t) {
    const b = keys().find((k) => k.action === "mod.open:palette-plus") ?? keys().find((k) => k.section === "global" && k.action === "app.palette");
    const key = formatShortcut(b?.keys, window()?.platform === "macos");
    return key ? `${key}  commands` : "commands";
  }

  render(cx) {
    if (JSON.stringify([where().folder, where().on]) !== this.key) this.check(cx, true);
    const t = theme();
    const space = spaces().find(s => s.active);
    const list = agents();
    const needs = list.filter(a => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return h_flex().size_full().px(14).gap(16).items_center().bg(t.chrome).border_t(1).border_color(t.border).text_size(13).text_color(brighter(t))
      .child(label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"))
      .when(Boolean(space?.branch), el => el.child(label("branch", space.branch)))
      .when(Boolean(this.syncing || this.sync?.ahead || this.sync?.behind), el => el.child(this.counts(t)))
      .when(Boolean(this.error), el => el.child(div().min_w(0).truncate().text_color(t.ansi1).child(this.error)))
      .child(h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.muted)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(div().flex_1())
      .child(div().id("palette").text_color(brighter(t)).on_click(() => run("mod.open", { name: "palette-plus" })).child(this.hint(t)));
  }
}
