// The hazard engine: every canonical kind runs to completion and cleans up; floods, the Aegis, the end of the world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAZARD_KINDS, HAZARD_BY_KIND } from '../../src/sim/divine/index.js';
import { BLESSING_TYPES } from '../../src/sim/divine/hazards/auras.js';
import { heightAt } from '../../src/sim/world.js';
import { soloSim, fullSim, run, meadow, seaSpot, town, person, crowd, building, creature, fauna, trees, assertFinite } from './divine-kit.js';

const alive = (list) => list.filter((e) => e.alive).length;
const haz = (sim, kind) => sim.state.hazards.filter((h) => h.kind === kind);
const CANON = ['fire', 'lava', 'tornado', 'meteor', 'firestorm', 'wave', 'whirlpool', 'flood', 'quake', 'volcano', 'miasma', 'blessing', 'curse', 'terror', 'petrify', 'chasm',
  'aegis', 'spring', 'hunt', 'gate', 'sunbeam', 'sunray', 'judgement', 'worldend', 'deluge'];

test('HAZARD_KINDS is the canonical table of ARCHITECTURE 9.3', () => {
  assert.deepEqual(HAZARD_KINDS.map((k) => k.kind).sort(), [...CANON].sort());
  for (const k of HAZARD_KINDS) {
    assert.ok(k.r >= 0 && (k.dur > 0) && typeof k.desc === 'string' && k.desc.length > 10 && typeof k.data === 'object', k.kind);
    assert.equal(HAZARD_BY_KIND[k.kind], k);
  }
  assert.deepEqual(Object.keys(HAZARD_BY_KIND.meteor.data), ['phase', 'fallTime', 'fromX', 'fromY', 'fromZ']);
  assert.deepEqual(Object.keys(HAZARD_BY_KIND.wave.data), ['fromX', 'fromZ', 'dirX', 'dirZ', 'travelled', 'length', 'height']);
  assert.deepEqual(Object.keys(HAZARD_BY_KIND.lava.data), ['vx', 'vz']);
  assert.deepEqual(Object.keys(HAZARD_BY_KIND.hunt.data), ['angle', 'hx', 'hz']);
  assert.deepEqual(Object.keys(HAZARD_BY_KIND.deluge.data), ['phase', 'level', 'base']);
});

/** Where each kind is placed, with what options, and the effect it must have had by the time it is over. */
const ROWS = {
  fire: { prep: (k) => { trees(k.sim, 200, k.far.x, k.far.z, 60); }, at: (k) => k.far, effect: (k) => assert.ok(k.st.world.trees.filter((t) => t.state >= 2).length >= 5) },
  lava: { opts: { data: { vx: 2, vz: 0 } }, effect: (k) => assert.ok(k.buildings.some((b) => b.hp < b.maxHp || b.status === 'ruin')) },
  tornado: { effect: (k) => assert.ok(k.buildings.some((b) => b.hp < b.maxHp || b.status === 'ruin') || alive(k.people) < k.people.length) },
  meteor: { effect: (k) => { assert.ok(k.h0 - heightAt(k.st.world, k.m.x, k.m.z) > 8); assert.ok(alive(k.people) < 8); } },
  firestorm: { effect: (k) => assert.ok(alive(k.people) < k.people.length - 4) },
  wave: { effect: (k) => assert.ok(k.events.impact >= 1) },
  whirlpool: { at: (k) => k.sea, prep: (k) => { k.swimmer = person(k.sim, k.sea.x + 8, k.sea.z); }, effect: (k) => assert.equal(k.swimmer.alive, false) },
  flood: { opts: { dur: 60 }, effect: (k) => assert.ok(k.maxSea > k.sea0 + 7) },
  quake: { effect: (k) => assert.ok(k.buildings.filter((b) => b.hp < b.maxHp || b.status === 'ruin').length >= 6) },
  volcano: { at: (k) => k.far, effect: (k) => assert.ok(heightAt(k.st.world, k.far.x + 25, k.far.z) - k.farH > 50) },
  miasma: { effect: (k) => assert.ok(k.people.filter((p) => p.sick > 0 || !p.alive).length >= 10) },
  blessing: { opts: { data: { type: 'heal' } }, prep: (k) => { for (const p of k.people) p.health = 40; }, effect: (k) => assert.ok(k.people.every((p) => p.health === 100)) },
  curse: { prep: (k) => { k.st.world.fertility.fill(0.9); }, effect: (k) => { assert.ok(k.st.world.fertility[Math.floor(k.st.world.fertility.length / 2)] <= 0.9); assert.ok(k.people.every((p) => p.health < 100)); } },
  terror: { effect: (k) => assert.ok(k.people.every((p) => p.fear >= 60)) },
  petrify: { effect: (k) => assert.ok(k.people.filter((p) => p.shape === 'stone').length >= 20) },
  chasm: { effect: (k) => assert.ok(alive(k.people) <= 6) },
  aegis: { prep: (k) => { k.raiders = crowd(k.sim, 4, k.m.x + 50, k.m.z, 4, { civId: 2, role: 'raider' }); }, effect: (k) => assert.ok(k.raiders.every((p) => Math.hypot(p.x - k.m.x, p.z - k.m.z) > 255)) },
  spring: { opts: { dur: 40 }, at: (k) => ({ x: k.m.x + 100, z: k.m.z }), prep: (k) => { k.st.world.fertility.fill(0.1); }, effect: (k) => { let green = 0; for (const f of k.st.world.fertility) if (f > 0.1001) green++; assert.ok(green >= 4, `${green} cells greened`); } },
  hunt: { prep: (k) => { k.monster = creature(k.sim, 'cyclops', k.m.x + 120, k.m.z, { stance: 'ravage' }); }, effect: (k) => assert.equal(k.monster.alive, false) },
  gate: { opts: { data: { shape: 'harvest' } }, effect: (k) => assert.ok(alive(k.people) < k.people.length - 5) },
  sunbeam: { opts: { data: { variant: 'burn' } }, effect: (k) => { assert.ok(alive(k.people) < k.people.length); assert.ok(k.maxSun > 0.9); } },
  sunray: { opts: { dur: Infinity }, effect: (k) => assert.ok(k.removedAt.sunray <= 2, 'an unrefreshed beam ends by itself') },
  judgement: { effect: (k) => assert.ok(alive(k.people) <= 3) },
  worldend: { opts: { dur: 130 }, effect: (k) => { assert.equal(alive(k.st.people), 0); assert.ok(k.buildings.every((b) => b.status === 'ruin')); } },
  deluge: { opts: { dur: 125 }, effect: (k) => { assert.equal(alive(k.st.people), 0); assert.ok(k.maxSea > 300); } },
};

test('every canonical kind has a behaviour row', () => { assert.deepEqual(Object.keys(ROWS).sort(), [...CANON].sort()); });

for (const def of HAZARD_KINDS) {
  test(`hazard ${def.kind}: announces itself, has its effect, runs to completion and cleans up`, (t) => {
    const row = ROWS[def.kind];
    const sim = soloSim(), st = sim.state;
    const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
    const { m, people, buildings } = town(sim);
    const k = { sim, st, m, people, buildings, sea: seaSpot(sim), far: { x: m.x + 300, z: m.z }, events: {}, removedAt: {}, sea0: st.world.seaLevel, maxSea: st.world.seaLevel, maxSun: 0, h0: heightAt(st.world, m.x, m.z) };
    k.farH = heightAt(st.world, k.far.x, k.far.z);
    const added = [], removed = [];
    sim.events.on('hazard:added', (e) => added.push(e.h));
    sim.events.on('hazard:removed', (e) => { removed.push(e.h); if (k.removedAt[e.h.kind] === undefined) k.removedAt[e.h.kind] = st.time.t; });
    sim.events.on('impact', (e) => { k.events.impact = (k.events.impact || 0) + 1; assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.z) && e.r > 0 && typeof e.kind === 'string'); });
    if (row.prep) row.prep(k);
    const at = row.at ? row.at(k) : m;
    const h = sim.api.spawnHazard(def.kind, at.x, at.z, row.opts || {});
    assert.ok(h, 'spawned');
    assert.equal(added[0], h);
    // the canonical record
    assert.deepEqual(Object.keys(h).sort(), ['data', 'dur', 'id', 'kind', 'power', 'r', 'source', 't0', 'x', 'y', 'z']);
    assert.equal(h.kind, def.kind); assert.equal(h.source, 'god'); assert.equal(h.t0, st.time.t); assert.equal(h.power, 1);
    assert.ok(h.id > 0 && Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(h.z) && Number.isFinite(h.r));
    assert.ok(h.dur > 0);
    for (const field of Object.keys(def.data)) if (field !== 'powerId') assert.notEqual(h.data[field], undefined, `data.${field} is set from the start`);
    const life = Number.isFinite(h.dur) ? h.dur : 3;
    for (let t0 = 0; t0 < life + 2; t0 += 0.25) { sim.step(0.25); k.maxSea = Math.max(k.maxSea, st.world.seaLevel); k.maxSun = Math.max(k.maxSun, st.weather.sunBoost); }
    assert.ok(removed.includes(h), `${def.kind} ended after its ${life} s`);
    assert.ok(!st.hazards.includes(h));
    row.effect(k);
    // everything it set in motion ends too, and the world it borrowed is given back
    let guard = 0;
    while (st.hazards.length && guard++ < 2400) sim.step(0.25);
    assert.deepEqual(st.hazards.map((v) => v.kind), [], 'no hazard left behind');
    assert.equal(added.length, removed.length);
    run(sim, 90);
    assert.equal(st.world.seaLevel, k.sea0, 'the sea is back in its bed');
    assert.ok(st.weather.sunBoost < 1e-6 && st.weather.darkness < 0.05, `sky restored (dark ${st.weather.darkness}, sun ${st.weather.sunBoost})`);
    assert.equal(sim.api.isProtected(m.x, m.z), false);
    assert.deepEqual(errors, []);
    assertFinite(sim, assert);
  });
}

test('spawnHazard: defaults, options, vetoes, merges, sources and removeHazard', () => {
  const sim = soloSim(), st = sim.state, m = meadow(sim), sea = seaSpot(sim);
  const seen = []; sim.events.on('hazard:removed', (e) => seen.push(e.h.id));
  const a = sim.api.spawnHazard('quake', m.x, m.z);
  assert.equal(a.r, HAZARD_BY_KIND.quake.r); assert.equal(a.dur, HAZARD_BY_KIND.quake.dur);
  const b = sim.api.spawnHazard('miasma', m.x, m.z, { r: 33, dur: 9, power: 2, source: 'creature', data: { tag: 'x' } });
  assert.deepEqual([b.r, b.dur, b.power, b.source, b.data.tag], [33, 9, 2, 'creature', 'x']);
  assert.equal(sim.api.spawnHazard('whirlpool', m.x, m.z), null, 'no whirlpool on land');
  assert.equal(sim.api.spawnHazard('spring', sea.x, sea.z), null, 'no spring in the sea');
  assert.equal(sim.api.spawnHazard('fire', sea.x, sea.z), null, 'no fire on the sea');
  const s1 = sim.api.spawnHazard('aegis', m.x, m.z), s2 = sim.api.spawnHazard('aegis', m.x + 10, m.z, { dur: 900 });
  assert.equal(s1, s2, 'a second aegis on the same ground renews the first'); assert.equal(s1.dur, 900);
  const bl1 = sim.api.spawnHazard('blessing', m.x, m.z, { data: { type: 'heal' } }), bl2 = sim.api.spawnHazard('blessing', m.x, m.z, { data: { type: 'harvest' } });
  assert.notEqual(bl1, bl2);
  assert.equal(sim.api.spawnHazard('blessing', m.x, m.z, { data: { type: 'nonsense' } }), bl1, 'an unknown blessing is a healing one');
  // unknown kinds are inert but well-formed; bad numbers are repaired
  const odd = sim.api.spawnHazard('glitter', NaN, 1e9, { r: -5, dur: -1, power: NaN });
  assert.ok(odd && Number.isFinite(odd.x) && Math.abs(odd.z) <= 1536 && odd.r === 0 && odd.dur === 60 && odd.power === 1);
  // removal
  assert.equal(sim.api.removeHazard(a.id), true); assert.equal(sim.api.removeHazard(a.id), false); assert.equal(sim.api.removeHazard(-1), false);
  assert.deepEqual(seen, [a.id]);
  assert.equal(sim.api.isProtected(m.x, m.z), true);
  sim.api.removeHazard(s1.id);
  assert.equal(sim.api.isProtected(m.x, m.z), false, 'protection ends with the dome, at once');
  run(sim, 70);
  assert.equal(st.hazards.length, 0);
});

test('every blessing type the table names has its own timed effect, and ends', (t) => {
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  for (const type of BLESSING_TYPES) assert.ok(HAZARD_BY_KIND.blessing.data.type.includes(`'${type}'`), `${type} is documented`);
  assert.equal(HAZARD_BY_KIND.blessing.data.type.split('|').length, BLESSING_TYPES.length);
  const proof = {
    heal: (k) => k.people.every((p) => p.health > 60),
    harvest: (k) => k.farms.every((b) => b.data.growth > 0.9 && b.blessedUntil > 0),
    hearth: (k) => k.houses.every((b) => b.blessedUntil > 0),
    rainbow: (k) => k.people.every((p) => p.faith > 45),
    fertility: (k) => k.st.people.length > k.people.length,
    inspire: (k) => k.st.civ.res.knowledge > k.knowledge0 + 3,
    fury: (k) => k.raiders.every((p) => !p.alive || p.health < 100),
    charis: (k) => k.raiders.every((p) => p.urge && p.urge.kind === 'flee') && k.people.every((p) => p.fear < 30),
    fertile: (k) => k.farms.every((b) => b.data.growth > 0.9),
    bounty: (k) => k.fish.amount > 100 && k.st.civ.res.food > k.food0,
  };
  assert.deepEqual(Object.keys(proof).sort(), [...BLESSING_TYPES].sort());
  for (const type of BLESSING_TYPES) {
    const sim = soloSim(), st = sim.state, { m, people, buildings } = town(sim);
    for (const p of people) { p.health = 40; p.fear = 50; }
    const k = { st, people, farms: buildings.filter((b) => b.type === 'farm'), houses: buildings.filter((b) => b.type === 'shelter' || b.type === 'roundhouse'), knowledge0: st.civ.res.knowledge, food0: st.civ.res.food };
    for (const b of k.farms) b.data.growth = 0;
    k.raiders = crowd(sim, 3, m.x + 70, m.z + 20, 3, { civId: 2, role: 'raider' });
    building(sim, 'fisher_hut', m.x + 40, m.z - 60);
    k.fish = { id: 9000, x: m.x + 50, z: m.z - 70, kind: 'fish', amount: 100, r: 10 }; st.world.nodes.push(k.fish);
    const h = sim.api.spawnHazard('blessing', m.x, m.z, { dur: 30, data: { type } });
    assert.equal(h.data.type, type);
    run(sim, 29);
    assert.ok(proof[type](k), `${type} did its work`);
    run(sim, 3);
    assert.equal(st.hazards.length, 0, `${type} ended`);
  }
  assert.deepEqual(errors, []);
});

test('hazards caused by the world or by creatures give the god no XP', () => {
  const by = (source) => {
    const sim = soloSim(), { m } = town(sim);
    sim.api.spawnHazard('firestorm', m.x, m.z, { source });
    run(sim, 60);
    return sim.state.god.xp.wrath + sim.state.god.xp.grace + sim.state.god.xp.wonder;
  };
  assert.ok(by('god') > 50); assert.equal(by('world'), 0); assert.equal(by('titan'), 0);
});

test('flood raises the sea, drowns the low ground, then gives the land back', () => {
  const sim = soloSim(), st = sim.state, w = st.world, { m } = town(sim, 10);
  sim.debug.unlockAll();
  // a fishing village on the strand, 3 m above the sea
  let bx = m.x; for (let d = 0; d < 1500; d += 4) if (heightAt(w, m.x + d, m.z) < 3) { bx = m.x + d - 4; break; }
  const strand = crowd(sim, 10, bx, m.z, 4), hut = building(sim, 'fisher_hut', bx, m.z + 8);
  const base = w.seaLevel, levels = []; sim.events.on('world:seaLevel', (e) => levels.push(e.level));
  assert.equal(sim.castPower('flood', {}).ok, true);
  const h = st.hazards.find((v) => v.kind === 'flood');
  assert.equal(h.data.base, base); assert.equal(h.data.peak, base + 9);
  run(sim, 60);
  assert.ok(Math.abs(w.seaLevel - (base + 9)) < 0.01, `high water ${w.seaLevel}`);
  run(sim, 40);
  assert.equal(alive(strand), 0, 'those on the strand drowned');
  assert.equal(hut.status, 'ruin');
  assert.ok(alive(st.people.filter((p) => !strand.includes(p))) >= 9, 'the town on the hill is dry');
  // cast again while it stands: it climbs higher
  sim.castPower('flood', {});
  assert.equal(st.hazards.filter((v) => v.kind === 'flood').length, 1); assert.equal(h.data.peak, base + 13);
  run(sim, 30);
  assert.ok(w.seaLevel > base + 12.5, `second high water ${w.seaLevel}`);
  run(sim, 200);
  assert.equal(st.hazards.length, 0);
  assert.equal(w.seaLevel, base, 'the sea level is restored exactly');
  assert.equal(levels[levels.length - 1], base);
  for (let i = 1; i < levels.length; i++) assert.ok(Math.abs(levels[i] - levels[i - 1]) < 1.5, 'it rises and falls smoothly');
});

test('two sea-raising hazards share the sea: the higher one rules, and the bed is remembered', () => {
  const sim = soloSim(), st = sim.state; meadow(sim);
  const base = st.world.seaLevel;
  const a = sim.api.spawnHazard('flood', 0, 0, { dur: 80 });
  run(sim, 30);
  const b = sim.api.spawnHazard('flood', 0, 0, { dur: 200, data: { peak: base + 20 } });
  assert.equal(b.data.base, base, 'the second flood knows the true sea bed, not the risen sea');
  run(sim, 60);
  assert.ok(st.hazards.includes(b) && !st.hazards.includes(a));
  assert.ok(st.world.seaLevel > base + 19);
  run(sim, 150);
  assert.equal(st.world.seaLevel, base);
});

test('aegis: nothing inside can be harmed by the god’s own wrath; outside it still falls', (t) => {
  const sim = soloSim({ godId: 'athena' }), st = sim.state, { m, people, buildings } = town(sim);
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  sim.debug.unlockAll();
  trees(sim, 60, m.x, m.z - 90, 30);
  const outside = crowd(sim, 10, m.x + 300, m.z, 8), hut = building(sim, 'shelter', m.x + 300, m.z + 14);
  const h0 = heightAt(st.world, m.x, m.z), fert0 = Array.from(st.world.fertility);
  assert.equal(sim.castPower('sig_athena', m).ok, true);
  for (const id of ['lightning', 'fire', 'reap', 'petrify', 'plague', 'curse', 'firestorm', 'judgement', 'meteor', 'quake', 'tartarus', 'tornado', 'sig_zeus']) {
    // (signature of another god: cast through the unlocked table)
    assert.equal(sim.castPower(id, m).ok, true, id);
    run(sim, 4);
  }
  run(sim, 40);
  assert.equal(alive(people), people.length, 'no one under the dome died');
  assert.ok(people.every((p) => p.health === 100 && p.shape == null && !(p.sick > 0)), 'nor were they hurt, changed or sickened');
  assert.ok(buildings.every((b) => b.status === 'active' && b.hp === b.maxHp), 'no building was touched');
  assert.equal(st.world.trees.filter((tr) => tr.state !== 0).length, 0, 'no tree burned');
  assert.ok(Math.abs(heightAt(st.world, m.x, m.z) - h0) < 0.01, 'the ground did not move');
  assert.deepEqual(Array.from(st.world.fertility), fert0);
  // the same wrath outside the dome
  for (const id of ['judgement', 'firestorm']) sim.castPower(id, { x: m.x + 300, z: m.z });
  run(sim, 20);
  assert.ok(alive(outside) <= 2); assert.equal(hut.status, 'ruin');
  assert.equal(alive(people), people.length);
  // shaping the land under the dome is allowed (it is not wrath) …
  for (let i = 0; i < 10; i++) sim.castPower('raise', m, { dt: 0.1 });
  sim.castPower('raise', m, { phase: 'end' });
  assert.ok(heightAt(st.world, m.x, m.z) > h0 + 10);
  // … and when the dome ends, so does the protection
  for (const a of st.hazards.filter((v) => v.kind === 'aegis')) sim.api.removeHazard(a.id);
  sim.castPower('reap', { x: people[0].x, z: people[0].z });
  assert.equal(people[0].alive, false);
  assert.deepEqual(errors, []);
});

test('world_end: the unmaking kills every mortal of the god’s people within the sequence and marks the story', (t) => {
  for (const make of [soloSim, fullSim]) {
    const sim = make(), st = sim.state;
    const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
    const { m, people, buildings } = town(sim, 60);
    crowd(sim, 240, m.x, m.z, 240); crowd(sim, 6, m.x - 100, m.z + 100, 10, { civId: 2, role: 'raider' });
    creature(sim, 'cyclops', m.x + 100, m.z, { stance: 'ravage' }); fauna(sim, 'deer', m.x + 60, m.z + 60);
    sim.debug.unlockAll();
    sim.api.spawnHazard('aegis', m.x, m.z);
    let died = 0, civDied = 0; sim.events.on('person:died', () => died++); sim.events.on('civ:died', () => civDied++);
    const wrath0 = st.god.xp.wrath;
    assert.equal(sim.castPower('world_end', {}).ok, true);
    assert.equal(st.story.flags.worldEnded, 'world_end');
    assert.equal(st.story.flags.worldEndedT, st.time.t);
    assert.equal(st.hazards.filter((h) => h.kind === 'aegis' && h.dur > 0).length, 0, 'no Aegis holds against the end');
    const h = st.hazards.find((v) => v.kind === 'worldend');
    assert.ok(h && h.dur === Infinity && h.data.phase === 0);
    run(sim, 45);
    assert.ok(h.data.phase > 0.45 && h.data.phase < 0.55);
    const mid = alive(st.people.filter((p) => p.civId === 0));
    assert.ok(mid < 280 && mid > 0, `half-way through, ${mid} of 300 are still alive`);
    assert.ok(st.weather.darkness > 0.9);
    run(sim, 50);
    assert.equal(h.data.phase, 1);
    assert.equal(alive(st.people.filter((p) => p.civId === 0)), 0, 'every mortal of the civilization is dead within the sequence');
    assert.equal(alive(st.people), 0); assert.equal(alive(st.fauna), 0);
    assert.ok(st.buildings.filter((b) => buildings.includes(b)).every((b) => b.status === 'ruin'));
    assert.ok(died >= 306);
    assert.ok(st.world.seaLevel > 30, 'the tide came in over the wreck');
    assert.ok(st.god.xp.wrath - wrath0 > 600, `the last deed is counted (${st.god.xp.wrath - wrath0} wrath)`);
    assert.equal(st.god.deeds.worldsEnded, 1);
    // casting it twice does not start a second one
    sim.castPower('world_end', {});
    assert.equal(st.hazards.filter((v) => v.kind === 'worldend').length, 1);
    run(sim, 40);
    assert.equal(st.civ.alive, false, 'the civilization is pronounced dead');
    assert.ok(civDied <= 1);
    assert.ok(st.hazards.includes(h), 'the dead world remains');
    assert.ok(people.every((p) => !p.alive));
    assert.deepEqual(errors, []);
    assertFinite(sim, assert);
  }
});

test('deluge: the sea rises and does not stop; no height saves anyone', () => {
  const sim = soloSim({ godId: 'poseidon' }), st = sim.state, w = st.world, { people } = town(sim, 30);
  sim.debug.unlockAll();
  // refugees on the highest peak of the island
  let top = 0, px = 0, pz = 0;
  for (let i = 0; i < w.height.length; i += 7) if (w.height[i] > top) { top = w.height[i]; px = (i % w.size) * w.cell - 1536; pz = Math.floor(i / w.size) * w.cell - 1536; }
  const refugees = crowd(sim, 5, px, pz, 2);
  assert.equal(sim.castPower('deluge', {}).ok, true);
  let last = w.seaLevel;
  for (let i = 0; i < 10; i++) { run(sim, 10); assert.ok(w.seaLevel > last, 'still rising'); last = w.seaLevel; }
  assert.equal(alive(people), 0);
  run(sim, 30);
  assert.ok(w.seaLevel >= 329);
  assert.equal(alive(refugees), 0, 'those on the last peak do not outlast the storm');
  assert.equal(st.weather.kind, 'storm');
  run(sim, 30);
  assert.equal(st.civ.alive, false);
  assert.equal(st.hazards.filter((h) => h.kind === 'deluge').length, 1);
});
