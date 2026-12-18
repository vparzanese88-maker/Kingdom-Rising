// offline-dist — only with --dist: the BUILT game (index.html + dist/) opened over file:// with every non-file request
// blocked, as a player would double-click it with no network. It must boot to the title without errors, start a run,
// draw the world and the HUD, save and load (localStorage / IndexedDB under file://), and never try to reach out.
import fs from 'node:fs';
import path from 'node:path';
import { statsPng } from '../lib/png.mjs';

export default {
  name: 'offline-dist',
  about: 'With --dist: file:// boot of the built game with the network blocked; title, a run, save and load.',
  distOnly: true,
  timeout: 1800000,
  async run(t) {
    const root = t.opts.dist;
    const js = path.join(root, 'dist', 'game.js');
    const st = fs.statSync(js);
    t.data('dist', { bytes: st.size, modified: st.mtime.toISOString() });
    // how stale is the build compared with the sources?
    let newest = 0, newestFile = '';
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else { const m = fs.statSync(p).mtimeMs; if (m > newest) { newest = m; newestFile = p; } } } };
    try { walk(path.join(root, 'src')); } catch { /* no sources next to the build */ }
    if (newest > st.mtimeMs) t.note(`dist/game.js (${st.mtime.toISOString()}) is older than ${path.relative(root, newestFile)}: rebuild before release`);

    await t.boot({ noautosave: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { timeout: 120000, label: 'the title over file://' });
    const png = await t.shot('title-file');
    t.check(statsPng(png).lumaStd > 10, 'the title over file:// is a real picture');
    const outside = t.requests.filter((r) => !/^(file|data|blob|about):/.test(r.url));
    t.check(outside.length === 0, 'the built game requests nothing outside file://', outside.map((r) => r.url));
    const failed = t.requests.filter((r) => r.failed && /^file:/.test(r.url));
    t.check(failed.length === 0, 'every local file it asks for is there', failed.map((r) => r.url));
    t.check(t.errors.length === 0, 'no page error while booting over file://', t.errors.map((e) => e.text.split('\n')[0]));

    await t.clickText('New God', '.eoo-title-nav');
    await t.until(() => window.__e2e.uiState().screen === 'newgod', null, { label: 'the New God screen' });
    await t.click('.eoo-god-card[aria-label^="Artemis,"]');
    await t.clickText('Choose a people', '.eoo-menu-foot');
    await t.until(() => document.querySelectorAll('.eoo-people-card').length > 0, null, { label: 'the people step' });
    await t.click('.eoo-people-card[aria-label^="Drymioi,"]');
    await t.clickText('Found the world', '.eoo-menu-foot');
    await t.until(() => !!document.querySelector('#eoo-seed'), null, { label: 'the world step' });
    await t.clickText('Begin', '.eoo-menu-foot');
    await t.until(() => window.__game.mode === 'play' && window.__e2e.uiState().screens === 0, null, { timeout: 180000, label: 'the run to start' });
    await t.frames(4);
    const play = await t.ev(() => ({ hud: window.__e2e.uiState().hudVisible, god: window.__game.state.god.id, people: window.__game.state.people.length, backend: window.__game.save.backend ? window.__game.save.backend() : null }));
    t.check(play.hud && play.god === 'artemis' && play.people > 0, 'a run starts and the HUD is up over file://', play);
    await t.shot('play-file');
    // the world is paused and its clock read before the save starts (frames keep running while the save is awaited)
    const saved = await t.ev(async () => { const g = window.__game; try { g.setPaused(true); const day = g.state.time.t; await g.saveToSlot(3); g.debugAdvance(60); const moved = g.state.time.t; const ok = await g.loadFromSlot(3); const now = g.state.time.t; return { ok, back: Math.abs(now - day) < 0.5, savedAt: +day.toFixed(2), advancedTo: +moved.toFixed(2), loadedAt: +now.toFixed(2) }; } catch (e) { return { ok: false, error: String(e && e.message) }; } finally { g.setPaused(false); } });
    t.check(saved.ok && saved.back, `saving and loading work over file:// (backend: ${play.backend})`, saved);
    const late = t.requests.filter((r) => !/^(file|data|blob|about):/.test(r.url));
    t.check(late.length === 0, 'still nothing requested outside file:// after playing', late.map((r) => r.url));
  },
};
