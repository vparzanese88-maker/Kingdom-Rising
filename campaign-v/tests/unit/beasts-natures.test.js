// What makes each creature itself: the dryad's grove, the pegasus' spring, the centaur's lessons, the cyclops' masonry,
// the harpies' thieving, the gryphon's ward, the hydra's heads, mortals as witnesses, and the wilds of myth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt } from '../../src/sim/world.js';
import { bareSim, record, run, findPlain, village, addPerson, addBuilding, addFauna, creatureProblems, DAY } from './beasts-kit.js';

test('dryad: goes to the hurt and heals them, cures the sick, thickens the grove and puts out burning trees', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 6);
  const ev = record(sim, 'deed');
  const hurt = addPerson(sim, v.x + 60, v.z + 10, { health: 20, sick: 2 });
  const tree = { x: v.x + 5, z: v.z + 5, y: heightAt(st.world, v.x + 5, v.z + 5), kind: 0, s: 1, state: 1 };
  st.world.trees.push(tree);
  const n0 = st.world.trees.length;
  const dryad = sim.api.spawnCreature('dryad', v.x, v.z, { owner: 'god', stance: 'guard' });
  run(sim, 8);
  assert.equal(tree.state, 0, 'the burning tree at her side is quenched');
  let nearest = Infinity;
  for (let i = 0; i < 82 * 4; i++) { sim.step(0.25); nearest = Math.min(nearest, Math.hypot(dryad.x - hurt.x, dryad.z - hurt.z)); }
  assert.ok(nearest < 12, `she went to the patient (came within ${nearest.toFixed(1)} m)`);
  assert.equal(hurt.health, 100);
  assert.equal(hurt.sick, 0);
  assert.ok(st.world.trees.length > n0, 'saplings have sprung up around her');
  assert.ok(ev.deed.some((d) => d.type === 'creature' && d.what === 'heal' && d.good === true && d.creature === 'dryad'));
  assert.deepEqual(creatureProblems(dryad), []);
  // a dryad turned to wrath heals nobody
  const sim2 = bareSim(), v2 = village(sim2, 0);
  const far = addPerson(sim2, v2.x + 200, v2.z, { health: 50 });
  sim2.api.spawnCreature('dryad', v2.x + 220, v2.z, { owner: 'wild', stance: 'ravage', data: { frozen: true } });
  run(sim2, 20);
  assert.equal(far.health, 50);
});

test('pegasus: hearts lift where it flies, and in time it lands and strikes a spring from the rock', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 8);
  const ev = record(sim, 'deed', 'hazard:added');
  const peg = sim.api.spawnCreature('pegasus', v.x, v.z, { owner: 'god', stance: 'guard' });
  const faith = v.people[0].faith;
  run(sim, 30);
  assert.ok(v.people[0].faith > faith, 'faith rises under its wings');
  assert.ok(peg.data.springT > st.time.t, 'the spring is still to come');
  peg.data.springT = st.time.t;   // the hour arrives
  run(sim, 60);
  const spring = st.hazards.find((h) => h.kind === 'spring');
  assert.ok(spring, 'a spring was struck');
  assert.ok(heightAt(st.world, spring.x, spring.z) > st.world.seaLevel, 'on dry land');
  assert.equal(spring.source, 'creature');
  assert.ok(ev.deed.some((d) => d.type === 'creature' && d.what === 'spring' && d.good));
  assert.ok(peg.data.springT > st.time.t + DAY, 'and it will not strike another for days');
  run(sim, 30);
  assert.ok(peg.y > heightAt(st.world, peg.x, peg.z) + 3 || peg.anim === 'idle', 'then it is on its way again');
  assert.deepEqual(creatureProblems(peg), []);
});

test('centaur: on guard it teaches (knowledge); roaming it hunts game', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 8);
  const ev = record(sim, 'deed');
  sim.api.spawnCreature('centaur', v.x, v.z, { owner: 'god', stance: 'guard', count: 1 });
  const k0 = st.civ.res.knowledge;
  run(sim, 90);
  assert.ok(st.civ.res.knowledge >= k0 + 3, `the young learn (${(st.civ.res.knowledge - k0).toFixed(1)} knowledge in 90 s)`);
  assert.ok(ev.deed.some((d) => d.type === 'creature' && d.creature === 'centaur' && d.good), 'and the town takes it as a sign');
  // the hunter
  const sim2 = bareSim(), plain = findPlain(sim2, 200);
  const deer = addFauna(sim2, 'deer', plain.x + 60, plain.z);
  const hunter = sim2.api.spawnCreature('centaur', plain.x, plain.z, { owner: 'wild', stance: 'roam', count: 1 });
  run(sim2, 120);
  assert.equal(deer.alive, false, 'the deer is brought down');
  assert.deepEqual(creatureProblems(hunter), []);
});

test('cyclops: on guard it walks to a building site and raises it far faster than men could', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 4);
  const ev = record(sim, 'deed', 'building:changed');
  const site = addBuilding(sim, 'temple', v.x + 90, v.z + 20, { status: 'site', progress: 0.1, hp: 10 });
  const cyc = sim.api.spawnCreature('cyclops', v.x, v.z, { owner: 'god', stance: 'guard' });
  st.time.dayPhase = 0.3;   // by day
  let worked = false;
  for (let i = 0; i < 400 && site.status === 'site'; i++) { sim.step(0.25); st.time.dayPhase = 0.3; if (cyc.data.mode === 'work') worked = true; }
  assert.ok(worked, 'it took up the work');
  assert.equal(site.status, 'active'); assert.equal(site.progress, 1); assert.equal(site.hp, site.maxHp);
  assert.ok(Math.hypot(cyc.x - site.x, cyc.z - site.z) < 40, 'it stood at the site');
  assert.ok(ev.deed.some((d) => d.what === 'build' && d.good));
  assert.ok(ev['building:changed'].some((e) => e.b === site));
  // a ravaging cyclops builds nothing
  const sim2 = bareSim(), v2 = village(sim2, 0);
  const site2 = addBuilding(sim2, 'temple', v2.x + 200, v2.z, { status: 'site', progress: 0.1, hp: 10 });
  sim2.api.spawnCreature('cyclops', v2.x + 190, v2.z, { owner: 'wild', stance: 'roam' });
  run(sim2, 40);
  assert.equal(site2.progress, 0.1);
});

test('harpies: a ravaging flock fouls the stores (food is lost, the granary stands) and frightens the town', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 0);
  const ev = record(sim, 'creature:attack');
  const granary = v.buildings[0];
  for (const b of v.buildings) if (b !== granary) b.status = 'ruin';
  const watcher = addPerson(sim, v.x - 300, v.z);   // far enough to be left alone
  st.civ.res.food = 400;
  const flock = sim.api.spawnCreature('harpy', v.x + 60, v.z, { owner: 'wild', stance: 'ravage' });
  assert.ok(flock.data.pack > 0, 'harpies come as a flock');
  run(sim, 60);
  assert.ok(st.civ.res.food < 370, `food stolen (${(400 - st.civ.res.food).toFixed(0)})`);
  assert.equal(granary.hp, granary.maxHp, 'the granary itself is not harmed');
  assert.ok(ev['creature:attack'].some((e) => e.kind === 'snatch'));
  assert.equal(watcher.alive, true);
});

test('gryphon: a guardian adopts the nearest temple or treasury and perches before it', () => {
  const sim = bareSim(), st = sim.state, v = village(sim, 3);
  const shrine = v.buildings[1];
  const g = sim.api.spawnCreature('gryphon', v.x + 120, v.z - 40, { owner: 'god', stance: 'guard' });
  run(sim, 6);
  assert.equal(g.data.ward, shrine.id);
  assert.ok(Math.hypot(g.homeX - shrine.x, g.homeZ - shrine.z) < 20, 'its post is the shrine');
  run(sim, 120);
  assert.ok(Math.hypot(g.x - shrine.x, g.z - shrine.z) < 110, 'and it keeps to it');
  // a thief near the ward is torn apart
  const thief = addPerson(sim, shrine.x + 10, shrine.z + 10, { civId: 1, role: 'raider' });
  run(sim, 40);
  assert.equal(thief.alive, false);
  assert.deepEqual(creatureProblems(g), []);
  assert.ok(st.creatures.includes(g));
});

test('hydra: wounds close fast and heads multiply — unless the stumps are seared with fire', () => {
  const sim = bareSim(), plain = findPlain(sim, 200);
  const a = sim.api.spawnCreature('hydra', plain.x, plain.z, { owner: 'wild', stance: 'roam' });
  const b = sim.api.spawnCreature('hydra', plain.x + 80, plain.z, { owner: 'wild', stance: 'roam' });
  const heads = a.data.heads;
  assert.equal(heads, 7);
  sim.api.damageCreature(a, a.maxHp * 0.6, 'sword');
  sim.api.damageCreature(b, b.maxHp * 0.6, 'fire');
  assert.ok(a.data.heads > heads, 'cut one head off and two grow');
  assert.equal(b.data.heads, heads, 'fire leaves nothing to grow from');
  const ha = a.hp, hb = b.hp;
  run(sim, 15);
  assert.ok(a.hp > ha + a.maxHp * 0.1, 'the unseared hydra regrows');
  assert.equal(b.hp, hb, 'the seared one does not');
});

test('cerberus on guard howls raiders away; ravaging, it empties the streets', () => {
  const sim = bareSim(), v = village(sim, 6);
  const ev = record(sim, 'creature:roar');
  const raider = addPerson(sim, v.x + 25, v.z, { civId: 1, role: 'raider' });
  const dog = sim.api.spawnCreature('cerberus', v.x, v.z, { owner: 'god', stance: 'guard' });
  run(sim, 3);
  assert.equal(raider.urge && raider.urge.kind, 'flee');
  assert.ok(v.people.every((p) => !p.urge), 'the townsfolk are not afraid of their own hound');
  dog.stance = 'ravage';
  run(sim, 12);
  assert.ok(v.people.every((p) => !p.alive || (p.urge && p.urge.kind === 'flee')), 'everyone still alive is running');
  assert.ok(ev['creature:roar'].length >= 1 && ev['creature:roar'][0].c === dog);
});

test('mortals witness the god\'s creatures (deed type "creature"), at a gentle rate; wild monsters only frighten', () => {
  const sim = bareSim(), v = village(sim, 10);
  const ev = record(sim, 'deed');
  const peg = sim.api.spawnCreature('pegasus', v.x, v.z, { owner: 'god', stance: 'guard' });
  run(sim, 120);
  const sights = ev.deed.filter((d) => d.type === 'creature' && d.what === 'sight');
  assert.ok(sights.length >= 1 && sights.length <= 5, `a sighting now and then, never a flood (${sights.length} in two minutes)`);
  const d = sights[0];
  assert.deepEqual([d.creature, d.id, d.good, d.powerId, d.r], ['pegasus', peg.id, true, null, 90]);
  assert.ok(d.amount >= 1 && Number.isFinite(d.x) && Number.isFinite(d.z));
  // far from anyone: nothing to witness
  const sim2 = bareSim(), v2 = village(sim2, 10);
  const ev2 = record(sim2, 'deed');
  sim2.api.spawnCreature('pegasus', v2.x + 500, v2.z, { owner: 'god', stance: 'guard' });
  run(sim2, 120);
  assert.equal(ev2.deed.filter((d) => d.what === 'sight').length, 0);
  // a wild monster in sight of the town: fear, and no deed
  const sim3 = bareSim(), v3 = village(sim3, 10);
  const ev3 = record(sim3, 'deed');
  const fear = v3.people[0].fear;
  sim3.api.spawnCreature('chimera', v3.x + 150, v3.z, { owner: 'wild', stance: 'ravage' });
  run(sim3, 12);
  assert.ok(v3.people[0].fear > fear + 5);
  assert.equal(ev3.deed.length, 0);
});

test('the wilds of myth: benign creatures wander in far from the city, a few at a time, never before the second day', () => {
  const sim = bareSim({ wilds: true }), st = sim.state, v = village(sim, 4);
  const ev = record(sim, 'creature:spawned');
  run(sim, DAY * 1.2, 0.25);
  assert.equal(st.creatures.length, 0, 'nothing on the first day');
  for (let i = 0; i < DAY * 14; i++) sim.step(0.25);   // most of four days more
  for (let d = 0; d < 20 && ev['creature:spawned'].length === 0; d++) run(sim, DAY);
  assert.ok(ev['creature:spawned'].length >= 1, 'something has come');
  for (const { c } of ev['creature:spawned']) {
    assert.equal(c.owner, 'wild');
    assert.ok(['dryad', 'centaur', 'pegasus', 'cyclops', 'gryphon'].includes(c.type));
    assert.notEqual(c.stance, 'ravage');
    assert.ok(Math.hypot(c.homeX - v.x, c.homeZ - v.z) > st.civ.radius + 250, 'far from the city');
  }
  run(sim, DAY * 30, 0.25);
  const wild = st.creatures.filter((c) => c.alive && c.owner === 'wild');
  assert.ok(wild.length <= 3 + st.civ.age + 2, `never a crowd (${wild.length})`);   // centaurs arrive three at a time
  for (const c of st.creatures) assert.deepEqual(creatureProblems(c), []);
  // switched off: nothing more arrives
  sim.api.setWildCreatures(false);
  for (const c of st.creatures.slice()) sim.api.banishCreature(c);
  run(sim, DAY * 6, 0.25);
  assert.equal(st.creatures.length, 0);
});
