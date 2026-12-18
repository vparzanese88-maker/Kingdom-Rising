// PACKAGE BOTH GAMES FOR ITCH.IO — one ZIP holding the main game and Campaign Vinny side by side, so the title
// screen's Campaign Vinny / Main Game buttons (relative links ../campaign-vinny/index.html, ../eyes-of-olympus/index.html)
// work on itch.io just as on GitHub Pages. itch.io opens the top index.html, which forwards to the main game.
//
//   node eyes-of-olympus/tools/package-itch-both.mjs      (from the repo root; build both games first)
//   -> eyes-of-olympus/release/eyes-of-olympus-html5.zip  (upload this to itch.io, replacing the old upload)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipFiles } from './package-itch.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const GAMES = ['eyes-of-olympus', 'campaign-vinny'];
const START = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Eyes of Olympus</title>
<meta http-equiv="refresh" content="0; url=eyes-of-olympus/index.html">
<style>html,body{margin:0;height:100%;background:#07080c}</style></head>
<body><script>location.replace('eyes-of-olympus/index.html');</script></body></html>
`;
const files = [{ name: 'index.html', data: Buffer.from(START) }];
for (const g of GAMES) for (const f of ['index.html', 'dist/game.js', 'dist/game.css']) {
  const p = path.join(repo, g, f);
  if (!fs.existsSync(p)) throw new Error(`missing ${g}/${f}: run npm run build in ${g}/ first`);
  files.push({ name: `${g}/${f}`, data: fs.readFileSync(p) });
}
const out = path.join(repo, 'eyes-of-olympus', 'release', 'eyes-of-olympus-html5.zip');
fs.writeFileSync(out, zipFiles(files));
console.log(`${path.relative(repo, out)}: ${files.length} files, ${(fs.statSync(out).size / 1024 / 1024).toFixed(2)} MB`);
