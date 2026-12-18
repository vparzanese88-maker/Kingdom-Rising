// Civ core · the settlement on its own: growth, construction, starvation, the ages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt } from '../../src/sim/world.js';
import { AGES } from '../../src/sim/data/ages.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { PATIENCE_FLOOR } from '../../src/sim/civ/ages.js';
import { makeSim, run, citizens, mine, checkSane, spotNear, DAY } from './civ-kit.js';

test('a camp left alone for 24 days grows, builds, learns — and nothing goes NaN', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state, civ = st.civ, w = st.world;
  const founders = citizens(sim).length, firstBuildings = mine(sim).length;
  const ages = [];
  sim.events.on('age:advanced', (e) => ages.push(e));
  let statsTicks = 0, lastPopSeen = -1;
  for (let d = 0; d < 24; d++) {
    run(sim, DAY);
    checkSane(sim);
    assert.equal(civ.stats.pop, citizens(sim).length, 'civ.stats.pop is kept current');
    if (civ.stats.pop !== lastPopSeen) { statsTicks++; lastPopSeen = civ.stats.pop; }
    // nobody is left standing in deep water or wandering off the island
    for (const p of citizens(sim)) assert.ok(heightAt(w, p.x, p.z) > w.seaLevel - 1.6, `${p.name} (${p.task}) is in deep water on day ${d}`);
  }
  assert.equal(st.time.day, 24);
  const P = citizens(sim), B = mine(sim);
  assert.ok(P.length > founders + 6, `population grew: ${founders} → ${P.length}`);
  assert.ok(B.length > firstBuildings + 5, `the camp built: ${firstBuildings} → ${B.length} buildings`);
  assert.ok(B.filter((b) => b.status === 'active' && b.progress === 1).length > firstBuildings + 3, 'buildings were completed');
  assert.ok(civ.stats.births > 0, 'children were born');
  assert.ok(P.some((p) => p.age < 14) && P.some((p) => p.role === 'child'), 'there are children');
  assert.ok(civ.res.knowledge > 30, `knowledge accrues (${civ.res.knowledge.toFixed(0)})`);
  assert.ok(civ.res.food > 20, 'the camp feeds itself');
  assert.ok(civ.age >= 1, 'the Age of Bronze is reached within 24 days');
  assert.equal(ages.length, civ.age);
  assert.equal(ages[0].age, 1); assert.equal(ages[0].def, AGES[1]);
  assert.ok(st.log.some((l) => /enters the Age of Bronze/.test(l.text)), 'the new age is announced in the log');
  assert.ok(civ.travel >= 1, 'travel tier follows the age');
  assert.ok(statsTicks > 3);
  // people have homes and jobs and say what they are doing
  const adults = P.filter((p) => p.age >= 14);
  assert.ok(adults.filter((p) => p.homeId != null).length >= adults.length * 0.7, 'most adults are housed');
  assert.ok(adults.filter((p) => p.role !== 'idle').length >= adults.length * 0.7, 'most adults have a role');
  assert.ok(new Set(P.map((p) => p.task)).size >= 5, 'varied task strings');
  for (const p of P) if (p.homeId != null) assert.ok(st.buildings.some((b) => b.id === p.homeId), 'homeId points at a building');
  for (const p of P) if (p.workId != null) assert.ok(st.buildings.some((b) => b.id === p.workId), 'workId points at a building');
  assert.ok(civ.leaderId != null && P.some((p) => p.id === civ.leaderId && p.role === 'leader'), 'someone leads');
  assert.ok(civ.radius > 30 && civ.radius < 400, `civ.radius ${civ.radius}`);
  assert.ok(st.roads.length > 0, 'paths are worn between the buildings');
});

test('people keep a day and night routine', () => {
  const sim = makeSim({ seed: 7 }), st = sim.state;
  run(sim, DAY * 3);
  const sample = () => { const P = citizens(sim).filter((p) => p.age >= 14); return { n: P.length, asleep: P.filter((p) => p.anim === 'sleep').length, busy: P.filter((p) => p.anim === 'work' || p.anim === 'walk' || p.anim === 'carry').length }; };
  while (st.time.dayPhase < 0.02 || st.time.dayPhase > 0.06) sim.step(0.25);   // dead of night
  const night = sample();
  while (st.time.dayPhase < 0.45 || st.time.dayPhase > 0.5) sim.step(0.25);     // late morning
  const noon = sample();
  assert.ok(night.asleep >= night.n * 0.6, `at night most sleep (${night.asleep}/${night.n})`);
  assert.ok(noon.asleep <= 1 && noon.busy >= noon.n * 0.6, `by day they work (${noon.busy}/${noon.n} busy, ${noon.asleep} asleep)`);
});

test('construction draws its materials from the stores and completes', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state, civ = st.civ;
  run(sim, DAY * 2);
  const at = spotNear(sim, 70);
  // a Gnomon Tower needs 4 metal — which nobody in a Stone Age camp produces — so the stock shows exactly what was spent
  const def = BUILDING_BY_ID.gnomon_tower;
  civ.res.metal = 10; civ.res.stone += 400; civ.res.wood += 200; civ.res.food += 500;
  const b = sim.api.spawnBuilding('gnomon_tower', at.x, at.z, {});
  assert.ok(b && b.status === 'site' && b.progress < 1 && b.civId === 0);
  assert.ok(b.hp < b.maxHp);
  assert.equal(civ.res.metal, 10, 'nothing is spent before work begins');
  let last = b.progress, done = -1;
  for (let i = 0; i < 16 * 4 && done < 0; i++) {
    run(sim, DAY / 4);
    assert.ok(b.progress >= last - 1e-9, 'progress never runs backwards');
    last = b.progress;
    if (b.progress >= 1) done = i;
  }
  assert.ok(done >= 0, `the tower was finished (progress ${b.progress.toFixed(2)})`);
  assert.ok(done > 0, 'and it took real labour');
  assert.equal(b.status, 'active'); assert.equal(b.hp, b.maxHp);
  assert.ok(Math.abs(civ.res.metal - (10 - def.cost.metal)) < 1e-6, `exactly the cost in metal was consumed (left ${civ.res.metal})`);
  assert.ok(st.log.some((l) => l.text.includes(def.name)), 'its completion is logged');
  // once it stands, it gives work
  run(sim, DAY);
  assert.ok(citizens(sim).some((p) => p.workId === b.id && p.role === 'scholar'), 'scholars are posted to it');
});

test('without food the people starve', () => {
  const sim = makeSim({ seed: 4242 }), st = sim.state, civ = st.civ;
  const control = makeSim({ seed: 4242 });
  run(sim, DAY); run(control, DAY);
  const n0 = citizens(sim).length, causes = [], days = new Set();
  sim.events.on('person:died', (e) => { causes.push(e.cause); days.add(st.time.day); assert.equal(e.p.alive, false); assert.equal(e.p.anim, 'dead'); assert.equal(e.p.cause, 'starvation'); });
  let sawCorpse = false;
  for (let d = 0; d < 9; d++) {
    civ.res.food = 0;
    civ.mods.famine = { until: st.time.t + 1e6, work: 0 };     // no hand can raise any food
    for (let k = 0; k < 8; k++) { run(sim, DAY / 8); civ.res.food = 0; }
    run(control, DAY);
    if (d === 2) assert.ok(civ.stats.happiness < control.state.civ.stats.happiness, 'hungry people are unhappy');
    if (d === 1) assert.equal(causes.length, 0, 'nobody dies of hunger in two days');
    if (st.people.some((p) => !p.alive && p.civId === 0)) sawCorpse = true;
    checkSane(sim);
  }
  assert.ok(citizens(sim).length <= n0 * 0.25, `most have died (${citizens(sim).length} of ${n0} left)`);
  assert.ok(civ.stats.deaths >= n0 * 0.7);
  assert.ok(causes.length >= n0 * 0.7 && causes.every((c) => c === 'starvation'));
  assert.ok(days.size >= 2, 'they do not all drop in the same hour');
  assert.ok(sawCorpse, 'the dead lie where they fell for a while');
  assert.equal(control.state.people.filter((p) => !p.alive).length, 0, 'the fed control camp lost nobody');
  // corpses are cleared after about two days
  run(sim, DAY * 3);
  assert.equal(st.people.filter((p) => !p.alive && st.time.t - p.deadT > 2.2 * DAY).length, 0, 'old corpses are removed');
  checkSane(sim);
});

test('with resources granted the city climbs through the ages in order', () => {
  const sim = makeSim({ seed: 99, peopleId: 'aithrioi' }), st = sim.state, civ = st.civ;
  const seen = [];
  sim.events.on('age:advanced', (e) => { seen.push(e.age); assert.equal(e.def, AGES[e.age]); });
  for (let d = 0; d < 100 && civ.age < 3; d++) {   // (families grow smaller as the ages pass: see BIRTH_PACE)
    sim.debug.grantResources(250);
    civ.mods.blessing = { until: st.time.t + 2 * DAY, births: 1.6, work: 1.3 };
    sim.debug.fastForward(1);
  }
  checkSane(sim);
  assert.ok(civ.age >= 3, `reached ${AGES[civ.age].name} (pop ${civ.stats.pop}) in ${st.time.day} days`);
  assert.deepEqual(seen, [1, 2, 3].slice(0, seen.length), 'no age is skipped');
  // (a city that has all else waits a while, then the crowd it needs eases — civ/ages.js popNeed — never below half)
  assert.ok(civ.stats.pop >= AGES[2].requires.pop * PATIENCE_FLOOR, `pop ${civ.stats.pop}`);
  for (const t of ['temple', 'gnomon_tower', 'market']) {
    let ok = false, id = t;
    while (id && !ok) { ok = st.buildings.some((b) => b.type === id && b.progress >= 1 && b.status !== 'ruin'); id = BUILDING_BY_ID[id].upTo; }
    assert.ok(ok, `required building ${t} stands`);
  }
  assert.ok(civ.travel >= 3);
  const docks = st.buildings.filter((b) => BUILDING_BY_ID[b.type].site === 'coast' && b.progress >= 1 && b.status === 'active');
  if (docks.length) assert.ok(st.boats.length > 0, 'ships are launched once there is a harbour');
});
