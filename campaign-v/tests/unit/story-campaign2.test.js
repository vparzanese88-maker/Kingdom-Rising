// Second campaign review: endings that match the city they are told over, a chronicle that is never silent for long,
// a path named only on evidence, title cards before deeds, and the Titan that turns back when no god fights it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, populate, ctxOf, addBuilding, addCreature, mockBeasts, advanceDays, record, DAY } from './story-helpers.js';
import { survivalShade, endingFor, composeEpilogue, endingView, heroLine } from '../../src/sim/story/endings.js';
import { leadingPath, evidenceOf } from '../../src/sim/story/path.js';
import { INTERLUDE_DAYS, composeInterlude } from '../../src/sim/story/interludes.js';
import { DEEDS } from '../../src/sim/story/beats/deeds.js';
import { updateTitan, LINGER_DAYS } from '../../src/sim/story/titan.js';

const world = () => { const sim = makeSim(); populate(sim); return sim; };

test('survival shade: whole, scarred or pyrrhic against the city the Titan found', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  for (let i = 0; i < 20; i++) addBuilding(sim, 'hut', { x: 40 + i * 9, z: 260 });
  const T = c.story.titan;
  T.wakePop = c.pop; T.wakeStand = st.buildings.filter((b) => b.civId === 0).length;
  assert.equal(survivalShade(c), 'whole');
  // the Titan brings down most of the town and kills most of its people
  let k = 0;
  for (const b of st.buildings) if (b.civId === 0 && k++ < Math.ceil(T.wakeStand * 0.8)) b.status = 'ruin';
  for (let i = 0; i < st.people.length - 3; i++) st.people[i].alive = false;
  c.refresh();
  assert.equal(survivalShade(c), 'pyrrhic');
  c.story.endingShade = 'pyrrhic';
  assert.equal(endingFor(c, 'apotheosis').subtitle, 'The Embers Kept');
  const text = composeEpilogue(c, 'apotheosis').join(' ');
  assert.ok(!/in a golden age|golden age (?:has|had) come/i.test(text), 'no golden age over the ruins: ' + text);
  assert.ok(!/chronicle a happiness/.test(text), 'no happiness over the ruins');
});

test('the path is named only on evidence: a short, quiet run leaves it unnamed', () => {
  const sim = world(), c = ctxOf(sim);
  c.story.path = null;
  c.story.lean = { shepherd: 0.1, tyrant: 0, absent: 0 };
  assert.ok(evidenceOf(c) < 14);
  assert.equal(leadingPath(c), null);
  c.story.scores.shepherd = 20;
  assert.equal(leadingPath(c), 'shepherd', 'with evidence, the leading lean is named');
});

test('answering an omen counts as a sign: the quiet clock starts again', () => {
  const sim = world(), c = ctxOf(sim);
  advanceDays(sim, 2);
  const beat = sim.debug.story.trigger('marble_king');
  assert.ok(beat);
  const opt = beat.options.find((o) => o.id !== 'smite') || beat.options[0];
  assert.equal(sim.api.choose('marble_king', opt.id), true);
  assert.equal(sim.state.story.marks.lastSign, sim.state.time.t);
});

test('the chapter title card comes before any deed beat', () => {
  const sim = world();
  const seen = record(sim, ['story:beat']);
  advanceDays(sim, 3);
  const first = seen.map(([, p]) => p.beat).find((b) => b && b.id !== 'interlude');
  if (first) assert.equal(first.kind, 'title', `first beat is ${first.id}`);
});

test('A Heavier Hand marks a god who rose past level 10 among this people, not one who came with it', () => {
  const ascend = DEEDS.find((b) => b.id === 'deed_ascendant');
  assert.ok(ascend);
  const sim = world(), c = ctxOf(sim);
  c.story.startLevel = 12;
  sim.state.god.level = 14; c.refresh();
  assert.ok(!ascend.when(c), 'a god who came at level 12 is not "now heavier"');
  c.story.startLevel = 4;
  assert.ok(ascend.when(c), 'a god who rose past 10 here is');
});

test('the chronicle says something after a week of silence', () => {
  const sim = world(), st = sim.state;
  const times = [];
  sim.events.on('story:beat', () => times.push(st.time.t));
  advanceDays(sim, 45);
  assert.ok(times.length >= 3);
  // never more than about a week (plus a tick) of silence once the chronicle has begun, even when the omens run out
  let gap = 0;
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i] - times[i - 1]);
  gap = Math.max(gap, st.time.t - times[times.length - 1]);
  assert.ok(gap <= (INTERLUDE_DAYS + 1) * DAY, `longest silence ${(gap / DAY).toFixed(1)} days`);
  const c = ctxOf(sim), it = composeInterlude(c);
  assert.ok(it && typeof it.text === 'string' && it.text.length > 20, 'there is always something to say');
  assert.ok(!/[{}]/.test(c.fmt(it.text)), 'interludes are filled in: ' + c.fmt(it.text));
});

test('an unfought Titan lingers a few days, then turns back to its mountain and sleeps', () => {
  const sim = world(), st = sim.state;
  mockBeasts(sim);
  assert.equal(sim.debug.story.wakeTitan(), true);
  const c = ctxOf(sim), T = c.story.titan;
  const cr = st.creatures.find((q) => q.type === 'titan' && q.alive);
  assert.ok(cr);
  // stand it in the city and let days pass with the god doing nothing
  let left = false;
  for (let d = 0; d < (LINGER_DAYS + 2) * 4; d++) {
    cr.x = st.civ.center.x; cr.z = st.civ.center.z;
    advanceDays(sim, 0.25);
    if (cr.data.leave) { left = true; break; }
  }
  assert.ok(left, 'it turns back');
  assert.ok(st.log.some((l) => /Titan/.test(l.text)), 'the chronicle tells of it');
  // it walks home (here: carried there) and the mountain closes over it
  cr.x = T.homeX; cr.z = T.homeZ;
  advanceDays(sim, 0.5);
  assert.equal(T.weary, true);
  assert.notEqual(T.state, 'awake');
});

test('epilogues say what happened: a young hero does not grow old in three days; a destroyer is not called the Shepherd', () => {
  const sim = world(), c = ctxOf(sim);
  advanceDays(sim, 0.5);
  c.chooseHero();
  assert.ok(c.flags.heroName, 'a child is marked');
  c.refresh();
  const line = heroLine(c);
  assert.ok(!/grew old/.test(line), line);
  assert.ok(/still/.test(line), line);
  // kataklysm by the god's own hand, after a people had called the god the Shepherd
  c.story.path = 'shepherd';
  const text = composeEpilogue(c, 'kataklysm').join(' ');
  assert.ok(!/They knew you as the Shepherd\./.test(text), 'not named plainly the Shepherd over the ashes');
  assert.ok(/until the end/.test(text), text);
});
