// sim-progress — at 16× the days advance, people are born and die, buildings get built, and nothing errors over
// 20 simulated days. Omens that open on the way are answered as a player would.
//
// Software WebGL renders a frame in 0.2–2 s, and the game advances at most 1.6 sim-seconds per frame, so 20 days
// purely through the frame loop would take the better part of an hour. The scenario therefore runs the REAL frame
// loop at 16× for a few minutes (and checks the clock really moves at that rate), then covers the rest of the 20
// days with game.debugAdvance() in half-day slices, rendering frames between slices so every renderer and the HUD
// keep reconciling with the changing world.
import { startPlay, answerOmen, storyState } from '../lib/play.mjs';

const DAYS = 20;

export default {
  name: 'sim-progress',
  about: '16× speed: days advance, population changes, buildings get built; no errors over 20 sim days.',
  timeout: 1500000,
  async run(t) {
    await startPlay(t, {});
    const page = t.page;
    const sum = () => t.ev(() => window.__e2e.summary());
    const s0 = await sum();
    t.check(s0.livingPeople > 5 && s0.buildings > 0, 'the run starts with a founding band', s0);
    const timeline = [{ day: +(s0.t / 120).toFixed(2), pop: s0.livingPeople, built: s0.built, sites: s0.sites }];
    let omens = 0;
    const handleStory = async () => {
      const st = await storyState(t);
      if (st.omen) { const a = await answerOmen(t, 1 + (omens % 2)); omens++; t.note(`omen answered on the way: ${a && a.beatId} (key ${a && a.key})`); await page.mouse.move(640, 330); return true; }
      if (st.ending) { t.note('the run ended by itself during the test'); return true; }
      return false;
    };

    // ── the real frame loop at 16× ──
    await t.until(() => !window.__game.ui.isModalOpen(), null, { timeout: 30000, label: 'no dialog at the start' }).catch(() => {});
    await t.click({ text: '16×', within: '.eoh-speeds' });
    t.equal(await t.ev(() => window.__game.speed), 16, 'the 16× button sets the speed');
    t.check(await t.ev(() => document.querySelector('.eoh-speeds .eoh-speed.on') && document.querySelector('.eoh-speeds .eoh-speed.on').textContent.trim() === '16×'), 'the 16× button shows as active');
    await page.mouse.move(640, 330);
    const budgetMs = 200000, started = Date.now();
    const a0 = await t.ev(() => ({ t: window.__game.state.time.t, f: window.__game.frameCount, now: performance.now() }));
    let running = { simSeconds: 0, frames: 0, realSeconds: 0, pausedByOmen: 0 };
    while (Date.now() - started < budgetMs) {
      await t.frames(6);
      if (await handleStory()) continue;
      const a = await t.ev(() => ({ t: window.__game.state.time.t, f: window.__game.frameCount, now: performance.now(), paused: window.__game.paused, speed: window.__game.speed }));
      running = { simSeconds: a.t - a0.t, frames: a.f - a0.f, realSeconds: (a.now - a0.now) / 1000 };
      if (running.simSeconds >= 2.5 * 120) break;
    }
    const s1 = await sum();
    timeline.push({ day: +(s1.t / 120).toFixed(2), pop: s1.livingPeople, built: s1.built, sites: s1.sites, via: 'frame loop at 16×' });
    const perFrame = running.frames ? running.simSeconds / running.frames : 0;
    t.check(running.simSeconds > 60, 'the clock advances through the real frame loop at 16×', running);
    t.check(perFrame > 0.5, `at 16× each rendered frame advances the world by well over a 1× frame's worth (${perFrame.toFixed(2)} sim-s per frame; 1× gives at most 0.1)`, running);
    t.data('frameLoop', { simSeconds: +running.simSeconds.toFixed(1), frames: running.frames, realSeconds: +running.realSeconds.toFixed(1), simSecondsPerFrame: +perFrame.toFixed(3), fps: +(running.frames / Math.max(1, running.realSeconds)).toFixed(2) });
    const hudDate = await t.ev(() => (document.querySelector('.eoh-date') || {}).textContent || '');
    t.check(/Year \d+/.test(hudDate), 'the HUD shows the date', hudDate);
    await t.shot('after-frame-loop');

    // ── the rest of the 20 days: half-day slices of pure simulation, with rendered frames between ──
    const target = s0.t + DAYS * 120;
    let guard = 0;
    while ((await t.ev(() => window.__game.state.time.t)) < target && guard++ < 80) {
      if (await handleStory()) continue;
      const r = await t.ev((until) => { const g = window.__game; const t0 = performance.now(); const left = until - g.state.time.t; g.debugAdvance(Math.max(0.25, Math.min(60, left))); return { ms: performance.now() - t0, day: g.state.time.day }; }, target);
      await t.frames(2);
      await handleStory();
      const s = await sum();
      const last = timeline[timeline.length - 1];
      if (Math.floor(s.t / 120) !== Math.floor(last.day)) timeline.push({ day: +(s.t / 120).toFixed(2), pop: s.livingPeople, built: s.built, sites: s.sites, age: s.age, stepMs: Math.round(r.ms) });
      if (!s.alive) { t.note(`the civilization died on day ${s.day} with an idle god`); break; }
    }
    const s2 = await sum();
    t.data('timeline', timeline);
    t.data('end', { day: s2.day, year: s2.year, pop: s2.livingPeople, built: s2.built, sites: s2.sites, age: s2.age, alive: s2.alive, res: s2.res, omens });
    t.check(s2.t - s0.t >= DAYS * 120 - 1, `${DAYS} simulated days have passed`, { from: s0.t, to: s2.t });
    t.check(s2.day - s0.day >= DAYS - 1 && s2.year > s0.year, 'the calendar moved on (days, seasons, years)', { day: [s0.day, s2.day], year: [s0.year, s2.year] });
    const pops = timeline.map((x) => x.pop);
    t.check(new Set(pops).size > 1, 'the population changes over time', pops);
    const life = await t.ev(() => ({ births: window.__game.state.civ.stats.births, deaths: window.__game.state.civ.stats.deaths, peak: window.__game.state.civ.stats.peakPop }));
    t.check(life.births > 0, 'children were born', life);
    t.check(s2.built > s0.built, 'buildings were built', { before: s0.built, after: s2.built });
    t.check(s2.alive, 'an unattended tribe survives its first 20 days', { pop: s2.livingPeople });
    const st = await t.ev(() => ({ bad: window.__e2e.nonFinite(), text: window.__e2e.badText(), over: window.__e2e.overflow(), drawn: window.__game.structures.stats ? window.__game.structures.stats() : null }));
    t.check(st.bad.length === 0, 'no non-finite numbers after 20 days', st.bad);
    t.check(st.text.length === 0, 'the HUD shows no undefined / NaN / [object Object] after 20 days', st.text);
    t.check(st.over.length === 0, 'the HUD still fits the viewport after 20 days', st.over);
    t.data('structures', st.drawn);
    await t.ev(() => { const c = window.__e2e.civCenter(); window.__game.engine.cameraRig.flyTo({ x: c.x, z: c.z, dist: 260, pitch: 0.7 }, 0); });
    await t.frames(4);
    await t.shot('day-20');
  },
};
