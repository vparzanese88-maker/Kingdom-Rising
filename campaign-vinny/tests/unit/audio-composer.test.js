// The sequencer: palettes (state → score spec), the composer (spec → notes per bar), stingers, and the director's mood maths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Composer, REGISTER } from '../../src/audio/composer.js';
import { buildSpec, GOD_COLOUR, MOODS, ROLES, SCENES } from '../../src/audio/palettes.js';
import { inScale, METERS, MODES } from '../../src/audio/theory.js';
import * as stingers from '../../src/audio/stingers.js';
import { moodTargets, nightAmount, decay, Director } from '../../src/audio/director.js';
import { GODS } from '../../src/sim/data/gods.js';

const UNPITCHED = new Set(['drum', 'bigdrum', 'cym', 'sistrum']);
const KNOWN_INST = new Set(['strings', 'trem', 'pizz', 'cello', 'horn', 'brass', 'flute', 'boneflute', 'aulos', 'lyre', 'harp', 'choirF', 'choirM', 'timp', 'drum', 'bigdrum', 'cym', 'sistrum', 'bell', 'glass']);
const allScenes = () => [{ scene: 'title' }, ...[0, 1, 2, 3, 4, 5].map((age) => ({ scene: 'age', age }))];

function checkBar(bar, spec) {
  assert.ok(bar.duration > 0.5 && bar.duration < 12, `bar duration ${bar.duration}`);
  assert.ok(METERS[bar.meter]);
  assert.ok(Math.abs(bar.duration - METERS[bar.meter].len * bar.eighth) < 1e-9);
  for (const e of bar.events) {
    assert.ok(KNOWN_INST.has(e.inst), `unknown instrument ${e.inst}`);
    assert.ok(ROLES.includes(e.role), `unknown role ${e.role}`);
    assert.ok(Number.isFinite(e.t) && e.t >= 0 && e.t < bar.duration + 0.2, `start ${e.t} in the bar`);
    assert.ok(Number.isFinite(e.dur) && e.dur > 0 && e.dur < 30);
    assert.ok(e.vel > 0 && e.vel <= 1);
    assert.ok(spec.roles[e.role].level >= 0.08, `role ${e.role} is written only when its layer is up`);
    if (!UNPITCHED.has(e.inst)) {
      assert.ok(Number.isInteger(e.midi) && e.midi >= 24 && e.midi <= 108, `${e.inst} pitch ${e.midi}`);
      assert.ok(inScale(bar.tonic, bar.mode, e.midi), `${e.role}/${e.inst} note ${e.midi} is in ${bar.mode} on ${bar.tonic}`);
    }
  }
}

test('every god has a colour; every scene builds a valid spec for every god', () => {
  for (const g of GODS) assert.ok(GOD_COLOUR[g.id], `colour for ${g.id}`);
  assert.equal(Object.keys(GOD_COLOUR).length, 12);
  assert.equal(new Set(Object.values(GOD_COLOUR).map((c) => `${c.mode}|${c.tonic}|${c.lead}`)).size, 12, 'no two gods sound alike');
  assert.equal(SCENES.length, 7);
  for (const g of GODS) for (const sc of allScenes()) {
    const spec = buildSpec({ ...sc, godId: g.id, moods: {} });
    assert.ok(MODES[spec.mode]);
    assert.ok(spec.tonic >= 45 && spec.tonic <= 56);
    assert.ok(spec.bpm >= 40 && spec.bpm <= 132);
    for (const m of spec.meters) assert.ok(METERS[m]);
    for (const r of ROLES) assert.ok(spec.roles[r].level >= 0 && spec.roles[r].level <= 1);
    assert.ok(ROLES.some((r) => spec.roles[r].level > 0.3), 'something plays');
  }
  assert.equal(buildSpec({ scene: 'title', godId: 'nobody' }).tonic, GOD_COLOUR.zeus.tonic);
});

test('age palettes match the brief', () => {
  const lv = (age, r, o = {}) => buildSpec({ scene: 'age', age, godId: 'zeus', ...o }).roles[r];
  assert.ok(lv(0, 'drone').level > 0.5 && lv(0, 'melody').inst === 'boneflute' && lv(0, 'pad').level === 0 && lv(0, 'brass').level === 0, 'I: drone, bone flute');
  assert.ok(lv(1, 'pluck').inst === 'lyre' && lv(1, 'melody').inst === 'aulos', 'II: lyre and pipe');
  assert.ok(buildSpec({ scene: 'age', age: 1, godId: 'zeus' }).meters.includes('7/8'), 'II dances in 7/8');
  assert.ok(lv(2, 'pad').level > 0.5 && lv(2, 'counter').inst === 'horn', 'III: strings and horns');
  assert.ok(lv(3, 'choir').level > 0.5 && lv(3, 'choir').style === 'hymn', 'IV: hymn with choir');
  assert.ok(lv(4, 'brass').level > 0.7 && lv(4, 'perc').style === 'grand', 'V: brassy and grand');
  assert.ok(lv(5, 'bells').level > 0.7 && lv(5, 'choir').style === 'high' && buildSpec({ scene: 'age', age: 5 }).mode === 'lydian', 'VI: bells and high choir');
  assert.ok(buildSpec({ scene: 'age', age: 2, godId: 'ares' }).meters.concat(buildSpec({ scene: 'age', age: 1, godId: 'ares' }).meters).includes('5/8'));
});

test('moods bend the spec: mode, tempo and layers', () => {
  const base = buildSpec({ scene: 'age', age: 3, godId: 'zeus', moods: {} });
  const m = (moods, extra = {}) => buildSpec({ scene: 'age', age: 3, godId: 'zeus', moods, ...extra });
  const wrath = m({ wrath: 1 });
  assert.equal(wrath.mode, 'phrygian'); assert.ok(wrath.urgent); assert.equal(wrath.roles.brass.style, 'stab'); assert.ok(wrath.roles.brass.level > 0.9);
  const grace = m({ grace: 1 });
  assert.equal(grace.mode, 'lydian'); assert.equal(grace.roles.choir.style, 'lift'); assert.ok(grace.roles.choir.level >= 0.7);
  const wonder = m({ wonder: 1 });
  assert.equal(wonder.roles.pluck.inst, 'harp'); assert.equal(wonder.roles.pluck.style, 'arp16');
  const storm = m({ storm: 1 });
  assert.ok(storm.roles.trem.level > 0.7); assert.equal(storm.roles.perc.style, 'storm'); assert.equal(storm.mode, 'dorian');
  const danger = m({ danger: 1 });
  assert.equal(danger.roles.perc.style, 'war'); assert.ok(danger.bpm > base.bpm); assert.equal(danger.roles.brass.inst, 'brass');
  const night = m({ night: 1 });
  assert.ok(night.bpm < base.bpm && night.roles.perc.level < base.roles.perc.level * 0.3 && night.dyn < base.dyn);
  const mourning = m({ mourning: 1 });
  assert.equal(mourning.mode, 'aeolian'); assert.equal(mourning.form, 'lament'); assert.equal(mourning.roles.melody.inst, 'cello'); assert.ok(mourning.roles.perc.level < 0.05);
  const doom = m({ doom: 1, mourning: 1 });
  assert.equal(doom.mode, 'phrygian'); assert.equal(doom.form, 'driving'); assert.equal(doom.roles.perc.style, 'doom'); assert.equal(doom.roles.choir.style, 'cluster'); assert.ok(doom.dyn > mourning.dyn);
  const chamber = m({}, { chamber: true });
  assert.ok(chamber.roles.pad.level < base.roles.pad.level * 0.3 && chamber.roles.choir.level < 0.25 && chamber.roles.pluck.level >= 0.6);
  assert.notEqual(chamber.key, base.key);
  assert.equal(new Set([base, wrath, grace, storm, mourning, doom].map((s) => s.key)).size, 6, 'moods that change mode or form change the phrase key');
});

test('the composer is deterministic: the same seed and specs give the same notes', () => {
  for (const sc of allScenes()) {
    const spec = buildSpec({ ...sc, godId: 'athena', moods: {} });
    const a = new Composer(1234), b = new Composer(1234), c = new Composer(99);
    let same = true, differs = false;
    for (let i = 0; i < 24; i++) {
      const x = a.nextBar(spec), y = b.nextBar(spec), z = c.nextBar(spec);
      if (JSON.stringify(x.events) !== JSON.stringify(y.events)) same = false;
      if (JSON.stringify(x.events) !== JSON.stringify(z.events)) differs = true;
    }
    assert.ok(same, 'same seed → same music');
    assert.ok(differs, 'different seed → different music');
  }
});

test('every scene, god and mood writes valid bars: in the mode, in range, in time', () => {
  const moodSets = [{}, ...MOODS.map((k) => ({ [k]: 1 })), { storm: 0.7, danger: 0.6, night: 1 }, { grace: 0.8, wonder: 0.9 }];
  let total = 0;
  for (const g of GODS) for (const sc of allScenes()) {
    const moods = moodSets[(total++) % moodSets.length];
    const spec = buildSpec({ ...sc, godId: g.id, moods, chamber: total % 7 === 0 });
    const comp = new Composer(total * 31 + 7);
    for (let i = 0; i < 16; i++) checkBar(comp.nextBar(spec), spec);
  }
  for (const moods of moodSets) {
    const spec = buildSpec({ scene: 'age', age: 4, godId: 'poseidon', moods });
    const comp = new Composer(5);
    let notes = 0;
    for (let i = 0; i < 32; i++) { const bar = comp.nextBar(spec); checkBar(bar, spec); notes += bar.events.length; }
    assert.ok(notes > 60, 'music is written');
  }
});

test('phrases: four bars, theme first, cadences on the tonic, form rotates through theme / episode / rest', () => {
  const spec = buildSpec({ scene: 'title', godId: 'zeus', moods: {} });
  const comp = new Composer(42);
  const kinds = [];
  for (let i = 0; i < 32; i++) {
    const bar = comp.nextBar(spec);
    assert.equal(bar.phraseBar, i % 4);
    assert.equal(bar.phraseStart, i % 4 === 0);
    if (bar.phraseStart) kinds.push(bar.phraseKind);
    if (bar.phraseBar === 3 && bar.closed) assert.equal(bar.root, 0, 'closed phrase ends on the tonic chord');
    if (bar.phraseBar === 3 && !bar.closed) assert.notEqual(bar.root, 0, 'open phrase ends away from the tonic');
  }
  assert.deepEqual(kinds, ['theme', 'theme', 'episode', 'episode', 'rest', 'theme2', 'theme2', 'episode']);
  // the first melody notes of the title are the theme's call: tonic, then the fifth above
  const c2 = new Composer(42), first = c2.nextBar(spec).events.filter((e) => e.role === 'melody');
  assert.equal((first[0].midi - spec.tonic) % 12, 0);
  assert.equal((first[1].midi - first[0].midi), 7);
  assert.ok(first[0].dur > first[1].dur * 2, 'long–short');
});

test('the theme is shared: every age opens with the same rising call in its own instrument', () => {
  for (let age = 1; age <= 5; age++) {
    const spec = buildSpec({ scene: 'age', age, godId: 'hera', moods: {} });
    const comp = new Composer(8);
    const mel = [];
    for (let i = 0; i < 4 && mel.length < 2; i++) mel.push(...comp.nextBar(spec).events.filter((e) => e.role === 'melody'));
    assert.ok(mel.length >= 2);
    assert.equal(mel[1].midi - mel[0].midi, 7, `age ${age} opens with the rising fifth`);
    assert.ok(mel[0].midi >= (REGISTER[mel[0].inst] ?? 40) && mel[0].midi < (REGISTER[mel[0].inst] ?? 40) + 12);
  }
});

test('a mood change restarts the phrase at once when urgent, otherwise on a two-bar boundary', () => {
  const calm = buildSpec({ scene: 'age', age: 3, godId: 'zeus', moods: {} });
  const wrath = buildSpec({ scene: 'age', age: 3, godId: 'zeus', moods: { wrath: 1 } });
  const night = buildSpec({ scene: 'age', age: 3, godId: 'zeus', moods: { night: 1 } });
  let comp = new Composer(3);
  comp.nextBar(calm);
  let bar = comp.nextBar(wrath);
  assert.ok(bar.phraseStart && bar.mode === 'phrygian', 'urgent change takes the very next bar');
  comp = new Composer(3);
  comp.nextBar(calm);
  bar = comp.nextBar(night);
  assert.ok(!bar.phraseStart, 'a gentle change waits');
  bar = comp.nextBar(night);
  assert.ok(bar.phraseStart, '… for the two-bar boundary');
});

test('polyphony stays orchestral, never absurd', () => {
  for (const moods of [{}, { doom: 1 }, { storm: 1, danger: 1, wrath: 1 }]) for (const sc of allScenes()) {
    const spec = buildSpec({ ...sc, godId: 'zeus', moods });
    const comp = new Composer(77);
    for (let i = 0; i < 16; i++) {
      const bar = comp.nextBar(spec);
      assert.ok(bar.events.length <= 140, `${spec.key}: ${bar.events.length} notes in one bar`);
      const sustained = bar.events.filter((e) => e.t < 0.05 && e.dur > bar.duration * 0.6).length;
      assert.ok(sustained <= 24, `${spec.key}: ${sustained} sustained voices at the bar line`);
    }
  }
});

test('stingers are in key, well-timed and of the right length', () => {
  const lengths = { fanfare: [5, 10], levelUp: [1.5, 4.5], triumph: [20, 40], elegy: [20, 40], lament: [10, 22] };
  for (const kind of Object.keys(lengths)) for (const tonic of [45, 50, 56]) for (const mode of Object.keys(MODES)) for (const age of [0, 3, 5]) for (const dark of [false, true]) {
    const s = stingers[kind]({ tonic, mode, age, dark });
    assert.ok(s.duration >= lengths[kind][0] && s.duration <= lengths[kind][1], `${kind} lasts ${s.duration}s`);
    assert.ok(s.events.length >= 10);
    for (const e of s.events) {
      assert.equal(e.role, 'stinger');
      assert.ok(KNOWN_INST.has(e.inst), e.inst);
      assert.ok(e.t >= 0 && e.t + 0.01 < s.duration && e.dur > 0 && e.vel > 0 && e.vel <= 1);
      if (!UNPITCHED.has(e.inst)) assert.ok(Number.isInteger(e.midi) && e.midi >= 28 && e.midi <= 104, `${kind} ${e.inst} ${e.midi}`);
    }
  }
  // the fanfare states the theme's call: tonic → fifth → … → octave
  const f = stingers.fanfare({ tonic: 50, mode: 'mixolydian', age: 4 }).events.filter((e) => e.inst === 'brass').sort((a, b) => a.t - b.t);
  assert.equal(f[1].midi - f[0].midi, 7);
  assert.equal(f[f.length - 1].midi - f[0].midi, 12);
  assert.ok(stingers.fanfare({ tonic: 50, mode: 'dorian', age: 0 }).events.some((e) => e.inst === 'aulos'), 'early ages use pipes, not brass');
});

test('night follows the sun; heats decay; mood targets read the world', () => {
  assert.equal(nightAmount(0), 1); assert.equal(nightAmount(0.5), 0); assert.equal(nightAmount(0.25), 0.5);
  assert.ok(nightAmount(0.9) > 0.99); assert.equal(nightAmount(0, 1), 0, 'Apollo can drive the night away');
  assert.ok(Math.abs(decay(1, 13, 13) - 0.5) < 1e-12);
  const calm = moodTargets({ dayPhase: 0.5, weatherKind: 'clear', civAlive: true });
  for (const m of MOODS) assert.equal(calm[m], 0, m);
  assert.equal(moodTargets({ dayPhase: 0.5, weatherKind: 'storm' }).storm, 1);
  assert.ok(moodTargets({ dayPhase: 0.5, atWar: true }).danger >= 0.75);
  assert.ok(moodTargets({ dayPhase: 0.5, ravagers: 2 }).danger >= 0.7);
  assert.equal(moodTargets({ dayPhase: 0.5, titan: true }).doom, 1);
  assert.equal(moodTargets({ dayPhase: 0.5, doomHazard: true }).doom, 1);
  assert.equal(moodTargets({ dayPhase: 0.5, civAlive: false }).mourning, 1);
  assert.equal(moodTargets({ dayPhase: 0.5, wrathHeat: 5 }).wrath, 1);
  for (const v of Object.values(moodTargets({ dayPhase: NaN, rain: NaN, lightning: undefined, raiders: 'x', grief: Infinity }))) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
});

test('the director turns events and state into a score spec', () => {
  const d = new Director();
  const state = {
    time: { dayPhase: 0.5 }, weather: { kind: 'clear', rain: 0, lightning: 0 }, civ: { age: 2, atWar: false, alive: true, stats: { pop: 40 } },
    god: { id: 'artemis', form: null }, people: [], creatures: [], hazards: [],
  };
  let spec = d.update(0.5, state, 'menu');
  assert.ok(spec.key.startsWith('title|'));
  spec = d.update(0.5, state, 'play');
  assert.ok(spec.key.startsWith('age2|'));
  for (let i = 0; i < 4; i++) d.onCast('lightning');
  for (let i = 0; i < 20; i++) spec = d.update(0.1, state, 'play');
  assert.ok(d.moods.wrath > 0.6, `wrath rises with destructive casts (${d.moods.wrath})`);
  assert.equal(spec.mode, 'phrygian');
  for (let i = 0; i < 900; i++) spec = d.update(0.1, state, 'play');
  assert.ok(d.moods.wrath < 0.05, 'and fades');
  for (let i = 0; i < 3; i++) d.onCast('heal');
  d.onPrayerAnswered();
  for (let i = 0; i < 30; i++) spec = d.update(0.1, state, 'play');
  assert.equal(spec.mode, 'lydian');
  state.creatures.push({ type: 'titan', alive: true, stance: 'ravage', owner: 'titan' });
  for (let i = 0; i < 60; i++) spec = d.update(0.1, state, 'play');
  assert.equal(spec.form, 'driving'); assert.ok(d.moods.doom > 0.9);
  state.creatures.length = 0; state.god.form = { kind: 'animal', type: 'stag', x: 0, z: 0 };
  for (let i = 0; i < 400; i++) spec = d.update(0.1, state, 'play');
  assert.ok(spec.chamber);
  for (let i = 0; i < 30; i++) d.onDeath(40);
  for (let i = 0; i < 80; i++) spec = d.update(0.1, state, 'play');
  assert.equal(spec.form, 'lament');
  // never throws on a broken or missing state
  assert.ok(new Director().update(0.016, null, 'play'));
  assert.ok(new Director().update(NaN, {}, undefined));
});
