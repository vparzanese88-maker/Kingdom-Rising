// Fix wave 9 · the Forge of Typhon cast into the sea (seed 7, the real Simulation). A volcano raised from the sea bed
// must become a believable volcanic island: a cone with gentle flanks on a lava shield that reaches the surface (not a
// 65° needle with an 8 m dimple), bare rock with no charred stumps on it, sea life moved off the new land, an ash sky
// that clears soon after the eruption, and a save mid-eruption that grows on exactly like the original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt, WORLD, volcanoPlan, volcanoProfile, volcanoSite } from '../../src/sim/world.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { minSwimDepth } from '../../src/sim/beasts/traits.js';

const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF;
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
// deep open sea (−88 m), shallow water by the west coast (−10 m), the east shoreline (−0.5 m)
const SPOT = { deep: { x: 1338, z: -1350 }, shallow: { x: -974.57, z: 301.03 }, shore: { x: 1014, z: 0 } };
let base = null;
/** A fresh copy of one warmed-up seed-7 world (Zeus, every power known). */
function world() {
  if (!base) {
    const b = new Simulation(); b.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); b.debug.unlockAll(); run(b, 10);
    base = b.serialize();
  }
  const sim = new Simulation(); sim.load(JSON.parse(JSON.stringify(base))); return sim;
}
const slope = (H, i) => Math.hypot((H[i + 1] - H[i - 1]) / (2 * C), (H[i + G] - H[i - G]) / (2 * C));
/** Measure what an eruption at `at` left behind (cells within 700 m whose height changed). */
function measure(sim, at, H0) {
  const w = sim.state.world, H = w.height, sea = w.seaLevel;
  const coast = [], newLand = [];
  for (let iz = 1; iz < G - 1; iz++) for (let ix = 1; ix < G - 1; ix++) {
    const wx = ix * C - HALF, wz = iz * C - HALF, d = Math.hypot(wx - at.x, wz - at.z);
    if (d > 700) continue;
    const i = iz * G + ix;
    if (Math.abs(H[i] - H0[i]) < 0.01) continue;
    const s = slope(H, i);
    if (H[i] > sea && H0[i] <= sea) newLand.push({ d, s, i });
    if (Math.abs(H[i] - sea) < 3) coast.push(s);
  }
  coast.sort((a, b) => a - b);
  let peak = -Infinity; for (const c of newLand) peak = Math.max(peak, H[c.i]);
  return {
    newLand, peak,
    meanRadius: newLand.reduce((a, c) => a + c.d, 0) / Math.max(1, newLand.length),
    coastMedian: coast.length ? coast[coast.length >> 1] : Infinity,
    steepShare: newLand.filter((c) => c.s > 0.95).length / Math.max(1, newLand.length),
  };
}
function erupt(spot, secs = 100) {
  const sim = world(), at = SPOT[spot];
  const H0 = Float32Array.from(sim.state.world.height);
  const res = sim.castPower('volcano', at);
  assert.equal(res.ok, true, `the Forge of Typhon can be cast in the sea (${spot})`);
  const t0 = sim.state.time.t;
  run(sim, secs);
  return { sim, at, H0, t0 };
}

test('a volcano raised from the deep sea bed is an island with a beach, not a rock needle', () => {
  const { sim, at, H0 } = erupt('deep');
  const m = measure(sim, at, H0);
  assert.ok(m.peak > 60, `the summit stands ${m.peak.toFixed(0)} m above the sea`);
  assert.ok(m.meanRadius >= 120, `new island mean radius ${m.meanRadius.toFixed(0)} m (was 55 m)`);
  assert.ok(m.coastMedian < 0.6, `median coast slope ${m.coastMedian.toFixed(2)} (was 2.1, a 65° cliff with no beach)`);
  assert.ok(m.steepShare < 0.15, `${(m.steepShare * 100).toFixed(0)}% of the new land is cliff (was 79%)`);
  // a caldera worth the name: the vent sits well below the crater rim
  const w = sim.state.world;
  let rim = -Infinity; for (let a = 0; a < 16; a++) for (let d = 20; d <= 120; d += 8) rim = Math.max(rim, heightAt(w, at.x + Math.cos(a * 0.39) * d, at.z + Math.sin(a * 0.39) * d));
  assert.ok(rim - heightAt(w, at.x, at.z) > 15, `caldera ${(rim - heightAt(w, at.x, at.z)).toFixed(1)} m deep (was 8 m)`);
});

test('in shallow water and on the shoreline the cone has gentle flanks (no 65° bell)', () => {
  for (const spot of ['shallow', 'shore']) {
    const { sim, at, H0 } = erupt(spot);
    const m = measure(sim, at, H0);
    assert.ok(m.peak > 80, `${spot}: summit ${m.peak.toFixed(0)} m`);
    assert.ok(m.steepShare < 0.15, `${spot}: ${(m.steepShare * 100).toFixed(0)}% of the new land is cliff`);
    assert.ok(m.coastMedian < 0.6, `${spot}: median coast slope ${m.coastMedian.toFixed(2)}`);
  }
});

test('a land volcano still raises a real mountain', () => {
  const sim = world(), c = sim.state.civ.center, at = { x: c.x + 300, z: c.z - 300 };
  const h0 = heightAt(sim.state.world, at.x, at.z);
  assert.ok(h0 > sim.state.world.seaLevel + 5, 'the spot is dry land');
  assert.equal(sim.castPower('volcano', at).ok, true);
  run(sim, 100);
  let peak = -Infinity;     // the crater rim: the highest ground within 100 m of the vent
  for (let rr = 0; rr <= 100; rr += 10) for (let a = 0; a < 16; a++) peak = Math.max(peak, heightAt(sim.state.world, at.x + Math.cos(a * 0.39) * rr, at.z + Math.sin(a * 0.39) * rr));
  assert.ok(peak - h0 > 90, `the cone stands ${(peak - h0).toFixed(0)} m over its plain`);
});

test('the volcano plan is pure, and its profile reaches the surface from any depth', () => {
  const sim = world(), w = sim.state.world;
  for (const spot of Object.keys(SPOT)) {
    // (where the eruption puts its vent: the deep spot lies near a corner of the world, so it moves in a little)
    const { x, z } = volcanoSite(SPOT[spot].x, SPOT[spot].z, 180);
    const a = volcanoPlan(w, x, z, 150, 216), b = volcanoPlan(w, x, z, 150, 216);
    assert.deepEqual(a, b);
    assert.ok(volcanoProfile(a, a.rk) > w.seaLevel + 70, `${spot}: crater rim high above the sea`);
    assert.ok(volcanoProfile(a, a.rk) - volcanoProfile(a, 0) > 15, `${spot}: a caldera inside the rim`);
    // the foot of the cone (the shoreline of the finished island) lies at least 150 m out
    assert.ok(volcanoProfile(a, 150) > w.seaLevel, `${spot}: dry 150 m from the vent`);
    for (let r = 0; r < a.reach; r += 8) assert.ok(Number.isFinite(volcanoProfile(a, r)));
  }
});

test('fresh volcanic rock stays bare and no charred stumps stand on the new mountain', () => {
  const { sim, at } = erupt('shore', 120);
  const w = sim.state.world, sea = w.seaLevel, rc = 0.72 * 1.2 * 180;   // the body of the cone (rank 1: r 180)
  const standing = w.trees.filter((t) => Math.hypot(t.x - at.x, t.z - at.z) < rc);
  assert.equal(standing.length, 0, `${standing.length} trees still stand on the cone`);
  let soil = 0, cells = 0;
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) {
    const wx = ix * C - HALF, wz = iz * C - HALF;
    if (Math.hypot(wx - at.x, wz - at.z) > 100) continue;
    const i = iz * G + ix; if (w.height[i] <= sea + 2) continue;
    cells++; if (w.fertility[i] > 0.05) soil++;
  }
  assert.ok(cells > 50, 'the cone is dry land');
  assert.equal(soil, 0, `${soil} of ${cells} cells of fresh rock were given soil`);
});

test('fish shoals the island rises over move to water deep enough for them', () => {
  const sim = world(), w = sim.state.world, at = SPOT.shallow;
  const near = w.nodes.filter((n) => n.kind === 'fish' && Math.hypot(n.x - at.x, n.z - at.z) < 400).length;
  assert.ok(near > 0, 'there is a shoal near the shallow spot');
  sim.castPower('volcano', at); run(sim, 100);
  for (const n of w.nodes) {
    if (n.kind !== 'fish') continue;
    const depth = w.seaLevel - heightAt(w, n.x, n.z);
    assert.ok(depth >= 3, `fish shoal ${n.id} at (${n.x.toFixed(0)}, ${n.z.toFixed(0)}) lies in ${depth.toFixed(1)} m of water`);
  }
});

test('a swimming creature caught by the rising island is carried to deep water', () => {
  const sim = world(), at = SPOT.shallow;
  const k = sim.api.spawnCreature ? sim.api.spawnCreature('kraken', at.x + 50, at.z, {}) : null;
  assert.ok(k, 'a kraken can be spawned');
  sim.castPower('volcano', at); run(sim, 100);
  const def = CREATURE_BY_ID.kraken, w = sim.state.world;
  if (k.alive) {
    const depth = w.seaLevel - heightAt(w, k.x, k.z);
    assert.ok(depth >= minSwimDepth(k, def), `the kraken swims in ${depth.toFixed(1)} m of water`);
  }
});

test('the ash outlasts the eruption by half a minute and the sky clears within about two minutes after', () => {
  const { sim, t0 } = erupt('deep', 80);
  const W = sim.state.weather;
  assert.equal(W.kind, 'ash');
  assert.ok(W.darkness > 0.6, 'ash darkens the sun during the eruption');
  assert.ok(W.forced && W.forced.until <= t0 + 90 + 40, `ash forced until ${W.forced && (W.forced.until - t0).toFixed(0)} s after the cast (was 270 s)`);
  run(sim, 150);   // 230 s after the cast
  assert.ok(sim.state.weather.darkness < 0.2, `darkness ${sim.state.weather.darkness.toFixed(2)} 230 s after the cast (was 0.75)`);
});

test('a world saved in the middle of a sea eruption loads and grows on identically', () => {
  const { sim } = erupt('deep', 20);
  const copy = new Simulation(); copy.load(JSON.parse(JSON.stringify(sim.serialize())));
  const hz = copy.state.hazards.find((h) => h.kind === 'volcano');
  assert.ok(hz && hz.data.plan, 'the plan is saved with the hazard');
  run(sim, 100); run(copy, 100);
  const a = sim.state.world.height, b = copy.state.world.height;
  let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  assert.equal(diff, 0, `${diff} heightfield cells differ after loading`);
  let fd = 0; for (let i = 0; i < a.length; i++) if (sim.state.world.fertility[i] !== copy.state.world.fertility[i]) fd++;
  assert.equal(fd, 0, `${fd} fertility cells differ`);
  assert.deepEqual(copy.state.world.nodes.map((n) => [n.id, n.x, n.z]), sim.state.world.nodes.map((n) => [n.id, n.x, n.z]));
  assert.equal(copy.rng.next(), sim.rng.next(), 'the random stream did not split');
});
