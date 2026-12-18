// Fix wave 7, second pass (render): the god's own casting arm no longer fills the god's-eye view as a great flat
// translucent sheet (R3: the pinkish-white patch over the bay with Raise Land held, the pale-blue shapes with
// Thunderbolt armed), and Trident Strike's narrow surge reads as water (a low swell with a foam lip, small landing
// splash) rather than a white drum and a white blob (R4).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGodAvatar, EYE_CLEAR, GOD_HEIGHT } from '../../src/render/godAvatar.js';
import { W_COLS, W_ROWS, waveNarrow, waveRowV, waveSurface } from '../../src/render/fx/meshes.js';
import { waveDrawHeight } from '../../src/render/fx/hazards_water.js';
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';

// ── R3: the god's-eye view ─────────────────────────────────────────────────────────────────────────────────
test('R3: from the god\'s own eyes the casting arm (armed, held, hurling) is never drawn over the view', () => {
  const events = new EventBus();
  const sim = new Simulation(events);
  sim.newGame({ seed: 7, godId: 'poseidon', peopleId: 'thalassioi' });
  const camera = new THREE.PerspectiveCamera(50, 16 / 10, 1, 30000);
  const rig = { mode: 'divine', focus: { x: 0, y: 20, z: 200 }, yaw: 0.6, pitch: 0.72, dist: 340 };
  const place = () => {
    const cp = Math.cos(rig.pitch), f = rig.focus;
    camera.position.set(f.x + Math.sin(rig.yaw) * cp * rig.dist, f.y + Math.sin(rig.pitch) * rig.dist, f.z + Math.cos(rig.yaw) * cp * rig.dist);
    camera.lookAt(f.x, f.y, f.z); camera.updateMatrixWorld(true);
  };
  const scene = new THREE.Scene();
  const env = { sunDir: new THREE.Vector3(0.4, 0.8, 0.3).normalize(), sunColor: new THREE.Color(1, 0.8, 0.6), sunIntensity: 3, fogColor: new THREE.Color(0.6, 0.7, 0.8), skyColor: new THREE.Color(0.4, 0.5, 0.7), windDir: new THREE.Vector2(1, 0), windSpeed: 4, night: 0 };
  const game = {
    get state() { return sim.state; }, events, mode: 'play',
    engine: { scene, camera, cameraRig: rig, env, quality: { name: 'low' } },
    controller: { hover: { x: 40, y: 10, z: 260 }, selectedPower: null, isChannelling: () => false },
  };
  const av = createGodAvatar(game);
  place();
  for (let i = 0; i < 60; i++) av.update(1 / 30, 1 / 30);
  const root = scene.getObjectByName('god-avatar');
  assert.ok(root && av.info().ready);
  // into the god's eyes: the camera rides to the head (as cameraRig does) and looks at the focus
  rig.mode = 'godseye';
  const ride = () => {
    const h = av.headPosition();
    camera.position.set(h.x, h.y, h.z);
    camera.lookAt(rig.focus.x, rig.focus.y, rig.focus.z); camera.updateMatrixWorld(true);
  };
  for (let i = 0; i < 150; i++) { av.update(1 / 30, 1 / 30); ride(); }
  const uView = () => { let u = null; root.traverse((o) => { if (!u && o.material) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.name && m.name.indexOf('avatar-') === 0) u = true; } }); return u; };
  assert.ok(uView(), 'the figure has avatar materials');
  const sc = av.info().scale;
  assert.ok(sc > 0.95, `full height in the god's-eye view (${sc})`);
  let maxReach = 0;
  const check = (what) => {
    const h = av.headPosition(), p = av.handPosition();
    const reach = Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z);
    maxReach = Math.max(maxReach, reach);
    assert.ok(reach < EYE_CLEAR.START * sc, `${what}: the hand (${reach.toFixed(0)} m from the eye) is inside the cleared reach`);
    assert.equal(root.visible, false, `${what}: nothing of the figure is drawn from inside its head`);
    assert.equal(av.info().seen, 0, `${what}: seen`);
  };
  // armed with Raise Land, the cursor on the land near the bay
  game.controller.selectedPower = 'raise';
  game.controller.hover = { x: rig.focus.x + 80, y: 10, z: rig.focus.z + 40 };
  for (let i = 0; i < 45; i++) { av.update(1 / 30, 1 / 30); ride(); check('Raise Land armed'); }
  // Thunderbolt armed and hurled, then every domain's gesture
  game.controller.selectedPower = 'lightning';
  for (let i = 0; i < 30; i++) { av.update(1 / 30, 1 / 30); ride(); check('Thunderbolt armed'); }
  for (const powerId of ['lightning', 'wave', 'raise', 'heal', 'curse', 'fire', 'tornado']) {
    events.emit('power:cast', { powerId, x: rig.focus.x + 30, y: 10, z: rig.focus.z - 50 });
    for (let i = 0; i < 50; i++) { av.update(1 / 30, 1 / 30); ride(); check(`gesture after ${powerId}`); }
  }
  assert.ok(maxReach > 60, `the arm still reaches out along the gaze (${maxReach.toFixed(0)} m), so bolts leave its hand in view`);
  // the cleared depth reaches past the arm but not past the god's own height (the rest of it lies below the view)
  assert.ok(EYE_CLEAR.START > maxReach / sc + 15 && EYE_CLEAR.END <= GOD_HEIGHT && EYE_CLEAR.END > EYE_CLEAR.START);
  // disarmed and back to the divine view: the god stands in the corner again, drawn
  game.controller.selectedPower = null;
  rig.mode = 'divine'; place();
  for (let i = 0; i < 200; i++) av.update(1 / 30, 1 / 30);
  assert.equal(root.visible, true, 'drawn again in the divine view');
  assert.ok(av.info().seen > 0.5, `seen again (${av.info().seen})`);
});

// ── R4: the narrow surge ───────────────────────────────────────────────────────────────────────────────────
test('R4: a narrow surge is a low swell with slanted flanks and a long front; the Tidal Wave keeps its wall', () => {
  assert.equal(waveNarrow(45), 1);
  assert.equal(waveNarrow(140), 0);
  assert.ok(waveNarrow(90) > 0.2 && waveNarrow(90) < 0.8);
  // drawn height: the trident's surge (hw ≈ 45) at most half its half-width; the Tidal Wave as before (0.6 hw)
  assert.ok(waveDrawHeight(40, 45) <= 22.5 + 1e-9);
  assert.equal(waveDrawHeight(60, 140), Math.min(60 * 1.7, 140 * 0.6));
  const NC = W_COLS + 1, nv = NC * (W_ROWS + 1);
  const shape = (hw, H) => {
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
    waveSurface(pos, nrm, 0, 0, 0, 1, hw, H, () => 0);
    return { pos, nrm };
  };
  const crestRow = (() => { let best = 0; for (let j = 0; j <= W_ROWS; j++) if (Math.abs(waveRowV(j) - 0.6) < Math.abs(waveRowV(best) - 0.6)) best = j; return best; })();
  // steepest slope across the body on the crest row (flank wall), in degrees
  const flank = ({ pos }) => {
    let m = 0;
    for (let i = 0; i < W_COLS; i++) {
      const a = (crestRow * NC + i) * 3, b = a + 3;
      const run = Math.hypot(pos[b] - pos[a], pos[b + 2] - pos[a + 2]), rise = Math.abs(pos[b + 1] - pos[a + 1]);
      m = Math.max(m, Math.atan2(rise, run) * 180 / Math.PI);
    }
    return m;
  };
  // mean slope of the front face along the centre column (crest to toe), in degrees
  const front = ({ pos }) => {
    const c = W_COLS / 2, a = (crestRow * NC + c) * 3, b = (W_ROWS * NC + c) * 3;
    return Math.atan2(pos[a + 1] - pos[b + 1], Math.abs(pos[b + 2] - pos[a + 2])) * 180 / Math.PI;
  };
  const narrow = shape(45, waveDrawHeight(40, 45)), wide = shape(140, waveDrawHeight(40, 140));
  assert.ok(flank(narrow) < 62, `narrow surge: flanks meet the ground at a slant (${flank(narrow).toFixed(1)}°)`);
  assert.ok(flank(wide) > 70, `the Tidal Wave keeps its upright ends (${flank(wide).toFixed(1)}°)`);
  assert.ok(front(narrow) < 30, `narrow surge: a long low front (${front(narrow).toFixed(1)}°)`);
  assert.ok(front(wide) > 35, `the Tidal Wave keeps its steep face (${front(wide).toFixed(1)}°)`);
  // narrow: no vertex above the crest, normals unit and upward, the body lower than it is wide
  let top = 0;
  for (let k = 0; k < nv; k++) {
    top = Math.max(top, narrow.pos[k * 3 + 1]);
    const l = Math.hypot(narrow.nrm[k * 3], narrow.nrm[k * 3 + 1], narrow.nrm[k * 3 + 2]);
    assert.ok(Math.abs(l - 1) < 1e-4 && narrow.nrm[k * 3 + 1] > 0);
  }
  assert.ok(top <= 22.5 + 0.2 && top < 45 * 0.6, `surge height ${top.toFixed(1)} m on a 90 m wide body`);
});

test('R4: the Trident\'s blow throws no second reach-sized dust cloud, and a narrow surge lands as a small splash', async () => {
  const { createCasts } = await import('../../src/render/fx/casts.js');
  const calls = [];
  const rec = (name) => (...a) => { calls.push({ name, a }); };
  const F = new Proxy({
    game: { state: { civ: { center: { x: 0, z: 0 }, radius: 150 }, time: { t: 0 } } },
    sy: () => 5, sea: () => 0, far: () => 1.5, lod: () => 1, wet: () => true, time: 0, focusX: 0, focusZ: 0, sunX: 1, sunZ: 0,
  }, { get: (t, k) => (k in t ? t[k] : rec(String(k))) });
  const casts = createCasts(F, null);
  calls.length = 0;
  const bursts = () => calls.filter((c) => c.name === 'dustBurst' || c.name === 'splash');
  // a strike on land (the impact carries the height before the trench is cut; wet() is already true there after it)
  casts.impact({ kind: 'trident', x: 10, y: 5, z: 20, r: 90 });
  assert.equal(bursts().length, 0, 'the trident impact on land is staged by its cast alone');
  // the quake it starts, same place, same moment: no second reach-sized burst
  casts.impact({ kind: 'quake', x: 10, y: 5, z: 20, r: 90 });
  assert.equal(bursts().length, 0, 'the trident\'s own quake throws no burst of its own');
  casts.power({ powerId: 'sig_poseidon', x: 10, y: 5, z: 20, r: 90 });
  assert.equal(calls.filter((c) => c.name === 'splash').length, 0, 'a strike on land throws earth, not water, even after the trench floods');
  const dust = calls.filter((c) => c.name === 'dustBurst');
  assert.equal(dust.length, 1, 'one dust burst for the blow');
  assert.ok(dust[0].a[4] <= 22 && dust[0].a[5] <= 1.5 * 1.8 + 1e-9, `sized to the hearth (${dust[0].a[4]} puffs × ${dust[0].a[5]})`);
  // a quake elsewhere (the Quake power) still jolts its ground
  calls.length = 0; F.time = 5;
  casts.impact({ kind: 'quake', x: 400, y: 5, z: 20, r: 90 });
  assert.equal(bursts().length, 1, 'other quakes keep their burst');
  // a strike on the sea splashes
  calls.length = 0;
  casts.impact({ kind: 'trident', x: 10, y: -3, z: 20, r: 90 });
  assert.equal(calls.filter((c) => c.name === 'splash').length, 1, 'a strike on the sea splashes');
  const splashOf = (r) => { calls.length = 0; casts.impact({ kind: 'wave', x: 10, y: 5, z: 20, r }); return calls.find((c) => c.name === 'splash').a; };
  const narrow = splashOf(45), wide = splashOf(140);
  // splash(x, y, z, radius, count, scale)
  assert.ok(narrow[3] <= 20 && narrow[4] < wide[4] * 0.5, `narrow surge: ${narrow[4]} drops vs ${wide[4]}`);
  assert.ok(narrow[5] < wide[5] && narrow[5] <= 1.5 * 0.75 + 1e-9, `narrow surge: puff scale ${narrow[5]} vs ${wide[5]}`);
});
