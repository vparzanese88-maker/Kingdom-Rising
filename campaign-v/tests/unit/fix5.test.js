// Fix wave 5: the pit of Tartarus stops above the sea (one water surface over the whole map) and keeps its depth with a
// torn lip, boats over it go down; an avenue carries the town over its river on a bridge of up to 120 m, the walk grid and
// the mortals' steering cross by it; the council does not site its works across the god's roads; a held people in the
// HUD's words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt } from '../../src/sim/world.js';
import { newId } from '../../src/sim/state.js';
import { PIT_FLOOR } from '../../src/sim/divine/hazards/earth.js';
import { streetPlan, frame, siteOk, AVENUE_BRIDGE } from '../../src/sim/civ/plan.js';
import { walkGrid, walkCost, roadGrid, onBridge, stepMove, NC, NN } from '../../src/sim/civ/nav.js';
import { ctxOf } from '../../src/sim/civ/ctx.js';
import { deathCause } from '../../src/ui/hud/text.js';

const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const snapOf = (sim) => JSON.parse(JSON.stringify(sim.serialize()));
let townSnap = null;
/** The seed-7 city at the Age of Bronze: it lives on both banks of its river. */
function town() {
  if (!townSnap) {
    const b = new Simulation(); b.newGame({ seed: 7, godId: 'hades', peopleId: 'pedioi' });
    b.debug.setAge(3); b.debug.unlockAll(); run(b, 10);
    townSnap = b.serialize();
  }
  const sim = new Simulation(); sim.load(JSON.parse(JSON.stringify(townSnap))); return sim;
}
const bridgeRoads = (st) => st.roads.filter((r) => r.bridge);

// ── 1. the pit of Tartarus ─────────────────────────────────────────────────────────────────────────────────────────
test('the Gate of Tartarus on a low river town: the pit stops above the sea, yet gapes deep from its torn lip', () => {
  const sim = town(), st = sim.state, w = st.world, c = st.civ.center, sea = w.seaLevel;
  const before = new Float32Array(w.height);
  assert.ok(heightAt(w, c.x, c.z) < 20, 'the town lies low (the case that used to dig a pool)');
  assert.equal(sim.castPower('tartarus', { x: c.x, z: c.z }).ok, true);
  run(sim, 12);
  const h = st.hazards.find((q) => q.kind === 'chasm');
  assert.ok(h && h.data.open > 0.8 && Array.isArray(h.data.plan));
  const R = h.r * 0.85;
  let low = Infinity, rim = -Infinity, dug = 0;
  for (let a = 0; a < 6.283; a += 0.1) for (let f = 0; f <= 1; f += 0.04) {
    const x = c.x + Math.cos(a) * R * f, z = c.z + Math.sin(a) * R * f, y = heightAt(w, x, z), y0 = heightAt({ ...w, height: before }, x, z);
    if (f > 0.5) rim = Math.max(rim, y);
    if (y < y0 - 0.5) { dug++; low = Math.min(low, y); }
  }
  assert.ok(dug > 50, 'the pit was dug');
  assert.ok(low >= sea + PIT_FLOOR - 0.6, `nothing it dug lies below the sea (lowest ${low.toFixed(2)} m)`);
  const floor = heightAt(w, c.x, c.z);
  assert.ok(rim - floor > 20, `deep from its lip (${(rim - floor).toFixed(1)} m)`);
  // closed: a scar a few metres deep, no water
  run(sim, 22);
  assert.equal(st.hazards.filter((q) => q.kind === 'chasm').length, 0);
  assert.ok(heightAt(w, c.x, c.z) > sea, 'the scar is dry ground');
});

test('a chasm on a high hill still digs deep, and never below the sea', () => {
  const sim = new Simulation(); sim.newGame({ seed: 7, godId: 'hades', peopleId: 'pedioi' }); sim.debug.unlockAll();
  const w = sim.state.world;
  let spot = null;
  for (let r = 300; r < 1300 && !spot; r += 40) for (let a = 0; a < 6.28 && !spot; a += 0.3) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (heightAt(w, x, z) > 90) spot = { x, z };
  }
  assert.ok(spot, 'a hill');
  const h0 = heightAt(w, spot.x, spot.z);
  assert.equal(sim.castPower('tartarus', spot).ok, true);
  run(sim, 12);
  const y = heightAt(w, spot.x, spot.z);
  assert.ok(h0 - y > 50, `a deep pit on high ground (${(h0 - y).toFixed(1)} m)`);
  assert.ok(y >= w.seaLevel + PIT_FLOOR - 0.6);
});

test('boats over the pit go down into it; a sky-ship rides on', () => {
  const sim = town(), st = sim.state, c = st.civ.center;
  const sunk = []; sim.events.on('boat:sunk', (e) => sunk.push(e.boat.id));
  const boat = { id: newId(st), civId: 0, kind: 'fishing', x: c.x + 20, z: c.z, y: 0, heading: 0, speed: 0, ph: 0, tx: c.x + 20, tz: c.z, until: 1e9, dx: c.x + 20, dz: c.z, a: 0 };
  const sky = { ...boat, id: newId(st), kind: 'skyship', y: 120 };
  st.boats.push(boat, sky);
  assert.equal(sim.castPower('tartarus', { x: c.x, z: c.z }).ok, true);
  run(sim, 3);
  assert.ok(!st.boats.includes(boat), 'the boat is gone');
  assert.ok(sunk.includes(boat.id), "'boat:sunk' was announced");
  assert.ok(!sunk.includes(sky.id), 'the sky-ship is not dragged down');
});

test('a pit saved half-open and loaded closes exactly as the run that was saved', () => {
  const a = town(), c = a.state.civ.center;
  assert.equal(a.castPower('tartarus', { x: c.x + 30, z: c.z }).ok, true);
  run(a, 6);
  const b = new Simulation(); b.load(snapOf(a));
  run(a, 30); run(b, 30);
  const ha = a.state.world.height, hb = b.state.world.height;
  let diff = 0; for (let i = 0; i < ha.length; i++) diff = Math.max(diff, Math.abs(ha[i] - hb[i]));
  assert.equal(diff, 0, 'bit-identical ground');
});

// ── 2. bridges ─────────────────────────────────────────────────────────────────────────────────────────────────────
test('the seed-7 city on both banks: an avenue bridges its river (wider than one block), joining dry ground', () => {
  const sim = town(), st = sim.state, w = st.world;
  run(sim, 4);
  const br = bridgeRoads(st);
  assert.ok(br.length >= 2, `bridge stretches laid (${br.length})`);
  assert.ok(br.every((r) => r.main === 1 && typeof r.k === 'string' && r.k[0] === 's'), 'on the avenue, as street pieces');
  roadGrid(sim);
  const spans = ctxOf(sim).bridgeSpans;
  assert.ok(spans.length >= 1);
  for (const s of spans) {
    assert.ok(s.len > 48 && s.len <= AVENUE_BRIDGE + 20, `a span longer than the old 48 m rule (${s.len.toFixed(0)} m)`);
    assert.ok(heightAt(w, s.ax, s.az) > w.seaLevel && heightAt(w, s.bx, s.bz) > w.seaLevel, 'both ends on dry banks');
  }
  // the street plan is a pure function of the plan, the buildings and the ground
  const again = town(); run(again, 4);
  assert.deepEqual([...streetPlan(again).keys()].sort(), [...streetPlan(sim).keys()].sort());
});

test('the walk grid crosses by the bridge, and a mortal on its deck walks dry at the road\'s pace', () => {
  const sim = town(), st = sim.state, w = st.world, ctx = ctxOf(sim);
  run(sim, 4);
  const wk = walkGrid(sim, true);
  roadGrid(sim);
  const r = bridgeRoads(st).find((q) => heightAt(w, (q.ax + q.bx) / 2, (q.az + q.bz) / 2) < w.seaLevel);
  assert.ok(r, 'a stretch over the water');
  const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
  const i = (((mz + 1536) / NC) | 0) * NN + (((mx + 1536) / NC) | 0);
  assert.equal(wk.ok[i], 1, 'the deck is walkable ground');
  assert.ok(wk.h[i] >= w.seaLevel, 'and dry');
  assert.ok(walkCost(sim, mx, mz) < Infinity);
  assert.equal(onBridge(ctx, mx, mz), true);
  // a mortal walking the deck toward the far end is not slowed to a wade
  const s = ctx.bridgeSpans[0];
  const p = { id: 999999, x: mx, z: mz, tx: s.bx, tz: s.bz, stuck: 0, bd: 1e9, av: 0, speed: 0, heading: 0 };
  stepMove(sim, ctx, p, 0.25, 2);
  assert.ok(p.speed >= 2, `full pace on the bridge (${p.speed})`);
});

test('a mortal about to wade the river toward the far bank goes round by the bridge when it is not far out of the way', () => {
  const sim = town(), st = sim.state, w = st.world, ctx = ctxOf(sim);
  run(sim, 4);
  roadGrid(sim);
  const s = ctx.bridgeSpans[0];
  const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, nx = uz, nz = -ux;
  // stand on the near bank beside the bridge, the target on the far bank beside it, a short way off the deck
  let from = null, to = null;
  for (const off of [20, -20, 30, -30, 40, -40]) {
    const fx = s.ax + nx * off - ux * 4, fz = s.az + nz * off - uz * 4, tx = s.bx + nx * off + ux * 6, tz = s.bz + nz * off + uz * 6;
    if (heightAt(w, fx, fz) > w.seaLevel + 0.3 && heightAt(w, tx, tz) > w.seaLevel + 0.3) { from = { x: fx, z: fz }; to = { x: tx, z: tz }; break; }
  }
  assert.ok(from, 'dry banks beside the bridge');
  const p = { id: 4242, x: from.x, z: from.z, tx: to.x, tz: to.z, stuck: 0, bd: 1e9, av: 0, speed: 0, heading: 0 };
  let onDeck = 0, waded = 0, arrived = false;
  for (let k = 0; k < 800 && !arrived; k++) {
    arrived = stepMove(sim, ctx, p, 0.25, 1.6);
    const wet = heightAt(w, p.x, p.z) < w.seaLevel;
    if (wet && onBridge(ctx, p.x, p.z)) onDeck++; else if (wet) waded++;
  }
  assert.ok(arrived, 'arrived on the far bank');
  assert.ok(onDeck > 5, `crossed on the deck (${onDeck} steps)`);
  assert.ok(waded <= 2, `did not wade the river (${waded} steps in the water)`);
  assert.equal(p.bv, null, 'the way round is forgotten on arrival');
});

test('a town with bridges saved and loaded goes on exactly as the run that was saved', () => {
  const a = town();
  run(a, 20);
  const b = new Simulation(); b.load(snapOf(a));
  run(a, 90); run(b, 90);
  const key = (s) => s.state.people.map((p) => `${p.id}:${p.x.toFixed(4)},${p.z.toFixed(4)}:${p.bv ? p.bv.join(',') : ''}`).join('|');
  assert.equal(key(b), key(a));
  assert.deepEqual(b.state.roads.map((r) => r.k + (r.bridge ? 'b' : '')), a.state.roads.map((r) => r.k + (r.bridge ? 'b' : '')));
});

test('a town from an older save keeps its plan: bridges are found over it, the plan itself is never relaid', () => {
  const a = town();
  const plan0 = JSON.stringify(a.state.civ.flags.plan);
  const snap = snapOf(a);
  // an old save: no bridges on its roads yet
  snap.rest = typeof snap.rest === 'string' ? JSON.parse(snap.rest) : snap.rest;
  snap.rest.roads = snap.rest.roads.filter((r) => !r.bridge);
  const b = new Simulation(); b.load(snap);
  run(b, 8);
  assert.equal(JSON.stringify(b.state.civ.flags.plan), plan0, 'the same plan');
  assert.ok(bridgeRoads(b.state).length > 0, 'the bridge is laid on it');
  // a rigid plan (a town from before organic streets) stays rigid
  const c = town(); c.state.civ.flags.plan = { v: 1, rigid: 1, rows: [[3, 3, 3, 3, 3, 3, 3], [3, 3, 3, 3, 3, 3, 3]], alleyU: [Array(10).fill(0), Array(10).fill(0)], alleyV: [Array(8).fill(0), Array(8).fill(0)], pu: [], pv: [] };
  const rigid = JSON.stringify(c.state.civ.flags.plan);
  streetPlan(c); run(c, 8);
  assert.equal(JSON.stringify(c.state.civ.flags.plan), rigid);
  assert.ok(frame(c).rigid);
});

// ── 4. the council keeps off the god's roads; a held people ────────────────────────────────────────────────────────
test("the council's own siting keeps off the roads the god has laid or ordained", () => {
  const sim = town(), st = sim.state, c = st.civ.center, api = sim.api;
  // an open, buildable spot out beyond the houses, then a road of the god's through it
  let spot = null;
  for (let r = 120; r < 300 && !spot; r += 12) for (let a = 0; a < 6.28 && !spot; a += 0.2) {
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (siteOk(sim, x, z, 8, {}) && siteOk(sim, x - 30, z, 8, {}) && siteOk(sim, x + 30, z, 8, {})) spot = { x, z };
  }
  assert.ok(spot, 'an open spot');
  assert.equal(siteOk(sim, spot.x, spot.z, 8, {}), true);
  const laid = api.layRoad(spot.x - 30, spot.z, spot.x + 30, spot.z, { raise: true });
  assert.equal(laid.ok, true, laid.reason);
  assert.equal(siteOk(sim, spot.x, spot.z, 8, {}), false, 'not across a road the god laid');
  assert.equal(siteOk(sim, spot.x, spot.z + 40, 8, {}), siteOk(sim, spot.x, spot.z + 40, 8, {}), 'stable');
  // ordained (not yet laid)
  const s2 = town();
  const o = s2.api.layRoad(spot.x - 30, spot.z, spot.x + 30, spot.z, {});
  assert.equal(o.ok, true, o.reason);
  assert.equal(siteOk(s2, spot.x, spot.z, 8, {}), false, 'not across a road the god has ordained');
  // and as the city grows, nothing it builds stands on the god's road
  run(sim, 240);
  for (const b of st.buildings) {
    if (b.civId !== 0 || b.data.ordained || b.status === 'ruin') continue;
    if (Math.hypot(b.x - spot.x, b.z - spot.z) < 30) assert.ok(Math.abs(b.z - spot.z) > 3, `${b.type} stands on the god's road`);
  }
});

test('a people held in stone: the summary says so, and an end in stone has words', () => {
  const s = new Simulation(); s.newGame({ seed: 510, godId: 'hades', peopleId: 'pedioi' }); s.debug.unlockAll();
  run(s, 2);
  const c = s.state.civ.center;
  assert.equal(s.castPower('petrify', { x: c.x, z: c.z }).ok, true);
  run(s, 20);
  const sum = s.api.civSummary();
  assert.equal(sum.held, true); assert.equal(sum.stone, true); assert.equal(sum.fate, 'held in stone');
  assert.equal(s.state.living.deaths.heldStone, true, 'the top bar reads it from the state');
  assert.equal(s.api.letShapedGo().ok, true);
  const end = s.api.civSummary();
  assert.equal(end.alive, false); assert.equal(end.cause, 'stone'); assert.equal(end.stone, false);
  assert.match(end.fate, /stone/);
  assert.equal(deathCause('stone'), 'Left in stone by the god');
  assert.equal(s.api.councilView().alive, false, 'the council is no more');
});
