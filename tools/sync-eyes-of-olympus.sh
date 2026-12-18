#!/usr/bin/env bash
# Copy the latest Eyes of Olympus builds from a Test-Games checkout into this repo.
# The games are edited in darkstalkermap-prog/Test-Games (shared with its owner); here we only hold the builds:
#   eyes-of-olympus/  the main game (the brother's)      campaign-vinny/  Vinny's own copy of it
#   tools/sync-eyes-of-olympus.sh /path/to/test-games
# Builds each game there (npm ci the first time), copies index.html + dist/, and stamps ?v= on the two dist links
# so players' browsers fetch the new code instead of a cached copy. Prints "changed" or "unchanged".
set -euo pipefail
TG="${1:?usage: $0 /path/to/test-games}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
for G in eyes-of-olympus campaign-vinny; do
  SRC="$TG/$G"; DST="$HERE/$G"
  [ -f "$SRC/package.json" ] || { echo "no $G at $SRC" >&2; exit 1; }
  ( cd "$SRC" && { [ -d node_modules ] || npm ci --silent; } && npm run build --silent >/dev/null )
  mkdir -p "$DST/dist"
  cp "$SRC/dist/game.js" "$SRC/dist/game.css" "$DST/dist/"
  cp "$SRC/index.html" "$SRC/LICENSE" "$SRC/THIRD_PARTY.md" "$DST/"
  V=$(cat "$DST/dist/game.js" "$DST/dist/game.css" | sha1sum | cut -c1-10)
  sed -i "s#dist/game.css\"#dist/game.css?v=$V\"#; s#dist/game.js\"#dist/game.js?v=$V\"#" "$DST/index.html"
done
if [ -n "$(git -C "$HERE" status --porcelain -- eyes-of-olympus campaign-vinny)" ]; then echo changed; else echo unchanged; fi
