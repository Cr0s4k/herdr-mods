import { appHome, checking, exec, home, readTextFile, run, updates } from "herdr";
import { SKILL, notice, repoOf, stale } from "./clones-model.js";

export class ClonesTracker {
  constructor() {
    this.behind = [];
  }

  // An install copies the clones one file at a time and reloads this mod partway: look again later.
  start(cx) {
    if (checking()) return;
    this.check(cx);
    cx.timer.every(30000, cx => this.check(cx));
  }

  check(cx) {
    cx.spawn(async cx => {
      try {
        const root = appHome();
        const found = await exec("sh", ["-c", "grep -l '\"cloned_from\"' mods/*/mod.json layouts/*.json"], { cwd: root });
        const files = await Promise.all(found.stdout.split("\n").filter(Boolean)
          .map(async path => ({ path, text: await readTextFile(`${root}/${path}`) })));
        const behind = stale(files, updates().app.version);
        if (JSON.stringify(behind) === JSON.stringify(this.behind)) return;
        this.behind = behind;
        cx.notify();
      } catch {}
    });
  }

  notice() {
    return notice(this.behind, updates().app.version);
  }

  // install.sh links the skill into the repo, which is the only record here of where the repo is.
  upgrade(cx) {
    cx.spawn(async () => {
      const link = await exec("readlink", [`${home()}/.claude/skills/${SKILL}`]);
      const folder = link.code === 0 ? repoOf(link.stdout) : null;
      if (folder) run("tab.new", { name: "Upgrade clones", folder, argv: ["claude", `/${SKILL}`] });
    });
  }
}
