// Story data tests: the campaign's shape, and that every trigger, text, option and effect is safe to run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BEATS, BEAT_BY_ID } from '../../src/sim/story/beats/index.js';
import { TIPS } from '../../src/sim/story/tips.js';
import { ENDINGS, ENDING_IDS, composeEpilogue, runStats } from '../../src/sim/story/endings.js';
import { BeatEngine, CHAPTER_TITLES } from '../../src/sim/story/engine.js';
import { PATH_INFO } from '../../src/sim/story/path.js';
import { AGES } from '../../src/sim/data/ages.js';
import { makeSim, populate, ctxOf, mockBeasts } from './story-helpers.js';

const narrative = BEATS.filter((b) => b.kind !== 'title');
const omens = BEATS.filter((b) => b.options && b.options.length);

test('the campaign has the promised shape', () => {
  assert.equal(new Set(BEATS.map((b) => b.id)).size, BEATS.length, 'beat ids are unique');
  assert.ok(narrative.length >= 36, `at least 36 beats (have ${narrative.length})`);
  assert.ok(omens.length >= 12, `at least 12 beats with choices (have ${omens.length})`);
  assert.equal(CHAPTER_TITLES.length, AGES.length);
  for (let ch = 0; ch < AGES.length; ch++) {
    const inCh = BEATS.filter((b) => b.chapter === ch);
    assert.ok(BEAT_BY_ID['title_' + ch] && BEAT_BY_ID['title_' + ch].kind === 'title', `chapter ${ch} has a title card`);
    assert.ok(inCh.filter((b) => b.kind !== 'title').length >= 4, `chapter ${ch} has at least 4 beats`);
    assert.ok(inCh.some((b) => b.options && b.options.length >= 2), `chapter ${ch} has an omen`);
  }
  const reactive = BEATS.filter((b) => b.chapter === null);
  assert.ok(reactive.length >= 12, `reactive beats (have ${reactive.length})`);
  assert.ok(TIPS.length >= 24, `at least 24 tips (have ${TIPS.length})`);
  assert.equal(new Set(TIPS.map((t) => t.id)).size, TIPS.length, 'tip ids are unique');
  for (const id of ['apotheosis', 'dread_throne', 'free_city', 'titanomachy', 'titan_pact', 'kataklysm', 'lost_people']) assert.ok(ENDINGS[id], 'ending ' + id);
  for (const p of ['shepherd', 'tyrant', 'absent', 'none']) assert.ok(PATH_INFO[p].blurb.length > 40);
});

test('every beat is well formed', () => {
  for (const b of BEATS) {
    assert.match(b.id, /^[a-z0-9_]+$/);
    assert.ok(b.chapter === null || (Number.isInteger(b.chapter) && b.chapter >= 0 && b.chapter < AGES.length), b.id + ' chapter');
    assert.ok(['title', 'beat', 'deed', 'omen', 'finale'].includes(b.kind), b.id + ' kind');
    assert.ok(typeof b.title === 'string' && b.title.length > 2, b.id + ' title');
    assert.ok(typeof b.text === 'string' || typeof b.text === 'function', b.id + ' text');
    assert.ok(b.when || b.days != null || b.kind === 'title' || b.after, b.id + ' has a trigger');
    if (b.after) for (const a of [].concat(b.after)) assert.ok(BEAT_BY_ID[a], b.id + ' after → ' + a);
    if (b.options) {
      assert.ok(b.options.length >= 2 && b.options.length <= 4, b.id + ' has 2–4 options');
      assert.equal(new Set(b.options.map((o) => o.id)).size, b.options.length, b.id + ' option ids unique');
      assert.equal(b.options.filter((o) => o.silent).length, 1, b.id + ' has exactly one answer for a long silence');
      assert.ok(!b.options.find((o) => o.silent).when, b.id + ': the silent option is always available');
      for (const o of b.options) {
        assert.ok(o.label && o.hint && o.result, `${b.id}.${o.id} has label, hint and result`);
        assert.ok(['grace', 'wrath', 'wonder', 'quiet'].includes(o.tone), `${b.id}.${o.id} tone`);
        assert.ok(o.lean && Object.keys(o.lean).length, `${b.id}.${o.id} leans toward a path`);
        assert.ok(typeof o.effect === 'function', `${b.id}.${o.id} has a mechanical effect`);
        assert.ok(Array.isArray(o.xp) && ['grace', 'wrath', 'wonder'].includes(o.xp[0]) && o.xp[1] > 0, `${b.id}.${o.id} awards xp`);
      }
    }
  }
});

for (const [label, prepare] of [['a bare world (every neighbour a stub)', (s) => s], ['a populated world', populate]]) {
  test(`every trigger, text and view runs on ${label}`, () => {
    const sim = prepare(makeSim());
    const c = ctxOf(sim);
    const engine = new BeatEngine(c, BEATS);
    for (const b of BEATS) {
      if (b.when) assert.equal(typeof b.when(c), 'boolean', b.id + ' when → boolean');
      const v = engine.view(b);
      assert.ok(v.title.length > 2 && !/[{}]/.test(v.title), b.id + ' title resolved: ' + v.title);
      assert.ok(v.text.length > 40, b.id + ' text resolved');
      assert.ok(!/\{\w+\}|undefined|NaN|\[object/.test(v.text), b.id + ' text has no unresolved token: ' + v.text);
      for (const o of v.options) assert.ok(!/\{\w+\}|undefined|NaN/.test(o.label + o.hint), `${b.id}.${o.id} label/hint resolved`);
      JSON.stringify(v);
    }
    for (const t of TIPS) { assert.equal(typeof t.when(c), 'boolean', 'tip ' + t.id); assert.ok(t.text.length > 20 && t.title); }
  });

  test(`every option of every omen can be chosen on ${label}, and its effect runs`, () => {
    for (const b of omens) {
      for (const o of b.options) {
        const sim = prepare(makeSim({ seed: 5 }));
        mockBeasts(sim);
        const c = ctxOf(sim);
        // call the raw functions so a throw is a test failure (the engine itself would swallow and warn)
        if (b.onPresent) b.onPresent(c);
        if (o.when) assert.equal(typeof o.when(c), 'boolean');
        o.effect(c);
        const result = c.fmt(typeof o.result === 'function' ? o.result(c) : o.result);
        assert.ok(result.length > 30 && !/\{\w+\}|undefined|NaN/.test(result), `${b.id}.${o.id} result: ${result}`);
        const st = sim.state;
        for (const k of ['faith', 'fear', 'hubris', 'happiness']) assert.ok(Number.isFinite(st.civ.stats[k]) && st.civ.stats[k] >= 0 && st.civ.stats[k] <= 100, `${b.id}.${o.id} keeps ${k} in range`);
        for (const k of Object.keys(st.civ.res)) assert.ok(Number.isFinite(st.civ.res[k]) && st.civ.res[k] >= 0, `${b.id}.${o.id} keeps ${k} ≥ 0`);
        JSON.stringify(st.story);
      }
    }
  });

  test(`every beat without a choice resolves on ${label}`, () => {
    for (const b of BEATS.filter((x) => !x.options)) {
      const sim = prepare(makeSim({ seed: 6 }));
      const c = ctxOf(sim);
      if (b.onPresent) b.onPresent(c);
      if (b.effect) b.effect(c);
      JSON.stringify(sim.state.story);
    }
  });

  test(`every ending composes an epilogue on ${label}`, () => {
    for (const id of ENDING_IDS) {
      const sim = prepare(makeSim({ seed: 8 }));
      const c = ctxOf(sim);
      c.flags.rivalName = 'Kyanopolis'; c.flags.heroName = 'Ariope'; c.flags.heroSex = 'f';
      const paras = composeEpilogue(c, id);
      assert.ok(paras.length >= 3, id + ' has several paragraphs');
      assert.ok(paras.join(' ').length > 500, id + ' epilogue is long-form');
      assert.ok(!/\{\w+\}|undefined|NaN/.test(paras.join(' ')), id + ' epilogue resolved: ' + paras.join(' '));
      const stats = runStats(c);
      assert.ok(stats.length >= 8 && stats.every((s) => s.label && typeof s.value === 'string' && !/NaN|undefined/.test(s.value)));
    }
  });
}

test('the epilogue is assembled from path, rival fate, hero fate and deeds', () => {
  const sim = populate(makeSim());
  const c = ctxOf(sim);
  Object.assign(c.flags, { rivalName: 'Kyanopolis', rival: 'ally', heroName: 'Ariope', heroSex: 'f', heroEnd: 'stars', voice: 'oracle', voiceName: 'Xenodora', endingPath: 'shepherd' });
  c.run.answered = 12; c.run.slain = 1;
  const a = composeEpilogue(c, 'apotheosis').join(' ');
  assert.match(a, /Kyanopolis/); assert.match(a, /Ariope is seven stars/); assert.match(a, /Oracle/); assert.match(a, /answered 12 prayers/); assert.match(a, /Shepherd/);
  Object.assign(c.flags, { rival: 'destroyed', heroEnd: undefined, heroFate: 'struck', voice: 'cult', endingPath: 'tyrant' });
  c.run.slain = 40;
  const b = composeEpilogue(c, 'dread_throne').join(' ');
  assert.match(b, /bare hill/); assert.match(b, /struck down/); assert.match(b, /Veiled Ones/); assert.match(b, /40 of your own people/); assert.match(b, /Tyrant/);
  assert.notEqual(a, b);
});

test('the story simulation is pure: no Math.random, Date.now, window or document', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/sim/story');
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(dir);
  assert.ok(files.length >= 10);
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/Math\.random|Date\.now|new Date|\bwindow\b|\bdocument\b|performance\.now/.test(src), path.basename(f) + ' is pure');
  }
});
