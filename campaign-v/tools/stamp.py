#!/usr/bin/env python3
"""Stamp ?v=<hash of dist> on index.html's dist links so browsers fetch the new build, not a cached copy.
Run after `npm run build` in this folder, before committing."""
import hashlib, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
v = hashlib.sha1((root / 'dist/game.js').read_bytes() + (root / 'dist/game.css').read_bytes()).hexdigest()[:10]
idx = root / 'index.html'
s = re.sub(r'dist/game\.(js|css)(\?v=[0-9a-f]*)?"', lambda m: f'dist/game.{m.group(1)}?v={v}"', idx.read_text())
idx.write_text(s)
print('stamped', v)
