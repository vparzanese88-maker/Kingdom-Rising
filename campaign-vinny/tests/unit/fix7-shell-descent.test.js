// Fix 7 (shell) S4: pressing F over the city puts a walking form on open ground near the camera's focus — never in the
// great hearth's fire or inside a house — so its act (the horse's spring) lands on open ground too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../../src/core/events.js';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt } from '../../src/sim/world.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { descentSpot, footprintDistance, DESCENT_CLEAR, HEARTH_CLEAR } from '../../src/game/formControl.js';

function town(seed = 4242) {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed, godId: 'poseidon', peopleId: 'pedioi' });
  for (let i = 0; i < 40; i++) sim.step(0.5);   // the founders lay out the camp round the hearth
  sim.state.god.aspects.many_forms = 1;
  return sim;
}
const hearthOf = (st) => st.buildings.find((b) => b.type === 'campfire');

test('the descent spot at the city centre is open ground, clear of the hearth and every building', () => {
  const sim = town(), st = sim.state;
  const hearth = hearthOf(st);
  assert.ok(hearth, 'the town has its great hearth');
  for (const def of FORMS.filter((f) => f.loco !== 'fly' && f.loco !== 'swim')) {
    const at = descentSpot(st, hearth.x, hearth.z, def.id);
    assert.equal(at.moved, true, `${def.id}: the hearth itself is no place to land`);
    assert.ok(heightAt(st.world, at.x, at.z) > st.world.seaLevel + 0.5, `${def.id}: on dry land`);
    assert.ok(footprintDistance(hearth, at.x, at.z) >= HEARTH_CLEAR, `${def.id}: clear of the hearth fire (${footprintDistance(hearth, at.x, at.z).toFixed(1)} m)`);
    for (const b of st.buildings) if (b.status !== 'ruin' && b.type !== 'campfire') assert.ok(footprintDistance(b, at.x, at.z) >= DESCENT_CLEAR, `${def.id}: clear of the ${b.type}`);
    assert.ok(Math.hypot(at.x - hearth.x, at.z - hearth.z) < 110, `${def.id}: near where the god looked`);
  }
});

test('open ground is kept as it is; fliers and swimmers are left to the simulation; same input, same spot', () => {
  const sim = town(), st = sim.state, hearth = hearthOf(st);
  const first = descentSpot(st, hearth.x, hearth.z, 'horse');
  const again = descentSpot(st, first.x, first.z, 'horse');
  assert.equal(again.moved, false, 'an open spot is used as it is');
  assert.deepEqual(descentSpot(st, hearth.x, hearth.z, 'horse'), first, 'deterministic');
  assert.deepEqual(descentSpot(st, hearth.x, hearth.z, 'eagle'), { x: hearth.x, z: hearth.z, moved: false });
  assert.deepEqual(descentSpot(st, hearth.x, hearth.z, 'dolphin'), { x: hearth.x, z: hearth.z, moved: false });
  assert.deepEqual(descentSpot(st, NaN, 0, 'horse'), { x: NaN, z: 0, moved: false });
});

test('a horse descended over the hearth stands clear of it, and its spring wells up on open ground', () => {
  const sim = town(), st = sim.state, hearth = hearthOf(st);
  const at = descentSpot(st, hearth.x, hearth.z, 'horse');
  const res = sim.descend('horse', at.x, at.z);
  assert.equal(res.ok, true);
  const f = st.god.form;
  assert.ok(Math.hypot(f.x - hearth.x, f.z - hearth.z) > 12, `the horse stands away from the hearth (${Math.hypot(f.x - hearth.x, f.z - hearth.z).toFixed(1)} m)`);
  const before = new Set(st.hazards.map((h) => h.id));
  const act = sim.formAction();
  assert.equal(act.ok, true, 'the horse rears');
  const spring = st.hazards.find((h) => !before.has(h.id) && h.kind === 'spring');
  if (spring) {
    for (const b of st.buildings) if (b.status !== 'ruin') assert.ok(footprintDistance(b, spring.x, spring.z) > 0, `the spring is not on the ${b.type}`);
    assert.ok(footprintDistance(hearth, spring.x, spring.z) > 4, 'nor at the hearth');
  }
});
