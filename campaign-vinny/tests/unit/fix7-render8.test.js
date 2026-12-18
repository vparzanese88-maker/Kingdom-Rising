// Fix wave 7 (render 8), from the final release audit:
//   H1 the 'low' preset's far tree crowns: a lighter 18-triangle crown that still has a lumpy, leaf-rimmed canopy, and
//      fewer, wider crowns far out (soft fade, canopy area kept), so the high divine views fit the 0.5 M budget again;
//   H2 the drawn weather follows the simulation in REAL time (game.realDt), so a god's Gentle Rain shows within a few
//      seconds even at 1 fps, and stays smooth at 60 fps;
//   H3 live hearth fires: models mark their flames (Kit.flame) instead of modelling flat cones, and the fx module draws
//      them with flame tongues, embers and firelight (pure parts tested here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, buildTreeModel, buildFarCrown, buildFarShadow, FAR_CROWN_SEG, FAR_CROWN_SEG_LOW } from '../../src/render/vegetation/treeModels.js';
import { CROWN_THIN, crownKeep, crownFadeScale, crownGrow } from '../../src/render/vegetation/trees.js';
import { easeDt, easeWeather, EASE_MAX_DT } from '../../src/render/easing.js';
import { Kit, FLAME } from '../../src/render/structures/kit.js';
import { getModel, getRuin } from '../../src/render/structures/models/index.js';
import { firelight, flameReach, flicker, TONGUES, MAX_FLAMES } from '../../src/render/fx/hearths.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ── H1 ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('H1: the low crown is 18 triangles and still a lumpy canopy with a leafy rim and a trunk (no hexagon)', () => {
  assert.equal(FAR_CROWN_SEG, 7);
  assert.equal(FAR_CROWN_SEG_LOW, 5);
  for (const kind of KINDS) {
    if (kind === 'crystal') continue;
    const m = buildTreeModel(kind);
    const lo = buildFarCrown(m.far, [0.05, 0.08, 0.035], kind, FAR_CROWN_SEG_LOW), hi = buildFarCrown(m.far, [0.05, 0.08, 0.035], kind);
    assert.equal(tris(lo), 18, `${kind}: low crown triangles`);
    assert.equal(tris(hi), 24, `${kind}: the other presets keep the 24-triangle crown`);
    assert.ok(tris(lo) > tris(buildFarShadow(m.far)), `${kind}: more than the 12-triangle hexagonal shadow crown`);
    const p = lo.attributes.position, w = lo.attributes.aSway, uv = lo.attributes.uv;
    let solid = 0, leaf = 0, wood = 0, minY = Infinity;
    const rim = [];
    for (let i = 0; i < p.count; i++) {
      const f = w.getW(i);
      if (f === 0.5) solid++; else if (f === 1) leaf++; else if (f === 0.25) wood++;
      minY = Math.min(minY, p.getY(i));
      // the outer leaf row sits at the bottom of whichever atlas tile it uses (uv.y 0.004 or 0.504)
      if (f === 1 && uv.getY(i) % 0.5 < 0.01) rim.push(Math.hypot(p.getX(i), p.getZ(i)));
    }
    assert.ok(solid >= 6 && leaf >= 10 && wood >= 4, `${kind}: cap, leafy skirt, trunk (${solid}/${leaf}/${wood})`);
    assert.ok(minY < 0, `${kind}: the trunk reaches into the ground`);
    assert.ok(Math.max(...rim) / Math.min(...rim) > 1.05, `${kind}: an irregular, leaf-tipped rim`);
    const again = buildFarCrown(m.far, [0.05, 0.08, 0.035], kind, FAR_CROWN_SEG_LOW);
    assert.deepEqual(Array.from(again.attributes.position.array), Array.from(p.array), `${kind}: deterministic`);
  }
});

test('H1: only low thins its distant crowns, smoothly, and the crowns kept grow to keep the canopy', () => {
  assert.deepEqual(Object.keys(CROWN_THIN), ['low']);
  const T = CROWN_THIN.low;
  assert.equal(crownKeep(T[0] - 1, T), 1);
  assert.equal(crownKeep(5000, null), 1, 'no thinning without a preset entry');
  assert.ok(Math.abs(crownKeep(T[1], T) - T[2]) < 1e-9 && Math.abs(crownKeep(9000, T) - T[2]) < 1e-9);
  let prev = 1;
  for (let d = T[0]; d <= T[1] + 200; d += 10) { const k = crownKeep(d, T); assert.ok(k <= prev + 1e-12 && prev - k < 0.02, `smooth and falling at ${d} m`); prev = k; }
  // soft fade: a crown shrinks to nothing as the threshold reaches its hash, no pop
  assert.equal(crownFadeScale(0.5, 0.4), 0);
  assert.equal(crownFadeScale(0.1, 0.4), 1);
  assert.ok(crownFadeScale(0.39, 0.4) < 0.2 && crownFadeScale(0.39, 0.4) > 0);
  let p = 1;
  for (let f = 0; f <= 0.4; f += 0.002) { const s = crownFadeScale(f, 0.4); assert.ok(s <= p + 1e-12 && p - s < 0.08); p = s; }
  // canopy area kept: share × grow² stays 1 until the grow cap
  for (const share of [1, 0.8, 0.6, 0.52]) assert.ok(Math.abs(share * crownGrow(share) ** 2 - 1) < 1e-9, `area at share ${share}`);
  assert.ok(crownGrow(0.1) <= 1.4 + 1e-9, 'never balloons');
});

test('H1: at the high divine view (crowns 1000–2600 m out) low draws well under 0.8 of the old crown triangles', () => {
  // crowns spread evenly over the distances that view shows, every one of them kept by the far thinning before
  let before = 0, after = 0;
  const N = 4000, T = CROWN_THIN.low;
  for (let i = 0; i < N; i++) {
    const d = 1000 + (1600 * i) / N, frac = ((i * 0.6180339887) % 1) * 0.33; // hashes below the far thinning's 0.33 keep
    before += 24;
    const kk = 0.33 * crownKeep(d, T);
    if (frac <= kk && crownFadeScale(frac, kk) > 0) after += 18;
  }
  assert.ok(after / before < 0.5, `crown triangles kept: ${(after / before).toFixed(2)} (≈ 96 k → < 48 k)`);
});

// ── H2 ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('H2: the weather eases over the real frame time, capped', () => {
  assert.equal(easeDt(0.016, 0.016), 0.016);
  assert.equal(easeDt(0.1, 1.0), 1.0, 'a 1 s frame eases by 1 s, not by the 0.1 s clamp');
  assert.equal(easeDt(0.1, 30), EASE_MAX_DT, 'a tab back from the background is capped');
  assert.equal(easeDt(0.05, undefined), 0.05);
  assert.equal(easeDt(0.05, NaN), 0.05);
  assert.equal(easeDt(0.05, 0.01), 0.05, 'never less than the frame was given');
});

function rainWorld() {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  sim.debug.unlockAll();
  for (let i = 0; i < 40; i++) sim.step(0.25);
  sim.state.weather.frontUntil = sim.state.time.t + 1000;
  return sim;
}
const freshWs = () => ({ cloud: 0.25, rain: 0, snow: 0, fog: 0, storm: 0, darkness: 0, sunBoost: 0, ash: 0, wetness: 0, snowCover: 0, wind: 3, wx: 1, wz: 0 });

test('H2: at 1 fps the drawn rain keeps pace with the sim\'s Gentle Rain (it lagged at 0.26 after 15 s)', () => {
  const sim = rainWorld(), w = sim.state.weather;
  const ws = easeWeather(freshWs(), w, 0, true);
  const old = easeWeather(freshWs(), w, 0, true);
  assert.ok(ws.rain < 0.01);
  assert.equal(sim.castPower('rain').ok, true);
  for (let f = 1; f <= 15; f++) {
    sim.step(0.25);                                   // at 1 fps the sim advances its 0.25 s cap per frame (core/loop.js)
    easeWeather(ws, w, easeDt(0.1, 1.0));             // the frame's real second
    easeWeather(old, w, 0.1);                         // what the clamped frame time did
    // from the moment the sim's rain is falling, the drawn rain is never more than about one frame behind it
    if (w.rain > 0.15) assert.ok(ws.rain > 0.75 * w.rain, `frame ${f}: drawn ${ws.rain.toFixed(3)} vs sim ${w.rain.toFixed(3)}`);
  }
  assert.ok(ws.rain > 0.9 * w.rain && ws.rain > 0.35, `drawn ${ws.rain.toFixed(2)} follows the sim's ${w.rain.toFixed(2)}`);
  assert.ok(old.rain < 0.5 * ws.rain, `the old clamped easing lagged: ${old.rain.toFixed(2)}`);
  assert.ok(ws.cloud > 0.6, `the sky clouded over: ${ws.cloud.toFixed(2)}`);
});

test('H2: at 60 fps the drawn weather still moves smoothly (small steps per frame)', () => {
  const sim = rainWorld(), w = sim.state.weather;
  const ws = easeWeather(freshWs(), w, 0, true);
  sim.castPower('rain');
  let maxStep = 0;
  for (let f = 0; f < 600; f++) {
    if (f % 15 === 0) sim.step(0.25);
    const before = ws.rain;
    easeWeather(ws, w, easeDt(1 / 60, 1 / 60));
    maxStep = Math.max(maxStep, Math.abs(ws.rain - before));
  }
  assert.ok(maxStep < 0.02, `largest change in one frame: ${maxStep.toFixed(4)}`);
  assert.ok(ws.rain > 0.3, `raining after 10 s: ${ws.rain.toFixed(2)}`);
});

// ── H3 ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('H3: Kit.flame records live flames in model space (through the transform stack), not as geometry', () => {
  const k = new Kit(1, 0);
  k.push(10, 2, -4, Math.PI / 2, 0, 0, 2);
  k.flame(1, 0.5, 0, 1.5, FLAME.BRAZIER);
  k.pop();
  k.flame(0, 0.2, 0, 3, FLAME.HEARTH);
  const m = k.build();
  assert.equal(m.groups.length, 0, 'a flame is no geometry');
  assert.equal(m.fires.length, 10);
  const [x, y, z, s, kind] = m.fires.slice(0, 5);
  assert.ok(Math.abs(x - 10) < 1e-5 && Math.abs(y - 3) < 1e-5 && Math.abs(z - -6) < 1e-5, `transformed base ${x},${y},${z}`);
  assert.ok(Math.abs(s - 3) < 1e-6 && kind === FLAME.BRAZIER, 'scaled with the stack');
  assert.equal(m.fires[9], FLAME.HEARTH);
  assert.equal(new Kit(1, 0).build().fires, null);
});

test('H3: the great hearth and braziers mark live flames; no flat flame cones are modelled any more', () => {
  const hearth = getModel('campfire', 0, 0);
  assert.ok(hearth.fires && hearth.fires[4] === FLAME.HEARTH && hearth.fires[3] >= 2, 'the hearth has a hearth flame');
  assert.ok(!hearth.groups.some((g) => g.anim && g.anim.flicker), 'no flickering cone group');
  for (const lod of [0, 1, 2]) assert.ok(getModel('campfire', 0, lod).fires, `the hearth burns at LOD ${lod}`);
  // the hearth's logs glow where they burn, and its coal bed: heat shown on the wood itself
  assert.ok(hearth.groups.some((g) => g.parts.some((p) => p.mat === 'fire')), 'glowing coals and log ends');
  // braziers in the market's corners, the signal fire of a watchtower, the lighthouse lantern
  for (const type of ['market', 'watchtower', 'lighthouse', 'great_temple']) {
    const m = getModel(type, 0, 0);
    assert.ok(m.fires && m.fires.length >= 5, `${type} has live flames`);
    for (let j = 0; j < m.fires.length; j += 5) assert.ok(m.fires[j + 3] > 0.2 && Number.isFinite(m.fires[j] + m.fires[j + 1] + m.fires[j + 2]), `${type}: a sized flame`);
  }
  assert.ok(!getRuin('campfire', 0).fires, 'a ruin has no fire');
});

test('H3: firelight lights 15–25 m round the great hearth at night, a brazier only its corner; it flickers', () => {
  const h = firelight(FLAME.HEARTH, 3), b = firelight(FLAME.BRAZIER, 1);
  assert.ok(h.range >= 15 && h.range <= 30, `hearth light range ${h.range} m`);
  assert.ok(h.pool >= 15 && h.pool <= 25, `hearth pool ${h.pool} m`);
  assert.ok(b.range < h.range && b.intensity < h.intensity && b.pool === 0);
  // irradiance from the hearth at 15 m is still a visible share of what it gives at 3 m (≈ 1/25), and not a flood
  assert.ok(h.intensity / (15 * 15) > 0.05 && h.intensity / 9 < 5, `hearth ${h.intensity} cd`);
  let lo = Infinity, hi = -Infinity;
  for (let t = 0; t < 20; t += 0.01) { const f = flicker(t, 0.37); lo = Math.min(lo, f); hi = Math.max(hi, f); }
  assert.ok(lo > 0.65 && hi < 1.2 && hi - lo > 0.2, `flicker ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  assert.ok(flameReach(FLAME.HEARTH, 3) >= 2000, 'the great hearth reads from the divine views');
  assert.ok(flameReach(FLAME.BRAZIER, 0.7) < 500, 'a brazier only from the street');
  // layered tongues with a hotter core and a soft halo; one draw for every flame
  assert.ok(TONGUES.length >= 4 && TONGUES.some((t) => t[4] > 0.2) && TONGUES.some((t) => t[5] === 1));
  assert.ok(MAX_FLAMES >= 64);
});
