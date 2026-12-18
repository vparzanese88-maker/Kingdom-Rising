// Review fixes to the story's words: names that match the living, the marked child's fate, honest timescales and titles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSim, populate, ctxOf, addPerson, blankSim } from './story-helpers.js';
import { ENDINGS, heroLine } from '../../src/sim/story/endings.js';
import { DEEDS, heroDeath } from '../../src/sim/story/beats/deeds.js';
import { WONDERS } from '../../src/sim/story/beats/wonders.js';
import { silenceLead, OMEN_TIMEOUT_DAYS } from '../../src/sim/story/engine.js';
import { TIPS, keyedTip } from '../../src/sim/story/tips.js';

const world = () => { const sim = makeSim(); populate(sim); return sim; };

test('{king} is always the living ruler, and the smite option strikes the one the omen named', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  const first = st.people.find((p) => p.id === st.civ.leaderId);
  assert.equal(c.fmt('{king}'), first.name);
  // the first ruler dies; another speaks for the city now
  first.alive = false;
  const heir = st.people[9]; st.civ.leaderId = heir.id;
  assert.equal(c.fmt('{king}'), heir.name, 'not the dead chieftain');
  assert.equal(c.king(), heir);
  // the omen's smite kills exactly the ruler it named
  const beat = (sim.debug.story && sim.debug.story.trigger('marble_king')) || null;
  assert.ok(beat && beat.text.includes(heir.name), 'the omen names the living ruler');
  assert.equal(sim.api.choose('marble_king', 'smite'), true);
  assert.equal(heir.alive, false, 'the named ruler is struck');
});

test('the marked child is a child old enough to climb alone (6 to 12), not a toddler', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  addPerson(sim, { age: 1.5, name: 'Babyon' });
  addPerson(sim, { age: 3, name: 'Toddleia' });
  const good = addPerson(sim, { age: 8.5, name: 'Rightia' });
  addPerson(sim, { age: 12.5, name: 'Olderon' });
  c.chooseHero();
  assert.equal(c.flags.heroId, good.id, `chose ${c.flags.heroName}`);
});

test('a marked child who dies is mourned in a beat, and the epilogue does not say they grew old', () => {
  const sim = world(), st = sim.state, c = ctxOf(sim);
  const kid = addPerson(sim, { age: 9, name: 'Kalope' });
  c.chooseHero();
  assert.equal(c.flags.heroId, kid.id);
  st.story.done.bronze_child = 'bless'; c.flags.hero = 'blessed'; c.markHero();
  c.kill(kid, 'battle', false);
  assert.equal(c.flags.heroDead, 'battle');
  const beat = DEEDS.find((b) => b.id === 'deed_hero_fallen');
  assert.ok(beat.when(c), 'the fallen-hero beat is due');
  const text = c.fmt(beat.text(c));
  assert.match(text, /Kalope is dead/);
  assert.match(text, /fell in the fighting/);
  beat.effect(c);
  const line = c.fmt(heroLine(c));
  assert.doesNotMatch(line, /lifetime|grew old/, line);
  assert.match(line, /fell in the fighting/);
  assert.equal(heroDeath('plague'), 'was taken by the fever');
  // a hero the story itself ended is not mourned twice
  c.flags.heroFate = 'struck';
  assert.equal(beat.when(c), false);
});

test('silence is described by how long the omen actually waited', () => {
  assert.match(silenceLead(OMEN_TIMEOUT_DAYS), /full year/);
  assert.doesNotMatch(silenceLead(1), /year/);
  assert.doesNotMatch(silenceLead(3), /year/);
  assert.match(silenceLead(2), /days ran out/);
});

test('{aform} gives the right article: "an owl", "a horse"', () => {
  const sim = world(), c = ctxOf(sim);
  sim.state.god.form = { kind: 'animal', type: 'owl', x: 0, z: 0 };
  assert.equal(c.fmt('as {aform}'), 'as an owl');
  sim.state.god.form = { kind: 'animal', type: 'horse', x: 0, z: 0 };
  assert.equal(c.fmt('as {aform}'), 'as a horse');
  const beat = DEEDS.find((b) => b.id === 'deed_recognised');
  assert.doesNotMatch(beat.text, /a \{form\}/);
});

test('every ending is a victory with its own title; letting a people fall is weighed like the others', () => {
  const titles = Object.values(ENDINGS).map((e) => e.title);
  assert.equal(new Set(titles).size, titles.length, 'titles are unique: ' + titles.join(', '));
  const xps = Object.values(ENDINGS).map((e) => e.xp[1]);
  assert.ok(ENDINGS.lost_people.xp[1] >= Math.min(...xps.filter((v, i) => Object.keys(ENDINGS)[i] !== 'lost_people')), 'no consolation prize');
  assert.match(ENDINGS.lost_people.kicker, /victory/);
});

test('the bronze colossus is only described as standing when one was built', () => {
  const sim = world(), c = ctxOf(sim);
  const beat = WONDERS.find((b) => b.id === 'wonders_colossus');
  sim.state.buildings = sim.state.buildings.filter((b) => b.type !== 'colossus_statue');
  c.refresh();
  assert.match(beat.text(c), /dream of a bronze giant/);
  assert.doesNotMatch(beat.text(c), /forty men/);
});

test('tips name the player\'s own keys when the UI knows them, and the defaults otherwise', () => {
  const tpl = TIPS.find((t) => t.id === 'form' || /animal form/i.test(t.text)).text;
  assert.match(tpl, /\{key:descend\}/);
  assert.match(keyedTip(tpl), /F returns you/);
  assert.match(keyedTip(tpl, (a) => (a === 'descend' ? 'G / Num 5' : '—')), /G returns you/);
  for (const t of TIPS) assert.doesNotMatch(keyedTip(t.text), /\{key:/, t.id);
  const save = TIPS.find((t) => /saves in a moment/.test(t.text));
  assert.match(save.text, /numbered slots/);
  const meters = TIPS.find((t) => /Devotion/.test(t.text));
  assert.match(meters.text, /Hubris/);
  assert.doesNotMatch(meters.text, /Pride/);
});

test('mortals coined by the story pass the name filter', () => {
  const sim = blankSim(); sim.newGame({ seed: 3, godId: 'hera', peopleId: 'pedioi' });
  const c = ctxOf(sim);
  for (let i = 0; i < 300; i++) {
    const n = c.makeName(i % 2 ? 'm' : 'f');
    assert.ok(!/^(iphone|demon|demone)$/i.test(n) && !/(.)\1\1/.test(n) && !/[^aeiou]x/i.test(n), n);
  }
});

test('a peaceful dryad or pegasus is a wonder, not a monster; a ravaging beast is a monster', () => {
  const sim = world(), st = sim.state;
  sim.events.emit('creature:spawned', { c: { id: 1, type: 'dryad', owner: 'wild', stance: 'roam', alive: true, x: 0, z: 0 } });
  sim.events.emit('creature:spawned', { c: { id: 2, type: 'pegasus', owner: 'wild', stance: 'guard', alive: true, x: 0, z: 0 } });
  assert.equal(st.story.run.wildSeen, 0);
  assert.ok(st.story.marks.wildWonder !== undefined);
  sim.events.emit('creature:spawned', { c: { id: 3, type: 'minotaur', owner: 'wild', stance: 'ravage', alive: true, x: 0, z: 0 } });
  assert.equal(st.story.run.wildSeen, 1);
});
