// Fix 9 · walls (render), the openings: what a ring wall draws is what the sim's feet meet (sim/civ/walls.js).
//  · the curtain runs right up to every raised gate's opening on both sides (no hole between the gate's towers and
//    the curtain) and never into it; the palisade's stakes stop at the opening's edge (none in the sim's passage),
//    also on a ring whose stations all miss a gate's opening;
//  · along the whole ring outside the gate openings the curtain is drawn LOW (1.2 m) high or more exactly where the
//    sim says a wall stands: a finished wall, one being built, a ruin, and one with breaches battered into it (a
//    breach is an open gap, with low rubble in it);
//  · a ruin keeps broken stumps of some of its towers (lower than a whole tower, no tops), each where the wall stands;
//  · the drawing is rebuilt when a breach opens or is mended, or a road moves a gate (ringInput's signature).
// The curtain's height at a point of the ring's centreline is read off the wall-walk the renderer emits (the only
// curtain face whose ground plan covers the centreline); the land is flat (300 m), so heights are above the ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Kit } from '../../src/render/structures/kit.js';
import { WORLD } from '../../src/sim/world.js';
import { buildCustomModel, ringInput } from '../../src/render/structures/walls.js';
import * as W from '../../src/sim/civ/walls.js';

const TAU = Math.PI * 2, GROUND = 300;
const GATES = [0, Math.PI / 2, Math.PI, Math.PI * 1.5], ODD = [0.31, 1.93, 3.52, 4.97];

function flatWorld() {
  const G = WORLD.GRID;
  return { grid: G, cell: WORLD.CELL, height: new Float32Array(G * G).fill(GROUND), seaLevel: 0 };
}
const WORLD_FLAT = flatWorld();

/** Build a ring at the origin and trace it: top-level quads and lathes, every rock and box, and the groups (towers, gates). */
function trace(o) {
  const P = Kit.prototype, saved = { quad: P.quad, lathe: P.lathe, rock: P.rock, push: P.push, pop: P.pop, _box: P._box };
  const quads = [], lathes = [], rocks = [], groups = [];
  let cur = null;
  P.push = function (...a) {
    if (this.stack.length === 0 && a.length === 4) { cur = { x: a[0], z: a[2], a: a[3], pieces: [] }; groups.push(cur); }
    return saved.push.apply(this, a);
  };
  P.pop = function () { const r = saved.pop.call(this); if (this.stack.length === 0) cur = null; return r; };
  P.quad = function (mat, a, b, c, d, op) {
    if (this.stack.length === 0) quads.push({ mat, pts: [a, b, c, d].map((q) => this.pt(q[0], q[1], q[2])) });
    return saved.quad.call(this, mat, a, b, c, d, op);
  };
  P.lathe = function (mat, x, y, z, prof, seg, op) {
    let top = -Infinity; for (let j = 1; j < prof.length; j += 2) top = Math.max(top, prof[j]);
    const rec = { mat, axis: this.pt(x, y, z), top: this.pt(x, y + top, z)[1] };
    if (cur) cur.pieces.push({ kind: 'lathe', ...rec }); else if (this.stack.length === 0) lathes.push(rec);
    return saved.lathe.call(this, mat, x, y, z, prof, seg, op);
  };
  P._box = function (mat, x, y, z, w, h, d, op) {
    if (cur) cur.pieces.push({ kind: 'box', mat, top: this.pt(x, y + h, z)[1] });
    return saved._box.call(this, mat, x, y, z, w, h, d, op);
  };
  P.rock = function (mat, x, y, z, sx, sy, sz, op) {
    if (!cur) rocks.push({ mat, at: this.pt(x, y, z), top: this.pt(x, y + sy * 1.15, z)[1] });   // + its displacement
    return saved.rock.call(this, mat, x, y, z, sx, sy, sz, op);
  };
  try {
    buildCustomModel('ring', WORLD_FLAT, { x: 0, z: 0, seed: o.seed ?? 11 }, { gates: GATES, seed: 11, accent: 0xc9b27a, progress: 1, ruin: false, soot: 0, ...o });
  } finally { Object.assign(P, saved); }
  return { quads, lathes, rocks, groups };
}

/** The wall-walk faces (a quad whose ground plan has an area: the faces and end caps are edge-on from above). */
function walks(tr, type) {
  const mat = W.WALL_SPEC[type] && type === 'great_wall' ? ['ashlar', 'paved'] : ['cyclo'];
  return tr.quads.filter((q) => mat.includes(q.mat)).filter((q) => {
    const [a, b, c, d] = q.pts, area = Math.abs((c[0] - a[0]) * (d[2] - b[2]) - (d[0] - b[0]) * (c[2] - a[2])) / 2;
    return area > 0.3;
  });
}
/** The curtain's drawn height above the ground at (x, z): the highest wall-walk over it, 0 where none is. */
function heightOver(ws, x, z) {
  let best = 0;
  const tri = (A, B, C) => {
    const d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]);
    if (Math.abs(d) < 1e-9) return;
    const l1 = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / d, l2 = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) return;
    best = Math.max(best, l1 * A[1] + l2 * B[1] + l3 * C[1] - GROUND);
  };
  for (const q of ws) { tri(q.pts[0], q.pts[1], q.pts[2]); tri(q.pts[0], q.pts[2], q.pts[3]); }
  return best;
}
const onRing = (R, a) => [Math.sin(a) * R, Math.cos(a) * R];

/** A sim wall model of the same ring (sim/civ/walls.js), its gates kept as given. */
function simRing(type, R, gates, extra = {}, data = {}) {
  const b = { id: 7, type, civId: 0, x: 0, z: 0, rot: 0, seed: 11, status: 'active', progress: 1, hp: 2000, maxHp: 2000, data: { radius: R, gates: gates.slice(), ...data }, ...extra };
  const st = { world: WORLD_FLAT, buildings: [b], roads: [], people: [], time: { t: 0 } };
  return { b, st, ring: W.wallRing(st, 7) };
}

test('the curtain runs right up to each raised gate\'s opening on both sides, and never into it (stone and great walls)', () => {
  const fails = [];
  for (const type of ['stone_wall', 'great_wall']) for (const R of [110, 137]) for (const gates of [GATES, ODD]) {
    const S = W.WALL_SPEC[type], ws = walks(trace({ type, radius: R, gates }), type), gH = W.gateHalf(type, R) * R;
    for (const ga of gates) for (const side of [-1, 1]) {
      // outside the opening: the full wall from its very edge on (a hole there was up to 4.3 m wide)
      for (let d = gH + 0.15; d <= gH + 12; d += 0.25) {
        const h = heightOver(ws, ...onRing(R, ga + (side * d) / R));
        if (h < S.h - 0.02) { fails.push(`${type} R ${R} gate ${ga.toFixed(2)} side ${side}: ${h.toFixed(2)} m of wall ${(d - gH).toFixed(2)} m past the opening's edge`); break; }
      }
      // inside it: no curtain at all (the gate's own towers and leaves stand there)
      for (let d = 0; d <= gH - 0.15; d += 0.25) {
        const h = heightOver(ws, ...onRing(R, ga + (side * d) / R));
        if (h > 0) { fails.push(`${type} R ${R} gate ${ga.toFixed(2)} side ${side}: curtain ${h.toFixed(2)} m high ${d.toFixed(2)} m from the gate's centre, in its opening`); break; }
      }
    }
  }
  assert.deepEqual(fails.slice(0, 10), [], `${fails.length} gate edges drawn wrong`);
});

test('the palisade\'s stakes stop at each gate opening\'s edge: none in the opening, no gap beside it (every station layout)', () => {
  const fails = [];
  // R 111: the stations are 4.008 m apart, wider than the 4.0 m opening, so none of them falls in gate 0's opening
  for (const R of [110, 111, 96]) for (const gates of [GATES, ODD]) {
    const { lathes } = trace({ type: 'palisade', radius: R, gates }), gH = W.gateHalf('palisade', R) * R;
    const stakes = lathes.filter((l) => l.mat === 'wood').map((l) => ((Math.atan2(l.axis[0], l.axis[2]) % TAU) + TAU) % TAU).sort((p, q) => p - q);
    assert.ok(stakes.length > (TAU * R) / 0.5, `palisade R ${R}: stakes traced (${stakes.length})`);
    for (const ga of gates) {
      const inside = stakes.filter((a) => Math.abs(W.angDiff(a, ga)) * R < gH - 1e-3);
      if (inside.length) fails.push(`R ${R} gate ${ga.toFixed(2)}: ${inside.length} stakes in the opening (nearest ${(Math.min(...inside.map((a) => Math.abs(W.angDiff(a, ga)))) * R).toFixed(2)} m from its centre)`);
    }
    // the gaps between neighbouring stakes: shoulder to shoulder, but for the openings themselves (no wider than them)
    for (let i = 0; i < stakes.length; i++) {
      const a0 = stakes[i], a1 = i + 1 < stakes.length ? stakes[i + 1] : stakes[0] + TAU, gap = (a1 - a0) * R;
      const mid = a0 + (a1 - a0) / 2, gate = gates.some((ga) => Math.abs(W.angDiff(mid, ga)) * R < gH);
      if (gap > (gate ? 2 * gH + 0.02 : 0.75)) fails.push(`R ${R}: a ${gap.toFixed(2)} m gap between stakes at ${a0.toFixed(3)}${gate ? ' (a gate)' : ''}`);
    }
  }
  assert.deepEqual(fails.slice(0, 10), [], `${fails.length} stakes misplaced`);
});

/** Compare the drawn curtain with the sim's model round the whole ring outside the raised gates' openings. */
function compare(type, R, gates, o, extra, data) {
  const { b, ring } = simRing(type, R, gates, extra, data), inp = ringInput(b, []);
  const ws = walks(trace({ type, radius: R, gates: inp.gates, breaches: inp.breaches, ...o }), type), gH = W.gateHalf(type, R) * R;
  const raised = ring.pass.map((p) => p.a), bad = [];
  let open = 0, stands = 0;
  for (let k = 0; k < 4000; k++) {
    const a = (k / 4000) * TAU;
    if (raised.some((ga) => Math.abs(W.angDiff(a, ga)) * R < gH + 0.05)) continue;
    const h = heightOver(ws, ...onRing(R, a)), simStands = W.standsAt(ring, a);
    if (Math.abs(h - W.LOW) < 0.15) continue;   // a ramp crossing the climbable height: the two linear readings agree to cm
    if (simStands) stands++; else open++;
    if ((h >= W.LOW) !== simStands) bad.push(`${(a * 180 / Math.PI).toFixed(2)}°: drawn ${h.toFixed(2)} m, the sim ${simStands ? 'stops' : 'walks'} people`);
  }
  return { bad, open, stands, ring };
}

test('round the whole ring the curtain stands LOW high or more exactly where the sim stops people (built, building, ruin, breached)', () => {
  const fails = [];
  for (const type of ['stone_wall', 'great_wall']) for (const gates of [GATES, ODD]) {
    const R = 120;
    const cases = [
      ['finished', {}, {}, {}],
      ['being built (9/16)', { progress: 9 / 16 }, { status: 'site', progress: 9 / 16 }, {}],
      ['a ruin', { ruin: true }, { status: 'ruin' }, {}],
      ['two breaches', {}, {}, { breaches: [{ a: 2.3, w: W.BREACH[type].w, hp: 0, o: 1 }, { a: -0.8, w: W.BREACH[type].w, hp: 0, o: 1 }, { a: 0.75, w: W.BREACH[type].w, hp: 40, o: 0 }] }],
    ];
    for (const [name, o, extra, data] of cases) {
      const { bad, open, stands } = compare(type, R, gates, o, extra, data);
      assert.ok(stands > 1000, `${type} ${name}: wall sampled (${stands})`);
      if (name !== 'finished') assert.ok(open > 20, `${type} ${name}: openings sampled (${open})`);
      for (const m of bad.slice(0, 3)) fails.push(`${type} ${name} gates ${gates[0]}: ${m}`);
      if (bad.length > 3) fails.push(`${type} ${name}: … ${bad.length} in all`);
    }
  }
  assert.deepEqual(fails.slice(0, 14), [], `${fails.length} places where the drawing and the sim disagree`);
});

test('a breach is an open gap in the drawing, with only low rubble in it (stone, great wall and palisade)', () => {
  for (const type of ['stone_wall', 'great_wall', 'palisade']) {
    const R = 120, a0 = 2.3, w = W.BREACH[type].w;
    const { b, ring } = simRing(type, R, GATES, {}, { breaches: [{ a: a0, w, hp: 0, o: 1 }] }), inp = ringInput(b, []);
    assert.deepEqual(inp.breaches, [{ a: a0, w }]);
    const tr = trace({ type, radius: R, breaches: inp.breaches });
    // the sim walks through its middle
    assert.equal(W.standsAt(ring, a0), false, `${type}: the sim walks the breach`);
    if (type === 'palisade') {
      // no stake stands where the sim walks
      const stakes = tr.lathes.filter((l) => l.mat === 'wood').map((l) => Math.atan2(l.axis[0], l.axis[2]));
      const inGap = stakes.filter((a) => Math.abs(W.angDiff(a, a0)) * R < w && !W.standsAt(ring, a));
      assert.deepEqual(inGap.length, 0, `palisade: ${inGap.length} stakes where the sim walks the breach`);
      assert.ok(stakes.some((a) => Math.abs(W.angDiff(a, a0)) * R < w + 5), 'palisade: stakes either side of the breach');
    } else {
      const ws = walks(tr, type);
      assert.equal(heightOver(ws, ...onRing(R, a0)), 0, `${type}: nothing of the curtain over the breach's middle`);
      const rubble = tr.rocks.filter((r) => Math.abs(W.angDiff(Math.atan2(r.at[0], r.at[2]), a0)) * R < w + 0.5);
      assert.ok(rubble.length >= 3, `${type}: rubble in the breach (${rubble.length})`);
      for (const r of rubble) assert.ok(r.top - GROUND < W.LOW, `${type}: rubble ${(r.top - GROUND).toFixed(2)} m high (climbed over)`);
    }
  }
});

test('a ruined wall keeps broken stumps of some towers: lower than a whole tower, no tops, each where its wall stands', () => {
  const intactTop = { stone_wall: 7 + 2.2, great_wall: 11 + 3.2 };
  for (const type of ['stone_wall', 'great_wall']) {
    let stumps = 0, candidates = 0;
    for (const seed of [11, 12, 13, 404]) {
      const R = 120, o = { type, radius: R, ruin: true, seed };
      const tr = trace(o), again = trace(o), gH = W.gateHalf(type, R);
      assert.deepEqual(JSON.stringify(again.groups), JSON.stringify(tr.groups), `${type} seed ${seed}: the stumps are the same every build`);
      const ws = walks(tr, type);
      const towers = tr.groups.filter((g) => GATES.every((ga) => Math.abs(W.angDiff(ga, g.a)) >= gH * 2.2));
      // the tower stations of the ring (the renderer's and the sim's count), away from the gates
      const nT = Math.max(4, Math.round((TAU * R) / W.FOOT[type].every));
      candidates += nT;
      for (const g of towers) {
        stumps++;
        const top = Math.max(...g.pieces.map((p) => p.top)) - GROUND;
        assert.ok(top < intactTop[type] - 0.3, `${type} seed ${seed}: a stump ${top.toFixed(2)} m high is lower than the tower stood`);
        assert.ok(g.pieces.every((p) => p.mat === (type === 'great_wall' ? 'ashlar' : 'cyclo')), `${type}: a stump has no roof, hoarding, windows or merlons`);
        // the wall stands at the stump and on either side as far as it reaches, so the feet meet masonry all round it
        for (const d of [-3, -1.5, 0, 1.5, 3]) {
          const h = heightOver(ws, ...onRing(R, g.a + d / R));
          assert.ok(h >= W.LOW + 0.3, `${type} seed ${seed}: the ruined wall ${h.toFixed(2)} m high ${d} m from a stump`);
          assert.ok(top > h + 0.5, `${type} seed ${seed}: the stump (${top.toFixed(2)} m) stands above its ruined wall (${h.toFixed(2)} m)`);
        }
      }
    }
    assert.ok(stumps >= 4 && stumps < candidates, `${type}: ${stumps} stumps of ${candidates} tower stations`);
  }
});

test('the drawing is redone when a breach opens or is mended, or a road (anywhere in the list) moves a gate', () => {
  const b = { id: 3, type: 'stone_wall', x: 0, z: 0, rot: 0, seed: 5, status: 'active', hp: 900, maxHp: 1000, data: { radius: 100, gates: [0, 1.57, 3.14, -1.57] } };
  const s0 = ringInput(b, []).sig;
  b.data.breaches = [{ a: 2.2, w: 5, hp: 30, o: 0 }];
  assert.equal(ringInput(b, []).sig, s0, 'a damaged section that still stands draws the same');
  b.data.breaches[0].o = 1; b.data.breaches[0].hp = 0;
  const s1 = ringInput(b, []).sig;
  assert.notEqual(s1, s0, 'a breach opening redraws the wall');
  b.data.breaches.push({ a: -2.2, w: 5, hp: 0, o: 1 });
  assert.notEqual(ringInput(b, []).sig, s1, 'a second breach redraws it');
  delete b.data.breaches;
  assert.equal(ringInput(b, []).sig, s0, 'mended, it draws as before');
  // a road in the middle of the list moved so that it crosses the ring where no gate is: a new gate, a new drawing
  const roads = [{ id: 1, ax: 300, az: 300, bx: 320, bz: 300 }, { id: 2, ax: 300, az: 500, bx: 320, bz: 500 }, { id: 3, ax: -300, az: 300, bx: -320, bz: 300 }];
  const r0 = ringInput(b, roads).sig;
  roads[1] = { id: 2, ax: 0, az: 0, bx: 150, bz: 90 };
  const r1 = ringInput(b, roads);
  assert.notEqual(r1.sig, r0);
  assert.ok(r1.gates.some((g) => Math.abs(W.angDiff(g, Math.atan2(150, 90))) < 0.02), 'the new gate is where the road crosses');
});
