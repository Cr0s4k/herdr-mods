export const SKILL = "herdr-mods-upgrade";

export function stale(files, version) {
  if (!version) return [];
  return files.flatMap(({ path, text }) => {
    let from;
    try { from = JSON.parse(text ?? "")?.cloned_from; } catch { return []; }
    return from?.version && from.version !== version ? [{ path, name: from.name, version: from.version }] : [];
  });
}

export function notice(behind, version) {
  if (!behind.length) return null;
  const from = [...new Set(behind.map(clone => clone.version))].join(", ");
  const count = behind.length === 1 ? "1 clone of Herdr's mods is" : `${behind.length} clones of Herdr's mods are`;
  return `${count} from Herdr ${from}; Herdr is ${version}. Click to start the upgrade with Claude in a new tab, or run ./upgrade.sh in herdr-mods.`;
}

export function repoOf(link) {
  const folder = (link ?? "").trim().replace(new RegExp(`/skills/${SKILL}/?$`), "");
  return folder && folder !== (link ?? "").trim() ? folder : null;
}
