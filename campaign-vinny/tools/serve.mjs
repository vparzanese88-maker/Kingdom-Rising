// Tiny static dev server. Usage: node tools/serve.mjs [--port 8080] [--live]
//   --live  rebuild the bundle from src/ in memory on every request for /dist/game.js (no need to run the build)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };

/** Start a server. opts: {port (0 = random), live, bundle?: {js, css} (serve these strings as dist/game.js|css)} */
export async function startServer(opts = {}) {
  let esbuild = null, buildOptions = null;
  if (opts.live) { esbuild = await import('esbuild'); ({ buildOptions } = await import('../build.mjs')); }
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let p = decodeURIComponent(url.pathname);
      if (p === '/') p = '/index.html';
      if ((opts.bundle || opts.live) && (p === '/dist/game.js' || p === '/dist/game.css')) {
        let b = opts.bundle;
        if (opts.live) {
          const r = await esbuild.build({ ...buildOptions, write: false, minify: false, sourcemap: 'inline', logLevel: 'silent' });
          b = { js: '', css: '' };
          for (const f of r.outputFiles) { if (f.path.endsWith('.js')) b.js = f.text; if (f.path.endsWith('.css')) b.css = f.text; }
        }
        res.writeHead(200, { 'content-type': MIME[path.extname(p)], 'cache-control': 'no-store' });
        return res.end(p.endsWith('.js') ? b.js : b.css);
      }
      const file = path.join(root, p);
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch (e) { res.writeHead(500); res.end(String(e && e.message)); }
  });
  await new Promise((r) => server.listen(opts.port ?? 0, '127.0.0.1', r));
  return { server, port: server.address().port, close: () => new Promise((r) => server.close(r)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const port = i > 0 ? Number(process.argv[i + 1]) : 8080;
  const { port: p } = await startServer({ port, live: process.argv.includes('--live') });
  console.log(`Eyes of Olympus → http://127.0.0.1:${p}/`);
}
