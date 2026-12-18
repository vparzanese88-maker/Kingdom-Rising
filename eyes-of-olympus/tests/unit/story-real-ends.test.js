// THE CAMPAIGN on the REAL simulation, part 4: the endings that need no Titan. The god unmakes the world, or ends
// the people by hand (Kataklysm); the people are lost to the world itself (The Lost People). Every one is a win.
// Also: tips are offered once per god, and never again for the god's next people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { watch, assertEnding, citizens, DAY } from './story-real-kit.js';

function village(seed = 7) {
  const sim = new Simulation();
  sim.newGame({ seed, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.setAge(1);
  sim.debug.unlockAll();
  for (let i = 0; i < 40; i++) sim.step(0.25);
  return sim;
}
const runUntil = (sim, w, days) => { const end = sim.state.time.t + days * DAY; while (sim.state.time.t < end && !w.endings.length) sim.step(0.25); };

test('the world destroyed: the last power, cast on purpose, is Kataklysm', () => {
  const sim = village(), st = sim.state, w = watch(sim);
  try {
    const c = st.civ.center;
    assert.equal(sim.castPower('world_end', { x: c.x, z: c.z }).ok, true);
    runUntil(sim, w, 6);
    assert.ok(st.story.flags.worldEnded, 'the story knows the world was unmade');
    assertEnding(sim, w, 'kataklysm');
    assert.equal(w.endings[0].ending.survives, false);
  } finally { w.done(); }
});

test('the people ended by the god\'s own bolts is Kataklysm too', () => {
  const sim = village(3), st = sim.state, w = watch(sim);
  try {
    for (let k = 0; k < 400 && citizens(st).length && !w.endings.length; k++) {
      const p = citizens(st)[0];
      if (p) sim.castPower('lightning', { x: p.x, z: p.z });
      sim.step(0.25);
    }
    runUntil(sim, w, 2);
    assertEnding(sim, w, 'kataklysm');
  } finally { w.done(); }
});

test('a people lost to the world (famine, not the god) is The Lost People, and the god is consoled, not blamed', () => {
  const sim = village(5), st = sim.state, w = watch(sim);
  try {
    for (const p of citizens(st)) sim.api.killPerson(p, 'starvation', {});
    runUntil(sim, w, 2);
    assertEnding(sim, w, 'lost_people');
    assert.match(w.endings[0].ending.epilogue.join(' '), /not a judgement on you/);
  } finally { w.done(); }
});

test('tips: each is offered at most once, and never again for the same god among a new people', () => {
  const sim = village(), st = sim.state, seen = new Map();
  sim.events.on('tip', (e) => seen.set(e.id, (seen.get(e.id) || 0) + 1));
  const c = st.civ.center;
  for (let s = 0; s < 3 * DAY; s += 0.25) {
    if (s % 20 === 0) sim.castPower(['rain', 'fire', 'heal', 'summon_centaur'][(s / 20) % 4], { x: c.x + 60, z: c.z });
    sim.step(0.25);
  }
  assert.ok(seen.size >= 8, `${seen.size} tips offered in three days`);
  for (const [id, n] of seen) assert.equal(n, 1, `tip ${id} was shown ${n} times`);
  const id = [...seen.keys()][0];
  assert.equal(sim.api.showTip(id), false, 'asking again is refused');
  // a guard monster that slips its leash, twice: the counsel comes once
  const turned = [];
  sim.events.on('tip', (e) => { if (e.id === 'creature_turned') turned.push(e); });
  assert.equal(sim.api.showTip('creature_turned'), true);
  assert.equal(sim.api.showTip('creature_turned'), false);
  assert.equal(turned.length, 1);
  // the god's next people
  const next = new Simulation(), again = [];
  next.events.on('tip', (e) => again.push(e.id));
  next.newGame({ seed: 8, godId: 'zeus', peopleId: 'pedioi', god: JSON.parse(JSON.stringify(st.god)) });
  for (let s = 0; s < DAY; s += 0.25) next.step(0.25);
  for (const t of again) assert.ok(!seen.has(t) && t !== 'creature_turned', `tip ${t} was repeated for the same god`);
});
