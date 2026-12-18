// Story engine tests: presenting, choosing, the long silence, paths, tips, determinism and save/load.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BEATS } from '../../src/sim/story/beats/index.js';
import { OMEN_TIMEOUT_DAYS } from '../../src/sim/story/engine.js';
import { TIPS } from '../../src/sim/story/tips.js';
import { makeSim, blankSim, populate, addPerson, addRival, advance, advanceDays, record, DAY } from './story-helpers.js';

test('the system registers its API and debug helpers', () => {
  const sim = makeSim();
  for (const k of ['choose', 'storyBeat', 'storyPending', 'storyPath', 'storyChapter', 'storyEnding', 'showTip']) assert.equal(typeof sim.api[k], 'function', k);
  for (const k of ['trigger', 'setPath', 'endRun', 'wakeTitan', 'ids', 'tip']) assert.equal(typeof sim.debug.story[k], 'function', k);
  assert.equal(sim.debug.story.ids().length, BEATS.length);
  const s = sim.state.story;
  assert.deepEqual([s.path, s.ending, s.chapter, s.queue.length, s.journal.length], [null, null, 0, 0, 0]);
  assert.equal(sim.api.storyEnding(), null);
  assert.equal(sim.api.storyChapter().numeral, 'I');
});

test('the run opens with the chapter title card and the chronicler, and nothing is emitted inside newGame', () => {
  const sim = blankSim();
  const ev = record(sim, ['story:beat', 'tip']);
  sim.newGame({ seed: 3, godId: 'athena', peopleId: 'aithrioi' });
  assert.equal(ev.length, 0);
  advance(sim, 30);
  const beats = ev.filter((e) => e[0] === 'story:beat').map((e) => e[1].beat);
  assert.equal(beats[0].id, 'title_0');
  assert.equal(beats[0].kind, 'title');
  assert.ok(beats[0].blurb && beats[0].travel && beats[0].numeral === 'I');
  assert.equal(beats[1].id, 'stone_arrival');
  assert.match(beats[1].text, /Athena/);
  assert.ok(ev.some((e) => e[0] === 'tip' && e[1].id === 'welcome' && e[1].text.length > 20));
  assert.equal(sim.state.story.journal.length, 2);
  assert.deepEqual(Object.keys(sim.state.story.journal[1]).sort(), ['beatId', 'chapter', 'day', 'kind', 'text', 'title', 'year']);
});

test('an omen waits in the queue until answered; the answer sets flags, leans a path and changes the world', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:beat', 'story:choice', 'god:xp']);
  const v = sim.debug.story.trigger('stone_winter');
  assert.equal(v.kind, 'omen');
  assert.deepEqual(v.options.map((o) => o.id), ['feed', 'harden', 'silence']);
  assert.ok(v.options.every((o) => o.label && o.hint));
  assert.deepEqual(sim.state.story.queue, ['stone_winter']);
  assert.equal(sim.api.storyPending()[0].id, 'stone_winter');
  assert.equal(sim.debug.story.trigger('stone_winter'), null, 'cannot be presented twice');
  assert.equal(sim.api.choose('stone_winter', 'no_such_option'), false);
  assert.equal(sim.api.choose('nope', 'feed'), false);
  const food = sim.state.civ.res.food, faith = sim.state.civ.stats.faith;
  sim.choose('stone_winter', 'feed'); // the public verb on the Simulation
  assert.equal(sim.state.story.done.stone_winter, 'feed');
  assert.deepEqual(sim.state.story.queue, []);
  assert.equal(sim.state.civ.res.food, food + 120);
  assert.ok(sim.state.civ.stats.faith > faith);
  assert.equal(sim.state.story.scores.shepherd, 10);
  assert.ok(sim.state.god.xp.grace >= 30, 'xp awarded');
  assert.equal(sim.api.choose('stone_winter', 'harden'), false, 'cannot be answered twice');
  const choice = ev.find((e) => e[0] === 'story:choice')[1];
  assert.equal(choice.optionId, 'feed'); assert.equal(choice.silent, false); assert.ok(choice.result.length > 30);
  const kinds = sim.state.story.journal.map((j) => j.kind);
  assert.deepEqual(kinds.slice(-2), ['omen', 'choice']);
  assert.equal(sim.state.story.journal.at(-1).choice, 'Fill the pits in the night');
});

test('different answers lead to different flags, paths and consequences', () => {
  const run = (optionA, optionB) => {
    const sim = populate(makeSim());
    sim.debug.story.trigger('stone_naming'); sim.api.choose('stone_naming', optionA);
    sim.debug.story.trigger('bronze_shrine'); sim.api.choose('bronze_shrine', optionB);
    advance(sim, 3);
    return sim.state;
  };
  const a = run('mercy', 'firstfruits'), b = run('thunder', 'blood'), c = run('none', 'nothing');
  assert.deepEqual([a.story.flags.name, a.story.flags.rite], ['mercy', 'firstfruits']);
  assert.deepEqual([b.story.flags.name, b.story.flags.rite], ['thunder', 'blood']);
  assert.equal(a.story.path, 'shepherd'); assert.equal(b.story.path, 'tyrant'); assert.equal(c.story.path, 'absent');
  assert.ok(a.civ.stats.faith > b.civ.stats.faith && b.civ.stats.fear > a.civ.stats.fear && c.civ.stats.hubris > a.civ.stats.hubris);
  assert.ok(a.civ.mods.story_rite.farm > 1 && b.civ.mods.story_rite.defense > 1);
  assert.ok(a.civ.mods.story_rite.until > a.time.t, 'timed modifiers carry an expiry');
});

test('a long silence answers for the god and feeds the Absent path', () => {
  const sim = makeSim();
  const ev = record(sim, ['story:choice']);
  sim.debug.story.trigger('stone_naming');
  const before = sim.state.story.scores.absent;
  advanceDays(sim, OMEN_TIMEOUT_DAYS - 0.5);
  assert.equal(sim.state.story.done.stone_naming, undefined, 'still waiting before the year is out');
  advanceDays(sim, 1);
  assert.equal(sim.state.story.done.stone_naming, 'none');
  assert.equal(sim.state.story.run.silences >= 1, true);
  assert.ok(sim.state.story.scores.absent >= before + 12 + 5);
  const c = ev.find((e) => e[1].beatId === 'stone_naming')[1];
  assert.equal(c.silent, true); assert.match(c.result, /no sign/);
  assert.equal(sim.state.story.journal.find((j) => j.beatId === 'stone_naming' && j.kind === 'silence').kind, 'silence');
});

test('no beat fires twice and the queue never deadlocks, whatever the god answers', () => {
  for (const seed of [1, 2, 3]) {
    const sim = populate(makeSim({ seed }));
    const counts = {};
    sim.events.on('story:beat', ({ beat }) => { counts[beat.id] = (counts[beat.id] || 0) + 1; });
    let ended = null;
    sim.events.on('story:ending', (e) => { ended = e.endingId; });
    const st = sim.state;
    for (let day = 0; day < 150 && !ended; day++) {
      advanceDays(sim, 1);
      // answer whatever is pending with a seed-dependent option (sometimes leave it for a while)
      const pending = sim.api.storyPending();
      if (pending.length && (day + seed) % 3 !== 0) { const p = pending[0]; sim.api.choose(p.id, p.options[(day + seed) % p.options.length].id); }
      if (day % 14 === 13 && st.civ.age < 5) st.civ.age++;            // the people climb the ages
      if (day === 20) sim.events.emit('prayer:new', { prayer: { id: 1 } });
      if (day === 30) sim.events.emit('power:cast', { powerId: 'lightning', x: 0, y: 0, z: 0, radius: 12, rank: 1, opts: {} });
    }
    for (const id in counts) assert.equal(counts[id], 1, `${id} fired once (seed ${seed})`);
    const n = Object.keys(counts).length;
    assert.ok(n >= 30, `a full campaign presents many beats (seed ${seed}: ${n})`);
    for (let ch = 0; ch < 6; ch++) assert.equal(counts['title_' + ch], 1, 'title card of chapter ' + ch);
    assert.ok(counts.titan_wakes === 1, 'the finale is reached');
    assert.ok(ended, `the run reaches an ending without neighbours (seed ${seed})`);
    assert.equal(st.story.queue.length, 0);
    const before = JSON.stringify(st.story.journal);
    advanceDays(sim, 12);
    assert.equal(JSON.stringify(st.story.journal), before, 'an ended run presents nothing more');
  }
});

test('chapters follow the ages and late arcs still open if an age is skipped', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:beat']);
  advance(sim, 10);
  sim.state.civ.age = 2;
  advance(sim, 3);
  assert.equal(sim.state.story.chapter, 2);
  assert.equal(sim.api.storyChapter().title, 'Walls and Oaths');
  const ids = ev.map((e) => e[1].beat.id);
  assert.ok(ids.includes('title_2') && !ids.includes('title_1'));
  advanceDays(sim, 3);
  const later = ev.map((e) => e[1].beat.id);
  assert.ok(!later.includes('bronze_plough'), 'ordinary beats of a skipped chapter are dropped');
  assert.ok(later.some((id) => ['bronze_shrine', 'bronze_envoys', 'bronze_child', 'iron_voice'].includes(id)), 'arc-opening omens are still asked');
});

test('reactive beats answer to what the god does', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:beat']);
  const ids = () => ev.map((e) => e[1].beat.id);
  advance(sim, 30);
  sim.events.emit('power:cast', { powerId: 'lightning', x: 0, y: 0, z: 200, radius: 12, rank: 1, opts: {} });
  sim.events.emit('person:died', { p: sim.state.people[2], cause: 'lightning', byGod: true });
  sim.events.emit('prayer:new', { prayer: { id: 9 } });
  sim.events.emit('prayer:answered', { prayer: { id: 9 } });
  sim.events.emit('creature:spawned', { c: { id: 999, type: 'pegasus', owner: 'god' } });
  for (let i = 0; i < 3; i++) sim.events.emit('power:cast', { powerId: 'raise', x: 0, y: 0, z: 200, radius: 40, rank: 1, opts: { phase: 'start' } });
  advanceDays(sim, 4);
  for (const id of ['deed_first_bolt', 'deed_first_kill', 'deed_first_answer', 'deed_creature', 'deed_shaped', 'stone_first_prayer']) assert.ok(ids().includes(id), id);
  const run = sim.state.story.run;
  assert.deepEqual([run.casts, run.cast.lightning, run.cast.raise, run.slain, run.answered, run.summoned], [4, 1, 3, 1, 1, 1]);
  assert.match(ev.find((e) => e[1].beat.id === 'deed_creature')[1].beat.text, /Pegasus/);
});

test('descending as an animal among the people is noticed (a reactive omen)', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:beat']);
  sim.state.god.form = { kind: 'animal', type: 'eagle', creatureId: null, x: 0, y: 5, z: 200, heading: 0, pitch: 0, vx: 0, vy: 0, vz: 0, anim: 'idle', grounded: true, actT: 0 };
  sim.events.emit('form:changed', { form: sim.state.god.form });
  advance(sim, 30);
  const b = ev.map((e) => e[1].beat).find((x) => x.id === 'deed_recognised');
  assert.ok(b, 'recognised'); assert.match(b.text, /eagle/);
  const forms = Object.keys(sim.state.god.forms).length;
  const unlocks = record(sim, ['god:unlock']);
  sim.api.choose('deed_recognised', 'reveal');
  assert.ok(Object.keys(sim.state.god.forms).length >= forms + 1, 'boon: a new animal form');
  assert.ok(unlocks.some((e) => e[1].formId), 'announced with god:unlock {formId}');
});

test('the rival arc reads and changes state.rivals', () => {
  const sim = populate(makeSim());
  const r = sim.state.rivals[0];
  sim.debug.story.trigger('bronze_envoys');
  assert.match(sim.api.storyPending()[0].text, /Kyanopolis/);
  sim.api.choose('bronze_envoys', 'war');
  assert.equal(r.relation, 'war'); assert.ok(r.attitude < 0); assert.equal(sim.state.story.flags.rival, 'war');
  const v = sim.debug.story.trigger('iron_rival');
  assert.ok(v.options.some((o) => o.id === 'annihilate'), 'a war makes annihilation possible');
  assert.match(v.text, /war you whispered/);
  sim.api.choose('iron_rival', 'annihilate');
  assert.equal(r.alive, false); assert.equal(r.relation, 'destroyed'); assert.equal(r.pop, 0);
  // and with a friendly history, annihilation is not even offered to a god who is no tyrant
  const sim2 = populate(makeSim());
  sim2.debug.story.trigger('bronze_envoys'); sim2.api.choose('bronze_envoys', 'trade');
  assert.ok(sim2.state.rivals[0].attitude > 0);
  const v2 = sim2.debug.story.trigger('iron_rival');
  assert.ok(!v2.options.some((o) => o.id === 'annihilate'));
  sim2.api.choose('iron_rival', 'alliance');
  assert.equal(sim2.state.rivals[0].relation, 'ally');
});

test('the hero arc marks a mortal (person.hero) and can end them', () => {
  const sim = populate(makeSim());
  sim.debug.story.trigger('bronze_child');
  const f = sim.state.story.flags;
  const child = sim.state.people.find((p) => p.id === f.heroId);
  assert.ok(child && child.age === 6, 'the youngest mortal is the marked child');
  assert.equal(f.heroName, child.name);
  sim.api.choose('bronze_child', 'bless');
  assert.equal(child.hero, true);
  sim.debug.story.trigger('iron_hero');
  sim.api.choose('iron_hero', 'strike');
  assert.equal(child.alive, false); assert.equal(f.heroFate, 'struck'); assert.equal(sim.state.story.run.slain, 1);
});

test('story boons: an early power, a plague cured', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['god:unlock']);
  assert.ok(!sim.state.god.unlocked.inspire);
  sim.debug.story.trigger('marble_observatory'); sim.api.choose('marble_observatory', 'reveal');
  assert.equal(sim.state.god.unlocked.inspire, true);
  assert.deepEqual(ev[0][1], { powerId: 'inspire' });
  sim.debug.story.trigger('iron_plague');
  assert.ok(sim.state.people.filter((p) => p.sick > 0).length >= 2, 'the coughing year sickens people');
  sim.api.choose('iron_plague', 'cure');
  assert.equal(sim.state.people.filter((p) => p.sick > 0).length, 0);
});

test('paths follow deeds continuously and can be forced for tests', () => {
  const sim = populate(makeSim());
  const ev = record(sim, ['story:path']);
  assert.equal(sim.state.story.path, null);
  for (let i = 0; i < 8; i++) sim.events.emit('prayer:answered', { prayer: { id: i } });
  advance(sim, 3);
  assert.equal(sim.state.story.path, 'shepherd');
  for (let i = 0; i < 30; i++) sim.events.emit('person:died', { p: { id: 5000 + i, civId: 0 }, cause: 'lightning', byGod: true });
  sim.state.civ.stats.fear = 80; sim.state.civ.stats.faith = 10;
  advance(sim, 3);
  assert.equal(sim.state.story.path, 'tyrant');
  sim.debug.story.setPath('absent');
  assert.equal(sim.state.story.path, 'absent');
  assert.equal(sim.api.storyPath().name, 'The Absent');
  assert.deepEqual(ev.map((e) => e[1].path), ['shepherd', 'tyrant', 'absent']);
  const lean = sim.api.storyPath().lean;
  assert.ok(lean.tyrant > lean.shepherd && Number.isFinite(lean.absent));
});

test('tips are shown once per god, never twice, and carry over to the god\'s next people', () => {
  const sim = makeSim();
  const ev = record(sim, ['tip']);
  advanceDays(sim, 6);
  const ids = ev.map((e) => e[1].id);
  assert.ok(ids.length >= 8, 'several tips in the first days: ' + ids.length);
  assert.equal(new Set(ids).size, ids.length, 'no tip repeats');
  assert.ok(ids.includes('camera') && ids.includes('powers') && ids.includes('save') && ids.includes('speed') && ids.includes('descend') && ids.includes('sculpt'));
  for (const id of ids) { assert.equal(sim.state.story.flags['tip_' + id], true); assert.ok(TIPS.some((t) => t.id === id)); }
  assert.equal(sim.api.showTip('camera'), false, 'already seen');
  // same god, new civilization
  const god = sim.state.god;
  const sim2 = makeSim({ seed: 99, god });
  const ev2 = record(sim2, ['tip']);
  advanceDays(sim2, 6);
  for (const e of ev2) assert.ok(!ids.includes(e[1].id), 'not repeated for the same god: ' + e[1].id);
  // a new god hears them again
  const sim3 = makeSim({ seed: 99 });
  const ev3 = record(sim3, ['tip']);
  advance(sim3, 60);
  assert.ok(ev3.some((e) => e[1].id === 'camera'));
});

test('the story is deterministic and survives a save/load in the middle of an omen', () => {
  const play = (sim, from, to) => {
    for (let day = from; day < to; day++) {
      advanceDays(sim, 1);
      if (day === 4) sim.events.emit('prayer:new', { prayer: { id: 1 } });
      if (day === 9) { const p = sim.api.storyPending()[0]; if (p) sim.api.choose(p.id, p.options[0].id); }
      if (day === 15) sim.state.civ.age = 1;
    }
  };
  const a = populate(makeSim({ seed: 21 }));
  play(a, 0, 8);
  assert.ok(a.state.story.queue.length >= 1, 'an omen is pending at the save point');
  const pendingId = a.state.story.queue[0];
  const snap = JSON.parse(JSON.stringify(a.serialize()));
  const b = blankSim();
  const evB = record(b, ['story:beat']);
  b.load(snap);
  assert.deepEqual(b.state.story.queue, a.state.story.queue);
  assert.deepEqual(b.state.story.done, a.state.story.done);
  assert.equal(b.api.storyPending()[0].id, pendingId);
  assert.equal(b.api.storyPending()[0].text, a.api.storyPending()[0].text);
  play(a, 8, 26); play(b, 8, 26);
  assert.deepEqual(b.state.story.journal, a.state.story.journal, 'identical chronicle after the load');
  assert.deepEqual(b.state.story.done, a.state.story.done);
  assert.deepEqual(b.state.story.scores, a.state.story.scores);
  assert.equal(b.state.story.path, a.state.story.path);
  const doneBefore = Object.keys(snap.rest.story.done);
  for (const e of evB) assert.ok(!doneBefore.includes(e[1].beat.id), 'a beat resolved before the save is not presented again: ' + e[1].beat.id);
  // a second run from the same seed is identical
  const c = populate(makeSim({ seed: 21 }));
  play(c, 0, 26);
  assert.deepEqual(c.state.story.journal, a.state.story.journal);
});

test('a save from before the story existed (no story extensions) loads and runs', () => {
  const a = makeSim();
  advance(a, 5);
  const snap = a.serialize();
  snap.rest.story = { flags: {}, done: {}, queue: ['a_beat_that_no_longer_exists'], path: null, chapter: 0, ending: null, journal: [] };
  const b = blankSim();
  b.load(snap);
  advanceDays(b, 1);
  assert.deepEqual(b.state.story.queue.filter((id) => id === 'a_beat_that_no_longer_exists'), []);
  assert.ok(b.state.story.run && b.state.story.titan && b.state.story.journal.length >= 1);
});

test('the story step is cheap', () => {
  const sim = populate(makeSim());
  for (let i = 0; i < 400; i++) addPerson(sim, { x: i % 40, z: 200 + (i / 40 | 0) });
  addRival(sim, { name: 'Second' });
  const story = sim.systems.find((s) => s.id === 'story');
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 4000; i++) { sim.state.time.t += 0.25; story.step(sim, 0.25); }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.ok(ms < 6000, `4000 story steps (1000 sim seconds) took ${ms.toFixed(0)} ms`);
  assert.ok(DAY === 120);
});
