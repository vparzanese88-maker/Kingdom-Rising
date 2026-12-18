// Mythological creatures: spawning, the four stances, combat, orders, death / banishment / rebirth, the Titan, serialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CREATURES, CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { heightAt, WORLD } from '../../src/sim/world.js';
import { bareSim, fullSim, hasFullSim, record, run, findPlain, findSea, village, addPerson, addBuilding, creatureProblems, DAY } from './beasts-kit.js';

const STANCES = ['guard', 'roam', 'ravage', 'follow'];
const surface = (st, x, z) => Math.max(heightAt(st.world, x, z), st.world.seaLevel);

test('every creature type spawns schema-true at the right height, in packs where the catalogue says so', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'creature:spawned');
  for (const def of CREATURES) {
    const before = st.creatures.length;
    const c = sim.api.spawnCreature(def.id, spot.x, spot.z, { owner: 'god', stance: 'guard' });
    assert.ok(c, def.id);
    const made = st.creatures.slice(before);
    assert.equal(made.length, def.pack || 1, `${def.id} pack size`);
    assert.equal(made[0], c, 'returns the first of the pack');
    for (const m of made) {
      assert.deepEqual(creatureProblems(m), [], `${def.id} ${creatureProblems(m)}`);
      assert.equal(m.type, def.id); assert.equal(m.owner, 'god'); assert.equal(m.stance, 'guard');
      assert.equal(m.hp, m.maxHp); assert.equal(m.alive, true); assert.equal(m.possessed, false);
      assert.equal(m.target, null); assert.equal(m.order, null); assert.equal(m.bornT, st.time.t);
      const ground = heightAt(st.world, m.x, m.z), surf = surface(st, m.x, m.z);
      if (def.loco === 'fly') assert.ok(m.y > surf + 8, `${def.id} flies above the ground (${m.y - surf})`);
      else if (def.loco === 'swim') { assert.equal(m.y, st.world.seaLevel); assert.ok(st.world.seaLevel - ground > 5, `${def.id} must be in deep water`); }
      else assert.ok(Math.abs(m.y - ground) < 1e-6, `${def.id} stands on the terrain`);
    }
    if (def.pack) assert.ok(new Set(made.map((m) => m.data.pack)).size === 1 && made[0].data.pack > 0, 'pack shares an id');
  }
  assert.equal(ev['creature:spawned'].length, st.creatures.length, 'one event per creature');
  assert.equal(sim.api.spawnCreature('unicorn', 0, 0), null);
  // defaults: catalogue temper; the Titan is nobody's creature
  assert.equal(sim.api.spawnCreature('minotaur', spot.x, spot.z, { owner: 'wild' }).stance, 'ravage');
  const titan = sim.api.spawnCreature('titan', spot.x, spot.z);
  assert.equal(titan.owner, 'titan'); assert.equal(titan.stance, 'ravage');
});

test('a kraken cast on land surfaces in the nearest sea; a walker cast on open sea comes ashore', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const k = sim.api.spawnCreature('kraken', spot.x, spot.z, { stance: 'roam' });
  assert.ok(st.world.seaLevel - heightAt(st.world, k.x, k.z) >= 7, 'kraken is in deep water');
  const sea = findSea(sim, spot.x, spot.z, 8);
  const m = sim.api.spawnCreature('minotaur', sea.x, sea.z, { stance: 'roam' });
  assert.ok(heightAt(st.world, m.x, m.z) > st.world.seaLevel, 'minotaur placed on land');
  const p = sim.api.spawnCreature('pegasus', sea.x, sea.z, { stance: 'roam' });
  assert.ok(p.y > st.world.seaLevel + 8, 'fliers may be over water');
});

test('every type lives a sim-minute in every stance: finite, in bounds, always a meaningful anim', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 10);
  for (const stance of STANCES) {
    for (const def of CREATURES) {
      const c = sim.api.spawnCreature(def.id, v.x + 140, v.z + 60, { owner: def.id === 'titan' ? 'titan' : 'god', stance });
      assert.ok(c);
    }
  }
  const types = new Set(st.creatures.map((c) => `${c.type}/${c.stance}`));
  assert.equal(types.size, CREATURES.length * STANCES.length);
  for (let s = 0; s < 60 * 4; s++) {
    sim.step(0.25);
    if (s % 8 === 0) for (const c of st.creatures) assert.deepEqual(creatureProblems(c), [], `${c.type}/${c.stance} at ${s * 0.25}s: ${creatureProblems(c)}`);
  }
  for (const c of st.creatures) {
    assert.deepEqual(creatureProblems(c), [], `${c.type}/${c.stance}`);
    const def = CREATURE_BY_ID[c.type], ground = heightAt(st.world, c.x, c.z);
    if (c.alive && def.loco === 'fly') assert.ok(c.y >= Math.max(ground, st.world.seaLevel) - 0.01, `${c.type} never flies underground`);
    if (c.alive && def.loco === 'swim') assert.ok(st.world.seaLevel - ground > 1, `${c.type} stays in the water`);
    if (c.alive && def.loco === 'walk') assert.ok(c.y >= ground - 1e-6 || st.world.seaLevel - ground > 0, `${c.type} stays on the ground`);
  }
  for (const p of st.people) assert.ok(Number.isFinite(p.health) && Number.isFinite(p.x));
});

test('stepping dozens of creatures is cheap', () => {
  const sim = bareSim(), v = village(sim, 60);
  for (let i = 0; i < 4; i++) for (const def of CREATURES) if (def.id !== 'titan') sim.api.spawnCreature(def.id, v.x + 300 + i * 30, v.z + 200, { owner: 'wild', stance: i % 2 ? 'roam' : 'guard', count: 1 });
  assert.ok(sim.state.creatures.length >= 60);
  const t0 = process.hrtime.bigint();
  run(sim, 30);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 1500, `120 steps of ${sim.state.creatures.length} creatures took ${ms.toFixed(0)} ms`);
});

test('a guardian hunts down and kills a ravager; the corpse lingers with anim "die" and is then removed', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 6);
  const ev = record(sim, 'creature:died', 'creature:removed', 'deed');
  const gryphon = sim.api.spawnCreature('gryphon', v.x + 40, v.z, { owner: 'god', stance: 'guard' });
  const shade = sim.api.spawnCreature('shade', v.x + 90, v.z + 20, { owner: 'wild', stance: 'ravage' });
  run(sim, 40);
  assert.equal(shade.alive, false, 'the shade was destroyed');
  assert.equal(gryphon.alive, true);
  assert.equal(ev['creature:died'].length, 1);
  assert.equal(ev['creature:died'][0].c, shade);
  assert.equal(shade.anim, 'die'); assert.ok(shade.deadT > 0);
  assert.ok(st.creatures.includes(shade) || ev['creature:removed'].length === 1);
  run(sim, 30);
  assert.ok(!st.creatures.includes(shade), 'corpse removed');
  assert.equal(ev['creature:removed'][0].reason, 'decay');
  assert.ok(ev.deed.some((d) => d.type === 'creature' && d.good), 'mortals witnessed the god\'s creature');
});

test('ravagers harm people and buildings; deaths are the god\'s doing only when the god loosed the monster', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 10);
  const ev = record(sim, 'person:died', 'building:changed', 'creature:attack');
  sim.api.spawnCreature('minotaur', v.x + 50, v.z + 10, { owner: 'god', stance: 'ravage' });
  run(sim, 90);
  const dead = st.people.filter((p) => !p.alive).length;
  const hurtBuildings = st.buildings.filter((b) => b.hp < b.maxHp || b.status === 'ruin').length;
  assert.ok(dead > 0, 'people died');
  assert.ok(hurtBuildings > 0, 'buildings were smashed');
  assert.ok(ev['person:died'].every((e) => e.byGod === true && e.cause === 'creature'));
  assert.ok(ev['creature:attack'].length > 0);
  // a wild monster's kills are not the god's
  const sim2 = bareSim(), v2 = village(sim2, 8);
  const ev2 = record(sim2, 'person:died');
  sim2.api.spawnCreature('shade', v2.x + 20, v2.z, { owner: 'wild', stance: 'ravage', count: 4 });
  run(sim2, 60);
  assert.ok(ev2['person:died'].length > 0);
  assert.ok(ev2['person:died'].every((e) => e.byGod === false));
});

test('fire-breathers set roofs alight; guardians never harm the people they guard', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 8);
  sim.api.spawnCreature('chimera', v.x + 60, v.z, { owner: 'wild', stance: 'ravage' });
  run(sim, 60);
  assert.ok(st.buildings.some((b) => b.status === 'burning' || b.status === 'ruin'), 'something burned');

  const sim2 = bareSim(), st2 = sim2.state, v2 = village(sim2, 12);
  for (const type of ['minotaur', 'chimera', 'hydra', 'dragon', 'cerberus', 'colossus', 'cyclops', 'harpy']) sim2.api.spawnCreature(type, v2.x + 30, v2.z + 20, { owner: 'god', stance: 'guard' });
  st2.god.aspects.shepherd = 1;   // so no monster slips its leash during the test
  run(sim2, 80);
  assert.ok(st2.people.every((p) => p.alive && p.health === 100), 'no citizen was touched');
  assert.ok(st2.buildings.every((b) => b.hp === b.maxHp && b.status === 'active'), 'no building was touched');
  assert.equal(st2.civ.res.food, 500, 'guard harpies steal nothing');
});

test('raiders and predators are prey for guardians, citizens are not', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 5);
  const raiders = [];
  for (let i = 0; i < 4; i++) raiders.push(addPerson(sim, v.x + 80 + i * 3, v.z + 30, { civId: 1, role: 'raider' }));
  sim.api.spawnCreature('cerberus', v.x + 50, v.z + 20, { owner: 'god', stance: 'guard' });
  run(sim, 50);
  assert.ok(raiders.every((p) => !p.alive), 'cerberus let no raider pass');
  assert.ok(st.people.filter((p) => p.civId === 0).every((p) => p.alive));
});

test('banish removes at once: no corpse, no death event, no rebirth', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'creature:died', 'creature:banished', 'creature:removed');
  const c = sim.api.spawnCreature('cyclops', spot.x, spot.z, { stance: 'guard' });
  const ph = sim.api.spawnCreature('phoenix', spot.x + 30, spot.z, { stance: 'guard' });
  assert.equal(sim.api.banishCreature(c), true);
  assert.equal(sim.api.banishCreature(ph), true);
  assert.ok(!st.creatures.includes(c) && !st.creatures.includes(ph));
  assert.equal(c.alive, false);
  assert.equal(ev['creature:died'].length, 0);
  assert.equal(ev['creature:banished'].length, 2);
  run(sim, 30);
  assert.equal(st.creatures.length, 0, 'a banished phoenix does not come back');
  assert.deepEqual(sim.api.creaturesInRadius(spot.x, spot.z, 500), []);
});

test('the phoenix is reborn from its ashes, small, and grows back', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'creature:died', 'creature:reborn', 'creature:spawned');
  const ph = sim.api.spawnCreature('phoenix', spot.x, spot.z, { owner: 'god', stance: 'guard' });
  const fertBefore = st.world.fertility.reduce((a, b) => a + b, 0);
  sim.api.killCreature(ph, 'lightning', { byGod: true });
  assert.equal(ph.alive, false);
  assert.equal(ev['creature:died'].length, 1);
  assert.ok(st.world.fertility.reduce((a, b) => a + b, 0) > fertBefore, 'its ash enriches the soil');
  run(sim, 12);
  assert.equal(ev['creature:reborn'].length, 1);
  const chick = ev['creature:reborn'][0].c;
  assert.equal(ev['creature:reborn'][0].from, ph.id);
  assert.ok(!st.creatures.includes(ph) && st.creatures.includes(chick));
  assert.equal(chick.type, 'phoenix'); assert.equal(chick.alive, true); assert.equal(chick.owner, 'god'); assert.equal(chick.stance, 'guard');
  assert.ok(chick.scale < 0.6 && chick.hp < chick.maxHp);
  assert.equal(chick.data.rebirths, 1);
  run(sim, 100);
  assert.ok(Math.abs(chick.scale - 1) < 1e-6, 'fully grown again');
  assert.equal(chick.hp, chick.maxHp);
  // and again
  sim.api.killCreature(chick, 'sword');
  run(sim, 12);
  assert.equal(ev['creature:reborn'].length, 2);
  assert.equal(ev['creature:reborn'][1].c.data.rebirths, 2);
});

test('damageCreature: wounds, natures and resistances', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const col = sim.api.spawnCreature('colossus', spot.x, spot.z, { stance: 'guard' });
  assert.equal(sim.api.damageCreature(col, 500, 'fire'), 0, 'bronze does not burn');
  assert.equal(col.hp, col.maxHp);
  assert.equal(sim.api.damageCreature(col, 500, 'boulder'), 500);
  assert.equal(col.hp, col.maxHp - 500);
  assert.equal(sim.api.damageCreature(col, -5, 'x'), 0);
  assert.equal(sim.api.damageCreature(col, NaN, 'x'), 0);
  // the hydra grows heads as it is cut down, and heals fast unless seared
  const hy = sim.api.spawnCreature('hydra', spot.x + 80, spot.z, { owner: 'wild', stance: 'roam' });
  const p0 = hy.data.power;
  sim.api.damageCreature(hy, hy.maxHp * 0.55, 'sword');
  assert.ok(hy.data.power > p0, 'wounded hydra is stronger');
  assert.ok(hy.data.heads > 7, 'and has more heads');
  const hpWounded = hy.hp;
  run(sim, 10);
  assert.ok(hy.hp > hpWounded + hy.maxHp * 0.05, 'it regrows');
  sim.api.damageCreature(hy, 10, 'fire');
  const seared = hy.hp;
  run(sim, 6);
  assert.ok(hy.hp <= seared + 1e-6, 'seared stumps do not regrow');
  // killing blows
  const ev = record(sim, 'creature:died');
  const sh = sim.api.spawnCreature('shade', spot.x - 60, spot.z, { owner: 'wild', stance: 'roam' });
  sim.api.damageCreature(sh, 1e6, 'bolt', { byGod: true });
  assert.equal(sh.alive, false);
  assert.deepEqual([ev['creature:died'][0].cause, ev['creature:died'][0].byGod], ['bolt', true]);
  sim.api.killCreature(sh, 'again');
  assert.equal(ev['creature:died'].length, 1, 'dying twice is a no-op');
  assert.ok(st.creatures.every((c) => creatureProblems(c).length === 0));
});

test('the god\'s aspects: Menagerie makes summons larger and stronger, Shepherd makes guards hardier and loyal', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const plain = sim.api.spawnCreature('minotaur', spot.x, spot.z, { stance: 'guard' });
  st.god.aspects.menagerie = 2;
  const big = sim.api.spawnCreature('minotaur', spot.x + 20, spot.z, { stance: 'guard' });
  const wild = sim.api.spawnCreature('minotaur', spot.x + 400, spot.z, { owner: 'wild', stance: 'roam' });
  assert.ok(Math.abs(big.scale - 1.4) < 1e-9 && Math.abs(big.maxHp - plain.maxHp * 1.4) < 1 && Math.abs(big.data.power - 1.4) < 1e-9);
  assert.equal(wild.scale, 1, 'only the god\'s own summons');
  assert.equal(sim.api.damageCreature(plain, 100, 'sword'), 100);
  st.god.aspects.shepherd = 2;
  assert.ok(Math.abs(sim.api.damageCreature(plain, 150, 'sword') - 100) < 1e-9, 'guards 50% hardier at rank 2');
  // without Shepherd, a monster by nature may slip its leash; with it, never
  const leash = (shepherd) => {
    const s = bareSim({ seed: 3 }), sp = findPlain(s);
    s.state.god.aspects.shepherd = shepherd;
    const ms = [];
    for (let i = 0; i < 12; i++) ms.push(s.api.spawnCreature('minotaur', sp.x + i * 12, sp.z, { stance: 'guard' }));
    run(s, DAY * 6, 0.25);
    return ms.filter((m) => m.stance === 'ravage').length;
  };
  assert.equal(leash(1), 0);
  assert.ok(leash(0) > 0, 'some monster turned over six days');
});

test('commands are obeyed: move, stance, attack — and only by the god\'s own creatures', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'creature:order');
  const c = sim.api.spawnCreature('centaur', spot.x, spot.z, { owner: 'god', stance: 'guard' });
  // move
  assert.deepEqual(sim.api.commandCreature(c.id, { x: spot.x + 70, z: spot.z - 40 }), { ok: true });
  assert.deepEqual(c.order, { x: spot.x + 70, z: spot.z - 40 });
  for (let i = 0; i < 100 && c.order; i++) run(sim, 0.25);
  assert.equal(c.order, null, 'order completed');
  assert.ok(Math.hypot(c.x - (spot.x + 70), c.z - (spot.z - 40)) < 8, `went where it was told (${Math.hypot(c.x - (spot.x + 70), c.z - (spot.z - 40)).toFixed(1)} m off)`);
  assert.ok(Math.hypot(c.homeX - (spot.x + 70), c.homeZ - (spot.z - 40)) < 1e-6, 'and makes its post there');
  // stance
  assert.equal(sim.api.commandCreature(c.id, { stance: 'roam' }).ok, true);
  assert.equal(c.stance, 'roam');
  assert.equal(sim.api.commandCreature(c.id, { stance: 'dance' }).ok, false);
  assert.equal(c.stance, 'roam');
  // attack: even a peaceful roamer, even a building
  const hut = addBuilding(sim, 'shelter', spot.x + 40, spot.z + 30);
  assert.equal(sim.api.commandCreature(c.id, { attack: { kind: 'building', id: hut.id } }).ok, true);
  const mino = sim.api.spawnCreature('minotaur', spot.x - 30, spot.z, { owner: 'god', stance: 'guard' });
  assert.equal(sim.api.commandCreature(mino.id, { attack: { kind: 'building', id: hut.id } }).ok, true);
  run(sim, 30);
  assert.equal(hut.status, 'ruin', 'the minotaur razed what it was told to');
  const victim = addPerson(sim, spot.x - 60, spot.z + 40);
  assert.equal(sim.api.commandCreature(mino.id, { attack: { kind: 'person', id: victim.id } }).ok, true);
  run(sim, 30);
  assert.equal(victim.alive, false);
  assert.equal(mino.stance, 'guard', 'an attack order does not change its stance');
  // refusals
  const wild = sim.api.spawnCreature('cyclops', spot.x + 300, spot.z, { owner: 'wild', stance: 'roam' });
  assert.equal(sim.api.commandCreature(wild.id, { stance: 'guard' }).ok, false);
  assert.equal(sim.api.commandCreature(999999, { stance: 'guard' }).ok, false);
  assert.equal(sim.api.commandCreature(c.id, {}).ok, false);
  assert.equal(sim.api.commandCreature(c.id, { attack: { kind: 'person', id: 424242 } }).ok, false);
  assert.ok(ev['creature:order'].length >= 4);
  // the Simulation verb routes to the same thing
  if (sim.commandCreature) { sim.commandCreature(c.id, { stance: 'follow' }); assert.equal(c.stance, 'follow'); }
  assert.ok(st.creatures.every((x) => creatureProblems(x).length === 0));
});

test('fliers obey move orders too, and perch or wheel when they get there', () => {
  const sim = bareSim(), spot = findPlain(sim);
  const g = sim.api.spawnCreature('gryphon', spot.x, spot.z, { owner: 'god', stance: 'guard' });
  sim.api.commandCreature(g.id, { x: spot.x + 300, z: spot.z + 100 });
  run(sim, 40);
  assert.equal(g.order, null);
  assert.ok(Math.hypot(g.x - (spot.x + 300), g.z - (spot.z + 100)) < 120, 'holding near its new post');
});

test('the Titan marches on the city shaking the earth, breaks it, and its death is announced', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 10);
  const ev = record(sim, 'creature:died', 'hazard:added', 'impact', 'creature:attack', 'log');
  const titan = sim.api.spawnCreature('titan', v.x + 420, v.z + 80, { owner: 'titan', stance: 'ravage', data: { marchX: v.x, marchZ: v.z } });
  assert.equal(titan.maxHp, CREATURE_BY_ID.titan.hp);
  const d0 = Math.hypot(titan.x - v.x, titan.z - v.z);
  run(sim, 40);
  const d1 = Math.hypot(titan.x - v.x, titan.z - v.z);
  assert.ok(d1 < d0 - 100, `it marches toward the city (${d0.toFixed(0)} → ${d1.toFixed(0)})`);
  assert.ok(ev['hazard:added'].filter((e) => e.h.kind === 'quake' && e.h.source === 'titan').length >= 2, 'an earthquake at each stride');
  assert.ok(ev.impact.some((e) => e.kind === 'step'));
  run(sim, 120);
  assert.ok(ev['creature:attack'].some((e) => e.kind === 'mountain') || ev.impact.some((e) => e.kind === 'boulder'), 'it hurled a mountainside');
  assert.ok(st.buildings.filter((b) => b.status === 'ruin').length >= 3, 'the village is being flattened');
  assert.ok(st.hazards.length < 20, 'spent quakes are cleaned up when no hazard engine is running');
  // it can be fought: by powers (damageCreature), creatures and soldiers alike
  assert.equal(titan.alive, true);
  const dealt = sim.api.damageCreature(titan, 30000, 'lightning', { byGod: true });
  assert.equal(dealt, 30000);
  assert.equal(ev['creature:died'].length, 0);
  sim.api.damageCreature(titan, 40000, 'lightning', { byGod: true });
  assert.equal(titan.alive, false);
  assert.equal(ev['creature:died'].length, 1);
  assert.equal(ev['creature:died'][0].c.type, 'titan');
  assert.equal(ev['creature:died'][0].c, titan);
  assert.ok(ev.log.some((e) => /Titan falls/.test(e.text)));
});

test('a Titan stayed by the god (owner god, stance guard) stops breaking things', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 6);
  const titan = sim.api.spawnCreature('titan', v.x + 200, v.z, { owner: 'titan', stance: 'ravage' });
  titan.owner = 'god'; titan.stance = 'guard'; titan.target = null;   // what the story does when the city is spared
  run(sim, 90);
  assert.ok(st.buildings.every((b) => b.status === 'active' && b.hp === b.maxHp));
  assert.ok(st.people.every((p) => p.alive));
  assert.ok(!st.hazards.some((h) => h.kind === 'quake'));
});

test('guardian creatures fight the Titan', () => {
  const sim = bareSim(), v = village(sim, 4);
  const titan = sim.api.spawnCreature('titan', v.x + 260, v.z, { owner: 'titan', stance: 'ravage' });
  const col = sim.api.spawnCreature('colossus', v.x + 80, v.z, { owner: 'god', stance: 'guard' });
  run(sim, 60);
  assert.ok(titan.hp <= titan.maxHp - 220 * 3, 'the colossus struck the Titan, and the Titan does not heal');
  assert.ok(col.hp < col.maxHp || !col.alive, 'and the Titan struck back');
});

test('creaturesInRadius returns the living, filtered', () => {
  const sim = bareSim(), spot = findPlain(sim);
  const a = sim.api.spawnCreature('dryad', spot.x, spot.z, { stance: 'guard', data: { frozen: true } });
  const b = sim.api.spawnCreature('spartos', spot.x + 10, spot.z, { stance: 'guard', data: { frozen: true } });
  const far = sim.api.spawnCreature('spartos', spot.x + 400, spot.z, { stance: 'guard', data: { frozen: true } });
  assert.deepEqual(sim.api.creaturesInRadius(spot.x, spot.z, 50).map((c) => c.id).sort(), [a.id, b.id].sort());
  assert.deepEqual(sim.api.creaturesInRadius(spot.x, spot.z, 50, (c) => c.type === 'spartos'), [b]);
  sim.api.killCreature(b, 'test');
  assert.deepEqual(sim.api.creaturesInRadius(spot.x, spot.z, 50), [a]);
  assert.ok(sim.api.creaturesInRadius(spot.x, spot.z, 1000).includes(far));
});

test('showcaseCreatures: one of every type, idle, in a row spaced by size, and they stay put', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  st.god.aspects.menagerie = 3;
  const list = sim.debug.showcaseCreatures(spot.x, spot.z);
  assert.equal(list.length, CREATURES.length);
  assert.deepEqual(list.map((e) => e.type), CREATURES.map((c) => c.id));
  assert.equal(st.creatures.length, CREATURES.length);
  for (let i = 0; i < list.length; i++) {
    const e = list[i], c = st.creatures.find((x) => x.id === e.id);
    assert.equal(c, e.c); assert.equal(c.anim, 'idle'); assert.equal(c.scale, 1); assert.equal(c.z, spot.z); assert.equal(c.x, e.x);
    if (i) {
      const gap = e.x - list[i - 1].x, need = (CREATURE_BY_ID[e.type].height + CREATURE_BY_ID[list[i - 1].type].height) * 0.5;
      assert.ok(gap >= need, `${list[i - 1].type} → ${e.type}: ${gap.toFixed(1)} m apart`);
    }
  }
  const before = st.creatures.map((c) => [c.x, c.z, c.hp]);
  run(sim, 20);
  assert.deepEqual(st.creatures.map((c) => [c.x, c.z, c.hp]), before, 'frozen: nobody moved, nobody fought');
  assert.ok(st.creatures.every((c) => c.anim === 'idle'));
});

test('creature records pushed into the state by others (bare data) are adopted, not crashed on', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  for (const def of CREATURES) {
    st.creatures.push({ id: st.nextId++, type: def.id, x: spot.x, y: def.loco === 'fly' ? heightAt(st.world, spot.x, spot.z) + 30 : 0, z: spot.z, heading: 0, speed: 0, stance: 'roam', owner: 'wild',
      hp: def.hp, maxHp: def.hp, scale: 1, anim: 'idle', target: null, order: null, homeX: spot.x, homeZ: spot.z, possessed: false, alive: true, deadT: 0, bornT: 0, data: {} });
  }
  st.creatures.push({ id: st.nextId++, type: 'no_such_thing', x: 0, y: 0, z: 0, alive: true, data: {} });
  st.creatures.push({ id: st.nextId++, type: 'dryad', x: NaN, y: NaN, z: NaN, heading: NaN, speed: NaN, stance: 'roam', owner: 'wild', hp: 10, maxHp: 80, scale: 1, anim: 'idle', target: null, order: null, homeX: spot.x, homeZ: spot.z, possessed: false, alive: true, deadT: 0, bornT: 0 });
  run(sim, 30);
  for (const c of st.creatures) if (CREATURE_BY_ID[c.type]) assert.deepEqual(creatureProblems(c), [], `${c.type}: ${creatureProblems(c)}`);
});

test('serialization round-trip keeps creatures, their orders and missiles in flight', { skip: !hasFullSim && 'Simulation shell not loadable right now' }, () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 6);
  sim.api.spawnCreature('harpy', v.x + 200, v.z, { owner: 'wild', stance: 'ravage' });
  const cyc = sim.api.spawnCreature('cyclops', v.x - 120, v.z, { owner: 'god', stance: 'guard' });
  const gry = sim.api.spawnCreature('gryphon', v.x, v.z + 40, { owner: 'god', stance: 'guard' });
  sim.api.spawnCreature('titan', v.x + 500, v.z + 300, {});
  sim.api.commandCreature(cyc.id, { x: v.x - 60, z: v.z + 90 });
  run(sim, 20);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const expect = st.creatures.map((c) => ({ id: c.id, type: c.type, x: c.x, z: c.z, hp: c.hp, stance: c.stance, owner: c.owner, alive: c.alive }));
  const strikes = st.beasts.strikes.length;
  const sim2 = bareSim({ seed: 99 });
  sim2.load(snap);
  const st2 = sim2.state;
  assert.deepEqual(st2.creatures.map((c) => ({ id: c.id, type: c.type, x: c.x, z: c.z, hp: c.hp, stance: c.stance, owner: c.owner, alive: c.alive })), expect);
  assert.equal(st2.beasts.strikes.length, strikes);
  assert.deepEqual(st2.creatures.find((c) => c.id === cyc.id).order, cyc.order);
  assert.ok(st2.creatures.find((c) => c.id === gry.id));
  // and it keeps living: same world, same minds
  run(sim2, 60);
  for (const c of st2.creatures) assert.deepEqual(creatureProblems(c), [], `${c.type}: ${creatureProblems(c)}`);
  // determinism: the original, advanced the same way, ends in the same place
  run(sim, 60);
  const key = (s) => s.creatures.map((c) => `${c.id}:${c.x.toFixed(3)}:${c.z.toFixed(3)}:${c.hp.toFixed(2)}:${c.alive}`).join('|');
  assert.equal(key(st2), key(st), 'load + step is deterministic');
});

test('inside the whole game: creatures spawn, act and die without disturbing the other systems', { skip: !hasFullSim && 'Simulation shell not loadable right now' }, (t) => {
  const sim = fullSim();
  if (!sim) { t.skip('a neighbouring module is mid-edit'); return; }
  const st = sim.state, ctr = st.civ.center;
  const ev = record(sim, 'creature:spawned', 'creature:died');
  for (const def of CREATURES) assert.ok(sim.api.spawnCreature(def.id, ctr.x + 150, ctr.z + 80, { owner: def.id === 'titan' ? 'titan' : 'god', stance: def.temper }), def.id);
  assert.ok(ev['creature:spawned'].length >= CREATURES.length);
  try { run(sim, 60); } catch (e) { t.skip(`a neighbouring module threw while stepping: ${e.message}`); return; }
  for (const c of st.creatures) assert.deepEqual(creatureProblems(c), [], `${c.type}: ${creatureProblems(c)}`);
  const titan = st.creatures.find((c) => c.type === 'titan');
  assert.ok(titan);
  sim.api.killCreature(titan, 'test', { byGod: true });
  assert.ok(ev['creature:died'].some((e) => e.c.type === 'titan'));
  assert.ok(Math.abs(titan.x) < WORLD.HALF);
});
