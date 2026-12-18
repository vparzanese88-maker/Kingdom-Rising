// ages — the city is grown into each of the six ages with sim.debug.setAge(n) and photographed at quality medium,
// from the same camera, with the HUD hidden. Each age must hold more and newer buildings than the last, the HUD's age
// medal must follow, and the picture must change.
import { startPlay } from '../lib/play.mjs';
import { diffPng, statsPng } from '../lib/png.mjs';

export default {
  name: 'ages',
  about: 'Reach each of the six ages with sim.debug.setAge and screenshot the city at quality medium.',
  quality: 'medium',
  timeout: 1800000,
  async run(t) {
    await startPlay(t, { nostory: 1, time: 0.42 });
    const rows = [];
    let prevShot = null;
    for (let age = 0; age <= 5; age++) {
      const mark = t.errorMark();
      const r = await t.ev((n) => {
        const g = window.__game;
        const t0 = performance.now();
        if (n > 0) g.sim.debug.setAge(n);
        const ms = performance.now() - t0;
        g.debugAdvance(4);
        const st = g.state, mine = st.buildings.filter((b) => b.civId === 0);
        const types = [...new Set(mine.map((b) => b.type))];
        return { age: st.civ.age, ms: Math.round(ms), buildings: mine.length, types: types.length, typeList: types, pop: st.people.filter((p) => p.alive && p.civId === 0).length, alive: st.civ.alive, radius: Math.round(st.civ.radius || 0) };
      }, age);
      t.equal(r.age, age, `setAge(${age}) puts the civilization in age ${age}`);
      t.check(r.alive && r.pop > 0, `age ${age}: the people live`, r.pop);
      if (rows.length) {
        const p = rows[rows.length - 1];
        t.check(r.buildings >= p.buildings, `age ${age}: the city has at least as many buildings as in age ${age - 1}`, { before: p.buildings, now: r.buildings });
        t.check(r.types > p.types || r.typeList.some((x) => !p.typeList.includes(x)), `age ${age}: new kinds of building appear`, { before: p.typeList, now: r.typeList });
      }
      // the HUD's age medal follows
      await t.frames(3);
      const medal = await t.ev(() => { const e = document.querySelector('.eoh-age-medal'); const top = document.querySelector('.eoh-top'); return { numeral: e ? e.textContent.trim() : '', top: top ? top.innerText.replace(/\s+/g, ' ') : '' }; });
      const roman = ['I', 'II', 'III', 'IV', 'V', 'VI'][age];
      const name = ['Stone', 'Bronze', 'Iron', 'Marble', 'Wonders', 'Aether'][age];
      t.check(medal.numeral === roman, `age ${age}: the HUD age medal shows ${roman}`, medal.numeral);
      t.check(medal.top.includes(`Age of ${name}`), `age ${age}: the HUD names the Age of ${name}`, medal.top.slice(0, 120));
      // the same viewpoint over the city every time
      const c = await t.ev(() => window.__e2e.civCenter());
      const dist = Math.max(220, Math.min(700, r.radius * 2.4));
      await t.ev(([x, z, d]) => { const g = window.__game; g.ui.setHudHidden(true); g.engine.cameraRig.flyTo({ x, z, dist: d, pitch: 0.62, yaw: 0.7 }, 0); }, [c.x, c.z, dist]);
      await t.frames(6);
      const shot = await t.shot(`age-${age}-${name.toLowerCase()}`);
      const st = statsPng(shot);
      t.check(st.lumaStd > 12, `age ${age}: the city picture is a real image`, { luma: st.luma, std: st.lumaStd });
      let diff = null;
      if (prevShot) { diff = diffPng(prevShot, shot); t.check(diff.changedFraction > 0.02, `age ${age}: the city looks different from age ${age - 1}`, diff); }
      prevShot = shot;
      const drawn = await t.ev(() => { const g = window.__game; return { calls: g.engine.renderer.info.render.calls, tris: g.engine.renderer.info.render.triangles, structures: g.structures && g.structures.stats ? g.structures.stats() : null }; });
      await t.ev(() => window.__game.ui.setHudHidden(false));
      t.noErrorsSince(mark, `in age ${age}`);
      rows.push({ ...r, medal: medal.numeral, calls: drawn.calls, tris: drawn.tris, changed: diff ? +diff.changedFraction.toFixed(3) : null });
    }
    t.data('ages', rows.map(({ typeList, ...x }) => x));
    const final = await t.ev(() => ({ nf: window.__e2e.nonFinite(), bad: window.__e2e.badText() }));
    t.check(final.nf.length === 0, 'no non-finite numbers in the Age of Aether', final.nf);
    t.check(final.bad.length === 0, 'no undefined / NaN / [object Object] in the Age of Aether HUD', final.bad);
  },
};
