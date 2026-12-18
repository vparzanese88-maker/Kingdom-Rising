// Fix wave 9 · the Forge of Typhon cast again and again on the same place in the sea (the power stays armed after a
// cast, so a player clicks the spot several times). Each eruption used to raise its own bell on top of the last one
// until the ground hit MAX_HEIGHT: a ~450 m flat-topped tower with near-vertical walls (the "box" of the user's
// report). Stacked eruptions must make one bigger volcano with sane flanks, and never touch the height ceiling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt, WORLD } from '../../src/sim/world.js';

const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF;
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const AT = { x: 1320, z: 776 };            // open sea east of the home island, about 38 m deep

function erupt(casts, gap) {
  const sim = new Simulation(); sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); sim.debug.unlockAll(); run(sim, 10);
  const P = sim.state.god.powers; P.volcano = { ...(P.volcano || {}), rank: 5 };   // a strong cast, as in the report
  assert.ok(heightAt(sim.state.world, AT.x, AT.z) < sim.state.world.seaLevel - 20, 'the spot is deep sea');
  const H0 = Float32Array.from(sim.state.world.height), craters = [];
  for (let k = 0; k < casts; k++) {
    assert.equal(sim.castPower('volcano', AT).ok, true);
    const h = sim.state.hazards.filter((v) => v.kind === 'volcano').pop();
    craters.push({ x: h.x, z: h.z, r: (h.data.plan ? h.data.plan.rk : 40) * 1.15 });
    run(sim, gap);
  }
  run(sim, 60);
  return { w: sim.state.world, H0, craters };
}
/**
 * Within 600 m of the cast: the highest point, cliffs (rise over run > 2) anywhere on the new ground, and the steepest
 * new DRY ground outside the craters (the seaward foot may be steeper under the water, where the rim squeezes it).
 */
function relief({ w, H0, craters }) {
  const H = w.height; let steep = 0, peak = -Infinity, cliffs = 0;
  for (let iz = 1; iz < G - 1; iz++) for (let ix = 1; ix < G - 1; ix++) {
    const x = ix * C - HALF, z = iz * C - HALF;
    if (Math.hypot(x - AT.x, z - AT.z) > 600) continue;
    const i = iz * G + ix;
    peak = Math.max(peak, H[i]);
    if (Math.abs(H[i] - H0[i]) < 0.5 || craters.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;   // old ground; crater walls
    const s = Math.hypot((H[i + 1] - H[i - 1]) / (2 * C), (H[i + G] - H[i - G]) / (2 * C));
    if (s > 2) cliffs++;
    if (H[i] > w.seaLevel - 2) steep = Math.max(steep, s);
  }
  return { steep, peak, cliffs };
}

test('three eruptions one after another on the same sea spot make one bigger volcano, not a tower', () => {
  const r = relief(erupt(3, 100));
  assert.ok(r.peak < WORLD.MAX_HEIGHT - 10, `the summit (${r.peak.toFixed(0)} m) stays clear of the height ceiling`);
  assert.equal(r.cliffs, 0, `${r.cliffs} cells of the flanks are cliffs steeper than 2:1`);
  assert.ok(r.steep < 1.3, `the steepest dry flank is ${r.steep.toFixed(2)} (rise over run)`);
});

test('eruptions overlapping in time on the same spot also stay a mountain', () => {
  const r = relief(erupt(3, 5));
  assert.ok(r.peak < WORLD.MAX_HEIGHT - 10, `the summit (${r.peak.toFixed(0)} m) stays clear of the height ceiling`);
  assert.equal(r.cliffs, 0, `${r.cliffs} cells of the flanks are cliffs steeper than 2:1`);
  assert.ok(r.steep < 1.3, `the steepest dry flank is ${r.steep.toFixed(2)} (rise over run)`);
});
