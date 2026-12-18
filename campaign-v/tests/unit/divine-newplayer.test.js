// New-player review fixes in the divine module: Trident Strike's reach matches its words (the sea follows the wound,
// not a 200 m disc), a first stroke beside the village does not wipe it out, the footprint a UI reads before the
// click, and a gentle power that touched no one says so. Nothing here limits how often a power is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { POWER_BY_ID } from '../../src/sim/data/powers.js';

function start(godId, peopleId, seed) {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed, godId, peopleId });
  for (let i = 0; i < 40; i++) sim.step(0.25);
  const st = sim.state;
  return { sim, st, hearth: st.buildings.find((b) => b.civId === 0 && b.type === 'campfire') };
}
const alive = (st) => st.people.filter((p) => p.alive && p.civId === 0).length;

test('Trident Strike: rank-I reach is in line with its peers, and its words name the wound and the danger', () => {
  const d = POWER_BY_ID.sig_poseidon;
  assert.ok(d.radius <= 100 && d.radius >= 70, `radius ${d.radius}`);
  assert.ok(d.radius < POWER_BY_ID.quake.radius && d.radius < POWER_BY_ID.wave.radius, 'narrower than Earthshaker and the Great Wave');
  assert.match(d.desc, /nearest shore/);
  assert.match(d.desc, /[Dd]eadly/);
  assert.equal(d.danger, 'city');
  assert.equal(d.level, 1, 'still known from the first moment');
});

test('one Trident Strike on open land 60 m from the hearth does not end a young people; one on the hearth is still a cataclysm', () => {
  const cases = [['thalassioi', 7], ['thalassioi', 2966640362], ['pedioi', 2966640362], ['pedioi', 11]];
  for (const [people, seed] of cases) {
    const { sim, st, hearth } = start('poseidon', people, seed);
    const a0 = alive(st);
    let died = false; sim.events.on('civ:died', () => { died = true; });
    const r = sim.castPower('sig_poseidon', { x: hearth.x + 60, z: hearth.z }, {});
    assert.equal(r.ok, true);
    for (let i = 0; i < 480 * 2; i++) sim.step(0.25);
    assert.equal(died, false, `${people} ${seed}`);
    assert.ok(alive(st) >= a0 * 0.6, `${people} ${seed}: ${a0} → ${alive(st)}`);
  }
  // aimed at the hearth itself, it still breaks the camp: the god keeps the power, the player sees it coming
  const { sim, st, hearth } = start('poseidon', 'thalassioi', 2966640362);
  const a0 = alive(st);
  sim.castPower('sig_poseidon', { x: hearth.x, z: hearth.z }, {});
  for (let i = 0; i < 480; i++) sim.step(0.25);
  assert.ok(alive(st) <= a0 * 0.75, `a cataclysm on the hearth: ${a0} → ${alive(st)}`);
  assert.equal(hearth.status, 'ruin');
});

test('powerFootprint: ring, the Trident wound from the shore, and how many of the people stand in it', () => {
  const { sim, st, hearth } = start('poseidon', 'thalassioi', 42);
  const on = sim.api.powerFootprint('sig_poseidon', hearth.x, hearth.z);
  assert.equal(on.r, sim.api.powerRadius('sig_poseidon'));
  assert.equal(on.danger, 'city');
  assert.ok(on.path && Number.isFinite(on.path.ax) && on.path.bx === hearth.x && on.path.w > 20, 'the wound from the shore to the strike');
  assert.equal(on.total, alive(st));
  assert.ok(on.people >= on.total * 0.8 && on.lethal, 'aimed at the hearth: lethal');
  const far = sim.api.powerFootprint('sig_poseidon', hearth.x + 400, hearth.z);
  assert.ok(far.people < on.people && !far.lethal);
  // a gentle power is never lethal; a global one reaches everyone
  const heal = sim.api.powerFootprint('heal', hearth.x, hearth.z);
  assert.equal(heal.danger, null); assert.equal(heal.lethal, false); assert.equal(heal.path, null);
  const rain = sim.api.powerFootprint('rain', 0, 0);
  assert.equal(rain.global, true); assert.equal(rain.people, rain.total);
  // it only reads: asking changes nothing, and the cast after it is unchanged (no limit, no cost)
  const xp0 = JSON.stringify(st.god.xp);
  for (let i = 0; i < 50; i++) sim.api.powerFootprint('sig_poseidon', hearth.x + i, hearth.z);
  assert.equal(JSON.stringify(st.god.xp), xp0);
  assert.equal(sim.castPower('sig_poseidon', { x: hearth.x + 300, z: hearth.z }, {}).ok, true);
  assert.equal(sim.castPower('sig_poseidon', { x: hearth.x + 320, z: hearth.z }, {}).ok, true, 'and again at once');
  assert.equal(sim.api.powerFootprint('nonsense', 0, 0), null);
});

test('a gentle power that touched no one says so (the result and the power:cast event carry a note)', () => {
  const { sim, st, hearth } = start('zeus', 'pedioi', 7);
  for (const p of st.people) { p.health = 100; p.sick = 0; }
  const notes = [];
  sim.events.on('power:cast', (e) => notes.push(e.note));
  const r = sim.castPower('heal', { x: hearth.x, z: hearth.z }, {});
  assert.equal(r.ok, true);
  assert.equal(r.note, 'No one here needed healing');
  assert.equal(notes[0], 'No one here needed healing');
  const empty = sim.castPower('heal', { x: hearth.x + 700, z: hearth.z + 700 }, {});
  assert.match(String(empty.note), /no one here/i);
  // a healing that mends someone carries no note
  st.people.find((p) => p.alive && p.civId === 0 && Math.hypot(p.x - hearth.x, p.z - hearth.z) < 40).health = 30;
  const helped = sim.castPower('heal', { x: hearth.x, z: hearth.z }, {});
  assert.equal(helped.note, undefined);
  assert.equal(notes[notes.length - 1], null);
});
