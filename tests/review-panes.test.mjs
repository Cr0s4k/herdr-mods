import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// The mods log what is opened through ./usage.js, which these tests leave out with the other imports.
globalThis.track = (feature, name) => (globalThis.tracked ??= []).push(`${feature}.${name}`);

const world = {};
const preferences = new Map();
globalThis.__reviewNative = {
  spaces: () => world.spaces,
  panes: () => world.panes,
  terminals: () => world.terminals,
  focused: () => world.focus,
  setShared: (key, value) => preferences.set(key, value),
  notify: message => world.notices.push(message),
  run: (name, args) => {
    world.calls.push([name, args]);
    if (name === "pane.split") world.panes.push({ pane: "review", mod: args.mod, tab: "tab" });
    if (name === "pane.focus") world.focus.pane = args.pane;
    if (name === "terminal.keep" || name === "terminal.open") {
      world.panes.push({ pane: "shell", terminal: args.terminal ?? "new-shell", tab: "tab" });
    }
    if (name === "pane.close") world.panes = world.panes.filter(p => p.pane !== args.pane);
  },
};
let source = (await readFile(new URL("../mods/tabs-show/review.js", import.meta.url), "utf8")).replace(/^import .*;\n/gm, "");
source = "const { spaces, panes, terminals, focused, setShared, run, notify } = globalThis.__reviewNative;\n" + source;
const { ReviewPanes } = await import("data:text/javascript," + encodeURIComponent(source));

function setup() {
  Object.assign(world, {
    spaces: [{ id: "space", active: true, folder: "/stale", tabs: [{ id: "tab", active: true }] }],
    panes: [{ pane: "agent", terminal: "agent-terminal", tab: "tab", cwd: "/live", program: { agent: true } }],
    terminals: [], focus: { pane: "agent", tab: "tab" }, calls: [], notices: [], tasks: [],
  });
  preferences.clear();
  return new ReviewPanes();
}
const cx = { spawn: fn => world.tasks.push(fn(cx)), sleep: async () => {}, notify() {}, timer: { after: (_ms, fn) => fn(cx) } };

test("creates two normal panes, starts in the live folder and restores the agent's focus", async () => {
  const view = setup();
  view.open(cx);
  await Promise.all(world.tasks);
  assert.deepEqual(world.calls, [
    ["layout.hide", { id: "panel" }],
    ["pane.split", { pane: "agent", direction: "right", mod: "review-pane", props: { tab: "tab" } }],
    ["pane.focus", { pane: "review" }],
    ["terminal.open", { folder: "/live", place: "down" }],
    ["pane.focus", { pane: "agent" }],
  ]);
  assert.equal(world.panes.length, 3);
  assert.equal(world.notices.length, 0);
});

test("migrates the previous block's shell without restarting it", async () => {
  const view = setup();
  world.terminals.push({ address: "kept", state: "live", labels: { "herdr.mods.panel-terminal": "space" } });
  view.open(cx);
  await Promise.all(world.tasks);
  assert.ok(world.calls.some(([name, args]) => name === "terminal.keep" && args.terminal === "kept" && args.place === "down"));
  assert.ok(!world.calls.some(([name]) => name === "terminal.open"));
});

test("focusing an existing review preserves the side panel and terminal", async () => {
  const view = setup();
  view.open(cx);
  await Promise.all(world.tasks);
  world.calls = [];
  view.open(cx);
  assert.deepEqual(world.calls, [["pane.focus", { pane: "review" }]]);
  assert.equal(world.panes.length, 3);
});

test("repeated clicks during opening do not create extra panes", async () => {
  const view = setup();
  view.open(cx);
  view.open(cx);
  await Promise.all(world.tasks);
  assert.equal(world.calls.filter(([name]) => name === "pane.split").length, 1);
  assert.equal(world.panes.length, 3);
});

test("switching tabs during opening never puts the companion shell in another tab", async () => {
  const view = setup();
  view.open(cx);
  world.focus = { tab: "another-tab", pane: "another-pane" };
  await Promise.all(world.tasks);
  assert.ok(!world.calls.some(([name]) => name === "terminal.open" || name === "terminal.keep"));
  assert.ok(world.calls.some(([name, args]) => name === "pane.close" && args.pane === "review"));
  assert.ok(!world.panes.some(p => p.pane === "review"));
  assert.equal(view.opening.size, 0);
  assert.equal(world.notices.length, 1);
});

// Exercise the real tab-bar controls too: Files must never start the review workflow.
function element() {
  const target = { nodes: [], styles: {}, handlers: {} };
  let el;
  el = new Proxy(target, { get(t, key) {
    if (key in t) return t[key];
    if (key === "child") return child => { t.nodes.push(child); return el; };
    if (key === "children") return children => { t.nodes.push(...children); return el; };
    if (key === "when") return (condition, apply) => condition ? apply(el) : el;
    if (key.startsWith("on_")) return (...args) => { t.handlers[key.slice(3)] = args.at(-1); return el; };
    return (...args) => { t.styles[key] = args; return el; };
  } });
  return el;
}
Object.assign(globalThis.__reviewNative, {
  View: class {}, div: element, svg: element, image: element, h_flex: element, v_flex: element, ReviewPanes,
  Button: { new: id => element().id(id) },
  ScrollHandle: { new: () => ({ scroll_to_item() {}, offset: () => ({ x: 0 }), viewport_size: () => ({ width: 0 }) }) },
  props: () => ({}), closeOverlay() {}, PathBuilder: { fill: element }, Background: { linear_gradient: () => "" },
  GitHubRepo: class { constructor() { this.opening = false; } }, repositoryContext: () => ({ cwd: null }),
  shared: key => preferences.get(key),
  layout: () => world.layout, layoutOptions: () => world.layoutOptions ?? {},
  window: () => ({ platform: "macos" }), settings: () => ({ zoom: 1 }),
  theme: () => new Proxy({}, { get: (_, key) => key }),
  BriefTracker: class { start() {} observe() {} },
  LaunchTracker: class { start() {} },
  WatchersTracker: class { start() {} },
  ClonesTracker: class { start() {} notice() { return world.clones ?? null; } upgrade() { world.calls.push(["upgrade"]); } }, WATCHERS: "watchers.items", watching: () => [],
  PipelineTracker: class { start() {} }, PIPELINES: "pipeline.prototype.v1", ...await import("../mods/pipeline/pipeline-model.js").then(({ pipelineId, spaceKey }) => ({ pipelineId, spaceKey })),
  ACTIVITY: "brief.activity", REPORTS: "brief.reports", entriesFor: () => [], unreadFor: () => [], receipt: id => `brief.read.${id}`,
  checking: () => false, ...await import("../mods/space-home/model.js").then(({ homeTabs, upkeep }) => ({ homeTabs, upkeep })),
});
globalThis.localStorage = { getItem: key => preferences.get(key) ?? null, setItem: (key, value) => preferences.set(key, value) };
source = (await readFile(new URL("../mods/tabs-show/ui.js", import.meta.url), "utf8")).replace(/^import .*;\n/gm, "");
source = "const { exec } = globalThis.__reviewNative;\n" + source;
Object.assign(globalThis.__reviewNative, await import("data:text/javascript," + encodeURIComponent(source)));
source = (await readFile(new URL("../mods/tabs-show/sidebar.js", import.meta.url), "utf8")).replace(/^import .*;\n/gm, "");
source = "const { layout, layoutOptions, run, setShared, shared, window } = globalThis.__reviewNative;\n" + source;
Object.assign(globalThis.__reviewNative, await import("data:text/javascript," + encodeURIComponent(source)));
source = (await readFile(new URL("../mods/tabs-show/main.js", import.meta.url), "utf8")).replace(/^import .*;\n/gm, "");
source = "const { View, div, svg, image, h_flex, v_flex, Button, ScrollHandle, props, closeOverlay, PathBuilder, Background, spaces, panes, focused, run, theme, window, shared, setShared, layout, settings, SIDEBAR, DEFAULT_SIDEBAR_WIDTH, expanded, findNode, railWidth, sidebarMode, sidebarWidthKey, resizeSidebar, rememberWidth, toggleSidebar, hideSidebar, showSidebar, ReviewPanes, GitHubRepo, repositoryContext, BriefTracker, LaunchTracker, PipelineTracker, WatchersTracker, ClonesTracker, WATCHERS, watching, PIPELINES, pipelineId, spaceKey, ACTIVITY, REPORTS, entriesFor, unreadFor, receipt, brighter, spin, watchMotion, checking, homeTabs, upkeep } = globalThis.__reviewNative;\n" + source;
const { default: Tabs } = await import("data:text/javascript," + encodeURIComponent(source));
function setupTabs() {
  setup();
  world.layout = { id: "root", children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }] };
  const tabs = new Tabs();
  tabs.init({}, { spawn() {} });
  return tabs;
}
function find(el, id) {
  return el?.styles?.id?.[0] === id ? el : (el?.nodes ?? []).map(child => find(child, id)).find(Boolean);
}
function text(el) { return typeof el === "string" ? el : (el?.nodes ?? []).map(text).join(" "); }

test("a hidden sidebar shows the sheet's left margin and a tab bar button that brings it back at full width", () => {
  const tabs = setupTabs();
  world.layout.children.push({ id: "sidebar", hidden: true, size: { px: 76 } }, { id: "sheet-left-margin", hidden: true });
  preferences.set("sidebar.width", 300);
  const root = tabs.render(cx);
  assert.deepEqual(world.calls.filter(([name]) => name.startsWith("layout.")), [["layout.show", { id: "sheet-left-margin" }]]);
  world.calls = [];
  find(root, "restore-sidebar").handlers.click({}, cx);
  assert.deepEqual(world.calls, [["layout.resize", { id: "sidebar", px: 300 }], ["layout.show", { id: "sidebar" }], ["layout.hide", { id: "sheet-left-margin" }]]);
  world.layout.children[1].hidden = false; world.layout.children[1].size.px = 300; world.layout.children[2].hidden = false;
  world.calls = [];
  const shown = tabs.render(cx);
  assert.equal(find(shown, "restore-sidebar"), undefined);
  assert.deepEqual(world.calls.filter(([name]) => name.startsWith("layout.")), [["layout.hide", { id: "sheet-left-margin" }]]);
});

test("switching Sidebar button hides a sidebar on the rail, and puts a hidden one back as the rail", () => {
  const tabs = setupTabs();
  world.layout.children.push({ id: "sidebar", size: { px: 76 } });
  preferences.set("sidebar.width", 300);
  tabs.render(cx);
  world.layoutOptions = { sidebar_button: "hide" };
  world.calls = [];
  tabs.render(cx);
  assert.deepEqual(world.calls, [["layout.hide", { id: "sidebar" }], ["layout.show", { id: "sheet-left-margin" }], ["layout.resize", { id: "sidebar", px: 300 }]]);
  world.layout.children[1] = { id: "sidebar", hidden: true, size: { px: 300 } };
  world.layoutOptions = { sidebar_button: "rail" };
  world.calls = [];
  tabs.render(cx);
  assert.deepEqual(world.calls, [["layout.resize", { id: "sidebar", px: 76 }], ["layout.show", { id: "sidebar" }], ["layout.hide", { id: "sheet-left-margin" }]]);
  world.layoutOptions = {};
});

test("Files, Changes, Show, Loops, Brief, Skills, Watchers and Tasks toggle side panels without creating panes", () => {
  const tabs = setupTabs(), root = tabs.render(cx);
  for (const id of ["files", "changes", "show", "loops", "brief", "skills", "watchers", "plane"]) {
    world.calls = [];
    find(root, `panel-${id}`).handlers.click({}, cx);
    assert.deepEqual(world.calls, [
      ["layout.select", { stack: "panel-body", child: id }],
      ["layout.show", { id: "panel" }],
    ]);
  }
  world.layout.children[0].hidden = false;
  world.calls = [];
  find(tabs.render(cx), "panel-files").handlers.click({}, cx);
  assert.deepEqual(world.calls, [["layout.hide", { id: "panel" }]]);
  assert.equal(world.tasks.length, 0);
});

test("the normal Changes side panel can close and restore per space independently of review panes", () => {
  const tabs = setupTabs();
  world.layout.children[0].hidden = false;
  world.layout.children[0].children[0].active = "changes";
  world.panes.push({ pane: "review", mod: "review-pane", tab: "tab" });
  let root = tabs.render(cx);
  assert.equal(find(root, "panel-changes").styles.bg[0], "selected");
  assert.match(text(find(root, "review-changes")), /Focus changes/);
  world.calls = [];
  find(root, "panel-changes").handlers.click({}, cx);
  assert.deepEqual(world.calls, [["layout.hide", { id: "panel" }]]);
  assert.equal(world.panes.length, 2);

  // Coming back to a space brings back the panel it had open, though a review pane hid it meanwhile.
  world.layout.children[0].hidden = false;
  tabs.render(cx);
  world.layout.children[0].hidden = true;
  tabs.space = "another-space";
  world.calls = [];
  root = tabs.render(cx);
  assert.deepEqual(world.calls, [
    ["layout.select", { stack: "panel-body", child: "changes" }],
    ["layout.show", { id: "panel" }],
  ]);
});

test("Changes is a distinct action that explains the terminal before opening", async () => {
  const tabs = setupTabs(), root = tabs.render(cx), button = find(root, "review-changes");
  assert.match(find(root, "panel-changes").styles.tooltip[0], /Git side panel/);
  assert.match(text(button), /Changes \+ terminal/);
  assert.match(button.styles.tooltip[0], /terminal underneath in this tab/);
  button.handlers.click({}, cx);
  assert.match(text(find(tabs.render(cx), "review-changes")), /Opening/);
  await Promise.all(world.tasks);
  assert.match(text(find(tabs.render(cx), "review-changes")), /Focus changes/);
  assert.equal(world.panes.length, 3);
});

test("Pipeline opens as a mod-only tab and focuses an existing view without duplicating it", () => {
  const tabs = setupTabs();
  find(tabs.render(cx), "open-pipeline").handlers.click({}, cx);
  assert.equal(world.calls.at(-1)[0], "tab.new");
  assert.equal(world.calls.at(-1)[1].mod, "pipeline");
  assert.equal(world.calls.at(-1)[1].props.context.cwd, "/stale");
  assert.equal(world.calls.at(-1)[1].props.context.id, JSON.stringify([null, "/stale", "space"]));
  assert.equal(world.calls.at(-1)[1].props.context.space, "space");
  assert.ok(!world.calls.at(-1)[1].argv);
  const older = { context: { id: JSON.stringify([null, "/stale"]), cwd: "/stale", on: null, name: "stale" } };
  for (const owner of [undefined, "elsewhere"]) {
    preferences.set("pipeline.prototype.v1", { ["live:" + older.context.id]: { ...older, space: owner } });
    find(tabs.render(cx), "open-pipeline").handlers.click({}, cx);
    assert.equal(world.calls.at(-1)[1].props.context.id, owner ? JSON.stringify([null, "/stale", "space"]) : older.context.id);
  }
  preferences.delete("pipeline.prototype.v1");
  world.spaces[0].tabs.push({ id: "pipeline-tab", active: false });
  world.panes.push({ pane: "pipeline-pane", mod: "pipeline", tab: "pipeline-tab" });
  world.calls = [];
  find(tabs.render(cx), "open-pipeline").handlers.click({}, cx);
  assert.deepEqual(world.calls, [["tab.select", { id: "pipeline-tab" }], ["pane.focus", { pane: "pipeline-pane" }]]);
});

test("the Pipeline button counts this space's live tasks waiting for an answer", () => {
  const tabs = setupTabs();
  assert.doesNotMatch(text(find(tabs.render(cx), "open-pipeline")), /Needs you/);
  preferences.set("pipeline.prototype.v1", {
    simulation: { tasks: [{ id: "S", status: "input" }] },
    "live:a": { live: true, space: "space", tasks: [{ id: "A", status: "input" }, { id: "B", status: "working" }] },
    "live:b": { live: true, space: "space", tasks: [{ id: "C", status: "input" }] },
    "live:c": { live: true, space: "elsewhere", tasks: [{ id: "D", status: "input" }] },
  });
  try { assert.match(text(find(tabs.render(cx), "open-pipeline")), /Needs you 2/); }
  finally { preferences.delete("pipeline.prototype.v1"); }
});

test("every space gets one Home tab, first in its tab bar, drawn as an icon that can't be closed, renamed or moved", () => {
  const tabs = setupTabs();
  world.spaces.push({ id: "other", active: false, tabs: [{ id: "far", active: true }] });
  world.panes.push({ pane: "far-pane", terminal: "far-terminal", tab: "far" });
  tabs.render(cx);
  const made = id => ["tab.new", { space: id, name: "Home", mod: "space-home", props: { space: id }, focus: false }];
  assert.deepEqual(world.calls, [made("space"), made("other")]);
  world.calls = [];
  tabs.render(cx);
  assert.deepEqual(world.calls, [], "a Home that was just asked for isn't asked for again");

  world.spaces[0].tabs.push({ id: "home", name: "Home", named: true, active: false });
  world.panes.push({ pane: "home-pane", mod: "space-home", tab: "home" });
  tabs.homeAsked = {};
  tabs.render(cx);
  assert.deepEqual(world.calls, [["tab.move", { id: "home", index: 1 }], made("other")]);

  world.spaces[0].tabs.reverse();
  tabs.homeAsked = { other: Date.now() };
  world.calls = [];
  const root = tabs.render(cx), home = find(root, "tab-home");
  assert.deepEqual(world.calls, []);
  assert.equal(text(home), "");
  assert.equal(find(root, "close-home"), undefined);
  home.handlers.mouse_down({ click_count: 2 }, { stop_propagation() {} });
  home.handlers.mouse_up({}, cx);
  assert.deepEqual(world.calls, [["tab.select", { id: "home" }]]);
});

test("with Home switched off its tab closes wherever the space has another tab", () => {
  const tabs = setupTabs();
  preferences.set("features", { home: false });
  tabs.render(cx);
  assert.deepEqual(world.calls, []);
  world.spaces[0].tabs.unshift({ id: "home", name: "Home", named: true, active: false });
  world.panes.push({ pane: "home-pane", mod: "space-home", tab: "home" });
  tabs.render(cx);
  assert.deepEqual(world.calls, [["tab.close", { id: "home", confirmed: true }]]);
  world.spaces[0].tabs = [world.spaces[0].tabs[0]];
  tabs.homeAsked = {};
  world.calls = [];
  tabs.render(cx);
  assert.deepEqual(world.calls, [], "a space's last tab stays: closing it would close the space");
});

test("clones behind Herdr show an Upgrade clones button that starts the upgrade", () => {
  const tabs = setupTabs();
  assert.equal(find(tabs.render(cx), "upgrade-clones"), undefined);
  world.clones = "2 clones of Herdr's mods are from Herdr 0.1.20; Herdr is 0.1.21.";
  const button = find(tabs.render(cx), "upgrade-clones");
  assert.match(text(button), /Upgrade clones/);
  assert.equal(button.styles.tooltip[0], world.clones);
  world.calls = [];
  button.handlers.click({}, cx);
  assert.deepEqual(world.calls, [["upgrade"]]);
  world.clones = null;
});

test("the tab bar's tools drop their labels before any tab scrolls out of view, and keep them dropped", () => {
  const tabs = setupTabs();
  let root = tabs.render(cx);
  find(root, "tab-tools").handlers.size_change({ width: 700 }, cx);
  root.handlers.size_change({ width: 1100 }, cx);
  root = tabs.render(cx);
  assert.match(text(find(root, "panel-files")), /Files/);
  assert.equal(find(root, "tab-tools").styles.ml[0], 10, "the tools keep a gap from the new tab button");
  const slots = tabs.shown.map(tab => find(root, `tab-slot-${tab.id}`));
  assert.ok(slots.length > 0);
  slots.forEach(slot => slot.handlers.size_change({ width: 400 / slots.length }, cx));
  root = tabs.render(cx);
  assert.equal(text(find(root, "panel-files")).trim(), "", "400 of tabs and 700 of labels don't fit 1100");
  root = tabs.render(cx);
  assert.equal(text(find(root, "panel-files")).trim(), "", "the labels stay away once the tabs fit without them");
  slots.forEach(slot => slot.handlers.size_change({ width: 200 / slots.length }, cx));
  root = tabs.render(cx);
  assert.match(text(find(root, "panel-files")), /Files/);
});

test("the tab bar's tools drop their labels, then hide, when the active tab would get less than 110", () => {
  const tabs = setupTabs();
  let root = tabs.render(cx);
  assert.match(text(find(root, "panel-files")), /Files/);
  find(root, "tab-tools").handlers.size_change({ width: 700 }, cx);
  root.handlers.size_change({ width: 900 }, cx);
  root = tabs.render(cx);
  assert.match(text(find(root, "panel-files")), /Files/, "the measured width decides, not the guess");
  root.handlers.size_change({ width: 600 }, cx);
  root = tabs.render(cx);
  assert.equal(text(find(root, "panel-files")).trim(), "");
  assert.equal(text(find(root, "review-changes")).trim(), "");
  assert.match(find(root, "review-changes").styles.tooltip[0], /^Changes \+ terminal: /);
  root.handlers.size_change({ width: 400 }, cx);
  root = tabs.render(cx);
  assert.equal(find(root, "panel-files"), undefined);
  assert.equal(find(root, "open-github"), undefined);
  assert.ok(find(root, "tab-new"));
});
