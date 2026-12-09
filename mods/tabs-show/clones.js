import { appHome, checking, exec, home, readTextFile, run, updates } from "herdr";
import { SKILL, notice, repoOf, stale } from "./clones-model.js";

export class ClonesTracker {
  constructor() {
    this.behind = [];
  }

  start(cx) {
    if (checking()) return;
    cx.spawn(async cx => {
      try {
        const root = appHome();
        const found = await exec("sh", ["-c", "grep -l '\"cloned_from\"' mods/*/mod.json layouts/*.json"], { cwd: root });
        const files = await Promise.all(found.stdout.split("\n").filter(Boolean)
          .map(async path => ({ path, text: await readTextFile(`${root}/${path}`) })));
        this.behind = stale(files, updates().app.version);
        cx.notify();
      } catch {}
    });
  }

  notice() {
    return notice(this.behind, updates().app.version);
  }

  // install.sh links the skill into the repo, which is the only record here of where the repo is.
  async upgrade() {
    const link = await exec("readlink", [`${home()}/.claude/skills/${SKILL}`]);
    const folder = link.code === 0 ? repoOf(link.stdout) : null;
    if (folder) run("tab.new", { name: "Upgrade clones", folder, argv: ["claude", `/${SKILL}`] });
  }
}
