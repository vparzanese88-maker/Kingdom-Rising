// Civ core · the public operations on sim.api (ARCHITECTURE §9.2) and the module-level exports of src/sim/civ/ops.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ops from '../../src/sim/civ/ops.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { FAUNA } from '../../src/sim/data/creatures.js';
import { makeSim, run, citizens, mine, checkSane, spotNear, DAY } from './civ-kit.js';

const NAMES = ['spawnPerson', 'killPerson', 'damagePerson', 'healPerson', 'transformPerson', 'revivePerson', 'spawnBuilding', 'damageBuilding', 'igniteBuilding',
  'extinguishBuilding', 'destroyBuilding', 'repairBuilding', 'completeBuilding', 'upgradeBuilding', 'addResource', 'peopleInRadius', 'buildingsInRadius',
  'nearestPerson', 'nearestBuilding', 'treesInRadius', 'addTree', 'removeTree', 'igniteTree', 'killTree', 'growTrees', 'addNode', 'getById', 'logEvent', 'isHostileToCiv'];

test('every §9.2 civ-core function is on sim.api and exported by ops.js', () => {
  const sim = makeSim();
  for (const n of NAMES) { assert.equal(typeof sim.api[n], 'function', `sim.api.${n}`); assert.equal(typeof ops[n], 'function', `ops.${n}`); }
  for (const n of ['fastForward', 'setAge', 'showcaseBuildings', 'grantResources']) assert.equal(typeof sim.debug[n], 'function', `sim.debug.${n}`);
  // the module-level exports act on the active simulation
  const p = ops.spawnPerson({ x: sim.state.civ.center.x + 3, z: sim.state.civ.center.z });
  assert.ok(sim.state.people.includes(p));
  assert.equal(ops.getById('person', p.id), p);
});

test('people: spawn, damage, heal, kill, revive, transform', () => {
  const sim = makeSim(), st = sim.state, api = sim.api, c = st.civ.center;
  const events = [];
  for (const e of ['person:spawned', 'person:died', 'person:revived']) sim.events.on(e, (d) => events.push([e, d.p.id]));
  const p = api.spawnPerson({ x: c.x + 5, z: c.z + 5, age: 30, sex: 'f', role: 'priest', faith: 80 });
  assert.equal(p.civId, 0); assert.equal(p.sex, 'f'); assert.equal(p.age, 30); assert.equal(p.role, 'priest'); assert.equal(p.faith, 80);
  assert.ok(p.alive && p.health === 100 && typeof p.name === 'string' && p.name.length > 2 && p.look && Number.isFinite(p.look.height));
  assert.ok(p.id > 0 && st.people.includes(p));
  assert.deepEqual(events.pop(), ['person:spawned', p.id]);
  const def = api.spawnPerson({ x: c.x, z: c.z });
  assert.ok(def.age >= 14 && (def.sex === 'm' || def.sex === 'f') && def.urge === null && def.carry === null && def.shape === null && def.hero === false);
  const child = api.spawnPerson({ x: c.x, z: c.z, age: 5 });
  assert.equal(child.role, 'child');
  const raider = api.spawnPerson({ x: c.x + 40, z: c.z, civId: 3, role: 'raider' });
  assert.equal(raider.civId, 3);

  api.damagePerson(p, 30, 'fire');
  assert.equal(p.health, 70);
  api.damagePerson(p, -5, 'fire'); api.damagePerson(p, NaN, 'fire');
  assert.equal(p.health, 70, 'nonsense amounts are ignored');
  api.healPerson(p, 20); assert.equal(p.health, 90);
  api.healPerson(p, 500); assert.equal(p.health, 100);
  const deaths0 = st.civ.stats.deaths || 0;
  api.damagePerson(p, 150, 'lightning', { byGod: true });
  assert.equal(p.alive, false); assert.equal(p.cause, 'lightning'); assert.equal(p.anim, 'dead'); assert.ok(p.deadT > 0 || st.time.t === 0);
  assert.equal(st.civ.stats.deaths, deaths0 + 1);
  assert.deepEqual(events.pop(), ['person:died', p.id]);
  assert.ok(st.people.includes(p), 'the corpse stays in state.people');
  api.killPerson(p, 'again'); assert.equal(p.cause, 'lightning', 'the dead cannot be killed twice');
  assert.ok(!api.peopleInRadius(c.x + 5, c.z + 5, 3).includes(p), 'radius queries return the living…');
  assert.ok(api.peopleInRadius(c.x + 5, c.z + 5, 3, null, true).includes(p), '…unless corpses are asked for');
  assert.equal(api.nearestPerson(p.x, p.z, 2, (q) => q === p, true), p);
  run(sim, 5);
  assert.equal(api.revivePerson(p), true);
  assert.ok(p.alive && p.health > 0 && p.anim !== 'dead');
  assert.deepEqual(events.pop(), ['person:revived', p.id]);
  assert.equal(api.revivePerson(p), false, 'the living cannot be revived');
  run(sim, 30);
  assert.ok(p.alive && p.task !== 'dead' && p.task.length > 0, 'the revived rejoin the routine');

  api.killPerson(child, 'test', { byGod: true }); assert.equal(child.alive, false);
  // metamorphosis
  for (const shape of ['stone', 'tree', 'beast']) {
    api.transformPerson(def, shape);
    assert.equal(def.shape, shape); assert.equal(def.workId, null); assert.equal(def.carry, null);
    const x = def.x, z = def.z;
    run(sim, 20);
    if (shape !== 'beast') { assert.equal(def.x, x); assert.equal(def.z, z); assert.equal(def.speed, 0); }
  }
  api.transformPerson(def, null);
  assert.equal(def.shape, null);
  run(sim, 40);
  assert.ok(def.alive && def.task.length > 0);
  api.transformPerson(def, 'banana'); assert.equal(def.shape, null, 'unknown shapes restore');
  // nulls are tolerated everywhere
  api.killPerson(null); api.damagePerson(undefined, 5); api.healPerson(null, 5); api.transformPerson(null, 'tree'); assert.equal(api.revivePerson(null), false);
  checkSane(sim);
});

test('people obey urges set by other systems', () => {
  const sim = makeSim(), st = sim.state, c = st.civ.center;
  run(sim, DAY * 0.4);                         // mid-morning, everyone at work
  const P = citizens(sim).filter((p) => p.age >= 14);
  const a = P[0], b = P[1], d = P[2], e = P[3];
  const far = { x: c.x + 60, z: c.z + 10 };
  a.urge = { kind: 'pray', until: st.time.t + 60, x: far.x, z: far.z };
  b.urge = { kind: 'cower', until: st.time.t + 20 };
  d.urge = { kind: 'flee', until: st.time.t + 12, x: d.x + 1, z: d.z };
  e.urge = { kind: 'cheer', until: st.time.t + 20 };
  const bx = b.x, bz = b.z, dx0 = d.x, dz0 = d.z;
  run(sim, 4);
  assert.equal(b.anim, 'cower'); assert.ok(Math.hypot(b.x - bx, b.z - bz) < 0.5, 'cowering people stay put');
  assert.equal(e.anim, 'cheer');
  run(sim, 6);
  assert.ok(Math.hypot(d.x - dx0, d.z - dz0) > 12, 'fleeing people run');
  run(sim, 40);
  assert.ok(Math.hypot(a.x - far.x, a.z - far.z) < 13, `the summoned gather round the place (${Math.hypot(a.x - far.x, a.z - far.z).toFixed(1)} m away)`);
  assert.equal(a.anim, 'pray');
  run(sim, 30);
  assert.equal(a.urge, null, 'urges expire'); assert.equal(b.urge, null);
  assert.notEqual(a.anim, 'pray');
  checkSane(sim);
});

test('buildings: spawn, complete, damage, repair, burn, upgrade, destroy', () => {
  const sim = makeSim(), st = sim.state, api = sim.api;
  const events = [];
  for (const e of ['building:added', 'building:changed', 'building:removed']) sim.events.on(e, (d) => events.push([e, d.b.id]));
  const at = spotNear(sim, 100);
  assert.equal(api.spawnBuilding('no_such_building', at.x, at.z, {}), null);
  const b = api.spawnBuilding('roundhouse', at.x, at.z, { rot: 1.25 });
  const def = BUILDING_BY_ID.roundhouse;
  assert.ok(b && st.buildings.includes(b));
  assert.equal(b.type, 'roundhouse'); assert.equal(b.civId, 0); assert.equal(b.rot, 1.25); assert.equal(b.status, 'site'); assert.ok(b.progress < 1);
  assert.equal(b.maxHp, def.hp); assert.ok(Number.isFinite(b.y) && Number.isFinite(b.seed) && b.data && typeof b.data === 'object');
  assert.deepEqual(events[0], ['building:added', b.id]);
  api.completeBuilding(b);
  assert.equal(b.progress, 1); assert.equal(b.status, 'active'); assert.equal(b.hp, b.maxHp);
  const done = api.spawnBuilding('granary', at.x + 30, at.z, { complete: true, civId: 2, data: { note: 7 } });
  assert.equal(done.status, 'active'); assert.equal(done.progress, 1); assert.equal(done.civId, 2); assert.equal(done.data.note, 7);

  api.damageBuilding(b, def.hp * 0.4, 'quake', { byGod: true });
  assert.ok(Math.abs(b.hp - def.hp * 0.6) < 1e-6);
  api.repairBuilding(b, def.hp * 0.1); assert.ok(Math.abs(b.hp - def.hp * 0.7) < 1e-6);
  api.repairBuilding(b); assert.equal(b.hp, b.maxHp);

  api.igniteBuilding(b, 0.7);
  assert.equal(b.status, 'burning'); assert.ok(b.fire >= 0.69);
  run(sim, 3); assert.ok(b.hp < b.maxHp, 'fire eats the building');
  api.extinguishBuilding(b);
  assert.equal(b.status, 'active'); assert.equal(b.fire, 0);

  assert.equal(api.upgradeBuilding(b), true);
  assert.equal(b.type, def.upTo); assert.equal(b.status, 'active'); assert.equal(b.maxHp, BUILDING_BY_ID[def.upTo].hp); assert.equal(b.hp, b.maxHp);
  const temple = api.spawnBuilding('citadel', at.x + 200, at.z, { complete: true });
  assert.equal(api.upgradeBuilding(temple), false, 'the top of a chain cannot be upgraded');

  api.damageBuilding(b, 1e9, 'meteor', { byGod: true });
  assert.equal(b.status, 'ruin'); assert.equal(b.hp, 0); assert.ok(st.buildings.includes(b), 'a ruin stays on the map');
  api.repairBuilding(b);
  assert.equal(b.status, 'active'); assert.equal(b.hp, b.maxHp);
  api.destroyBuilding(b, 'smite', { byGod: true });
  assert.equal(b.status, 'ruin');
  api.destroyBuilding(b, 'cleared');
  assert.ok(!st.buildings.includes(b), 'destroying a ruin clears it away');
  assert.deepEqual(events[events.length - 1], ['building:removed', b.id]);
  api.destroyBuilding(done, 'x', { remove: true }); assert.ok(!st.buildings.includes(done));
  api.destroyBuilding(b); api.damageBuilding(null, 5); api.igniteBuilding(null); api.repairBuilding(null); api.completeBuilding(null);   // tolerated
  assert.equal(api.upgradeBuilding(null), false);
  // queries
  const hearth = st.buildings.find((x) => x.type === 'campfire'), c = st.civ.center;
  assert.ok(api.buildingsInRadius(c.x, c.z, 5).includes(hearth));
  assert.equal(api.nearestBuilding(c.x, c.z, 50), hearth);
  assert.equal(api.nearestBuilding(c.x, c.z, 500, (x) => x.type === 'citadel'), temple);
  assert.equal(api.nearestBuilding(c.x, c.z, 3, (x) => x.type === 'citadel'), null);
  assert.deepEqual(api.buildingsInRadius(c.x, c.z, 80, (x) => x.type === 'shelter').map((x) => x.type).filter((t) => t !== 'shelter'), []);
  checkSane(sim);
});

test('a burning building is fought by the neighbours, and an aegis shields what stands under it', () => {
  const sim = makeSim(), st = sim.state, api = sim.api;
  run(sim, DAY * 0.4);
  const house = st.buildings.find((b) => BUILDING_BY_ID[b.type].housing > 0);
  api.igniteBuilding(house, 0.6);
  run(sim, 6);
  assert.ok(citizens(sim).some((p) => /fighting the fire/.test(p.task)), 'people run to the fire');
  run(sim, DAY);
  assert.ok(house.status !== 'burning', 'the fire is out one way or the other');
  // protection
  const other = st.buildings.find((b) => b !== house && b.status === 'active');
  sim.api.isProtected = (x, z) => Math.hypot(x - other.x, z - other.z) < 20;
  const hp = other.hp;
  api.damageBuilding(other, 50, 'bolt', {});
  assert.equal(other.hp, hp, 'protected buildings take no damage');
  const p = api.spawnPerson({ x: other.x + 2, z: other.z });
  api.damagePerson(p, 50, 'bolt'); assert.equal(p.health, 100, 'nor do the people sheltering there');
  delete sim.api.isProtected;
  st.hazards.push({ id: 999999, kind: 'aegis', x: other.x, z: other.z, y: 0, r: 30, until: st.time.t + 1000, bornT: st.time.t, power: 1, data: {} });
  api.damageBuilding(other, 50, 'bolt', {});
  assert.equal(other.hp, hp, 'an aegis hazard protects too');
  st.hazards.length = 0;
  api.damageBuilding(other, 50, 'bolt', {});
  assert.ok(other.hp < hp);
});

test('resources, the log, lookups and hostility', () => {
  const sim = makeSim(), st = sim.state, api = sim.api, c = st.civ.center;
  const wood = st.civ.res.wood;
  assert.equal(api.addResource('wood', 25), wood + 25);
  assert.equal(api.addResource('wood', -1e9), 0, 'spending clamps at zero');
  assert.equal(st.civ.res.wood, 0);
  assert.equal(api.addResource('unobtainium', 5), 0);
  assert.ok(!('unobtainium' in st.civ.res));
  assert.equal(api.addResource('aether', NaN), st.civ.res.aether);

  let heard = null; sim.events.on('log', (e) => { heard = e; });
  for (let i = 0; i < 230; i++) api.logEvent(`omen ${i}`, 'info');
  api.logEvent('A star falls.', 'bad', 10, 20);
  assert.ok(st.log.length <= 200, 'the log is capped');
  const last = st.log[st.log.length - 1];
  assert.deepEqual([last.text, last.kind, last.day, last.year], ['A star falls.', 'bad', st.time.day, st.time.year]);
  assert.deepEqual([heard.text, heard.kind, heard.x, heard.z], ['A star falls.', 'bad', 10, 20]);

  const p = citizens(sim)[0], b = st.buildings[0], tree = st.world.trees[0], node = st.world.nodes[0];
  assert.equal(api.getById('person', p.id), p);
  assert.equal(api.getById('building', b.id), b);
  assert.equal(api.getById('tree', tree.id), tree);
  assert.equal(api.getById('node', node.id), node);
  st.rivals.push({ id: 4, name: 'Testos', x: 500, z: 500, age: 1, pop: 50, strength: 10, temper: 'warlike', attitude: -80, relation: 'war', alive: true });
  st.rivals.push({ id: 5, name: 'Pax', x: -500, z: 500, age: 1, pop: 50, strength: 10, temper: 'mercantile', attitude: 40, relation: 'peace', alive: true });
  st.hazards.push({ id: 77, kind: 'fire', x: 0, z: 0, y: 0, r: 5, until: 9e9, bornT: 0, power: 1, data: {} });
  st.prayers.push({ id: 78, personId: p.id, kind: 'rain', text: 'rain', x: p.x, z: p.z, bornT: 0, until: 9e9 });
  st.creatures.push({ id: 79, type: 'cyclops', x: c.x + 100, y: 0, z: c.z, heading: 0, speed: 0, anim: 'idle', hp: 100, maxHp: 100, owner: 'wild', stance: 'ravage', order: null, homeX: 0, homeZ: 0, possessed: false, alive: true, deadT: 0, bornT: 0, data: {} });
  assert.equal(api.getById('rival', 4).name, 'Testos');
  assert.equal(api.getById('hazard', 77).kind, 'fire');
  assert.equal(api.getById('prayer', 78).kind, 'rain');
  assert.equal(api.getById('creature', 79).type, 'cyclops');
  assert.equal(api.getById('person', -1), null); assert.equal(api.getById('gizmo', 1), null);

  // hostility
  assert.equal(api.isHostileToCiv(p), false, 'citizens are not hostile');
  assert.equal(api.isHostileToCiv(api.spawnPerson({ x: c.x, z: c.z, civId: 90, role: 'raider' })), true, 'raiders are');
  assert.equal(api.isHostileToCiv(api.spawnPerson({ x: c.x, z: c.z, civId: 4, role: 'trader' })), true, 'so is anyone of a rival at war');
  assert.equal(api.isHostileToCiv(api.spawnPerson({ x: c.x, z: c.z, civId: 5, role: 'trader' })), false, 'but not a peaceful visitor');
  assert.equal(api.isHostileToCiv(st.creatures[0]), true, 'ravaging creatures are hostile');
  st.creatures[0].stance = 'guard'; assert.equal(api.isHostileToCiv(st.creatures[0]), false);
  const pred = FAUNA.find((f) => f.predator), prey = FAUNA.find((f) => !f.predator);
  if (pred) assert.equal(api.isHostileToCiv({ id: 1, type: pred.id, x: 0, z: 0, alive: true, penId: null, hp: 10 }), true, 'predators are hostile');
  if (prey) assert.equal(api.isHostileToCiv({ id: 2, type: prey.id, x: 0, z: 0, alive: true, penId: null, hp: 10 }), false);
  assert.equal(api.isHostileToCiv(null), false);
});

test('soldiers attack what is hostile near the city', () => {
  const sim = makeSim(), st = sim.state, api = sim.api, c = st.civ.center;
  run(sim, DAY * 0.4);
  const guards = [];
  for (let i = 0; i < 4; i++) guards.push(api.spawnPerson({ x: c.x + 6 + i, z: c.z + 8, age: 25, role: 'soldier' }));
  const tower = api.spawnBuilding('watchtower', c.x + 10, c.z + 14, { complete: true });
  for (const g of guards) g.workId = tower.id;      // (posted by hand: a watchtower has one job)
  const raider = api.spawnPerson({ x: c.x + 45, z: c.z + 10, civId: 90, role: 'raider' });
  const peaceful = api.spawnPerson({ x: c.x + 40, z: c.z - 10, civId: 91, role: 'trader' });
  let fought = false;
  for (let i = 0; i < 240 && raider.alive; i++) { sim.step(0.25); for (const g of guards) if (g.role === 'soldier' && g.anim === 'fight') fought = true; }
  assert.ok(fought, 'the guards engaged');
  assert.equal(raider.alive, false, 'the raider was cut down');
  assert.equal(raider.cause, 'battle');
  assert.equal(peaceful.alive, true); assert.equal(peaceful.health, 100, 'visitors are left alone');
  assert.ok(st.people.includes(raider), 'the civ core never moves or removes people of other civs — only corpses, after two days');
  const px = peaceful.x; run(sim, 10); assert.equal(peaceful.x, px, 'people of other civs are not driven by the civ core');
});

test('mustered soldiers rally to the point and still fight what comes within reach', () => {
  const sim = makeSim(), st = sim.state, api = sim.api, c = st.civ.center;
  run(sim, DAY * 0.4);
  const tower = api.spawnBuilding('watchtower', c.x + 10, c.z + 14, { complete: true });
  const guards = [];
  for (let i = 0; i < 5; i++) { const g = api.spawnPerson({ x: c.x - 20 + i, z: c.z - 20, age: 25, role: 'soldier' }); g.workId = tower.id; guards.push(g); }
  const rally = { x: c.x + 50, z: c.z + 30 };
  const raiders = [];
  for (let i = 0; i < 3; i++) raiders.push(api.spawnPerson({ x: rally.x + 6 + i * 2, z: rally.z + 4, civId: 90, role: 'raider' }));
  // the living world re-issues the muster every second or two while the raid lasts
  let rallied = false;
  for (let i = 0; i < 480 && raiders.some((r) => r.alive); i++) {
    if (i % 6 === 0) for (const g of guards) if (g.alive && g.role === 'soldier') g.urge = { kind: 'muster', until: st.time.t + 12, x: rally.x, z: rally.z };
    sim.step(0.25);
    if (guards.some((g) => Math.hypot(g.x - rally.x, g.z - rally.z) < 30)) rallied = true;
  }
  assert.ok(rallied, 'they came to the muster point');
  assert.ok(raiders.every((r) => !r.alive), `the raiders were beaten (${raiders.filter((r) => r.alive).length} left)`);
  assert.ok(raiders.every((r) => r.cause === 'battle'));
});

test('before a Titan nobody stands: everyone near it runs, soldiers and all', () => {
  const sim = makeSim({ isolated: true }), st = sim.state, api = sim.api, c = st.civ.center;
  run(sim, DAY * 0.4);
  const tower = api.spawnBuilding('watchtower', c.x + 10, c.z + 14, { complete: true });
  for (let i = 0; i < 4; i++) { const g = api.spawnPerson({ x: c.x - 12 + i, z: c.z - 12, age: 25, role: 'soldier' }); g.workId = tower.id; }
  const titan = { id: 9001, type: 'titan', x: c.x + 20, y: 0, z: c.z, heading: 0, speed: 0, anim: 'idle', hp: 60000, maxHp: 60000, owner: 'wild', stance: 'ravage', order: null, homeX: 0, homeZ: 0, possessed: false, alive: true, deadT: 0, bornT: 0, data: {} };
  st.creatures.push(titan);
  let closest = 1e9;
  run(sim, 60);
  for (let i = 0; i < 240; i++) { sim.step(0.25); for (const p of citizens(sim)) closest = Math.min(closest, Math.hypot(p.x - titan.x, p.z - titan.z)); }
  assert.ok(closest > 100, `someone lingered ${closest.toFixed(0)} m from the Titan (it strikes at 60)`);
  assert.equal(titan.hp, 60000, 'no one wastes a spear on it');
  assert.ok(!citizens(sim).some((p) => p.act === 'fight'));
  assert.equal(st.civ.flags.threat, 1);
  // when it is gone the town comes home
  titan.alive = false;
  run(sim, DAY * 2.1);                                   // they ran far, and a day is short: two days to trickle home
  checkSane(sim);
  assert.ok(!citizens(sim).some((p) => p.act === 'flee'), 'the flight ends with the terror');
  assert.ok(citizens(sim).filter((p) => Math.hypot(p.x - c.x, p.z - c.z) < 90).length >= citizens(sim).length * 0.5, 'life returns to the hearth');
});

test('a fallen hearth is rekindled where it lay, and rubble that never stood is cleared away', () => {
  const sim = makeSim({ isolated: true }), st = sim.state, api = sim.api;
  run(sim, DAY * 0.4);
  const fires = () => mine(sim).filter((b) => b.type === 'campfire');
  const hearth = fires()[0];
  api.destroyBuilding(hearth, 'earth');
  assert.equal(hearth.status, 'ruin');
  run(sim, DAY * 1.5);
  assert.equal(fires().length, 1, 'no second hearth is laid beside the first');
  assert.equal(fires()[0].id, hearth.id);
  assert.equal(hearth.status, 'active', 'the hearth burns again');
  // a building site knocked down before it was ever finished
  const at = spotNear(sim, 60);
  const site = api.spawnBuilding('roundhouse', at.x, at.z);
  assert.ok(site && site.progress < 1);
  api.destroyBuilding(site, 'earth');
  assert.equal(site.status, 'ruin');
  run(sim, 60);
  assert.ok(!st.buildings.includes(site), 'the rubble is gone');
});

test('trees and resource nodes', () => {
  const sim = makeSim(), st = sim.state, api = sim.api, w = st.world, c = st.civ.center;
  let fired = 0; sim.events.on('world:treesChanged', () => fired++);
  const v0 = w.treeVersion, n0 = w.trees.length;
  const t = api.addTree('olive', c.x + 33.5, c.z - 21.25, 0.9);
  assert.ok(t.id > 0); assert.deepEqual([t.kind, t.scale, t.state], ['olive', 0.9, 0]);
  // (a tree stands on the save's grid: about 5 cm, so a saved run and its reload stand among the same trees)
  assert.ok(Math.abs(t.x - (c.x + 33.5)) < 0.05 && Math.abs(t.z - (c.z - 21.25)) < 0.05, `planted where asked (${t.x}, ${t.z})`);
  assert.equal(w.trees.length, n0 + 1); assert.ok(w.treeVersion > v0, 'treeVersion is bumped at once');
  assert.ok(api.treesInRadius(t.x, t.z, 1).includes(t), 'the index sees the new tree');
  api.igniteTree(t); assert.equal(t.state, 1);
  api.killTree(t); assert.equal(t.state, 2);
  const v1 = w.treeVersion;
  api.removeTree(t);
  assert.ok(!w.trees.includes(t)); assert.ok(!api.treesInRadius(t.x, t.z, 2).includes(t)); assert.ok(w.treeVersion > v1);
  api.removeTree(t); api.igniteTree(null); api.killTree(undefined);      // harmless
  // grow a grove on open ground
  const at = spotNear(sim, 140);
  const before = api.treesInRadius(at.x, at.z, 30.5).length;
  const added = api.growTrees(at.x, at.z, 30, 25);
  assert.ok(added > 10 && added <= 25, `grew ${added}`);
  assert.equal(api.treesInRadius(at.x, at.z, 30.5).length, before + added);
  assert.equal(api.growTrees(at.x, at.z, 20, 5, 'cypress') > 0, true);
  assert.ok(api.treesInRadius(at.x, at.z, 21).some((x) => x.kind === 'cypress'));
  assert.equal(api.growTrees(-1500, -1500, 20, 10), 0, 'nothing grows in the open sea');
  // the event is throttled, not lost
  run(sim, 15);
  assert.ok(fired >= 1 && fired <= 4, `world:treesChanged fired ${fired} times for ${4 + added} edits`);
  // a burning tree burns out and becomes a snag (or spreads)
  const lone = api.addTree('pine', at.x + 60, at.z + 60, 1);
  api.igniteTree(lone);
  run(sim, 90);
  assert.equal(lone.state, 2, 'a burning tree ends as a charred snag');
  // nodes
  let nodeEv = 0; sim.events.on('world:nodesChanged', () => nodeEv++);
  const n = api.addNode('marble', c.x + 50, c.z + 50, 800, 7);
  assert.deepEqual([n.kind, n.amount, n.r], ['marble', 800, 7]); assert.ok(w.nodes.includes(n)); assert.equal(nodeEv, 1);
  const d = api.addNode('spring', c.x, c.z);
  assert.ok(d.amount > 0 && d.r > 0);
  checkSane(sim);
});
