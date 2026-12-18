// Fix wave 9 (repair) · what the first volcano-in-the-sea fix got wrong: a cast by the rim of the world moved the vent
// a quarter of a kilometre from where the player aimed (onto another coast); the god's terrain brushes started moving
// and killing sea creatures "in an eruption"; the minimap repainted every mountain on the map as grey rock and still
// drew the new island's low flanks as a pale ochre ring; each eruption tick settled and re-gridded half a kilometre of
// ground; and the cast itself threw a land dust burst off open water.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt, sculpt, volcanoPlan, volcanoSite, VOLCANO_SITE, WORLD, generateWorld } from '../../src/sim/world.js';
import { createCasts } from '../../src/render/fx/casts.js';
import { P } from '../../src/render/fx/presets.js';

const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
let base = null;
function world(rank = 1) {
  if (!base) {
    const b = new Simulation(); b.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); b.debug.unlockAll(); run(b, 10);
    base = b.serialize();
  }
  const sim = new Simulation(); sim.load(JSON.parse(JSON.stringify(base)));
  if (rank > 1) { const P2 = sim.state.god.powers; P2.volcano = { ...(P2.volcano || {}), rank }; }
  return sim;
}

test('a volcano cast by the rim of the world erupts within half its ring of the aim, and still makes an island', () => {
  for (const [rank, at] of [[5, { x: 1440, z: 776 }], [1, { x: 1440, z: 776 }], [5, { x: 1338, z: -1350 }], [1, { x: -1300, z: -300 }]]) {
    const sim = world(rank), w = sim.state.world;
    assert.equal(sim.castPower('volcano', at).ok, true);
    const h = sim.state.hazards.find((v) => v.kind === 'volcano');
    const moved = Math.hypot(h.x - at.x, h.z - at.z);
    assert.ok(moved <= VOLCANO_SITE.MOST * h.r + 1e-6, `rank ${rank} at (${at.x}, ${at.z}): the vent moved ${moved.toFixed(0)} m (ring ${h.r} m; the first fix moved it 276 m)`);
    run(sim, 100);
    let peak = -Infinity;
    for (let d = 0; d <= 160; d += 8) for (let a = 0; a < 16; a++) peak = Math.max(peak, heightAt(w, h.x + Math.cos(a * 0.39) * d, h.z + Math.sin(a * 0.39) * d));
    assert.ok(peak > w.seaLevel + 45, `rank ${rank} at (${at.x}, ${at.z}): an island ${peak.toFixed(0)} m high`);
  }
  // inland a cast never moves
  assert.deepEqual(volcanoSite(-974.57, 301.03, 180), { x: -974.57, z: 301.03 });
});

test('by the rim the plan shrinks the whole mountain rather than squeezing it into a cliff', () => {
  const w = generateWorld(7);
  const near = volcanoPlan(w, 1296, 776, 240, 346), open = volcanoPlan(w, 600, 1000, 240, 346);
  assert.ok(near.top < open.top && near.rc < open.rc, 'smaller by the rim');
  assert.ok(near.sx <= VOLCANO_SITE.SQUEEZE + 1e-9 && near.sz <= VOLCANO_SITE.SQUEEZE + 1e-9, `squeeze ${near.sx.toFixed(2)} / ${near.sz.toFixed(2)}`);
});

test('the world remembers its volcanoes, and a save keeps them', () => {
  const sim = world();
  assert.equal((sim.state.world.volcanoes || []).length, 0);
  sim.castPower('volcano', { x: -974.57, z: 301.03 }); run(sim, 5);
  const vs = sim.state.world.volcanoes;
  assert.equal(vs.length, 1);
  assert.ok(vs[0].r > 100 && Math.abs(vs[0].x + 975) < 2, JSON.stringify(vs[0]));
  const copy = new Simulation(); copy.load(JSON.parse(JSON.stringify(sim.serialize())));
  assert.deepEqual(copy.state.world.volcanoes, vs);
});

test('an eruption step stays cheap: the dirty rect grows with the mountain instead of covering its whole reach at once', () => {
  const w = generateWorld(7), x = 1279, z = -1282;
  const plan = volcanoPlan(w, x, z, 150, 216);
  const first = sculpt(w, x, z, plan.reach, 'volcano', 0.05, plan);
  const span = (r) => (r ? Math.max(r.x1 - r.x0, r.z1 - r.z0) : 0);
  assert.ok(span(first) < plan.reach, `5% grown: rect ${span(first)} m across (reach ${plan.reach.toFixed(0)} m)`);
  const v = w.heightVersion;
  assert.equal(sculpt(w, x, z, plan.reach, 'volcano', 0.05, plan), null, 'nothing more to raise at the same share');
  assert.equal(w.heightVersion, v);
  const done = sculpt(w, x, z, plan.reach, 'volcano', 1, plan);
  assert.ok(span(done) > span(first), 'the full mountain dirties more');
});

test('the god\'s brushes leave sea creatures alone (only an eruption moves or kills them)', () => {
  const sim = world(), w = sim.state.world, at = { x: -974.57, z: 301.03 };
  const r = sim.api.spawnCreature('kraken', at.x, at.z, { owner: 'wild', count: 1 });
  const k = Array.isArray(r) ? r[0] : r;
  assert.ok(k && k.alive, 'a kraken in the shallows');
  let jump = 0;
  for (let i = 0; i < 40; i++) {
    const x0 = k.x, z0 = k.z;
    sim.castPower('raise', at, { phase: i ? 'hold' : 'start', dt: 0.1, scale: 1 }); sim.step(0.1);
    jump = Math.max(jump, Math.hypot(k.x - x0, k.z - z0));
  }
  assert.ok(jump < 8, `the brush did not carry the kraken off (largest step ${jump.toFixed(1)} m)`);
  sim.castPower('raise', at, { phase: 'end', dt: 0 });
  assert.ok(heightAt(w, at.x, at.z) > w.seaLevel - 3, 'the brush raised the ground under it');
  assert.equal(k.alive, true, 'not killed by a brush');
  assert.ok(!(sim.state.log || []).some((e) => /eruption/i.test(JSON.stringify(e))), 'no eruption death logged');
});

test('a volcano cast on water splashes and steams; on land it throws dust', () => {
  const calls = [];
  const rec = (name) => (...a) => { calls.push([name, ...a]); };
  const ps = { emit: rec('emit'), burst: rec('burst'), throttle: () => 1 };
  const mk = (wet) => new Proxy({ ps, time: 0, focusX: 0, focusZ: 0 }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'wet') return () => wet;
      if (k === 'sy' || k === 'sea') return () => 0;
      if (k === 'far' || k === 'lod') return () => 1;
      return rec(String(k));
    },
  });
  for (const wet of [true, false]) {
    calls.length = 0;
    const casts = createCasts(mk(wet), null);
    casts.power({ powerId: 'volcano', x: 100, z: 100, y: 0, radius: 180 });
    const names = calls.map((c) => c[0]);
    if (wet) {
      assert.ok(names.includes('splash'), 'a splash');
      assert.ok(calls.some((c) => c[0] === 'emit' && c[1] === P.SMOKE), 'a burst of steam');
      assert.ok(!names.includes('dustBurst'), 'no dust off the sea');
    } else {
      assert.ok(names.includes('dustBurst') && !names.includes('splash'), 'dust on land');
    }
  }
});
