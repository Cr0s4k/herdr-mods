import { exec } from "herdr";

// Pass paths as arguments: project names may contain quotes, newlines or shell syntax.
export async function listProjects(root) {
  const result = await exec("python3", ["-c", "import json, os, sys\nwith os.scandir(sys.argv[1]) as entries:\n print(json.dumps([e.name for e in entries if not e.name.startswith('.') and e.is_dir()]))", root]);
  if (result.code !== 0) throw new Error(`Could not read ${root}. Check that the folder exists and is readable, then retry.`);
  return JSON.parse(result.stdout).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }))
    .map(name => ({ name, folder: `${root}/${name}` }));
}

export async function makeProject(root, name, git) {
  const folder = `${root}/${name}`;
  const made = await exec("python3", ["-c", "import os, sys\nos.makedirs(sys.argv[1], exist_ok=True)\ntry: os.mkdir(os.path.join(sys.argv[1], sys.argv[2]))\nexcept FileExistsError: sys.exit(3)", root, name]);
  if (made.code === 3) throw Object.assign(new Error(`${name} already exists there.`), { exists: folder });
  if (made.code !== 0) throw new Error(`Could not make ${folder}. Check that you can write to ${root}, then try again.`);
  if (!git) return folder;
  const init = await exec("git", ["init", "-q", folder]);
  if (init.code !== 0) throw Object.assign(new Error(`Made ${name}, but git init failed: ${(init.stderr || "").trim()}`), { exists: folder });
  return folder;
}
