// save-load — the world is saved to Slot 1 and Slot 2 through the pause menu's Save screen (real clicks) and to the
// quick slot with F5; the world is then changed; each save is loaded back (Load screen clicks, and F9 for the quick
// save) and must reproduce exactly the world that was written. Finally the page is reloaded and "Continue" on the
// title screen brings back the most recent save.
import { startPlay } from '../lib/play.mjs';

// The fields that must survive a save and load unchanged (summary() of the e2e helpers, plus a few deeper probes).
const probe = () => {
  const g = window.__game, st = g.state, s = window.__e2e.summary();
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    t: r2(s.t), day: s.day, year: s.year, seed: s.seed, god: s.god, level: s.level, xp: s.xp, people: s.people, civName: s.civName, age: s.age, alive: s.alive,
    pop: s.pop, living: s.livingPeople, buildings: s.buildings, built: s.built, creatures: s.creatures, fauna: s.fauna, weather: s.weather, seaLevel: r2(s.seaLevel),
    res: Object.fromEntries(Object.entries(s.res).map(([k, v]) => [k, Math.round(v)])), hotbar: st.god.hotbar.join(','),
    firstPerson: st.people[0] ? [st.people[0].id, r2(st.people[0].x), r2(st.people[0].z), st.people[0].role] : null,
    heightSum: Math.round(Array.prototype.reduce.call(st.world.height, (a, b) => a + b, 0)),
  };
};

export default {
  name: 'save-load',
  about: 'Save to slots 1, 2 and quick; change the world; load each back and compare; reload the page and Continue.',
  timeout: 1500000,
  async run(t) {
    await startPlay(t, { nostory: 1 });
    const page = t.page;
    await t.ev((src) => {
      const g = window.__game;
      window.__probe = new Function('return (' + src + ')()');
      window.__written = [];
      window.__loaded = [];
      // the probe a save must reproduce is taken when the save is asked for (that is when the world is serialised);
      // a second probe when the write lands shows whether the world moved in between; the heights are kept too, so a
      // terrain mismatch after loading can say which cells differ
      window.__asked = {};
      window.__heights = {};
      const save = g.saveToSlot.bind(g);
      g.saveToSlot = (slot, name) => { window.__asked[slot] = { probe: window.__probe(), paused: g.paused }; window.__heights[slot] = g.state.world.height.slice(); return save(slot, name); };
      g.events.on('save:written', (e) => window.__written.push({ slot: e.slot, probe: (window.__asked[e.slot] || {}).probe || window.__probe(), atWrite: window.__probe(), pausedAtAsk: (window.__asked[e.slot] || {}).paused }));
      window.__heightDiff = (slot) => {
        const a = window.__heights[slot], b = window.__loadedHeights, grid = b ? Math.round(Math.sqrt(b.length)) : 0;
        if (!a || !b) return null;
        let n = 0, max = 0; const cells = [];
        for (let i = 0; i < b.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) { n++; if (d > max) max = d; if (cells.length < 6) cells.push({ ix: i % grid, iz: Math.floor(i / grid), saved: +a[i].toFixed(3), loaded: +b[i].toFixed(3) }); } }
        return { cellsDiffer: n, maxDiff: +max.toFixed(4), cells };
      };
      // the instant a load completes, before any frame runs
      g.events.on('game:mode', (e) => { if (e.mode === 'play' && e.reason === 'load') { window.__loaded.push(window.__probe()); window.__loadedHeights = g.state.world.height.slice(); } });
      g.debugAdvance(30);
    }, probe.toString());

    // the probe taken when this slot's save was asked for; a world that moved before the write landed is noted
    async function written(slot) {
      const w = await t.ev((s) => window.__written.filter((x) => x.slot === s).pop(), slot);
      const moved = Object.keys(w.probe).filter((k) => JSON.stringify(w.probe[k]) !== JSON.stringify(w.atWrite[k]));
      if (moved.length) t.note(`Slot ${slot}: between asking for the save and the write landing (paused: ${w.pausedAtAsk}) the world changed in ${moved.map((k) => `${k} ${JSON.stringify(w.probe[k])} → ${JSON.stringify(w.atWrite[k])}`).join(', ')}`);
      return w.probe;
    }
    async function saveViaMenu(slot) {
      await page.mouse.move(640, 330);
      await t.ev(() => window.__game.ui.closePanels());
      await t.click('.eoh-menu');
      await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'the pause menu' });
      await t.click({ text: 'Save', within: '.eoo-pause' });
      await t.until((s) => !!document.querySelector(`.eoo-slot-card[data-slot="${s}"]`), String(slot), { timeout: 20000, label: 'the Save screen' });
      const n = await t.ev(() => window.__written.length);
      // the probe the save will hold is taken when the write lands; time is paused under the menu
      await t.click(`button[aria-label="Save to Slot ${slot}"]`);
      // either the write lands or an overwrite question comes up
      await t.untilSoft(([k, s]) => window.__written.slice(k).some((w) => w.slot === s) || !!document.querySelector('.eoo-layer-modal [role="dialog"], .eoo-layer-modal [role="alertdialog"]'), [n, slot], { timeout: 30000 });
      if (await t.ev(() => !!document.querySelector('.eoo-layer-modal [role="dialog"], .eoo-layer-modal [role="alertdialog"]'))) await t.click({ text: 'Overwrite', within: '.eoo-layer-modal' }).catch(() => {});
      const ok = await t.untilSoft(([k, s]) => window.__written.slice(k).some((w) => w.slot === s), [n, slot], { timeout: 30000 });
      t.check(ok, `"Save here" writes Slot ${slot}`);
      const card = await t.ev((s) => { const c = document.querySelector(`.eoo-slot-card[data-slot="${s}"]`); return c ? c.innerText.replace(/\s+/g, ' ').slice(0, 200) : ''; }, String(slot));
      t.check(/Level \d+/.test(card) && /Year/.test(card), `the Slot ${slot} card now describes the saved world`, card);
      if (slot === 1) await t.shot('save-screen');
      await t.key('Escape');
      await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'back to the pause menu' });
      await t.click({ text: 'Resume', within: '.eoo-pause' });
      await t.until(() => window.__e2e.uiState().screen === null, null, { timeout: 20000, label: 'resume' });
      return written(slot);
    }
    async function loadViaMenu(slot) {
      await page.mouse.move(640, 330);
      await t.click('.eoh-menu');
      await t.until(() => window.__e2e.uiState().screen === 'pause', null, { timeout: 20000, label: 'the pause menu' });
      await t.click({ text: 'Load', within: '.eoo-pause' });
      await t.until(() => !!document.querySelector('.eoo-slot-card'), null, { timeout: 20000, label: 'the Load screen' });
      const n = await t.ev(() => window.__loaded.length);
      await t.click(`button[aria-label="Load Slot ${slot}"]`);
      await t.untilSoft((k) => window.__loaded.length > k || !!document.querySelector('.eoo-layer-modal [role="dialog"], .eoo-layer-modal [role="alertdialog"]'), n, { timeout: 30000 });
      if (await t.ev(() => !!document.querySelector('.eoo-layer-modal [role="dialog"], .eoo-layer-modal [role="alertdialog"]'))) {
        const labels = await t.ev(() => [...document.querySelectorAll('.eoo-layer-modal button')].map((b) => b.textContent.trim()));
        const yes = labels.find((l) => /load|leave|abandon|yes|continue/i.test(l));
        t.note(`loading asked for confirmation: ${labels.join(' / ')}`);
        if (yes) await t.click({ text: yes, within: '.eoo-layer-modal' });
      }
      const ok = await t.untilSoft((k) => window.__loaded.length > k, n, { timeout: 60000 });
      t.check(ok, `"Load" brings back Slot ${slot}`);
      await t.until(() => window.__game.mode === 'play' && window.__e2e.uiState().screen === null, null, { timeout: 30000, label: 'play after loading' }).catch(() => {});
      return ok ? t.ev(() => window.__loaded[window.__loaded.length - 1]) : null;
    }

    // ── three saves of three different moments ──
    const A = await saveViaMenu(1);
    await t.ev(() => { const g = window.__game; g.sim.castPower('raise', window.__e2e.target('land'), { phase: 'start', dt: 0.5 }); g.sim.castPower('raise', window.__e2e.target('land'), { phase: 'end', dt: 0 }); g.debugAdvance(150); });
    const B = await saveViaMenu(2);
    // time is held still so the probe taken when the write lands describes exactly the snapshot written
    await t.ev(() => { window.__game.debugAdvance(90); window.__game.setPaused(true); });
    await page.mouse.move(640, 330);
    const nq = await t.ev(() => window.__written.length);
    await t.key('F5');
    t.check(await t.untilSoft((k) => window.__written.slice(k).some((w) => w.slot === 'quick'), nq, { timeout: 30000 }), 'F5 writes the quick save');
    await t.ev(() => window.__game.setPaused(false));
    const Q = await written('quick');
    t.check(A.t < B.t && B.t < Q.t, 'the three saves hold three different moments', [A.t, B.t, Q.t]);

    // ── change the world a lot ──
    const changed = await t.ev(() => {
      const g = window.__game;
      g.sim.castPower('firestorm', window.__e2e.target('city'), {});
      const folk = g.state.people.filter((p) => p.alive && p.civId === 0);
      for (const p of folk.slice(0, Math.floor(folk.length / 2))) g.sim.api.killPerson(p, 'lightning', { byGod: true });
      g.sim.debug.setLevel(12);
      g.debugAdvance(200);
      return window.__probe();
    });
    t.check(changed.living !== Q.living && changed.level !== Q.level, 'the world has changed since the saves', { saved: [Q.living, Q.level], now: [changed.living, changed.level] });

    // ── load each back ──
    const cmp = async (got, want, label, slot) => {
      if (!got) return t.check(false, `${label}: loaded`);
      const diffs = Object.keys(want).filter((k) => JSON.stringify(got[k]) !== JSON.stringify(want[k])).map((k) => `${k}: saved ${JSON.stringify(want[k]).slice(0, 80)} / loaded ${JSON.stringify(got[k]).slice(0, 80)}`);
      if (got.heightSum !== want.heightSum && slot !== undefined) diffs.push('terrain cells that differ: ' + JSON.stringify(await t.ev((s) => window.__heightDiff(s), slot)));
      return t.check(diffs.length === 0, `${label}: the loaded world matches the saved one`, diffs.slice(0, 9));
    };
    await cmp(await loadViaMenu(1), A, 'Slot 1', 1);
    await t.shot('loaded-slot-1');
    await cmp(await loadViaMenu(2), B, 'Slot 2', 2);
    const nl = await t.ev(() => window.__loaded.length);
    await page.mouse.move(640, 330);
    await t.key('F9');
    const quick = await t.untilSoft((k) => window.__loaded.length > k, nl, { timeout: 60000 });
    t.check(quick, 'F9 loads the quick save');
    await cmp(quick ? await t.ev(() => window.__loaded[window.__loaded.length - 1]) : null, Q, 'Quick save', 'quick');
    // the world runs on after a load
    const t0 = await t.ev(() => window.__game.state.time.t);
    await t.frames(5);
    t.check((await t.ev(() => window.__game.state.time.t)) > t0, 'time runs after loading');

    // ── reload the page; Continue on the title ──
    const saves = await t.ev(async () => (await window.__game.save.list()).map((m) => ({ slot: m.slot, savedAt: m.savedAt })));
    const latest = saves.slice().sort((a, b) => b.savedAt - a.savedAt)[0];
    t.data('saves', saves);
    const want = latest.slot === 1 ? A : latest.slot === 2 ? B : Q;
    await t.boot({ noautosave: 1, nostory: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { timeout: 60000, label: 'the title after reload' });
    // the title lists the saves asynchronously (IndexedDB / localStorage): Continue may arrive a moment after the menu
    const c0 = Date.now();
    await t.untilSoft(() => [...document.querySelectorAll('.eoo-title-nav button')].some((b) => /^\s*Continue/i.test(b.textContent)), null, { timeout: 30000 });
    const titleButtons = await t.ev(() => [...document.querySelectorAll('.eoo-title-nav button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
    t.check(titleButtons.some((b) => /^Continue/.test(b)), 'after a reload the title offers Continue', titleButtons);
    t.data('continueAppearedAfterMs', Date.now() - c0);
    await t.shot('title-continue');
    await t.ev((src) => { window.__probe = new Function('return (' + src + ')()'); window.__loaded = []; window.__game.events.on('game:mode', (e) => { if (e.mode === 'play' && e.reason === 'load') window.__loaded.push(window.__probe()); }); }, probe.toString());
    await t.clickText('Continue', '.eoo-title-nav');
    const cont = await t.untilSoft(() => window.__loaded.length > 0, null, { timeout: 120000 });
    t.check(cont, 'Continue loads a save');
    await cmp(cont ? await t.ev(() => window.__loaded[0]) : null, want, `Continue (latest save: ${latest.slot})`);
    await t.until(() => window.__game.mode === 'play', null, { timeout: 30000, label: 'play after Continue' }).catch(() => {});
    await t.frames(3);
    const hud = await t.ev(() => ({ visible: window.__e2e.uiState().hudVisible, bad: window.__e2e.badText() }));
    t.check(hud.visible && hud.bad.length === 0, 'the HUD is up and clean after Continue', hud);
    await t.shot('continued');
  },
};
