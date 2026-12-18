// ALL SEVENTEEN CREATURES on the REAL simulation (every system running, a grown city, real raiders):
// each one spawns, keeps its stance, obeys orders, fights the city's enemies and other creatures, and dies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { CREATURES, CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { heightAt } from '../../src/sim/world.js';
import { SPEC_PERIOD } from '../../src/sim/beasts/specials.js';
import { TIME } from '../../src/sim/data/ages.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);

/** Deep open water with 80 m more of it to the east. */
function sea(sim, depth = 20) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = 60; r < 1500; r += 20) for (let a = 0; a < 24; a++) {
    const x = c.x + Math.cos(a * 0.2618) * r, z = c.z + Math.sin(a * 0.2618) * r;
    if (Math.abs(x) < 1400 && Math.abs(z) < 1400 && heightAt(w, x, z) < w.seaLevel - depth && heightAt(w, x + 80, z) < w.seaLevel - depth) return { x, z };
  }
  throw new Error('no sea');
}
/** Open ground outside the city with 80 m more of it to the east. */
function open(sim) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = 200; r < 900; r += 35) for (let a = 0; a < 16; a++) {
    const x = c.x + Math.cos(a * 0.3927) * r, z = c.z + Math.sin(a * 0.3927) * r;
    if (heightAt(w, x, z) < w.seaLevel + 3 || heightAt(w, x + 80, z) < w.seaLevel + 3) continue;
    if (st.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 60)) continue;
    return { x, z };
  }
  throw new Error('no open ground');
}
/** How many come at once in the game: the Shades power raises 7 at rank 1, Ares' Sown Men 10. */
const HOST = { shade: 7, spartos: 10 };
const home = (sim, def) => (def.loco === 'swim' ? sea(sim) : open(sim));
const finite = (c) => Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.z) && Number.isFinite(c.hp) && Number.isFinite(c.heading) && Number.isFinite(c.speed);

test('the bestiary is the seventeen creatures of the design', () => {
  assert.deepEqual(CREATURES.map((c) => c.id).sort(), ['centaur', 'cerberus', 'chimera', 'colossus', 'cyclops', 'dragon', 'dryad', 'gryphon', 'harpy', 'hydra', 'kraken', 'minotaur', 'pegasus', 'phoenix', 'shade', 'spartos', 'titan']);
});

for (const D of CREATURES) {
  test(`${D.id}: spawns whole, goes where it is sent and keeps that post`, () => {
    const sim = fresh(), g = home(sim, D);
    const seen = []; sim.events.on('creature:spawned', (e) => seen.push(e.c));
    const c = sim.api.spawnCreature(D.id, g.x, g.z, { owner: 'god', stance: 'guard' });
    assert.ok(c && c.alive, 'it lives'); assert.ok(seen.includes(c), 'announced');
    assert.equal(c.type, D.id); assert.equal(c.owner, 'god'); assert.equal(c.stance, 'guard');
    assert.ok(c.maxHp >= D.hp && c.hp === c.maxHp); assert.ok(finite(c));
    assert.ok(Math.hypot(c.x - g.x, c.z - g.z) < 40, 'where it was called');
    const tx = g.x + 80, tz = g.z;
    const orders = []; sim.events.on('creature:order', (e) => orders.push(e));
    assert.deepEqual(sim.commandCreature(c.id, { x: tx, z: tz }), { ok: true });
    assert.equal(orders.length, 1);
    let nearest = Infinity;
    for (let s = 0; s < 60; s++) { run(sim, 1); nearest = Math.min(nearest, Math.hypot(c.x - tx, c.z - tz)); assert.ok(finite(c), 'stays finite'); }
    const size = D.height * c.scale;
    assert.ok(nearest < Math.max(16, size * 1.2), `came within ${nearest.toFixed(1)} m of the place (size ${size})`);
    assert.deepEqual({ x: Math.round(c.data.post.x), z: Math.round(c.data.post.z) }, { x: Math.round(tx), z: Math.round(tz) }, 'its post is now there');
    // the element it belongs to
    const w = sim.state.world, ground = heightAt(w, c.x, c.z);
    if (D.loco === 'swim') assert.ok(ground < w.seaLevel, 'a sea beast stays in the sea');
    if (D.loco === 'walk') assert.ok(ground > w.seaLevel - 3, 'a land beast stays on land');
  });

  test(`${D.id}: on guard it harms no citizen; ravaging, the city suffers for it`, () => {
    const outcome = (owner, stance) => {
      const sim = fresh(), st = sim.state, w = st.world;
      // in the middle of the city (the kraken: in the nearest water)
      let g = st.civ.center;
      if (D.loco === 'swim') {
        search: for (let r = 20; r < 900; r += 15) for (let a = 0; a < 24; a++) { const x = g.x + Math.cos(a * 0.2618) * r, z = g.z + Math.sin(a * 0.2618) * r; if (heightAt(w, x, z) < w.seaLevel - 4) { g = { x, z }; break search; } }
      }
      // A monster by nature set to guard may slip its leash (beasts/specials.js: p = 0.06·SPEC_PERIOD/DAY = 7.5e-4 a check,
      // a check each SPEC_PERIOD = 1.5 s, three times that when badly hurt): over these 90 s one restless beast turns
      // with P ≈ 4.4%, a flock of five harpies with P ≈ 20%, whatever the guard rule does. That roll is the dice, not the
      // rule under test, so the guardian's run holds it at "stays" (only that roll: every other draw is the game's own).
      if (stance === 'guard') {
        const roll = sim.rng.chance.bind(sim.rng), leash = (0.06 * SPEC_PERIOD) / TIME.DAY_SECONDS;
        sim.rng.chance = (p) => (p === leash || p === leash * 3 ? false : roll(p));
      }
      const causes = {}; sim.events.on('person:died', (e) => { if (e.p.civId === 0) causes[e.cause] = (causes[e.cause] || 0) + 1; });
      // (shades and the earthborn never come alone: the powers that raise them raise a host, so the test does too)
      const host = HOST[D.id] || 1;
      const c = sim.api.spawnCreature(D.id, g.x, g.z, { owner, stance });
      for (let i = 1; i < host; i++) sim.api.spawnCreature(D.id, g.x + Math.cos(i * 0.9) * 6, g.z + Math.sin(i * 0.9) * 6, { owner, stance });
      run(sim, 90);
      const bhp = st.buildings.reduce((a, b) => a + (b.civId === 0 ? b.hp : 0), 0);
      const P = citizens(st);
      return { c, causes, bhp, fear: P.reduce((a, p) => a + p.fear, 0), hp: P.reduce((a, p) => a + p.health, 0), food: st.civ.res.food, kills: (causes.creature || 0) + (causes.fire || 0) + (causes.plague || 0) + (causes.drowned || 0) + (causes.crushed || 0) };
    };
    const ward = outcome('god', 'guard'), bane = outcome('wild', 'ravage');
    assert.equal(ward.causes.creature || 0, 0, 'a guardian kills no citizen');
    assert.equal(ward.c.stance, 'guard'); assert.equal(bane.c.stance, 'ravage');
    const suffered = bane.kills > ward.kills || bane.bhp < ward.bhp - 50 || bane.hp < ward.hp - 30 || bane.food < ward.food - 20 || bane.fear > ward.fear + 100;
    assert.ok(suffered, `ravaging left no mark: ${JSON.stringify({ kills: [ward.kills, bane.kills], bhp: [Math.round(ward.bhp), Math.round(bane.bhp)], hp: [Math.round(ward.hp), Math.round(bane.hp)], food: [Math.round(ward.food), Math.round(bane.food)], fear: [Math.round(ward.fear), Math.round(bane.fear)] })}`);
  });

  test(`${D.id}: fights the city's enemies and other creatures`, () => {
    // (1) real raiders, met where they land
    if (D.loco !== 'swim') {
      const sim = fresh(), st = sim.state;
      const raid = sim.debug.spawnThreat('raid');
      assert.equal(raid.ok, true, raid.detail);
      const raiders = st.people.filter((p) => p.alive && sim.api.isHostileToCiv(p));
      assert.ok(raiders.length >= 2, `${raiders.length} raiders`);
      const strength = () => raiders.reduce((a, p) => a + (p.alive ? p.health : 0), 0), s0 = strength();
      const c = sim.api.spawnCreature(D.id, raiders[0].x + 6, raiders[0].z, { owner: 'god', stance: 'guard' });
      let fought = false;
      for (let s = 0; s < 90 && !fought; s++) { run(sim, 1); fought = strength() < s0 - 1 || raiders.some((p) => p.urge && p.urge.kind === 'flee') || c.hp < c.maxHp; }
      assert.ok(fought, `met ${raiders.length} raiders and nothing happened (raider strength ${s0} → ${strength()}, its hp ${c.hp}/${c.maxHp})`);
    }
    // (2) a wild monster of its own element
    const sim = fresh(), g = home(sim, D);
    const mine = sim.api.spawnCreature(D.id, g.x, g.z, { owner: 'god', stance: 'guard' });
    const foe = sim.api.spawnCreature(D.loco === 'swim' ? 'kraken' : 'minotaur', g.x + 25, g.z, { owner: 'wild', stance: 'ravage' });
    assert.deepEqual(sim.commandCreature(mine.id, { attack: { kind: 'creature', id: foe.id } }), { ok: true });
    let blows = false;
    for (let s = 0; s < 90 && !blows; s++) { run(sim, 1); blows = foe.hp < foe.maxHp || mine.hp < mine.maxHp || !foe.alive || !mine.alive; }
    assert.ok(blows, `no blow was struck in 90 s (mine ${mine.hp}/${mine.maxHp}, foe ${foe.hp}/${foe.maxHp})`);
  });

  test(`${D.id}: can be hurt, dies, and leaves the world`, () => {
    const sim = fresh(), st = sim.state, g = home(sim, D);
    const c = sim.api.spawnCreature(D.id, g.x, g.z, { owner: 'wild', stance: 'ravage' });
    const died = [], removed = []; sim.events.on('creature:died', (e) => died.push(e)); sim.events.on('creature:removed', (e) => removed.push(e));
    sim.api.damageCreature(c, c.maxHp * 0.25, 'test', { byGod: true });
    assert.ok(c.alive && c.hp < c.maxHp && c.hp > 0, 'wounded, not dead');
    const xp0 = st.god.xp.grace + st.god.xp.wrath + st.god.xp.wonder;
    sim.api.damageCreature(c, c.maxHp * 10, 'lightning', { byGod: true });
    assert.equal(c.alive, false); assert.equal(c.hp, 0); assert.equal(c.anim, 'die');
    assert.equal(died.length, 1); assert.equal(died[0].c, c); assert.equal(died[0].byGod, true);
    run(sim, 1);
    assert.ok(st.god.xp.grace + st.god.xp.wrath + st.god.xp.wonder >= xp0, 'never costs the god');
    // the corpse lies a while and is then cleared away (the phoenix rises from its own ashes instead)
    for (let s = 0; s < 240 && !removed.some((e) => e.c === c); s++) run(sim, 1);
    assert.ok(removed.some((e) => e.c === c), 'the body leaves state.creatures');
    assert.equal(st.creatures.includes(c), false);
    if (D.id === 'phoenix') assert.ok(st.creatures.some((v) => v.type === 'phoenix' && v.alive), 'the phoenix is reborn');
    else assert.equal(st.creatures.some((v) => v.type === D.id && v.alive && v.owner === 'wild' && Math.hypot(v.x - g.x, v.z - g.z) < 5), false);
  });
}

test('stances and orders: guard, roam, ravage, follow; and bad orders are refused with a reason', () => {
  const sim = fresh(), g = open(sim);
  const c = sim.api.spawnCreature('gryphon', g.x, g.z, { owner: 'god' });
  assert.equal(c.stance, CREATURE_BY_ID.gryphon.temper);
  for (const stance of ['roam', 'ravage', 'follow', 'guard']) {
    assert.deepEqual(sim.commandCreature(c.id, { stance }), { ok: true });
    assert.equal(c.stance, stance);
    run(sim, 3);
    assert.ok(c.alive && finite(c));
  }
  assert.deepEqual(sim.commandCreature(c.id, { stance: 'sulk' }), { ok: false, reason: 'Unknown stance.' });
  assert.deepEqual(sim.commandCreature(c.id, { attack: { kind: 'creature', id: c.id } }), { ok: false, reason: 'There is nothing there to attack.' });
  assert.deepEqual(sim.commandCreature(c.id, {}), { ok: false, reason: 'No such order.' });
});

test('a possessed creature is the god\'s body: it moves by the god\'s will, acts, and wakes where it is left', () => {
  for (const type of ['centaur', 'gryphon', 'cyclops', 'dragon', 'kraken']) {
    const sim = fresh(), D = CREATURE_BY_ID[type], g = home(sim, D);
    const c = sim.api.spawnCreature(type, g.x, g.z, { owner: 'god', stance: 'guard' });
    c.heading = Math.PI / 2;   // facing east, where the god will lead it (a spawn's random heading would make this a test of turning)
    const changes = []; sim.events.on('form:changed', (e) => changes.push(e.form));
    assert.equal(sim.possess(c.id).ok, true, type);
    const f = sim.state.god.form;
    assert.equal(f.kind, 'creature'); assert.equal(f.type, type); assert.equal(c.possessed, true); assert.equal(changes.length, 1);
    const x0 = c.x, z0 = c.z;
    for (let i = 0; i < 90; i++) sim.stepForm(1 / 30, { moveX: 1, moveZ: 0, sprint: true });
    assert.ok(c.x - x0 > 5, `${type} went east with the god (${(c.x - x0).toFixed(1)} m)`);
    assert.ok(Math.abs(c.z - z0) < Math.abs(c.x - x0), 'and not somewhere else');
    assert.ok(Math.abs(c.x - f.x) < 0.01 && Math.abs(c.z - f.z) < 0.01, 'body and god are in one place');
    // its own mind sleeps: the sim does not walk it away while the god holds still
    const hx = c.x, hz = c.z;
    run(sim, 5);
    assert.ok(Math.hypot(c.x - hx, c.z - hz) < 1, 'it does not wander off under the god');
    const acted = []; sim.events.on('form:action', (e) => acted.push(e));
    assert.equal(sim.formAction().ok, true); assert.equal(acted.length, 1);
    assert.equal(sim.ascend().ok, true);
    assert.equal(sim.state.god.form, null); assert.equal(c.possessed, false); assert.equal(c.alive, true);
    assert.ok(Math.hypot(c.x - hx, c.z - hz) < 2, 'it wakes where it was left');
  }
});
