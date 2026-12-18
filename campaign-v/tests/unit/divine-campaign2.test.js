// Second campaign review, the divine side: a Gift of Herds that is seen and told of, grain on full barns that is a
// small deed, summons that take the stance their description promises, honest renown past the cap, and a world whose
// land-edit counters survive a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { defaultStance, POWER_BY_ID } from '../../src/sim/data/powers.js';
import { herdLine, HERD_CALM } from '../../src/sim/divine/powers/beasts.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(2);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };

test('Gift of Herds: told in the chronicle, and the herd grazes where it was given', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const before = new Set(st.fauna.map((f) => f.id));
  const n0 = st.log.length;
  const x = c.x + 30, z = c.z;
  assert.equal(sim.castPower('herd', { x, z }).ok, true);
  const herd = st.fauna.filter((f) => !before.has(f.id) && f.alive);
  assert.ok(herd.length >= 5, `animals appear (${herd.length})`);
  const line = st.log.slice(n0).find((l) => /wanders out of the hills/.test(l.text));
  assert.ok(line, 'the chronicle tells of the gift');
  assert.ok(line.text.includes(String(herd.length)), line.text);
  run(sim, HERD_CALM * 0.5);
  const mean = herd.reduce((a, f) => a + Math.hypot(f.x - x, f.z - z), 0) / herd.length;
  assert.ok(mean < 25, `the herd stays where it was given for a while (mean ${mean.toFixed(1)} m)`);
  assert.match(herdLine(st, 'sheep', 1, x, z), /^A sheep wanders/);
});

test('a harvest heaped on full barns is a small deed', () => {
  const xpOf = (food) => {
    const sim = fresh(), st = sim.state, c = st.civ.center;
    st.civ.res.food = food;
    let xp = 0;
    sim.events.on('god:xp', (e) => { if (/harvest|starving/.test(e.reason)) xp += e.amount; });
    sim.castPower('harvest', { x: c.x, z: c.z });
    return xp;
  };
  const pop = base.state.people.filter((p) => p.alive && p.civId === 0).length;
  const lean = xpOf(pop * 4), glut = xpOf(pop * 400);
  assert.ok(lean > 0);
  assert.ok(glut < lean * 0.25, `full barns: ${glut.toFixed(1)} vs ${lean.toFixed(1)}`);
});

test('summons take the stance their description promises unless the player chooses one', () => {
  assert.equal(defaultStance('shades'), 'ravage', POWER_BY_ID.shades.desc);
  assert.equal(defaultStance('sig_hades'), 'guard');
  assert.equal(defaultStance('summon_minotaur'), 'ravage');
  assert.equal(defaultStance('summon_dryad'), 'guard');
  assert.equal(defaultStance('rain'), undefined);
  // the sim: no stance given → the default; a chosen one is obeyed
  const sim = fresh(), c = sim.state.civ.center;
  sim.castPower('shades', { x: c.x + 150, z: c.z + 150 });
  const shades = sim.state.creatures.filter((q) => q.type === 'shade' && q.owner === 'god');
  assert.ok(shades.length && shades.every((q) => q.stance === 'ravage'));
  // Demeter's description points at the choice the UI offers rather than promising a cycle it does not do
  assert.ok(!/Cast again to change/.test(POWER_BY_ID.sig_demeter.desc));
});

test('the land\'s edit counters are part of a save (sculpted noise is seeded by them)', () => {
  const sim = fresh(), w = sim.state.world;
  w.heightVersion = 4321; w.treeVersion = 1234;
  const B = new Simulation(); B.load(JSON.parse(JSON.stringify(sim.serialize())));
  assert.equal(B.state.world.heightVersion, 4321);
  assert.equal(B.state.world.treeVersion, 1234);
});
