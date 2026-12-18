// Fix wave 7 (render): far tree crowns that read as canopies (R1), the night hearth light as a soft multiplied pool
// (R2), the god never standing on top of the camera in the divine view (R3: the "translucent patches" over land and
// sea), and Trident Strike's surge as a rounded body of water with capped spray (R4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, buildTreeModel, buildFarShadow, buildFarCrown, FAR_CROWN_SEG } from '../../src/render/vegetation/treeModels.js';
import { STYLE, MULTIPLY_STYLES, lightPoolFalloff } from '../../src/render/fx/decals.js';
import { blessGlowRadius, blessGlowGain, blessLightScale } from '../../src/render/fx/hazards_spirit.js';
import { W_COLS, W_ROWS, waveRowV, waveSurface } from '../../src/render/fx/meshes.js';
import { waveDrawHeight, waveSpraySize } from '../../src/render/fx/hazards_water.js';
import { P } from '../../src/render/fx/presets.js';
import { framedPlacement, groundAlong, GOD_HEIGHT, FRAME } from '../../src/render/godAvatar.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { heightAt, WORLD } from '../../src/sim/world.js';

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ── R1: far crowns ──────────────────────────────────────────────────────────────────────────────────────────
test('R1: the far crown is a rounded, leaf-rimmed canopy on a grounded trunk, cheaper than the far model', () => {
  for (const kind of KINDS) {
    if (kind === 'crystal') continue;
    const m = buildTreeModel(kind);
    const c = buildFarCrown(m.far, [0.05, 0.08, 0.035], kind);
    const n = tris(c);
    assert.ok(n <= 24, `${kind}: ${n} triangles`);
    assert.ok(n < tris(m.far), `${kind}: cheaper than the far model`);
    assert.ok(n > tris(buildFarShadow(m.far)), `${kind}: more shape than the 12-triangle shadow crown`);
    const p = c.attributes.position, w = c.attributes.aSway, uv = c.attributes.uv;
    let minY = Infinity, solid = 0, leaf = 0, wood = 0;
    const rim = [];
    for (let i = 0; i < p.count; i++) {
      for (const a of ['position', 'normal', 'uv', 'color', 'aSway']) for (let k = 0; k < c.attributes[a].itemSize; k++) assert.ok(Number.isFinite(c.attributes[a].array[i * c.attributes[a].itemSize + k]), `${kind}: finite ${a}`);
      minY = Math.min(minY, p.getY(i));
      const f = w.getW(i);
      if (f === 0.5) solid++; else if (f === 1) leaf++; else if (f === 0.25) wood++;
      // the leafy rim's outer edge sits on the atlas tile border, where only leaf tips reach (no card edge to see)
      if (f === 1 && uv.getY(i) < 0.01) rim.push(Math.hypot(p.getX(i), p.getZ(i)));
    }
    assert.ok(minY < 0, `${kind}: the trunk reaches into the ground (no floating crown)`);
    assert.ok(solid >= FAR_CROWN_SEG + 1 && leaf >= FAR_CROWN_SEG * 2 && wood >= 4, `${kind}: solid cap, leafy skirt, trunk`);
    // irregular: the rim is not a regular polygon
    const lo = Math.min(...rim), hi = Math.max(...rim);
    assert.ok(hi / lo > 1.05, `${kind}: lumpy rim (${lo.toFixed(2)}..${hi.toFixed(2)})`);
    // deterministic
    const again = buildFarCrown(m.far, [0.05, 0.08, 0.035], kind);
    assert.deepEqual(Array.from(again.attributes.position.array), Array.from(p.array));
  }
});

// ── R2: hearth light ───────────────────────────────────────────────────────────────────────────────────────
test('R2: the night light pool multiplies the ground and falls off smoothly to nothing, with no rim', () => {
  assert.ok(MULTIPLY_STYLES.includes(STYLE.LIGHT));
  assert.ok(!MULTIPLY_STYLES.includes(STYLE.GLOW), 'other styles stay premultiplied');
  for (const s of [0.2, 0.42, 0.7]) {
    assert.ok(Math.abs(lightPoolFalloff(0, s) - 1) < 1e-9, 'full at the centre');
    assert.equal(lightPoolFalloff(1, s), 0); assert.equal(lightPoolFalloff(1.3, s), 0);
    let prev = 1, maxStep = 0;
    for (let r = 0.01; r <= 1.0001; r += 0.01) {
      const v = lightPoolFalloff(r, s);
      assert.ok(v <= prev + 1e-12, `monotone at r=${r.toFixed(2)} (sigma ${s})`);
      maxStep = Math.max(maxStep, prev - v); prev = v;
    }
    assert.ok(maxStep < 0.06, `no hard edge (largest step ${maxStep.toFixed(3)})`);
    assert.ok(lightPoolFalloff(0.97, s) < 0.01, 'next to nothing at the rim');
  }
});

test('R2: at night the blessing glow shrinks to a hearth, and its point lights calm down', () => {
  // a harvest blessing is 100 m: by day its glow covers it, by night it is a hearth-sized pool (18-48 m)
  assert.ok(Math.abs(blessGlowRadius(100, 0) - 105) < 1e-9);
  const n = blessGlowRadius(100, 1);
  assert.ok(n >= 18 && n <= 48, `night radius ${n}`);
  assert.ok(blessGlowRadius(100, 0.5) < blessGlowRadius(100, 0) && blessGlowRadius(100, 0.5) > n, 'eases between');
  assert.equal(blessGlowRadius(100, 1, true), blessGlowRadius(100, 0, true), 'on water it keeps its size');
  assert.ok(blessGlowRadius(20, 1) <= blessGlowRadius(20, 0), 'never grows at night');
  // the multiplied pool needs more gain at night (it scales what is there, and the night ground is dark)
  assert.ok(blessGlowGain(1, 1) > blessGlowGain(1, 0) * 2.4);
  // and by day it still reads as a warm wash on sunlit ground (not a faint tint)
  assert.ok(blessGlowGain(0.34, 0) > 0.7 && blessGlowGain(0.34, 0) < 0.85);
  assert.equal(blessLightScale(0), 1);
  assert.ok(blessLightScale(1) <= 0.3 && blessLightScale(1) > 0);
});

// ── R3: the god never stands on the lens ─────────────────────────────────────────────────────────────────────
const HEAD_TOP = GOD_HEIGHT * 0.96;
/** nearest distance from the camera to the god's axis (feet → head), as a share of its height */
function nearness(C, o) {
  const H = GOD_HEIGHT * o.s;
  let best = Infinity;
  for (let k = 0; k <= 20; k++) best = Math.min(best, Math.hypot(C.x - o.x, C.y - (o.y + H * k / 20), C.z - o.z));
  return best / H;
}
function camAt(f, yaw, pitch, dist) {
  const cp = Math.cos(pitch);
  return { x: f.x + Math.sin(yaw) * cp * dist, y: f.y + Math.sin(pitch) * dist, z: f.z + Math.cos(yaw) * cp * dist };
}

test('R3: a shallow look from high up keeps the framed god away from the camera (flat ground)', () => {
  const ground = () => 270;
  const o = { x: 0, y: 0, z: 0, s: 0 };
  // the case of the review: camera ~410 m over the land (less than the god is tall), pitch 0.5
  for (const pitch of [0.44, 0.5, 0.56, 0.62]) for (const h of [300, 410, 520]) {
    const C = { x: 0, y: 270 + h, z: 0 };
    assert.ok(framedPlacement(C, 1.2, pitch, 50, 16 / 9, ground, o), `placed (pitch ${pitch}, ${h} m)`);
    const r = nearness(C, o);
    assert.ok(r > 0.9, `pitch ${pitch}, ${h} m up: the camera is ${r.toFixed(2)} god-heights from it`);
    assert.ok(o.s > FRAME.MIN_SCALE - 1e-9 && o.s <= 1);
  }
  // the old search started at the lens: with the feet underground at once it returned (almost) zero
  const C = { x: 0, y: 600, z: 0 }, sp = Math.sin(0.5);
  assert.ok(groundAlong(C, 0.3, -sp, 0.8, HEAD_TOP - FRAME.SINK, ground) < 5, 'the degenerate contact exists');
  assert.ok(Number.isNaN(groundAlong(C, 0.3, -sp, 0.8, HEAD_TOP - FRAME.SINK, ground, 200)), 'from a minimum depth on it is refused');
  // a really high camera still brings the full-height god in along the head ray, feet on the ground
  const Ch = { x: 0, y: 270 + 2600, z: 0 };
  assert.ok(framedPlacement(Ch, 0.6, 1.0, 50, 16 / 9, ground, o));
  assert.equal(o.s, 1);
  assert.ok(Math.abs(o.y + FRAME.SINK - 270) < 2, 'feet on the ground');
  assert.ok(nearness(Ch, o) > 0.9);
});

test('R3: on a real island no divine view puts the framed god around the camera', () => {
  const sim = new Simulation(new EventBus());
  sim.newGame({ seed: 7, godId: 'poseidon', peopleId: 'thalassioi' });
  const w = sim.state.world, c = sim.state.civ.center;
  const ground = (x, z) => Math.max(Math.abs(x) < WORLD.HALF && Math.abs(z) < WORLD.HALF ? heightAt(w, x, z) : -1e9, w.seaLevel);
  const o = { x: 0, y: 0, z: 0, s: 0 };
  let checked = 0;
  for (const dist of [500, 1030, 1400, 2000]) for (let yi = 0; yi < 8; yi++) for (const pitch of [0.44, 0.5, 0.62, 0.75, 1.0]) {
    for (const [ox, oz] of [[0, 0], [-300, 0], [0, 300], [0, -300]]) {
      const f = { x: c.x + ox, z: c.z + oz }; f.y = ground(f.x, f.z);
      const yaw = yi * Math.PI / 4, C = camAt(f, yaw, pitch, dist);
      // the avatar frames itself only while the top of the view is below the horizon
      if (!(50 * Math.PI / 360 - pitch < -0.04)) continue;
      if (!framedPlacement(C, yaw, pitch, 50, 16 / 9, ground, o)) continue;
      checked++;
      const r = nearness(C, o);
      assert.ok(r > 0.9, `focus ${Math.round(f.x)},${Math.round(f.z)} yaw ${yaw.toFixed(2)} pitch ${pitch} dist ${dist}: ${r.toFixed(2)}`);
    }
  }
  assert.ok(checked > 100, `views checked: ${checked}`);
});

// ── R4: the trident's surge ──────────────────────────────────────────────────────────────────────────────────
test('R4: the wave body keeps one water level per row over rugged land, rounded in plan, smoothly shaded', () => {
  const nv = (W_COLS + 1) * (W_ROWS + 1), pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
  // a trench 50 m wide at sea level (0) cut through land 30-60 m high with sharp bumps
  const sy = (x, z) => (Math.abs(x) < 25 ? 0 : 30 + 30 * Math.abs(Math.sin(x * 0.37) * Math.cos(z * 0.23)));
  const H = waveDrawHeight(26, 45), hw = 45;
  assert.ok(H <= hw * 0.6 + 1e-9, `a narrow surge is not drawn as a wall (${H} m)`);
  waveSurface(pos, nrm, 0, 0, 0, 1, hw, H, sy);
  for (let j = 0; j <= W_ROWS; j++) {
    for (let i = 0; i <= W_COLS; i++) {
      const o = (j * (W_COLS + 1) + i) * 3;
      assert.ok(Number.isFinite(pos[o]) && Number.isFinite(pos[o + 1]) && Number.isFinite(pos[o + 2]));
      // never lifted by the banks: at most the crest above the trench's water (0) plus the 1.5 m allowance
      assert.ok(pos[o + 1] <= H + 1.5 + 0.15 + 1e-4, `row ${j} col ${i}: ${pos[o + 1].toFixed(1)} m`);
      assert.ok(Math.abs(Math.hypot(nrm[o], nrm[o + 1], nrm[o + 2]) - 1) < 1e-4, 'unit normal');
      assert.ok(nrm[o + 1] >= 0, 'normals face up');
    }
  }
  // plan: the flank columns reach less far back than the centre column (a tongue, not swept-back horns)
  const z = (j, i) => pos[(j * (W_COLS + 1) + i) * 3 + 2];
  const mid = W_COLS / 2;
  assert.ok(z(0, 0) > z(0, mid) && z(0, W_COLS) > z(0, mid), 'the back corners do not trail behind the centre');
  // rows packed on the crest, monotone
  let prev = -1, minGap = 1, backGap = 0;
  for (let j = 0; j <= W_ROWS; j++) { const v = waveRowV(j); assert.ok(v > prev); if (j) { const g = v - prev; if (v > 0.5 && v < 0.7) minGap = Math.min(minGap, g); if (v < 0.3) backGap = Math.max(backGap, g); } prev = v; }
  assert.equal(waveRowV(0), 0); assert.ok(Math.abs(waveRowV(W_ROWS) - 1) < 1e-9);
  assert.ok(minGap < backGap * 0.6, 'denser rows on the crest');
});

test('R4: spray is capped and rises from the surface instead of being sliced by it', () => {
  assert.ok(waveSpraySize(200) <= 1.6 && waveSpraySize(200) === waveSpraySize(30), 'size capped');
  assert.ok(waveSpraySize(10) > waveSpraySize(0));
  assert.equal(P.SPRAY.ground, true);
  // a wide open-sea wave is still drawn taller than the sim's number
  assert.ok(waveDrawHeight(12, 140) >= 12 * 1.7 - 1e-9);
  assert.ok(waveDrawHeight(45 * 1.7, 300) <= 300 * 0.6);
});
