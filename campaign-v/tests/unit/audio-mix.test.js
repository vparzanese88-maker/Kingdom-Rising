// Mixer maths, generated wave material, the SFX map and the ambience level maths (pure parts of the sound engine).
import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG } from '../../src/core/rng.js';
import {
  dbToGain, gainToDb, velToGain, sliderToGain, approach, hearingRadius, attenuation, altitudeGain, groundNearness, panFor, thunderDelay,
  softClipCurve, RateLimiter, VoiceLedger, analyse, num,
} from '../../src/audio/mixmath.js';
import { whiteNoise, pinkNoise, brownNoise, makeLoop, karplusStrong, additiveTone, PARTIALS, metalNoise, crackle, impulseResponse, harmonicTable, estimatePitch } from '../../src/audio/wavegen.js';
import { SFX_META, SFX_IDS, CHANNEL_LOOPS, HAZARD_LOOPS, LOOP_GAIN, powerSfxId, beastSfxId, impactSfxId, isChannel, castWeight, metaFor } from '../../src/audio/sfxmap.js';
import { DESIGNS } from '../../src/audio/sfxdesigns.js';
import { BEDS } from '../../src/audio/beds.js';
import { INSTRUMENTS } from '../../src/audio/orchestra.js';
import { Composer } from '../../src/audio/composer.js';
import { buildSpec, MOODS } from '../../src/audio/palettes.js';
import { fanfare, levelUp, triumph, elegy, lament } from '../../src/audio/stingers.js';
import { ambienceLevels, coastFactor } from '../../src/audio/ambience.js';
import { POWERS } from '../../src/sim/data/powers.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

test('gain laws', () => {
  assert.ok(Math.abs(dbToGain(-6) - 0.501) < 0.001);
  assert.ok(Math.abs(gainToDb(dbToGain(-23.5)) + 23.5) < 1e-9);
  assert.equal(velToGain(0), 0); assert.ok(Math.abs(velToGain(1) - 1) < 1e-9);
  for (let v = 0.05; v < 1; v += 0.05) assert.ok(velToGain(v + 0.05) > velToGain(v), 'monotonic');
  assert.ok(gainToDb(velToGain(0.2)) > -32 && gainToDb(velToGain(0.2)) < -18, 'pianissimo is soft but present');
  assert.equal(sliderToGain(0), 0); assert.equal(sliderToGain(1), 1); assert.equal(sliderToGain(NaN), 0); assert.equal(sliderToGain(7), 1);
  assert.ok(sliderToGain(0.5) < 0.25);
  assert.equal(num('x', 3), 3); assert.equal(num(NaN, 1), 1); assert.equal(num(Infinity, 2), 2); assert.equal(num(5, 0), 5);
});

test('smoothing approaches its target without overshoot', () => {
  let v = 0;
  for (let i = 0; i < 100; i++) { const n = approach(v, 1, 0.016, 0.5); assert.ok(n > v && n <= 1); v = n; }
  assert.ok(v > 0.9);
  assert.equal(approach(0.3, 1, 0.1, 0), 1);
  assert.equal(approach(0.3, 1, -5, 1), 0.3);
});

test('spatialisation: distance, altitude and pan relative to the camera', () => {
  assert.ok(hearingRadius(2000) > hearingRadius(100));
  const R = hearingRadius(400);
  assert.equal(attenuation(0, R), 1);
  assert.ok(Math.abs(attenuation(R, R) - 0.5) < 1e-9);
  for (let d = 0; d < 5000; d += 100) assert.ok(attenuation(d + 100, R) < attenuation(d, R));
  assert.equal(attenuation(NaN, R), 1);
  assert.ok(altitudeGain(50) === 1 && altitudeGain(5000) >= 0.55 && altitudeGain(5000) < 0.6);
  assert.ok(groundNearness(30) === 1 && groundNearness(2000) === 0);
  // camera looking down −Z from the south: its right vector is +X
  assert.ok(panFor(300, 0, 1, 0, R) > 0.3, 'east is right');
  assert.ok(panFor(-300, 0, 1, 0, R) < -0.3, 'west is left');
  assert.equal(panFor(0, 500, 1, 0, R), 0, 'straight ahead is centred');
  assert.ok(Math.abs(panFor(1e6, 0, 1, 0, R)) <= 0.9, 'never hard-panned');
  assert.equal(panFor(300, 0, 0, 0, R), 0, 'a degenerate right vector centres the sound instead of blowing up');
  assert.equal(thunderDelay(0), 0);
  assert.ok(Math.abs(thunderDelay(343) - 1) < 1e-9);
  assert.equal(thunderDelay(1e6), 4.5);
});

test('soft clipper: transparent below the knee, never beyond the ceiling', () => {
  const c = softClipCurve(2049, 0.72, 0.98);
  let max = 0;
  for (let i = 0; i < c.length; i++) {
    const x = (i / (c.length - 1)) * 2 - 1;
    max = Math.max(max, Math.abs(c[i]));
    if (Math.abs(x) <= 0.72) assert.ok(Math.abs(c[i] - x) < 1e-6);
    if (i) assert.ok(c[i] >= c[i - 1], 'monotonic');
  }
  assert.ok(max < 0.98);
  assert.ok(Math.abs(c[0] + c[c.length - 1]) < 1e-6, 'symmetric');
});

test('rate limiter', () => {
  const r = new RateLimiter();
  assert.ok(r.ok('a', 0, 0.1)); assert.ok(!r.ok('a', 0.05, 0.1)); assert.ok(r.ok('b', 0.05, 0.1)); assert.ok(r.ok('a', 0.11, 0.1));
  r.reset(); assert.ok(r.ok('a', 0.12, 0.1));
});

test('voice ledger: hard cap, priority stealing, pruning', () => {
  const L = new VoiceLedger(4);
  const killed = [];
  const mk = (id, prio, start, end) => ({ id, prio, start, end, kill() { killed.push(id); } });
  for (let i = 0; i < 4; i++) { assert.ok(L.admit(0, 3)); L.add(mk('v' + i, i < 2 ? 1 : 5, i * 0.01, 10)); }
  assert.equal(L.activeAt(1), 4);
  assert.ok(!L.admit(1, 0), 'a lower-priority newcomer is dropped');
  assert.equal(L.dropped, 1);
  assert.ok(L.admit(1, 3), 'a higher-priority newcomer steals');
  assert.deepEqual(killed, ['v0'], 'the oldest of the lowest priority is stolen');
  L.add(mk('n', 3, 1, 2));
  assert.equal(L.size, 4);
  L.prune(11); assert.equal(L.size, 0);
  // look-ahead: voices scheduled in the future do not count now
  L.add(mk('f', 3, 5, 6));
  assert.equal(L.activeAt(1), 0); assert.equal(L.activeAt(5.5), 1);
  L.clear(0); assert.equal(L.size, 0);
});

test('noise generators: finite, bounded, coloured, loopable', () => {
  const rng = new RNG(1);
  const n = 32768;
  const spectrumTilt = (d) => { // ratio of low-band to high-band energy via a crude one-pole split
    let lp = 0, lo = 0, hi = 0;
    for (let i = 0; i < d.length; i++) { lp += 0.05 * (d[i] - lp); lo += lp * lp; hi += (d[i] - lp) * (d[i] - lp); }
    return lo / hi;
  };
  const w = whiteNoise(n, rng), p = pinkNoise(n, rng), b = brownNoise(n, rng);
  for (const d of [w, p, b]) { const a = analyse(d); assert.equal(a.bad, 0); assert.ok(a.peak <= 1 && a.rms > 0.05); }
  assert.ok(spectrumTilt(p) > spectrumTilt(w) * 3 && spectrumTilt(b) > spectrumTilt(p) * 1.8, 'white < pink < brown in low-end weight');
  const loop = makeLoop(w, 2048);
  assert.equal(loop.length, n - 2048);
  assert.ok(Math.abs(loop[0] - w[n - 2048]) < 1e-6, 'the loop start continues from the tail');
  assert.equal(analyse(loop).bad, 0);
});

test('Karplus-Strong strings are in tune (with the returned playback correction), decay, and never clip', () => {
  const rng = new RNG(4);
  for (const midi of [45, 57, 62, 69, 76, 81]) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const ks = karplusStrong({ freq, sr: 24000, seconds: 1.6, brightness: 0.7, pick: 0.15, t60: 2, rng });
    const a = analyse(ks.data);
    assert.equal(a.bad, 0); assert.ok(a.peak <= 0.91 && a.peak > 0.5);
    const measured = estimatePitch(ks.data, 24000, freq * 0.6, freq * 1.7, 2000, 8192);
    const cents = 1200 * Math.log2(measured / ks.baseFreq);
    assert.ok(Math.abs(cents) < 12, `string at ${freq.toFixed(1)} Hz: buffer pitch ${measured.toFixed(2)} vs baseFreq ${ks.baseFreq.toFixed(2)} (${cents.toFixed(1)} cents)`);
    assert.ok(Math.abs(1200 * Math.log2(ks.baseFreq / freq)) < 60, 'before correction it is within a quarter-tone');
    const head = analyse(ks.data.subarray(0, 6000)).rms, tail = analyse(ks.data.subarray(ks.data.length - 6000)).rms;
    assert.ok(tail < head * 0.5, 'the string decays');
    assert.ok(Math.abs(ks.data[ks.data.length - 1]) < 1e-3, 'the tail is faded');
  }
});

test('struck metal: bells, glass, chimes, gongs, anvils', () => {
  const rng = new RNG(6);
  for (const kind of Object.keys(PARTIALS)) {
    const d = additiveTone({ freq: 440, sr: 24000, seconds: 2, partials: PARTIALS[kind], t60: 2.5, rng, bloom: kind === 'gong' ? 0.4 : 0 });
    const a = analyse(d);
    assert.equal(a.bad, 0, kind); assert.ok(a.peak <= 0.91 && a.rms > 0.01, kind);
    assert.ok(Math.abs(d[0]) < 0.05, `${kind} starts without a click`);
    assert.ok(Math.abs(d[d.length - 1]) < 1e-3, `${kind} ends faded`);
    assert.ok(analyse(d.subarray(d.length - 4000)).rms < analyse(d.subarray(1000, 5000)).rms, `${kind} decays`);
  }
  // partials above Nyquist are skipped rather than aliased
  const hi = additiveTone({ freq: 5000, sr: 24000, seconds: 0.5, partials: PARTIALS.bell, t60: 1, rng });
  assert.equal(analyse(hi).bad, 0);
});

test('metal noise loops seamlessly; crackle is sparse; impulse responses decay and are stereo', () => {
  const rng = new RNG(8);
  const m = metalNoise({ sr: 24000, seconds: 0.5, rng, count: 24 });
  assert.equal(analyse(m).bad, 0);
  assert.ok(Math.abs(m[0] - (2 * m[m.length - 1] - m[m.length - 2])) < 0.2, 'the loop point is continuous');
  const c = crackle({ sr: 24000, seconds: 2, density: 10, rng });
  let quiet = 0;
  for (let i = 0; i < c.length; i++) if (Math.abs(c[i]) < 1e-4) quiet++;
  assert.ok(quiet > c.length * 0.6, 'mostly silence between snaps');
  assert.ok(analyse(c).peak > 0.5);
  for (const o of [{ seconds: 3, t60: 2.5, damping: 0.55, early: 12, earlySpan: 0.09, diffuse: 0.55 }, { seconds: 2.4, t60: 1.5, damping: 0.28, early: 5, earlySpan: 0.42, diffuse: 0.3 }]) {
    const [l, r] = impulseResponse({ sr: 24000, predelay: 0.02, rng, ...o });
    assert.equal(l.length, r.length);
    assert.equal(analyse(l).bad + analyse(r).bad, 0);
    assert.ok(analyse(l).peak <= 0.91);
    const early = analyse(l.subarray(0, 12000)).rms, late = analyse(l.subarray(l.length - 12000)).rms;
    assert.ok(late < early * 0.2, 'the tail decays');
    let diff = 0; for (let i = 0; i < l.length; i++) diff += Math.abs(l[i] - r[i]);
    assert.ok(diff / l.length > 1e-3, 'left and right are decorrelated');
    for (let i = 0; i < 400; i++) assert.equal(l[i], 0, 'predelay is silent');
  }
});

test('harmonic tables: the timbres differ the way the instruments do', () => {
  const brightness = (kind) => { const a = harmonicTable(kind, 32); let hi = 0, all = 0; for (let i = 0; i < 32; i++) { all += a[i] * a[i]; if (i >= 6) hi += a[i] * a[i]; } return hi / all; };
  assert.ok(brightness('brassy') > brightness('horn') * 3);
  assert.ok(brightness('string') > brightness('flute') * 5);
  const reed = harmonicTable('reed', 16);
  assert.ok(reed[2] > reed[1] * 1.2 && reed[4] > reed[3], 'the reed is hollow: odd harmonics dominate');
  for (const k of ['string', 'horn', 'brassy', 'flute', 'reed', 'voice']) for (const v of harmonicTable(k, 32)) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1.5);
});

test('every power, creature, impact and UI sound has both a mix entry and a synthesis design', () => {
  for (const p of POWERS) {
    const id = powerSfxId(p.id);
    assert.equal(id, 'power:' + p.id);
    assert.ok(SFX_META[id], `meta for ${id}`);
    assert.equal(typeof DESIGNS[id], 'function', `design for ${id}`);
    if (p.god) { assert.equal(SFX_META[id].prio, 9); assert.ok(SFX_META[id].caption.includes(p.name)); }
    assert.equal(!!SFX_META[id].global, p.target === 'none');
    assert.equal(isChannel(p.id), p.mode === 'channel', `${p.id}: channelled powers loop`);
  }
  assert.equal(new Set(POWERS.map((p) => DESIGNS['power:' + p.id])).size, POWERS.length, 'every power has its own design');
  for (const c of CREATURES) { assert.equal(beastSfxId(c.id), 'beast:' + c.id); assert.equal(typeof DESIGNS['beast:' + c.id], 'function', `call for ${c.id}`); }
  assert.equal(beastSfxId('unknown-thing'), 'beast:generic');
  assert.equal(impactSfxId('meteor'), 'impact:meteor'); assert.equal(impactSfxId('???'), 'impact:generic');
  assert.equal(powerSfxId('nope'), null); assert.equal(metaFor('nope'), null);
  for (const id of SFX_IDS) {
    assert.equal(typeof DESIGNS[id], 'function', `design for ${id}`);
    const m = SFX_META[id];
    assert.ok(m.prio >= 1 && m.prio <= 9 && m.gain > 0 && m.gain <= 1.2 && m.min > 0 && m.far >= 1 && m.send >= 0 && m.send <= 1 && m.floor >= 0 && m.floor <= 1, id);
  }
  for (const id of Object.keys(DESIGNS)) assert.ok(SFX_META[id], `mix entry for design ${id}`);
  for (const id of ['ui:hover', 'ui:click', 'ui:open', 'ui:close', 'ui:error', 'ui:save']) assert.ok(SFX_META[id] && SFX_META[id].ui, id);
});

test('loops: channelled powers and hazards map to beds that exist', () => {
  for (const [power, bed] of Object.entries(CHANNEL_LOOPS)) { assert.ok(POWERS.find((p) => p.id === power && p.mode === 'channel'), power); assert.ok(BEDS[bed] && LOOP_GAIN[bed] > 0); }
  for (const [kind, [bed, gain]] of Object.entries(HAZARD_LOOPS)) { assert.ok(BEDS[bed], `${kind} → ${bed}`); assert.ok(LOOP_GAIN[bed] > 0 && gain > 0); }
  for (const kind of ['fire', 'tornado', 'quake', 'volcano', 'miasma', 'whirlpool', 'wave', 'flood', 'worldend', 'deluge']) assert.ok(HAZARD_LOOPS[kind] || kind === 'fire', kind);
  for (const k of ['wind', 'sea', 'rain', 'fire', 'city', 'aether', 'presence', 'crickets']) assert.equal(typeof BEDS[k], 'function');
});

test('cast weights push the right mood track', () => {
  assert.deepEqual(castWeight('lightning')[0], 'wrath');
  assert.deepEqual(castWeight('heal')[0], 'grace');
  assert.deepEqual(castWeight('raise')[0], 'wonder');
  assert.ok(castWeight('world_end')[1] > castWeight('sig_zeus')[1] && castWeight('sig_zeus')[1] > castWeight('quake')[1] && castWeight('quake')[1] > castWeight('lightning')[1]);
  assert.deepEqual(castWeight('nope'), ['wonder', 0]);
});

test('ambience levels follow the world', () => {
  const base = { alt: 0.1, ground: 0.9, night: 0, rain: 0, wind: 3, storm: 0, coast: 0, fire: 0, onLand: true, pop: 0, cityNear: 0, age: 0, camDist: 150, temp: 18, snow: 0 };
  const day = ambienceLevels(base);
  assert.ok(day.birds > 0.7 && day.crickets === 0 && day.owls === 0 && day.sea === 0 && day.rain === 0 && day.city === 0 && day.presence === 0);
  const night = ambienceLevels({ ...base, night: 1 });
  assert.ok(night.birds === 0 && night.crickets > 0.7 && night.owls > 0.7);
  const high = ambienceLevels({ ...base, alt: 1, ground: 0, camDist: 2300, wind: 3 });
  assert.ok(high.birds === 0 && high.wind > day.wind && high.presence > 0.9, 'from the heavens: wind and the god\'s own presence');
  assert.ok(ambienceLevels({ ...base, wind: 18 }).wind > day.wind * 2);
  assert.ok(ambienceLevels({ ...base, storm: 1 }).wind > day.wind + 0.2);
  const rain = ambienceLevels({ ...base, rain: 1 });
  assert.ok(rain.rain === 1 && rain.heavy > 0.99 && rain.birds === 0);
  assert.ok(ambienceLevels({ ...base, rain: 0.4 }).heavy === 0);
  assert.ok(ambienceLevels({ ...base, coast: 1 }).sea > 0.9 && ambienceLevels({ ...base, coast: 1, alt: 1 }).sea < 0.45);
  const city = ambienceLevels({ ...base, pop: 400, cityNear: 1 });
  assert.ok(city.city > 0.8 && ambienceLevels({ ...base, pop: 400, cityNear: 1, night: 1 }).city < city.city * 0.5 && ambienceLevels({ ...base, pop: 20, cityNear: 1 }).city < city.city * 0.4);
  assert.ok(ambienceLevels({ ...base, age: 5, cityNear: 1 }).aether > 0.5 && day.aether === 0);
  assert.ok(ambienceLevels({ ...base, onLand: false }).birds < 0.2);
  assert.ok(ambienceLevels({ ...base, temp: -3 }).birds < day.birds * 0.3);
  for (const v of Object.values(ambienceLevels({ alt: NaN, ground: 5, night: -2, rain: 9, wind: NaN, storm: 3, coast: 7, fire: 9, pop: 1e9, cityNear: 4, age: 9, camDist: 1e9, temp: NaN, snow: NaN }))) assert.ok(v >= 0 && v <= 1);
});

test('coast factor: silent inland, loud on the shoreline, a soft swell at sea', () => {
  const world = generateWorld(7);
  // walk east from the centre until the sea
  let shoreX = null;
  for (let x = 0; x < 1500; x += 8) if (heightAt(world, x, 0) <= 0) { shoreX = x; break; }
  assert.ok(shoreX !== null);
  let inland = null;
  for (let x = 0; x < shoreX - 300; x += 40) { let dry = true; for (let a = 0; a < 6.28; a += 0.4) for (const r of [60, 120]) if (heightAt(world, x + Math.cos(a) * r, Math.sin(a) * r) <= 0.2) dry = false; if (dry) { inland = x; break; } }
  if (inland !== null) assert.equal(coastFactor(world, inland, 0, 120), 0, 'no surf far from water');
  assert.ok(coastFactor(world, shoreX, 0, 120) > 0.6, 'the shoreline roars');
  const open = coastFactor(world, 1500, 1500, 120);
  assert.ok(open > 0.2 && open < 0.5, 'open sea is a soft swell');
  assert.equal(coastFactor(null, 0, 0, 100), 0);
  assert.equal(coastFactor({}, 0, 0, 100), 0);
});

test('everything the composer and the stingers write is playable by the orchestra', () => {
  const known = new Set(INSTRUMENTS);
  assert.ok(known.size >= 18);
  const used = new Set();
  const scenes = [{ scene: 'title' }, ...[0, 1, 2, 3, 4, 5].map((age) => ({ scene: 'age', age }))];
  for (const base of scenes) for (const mood of [null, ...MOODS]) for (const godId of ['zeus', 'hades', 'apollo', 'artemis', 'ares', 'aphrodite']) {
    const c = new Composer(5);
    const spec = buildSpec({ ...base, godId, moods: mood ? { [mood]: 1 } : {}, chamber: mood === 'peace' });
    for (let b = 0; b < 8; b++) for (const e of c.nextBar(spec).events) { used.add(e.inst); assert.ok(known.has(e.inst), `${e.inst} (${e.role}) has no section`); }
  }
  const st = { tonic: 50, mode: 'dorian', age: 3 };
  for (const s of [fanfare(st), levelUp(st), triumph(st), triumph({ ...st, dark: true }), elegy(st), lament(st)]) for (const e of s.events) { used.add(e.inst); assert.ok(known.has(e.inst), `stinger instrument ${e.inst}`); }
  for (const inst of INSTRUMENTS) assert.ok(used.has(inst), `${inst} is never written for`);
});
