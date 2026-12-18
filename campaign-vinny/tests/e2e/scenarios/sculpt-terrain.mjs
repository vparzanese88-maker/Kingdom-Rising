// sculpt-terrain — Raise Land, Sink Land and Level Ground (which flattens and smooths) are armed by their hotbar
// keys and channelled with the held mouse button; the heights under the cursor change, the drawn terrain mesh
// follows, and the picture changes.
import { startPlay } from '../lib/play.mjs';
import { diffPng } from '../lib/png.mjs';

export default {
  name: 'sculpt-terrain',
  about: 'Raise, lower, smooth / flatten change heights under the cursor; the terrain mesh and the picture update.',
  timeout: 1800000,
  async run(t) {
    // Poseidon's opening hotbar is: 1 Raise Land · 2 Sink Land · 3 Level Ground
    await startPlay(t, { god: 'poseidon', nostory: 1, time: 0.5 });
    const page = t.page;
    const bar = await t.ev(() => window.__game.state.god.hotbar.slice(0, 3));
    t.equal(bar, ['raise', 'lower', 'smooth'], 'Poseidon starts with the three land-shaping powers on keys 1-3');
    await t.ev(() => window.__game.setPaused(true)); // shaping works while time stands still; mortals do not wander into the picture

    const spot = await t.ev(() => { const c = window.__e2e.civCenter(); const p = window.__e2e.openLand(c.x, c.z, 170, 800, 90); return p ? { x: window.__e2e.snap(p.x), z: window.__e2e.snap(p.z) } : null; });
    t.assert(!!spot, 'found open land away from the settlement to shape');
    const probe = () => t.ev(([x, z]) => ({ ...window.__e2e.terrainProbe(x, z, 32), rough: window.__e2e.roughness(x, z, 32), mesh: window.__e2e.meshHeightsAt(x, z), version: window.__game.state.world.heightVersion }), [spot.x, spot.z]);
    const meshFollows = (p) => p.mesh.some((y) => Math.abs(y - p.centre) < 0.3);
    const clip = { x: 340, y: 110, width: 600, height: 440 };

    await t.lookAt(spot.x, spot.z, { dist: 230, pitch: 0.85 });
    await t.frames(3);
    const p0 = await probe();
    t.check(p0.mesh.length > 0 && meshFollows(p0), 'before shaping, a terrain mesh vertex stands at the simulated height', { centre: p0.centre, mesh: p0.mesh });
    const shot0 = await t.shot('0-before', { clip });

    /** Arm with a hotbar key, hold the left button on the spot until `done(probe)` or the frame budget runs out. */
    async function channel(key, id, done, maxFrames = 60) {
      await t.aim(spot.x, spot.z);
      await t.key(key);
      const armed = await t.untilSoft((p) => window.__game.controller.selectedPower === p, id, { timeout: 15000 });
      t.check(armed, `key ${key.slice(-1)} arms ${id}`, await t.ev(() => window.__game.controller.selectedPower));
      if (!armed) return null;
      await t.aim(spot.x, spot.z);
      await t.hoverNear(spot.x, spot.z, 25);
      await page.mouse.down();
      let p = null, frames = 0, channelling = false;
      try {
        for (; frames < maxFrames; frames += 3) {
          await t.frames(3);
          channelling = channelling || (await t.ev(() => window.__game.controller.isChannelling()));
          p = await probe();
          if (done(p)) break;
        }
      } finally { await page.mouse.up(); }
      await t.frames(3);
      t.check(channelling, `${id} channels while the button is held`);
      t.check(!(await t.ev(() => window.__game.controller.isChannelling())), `${id} stops when the button is released`);
      const settled = await probe();
      await t.frames(3);
      const later = await probe();
      t.check(Math.abs(later.centre - settled.centre) < 0.01, `the land stops moving once ${id} is released`, [settled.centre, later.centre]);
      await t.key('Escape');
      await t.untilSoft(() => window.__game.controller.selectedPower === null, null, { timeout: 10000 });
      return { ...later, frames };
    }

    // ── raise ──
    const p1 = await channel('Digit1', 'raise', (p) => p.centre > p0.centre + 6);
    if (p1) {
      t.check(p1.centre > p0.centre + 2, 'Raise Land lifts the ground under the cursor', { before: p0.centre, after: p1.centre, frames: p1.frames });
      t.check(p1.version > p0.version, 'world.heightVersion is bumped by the edit', [p0.version, p1.version]);
      t.check(meshFollows(p1), 'the terrain mesh follows the raised ground', { centre: p1.centre, mesh: p1.mesh });
      const shot1 = await t.shot('1-raised', { clip });
      const d = diffPng(shot0, shot1);
      t.check(d.changedFraction > 0.01, 'the picture shows the new hill', d);
      t.data('raise', { from: +p0.centre.toFixed(2), to: +p1.centre.toFixed(2), frames: p1.frames, pictureChanged: +d.changedFraction.toFixed(4) });
    }

    // ── lower ──
    const base = (await probe());
    const p2 = await channel('Digit2', 'lower', (p) => p.centre < base.centre - 8);
    if (p2) {
      t.check(p2.centre < base.centre - 2, 'Sink Land presses the ground down under the cursor', { before: base.centre, after: p2.centre, frames: p2.frames });
      t.check(meshFollows(p2), 'the terrain mesh follows the lowered ground', { centre: p2.centre, mesh: p2.mesh });
      await t.shot('2-lowered', { clip });
      t.data('lower', { from: +base.centre.toFixed(2), to: +p2.centre.toFixed(2), frames: p2.frames });
    }

    // ── a rough patch, then Level Ground (flatten towards one height + smooth) ──
    const rough0 = await t.ev(([x, z]) => {
      const g = window.__game;
      // a few sharp divine pokes make the patch properly rough (same verb the mouse uses)
      for (const [dx, dz, id] of [[-16, -8, 'raise'], [16, 8, 'lower'], [8, -16, 'raise'], [-8, 16, 'lower']]) {
        g.sim.castPower(id, { x: x + dx, z: z + dz }, { phase: 'start', dt: 0.1, scale: 0.4 });
        for (let i = 0; i < 14; i++) g.sim.castPower(id, { x: x + dx, z: z + dz }, { phase: 'hold', dt: 0.1, scale: 0.4 });
        g.sim.castPower(id, { x: x + dx, z: z + dz }, { phase: 'end', dt: 0 });
      }
      return { ...window.__e2e.terrainProbe(x, z, 32), rough: window.__e2e.roughness(x, z, 32) };
    }, [spot.x, spot.z]);
    await t.frames(3);
    const shotRough = await t.shot('3-rough', { clip });
    const p3 = await channel('Digit3', 'smooth', (p) => p.rough < rough0.rough * 0.35 && p.range < rough0.range * 0.4, 90);
    if (p3) {
      t.check(p3.rough < rough0.rough * 0.7, 'Level Ground smooths the patch (neighbouring heights grow closer)', { before: rough0.rough, after: p3.rough, frames: p3.frames });
      t.check(p3.range < rough0.range * 0.7, 'Level Ground flattens the patch (highest and lowest points grow closer)', { before: rough0.range, after: p3.range });
      t.check(meshFollows(p3), 'the terrain mesh follows the levelled ground', { centre: p3.centre, mesh: p3.mesh });
      const shot3 = await t.shot('4-levelled', { clip });
      const d = diffPng(shotRough, shot3);
      t.check(d.changedFraction > 0.004, 'the picture shows the levelled ground', d);
      t.data('level', { roughness: [+rough0.rough.toFixed(3), +p3.rough.toFixed(3)], range: [+rough0.range.toFixed(2), +p3.range.toFixed(2)], frames: p3.frames });
    }

    // ── the brush keys change how far the hand reaches ──
    const b0 = await t.ev(() => window.__game.controller.brushScale);
    for (let i = 0; i < 4; i++) await t.key('BracketRight');
    await t.frames(2);
    const b1 = await t.ev(() => window.__game.controller.brushScale);
    t.check(b1 > b0 * 1.5, '] grows the brush', [b0, b1]);
    for (let i = 0; i < 8; i++) await t.key('BracketLeft');
    await t.frames(2);
    const b2 = await t.ev(() => window.__game.controller.brushScale);
    t.check(b2 < b0, '[ shrinks the brush', [b1, b2]);
    const stats = await t.ev(() => window.__e2e.nonFinite());
    t.check(stats.length === 0, 'no non-finite numbers after shaping', stats);
  },
};
