// THE CAMPAIGN on the REAL simulation, part 1: the three paths to the Titan and the god who slays it.
// A shepherd god and a tyrant god each play the last age of a grown capital through its omens, wake the Titan,
// answer it in their own way and bring it down with their own bolts; the tale ends by the path they walked.
// Then the god walks on into a new civilization with everything they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { capital, watch, play, assertEnding, citizens } from './story-real-kit.js';

test('the shepherd: answered prayers and gentle omens, the Titan slain by the god, and the people endure: Apotheosis', () => {
  const sim = capital(), st = sim.state, w = watch(sim);
  try {
    play(sim, w, { temper: 'shepherd', days: 4 });
    assert.equal(st.story.path, 'shepherd', `the chronicler names the path (lean ${JSON.stringify(st.story.lean)})`);
    assert.ok(w.choices.length >= 3 && w.choices.every((c) => !c.silent), 'omens were answered by the god');
    assert.equal(w.endings.length, 0);
    assert.ok(sim.debug.story.trigger('titan_wakes'));
    play(sim, w, { temper: 'shepherd', days: 12, titan: 'defend', slay: true });
    assert.equal(st.story.titan.state, 'fallen'); assert.equal(st.story.titan.slain, true); assert.equal(st.story.titan.byGod, true);
    assertEnding(sim, w, 'apotheosis');
    assert.ok(citizens(st).length > 300, 'the people endure');

    // ── a god goes on: the whole profile carries into a new civilization
    const before = JSON.parse(JSON.stringify(st.god));
    const next = new Simulation();
    next.newGame({ seed: 99, godId: before.id, peopleId: 'pedioi', god: JSON.parse(JSON.stringify(st.god)) });
    const g = next.state.god;
    assert.equal(g.level, before.level); assert.deepEqual(g.xp, before.xp);
    assert.deepEqual(g.powers, before.powers, 'mastery and known powers'); assert.deepEqual(g.aspects, before.aspects);
    assert.deepEqual(g.unlocked, before.unlocked); assert.deepEqual(g.forms, before.forms);
    assert.equal(g.skillPoints, before.skillPoints);
    assert.equal(g.chronicle.length, before.chronicle.length); assert.equal(g.chronicle[0].ending, 'apotheosis');
    assert.equal(g.form, null, 'no borrowed body comes along');
    assert.equal(next.state.story.ending, null, 'and the new people have their own tale to tell');
    assert.equal(next.state.civ.alive, true); assert.ok(citizens(next.state).length > 0);
    for (let i = 0; i < 40; i++) next.step(0.25);
    assert.equal(next.castPower('judgement', { x: next.state.civ.center.x + 300, z: next.state.civ.center.z }).ok, true, 'a level-30 power is still the god\'s at the first hearth');
  } finally { w.done(); }
});

test('the tyrant: bolts and terror and cruel omens, the Titan broken by the god, and the people endure in dread: The Dread Throne', () => {
  const sim = capital(), st = sim.state, w = watch(sim);
  try {
    play(sim, w, { temper: 'tyrant', days: 4 });
    assert.equal(st.story.path, 'tyrant', `the chronicler names the path (lean ${JSON.stringify(st.story.lean)})`);
    assert.ok(sim.debug.story.trigger('titan_wakes'));
    play(sim, w, { temper: 'tyrant', days: 12, titan: 'bind', slay: true });
    assert.equal(st.story.titan.state, 'fallen'); assert.equal(st.story.titan.slain, true);
    assertEnding(sim, w, 'dread_throne');
    assert.ok(citizens(st).length > 100, 'the people endure');
  } finally { w.done(); }
});
