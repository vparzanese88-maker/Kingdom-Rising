// Fix 9 · walls (sim), second round: a ring wall is as thick to the feet as it is drawn.
//  · the masonry is solid across its whole thickness (curtain with its batter, gate bastions and towers, wall towers):
//    every piece the renderer stands on the land lies inside the sim's solid band;
//  · what is drawn 1.2 m high or more stops a walker (a build front or a ruin is low enough to climb only where it is);
//  · the ways round and through a wall never step into the masonry, and a goal in it is reached at its face;
//  · nobody stays inside a wall that rose round them;
//  · the town's roads go through the gates, the gates stay put while the wall stands, an old save gets them computed;
//  · the wall line moves the least it takes to clear a work on it (in or out: walls.js wallReach + WALL_CLEAR);
//  · the model follows any change of the roads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../../src/render/structures/kit.js';
import { buildCustomModel } from '../../src/render/structures/walls.js';
import { WORLD, generateWorld, heightAt } from '../../src/sim/world.js';
import { Simulation } from '../../src/sim/sim.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { wallRadiusFor, townRadius } from '../../src/sim/civ/plan.js';
import { createBuilding } from '../../src/sim/civ/buildings.js';
import * as W from '../../src/sim/civ/walls.js';

const TAU = Math.PI * 2, GATES = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];

/** A flat world 300 m up (sea at 0). */
function flatWorld() {
  const G = WORLD.GRID;
  return { grid: G, cell: WORLD.CELL, height: new Float32Array(G * G).fill(300), seaLevel: 0 };
}
/** A finished wall of `type` and radius R at the origin of world `world`, with the gates given (stored as a wall keeps them). */
function wallState(world, type, R, gates = GATES, extra = {}) {
  const b = { id: 7, type, civId: 0, x: 0, z: 0, rot: 0, seed: 11, status: 'active', progress: 1, hp: 2200, maxHp: 2200, data: { radius: R, gates: gates.slice() }, ...extra };
  return { b, st: { world, buildings: [b], roads: [], people: [], time: { t: 0 } } };
}

/** The footprints the renderer stands on the land (boxes' bottom corners, lathes' feet; not the arch over the passage). */
function groundFootprints(world, o) {
  const P = Kit.prototype, saved = { _box: P._box, lathe: P.lathe }, out = [];
  P._box = function (mat, x, y, z, w, h, d, op) {
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], bot = C.map(([u, v]) => this.pt(x + (u * w) / 2, y, z + (v * d) / 2));
    if (Math.min(...bot.map((q) => q[1])) < 300.5) out.push({ mat, pts: bot });
    return saved._box.call(this, mat, x, y, z, w, h, d, op);
  };
  P.lathe = function (mat, x, y, z, prof, seg, op) {
    let lo = Infinity; for (let j = 0; j < prof.length / 2; j++) if (prof[j * 2] > 1e-6) lo = Math.min(lo, prof[j * 2 + 1]);
    const pts = [];
    for (let j = 0; j < prof.length / 2; j++) if (prof[j * 2] > 1e-6 && prof[j * 2 + 1] === lo) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU, r = prof[j * 2]; pts.push(this.pt(x + Math.sin(a) * r, y + lo, z + Math.cos(a) * r)); }
    if (pts.length && Math.min(...pts.map((q) => q[1])) < 300.5) out.push({ mat, pts });
    return saved.lathe.call(this, mat, x, y, z, prof, seg, op);
  };
  try { buildCustomModel('ring', world, { x: 0, z: 0, seed: 11 }, { gates: GATES, seed: 11, accent: 0xc9b27a, progress: 1, ruin: false, soot: 0, ...o }); }
  finally { Object.assign(P, saved); }
  return out;
}

test('everything drawn standing on the land is solid to the feet: curtain, gate towers and leaves, wall towers', () => {
  const world = flatWorld();
  for (const type of ['palisade', 'stone_wall', 'great_wall']) {
    const R = 110, { st } = wallState(world, type, R), ring = W.wallRing(st, 7);
    const feet = groundFootprints(world, { type, radius: R });
    assert.ok(feet.length > 20, `${type}: pieces traced`);
    const bad = [], gh = W.gateHalf(type, R);
    for (const f of feet) {
      let cx = 0, cz = 0; for (const q of f.pts) { cx += q[0] / f.pts.length; cz += q[2] / f.pts.length; }
      // (the palisade's stakes are drawn on into a gate's opening up to the first station in it: a drawing slip the
      // renderer is to clip, not wall the sim should copy into the passage)
      if (type === 'palisade' && f.mat === 'wood' && GATES.some((g) => Math.abs(W.angDiff(g, Math.atan2(cx, cz))) < gh)) continue;
      for (const q of f.pts) {
        const x = q[0] + (cx - q[0]) * 0.02, z = q[2] + (cz - q[2]) * 0.02;   // a hair inside the piece
        if (!(W.solidDepth(ring, x, z) > 0)) bad.push(`${f.mat} at r ${(Math.hypot(x, z) - R).toFixed(2)} m, ${((Math.atan2(x, z) * 180) / Math.PI).toFixed(1)}°`);
      }
    }
    assert.deepEqual(bad.slice(0, 8), [], `${type}: ${bad.length} drawn foot points the sim lets people walk into`);
    // and the curtain's full thickness with its batter (both faces), the old zero-thickness line could not stop anyone in it
    const S = W.WALL_SPEC[type], segOf = (x) => Math.floor((((x - ring.start) % TAU + TAU) % TAU) / TAU * ring.N);
    let mid = Math.PI / 4;
    while (ring.bo[segOf(mid)] > W.FOOT[type].wall[1] + 1e-3 || ring.closed[segOf(mid)] !== 1) mid += 0.01;   // plain curtain
    for (const r of [R - S.th / 2 + 0.05, R, R + S.th / 2 - 0.05]) assert.ok(W.solidDepth(ring, Math.sin(mid) * r, Math.cos(mid) * r) > 0, `${type}: inside the curtain at r ${(r - R).toFixed(2)}`);
    assert.equal(W.solidDepth(ring, Math.sin(mid) * (R + S.th / 2 + 1.6), Math.cos(mid) * (R + S.th / 2 + 1.6)), 0, `${type}: clear in front of the wall`);
    // the passage between the gate's leaves is open right through
    for (const r of [R - 6, R - 2, R, R + 2, R + 6]) assert.equal(W.solidDepth(ring, 0, r), 0, `${type}: the gate passage at r ${r - R}`);
  }
});

test('what is drawn 1.2 m high or more stops a walker; a lower ramp of a build front or a ruin is climbed', () => {
  const world = flatWorld(), R = 150, { b, st } = wallState(world, 'stone_wall', R);
  b.status = 'site'; b.progress = 0.5;
  const ring = W.wallRing(st, 7), N = ring.N, p = 0.5, S = W.WALL_SPEC.stone_wall;
  // the drawn height at station i is S.h · (p·1.12 − i/N)/0.12 on the front; find stations drawn 2 m and 0.7 m high
  const fAt = (u) => Math.max(0, Math.min(1, (p * 1.12 - u) / 0.12));
  const uFor = (h) => p * 1.12 - (h / S.h) * 0.12;
  for (const [h, stands] of [[2.0, true], [3.0, true], [0.7, false]]) {
    const u = uFor(h), a = ring.start + u * TAU;
    assert.ok(Math.abs(fAt(u) * S.h - h) < 1e-6);
    assert.equal(W.standsAt(ring, a), stands, `a stretch drawn ${h} m high ${stands ? 'stands' : 'is climbed'}`);
  }
  // (the old rule counted 40 % of the full height as rubble: 2.8 m of a stone wall, 4.4 m of a great wall)
  assert.ok(W.LOW <= 1.2);
});

/** Walk a point 0.5 m a step toward its target asking wallWay, every step guarded; the deepest it got into the masonry. */
function walk(st, ring, e, tx, tz, steps = 6000) {
  let worst = 0;
  const hold = {};
  for (let i = 0; i < steps; i++) {
    const way = W.wallWay(st, e, hold, tx, tz);
    if (way && way.blocked) return { end: 'blocked', worst };
    const gx = way ? way.x : tx, gz = way ? way.z : tz, d = Math.hypot(gx - e.x, gz - e.z);
    if ((!way || way.end) && d < 0.3) return { end: 'arrived', worst, at: { x: e.x, z: e.z } };
    const l = Math.min(0.5, d);
    let ux = (gx - e.x) / (d || 1), uz = (gz - e.z) / (d || 1);
    if (W.wallBlocks(st, e.x, e.z, e.x + ux * l, e.z + uz * l)) {       // as stepMove: a graze slips along the face
      const sl = W.slideStep(st, e.x, e.z, ux, uz, l);
      if (!sl) return { end: 'guard', worst, i };
      ux = sl.x; uz = sl.z;
    }
    const nx = e.x + ux * l, nz = e.z + uz * l;
    if (W.wallBlocks(st, e.x, e.z, nx, nz)) return { end: 'guard', worst, i };
    e.x = nx; e.z = nz;
    worst = Math.max(worst, W.solidDepth(ring, e.x, e.z));
    // and never within the drawn thickness where the wall stands
    const dr = Math.abs(Math.hypot(e.x, e.z) - ring.R), a = Math.atan2(e.x, e.z), S = W.WALL_SPEC[ring.b.type];
    if (dr < S.th / 2 + 0.3 && W.standsAt(ring, a)) worst = Math.max(worst, 99);
  }
  return { end: 'steps', worst };
}

test('round the outside, out through a gate, in through a gate: every walk arrives and never steps into the masonry', () => {
  const world = flatWorld();
  for (const type of ['palisade', 'stone_wall', 'great_wall']) {
    const R = 140, { st } = wallState(world, type, R), ring = W.wallRing(st, 7), ends = {};
    for (let k = 0; k < 36; k++) {
      const a0 = k * 0.37 + 0.2, a1 = a0 + (k % 2 ? 2.2 : 1.1), mode = k % 3;
      const r0 = mode === 1 ? R - 20 - (k % 4) * 6 : R + 7 + (k % 5) * 3;          // starts close under the wall too
      const r1 = mode === 0 ? R + 4 + (k % 3) * 3 : mode === 1 ? R + 12 : R - 25;
      const e = { x: Math.sin(a0) * r0, z: Math.cos(a0) * r0 };
      const res = walk(st, ring, e, Math.sin(a1) * r1, Math.cos(a1) * r1);
      ends[res.end] = (ends[res.end] || 0) + 1;
      assert.equal(res.worst, 0, `${type} walk ${k} went into the masonry`);
    }
    assert.deepEqual(ends, { arrived: 36 }, `${type}: every walk arrives`);
  }
});

test('a goal inside the masonry is reached at the face on the walker\'s side; someone caught in a wall steps out', () => {
  const world = flatWorld(), R = 140, { st, b } = wallState(world, 'great_wall', R), ring = W.wallRing(st, 7);
  const segOf = (x) => Math.floor((((x - ring.start) % TAU + TAU) % TAU) / TAU * ring.N);
  let a = 0.6;
  while (ring.bo[segOf(a)] > 3 || ring.closed[segOf(a)] !== 1) a += 0.02;      // a stretch of plain curtain
  const S = W.WALL_SPEC.great_wall;
  const res = walk(st, ring, { x: Math.sin(a) * (R - 30), z: Math.cos(a) * (R - 30) }, Math.sin(a) * R, Math.cos(a) * R);
  assert.equal(res.end, 'arrived');
  const r = Math.hypot(res.at.x, res.at.z) - R;
  assert.ok(r < -S.th / 2 && r > -S.th / 2 - 2, `stood at the town face (${r.toFixed(2)} m)`);
  // a sleeper the wall rose round: out to the nearer face, not through (on the curtain: here the field side)
  const p = { id: 1, alive: true, x: Math.sin(a) * (R + 0.6), z: Math.cos(a) * (R + 0.6) };
  st.people.push(p);
  W.clearMasonry(st);
  const rp = Math.hypot(p.x, p.z) - R;
  assert.ok(rp > S.th / 2 && rp < S.th / 2 + 2, `stepped out to the field face (${rp.toFixed(2)} m)`);
  assert.equal(W.solidDepth(ring, p.x, p.z), 0);
  assert.ok(b);
});

function city(seed, age) {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(age);
  const wall = sim.state.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && !b.data.out);
  assert.ok(wall, 'the city has a wall');
  return { sim, st: sim.state, wall };
}
const crossingsOff = (st, wall) => {
  const g = W.gateAngles(wall, st.roads), R = wall.data.radius, out = [];
  for (const r of st.roads) {
    const a = W.roadCrossing(r, wall.x, wall.z, R);
    if (a !== null) out.push(Math.min(...g.map((ga) => Math.abs(W.angDiff(ga, a)))) * R);
  }
  return out;
};

test('the town\'s roads go through the gates, and the gates stay put while the wall stands', () => {
  const { sim, st, wall } = city(4242, 3);
  const off0 = crossingsOff(st, wall);
  assert.ok(off0.length >= 5, `roads cross the wall (${off0.length})`);
  assert.ok(Math.max(...off0) < 0.5, `every road crossing is at a gate (worst ${Math.max(...off0).toFixed(1)} m off)`);
  const g0 = wall.data.gates.slice();
  for (let i = 0; i < 2 * 480; i++) sim.step(0.25);
  const off1 = crossingsOff(st, wall);
  assert.ok(Math.max(...off1) < 0.5, 'still, two days on');
  assert.deepEqual(wall.data.gates.slice(0, g0.length), g0, 'no gate moved or went');
  assert.deepEqual(W.gateAngles(wall, st.roads).slice(0, g0.length), g0, 'the renderer draws the same gates, from the same first one');
});

test('a save from before the gates were kept: they are computed, kept, and two loads run on identically', () => {
  const { sim, wall } = city(777, 2);
  for (let i = 0; i < 40; i++) sim.step(0.25);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const bw = snap.rest.buildings.find((b) => b.id === wall.id);
  assert.ok(Array.isArray(bw.data.gates));
  delete bw.data.gates;                                   // as an older save has it
  const a = new Simulation(), b = new Simulation();
  a.load(JSON.parse(JSON.stringify(snap))); b.load(JSON.parse(JSON.stringify(snap)));
  for (let i = 0; i < 200; i++) { a.step(0.25); b.step(0.25); }
  const wa = a.state.buildings.find((x) => x.id === wall.id);
  assert.ok(Array.isArray(wa.data.gates) && wa.data.gates.length >= 4, 'gates kept');
  assert.ok(Math.max(0, ...crossingsOff(a.state, wa)) < 0.5, 'roads through them');
  assert.equal(JSON.stringify(a.serialize()), JSON.stringify(b.serialize()));
});

test('the wall line moves the least it takes to clear a work on it: inward when that is shorter', () => {
  const { sim, st } = city(4242, 2);
  // (a mine: an outlying work, not part of the town the wall must hold)
  // (the line clears a work inside it at R >= d + hd + lane + inward reach, outside it at R <= d - hd - lane - outward
  //  reach: walls.js wallReach, WALL_CLEAR; the mine is set 3 m over the outward bound, so 3 m in clears it)
  const R0 = wallRadiusFor(sim, 'great_wall'), def = BUILDING_BY_ID.mine, hd = 0.5 * Math.hypot(def.w, def.d), [, ro] = W.wallReach('great_wall');
  const d = R0 + hd + W.WALL_CLEAR + ro - 3, a = 2.4;
  assert.ok(R0 - 3 >= townRadius(sim) + 10, 'room to come in');
  const h = createBuilding(sim, 'mine', st.civ.center.x + Math.sin(a) * d, st.civ.center.z + Math.cos(a) * d, { complete: true });
  const R1 = wallRadiusFor(sim, 'great_wall');
  assert.ok(R1 < R0 && R1 <= d - hd - W.WALL_CLEAR - ro + 0.01, `the line came in past the mine (${R0} → ${R1}, mine ${d.toFixed(0)} ± ${hd.toFixed(0)})`);
  assert.ok(R1 >= townRadius(sim) + 10, 'never onto the houses');
  assert.ok(st.buildings.includes(h));
  assert.equal(W.onWallLine({ type: 'great_wall', x: st.civ.center.x, z: st.civ.center.z, data: { radius: R1 } }, h.x, h.z, hd), false, 'the mine is clear of the masonry and its lane');
});

test('the model follows any change of the roads (one in the middle of the list too)', () => {
  const world = generateWorld(7);
  let gx = 0, gz = 0;
  for (let x = -900; x <= 900 && !gx; x += 60) for (let z = -900; z <= 900; z += 60) {
    let ok = true;
    for (let k = 0; k < 48 && ok; k++) { const a = (k / 48) * TAU; if (heightAt(world, x + Math.sin(a) * 120, z + Math.cos(a) * 120) < world.seaLevel + 1) ok = false; }
    if (ok) { gx = x; gz = z; break; }
  }
  const b = { id: 9, type: 'stone_wall', civId: 0, x: gx, z: gz, rot: 0, seed: 5, status: 'active', progress: 1, hp: 2200, maxHp: 2200, data: { radius: 120 } };
  const road = (a, id) => ({ id, ax: gx + Math.sin(a) * 90, az: gz + Math.cos(a) * 90, bx: gx + Math.sin(a) * 150, bz: gz + Math.cos(a) * 150, tier: 1 });
  const st = { world, buildings: [b], roads: [road(0.3, 1), road(2.0, 2), road(4.0, 3)], people: [], time: { t: 1 } };
  const before = W.wallRing(st, 9).gates.slice();
  assert.ok(before.includes(2));
  Object.assign(st.roads[1], road(2.6, 2));               // the same count, the same first and last road
  st.time.t = 2;
  const after = W.wallRing(st, 9).gates;
  assert.ok(after.includes(2.6) && !after.includes(2), `the gate moved with its road (${after.join(', ')})`);
});

test('the town\'s side streets stop at the wall\'s faces and make no gates (an avenue goes through a gate); a gate\'s mouths are no road ends to snap to', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(3);
  for (let i = 0; i < 32; i++) sim.step(0.25);
  const st = sim.state, wall = st.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && !b.data.out);
  const R = wall.data.radius, streets = st.roads.filter((r) => typeof r.k === 'string' && r.k[0] === 's' && !r.main);
  const cut = streets.filter((r) => r.k.includes('@cut'));
  assert.ok(cut.length >= 4, `streets that met the wall were cut (${cut.length})`);
  for (const r of streets) {
    assert.equal(W.roadCrossing(r, wall.x, wall.z, R), null, `street ${r.k} runs through the wall`);
    assert.ok(Math.hypot(r.bx - r.ax, r.bz - r.az) <= 18, `street ${r.k} is not bent off to a gate`);
  }
  // the avenues (main) that meet the wall go through a gate there (fix9-walls-sim-clear.test.js)
  const ring = W.wallRing(st, wall.id);
  for (const r of st.roads.filter((q) => q.main && typeof q.k === 'string' && q.k[0] === 's')) {
    const a = W.roadCrossing(r, wall.x, wall.z, R);
    if (a !== null) assert.ok(ring.gates.some((g) => Math.abs(W.angDiff(g, a)) * R < 0.5), `avenue ${r.k} meets blank wall`);
  }
  for (const r of cut) {
    const end = r.k.endsWith('.0') ? [r.bx, r.bz] : [r.ax, r.az], d = Math.hypot(end[0] - wall.x, end[1] - wall.z);
    const face = d < R ? R - W.faceOffset(wall.type, -1) : R + W.faceOffset(wall.type, 1);
    assert.ok(Math.abs(d - face) < 1e-6, `${r.k} ends at the face (${d.toFixed(2)} vs ${face.toFixed(2)})`);
  }
  // the whole street, as the plan has it, would make no gate where it meets the wall
  const head = cut.find((r) => r.k.endsWith('.0')), tail = head && cut.find((r) => r.k === head.k.slice(0, -1) + '2');
  if (tail) {
    const whole = { ...head, bx: tail.bx, bz: tail.bz, k: head.k.slice(0, head.k.indexOf('@')) };
    assert.notEqual(W.roadCrossing(whole, wall.x, wall.z, R), null);
    assert.deepEqual(W.gateAngles(wall, [...st.roads, whole]), W.gateAngles(wall, st.roads), 'a street made a gate');
  }
  // a route bent through a gate: its mouths are not offered as road ends
  const mid = st.roads.find((r) => typeof r.k === 'string' && r.k[0] === 'r' && r.k.endsWith('.1'));
  assert.ok(mid, 'a route goes through a gate');
  for (const [x, z] of [[mid.ax, mid.az], [mid.bx, mid.bz]]) {
    const s = sim.api.snapRoad(x + 0.3, z - 0.2, 3);
    assert.ok(!s.snapped || Math.hypot(s.x - x, s.z - z) > 1e-6, 'snapped to a gate mouth');
  }
});
