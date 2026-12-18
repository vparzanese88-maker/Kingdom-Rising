// Fix wave 3: the civ caches a save must not outlive, the Great Hearth that one bolt scorches, ground that gives way
// under roads, walls and mortals (a chasm, a deep stroke of the god's hand), the guarding flock that is one sight,
// the ruinous-strike question (asked once, never a block), and the HUD's read of the patience gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { POWER_BY_ID } from '../../src/sim/data/powers.js';
import { AGES } from '../../src/sim/data/ages.js';
import { heightAt } from '../../src/sim/world.js';
import { buildingById } from '../../src/sim/civ/ctx.js';
import { ROAD_SINK } from '../../src/sim/civ/ground.js';
import { createPowerCasting } from '../../src/game/powerCasting.js';
import { EventBus } from '../../src/core/events.js';
import { createSettings } from '../../src/core/settings.js';
import { ageChecklist } from '../../src/ui/hud/civinfo.js';
import { powerTooltip, deathCause, DANGER_LINE } from '../../src/ui/hud/text.js';

const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const village = (seed = 7) => { const sim = new Simulation(); sim.newGame({ seed, godId: 'hades', peopleId: 'pedioi' }); run(sim, 10); return sim; };
let townSnap = null;
const town = () => {
  if (!townSnap) {
    const b = new Simulation(); b.newGame({ seed: 7, godId: 'hades', peopleId: 'pedioi' });
    b.debug.setAge(3); b.debug.unlockAll(); run(b, 10);
    townSnap = b.serialize();
  }
  const sim = new Simulation(); sim.load(JSON.parse(JSON.stringify(townSnap))); return sim;
};

// ── civ caches ───────────────────────────────────────────────────────────────────────────────────────────────────
test('after a load, the first new building does not hide every other one from the id index', () => {
  const src = village(), snap = JSON.parse(JSON.stringify(src.serialize()));
  const sim = new Simulation(); sim.load(snap);
  const old = sim.state.buildings.filter((b) => b.civId === 0);
  assert.ok(old.length >= 2);
  const c = sim.state.civ.center;
  const nb = sim.api.spawnBuilding('shelter', c.x + 70, c.z + 70, { complete: true });
  assert.ok(nb);
  for (const b of old) assert.equal(buildingById(sim, b.id), b, `building ${b.id} (${b.type}) is still found`);
  assert.equal(buildingById(sim, nb.id), nb);
  const homes = new Map(sim.state.people.filter((p) => p.alive && p.civId === 0).map((p) => [p.id, p.homeId]));
  run(sim, 4);
  let moved = 0;
  for (const p of sim.state.people) if (homes.has(p.id) && p.alive && homes.get(p.id) !== null && p.homeId !== homes.get(p.id)) moved++;
  assert.ok(moved <= 2, `${moved} people re-housed by a lost index`);
});

test('a save is a cache boundary for the civ core too: a city under a new volcano continues as its loaded copy', () => {
  // (seed 42: without the civ core's onSave the saved run and its copy part ways within a quarter second)
  const s = village(42);
  s.debug.unlockAll();
  run(s, 60);
  const c = s.state.civ.center;
  assert.equal(s.castPower('volcano', { x: c.x + 60, z: c.z + 30 }).ok, true);
  run(s, 3);
  const B = new Simulation(); B.load(JSON.parse(JSON.stringify(s.serialize())));
  for (let i = 0; i < 4 * 90; i++) { s.step(0.25); B.step(0.25); assert.equal(s.rng.s, B.rng.s, `the same at ${i / 4} s`); }
  const pick = (sim) => JSON.stringify(sim.state.people.map((p) => [p.id, p.alive, p.homeId, Math.round(p.x * 10), Math.round(p.z * 10)]));
  assert.equal(pick(s), pick(B));
  assert.equal(JSON.stringify(s.state.buildings.map((b) => [b.id, b.status, Math.round(b.hp)])), JSON.stringify(B.state.buildings.map((b) => [b.id, b.status, Math.round(b.hp)])));
});

// ── the Great Hearth ─────────────────────────────────────────────────────────────────────────────────────────────
test('one rank-I Thunderbolt scorches the Great Hearth but does not bring it down, and fire cannot burn it', () => {
  assert.ok(BUILDING_BY_ID.campfire.hp >= 200 && BUILDING_BY_ID.campfire.fireproof);
  for (const seed of [7, 42]) {
    const sim = village(seed), st = sim.state;
    const h = st.buildings.find((b) => b.type === 'campfire' && b.civId === 0);
    assert.equal(sim.castPower('lightning', { x: h.x, z: h.z }).ok, true);
    assert.notEqual(h.status, 'ruin', `seed ${seed}: the hearth stands`);
    assert.ok(h.hp < h.maxHp, 'it is scorched');
    run(sim, 30);
    assert.notEqual(h.status, 'ruin', `seed ${seed}: the fires round it do not finish it (hp ${h.hp})`);
    assert.notEqual(h.status, 'burning');
    assert.equal(sim.api.igniteBuilding(h, 1), undefined);
    assert.notEqual(h.status, 'burning', 'a fire cannot be set alight');
  }
  // the bolt is still a bolt: a hut beside it is gone
  const sim = village(7), st = sim.state;
  const hut = st.buildings.find((b) => b.type === 'shelter' && b.status === 'active');
  if (hut) { sim.castPower('lightning', { x: hut.x, z: hut.z }); assert.equal(hut.status, 'ruin'); }
});

// ── ground that gives way ─────────────────────────────────────────────────────────────────────────────────────────
function lowerAt(sim, x, z, strokes = 60) {
  sim.castPower('lower', { x, z }, { phase: 'start', dt: 0 });
  for (let i = 0; i < strokes; i++) sim.castPower('lower', { x, z }, { phase: 'hold', dt: 0.1 });
  sim.castPower('lower', { x, z }, { phase: 'end', dt: 0 });
}

test('a road whose ground the god tears away is taken up, and a route out is found again round the pit', () => {
  const sim = town(), st = sim.state, c = st.civ.center;
  const rd = st.roads.filter((r) => typeof r.k === 'string' && r.k[0] === 'r').sort((a, b) => Math.hypot(b.ax - c.x, b.az - c.z) - Math.hypot(a.ax - c.x, a.az - c.z))[0];
  assert.ok(rd, 'a routed road out of town');
  const x = (rd.ax + rd.bx) / 2, z = (rd.az + rd.bz) / 2, h0 = heightAt(st.world, x, z);
  let changed = 0; sim.events.on('roads:changed', () => changed++);
  lowerAt(sim, x, z);
  assert.ok(heightAt(st.world, x, z) < h0 - 20, 'a deep pit');
  assert.ok(!st.roads.includes(rd), 'the road over it is gone');
  assert.ok(rd.sunk >= ROAD_SINK);
  assert.ok(changed > 0, 'roads:changed told the renderer');
  const prefix = rd.k.slice(0, rd.k.indexOf(':') + 1);
  assert.equal(st.roads.filter((r) => r.k && r.k.startsWith(prefix)).length, 0, 'the whole route is taken up');
});

test('a street piece over sunk ground is not laid again until the ground comes back', () => {
  const sim = town(), st = sim.state, c = st.civ.center;
  const rd = st.roads.filter((r) => typeof r.k === 'string' && r.k[0] === 's').sort((a, b) => Math.hypot((a.ax + a.bx) / 2 - c.x - 60, (a.az + a.bz) / 2 - c.z) - Math.hypot((b.ax + b.bx) / 2 - c.x - 60, (b.az + b.bz) / 2 - c.z))[0];
  assert.ok(rd);
  const key = rd.k, x = (rd.ax + rd.bx) / 2, z = (rd.az + rd.bz) / 2;
  lowerAt(sim, x, z, 30);
  assert.ok(!st.roads.some((r) => r.k === key), 'taken up');
  run(sim, 12);
  const wanted = st.civ.flags.sunkRoads && key in st.civ.flags.sunkRoads;
  if (wanted) assert.ok(!st.roads.some((r) => r.k === key), 'not laid again into the pit');
  // nothing of the town plan is laid on ground that sank from under it
  for (const k of Object.keys(st.civ.flags.sunkRoads || {})) assert.ok(!st.roads.some((r) => r.k === k), k);
});

test('a city wall whose line sinks into the god\'s pit falls, and it is the god\'s deed', () => {
  const sim = town(), st = sim.state;
  const wall = st.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && b.status !== 'ruin');
  assert.ok(wall, 'an age-3 town has a wall');
  const R = wall.data.radius, x = wall.x + R, z = wall.z;
  const razed0 = (st.god.deeds && st.god.deeds.razed) || 0;
  lowerAt(sim, x, z, 30);
  assert.equal(wall.status, 'ruin', `the wall fell (sunk ${wall.data.sunk})`);
  assert.ok(((st.god.deeds && st.god.deeds.razed) || 0) > razed0, 'credited to the god');
});

test('mortals whose ground is torn away fall to their deaths, credited to the god; ground lowered slowly is ridden down', () => {
  const sim = town(), st = sim.state, c = st.civ.center;
  const spot = { x: c.x + 320, z: c.z + 40 };
  const p = sim.api.spawnPerson({ x: spot.x, z: spot.z, civId: 0, age: 30 });
  assert.ok(p);
  const died = []; sim.events.on('person:died', (e) => { if (e.p === p) died.push(e); });
  lowerAt(sim, spot.x, spot.z, 40);
  assert.equal(p.alive, false);
  assert.equal(died[0].cause, 'fall');
  assert.equal(died[0].byGod, true);
  assert.equal(deathCause('fall'), 'Fell when the ground gave way');
  // a gentle stroke, a second apart each time: no one falls
  const q = sim.api.spawnPerson({ x: spot.x - 200, z: spot.z - 60, civId: 0, age: 30 });
  for (let i = 0; i < 6; i++) { sim.castPower('lower', { x: q.x, z: q.z }, { phase: 'start', dt: 0 }); sim.castPower('lower', { x: q.x, z: q.z }, { phase: 'hold', dt: 0.05 }); sim.castPower('lower', { x: q.x, z: q.z }, { phase: 'end', dt: 0 }); run(sim, 1.25); }
  assert.equal(q.alive, true, 'ridden down, not thrown');
});

test('the Gate of Tartarus opened on the edge of the town: the wall it crosses falls, those in the pit are lost to the god\'s hand', () => {
  const sim = town(), st = sim.state;
  const wall = st.buildings.find((b) => b.civId === 0 && BUILDING_BY_ID[b.type].shape === 'ring' && b.status !== 'ruin');
  const x = wall.x + wall.data.radius, z = wall.z;
  const deaths = []; sim.events.on('person:died', (e) => { if (e.p.civId === 0) deaths.push(e); });
  assert.equal(sim.castPower('tartarus', { x, z }).ok, true);
  run(sim, 12);
  assert.equal(wall.status, 'ruin');
  assert.ok(deaths.length > 0, 'someone stood there');
  assert.ok(deaths.every((d) => d.byGod), 'every death is the god\'s');
  assert.ok(deaths.some((d) => d.cause === 'tartarus'));
  for (const r of st.roads) {
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    if (Math.hypot(mx - x, mz - z) < 60) assert.ok(heightAt(st.world, mx, mz) > heightAt(st.world, x, z) - 1 || !(r.sunk >= ROAD_SINK), 'no road left hanging over the pit');
  }
});

// ── a pack is one sight ──────────────────────────────────────────────────────────────────────────────────────────
test('a guarding flock is one sight to the mortals, not five', () => {
  const sim = town(), st = sim.state, c = st.civ.center;
  sim.api.spawnCreature('harpy', c.x, c.z, { owner: 'god', stance: 'guard' });
  assert.equal(st.creatures.filter((q) => q.type === 'harpy').length, 5);
  let sights = 0; sim.events.on('deed', (d) => { if (d.type === 'creature' && d.what === 'sight') sights++; });
  run(sim, 90);
  assert.ok(sights <= 4, `${sights} sightings of one flock in 90 s`);
});

// ── the ruinous-strike question ───────────────────────────────────────────────────────────────────────────────────
function stubCasting(fp) {
  const casts = [], modals = [];
  const events = new EventBus();
  const settings = createSettings({ params: {}, events, uiRoot: null });
  const game = {
    events, settings,
    sim: { canCast: () => ({ ok: true }), castPower: (id, t) => { casts.push({ id, x: t.x, z: t.z }); return { ok: true }; }, api: { powerFootprint: (id, x, z) => fp(id, x, z) } },
    input: { mouse: { pressed: 1, buttons: 1, x: 0, y: 0 }, wasPressed: () => false, isDown: () => false },
    ui: { toast: () => {}, modal: (o) => { modals.push(o); const box = { checked: !!game.tick }; if (o.onFinish) o.onFinish(game.answer, { querySelector: () => box }); return Promise.resolve(game.answer || 'cancel'); } },
    engine: { cameraRig: { focus: { x: 0, y: 0, z: 0 } } },
    state: { people: [], creatures: [], fauna: [], buildings: [], rivals: [] },
  };
  const ctl = { selectedPower: null, hover: { x: 10, y: 0, z: 20 }, brushScale: 1, summonStance: 'guard', powerShape: 'beast', powerVariant: null };
  const casting = createPowerCasting(game, ctl, () => null);
  return { game, ctl, casting, casts, modals };
}
const tickOnce = () => new Promise((r) => setTimeout(r, 0));
const lethal = (id) => ({ lethal: POWER_BY_ID[id].danger === 'city', people: 9, total: 12, buildings: 5 });

test('the first ruinous strike of a session is asked about once; declining casts nothing, striking casts where it was aimed', async () => {
  const { game, ctl, casting, casts, modals } = stubCasting(lethal);
  casting.arm('meteor');
  casting.update(0.016, true, false);
  await tickOnce();
  assert.equal(modals.length, 1);
  assert.match(modals[0].html, /This will likely destroy your people\. Strike anyway\?/);
  assert.match(modals[0].html, /9 of your 12 people/);
  assert.match(modals[0].html, /Don't ask again/);
  assert.equal(casts.length, 0, 'declined: nothing falls');
  assert.equal(ctl.selectedPower, 'meteor', 'and the power stays in hand');
  game.answer = 'cast';
  casting.update(0.016, true, false);
  ctl.hover = { x: 99, y: 0, z: 99 };   // the cursor moves while the dialog is up
  await tickOnce();
  assert.deepEqual(casts, [{ id: 'meteor', x: 10, z: 20 }], 'struck where it was aimed');
  // never again this session, for any power
  casting.update(0.016, true, false);
  casting.arm('judgement'); casting.update(0.016, true, false);
  await tickOnce();
  assert.equal(modals.length, 2);
  assert.equal(casts.length, 3);
  assert.equal(game.settings.get('askBeforeRuin'), true, 'the setting is untouched without the tick');
});

test('a strike that spares the people, or a power that cannot end a city, is never asked about; "Don\'t ask again" is kept', async () => {
  const safe = stubCasting(() => ({ lethal: false, people: 1, total: 30 }));
  safe.casting.arm('meteor'); safe.casting.update(0.016, true, false);
  safe.casting.arm('lightning'); safe.casting.update(0.016, true, false);
  await tickOnce();
  assert.equal(safe.modals.length, 0);
  assert.deepEqual(safe.casts.map((c) => c.id), ['meteor', 'lightning']);

  const s = stubCasting(lethal);
  s.game.answer = 'cast'; s.game.tick = true;
  s.casting.arm('volcano'); s.casting.update(0.016, true, false);
  await tickOnce();
  assert.equal(s.game.settings.get('askBeforeRuin'), false, 'ticked: stored in settings');
  assert.equal(s.casts.length, 1);
  const again = stubCasting(lethal);
  again.game.settings.set('askBeforeRuin', false);
  again.casting.arm('volcano'); again.casting.update(0.016, true, false);
  await tickOnce();
  assert.equal(again.modals.length, 0, 'the setting off: no question at all');
  assert.equal(again.casts.length, 1);
});

// ── HUD reads ─────────────────────────────────────────────────────────────────────────────────────────────────────
test('the age checklist asks for the crowd the sim asks for today (the patience gate)', () => {
  const req = AGES[1].requires;
  const st = { civ: { age: 1, ageProgress: 0, stats: { pop: Math.ceil(req.pop * 0.8) }, res: { knowledge: 0, aether: 0 }, flags: { popNeed: Math.ceil(req.pop * 0.75) } }, buildings: [], people: [] };
  const pop = ageChecklist(st).items.find((it) => it.kind === 'pop');
  assert.equal(pop.need, Math.ceil(req.pop * 0.75));
  assert.equal(pop.ok, true);
  assert.equal(pop.eased, true);
  assert.equal(pop.full, req.pop);
  st.civ.flags = {};
  assert.equal(ageChecklist(st).items.find((it) => it.kind === 'pop').need, req.pop, 'no flag: the full number');
});

test('a power that can end a young people says so in its tooltip', () => {
  const game = { state: { god: { id: 'zeus', unlocked: { meteor: true, lightning: true }, powers: {} } }, sim: null };
  assert.ok(powerTooltip(game, 'meteor').includes(DANGER_LINE));
  assert.ok(!powerTooltip(game, 'lightning').includes(DANGER_LINE));
  assert.ok(!powerTooltip(game, 'world_end').includes(DANGER_LINE), 'a world-ender has its own, stronger line');
});
