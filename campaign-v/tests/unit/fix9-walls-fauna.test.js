// Fix 9 · walls (sim): a standing ring wall stops wild land animals as it stops walkers. Wolves sent on a raid against
// a walled city reach the wall and wait there or go round to an opening; none steps through the masonry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import * as W from '../../src/sim/civ/walls.js';
import { beastRaid } from '../../src/sim/living/fauna.js';

test('wolves raiding a stone-walled city never walk through the standing wall', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 4242, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(2);
  const st = sim.state;
  const wall = st.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && !b.data.out);
  assert.ok(wall, 'the city has a wall');
  const R = wall.data.radius;
  // the pack is set down (snapped to the nearest land) 50 m outside the wall, between two gates (on seed 4242 the raid from there runs at the
  // wall itself; from most other bearings the pack is driven off before it gets there)
  const a = Math.PI / 2 + 0.2, g = Math.min(...wall.data.gates.map((q) => Math.abs(W.angDiff(q, a)))) * R;
  assert.ok(g > 40, `that stretch is ${g.toFixed(0)} m from the nearest gate`);
  const sx = wall.x + Math.sin(a) * (R + 50), sz = wall.z + Math.cos(a) * (R + 50);
  const pack = beastRaid(sim, 'wolf', sx, sz, 5, 120);
  assert.ok(pack.length >= 3, 'the pack was spawned');
  // no point of a wolf's step lies in the masonry where the wall stands (solidDepth: the sim's solid band, which
  // fix9-walls-sim-band checks against everything the renderer draws standing on the land)
  const bad = [];
  let nearWall = 0;
  for (let i = 0; i < 60 / 0.25; i++) {
    const prev = pack.map((f) => [f.x, f.z]);
    sim.step(0.25);
    const rg = W.wallRing(st, wall.id);
    pack.forEach((f, j) => {
      if (!f.alive) return;
      const r1 = Math.hypot(f.x - wall.x, f.z - wall.z);
      for (let k = 1; k <= 8; k++) {
        const x = prev[j][0] + ((f.x - prev[j][0]) * k) / 8, z = prev[j][1] + ((f.z - prev[j][1]) * k) / 8;
        if (W.solidDepth(rg, x, z) > 0.05) { bad.push({ id: f.id, t: st.time.t, r: +(r1 - R).toFixed(2) }); break; }
      }
      if (Math.abs(r1 - R) < 12) nearWall++;
    });
  }
  assert.deepEqual(bad, [], 'a wolf walked through the standing wall');
  assert.ok(nearWall > 0, 'the pack did reach the wall');
});
