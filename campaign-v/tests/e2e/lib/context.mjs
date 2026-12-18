// The per-scenario test context handed to every scenario's run(t).
//
//   await t.boot({autostart: 1, god: 'zeus', seed: 7})   open the game with URL parameters and wait until it runs
//   await t.reload()                                     reload the same URL (storage is kept), wait until it runs
//   t.page                                               the Playwright page
//   await t.ev(fn, arg)                                  page.evaluate
//   await t.until(fn, arg, {timeout, label})             wait for an in-page predicate (polled; survives slow frames)
//   await t.frames(n)                                    wait until the game has rendered n more frames
//   await t.shot('name')                                 screenshot → <out>/<scenario>/name.png (returns the PNG buffer)
//   t.check(cond, message, detail?)                      soft assertion: recorded, the scenario carries on
//   t.assert(cond, message, detail?)                     hard assertion: recorded, throws when false
//   t.equal(actual, expected, message)                   soft deep-equality assertion
//   t.note(text) · t.data(key, value)                    free text / machine-readable numbers for the report
//   t.skip(reason)                                       end the scenario as skipped
//   t.errors                                             console errors and page exceptions seen so far
//   t.errorMark() · t.errorsSince(mark)                  bracket a step and read only its errors
//   t.requests                                           every request the page made [{url, type, failed}]
//   t.aim(x, z) · t.clickWorld(x, z, opts)               move the mouse onto / click a world position
//   t.key(k) · t.holdKey(k, frames)                      keyboard
import fs from 'node:fs';
import path from 'node:path';

export class SkipSignal extends Error { constructor(reason) { super(reason); this.name = 'SkipSignal'; } }
export class AssertionFailure extends Error { constructor(message) { super(message); this.name = 'AssertionFailure'; } }

// Console noise that is not a defect of the game: Chromium's software-GL driver chatter.
const IGNORED_CONSOLE = [/GPU stall due to ReadPixels/i, /GL Driver Message/i, /Automatic fallback to software WebGL/i];

const short = (v, n = 600) => { let s; try { s = typeof v === 'string' ? v : JSON.stringify(v); } catch { s = String(v); } return s && s.length > n ? s.slice(0, n) + '…' : s; };

export function createContext({ scenario, page, baseUrl, outDir, opts, log }) {
  const dir = path.join(outDir, scenario.name);
  fs.mkdirSync(dir, { recursive: true });
  const rec = { assertions: 0, failures: [], errors: [], warnings: [], screenshots: [], notes: [], data: {}, requests: [] };
  let lastUrl = null;
  const scale = Math.max(0.1, Number(opts.timeoutScale) || 1);

  page.on('console', (m) => {
    const type = m.type(), text = m.text();
    if (IGNORED_CONSOLE.some((re) => re.test(text))) return;
    if (type === 'error') { rec.errors.push({ kind: 'console.error', text: short(text, 1500), at: Date.now() }); log(`  [${scenario.name}] console.error: ${short(text, 300)}`); }
    else if (type === 'warning') rec.warnings.push(short(text, 400));
  });
  page.on('pageerror', (e) => {
    const text = String(e && e.stack ? e.stack : e);
    rec.errors.push({ kind: 'exception', text: short(text, 2000), at: Date.now() });
    log(`  [${scenario.name}] page exception: ${short(text, 300)}`);
  });
  page.on('request', (r) => rec.requests.push({ url: r.url(), type: r.resourceType(), failed: false }));
  page.on('requestfailed', (r) => { const q = rec.requests.find((x) => x.url === r.url() && !x.failed); if (q) q.failed = (r.failure() && r.failure().errorText) || true; });

  const t = {
    name: scenario.name,
    page, opts, dir, rec,
    /** quality tier this scenario should use unless it has a reason of its own */
    quality: opts.quality || scenario.quality || 'low',
    get errors() { return rec.errors; },
    get requests() { return rec.requests; },
    errorMark() { return rec.errors.length; },
    errorsSince(mark) { return rec.errors.slice(mark); },

    url(params = {}) {
      const p = { quality: t.quality, mute: 1, ...params };
      const q = Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
      return baseUrl + (q ? '?' + q : '');
    },
    /** Navigate to the game with the given URL parameters and wait until it is running. */
    async boot(params = {}, o = {}) {
      lastUrl = t.url(params);
      await page.goto(lastUrl, { waitUntil: 'load', timeout: o.timeout || 240000 });
      await t.ready(o);
    },
    async reload(o = {}) {
      await page.goto(lastUrl, { waitUntil: 'load', timeout: o.timeout || 240000 });
      await t.ready(o);
    },
    async ready(o = {}) {
      try {
        await page.waitForFunction(() => window.__game && window.__game.ready && window.__game.frameCount > 2, null, { timeout: o.timeout || 300000, polling: 200 });
      } catch (e) {
        const bootError = await page.evaluate(() => { const el = document.getElementById('boot-error'); return el && el.textContent ? el.textContent.slice(0, 1200) : ''; }).catch(() => '');
        throw new Error('the game did not become ready' + (bootError ? ': ' + bootError : ` (${e.message.split('\n')[0]})`));
      }
    },

    ev(fn, arg) { return page.evaluate(fn, arg); },
    /**
     * Wait for an in-page predicate; throws on timeout. A hard wait is never shorter than 45 s: on a crowded machine
     * with software WebGL one frame can take many seconds and the page answers polls only between frames.
     * Every timeout is multiplied by --timeout-scale.
     */
    async until(fn, arg, o = {}) {
      const ms = Math.max(o.timeout || 60000, 45000) * scale;
      try { return await page.waitForFunction(fn, arg, { timeout: ms, polling: o.polling || 100 }); }
      catch (e) { throw new Error(`timed out waiting for: ${o.label || 'condition'} (${Math.round(ms / 1000)} s)`); }
    },
    /**
     * Like until(), but returns false instead of throwing. A wait of 10 s or more is for something that is expected to
     * happen, and is stretched to at least 45 s for the same reason as until(); shorter waits ("is there a confirmation
     * dialog?") are taken as given. Times --timeout-scale.
     */
    async untilSoft(fn, arg, o = {}) {
      const want = o.timeout || 30000, ms = (want >= 10000 ? Math.max(want, 45000) : want) * scale;
      try { await page.waitForFunction(fn, arg, { timeout: ms, polling: o.polling || 100 }); return true; } catch { return false; }
    },
    async frames(n = 1, timeout = 180000) {
      const target = (await page.evaluate(() => window.__game.frameCount)) + n;
      await page.waitForFunction((f) => window.__game.frameCount >= f, target, { timeout, polling: 50 }).catch(() => { throw new Error(`the game did not render ${n} more frames within ${Math.round(timeout / 1000)} s`); });
    },
    sleep(ms) { return page.waitForTimeout(ms); },

    async shot(name, o = {}) {
      const file = path.join(dir, name.replace(/[^a-z0-9_.-]+/gi, '-') + '.png');
      // (animations: 'allow' and caret: 'initial' keep Playwright from touching the page; the fonts wait is bounded)
      const buf = await page.screenshot({ path: file, timeout: o.timeout || 120000, animations: 'allow', caret: 'initial', ...(o.clip ? { clip: o.clip } : {}) });
      rec.screenshots.push(file);
      return buf;
    },

    check(cond, message, detail) {
      rec.assertions++;
      if (!cond) {
        const text = message + (detail !== undefined ? ' — ' + short(detail) : '');
        rec.failures.push(text);
        log(`  [${scenario.name}] FAILED: ${short(text, 400)}`);
      }
      return !!cond;
    },
    assert(cond, message, detail) {
      if (!t.check(cond, message, detail)) throw new AssertionFailure(message);
    },
    equal(actual, expected, message) {
      const a = JSON.stringify(actual), b = JSON.stringify(expected);
      return t.check(a === b, message, a === b ? undefined : `expected ${short(b, 240)}, got ${short(a, 240)}`);
    },
    /** Assert that no console error / exception arrived since `mark`. */
    noErrorsSince(mark, label) {
      const errs = rec.errors.slice(mark);
      return t.check(errs.length === 0, `no page errors ${label || ''}`.trim(), errs.map((e) => e.text.split('\n')[0]).slice(0, 4).join(' | '));
    },
    note(text) { rec.notes.push(String(text)); },
    data(key, value) { rec.data[key] = value; },
    skip(reason) { throw new SkipSignal(reason); },

    // ── input helpers ───────────────────────────────────────────────────────────────────────────────
    async key(k) { await page.keyboard.press(k); },
    /** Hold a key down for n rendered frames (movement, channelling). */
    async holdKey(k, frames = 3) { await page.keyboard.down(k); try { await t.frames(frames); } finally { await page.keyboard.up(k); } },
    /**
     * Click a DOM element with the real mouse. `target` is a CSS selector, or {text, within?, tag?} to find the first
     * visible element (default tag: button) whose text contains `text`. The element must be visible, inside the
     * viewport and not covered by something else — exactly what a player needs in order to click it.
     * (Coordinates are resolved in the page and the mouse is driven directly, so this does not depend on the
     * animation-frame pacing of a slow software renderer.)
     */
    async click(target, o = {}) {
      const spec = typeof target === 'string' ? { sel: target } : { sel: target.tag || 'button', text: target.text, within: target.within };
      const label = spec.text ? `"${spec.text}"${spec.within ? ' in ' + spec.within : ''}` : spec.sel;
      const find = (q) => {
        const scope = q.within ? document.querySelector(q.within) : document;
        if (!scope) return { state: 'missing' };
        const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
        const all = [...scope.querySelectorAll(q.sel)].filter((el) => !q.text || (el.textContent || '').replace(/\s+/g, ' ').includes(q.text));
        const el = all.find(vis);
        if (!el) return { state: all.length ? 'hidden' : 'missing' };
        if (el.disabled) return { state: 'disabled' };
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return { state: 'offscreen', rect: [r.left, r.top, r.right, r.bottom] };
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) return { state: 'covered', by: hit ? hit.tagName.toLowerCase() + (typeof hit.className === 'string' && hit.className ? '.' + hit.className.trim().split(/\s+/).join('.') : '') : 'nothing', x, y };
        return { state: 'ok', x, y };
      };
      const deadline = Date.now() + Math.max(o.timeout || 30000, 45000) * scale;
      let last = { state: 'missing' }, prev = null;
      for (;;) {
        last = await page.evaluate(find, spec);
        // a panel that is still sliding in moves its buttons between finding one and pressing it: press only once the
        // element has stood still for two looks in a row
        if (last.state === 'ok' && prev && Math.abs(prev.x - last.x) < 0.5 && Math.abs(prev.y - last.y) < 0.5) break;
        prev = last.state === 'ok' ? last : null;
        if (Date.now() > deadline) throw new Error(`cannot click ${label}: element is ${last.state === 'ok' ? 'still moving' : last.state}${last.by ? ' by ' + last.by : ''}`);
        await page.waitForTimeout(150);
      }
      await page.mouse.move(last.x, last.y);
      await page.mouse.down({ button: o.button || 'left' });
      await page.mouse.up({ button: o.button || 'left' });
      return last;
    },
    /** Click the first visible button whose text contains `text` (optionally within a container selector). */
    clickText(text, within, o) { return t.click({ text, within }, o); },
    /** Is there a visible element for this selector? */
    visible(selector) { return page.evaluate((sel) => [...document.querySelectorAll(sel)].some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'), selector); },

    /** Screen position of a world point {x, y, visible}; y defaults to the ground there. */
    screenOf(x, z, y) {
      return page.evaluate(([wx, wz, wy]) => {
        const g = window.__game;
        const gy = wy === null || wy === undefined ? window.__e2e.groundY(wx, wz) : wy;
        const s = g.engine.worldToScreen(wx, gy, wz);
        return { x: s.x, y: s.y, visible: !!s.visible, w: window.innerWidth, h: window.innerHeight };
      }, [x, z, y ?? null]);
    },
    /**
     * Point the divine camera at a world position (instant cut) and put the mouse on that spot.
     * Returns the screen position used. The spot is the centre of the view, which the HUD leaves free.
     */
    async lookAt(x, z, o = {}) {
      await page.evaluate(([wx, wz, dist, pitch, yaw]) => {
        const rig = window.__game.engine.cameraRig;
        const to = { x: wx, z: wz, dist, pitch };
        if (yaw !== null) to.yaw = yaw;
        rig.flyTo(to, 0);
      }, [x, z, o.dist ?? 260, o.pitch ?? 0.9, o.yaw ?? null]);
      await t.frames(2);
      return t.aim(x, z);
    },
    /** Move the mouse onto a world position (the camera must already see it). */
    async aim(x, z, y) {
      const s = await t.screenOf(x, z, y);
      const px = Math.min(s.w - 2, Math.max(2, Math.round(s.x))), py = Math.min(s.h - 2, Math.max(2, Math.round(s.y)));
      await page.mouse.move(px, py);
      return { x: px, y: py, visible: s.visible };
    },
    /** Wait until the controller's ground hit under the cursor is within `tol` metres of (x, z). */
    async hoverNear(x, z, tol = 30) {
      return t.untilSoft(([wx, wz, d]) => { const h = window.__game.controller.hover; return !!h && Math.hypot(h.x - wx, h.z - wz) <= d; }, [x, z, tol], { timeout: 20000 });
    },
    /** Left-click a world position the way a player does: look, aim, wait for the hover, press. */
    async clickWorld(x, z, o = {}) {
      const s = o.keepCamera ? await t.aim(x, z) : await t.lookAt(x, z, o);
      const hovered = await t.hoverNear(x, z, o.tol ?? 30);
      await page.mouse.down({ button: o.button || 'left' });
      if (o.holdFrames) await t.frames(o.holdFrames);
      await page.mouse.up({ button: o.button || 'left' });
      await t.frames(2);
      return { ...s, hovered };
    },
  };
  return t;
}
