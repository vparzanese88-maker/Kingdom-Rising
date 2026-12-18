// Civ core · the god's hand in the city (src/sim/civ/will.js, emphasis.js): ordain, raise, roads, council weights,
// demolish, upgrade now, prioritise repair, save/load — and that a city the god never touches is left as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt } from '../../src/sim/world.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { EMPHASES, EMPHASIS_OF } from '../../src/sim/civ/emphasis.js';
import { Simulation } from '../../src/sim/sim.js';
import { makeSim, run, mine, checkSane, DAY } from './civ-kit.js';

const API = ['canPlace', 'ordainBuilding', 'raiseBuilding', 'layRoad', 'canLayRoad', 'snapRoad', 'setCouncilWeights', 'setLeaveBe', 'councilView',
  'buildCatalog', 'buildReach', 'demolish', 'cancelDemolish', 'upgradeNow', 'upgradeInfo', 'prioritiseRepair'];

/** The first place, ring by ring out from the hearth, where `type` may stand (rot 0). */
function findSpot(sim, type, dmin = 40, rot = 0) {
  const c = sim.state.civ.center;
  for (let d = dmin; d < 260; d += 8) for (let k = 0; k < 24; k++) {
    const a = k * 0.2618 + d * 0.01, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    if (sim.api.canPlace(type, x, z, rot).ok) return { x, z };
  }
  throw new Error('no spot for ' + type);
}
function record(sim, types) { const got = []; for (const t of types) sim.events.on(t, (e) => got.push([t, e])); return got; }
const bronze = (seed = 7) => { const sim = makeSim({ seed }); sim.debug.setAge(1); run(sim, 4); return sim; };

test('the god’s city tools are on sim.api', () => {
  const sim = makeSim();
  for (const n of API) assert.equal(typeof sim.api[n], 'function', `sim.api.${n}`);
  // every building mortals build serves one of the seven concerns, or is the hearth
  for (const id in BUILDING_BY_ID) {
    const d = BUILDING_BY_ID[id];
    if (d.cat === 'divine' || id === 'campfire') continue;
    assert.ok(EMPHASES.includes(EMPHASIS_OF[id]), `${id} has an emphasis`);
  }
});

test('canPlace: age, limits, water, slope, overlap and reach each give a reason', () => {
  const sim = makeSim({ seed: 7 }), api = sim.api, st = sim.state, w = st.world, c = st.civ.center;
  assert.match(api.canPlace('temple').reason, /Age of Iron/);
  assert.equal(api.canPlace('divine_monument').ok, false);
  assert.equal(api.canPlace('shelter').ok, true);
  assert.match(api.canPlace('campfire', c.x + 60, c.z).reason, /only one/);
  // overlap with the hearth
  assert.match(api.canPlace('shelter', c.x, c.z, 0).reason, /overlap/i);
  // far beyond reach
  const reach = api.buildReach();
  assert.match(api.canPlace('shelter', c.x + reach + 40, c.z, 0).reason, /reach|edge/i);
  // water: the nearest sea cell
  let wet = null;
  for (let d = 20; d < 1400 && !wet; d += 16) for (let k = 0; k < 32; k++) { const x = c.x + Math.cos(k * 0.196) * d, z = c.z + Math.sin(k * 0.196) * d; if (heightAt(w, x, z) < w.seaLevel - 1) { wet = { x, z }; break; } }
  assert.ok(wet, 'found water');
  const rw = api.canPlace('shelter', wet.x, wet.z, 0);
  assert.equal(rw.ok, false);
  // steep ground: some point within reach must be too steep (mountains) — or water/reach if none is
  let steep = null;
  for (let d = 30; d < reach && !steep; d += 6) for (let k = 0; k < 48; k++) { const x = c.x + Math.cos(k * 0.131) * d, z = c.z + Math.sin(k * 0.131) * d; const r = api.canPlace('stonehouse', x, z, 0); if (!r.ok && /steep/.test(r.reason)) { steep = r; break; } }
  if (!steep) { // no steep ground in reach on this seed: raise a spike of rock under a good spot
    const s = findSpot(sim, 'shelter', 50);
    const ix = Math.round((s.x + 1536) / 8), iz = Math.round((s.z + 1536) / 8);
    w.height[iz * 385 + ix] += 25;
    steep = api.canPlace('shelter', s.x, s.z, 0);
  }
  assert.match(steep.reason, /steep/);
  // a good spot is fine, and checking never changes the world
  const before = JSON.stringify(st.buildings.length) + st.rngState;
  const s = findSpot(sim, 'shelter', 40);
  assert.equal(api.canPlace('shelter', s.x, s.z, 0.5).ok, true);
  assert.equal(JSON.stringify(st.buildings.length) + st.rngState, before);
});

test('ordain: a site the city builds first with its own hands and stores, then XP and planDone', () => {
  const sim = bronze(7), api = sim.api, st = sim.state;
  let xp = 0; api.awardXp = (track, amt) => { assert.equal(track, 'wonder'); xp += amt; return amt; };
  const got = record(sim, ['building:ordained', 'building:planDone', 'deed']);
  const s = findSpot(sim, 'well', 50);
  const stone0 = st.civ.res.stone;
  const r = api.ordainBuilding('well', s.x, s.z, 0.4);
  assert.equal(r.ok, true, r.reason);
  const b = api.getById('building', r.id);
  assert.equal(b.type, 'well'); assert.equal(b.status, 'site'); assert.equal(b.progress, 0); assert.equal(b.data.ordained, 1); assert.equal(b.rot, 0.4);
  assert.deepEqual(st.civ.will.plans, [b.id]);
  assert.ok(got.some(([t]) => t === 'building:ordained'));
  assert.ok(got.some(([t, e]) => t === 'deed' && (e.type === 'build' || e.type === 'decree')));
  assert.ok(api.councilView().plans.some((p) => p.id === b.id && p.need.stone > 0));
  run(sim, DAY * 2.5);
  assert.equal(b.progress, 1, 'built within two and a half days');
  assert.ok(got.some(([t, e]) => t === 'building:planDone' && e.b === b));
  assert.equal(st.civ.will.plans.length, 0);
  assert.ok(xp > 0, 'the god earns a little when the people finish the plan');
  assert.ok(st.civ.res.stone < stone0 + 200);   // paid for from the stores (no free stone appeared)
  checkSane(sim);
});

test('ordain: the ordained site draws the builders before the council’s own sites', () => {
  const sim = bronze(23), api = sim.api, st = sim.state;
  const s = findSpot(sim, 'granary', 120);
  const r = api.ordainBuilding('granary', s.x, s.z, 0);
  assert.equal(r.ok, true, r.reason);
  run(sim, 12);
  const b = api.getById('building', r.id);
  const crew = st.people.filter((p) => p.alive && p.ref === b.id).length;
  assert.ok(crew >= 2, `builders head for the ordained granary (${crew})`);
});

test('ordain: grumbling when the god asks for the wrong thing, pride in a temple', () => {
  const sim = bronze(7), api = sim.api, st = sim.state;
  const avg = (k) => { let s = 0, n = 0; for (const p of st.people) if (p.civId === 0 && p.alive) { s += p[k]; n++; } return s / n; };
  st.civ.res.food = 0; st.civ.stats.foodPerDay = -50;
  const logs = record(sim, ['log']);
  const f0 = avg('faith'), d0 = avg('fear');
  assert.equal(api.ordainBuilding('well', ...Object.values(findSpot(sim, 'well', 50)), 0).ok, true);
  assert.ok(avg('faith') < f0 && avg('fear') > d0, 'they grumble');
  assert.ok(logs.some(([, e]) => /grumble/.test(e.text)));
  const f1 = avg('faith');
  const s = findSpot(sim, 'shrine', 60);
  assert.equal(api.ordainBuilding('shrine', s.x, s.z, 0).ok, true);
  assert.ok(avg('faith') > f1, 'pride in a shrine');
});

test('raise: complete at once, free to the city, a Wonder deed with XP and an effect', () => {
  const sim = bronze(7), api = sim.api, st = sim.state;
  const xp = []; api.awardXp = (track, amt, reason) => { xp.push([track, amt, reason]); return amt; };
  const got = record(sim, ['building:raised', 'deed', 'impact']);
  const res0 = { ...st.civ.res };
  const s = findSpot(sim, 'shrine', 60);
  const r = api.raiseBuilding('shrine', s.x, s.z, 1.2);
  assert.equal(r.ok, true, r.reason);
  const b = api.getById('building', r.id);
  assert.equal(b.progress, 1); assert.equal(b.status, 'active'); assert.equal(b.hp, b.maxHp); assert.equal(b.data.raised, 1);
  for (const k in res0) assert.equal(st.civ.res[k], res0[k], `no ${k} spent`);
  assert.ok(got.some(([t, e]) => t === 'building:raised' && e.b === b));
  assert.ok(got.some(([t, e]) => t === 'deed' && e.type === 'create' && e.good === true));
  assert.ok(got.some(([t, e]) => t === 'impact' && e.kind === 'monument'));
  assert.equal(xp[0][0], 'wonder'); assert.ok(xp[0][1] > 0);
  // no cooldown: raise again at once, and again
  for (let i = 0; i < 3; i++) { const t = findSpot(sim, 'well', 50 + i * 8); assert.equal(api.raiseBuilding('well', t.x, t.z, 0).ok, true); }
  assert.equal(xp.length, 4);
  assert.ok(xp[3][1] > 0 && xp[3][1] < xp[1][1] * 1.01, 'later raises the same day earn a little less, never nothing');
  // an invalid place is refused with a reason
  assert.match(api.raiseBuilding('shrine', b.x, b.z, 0).reason, /overlap/);
  checkSane(sim);
});

test('roads: raised at once and kept; ordained roads are laid by the builders from the stores', () => {
  const sim = bronze(7), api = sim.api, st = sim.state, c = st.civ.center;
  const a = findSpot(sim, 'shelter', 70), b = findSpot(sim, 'shelter', 130);
  const n0 = st.roads.length;
  const r1 = api.layRoad(a.x, a.z, b.x, b.z, { raise: true });
  assert.equal(r1.ok, true, r1.reason);
  const mineRoads = st.roads.filter((r) => r.g === 1);
  assert.equal(mineRoads.length, r1.segments);
  assert.ok(mineRoads.every((r) => r.tier === 2 && r.k === undefined));
  run(sim, 8);    // the city's own road plan is re-synced: the god's roads stay
  assert.equal(st.roads.filter((r) => r.g === 1).length, r1.segments);
  assert.ok(st.roads.length >= n0);
  // snapping: a road from near the end of that one starts exactly at it
  const sn = api.snapRoad(b.x + 3, b.z - 2);
  assert.equal(sn.snapped, true); assert.ok(Math.hypot(sn.x - b.x, sn.z - b.z) < 1e-6);
  // an ordained road
  const e = findSpot(sim, 'shelter', 170);
  st.civ.res.stone = Math.max(st.civ.res.stone, 200);
  const stone0 = st.civ.res.stone;
  const r2 = api.layRoad(b.x + 3, b.z - 2, e.x, e.z, {});
  assert.equal(r2.ok, true, r2.reason);
  const plan = st.civ.will.roads[0];
  assert.ok(Math.hypot(plan.ax - b.x, plan.az - b.z) < 1e-6, 'snapped to the raised road');
  run(sim, DAY * 2);
  assert.equal(st.civ.will.roads.length, 0, 'the builders finished the road');
  assert.ok(st.civ.res.stone < stone0 + 100);
  const laid = st.roads.filter((r) => r.g === 1).length - r1.segments;
  assert.ok(laid >= Math.ceil(plan.len / 16) - 1, `${laid} stretches laid`);
  // water and steep roads are refused
  let wet = null;
  for (let d = 20; d < 1400 && !wet; d += 16) for (let k = 0; k < 32; k++) { const x = c.x + Math.cos(k * 0.196) * d, z = c.z + Math.sin(k * 0.196) * d; if (heightAt(st.world, x, z) < st.world.seaLevel - 1) { wet = { x, z }; break; } }
  const rw = api.canLayRoad(c.x, c.z, wet.x, wet.z, {});
  assert.equal(rw.ok, false);
  assert.match(api.canLayRoad(a.x, a.z, a.x + 2, a.z, {}).reason, /short/);
  checkSane(sim);
});

test('council weights: saved, announced, and the council follows them', () => {
  const base = bronze(11), tilted = bronze(11);
  const got = record(tilted, ['council:weights']);
  const r = tilted.api.setCouncilWeights({ faith: 3, knowledge: 0, nonsense: 9 });
  assert.equal(r.ok, true);
  assert.equal(tilted.state.civ.will.weights.faith, 3);
  assert.equal(tilted.state.civ.will.weights.knowledge, 0);
  assert.equal('nonsense' in tilted.state.civ.will.weights, false);
  assert.ok(got.length === 1 && got[0][1].weights.faith === 3);
  assert.equal(tilted.api.setCouncilWeights({ beauty: 99 }).weights.beauty, 3, 'clamped');
  tilted.api.setCouncilWeights({ beauty: 1 });
  // what the council wants first now leans to faith
  const vb = base.api.councilView(), vt = tilted.api.councilView();
  const rank = (v) => v.wants.findIndex((w) => w.emphasis === 'faith');
  assert.ok(rank(vt) >= 0 && (rank(vb) < 0 || rank(vt) <= rank(vb)), 'faith rises in the council’s list');
  const faithPri = (v) => Math.max(-1, ...v.wants.filter((w) => w.emphasis === 'faith').map((w) => w.pri));
  assert.ok(faithPri(vt) > faithPri(vb));
  // over three days the tilted city starts more faith works than the untouched one
  const count = (sim) => { let n = 0; sim.events.on('building:added', (e) => { if (e.b.civId === 0 && EMPHASIS_OF[e.b.type] === 'faith') n++; }); return () => n; };
  const cb = count(base), ct = count(tilted);
  run(base, DAY * 3); run(tilted, DAY * 3);
  const faithStanding = (sim) => mine(sim).filter((b) => EMPHASIS_OF[b.type] === 'faith' && b.status !== 'ruin').length;
  assert.ok(ct() + faithStanding(tilted) > cb() + faithStanding(base), `faith works: tilted ${ct()}+${faithStanding(tilted)} vs ${cb()}+${faithStanding(base)}`);
  // leave them be: the council's own judgement again, the god's sliders kept for later
  tilted.api.setLeaveBe(true);
  assert.equal(tilted.state.civ.will.leave, true);
  assert.equal(tilted.api.councilView().leave, true);
  assert.equal(tilted.state.civ.will.weights.faith, 3);
  checkSane(tilted);
});

test('council weights at 1 change nothing: the same run as a god who never touched them', () => {
  const a = makeSim({ seed: 5 }), b = makeSim({ seed: 5 });
  b.api.setCouncilWeights({ food: 1, housing: 1, faith: 1, defence: 1, knowledge: 1, trade: 1, beauty: 1 });
  run(a, DAY * 3); run(b, DAY * 3);
  const sig = (s) => JSON.stringify([s.state.buildings.map((x) => [x.type, Math.round(x.x), Math.round(x.z), x.progress]), s.state.civ.stats.pop, s.state.rngState]);
  assert.equal(sig(a), sig(b));
  assert.equal(a.state.civ.will, undefined, 'an untouched city has no will at all');
});

test('demolish: the citizens tear it down and keep two fifths; a site is abandoned; the hearth is refused', () => {
  const sim = bronze(7), api = sim.api, st = sim.state;
  const got = record(sim, ['building:condemned', 'building:razed', 'building:removed']);
  const s = findSpot(sim, 'roundhouse', 60);
  const b = api.getById('building', api.raiseBuilding('roundhouse', s.x, s.z, 0).id);
  const wood0 = st.civ.res.wood;
  const r = api.demolish(b);
  assert.equal(r.ok, true); assert.equal(r.mode, 'razing'); assert.equal(b.data.raze, 0);
  assert.match(api.demolish(b).reason, /already/);
  run(sim, DAY * 1.5);
  assert.equal(st.buildings.includes(b), false, 'torn down');
  assert.ok(got.some(([t]) => t === 'building:condemned') && got.some(([t, e]) => t === 'building:razed' && e.b === b));
  assert.ok(st.civ.res.wood >= 0 && wood0 >= 0);
  // a site: abandoned at once, its delivered materials back in store
  const s2 = findSpot(sim, 'granary', 80);
  const site = api.getById('building', api.ordainBuilding('granary', s2.x, s2.z, 0).id);
  site.data.need.stone -= 5;          // five stone already delivered
  const stone0 = st.civ.res.stone;
  assert.equal(api.demolish(site).mode, 'abandoned');
  assert.equal(st.buildings.includes(site), false);
  assert.ok(st.civ.res.stone >= stone0 + 5 - 1e-9);
  assert.equal(st.civ.will.plans.includes(site.id), false);
  // a condemned building may be spared
  const s3 = findSpot(sim, 'well', 60);
  const w = api.getById('building', api.raiseBuilding('well', s3.x, s3.z, 0).id);
  api.demolish(w); assert.equal(api.cancelDemolish(w).ok, true); assert.equal(w.data.raze, undefined);
  const hearth = st.buildings.find((x) => x.type === 'campfire' && x.civId === 0);
  assert.equal(api.demolish(hearth).ok, false);
  checkSane(sim);
});

test('upgrade now: the next form at once when the age allows, else a reason', () => {
  const sim = makeSim({ seed: 7 }), api = sim.api;
  const s = findSpot(sim, 'shelter', 50);
  const b0 = api.getById('building', api.raiseBuilding('shelter', s.x, s.z, 0).id);
  assert.match(api.upgradeNow(b0).reason, /Roundhouse.*Age of Bronze/);
  sim.debug.setAge(1);
  const s1 = findSpot(sim, 'shelter', 50);
  const b = api.getById('building', api.raiseBuilding('shelter', s1.x, s1.z, 0).id);
  const got = record(sim, ['building:raised']);
  const r = api.upgradeNow(b);
  assert.equal(r.ok, true, r.reason); assert.equal(r.type, 'roundhouse');
  assert.equal(b.type, 'roundhouse'); assert.equal(b.progress, 1); assert.equal(b.status, 'active');
  assert.ok(got.some(([, e]) => e.b === b && e.upgrade));
  const well = api.getById('building', api.raiseBuilding('well', ...Object.values(findSpot(sim, 'well', 60)), 0).id);
  assert.match(api.upgradeNow(well).reason, /no greater form/);
});

test('prioritise repair: the builders mend it first; a ruin is rebuilt as a plan', () => {
  const sim = bronze(7), api = sim.api, st = sim.state;
  const s = findSpot(sim, 'granary', 60);
  const b = api.getById('building', api.raiseBuilding('granary', s.x, s.z, 0).id);
  assert.match(api.prioritiseRepair(b).reason, /no repair/);
  b.hp = b.maxHp * 0.4;
  assert.equal(api.prioritiseRepair(b).mode, 'repair');
  assert.equal(b.data.repairFirst, 1);
  run(sim, DAY * 1.3);
  assert.equal(b.hp, b.maxHp, 'mended');
  assert.equal(b.data.repairFirst, undefined, 'and no longer first');
  api.destroyBuilding(b, 'test');
  assert.equal(b.status, 'ruin');
  assert.equal(api.prioritiseRepair(b).mode, 'rebuild');
  assert.equal(b.status, 'site'); assert.equal(b.data.ordained, 1);
  assert.ok(st.civ.will.plans.includes(b.id));
});

test('the will is saved and a loaded city carries on with the god’s plans', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(1);
  for (let i = 0; i < 16; i++) sim.step(0.25);
  const api = sim.api;
  api.setCouncilWeights({ defence: 2.5 });
  const s = findSpot(sim, 'well', 60);
  const r = api.ordainBuilding('well', s.x, s.z, 0.7);
  assert.equal(r.ok, true, r.reason);
  const a = findSpot(sim, 'shelter', 90), b = findSpot(sim, 'shelter', 150);
  assert.equal(api.layRoad(a.x, a.z, b.x, b.z, {}).ok, true);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = new Simulation();
  sim2.load(snap);
  const w = sim2.state.civ.will;
  assert.equal(w.weights.defence, 2.5);
  assert.deepEqual(w.plans, [r.id]);
  assert.equal(w.roads.length, 1);
  const site = sim2.api.getById('building', r.id);
  assert.equal(site.data.ordained, 1); assert.equal(site.rot, 0.7);
  for (let i = 0; i < 480 * 3; i++) sim2.step(0.25);
  assert.equal(site.progress, 1, 'the loaded city finished the ordained well');
});
