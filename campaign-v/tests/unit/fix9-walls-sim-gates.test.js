// Fix 9 · walls (sim): gates where the roads cross, shared by the sim and the renderer; the sim's model of a ring wall
// mirrors what is drawn (gate towers and their passage, build front quantised to 1/16, shore, breaches); the way round
// a wall goes through an opening and never through a standing stretch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, heightAt } from '../../src/sim/world.js';
import * as W from '../../src/sim/civ/walls.js';
import { gateAngles as renderGates } from '../../src/render/structures/walls.js';

const TAU = Math.PI * 2;
const crossing = (cx, cz, R, a) => ({ ax: cx + Math.sin(a) * (R - 30), az: cz + Math.cos(a) * (R - 30), bx: cx + Math.sin(a) * (R + 30), bz: cz + Math.cos(a) * (R + 30), tier: 1 });

test('every road that crosses the ring has a gate within reach (no 0.3 rad merge, no cap of 6)', () => {
  const R = 235, b = { id: 1, type: 'stone_wall', x: 0, z: 0, rot: 0, data: { radius: R } };
  const angs = [0, 10, 20, 30, 40, 50, 60, 70, 180].map((d) => (d * Math.PI) / 180);
  const gates = W.gateAngles(b, angs.map((a) => crossing(0, 0, R, a)));
  for (const a of angs) {
    const off = Math.min(...gates.map((g) => Math.abs(W.angDiff(g, a)))) * R;
    assert.ok(off <= W.GATE_MERGE + 1, `the road crossing at ${((a * 180) / Math.PI).toFixed(0)}° is ${off.toFixed(0)} m from the nearest gate`);
  }
});

test('a big ring is never one long blank face: gates at least every quarter turn', () => {
  for (const R of [80, 235, 320]) {
    const b = { id: 1, type: 'great_wall', x: 0, z: 0, rot: 0, data: { radius: R } };
    const gates = W.gateAngles(b, [crossing(0, 0, R, 1)]).map((a) => ((a % TAU) + TAU) % TAU).sort((p, q) => p - q);
    const limit = Math.PI / 2 + 0.06;
    for (let i = 0; i < gates.length; i++) {
      const gap = (i + 1 < gates.length ? gates[i + 1] : gates[0] + TAU) - gates[i];
      assert.ok(gap <= limit, `R ${R}: ${(gap * R).toFixed(0)} m of wall without a gate`);
    }
    assert.ok(gates.some((g) => Math.abs(W.angDiff(g, 1)) < 0.011), 'the road keeps its gate');
  }
});

test('the renderer draws its gates with the sim\'s own function', () => {
  assert.equal(renderGates, W.gateAngles);
});

/** A wall on dry, gently rolling ground in a generated world (searched once). */
function dryWall(type, R) {
  const world = generateWorld(7), sea = world.seaLevel;
  for (let gx = -900; gx <= 900; gx += 60) for (let gz = -900; gz <= 900; gz += 60) {
    let ok = true;
    for (let k = 0; k < 64 && ok; k++) { const a = (k / 64) * TAU; for (const r of [R - 12, R, R + 12]) if (heightAt(world, gx + Math.sin(a) * r, gz + Math.cos(a) * r) < sea + 1) ok = false; }
    if (!ok) continue;
    const b = { id: 7, type, civId: 0, x: gx, z: gz, rot: 0, seed: 123, status: 'active', progress: 1, hp: 2200, maxHp: 2200, data: { radius: R } };
    return { world, b, st: { world, buildings: [b], roads: [], time: { t: 0 } } };
  }
  throw new Error('no dry ground for a test wall');
}

test('the sim model mirrors the drawing: gate passage open, gate towers and curtain standing, build front by 1/16', () => {
  const { b, st } = dryWall('stone_wall', 150);
  let ring = W.wallRing(st, b.id);
  assert.ok(ring && ring.gates.length >= 4);
  const ga = ring.gates[0], R = ring.R, S = W.WALL_SPEC.stone_wall;
  assert.equal(W.standsAt(ring, ga), false, 'the passage between the leaves is open');
  assert.equal(W.standsAt(ring, ga + (S.gateW / 2 + 1.5) / R), true, 'beside the passage stand the gate towers');
  const mid = ga + Math.PI / 4;
  assert.equal(W.standsAt(ring, mid), true, 'the curtain between gates stands');
  // under construction: the front has passed the first fifth, not the last
  b.status = 'site'; b.progress = 0.5; st.time.t = 1;
  ring = W.wallRing(st, b.id);
  assert.equal(W.standsAt(ring, ring.start + 0.15 * TAU), true, 'built stretch stands');
  assert.equal(W.standsAt(ring, ring.start + 0.8 * TAU), false, 'unbuilt stretch is open');
  const closed = Array.from(ring.closed);
  b.progress = 0.52; st.time.t = 2;                       // the same 1/16 step as drawn: the same wall
  assert.deepEqual(Array.from(W.wallRing(st, b.id).closed), closed);
  // a ruin: the renderer's hash leaves gaps and low rubble
  b.status = 'ruin'; st.time.t = 3;
  ring = W.wallRing(st, b.id);
  // (sampled along the wall: a ruin's stretches rise and fall from station to station, low enough to climb in places)
  const n = 2000;
  let open = 0;
  for (let k = 0; k < n; k++) if (!W.standsAt(ring, (k / n) * TAU)) open++;
  assert.ok(open > n * 0.1 && open < n * 0.9, `a ruin has gaps (${open} of ${n} sampled points open)`);
});

test('a battered section becomes a breach mortals walk through; mended whole, it closes', () => {
  const { b, st } = dryWall('stone_wall', 150);
  const a = 1.0, x = b.x + Math.sin(a) * 150, z = b.z + Math.cos(a) * 150;
  st.time.t = 1;
  assert.equal(W.standsAt(W.wallRing(st, b.id), a), true);
  let opened = false;
  for (let i = 0; i < 100 && !opened; i++) opened = W.wallDamage(b, x, z, 20);
  assert.ok(opened, 'the section broke');
  assert.equal(W.openBreaches(b).length, 1);
  st.time.t = 2;
  assert.equal(W.standsAt(W.wallRing(st, b.id), a), false, 'the breach is open');
  assert.equal(W.standsAt(W.wallRing(st, b.id), a + 20 / 150), true, 'the wall beside it stands');
  b.hp = b.maxHp * 0.5;
  for (let i = 0; i < 40 && b.data.breaches; i++) W.wallMend(b, x, z, 30);
  assert.equal(b.data.breaches, undefined, 'mended whole');
  st.time.t = 3;
  assert.equal(W.standsAt(W.wallRing(st, b.id), a), true);
});

/** Walk a point at 1 m a step toward its target, asking wallWay each step like stepMove does. */
function walk(st, e, tx, tz, steps = 3000) {
  const crossings = [];
  for (let i = 0; i < steps; i++) {
    const way = W.wallWay(st, e, e, tx, tz);
    const gx = way ? way.x : tx, gz = way ? way.z : tz, d = Math.hypot(gx - e.x, gz - e.z);
    if (!way && d < 1) return { arrived: true, crossings };
    if (way && way.blocked) return { arrived: false, crossings, blocked: true };
    const k = Math.min(1, d) / (d || 1), nx = e.x + (gx - e.x) * k, nz = e.z + (gz - e.z) * k;
    assert.equal(W.wallBlocks(st, e.x, e.z, nx, nz), false, `step ${i} would go through the standing wall`);
    const ring = W.wallRings(st)[0], s0 = Math.hypot(e.x - ring.cx, e.z - ring.cz) < ring.R, s1 = Math.hypot(nx - ring.cx, nz - ring.cz) < ring.R;
    if (s0 !== s1) crossings.push(Math.atan2((e.x + nx) / 2 - ring.cx, (e.z + nz) / 2 - ring.cz));
    e.x = nx; e.z = nz;
  }
  return { arrived: false, crossings };
}

test('the way out goes through a gate, the way round stays outside, and no step passes through the wall', () => {
  const { b, st } = dryWall('stone_wall', 150);
  const ring = W.wallRing(st, b.id), a = ring.gates[0] + Math.PI / 4;   // straight across a standing stretch
  assert.equal(W.standsAt(ring, a), true);
  // inside → outside
  const e = { id: 1, x: b.x + Math.sin(a) * 120, z: b.z + Math.cos(a) * 120 };
  const out = walk(st, e, b.x + Math.sin(a) * 190, b.z + Math.cos(a) * 190);
  assert.ok(out.arrived, 'got out');
  assert.equal(out.crossings.length, 1);
  assert.ok(ring.pass.some((p) => Math.abs(W.angDiff(p.a, out.crossings[0])) < p.h), 'through a gate passage');
  // outside → outside across the ring: round the outside, never in and out
  const e2 = { id: 2, x: b.x + Math.sin(a) * 170, z: b.z + Math.cos(a) * 170 };
  const round = walk(st, e2, b.x + Math.sin(a + 1.4) * 170, b.z + Math.cos(a + 1.4) * 170);
  assert.ok(round.arrived, 'got round');
  for (const c of round.crossings) assert.ok(ring.pass.some((p) => Math.abs(W.angDiff(p.a, c)) < p.h), 'any crossing is by a gate');
  // the old way: nothing in the sim knew of the wall, so the straight line was walked through it
  assert.ok(W.firstCut(W.wallRings(st), b.x + Math.sin(a) * 120, b.z + Math.cos(a) * 120, b.x + Math.sin(a) * 190, b.z + Math.cos(a) * 190), 'the straight way is cut');
});
