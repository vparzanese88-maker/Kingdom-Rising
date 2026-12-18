#!/usr/bin/env bash
# Bring the brother's latest Eyes of Olympus from a Test-Games checkout into eyes-of-olympus/ (the main game).
# Campaign V (campaign-v/) is the owner's own copy and is edited here, so it is never touched.
#   tools/sync-eyes-of-olympus.sh /path/to/test-games
# Copies the game's source (no itch.io kit), keeps this arcade's Campaign V button pointing at ../campaign-v/,
# builds it, stamps ?v= on the dist links, and prints "changed" or "unchanged".
set -euo pipefail
TG="${1:?usage: $0 /path/to/test-games}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$TG/eyes-of-olympus"; DST="$HERE/eyes-of-olympus"
[ -f "$SRC/package.json" ] || { echo "no eyes-of-olympus at $SRC" >&2; exit 1; }
LIST="$(mktemp)"
( cd "$TG" && git ls-files eyes-of-olympus ) | grep -v -E '^eyes-of-olympus/(release/|docs/ITCH\.md$|tests/unit/itch-package\.test\.js$|tools/[^/]*itch[^/]*$)' > "$LIST"
# clear the old copy (keeping installed packages and this repo's stamp tool) so files deleted upstream go too
find "${DST:?}" -mindepth 1 -maxdepth 1 ! -name node_modules ! -name tools -exec rm -rf {} +
find "${DST:?}/tools" -mindepth 1 -maxdepth 1 ! -name stamp.py -exec rm -rf {} + 2>/dev/null || true
( cd "$TG" && tar cf - -T "$LIST" ) | tar xf - -C "$HERE"
rm -f "$LIST"
# this arcade's Campaign V lives in campaign-v/
T="$DST/src/ui/menus/title.js"
sed -i "s/'Campaign Vinny'/'Campaign V'/g; s#\.\./campaign-vinny/#../campaign-v/#g" "$T"
node -e "const f='$DST/package.json',p=JSON.parse(require('fs').readFileSync(f));for(const k of Object.keys(p.scripts||{}))if(/itch/.test(k))delete p.scripts[k];require('fs').writeFileSync(f,JSON.stringify(p,null,2)+'\n')"
( cd "$DST" && { [ -d node_modules ] || npm ci --silent; } && npm run build --silent >/dev/null )
python3 "$DST/tools/stamp.py" >/dev/null
if [ -n "$(git -C "$HERE" status --porcelain -- eyes-of-olympus)" ]; then echo changed; else echo unchanged; fi
