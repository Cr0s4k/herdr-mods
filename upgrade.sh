#!/usr/bin/env bash
# ./upgrade.sh  merge Herdr's current originals of the cloned mods and layout into main
set -euo pipefail

repo="$(cd "$(dirname "$0")" && pwd)"
app="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
cd "$repo"

[ "$(git branch --show-current)" = main ] || { echo "Switch to main first."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit or stash your changes first."; exit 1; }
version="$(herdr-app --version | awk '{print $2}')"

# Writes each clone's shipped original into $1 the way mod.clone/layout.clone would.
snapshot() {
  local dest="$1" m ours shipped src f name l
  for m in "$repo"/mods/*/; do
    ours="$(basename "$m")"; shipped="$(jq -r '.cloned_from.name // empty' "$m/mod.json")"
    [ -n "$shipped" ] || continue
    mkdir -p "$dest/mods/$ours"
    src="$app/mods/$shipped"; [ -d "$src" ] || src="$app/frame/$shipped"
    for f in "$src"/*; do
      name="$(basename "$f")"
      case "$name" in gpui-kit.d.ts|jsconfig.json|mod.json) continue ;; esac
      if [[ "$name" == *.js ]]; then
        sed -e "s#mods/$shipped/#mods/$ours/#g" -e "s#frame/$shipped/#mods/$ours/#g" -e "s#mod: \"$shipped\"#mod: \"$ours\"#g" "$f" > "$dest/mods/$ours/$name"
      else
        cp "$f" "$dest/mods/$ours/$name"
      fi
    done
    jq -S --arg n "$shipped" --arg v "$version" '. + {cloned_from: {name: $n, version: $v}}' "$src/mod.json" > "$dest/mods/$ours/mod.json"
  done
  for l in "$repo"/layouts/*.json; do
    shipped="$(jq -r '.cloned_from.name // empty' "$l")"
    [ -n "$shipped" ] || continue
    mkdir -p "$dest/layouts"
    jq -S --arg n "$shipped" --arg v "$version" '. + {cloned_from: {name: $n, version: $v}}' "$app/layouts/$shipped.json" > "$dest/layouts/$(basename "$l")"
  done
}

before="$(git rev-parse upstream)"
tree="$(mktemp -d)"
trap 'git worktree remove --force "$tree" 2>/dev/null || rm -rf "$tree"' EXIT
git worktree add -q "$tree" upstream
git -C "$tree" rm -rq --ignore-unmatch mods layouts
snapshot "$tree"
git -C "$tree" add -A
git -C "$tree" diff --cached --quiet || git -C "$tree" commit -q -m "Herdr $version originals of the cloned mods and layout"

# Herdr's own layout moving off a mod leaves our clone of it on code Herdr no longer changes.
uses() { git show "$1:layouts/main-custom.json" 2>/dev/null | jq -r '[.. | objects | .mod? | strings] | unique[]'; }
gone="$(LC_ALL=C comm -23 <(uses "$before") <(uses upstream))"
added="$(LC_ALL=C comm -13 <(uses "$before") <(uses upstream) | paste -sd, - | sed 's/,/, /g')"
for m in "$repo"/mods/*/; do
  shipped="$(jq -r '.cloned_from.name // empty' "$m/mod.json")"
  [ -n "$shipped" ] && grep -qx "$shipped" <<<"$gone" || continue
  echo "Herdr's layout no longer uses $shipped, so $(basename "$m") copies code Herdr stopped changing."
  echo "  Its layout now uses ${added:-other mods}. Re-clone from the replacement: skills/herdr-mods-upgrade/SKILL.md."
done

if git merge-base --is-ancestor upstream main; then
  echo "Up to date with Herdr $version."
  exit 0
fi

base="$(git merge-base HEAD upstream)"
# Snapshots keep each file at its path, so a "rename" is only two similar icons in different mods.
git merge -q --no-ff --no-commit -X no-renames upstream -m "Merge Herdr $version originals into the clones" || true
git rev-parse -q --verify MERGE_HEAD >/dev/null || { echo "The merge didn't start; nothing changed."; exit 1; }

# A clone that now copies a different shipped mod has no base for it on upstream: keep ours whole.
for m in "$repo"/mods/*/; do
  ours="$(basename "$m")"
  shipped="$(git show "HEAD:mods/$ours/mod.json" 2>/dev/null | jq -r '.cloned_from.name // empty' || true)"
  was="$(git show "$base:mods/$ours/mod.json" 2>/dev/null | jq -r '.cloned_from.name // empty' || true)"
  [ -n "$shipped" ] && [ -n "$was" ] && [ "$shipped" != "$was" ] || continue
  git restore --source=HEAD --staged --worktree -- "mods/$ours"
  echo "$ours now copies $shipped instead of $was: kept ours, and upstream records $shipped from here on."
  from="$(git show "HEAD:mods/$ours/mod.json" | jq -r '.cloned_from.version')"
  [ "$from" = "$version" ] || echo "  It was cloned from Herdr $from: carry over what Herdr changed in $shipped since then by hand."
done

# A clone made from this very version has no base on upstream yet: its add/add conflict resolves to ours.
for f in $(git diff --name-only --diff-filter=U); do
  git cat-file -e "$base:$f" 2>/dev/null && continue
  meta="$f"; [[ "$f" == mods/* ]] && meta="$(echo "$f" | cut -d/ -f1-2)/mod.json"
  [ "$(git show "HEAD:$meta" | jq -r '.cloned_from.version // empty')" = "$version" ] || continue
  git checkout -q --ours -- "$f" && git add -- "$f"
done

left="$(git diff --name-only --diff-filter=U)"
if [ -z "$left" ]; then
  git commit -q --no-edit
  echo "Merged Herdr $version. Next: ./install.sh, check Herdr, then git push origin main upstream."
  exit 0
fi
echo "Merging Herdr $version left conflicts in:"
echo "$left" | sed 's/^/  /'
echo "Resolve them (skills/herdr-mods-upgrade/SKILL.md says how), then git commit. git merge --abort backs out."
exit 1
