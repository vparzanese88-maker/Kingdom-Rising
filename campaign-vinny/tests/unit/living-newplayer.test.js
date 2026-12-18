// New-player review fixes in the living world: every power the prayer tooltip names really answers that prayer, and
// the god's own powers come first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { PRAYER_POWERS } from '../../src/sim/living/prayers.js';
import { POWER_BY_ID } from '../../src/sim/data/powers.js';
import { nearestShore } from '../../src/sim/divine/hazards/sea.js';

test('every power named as an answer to a prayer answers it when cast near the petitioner', () => {
  const missed = [];
  for (const kind of Object.keys(PRAYER_POWERS)) {
    for (const pid of PRAYER_POWERS[kind]) {
      const def = POWER_BY_ID[pid];
      assert.ok(def, pid);
      const sim = new Simulation(new EventBus());
      sim.newGame({ seed: 7, godId: def.signature ? def.god : 'zeus', peopleId: pid === 'sea_bounty' ? 'thalassioi' : 'pedioi' });
      const st = sim.state;
      sim.debug.unlockAll();
      for (let i = 0; i < 40; i++) sim.step(0.25);
      const h = st.buildings.find((b) => b.civId === 0 && b.type === 'campfire');
      for (const p of st.people.slice(0, 4)) p.health = 40;
      const petitioner = st.people.find((p) => p.alive && p.civId === 0);
      const pr = { id: 900000, kind, x: h.x + 5, z: h.z, personId: petitioner.id, t0: st.time.t, expires: st.time.t + 999, answered: false, text: 'a test prayer' };
      st.prayers.push(pr);
      // the wrathful answers fall on the enemy at the edge of the fields, not on the petitioner
      let target = { x: h.x + (def.align === 'wrath' ? 110 : 0), z: h.z };
      if (pid === 'sea_bounty') { const s = nearestShore(st.world, h.x, h.z, true); target = s; pr.x = (h.x + s.x) / 2; pr.z = (h.z + s.z) / 2; }
      if (pid === 'banish') { const c = sim.api.spawnCreature('centaur', h.x + 30, h.z, { owner: 'wild', stance: 'ravage' }); target = { x: c.x, z: c.z, entity: { kind: 'creature', id: c.id } }; }
      let r = sim.castPower(pid, target, {});
      // a monument needs a free patch of ground: walk round the hearth until one is found
      for (let k = 0; !r.ok && pid === 'monument' && k < 16; k++) r = sim.castPower(pid, { x: h.x + Math.cos(k * 0.8) * (30 + k * 4), z: h.z + Math.sin(k * 0.8) * (30 + k * 4) }, {});
      sim.step(0.25);
      if (!r.ok || !pr.answered) missed.push(`${kind}:${pid}${r.ok ? '' : ' (' + r.reason + ')'}`);
    }
  }
  assert.deepEqual(missed, []);
});

test('prayerAnswers lists the powers the god knows first and leaves out other gods\' signatures', () => {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 7, godId: 'poseidon', peopleId: 'pedioi' });
  const heal = sim.api.prayerAnswers('heal');
  assert.equal(heal[0].powerId, 'heal'); assert.equal(heal[0].known, true);
  assert.ok(!heal.some((a) => a.powerId === 'sig_apollo' || a.powerId === 'sig_hera'), 'not Poseidon\'s to cast');
  const known = heal.filter((a) => a.known).length;
  assert.ok(heal.slice(0, known).every((a) => a.known), 'known first');
  assert.deepEqual(sim.api.prayerAnswers({ kind: 'rain' }).map((a) => a.powerId), ['rain', 'spring', 'storm']);
  assert.deepEqual(sim.api.prayerAnswers('nonsense'), []);
  assert.ok(sim.api.prayerAnswers('protect', 2).length === 2);
});
