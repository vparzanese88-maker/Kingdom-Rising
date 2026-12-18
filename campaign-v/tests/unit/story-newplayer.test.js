// New-player review fixes in the story: honest Kataklysm wording after one accidental stroke, a new people does not
// inherit the god's dread, paths do not flip within a minute, a/an everywhere, the stranger names the shape she saw,
// tips that introduce Divine Plans (B) and the Council (K), and the one-time counsel before a city-killing stroke.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, populate, ctxOf, DAY } from './story-helpers.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { article, withArticle, fillArticles } from '../../src/sim/story/grammar.js';
import { kataklysmHand, endingFor, ENDINGS } from '../../src/sim/story/endings.js';
import { TIPS, keyedTip, DEFAULT_KEYS } from '../../src/sim/story/tips.js';
import { updatePath, PATH_DWELL } from '../../src/sim/story/path.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { BUILDINGS } from '../../src/sim/data/buildings.js';
import { fill } from '../../src/sim/living/util.js';
import { POWERS } from '../../src/sim/data/powers.js';

const world = () => { const sim = makeSim(); populate(sim); return sim; };

test('a/an: the generic helper and {a:key} tokens in story and living-world text', () => {
  for (const [w, a] of [['animal', 'an'], ['horse', 'a'], ['eagle', 'an'], ['owl', 'an'], ['hour', 'an'], ['honest man', 'an'],
    ['unicorn', 'a'], ['one-eyed giant', 'a'], ['European', 'a'], ['Agora', 'an'], ['hydra', 'a'], ['Earthborn', 'an'], ['', 'a']]) assert.equal(article(w), a, w);
  assert.equal(withArticle('aqueduct'), 'an aqueduct');
  assert.equal(fillArticles('{A:m} is loose; {a:m} again', (k) => (k === 'm' ? 'empusa' : undefined)), 'An empusa is loose; an empusa again');
  assert.equal(fillArticles('{a:nope} stays', () => undefined), '{a:nope} stays');
  // the living world's lines: a vowel-named monster reads 'An …'
  assert.equal(fill('{A:monster} has come down from the wilds', { monster: 'empusa' }), 'An empusa has come down from the wilds');
  assert.equal(fill('Terror in the fields: {a:monster} is loose', { monster: 'hydra' }), 'Terror in the fields: a hydra is loose');
  // every form and creature, every building
  for (const d of [...FORMS, ...CREATURES, ...BUILDINGS]) {
    const n = String(d.name).toLowerCase(), s = withArticle(n);
    assert.doesNotMatch(s, /^a [aeiou]/i, s);
    assert.ok(!/^an [^aeiouh8]/i.test(s) || /^an (hour|honou?r|honest|heir)/i.test(s), s);
  }
  // the story's own {a:…} token
  const sim = world(), c = ctxOf(sim);
  c.flags.lastForm = 'owl'; c.flags.lastFormKind = 'animal';
  assert.equal(c.fmt('as {a:form}, as {aform}'), 'as an owl, as an owl');
});

test('the Stranger Among Them names the shape she saw, even when the omen is read after the god has risen', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  for (const f of FORMS) {
    st.story.done = {}; st.story.queue.length = 0; delete c.flags.strangerForm;
    st.god.form = { kind: 'animal', type: f.id, x: 0, z: 200 };
    const v = sim.debug.story.trigger('deed_recognised');
    assert.ok(v, f.id);
    st.god.form = null;                       // the god ascends before reading it
    const again = sim.api.storyBeat('deed_recognised');
    const name = f.name.toLowerCase();
    for (const text of [v.text, again.text]) {
      assert.ok(text.includes('as ' + withArticle(name) + ','), `${f.id}: ${text.slice(0, 80)}`);
      assert.doesNotMatch(text, /\ba [aeiou]/i);
      assert.doesNotMatch(text, /as an? animal/);
    }
  }
});

test('the interlude names missing buildings with the right article', async () => {
  const { lacking } = await import('../../src/sim/story/interludes.js');
  const { AGES } = await import('../../src/sim/data/ages.js');
  const sim = world(), st = sim.state, c = ctxOf(sim);
  st.buildings.length = 0; c.refresh();
  const all = [];
  for (let a = 0; a < AGES.length - 1; a++) { st.civ.age = a; all.push(...lacking(c)); }
  assert.ok(all.some((w) => /^an /.test(w)), `a vowel-named building is among them (${all.join(', ')})`);
  for (const w of all) assert.doesNotMatch(w, /^a [aeiou]/i, w);
});

test('Kataklysm says what the hand did: one stroke is not "on purpose"; stroke after stroke is; a world-ender is', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  // one killing stroke in the first minute
  st.story.run.killCasts = 1; st.story.marks.kill = 30; st.story.marks.lastKill = 31;
  assert.equal(kataklysmHand(c), 'stroke');
  st.story.death = { cause: 'drowned', byGod: true, t: c.t };
  st.time.t += 10;
  sim.debug.story.endRun('kataklysm');
  const v = sim.api.storyEnding();
  assert.equal(st.story.endingHand, 'stroke');
  assert.equal(v.title, 'Kataklysm');
  assert.equal(v.subtitle, 'A People Unmade');
  assert.doesNotMatch(v.kicker, /on purpose/);
  assert.match(v.kicker, /One stroke/);
  assert.doesNotMatch(v.subtitle, /World/);
  assert.match(v.epilogue[0], /single stroke/);
  assert.doesNotMatch(v.epilogue.join(' '), /by your choice|on purpose/);
  assert.match(st.god.chronicle[st.god.chronicle.length - 1].fate, /single stroke/);

  // a few strokes close together; stroke after stroke over days; the world ended
  const c2 = ctxOf(world());
  c2.run.killCasts = 3; c2.story.marks.kill = 100; c2.story.marks.lastKill = 100 + DAY * 0.5;
  assert.equal(kataklysmHand(c2), 'few');
  c2.story.marks.lastKill = 100 + DAY * 3;
  assert.equal(kataklysmHand(c2), 'deliberate');
  c2.run.killCasts = 9; c2.story.marks.lastKill = 120;
  assert.equal(kataklysmHand(c2), 'deliberate');
  assert.match(endingFor(c2, 'kataklysm').kicker, /stroke after stroke/);
  c2.flags.worldEnded = 'world_end';
  assert.equal(kataklysmHand(c2), 'world');
  assert.equal(endingFor(c2, 'kataklysm').subtitle, ENDINGS.kataklysm.subtitle);
  assert.match(endingFor(c2, 'kataklysm').kicker, /on purpose/);
});

test('killing strokes are counted per cast, not per death', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  const kill = (p) => { p.alive = false; sim.events.emit('person:died', { p, cause: 'drowned', byGod: true }); };
  const mine = st.people.filter((p) => p.alive && p.civId === 0);
  sim.events.emit('power:cast', { powerId: 'sig_poseidon', x: 0, z: 0, radius: 90, rank: 1, opts: {} });
  for (const p of mine.slice(0, 5)) kill(p);
  assert.equal(c.run.killCasts, 1, 'one cast, five deaths: one stroke');
  sim.events.emit('power:cast', { powerId: 'rain', x: 0, z: 0, radius: 0, rank: 1, opts: {} });
  sim.events.emit('power:cast', { powerId: 'lightning', x: 0, z: 0, radius: 12, rank: 1, opts: {} });
  kill(mine[6]);
  assert.equal(c.run.killCasts, 2);
});

test('a new people does not inherit the dread the god earned among the last one; paths hold a day once named', () => {
  // the god arrives "Fearsome" from a people it ended
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 5, godId: 'poseidon', peopleId: 'pedioi' });
  const god = JSON.parse(JSON.stringify(sim.state.god));
  god.alignment = -44;
  const sim2 = new Simulation(new EventBus());
  sim2.newGame({ seed: 9, godId: 'poseidon', peopleId: 'pedioi', god });
  const st = sim2.state;
  assert.equal(st.story.align0, -44);
  for (let i = 0; i < 40; i++) sim2.step(0.25);
  const lean = sim2.api.storyPath().lean;
  assert.ok(lean.tyrant < lean.shepherd, `no dread before any deed (tyrant ${lean.tyrant.toFixed(1)} vs shepherd ${lean.shepherd.toFixed(1)})`);
  assert.ok(lean.tyrant < 10, 'the dread meter starts low');

  // dwell: once named, the path does not change again within a day
  const s = world(), c = ctxOf(s), story = s.state.story;
  const paths = [];
  s.events.on('story:path', (e) => paths.push(e.path));
  story.scores.tyrant = 40; c.refresh(); updatePath(c);
  assert.equal(story.path, 'tyrant');
  story.scores.tyrant = 30; story.scores.shepherd = 45; // a clear lead, but no landslide
  s.state.time.t += PATH_DWELL * 0.5; c.refresh(); updatePath(c);
  assert.ok(story.lean.shepherd > story.lean.tyrant + 6 && story.lean.shepherd < 2 * story.lean.tyrant, JSON.stringify(story.lean));
  assert.equal(story.path, 'tyrant', 'half a day later it still holds');
  s.state.time.t += PATH_DWELL * 0.6; c.refresh(); updatePath(c);
  assert.equal(story.path, 'shepherd', 'after a day the new word comes');
  // a landslide is heard at once
  story.scores.shepherd = 0; story.scores.tyrant = 300;
  s.state.time.t += 5; c.refresh(); updatePath(c);
  assert.equal(story.path, 'tyrant', 'a massacre is not held back by the dwell');
  assert.deepEqual(paths, ['tyrant', 'shepherd', 'tyrant']);
});

test('tips introduce Divine Plans (B) and the Council (K) early, with the player keys', () => {
  const build = TIPS.find((t) => t.id === 'build'), council = TIPS.find((t) => t.id === 'council');
  assert.ok(build && council);
  assert.match(keyedTip(build.text), /\bB opens Divine Plans/);
  assert.match(keyedTip(council.text), /\bK opens the Council/);
  for (const t of [build, council, TIPS.find((x) => x.id === 'city_killer')]) assert.ok(keyedTip(t.text).length <= 140, `${t.id} fits the HUD tip box (${keyedTip(t.text).length})`);
  assert.match(keyedTip(build.text, (a) => (a === 'buildPalette' ? 'N' : null)), /\bN opens Divine Plans/);
  for (const k of ['buildPalette', 'panelCouncil', 'placeRaise', 'rotatePlacement']) assert.ok(DEFAULT_KEYS[k], k);
  // on the real simulation: within the first two in-game days, in that order
  const sim = new Simulation(new EventBus());
  const seen = [];
  sim.events.on('tip', (e) => seen.push({ id: e.id, t: sim.state.time.t }));
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  for (let i = 0; i < DAY * 2 * 4 && !seen.some((s) => s.id === 'council'); i++) sim.step(0.25);
  const b = seen.find((s) => s.id === 'build'), k = seen.find((s) => s.id === 'council');
  assert.ok(b && b.t <= 160, `Divine Plans tip by the end of the third minute (${b && b.t})`);
  assert.ok(k && k.t > b.t && k.t <= DAY * 2, `Council tip after it, within two days (${k && k.t})`);
});

test('a city-killing power is explained once, the first time it is taken in hand (or used)', () => {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 7, godId: 'poseidon', peopleId: 'thalassioi' });
  const tips = [];
  sim.events.on('tip', (e) => tips.push(e.id));
  assert.equal(sim.api.warnPower('rain'), false, 'a gentle power: no counsel');
  assert.equal(sim.api.warnPower('sig_poseidon'), true);
  assert.equal(sim.api.warnPower('sig_poseidon'), false, 'once');
  assert.deepEqual(tips, ['city_killer']);
  assert.equal(sim.state.god.seenTips.city_killer, true, 'once per god, not per people');
  // without a UI that reports the arming, the first cast itself brings it
  const s2 = new Simulation(new EventBus());
  s2.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const t2 = [];
  s2.events.on('tip', (e) => t2.push(e.id));
  for (let i = 0; i < 8; i++) s2.step(0.25);
  s2.castPower('sig_zeus', { x: 600, z: 600 }, {});
  assert.ok(t2.includes('city_killer'));
  // every power marked 'city' or world-ending counts; the tip text is honest about reach and never mentions a limit
  const killers = POWERS.filter((p) => p.danger === 'city' || p.worldEnder).map((p) => p.id);
  for (const id of ['sig_poseidon', 'sig_zeus', 'meteor', 'volcano', 'judgement', 'tartarus', 'world_end', 'deluge']) assert.ok(killers.includes(id), id);
  const tip = TIPS.find((t) => t.id === 'city_killer');
  assert.match(tip.text, /ring/);
  assert.doesNotMatch(tip.text, /cooldown|charge|wait|mana/i);
});
