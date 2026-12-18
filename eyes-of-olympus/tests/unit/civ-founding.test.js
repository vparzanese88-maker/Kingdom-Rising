// Civ core · founding invariants and determinism.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heightAt, slopeAt } from '../../src/sim/world.js';
import { PEOPLES } from '../../src/sim/data/peoples.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { makeSim, run, citizens, mine, checkSane, DAY } from './civ-kit.js';

test('founding invariants hold for every people and several seeds', () => {
  for (const people of PEOPLES) for (const seed of [11, 4242]) {
    const sim = makeSim({ seed, peopleId: people.id }), st = sim.state, civ = st.civ, w = st.world, c = civ.center;
    const tag = `${people.id}/${seed}`;
    assert.ok(civ.alive, tag);
    assert.ok(typeof civ.name === 'string' && civ.name.length > 2 && civ.name !== 'Stubopolis', `${tag} name ${civ.name}`);
    if (people.cityNames) assert.ok(people.cityNames.includes(civ.name), `${tag}: ${civ.name} is one of the people's city names`);
    // the site: dry, gentle, with room around it
    assert.ok(heightAt(w, c.x, c.z) > w.seaLevel + 1.5, `${tag} centre is dry`);
    assert.ok(slopeAt(w, c.x, c.z) < 0.3, `${tag} centre is level`);
    let dry = 0; for (let k = 0; k < 16; k++) if (heightAt(w, c.x + Math.cos(k * 0.3927) * 60, c.z + Math.sin(k * 0.3927) * 60) > w.seaLevel + 0.5) dry++;
    assert.ok(dry >= 13, `${tag} has ground around the hearth (${dry}/16)`);
    // the Great Hearth at the centre, shelters around it
    const B = mine(sim);
    const hearth = B.find((b) => b.type === 'campfire');
    assert.ok(hearth && hearth.status === 'active' && hearth.progress === 1, `${tag} hearth`);
    assert.ok(Math.hypot(hearth.x - c.x, hearth.z - c.z) < 2);
    const shelters = B.filter((b) => BUILDING_BY_ID[b.type].housing > 0);
    assert.ok(shelters.length >= 3, `${tag} shelters ${shelters.length}`);
    for (const b of B) {
      assert.ok(Math.hypot(b.x - c.x, b.z - c.z) < 90, `${tag} ${b.type} stands by the hearth`);
      assert.ok(heightAt(w, b.x, b.z) > w.seaLevel + 0.5, `${tag} ${b.type} on dry ground`);
      assert.ok(Math.abs(b.y - heightAt(w, b.x, b.z)) < 0.6, `${tag} ${b.type} sits on the ground`);
    }
    // no building overlaps another
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j], da = BUILDING_BY_ID[a.type], db = BUILDING_BY_ID[b.type];
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > (Math.min(da.w, da.d) + Math.min(db.w, db.d)) * 0.5 - 0.5, `${tag} ${a.type} overlaps ${b.type}`);
    }
    // 16–20 named founders, both sexes, a leader, all housed and near home
    const P = citizens(sim);
    assert.ok(P.length >= 16 && P.length <= 20, `${tag} founders ${P.length}`);
    assert.equal(st.people.length, P.length);
    assert.equal(new Set(P.map((p) => p.id)).size, P.length);
    assert.ok(P.some((p) => p.sex === 'm') && P.some((p) => p.sex === 'f'));
    assert.ok(P.filter((p) => p.age >= 16).length >= 10, `${tag} enough adults`);
    for (const p of P) {
      assert.ok(typeof p.name === 'string' && p.name.length >= 3, 'named');
      assert.ok(Math.hypot(p.x - c.x, p.z - c.z) < 80, 'starts by the hearth');
      assert.ok(heightAt(w, p.x, p.z) > w.seaLevel, 'starts on land');
      assert.equal(p.civId, 0);
    }
    assert.ok(civ.leaderId != null && P.some((p) => p.id === civ.leaderId), `${tag} has a leader`);
    assert.ok(civ.res.food >= 50 && civ.res.wood >= 20, `${tag} starting stores`);
    assert.equal(civ.age, 0);
    // stats are filled in at once
    assert.equal(civ.stats.pop, P.length);
    assert.ok(civ.stats.housing > 0);
    checkSane(sim);
  }
});

test('the start site matches the people: highlanders high, sea-folk by the shore, forest-folk in the woods', () => {
  const info = {};
  for (const id of ['aithrioi', 'thalassioi', 'drymioi', 'pedioi']) {
    if (!PEOPLES.some((p) => p.id === id)) continue;
    const sim = makeSim({ seed: 4242, peopleId: id }), st = sim.state, c = st.civ.center, w = st.world;
    let coast = 1e9;
    for (let r = 20; r < 600 && coast > 1e8; r += 20) for (let k = 0; k < 16; k++) if (heightAt(w, c.x + Math.cos(k * 0.3927) * r, c.z + Math.sin(k * 0.3927) * r) < w.seaLevel - 0.5) { coast = r; break; }
    info[id] = { h: heightAt(w, c.x, c.z), coast, trees: sim.api.treesInRadius(c.x, c.z, 220).length };
  }
  if (info.aithrioi && info.pedioi) assert.ok(info.aithrioi.h > info.pedioi.h + 15, `highlanders settle higher (${info.aithrioi.h.toFixed(0)} vs ${info.pedioi.h.toFixed(0)} m)`);
  if (info.thalassioi) assert.ok(info.thalassioi.coast <= 200, `sea-folk settle by the water (${info.thalassioi.coast} m)`);
  if (info.drymioi && info.pedioi) assert.ok(info.drymioi.trees > info.pedioi.trees, `forest-folk settle among trees (${info.drymioi.trees} vs ${info.pedioi.trees})`);
});

function fingerprint(sim) {
  const st = sim.state;
  let h = 0;
  const mix = (v) => { h = (Math.imul(h ^ (Math.round(v * 1000) | 0), 0x01000193) + 0x9e3779b9) | 0; };
  for (const p of st.people) { mix(p.id); mix(p.x); mix(p.z); mix(p.health); mix(p.hunger); mix(p.age); mix(p.alive ? 1 : 0); }
  for (const b of st.buildings) { mix(b.id); mix(b.x); mix(b.z); mix(b.progress); mix(b.hp); }
  for (const k in st.civ.res) mix(st.civ.res[k]);
  mix(st.world.trees.length); mix(st.nextId); mix(sim.rng.s);
  return h;
}

test('the simulation is deterministic: same seed, same history', () => {
  const a = makeSim({ seed: 2024 }), b = makeSim({ seed: 2024 }), c = makeSim({ seed: 2025 });
  assert.equal(fingerprint(a), fingerprint(b), 'identical after newGame');
  assert.notEqual(fingerprint(a), fingerprint(c), 'another seed, another world');
  // interleave the two runs so that module-level state (if any leaked) would show
  for (let i = 0; i < 6; i++) { run(a, DAY / 2); run(b, DAY / 2); }
  assert.equal(a.state.time.day, 3);
  assert.equal(fingerprint(a), fingerprint(b), 'identical after three days');
  assert.equal(a.state.people.length, b.state.people.length);
  assert.deepEqual(a.state.people.map((p) => [p.name, p.role, p.task]), b.state.people.map((p) => [p.name, p.role, p.task]));
  assert.deepEqual(a.state.log.map((l) => l.text), b.state.log.map((l) => l.text));
  checkSane(a);
});

test('the full game (every module) is deterministic too', () => {
  const a = makeSim({ seed: 606, isolated: false }), b = makeSim({ seed: 606, isolated: false });
  run(a, DAY * 1.5); run(b, DAY * 1.5);
  assert.equal(fingerprint(a), fingerprint(b));
});
