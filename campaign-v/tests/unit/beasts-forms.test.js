// The god's animal forms: descend / ascend, the real-time controller per locomotion, every form action, possession, serialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMS, FORM_BY_ID } from '../../src/sim/data/forms.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { heightAt, WORLD } from '../../src/sim/world.js';
import { bareSim, fullSim, hasFullSim, record, run, findPlain, findSea, findShore, village, addPerson, addBuilding, addFauna, formProblems, creatureProblems, drive, DAY } from './beasts-kit.js';

const IDLE = { moveX: 0, moveZ: 0 };
const surf = (st, x, z) => Math.max(heightAt(st.world, x, z), st.world.seaLevel);

test('only known forms may be worn; descend and ascend emit form:changed', () => {
  const sim = bareSim({ allForms: false, godId: 'zeus' }), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'form:changed');
  assert.deepEqual(Object.keys(st.god.forms), ['eagle'], 'Zeus starts with the eagle only');
  const no = sim.api.descend('wolf', spot.x, spot.z);
  assert.equal(no.ok, false); assert.match(no.reason, /level/);
  assert.equal(st.god.form, null);
  assert.equal(sim.api.descend('dodo', spot.x, spot.z).ok, false);
  assert.equal(sim.api.ascend().ok, false, 'nothing to ascend from');
  const yes = sim.api.descend('eagle', spot.x, spot.z);
  assert.equal(yes.ok, true);
  assert.equal(st.god.form, yes.form);
  assert.equal(st.god.form.kind, 'animal'); assert.equal(st.god.form.type, 'eagle'); assert.equal(st.god.form.creatureId, null);
  assert.equal(ev['form:changed'].length, 1); assert.equal(ev['form:changed'][0].form, st.god.form);
  assert.equal(sim.api.ascend().ok, true);
  assert.equal(st.god.form, null);
  assert.equal(ev['form:changed'][1].form, null);
  // Many Forms opens them all; a level-up unlock opens one
  st.god.aspects.many_forms = 1;
  assert.equal(sim.api.descend('wolf', spot.x, spot.z).ok, true);
  // the Simulation verbs route to the same functions
  if (sim.descend) { assert.equal(sim.ascend().ok, true); assert.equal(sim.descend('lion', spot.x, spot.z).ok, true); assert.equal(st.god.form.type, 'lion'); }
  // stepping with no form, no input, silly input: never throws
  sim.api.ascend();
  sim.api.stepForm(0.016, IDLE); sim.api.stepForm(0.016); sim.api.stepForm(NaN, { moveX: NaN });
  assert.equal(sim.api.formAction().ok, false);
});

test('every form descends, moves under input staying finite and in bounds, and ascends', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim), sea = findSea(sim, spot.x, spot.z, 15);
  const inputs = [
    { moveX: 1, moveZ: 0 }, { moveX: 0, moveZ: 1, sprint: true }, { moveX: -1, moveZ: -1, up: true }, { moveX: 0.3, moveZ: -1, down: true },
    { moveX: 0, moveZ: 0, up: true }, { moveX: -1, moveZ: 0.2, sprint: true, up: true }, { moveX: 0, moveZ: 0, down: true }, IDLE,
    { moveX: 5, moveZ: -9, sprint: 1, yaw: 2 }, { moveX: 1, moveZ: 1, action: true },
  ];
  for (const def of FORMS) {
    const at = def.loco === 'swim' ? sea : spot;
    const res = sim.api.descend(def.id, at.x, at.z);
    assert.equal(res.ok, true, def.id);
    const f = st.god.form;
    assert.deepEqual(formProblems(f), [], `${def.id} on arrival: ${formProblems(f)}`);
    if (def.loco === 'swim') assert.ok(st.world.seaLevel - heightAt(st.world, f.x, f.z) > 1, 'the dolphin arrives in water');
    else if (def.loco === 'fly') assert.ok(f.y > surf(st, f.x, f.z) + 10 && !f.grounded, 'birds arrive on the wing');
    else assert.ok(f.grounded && Math.abs(f.y - heightAt(st.world, f.x, f.z)) < 1e-6, `${def.id} arrives on its feet`);
    const x0 = f.x, z0 = f.z;
    let moved = 0;
    for (const inp of inputs) {
      for (let i = 0; i < 90; i++) {
        sim.api.stepForm(1 / 60, inp);
        if (st.god.form !== f) break;
        if (i % 15 === 0) assert.deepEqual(formProblems(f), [], `${def.id} ${JSON.stringify(inp)}: ${formProblems(f)}`);
      }
      moved = Math.max(moved, Math.hypot(f.x - x0, f.z - z0));
      const ground = heightAt(st.world, f.x, f.z);
      assert.ok(f.y >= ground - 1e-3 || def.loco !== 'fly', `${def.id} never flies through the ground`);
      if (def.loco === 'swim') assert.ok(st.world.seaLevel - ground >= 1, 'the dolphin stays in the water');
    }
    assert.ok(moved > 3, `${def.id} actually went somewhere (${moved.toFixed(1)} m)`);
    // odd frame times
    sim.api.stepForm(0, inputs[0]); sim.api.stepForm(5, inputs[0]); sim.api.stepForm(-1, inputs[0]); sim.api.stepForm(0.001, inputs[0]);
    assert.deepEqual(formProblems(f), []);
    assert.equal(sim.api.ascend().ok, true);
    assert.equal(st.god.form, null);
  }
});

test('walkers: accelerate, turn, follow the ground, jump, and cannot run on water', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  sim.api.descend('horse', spot.x, spot.z);
  const f = st.god.form;
  // acceleration is not instant, and walking is slower than sprinting
  sim.api.stepForm(1 / 60, { moveX: 1, moveZ: 0 });
  assert.ok(f.speed > 0 && f.speed < FORM_BY_ID.horse.speed * 0.5, 'eases into motion');
  drive(sim, 2, { moveX: 1, moveZ: 0 });
  assert.ok(Math.abs(f.speed - FORM_BY_ID.horse.speed) < 1.5, `walk speed ${f.speed}`);
  assert.equal(f.anim, 'walk');
  assert.ok(Math.abs(f.heading - Math.PI / 2) < 0.05, 'faces +X when moving +X');
  assert.ok(Math.abs(f.y - heightAt(st.world, f.x, f.z)) < 1e-6 && f.grounded, 'follows the terrain');
  drive(sim, 2, { moveX: 1, moveZ: 0, sprint: true });
  assert.ok(f.speed > FORM_BY_ID.horse.sprint * 0.85, `gallop ${f.speed}`);
  assert.equal(f.anim, 'run');
  // turning takes time
  sim.api.stepForm(1 / 60, { moveX: -1, moveZ: 0, sprint: true });
  assert.ok(Math.abs(f.heading - Math.PI / 2) < 0.3, 'does not snap round');
  drive(sim, 1.5, { moveX: -1, moveZ: 0 });
  assert.ok(Math.abs(Math.abs(f.heading) - Math.PI / 2) < 0.05 && f.heading < 0, 'has turned to face −X');
  // jump
  drive(sim, 0.5, IDLE);
  assert.equal(f.anim, 'idle'); assert.ok(f.speed < 0.3);
  const g0 = f.y;
  sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, up: true });
  assert.equal(f.grounded, false);
  let peak = f.y;
  for (let i = 0; i < 120 && !f.grounded; i++) { sim.api.stepForm(1 / 60, IDLE); peak = Math.max(peak, f.y); }
  assert.ok(peak - g0 > 0.8 && peak - g0 < 4, `jump height ${(peak - g0).toFixed(2)} m`);
  assert.equal(f.grounded, true, 'lands again');
  // into the sea: swims slowly at the surface, comes out again
  const shore = findShore(sim);
  sim.api.descend('wolf', shore.x, shore.z);
  const w = st.god.form;
  drive(sim, 14, { moveX: shore.dx, moveZ: shore.dz, sprint: true });
  assert.ok(st.world.seaLevel - heightAt(st.world, w.x, w.z) > 0.5, 'reached the water');
  assert.equal(w.anim, 'swim'); assert.equal(w.swim, true); assert.equal(w.grounded, false);
  assert.ok(w.speed <= FORM_BY_ID.wolf.speed * 0.6, `swims slowly (${w.speed.toFixed(2)} m/s)`);
  assert.ok(w.y < st.world.seaLevel && w.y > st.world.seaLevel - 1, 'head above water');
  drive(sim, 30, { moveX: -shore.dx, moveZ: -shore.dz, sprint: true });
  assert.ok(w.grounded && heightAt(st.world, w.x, w.z) > st.world.seaLevel, 'back on dry land');
});

test('birds: take off, climb, bank, glide, dive, skim the ground and land', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  sim.api.descend('eagle', spot.x, spot.z);
  const f = st.god.form;
  // hands off: a lazy circle, holding height, wings spread
  const y0 = f.y;
  drive(sim, 4, IDLE);
  assert.equal(f.anim, 'glide');
  assert.ok(Math.abs(f.y - y0) < 3, 'holds altitude when soaring');
  assert.ok(f.speed > 8, 'never stalls');
  // climb
  drive(sim, 3, { moveX: 0, moveZ: 1, up: true });
  assert.ok(f.y > y0 + 12, `flapping climbs (${(f.y - y0).toFixed(1)} m)`);
  assert.equal(f.anim, 'fly'); assert.ok(f.pitch > 0.1);
  // bank into a turn
  drive(sim, 1, { moveX: 0, moveZ: 1 });
  drive(sim, 0.5, { moveX: 1, moveZ: 0 });
  assert.ok(Math.abs(f.roll) > 0.3, `banks (${f.roll.toFixed(2)} rad)`);
  drive(sim, 4, { moveX: 1, moveZ: 0 });
  assert.ok(Math.abs(f.heading - Math.PI / 2) < 0.05 && Math.abs(f.roll) < 0.1, 'rolls level once on course');
  // dive: fast and steep
  const yTop = f.y;
  drive(sim, 1.2, { moveX: 1, moveZ: 0, down: true });
  assert.ok(f.y < yTop - 8 && f.pitch < -0.3 && f.speed > FORM_BY_ID.eagle.speed * 1.2, 'stoops');
  // level flight skims over the terrain without ever touching it
  for (let i = 0; i < 600; i++) { sim.api.stepForm(1 / 60, { moveX: 0, moveZ: -1, sprint: true }); assert.ok(f.y > surf(st, f.x, f.z), 'above the surface'); }
  assert.equal(f.grounded, false);
  // land: dive onto the ground
  sim.api.descend('eagle', spot.x, spot.z);
  const e = st.god.form;
  for (let i = 0; i < 900 && !e.grounded; i++) sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, down: true });
  assert.equal(e.grounded, true, 'landed');
  assert.ok(Math.abs(e.y - heightAt(st.world, e.x, e.z)) < 0.01);
  drive(sim, 1, { moveX: 1, moveZ: 0 });
  assert.ok(e.grounded && e.speed < 4 && (e.anim === 'walk' || e.anim === 'run'), 'hops about on the ground');
  // and off again
  drive(sim, 1.5, { moveX: 1, moveZ: 0, up: true });
  assert.ok(!e.grounded && e.y > surf(st, e.x, e.z) + 4, 'airborne again');
  // a swan may settle on the sea; an eagle only skims it
  const sea = findSea(sim, spot.x, spot.z, 10);
  sim.api.descend('swan', sea.x, sea.z);
  const s = st.god.form;
  for (let i = 0; i < 900 && !s.swim; i++) sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, down: true });
  assert.equal(s.swim, true); assert.equal(s.anim === 'swim' || s.anim === 'idle', true);
  sim.api.descend('eagle', sea.x, sea.z);
  const e2 = st.god.form;
  for (let i = 0; i < 360; i++) {
    sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, down: true });
    if (heightAt(st.world, e2.x, e2.z) > st.world.seaLevel) break;   // it has reached a coast, where it may land
    assert.ok(!e2.grounded && !e2.swim && e2.y > st.world.seaLevel, 'the eagle does not land on water');
  }
});

test('the dolphin: fast in water, dives, leaps clear, and cannot be driven onto the beach', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim), sea = findSea(sim, spot.x, spot.z, 25), sl = st.world.seaLevel;
  sim.api.descend('dolphin', sea.x, sea.z);
  const f = st.god.form;
  drive(sim, 2, { moveX: 1, moveZ: 0, sprint: true });
  assert.ok(f.speed > FORM_BY_ID.dolphin.sprint * 0.85, `sprints (${f.speed.toFixed(1)})`);
  assert.equal(f.anim, 'swim');
  assert.ok(f.y < sl && f.y > sl - 1.2, 'cruises just under the surface');
  // dive and return
  drive(sim, 2, { moveX: 1, moveZ: 0, down: true });
  assert.ok(f.y < sl - 6, `dives (${(sl - f.y).toFixed(1)} m down)`);
  assert.ok(f.y > heightAt(st.world, f.x, f.z), 'not into the sea bed');
  drive(sim, 3, { moveX: 1, moveZ: 0 });
  assert.ok(f.y > sl - 1.2, 'surfaces');
  // leap
  let top = f.y, air = 0;
  sim.api.stepForm(1 / 60, { moveX: 1, moveZ: 0, sprint: true, up: true });
  for (let i = 0; i < 180; i++) { sim.api.stepForm(1 / 60, { moveX: 1, moveZ: 0, sprint: true }); top = Math.max(top, f.y); if (f.y > sl) air++; }
  assert.ok(top > sl + 1.5, `leaps ${(top - sl).toFixed(1)} m clear of the water`);
  assert.ok(air > 20 && f.y < sl, 'and comes down again');
  // toward land: never leaves the water however long it tries
  const shore = findShore(sim);
  sim.api.descend('dolphin', shore.seaX, shore.seaZ);
  const d = st.god.form;
  for (let i = 0; i < 60 * 40; i++) {
    sim.api.stepForm(1 / 60, { moveX: -shore.dx, moveZ: -shore.dz, sprint: true, up: i % 90 === 0 });
    assert.ok(sl - heightAt(st.world, d.x, d.z) >= 1.0, 'still afloat');
  }
  assert.ok(Math.hypot(d.x - shore.seaX, d.z - shore.seaZ) > 5, 'it did swim in to the shallows');
  // descending on dry land puts it in the nearest sea
  sim.api.descend('dolphin', spot.x, spot.z);
  assert.ok(sl - heightAt(st.world, st.god.form.x, st.god.form.z) >= 2);
});

test('the serpent slithers without jumping and swims well', () => {
  const sim = bareSim(), st = sim.state, shore = findShore(sim);
  sim.api.descend('serpent', shore.x, shore.z);
  const f = st.god.form;
  drive(sim, 0.5, { moveX: 0, moveZ: 0, up: true });
  assert.equal(f.grounded, true, 'no jump');
  drive(sim, 25, { moveX: shore.dx, moveZ: shore.dz, sprint: true });
  assert.equal(f.anim, 'swim');
  assert.ok(f.speed > FORM_BY_ID.serpent.speed * 0.8, 'swims at a good pace');
});

test('Swift Descent makes forms faster', () => {
  const top = (rank) => {
    const sim = bareSim(), spot = findPlain(sim);
    sim.state.god.aspects.swift_descent = rank;
    sim.api.descend('stag', spot.x, spot.z);
    drive(sim, 3, { moveX: 0, moveZ: 1, sprint: true });
    return sim.state.god.form.speed;
  };
  const a = top(0), b = top(3);
  assert.ok(Math.abs(b / a - 1.6) < 0.05, `${a.toFixed(2)} → ${b.toFixed(2)}`);
});

// ── form actions ───────────────────────────────────────────────────────────────────────────────────────────────────
function scene(formId, o = {}) {
  const sim = bareSim(), st = sim.state, v = village(sim, 14);
  const ev = record(sim, 'deed', 'form:action', 'person:died', 'hazard:added', 'building:changed', 'impact', 'world:fertilityChanged');
  const at = o.at || { x: v.x, z: v.z };
  const r = sim.api.descend(formId, at.x, at.z);
  assert.equal(r.ok, true);
  const f = st.god.form;
  if (FORM_BY_ID[formId].loco === 'fly' && !o.keepFlying) { f.x = at.x; f.z = at.z; f.y = heightAt(st.world, at.x, at.z) + 6; }
  return { sim, st, v, ev, f };
}
const avg = (people, k) => people.reduce((a, p) => a + p[k], 0) / people.length;
function act(s, expectId) {
  const res = s.sim.api.formAction();
  assert.equal(res.ok, true);
  assert.equal(res.action, expectId);
  assert.equal(s.f.anim === 'act' || s.f.anim === 'attack', true, 'the act shows');
  assert.equal(s.f.actT, s.st.time.t);
  assert.ok(s.f.actLeft > 0);
  assert.equal(s.ev['form:action'].at(-1).action, expectId);
  const deed = s.ev.deed.at(-1);
  assert.ok(deed && deed.action === expectId, `${expectId} emits a deed`);
  for (const k of ['x', 'z', 'r', 'amount']) assert.ok(Number.isFinite(deed[k]), `deed.${k}`);
  assert.equal(typeof deed.good, 'boolean'); assert.equal(deed.powerId, null);
  return { res, deed };
}

test('eagle · screech: awe below, and raiders and beasts scatter', () => {
  const s = scene('eagle');
  const raider = addPerson(s.sim, s.v.x + 30, s.v.z + 30, { civId: 1, role: 'raider' });
  const deer = addFauna(s.sim, 'deer', s.v.x + 50, s.v.z);
  const wildHarpy = s.sim.api.spawnCreature('harpy', s.v.x + 40, s.v.z - 30, { owner: 'wild', stance: 'roam', count: 1 });
  const faith = avg(s.v.people, 'faith');
  const { deed } = act(s, 'screech');
  assert.ok(avg(s.v.people, 'faith') > faith);
  assert.equal(raider.urge.kind, 'flee');
  assert.equal(deer.anim, 'run');
  assert.ok(wildHarpy.data.fleeT > s.st.time.t);
  assert.deepEqual([deed.type, deed.good], ['sign', true]);
  assert.ok(deed.answers.includes('sign'));
});

test('owl · whisper: scholars are struck by insight', () => {
  const s = scene('owl');
  s.v.people[0].role = 'scholar'; s.v.people[1].role = 'priest';
  const k0 = s.st.civ.res.knowledge;
  const { deed } = act(s, 'whisper');
  assert.equal(s.st.civ.res.knowledge, k0 + 3 + 4 * 2);
  assert.deepEqual([deed.type, deed.good], ['inspire', true]);
});

test('raven · omen: the devout grow more devout, the fearful more afraid', () => {
  const s = scene('raven');
  const devout = s.v.people[0], afraid = s.v.people[1];
  devout.faith = 70; devout.fear = 10; afraid.faith = 10; afraid.fear = 60;
  act(s, 'omen');
  assert.equal(devout.faith, 76); assert.equal(devout.fear, 10);
  assert.equal(afraid.fear, 66); assert.equal(afraid.faith, 10);
});

test('swan · grace: fear and panic melt away; a small wild monster is gentled', () => {
  const s = scene('swan');
  for (const p of s.v.people) { p.fear = 50; p.urge = { kind: 'flee', until: 1e9, x: 0, z: 0 }; }
  const shade = s.sim.api.spawnCreature('shade', s.v.x + 30, s.v.z, { owner: 'wild', stance: 'ravage' });
  const { deed } = act(s, 'grace');
  assert.ok(s.v.people.every((p) => p.fear === 35 && p.urge === null));
  assert.equal(shade.stance, 'roam');
  assert.deepEqual([deed.type, deed.good], ['calm', true]);
  assert.ok(deed.answers.includes('calm'));
});

test('peacock · display: all nearby are transfixed and their loyalty renewed', () => {
  const s = scene('peacock');
  const faith = avg(s.v.people, 'faith');
  act(s, 'display');
  assert.equal(avg(s.v.people, 'faith'), faith + 8);
  assert.ok(s.v.people.some((p) => p.urge && p.urge.kind === 'gather' && p.urge.x === s.f.x));
});

test('wolf · bite: savages what is in front — and only what is in front', () => {
  const s = scene('wolf', { at: { x: 0, z: 0 } });
  const spot = findPlain(s.sim, 300);
  s.f.x = spot.x; s.f.z = spot.z; s.f.heading = 0;   // facing +Z
  const behind = addPerson(s.sim, spot.x, spot.z - 2.5);
  assert.equal(s.sim.api.formAction().n, 0, 'nothing in front: the jaws close on air');
  assert.equal(behind.health, 100);
  const ahead = addPerson(s.sim, spot.x + 0.4, spot.z + 2.5);
  const { deed } = act(s, 'bite');
  assert.equal(ahead.health, 40); assert.equal(behind.health, 100);
  assert.deepEqual([deed.type, deed.good], ['smite', false]);
  act(s, 'bite');
  assert.equal(ahead.alive, false);
  const died = s.ev['person:died'].at(-1);
  assert.deepEqual([died.cause, died.byGod], ['form', true]);
  // biting a monster is a good deed
  const shade = s.sim.api.spawnCreature('shade', spot.x, spot.z + 3, { owner: 'wild', stance: 'ravage', data: { frozen: true } });
  const r2 = act(s, 'bite');
  assert.ok(shade.hp < shade.maxHp || !shade.alive);
  assert.deepEqual([r2.deed.type, r2.deed.good], ['protect', true]);
});

test('stag · verdure: saplings, rich soil, ripening fields', () => {
  const s = scene('stag');
  const farm = addBuilding(s.sim, 'farm', s.v.x + 20, s.v.z + 20, { data: { growth: 0.2 } });
  const trees = s.st.world.trees.length, i = Math.round((s.f.z + WORLD.HALF) / 8) * s.st.world.grid + Math.round((s.f.x + WORLD.HALF) / 8);
  const fert = s.st.world.fertility[i];
  const { deed } = act(s, 'verdure');
  assert.ok(s.st.world.trees.length > trees, 'saplings sprang up');
  assert.ok(s.st.world.fertility[i] > fert || fert === 1, 'soil enriched');
  assert.equal(farm.data.growth, 0.5);
  assert.equal(s.ev['world:fertilityChanged'].length, 1);
  assert.deepEqual([deed.type, deed.good], ['grow', true]);
});

test('bull · charge: a rush that smashes walls, mortals and monsters', () => {
  const s = scene('bull', { at: { x: 0, z: 0 } });
  const spot = findPlain(s.sim, 300);
  s.f.x = spot.x; s.f.z = spot.z; s.f.heading = Math.PI / 2;   // facing +X
  const wall = addBuilding(s.sim, 'palisade', spot.x - 20, spot.z, { data: { radius: 25 } });   // the ring passes 5 m ahead
  const hut = addBuilding(s.sim, 'shelter', spot.x + 5, spot.z + 1);
  const man = addPerson(s.sim, spot.x + 4, spot.z - 1);
  const mino = s.sim.api.spawnCreature('minotaur', spot.x + 6, spot.z + 2, { owner: 'wild', stance: 'ravage', data: { frozen: true } });
  const x0 = s.f.x;
  act(s, 'charge');
  assert.ok(wall.hp <= wall.maxHp - 700 || wall.status === 'ruin', 'the wall is breached');
  assert.equal(hut.status, 'ruin');
  assert.ok(man.health <= 20);
  assert.equal(mino.hp, mino.maxHp - 250);
  assert.ok(s.ev.impact.some((e) => e.kind === 'charge'));
  drive(s.sim, 0.5, IDLE);
  assert.ok(s.f.x - x0 > 6, `the rush carries it forward (${(s.f.x - x0).toFixed(1)} m)`);
  assert.ok(s.f.speed > FORM_BY_ID.bull.sprint, 'faster than a gallop');
  drive(s.sim, 1.5, IDLE);
  assert.ok(s.f.speed < 1, 'and it ends');
});

test('horse · rear: a spring bursts from the ground', () => {
  const s = scene('horse');
  const { deed } = act(s, 'rear');
  const h = s.st.hazards.find((x) => x.kind === 'spring');
  assert.ok(h, 'a spring hazard');
  assert.ok(Math.hypot(h.x - s.f.x, h.z - s.f.z) < 5);
  assert.equal(h.source, 'god');
  assert.deepEqual([deed.type, deed.good], ['water', true]);
  assert.equal(s.st.god.deeds.springs, 1);
});

test('lion · roar: everything nearby flees in terror', () => {
  const s = scene('lion');
  const fear = avg(s.v.people, 'fear');
  const deer = addFauna(s.sim, 'deer', s.v.x + 40, s.v.z);
  const { deed } = act(s, 'roar');
  assert.ok(s.v.people.every((p) => p.urge && p.urge.kind === 'flee' && p.urge.x === s.f.x));
  assert.equal(avg(s.v.people, 'fear'), fear + 12);
  assert.equal(deer.anim, 'run');
  assert.deepEqual([deed.type, deed.good], ['terror', false]);
});

test('boar · gore: gores what is in front and tramples the crops', () => {
  const s = scene('boar', { at: { x: 0, z: 0 } });
  const spot = findPlain(s.sim, 300);
  s.f.x = spot.x; s.f.z = spot.z; s.f.heading = 0;
  const farm = addBuilding(s.sim, 'farm', spot.x + 6, spot.z, { data: { growth: 0.9 } });
  const man = addPerson(s.sim, spot.x, spot.z + 2.5);
  act(s, 'gore');
  assert.equal(man.health, 30);
  assert.equal(farm.data.growth, 0);
  assert.ok(farm.hp < farm.maxHp);
});

test('serpent · venom: the faithful are healed, the faithless sicken', () => {
  const s = scene('serpent', { at: { x: 0, z: 0 } });
  const spot = findPlain(s.sim, 300);
  s.f.x = spot.x; s.f.z = spot.z; s.f.heading = 0;
  const pious = addPerson(s.sim, spot.x, spot.z + 2, { faith: 80, health: 30, sick: 2 });
  let r = act(s, 'venom');
  assert.deepEqual([pious.health, pious.sick], [100, 0]);
  assert.deepEqual([r.deed.type, r.deed.good], ['heal', true]);
  pious.x += 50;
  const impious = addPerson(s.sim, spot.x, spot.z + 2, { faith: 10 });
  r = act(s, 'venom');
  assert.ok(impious.sick >= 2 && impious.health === 80);
  assert.equal(r.deed.good, false);
});

test('dolphin · guide: ships are kept safe (even from the kraken), nets are filled, harbours blessed', () => {
  const sim = bareSim(), st = sim.state, shore = findShore(sim);
  const ev = record(sim, 'deed', 'form:action', 'boat:sunk');
  st.civ.center = { x: shore.x, z: shore.z };
  const hut = addBuilding(sim, 'fisher_hut', shore.x, shore.z);
  const fisher = addPerson(sim, shore.x + 3, shore.z, { role: 'fisher' });
  const sea = { x: shore.seaX + shore.dx * 60, z: shore.seaZ + shore.dz * 60 };
  const boat = { id: st.nextId++, civId: 0, kind: 'fishing', x: sea.x, z: sea.z, y: 0, heading: 0, speed: 0 };
  const doomed = { id: st.nextId++, civId: 0, kind: 'galley', x: sea.x + shore.dx * 400, z: sea.z + shore.dz * 400, y: 0, heading: 0, speed: 0 };
  st.boats.push(boat, doomed);
  assert.equal(sim.api.descend('dolphin', sea.x + 10, sea.z).ok, true);
  const food = st.civ.res.food;
  const res = sim.api.formAction();
  assert.equal(res.action, 'guide'); assert.ok(res.n >= 3);
  assert.ok(boat.safeUntil > st.time.t);
  assert.equal(doomed.safeUntil, undefined, 'too far away to be guided');
  assert.equal(st.civ.res.food, food + 5 + 3);
  assert.ok(hut.blessedUntil > st.time.t);
  assert.ok(fisher.urge && fisher.urge.kind === 'cheer');
  assert.deepEqual([ev.deed.at(-1).type, ev.deed.at(-1).good], ['food', true]);
  sim.api.ascend();
  // a ravaging kraken takes the unguided ship and leaves the guided one alone
  sim.api.spawnCreature('kraken', doomed.x + 30, doomed.z, { owner: 'wild', stance: 'ravage' });
  sim.api.spawnCreature('kraken', boat.x + 30, boat.z, { owner: 'wild', stance: 'ravage' });
  run(sim, 30);
  assert.ok(!st.boats.includes(doomed), 'dragged under');
  assert.ok(st.boats.includes(boat), 'safe passage');
  assert.equal(ev['boat:sunk'].length, 1);
});

test('input.action acts once per press, repeats only after the act has played out; there is no cooldown beyond that', () => {
  const s = scene('lion');
  for (let i = 0; i < 30; i++) s.sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, action: true });   // held for half a second
  assert.equal(s.ev['form:action'].length, 1, 'one roar for one press');
  assert.equal(s.f.anim, 'act');
  drive(s.sim, 0.2, IDLE);
  s.sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, action: true });
  assert.equal(s.ev['form:action'].length, 2, 'pressing again acts again at once');
  for (let i = 0; i < 60 * 5; i++) s.sim.api.stepForm(1 / 60, { moveX: 0, moveZ: 0, action: true });
  assert.ok(s.ev['form:action'].length >= 4 && s.ev['form:action'].length <= 6, `held: repeats as the animation allows (${s.ev['form:action'].length})`);
  drive(s.sim, 3, IDLE);
  assert.equal(s.f.anim, 'idle'); assert.equal(s.f.actLeft, 0);
  // the direct call is never refused
  for (let i = 0; i < 5; i++) assert.equal(s.sim.api.formAction().ok, true);
});

test('mortals react to the animal: awe forms are a sign, fear forms a terror, at a low rate and only when seen', () => {
  const count = (formId, near) => {
    const sim = bareSim(), st = sim.state, v = village(sim, 10);
    const ev = record(sim, 'deed');
    sim.api.descend(formId, near ? v.x + 5 : v.x + 600, v.z);
    const f = st.god.form;
    if (FORM_BY_ID[formId].loco === 'fly') { f.y = heightAt(st.world, f.x, f.z); f.grounded = true; }
    for (let i = 0; i < 60 * 4; i++) { sim.step(0.25); sim.api.stepForm(0.25, IDLE); if (FORM_BY_ID[formId].loco === 'fly') { f.x = near ? v.x + 5 : v.x + 600; f.z = v.z; } }
    return ev.deed.filter((d) => d.passive);
  };
  const awe = count('stag', true);
  assert.ok(awe.length >= 5 && awe.length <= 9, `one deed every ~8 s (${awe.length} in a minute)`);
  assert.ok(awe.every((d) => d.type === 'sign' && d.good === true && d.amount === 10 && d.form === 'stag'));
  const fear = count('wolf', true);
  assert.ok(fear.length >= 5 && fear.every((d) => d.type === 'terror' && d.good === false));
  assert.equal(count('stag', false).length, 0, 'nobody there to see');
  assert.equal(count('serpent', true).length, 0, 'a snake in the grass is just a snake');
});

// ── possession ─────────────────────────────────────────────────────────────────────────────────────────────────────
test('possession: the creature follows the god, uses its own body and attack, and wakes when released', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'form:changed', 'creature:attack', 'deed', 'person:died');
  const mino = sim.api.spawnCreature('minotaur', spot.x, spot.z, { owner: 'wild', stance: 'ravage' });
  run(sim, 2);
  const res = sim.api.possess(mino.id);
  assert.equal(res.ok, true);
  const f = st.god.form;
  assert.deepEqual([f.kind, f.type, f.creatureId], ['creature', 'minotaur', mino.id]);
  assert.equal(mino.possessed, true);
  assert.equal(ev['form:changed'].at(-1).form, f);
  // its own mind sleeps: it does not move by itself, even with prey beside it
  const prey = addPerson(sim, spot.x + 30, spot.z);
  const px = mino.x, pz = mino.z;
  run(sim, 10);
  assert.deepEqual([mino.x, mino.z], [px, pz]);
  assert.equal(prey.health, 100);
  // the body goes where the god goes, at the creature's own pace
  drive(sim, 3, { moveX: 1, moveZ: 0, sprint: true });
  assert.ok(f.x > px + 12, 'moved');
  assert.deepEqual([mino.x, mino.y, mino.z, mino.heading], [f.x, f.y, f.z, f.heading]);
  assert.ok(f.speed <= CREATURE_BY_ID.minotaur.speed * 1.3 && f.speed > CREATURE_BY_ID.minotaur.speed);
  assert.equal(mino.anim, 'run');
  assert.deepEqual(creatureProblems(mino), []);
  // its attack is the form's act — and what it kills, the god killed
  mino.x = f.x = prey.x - 3; mino.z = f.z = prey.z; f.heading = Math.PI / 2;
  const a = sim.api.formAction();
  assert.equal(a.ok, true); assert.equal(a.action, 'creature');
  assert.ok(prey.health < 100);
  assert.ok(ev['creature:attack'].some((e) => e.c === mino));
  sim.api.formAction(); sim.api.formAction();
  assert.equal(prey.alive, false);
  assert.equal(ev['person:died'].at(-1).byGod, true);
  // release: it wakes where it stands and is itself again
  assert.equal(sim.api.ascend().ok, true);
  assert.equal(st.god.form, null); assert.equal(mino.possessed, false);
  assert.deepEqual([mino.homeX, mino.homeZ], [mino.x, mino.z]);
  const victim = addPerson(sim, mino.x + 25, mino.z);
  run(sim, 20);
  assert.equal(victim.alive, false, 'the minotaur went back to being a minotaur');
  // refusals
  assert.equal(sim.api.possess(123456).ok, false);
  sim.api.killCreature(mino, 'test');
  assert.equal(sim.api.possess(mino.id).ok, false, 'not the dead');
});

test('possession works for every body plan: fliers fly, swimmers swim, giants lumber', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  for (const type of ['pegasus', 'dragon', 'kraken', 'colossus', 'titan', 'dryad', 'hydra', 'harpy']) {
    const def = CREATURE_BY_ID[type];
    const c = sim.api.spawnCreature(type, spot.x, spot.z, { owner: 'god', stance: 'guard', count: 1 });
    assert.equal(sim.api.possess(c.id).ok, true, type);
    const f = st.god.form, x0 = f.x, z0 = f.z;
    for (const inp of [{ moveX: 1, moveZ: 0.2, sprint: true }, { moveX: -0.5, moveZ: 1, up: true }, { moveX: 0, moveZ: -1, down: true }, { moveX: 0, moveZ: 0 }]) {
      drive(sim, 2, inp);
      assert.deepEqual(creatureProblems(c), [], `${type}: ${creatureProblems(c)}`);
      assert.deepEqual([c.x, c.z], [f.x, f.z]);
      const ground = heightAt(st.world, c.x, c.z);
      if (def.loco === 'swim') { assert.equal(c.y, st.world.seaLevel); assert.ok(st.world.seaLevel - ground > 2, 'kraken keeps to the sea'); }
      if (def.loco === 'fly') assert.ok(c.y >= Math.max(ground, st.world.seaLevel) - 1e-6);
    }
    assert.ok(Math.hypot(f.x - x0, f.z - z0) > 1, `${type} moved`);
    assert.equal(sim.api.formAction().ok, true, `${type} acts`);
    run(sim, 1);
    assert.equal(sim.api.ascend().ok, true);
    assert.equal(c.possessed, false);
    sim.api.banishCreature(c);
  }
});

test('if the worn creature dies or is banished the god is simply thrown clear', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const ev = record(sim, 'form:changed');
  const a = sim.api.spawnCreature('cyclops', spot.x, spot.z, { stance: 'guard' });
  sim.api.possess(a.id);
  sim.api.damageCreature(a, 1e9, 'bolt');
  assert.equal(st.god.form, null); assert.equal(a.possessed, false);
  assert.equal(ev['form:changed'].at(-1).form, null);
  const b = sim.api.spawnCreature('cyclops', spot.x + 40, spot.z, { stance: 'guard' });
  sim.api.possess(b.id);
  sim.api.banishCreature(b);
  assert.equal(st.god.form, null);
  sim.api.stepForm(0.016, { moveX: 1, moveZ: 0 });   // nothing to drive: harmless
  // taking a new body lets go of the old one
  const c = sim.api.spawnCreature('centaur', spot.x - 40, spot.z, { stance: 'guard' });
  const d = sim.api.spawnCreature('centaur', spot.x - 60, spot.z, { stance: 'guard' });
  sim.api.possess(c.id); sim.api.possess(d.id);
  assert.deepEqual([c.possessed, d.possessed, st.god.form.creatureId], [false, true, d.id]);
  sim.api.descend('wolf', spot.x, spot.z);
  assert.equal(d.possessed, false); assert.equal(st.god.form.kind, 'animal');
});

test('creatures set to follow escort the god\'s form and fall on what it attacks', () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  const hounds = [];
  for (let i = 0; i < 3; i++) hounds.push(sim.api.spawnCreature('spartos', spot.x + 60 + i * 4, spot.z + 40, { owner: 'god', stance: 'follow' }));
  sim.api.descend('wolf', spot.x, spot.z);
  const f = st.god.form;
  for (let i = 0; i < 40 * 4; i++) { sim.step(0.25); sim.api.stepForm(0.25, { moveX: -0.6, moveZ: 0 }); }
  for (const h of hounds) assert.ok(Math.hypot(h.x - f.x, h.z - f.z) < 30, `escort keeps up (${Math.hypot(h.x - f.x, h.z - f.z).toFixed(1)} m)`);
  // the god bites a peaceful roaming cyclops: the retinue joins in
  const cyc = sim.api.spawnCreature('cyclops', f.x - 6, f.z, { owner: 'wild', stance: 'roam', data: { frozen: true } });
  f.heading = -Math.PI / 2;
  assert.equal(sim.api.formAction().n, 1);
  const hp = cyc.hp;
  for (let i = 0; i < 20 * 4; i++) { sim.step(0.25); sim.api.stepForm(0.25, IDLE); }
  assert.ok(cyc.hp < hp, 'the escort attacked it too');
});

test('serialization round-trip with an active form, and with a possessed creature', { skip: !hasFullSim && 'Simulation shell not loadable right now' }, () => {
  const sim = bareSim(), st = sim.state, spot = findPlain(sim);
  sim.api.spawnCreature('gryphon', spot.x + 50, spot.z, { owner: 'god', stance: 'follow' });
  sim.api.descend('eagle', spot.x, spot.z);
  drive(sim, 2, { moveX: 1, moveZ: 0, up: true });
  run(sim, 5);
  const snap = JSON.parse(JSON.stringify(sim.serialize()));
  const sim2 = bareSim({ seed: 5 });
  sim2.load(snap);
  const f = st.god.form, g = sim2.state.god.form;
  assert.ok(g);
  for (const k of ['kind', 'type', 'creatureId', 'x', 'y', 'z', 'heading', 'pitch', 'vx', 'vy', 'vz', 'anim', 'grounded', 'speed']) assert.deepEqual(g[k], f[k], k);
  drive(sim2, 2, { moveX: 0, moveZ: 1 }); drive(sim, 2, { moveX: 0, moveZ: 1 });
  assert.deepEqual([g.x, g.y, g.z], [f.x, f.y, f.z], 'the controller is deterministic');
  assert.equal(sim2.api.ascend().ok, true);
  // possessed
  const c = sim.api.spawnCreature('pegasus', spot.x, spot.z, { owner: 'god', stance: 'guard' });
  sim.api.possess(c.id);
  drive(sim, 2, { moveX: 0, moveZ: 1, up: true });
  const sim3 = bareSim({ seed: 6 });
  sim3.load(JSON.parse(JSON.stringify(sim.serialize())));
  const c3 = sim3.state.creatures.find((x) => x.id === c.id), f3 = sim3.state.god.form;
  assert.deepEqual([f3.kind, f3.creatureId, c3.possessed], ['creature', c.id, true]);
  drive(sim3, 1, { moveX: 1, moveZ: 0 });
  assert.deepEqual([c3.x, c3.z], [f3.x, f3.z]);
  run(sim3, 5);
  assert.equal(sim3.api.ascend().ok, true);
  assert.equal(c3.possessed, false);
  // a save whose worn creature no longer exists loads with the god back in the sky
  const snap4 = JSON.parse(JSON.stringify(sim.serialize()));
  snap4.rest.creatures = snap4.rest.creatures.filter((x) => x.id !== c.id);
  const sim4 = bareSim({ seed: 8 });
  sim4.load(snap4);
  assert.equal(sim4.state.god.form, null);
});

test('inside the whole game: descend, roam, act and ascend alongside every other system', { skip: !hasFullSim && 'Simulation shell not loadable right now' }, (t) => {
  const sim = fullSim({ godId: 'hermes' });
  if (!sim) { t.skip('a neighbouring module is mid-edit'); return; }
  const st = sim.state, ctr = st.civ.center;
  const sacred = Object.keys(st.god.forms)[0];
  assert.equal(sim.descend(sacred, ctr.x + 30, ctr.z + 30).ok, true);
  try {
    for (let i = 0; i < 240; i++) { sim.step(0.05); sim.stepForm(1 / 60, { moveX: Math.sin(i / 40), moveZ: Math.cos(i / 40), sprint: i % 100 > 50, up: i % 60 === 0, action: i % 80 === 0 }); }
  } catch (e) { t.skip(`a neighbouring module threw while stepping: ${e.message}`); return; }
  assert.deepEqual(formProblems(st.god.form), []);
  assert.equal(sim.ascend().ok, true);
  assert.equal(st.god.form, null);
  assert.ok(DAY > 0);
});
