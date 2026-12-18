// Render engine core — the pure-JS parts: procedural texture synthesis, quality presets, the atmosphere model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEXTURE_NAMES, TEXTURE_DEFS, synthTexture, synthNoiseTile } from '../../src/render/textures.js';
import { QUALITY_PRESETS, QUALITY_NAMES, getPreset, isQualityName, createAutoQuality } from '../../src/render/quality.js';
import { createAtmosphere } from '../../src/render/atmosphere.js';

test('the material library covers every name of the util.js fallback table', () => {
  const src = fs.readFileSync(new URL('../../src/render/util.js', import.meta.url), 'utf8');
  const table = src.slice(src.indexOf('const FALLBACK = {'), src.indexOf('};', src.indexOf('const FALLBACK = {')));
  const names = [...table.matchAll(/([a-z_]+): \[0x/g)].map((m) => m[1]);
  assert.ok(names.length >= 39, 'parsed the fallback table');
  for (const n of names) assert.ok(TEXTURE_NAMES.includes(n), 'texture for ' + n);
  for (const n of TEXTURE_NAMES) assert.ok(TEXTURE_DEFS[n].tile > 0, n + ' has a tile size in metres');
});

test('texture synthesis returns well-formed, tileable PBR maps', () => {
  for (const name of ['marble', 'bronze', 'lava', 'thatch']) {
    const t = synthTexture(name, 0.4);
    const px = t.size * t.size;
    assert.equal(t.albedo.length, px * 4);
    assert.equal(t.normal.length, px * 4);
    assert.equal(t.orm.length, px * t.ormChannels);
    assert.equal(t.mean.length, 3);
    for (const c of t.mean) assert.ok(c >= 0 && c <= 1 && Number.isFinite(c));
    assert.ok(t.k > 0 && t.rough >= 0 && t.rough <= 1);
    // normals point out of the surface and albedo is not degenerate
    let minZ = 255, lo = 255, hi = 0;
    for (let i = 0; i < px; i++) { minZ = Math.min(minZ, t.normal[i * 4 + 2]); lo = Math.min(lo, t.albedo[i * 4 + 1]); hi = Math.max(hi, t.albedo[i * 4 + 1]); }
    assert.ok(minZ > 127, name + ' normals face outward');
    assert.ok(hi > lo, name + ' albedo has detail');
    // tileable: the seam between the last and first column is no rougher than the interior
    const S = t.size; let seam = 0, inner = 0;
    for (let y = 0; y < S; y++) {
      seam += Math.abs(t.albedo[(y * S + S - 1) * 4 + 1] - t.albedo[(y * S) * 4 + 1]);
      inner += Math.abs(t.albedo[(y * S + (S >> 1)) * 4 + 1] - t.albedo[(y * S + (S >> 1) + 1) * 4 + 1]);
    }
    assert.ok(seam <= inner * 4 + S * 6, name + ' tiles horizontally');
  }
  assert.ok(synthTexture('lava', 0.4).emissive, 'lava glows');
  assert.equal(synthTexture('gold', 0.4).ormChannels, 4, 'metals carry a metalness channel');
});

test('the shared noise tile is RGBA and spans a useful range in every channel', () => {
  const n = synthNoiseTile(64);
  assert.equal(n.length, 64 * 64 * 4);
  for (let c = 0; c < 4; c++) {
    let lo = 255, hi = 0;
    for (let i = c; i < n.length; i += 4) { lo = Math.min(lo, n[i]); hi = Math.max(hi, n[i]); }
    assert.ok(hi - lo > 120, 'channel ' + c + ' range ' + (hi - lo));
  }
});

test('quality presets scale monotonically and resolve safely', () => {
  assert.deepEqual(QUALITY_NAMES, ['low', 'medium', 'high', 'ultra']);
  const keys = Object.keys(QUALITY_PRESETS.low);
  for (const n of QUALITY_NAMES) assert.deepEqual(Object.keys(QUALITY_PRESETS[n]), keys, n + ' has the same knobs');
  for (const k of ['pixelRatio', 'shadowSize', 'cascades', 'cloudSteps', 'treeDensity', 'particles', 'viewDistance']) {
    for (let i = 1; i < QUALITY_NAMES.length; i++) assert.ok(QUALITY_PRESETS[QUALITY_NAMES[i]][k] >= QUALITY_PRESETS[QUALITY_NAMES[i - 1]][k], k + ' never drops with quality');
  }
  assert.equal(getPreset('nonsense').name, 'medium');
  assert.equal(getPreset('ultra').name, 'ultra');
  assert.ok(isQualityName('low') && !isQualityName('auto') && !isQualityName('toString'));
});

test('auto quality settles once: down on slow frames, staying put on fast ones', () => {
  const gl = { getExtension: () => null, getParameter: () => 'Some GPU', RENDERER: 1 };
  const slow = createAutoQuality(gl);
  assert.equal(slow.initial, 'high');
  let got = null;
  for (let i = 0; i < 400 && !got; i++) got = slow.sample(26);
  assert.equal(got, 'medium');
  assert.ok(slow.settled);
  assert.equal(slow.sample(80), null, 'never flip-flops afterwards');
  const fast = createAutoQuality(gl);
  for (let i = 0; i < 400; i++) assert.equal(fast.sample(12), null);
  assert.ok(fast.settled);
  const soft = createAutoQuality({ getExtension: () => null, getParameter: () => 'Google SwiftShader', RENDERER: 1 });
  assert.equal(soft.initial, 'low');
});

test('atmosphere: finite, sensibly ordered light through a whole day and every weather', () => {
  const A = createAtmosphere();
  const clear = { cloud: 0.2, rain: 0, snow: 0, fog: 0, storm: 0, darkness: 0, sunBoost: 0, ash: 0 };
  const storm = { cloud: 1, rain: 0.9, snow: 0, fog: 0.1, storm: 1, darkness: 0, sunBoost: 0, ash: 0 };
  const out = [0, 0, 0];
  for (const w of [clear, storm, { ...clear, darkness: 1 }, { ...clear, sunBoost: 1 }, { ...clear, fog: 1 }]) {
    for (let i = 0; i < 48; i++) {
      A.update(i / 48, 0.3, w, i % 7 === 0 ? 1 : 0);
      for (const v of [A.keyIntensity, A.exposure, A.fogDensity, A.fogAerial, A.night, A.daylight, ...A.keyColor.toArray(), ...A.hemiSky.toArray(), ...A.hemiGround.toArray(), ...A.fogColor.toArray(), ...A.fogSunColor.toArray(), ...A.cloudSun.toArray(), ...A.mistColor.toArray()]) {
        assert.ok(Number.isFinite(v) && v >= 0, 'finite, non-negative at phase ' + i / 48);
      }
      assert.ok(A.keyDir.y > 0, 'the key light never shines from below');
      assert.ok(Math.abs(A.keyDir.length() - 1) < 1e-6);
      A.skyRadiance(0, 1, 0, out);
      assert.ok(out.every((v) => Number.isFinite(v) && v >= 0));
    }
  }
  A.update(0.5, 0.3, clear, 0);
  const noon = { key: A.keyIntensity, sky: A.hemiSky.g, exp: A.exposure };
  assert.ok(!A.keyIsMoon && A.night === 0 && A.sunDir.y > 0.6);
  A.skyRadiance(0, 1, 0, out);
  assert.ok(out[2] > out[1] && out[1] > out[0], 'the noon zenith is blue');
  A.update(0.0, 0.3, clear, 0);
  assert.ok(A.keyIsMoon && A.night === 1);
  assert.ok(A.keyIntensity < noon.key * 0.2 && A.keyIntensity > 0, 'moonlight is dim but present');
  assert.ok(A.hemiSky.g < noon.sky * 0.3 && A.hemiSky.g > 0.02, 'nights keep a readable ambient floor');
  assert.ok(A.exposure > noon.exp, 'eyes open up at night');
  A.update(0.5, 0.3, storm, 0);
  assert.ok(A.keyIntensity < noon.key * 0.7 && A.hemiSky.g < noon.sky, 'storms darken the day');
  A.update(0.745, 0.3, clear, 0);
  assert.ok(A.keyColor.r > A.keyColor.b * 1.5, 'the low sun is warm');
});
