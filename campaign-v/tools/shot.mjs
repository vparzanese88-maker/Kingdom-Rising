// Headless screenshot / scripted-play tool. Builds the CURRENT src/ in memory (does not touch dist/),
// serves it on a random port, opens the game in headless Chromium (software WebGL) and runs a list of actions.
//
//   node tools/shot.mjs [--url "?autostart=1&god=zeus&seed=7&quality=low"] [--size 1280x720] ACTIONS...
//
// ACTIONS run in the order given:
//   --wait <ms>          sleep
//   --frames <n>         wait until the game has rendered n more frames
//   --eval "<js>"        run JS in the page; `game` is window.__game. May be an async expression. Result is printed.
//   --advance <seconds>  step the simulation by that many sim-seconds (no rendering), i.e. game.debugAdvance(s)
//   --key <Key>          press a key (Playwright key name, e.g. "Space", "KeyF", "1")
//   --click <x,y>        left-click at viewport pixel x,y      --move <x,y> move the mouse
//   --out <file.png>     take a screenshot NOW (may be given several times)
// Other flags:  --strict  exit 1 if the page logged any error    --timeout <ms> boot timeout (default 300000)
//
// Software rendering is slow (often 0.2–3 fps): prefer --frames over --wait, and use &quality=low unless
// you are checking visual quality.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { buildOptions } from '../build.mjs';
import { startServer } from './serve.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }

const argv = process.argv.slice(2);
let url = '?autostart=1&quality=low&mute=1', size = [1280, 720], strict = false, timeout = 300000;
const actions = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = argv[i + 1];
  switch (a) {
    case '--url': url = v; i++; break;
    case '--size': size = v.split('x').map(Number); i++; break;
    case '--strict': strict = true; break;
    case '--timeout': timeout = Number(v); i++; break;
    case '--wait': case '--frames': case '--eval': case '--advance': case '--key': case '--click': case '--move': case '--out':
      actions.push([a.slice(2), v]); i++; break;
    default: console.error('unknown arg', a); process.exit(2);
  }
}

const t0 = Date.now();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Several people edit src/ at once: a bundle that fails to build is retried a few times before giving up.
let bundle;
for (let attempt = 1; ; attempt++) {
  try {
    const r = await esbuild.build({ ...buildOptions, write: false, minify: false, logLevel: 'silent' });
    bundle = { js: '', css: '' };
    for (const f of r.outputFiles) { if (f.path.endsWith('.js')) bundle.js = f.text; if (f.path.endsWith('.css')) bundle.css = f.text; }
    break;
  } catch (e) {
    const msg = e.errors ? e.errors.map((x) => `${x.location ? x.location.file + ':' + x.location.line + ': ' : ''}${x.text}`).join('\n') : e.message;
    if (attempt >= 4) { console.error('BUILD FAILED:\n' + msg); process.exit(3); }
    console.error(`build failed (attempt ${attempt}), retrying in 15 s:\n${msg}`);
    await new Promise((r) => setTimeout(r, 15000));
  }
}
const srv = await startServer({ port: 0, bundle });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('[page error]', m.text()); } else if (m.type() === 'warning') console.log('[page warn]', m.text().slice(0, 300)); });
page.on('pageerror', (e) => { errors.push(String(e)); console.log('[page exception]', String(e && e.stack ? e.stack : e).slice(0, 1500)); });
let code = 0;
try {
  await page.goto(`http://127.0.0.1:${srv.port}/index.html${url}`);
  await page.waitForFunction(() => window.__game && window.__game.ready && window.__game.frameCount > 2, null, { timeout });
  console.log(`booted in ${Date.now() - t0} ms`);
  for (const [kind, v] of actions) {
    if (kind === 'wait') await page.waitForTimeout(Number(v));
    else if (kind === 'frames') { const target = (await page.evaluate(() => window.__game.frameCount)) + Number(v); await page.waitForFunction((t) => window.__game.frameCount >= t, target, { timeout: 600000 }); }
    else if (kind === 'eval') { const r = await page.evaluate(async (src) => { const game = window.__game; const out = await (0, eval)(`(async()=>{ const game = window.__game; return (${src}); })()`); try { return JSON.stringify(out); } catch { return String(out); } }, v); console.log('eval →', r === undefined ? 'undefined' : String(r).slice(0, 4000)); }
    else if (kind === 'advance') { await page.evaluate((s) => window.__game.debugAdvance(s), Number(v)); }
    else if (kind === 'key') await page.keyboard.press(v);
    else if (kind === 'click') { const [x, y] = v.split(',').map(Number); await page.mouse.click(x, y); }
    else if (kind === 'move') { const [x, y] = v.split(',').map(Number); await page.mouse.move(x, y); }
    else if (kind === 'out') { await page.screenshot({ path: path.resolve(v), timeout: 300000 }); console.log('screenshot →', path.resolve(v)); }
  }
  const info = await page.evaluate(() => ({ frames: window.__game.frameCount, fps: +window.__game.fps.toFixed(1), mode: window.__game.mode }));
  console.log('done', JSON.stringify(info), `errors=${errors.length}`);
  if (strict && errors.length) code = 1;
} catch (e) {
  console.error('FAILED:', e.message); code = 1;
  try { const f = path.join(root, 'tests/e2e/output/shot-failure.png'); await page.screenshot({ path: f, timeout: 120000 }); console.error('failure screenshot →', f); } catch { /* the page is gone */ }
} finally {
  await browser.close(); await srv.close();
}
process.exit(code);
