// Story × the real simulation: the same campaign, this time with every system in src/sim/systems.js running
// (mortals, rivals, weather, powers, creatures). The other story tests run the story alone; these make sure it
// also holds in the living world: nothing warns, nothing fires twice, the finale and the endings work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BEATS } from '../../src/sim/story/beats/index.js';
import { makeSim, blankSim, advance, advanceDays, record } from './story-helpers.js';

/** Run fn while collecting every "[story] … failed" warning the story engine prints when a trigger or effect throws. */
function storyWarnings(fn) {
  const seen = [];
  const warn = console.warn, error = console.error;
  const tap = (orig) => (...a) => { if (String(a[0]).startsWith('[story]')) seen.push(a.join(' ')); else orig.apply(console, a); };
  console.warn = tap(warn); console.error = tap(error);
  try { fn(); } finally { console.warn = warn; console.error = error; }
  return seen;
}
const full = (seed) => makeSim({ full: true, seed });

test('the living world: days pass without a story warning, no beat is told twice, and an omen can be answered', () => {
  const sim = full(5);
  const ev = record(sim, ['story:beat', 'story:choice', 'tip']);
  const warnings = storyWarnings(() => {
    advanceDays(sim, 3);
    sim.debug.story.trigger('stone_winter');
    const pending = sim.api.storyPending();
    assert.equal(pending.length, 1);
    assert.match(pending[0].text, /Meliteia/);
    const food = sim.state.civ.res.food;
    assert.notEqual(sim.api.choose('stone_winter', 'feed'), false);
    assert.ok(sim.state.civ.res.food > food, 'the answer changed the real granaries');
    assert.equal(sim.state.story.done.stone_winter, 'feed');
    advanceDays(sim, 3);
  });
  assert.deepEqual(warnings, []);
  const ids = ev.filter((e) => e[0] === 'story:beat').map((e) => e[1].beat.id);
  assert.equal(new Set(ids).size, ids.length, 'no beat twice: ' + ids.join(' '));
  assert.ok(ids.includes('title_0') && ids.includes('stone_arrival'));
  const tips = ev.filter((e) => e[0] === 'tip').map((e) => e[1].id);
  assert.equal(new Set(tips).size, tips.length, 'no tip twice');
  assert.equal(ev.filter((e) => e[0] === 'story:choice').length, 1);
  for (const j of sim.state.story.journal) assert.ok(!/[{}]/.test(j.text + j.title), 'no unresolved token in: ' + j.text);
});

test('the living world: every beat and every answer runs against real mortals, rivals and creatures', () => {
  const most = Math.max(...BEATS.map((b) => (b.options ? b.options.length : 0)));
  for (let k = 0; k < most; k++) {
    const sim = full(30 + k);
    const warnings = storyWarnings(() => {
      advance(sim, 20);
      sim.state.civ.age = 5; // every chapter is open
      advance(sim, 3);
      for (const b of BEATS) {
        if (sim.state.story.ending) break;
        const view = sim.debug.story.trigger(b.id);
        if (!view || !view.options.length) continue;
        const opt = view.options[k % view.options.length];
        assert.notEqual(sim.api.choose(b.id, opt.id), false, b.id + '.' + opt.id);
        assert.equal(sim.state.story.done[b.id], opt.id);
        advance(sim, 1);
      }
      advanceDays(sim, 1);
    });
    assert.deepEqual(warnings, [], 'answer set ' + k);
    for (const j of sim.state.story.journal) assert.ok(!/[{}]|undefined|NaN/.test(j.text + j.title + (j.choice || '')), 'clean text: ' + j.title + ' / ' + j.text);
  }
});

test('the living world: the Titan is a real creature beneath the peak, and its fall ends the run by the god\'s path', () => {
  const sim = full(8);
  const ev = record(sim, ['story:titan', 'story:ending']);
  const warnings = storyWarnings(() => {
    advance(sim, 10);
    sim.debug.story.setPath('shepherd');
    assert.ok(sim.debug.story.wakeTitan());
    const T = sim.state.story.titan;
    assert.equal(T.state, 'awake');
    assert.equal(ev[0][0], 'story:titan');
    assert.equal(ev[0][1].phase, 'wake');
    const titan = sim.state.creatures.find((c) => c.id === T.id);
    if (titan) { // the creature system is present: the Titan walks the world as its own master
      assert.equal(titan.type, 'titan');
      assert.equal(titan.owner, 'titan');
      advance(sim, 5);
      assert.equal(sim.state.story.ending, null, 'the trial lasts while the Titan lives');
      titan.hp = 0; titan.alive = false; titan.deadT = sim.state.time.t;
    } else {
      assert.equal(T.abstract, true);
      advanceDays(sim, 4);
    }
    advance(sim, 12);
  });
  assert.deepEqual(warnings, []);
  assert.equal(sim.state.story.ending, 'apotheosis');
  const endings = ev.filter((e) => e[0] === 'story:ending');
  assert.equal(endings.length, 1);
  assert.equal(endings[0][1].endingId, 'apotheosis');
  assert.ok(endings[0][1].ending.epilogue.length >= 3);
  const mine = sim.state.god.chronicle.filter((r) => r.ending === 'apotheosis');
  assert.equal(mine.length, 1, 'one chronicle record for this people');
  assert.equal(sim.state.civ.alive, true);
});

test('the living world: a people ended by the god is Kataklysm, a people lost to the world is The Lost People', () => {
  for (const [byGod, expected] of [[true, 'kataklysm'], [false, 'lost_people']]) {
    const sim = full(12);
    const ev = record(sim, ['story:ending']);
    const warnings = storyWarnings(() => {
      advance(sim, 10);
      for (const p of sim.state.people) if (p.civId === 0) { p.alive = false; p.deadT = sim.state.time.t; }
      sim.state.civ.alive = false;
      sim.events.emit('civ:died', { cause: byGod ? 'meteor' : 'famine', byGod });
      advance(sim, 10);
    });
    assert.deepEqual(warnings, []);
    assert.equal(sim.state.story.ending, expected);
    assert.equal(ev.length, 1);
    assert.equal(sim.state.god.chronicle.filter((r) => r.ending === expected).length, 1);
    assert.equal(sim.api.storyEnding().survives, false);
    const xp = sim.state.god.xp;
    advanceDays(sim, 1);
    assert.equal(ev.length, 1, 'the run ends once');
    assert.ok(sim.state.god.xp >= xp, 'the god keeps everything');
  }
});

test('the living world: a save taken in the middle of an omen restores the whole story', () => {
  const a = full(21);
  advanceDays(a, 1);
  a.debug.story.trigger('stone_naming');
  a.api.choose('stone_naming', 'mercy');
  a.debug.story.trigger('stone_winter');
  advance(a, 5);
  const snap = JSON.parse(JSON.stringify(a.serialize()));
  const b = blankSim({ full: true });
  const ev = record(b, ['story:beat']);
  b.load(snap);
  for (const k of ['flags', 'done', 'queue', 'journal', 'scores', 'run', 'titan', 'chapter', 'path', 'ending']) assert.deepEqual(b.state.story[k], a.state.story[k], k);
  assert.deepEqual(b.api.storyPending().map((p) => [p.id, p.text]), a.api.storyPending().map((p) => [p.id, p.text]));
  const warnings = storyWarnings(() => advanceDays(b, 1));
  assert.deepEqual(warnings, []);
  for (const e of ev) assert.ok(!(e[1].beat.id in snap.rest.story.done), 'not told again: ' + e[1].beat.id);
  assert.notEqual(b.api.choose('stone_winter', 'silence'), false);
  assert.equal(b.state.story.flags.name, 'mercy');
});
