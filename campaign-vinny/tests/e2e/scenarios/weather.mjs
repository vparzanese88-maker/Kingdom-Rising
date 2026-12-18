// weather — Gentle Rain, Tempest, Breath of Boreas and Clear Skies are cast from the hotbar by key; each changes
// the weather state at once and, after the sky has had time to turn, the picture (compared by pixel difference
// against the noise between two shots of unchanged weather).
import { startPlay } from '../lib/play.mjs';
import { diffPng, statsPng } from '../lib/png.mjs';

const STEPS = [
  { id: 'rain', key: 'Digit1', word: /rain/i, settle: 40, expect: (w) => w.rain > 0.25 && w.cloud > 0.6, what: 'rain is falling under heavy cloud' },
  { id: 'storm', key: 'Digit2', word: /storm|tempest/i, settle: 40, expect: (w) => w.rain > 0.6 && w.lightning > 0.5 && w.wind > 12, what: 'a gale, a downpour and lightning' },
  { id: 'snow', key: 'Digit3', word: /snow/i, settle: 150, expect: (w) => w.snow > 0.3 && w.temp <= 0.5 && w.snowCover > 0.3, what: 'snow is falling and lying on frozen ground' },
  { id: 'clear', key: 'Digit4', word: /clear|fair|fine|sun/i, settle: 60, expect: (w) => w.rain < 0.05 && w.snow < 0.05 && w.cloud < 0.3, what: 'the sky has emptied' },
];

export default {
  name: 'weather',
  about: 'Rain, storm, snow and clear change the weather state and the picture (pixel difference).',
  timeout: 1800000,
  async run(t) {
    await startPlay(t, { nostory: 1, time: 0.5 });
    const page = t.page;
    await t.ev(() => {
      const g = window.__game;
      g.sim.debug.setLevel(8); // Tempest unlocks at 4, Breath of Boreas at 6
      g.state.god.hotbar.splice(0, 4, 'rain', 'storm', 'snow', 'clear');
      g.events.emit('ui:hotbarChanged', { hotbar: g.state.god.hotbar });
      g.sim.api.setWeather('clear', 600); // a known starting sky
      g.debugAdvance(60);
      const c = window.__e2e.civCenter();
      g.engine.cameraRig.flyTo({ x: c.x, z: c.z, dist: 420, pitch: 0.5, yaw: 0.6 }, 0);
      window.__bolts = 0;
      g.events.on('lightning', () => { window.__bolts++; });
    });
    await page.mouse.move(640, 330);
    await t.frames(6);
    const weather = () => t.ev(() => { const w = window.__game.state.weather, e = window.__game.engine.env; return { kind: w.kind, forced: w.forced ? w.forced.kind : null, cloud: w.cloud, rain: w.rain, snow: w.snow, snowCover: w.snowCover, lightning: w.lightning, wind: w.wind, temp: w.temp, fog: w.fog, label: (document.querySelector('.eoh-weather-name') || {}).textContent || '', env: { rain: e.rain, cloud: e.cloud, snow: e.snow, storm: e.storm, wetness: e.wetness } }; });
    // the picture: the world view without the HUD bars
    const clip = { x: 0, y: 70, width: 1280, height: 500 };
    const shoot = async (name) => { await t.ev(() => window.__game.ui.setHudHidden(true)); await t.frames(2); const b = await t.shot(name, { clip }); await t.ev(() => window.__game.ui.setHudHidden(false)); await t.frames(1); return b; };

    const w0 = await weather();
    t.equal(w0.kind, 'clear', 'the scenario starts under a clear sky');
    const baseA = await shoot('0-clear-a');
    await t.ev(() => window.__game.debugAdvance(20));
    await t.frames(5);
    const baseB = await shoot('0-clear-b');
    const noise = diffPng(baseA, baseB);
    t.data('noise', { meanDiff: +noise.meanDiff.toFixed(2), changed: +noise.changedFraction.toFixed(4) });
    // a change of weather must move the picture clearly more than two shots of the same weather differ
    const floor = Math.max(2.5, noise.meanDiff * 2);

    let prev = baseB, prevKind = 'clear';
    for (const s of STEPS) {
      const mark = t.errorMark();
      await page.mouse.move(640, 330);
      await t.key(s.key);
      const changed = await t.untilSoft((k) => window.__game.state.weather.kind === k, s.id, { timeout: 20000 });
      const now = await weather();
      t.check(changed && now.forced === s.id, `key ${s.key.slice(-1)} (${s.id}) changes the weather at once`, { kind: now.kind, forced: now.forced });
      t.equal(await t.ev(() => window.__game.controller.selectedPower), null, `${s.id} is a global power: it fires without arming`);
      await t.ev((sec) => window.__game.debugAdvance(sec), s.settle);
      await t.frames(8);
      const w = await weather();
      t.check(s.expect(w), `after ${s.settle} s of ${s.id}: ${s.what}`, w);
      t.check(s.word.test(w.label), `the HUD names the weather (${s.id})`, w.label);
      const shot = await shoot(`${STEPS.indexOf(s) + 1}-${s.id}`);
      const d = diffPng(prev, shot);
      const st = statsPng(shot);
      t.check(d.meanDiff > floor, `the picture changes from ${prevKind} to ${s.id} (mean difference ${d.meanDiff.toFixed(1)} against a floor of ${floor.toFixed(1)})`, d);
      t.data(s.id, { meanDiff: +d.meanDiff.toFixed(2), changed: +d.changedFraction.toFixed(4), luma: +st.luma.toFixed(1), state: { cloud: +w.cloud.toFixed(2), rain: +w.rain.toFixed(2), snow: +w.snow.toFixed(2), snowCover: +w.snowCover.toFixed(2), lightning: +w.lightning.toFixed(2), temp: +w.temp.toFixed(1) }, env: w.env });
      if (s.id === 'storm') {
        const bolts = await t.ev(() => window.__bolts);
        t.check(bolts > 0, 'lightning falls during the storm', bolts);
      }
      t.noErrorsSince(mark, `during ${s.id}`);
      prev = shot; prevKind = s.id;
    }
    const d0 = diffPng(baseB, prev);
    t.data('clearAgainVsStart', { meanDiff: +d0.meanDiff.toFixed(2) });
    t.note(`After snow, "clear" differs from the opening clear picture by ${d0.meanDiff.toFixed(1)} (snow may still lie on the ground).`);
    const bad = await t.ev(() => window.__e2e.nonFinite());
    t.check(bad.length === 0, 'the weather left no non-finite numbers', bad);
  },
};
