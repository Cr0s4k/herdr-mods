import test from "node:test";
import assert from "node:assert/strict";
import { notice, repoOf, stale } from "../mods/tabs-show/clones-model.js";

const meta = (name, version) => JSON.stringify({ cloned_from: { name, version } });

test("clones made from another Herdr version than the running one are behind", () => {
  const files = [
    { path: "mods/tabs-show/mod.json", text: meta("sheet-tabs", "0.1.20") },
    { path: "mods/menu-pin/mod.json", text: meta("menu", "0.1.21") },
    { path: "layouts/main-custom.json", text: meta("main", "0.1.19") },
    { path: "mods/gone/mod.json", text: null },
    { path: "mods/broken/mod.json", text: "{" },
  ];
  const behind = stale(files, "0.1.21");
  assert.deepEqual(behind, [
    { path: "mods/tabs-show/mod.json", name: "sheet-tabs", version: "0.1.20" },
    { path: "layouts/main-custom.json", name: "main", version: "0.1.19" },
  ]);
  assert.match(notice(behind, "0.1.21"), /^2 clones of Herdr's mods are from Herdr 0\.1\.20, 0\.1\.19; Herdr is 0\.1\.21\./);
  assert.match(notice(behind.slice(0, 1), "0.1.21"), /^1 clone of Herdr's mods is from Herdr 0\.1\.20;/);
});

test("nothing is behind when every clone matches, or Herdr's version is unknown", () => {
  const files = [{ path: "mods/tabs-show/mod.json", text: meta("sheet-tabs", "0.1.21") }];
  assert.deepEqual(stale(files, "0.1.21"), []);
  assert.deepEqual(stale(files, ""), []);
  assert.equal(notice([], "0.1.21"), null);
});

test("the repo is where the installed upgrade skill links to", () => {
  assert.equal(repoOf("/Users/me/Projects/herdr-mods/skills/herdr-mods-upgrade\n"), "/Users/me/Projects/herdr-mods");
  assert.equal(repoOf("/somewhere/else"), null);
  assert.equal(repoOf(""), null);
});
