// Render engine (render-world integration): 'auto' quality keeps adapting after its first probe — dynamic resolution
// first, then a lighter tier — without ever oscillating.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDynamicResolution } from '../../src/render/quality.js';

const run = (d, ms, seconds) => { const out = []; for (let t = 0; t < seconds * 1000; t += ms) { const r = d.sample(ms); if (r) out.push(r); } return out; };

test('dynamic resolution: steps down on slow frames, back up on fast ones, never below its floor', () => {
  const d = createDynamicResolution('high');
  assert.equal(d.scale, 1);
  const down = run(d, 40, 12); // 25 fps
  assert.ok(down.length >= 2 && down.every((c) => c.scale && c.scale < 1), JSON.stringify(down));
  const low = d.scale;
  assert.ok(low >= 0.55 && low < 0.9);
  assert.deepEqual(run(d, 24, 20), [], 'frames near the target change nothing (dead band)');
  const up = run(d, 9, 60);
  assert.ok(up.length >= 1 && up.every((c) => c.scale > low));
  assert.equal(d.scale, 1, 'back to full resolution once frames are fast');
  assert.deepEqual(run(d, 9, 30), [], 'nothing above full resolution');
});

test('dynamic resolution: a frame rate that stays awful at the smallest resolution drops one tier, and low is the floor', () => {
  const d = createDynamicResolution('medium');
  const changes = run(d, 80, 40); // 12 fps
  const tiers = changes.filter((c) => c.tier).map((c) => c.tier);
  assert.deepEqual(tiers, ['low'], JSON.stringify(changes));
  assert.equal(d.tier, 'low');
  assert.ok(d.scale >= 0.55);
  const more = run(d, 300, 60); // software rendering: stays on low, at the smallest resolution
  assert.ok(more.every((c) => !c.tier), 'never below low');
  assert.equal(d.scale, 0.55);
  d.setTier('high');
  assert.equal(d.scale, 1, 'a new tier starts at full resolution');
});

import { createAtmosphere, sunAngle } from '../../src/render/atmosphere.js';
import { daylightOf } from '../../src/sim/weather/seasons.js';

test('the sun on screen rises and sets when sim.api.daylight says, in every season', () => {
  const A = createAtmosphere();
  const w = { cloud: 0.2, rain: 0, snow: 0, fog: 0, storm: 0, darkness: 0, sunBoost: 0, ash: 0 };
  for (let s = 0; s < 4; s++) {
    const yf = (s + 0.5) / 4;
    // find the sim's sunrise: where its elevation term crosses zero (daylightOf = smoothstep(-0.18, 0.35, elevation))
    let simRise = 0;
    for (let p = 0.1; p < 0.5; p += 0.0005) { if (daylightOf({ dayPhase: p, season: s }) > 0.2677) { simRise = p; break; } } // = smoothstep(-0.18, 0.35, 0)
    assert.ok(Math.abs(sunAngle(simRise, yf)) < 0.02, `season ${s}: sun on the horizon at the sim's sunrise (${simRise.toFixed(3)})`);
    A.update(simRise + 0.03, yf, w, 0); assert.ok(A.sunDir.y > 0, `season ${s}: up just after sunrise`);
    A.update(simRise - 0.03, yf, w, 0); assert.ok(A.sunDir.y < 0, `season ${s}: down just before`);
    A.update(0.5, yf, w, 0); assert.ok(A.daylight > 0.9 && A.night < 0.1, `season ${s}: noon is day`);
    A.update(0.0, yf, w, 0); assert.ok(A.night > 0.9, `season ${s}: midnight is night`);
  }
});
