// soak — the game is played for N real minutes (default 10, --soak-minutes) at 8× with a stream of random but valid
// player actions drawn from a fixed-seed generator: casting powers through the controller with real clicks,
// descending and ascending, opening panels, selecting things, panning, changing speed, answering omens. No page error
// may occur, the numbers must stay finite, and memory (performance.memory where Chromium offers it, plus DOM nodes
// and GPU geometries / textures) must level off instead of growing without bound.
import { startPlay, answerOmen, storyState } from '../lib/play.mjs';
import { POWER_PLAN } from '../lib/powerPlan.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const NEVER = new Set(['world_end', 'deluge']); // they end the world on purpose; the soak keeps one world alive

export default {
  name: 'soak',
  about: 'N real minutes (default 10) at 8× with random valid player actions: no errors, finite numbers, memory levels off.',
  exclusive: true,
  timeout: 3000000,
  async run(t) {
    const minutes = t.opts.soakMinutes || 10;
    await startPlay(t, { time: undefined });
    const page = t.page;
    const rnd = rng(20261216);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    await t.ev(() => { const g = window.__game; g.sim.debug.setLevel(14); g.setSpeed(8); window.__casts = 0; g.events.on('power:cast', () => { window.__casts++; }); });
    const powers = (await t.ev(() => Object.keys(window.__game.state.god.unlocked).filter((k) => window.__game.state.god.unlocked[k] && window.__game.sim.canCast(k).ok))).filter((p) => !NEVER.has(p) && POWER_PLAN[p]);
    t.note(`${powers.length} powers in the random pool at level 14`);
    const samples = [];
    const sample = async (label) => {
      const s = await t.ev(() => {
        const g = window.__game, st = g.state;
        return { heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, dom: document.getElementsByTagName('*').length, geometries: g.engine.stats.geometries, textures: g.engine.stats.textures, programs: g.engine.stats.programs,
          day: st.time.day, year: st.time.year, pop: st.people.filter((p) => p.alive && p.civId === 0).length, people: st.people.length, buildings: st.buildings.length, creatures: st.creatures.length, hazards: st.hazards.length, log: st.log ? st.log.length : null, alive: st.civ.alive, fps: +g.fps.toFixed(2) };
      });
      samples.push({ at: label, ...s });
      return s;
    };
    await sample('0:00');
    const start = Date.now(), end = start + minutes * 60000;
    let actions = 0, nextSample = start + 60000, endings = 0;
    const counts = {};
    while (Date.now() < end) {
      const st = await storyState(t);
      if (st.omen) { await answerOmen(t, 1 + Math.floor(rnd() * 3)); counts.omen = (counts.omen || 0) + 1; await page.mouse.move(640, 330); continue; }
      if (st.ending) {
        endings++;
        t.note(`the run ended during the soak (${await t.ev(() => window.__game.state.story.ending)}); a new people was chosen`);
        await t.click({ text: 'Shepherd a new people', within: '.eos-card-actions' }).catch(() => {});
        await t.click('.eos-people').catch(() => {});
        await t.untilSoft(() => window.__game.mode === 'play' && !window.__game.state.story.ending, null, { timeout: 60000 });
        await t.ev(() => window.__game.setSpeed(8));
        continue;
      }
      const r = rnd();
      try {
        if (r < 0.45) { // cast a power the way a player does
          const id = pick(powers), plan = POWER_PLAN[id];
          const target = await t.ev((k) => window.__e2e.target(k === 'global' ? 'city' : k), plan.at);
          if (!target) continue;
          await t.lookAt(target.x, target.z, { dist: 200 + rnd() * 300, pitch: 0.6 + rnd() * 0.4 });
          await t.ev((p) => window.__game.controller.selectPower(p), id);
          if (plan.at !== 'global') {
            await t.aim(target.x, target.z, target.y);
            await page.mouse.down();
            await t.frames(1 + Math.floor(rnd() * 3));
            await page.mouse.up();
          }
          await t.frames(1);
          await t.ev(() => { const g = window.__game; g.controller.selectPower(null); if (g.state.god.form) g.controller.ascend(); });
          counts.cast = (counts.cast || 0) + 1;
        } else if (r < 0.55) { // a walk as an animal
          await page.mouse.move(640, 330);
          await t.key('KeyF');
          if (await t.untilSoft(() => !!window.__game.state.god.form, null, { timeout: 8000 })) {
            await t.holdKey(pick(['KeyW', 'KeyA', 'KeyD']), 4 + Math.floor(rnd() * 6));
            await t.key('KeyE');
            await t.frames(2);
            await t.key('KeyF');
            await t.untilSoft(() => !window.__game.state.god.form, null, { timeout: 8000 });
          }
          counts.form = (counts.form || 0) + 1;
        } else if (r < 0.67) { // a panel
          const k = pick(['KeyG', 'KeyC', 'Tab', 'KeyJ', 'KeyM', 'KeyP']);
          await page.mouse.move(640, 330);
          await t.key(k); await t.frames(2); await t.key(k === 'KeyM' || k === 'KeyP' ? k : 'Escape'); await t.frames(1);
          counts.panel = (counts.panel || 0) + 1;
        } else if (r < 0.79) { // select something in the city with a click
          const p = await t.ev((k) => window.__e2e.target(k), rnd() < 0.5 ? 'person' : 'city');
          if (p) { await t.clickWorld(p.x, p.z, { dist: 90, pitch: 0.9, tol: 20 }); await t.frames(2); await t.key('Escape'); }
          counts.select = (counts.select || 0) + 1;
        } else if (r < 0.9) { // pan and turn with keys
          await page.mouse.move(640, 330);
          await t.holdKey(pick(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']), 3 + Math.floor(rnd() * 5));
          counts.camera = (counts.camera || 0) + 1;
        } else { // speed changes, coming back to 8×
          await t.ev((s) => window.__game.setSpeed(s), pick([1, 4, 16]));
          await t.frames(3);
          await t.ev(() => window.__game.setSpeed(8));
          counts.speed = (counts.speed || 0) + 1;
        }
        actions++;
      } catch (e) {
        t.note(`soak action failed (${String(e.message).split('\n')[0].slice(0, 160)})`);
        await page.mouse.up().catch(() => {});
        await t.ev(() => { const g = window.__game; try { g.controller.selectPower(null); g.ui.closePanels(); } catch (err) { /* ignore */ } }).catch(() => {});
      }
      if (Date.now() >= nextSample) { nextSample += 60000; await sample(`${Math.round((Date.now() - start) / 60000)}:00`); }
    }
    const last = await sample('end');
    t.data('samples', samples);
    t.data('actions', { total: actions, ...counts, casts: await t.ev(() => window.__casts), endings });
    const nf = await t.ev(() => window.__e2e.nonFinite());
    t.check(nf.length === 0, 'no non-finite numbers after the soak', nf);
    const bad = await t.ev(() => window.__e2e.badText());
    t.check(bad.length === 0, 'no undefined / NaN / [object Object] in the interface after the soak', bad);
    t.check(actions > minutes * 4, `the soak performed a steady stream of actions (${actions} in ${minutes} min)`, counts);
    // memory: compare the end against the level after the first two minutes of warm-up
    const base = samples.find((s) => s.at === '2:00') || samples[Math.min(1, samples.length - 1)];
    if (last.heapMB !== null && base.heapMB !== null) {
      const limit = Math.max(base.heapMB * 1.6, base.heapMB + 150);
      t.check(last.heapMB <= limit, `JS heap levels off (${base.heapMB} MB after warm-up → ${last.heapMB} MB at the end; limit ${limit.toFixed(0)} MB)`, samples.map((s) => s.heapMB));
    } else t.note('performance.memory is not available: the JS heap was not measured');
    t.check(last.dom <= Math.max(base.dom * 1.5, base.dom + 1500), `DOM nodes level off (${base.dom} → ${last.dom})`, samples.map((s) => s.dom));
    t.check(last.geometries <= Math.max(base.geometries * 1.8, base.geometries + 400), `GPU geometries level off (${base.geometries} → ${last.geometries})`, samples.map((s) => s.geometries));
    t.check(last.textures <= Math.max(base.textures * 1.8, base.textures + 60), `GPU textures level off (${base.textures} → ${last.textures})`, samples.map((s) => s.textures));
    await t.shot('soak-end');
  },
};
