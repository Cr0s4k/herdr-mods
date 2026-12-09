import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { Button, h_flex, v_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, focused, checking, run, openOverlay, closeOverlay, props, theme, window, shared, setShared, layout, settings, nextCommand } from "herdr";
import { SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar } from "./sidebar.js";
import { track } from "./usage.js";
import { ReviewPanes } from "./review.js";
import { GitHubRepo, repositoryContext } from "./github.js";
import { BriefTracker } from "./brief-tracker.js";
import { LaunchTracker } from "./linear-launches.js";
import { PipelineTracker } from "./pipeline-tracker.js";
import { WatchersTracker, watchBranch } from "./watchers-tracker.js";
import { ITEMS as WATCHERS, active as watching } from "./watchers-model.js";
import { STORE as PIPELINES, pipelineId, spaceKey } from "./pipeline-model.js";
import { ACTIVITY, REPORTS, entriesFor, unreadFor, receipt } from "./model.js";
import { brighter, spin, watchMotion } from "./ui.js";
import { popupSize as togglesSize } from "./toggles.js";
import { homeTabs, upkeep } from "./home-model.js";
import { ClonesTracker } from "./clones.js";


// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();
const TAB_HEIGHT = 35;
const TOOLS_GAP = 10;

// A tab Herdr named (unnamed, or after its program) follows its agent's live
// title, as the agents list does; a name the person gave stays.
function label(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

// Black or white text, whichever reads better on a program's background.
function inkOn(hex) {
  const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const [r, g, b] = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16)));
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05) ? "#000000" : "#ffffff";
}

function mix(background, foreground, weight) {
  return "#" + [1, 3, 5].map(i => {
    const base = parseInt(background.slice(i, i + 2), 16);
    const ink = parseInt(foreground.slice(i, i + 2), 16);
    return Math.round(base + (ink - base) * weight).toString(16).padStart(2, "0");
  }).join("");
}

// Before the tools are measured: 32 for an icon button, about 6.5 a letter for its label.
function guessWidth(labels, shown) {
  return labels.reduce((sum, label) => sum + 32 + (shown && label ? 6 + label.length * 6.5 : 0), 15);
}

function shownPanel(panel, body) {
  return panel && !panel.hidden ? body?.active ?? null : null;
}

function savedPanels() {
  try {
    const panels = JSON.parse(localStorage.getItem("panels") ?? "{}");
    if (panels && typeof panels === "object" && !Array.isArray(panels)) return panels;
  } catch {}
  return {};
}

export default class Tabs extends View {
  init(_props, cx) {
    watchMotion(cx);
    // Opened as the popup listing tabs scrolled out of view.
    if (props()?.hidden) {
      this.menu = { ids: props().hidden, at: 0, focus: cx.focus_handle(), scroll: ScrollHandle.new() };
      this.menu.focus.focus();
      return;
    }
    this.pressed = null;
    this.scroll = ScrollHandle.new();
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.shown = [];
    this.widths = new Map();
    this.edges = { left: [], right: [] };
    this.toolWidths = {};
    this.homeAsked = {};
    this.review = new ReviewPanes();
    this.github = new GitHubRepo();
    this.brief = new BriefTracker();
    this.brief.start(cx);
    this.launches = new LaunchTracker();
    this.launches.start(cx);
    this.pipeline = new PipelineTracker();
    this.pipeline.start(cx);
    this.watchers = new WatchersTracker();
    this.watchers.start(cx);
    this.clones = new ClonesTracker();
    this.clones.start(cx);
    cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        if (command === "review") { track("review-panes", "open"); this.review.open(cx); }
        else if (command === "github") track("github", "open"), this.github.open(cx, repositoryContext(spaces(), panes(), focused()), window()?.platform);
        else if (command === "pipeline") this.openPipeline();
        else if (command === "upgrade-clones") { track("clones", "upgrade"); this.clones.upgrade(cx); }
        else if (command.startsWith("pipeline-")) this.pipelineCommand(command.slice("pipeline-".length), cx);
        else if ((command === "loops" || command === "skills" || command === "watchers") && shared("features")?.[command] === false) continue;
        else if (command === "watch-pr" && shared("features")?.watchers === false) continue;
        else if (command === "watch-pr") { track("watchers", "watch-branch"); watchBranch(repositoryContext(spaces(), panes(), focused())); }
        else if (["files", "changes", "show", "loops", "brief", "skills", "watchers", "linear", "plane"].includes(command)) this.togglePanel(command, cx);
      }
    });
  }

  // The scroll position only settles after layout: look once things have moved.
  measure(cx) {
    if (!this.shown.length || this.measuring) return;
    this.measuring = cx.timer.after(30, cx => {
      this.measuring = null;
      // Size observers schedule a fresh measurement when the strip gets space.
      const next = this.hidden(), key = e => `${e.left}|${e.right}`;
      if (key(next) !== key(this.edges)) { this.edges = next; cx.notify(); }
    });
  }

  // Tabs at least partly scrolled out of view on each side, nearest first.
  hidden() {
    const off = this.scroll.offset().x, view = this.scroll.viewport_size().width;
    const left = [], right = [];
    if (view <= 0) return { left, right };
    let x = 0;
    for (const { id } of this.shown) {
      const w = this.widths.get(id);
      if (w === undefined) return this.edges;
      if (x < off - 1) left.unshift(id);
      else if (x + w > off + view + 1) right.push(id);
      x += w;
    }
    return { left, right };
  }

  togglePanel(id, cx) {
    const root = layout(), on = shownPanel(findNode(root, "panel"), findNode(root, "panel-body")) === id;
    if (!on) track(id, "panel");
    this.choosePanel(spaces().find(space => space.active), on ? null : id, cx);
  }

  openPipeline() {
    track("pipeline", "open");
    const space = spaces().find(space => space.active);
    if (!space) return;
    const existing = panes().find(pane => pane.mod === "pipeline" && space.tabs.some(tab => tab.id === pane.tab));
    if (existing) { run("tab.select", { id: existing.tab }); run("pane.focus", { pane: existing.pane }); return; }
    const context = repositoryContext(spaces(), panes(), focused());
    const cwd = context.cwd || space.folder || "", on = context.on || null;
    const all = shared(PIPELINES) ?? {}, key = spaceKey(all, on, cwd, space.id);
    run("tab.new", { space: space.id, name: "Pipeline", mod: "pipeline", props: {
      context: key ? { ...all[key].context, space: space.id }
        : { id: pipelineId(on, cwd, space.id), cwd, on, name: cwd.replace(/\\/g, "/").split("/").filter(Boolean).pop() || space.name, space: space.id },
    } });
  }

  // Pipeline hears commands only while it's on screen, and a new one only once it has started.
  pipelineCommand(command, cx) {
    const here = () => panes().some(pane => pane.mod === "pipeline" && pane.tab === focused()?.tab);
    if (here()) { run(`pipeline.${command}`); return; }
    this.openPipeline();
    cx.spawn(async cx => {
      for (let tries = 0; tries < 50 && !here(); tries++) await cx.sleep(100);
      await cx.sleep(300);
      if (here()) run(`pipeline.${command}`);
    });
  }

  keepHomes(all, ps) {
    if (checking()) return;
    for (const [name, args] of upkeep(all, ps, { on: shared("features")?.home !== false, asked: this.homeAsked })) {
      try { run(name, args); } catch { /* Its machine is away; the next render asks again. */ }
    }
  }

  homeItem(c, t, ink, onSheet) {
    return h_flex().id(`tab-${c.id}`).h(TAB_HEIGHT).px(11).rounded_t(9).items_center().justify_center().flex_none()
      .when(c.active, el => el.bg(onSheet ?? t.background))
      .when(!(c.active && onSheet), el => el.hover(s => s.bg(t.hover)))
      .text_color(ink).tooltip("Home: what is open in this space").accessibility_label("Home")
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_mouse_up("left", () => { this.pressed = null; run("tab.select", { id: c.id }); })
      .child(div().flex_none().opacity(c.active ? 1 : 0.6).child(svg("mods/space-home/home.svg").size(14)));
  }

  savePanel(space, value) {
    const panels = savedPanels();
    if (checking() || panels[space] === value) return;
    localStorage.setItem("panels", JSON.stringify({ ...panels, [space]: value }));
  }

  showPanel(value, cx) {
    const pending = { want: value };
    this.pending = pending;
    // The commands and a reset can both land before the next paint.
    cx.timer.after(1000, cx => {
      if (this.pending !== pending) return;
      this.pending = null;
      cx.notify();
    });
    if (value) {
      run("layout.select", { stack: "panel-body", child: value });
      run("layout.show", { id: "panel" });
    } else {
      run("layout.hide", { id: "panel" });
    }
  }

  choosePanel(space, value, cx) {
    if (space) this.savePanel(space.id, value);
    this.showPanel(value, cx);
  }

  syncSidebar(sidebar) {
    const previous = this.sidebarMode;
    const mode = this.sidebarMode = sidebarMode();
    if (!sidebar) return;

    const width = sidebar.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
    // Only on a switch from rail, or while hidden: a visible sidebar being dragged narrow is the user's.
    if (mode === "hide" && !expanded(width) && (previous === "rail" || sidebar.hidden)) {
      if (previous === "rail" && !sidebar.hidden) hideSidebar();
      const remembered = shared(sidebarWidthKey());
      resizeSidebar(expanded(remembered) ? remembered : DEFAULT_SIDEBAR_WIDTH);
    } else if (mode === "rail" && previous === "hide" && sidebar.hidden) {
      if (expanded(width)) setShared(sidebarWidthKey(), width);
      resizeSidebar(railWidth());
      showSidebar();
    }
  }

  // One tab per wheel notch. A touchpad or smooth-scrolling mouse sends many
  // small events per gesture: a short swipe or one smoothed notch (about
  // 25 px) switches one tab, a longer swipe keeps going a tab per 60 px, at
  // most one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    // Phases often arrive only as moves (a macOS touchpad included): a pause
    // or a turn starts a new gesture.
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The first space follows the saved layout clicks. Only a space switch
  // restores a panel from the tab row's own store.
  syncPanel(space, panel, body, enabled, cx) {
    if (!space || !panel) return;
    const now = shownPanel(panel, body);
    const stored = savedPanels()[space.id];
    if (space.id !== this.space) {
      const switching = this.space !== undefined;
      this.space = space.id;
      this.pending = null;
      const want = enabled.includes(stored) ? stored : null;
      if (switching && want !== now) {
        this.showPanel(want, cx);
        return;
      }
    }
    if (this.pending && this.pending.want !== now) return;
    this.pending = null;
    // Keep choices for panels available in a different composition.
    if (now !== null || typeof stored !== "string" || enabled.includes(stored)) {
      this.savePanel(space.id, now);
    }
  }

  renderMenu(t) {
    const close = () => closeOverlay(props().overlay);
    const allPanes = panes();
    const tabs = (spaces().find(s => s.active)?.tabs ?? []).filter(tab => this.menu.ids.includes(tab.id));
    const pick = tab => { close(); run("tab.select", { id: tab.id }); };
    const homes = new Set(allPanes.filter(p => p.mod === "space-home").map(p => p.tab));
    return v_flex().id("hidden-tabs").track_focus(this.menu.focus).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .when(tabs.length > 9, el => el.h(300).overflow_y_scrollbar().mode("hover").track_scroll(this.menu.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") close();
        else if ((e.key === "up" || e.key === "down") && tabs.length) {
          this.menu.at = (this.menu.at + (e.key === "down" ? 1 : tabs.length - 1)) % tabs.length;
          if (tabs.length > 9) this.menu.scroll.scroll_to_item(this.menu.at);
        }
        else if (e.key === "enter") { if (tabs[this.menu.at]) pick(tabs[this.menu.at]); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(tabs.map((tab, i) => {
        const lead = allPanes.find(p => p.tab === tab.id && p.program?.agent) ?? allPanes.find(p => p.tab === tab.id);
        const program = lead?.program;
        return h_flex().id(`hidden-tab-${tab.id}`).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
          .text_color(t.foreground).when(i === this.menu.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click(() => pick(tab))
          .child(div().size(14).flex_none().when(homes.has(tab.id), el => el.child(svg("mods/space-home/home.svg").size(14).text_color(t.muted))).when(!homes.has(tab.id) && Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14))))
          .child(div().flex_1().min_w(0).truncate().child(homes.has(tab.id) ? "Home" : label(tab, lead)))
          .when(tab.status === "working", el => el.child(spin(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working))))
          .when(tab.status === "blocked" || tab.status === "done", el => el.child(div().size(6).rounded(3).flex_none().bg(t[tab.status])));
      }));
  }

  render(cx) {
    const t = theme();
    if (this.menu) return this.renderMenu(t);
    this.brief.observe();
    const all = spaces();
    const allPanes = panes();
    this.keepHomes(all, allPanes);
    const space = all.find(p => p.active);
    const homes = new Set(homeTabs(space, allPanes).map(tab => tab.id));
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    const root = layout(), sidebar = findNode(root, SIDEBAR.id), w = window();
    rememberWidth(root, sidebar);
    this.syncSidebar(sidebar);
    // With the sidebar gone the sheet would touch the window's edge: give it the same margin as on the right.
    const leftMargin = findNode(root, "sheet-left-margin");
    if (leftMargin && Boolean(leftMargin.hidden) === Boolean(sidebar?.hidden))
      run(sidebar?.hidden ? "layout.show" : "layout.hide", { id: "sheet-left-margin" });
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const lightsPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen && root?.traffic_lights
      ? Math.max(0, (root.traffic_lights[0] + 64) / settings().zoom - (sidebar?.hidden ? 0 : sidebar?.size?.px ?? 0))
      : 0;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    const loopsOn = shared("features")?.loops !== false;
    const skillsOn = shared("features")?.skills !== false;
    const watchersOn = shared("features")?.watchers !== false;
    const enabled = [...(shared("workspace.panels") ?? ["files", "changes"]), "show", ...(loopsOn ? ["loops"] : []), "brief", ...(skillsOn ? ["skills"] : []), ...(watchersOn ? ["watchers"] : []), "linear", "plane"];
    const windows = w?.platform === "windows";
    const rowWidth = (this.rowWidth ?? Infinity) / settings().zoom;
    const captions = w?.buttons ? 3 * (windows ? 28 : 22) + 2 * 8 + 16 : 0;
    const restore = sidebar?.hidden ? 28 : 0;
    const compact = rowWidth - Math.max(11, lightsPadding) - 12 - captions - restore - 28 < 90;
    const left = Math.max(compact ? 4 : 11, lightsPadding);
    const right = compact ? 4 : 12;
    const captionWidth = w?.buttons && compact ? 3 * 20 + 2 * 4 : captions;
    const tabRoom = rowWidth - left - right - restore - captionWidth - 28;

    const review = allPanes.find(pane => pane.tab === selected && pane.mod === "review-pane");
    const opening = this.review.opening.has(selected);
    const reviewLabel = opening ? "Opening…" : review ? "Focus changes" : "Changes + terminal";
    const repository = repositoryContext(all, allPanes, focused());
    const pipelines = shared(PIPELINES) ?? {};
    const ownKey = space && spaceKey(pipelines, repository.on || null, repository.cwd || space.folder || "", space.id);
    const questions = !space ? 0 : Object.entries(pipelines)
      .filter(([key, state]) => state?.live && (key === ownKey || state.space === space.id))
      .reduce((n, [, state]) => n + (state.tasks ?? []).filter(task => task.status === "input").length, 0);
    const watched = watching(shared(WATCHERS)).length;
    const unread = unreadFor(entriesFor(space?.id, shared(ACTIVITY) ?? [], shared(REPORTS) ?? []), shared(receipt(space?.id))).length;
    const panelList = [
      enabled.includes("files") && ["files", "Files", "mods/files/file.svg"],
      enabled.includes("changes") && ["changes", "Git", "mods/changes-modal/git.svg"],
      ["show", "Show", "mods/show/show.svg"],
      loopsOn && ["loops", "Loops", "mods/loops/loops.svg"],
      skillsOn && ["skills", "Skills", "mods/skills/skills.svg"],
      watchersOn && ["watchers", watched ? `Watchers (${watched})` : "Watchers", "mods/watchers/watchers.svg"],
      ["plane", "Tasks", "mods/plane/plane.svg"],
      ["brief", unread ? `Brief (${unread})` : "Brief", "mods/brief/brief.svg"],
    ].filter(Boolean);
    const behind = this.clones.notice();
    const labelled = [...(behind ? ["Upgrade clones"] : []), "GitHub", "Pipeline", null, ...(enabled.includes("changes") ? [reviewLabel] : []), ...panelList.map(([, name]) => name)];
    // Keep room for the active tab before giving any of it to the panels.
    const panelWidths = this.toolWidths.labels ?? guessWidth(labelled, true);
    const iconWidths = this.toolWidths.icons ?? guessWidth(labelled, false);
    // Labels go before any tab is scrolled out of view. Measured tabs decide, not whether some
    // are hidden now: that would bring the labels back as soon as dropping them made room.
    const measured = shown.map(tab => this.widths.get(tab.id));
    const allTabs = measured.includes(undefined) ? 0 : measured.reduce((sum, width) => sum + width, 0);
    const panelLabels = tabRoom >= Math.max(110, allTabs) + TOOLS_GAP + panelWidths;
    const panelIcons = panelLabels || tabRoom >= 110 + TOOLS_GAP + iconWidths;
    const tabWidth = tabRoom - (panelLabels ? panelWidths + TOOLS_GAP : panelIcons ? iconWidths + TOOLS_GAP : 0);
    const narrowTab = tabWidth < 145;

    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, icon, label, action, round = false, size = round ? 22 : 28) => div().id(id).size(size).flex_none().flex().items_center().justify_center()
      .rounded(round ? size / 2 : 6).when(round, el => el.bg(t.raised)).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(icon);
    // A full-screen program that paints its own background (black, say) fills the sheet under the
    // active tab: the tab takes that color too, so it still reads as part of the sheet.
    const onSheet = allPanes.filter(p => p.tab === selected);
    const sheetColor = (onSheet.find(p => p.zoomed) ?? (onSheet.length === 1 ? onSheet[0] : null))?.program_background ?? null;
    const sheetInk = sheetColor && inkOn(sheetColor);
    const closeInk = sheetColor && mix(sheetColor, sheetInk, 0.78);
    const foot = side => svg(`mods/tabs-show/foot-${side}.svg`).size(9).absolute().bottom(0).text_color(sheetColor ?? t.background);
    const item = (c, i) => {
      const lead = allPanes.find(p => p.tab === c.id && p.program?.agent) ?? allPanes.find(p => p.tab === c.id);
      const program = lead?.program;
      const name = label(c, lead);
      const programSheet = c.active && sheetColor;
      const ink = c.active ? sheetInk ?? t.foreground : t.muted;
      const squeeze = c.active && narrowTab;
      const tab = homes.has(c.id) ? this.homeItem(c, t, ink, sheetColor) : h_flex().id(`tab-${c.id}`).h(TAB_HEIGHT).px(squeeze ? 4 : 13).gap(squeeze ? 4 : 7).rounded_t(9).items_center().flex_none().text_size(12.5)
        .when(c.active, el => el.bg(sheetColor ?? t.background).font_medium()
          .when(Number.isFinite(tabWidth), tab => tab.max_w(Math.max(0, tabWidth - (compact ? 0 : 18))).tooltip(name)))
        .when(!programSheet, el => el.hover(s => s.bg(t.hover)))
        .text_color(ink)
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = c.id; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from && from !== c.id && shown.some(tab => tab.id === from)) run("tab.move", { id: from, index: i + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(div().flex_none().opacity(c.active ? 1 : 0.6)
          .child(program.tint ? svg(program.icon).size(14).text_color(ink) : image(program.icon).size(14))))
        .child(div().min_w(0).max_w(170).truncate().child(name))
        .when(!squeeze && Boolean(c.zoomed), el => el.child(svg("mods/pane/unzoom.svg").size(12).flex_none().text_color(t.accent)))
        .when(!squeeze && c.status === "working", el => el.child(spin(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working))))
        .when(!squeeze && (c.status === "blocked" || c.status === "done"), el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active && !squeeze, el => el.child(div().id(`close-${c.id}`).flex_none().text_color(closeInk ?? t.muted).hover(s => s.text_color(ink))
          .accessibility_label("Close tab").tooltip("Close tab")
          .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
      return h_flex().id(`tab-slot-${c.id}`).relative().h(TAB_HEIGHT).items_start().flex_none()
        .when(c.active && !compact, el => el.px(9))
        // A rename or status dot on this or an earlier tab can push the active one out.
        .on_size_change((size, cx) => {
          this.widths.set(c.id, size.width / settings().zoom);
          if (i <= active) { this.scroll.scroll_to_item(active); cx.notify(); }
          this.measure(cx);
        })
        .child(tab)
        .when(c.active && !compact, el => el.child(foot("left").left(0)))
        .when(c.active && !compact, el => el.child(foot("right").right(0)));
    };
    this.shown = shown;
    const ids = new Set(shown.map(tab => tab.id));
    for (const id of this.widths.keys()) if (!ids.has(id)) this.widths.delete(id);
    if (!shown.length) {
      this.measuring?.cancel();
      this.measuring = null;
      this.edges = { left: [], right: [] };
    }
    const shape = `${[...ids]}|${selected}|${this.rowWidth}`;
    if (shape !== this.shape) { this.shape = shape; this.measure(cx); }
    const hiddenLeft = this.edges.left.filter(id => ids.has(id)), hiddenRight = this.edges.right.filter(id => ids.has(id));
    // How many tabs are off that side; a click lists them.
    const more = (side, hidden) => div().h(TAB_HEIGHT).self_end().flex_none().flex().items_center().when(side === "left", el => el.mr(4)).when(side === "right", el => el.ml(4).mr(6))
      .child(h_flex().id(`more-${side}`).h(22).px(7).items_center().rounded(11).text_size(11.5).font_medium()
        .bg(t.raised).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
        .accessibility_label(`${hidden.length} more tabs`).tooltip(`${hidden.length} more`)
        .on_mouse_down("left", stop).on_click(() => openOverlay({ mod: "tabs-show", kind: "popup", width: 220,
          height: Math.min(310, hidden.length * 31 + 10), props: { hidden } }))
        .child(side === "left" ? `‹ ${hidden.length}` : `${hidden.length} ›`));
    const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
    const fade = side => div().absolute().top(0).h_full().w(36).when(side === "left", el => el.left(0)).when(side === "right", el => el.right(0))
      .child(globalThis.window.paint_path(rect, Background.linear_gradient(side === "left" ? 270 : 90, `${t.chrome}00`, t.chrome)).absolute().top(0).left(0).size_full());
    const panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    this.syncPanel(space, panel, body, enabled, cx);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(`panel-${id}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).tooltip(`${on ? "Hide" : "Show"} ${label} side panel`)
        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : brighter(t))
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.togglePanel(id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label));
    };
    const reviewHint = review ? "Focus the Changes pane in this tab. Your terminal keeps running."
      : "Open Changes with a terminal underneath in this tab. Both use normal pane shortcuts.";
    const reviewButton = h_flex().id("review-changes").h(28).px(9).gap(6).flex_none().items_center().rounded(7)
      .border_1().border_color(t.border).bg(review ? t.selected : t.chrome)
      .text_size(12.5).text_color(selected && !opening ? t.foreground : t.dim)
      .tooltip(opening ? "Opening Changes and a terminal in this tab…" : panelLabels ? reviewHint : `${reviewLabel}: ${reviewHint}`)
      .accessibility_label(`${reviewLabel}. ${reviewHint}`)
      .hover(s => s.bg(selected && !opening ? t.hover : t.chrome)).on_mouse_down("left", stop)
      .on_click((_e, cx) => { if (selected && !opening) { track("review-panes", "open"); this.review.open(cx); } })
      .child(svg("mods/tabs-show/review.svg").size(15)).when(panelLabels, el => el.child(reviewLabel));
    const githubEnabled = Boolean(repository.cwd) && !this.github.opening;
    const githubButton = Button.new("open-github").h(28).px(9).gap(6).flex_none().flex().items_center().rounded(7)
      .text_size(12.5).text_color(githubEnabled ? brighter(t) : t.dim).disabled(!githubEnabled)
      .accessibility_label("Open GitHub repository in a new Firefox tab")
      .tooltip(this.github.opening ? "Opening GitHub in Firefox…" : repository.cwd
        ? `Open this repository in a new Firefox tab\n${repository.cwd}` : "Select a project to open its GitHub repository")
      .hover(s => s.bg(githubEnabled ? t.hover : t.chrome)).on_mouse_down("left", stop)
      .on_click((_e, cx) => { track("github", "open"); this.github.open(cx, repository, w?.platform); })
      .child(svg("mods/tabs-show/github.svg").size(14)).when(panelLabels, el => el.child("GitHub"));
    const togglesButton = Button.new("open-toggles").h(28).px(9).flex_none().flex().items_center().rounded(7)
      .text_color(t.muted).tooltip("Feature toggles").accessibility_label("Feature toggles")
      .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
      .on_click(() => openOverlay({ mod: "toggles", kind: "popup", ...togglesSize() }))
      .child(svg("mods/toggles/toggles.svg").size(14));
    const pipelineButton = Button.new("open-pipeline").h(28).px(9).gap(6).flex_none().flex().items_center().rounded(7)
      .text_size(12.5).text_color(questions ? t.foreground : brighter(t)).disabled(!space)
      .accessibility_label(questions ? `Open Pipeline, ${questions} waiting for you` : "Open Pipeline")
      .tooltip(questions ? `${questions} ${questions === 1 ? "task in this space's Pipeline needs" : "tasks in this space's Pipeline need"} you in its terminal` : "Open this space's Pipeline in its own tab")
      .hover(el => el.bg(t.hover)).on_mouse_down("left", stop).on_click(() => this.openPipeline())
      .child(svg("mods/pipeline/pipeline.svg").size(14)).when(panelLabels, el => el.child("Pipeline"))
      .when(questions > 0, el => el.child(div().px(5).h(18).rounded(4).bg(t.blocked + "26").text_color(t.blocked).text_size(11).font_semibold()
        .flex().items_center().child(panelLabels ? `Needs you ${questions}` : `${questions}`)));
    const clonesButton = Button.new("upgrade-clones").h(28).px(9).mr(4).gap(6).flex_none().flex().items_center().rounded(7)
      .text_size(12.5).bg(t.blocked + "26").text_color(t.blocked).tooltip(behind ?? "").accessibility_label(`Upgrade clones. ${behind ?? ""}`)
      .hover(el => el.bg(t.blocked + "40")).on_mouse_down("left", stop).on_click((_e, cx) => { track("clones", "upgrade"); this.clones.upgrade(cx); })
      .child(svg("mods/tabs-show/upgrade.svg").size(14)).when(panelLabels, el => el.child("Upgrade clones"));
    const toolsMode = panelLabels ? "labels" : "icons";
    const windowIcon = name => svg(`mods/tabs/win-${name}.svg`).size(windows && !compact ? 16 : 14);
    const captionSize = compact ? 20 : windows ? 28 : 22;
    return h_flex().id("sheet-tab-row").relative().size_full().min_w(0).pl(left).pr(right)
      .on_size_change(({ width }, cx) => {
        if (width === this.rowWidth) return;
        this.rowWidth = width;
        cx.notify();
      })
      .on_window_mouse_move(e => { if (e.pressed_button !== "left") this.pressed = null; })
      .on_mouse_up("left", () => { this.pressed = null; })
      .on_scroll_wheel((e, cx) => { this.wheel(e); this.measure(cx); })
      .when(Boolean(sidebar?.hidden), el => el.child(h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center()
        .child(Button.new("restore-sidebar").size(28).flex_none().flex().items_center().justify_center().rounded(6)
          .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.bg(t.selected))
          .accessibility_label("Show sidebar").tooltip("Show sidebar").on_mouse_down("left", stop)
          .on_click(toggleSidebar).child(svg("mods/workspace-chrome/sidebar.svg").size(15)))))
      .when(hiddenLeft.length > 0, el => el.child(more("left", hiddenLeft)))
      .child(div().relative().flex_initial().min_w(0).h_full()
        .child(h_flex().id("tab-scroll").h_full().items_end().overflow_x_scroll().track_scroll(this.scroll)
          .on_size_change((_size, cx) => { if (active >= 0) { this.scroll.scroll_to_item(active); cx.notify(); } this.measure(cx); })
          .children(shown.map(item)))
        .when(hiddenLeft.length > 0, el => el.child(fade("left")))
        .when(hiddenRight.length > 0, el => el.child(fade("right"))))
      .when(hiddenRight.length > 0, el => el.child(more("right", hiddenRight)))
      .child(div().h(TAB_HEIGHT).self_end().flex_none().flex().items_center()
        .child(button("tab-new", svg("mods/workspace-chrome/plus.svg").size(15), "New tab", () => openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 }))))
      .child(div().flex_1())
      .child(h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center()
        .when(panelIcons, el => el.child(h_flex().id("tab-tools").ml(TOOLS_GAP).flex_none().items_center()
          .on_size_change(({ width }, cx) => {
            const px = width / settings().zoom;
            if (this.toolWidths[toolsMode] === px) return;
            this.toolWidths[toolsMode] = px;
            cx.notify();
          })
          .when(Boolean(behind), el => el.child(clonesButton))
          .child(githubButton)
          .child(pipelineButton)
          .child(togglesButton)
          .when(enabled.includes("changes"), el => el.child(reviewButton)
            .child(div().w(1).h(16).mx(7).flex_none().bg(t.border)))
          .children(panelList.map(([id, name, icon]) => panelButton(id, name, icon)))))
        .when(w?.buttons, el => el.child(h_flex().ml(compact ? 0 : 16).gap(compact ? 4 : 8).flex_none()
          .child(button("minimize", windowIcon("min"), "Minimize", () => run("window.minimize"), !windows, captionSize))
          .child(button("maximize", windowIcon(w.maximized ? "restore" : "max"), w.maximized ? "Restore" : "Maximize", () => run("window.maximize"), !windows, captionSize))
          .child(button("close-window", windowIcon("close"), "Close window", () => run("window.close"), !windows, captionSize)))));
  }
}
