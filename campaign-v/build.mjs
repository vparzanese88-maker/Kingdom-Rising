// Build script: bundles src/main.js (+ three.js + CSS) into dist/game.js and dist/game.css.
// The bundle is a classic (IIFE) script so index.html works when opened straight from disk (file://), fully offline.
//
//   node build.mjs                  minified bundle → dist/game.js + dist/game.css (what index.html loads)
//   node build.mjs --dev            unminified, inline source maps
//   node build.mjs --watch          rebuild on every change (unminified)
//   node build.mjs --outdir <dir>   a complete, self-contained copy of the game in <dir>:
//                                   <dir>/index.html + <dir>/dist/game.js + <dir>/dist/game.css
//                                   (open <dir>/index.html by double-click; nothing in ./dist is touched)
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const root = path.dirname(fileURLToPath(import.meta.url));

export const buildOptions = {
  absWorkingDir: root,
  entryPoints: { game: 'src/main.js' },
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  outdir: 'dist',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  loader: { '.glsl': 'text', '.svg': 'text' },
};

/** Parse the command line: {watch, dev, outdir|null}. Throws a readable Error on a bad option. */
export function parseArgs(argv) {
  const out = { watch: false, dev: false, outdir: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--watch') out.watch = true;
    else if (a === '--dev') out.dev = true;
    else if (a === '--outdir' || a.startsWith('--outdir=')) {
      const v = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--outdir needs a directory, e.g. --outdir ../release');
      out.outdir = path.resolve(v);
    } else throw new Error(`unknown option ${a} (known: --dev, --watch, --outdir <dir>)`);
  }
  if (out.outdir && out.outdir === path.join(root, 'dist')) throw new Error('--outdir would put a copy of index.html inside ./dist; leave it out to build into ./dist');
  if (out.outdir && out.outdir === root) throw new Error('--outdir must not be the project folder itself');
  return out;
}

/** Run a build. Returns {files: [{path, bytes}]} */
export async function build({ dev = false, outdir = null } = {}) {
  const opts = { ...buildOptions, minify: !dev, sourcemap: dev ? 'inline' : false, logLevel: 'warning', metafile: true };
  if (outdir) {
    fs.mkdirSync(path.join(outdir, 'dist'), { recursive: true });
    opts.outdir = path.join(outdir, 'dist');
  }
  const result = await esbuild.build(opts);
  const files = Object.keys(result.metafile.outputs).map((p) => {
    const abs = path.resolve(root, p);
    return { path: abs, bytes: fs.statSync(abs).size };
  });
  if (outdir) {
    const html = path.join(outdir, 'index.html');
    fs.copyFileSync(path.join(root, 'index.html'), html);
    files.push({ path: html, bytes: fs.statSync(html).size });
  }
  return { files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (args.watch) {
    const ctx = await esbuild.context({ ...buildOptions, minify: false, sourcemap: 'inline', ...(args.outdir ? { outdir: path.join(args.outdir, 'dist') } : {}) });
    if (args.outdir) { fs.mkdirSync(path.join(args.outdir, 'dist'), { recursive: true }); fs.copyFileSync(path.join(root, 'index.html'), path.join(args.outdir, 'index.html')); }
    await ctx.watch();
    console.log('watching…');
  } else {
    try {
      const { files } = await build(args);
      for (const f of files) console.log(`${path.relative(process.cwd(), f.path) || f.path}  ${(f.bytes / 1024).toFixed(1)} KiB`);
    } catch (e) {
      // esbuild has already printed the errors with their locations
      if (!e.errors) console.error(e);
      process.exit(1);
    }
  }
}
