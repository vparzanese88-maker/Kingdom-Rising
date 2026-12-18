// Fix 9 · walls (sim): in a real city every mortal (citizens, soldiers, traders, raiders), every god-ordered creature and
// every wild ravager crosses a ring wall only where it is open (a gate passage, a breach, an unbuilt span, the shore);
// a war band far from a gate breaks a section and goes in by the breach; a save mid-detour loads and runs identically;
// the council keeps its works off the wall line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import * as W from '../../src/sim/civ/walls.js';
import { siteOk, wallRadiusFor } from '../../src/sim/civ/plan.js';
import { clearRing } from '../../src/sim/civ/council.js';
import { createBuilding } from '../../src/sim/civ/buildings.js';
import { createParty, startJourney } from '../../src/sim/living/walkers.js';
import { heightAt } from '../../src/sim/world.js';
import '../../src/sim/living/rivals.js';

function city(seed, age) {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(age);
  const wall = sim.state.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && !b.data.out);
  assert.ok(wall, 'the city has a wall');
  return { sim, st: sim.state, wall };
}
/** Step the world, checking every mover's every step against the wall as it stood before the step. */
function watch(sim, seconds, movers) {
  const st = sim.state, bad = [], seen = { citizen: 0, foreign: 0, creature: 0 };
  const prev = new Map();
  const sideOf = (rings, e) => (rings.length ? Math.hypot(e.x - rings[0].cx, e.z - rings[0].cz) < rings[0].R : false);
  for (let i = 0; i < seconds / 0.25; i++) {
    const rings = W.wallRings(st);
    for (const e of movers(st)) prev.set(e, [e.x, e.z, sideOf(rings, e)]);
    sim.step(0.25);
    for (const [e, [x, z, s0]] of prev) {
      if (!(e.alive ?? true)) continue;
      if (rings.length && W.firstCut(rings, x, z, e.x, e.z, 0, 1)) bad.push({ id: e.id, kind: e.civId === 0 ? 'citizen' : e.type || 'foreign', t: st.time.t });
      if (s0 !== sideOf(rings, e)) seen[e.civId === 0 ? 'citizen' : e.type ? 'creature' : 'foreign']++;
    }
    prev.clear();
  }
  return { bad, seen };
}

test('a stone-walled city: citizens and caravans go in and out all day, only where the wall is open', () => {
  const { sim, st, wall } = city(4242, 2);
  const rv = st.rivals.find((r) => r.alive);
  const a = Math.atan2(rv.x - wall.x, rv.z - wall.z), sx = wall.x + Math.sin(a) * (wall.data.radius + 120), sz = wall.z + Math.cos(a) * (wall.data.radius + 120);
  const tp = createParty(sim, 'trade', rv.id, sx, sz, { rivalId: rv.id, home: { x: sx, z: sz }, data: { n: 4, purpose: 'trade', name: rv.name, speed: 2.3, returnSpeed: 2.3, arriveR: 9, sea: false } });
  const mk = st.buildings.find((b) => b.type === 'market' && b.civId === 0) || st.civ.center;
  assert.ok(startJourney(sim, tp, { x: mk.x, z: mk.z }));
  const { bad, seen } = watch(sim, 150, (s) => s.people.filter((p) => p.alive));
  assert.deepEqual(bad, [], 'someone walked through the standing wall');
  assert.ok(seen.citizen >= 10, `the town does go in and out (${seen.citizen} crossings)`);
  assert.ok(seen.foreign >= 1, 'the caravan came in by a gate');
});

test('a war band far from any gate breaks a section of the wall and goes in by the breach', () => {
  const { sim, st, wall } = city(4242, 2);
  const rv = st.rivals.find((r) => r.alive), R = wall.data.radius;
  // the band comes at the wall where it is furthest from any gate, over dry land (a fixed bearing from the rival's
  // town came within 31 m of a gate, about the 40 m the band will walk round to an opening rather than break in)
  const w = st.world, dry = (a, r) => heightAt(w, wall.x + Math.sin(a) * r, wall.z + Math.cos(a) * r) > w.seaLevel + 0.5;
  let a = 0, far = 0;
  for (let k = 0; k < 126; k++) {
    const b = k * 0.05, g = Math.min(...wall.data.gates.map((q) => Math.abs(W.angDiff(q, b)))) * R;
    if (g > far && [R - 30, R, R + 60, R + 200, R + 350].every((r) => dry(b, r))) { far = g; a = b; }
  }
  assert.ok(far > 80, `a stretch of wall ${far.toFixed(0)} m from the nearest gate`);
  const sx = wall.x + Math.sin(a) * (R + 350), sz = wall.z + Math.cos(a) * (R + 350);
  const rp = createParty(sim, 'raid', rv.id, sx, sz, { rivalId: rv.id, home: { x: sx, z: sz }, data: { n: 34, name: rv.name, gear: 1, loot: {}, lootN: 0, lootCap: 108, dead: 0, godKills: 0, torched: 0, maxTorch: 3, speed: 3.0, returnSpeed: 3.3, arriveR: (st.civ.radius || 60) + 55, thinkT: 0, war: true, sea: false } });
  assert.ok(startJourney(sim, rp, st.civ.center));
  const { bad } = watch(sim, 240, (s) => s.people.filter((p) => p.alive));
  assert.deepEqual(bad, [], 'someone walked through the standing wall');
  const open = W.openBreaches(wall);
  assert.equal(open.length, 1, 'one breach was battered open');
  assert.ok(wall.hp < wall.maxHp, 'the wall itself took the blows');
  const ring = W.wallRing(st, wall.id);
  assert.equal(W.standsAt(ring, open[0].a), false, 'the breach is open to the feet');
});

test('creatures: a ravager breaks the wall or comes by a gate; the god\'s ordered host walks in by the gates; giants step over', () => {
  const { sim, st, wall } = city(777, 2);
  const R = wall.data.radius, cx = wall.x, cz = wall.z;
  const host = [];
  for (const [type, ang] of [['centaur', 1.3], ['cerberus', 2.2], ['dryad', 3.1], ['spartos', 0.4]]) {
    const c = sim.api.spawnCreature(type, cx + Math.sin(ang) * (R + 40), cz + Math.cos(ang) * (R + 40), { owner: 'god' });
    sim.api.commandCreature(c.id, { x: cx + Math.sin(ang + 3) * R * 0.4, z: cz + Math.cos(ang + 3) * R * 0.4 });
    host.push(c);
  }
  sim.api.spawnCreature('minotaur', cx + Math.sin(5.8) * (R + 60), cz + Math.cos(5.8) * (R + 60), { owner: 'wild', stance: 'ravage' });
  const { bad } = watch(sim, 120, (s) => s.creatures.filter((c) => c.alive));
  assert.deepEqual(bad, [], 'a creature walked through the standing wall');
  const inside = host.filter((c) => c.alive && Math.hypot(c.x - cx, c.z - cz) < R);
  assert.ok(inside.length >= 2, `the ordered host got in (${inside.length} of ${host.length})`);
  // a cyclops (11 m) steps over a 7 m wall: giants keep their exemption
  const ring = W.wallRings(st)[0];
  assert.equal(W.firstCut([ring], cx + Math.sin(ring.gates[0] + 0.3) * (R - 20), cz + Math.cos(ring.gates[0] + 0.3) * (R - 20), cx + Math.sin(ring.gates[0] + 0.3) * (R + 20), cz + Math.cos(ring.gates[0] + 0.3) * (R + 20), 11), null);
});

test('a save in the middle of a way round a wall loads and runs on identically', () => {
  const { sim, st } = city(4242, 2);
  let n = 0;
  for (let i = 0; i < 4 * 120 && n < 3; i++) { sim.step(0.25); n = st.people.filter((p) => p.alive && Array.isArray(p.wv)).length; }
  assert.ok(n >= 3, 'people are on their way round the wall');
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = new Simulation(); sim2.load(JSON.parse(JSON.stringify(snap)));
  const sim1 = sim;                                       // the saved run goes on; its copy is loaded from the save
  for (let i = 0; i < 4 * 40; i++) { sim1.step(0.25); sim2.step(0.25); }
  const a = JSON.stringify(sim1.serialize()), b = JSON.stringify(sim2.serialize());
  assert.equal(a, b);
  const sx = JSON.parse(a);
  assert.ok(sx.rest.people.some((p) => Array.isArray(p.wv)), 'the ways round are saved with the walkers');
});

test('the council keeps its works off the wall line', () => {
  const { sim, st, wall } = city(4242, 2);
  const R = wall.data.radius, a = 0.7;
  // nothing is sited across the wall
  assert.equal(siteOk(sim, wall.x + Math.sin(a) * R, wall.z + Math.cos(a) * R, 6), false);
  // a field whose corner reaches the line is swept away with the rest (the whole footprint, turned any way)
  const def = BUILDING_BY_ID.farm, half = 0.5 * Math.hypot(def.w, def.d);
  const d = R + 0.5 * Math.max(def.w, def.d) + 4;                          // outside the old 0.5·max(w, d) + 3 test
  assert.ok(d - R < half + W.WALL_SPEC[wall.type].th / 2 + 3);
  const f = createBuilding(sim, 'farm', wall.x + Math.sin(a) * d, wall.z + Math.cos(a) * d, { complete: true, rot: 0.8 });
  clearRing(sim, wall);
  assert.equal(st.buildings.includes(f), false, 'the field under the wall was cleared');
  // a work standing on the line of a new wall pushes the line out round it
  const R0 = wallRadiusFor(sim, 'great_wall');
  const h = createBuilding(sim, 'smithy', st.civ.center.x + Math.sin(2) * R0, st.civ.center.z + Math.cos(2) * R0, { complete: true });
  const R1 = wallRadiusFor(sim, 'great_wall'), hd = BUILDING_BY_ID.smithy;
  assert.ok(R1 >= R0 + 0.5 * Math.hypot(hd.w, hd.d), `the line moved out past the smithy (${R0} → ${R1})`);
  assert.ok(st.buildings.includes(h));
});
