// Fix wave 9 · the user's "messed up map": a volcano cast in the deep sea near the edge of the world raised land on
// the world's rim. Outside the world the field texture repeats its rim row (clamp to edge), so the water read land
// there and vanished in a straight strip from the island to the horizon, over the rim skirt hanging 250 m down to the
// abyss (the pale strip and the tall striped "box" of the report). The rim must stay under the sea whatever raises
// the ground, and the water must not read land outside the world even where an old save has some on its rim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { generateWorld, sculpt, heightAt, WORLD, RIM, rimCap } from '../../src/sim/world.js';
import { createWaterMaterial, WATER_RIM_DEPTH } from '../../src/render/water/material.js';

const G = WORLD.GRID;
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
/** The highest vertex on the world's rim (the row the field texture repeats outside the world), and how many are dry. */
function rim(w) {
  const H = w.height; let max = -Infinity, dry = 0;
  for (let i = 0; i < G; i++) for (const k of [i, (G - 1) * G + i, i * G, i * G + G - 1]) { max = Math.max(max, H[k]); if (H[k] > w.seaLevel) dry++; }
  return { max, dry };
}

test('a strong volcano cast in the deep sea 100 m from the edge rises a little inland and leaves the rim of the world under the sea', () => {
  const sim = new Simulation(); sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); sim.debug.unlockAll(); run(sim, 10);
  const P = sim.state.god.powers; P.volcano = { ...(P.volcano || {}), rank: 5 };
  const w = sim.state.world, at = { x: WORLD.HALF - 96, z: 776 };
  assert.ok(heightAt(w, at.x, at.z) < w.seaLevel - 30, 'deep sea');
  const before = rim(w);
  assert.equal(sim.castPower('volcano', at).ok, true);
  const h = sim.state.hazards.find((v) => v.kind === 'volcano');
  const moved = Math.hypot(h.x - at.x, h.z - at.z);
  assert.ok(moved > 0 && moved < h.r, `the vent moved ${moved.toFixed(0)} m in from the rim, inside the power's ring (${h.r} m)`);
  run(sim, 120);
  const after = rim(w);
  assert.equal(after.dry, 0, `${after.dry} rim vertices are dry land (highest ${after.max.toFixed(1)} m)`);
  assert.ok(after.max <= Math.max(before.max, w.seaLevel - RIM.DEPTH) + 1e-3, 'the rim was not raised');
  assert.ok(heightAt(w, at.x - 150, at.z) > w.seaLevel + 40, 'the island still rises on the landward side');
});

test('no brush raises new land on the rim, and ground already there is never lowered by the guard', () => {
  const w = generateWorld(7), sea = w.seaLevel;
  for (const mode of ['raise', 'noise', 'crater']) sculpt(w, WORLD.HALF - 20, 0, 120, mode, 90);
  sculpt(w, -WORLD.HALF + 10, 300, 150, 'flatten', 1, 60);
  assert.equal(rim(w).dry, 0, 'the rim stays wet');
  // the guard rises with the distance from the edge, so an island near the rim slopes down to it (no cliff)
  assert.equal(rimCap(w, 0, 100), sea - RIM.DEPTH);
  const step = rimCap(w, 20, 100) - rimCap(w, 19, 100);
  assert.ok(step <= RIM.SLOPE * WORLD.CELL + 1e-9, 'the guard climbs no steeper than RIM.SLOPE');
  assert.ok(rimCap(w, 200, 200) > WORLD.MAX_HEIGHT, 'inland the guard never bites');
  // ground already higher than the guard (an older save) is left alone
  const i = 100 * G + 1; w.height[i] = 30;
  sculpt(w, (1 * WORLD.CELL) - WORLD.HALF, 100 * WORLD.CELL - WORLD.HALF, 30, 'raise', 5);
  assert.ok(w.height[i] >= 30, 'not lowered');
});

test('outside the world the water reads the sea bed at least WATER_RIM_DEPTH under the sea, in both shader stages', () => {
  const THREE_STUB = { texture: null, map: { x: 1, y: 0, z: 1 / G, w: 8 } };
  const { material } = createWaterMaterial(THREE_STUB, { texture: null, map: { x: 1, y: 0.5 } });
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_end>\n#include <opaque_fragment>',
  };
  material.onBeforeCompile(shader);
  for (const [stage, src] of [['vertex', shader.vertexShader], ['fragment', shader.fragmentShader]]) {
    assert.match(src, /float wSeaBed\( vec2 xz \)/, `${stage}: the sea-bed helper is defined`);
    assert.match(src, new RegExp(`min\\( h, uWParams\\.y - ${WATER_RIM_DEPTH.toFixed(1)} \\)`), `${stage}: outside the world the bed is kept under the sea`);
    const raw = src.split('texture2D( uTField').length - 1;
    assert.equal(raw, 1, `${stage}: the field is sampled only through wSeaBed`);
    assert.match(src, /wSeaBed\( (wXZ|P\.xz) \)/, `${stage}: and wSeaBed is what the water uses`);
  }
});
