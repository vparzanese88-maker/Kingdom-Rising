// looks — twelve fixed beauty shots at quality high for the test report: the title, the divine view by day (with the
// HUD), dusk, night, a storm, the city up close, the observatory, a creature, the god's avatar, an animal form, the
// end of the world and the ending screen. Each is checked to be a real picture (not blank, not black, not one flat
// colour) and the set is saved in <out>/looks/.
import { startPlay, answerOmen } from '../lib/play.mjs';
import { statsPng } from '../lib/png.mjs';

export default {
  name: 'looks',
  about: 'Twelve quality=high beauty shots (title … ending screen) saved for the report.',
  quality: 'high',
  timeout: 2700000,
  async run(t) {
    const shots = {};
    const take = async (name, o = {}) => {
      if (o.hud === false) await t.ev(() => window.__game.ui.setHudHidden(true));
      await t.frames(o.frames || 6, 600000);
      const png = await t.shot(name, { timeout: 240000 });
      const s = statsPng(png);
      shots[name] = { luma: +s.luma.toFixed(1), contrast: +s.lumaStd.toFixed(1), saturation: +s.saturation.toFixed(3), dark: +s.darkFraction.toFixed(3) };
      t.check(s.lumaStd > (o.minContrast || 10) && s.darkFraction < (o.maxDark || 0.85) && s.brightFraction < 0.6, `${name}: a real picture (contrast ${s.lumaStd.toFixed(1)}, ${(s.darkFraction * 100).toFixed(0)}% near-black)`, shots[name]);
      if (o.hud === false) await t.ev(() => window.__game.ui.setHudHidden(false));
      return png;
    };
    const fly = (o) => t.ev((p) => window.__game.engine.cameraRig.flyTo(p, 0), o);
    const setTime = (v) => t.ev((x) => { window.__game.params.time = x; }, v);

    // 1 · title
    await t.boot({ noautosave: 1 });
    await t.until(() => window.__e2e.uiState().screen === 'title', null, { label: 'the title' });
    await take('01-title', { frames: 10 });

    // the world for the rest: a Marble Age city on a fixed seed, mid-morning light
    await startPlay(t, { nostory: 1, time: 0.36, seed: 7 });
    const city = await t.ev(() => { const g = window.__game; g.sim.debug.setAge(3); g.sim.debug.unlockAll(); g.sim.api.setWildCreatures?.(false); g.sim.api.setWeather('clear', 1e6); g.debugAdvance(40); const c = window.__e2e.civCenter(); return { ...c, r: g.state.civ.radius || 150 }; });
    await t.page.mouse.move(640, 330);

    // 2 · divine view by day, HUD and all
    await fly({ x: city.x, z: city.z, dist: Math.max(380, city.r * 2.2), pitch: 0.72, yaw: 0.6 });
    await take('02-divine-day', { frames: 10 });
    // 3 · dusk
    await setTime(0.735);
    await fly({ x: city.x, z: city.z, dist: Math.max(300, city.r * 1.8), pitch: 0.38, yaw: 2.4 });
    await take('03-dusk', { hud: false, frames: 10 });
    // 4 · night
    await setTime(0.0);
    await take('04-night', { hud: false, frames: 10, minContrast: 3, maxDark: 0.97 });
    // 5 · storm
    await setTime(0.45);
    await t.ev(() => { const g = window.__game; g.sim.api.setWeather('storm', 1e6); g.debugAdvance(50); });
    await fly({ x: city.x, z: city.z, dist: Math.max(320, city.r * 1.9), pitch: 0.32, yaw: 1.2 });
    await take('05-storm', { hud: false, frames: 10 });
    await t.ev(() => { const g = window.__game; g.sim.api.setWeather('clear', 1e6); g.debugAdvance(70); });
    // 6 · the city up close
    await setTime(0.4);
    await fly({ x: city.x, z: city.z, dist: 85, pitch: 0.32, yaw: 0.9 });
    await take('06-city-close', { hud: false, frames: 10 });
    // 7 · the observatory
    const obs = await t.ev(() => {
      const g = window.__game, st = g.state;
      let b = st.buildings.find((x) => x.civId === 0 && /observatory|gnomon/.test(x.type) && x.progress >= 1);
      if (!b) { const p = window.__e2e.openLand(st.civ.center.x, st.civ.center.z, 120, 700, 60); b = g.sim.api.spawnBuilding('observatory', p.x, p.z, { complete: true }); }
      return b ? { x: b.x, z: b.z, type: b.type } : null;
    });
    if (t.check(!!obs, 'an observatory stands to be photographed', obs)) {
      await fly({ x: obs.x, z: obs.z, dist: 70, pitch: 0.42, yaw: 2.0 });
      await take('07-observatory', { hud: false, frames: 10 });
      t.data('observatory', obs);
    }
    // 8 · a creature
    const cr = await t.ev(() => { const g = window.__game, ctr = g.state.civ.center, p = window.__e2e.openLand(ctr.x, ctr.z, (g.state.civ.radius || 150) + 140, 1200, 80); const c = g.sim.api.spawnCreature('hydra', p.x, p.z, { owner: 'god', stance: 'guard', data: { frozen: true } }); return c ? { x: c.x, z: c.z, y: c.y } : null; });
    if (t.check(!!cr, 'a hydra was summoned for its portrait')) {
      await fly({ x: cr.x, z: cr.z, dist: 46, pitch: 0.3, yaw: 0.5 });
      await take('08-creature-hydra', { hud: false, frames: 10 });
    }
    // 9 · the god's avatar, manifest
    await t.ev(() => { const g = window.__game; g.sim.castPower('manifest', window.__e2e.target('city'), {}); g.debugAdvance(2); });
    await fly({ x: city.x, z: city.z, dist: 320, pitch: 0.5, yaw: 0.6 });
    await t.frames(4);
    const head = await t.ev(() => { const a = window.__game.godAvatar; const h = a && a.headPosition ? a.headPosition() : null; return h ? { x: h.x, y: h.y, z: h.z } : null; });
    if (t.check(!!head && [head.x, head.y, head.z].every(Number.isFinite), 'the avatar reports where its head is', head)) {
      await fly({ x: head.x, z: head.z, dist: Math.max(160, head.y * 2.2), pitch: 0.28, yaw: 0.6 });
      await take('09-god-avatar', { hud: false, frames: 10 });
      t.data('avatarHead', head);
    }
    // 10 · an animal form (the eagle over the city)
    await fly({ x: city.x, z: city.z, dist: 200, pitch: 0.7 });
    await t.frames(2);
    await t.ev(() => window.__game.controller.descend('eagle'));
    if (t.check(await t.untilSoft(() => !!window.__game.state.god.form, null, { timeout: 20000 }), 'the god descends as an eagle for the form shot')) {
      await t.page.keyboard.down('KeyW'); await t.frames(6); await t.page.keyboard.up('KeyW');
      await take('10-animal-form-eagle', { hud: false, frames: 6 });
      await t.ev(() => window.__game.controller.ascend());
    }
    // 11 · the end of the world
    const ender = await t.ev(() => { const g = window.__game; g.ui.setHudHidden(true); const r = g.sim.castPower('world_end', window.__e2e.target('city'), {}); g.debugAdvance(12); return r; });
    t.check(ender.ok, 'world_end is accepted', ender);
    await fly({ x: city.x, z: city.z, dist: Math.max(500, city.r * 2.6), pitch: 0.35, yaw: 1.0 });
    await take('11-world-end', { hud: false, frames: 10 });
    // 12 · the ending screen. The world shots above ran with ?nostory=1 (no omen dialogs over the pictures), which
    // also keeps the story's screens silent, so the ending is shown in a fresh run of its own.
    const doom = await t.ev(() => ({ flag: window.__game.state.story.flags.worldEnded || null, ending: window.__game.state.story.ending }));
    t.check(!!doom.flag, 'the world-ender recorded the end of the world', doom);
    await startPlay(t, { time: 0.4, seed: 7 });
    for (let i = 0; i < 3; i++) { const a = await answerOmen(t, 1); if (!a) break; }
    await t.ev(() => window.__game.sim.debug.story.endRun('kataklysm'));
    const ending = await t.untilSoft(() => window.__e2e.uiState().screen === 'story-ending', null, { timeout: 90000 });
    if (t.check(ending, 'the ending screen is shown')) await take('12-ending-screen', { frames: 6 });
    t.data('shots', shots);
  },
};
