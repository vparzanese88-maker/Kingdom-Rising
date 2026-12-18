// THE GOD — the colossal, life-size avatar of the player's Olympian, standing over the world. Owner: god avatar.
//
// game.godAvatar
//   update(rdt, simDt)        once per frame (after the controller, before fx)
//   headPosition() → {x,y,z}  world position of the head (the god's-eye camera sits there). The returned object is reused.
//   handPosition() → {x,y,z}  world position of the casting (right) hand — where bolts leave the god. Reused object.
//   gesture(kind, hold?)      play a casting gesture: 'sky' | 'sea' | 'earth' | 'life' | 'death' | 'fire' | 'beasts' | 'form'
//                             (hold = keep it up while a channelled power runs; call again each frame to sustain)
//   info()                    {godId, ready, triangles, level, x, y, z, heading, presence, scale, framed, seen} — for the
//                             debug overlay and tests (triangles/level: the level of detail drawn, 0 = FAR; scale: stature
//                             as a fraction of GOD_HEIGHT; framed: standing in the frame's corner; seen: how much of the
//                             figure shows, after fades, cursor and zoom)
//   forceLevel(i|null)        debug / look checks: draw level i (0 = FAR, 1 = NEAR, sculpted on demand) whatever the size
//
// The figure itself (sculpted anatomy, drapery, regalia, attributes of all twelve gods) is built by ./avatar/*.js at
// human scale and stood up GOD_HEIGHT metres tall. This file places it in the world and drives its presence. It is
// sculpted at two levels of detail per quality tier (LOD below): FAR first (what the corner of the view needs, and the
// god shows as soon as it is done), then NEAR, drawn only while the figure fills much of the frame.
// Where it stands:
//   FRAMED (the divine view looking down on the land: the top of the view is below the horizon, so nothing standing
//     beyond the city could show its head; or only just above it, so little that a god standing beyond the focus would
//     show no more than its legs)  the god stands on the far side of the view, in its upper-left corner (the
//     map and the hotbar take the other corners), feet in cloud on the ground the frame shows there, head just under the
//     top bar. Its stature follows the zoom: a third of its full height over a town at the default zoom, all of it when
//     the camera is high. It moves with the view and faces the focus, so casts are gestured where the player sees them.
//     It thins where the cursor is and fades out when the camera is close to the ground.
//   BEYOND (the horizon is in view: title screen, low cameras, a descended god's follow camera)  full height, beyond the
//     camera's focus (far enough that the head stays inside the view when it can), on low ground with a clear line of
//     sight, feet in cloud, turning slowly to face what the player looks at.
// Presence:
//   unmanifested (default)  translucent, edges breaking into mist      MANIFEST (state.god.manifest)  solid, radiant, haloed
//   DESCENDED (state.god.form)  a dim constellation of itself           menu  hero pose over the title screen
// In the camera rig's 'godseye' mode the camera sits in the head: the figure is not drawn (EYE_CLEAR); the casting arm
// still reaches out along the gaze, so bolts leave its hand at the lower right of the view.
//
// Events consumed: 'power:cast' (gesture by the power's domain), 'god:levelup' (crown of light), 'state:replaced',
// 'form:changed', 'game:mode', 'engine:quality'.
import * as THREE from 'three';
import { GOD_BY_ID } from '../sim/data/gods.js';
import { POWER_BY_ID } from '../sim/data/powers.js';
import { heightAt, WORLD } from '../sim/world.js';
import { figureSteps, levelSteps, HUMAN_HEIGHT } from './avatar/figure.js';
import { createAnimator } from './avatar/animation.js';
import { createAura } from './avatar/aura.js';

export const GOD_HEIGHT = 420;
const SCALE = GOD_HEIGHT / HUMAN_HEIGHT;
const HEAD_SIZE = 0.235 * SCALE;
const SHOULDER_R = [-0.2, 1.46, 0];   // the casting shoulder, model space
const HEAD_TOP = GOD_HEIGHT * 0.96;
const CHEST_Y = GOD_HEIGHT * 0.7;
/** FRAMED placement, in normalised device coordinates: the god's column, the top of its head and where its feet stand. */
export const FRAME = { X: -0.6, TOP: 0.7, FOOT: 0.08, SINK: 10, MIN_SCALE: 0.04 };
/**
 * Levels of detail by quality tier (avatar/figure.js `detail`: 1 = finest, larger = coarser; the figure costs about
 * twice its triangles a frame, depth pre-pass and colour). NEAR_FRAC / NEAR_PX: the NEAR level is drawn once the figure
 * would stand taller than that fraction of the view and that many device pixels (and dropped again below 80% of both).
 */
export const LOD = {
  low: { far: 2.8, near: 1.5 },        // ≈ 14-17k / 46k triangles (FAR coarsened from 2.4: the low tier's 0.5M budget)
  medium: { far: 1.6, near: 1.2 },     // ≈ 40k / 67k
  high: { far: 1.3, near: 1 },         // ≈ 58k / 93k
  ultra: { far: 1.15, near: 1 },
  NEAR_FRAC: 0.55, NEAR_PX: 520,
};
/**
 * God's-eye view (camera in the head): the god's own body melts away between START and END metres of view depth (×
 * stature). The casting arm is still held out along the gaze (bolts leave its hand, in view at the lower right), but the
 * whole reach of a 420 m god's arm (shoulder ≈ 90 m from the eye, hand ≤ ≈ 270 m) lies inside START, so the arm is not
 * drawn: seen from its own eyes it showed as a great flat translucent sheet over a quarter of the view (a pinkish-white
 * sleeve over the bay with Raise Land held, pale-blue shapes over the hillside with Thunderbolt armed). Once the camera
 * sits in the head nothing of the figure can show, and it is not drawn at all. Exported for tests.
 */
export const EYE_CLEAR = { START: 300, END: 420 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const num = (v, d) => (Number.isFinite(v) ? v : d);

/**
 * Distance along the ray C + t·w (w's forward component 1, so t is the view depth) at which a point `drop` metres below
 * the ray first reaches the ground, searching from depth t0 on. NaN: never — or, when t0 > 0, if that point is already
 * underground at t0. `ground(x, z)` → height (m). Exported for tests.
 */
export function groundAlong(C, wx, wy, wz, drop, ground, t0 = 0) {
  if (!(wy < -1e-4)) return NaN;
  if (t0 > 0 && C.y + wy * t0 - drop <= ground(C.x + wx * t0, C.z + wz * t0)) return NaN;
  let prev = t0, t = t0 + 4;
  for (let i = 0; i < 90 && t < 9000; i++) {
    if (C.y + wy * t - drop <= ground(C.x + wx * t, C.z + wz * t)) {
      let lo = prev, hi = t;
      for (let j = 0; j < 10; j++) { const m = (lo + hi) * 0.5; if (C.y + wy * m - drop <= ground(C.x + wx * m, C.z + wz * m)) hi = m; else lo = m; }
      return hi;
    }
    prev = t; t += Math.max(6, t * 0.07);
  }
  return NaN;
}

/**
 * FRAMED: where the god stands so that it fills the upper-left corner of a view that looks down on the land. The feet
 * go where the ray through (FRAME.X, FRAME.FOOT) meets the ground, and the stature is whatever brings the top of the
 * head to FRAME.TOP. A high camera would want more than full height: then the full-height god stands nearer, along the
 * ray through the top of its head, at the first place where its feet reach the ground — but never nearer than the depth
 * at which its full height just fills the corner (feet depth / wanted stature). A camera that is high but not higher
 * over the land than the god is tall (a shallow look from far up) used to find the feet underground at once and stood
 * the god on top of the lens: the view then looked out through its translucent robe, a pale faceted sheet lying over
 * land or sea. There the god keeps its full height on the feet ray instead (smaller than the corner, all of it in view).
 * Pure: C camera position, yaw/pitch of the rig, vertical fov (degrees), aspect, ground(x, z) → m. Fills
 * out {x, y, z (feet), s (stature)}; false when the rays do not come down to the ground. Exported for tests.
 */
export function framedPlacement(C, yaw, pitch, fovDeg, aspect, ground, out) {
  const T = Math.tan(fovDeg * Math.PI / 360), asp = aspect;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  // camera basis from the rig (the camera itself carries the shake): forward, right, up
  const fwx = -sy * cp, fwy = -sp, fwz = -cy * cp, rx = cy, rz = -sy, ux = -sy * sp, uy = cp, uz = -cy * sp;
  const ax = FRAME.X * asp * T;
  // the ray through the feet (its forward component is 1, so the distance along it is the view depth)
  const by = FRAME.FOOT * T;
  const fx = fwx + ax * rx + by * ux, fy = fwy + by * uy, fz = fwz + ax * rz + by * uz;
  const d = groundAlong(C, fx, fy, fz, 0, ground);
  if (!(d > 0)) return false;
  const fyHit = C.y + fy * d;
  // stature that puts the top of the head on FRAME.TOP (solve the projection of the point straight above the feet)
  const g = T * d * (FRAME.TOP - FRAME.FOOT) / (cp + FRAME.TOP * T * sp);
  const s = g / (HEAD_TOP - FRAME.SINK);
  const onFeetRay = (sc) => { out.x = C.x + fx * d; out.z = C.z + fz * d; out.y = fyHit - FRAME.SINK * sc; out.s = sc; return true; };
  if (s <= 1) return onFeetRay(Math.max(FRAME.MIN_SCALE, s));
  // high camera: full height, head on the top ray, feet on the first ground they reach along it (from depth d / s on)
  const hy = FRAME.TOP * T;
  const hx = fwx + ax * rx + hy * ux, hyy = fwy + hy * uy, hz = fwz + ax * rz + hy * uz;
  const dh = groundAlong(C, hx, hyy, hz, HEAD_TOP - FRAME.SINK, ground, d / s);
  if (!(dh > 0)) return onFeetRay(1);
  out.x = C.x + hx * dh; out.z = C.z + hz * dh; out.y = C.y + hyy * dh - HEAD_TOP; out.s = 1;
  return true;
}

export function createGodAvatar(game) {
  const engine = game.engine || null;
  const scene = engine && engine.scene ? engine.scene : null;
  const head = { x: 0, y: GOD_HEIGHT * 0.94, z: 0 }, hand = { x: 0, y: GOD_HEIGHT * 0.5, z: 0 };
  const infoOut = { godId: null, ready: false, triangles: 0, level: 0, x: 0, y: 0, z: 0, heading: 0, presence: 0, scale: 1, framed: false, seen: 0 };

  const root = new THREE.Group();
  root.name = 'god-avatar';
  root.scale.setScalar(SCALE);
  if (scene) scene.add(root);
  const lowQ = () => !!(engine && engine.quality && engine.quality.name === 'low');
  let aura = null;

  let figure = null, anim = null, builder = null, brokenKey = '';
  let time = 0, warned = false;
  // where the god stands
  const A = { x: 0, y: 0, z: 0, heading: 0 };
  const des = { x: 0, z: 0 };
  const cand = new Float64Array(24);
  let placed = false, choice = 0, farT = 0, relocating = false, fade = 0, fadeTarget = 1;
  let desOver = 0;           // radians the chest of the god standing at `des` would rise above the top of the view (< 0: below it)
  const candOver = new Float64Array(12);
  // stature (fraction of GOD_HEIGHT) and the FRAMED placement
  let sc = 1, framed = false, relocFramed = false, wasEye = false;
  const eyeTo = { x: 0, z: 0 };
  const fdes = { x: 0, y: 0, z: 0, s: 1 };
  // presence
  let wMan = 0, wDesc = 0, wMenu = 0, pulseT = 99, centreFade = 0, descSeen = 1, veil = 0, nearFade = 1;
  // casting
  const castAt = new THREE.Vector3();
  let castT = 99;
  const headW = new THREE.Vector3(0, GOD_HEIGHT * 0.94, 0), handW = new THREE.Vector3(0, GOD_HEIGHT * 0.5, 0);
  const lookDir = new THREE.Vector3(), aimDir = new THREE.Vector3(), target = new THREE.Vector3();
  const animIn = { look: lookDir, aim: aimDir, armed: false, armedSky: false, hero: false, eye: false, alignment: 0, radiance: 0, calm: 0 };
  const auraIn = { camera: null, head: headW, base: new THREE.Vector3(), headSize: HEAD_SIZE, scale: 1, spread: 1, color: new THREE.Color(), time: 0, halo: 0, rays: 0, crown: 0, crownT: 0, mist: 0, lit: new THREE.Color(), shade: new THREE.Color() };
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), GOD_HEIGHT * 0.95);
  const _c = new THREE.Color(), _warm = new THREE.Color(1.0, 0.82, 0.5), _storm = new THREE.Color(0.75, 0.3, 0.95), _v = new THREE.Vector3();

  // ───────────────────────── levels of detail ─────────────────────────
  // Two meshings of the same god on one skeleton. FAR is what the god almost always shows: standing in the corner of the
  // divine view or beyond the focus, it is a third of the view tall at most, and at that size a coarser meshing looks the
  // same. NEAR (the tier's full detail) is drawn only while the figure fills much of the frame (the title screen's
  // hero, a god's-eye view, a low camera close to its feet) and FAR again once it no longer does.
  const lodFor = () => LOD[engine && engine.quality && LOD[engine.quality.name] ? engine.quality.name : 'high'];
  let nearLod = false, figKey = '', forced = null;
  const _ds = new THREE.Vector2();
  /** Height the whole figure would cover on screen, as a fraction of the view's height, and in device pixels. */
  function projected(cam) {
    const H = GOD_HEIGHT * sc, cx = A.x, cy = A.y + H * 0.5, cz = A.z;
    const d = Math.hypot(cam.position.x - cx, cam.position.y - cy, cam.position.z - cz);
    const frac = d < H * 0.5 ? 9 : H / (d * 2 * Math.tan(num(cam.fov, 50) * Math.PI / 360));
    let px = 720;
    const r = engine && engine.renderer;
    if (r && r.getDrawingBufferSize) { r.getDrawingBufferSize(_ds); if (_ds.y > 0) px = _ds.y; }
    return { frac, px: frac * px };
  }

  // ───────────────────────── building the figure (spread over frames) ─────────────────────────
  function ensureFigure() {
    const st = game.state;
    const id = st && st.god && GOD_BY_ID[st.god.id] ? st.god.id : 'zeus';
    const lod = lodFor(), key = id + '|' + lod.far + '|' + lod.near;
    // what should be under construction: the god itself (FAR level) when it is not there yet, then straight away NEAR (a
    // stage a frame, as FAR was), so that the sculpting's few slow frames fall at the start, not when the view closes in
    let job = null;
    if (!figure || figKey !== key) job = 'far';
    else if (figure.levels.length < 2 && lod.near < lod.far) job = 'near';
    if (builder && (builder.key !== key || builder.job !== job)) builder = null;
    if (!job || brokenKey === key + job) return;
    if (!builder) builder = { key, job, it: job === 'far' ? figureSteps(engine, GOD_BY_ID[id], lod.far) : levelSteps(engine, figure, lod.near) };
    let r;
    try { r = builder.it.next(); } catch (e) { brokenKey = key + job; builder = null; console.error('[godAvatar] could not sculpt the god', e); return; }
    if (!r.done) return;
    builder = null;
    if (job === 'near') { figure.addLevel(r.value); return; }
    if (figure) figure.dispose();
    figure = r.value; figKey = key;
    root.add(figure.group);
    anim = createAnimator(figure.rig, figure.design);
    infoOut.godId = figure.godId; infoOut.triangles = figure.triangles; infoOut.ready = true;
    if (fade > 0.3) fade = 0.3;   // a new god gathers out of the air
  }

  // ───────────────────────── placement ─────────────────────────
  function ground(x, z) {
    const w = game.state.world;
    const h = Math.abs(x) < WORLD.HALF && Math.abs(z) < WORLD.HALF ? heightAt(w, x, z) : NaN;
    return Math.max(num(h, -1e9), num(w.seaLevel, 0));
  }

  /** Feet height for a standing place: on the land or the sea, but never hoisted far above what the player looks at. */
  const baseY = (x, z, fy) => Math.min(ground(x, z), Math.max(fy, num(game.state.world.seaLevel, 0)) + 70) - 16;

  /**
   * Where the god would like to stand: beyond the focus as the camera sees it and off to one side. Twelve places are
   * weighed (either side, three distances, near or wide of the line of sight): low ground with a clear view from the
   * camera wins, and the present choice is sticky so the god does not dither.
   */
  function desired(rig, cam, fx, fy, fz) {
    let dx, dz;
    if (rig && Number.isFinite(rig.yaw)) { dx = -Math.sin(rig.yaw); dz = -Math.cos(rig.yaw); }
    else {
      dx = fx - cam.position.x; dz = fz - cam.position.z;
      const l = Math.hypot(dx, dz);
      if (l < 1) { dx = Math.sin(A.heading + Math.PI); dz = Math.cos(A.heading + Math.PI); } else { dx /= l; dz /= l; }
    }
    const px = -dz, pz = dx, R = WORLD.HALF + 600, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    // How far beyond the focus? 900–1500 m by the zoom — then nearer or farther so that the head stays inside the top
    // of the view: a low camera pushes the god back toward the horizon, a high one draws it in under the gaze.
    const topMargin = game.mode === 'menu' ? 0.035 : 0.09;
    const top = num(cam.fov, 50) * 0.00873 - num(rig && rig.pitch, 0.6) - topMargin;   // elevation of the top of the view, less a margin for crown and HUD
    const camD = Math.hypot(cx - fx, cz - fz), rise = Math.max(fy, num(game.state.world.seaLevel, 0)) + HEAD_TOP - cy;
    let D0 = clamp(650 + num(rig && rig.dist, 800) * 0.5, 900, 1500), lo = 900, hi = 1500;
    if (top > 0.02 && rise > 0) { hi = 2000; D0 = clamp(Math.max(D0, rise / Math.tan(top) - camD), 900, hi); }
    else if (top < -0.02 && rise < 0) { lo = 800; D0 = clamp(Math.min(D0, rise / Math.tan(top) - camD), lo, 1500); }
    if (!placed) choice = -1;   // a fresh start is free to pick on merit
    let best = Infinity, bestI = 0;
    for (let i = 0; i < 12; i++) {
      const sd = i % 6 < 3 ? 1 : -1, k = i % 3, wide = i >= 6;
      const D = k === 0 ? D0 : k === 1 ? Math.max(lo, D0 - 300) : Math.min(hi, D0 + 300), lat = D * (wide ? 0.68 : 0.34) * sd;
      let x = fx + dx * D + px * lat, z = fz + dz * D + pz * lat;
      let r = Math.hypot(x, z);
      if (r > R) { x *= R / r; z *= R / r; }
      // pressed against the rim of the world the god would loom right behind the focus: step aside instead
      const near = Math.hypot(x - fx, z - fz);
      if (near < 700) {
        x += px * sd * (700 - near) * 1.6; z += pz * sd * (700 - near) * 1.6;
        r = Math.hypot(x, z);
        if (r > R) { x *= R / r; z *= R / r; }
      }
      const g = ground(x, z), y0 = baseY(x, z, fy);
      let cost = Math.max(0, g - fy - 30) * 1.5 + Math.abs(D - D0) * 0.15 + Math.max(0, r - WORLD.HALF) * 0.1 + (wide ? 70 : 0) + (i === choice ? 0 : 200);
      // a head lost above the top of the view costs dearly
      const over = Math.atan2(y0 + HEAD_TOP - cy, Math.hypot(x - cx, z - cz)) - top;
      candOver[i] = Math.atan2(y0 + CHEST_Y - cy, Math.hypot(x - cx, z - cz)) - (top + topMargin);
      if (over > 0) cost += Math.min(600, over * 4000);
      // is the god hidden behind a mountain from here? (head, then waist)
      for (let part = 0; part < 2; part++) {
        const ty = y0 + (part === 0 ? 380 : 190);
        for (let j = 1; j <= 6; j++) {
          const t = 0.25 + j * 0.11;
          if (ground(cx + (x - cx) * t, cz + (z - cz) * t) > cy + (ty - cy) * t) { cost += part === 0 ? 500 : 250; break; }
        }
      }
      cand[i * 2] = x; cand[i * 2 + 1] = z;
      if (cost < best) { best = cost; bestI = i; }
    }
    choice = bestI;
    des.x = cand[choice * 2]; des.z = cand[choice * 2 + 1]; desOver = candOver[choice];
  }

  /** FRAMED placement for the present view (fills fdes; false when the rays do not come down to the ground). */
  function desiredFramed(rig, cam) {
    return framedPlacement(cam.position, num(rig.yaw, 0), num(rig.pitch, 0.7), num(cam.fov, 50), num(cam.aspect, 1.78), ground, fdes);
  }

  function place(rdt, rig, cam, fx, fy, fz, eye) {
    const st = game.state, menu = game.mode === 'menu', form = !!(st.god && st.god.form);
    // FRAMED while the divine view looks down on the land (hysteresis on the elevation of the top of the view)
    const topEl = num(cam.fov, 50) * Math.PI / 360 - num(rig && rig.pitch, 0.6);
    const divine = !menu && !form && !!rig && rig.mode !== 'cinematic';
    const canFrame = divine && (framed ? topEl < 0.04 : topEl < -0.04);
    let wantFramed = framed;
    if (!eye || !placed) {
      wantFramed = canFrame && desiredFramed(rig, cam);
      if (!wantFramed) {
        desired(rig, cam, fx, fy, fz);
        // Between the two: the horizon shows, but only just (a mid tilt, pitch ≈ 0.35-0.48): standing beyond the focus
        // even the god's chest would rise past the top of the view (only legs in the mist showed), so it keeps to the
        // corner of the frame instead (hysteresis: it leaves the corner only once the chest is well inside the view).
        // A long lens (the god's-eye telescope) looks at the figure itself and is left alone.
        if (divine && num(cam.fov, 50) > 30 && desOver > (framed ? -0.04 : 0)) wantFramed = desiredFramed(rig, cam);
      }
    }
    const face = Math.atan2(fx - A.x, fz - A.z);
    const arrive = () => {
      if (relocFramed) { A.x = fdes.x; A.z = fdes.z; A.y = fdes.y; sc = fdes.s; }
      else { A.x = des.x; A.z = des.z; A.y = baseY(A.x, A.z, fy); sc = 1; }
      framed = relocFramed;
      A.heading = Math.atan2(fx - A.x, fz - A.z);
      fadeTarget = 1; farT = 0; relocating = false;
      if (anim) anim.settle();
    };
    if (!placed) { relocFramed = wantFramed; arrive(); placed = true; fade = 0; return; }
    if (!relocating && !eye && wantFramed !== framed) { relocating = true; relocFramed = wantFramed; }
    if (relocating) {
      fadeTarget = 0;
      relocFramed = wantFramed;
      if (fade < 0.02) arrive();
    } else if (framed) {
      if (eye) {
        // the camera is riding to the head: the god rises to its full height and steps back beyond the focus (where it
        // stands outside the view), so the god's-eye view looks out over the land rather than down at its own body
        if (!wasEye) { desired(rig, cam, fx, fy, fz); eyeTo.x = des.x; eyeTo.z = des.z; }
        const k = 1 - Math.exp(-rdt * 1.4);
        sc += (1 - sc) * k; A.x += (eyeTo.x - A.x) * k; A.z += (eyeTo.z - A.z) * k;
        A.y += (baseY(A.x, A.z, fy) - A.y) * k;
      } else {
        // keep to the corner of the frame; a jump of the view (a cut, a far fly) dissolves and gathers it again
        const ex = fdes.x - A.x, ez = fdes.z - A.z, far = Math.hypot(ex, ez) > 260 + 900 * sc;
        if (far) { farT += rdt; if (farT > 0.3) { relocating = true; relocFramed = true; } } else farT = 0;
        const k = 1 - Math.exp(-rdt * 5);
        A.x += ex * k; A.z += ez * k; A.y += (fdes.y - A.y) * k; sc += (fdes.s - sc) * k;
      }
    } else {
      const ex = des.x - A.x, ez = des.z - A.z, d = Math.hypot(ex, ez);
      if (!eye) {
        if (d > 650) { farT += rdt; if (farT > 0.45) { relocating = true; relocFramed = false; } } else farT = 0;
        if (d > 0.5) {
          const k = Math.min(1, (Math.min(d * 0.5, menu ? 90 : 45) * rdt) / d);
          A.x += ex * k; A.z += ez * k;
        }
      }
      A.y += (baseY(A.x, A.z, fy) - A.y) * (1 - Math.exp(-rdt * 1.5));
      sc += (1 - sc) * (1 - Math.exp(-rdt * 3));
    }
    A.heading += clamp(wrapPi(face - A.heading) * 1.4, -0.45, 0.45) * rdt * (framed ? 2 : 1);
    A.heading = wrapPi(A.heading);
    wasEye = eye;
  }

  const toWorld = (m, out) => {
    const S = SCALE * sc, c = Math.cos(A.heading), s = Math.sin(A.heading), x = m.x * S, z = m.z * S;
    return out.set(A.x + x * c + z * s, A.y + m.y * S, A.z - x * s + z * c);
  };
  /** world point → unit direction in model space as seen from a model-space origin (ox, oy, oz) */
  const dirTo = (p, ox, oy, oz, out) => {
    const S = SCALE * sc, c = Math.cos(A.heading), s = Math.sin(A.heading), wx = (p.x - A.x) / S, wz = (p.z - A.z) / S;
    out.set(wx * c - wz * s - ox, (p.y - A.y) / S - oy, wx * s + wz * c - oz);
    const l = out.length();
    return l > 1e-6 ? out.multiplyScalar(1 / l) : out.set(0, 0, 1);
  };

  // ───────────────────────── the frame ─────────────────────────
  function frame(rdtIn) {
    const st = game.state;
    if (!st || !st.world || !scene) return;
    const rdt = clamp(num(rdtIn, 0.016), 0, 0.1);
    time += rdt;
    ensureFigure();
    if (builder && figure && figure.godId !== builder.id) fade = 0;   // another god is taking the throne: the old one is gone
    const cam = engine.camera, rig = engine.cameraRig || null, env = engine.env || {};
    if (!cam) return;
    const god = st.god || {};
    const menu = game.mode === 'menu', eye = !!rig && rig.mode === 'godseye';
    const ctl = game.controller || null;
    const fx = num(rig && rig.focus && rig.focus.x, 0), fz = num(rig && rig.focus && rig.focus.z, 0);
    const fy = num(rig && rig.focus && rig.focus.y, ground(fx, fz));

    place(rdt, rig, cam, fx, fy, fz, eye);
    root.position.set(A.x, A.y, A.z);
    root.rotation.y = A.heading;
    root.scale.setScalar(SCALE * sc);

    // presence
    const k = 1 - Math.exp(-rdt * 1.6);
    wMan += ((god.manifest ? 1 : 0) - wMan) * k;
    wDesc += ((god.form ? 1 : 0) - wDesc) * k;
    wMenu += ((menu ? 1 : 0) - wMenu) * k;
    fade = fadeTarget > fade ? Math.min(fadeTarget, fade + rdt / 1.4) : Math.max(fadeTarget, fade - rdt / 0.7);
    pulseT += rdt; castT += rdt;
    const pulse = pulseT < 5.5 ? smooth(pulseT / 0.7) * (1 - smooth((pulseT - 2.4) / 3.1)) : 0;
    const al = clamp(num(god.alignment, 0) / 100, -1, 1), wrath = Math.max(0, -al), grace = Math.max(0, al);
    const night = clamp(num(env.night, 0), 0, 1);

    // what the god regards, and where the casting hand points
    const hover = ctl && ctl.hover && !menu && !god.form ? ctl.hover : null;
    const powerId = ctl && !menu && !god.form ? ctl.selectedPower : null;
    const power = powerId ? POWER_BY_ID[powerId] : null;
    if (castT < 1.6) target.copy(castAt);
    else if (hover && Number.isFinite(hover.x) && Number.isFinite(hover.z)) target.set(hover.x, num(hover.y, fy), hover.z);
    else target.set(fx, fy, fz);

    if (anim) {
      dirTo(target, 0, 1.69, 0, lookDir);
      if (eye) {
        // from the god's own eyes the casting hand is held out along the gaze and a little to its right (the low shoulder
        // keeps it under the line of sight): bolts leave it in view, though the arm itself is not drawn (EYE_CLEAR)
        const e = cam.matrixWorld.elements;
        _v.copy(target).sub(cam.position).normalize().multiplyScalar(150).add(cam.position);
        _v.x += e[0] * 34 + e[4] * 14; _v.y += e[1] * 34 + e[5] * 14; _v.z += e[2] * 34 + e[6] * 14;
        dirTo(_v, SHOULDER_R[0], SHOULDER_R[1], SHOULDER_R[2], aimDir);
      } else dirTo(target, SHOULDER_R[0], SHOULDER_R[1], SHOULDER_R[2], aimDir);
      animIn.armed = !!power; animIn.armedSky = !!power && power.domain === 'sky';
      animIn.hero = menu; animIn.eye = eye; animIn.alignment = al; animIn.radiance = pulse; animIn.calm = wDesc;
      if (power && power.mode === 'channel' && ctl.isChannelling && ctl.isChannelling()) anim.gesture(power.domain, true);
      anim.update(rdt, animIn);
      toWorld(anim.headModel, headW);
      toWorld(anim.handModel, handW);
    } else {
      headW.set(A.x, A.y + GOD_HEIGHT * 0.94 * sc, A.z);
      handW.set(A.x, A.y + GOD_HEIGHT * 0.55 * sc, A.z);
    }
    // the god's-eye camera rides the head: give it a steady seat
    if (eye) { const kh = 1 - Math.exp(-rdt * 3); head.x += (headW.x - head.x) * kh; head.y += (headW.y - head.y) * kh; head.z += (headW.z - head.z) * kh; }
    else { head.x = headW.x; head.y = headW.y; head.z = headW.z; }
    hand.x = handW.x; hand.y = handW.y; hand.z = handW.z;

    // is any of it in view?
    sphere.center.set(A.x, A.y + GOD_HEIGHT * 0.55 * sc, A.z); sphere.radius = GOD_HEIGHT * 0.95 * sc;
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const inView = frustum.intersectsSphere(sphere);
    root.visible = inView && fade > 0.003;

    // a low camera must still see the land: thin whatever of the god would stand across the middle of the view
    _v.set(A.x, A.y + GOD_HEIGHT * 0.5 * sc, A.z).project(cam);
    const low = rig ? smooth((0.6 - num(rig.pitch, 0.75)) / 0.3) : 0;
    const want = eye || menu ? 0 : low * smooth((0.34 - Math.abs(_v.x)) / 0.2) * (1 - 0.75 * wMan) * (_v.z < 1 ? 1 : 0);
    centreFade += (want - centreFade) * (1 - Math.exp(-rdt * 2.5));

    // descended: the god's attention is on the body below. Seen from a follow camera the figure can only ever show its
    // hem hanging from the top of the frame (the head is far above the view), so the constellation shows only while
    // its head is inside the view, and fades out as the head climbs past the top edge or falls behind the camera.
    _v.set(headW.x, headW.y + HEAD_SIZE * 0.6 * sc, headW.z).project(cam);
    const headIn = _v.z < 1 && _v.z > -1 ? smooth((1.02 - _v.y) / 0.3) * smooth((1.15 - Math.abs(_v.x)) / 0.3) : 0;
    const wantSeen = 1 - wDesc * (1 - headIn);
    descSeen += (wantSeen - descSeen) * (1 - Math.exp(-rdt * 3));
    if (descSeen < 0.01 && wDesc > 0.5) root.visible = false;

    // FRAMED: thin where the cursor is (the player is looking or aiming there), and leave a camera close to the ground
    // to the mortals
    let wantVeil = 0;
    if (framed && hover && Number.isFinite(hover.x) && Number.isFinite(hover.z)) {
      _v.set(hover.x, num(hover.y, fy), hover.z).project(cam);
      if (_v.z < 1) wantVeil = smooth((0.3 - Math.abs(_v.x - FRAME.X)) / 0.1) * smooth((_v.y - FRAME.FOOT + 0.12) / 0.1);
    }
    veil += (wantVeil - veil) * (1 - Math.exp(-rdt * 4));
    const wantNear = framed && !eye ? smooth((num(rig && rig.dist, 400) - 55) / 90) : 1;
    nearFade += (wantNear - nearFade) * (1 - Math.exp(-rdt * 3));
    const thin = (1 - 0.72 * veil) * nearFade;
    if (thin < 0.01) root.visible = false;

    if (figure) {
      const U = figure.uniforms, camHead = cam.position.distanceTo(headW);
      const inHead = eye && camHead < HEAD_SIZE * sc * 1.6;
      // from inside the head everything of the figure is within EYE_CLEAR.START: skip it (and its NEAR level) entirely
      if (inHead && forced === null) root.visible = false;
      // level of detail: NEAR only while the figure fills much of the frame (hysteresis: drop back below 80%)
      const pj = projected(cam), k8 = nearLod ? 0.8 : 1;
      nearLod = forced !== null ? forced > 0 : root.visible && pj.frac > LOD.NEAR_FRAC * k8 && pj.px > LOD.NEAR_PX * k8;
      figure.setLevel(nearLod ? figure.levels.length - 1 : 0);
      infoOut.triangles = figure.triangles; infoOut.level = figure.level;
      figure.setHeadVisible(!inHead);
      figure.setCastShadow(wMan > 0.5 && !lowQ());
      const ethereal = clamp(1 - wMan - 0.6 * wMenu, 0, 1) * (1 - 0.4 * wDesc);
      const sunI = num(env.sunIntensity, 3) / Math.PI;
      U.uAvTime.value = time;
      U.uAvPresence.value = fade * descSeen * thin;
      U.uAvMistF.value = 0.011 / Math.max(0.05, sc);
      U.uAvEthereal.value = ethereal;
      U.uAvStarry.value = wDesc * (1 - wMan);
      _c.set(figure.design ? GOD_BY_ID[figure.godId].palette.aura : 0xffffff);
      if (grace > 0) _c.lerp(_warm, 0.3 * grace);
      if (wrath > 0) _c.lerp(_storm, 0.35 * wrath);
      U.uAvAura.value.copy(_c);
      if (env.fogColor) U.uAvHaze.value.copy(env.fogColor);
      if (env.skyColor) U.uAvSky.value.copy(env.skyColor);
      if (env.sunDir) U.uAvSunDir.value.copy(env.sunDir);
      if (env.sunColor) U.uAvSunCol.value.copy(env.sunColor).multiplyScalar(sunI);
      // wind, turned into the figure's own space
      const wd = env.windDir, wx = wd ? num(wd.x, 1) : 1, wz = wd ? num(wd.y, 0) : 0, ch = Math.cos(A.heading), sh = Math.sin(A.heading);
      const flicker = wrath > 0.05 ? Math.pow(Math.max(0, Math.sin(time * 1.7) * Math.sin(time * 4.3 + 1.0)), 6) * wrath : 0;
      U.uAvWind.value.set(wx * ch - wz * sh, wx * sh + wz * ch, clamp(0.006 + num(env.windSpeed, 3) * 0.0012, 0.006, 0.03) * (1 - 0.5 * wDesc));
      const floor = Math.max(A.y + 16 * sc, ground(A.x, A.z));   // where the legs meet land, sea or the hill they stand in
      U.uAvMist.value.set(floor - 4 * sc, floor + (60 + 44 * ethereal) * sc, floor + 284 * sc, 60 * sc);
      U.uAvFx.value.set(0.5 + 0.45 * wMan + 0.3 * wMenu + 0.6 * flicker, 0.025 + 0.11 * night * (1 - wDesc) + 0.05 * wMan, 1.5 + 1.0 * wMan + 1.2 * night + 2 * flicker, 0.6 * pulse + 0.07 * wMan + 0.05 * wMenu);
      // seen from its own eyes the whole reach of its arms melts away (EYE_CLEAR); otherwise only what is right at the lens
      U.uAvView.value.set(centreFade, cam.aspect || 1.78, (eye ? EYE_CLEAR.START : 35) * sc, (eye ? EYE_CLEAR.END : 130) * sc);
      U.uAvAir.value.set((0.00009 + 0.0004 * clamp(num(env.fog, 0), 0, 1)) * (1 - 0.5 * wMan), 0.3 - 0.2 * wMan, clamp(0.5 * wrath + 0.25 * num(env.storm, 0), 0, 0.7));
      const cl = figure.design.cloth;
      U.uAvCloth.value.set(cl.stars + 0.4 * night, cl.wisps, clamp(cl.storm + 0.8 * wrath, 0, 1.6));

      if (!aura) { aura = createAura(lowQ() ? 12 : 26); scene.add(aura.group); }
      auraIn.camera = cam; auraIn.time = time;
      auraIn.base.set(A.x, floor, A.z);
      auraIn.headSize = HEAD_SIZE * sc; auraIn.scale = sc;
      auraIn.spread = framed ? 0.4 : 1;   // close by in the corner of the view, the rays and the crown's ring must not wash over the city
      auraIn.color.copy(_c).multiplyScalar(1.5);
      const seen = inView ? fade * descSeen * thin * (1 - 0.7 * wDesc) : 0;
      auraIn.halo = seen * clamp(0.85 * wMan + 0.45 * wMenu + 0.7 * pulse, 0, 1);
      auraIn.rays = seen * clamp(0.6 * wMan + 0.3 * wMenu + 0.8 * pulse, 0, 1);
      auraIn.crown = seen * pulse * 1.7; auraIn.crownT = pulseT;
      auraIn.mist = inView ? fade * descSeen * thin * (0.8 - 0.25 * wMan) * (1 - 0.5 * wDesc) * (1 - centreFade * 0.6) : 0;
      if (env.fogColor) { auraIn.shade.copy(env.fogColor).multiplyScalar(0.8); auraIn.lit.copy(env.fogColor).multiplyScalar(1.15); if (env.sunColor) { const sc = env.sunColor, ks = 0.1 * sunI; auraIn.lit.r += sc.r * ks; auraIn.lit.g += sc.g * ks; auraIn.lit.b += sc.b * ks; } }
      else { auraIn.shade.setRGB(0.55, 0.6, 0.7); auraIn.lit.setRGB(0.9, 0.92, 0.96); }
      aura.update(auraIn);
    }
    infoOut.x = A.x; infoOut.y = A.y; infoOut.z = A.z; infoOut.heading = A.heading; infoOut.presence = fade;
    infoOut.scale = sc; infoOut.framed = framed; infoOut.seen = root.visible ? fade * descSeen * thin : 0;
  }

  function gesture(kind, channel) { if (anim) anim.gesture(String(kind), !!channel); }

  // ───────────────────────── events ─────────────────────────
  const on = (name, fn) => { if (game.events && game.events.on) game.events.on(name, (e) => { try { fn(e || {}); } catch (err) { console.error('[godAvatar] ' + name, err); } }); };
  on('power:cast', (e) => {
    const def = POWER_BY_ID[e.powerId];
    if (!def || (game.state && game.state.god && game.state.god.form)) return;
    if (Number.isFinite(e.x) && Number.isFinite(e.z)) { castAt.set(e.x, num(e.y, 0), e.z); castT = 0; }
    gesture(def.domain, def.mode === 'channel');
  });
  on('god:levelup', () => { pulseT = 0; });
  on('state:replaced', () => { placed = false; brokenKey = ''; pulseT = 99; castT = 99; });
  on('form:changed', () => { castT = 99; });
  on('game:mode', () => { placed = false; });
  on('engine:quality', () => { brokenKey = ''; });

  return {
    update(rdt) {
      try { frame(rdt); } catch (e) { if (!warned) { warned = true; console.error('[godAvatar]', e); } }
    },
    headPosition() { return head; },
    handPosition() { return hand; },
    gesture,
    info() { return infoOut; },
    forceLevel(i) { forced = i === null || i === undefined ? null : Math.max(0, Math.min(1, i | 0)); },
  };
}
