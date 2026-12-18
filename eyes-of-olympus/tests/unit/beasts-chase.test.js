// A ravaging creature that cannot catch the mortal it is after gives it up for nearer prey, instead of following one
// fleeing citizen out of the city until the defenders cut it down (the bug: a wild dryad ran 190 m after a mortal
// faster than itself and never touched the city). A ravaging dryad also withers the fields and spreads dread.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { WORLD } from '../../src/sim/world.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };

test('a ravager drops a quarry it cannot close on, and lets it be for a while', () => {
  const sim = fresh(), st = sim.state, g = st.civ.center;
  const c = sim.api.spawnCreature('dryad', g.x, g.z, { owner: 'wild', stance: 'ravage' });
  // per target: the distance when the chase began, and the longest time it kept on while falling behind
  let cur = null, worst = 0, gaveUp = 0;
  for (let s = 0; s < 60 * 4 && c.alive; s++) {
    sim.step(0.25);
    const tg = c.target;
    const p = tg && tg.kind === 'person' ? st.people.find((q) => q.id === tg.id) : null;
    if (!p) { cur = null; continue; }
    const dist = Math.hypot(p.x - c.x, p.z - c.z);
    if (!cur || cur.id !== p.id) cur = { id: p.id, best: dist, since: st.time.t };
    else if (dist < cur.best - 2 || dist < 4) { cur.best = dist; cur.since = st.time.t; }   // (within reach: striking, not chasing)
    worst = Math.max(worst, st.time.t - cur.since);
    if (Array.isArray(c.data.shun)) gaveUp = Math.max(gaveUp, c.data.shun.length);
  }
  assert.ok(worst < 9, `kept after one mortal for ${worst.toFixed(1)} s without gaining on it`);
  assert.ok(gaveUp >= 1, 'gave up at least one mortal that outran it');
  // a commanded attack is never given up this way
  const sim2 = fresh(), st2 = sim2.state;
  const d2 = sim2.api.spawnCreature('dryad', g.x, g.z, { owner: 'god', stance: 'guard' });
  const victim = st2.people.find((p) => p.alive && p.civId === 0 && Math.hypot(p.x - g.x, p.z - g.z) > 40);
  d2.data.cmd = { kind: 'person', id: victim.id };
  for (let s = 0; s < 20 * 4; s++) sim2.step(0.25);
  assert.ok(!d2.data.shun, 'an order from the god is not dropped for want of speed');
});

test('a ravaging dryad withers the fields about her and fills the mortals near her with dread', () => {
  const sim = fresh(), st = sim.state, w = st.world, g = st.civ.center;
  const G = w.grid, C = WORLD.CELL;
  const cell = (x, z) => Math.round((z + WORLD.HALF) / C) * G + Math.round((x + WORLD.HALF) / C);
  // the same mortals before and after (they may run from her, so they are counted by who they are, not where)
  const ids = new Set(st.people.filter((p) => p.alive && p.civId === 0 && Math.hypot(p.x - g.x, p.z - g.z) < 40).map((p) => p.id));
  const near = () => st.people.filter((p) => p.alive && ids.has(p.id));
  assert.ok(ids.size > 0, 'mortals stand where she rises');
  const f0 = w.fertility[cell(g.x, g.z)], fear0 = near().reduce((a, p) => a + p.fear, 0) / Math.max(1, near().length);
  const c = sim.api.spawnCreature('dryad', g.x, g.z, { owner: 'wild', stance: 'ravage' });
  // hold her where she was raised, so only her presence is measured
  for (let s = 0; s < 8 * 4; s++) { c.x = g.x; c.z = g.z; sim.step(0.25); }
  const f1 = w.fertility[cell(g.x, g.z)], P = near(), fear1 = P.reduce((a, p) => a + p.fear, 0) / Math.max(1, P.length);
  assert.ok(f1 < f0 || f0 === 0, `the soil withered (${f0.toFixed(3)} -> ${f1.toFixed(3)})`);
  assert.ok(fear1 > fear0, `dread rose (${fear0.toFixed(1)} -> ${fear1.toFixed(1)})`);
});
