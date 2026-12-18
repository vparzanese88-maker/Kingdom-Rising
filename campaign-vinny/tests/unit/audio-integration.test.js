// Audio ↔ the rest of the game: every hazard kind the sim can make has a sound, the score hears the story's path,
// and the audio facade survives a browser-less environment (no AudioContext) without throwing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HAZARD_KINDS } from '../../src/sim/divine/hazards.js';
import { HAZARD_ONSET, createAudio } from '../../src/audio/audio.js';
import { metaFor, HAZARD_LOOPS } from '../../src/audio/sfxmap.js';
import { moodTargets, Director, PATH_UNDERTONE } from '../../src/audio/director.js';
import { EventBus } from '../../src/core/events.js';

test('every canonical hazard kind has an onset sound with a real recipe', () => {
  assert.ok(HAZARD_KINDS.length >= 25);
  for (const { kind } of HAZARD_KINDS) {
    const id = HAZARD_ONSET[kind];
    assert.ok(id, `hazard kind "${kind}" has no onset sound`);
    assert.ok(metaFor(id), `onset sound ${id} for "${kind}" is not a known sound id`);
  }
  for (const kind of Object.keys(HAZARD_LOOPS)) assert.ok(HAZARD_KINDS.some((k) => k.kind === kind), `loop for unknown hazard kind ${kind}`);
});

test('the story path colours the score: tyrant keeps wrath, shepherd keeps grace, deeds still rise above it', () => {
  const base = { dayPhase: 0.5, weatherKind: 'clear', civAlive: true };
  const calm = moodTargets({ ...base, path: null });
  assert.equal(calm.wrath, 0); assert.equal(calm.grace, 0);
  const tyrant = moodTargets({ ...base, path: 'tyrant' });
  assert.equal(tyrant.wrath, PATH_UNDERTONE); assert.equal(tyrant.grace, 0);
  const shepherd = moodTargets({ ...base, path: 'shepherd' });
  assert.equal(shepherd.grace, PATH_UNDERTONE); assert.equal(shepherd.wrath, 0);
  assert.equal(moodTargets({ ...base, path: 'tyrant', wrathHeat: 0.9 }).wrath, 0.9);

  const d = new Director();
  const state = { time: { dayPhase: 0.5 }, weather: { kind: 'clear' }, civ: { age: 2, alive: true }, god: { id: 'ares' }, story: { path: 'tyrant' }, people: [], creatures: [], hazards: [] };
  for (let i = 0; i < 200; i++) d.update(0.05, state, 'play');
  assert.ok(Math.abs(d.moods.wrath - PATH_UNDERTONE) < 0.02, `wrath mood settles on the undertone (${d.moods.wrath})`);
  d.reset();
  assert.equal(d.snap.path, null);
});

test('createAudio without any AudioContext: every method is a safe no-op and captions still flow', () => {
  const events = new EventBus();
  const captions = [];
  events.on('audio:caption', (e) => captions.push(e.text));
  const game = { events, params: {}, settings: { get: () => undefined }, mode: 'play', paused: false, sim: { state: null } };
  const audio = createAudio(game);
  assert.doesNotThrow(() => audio.resume());
  assert.equal(audio.play('power:lightning', { x: 0, z: 0 }), false);
  assert.equal(audio.play('no:such:sound'), false);
  assert.doesNotThrow(() => audio.update(0.016, 0.016));
  events.emit('power:cast', { powerId: 'world_end', x: 0, z: 0 });
  events.emit('hazard:added', { h: { kind: 'quake', x: 0, z: 0, source: 'world' } });
  events.emit('hazard:added', { h: { kind: 'never-heard-of-it', x: 0, z: 0, source: 'creature' } });
  events.emit('hazard:added', {});
  events.emit('story:ending', {});
  assert.doesNotThrow(() => audio.update(0.016, 0.016));
  assert.ok(captions.includes('[The world is unmade]'), 'a world-ending cast is captioned even with no audio device');
  assert.ok(captions.includes('[The earth groans]'), 'a quake started by the world is captioned');
  assert.equal(audio.debug.stats().built, false);
  assert.doesNotThrow(() => audio.dispose());
});
