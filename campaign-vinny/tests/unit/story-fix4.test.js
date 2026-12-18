// Story · fix wave 4: an epilogue never credits the god with a choice its silence made; an omen whose question went
// away is withdrawn; the held-in-stone omen reads and resolves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, DAY } from './story-helpers.js';
import { composeEpilogue } from '../../src/sim/story/endings.js';
import { StoryCtx } from '../../src/sim/story/context.js';
import { BeatEngine } from '../../src/sim/story/engine.js';
import { BEATS } from '../../src/sim/story/beats/index.js';

function iron(answer) {
  const sim = makeSim({ seed: 9, godId: 'hermes', peopleId: 'aithrioi' });
  const c = new StoryCtx(sim);
  sim.state.story.queue.push('iron_voice');
  sim.state.story.asked.iron_voice = c.t;
  if (answer === 'silence') {
    sim.state.story.asked.iron_voice = c.t - DAY * 9;
    new BeatEngine(c, BEATS).timeouts();
  } else assert.equal(sim.api.choose('iron_voice', 'doubt'), true);
  assert.equal(sim.state.story.done.iron_voice, 'doubt');
  c.flags.voiceName = 'Zeneia';
  return { sim, c, text: composeEpilogue(c, 'free_city').join(' ') };
}

test('the philosopher of the iron age: "whom you sent" only when the god sent her; a silence is told as a silence', () => {
  const chosen = iron('choose'), silent = iron('silence');
  assert.equal(chosen.sim.state.story.silenced, undefined);
  assert.equal(silent.sim.state.story.silenced.iron_voice, 1);
  assert.match(chosen.text, /school of Zeneia, whom you sent to the scholars/);
  assert.match(silent.text, /school of Zeneia, who was left to the scholars when no god claimed her voice/);
  assert.doesNotMatch(silent.text, /whom you sent/);
});

test('an omen whose question went away is withdrawn unanswered (story:withdrawn), and may be asked again', () => {
  const sim = makeSim({ seed: 11 });
  const c = new StoryCtx(sim);
  const beat = { id: 'test_stale', chapter: null, kind: 'omen', title: 'T', text: 'x', options: [{ id: 'a', label: 'A', result: 'r' }], stale: (cc) => !!cc.flags.gone };
  const eng = new BeatEngine(c, [beat]);
  const ev = []; sim.events.on('story:withdrawn', (e) => ev.push(e.beatId));
  eng.present(beat);
  assert.deepEqual(sim.state.story.queue, ['test_stale']);
  eng.timeouts();
  assert.deepEqual(sim.state.story.queue, ['test_stale'], 'still a question');
  c.flags.gone = true;
  eng.timeouts();
  assert.deepEqual(sim.state.story.queue, []);
  assert.deepEqual(ev, ['test_stale']);
  assert.equal(c.did('test_stale'), false, 'not answered: it can be put again');
  assert.equal(sim.state.story.asked.test_stale, undefined);
});

test('the held omen: told by what holds them, never asked of a people that walks, withdrawn when they walk again', () => {
  const beat = BEATS.find((b) => b.id === 'deed_held');
  assert.ok(beat && beat.urgent && beat.options.length === 3);
  assert.equal(beat.options.filter((o) => o.silent).length, 1);
  const sim = makeSim({ seed: 11 });
  const c = new StoryCtx(sim);
  assert.equal(beat.when(c), false);
  sim.state.living = { deaths: { held: true, heldStone: true } };
  assert.equal(beat.when(c), true);
  assert.equal(beat.stale(c), false);
  assert.match(beat.text(c), /who can move/);
  sim.state.living.deaths.heldStone = false;
  assert.match(beat.text(c), /in the shape they were born to/);
  sim.state.living.deaths.held = false;
  assert.equal(beat.stale(c), true);
});
