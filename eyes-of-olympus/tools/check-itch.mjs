// CHECK THE ITCH.IO BUILD — plays the itch.io ZIP the way itch.io serves it, before it is uploaded.
//
//   node tools/check-itch.mjs [release/eyes-of-olympus-html5.zip] [--out <folder>] [--size 1280x720] [--timeout <ms>]
//   npm run check:itch
//
// itch.io unpacks the ZIP on its own game server (another domain than the itch.io page) under a sub-folder, and shows
// index.html in an iframe on the game's page, below the page's header and above its description. This tool does the
// same with two local servers: the game from http://127.0.0.1:<port>/html/<id>/ (unpacked from the ZIP itself, not
// from dist/), embedded in an itch-like page on http://localhost:<port> (a different site, so the browser treats it
// as a third-party frame, storage included). It then checks, in headless Chromium:
//   · the game boots to its title inside the frame, with no page errors and no missing or outside requests;
//   · the mouse wheel and the keys (arrows, Space, Page Down, End) never scroll the itch.io page behind the game,
//     on the title, in the menus and in play;
//   · the keys reach the game once the player has clicked into it (Space pauses time);
//   · a run starts, and saving and loading work in the third-party frame;
//   · the game follows the frame's size (itch.io's fullscreen button, a smaller embed) with nothing spilling out.
// Exit code 0 when every check passes; a report.json and screenshots go to --out.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { unzipFiles } from './package-itch.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
let zipPath = path.join(root, 'release', 'eyes-of-olympus-html5.zip'), out = null, size = [1280, 720], timeout = 240000;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out') out = path.resolve(argv[++i]);
  else if (a === '--size') size = argv[++i].split('x').map(Number);
  else if (a === '--timeout') timeout = Number(argv[++i]);
  else if (!a.startsWith('--')) zipPath = path.resolve(a);
  else { console.error(`unknown argument ${a}`); process.exit(2); }
}
out = out || fs.mkdtempSync(path.join(os.tmpdir(), 'itch-check-'));
fs.mkdirSync(out, { recursive: true });

// ── the two servers ───────────────────────────────────────────────────────────────────────────────
const GAME_DIR = '/html/1234567/';
const files = new Map(unzipFiles(fs.readFileSync(zipPath)).map((f) => [f.name, f.data]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const listen = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res(s)); });
const gameServer = await listen((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const name = u.startsWith(GAME_DIR) ? u.slice(GAME_DIR.length) || 'index.html' : null;
  const data = name != null ? files.get(name) : null; // exact, case-sensitive lookup, as on itch.io's server
  if (!data) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream' });
  res.end(data);
});
const gamePort = gameServer.address().port;
const GAME_URL = `http://127.0.0.1:${gamePort}${GAME_DIR}index.html`;
// the itch.io page: a header, the game's iframe (the attributes itch.io gives it), a long description below
const hostHtml = (w, h) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Eyes of Olympus by someone</title>
<style>body{margin:0;background:#2b2b2b;color:#ddd;font:15px sans-serif}header{height:150px;background:#444}
#wrap{width:${w}px;margin:20px auto}#game_drop{display:block;width:${w}px;height:${h}px;border:0;background:#000}
#desc{width:${w}px;margin:20px auto;height:3000px;background:#333}</style></head><body><header>itch.io-like header</header>
<div id="wrap"><iframe id="game_drop" src="${GAME_URL}" allowfullscreen scrolling="no" frameborder="0" allowtransparency="true"
 allow="autoplay; fullscreen *; geolocation; microphone; camera; midi; monetization; xr-spatial-tracking; gamepad; gyroscope; accelerometer; xr; cross-origin-isolated; web-share"></iframe></div>
<div id="desc">The game's description</div></body></html>`;
const hostServer = await listen((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(hostHtml(Number(u.searchParams.get('w')) || size[0], Number(u.searchParams.get('h')) || size[1]));
});
const HOST_URL = `http://localhost:${hostServer.address().port}/`;

// ── the browser ───────────────────────────────────────────────────────────────────────────────────
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const context = await browser.newContext({ viewport: { width: size[0] + 200, height: 1000 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [], requests = [], results = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${String(e && e.message).split('\n')[0]}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console (${m.location().url || '?'}): ${m.text().split('\n')[0]}`); });
page.on('requestfinished', async (r) => { let status = 0; try { status = (await r.response())?.status() ?? 0; } catch { /* gone */ } requests.push({ url: r.url(), status }); });
page.on('requestfailed', (r) => requests.push({ url: r.url(), status: -1, failure: r.failure()?.errorText }));

const check = (ok, what, detail) => { results.push({ ok: !!ok, what, detail }); console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}${ok || detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 400)}`); };
const shot = async (name) => { const f = path.join(out, `${name}.png`); await page.screenshot({ path: f }); return f; };
const until = async (fn, label, ms = timeout) => {
  const t0 = Date.now();
  for (;;) { try { if (await fn()) return true; } catch { /* the frame may be loading */ } if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${label}`); await new Promise((r) => setTimeout(r, 500)); }
};
const gameFrame = () => page.frames().find((f) => f.url().startsWith(GAME_URL.replace('index.html', '')));
const hostScroll = () => page.evaluate(() => Math.round(window.scrollY));
const frameBox = async () => page.locator('#game_drop').boundingBox();
/** Wheel and keys over the frame: does the itch.io page behind it move? (returns the scroll after each) */
async function scrollProbe(label, at, { keys = true } = {}) {
  const b = await frameBox(), x = b.x + b.width * at[0], y = b.y + b.height * at[1];
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(x, y);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 400); await new Promise((r) => setTimeout(r, 120)); }
  await new Promise((r) => setTimeout(r, 400));
  const wheel = await hostScroll();
  let key = 0;
  if (keys) {
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const k of ['ArrowDown', 'ArrowDown', 'PageDown', 'End']) { await page.keyboard.press(k); await new Promise((r) => setTimeout(r, 150)); }
    await new Promise((r) => setTimeout(r, 400));
    key = await hostScroll();
  }
  check(wheel === 0, `${label}: the mouse wheel over the game does not scroll the itch.io page`, { scrollY: wheel });
  if (keys) check(key === 0, `${label}: arrow keys, Page Down and End in the game do not scroll the itch.io page`, { scrollY: key });
  await page.evaluate(() => window.scrollTo(0, 0));
}

let fatal = null;
try {
  const t0 = Date.now();
  await page.goto(HOST_URL, { waitUntil: 'domcontentloaded' });
  await until(async () => { const f = gameFrame(); return f && (await f.evaluate(() => !!document.querySelector('.eoo-title-nav'))); }, 'the title screen in the frame');
  check(true, `boots to the title inside a cross-site iframe (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  const fr = gameFrame();
  await new Promise((r) => setTimeout(r, 1500));
  await shot('1-title-embedded');

  // the title: wheel over the menu and over the open sky; keys after a click on an empty spot of the frame
  const b = await frameBox();
  await page.mouse.click(b.x + b.width * 0.92, b.y + b.height * 0.5);
  await scrollProbe('title', [0.5, 0.5]);
  await scrollProbe('title, beside the menu', [0.92, 0.5]);

  // a new run, by the menus (as offline-dist)
  const clickText = async (text, within) => { const el = fr.locator(`${within} >> text=${text}`).first(); await el.click(); };
  await clickText('New God', '.eoo-title-nav');
  await until(() => fr.evaluate(() => !!document.querySelector('.eoo-god-card')), 'the New God screen', 60000);
  await scrollProbe('the New God screen', [0.5, 0.6], { keys: false });
  await fr.locator('.eoo-god-card[aria-label^="Artemis,"]').click();
  await clickText('Choose a people', '.eoo-menu-foot');
  await until(() => fr.evaluate(() => document.querySelectorAll('.eoo-people-card').length > 0), 'the people step', 60000);
  await fr.locator('.eoo-people-card[aria-label^="Drymioi,"]').click();
  await clickText('Found the world', '.eoo-menu-foot');
  await until(() => fr.evaluate(() => !!document.querySelector('#eoo-seed')), 'the world step', 60000);
  await clickText('Begin', '.eoo-menu-foot');
  await until(() => fr.evaluate(() => window.__game && window.__game.mode === 'play' && !document.querySelector('.eoo-screen')), 'the run to start', 300000);
  await new Promise((r) => setTimeout(r, 3000));
  check(true, 'a run starts from the menus in the frame');
  await shot('2-play-embedded');

  // in play: the keys reach the game after a click into the world (Space pauses time)
  const fb = await frameBox();
  await page.mouse.click(fb.x + fb.width * 0.5, fb.y + fb.height * 0.45);
  await new Promise((r) => setTimeout(r, 800));
  const p0 = await fr.evaluate(() => window.__game.paused);
  await page.keyboard.press('Space');
  await until(() => fr.evaluate((p) => window.__game.paused !== p, p0), 'Space to pause', 20000).catch(() => {});
  const p1 = await fr.evaluate(() => window.__game.paused);
  check(p1 !== p0, 'after a click into the game, its keys work (Space pauses time)', { before: p0, after: p1 });
  if (p1) { await page.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 500)); }
  await scrollProbe('in play, over the world', [0.5, 0.45]);
  // the guards keep what the wheel is for in the game: it still zooms the world and still scrolls a long panel
  const dist0 = await fr.evaluate(() => window.__game.engine.cameraRig.dist);
  await page.mouse.move(fb.x + fb.width * 0.5, fb.y + fb.height * 0.45);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -300); await new Promise((r) => setTimeout(r, 200)); }
  await new Promise((r) => setTimeout(r, 2500));
  const dist1 = await fr.evaluate(() => window.__game.engine.cameraRig.dist);
  check(dist1 < dist0 * 0.95, 'the mouse wheel still zooms the world in the frame', { before: Math.round(dist0), after: Math.round(dist1) });
  await page.keyboard.press('Tab'); // the power codex: a long list
  await new Promise((r) => setTimeout(r, 2500));
  const box = await fr.evaluate(() => {
    const el = [...document.querySelectorAll('#ui-root *')].find((e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 40 && r.width > 60 && r.height > 60 && r.top >= 0 && r.bottom <= innerHeight; });
    if (!el) return null;
    el.setAttribute('data-itch-probe', '1'); el.scrollTop = 0;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, cls: String(el.className) };
  });
  if (box) {
    await page.mouse.move(fb.x + box.x, fb.y + box.y);
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 200); await new Promise((r) => setTimeout(r, 200)); }
    await new Promise((r) => setTimeout(r, 600));
    const top = await fr.evaluate(() => document.querySelector('[data-itch-probe]').scrollTop);
    check(top > 20 && (await hostScroll()) === 0, `a long panel (${box.cls.split(' ')[0]}) still scrolls with the wheel, and the itch.io page does not`, { scrollTop: top });
  } else check(false, 'the power codex opened with a scrolling list to test the wheel on');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 1500));
  if (await fr.evaluate(() => !!document.querySelector('.eoo-screen'))) { await page.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 1000)); }
  await scrollProbe('in play, over the power bar', [0.5, 0.95], { keys: false });
  await scrollProbe('in play, over the side panels', [0.9, 0.55], { keys: false });
  await scrollProbe('in play, over the god panel', [0.1, 0.92], { keys: false });

  // saving and loading in a third-party frame
  const saved = await fr.evaluate(async () => {
    const g = window.__game;
    try { g.setPaused(true); const day = g.state.time.t; await g.saveToSlot(3); g.debugAdvance(60); const ok = await g.loadFromSlot(3); return { ok, back: Math.abs(g.state.time.t - day) < 0.5, backend: g.save.backend ? g.save.backend() : null }; }
    catch (e) { return { ok: false, error: String(e && e.message) }; } finally { g.setPaused(false); }
  });
  check(saved.ok && saved.back, `saving and loading work in the third-party frame (storage: ${saved.backend})`, saved);
  check(saved.backend && saved.backend !== 'memory', 'saves go to the browser\'s storage, not only to memory', saved);

  // the frame's size changes: itch.io's fullscreen button (the whole screen) and a smaller embed
  for (const [w, h, name] of [[1920, 1080, 'fullscreen'], [960, 540, 'small embed']]) {
    await page.evaluate(([w, h]) => { const f = document.getElementById('game_drop'); f.style.width = w + 'px'; f.style.height = h + 'px'; document.getElementById('wrap').style.width = w + 'px'; }, [w, h]);
    await page.setViewportSize({ width: Math.max(w + 40, size[0] + 200), height: Math.max(1000, h + 400) });
    await new Promise((r) => setTimeout(r, 2500));
    const m = await fr.evaluate(() => {
      const c = document.getElementById('game-canvas'), d = document.documentElement;
      // HUD pieces cut off by the frame's edge: visible elements (not inside a scrolling box) reaching past it
      const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflow; if (o !== 'visible') return true; } return false; };
      const spill = [...document.querySelectorAll('#ui-root *')].filter((e) => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        if (!(r.width > 0 && r.height > 0) || s.visibility === 'hidden' || Number(s.opacity) === 0 || clipped(e)) return false;
        return r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2 || r.top < -2;
      });
      return { iw: innerWidth, ih: innerHeight, cw: c.clientWidth, ch: c.clientHeight, bw: c.width, bh: c.height, sw: d.scrollWidth, sh: d.scrollHeight, spill: spill.slice(0, 6).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}`) };
    });
    check(m.cw === m.iw && m.ch === m.ih && m.bw > 0 && Math.abs(m.bw / m.bh - m.iw / m.ih) < 0.05, `${name} ${w}×${h}: the picture fills the frame and follows its size`, m);
    check(m.sw <= m.iw && m.sh <= m.ih, `${name} ${w}×${h}: nothing makes the game page itself scroll`, m);
    check(m.spill.length === 0, `${name} ${w}×${h}: no part of the interface is cut off at the frame's edge`, m.spill);
    await shot(`3-${name.replace(/\s/g, '-')}-${w}x${h}`);
  }

  // what the game asked for: only its own files, from its own folder, and all of them there
  const gameOrigin = `http://127.0.0.1:${gamePort}`;
  const outside = requests.filter((r) => !r.url.startsWith(gameOrigin) && !r.url.startsWith(HOST_URL) && !/^(data|blob|about):/.test(r.url));
  check(outside.length === 0, 'the game requests nothing from any other site', outside.map((r) => r.url));
  const missing = requests.filter((r) => r.url.startsWith(gameOrigin) && (r.status < 200 || r.status >= 400));
  check(missing.length === 0, 'every file the game asks for is in the ZIP (exact names)', missing);
  const outOfFolder = requests.filter((r) => r.url.startsWith(gameOrigin) && !new URL(r.url).pathname.startsWith(GAME_DIR));
  check(outOfFolder.length === 0, 'the game loads everything relative to its own folder', outOfFolder.map((r) => r.url));
} catch (e) {
  fatal = String(e && e.message);
  check(false, `the check could not finish: ${fatal}`);
  try { await shot('failure'); } catch { /* the page may be gone */ }
}
check(errors.length === 0, 'no page errors', errors.slice(0, 8));

await browser.close();
gameServer.close(); hostServer.close();
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ zip: zipPath, files: [...files.keys()], frame: size, results, errors, fatal }, null, 2));
console.log(`\n${results.length - failed.length} / ${results.length} checks pass · report and screenshots: ${out}`);
process.exit(failed.length ? 1 : 0);
