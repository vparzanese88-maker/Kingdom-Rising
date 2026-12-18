// Fix 9 · walls (sim): nothing of the town stands on a ring wall. Cities grown with debug.setAge (the path the e2e
// fixtures take) and cities left to grow day by day keep every footprint off the masonry (curtain, batter, gate
// bastions, towers) with a lane beside it; watchtowers stand clear inside or outside; a raised or moved wall pulls down
// what it cannot avoid; the god cannot set a building on the wall. A main avenue goes through a gate, never into blank
// wall; a road edited anywhere in the list (not only the first or last) moves the gates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import * as W from '../../src/sim/civ/walls.js';
import { canPlace } from '../../src/sim/civ/will.js';
import { findSite } from '../../src/sim/civ/plan.js';
import { createBuilding } from '../../src/sim/civ/buildings.js';
import { heightAt } from '../../src/sim/world.js';

const rings = (st) => st.buildings.filter((b) => BUILDING_BY_ID[b.type].shape === 'ring');
/** The masonry band of a ring wall, read off the drawn pieces (walls.js FOOT): inward and outward of its line (m). */
function band(type) {
  const F = W.FOOT[type];
  const parts = [F.wall, F.gate, ...(F.tower || [])];
  return [Math.max(...parts.map((p) => p[0])), Math.max(...parts.map((p) => p[1]))];
}
/** Every building whose footprint (any turn of it: its half-diagonal) reaches into a ring wall's masonry plus `lane`. */
function onMasonry(st, lane = 0) {
  const bad = [];
  for (const w of rings(st)) {
    const R = w.data.radius, [bi, bo] = band(w.type);
    for (const b of st.buildings) {
      const def = BUILDING_BY_ID[b.type];
      if (def.shape) continue;
      const d = Math.hypot(b.x - w.x, b.z - w.z), hd = 0.5 * Math.hypot(def.w, def.d);
      if (d + hd + lane > R - bi && d - hd - lane < R + bo) bad.push(`${b.type} ${b.id} at ${(d - R).toFixed(1)} m from the ${w.type} line (R ${R}, reach ${hd.toFixed(1)})`);
    }
  }
  return bad;
}
function grown(seed, age) {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(age);
  return sim;
}

test('setAge: no footprint on the masonry, watchtowers clear of it (seeds 4242 and 7, the reported cities)', () => {
  for (const [seed, age] of [[4242, 3], [7, 3], [7, 4]]) {
    const sim = grown(seed, age), st = sim.state;
    assert.ok(rings(st).length >= 1, `seed ${seed} age ${age} has a wall`);
    assert.deepEqual(onMasonry(st), [], `seed ${seed} age ${age}: on the wall`);
    // and a lane beside it: nothing within WALL_CLEAR of the masonry either (a walker passes between)
    assert.deepEqual(onMasonry(st, W.WALL_CLEAR - 0.01), [], `seed ${seed} age ${age}: in the lane along the wall`);
    const towers = st.buildings.filter((b) => b.type === 'watchtower');
    assert.ok(towers.length >= 1, `seed ${seed} age ${age} keeps a watch`);
  }
});

test('a city left to grow day by day keeps its works off the wall (council sites, upgrades, the wall raised and moved out)', () => {
  const sim = grown(4242, 2), st = sim.state;
  const seen = [];
  for (let day = 0; day < 6; day++) {
    for (let i = 0; i < 480; i++) sim.step(0.25);
    for (const s of onMasonry(st)) seen.push(`day ${day}: ${s}`);
  }
  assert.deepEqual(seen, []);
});

test('raising the wall in place: the towers sited outside a stone wall clear the great wall it becomes', () => {
  const sim = grown(4242, 2), st = sim.state, wall = rings(st).find((b) => b.type === 'stone_wall');
  assert.ok(wall);
  const R = wall.data.radius, [, bo] = band('great_wall');
  // the council sites two more lookouts by its wall (plan.js findEdge)
  for (let k = 0; k < 2; k++) {
    const n = st.buildings.filter((b) => b.type === 'watchtower').length, s = findSite(sim, 'watchtower', n);
    assert.ok(s, 'a site for a watchtower');
    createBuilding(sim, 'watchtower', s.x, s.z, { rot: s.rot, complete: true });
  }
  const outside = st.buildings.filter((b) => b.type === 'watchtower' && Math.hypot(b.x - wall.x, b.z - wall.z) > R);
  assert.ok(outside.length >= 2, 'watchtowers outside the wall');
  for (const t of outside) {
    const d = Math.hypot(t.x - wall.x, t.z - wall.z), hd = 0.5 * Math.hypot(5, 5);
    assert.ok(d - hd - R >= bo + W.WALL_CLEAR - 0.01, `tower ${(d - R).toFixed(1)} m out: within the great wall's reach (${bo} m) and its lane`);
  }
  // the wall is raised in place (the god's word): whatever would stand on the larger masonry is pulled down or the line
  // moves out round it; either way nothing stands on it afterwards
  assert.equal(sim.api.upgradeBuilding(wall), true);
  assert.equal(wall.type, 'great_wall');
  assert.ok(wall.data.radius >= R, 'a raised wall never moves in');
  assert.deepEqual(onMasonry(st, W.WALL_CLEAR - 0.01), []);
});

test('the god cannot set a building on the wall, nor in front of a gate', () => {
  const sim = grown(4242, 2), st = sim.state, wall = rings(st)[0], R = wall.data.radius, w = st.world;
  const at = (a, r) => ({ x: wall.x + Math.sin(a) * r, z: wall.z + Math.cos(a) * r });
  const dry = (a, r) => { const p = at(a, r); return heightAt(w, p.x, p.z) > w.seaLevel + 2; };
  // on the line, half way between two gates on dry ground; and in the outer mouth of a gate on dry ground
  const G = wall.data.gates.slice().sort((p, q) => p - q);
  let line = null, mouth = null;
  for (let i = 0; i < G.length && !line; i++) { const a = (G[i] + (G[(i + 1) % G.length] + (i + 1 === G.length ? 2 * Math.PI : 0))) / 2; if (dry(a, R - 8) && dry(a, R + 8)) line = at(a, R); }
  for (let i = 0; i < G.length && !mouth; i++) if (dry(G[i], R + 10)) mouth = at(G[i], R + W.gateDepth(wall.type));
  assert.ok(line && mouth, 'dry ground on the wall line and before a gate');
  const on = canPlace(sim, 'watchtower', line.x, line.z, 0);
  assert.equal(on.ok, false); assert.match(on.reason, /City Wall/);
  const gate = canPlace(sim, 'watchtower', mouth.x, mouth.z, 0);
  assert.equal(gate.ok, false, 'in the mouth of a gate'); assert.match(gate.reason, /City Wall/);
  // a little further out it may stand (the rule is the wall's, not a ban on the land)
  const p = at(G.find((g) => dry(g + 0.5 * (G[1] - G[0]), R + 40)) + 0.5 * (G[1] - G[0]), R + 40);
  const ok = canPlace(sim, 'watchtower', p.x, p.z, 0);
  assert.ok(ok.ok || !/City Wall/.test(ok.reason), ok.reason);
});

test('a main avenue that meets the wall goes through a gate there, never into blank wall', () => {
  // seed 7, age 3: two half-avenues of the town plan run out past the great wall (they used to be cut at its faces)
  const sim = grown(7, 3), st = sim.state, wall = rings(st)[0], R = wall.data.radius;
  const ring = W.wallRing(st, wall.id);
  const avenues = st.roads.filter((r) => r.main && typeof r.k === 'string' && r.k[0] === 's');
  assert.ok(avenues.length > 10, 'the town has its avenues');
  assert.deepEqual(avenues.filter((r) => r.k.includes('@cut')).map((r) => r.k), [], 'an avenue cut short at the wall');
  let through = 0;
  for (const r of avenues) {
    const a = W.roadCrossing(r, wall.x, wall.z, R);
    if (a === null) continue;
    through++;
    const g = ring.gates.reduce((m, q) => (Math.abs(W.angDiff(q, a)) < Math.abs(W.angDiff(m, a)) ? q : m));
    assert.ok(Math.abs(W.angDiff(g, a)) * R < 0.5, `an avenue meets the wall ${(Math.abs(W.angDiff(g, a)) * R).toFixed(1)} m from a gate`);
    assert.equal(W.standsAt(ring, a), false, 'and the gate is open to the feet there');
  }
  assert.ok(through >= 2, `${through} avenue crossings`);
});

test('a road edited in the middle of the list moves the gates on the next tick (the cache sees every road)', () => {
  const sim = grown(4242, 2), st = sim.state, wall = rings(st)[0], R = wall.data.radius, cx = wall.x, cz = wall.z;
  const far = (a, r0, r1) => ({ id: 0, ax: cx + Math.sin(a) * r0, az: cz + Math.cos(a) * r0, bx: cx + Math.sin(a) * r1, bz: cz + Math.cos(a) * r1, tier: 1 });
  // three roads laid by someone else (no key: the town leaves them be), the middle one well outside the wall
  const gates0 = W.wallRings(st)[0].gates.slice();
  const free = [0, 1, 2, 3, 4, 5].map((i) => i * 1.047 + 0.52).find((a) => gates0.every((g) => Math.abs(W.angDiff(g, a)) * R > 60));
  assert.ok(free !== undefined, 'a stretch of wall far from every gate');
  for (const [a, r0, r1] of [[free + 2, R + 200, R + 260], [free, R + 120, R + 180], [free + 4, R + 200, R + 260]]) st.roads.push(Object.assign(far(a, r0, r1), { id: st.nextId++ }));
  const mid = st.roads[st.roads.length - 2], n = st.roads.length, first = st.roads[0].id, last = st.roads[n - 1].id;
  sim.step(0.25);
  assert.ok(W.wallRings(st)[0].gates.every((g) => Math.abs(W.angDiff(g, free)) * R > 30), 'no gate yet where the road will cross');
  // edit only the middle road: now it runs in through the wall (same count, same first and last road)
  Object.assign(mid, far(free, R - 40, R + 40), { id: mid.id });
  assert.equal(st.roads.length, n); assert.equal(st.roads[0].id, first); assert.equal(st.roads[n - 1].id, last);
  sim.step(0.25);
  const ring = W.wallRings(st)[0];
  assert.ok(ring.gates.some((g) => Math.abs(W.angDiff(g, free)) * R < 1), `a gate where the edited road crosses (gates ${ring.gates.join(' ')})`);
  assert.equal(W.standsAt(ring, free), false, 'open to the feet');
  assert.notEqual(W.roadsSig(st.roads), W.roadsSig(st.roads.map((r) => (r === mid ? { ...r, bx: r.bx + 0.5 } : r))), 'half a metre anywhere changes the fingerprint');
});

// ── repair round 2: avenues that stop at the wall, gate aprons after a wall moves, the palisade's stake points, great works ──

test('an avenue that stops just short of the wall (no crossing) is led through a gate there, not left at blank wall', () => {
  // seed 11 age 2: s0,118,0,194#5 ended 0.1 m inside the line, 167 m from a gate; seed 7 ages 2-3: s0,160,0,202#2 ended
  // 3 m inside it at a junction with side streets (which do not carry the avenue on), 21-50 m from a gate
  for (const [seed, age] of [[11, 2], [7, 2], [7, 3]]) {
    const sim = grown(seed, age), st = sim.state;
    for (const wall of rings(st)) {
      const R = wall.data.radius, ring = W.wallRing(st, wall.id), lim = W.gateDepth(wall.type) - 0.25;
      const avenues = st.roads.filter((r) => r.main && typeof r.k === 'string' && r.k[0] === 's');
      const ends = W.roadEnds(st.roads), stops = [];
      for (const r of avenues) for (const e of [0, 1]) {
        const x = e ? r.bx : r.ax, z = e ? r.bz : r.az, off = Math.hypot(x - wall.x, z - wall.z) - R;
        if (Math.abs(off) < lim && W.avenueEndsAt(r, e, wall, R, ends)) stops.push(`${r.k} stops ${off.toFixed(1)} m from the line`);
      }
      assert.deepEqual(stops, [], `seed ${seed} age ${age}: an avenue stops at the ${wall.type}`);
      // the reported avenues now run through an open gate
      const key = seed === 11 ? 's0,118,0,194#5@' : 's0,160,0,202#2@';
      const through = avenues.filter((r) => r.k.startsWith(key) && W.roadCrossing(r, wall.x, wall.z, R) !== null);
      assert.equal(through.length, 1, `seed ${seed} age ${age}: ${key} goes through the wall (${avenues.filter((r) => r.k.startsWith(key.slice(0, -1))).map((r) => r.k).join(' ')})`);
      const a = W.roadCrossing(through[0], wall.x, wall.z, R);
      assert.ok(ring.gates.some((g) => Math.abs(W.angDiff(g, a)) * R < 0.5), 'at a gate');
      assert.equal(W.standsAt(ring, a), false, 'open to the feet');
    }
  }
});

/** Works (not fields) whose footprint, turned as it stands, reaches into the road's way through a gate: out to 2 m past the mouths, half a metre either side of the gate's width. */
function inGateWay(st) {
  const bad = [];
  for (const w of rings(st)) {
    const R = w.data.radius, dep = W.gateDepth(w.type), hw = W.WALL_SPEC[w.type].gateW / 2 + 0.5;
    for (const b of st.buildings) {
      const def = BUILDING_BY_ID[b.type];
      if (def.shape || b.type === 'farm' || b.type === 'pasture' || b.status === 'ruin') continue;   // (fields: the road runs through them)
      const hd = 0.5 * Math.hypot(def.w, def.d), d = Math.hypot(b.x - w.x, b.z - w.z);
      if (Math.abs(d - R) > hd + dep + 2) continue;
      const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
      for (const g of w.data.gates) {
        const ux = Math.sin(g), uz = Math.cos(g);
        if (Math.hypot(b.x - (w.x + ux * R), b.z - (w.z + uz * R)) > hd + dep + hw + 2) continue;
        let hit = false;
        for (let r = R - dep - 2; r <= R + dep + 2 && !hit; r += 0.25) for (let t = -hw; t <= hw && !hit; t += 0.25) {
          const X = w.x + ux * r + uz * t - b.x, Z = w.z + uz * r - ux * t - b.z;
          if (Math.abs(X * c - Z * s) <= def.w / 2 && Math.abs(X * s + Z * c) <= def.d / 2) hit = true;
        }
        if (hit) bad.push(`${b.type} ${b.id} before the gate at ${g} (${(d - R).toFixed(1)} m from the line)`);
      }
    }
  }
  return bad;
}

test('no work stands in the way through a gate, after the wall is laid out, moved out or raised, or a route opens a gate', () => {
  // seed 1000 age 3: a watchtower 0.01 m from the inner mouth of the gate at pi; seed 21 age 3: a marble quarry 0.26 m
  // from it (the moved wall looked at its masonry, not its gates); seeds 5, 777, 3 and 12: a route out to a watchtower
  // opened its gate right in front of the tower (the gate now slides along the wall until the way is clear)
  for (const [seed, age] of [[1000, 3], [21, 3], [5, 3], [777, 3], [3, 3], [12, 3], [36, 4]]) {
    const st = grown(seed, age).state;
    assert.deepEqual(inGateWay(st), [], `seed ${seed} age ${age}`);
    assert.deepEqual(onMasonry(st, W.WALL_CLEAR - 0.01), [], `seed ${seed} age ${age}: on the wall`);
  }
});

test('the palisade going up: a row of stakes whose sharpened points reach waist height stops a walker', () => {
  const sim = grown(777, 1), st = sim.state, wall = rings(st).find((b) => b.type === 'palisade');
  assert.ok(wall, 'a palisade');
  // re-opened as a site part way round: the build front ramps the stakes up over an eighth of the ring (the first
  // sixteenth of progress whose front is clear of a gate)
  wall.status = 'site';
  let ring = null, low = 0, blocked = 0;
  for (let q = 4; q <= 12 && low < 2; q++) {
    wall.progress = q / 16;
    sim.step(0.25);
    ring = W.wallRing(st, wall.id); low = 0; blocked = 0;
    const p = Math.round(wall.progress * W.WALL_STEPS) / W.WALL_STEPS;
    for (let i = 0; i < ring.N; i++) {
      // how much of the palisade stands at station i (the build front, as render/structures/walls.js draws it); its
      // stakes stand (4 ± 0.35) · f high with a 0.55 m point: from f 0.16 they reach LOW, while their bodies (f · 4 m)
      // stay under it to f 0.3, where the old rule left the stretch open
      const f = Math.max(0, Math.min(1, (p * 1.12 - i / ring.N) / 0.12));
      if (!(ring.ha[i] > 0) || f < 0.16 || f * 4 >= W.LOW) continue;      // (a gate or the shore: no stakes)
      low++;
      const a = ring.start + ((i + 0.5) / ring.N) * Math.PI * 2, r0 = ring.R - 3, r1 = ring.R + 3;
      if (ring.closed[i] === 1 && W.wallBlocks(st, ring.cx + Math.sin(a) * r0, ring.cz + Math.cos(a) * r0, ring.cx + Math.sin(a) * r1, ring.cz + Math.cos(a) * r1)) blocked++;
    }
  }
  assert.ok(low >= 2, `${low} stretches of low stakes at the build front`);
  assert.equal(blocked, low, 'no step across them');
  // and where nothing is drawn high enough (under 0.15 of its height), the front is still open
  assert.ok(Array.from(ring.closed).some((c) => c === 0), 'the unbuilt part stays open');
});

test('the council never pulls down a great work for its wall: it walls it round (seed 7 age 4 keeps its hippodrome)', () => {
  for (const [seed, age] of [[7, 4], [4242, 4], [1000, 4], [36, 5]]) {
    const sim = new Simulation();
    sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
    const pulled = [];
    sim.events.on('building:removed', ({ b }) => { const d = BUILDING_BY_ID[b.type]; if (!d.shape && b.status !== 'ruin' && (d.work || 0) >= 1000) pulled.push(`${b.type} ${b.id}`); });
    sim.debug.setAge(age);
    if (seed === 7) {
      // its palace went up past the great wall (the blocks by the wall are kept clear of it), the town outgrew the wall
      // and the new line ran through the hippodrome: the wall now goes round both
      const st = sim.state, wall = rings(st)[0], R = wall.data.radius, inside = (t) => st.buildings.filter((b) => b.type === t && b.status !== 'ruin' && Math.hypot(b.x - wall.x, b.z - wall.z) < R);
      assert.equal(inside('hippodrome').length, 1, `seed 7 age 4 has its hippodrome, inside the wall (R ${R})`);
      assert.equal(inside('palace').length, 1, 'and its palace');
    }
    for (let day = 0; day < (seed === 7 ? 3 : 0); day++) for (let i = 0; i < 480; i++) sim.step(0.25);
    assert.deepEqual(pulled, [], `seed ${seed} age ${age}: a great work pulled down`);
    assert.deepEqual(onMasonry(sim.state), [], `seed ${seed} age ${age}: on the wall`);
  }
});
