// Fix wave 9 · how a volcano in the sea is drawn: the fx never paint lava or scorch on the water (a decal drapes on
// max(ground, sea), so molten rock past the shore lay flat on the sea), a vent still under the sea boils as steam
// rather than throwing fire, the terrain keeps a finer mesh on steep coasts (a coarse mesh of a cliff rising out of
// the sea drew land where the full-resolution water and shading say sea), and the minimap reads fresh volcanic rock
// as rock, not as pale bare sand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { volcano, lava, dryRadius } from '../../src/render/fx/hazards_fire.js';
import { P } from '../../src/render/fx/presets.js';
import { createChunks, CHUNK_CELLS } from '../../src/render/terrain/chunks.js';
import { basaltShare, hillShade, volcanoMask } from '../../src/ui/hud/minimap.js';
import { WORLD } from '../../src/sim/world.js';

/** A recording fx context over a ground function (the sea at 0). */
function fakeF(ground) {
  const rec = { emits: [], bursts: [], lights: [], scorches: [], splashes: [], decals: [] };
  const decal = (style) => {
    const d = { style, r: 0, a: 0, place(x, z, r) { d.r = r; }, color() {}, color2() {}, params() {}, alpha(a) { d.a = a; } };
    rec.decals.push(d); return d;
  };
  const F = {
    rdt: 0.05, time: 0, night: 0, cam: { x: 0, y: 900, z: 900 },
    ps: { emit: (p) => rec.emits.push(p), burst: (p) => rec.bursts.push(p), throttle: () => 1 },
    sprites: { add() {}, beam() {} },
    lights: { add: (x, y, z, r, g, b, power) => rec.lights.push(power) },
    decals: { acquire: decal, release() {} },
    gy: ground, sea: () => 0,
    sy: (x, z) => Math.max(0, ground(x, z)),
    wet: (x, z) => ground(x, z) <= 0,
    lod: () => 1, far: () => 1, lift: () => 0.5,
    take(o, k, rate, cap = 40) { const a = (o[k] || 0) + rate * F.rdt, n = a | 0; o[k] = a - n; return n > cap ? cap : n; },
    splash: (...a) => rec.splashes.push(a), shake() {}, flash() {},
    scorch: (...a) => rec.scorches.push(a), smoke() {},
  };
  return { F, rec };
}
const deep = () => -40;
const isle = (R) => (x, z) => 60 - Math.hypot(x, z) * (60 / R);   // an island R metres in radius round (0,0)
const H = { x: 0, z: 0, r: 288, power: 1.6, data: {} };
function play(F, frames = 80) { const s = volcano.create(F, H); for (let i = 0; i < frames; i++) { F.time += F.rdt; volcano.update(F, H, s, 1, 0.3); } return s; }

test('dryRadius measures the land round a vent, and is 0 for a vent under the sea', () => {
  assert.equal(dryRadius(fakeF(deep).F, 0, 0, 200), 0);
  const r = dryRadius(fakeF(isle(100)).F, 0, 0, 200);
  assert.ok(r > 85 && r <= 100, `a 100 m island measures ${r.toFixed(0)} m`);
  assert.equal(dryRadius(fakeF(isle(500)).F, 0, 0, 144), 144, 'capped at maxR');
});

test('a vent still under the sea boils as steam: no fountains, fireballs, lava or burning glow', () => {
  const { F, rec } = fakeF(deep);
  const s = play(F);
  assert.equal(rec.bursts.filter((p) => p === P.SPARK).length, 0, 'no lava fountains out of the water');
  assert.equal(rec.emits.filter((p) => p === P.FIREBALL).length, 0, 'no fireballs out of the water');
  assert.equal(s.lavaD.a, 0, 'no molten-rock decal on the sea');
  assert.ok(rec.emits.filter((p) => p === P.SMOKE).length > 20, 'a column of steam');
  assert.ok(rec.splashes.length > 0, 'the water heaves');
});

test('molten rock is painted on the island only, never past its shore', () => {
  for (const R of [40, 90, 400]) {
    const { F, rec } = fakeF(isle(R));
    const s = play(F);
    assert.ok(s.lavaD.a > 0, `R=${R}: the summit glows`);
    assert.ok(s.lavaD.r <= R, `R=${R}: the lava decal (${s.lavaD.r.toFixed(0)} m) stays on the land`);
    assert.ok(rec.bursts.filter((p) => p === P.SPARK).length > 0, `R=${R}: fountains on a dry vent`);
  }
});

test('an eruption that ends in the sea, and a lava flow that runs into it, leave no scorch on the water', () => {
  { const { F, rec } = fakeF(deep); const s = volcano.create(F, H); volcano.end(F, H, s); assert.equal(rec.scorches.length, 0); }
  { const { F, rec } = fakeF(deep); const h = { x: 0, z: 0, r: 18, data: {} }, s = lava.create(F, h); lava.end(F, h, s); assert.equal(rec.scorches.length, 0); assert.ok(rec.emits.length > 0, 'steam instead'); }
  { const { F, rec } = fakeF(isle(300)); const s = volcano.create(F, H); volcano.end(F, H, s); assert.equal(rec.scorches.length, 1, 'a land eruption still scorches'); assert.ok(rec.scorches[0][2] <= 300); }
});

test('a chunk with a steep coast keeps a finer mesh than flat sea at the same distance', () => {
  const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF;
  const height = new Float32Array(G * G).fill(-40);
  // a steep island (60 m over 50 m) in the middle of chunk (2,2); chunk (5,2) stays open sea
  const cx = (2 * CHUNK_CELLS + 24) * C - HALF, cz = cx;
  for (let iz = 0; iz < G; iz++) for (let ix = 0; ix < G; ix++) {
    const d = Math.hypot(ix * C - HALF - cx, iz * C - HALF - cz);
    if (d < 90) height[iz * G + ix] = Math.max(-40, 60 - d * 1.6);
  }
  const world = { grid: G, height, fertility: new Float32Array(G * G), seaLevel: 0, heightVersion: 1 };
  const chunks = createChunks(null);
  chunks.setWorld(world);
  const isleCh = chunks.chunks[2 * 8 + 2], seaCh = chunks.chunks[2 * 8 + 5];
  assert.ok(isleCh.maxY - isleCh.minY < 150, 'not rugged by height range alone');
  // far enough that open sea gets the coarsest level
  const cam = { x: (cx + (5 * CHUNK_CELLS + 24) * C - HALF) / 2, y: 3000, z: -5000 };
  chunks.selectLod(cam, 1, 0);
  assert.equal(seaCh.lod, 3);
  assert.ok(isleCh.lod < 3, `the steep coast keeps LOD ${isleCh.lod}`);
  chunks.dispose();
});

test('the minimap paints the barren ground of a woken volcano as dark rock, and nothing else differently', () => {
  // on a remembered volcano (v = 1): bare ground above the beach is basalt, the beach stays sand, soil stays soil
  assert.ok(basaltShare(80, 0, 1) > 0.95, 'bare rock high on a fresh cone');
  assert.ok(basaltShare(8, 0, 1) > 0.9, 'the low bare flanks too (they were a pale ochre ring)');
  assert.ok(basaltShare(2, 0, 1) < 0.05, 'the beach stays sand');
  assert.equal(basaltShare(30, 0.6, 1), 0, 'fertile ground is not rock');
  // away from any volcano the map is painted exactly as before (natural barren highlands stay ochre and grey rock)
  assert.equal(basaltShare(80, 0, 0), 0);
  // hillshade: the old curve (capped at 1.4), with a lower cap the map uses on basalt so a lit flank stays dark rock
  for (const [dx, dz] of [[3, 3], [-3, -3], [0, 0], [5, 0], [0.1, -0.2]]) {
    assert.equal(hillShade(dx, dz), Math.min(1.4, Math.max(0.5, 0.92 + (-dx * -0.62 - dz * -0.62) * 0.9)), 'unchanged shade');
  }
  assert.ok(hillShade(3, 3, 1.15) <= 1.15, 'a lit basalt flank does not wash to cream');
  // the mask: 1 on the cone, fading out past it, 0 with no volcano
  const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF, out = new Float32Array(G * G);
  assert.equal(volcanoMask({ volcanoes: [] }, out), false);
  assert.equal(volcanoMask({ volcanoes: [{ x: 0, z: 0, r: 160, rs: 170 }] }, out), true);
  const at = (x, z) => out[Math.round((z + HALF) / C) * G + Math.round((x + HALF) / C)];
  assert.equal(at(0, 0), 1); assert.equal(at(150, 0), 1); assert.equal(at(0, 400), 0);
  assert.ok(at(184, 0) > 0 && at(184, 0) < 1, 'fades past the foot');
});
