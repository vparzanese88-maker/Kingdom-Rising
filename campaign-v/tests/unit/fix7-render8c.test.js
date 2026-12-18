// Fix wave 7 (render 8), third pass: a fire at night keeps its colour.
//   · the grade's moonlight colour drain (post.js) is scotopic: it gives way on what is bright at night (a fire, the
//     ground and walls it lights), which it had washed toward a pale blue-grey;
//   · the flame's night gain is lower and its cooler outer body keeps some brightness of its own (fx/hearths.js), so
//     the red-orange tips read beside a yellow-white heart instead of the whole flame burning out pale peach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flameGain } from '../../src/render/fx/hearths.js';

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

test('the moonlight drain of the grade gives way with luminance (fires and firelit ground keep colour)', () => {
  const src = readFileSync(new URL('../../src/render/post.js', import.meta.url), 'utf8');
  const m = src.match(/c = mix\( c, l \* vec3\( 0\.78, 0\.92, 1\.22 \), 0\.22 \* uNight \* \( 1\.0 - smoothstep\( ([\d.]+), ([\d.]+), l \) \) \);/);
  assert.ok(m, 'the drain is weighted by (1 - smoothstep(a, b, l))');
  const a = Number(m[1]), b = Number(m[2]);
  assert.ok(a > 0.1 && a < b && b <= 0.6, `range ${a}..${b}`);
  const w = (l) => 0.22 * (1 - smoothstep(a, b, l));
  assert.ok(Math.abs(w(0.05) - 0.22) < 1e-9, 'moonlit ground (dark) is drained as before');
  assert.equal(w(0.7), 0, 'a flame (bright) is not drained');
  assert.equal((src.match(/0\.22 \* uNight/g) || []).length, 1, 'one drain only');
});

test('the night flame gain leaves room under the filmic tone map', () => {
  const day = flameGain(0, 0.8), night = flameGain(1, 1.75);
  assert.ok(Math.abs(day - 1.4) < 1e-9, 'the day flame is unchanged');
  assert.ok(night * 1.75 <= 0.5, `after the night exposure the flame's gain is at most 0.5 (${(night * 1.75).toFixed(3)})`);
  assert.ok(night * 1.75 >= 0.35, 'and still bright enough to read as a fire');
  // dusk: monotone between day and night
  let prev = Infinity;
  for (let n = 0; n <= 1.0001; n += 0.05) { const g = flameGain(n, 1); assert.ok(g <= prev + 1e-12); prev = g; }
});

test('the flame keeps the cooler outer body bright enough to show its red-orange tips', () => {
  const src = readFileSync(new URL('../../src/render/fx/hearths.js', import.meta.url), 'utf8');
  const m = src.match(/col \*= I \* \(([\d.]+) \+ ([\d.]+) \* heat\);/);
  assert.ok(m, 'brightness ramp found');
  const lo = Number(m[1]), hi = Number(m[2]);
  assert.ok(lo >= 0.4, 'the cool outer flame (heat 0) keeps at least 0.4 of its brightness');
  assert.ok(lo / (lo + hi) >= 0.3, 'tips at least 30 % as bright as the heart');
});
