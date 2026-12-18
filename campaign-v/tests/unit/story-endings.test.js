// Story ending tests: the Titan finale, every ending reachable, the god's chronicle of civilizations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ENDING_IDS, ENDINGS, endingWeight } from '../../src/sim/story/endings.js';
import { makeSim, blankSim, populate, mockBeasts, advance, advanceDays, record } from './story-helpers.js';

function toFinale(sim) {
  sim.state.civ.age = 5;
  advance(sim, 3);
  assert.equal(sim.state.story.chapter, 5);
}

test('every ending can be reached through sim.debug.story.endRun, exactly once', () => {
  assert.deepEqual(blankSim().debug.story.endings.sort(), ENDING_IDS.slice().sort());
  for (const id of ENDING_IDS) {
    const sim = populate(makeSim());
    const ev = record(sim, ['story:ending']);
    sim.debug.story.trigger('stone_naming'); // a pending omen is void once the run ends
    assert.equal(sim.debug.story.endRun('no_such_ending'), false);
    assert.equal(sim.debug.story.endRun(id), true);
    assert.equal(sim.debug.story.endRun(id), false, 'a run ends once');
    assert.equal(sim.debug.story.endRun(ENDING_IDS[0]), false);
    const st = sim.state;
    assert.equal(st.story.ending, id);
    assert.equal(st.story.queue.length, 0);
    assert.equal(ev.length, 1);
    assert.equal(ev[0][1].endingId, id);
    const view = ev[0][1].ending;
    assert.deepEqual(sim.api.storyEnding().epilogue, view.epilogue);
    assert.ok(view.title && view.subtitle && view.kicker && view.epilogue.length >= 3 && view.stats.length >= 8);
    assert.equal(typeof view.canWatch, 'boolean'); assert.equal(typeof view.survives, 'boolean');
    assert.equal(st.god.chronicle.length, 1, 'one chronicle record');
    const rec = st.god.chronicle[0];
    assert.equal(rec.ending, id); assert.equal(rec.name, 'Chrysopedion'); assert.equal(rec.people, 'Pedioi');
    assert.ok(rec.fate && rec.years >= 1 && Number.isInteger(rec.age));
    assert.equal(st.story.journal.at(-1).kind, 'ending');
    assert.ok(st.god.xp.grace + st.god.xp.wrath + st.god.xp.wonder >= ENDINGS[id].xp[1] * 0.05, 'every ending rewards the god: all are wins (a young hamlet gives a twentieth of the full reward)');
    assert.equal(sim.api.choose('stone_naming', 'mercy'), false, 'no answers after the end');
    advanceDays(sim, 3);
    assert.equal(st.god.chronicle.length, 1, 'still one record after more time');
    assert.equal(ev.length, 1);
    JSON.stringify(sim.serialize().rest.story);
  }
});

test('civ:died by the god\'s hand is Kataklysm; by misfortune it is the Lost People', () => {
  for (const [byGod, expected] of [[true, 'kataklysm'], [false, 'lost_people']]) {
    const sim = populate(makeSim());
    const ev = record(sim, ['story:ending', 'story:beat']);
    advance(sim, 20);
    sim.state.civ.alive = false;
    sim.events.emit('civ:died', { cause: byGod ? 'wrath' : 'famine', byGod });
    advance(sim, 10);
    assert.equal(sim.state.story.ending, expected);
    assert.equal(ev.filter((e) => e[0] === 'story:ending').length, 1);
    assert.equal(sim.state.god.chronicle.length, 1);
    const n = ev.length;
    advanceDays(sim, 10);
    assert.equal(ev.length, n, 'a dead civilization stops the story');
    const text = sim.api.storyEnding().epilogue.join(' ');
    if (byGod) assert.match(text, /yours to finish/); else assert.match(text, /not a judgement on you/);
  }
});

test('a civilization that dies without the event still ends the run; the world-ending flag means Kataklysm', () => {
  const quiet = populate(makeSim());
  advance(quiet, 5);
  quiet.state.civ.alive = false;
  advance(quiet, 10);
  assert.equal(quiet.state.story.ending, 'lost_people');

  const ended = populate(makeSim());
  advance(ended, 5);
  ended.state.story.flags.worldEnded = true; // set by the divine module when the god unmakes the world
  advance(ended, 20);
  assert.equal(ended.state.story.ending, null, 'the spectacle is allowed to play out');
  ended.state.civ.alive = false;
  ended.events.emit('civ:died', { cause: 'worldend', byGod: false });
  advance(ended, 10);
  assert.equal(ended.state.story.ending, 'kataklysm');
  assert.equal(ended.api.storyEnding().canWatch, false);

  const slow = populate(makeSim());
  slow.state.story.flags.worldEnded = true;
  advanceDays(slow, 2);
  assert.equal(slow.state.story.ending, 'kataklysm', 'even if no one reports the death');
});

test('completing the Aetherion wakes the Titan near the sacred mountain, with foreshadowing first', () => {
  const sim = populate(makeSim());
  const calls = mockBeasts(sim);
  const ev = record(sim, ['story:beat', 'story:titan', 'creature:spawned']);
  toFinale(sim);
  let guard = 0;
  while (sim.state.story.titan.state === 'asleep' && guard++ < 40) {
    advanceDays(sim, 0.5);
    for (const p of sim.api.storyPending()) if (p.id !== 'titan_wakes') sim.api.choose(p.id, p.options[p.options.length - 1].id);
  }
  assert.equal(sim.state.story.titan.state, 'awake');
  assert.equal(calls.length, 1);
  const call = calls[0], peak = sim.state.world.peak;
  assert.equal(call.type, 'titan'); assert.equal(call.o.owner, 'titan'); assert.equal(call.o.stance, 'ravage');
  assert.ok(Math.hypot(call.x - peak.x, call.z - peak.z) <= 400, 'near world.peak');
  assert.equal(sim.state.story.titan.id, sim.state.creatures.find((c) => c.type === 'titan').id);
  const ids = ev.filter((e) => e[0] === 'story:beat').map((e) => e[1].beat.id);
  assert.ok(ids.indexOf('aether_citadel') >= 0 && ids.indexOf('aether_citadel') < ids.indexOf('titan_wakes'), 'the Aetherion omen comes first');
  assert.ok(ids.indexOf('aether_stirring') >= 0 && ids.indexOf('aether_stirring') < ids.indexOf('titan_wakes'), 'the mountain gives warning before it opens');
  assert.ok(ev.some((e) => e[0] === 'story:titan' && e[1].phase === 'wake'));
  const omen = sim.api.storyPending().find((p) => p.id === 'titan_wakes');
  assert.ok(omen.options.some((o) => o.id === 'defend') && omen.options.some((o) => o.id === 'join') && omen.options.some((o) => o.id === 'aside'));
});

test('when the Titan falls and the city stands, the ending follows the god\'s path', () => {
  for (const [path, expected] of [['shepherd', 'apotheosis'], ['tyrant', 'dread_throne'], ['absent', 'free_city']]) {
    const sim = populate(makeSim());
    mockBeasts(sim);
    const ev = record(sim, ['story:ending', 'story:titan']);
    toFinale(sim);
    sim.debug.story.setPath(path);
    sim.debug.story.wakeTitan();
    advance(sim, 5);
    assert.equal(sim.state.story.ending, null);
    const titan = sim.state.creatures.find((c) => c.type === 'titan');
    titan.alive = false; titan.hp = 0;
    sim.events.emit('creature:died', { c: titan });
    advance(sim, 12);
    assert.equal(sim.state.story.ending, expected);
    assert.ok(ev.some((e) => e[0] === 'story:titan' && e[1].phase === 'fall'));
    const view = sim.api.storyEnding();
    assert.equal(view.survives, true); assert.equal(view.canWatch, true); assert.equal(view.path, path);
    assert.equal(sim.state.god.chronicle.at(-1).ending, expected);
  }
});

test('siding with the Titan leads to the Titanomachy endings', () => {
  // mercy at the parley: the two thrones
  const a = populate(makeSim());
  mockBeasts(a);
  toFinale(a);
  a.debug.story.trigger('titan_wakes');
  const titan = a.state.creatures.find((c) => c.type === 'titan');
  titan.hp = 100;
  a.api.choose('titan_wakes', 'join');
  assert.equal(a.state.story.flags.sided, true);
  assert.equal(titan.hp, titan.maxHp, 'the Titan is restored');
  advanceDays(a, 3);
  const parley = a.api.storyPending().find((p) => p.id === 'titan_parley');
  assert.ok(parley, 'the city kneels');
  assert.ok(!a.api.storyPending().some((p) => p.id === 'titan_last_night'));
  a.api.choose('titan_parley', 'mercy');
  assert.equal(titan.owner, 'god'); assert.equal(titan.stance, 'guard');
  advance(a, 10);
  assert.equal(a.state.story.ending, 'titan_pact');

  // the city falls while the god stands with the Titan: the elder dawn
  const b = populate(makeSim());
  mockBeasts(b);
  toFinale(b);
  b.debug.story.trigger('titan_wakes');
  b.api.choose('titan_wakes', 'join');
  advance(b, 30);
  b.state.civ.alive = false;
  b.events.emit('civ:died', { cause: 'titan', byGod: false });
  advance(b, 10);
  assert.equal(b.state.story.ending, 'titanomachy');

  // no mercy, and no neighbour to finish the city: the story still concludes
  const c = populate(makeSim());
  toFinale(c);
  c.debug.story.trigger('titan_wakes');
  assert.equal(c.state.story.titan.abstract, true, 'no beasts module: the trial is resolved off-stage');
  c.api.choose('titan_wakes', 'join');
  advanceDays(c, 3);
  c.api.choose('titan_parley', 'none');
  advanceDays(c, 11);
  assert.equal(c.state.story.ending, 'titanomachy');

  // betrayal: back on the city's side, the Titan can fall
  const d = populate(makeSim());
  mockBeasts(d);
  toFinale(d);
  d.debug.story.trigger('titan_wakes');
  d.api.choose('titan_wakes', 'join');
  advanceDays(d, 3);
  d.api.choose('titan_parley', 'betray');
  assert.equal(d.state.story.flags.sided, false);
  const t = d.state.creatures.find((x) => x.type === 'titan');
  assert.ok(t.hp < t.maxHp, 'the betrayal wounds it');
  t.alive = false;
  advance(d, 12);
  assert.ok(['apotheosis', 'dread_throne', 'free_city'].includes(d.state.story.ending));
});

test('if the Titan destroys the city unaided, the people are lost (and the god is consoled)', () => {
  const sim = populate(makeSim());
  mockBeasts(sim);
  toFinale(sim);
  sim.debug.story.trigger('titan_wakes');
  sim.api.choose('titan_wakes', 'aside');
  advance(sim, 20);
  sim.state.civ.alive = false;
  sim.events.emit('civ:died', { cause: 'titan', byGod: false });
  advance(sim, 10);
  assert.equal(sim.state.story.ending, 'lost_people');
  assert.match(sim.api.storyEnding().epilogue[0], /stood against the Titan/);
});

test('without the beasts module the finale cannot deadlock', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:ending']);
  toFinale(sim);
  advanceDays(sim, 40);
  assert.equal(ev.length, 1);
  assert.ok(['apotheosis', 'dread_throne', 'free_city'].includes(ev[0][1].endingId));
});

test('a Titan that can neither win nor be beaten eventually turns back', () => {
  const sim = populate(makeSim());
  mockBeasts(sim);
  toFinale(sim);
  sim.debug.story.wakeTitan();
  advanceDays(sim, 25);
  assert.ok(sim.state.story.ending, 'ended: ' + sim.state.story.ending);
  assert.equal(sim.state.story.titan.weary, true);
});

test('the god\'s chronicle accumulates across civilizations and uses civSummary when the living world provides it', () => {
  const first = populate(makeSim({ seed: 31 }));
  first.api.civSummary = () => ({ name: 'Astraia', people: 'Aithrioi', age: 3, years: 41, peakPop: 312, fate: 'whatever' });
  first.debug.story.endRun('lost_people');
  const god = first.state.god;
  assert.deepEqual([god.chronicle[0].name, god.chronicle[0].people, god.chronicle[0].age, god.chronicle[0].years, god.chronicle[0].peakPop, god.chronicle[0].ending],
    ['Astraia', 'Aithrioi', 3, 41, 312, 'lost_people']);
  // the same god goes on to a new people (what game.nextCivilization does)
  const second = makeSim({ seed: 32, god, peopleId: 'thalassioi' });
  assert.equal(second.state.story.ending, null);
  assert.equal(second.state.god.chronicle.length, 1);
  second.debug.story.endRun('apotheosis');
  assert.equal(second.state.god.chronicle.length, 2);
  assert.deepEqual(second.state.god.chronicle.map((r) => r.ending), ['lost_people', 'apotheosis']);
  assert.equal(second.state.god.chronicle[1].people, 'Thalassioi');
  assert.equal(second.api.storyEnding().chronicle.length, 2);
  // a record already written for this run by another module is completed, not duplicated
  const third = makeSim({ seed: 33, god });
  third.state.god.chronicle.push({ name: 'X', people: 'Pedioi', fate: 'died', age: 0, years: 2, seed: 33 });
  third.debug.story.endRun('kataklysm');
  assert.equal(third.state.god.chronicle.length, 3);
  assert.equal(third.state.god.chronicle[2].ending, 'kataklysm');
});

test('an ended run survives save and load without ending twice', () => {
  const a = populate(makeSim());
  a.debug.story.endRun('free_city');
  const snap = JSON.parse(JSON.stringify(a.serialize()));
  const b = blankSim();
  const ev = record(b, ['story:ending', 'story:beat']);
  b.load(snap);
  advanceDays(b, 2);
  assert.equal(b.state.story.ending, 'free_city');
  assert.equal(ev.length, 0);
  assert.equal(b.state.god.chronicle.length, 1);
  assert.deepEqual(b.api.storyEnding().epilogue, a.api.storyEnding().epilogue);
});

test('an ending rewards by the weight of the life it closes: a hamlet ended in its first hour a twentieth, a people of the ages all of it', () => {
  const ctx = (days, age) => ({ runDays: () => days, age });
  assert.equal(endingWeight(ctx(0, 0)), 0.05);
  assert.ok(endingWeight(ctx(0.7, 0)) < 0.1, 'wiping out the first shelters within the hour is not the fastest road to power');
  assert.ok(endingWeight(ctx(1.5, 0)) < 0.15, 'nor is wiping out a day-old tribe');
  assert.ok(endingWeight(ctx(10, 1)) > endingWeight(ctx(2, 1)) && endingWeight(ctx(2, 2)) > endingWeight(ctx(2, 1)), 'more days, more ages, more weight');
  assert.equal(endingWeight(ctx(4, 5)), 1, 'a capital of the last age');
  assert.equal(endingWeight(ctx(60, 0)), 1, 'two months of any people');
  for (const [d, a] of [[NaN, 0], [0, 9], [1e9, 1e9]]) { const w = endingWeight(ctx(d, a)); assert.ok(w >= 0.05 && w <= 1 , `${d},${a} → ${w}`); }
});
