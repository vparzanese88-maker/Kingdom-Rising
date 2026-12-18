// The civilization, the living world and the weather as ONE simulation (every system on unless a test says otherwise).
// Each test pins a contract between the three modules that used to be loose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { removePerson } from '../../src/sim/living/compat.js';
import { emigrate, EXILE_CIV } from '../../src/sim/living/faith.js';
import { living } from '../../src/sim/living/util.js';
import { personById } from '../../src/sim/civ/ctx.js';
import { outputMult } from '../../src/sim/civ/people.js';
import { syncBoats, stepBoats } from '../../src/sim/civ/roads.js';
import { DAY, run, citizens, checkSane, spotNear } from './civ-kit.js';

function full(seed = 7, peopleId = 'pedioi') {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId });
  return sim;
}
const SECESSION = ['{n} citizens of {city} have left.'];

test('civ.stats.happiness has one writer: the civ core adds the living world\'s civ.flags.moodShift', () => {
  const sim = full(7);
  run(sim, 30);
  const st = sim.state, F = living(st).faith;
  // nothing may rewrite the figure between two economy ticks: sample every step for 20 s
  let jumps = 0, last = st.civ.stats.happiness;
  for (let i = 0; i < 80; i++) { sim.step(0.25); const h = st.civ.stats.happiness; if (Math.abs(h - last) > 4) jumps++; last = h; }
  assert.equal(jumps, 0, 'happiness flickered between writers');
  // a mood the living world knows of (a festival) moves the civ core's figure by that much
  const before = st.civ.stats.happiness;
  F.moods.push({ v: 15, until: st.time.t + DAY });
  run(sim, 90);
  assert.ok(st.civ.flags.moodShift > 9, `moodShift ${st.civ.flags.moodShift}`);
  assert.ok(st.civ.stats.happiness > before + 6, `happiness ${before} → ${st.civ.stats.happiness}`);
  assert.ok(st.civ.stats.happiness <= 100);
});

test('a mortal spliced out with person:left leaves no stale index, grid entry, marriage or leadership behind', () => {
  const sim = full(7);
  run(sim, 5);
  const st = sim.state;
  const adults = citizens(sim).filter((p) => p.age >= 16);
  const a = adults.find((p) => p.sex === 'm'), b = adults.find((p) => p.sex === 'f');
  a.spouse = b.id; b.spouse = a.id; st.civ.leaderId = a.id;
  const n = st.people.length;
  removePerson(sim, a, 'test');                                  // splice …
  const c = sim.api.spawnPerson({ x: b.x + 2, z: b.z });         // … and a spawn in the same step: the array length is unchanged
  assert.equal(st.people.length, n);
  assert.equal(personById(sim, a.id), null, 'the gone person is still indexed');
  assert.equal(personById(sim, c.id), c);
  assert.equal(b.spouse, null, 'the one left behind is still married to someone who walked off the map');
  assert.equal(st.civ.leaderId, null);
  assert.ok(!sim.api.peopleInRadius(a.x, a.z, 30).includes(a));
  run(sim, 4);
  checkSane(sim);
});

test('exiles leave the city\'s books cleanly: spouse, home, job and leader are released, and they leave the map', () => {
  const sim = full(7);
  sim.debug.setAge(2);
  run(sim, 20);
  const st = sim.state;
  const married = citizens(sim).filter((p) => p.spouse && p.homeId != null && p.workId != null && p.id !== st.civ.leaderId).slice(0, 4);
  assert.ok(married.length >= 2, 'need married, housed, employed citizens');
  const leader = personById(sim, st.civ.leaderId);
  const leavers = married.concat(leader ? [leader] : []);
  const spouses = married.map((p) => personById(sim, p.spouse));
  let left = 0; sim.events.on('person:left', () => left++);
  const went = emigrate(sim, leavers, false, null, SECESSION);
  assert.equal(went, leavers.length, 'no road for the exiles');
  for (const p of leavers) {
    assert.equal(p.civId, EXILE_CIV);
    assert.equal(p.homeId, null); assert.equal(p.workId, null); assert.equal(p.spouse, null);
  }
  for (const s of spouses) if (!leavers.includes(s)) assert.equal(s.spouse, null, 'spouse left behind still bound');
  assert.notEqual(st.civ.leaderId, leader && leader.id);
  // the council elects again and nobody is assigned to a house or job through a stale reference
  run(sim, DAY * 1.5);
  assert.ok(st.civ.leaderId != null && st.civ.leaderId !== (leader && leader.id), 'no new leader');
  for (const p of st.people) if (p.alive && p.civId === 0 && p.spouse) { const s = personById(sim, p.spouse); assert.ok(s && s.alive && s.civId === 0 && s.spouse === p.id, 'dangling marriage'); }
  // … and in the end they are gone
  run(sim, DAY * 5);
  assert.ok(left >= 1, 'no exile ever left the map');
  assert.ok(!st.people.some((p) => p.civId === EXILE_CIV && p.alive && leavers.includes(p)) || left > 0);
  checkSane(sim);
});

test('rain puts out burning buildings and trees; a dry sky lets them burn', () => {
  const burnFor = (weather) => {
    const sim = full(11);
    sim.debug.setAge(1);
    const st = sim.state;
    for (const p of st.people) if (p.civId === 0) { p.urge = { kind: 'cower', until: 1e9 }; }      // no bucket chain: the sky alone decides
    sim.api.setWeather(weather, Infinity);
    run(sim, 40);                                                 // let the sky settle
    const houses = st.buildings.filter((b) => b.civId === 0 && b.status === 'active' && b.type === 'roundhouse').slice(0, 5);
    assert.ok(houses.length >= 3);
    for (const b of houses) sim.api.igniteBuilding(b, 0.6);
    const c = st.civ.center;
    const trees = sim.api.treesInRadius(c.x, c.z, 400).filter((t) => t.state === 0).slice(0, 30);
    for (const t of trees) sim.api.igniteTree(t);
    assert.ok(trees.filter((t) => t.state === 1).length >= 10);
    run(sim, 14);
    return { burning: houses.filter((b) => b.status === 'burning').length, lost: houses.filter((b) => b.status === 'ruin').length, n: houses.length, treesAlight: trees.filter((t) => t.state === 1).length, nt: trees.length };
  };
  const wet = burnFor('rain'), dry = burnFor('drought');
  assert.equal(wet.burning, 0, `rain left ${wet.burning} of ${wet.n} roofs burning`);
  assert.equal(wet.lost, 0, 'roofs were lost in the rain');
  assert.ok(wet.treesAlight <= wet.nt * 0.25, `rain left ${wet.treesAlight}/${wet.nt} trees alight`);
  assert.ok(dry.burning + dry.lost >= dry.n - 1, `in a drought only ${dry.burning + dry.lost} of ${dry.n} kept burning`);
  assert.ok(dry.treesAlight > wet.treesAlight, 'trees burned no longer in a drought than in the rain');
});

test('snow, drought and the director\'s hard winter really change farming and hunger through weather and civ.mods', () => {
  const sim = full(7);
  sim.debug.setAge(2);
  const st = sim.state;
  st.time.seasonLock = 0; st.time.season = 0;
  sim.api.setWeather('clear', Infinity);
  run(sim, 60);
  const farm = st.buildings.find((b) => b.civId === 0 && b.type === 'farm');
  const fair = outputMult(sim, 'food', 'farmer', farm);
  assert.ok(fair > 0.8, `fair-weather farm multiplier ${fair}`);
  sim.api.setWeather('drought', Infinity);
  run(sim, 120);
  const dry = outputMult(sim, 'food', 'farmer', farm);
  assert.ok(dry < fair * 0.6, `drought ${dry} vs fair ${fair}`);
  sim.api.setWeather('snow', Infinity);
  run(sim, 200);
  assert.ok(st.weather.snowCover > 0.5, `snow cover ${st.weather.snowCover}`);
  const snow = outputMult(sim, 'food', 'farmer', farm);
  assert.ok(snow < fair * 0.5, `snow ${snow} vs fair ${fair}`);
  // the threats director's winter: farm ×0.25 and hunger ×1.2 through civ.mods
  sim.api.setWeather('clear', 200);
  run(sim, 200);
  sim.api.clearForcedWeather();                                   // the director will not override a sky the god is holding
  const res = sim.debug.spawnThreat('winter');
  assert.ok(res.ok, res.detail);
  assert.ok(st.civ.mods.winter && st.civ.mods.winter.farm < 1 && st.civ.mods.winter.hunger > 1);
  const hard = outputMult(sim, 'food', 'farmer', farm);
  assert.ok(hard < fair * 0.4, `hard winter ${hard} vs fair ${fair}`);
  // hunger: the same people eat a fifth more
  const eaten = (secs) => { st.civ.res.food = Math.min(400, st.civ.storage * 0.5); const f0 = st.civ.res.food; run(sim, secs); return f0 - st.civ.res.food; };   // (below the storage cap: no spoilage of surplus)
  for (const p of st.people) if (p.civId === 0) p.urge = { kind: 'cower', until: 1e9 };            // nobody produces while we measure
  const withWinter = eaten(30);
  delete st.civ.mods.winter;
  const without = eaten(30);
  assert.ok(withWinter > without * 1.1, `ate ${withWinter.toFixed(1)} in the hard winter vs ${without.toFixed(1)}`);
});

test('the Mercy rule is honoured by slow deaths; old age and the god\'s own hand are not stayed', () => {
  const sim = full(7);
  run(sim, 3);
  const st = sim.state;
  let blessed = true;
  sim.api.mercyApplies = (p) => blessed && p.civId === 0;
  const [a, b, c, d] = citizens(sim).filter((p) => p.age >= 16);
  sim.api.damagePerson(a, 500, 'starvation');
  assert.ok(a.alive && a.health > 0 && a.health <= 6, 'starvation killed on blessed ground');
  sim.api.killPerson(b, 'plague');
  assert.ok(b.alive, 'plague killed on blessed ground');
  sim.api.damagePerson(a, 500, 'raid');
  assert.ok(a.alive, 'a raider\'s spear killed on blessed ground');
  sim.api.killPerson(c, 'age');
  assert.ok(!c.alive, 'mercy must not make mortals immortal');
  sim.api.damagePerson(d, 500, 'lightning', { byGod: true });
  assert.ok(!d.alive, 'the god\'s own bolt was stayed (the divine module weighs Mercy for its own deeds)');
  // a starving city under Mercy: nobody dies of hunger while it holds, and they do once it lifts
  st.civ.res.food = 0;
  for (const p of st.people) if (p.civId === 0) { p.hunger = 100; p.urge = { kind: 'cower', until: 1e9 }; }
  let starved = 0;
  sim.events.on('person:died', (e) => { if (e.p.civId === 0 && e.cause === 'starvation') starved++; });
  for (let i = 0; i < DAY * 6 * 4; i++) { st.civ.res.food = 0; sim.step(0.25); }
  assert.equal(starved, 0, 'someone starved under Mercy');
  blessed = false;
  for (let i = 0; i < DAY * 6 * 4; i++) { st.civ.res.food = 0; sim.step(0.25); }
  assert.ok(starved > 0, 'nobody starved once Mercy lifted');
  // a mercy function that throws must not break the step
  sim.api.mercyApplies = () => { throw new Error('neighbour bug'); };
  const e = sim.api.spawnPerson({ x: st.civ.center.x, z: st.civ.center.z, age: 30 });
  sim.api.damagePerson(e, 500, 'starvation');
  assert.ok(!e.alive);
});

test('revivePerson refuses corpses that are lost (the pit, the underworld) or gone from the world', () => {
  const sim = full(7);
  run(sim, 3);
  const [a, b, c] = citizens(sim);
  sim.api.killPerson(a, 'test'); sim.api.killPerson(b, 'test');
  b.lost = true;
  assert.equal(sim.api.revivePerson(b), false);
  assert.equal(b.alive, false);
  assert.equal(sim.api.revivePerson(a), true);
  assert.equal(a.alive, true);
  removePerson(sim, c, 'test');
  assert.equal(sim.api.revivePerson(c), false);
});

test('boats without a home (raid ships, caravans of the living world) are left alone by the civ core', () => {
  const sim = full(23, 'thalassioi');
  sim.debug.setAge(2);
  const st = sim.state;
  run(sim, 10);
  const foreign = { id: st.nextId++, civId: 3, kind: 'galley', x: 0, z: -1400, y: 0, heading: 0, speed: 0 };
  const orphan = { id: st.nextId++, civId: 0, kind: 'raft', x: 0, z: -1380, y: 0, heading: 0, speed: 0 };       // civ 0 but no `home`
  st.boats.push(foreign, orphan);
  syncBoats(sim); stepBoats(sim, 0.25);
  run(sim, DAY);
  assert.ok(st.boats.includes(foreign), 'the civ core removed a foreign boat');
  assert.ok(st.boats.includes(orphan), 'the civ core removed a boat it does not own');
  assert.equal(foreign.x, 0); assert.equal(foreign.z, -1400);
  checkSane(sim);
});

test('no step throws when a neighbour\'s functions are missing', () => {
  const sim = full(42);
  sim.debug.setAge(2);
  run(sim, 5);
  const st = sim.state;
  // strip every sim.api function, one module's worth at a time, and keep stepping through fire, raid, plague and storm
  const all = Object.keys(sim.api);
  const mine = new Set(['spawnPerson', 'killPerson', 'damagePerson', 'healPerson', 'transformPerson', 'revivePerson', 'releasePerson', 'spawnBuilding', 'damageBuilding', 'igniteBuilding',
    'extinguishBuilding', 'destroyBuilding', 'repairBuilding', 'completeBuilding', 'upgradeBuilding', 'addResource', 'peopleInRadius', 'buildingsInRadius', 'nearestPerson',
    'nearestBuilding', 'treesInRadius', 'addTree', 'removeTree', 'igniteTree', 'killTree', 'growTrees', 'addNode', 'getById', 'logEvent', 'isHostileToCiv']);
  const saved = { ...sim.api };
  for (const k of all) if (!mine.has(k) && !['spawnFauna', 'killFauna', 'faunaInRadius', 'infectPerson', 'curePerson', 'rivalById', 'adjustRival', 'adjustFaith', 'civSummary', 'setWeather', 'clearForcedWeather', 'strikeLightning'].includes(k)) delete sim.api[k];
  for (const kind of ['wildfire', 'raid', 'plague', 'storm', 'beasts', 'quake', 'monster', 'winter', 'strife']) sim.debug.spawnThreat(kind);
  const b = st.buildings.find((o) => o.civId === 0 && o.status === 'active' && o.type !== 'campfire'); sim.api.igniteBuilding(b, 0.8);
  sim.api.strikeLightning(b.x, b.z, { big: true, byGod: true });
  run(sim, DAY * 2);
  // now without the civ core's and the weather's and the living world's own functions as well (their steps still run)
  for (const k of Object.keys(sim.api)) delete sim.api[k];
  run(sim, DAY);
  Object.assign(sim.api, saved);
  run(sim, DAY * 0.5);
  checkSane(sim);
});

test('the chronicle does not repeat itself: one line, once a day at most; banks of lines are told before any repeats', async () => {
  const sim = full(7);
  run(sim, 3);
  const st = sim.state;
  let told = 0; sim.events.on('log', (e) => { if (e.text === 'A test line about Eukarpia.') told++; });
  for (let i = 0; i < 5; i++) sim.api.logEvent('A test line about Eukarpia.', 'info');
  assert.equal(told, 1, 'the same line was logged again the same day');
  run(sim, DAY * 2.2);
  sim.api.logEvent('A test line about Eukarpia.', 'info');
  assert.equal(told, 2, 'a line two days later was swallowed');
  // a bank of n lines gives n different lines before any repeats
  const { fresh } = await import('../../src/sim/living/util.js');
  const { OFFERING } = await import('../../src/sim/living/texts.js');
  const seen = new Set();
  for (let i = 0; i < OFFERING.length; i++) seen.add(fresh(sim, OFFERING));
  assert.equal(seen.size, OFFERING.length);
  // it survives a save (the memory of what was said is plain data)
  const sim2 = new Simulation(); sim2.load(JSON.parse(JSON.stringify(sim.serialize())));
  assert.ok(Array.isArray(sim2.state.living.said) && sim2.state.living.said.length >= OFFERING.length);
});

test('natural lightning names the place it strikes', () => {
  const sim = full(7);
  sim.debug.setAge(1);
  run(sim, 5);
  const st = sim.state, lines = [];
  sim.events.on('log', (e) => { if (/Lightning/.test(e.text)) lines.push(e.text); });
  sim.api.setWeather('drought', Infinity);
  run(sim, 60);
  st.weather.forced = { kind: 'storm', until: Infinity };
  st.weather.drought = 1; st.weather.wetness = 0;
  for (let i = 0; i < 4 * 400 && lines.length < 3; i++) { st.weather.wetness = 0; st.weather.rain = 0; sim.step(0.25); }
  assert.ok(lines.length > 0, 'no natural lightning set anything alight in a dry storm');
  for (const l of lines) assert.ok(new RegExp(`${st.civ.name}|${st.rivals.map((r) => r.name).join('|')}`).test(l), `no place named in "${l}"`);
});

test('a city whose granary keeps shrinking sends more hands to the fields, and in famine buys grain with its surplus', () => {
  const sim = full(7);
  sim.debug.setAge(2);
  run(sim, DAY * 2);
  const st = sim.state, civ = st.civ;
  const farmers = () => citizens(sim).filter((p) => p.workId != null && ['farmer', 'forager', 'fisher', 'herder'].includes(p.role)).length;
  civ.flags.foodBias = 1;
  const before = farmers();
  // a granary emptying under them: a blight and a hungry season, and the stores kept low for a day
  civ.mods.testBlight = { farm: 0.15, hunger: 2.5, until: st.time.t + DAY * 2 };
  for (let i = 0; i < DAY * 4; i++) { civ.res.food = Math.min(civ.res.food, civ.stats.pop * 4); sim.step(0.25); }
  assert.ok(civ.stats.foodPerDay < 0, `balance ${civ.stats.foodPerDay}`);
  assert.ok(civ.flags.foodBias > 1.2, `foodBias ${civ.flags.foodBias}`);
  assert.ok(farmers() >= before, `food workers ${before} → ${farmers()}`);
  // famine with full storehouses and a market: grain is bought abroad, once per day, and the chronicle says so
  const market = sim.api.spawnBuilding('market', civ.center.x + 30, civ.center.z + 30, { complete: true });
  assert.ok(market);
  civ.res.wood = 6000; civ.res.stone = 4000; civ.res.food = 0;
  let told = '';
  sim.events.on('log', (e) => { if (/buy .* grain/.test(e.text)) told = e.text; });
  run(sim, DAY * 1.05);
  assert.ok(civ.res.food > civ.stats.pop * 2, `food ${civ.res.food} after a day of famine trade`);
  assert.ok(civ.res.wood < 6000, 'nothing was paid for the grain');
  assert.match(told, new RegExp(civ.name));
  // without a market or harbour there is no one to buy from
  const sim2 = full(7); run(sim2, DAY * 0.5);
  sim2.state.civ.res.food = 0; sim2.state.civ.res.wood = 6000;
  run(sim2, DAY * 1.05);
  assert.ok(sim2.state.civ.res.wood > 5000 || sim2.state.civ.res.food < 50);
  checkSane(sim);
});

test('a monster the director looses ravages for some days, then has its fill and goes back to the wilds', () => {
  const sim = full(23, 'thalassioi');
  sim.debug.setAge(4);
  run(sim, DAY * 0.5);
  const st = sim.state, c = st.civ.center;
  const res = sim.debug.spawnThreat('monster');
  assert.equal(res.ok, true, res.detail);
  const D = living(st).director;
  assert.equal(D.monsters.length, 1);
  const { ids, until } = D.monsters[0];
  assert.ok(ids.length >= 1);
  const flock = () => st.creatures.filter((x) => ids.includes(x.id) && x.alive);
  assert.ok(flock().every((x) => x.stance === 'ravage'));
  const gone = [];
  sim.events.on('log', (e) => { if (/fill|leave|turns away/.test(e.text)) gone.push(e.text); });
  // the city's spears cannot touch it here, so it is still alive when its days run out
  // (and its fill of ruin, the other way a wild monster turns back — beasts/rampage.js RAZE_ALL, tested in
  //  beasts-rampage.test.js — is put out of its reach: which comes first otherwise depends on the kind of monster
  //  drawn and how fast it finds roofs, e.g. seed 23 draws a cyclops that breaks its 15% on day 5 of 10.6; here the
  //  days alone end it. It still breaks no more than its share of the city a day.)
  for (const x of flock()) x.data.raze = { day: -1, base: 0, n: 0, total: 0, base0: 1e9 };
  const realDamage = sim.api.damageCreature;
  sim.api.damageCreature = (x, ...rest) => (ids.includes(x.id) ? 0 : realDamage(x, ...rest));
  while (st.time.t < until + 4) sim.step(0.25);
  assert.equal(D.monsters.length, 0);
  assert.ok(flock().length >= 1, 'the monster died before its days ran out');
  assert.ok(flock().every((x) => x.stance === 'roam'), flock().map((x) => x.stance).join());
  assert.ok(flock().every((x) => !x.data.glutted), 'it was the days that ended it, not its fill');
  assert.equal(gone.length, 1, 'its going is told once');
  assert.match(gone[0], new RegExp(st.civ.name));
  // it does not come back to the city: within two days it is well outside the walls
  run(sim, DAY * 2);
  const r = Math.max(80, st.civ.radius || 0);
  for (const x of flock()) assert.ok(Math.hypot(x.x - c.x, x.z - c.z) > r, `still in the city at ${Math.hypot(x.x - c.x, x.z - c.z).toFixed(0)} m`);
  checkSane(sim);
});

test('a newborn by any hand needs a roof: past its housing the city takes no more babies, but grown strangers still come', () => {
  const sim = full(7);
  run(sim, DAY * 0.5);
  const s = sim.state.civ.stats, c = sim.state.civ.center;
  assert.ok(s.pop > 0 && s.housing > 0);
  // room to spare: a blessed child is born
  s.housing = s.pop + 10;
  assert.ok(sim.api.spawnPerson({ x: c.x, z: c.z, age: 0, role: 'child' }), 'a child with a home to go to');
  // crammed far past the roofs: no child arrives, and nothing breaks for the caller
  s.housing = Math.floor(s.pop / 2);
  assert.equal(sim.api.spawnPerson({ x: c.x, z: c.z, age: 0, role: 'child' }), null);
  // adults (newcomers, the test kit) and other peoples are not refused
  assert.ok(sim.api.spawnPerson({ x: c.x, z: c.z, age: 24 }));
  assert.ok(sim.api.spawnPerson({ x: c.x, z: c.z, age: 0, civId: 3 }));
  checkSane(sim);
});
