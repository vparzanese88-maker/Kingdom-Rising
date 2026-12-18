// CAMERA RIG — engine.cameraRig (contract: docs/ARCHITECTURE.md §6). Owner: engine.
//
// Modes (rig.mode is a plain property; the controller may assign it directly):
//   'divine'    orbit camera over the land. focus rides the terrain; yaw/pitch/dist are damped toward their targets.
//               Camera position = focus + (sin yaw · cos pitch, sin pitch, cos yaw · cos pitch) · dist
//               (larger pitch = looking more steeply down).
//   'follow'    a target getter drives the focus. If the target has a `heading` (the god's animal body) the camera
//               sits third-person behind it; rotate() then orbits around it and zoom() scales the distance.
//               A target without heading (an inspected mortal) is simply tracked with the divine orbit.
//               A tree, building, rock or resource node (a stone outcrop) between the lens and the body — the line to
//               the focus (near its head) and, while that is clear, the line to the body's middle (t.mid) — pulls the
//               camera in front of it (sightBlock: trees and rocks as the vegetation draws them, see shapeProfile)
//               fast but continuously, never in one frame; a look-ahead line (body and lens where their velocities take
//               them in LOOK_AHEAD s) starts the pull-in before the obstacle cuts the line, and it eases back out
//               after OUT_HOLD s clear. One too close to the body for that (a crag or a standing stone at a serpent's
//               tail, a crown over it) makes it swing round, rise over it or drop under it on a critically damped
//               spring (findDodge → aimDodge: a target held DODGE_HOLD s, changed at most every SWITCH_MIN s, re-aimed
//               ahead of a foreseen cut, eased back behind the body once that view has been clear BACK_CLEAR s). If the
//               body stays hidden both hurry (HURRY), but nothing ever cuts: all the obstacles do to the lens moves it
//               at most LENS_V m/s (measured in the turning view: a drag turns the shift with it), and a running
//               body's head in a crown is not dived after (RUN_V). The swing's speed changes by at most SWING_A m/s²
//               at the lens. A pull-in short of a dive is taken at once; a deeper dive waits (keepFor: the lens holds
//               its distance) until the dodge search has found no other side (dodge poses inside an obstacle count as
//               blind: sightOut), and never comes nearer a running body than RUN_NEAR m; a look-ahead pull-in that
//               would hide the body now is not taken, and a pulled-in lens that hides the body while the unpulled
//               line is clear backs out at once. "Hidden" (hiddenT, the hurry) is judged at the lens as drawn.
//               Whatever the easing makes of the pose, the lens never stands inside a crown, a trunk, a rock or a
//               building (guardLens → pointInside): it is moved along its line to the focus to the nearest clear spot
//               (the side the body is seen from first), never nearer than GUARD_MIN m (a running body), and by at most
//               GUARD_V m/s beyond the body's own step (a short hop while the body is hidden, GUARD_CUT m at 46 fps
//               and less on shorter frames once hidden HOLD_LONG s); with no side in reach it stops short on the
//               obstacle's face (seen from there, or where the way on would pass through the obstacle) — except at a
//               few fps, where each frame is a still: a standing body right against an obstacle, no side clear, is
//               dived to (≤ DIVE_STILL m). A lens that got behind a big rock with the body against its far face still
//               passes through the rock at that hop speed (a few frames) rather than cut. The move to a side out of
//               reach is flown at GUARD_CHASE_V m/s, the faster hop only where the slower step would stand inside. On short frames (< GUARD_AHEAD_RT s) the
//               lens pose GUARD_AHEAD s ahead (its own velocity: a swing, a drag of the view, a run past a tree) is
//               tested as well, and a pose about to enter an obstacle pulls the lens in in front of it beforehand
//               (guardAhead → the pull-in goal, where the body is seen from there). The near plane is kept out of the
//               obstacles too (nearClear): brought in to NEAR_MIN m until its centre, corners and edge midpoints are
//               clear, the lens stepping at most NEAR_STEP m off the face along its line where even that is cut (the
//               step eased in at NEAR_IN_V and out at NEAR_OUT_V m/s).
//               The orbit offset (rotate) is kept within ±π (wrapOrbit; the eased orbit moves with it), so a turn
//               and a half of dragging is half a turn, and formControl's steering meets the orbit the short way.
//               The follow camera
//               runs on the frame's real length (game.realDt, ≤ 2 s) as the body does, so at 1 fps it does not trail.
//               The focus follows the body rigidly (plus a TRAIL lead); the yaw has ONE smoother (followOpts.smoothed:
//               formControl's followAngle) and the dodge is added on top of it as a view offset, so the steering never
//               feeds back into the camera. Shape profiles are built ahead on idle callbacks (prewarm; a short timer
//               where the browser has no requestIdleCallback), so the first look at a crag does not hitch.
//   'godseye'   the camera sits at the colossal god's head (game.godAvatar.headPosition()) and looks down at the
//               focus; zoom narrows the lens like a telescope.
//   'cinematic' slow orbit round state.civ.center (title screen).
//
// API: pan(dx, dz) WORLD metres on the ground plane (the controller converts from screen space) ·
//      panRelative(right, forward) camera-relative metres · rotate(dYaw, dPitch) radians · zoom(factor) ·
//      flyTo({x, z, dist?, yaw?, pitch?}, seconds) eased flight (0 = cut) · follow(getTarget|null, {dist?, pitch?, height?}) ·
//      shake(amount 0..1, seconds) · update(rdt) · position (THREE.Vector3, read-only) · fov.
import * as THREE from 'three';
import { heightAt, WORLD } from '../sim/world.js';
import { treesInRadius } from '../sim/civ/trees.js';
import { BUILDING_BY_ID } from '../sim/data/buildings.js';
import { scatterRocks, buildRock } from './vegetation/rocks.js';
import { renderKindFor } from './vegetation/trees.js';
import { KINDS, TREE_INFO, buildTreeModel } from './vegetation/treeModels.js';
import { hash1 } from './vegetation/geo.js';
import { nodeModel } from './structures/nodes.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrapPi = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const fin = (v, d) => (Number.isFinite(v) ? v : d);

const CAMERA_LIMITS = { MIN_DIST: 15, MAX_DIST: 2500, MIN_PITCH: 0.1, MAX_PITCH: 1.5, FOV: 50 };

// ── shapes as drawn: voxel maps of the real models ───────────────────────────────────────────────────────────
// Trees and rocks are tested against the very models the vegetation draws, placed with the same transform. Each model
// is voxelised once (per layer: a tree's bark, its leaves): a square grid over its ground, 64 slices up its height,
// a bit set where the surface passes. Every voxel also takes in its 26 neighbours, so a line sampled every half voxel
// can only err on the side of the model (it never slips through a drawn face), and gaps in a crown stay gaps.
const VOX_SLICES = 64;

/**
 * Voxel map of a model (model units, y up). layers: arrays of BufferGeometry (a tree: [[bark], [leaves]]); cell: the
 * grid's square size (slices are as tall, or taller for a tall model); half: the grid covers ±half; solid: a closed
 * model (a rock, a crag): its skin and everything the open air cannot reach (solidOf) in m, f and raw alike. → {cell, half, n, yb (foot of slice 0), ys
 * (slice height), step (sampling step along a line), m: Uint32Array[] per layer (2 words = 64 slices per square, grown
 * by one), f: the same filled from the lowest to the highest set voxel of each square (the volume a crown encloses),
 * raw: the voxels the faces pass, not grown, reach (furthest set voxel from the model's axis), y0, y1 (lowest and
 * highest set voxel)}. Pure.
 */
export function shapeProfile(layers, cell, half, solid = false) {
  const n = Math.ceil((half * 2) / cell), N = n * n;
  let gy0 = Infinity, gy1 = -Infinity;
  for (const geos of layers) for (const g of geos || []) {
    const a = g && g.attributes && g.attributes.position && g.attributes.position.array;
    if (a) for (let i = 1; i < a.length; i += 3) { if (a[i] < gy0) gy0 = a[i]; if (a[i] > gy1) gy1 = a[i]; }
  }
  if (!(gy1 >= gy0)) { gy0 = 0; gy1 = 1; }
  const ys = Math.max(cell, (gy1 - gy0) / (VOX_SLICES - 2) + 1e-6), yb = gy0 - ys, spacing = cell * 0.45;
  const P = { cell, half, n, yb, ys, step: spacing, m: [], f: [], raw: [], reach: 0, y0: Infinity, y1: -Infinity };
  for (const geos of layers) {
    const M = new Uint32Array(N * 2), ic = 1 / cell, iys = 1 / ys;
    const put = (x, y, z) => {
      const ix = Math.floor((x + half) * ic), iz = Math.floor((z + half) * ic), yi = Math.floor((y - yb) * iys);
      if (ix < 0 || iz < 0 || ix >= n || iz >= n || yi < 0 || yi >= VOX_SLICES) return;
      M[((iz * n + ix) << 1) + (yi >> 5)] |= 1 << (yi & 31);
    };
    for (const g of geos || []) {
      const pos = g && g.attributes && g.attributes.position, idx = g && g.index;
      if (!pos) continue;
      const a = pos.array, cnt = idx ? idx.count : pos.count, ia = idx ? idx.array : null;
      for (let t = 0; t + 2 < cnt; t += 3) {
        // a grid of points over the face, no further apart than `spacing` along either edge from its first corner,
        // plus its third edge
        const i0 = (ia ? ia[t] : t) * 3, i1 = (ia ? ia[t + 1] : t + 1) * 3, i2 = (ia ? ia[t + 2] : t + 2) * 3;
        const x0 = a[i0], y0 = a[i0 + 1], z0 = a[i0 + 2];
        const e1x = a[i1] - x0, e1y = a[i1 + 1] - y0, e1z = a[i1 + 2] - z0, e2x = a[i2] - x0, e2y = a[i2 + 1] - y0, e2z = a[i2 + 2] - z0;
        const mu = Math.min(300, Math.max(1, Math.ceil(Math.hypot(e1x, e1y, e1z) / spacing))), mv = Math.min(300, Math.max(1, Math.ceil(Math.hypot(e2x, e2y, e2z) / spacing)));
        for (let u = 0; u <= mu; u++) {
          const fu = u / mu, vmax = Math.floor((1 - fu) * mv + 1e-9);
          for (let v = 0; v <= vmax; v++) {
            const fv = v / mv;
            put(x0 + e1x * fu + e2x * fv, y0 + e1y * fu + e2y * fv, z0 + e1z * fu + e2z * fv);
          }
        }
        const m3 = Math.min(300, Math.max(1, Math.ceil(Math.hypot(e2x - e1x, e2y - e1y, e2z - e1z) / spacing)));
        for (let w = 0; w <= m3; w++) {
          const f = w / m3;
          put(a[i1] + (a[i2] - a[i1]) * f, a[i1 + 1] + (a[i2 + 1] - a[i1 + 1]) * f, a[i1 + 2] + (a[i2 + 2] - a[i1 + 2]) * f);
        }
      }
    }
    // grow every voxel by one: up and down within each square, then into the 8 squares round it
    const V = new Uint32Array(N * 2);
    for (let k = 0; k < N; k++) {
      const w0 = M[k << 1], w1 = M[(k << 1) + 1];
      V[k << 1] = w0 | (w0 << 1) | (w0 >>> 1) | (w1 << 31);
      V[(k << 1) + 1] = w1 | (w1 << 1) | (w0 >>> 31) | (w1 >>> 1);
    }
    const G = new Uint32Array(N * 2);
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
      const k = iz * n + ix;
      if (!(V[k << 1] | V[(k << 1) + 1])) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        const j = jz * n + jx;
        G[j << 1] |= V[k << 1]; G[(j << 1) + 1] |= V[(k << 1) + 1];
      }
    }
    const F = new Uint32Array(N * 2);
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
      const k = iz * n + ix, w0 = G[k << 1], w1 = G[(k << 1) + 1];
      if (!(w0 | w1)) continue;
      const fx = Math.max(Math.abs(ix * cell - half), Math.abs((ix + 1) * cell - half)), fz = Math.max(Math.abs(iz * cell - half), Math.abs((iz + 1) * cell - half));
      P.reach = Math.max(P.reach, Math.hypot(fx, fz));
      const lowBit = w0 ? 31 - Math.clz32(w0 & -w0) : 32 + 31 - Math.clz32(w1 & -w1), highBit = w1 ? 63 - Math.clz32(w1) : 31 - Math.clz32(w0);
      P.y0 = Math.min(P.y0, yb + lowBit * ys); P.y1 = Math.max(P.y1, yb + (highBit + 1) * ys);
      // every slice from the lowest set one to the highest
      for (let b = lowBit; b <= highBit; b++) F[(k << 1) + (b >> 5)] |= 1 << (b & 31);
    }
    if (solid) {
      const S = solidOf(G, n, Math.max(0, Math.ceil((0.05 - yb) / ys)));
      P.m.push(S); P.f.push(S); P.raw.push(S);
    } else { P.m.push(G); P.f.push(F); P.raw.push(M); }
  }
  if (!Number.isFinite(P.y0)) { P.y0 = 0; P.y1 = 0; }
  return P;
}

/**
 * The solid of a closed model from its (grown) skin G (n × n squares, 64-slice columns): the skin and every voxel the
 * open air cannot reach — the air comes in from above and from the sides, never from under the ground (slices below
 * g0), so a crag's open underside stays solid and the space under an overhang stays air. Pure.
 */
function solidOf(G, n, g0) {
  const N = n * n, E = new Uint32Array(N * 2);
  const a0 = g0 >= 32 ? 0 : (~0 << g0) >>> 0, a1 = g0 <= 32 ? 0xffffffff : g0 >= 64 ? 0 : (~0 << (g0 - 32)) >>> 0;   // above ground
  for (let k = 0; k < N; k++) {
    const w0 = G[k << 1], w1 = G[(k << 1) + 1];
    // the air over the top of each square
    if (w1) { const hb = 31 - Math.clz32(w1); E[(k << 1) + 1] = hb >= 31 ? 0 : (~0 << (hb + 1)) >>> 0; }
    else if (w0) { const hb = 31 - Math.clz32(w0); E[k << 1] = (hb >= 31 ? 0 : (~0 << (hb + 1)) >>> 0) & a0; E[(k << 1) + 1] = a1; }
    else { E[k << 1] = a0; E[(k << 1) + 1] = a1; }
  }
  // spread the air through free voxels, sweeping the grid both ways until nothing changes
  for (let pass = 0, changed = true; changed && pass < 200; pass++) {
    changed = false;
    for (let q = 0; q < N; q++) {
      const k = pass & 1 ? N - 1 - q : q, ix = k % n, iz = (k - ix) / n;
      const f0 = ~G[k << 1] & a0, f1 = ~G[(k << 1) + 1] & a1;
      let v0 = E[k << 1], v1 = E[(k << 1) + 1];
      const side = (j) => { v0 |= E[j << 1]; v1 |= E[(j << 1) + 1]; };
      if (ix > 0) side(k - 1); else { v0 |= a0; v1 |= a1; }
      if (ix < n - 1) side(k + 1); else { v0 |= a0; v1 |= a1; }
      if (iz > 0) side(k - n); else { v0 |= a0; v1 |= a1; }
      if (iz < n - 1) side(k + n); else { v0 |= a0; v1 |= a1; }
      v0 &= f0; v1 &= f1;
      // up and down the column through free voxels
      v0 >>>= 0; v1 >>>= 0;
      for (let it = 0; it < 64; it++) {
        const u0 = ((v0 | (v0 << 1) | (v0 >>> 1) | (v1 << 31)) & f0) >>> 0, u1 = ((v1 | (v1 << 1) | (v1 >>> 1) | (v0 >>> 31)) & f1) >>> 0;
        if (u0 === v0 && u1 === v1) break;
        v0 = u0; v1 = u1;
      }
      if (v0 !== E[k << 1] || v1 !== E[(k << 1) + 1]) { E[k << 1] = v0; E[(k << 1) + 1] = v1; changed = true; }
    }
  }
  const S = new Uint32Array(N * 2);
  for (let k = 0; k < N * 2; k++) S[k] = ((~E[k] & (k & 1 ? a1 : a0)) | G[k]) >>> 0;
  return S;
}

/** Is the voxel of layer l of profile P that holds the model-space point (x, y, z) set? (which: 1 in P.f, 2 in P.raw) */
function profileHas(P, l, x, y, z, which = 0) {
  const ix = Math.floor((x + P.half) / P.cell), iz = Math.floor((z + P.half) / P.cell), yi = Math.floor((y - P.yb) / P.ys);
  if (ix < 0 || iz < 0 || ix >= P.n || iz >= P.n || yi < 0 || yi >= VOX_SLICES) return false;
  return (((which === 1 ? P.f : which === 2 ? P.raw : P.m)[l][((iz * P.n + ix) << 1) + (yi >> 5)] >>> (yi & 31)) & 1) === 1;
}

// A placed model (the instance transform of trees.js / rocks.js): world = T + R(θ)·(s·x, sy·y, s·z) + y·(hx, 0, hz)
// (a turn θ about +Y, a scale, and a lean: the up axis sheared by hx, hz metres per model unit). Fields:
// {x, y, z (T), c, sn (cos θ, sin θ), s, sy, hx, hz}.
const _lp = { x: 0, y: 0, z: 0 };
function toModel(pl, wx, wy, wz, out) {
  const ly = (wy - pl.y) / pl.sy, dx = wx - pl.x - pl.hx * ly, dz = wz - pl.z - pl.hz * ly;
  out.x = (pl.c * dx - pl.sn * dz) / pl.s; out.y = ly; out.z = (pl.sn * dx + pl.c * dz) / pl.s;
  return out;
}

// 14 directions (the axes and the diagonals of a cube) for walledIn
const WALL_DIRS = [];
for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) WALL_DIRS.push([x, y, z]);
for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) WALL_DIRS.push([x / Math.sqrt(3), y / Math.sqrt(3), z / Math.sqrt(3)]);
const HOLD_R = 1.0;   // metres: faces this close in nearly every direction hold the focus (a bird in a crown)
/** Do the faces of layer l of P (its raw voxels) meet 12 or more of 14 rays of length r (model units) from (x, y, z)? */
function walledIn(P, l, x, y, z, r) {
  let hit = 0;
  for (let i = 0; i < WALL_DIRS.length; i++) {
    const d = WALL_DIRS[i];
    for (let u = 0; u <= r; u += P.step) if (profileHas(P, l, x + d[0] * u, y + d[1] * u, z + d[2] * u, 2)) { hit++; break; }
    if (hit + (WALL_DIRS.length - 1 - i) < 12) return false;
  }
  return hit >= 12;
}

/**
 * Does layer l of P (placed at pl) hold the model-space point (x, y, z) all round: deep within what it encloses (the
 * points HOLD_R away in 12 of 14 directions are too — in all 14 for a solid model: a body hugging a crag's wall is not
 * in it), with its faces within HOLD_R in nearly every direction? (A voxel is met wherever in it the face passes: rays
 * shorter by its diagonal meet only faces within HOLD_R.)
 */
function holds(P, l, pl, x, y, z) {
  if (!profileHas(P, l, x, y, z, 1)) return false;
  const r = HOLD_R / Math.max(0.05, Math.min(pl.s, pl.sy)), solid = P.m[l] === P.f[l];
  let open = 0;
  for (const d of WALL_DIRS) if (!profileHas(P, l, x + d[0] * r, y + d[1] * r, z + d[2] * r, 1) && ++open > (solid ? 0 : 2)) return false;
  return walledIn(P, l, x, y, z, r - Math.hypot(P.cell, P.ys, P.cell));
}

/** Is any of layers 0 … nl-1 of P set at (x, y, z)? */
const anyHas = (P, nl, x, y, z) => { for (let l = 0; l < nl; l++) if (profileHas(P, l, x, y, z)) return true; return false; };

/**
 * Where the segment from the focus f along d (world) first enters layers 0 … nl-1 of the placed model (profile P at
 * placement pl): t in [0, 1], 1 = it does not. The line is sampled every half voxel, counted from the focus, so a
 * camera pulled in along the same line sees the same samples; `best`: only entries before it matter.
 * Near the focus:
 *  · held all round — the focus is within what the outer layer (nl-1: the leaves, a rock's body) encloses, with its
 *    faces within HOLD_R in nearly every direction (a bird in a thick crown, a body in a cleft): no camera spot clears
 *    that, so the stretch of line inside that volume is left out (with the limbs in it) and only what the line meets
 *    after leaving it counts. A body under the edge of a crown, or in a thin one, is not held: the leaves and the
 *    trunk count.
 *  · at the model's flank — in a grown voxel but with open air beside it: the line must leave the model within a short
 *    step, or it counts as running on into it (0).
 */
function shapeEntry(P, nl, pl, fx, fy, fz, dx, dy, dz, best) {
  const a = toModel(pl, fx, fy, fz, _lp), ax = a.x, ay = a.y, az = a.z;
  const b = toModel(pl, fx + dx, fy + dy, fz + dz, _lp), ux = b.x - ax, uy = b.y - ay, uz = b.z - az;
  const ll = Math.hypot(ux, uy, uz);
  if (!(ll > 1e-9)) return 1;
  let t0 = 0, t1 = Math.min(1, best);
  // within reach of the model's axis …
  const h2 = ux * ux + uz * uz, R = P.reach;
  if (h2 > 1e-12) {
    const bb = (ax * ux + az * uz) / h2, cc = (ax * ax + az * az - R * R) / h2, disc = bb * bb - cc;
    if (disc <= 0) return 1;
    const q = Math.sqrt(disc);
    t0 = Math.max(t0, -bb - q); t1 = Math.min(t1, -bb + q);
  } else if (ax * ax + az * az > R * R) return 1;
  // … and between its foot and its top
  if (Math.abs(uy) > 1e-12) {
    let e0 = (P.y0 - ay) / uy, e1 = (P.y1 - ay) / uy;
    if (e0 > e1) { const t = e0; e0 = e1; e1 = t; }
    t0 = Math.max(t0, e0); t1 = Math.min(t1, e1);
  } else if (ay < P.y0 || ay > P.y1) return 1;
  if (t0 > t1) return 1;
  const dt = P.step / ll;
  let j = 1;
  if (t0 <= 0) {
    const e = Math.max(P.cell, P.ys) * 1.5 + 0.3 / Math.max(0.05, Math.min(pl.s, pl.sy)), o = nl - 1;
    const held = holds(P, o, pl, ax, ay, az);
    if (held) {
      for (;; j++) {
        const t = j * dt;
        if (t >= 1 || t >= best) return 1;
        if (!profileHas(P, o, ax + ux * t, ay + uy * t, az + uz * t, 1)) break;
      }
    } else if (anyHas(P, nl, ax, ay, az)) {
      const lim = e + P.step * 2;
      for (;; j++) {
        const t = j * dt;
        if (t * ll > lim) return 0;
        if (t >= 1) return 1;
        if (!anyHas(P, nl, ax + ux * t, ay + uy * t, az + uz * t)) break;
      }
    }
  }
  for (j = Math.max(j, Math.floor(t0 / dt)); ; j++) {
    const t = j * dt;
    if (t > t1 + dt || t >= best) return 1;
    const tc = Math.min(t, 1);
    if (anyHas(P, nl, ax + ux * tc, ay + uy * tc, az + uz * tc)) return Math.max(0, (j - 1) * dt);
    if (t >= 1) return 1;
  }
}

// Trees: the near model of the species trees.js DRAWS for each sim tree (render/vegetation/trees.js renderKindFor:
// many sim palms are drawn as olives, figs, shrubs or cypresses), turned, scaled with its per-tree size jitter and
// leaning as trees.js writeTree places it (keep TREE_LEAN in step with its LEAN). Bark and leaves are separate layers,
// so a line under a crown and beside the trunk is clear. A tree drawn without leaves (a dead snag, a drowned one)
// screens with its bark only; stumps and trees under the sea are not tested.
const TREE_KIND_INDEX = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const TREE_LEAN = [0.05, 0.035, 0.1, 0.012, 0.07, 0.05, 0.04, 0.08, 0.06];   // per KINDS entry (trees.js LEAN)
const TREE_HEIGHT = KINDS.map((k) => TREE_INFO[k].height);
const TREE_CELL = 0.2, TREE_HALF = 8.6;   // model units: 86 × 86 squares × 64 slices (0.2 … 0.27 m) per layer
/** No drawn tree reaches further than this (metres) from its trunk: the widest crown (plane) at the largest scale. */
export const TREE_REACH = 17;
const treeProfiles = new Map();
/** Voxel map of the near model of drawn species index k (built once, on first use). */
export function treeProfile(k) {
  let P = treeProfiles.get(k);
  if (!P) {
    const m = buildTreeModel(KINDS[k] || 'oak');
    P = shapeProfile([[m.near.bark], [m.near.leaf]], TREE_CELL, TREE_HALF);
    treeProfiles.set(k, P);
  }
  return P;
}
const treeFert = (w, x, z) => {
  const F = w && w.fertility, G = w && w.grid;
  if (!F || !G) return 0.5;
  const ix = clamp(Math.round((x + WORLD.HALF) / w.cell), 0, G - 1), iz = clamp(Math.round((z + WORLD.HALF) / w.cell), 0, G - 1);
  const f = F[iz * G + ix];
  return f === f ? f : 0.5;
};
const _tp = { x: 0, y: 0, z: 0, c: 1, sn: 0, s: 1, sy: 1, hx: 0, hz: 0, k: 0, nl: 2 };
/**
 * How tree t is drawn (trees.js): fills out {placement, k (drawn species index), nl (layers: 2 with leaves, 1 bark
 * only)}; false when nothing worth testing is drawn (a stump, a tree under the sea). world (optional) gives the sea
 * level and fertility for the species swap; without it the sim's kind is drawn. lite: the 'low' preset's species mix.
 */
function treeDrawn(t, groundAt, world, lite, out) {
  const st = (t.state | 0) > 3 ? 0 : t.state | 0;
  if (st === 3) return false;
  const x = +t.x || 0, z = +t.z || 0, g = groundAt ? groundAt(x, z) : 0, id = t.id | 0;
  const sk = TREE_KIND_INDEX[t.kind] ?? 0, sea = world && Number.isFinite(world.seaLevel) ? world.seaLevel : -Infinity;
  const k = world ? renderKindFor(sk, id, g - (world.seaLevel || 0), treeFert(world, x, z), !!lite) : sk;
  const sc = clamp(+t.scale || 1, 0.05, 4);
  let nl = st === 2 ? 1 : 2;
  const depth = sea - g;
  if (depth > 0.5) {
    if (depth > TREE_HEIGHT[k] * sc * 0.75) return false;
    nl = 1;                                                    // drowned: bare
  }
  const s = sc * (0.86 + 0.28 * hash1(id, 7)), sy = s * (0.9 + 0.22 * hash1(id, 13)), rot = hash1(id, 1) * 6.2831853, lean = TREE_LEAN[k] || 0;
  out.x = x; out.y = g; out.z = z; out.c = Math.cos(rot); out.sn = Math.sin(rot); out.s = s; out.sy = sy;
  out.hx = (hash1(id, 3) - 0.5) * 2 * lean * sy; out.hz = (hash1(id, 5) - 0.5) * 2 * lean * sy;
  out.k = k; out.nl = nl;
  return true;
}

/**
 * Where and how tree t is drawn, as the camera tests it (see treeDrawn): {k (drawn species index into KINDS), nl,
 * x, y, z, c, sn, s, sy, hx, hz} (a new object), or null when nothing is tested. For tests and tools.
 */
export function treePlacement(t, groundAt, world = null, lite = false) {
  return t && treeDrawn(t, groundAt, world, lite, _tp) ? { ..._tp } : null;
}

/** Does tree t, as drawn, hold the point (x, y, z) all round (a bird deep in its crown)? For tests and tools. */
export function treeHolds(t, x, y, z, groundAt, world = null, lite = false) {
  if (!t || !treeDrawn(t, groundAt, world, lite, _tp)) return false;
  const a = toModel(_tp, x, y, z, { x: 0, y: 0, z: 0 });
  return holds(treeProfile(_tp.k), _tp.nl - 1, _tp, a.x, a.y, a.z);
}

/**
 * How far along the sight line from the followed body (f) to the camera (c) the first tree stands in the way:
 * 1 = the line is clear; t < 1 = a tree's bark or leaves are entered at t of the way (the camera should sit nearer
 * than that). Trees that hold the body all round (it is in a crown) are ignored: no camera spot clears them.
 * trees: [{id, x, z, kind, scale, state}] (state 3 stump: ignored; 2 dead snag: bark only); groundAt(x, z) → metres.
 * world (optional): the sea level and fertility for the species trees.js draws (else the sim's kind); lite: the 'low'
 * preset. Pure.
 */
export function sightClearance(fx, fy, fz, cx, cy, cz, trees, groundAt, world = null, lite = false) {
  const dx = cx - fx, dz = cz - fz, dy = cy - fy;
  if (!(dx * dx + dz * dz + dy * dy > 1e-9) || !trees || !trees.length) return 1;
  let best = 1;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t || !treeDrawn(t, groundAt, world, lite, _tp)) continue;
    // broad phase: the segment's distance from the trunk against the widest this tree can reach
    const ox = _tp.x - fx, oz = _tp.z - fz, h2 = dx * dx + dz * dz;
    const P = treeProfile(_tp.k);
    const u = h2 > 1e-9 ? clamp((ox * dx + oz * dz) / h2, 0, 1) : 0, R = P.reach * _tp.s + (Math.abs(_tp.hx) + Math.abs(_tp.hz)) * Math.max(0, P.y1);
    if ((ox - dx * u) * (ox - dx * u) + (oz - dz * u) * (oz - dz * u) > R * R) continue;
    const e = shapeEntry(P, _tp.nl, _tp, fx, fy, fz, dx, dy, dz, best);
    if (e < best) best = e;
  }
  return best;
}

// Buildings as the camera sees them: an oriented box over the footprint (data/buildings.js w × d, a little grown for
// porches and eaves) up to a little over the catalogue height (roof ridges, finials and towers run past it). Ring walls
// and aqueducts (shape 'ring' / 'linear') have no inside to guard. A building raised by aether floats 9 m up.
const BLD_GROW = 1.12, BLD_TALL = 1.25, BLD_FLOAT = 9;
const BLD_TURNED = new Set(['harbor', 'shipyard', 'fisher_hut']);   // the renderer turns these to face the water: any heading
// Works whose footprint is mostly open ground round one solid mass: the camera tests use that mass instead of the
// footprint (half-width, half-depth and height in metres, in the building's own frame; render/structures/models).
// The standing stone is one slab ≤ 1.5 × 0.85 m and ≤ 4.9 m tall (turned up to ±0.3 rad and leaning ≤ 0.3 m) on a
// 3 × 3 m plot: a small body slithering round its foot is inside the plot but beside the stone.
const BLD_CORE = { standing_stone: { hw: 0.95, hd: 0.7, h: 5.2 } };

/** Box of building b for the camera tests: fills out {c, s, hw, hd, y0, y1}; false for works with no box. */
function bldBox(b, def, groundAt, pad, out) {
  if (!b || !def || def.shape === 'ring' || def.shape === 'linear' || !(def.w > 0) || !(def.d > 0) || !(def.h > 0)) return false;
  const g = groundAt ? groundAt(b.x, b.z) : fin(b.y, 0);
  const rot = fin(b.rot, 0), up = b.floating && b.type !== 'floating_sanctum' && b.type !== 'citadel' ? BLD_FLOAT : 0;
  out.c = Math.cos(rot); out.s = Math.sin(rot);
  const core = BLD_CORE[b.type];
  if (core) {
    out.hw = core.hw + pad; out.hd = core.hd + pad;
    out.y0 = g + up - 0.5; out.y1 = g + up + core.h + pad;
    return true;
  }
  const free = BLD_TURNED.has(b.type), w = free ? Math.max(def.w, def.d) : def.w, d = free ? w : def.d;
  out.hw = w * 0.5 * BLD_GROW + pad; out.hd = d * 0.5 * BLD_GROW + pad;
  out.y0 = g + up - 0.5; out.y1 = g + up + def.h * BLD_TALL + pad;
  return true;
}
const _bb = { c: 1, s: 0, hw: 0, hd: 0, y0: 0, y1: 0 };
const _sl = { t0: 0, t1: 1 };
/** One slab of a segment-box test: narrows _sl to where o + t·d lies in [lo, hi]; false once nothing is left. */
function slab(o, d, lo, hi) {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let a = (lo - o) / d, e = (hi - o) / d;
  if (a > e) { const t = a; a = e; e = t; }
  if (a > _sl.t0) _sl.t0 = a;
  if (e < _sl.t1) _sl.t1 = e;
  return _sl.t0 <= _sl.t1;
}

/**
 * How far the point (x, y, z) must rise to stand clear over the roofs of the buildings whose footprint (grown by
 * `pad` metres) holds it: 0 = it is not inside any building. buildings: [{x, z, y?, rot, type, floating?}];
 * defOf(type) → {w, d, h, shape?}; groundAt(x, z) → metres. Pure.
 */
export function buildingLift(x, y, z, buildings, defOf, groundAt, pad = 2) {
  if (!buildings || !buildings.length) return 0;
  let need = 0;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b) continue;
    const def = defOf(b.type);
    if (!def || !(def.w > 0)) continue;
    const dx = x - b.x, dz = z - b.z, R = (Math.max(def.w, def.d) * 0.75 * BLD_GROW + pad);
    if (dx * dx + dz * dz > R * R) continue;                // broad phase: outside the circle round the box
    if (!bldBox(b, def, groundAt, pad, _bb)) continue;
    // into the building's own frame (the model is turned by rot about +Y)
    const lx = dx * _bb.c - dz * _bb.s, lz = dx * _bb.s + dz * _bb.c;
    if (Math.abs(lx) > _bb.hw || Math.abs(lz) > _bb.hd || y < _bb.y0 || y > _bb.y1) continue;
    need = Math.max(need, _bb.y1 - y);
  }
  return need;
}

/**
 * Like sightClearance, for buildings: how far along the sight line from the followed body (f) to the camera (c) the
 * first building's box is entered (1 = the line is clear). A building that holds the body itself is ignored. Pure.
 */
export function buildingClearance(fx, fy, fz, cx, cy, cz, buildings, defOf, groundAt, pad = 0.4) {
  if (!buildings || !buildings.length) return 1;
  const dx = cx - fx, dy = cy - fy, dz = cz - fz, mx = (fx + cx) * 0.5, mz = (fz + cz) * 0.5, half = Math.hypot(dx, dz) * 0.5;
  let best = 1;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b) continue;
    const def = defOf(b.type);
    if (!def || !(def.w > 0)) continue;
    const R = Math.max(def.w, def.d) * 0.75 * BLD_GROW + pad + half;
    if ((b.x - mx) * (b.x - mx) + (b.z - mz) * (b.z - mz) > R * R) continue;
    if (!bldBox(b, def, groundAt, pad, _bb)) continue;
    const ox = fx - b.x, oz = fz - b.z, c = _bb.c, s = _bb.s;
    const lx = ox * c - oz * s, lz = ox * s + oz * c, ux = dx * c - dz * s, uz = dx * s + dz * c;
    const inside = () => Math.abs(lx) <= _bb.hw && Math.abs(lz) <= _bb.hd && fy >= _bb.y0 && fy <= _bb.y1;
    // a body hugging the wall is inside the padded box but not the building: test the bare box then
    if (inside() && (pad <= 0 || !bldBox(b, def, groundAt, 0, _bb) || inside())) continue;   // the body is inside
    // slab test of the segment against the box (local x, y, local z)
    _sl.t0 = 0; _sl.t1 = 1;
    const ok = slab(lx, ux, -_bb.hw, _bb.hw) && slab(fy, dy, _bb.y0, _bb.y1) && slab(lz, uz, -_bb.hd, _bb.hd);
    const t0 = _sl.t0;
    if (ok && t0 < best) best = Math.max(0, t0);
  }
  return best;
}

// Rocks as the camera sees them: the model render/vegetation/rocks.js draws for the rock (a big one, s ≥ 4.5, its
// fine near shape; a small one its own coarse shape; keep ROCK_SHAPES and the seeds in step with rocks.js), placed with
// its instance transform (turned, scaled by s, sunk 0.12·s, leaning by its tilt). Pure helpers below.
const ROCK_SHAPES = [[1, 0.78, 0.9], [1.3, 0.55, 0.95], [0.8, 1.3, 0.75]];   // boulder · slab · spire (rocks.js SHAPES)
const ROCK_BIG = 4.5, ROCK_MAP_CELL = 0.05, ROCK_HALF = 2.1;   // model units (metres per unit of s)
/** No drawn rock reaches further than this (metres) from its centre: the widest slab at the largest scale, leaning. */
export const ROCK_REACH = 30;
const rockProfiles = new Map();
/** Voxel map of the rock model drawn for shape v (0 boulder · 1 slab · 2 spire), big or small (built once). */
export function rockProfile(v, big) {
  const key = (v | 0) * 2 + (big ? 1 : 0);
  let P = rockProfiles.get(key);
  if (!P) {
    const sh = ROCK_SHAPES[v | 0] || ROCK_SHAPES[0];
    const geo = big ? buildRock(101 + (v | 0) * 17, 3, sh) : buildRock(301 + (v | 0) * 29, 1, sh);
    P = shapeProfile([[geo]], ROCK_MAP_CELL, ROCK_HALF, true);
    geo.dispose();
    rockProfiles.set(key, P);
  }
  return P;
}
const _kp = { x: 0, y: 0, z: 0, c: 1, sn: 0, s: 1, sy: 1, hx: 0, hz: 0 };
function rockPlace(k, groundAt, out) {
  const s = Number.isFinite(k.s) ? Math.max(0.05, k.s) : 1, rot = fin(k.rot, 0), tilt = fin(k.tilt, 0);
  out.x = k.x; out.z = k.z; out.y = (groundAt ? groundAt(k.x, k.z) : 0) - s * 0.12;
  out.c = Math.cos(rot); out.sn = Math.sin(rot); out.s = s; out.sy = s; out.hx = tilt * s; out.hz = tilt * 0.6 * s;
  return out;
}
/** How far (metres) rock k reaches from its centre as drawn. */
export function rockReach(k) {
  const s = Number.isFinite(k.s) ? Math.max(0.05, k.s) : 1, P = rockProfile(k.v | 0, s >= ROCK_BIG), tilt = Math.abs(fin(k.tilt, 0));
  return P.reach * s + tilt * 1.17 * s * Math.max(0, P.y1);
}

/**
 * Like sightClearance, for rocks: how far along the sight line from the followed body (f) to the camera (c) the
 * first rock is entered (1 = clear). rocks: [{x, z, s, v, rot, tilt, hidden?}] (rocks.js scatterRocks); groundAt(x, z)
 * → metres. A rock that holds the body all round (it lies in a cleft) is ignored. Pure.
 */
export function rockClearance(fx, fy, fz, cx, cy, cz, rocks, groundAt) {
  if (!rocks || !rocks.length) return 1;
  const dx = cx - fx, dy = cy - fy, dz = cz - fz, h2 = dx * dx + dz * dz;
  let best = 1;
  for (let i = 0; i < rocks.length; i++) {
    const k = rocks[i];
    if (!k || k.hidden || !Number.isFinite(k.x) || !Number.isFinite(k.z)) continue;
    const ox = k.x - fx, oz = k.z - fz, u = h2 > 1e-9 ? clamp((ox * dx + oz * dz) / h2, 0, 1) : 0, R = rockReach(k);
    if ((ox - dx * u) * (ox - dx * u) + (oz - dz * u) * (oz - dz * u) > R * R) continue;
    const s = Number.isFinite(k.s) ? Math.max(0.05, k.s) : 1;
    const e = shapeEntry(rockProfile(k.v | 0, s >= ROCK_BIG), 1, rockPlace(k, groundAt, _kp), fx, fy, fz, dx, dy, dz, best);
    if (e < best) best = e;
  }
  return best;
}

// Resource nodes (state.world.nodes: stone, ore and marble crags, crystal clusters, berry thickets, springs) are
// drawn by render/structures/nodes.js from shared models, turned (id · 1.731) and scaled r / 6 (0.35 … 3). A stone
// crag is up to 5.8 m across and 4 m tall at scale 1 — 10 m wide and 6 m tall for the largest — and lopsided, so the
// camera tests the model itself: a solid voxel map of it (shapeProfile), placed as nodes.js places it.
const NP_CELL = 0.15, NP_HALF = 9.2;   // model units (metres at scale 1)
const NODE_BASE_R = 6;

/** Solid voxel map of a node model ({groups:[{parts:[{geo}]}]}, model units, y up from the ground). Pure. */
export function nodeProfile(model) {
  const geos = [];
  for (const g of (model && model.groups) || []) for (const p of g.parts || []) if (p.geo) geos.push(p.geo);
  return shapeProfile([geos], NP_CELL, NP_HALF, true);
}

const _np = { x: 0, y: 0, z: 0, c: 1, sn: 0, s: 1, sy: 1, hx: 0, hz: 0 };
/**
 * Like rockClearance, for resource nodes: [{id, x, z, kind, r, amount}] (used-up nodes and fish shoals are not there
 * to see); profileOf(kind, variant) → nodeProfile of the model drawn (or null). A node that holds the focus all round
 * (a body in a cleft of a crag) is left out up to where the line leaves it. Pure (given a pure profileOf).
 */
export function nodeClearance(fx, fy, fz, cx, cy, cz, nodes, groundAt, profileOf) {
  if (!nodes || !nodes.length || !profileOf) return 1;
  const dx = cx - fx, dy = cy - fy, dz = cz - fz, h2 = dx * dx + dz * dz;
  let best = 1;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || n.kind === 'fish' || !(n.amount > 0) || !Number.isFinite(n.x) || !Number.isFinite(n.z)) continue;
    const s = clamp((Number.isFinite(n.r) && n.r > 0 ? n.r : NODE_BASE_R) / NODE_BASE_R, 0.35, 3);
    // broad phase: the segment's distance from the node against the furthest any node model reaches
    const ox = n.x - fx, oz = n.z - fz, u = h2 > 1e-9 ? clamp((ox * dx + oz * dz) / h2, 0, 1) : 0, R = NP_HALF * 1.42 * s;
    if ((ox - dx * u) * (ox - dx * u) + (oz - dz * u) * (oz - dz * u) > R * R) continue;
    const P = profileOf(n.kind, Math.abs(n.id | 0) % 3);
    if (!P) continue;
    const rot = ((n.id | 0) * 1.731) % (Math.PI * 2);
    _np.x = n.x; _np.z = n.z; _np.y = groundAt ? groundAt(n.x, n.z) : 0; _np.c = Math.cos(rot); _np.sn = Math.sin(rot); _np.s = s; _np.sy = s;
    const e = shapeEntry(P, 1, _np, fx, fy, fz, dx, dy, dz, best);
    if (e < best) best = e;
  }
  return best;
}

/**
 * The follow camera's sight line, everything together: how far along the line from the body (f) to the camera (c)
 * the first tree, building, rock or resource node stands in the way (1 = clear). trees/buildings/rocks/nodes as for
 * sightClearance, buildingClearance, rockClearance and nodeClearance (any may be null); defOf(type) → building def;
 * groundAt(x, z) → metres; profileOf(kind, variant) → nodeProfile; world, lite: as for sightClearance (the species
 * trees.js draws). Pure.
 */
export function sightBlock(fx, fy, fz, cx, cy, cz, trees, buildings, rocks, defOf, groundAt, nodes = null, profileOf = null, world = null, lite = false) {
  let k = trees && trees.length ? sightClearance(fx, fy, fz, cx, cy, cz, trees, groundAt, world, lite) : 1;
  if (buildings && buildings.length && k > 0) k = Math.min(k, buildingClearance(fx, fy, fz, cx, cy, cz, buildings, defOf, groundAt));
  if (rocks && rocks.length && k > 0) k = Math.min(k, rockClearance(fx, fy, fz, cx, cy, cz, rocks, groundAt));
  if (nodes && nodes.length && profileOf && k > 0) k = Math.min(k, nodeClearance(fx, fy, fz, cx, cy, cz, nodes, groundAt, profileOf));
  return k;
}

const _ip = { x: 0, y: 0, z: 0 }, _ik = { x: 0, y: 0, z: 0, c: 1, sn: 0, s: 1, sy: 1, hx: 0, hz: 0 };
/**
 * Is the point (x, y, z) inside an obstacle as drawn: a tree's bark or the volume its crown encloses (a crown met
 * from below is inside from its lowest leaves up), a rock, a resource node, or a building's box grown by `pad` m?
 * The follow camera's lens must never stand there (the screen fills with leaves or stone). Arguments as for
 * sightBlock. Pure.
 */
export function pointInside(x, y, z, trees, buildings, rocks, defOf, groundAt, nodes = null, profileOf = null, world = null, lite = false, pad = 0.2) {
  if (trees) for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t || !treeDrawn(t, groundAt, world, lite, _tp)) continue;
    const P = treeProfile(_tp.k), dx = x - _tp.x, dz = z - _tp.z, R = P.reach * _tp.s + (Math.abs(_tp.hx) + Math.abs(_tp.hz)) * Math.max(0, P.y1);
    if (dx * dx + dz * dz > R * R) continue;
    const a = toModel(_tp, x, y, z, _ip);
    if (profileHas(P, 0, a.x, a.y, a.z) || (_tp.nl > 1 && profileHas(P, _tp.nl - 1, a.x, a.y, a.z, 1))) return true;
  }
  if (rocks) for (let i = 0; i < rocks.length; i++) {
    const k = rocks[i];
    if (!k || k.hidden || !Number.isFinite(k.x) || !Number.isFinite(k.z)) continue;
    const R = rockReach(k);
    if ((k.x - x) * (k.x - x) + (k.z - z) * (k.z - z) > R * R) continue;
    const s = Number.isFinite(k.s) ? Math.max(0.05, k.s) : 1, a = toModel(rockPlace(k, groundAt, _ik), x, y, z, _ip);
    if (profileHas(rockProfile(k.v | 0, s >= ROCK_BIG), 0, a.x, a.y, a.z, 1)) return true;
  }
  if (nodes && profileOf) for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!n || n.kind === 'fish' || !(n.amount > 0) || !Number.isFinite(n.x) || !Number.isFinite(n.z)) continue;
    const s = clamp((Number.isFinite(n.r) && n.r > 0 ? n.r : NODE_BASE_R) / NODE_BASE_R, 0.35, 3), R = NP_HALF * 1.42 * s;
    if ((n.x - x) * (n.x - x) + (n.z - z) * (n.z - z) > R * R) continue;
    const P = profileOf(n.kind, Math.abs(n.id | 0) % 3);
    if (!P) continue;
    const rot = ((n.id | 0) * 1.731) % (Math.PI * 2);
    _ik.x = n.x; _ik.z = n.z; _ik.y = groundAt ? groundAt(n.x, n.z) : 0; _ik.c = Math.cos(rot); _ik.sn = Math.sin(rot); _ik.s = s; _ik.sy = s; _ik.hx = 0; _ik.hz = 0;
    const a = toModel(_ik, x, y, z, _ip);
    if (profileHas(P, 0, a.x, a.y, a.z, 1)) return true;
  }
  return !!(buildings && buildings.length && defOf && buildingLift(x, y, z, buildings, defOf, groundAt, pad) > 0);
}

// Follow-camera dodges tried when pulling in in front of what blocks the view cannot help (the obstacle stands too
// close to the body): swing round it (yaw offset, radians) and/or rise over it (pitch added), or drop to look in under
// a crown that overhangs the body (pitch taken off), cheapest first.
// (no swing past 1.8 rad: a view from in front of the body reads as a cut, and the steering never follows a dodge)
const DODGE_YAW = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8];
const DODGE_PITCH = [0, 0.3, 0.6, 0.9, -0.3];
const DODGES = [];
for (const p of DODGE_PITCH) for (const y of DODGE_YAW) DODGES.push({ y, p, cost: 0, i: DODGES.length });

/**
 * Where the follow camera should stand so the line to the body is clear. pose(yawOff, pitchAdd, out) fills out
 * {x, y, z} with the camera position for that dodge; block(x, y, z) → sightBlock fraction for the line from the body;
 * span(x, y, z) → the camera's distance to the body; minKeep: the closest the camera may be pulled in.
 * cur {yaw, pitch}: the dodge in use (staying near it is cheaper). Fills out {yaw, pitch, k, x, y, z, ok}: the
 * cheapest dodge whose line is clear or can be cleared by pulling in to ≥ minKeep (ok = true), else the one that lets
 * the camera stay furthest from the body (ok = false). Pure (given pure callbacks).
 */
export function findDodge(pose, block, span, minKeep, cur, out) {
  const cy = cur ? fin(cur.yaw, 0) : 0, cp = cur ? fin(cur.pitch, 0) : 0;
  for (const d of DODGES) d.cost = Math.abs(d.y) + Math.abs(d.p) * 1.4 + 0.5 * Math.abs(wrapPi(d.y - cy)) + 0.5 * Math.abs(d.p - cp);
  // (ties broken by the table's order: sorted in place by cost alone, the order of equal costs (a swing left or right of
  // a straight view) was whatever the last call — of any rig, any test — had left, and the same path dodged differently)
  DODGES.sort((a, b) => a.cost - b.cost || a.i - b.i);
  const c = { x: 0, y: 0, z: 0 };
  let fall = -1;
  out.ok = false;
  for (const d of DODGES) {
    pose(d.y, d.p, c);
    const k = block(c.x, c.y, c.z), sp = span(c.x, c.y, c.z);
    const ok = k >= 1 || sp * k - 0.7 >= minKeep;
    if (ok || sp * k > fall) {
      fall = sp * k; out.yaw = d.y; out.pitch = d.p; out.k = k; out.x = c.x; out.y = c.y; out.z = c.z;
      if (ok) { out.ok = true; return out; }
    }
  }
  return out;
}

// ── the follow camera's motion (third person) ────────────────────────────────────────────────────────────────
// Everything here is frame-rate independent: the same body path gives the same camera path at 30, 60 or 144 fps and
// with uneven frame times (a discrete exponential ease of a MOVING target lags by an amount that depends on the frame
// length, which made the body judder on screen).
const DODGE_W = 18;          // the dodge swings on a critically damped spring of this rate (1/s): ~0.2 s
const DODGE_HOLD = 0.9;      // a dodge once chosen is kept at least this long
const RETARGET = 0.03;       // the dodge's view must stay cut this long before another is looked for…
const RETARGET_SOON = 0.05;  // …or foreseen cut (LOOK_AHEAD) this long
const SWITCH_MIN = 0.25;     // the dodge target changes at most this often
const BACK_CLEAR = 0.3;      // and eases back only after the eased-back view has been clear this long
// pull-in toward the goal distance: exponential at PULL_K (1/s), at most PULL_V m/s; faster (…_HID) while the line is
// cut NOW than for a cut the look-ahead foresees. Never a jump.
const PULL_K = 8, PULL_V = 30, PULL_K_HID = 16, PULL_V_HID = 55;
const SWING_V = 65;          // the dodge's swing moves the lens at most this fast (m/s)…
const SWING_A = 600;         // …and speeds up or slows down at most this fast (m/s²)
const SWING_A_HID = 2;       // …twice that while the body is hidden (at 600 the wood's serpent was hidden 1.3 s at a time)
const LENS_V = 55;           // all the obstacles do to the lens moves it at most this fast (m/s, or 4 × its distance /s)
const OUT_MAX = 2, OUT_K = 3;   // drift back out (log-distance per second): gentler
const OUT_HOLD = 0.25;       // …and only once the line has stayed clear this long
const HIDE_MAX = 0.03;       // the body may be hidden this long while the camera moves round or in; longer →
const HURRY = 2;             // it hurries (the swing and the pull-in HURRY× as fast, within LENS_V); it never cuts
const LOOK_AHEAD = 0.3;      // the sight line is also tested where body and lens will be in this many seconds
const TRAIL = 0.12;          // the focus trails the running body by its (smoothed) velocity × TRAIL (≤ 12 % of the distance)
const FOCUS_CATCH = 8;       // a focus offset (the fly-in on descent, a jump of the body) decays at this rate
const ENCLOSED = 0.6;        // a sight line cut this near the focus: the body stands in the obstacle
const HEAD_IN = 0.12;        // a focus line cut within this fraction of its length at the focus: the head is in the obstacle
const STILL_V = 0.5;         // a body slower than this (m/s) stands
const RUN_V = 6;             // a body faster than this (m/s) is on the run (the lens is not dived into a crown after it)…
const RUN_NEAR = 1.6;        // …nor nearer than this (m) to it

/** First-order follow (rate k) of a target that moved linearly from a0 to a1 during dt: exact, so the lag behind a
 * steadily moving target is v/k whatever the frame length. k ≤ 0 holds y. Pure. */
export function follow1(y, a0, a1, k, dt) {
  if (!(k > 0) || !(dt > 0)) return y;
  const e = Math.exp(-k * dt), c = (1 - e) / (k * dt);
  return a1 - (a1 - a0) * c + (y - a0) * e;
}
/** Critically damped spring of rate w: o[key] (speed v[key]) toward target over dt, exact for a constant target. */
export function springTo(o, v, key, target, w, dt) {
  const y0 = o[key] - target, v0 = v[key], a = v0 + w * y0, e = Math.exp(-w * dt);
  o[key] = target + (y0 + a * dt) * e;
  v[key] = (v0 - w * a * dt) * e;
  if (Math.abs(o[key] - target) < 1e-4 && Math.abs(v[key]) < 1e-3) { o[key] = target; v[key] = 0; }
}

export function createCameraRig(game, engine) {
  const camera = engine.camera;
  const L = CAMERA_LIMITS, BOUND = WORLD.HALF + 260;
  const tgt = { x: 0, z: 200, yaw: 0.6, pitch: 0.75, dist: 1400 };   // where the divine camera is heading
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), godPos = new THREE.Vector3();
  let followFn = null, followOpts = {}, fYawOff = 0, fPitchOff = 0, fZoom = 1, fYaw = 0, fInit = false, fThird = false;
  let fly = null;            // {t, dur, from:{x,z,yaw,pitch,dist}, to:{…}}
  let lift = 0;              // extra height to clear terrain between focus and camera (smoothed)
  let godBlend = 0;          // 0 divine pose … 1 god's-eye pose
  let cineT = 0, lastMode = 'divine';
  let shakeAmp = 0, shakeDur = 0.4, shakeT = 0, shakeSeed = 0;
  let fov = L.FOV, near = 1, far = 30000, projKey = '';
  let clearK = 1;            // follow camera: fraction of its distance it may keep before a tree blocks the body (smoothed)
  const dodge = { yaw: 0, pitch: 0 };   // follow camera: swung round / risen over what stands too close to the body
  let dodgeWait = 0;         // seconds before a dodge search that found nothing clear is tried again
  const dodgeT = { yaw: 0, pitch: 0 }, dodgeV = { yaw: 0, pitch: 0 };   // the dodge's target and its swing speed
  const swingV = { yaw: 0, pitch: 0 };   // the swing's speed as drawn last frame (rad/s)
  let sinceSwitch = 9;       // seconds since the dodge target last changed
  const prevT = { yaw: 0, pitch: 0, hold: 0, since: 0 };
  let dodgeHold = 0, backClear = 0, outT = 0, hiddenT = 0, badT = 0;
  let lensHid = false;       // the body was hidden from the lens as drawn last frame (hiddenT: for how long)
  let dodgeFailed = false;   // the last dodge search, for the view cut now, found no clear side (a deep pull-in may go ahead)
  let guardBlocked = false;  // last frame the lens wanted in but was held behind an obstacle too deep to hop (guardLens)
  let fYawS = 0;             // the player's orbit offset as applied (eased toward fYawOff)
  /** The orbit offset stays within (−π, π] (the eased one is moved by the same whole turns, so the view does not
   * move): the body turns the short way to where the view looks, and formControl's rebase matches that turn against
   * the orbit's sign. An offset of 3.77 rad (more than half a turn in one direction) is the view at −2.51 rad: left
   * unwrapped, every W press turned the view by 144° and a whole-turn orbit stopped the camera swinging in behind. */
  function wrapOrbit() {
    const w = wrapPi(fYawOff);
    if (w !== fYawOff) { fYawS += w - fYawOff; fYawOff = w; }
  }
  const fOff = { x: 0, y: 0, z: 0 }, fPrev = { x: 0, z: 0 }, fVel = { x: 0, z: 0 };   // focus catch-up offset, last body x/z, its velocity
  let lastSpan = 10;         // the follow camera's distance from the focus last frame
  let fY = 0, fTy = 0;       // focus height (follows the body's head height exactly, k 14) and that target last frame
  const cand2 = new THREE.Vector3(), ahead = new THREE.Vector3();
  const treeBuf = [], rockBuf = [];     // reused by the sight-line test
  const dodgeOut = { yaw: 0, pitch: 0, k: 1, x: 0, y: 0, z: 0, ok: false }, cand = new THREE.Vector3();
  // the rocks the vegetation scatters (same placement and density), bucketed for the sight-line test
  const ROCK_CELL = 32, ROCK_N = Math.ceil(WORLD.SIZE / ROCK_CELL);
  let rockWorld = null, rockKey = '', rockCells = null;

  const world = () => game.state && game.state.world;
  const surface = (x, z) => { const w = world(); return w ? Math.max(heightAt(w, x, z), w.seaLevel) : 0; };

  const rig = {
    mode: 'divine',
    focus: { x: 0, y: 0, z: 200 }, yaw: 0.6, pitch: 0.75, dist: 1400,
    position: pos, fov: L.FOV,
    limits: L,

    pan(dx, dz) {
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
      fly = null;
      tgt.x = clamp(tgt.x + dx, -BOUND, BOUND); tgt.z = clamp(tgt.z + dz, -BOUND, BOUND);
    },
    panRelative(right, forward) {
      const s = Math.sin(rig.yaw), c = Math.cos(rig.yaw); // forward on the ground = from the camera toward the focus
      rig.pan(c * right - s * forward, -s * right - c * forward);
    },
    rotate(dYaw, dPitch) {
      if (!Number.isFinite(dYaw) || !Number.isFinite(dPitch)) return;
      fly = null;
      if (rig.mode === 'follow' && followFn && fInit) { fYawOff += dYaw; wrapOrbit(); fPitchOff = clamp(fPitchOff + dPitch, -0.6, 1.1); return; }
      if (rig.mode === 'godseye') { // the head cannot orbit: sweep the gaze over the land instead
        const dx = tgt.x - godPos.x, dz = tgt.z - godPos.z, c = Math.cos(dYaw), s = Math.sin(dYaw), k = 1 + dPitch * 0.9;
        tgt.x = clamp(godPos.x + (dx * c + dz * s) * k, -BOUND, BOUND); tgt.z = clamp(godPos.z + (-dx * s + dz * c) * k, -BOUND, BOUND);
        return;
      }
      tgt.yaw += dYaw; tgt.pitch = clamp(tgt.pitch + dPitch, L.MIN_PITCH, L.MAX_PITCH);
    },
    zoom(factor) {
      if (!(factor > 0) || !Number.isFinite(factor)) return;
      fly = null;
      if (rig.mode === 'follow' && followFn && fInit) { fZoom = clamp(fZoom * factor, 0.35, 6); return; }
      tgt.dist = clamp(tgt.dist * factor, L.MIN_DIST, L.MAX_DIST);
    },
    flyTo(t, seconds) {
      if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.z)) return;
      const to = {
        x: clamp(t.x, -BOUND, BOUND), z: clamp(t.z, -BOUND, BOUND),
        yaw: Number.isFinite(t.yaw) ? t.yaw : tgt.yaw, pitch: clamp(fin(t.pitch, tgt.pitch), L.MIN_PITCH, L.MAX_PITCH), dist: clamp(fin(t.dist, tgt.dist), L.MIN_DIST, L.MAX_DIST),
      };
      if (!(seconds > 0)) {
        Object.assign(tgt, to); fly = null;
        rig.focus.x = to.x; rig.focus.z = to.z; rig.focus.y = surface(to.x, to.z); rig.yaw = to.yaw; rig.pitch = to.pitch; rig.dist = to.dist; lift = 0;
        if (engine.lighting) engine.lighting.forceShadows();
        return;
      }
      to.yaw = rig.yaw + wrapPi(to.yaw - rig.yaw);
      fly = { t: 0, dur: seconds, from: { x: rig.focus.x, z: rig.focus.z, yaw: rig.yaw, pitch: rig.pitch, dist: rig.dist }, to };
    },
    follow(getTarget, opts) {
      if (typeof getTarget === 'function') {
        followFn = getTarget; followOpts = opts || {}; fYawOff = 0; fPitchOff = 0; fZoom = 1; fInit = false; fThird = false;
        rig.mode = 'follow';
      } else {
        followFn = null;
        if (rig.mode === 'follow') rig.mode = 'divine';
      }
    },
    /** amount ≈ 0..1 (1 = a meteor landing at your feet) */
    shake(amount, seconds) {
      if (!(amount > 0)) return;
      const a = Math.min(1.5, amount) * (game.settings && game.settings.get('reduceMotion') ? 0.12 : 1);
      if (a > shakeAmp * (1 - shakeT / shakeDur)) { shakeAmp = a; shakeDur = clamp(fin(seconds, 0.5), 0.1, 6); shakeT = 0; shakeSeed = (shakeSeed + 17.13) % 1000; }
    },
    /** Put the divine targets where the camera currently is (called when a scripted mode hands back control). */
    settle() { tgt.x = rig.focus.x; tgt.z = rig.focus.z; tgt.yaw = rig.yaw; tgt.pitch = clamp(rig.pitch, L.MIN_PITCH, L.MAX_PITCH); tgt.dist = clamp(rig.dist, L.MIN_DIST, L.MAX_DIST); fly = null; },
    /** Third-person follow: the yaw the camera settles to (behind the body plus the player's whole orbit offset,
     * WITHOUT any dodge round an obstacle), or NaN when not following a body. Movement input is resolved against this. */
    followYaw() { return rig.mode === 'follow' && followFn && fInit && fThird ? fYaw + fYawOff : NaN; },
    /** The player's orbit offset round the body (changes only when the player turns the view). */
    followOrbit() { return fYawOff; },
    /** The body was turned by d to face where the camera looks: move the camera's reference with it so the view
     * itself does not swing (the orbit offset is used up by d). */
    rebaseYaw(d) { if (!Number.isFinite(d)) return; fYaw += d; fYawOff -= d; fYawS -= d; wrapOrbit(); },
    /** sightBlock fraction of the line from the follow focus (or fx, fy, fz) to (x, y, z): 1 = clear. */
    sightAt(x, y, z, fx, fy, fz) { try { return blockAt(x, y, z, fx, fy, fz); } catch { return 1; } },
    update,
  };

  function godHead(out) {
    const av = game.godAvatar;
    let h = null;
    if (av && typeof av.headPosition === 'function') { try { h = av.headPosition(); } catch { h = null; } }
    if (h && Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(h.z)) return out.set(h.x, h.y, h.z);
    const w = world(), p = w ? w.peak : { x: 0, z: 0, h: 300 };
    return out.set(p.x, p.h + 450, p.z);
  }

  const defOf = (type) => BUILDING_BY_ID[type];
  const BLD_REACH = 180;     // above the ground by more than this the camera is over every roof (the citadel: 150 m)
  /** Metres the camera at (x, y, z) must rise to be over the roof of any building it would stand inside (0: none). */
  function roofLift(x, y, z, pad) {
    const st = game.state, list = st && st.buildings;
    if (!list || !list.length || y - surface(x, z) > BLD_REACH) return 0;
    return buildingLift(x, y, z, list, defOf, surface, pad);
  }

  /** Raise the camera so neither it nor its sight line to the focus dips into the terrain. Returns the needed lift. */
  function terrainLift(fx, fy, fz, cx, cy, cz, clearance) {
    let need = Math.max(0, surface(cx, cz) + clearance - cy);
    for (let i = 1; i <= 7; i++) {
      const t = 0.3 + i * 0.1 - 0.02; // sample the half of the sight line nearer the camera
      const sx = fx + (cx - fx) * t, sz = fz + (cz - fz) * t, lineY = fy + (cy - fy) * t;
      const g = surface(sx, sz) + clearance * t;
      if (g > lineY) need = Math.max(need, (g - lineY) / t);
    }
    return need;
  }

  /** The orbit position round the focus for the current yaw / pitch / dist plus a follow dodge (no terrain lift). */
  function orbitPos(yawOff, pitchAdd, out) {
    const p = pitchAdd ? clamp(rig.pitch + pitchAdd, -0.2, 1.45) : rig.pitch, cp = Math.cos(p), sp = Math.sin(p), f = rig.focus, y = rig.yaw + yawOff;
    out.x = f.x + Math.sin(y) * cp * rig.dist; out.y = f.y + sp * rig.dist; out.z = f.z + Math.cos(y) * cp * rig.dist;
    return out;
  }
  /** Follow camera: where it would stand with dodge (yawOff, pitchAdd), lifted clear of the terrain as update() does. */
  function dodgePose(yawOff, pitchAdd, out) {
    const f = rig.focus;
    orbitPos(yawOff, pitchAdd, out);
    const clearance = Math.max(0.6, rig.dist * 0.06);
    out.y += Math.max(lift, terrainLift(f.x, f.y, f.z, out.x, out.y, out.z, clearance));
    return out;
  }
  const spanTo = (x, y, z) => Math.hypot(x - rig.focus.x, y - rig.focus.y, z - rig.focus.z);

  /** Rocks within r of (x, z), into out (those a building stands on are tucked away by the vegetation: skipped). */
  function rocksNear(x, z, r, out) {
    const w = world();
    if (!w) return out;
    const q = engine.quality || {}, key = String(q.name);
    if (w !== rockWorld || key !== rockKey || !rockCells) {
      rockWorld = w; rockKey = key; rockCells = new Map();
      let list = [];
      try { list = scatterRocks(w, q.name === 'low' ? 0.55 : q.name === 'medium' ? 0.8 : 1); } catch { list = []; }
      for (const k of list) {
        const c = Math.floor((k.z + WORLD.HALF) / ROCK_CELL) * ROCK_N + Math.floor((k.x + WORLD.HALF) / ROCK_CELL);
        let b = rockCells.get(c);
        if (!b) rockCells.set(c, (b = []));
        b.push(k);
      }
    }
    const R = r + ROCK_REACH, x0 = Math.floor((x - R + WORLD.HALF) / ROCK_CELL), x1 = Math.floor((x + R + WORLD.HALF) / ROCK_CELL);
    const z0 = Math.floor((z - R + WORLD.HALF) / ROCK_CELL), z1 = Math.floor((z + R + WORLD.HALF) / ROCK_CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 4096) return out;
    const bs = (game.state && game.state.buildings) || [];
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
      const b = rockCells.get(gz * ROCK_N + gx);
      if (!b) continue;
      for (const k of b) {
        const lim = R - ROCK_REACH + rockReach(k);
        if ((k.x - x) * (k.x - x) + (k.z - z) * (k.z - z) > lim * lim) continue;
        let hidden = false;
        for (let i = 0; i < bs.length && !hidden; i++) {
          const o = bs[i], def = o && BUILDING_BY_ID[o.type];
          if (!def || def.shape === 'ring' || def.shape === 'linear') continue;
          const rad = Math.max(def.w, def.d) * 0.6 + k.s * 0.8;
          if ((k.x - o.x) * (k.x - o.x) + (k.z - o.z) * (k.z - o.z) < rad * rad) hidden = true;
        }
        if (!hidden) out.push(k);
      }
    }
    return out;
  }
  const groundAt = (x, z) => { const w = world(); return w ? heightAt(w, x, z) : 0; };
  // the voxel maps of the resource-node models, at the level of detail the structures draw near the camera
  const profiles = new Map();
  function profileOf(kind, variant) {
    const lod = engine.quality && engine.quality.name === 'low' ? 2 : 0, key = kind + '|' + variant + '|' + lod;
    let P = profiles.get(key);
    if (P === undefined) {
      try { const m = nodeModel(kind, variant, lod); P = m ? nodeProfile(m) : null; } catch { P = null; }
      profiles.set(key, P);
    }
    return P;
  }
  // The voxel maps of the resource-node models (5–40 ms each) and the rock buckets (5 ms) are built ahead, one at a
  // time in idle time (requestIdleCallback), for the world and quality in use: built lazily inside rig.update they
  // were 20 ms frame hitches the first time a crag or a berry bush came near the follow camera. Without an idle
  // callback they are still built lazily, when first needed. A browser without requestIdleCallback (Safari) gets one
  // job per short timer instead, so the builds still happen apart from the frames, mostly while the title screen shows;
  // node (the unit tests: no window) builds lazily, as before.
  const idleCb = typeof globalThis.requestIdleCallback === 'function' ? (fn) => globalThis.requestIdleCallback(fn, { timeout: 4000 })
    : typeof globalThis.window !== 'undefined' && typeof globalThis.setTimeout === 'function'
      ? (fn) => globalThis.setTimeout(() => { const t0 = performance.now(); fn({ didTimeout: false, timeRemaining: () => Math.max(0, 10 - (performance.now() - t0)) }); }, 40)
      : null;
  let warmWorld = null, warmQ = '', warmJobs = null;
  function warmStep(dl) {
    while (warmJobs && warmJobs.length) {
      const job = warmJobs.shift();
      try { job(); } catch { /* built lazily later */ }
      if (!dl || dl.didTimeout || !(dl.timeRemaining() > 8)) break;
    }
    if (warmJobs && warmJobs.length) idleCb(warmStep); else warmJobs = null;
  }
  function prewarm() {
    const w = world(), q = String(engine.quality && engine.quality.name);
    if (!idleCb || !w || (w === warmWorld && q === warmQ)) return;
    warmWorld = w; warmQ = q;
    const kinds = new Set();
    for (const n of w.nodes || []) if (n && n.kind !== 'fish') kinds.add(n.kind);
    const jobs = [() => rocksNear(0, 0, 0, [])];
    for (const k of kinds) for (let v = 0; v < 3; v++) jobs.push(() => profileOf(k, v));
    const idle = !warmJobs;
    warmJobs = jobs;
    if (idle) idleCb(warmStep);
  }
  /** sightBlock for the line from the focus (or fx, fy, fz) to (x, y, z): trees, buildings, rocks and resource nodes near it. */
  const _bf = new THREE.Vector3();
  function blockAt(x, y, z, fx = rig.focus.x, fy = rig.focus.y, fz = rig.focus.z) {
    const f = _bf.set(fx, fy, fz), w = world();
    if (!w) return 1;
    const mx = (f.x + x) * 0.5, mz = (f.z + z) * 0.5, half = Math.hypot(x - f.x, z - f.z) * 0.5;
    treeBuf.length = 0; rockBuf.length = 0;
    if (game.sim && w.trees) treesInRadius(game.sim, mx, mz, half + TREE_REACH, treeBuf);
    rocksNear(mx, mz, half, rockBuf);
    const lite = !!(engine.quality && engine.quality.name === 'low');
    const k = sightBlock(f.x, f.y, f.z, x, y, z, treeBuf, game.state.buildings, rockBuf, defOf, groundAt, w.nodes, profileOf, w, lite);
    treeBuf.length = 0; rockBuf.length = 0;
    return k;
  }

  // ── the lens never stands inside a crown, a trunk, a rock, a crag or a building ──
  // Whatever the easing, the swing and the LENS_V limit make of the pose, a lens that would end up inside an obstacle
  // is moved out of it: along its line to the focus to the nearest spot out of it — in front of it (toward the body)
  // when it was there already or is on its way in, else behind it, where it waits while a dodge looks for another
  // side — if that spot is within one frame's reach (GUARD_V m/s beyond the body's own step: at most 0.3 m at 144 fps,
  // 0.92 m at 60; up to GUARD_HOP m once the body has been hidden HOLD_HOP s; a fixed 2.6 m was a 2.4 m pop in one 7 ms
  // frame). Else the lens stops short where this frame's move (from where it was drawn, carried with the body) meets
  // the obstacle, and waits there. Never nearer the focus of a moving body than GUARD_MIN m (a 0.8 m floor let it hop
  // through a crown to 1.0 m from a running horse), nor of a standing one than GUARD_MIN_STILL m.
  const inTrees = [], inRocks = [];
  const GUARD_STEP = 0.25, GUARD_OUT = 6, GUARD_MIN = 1.5, GUARD_MIN_STILL = 0.25, GUARD_V = 55, GUARD_HOP_MIN = 0.3, GUARD_HOP = 0.95, HOLD_HOP = 0.15, HOLD_LONG = 0.4, GUARD_CUT = 2.6, GUARD_CUT_V = 120, GUARD_CHASE_V = 60, DIVE_STILL = 1.3, GUARD_SLACK = 0.5, GUARD_FACE = 0.2, GUARD_AHEAD = LOOK_AHEAD * 0.5, GUARD_AHEAD_RT = 0.025;
  const lensPrev = new THREE.Vector3(), focusPrev = new THREE.Vector3();
  let lensPrevOk = false, guardHeld = false;
  const _gc = new THREE.Vector3(), _gs = new THREE.Vector3(), _gss = new THREE.Vector3();
  const insideAt = (x, y, z) => pointInside(x, y, z, inTrees, game.state.buildings, inRocks, defOf, groundAt, world().nodes, profileOf, world(), !!(engine.quality && engine.quality.name === 'low'), 0.25);
  const lensTrees = [], lensRocks = [];
  /** The pull-in that keeps a lens pose at (x, y, z), where the lens is headed, out of the obstacle it would stand in:
   * the fraction of its distance from the focus to the nearest clear spot in front of it (GUARD_FACE m off the face),
   * no nearer the body than the guard goes; 1 when that pose is clear or nothing in front of it is. */
  function guardAhead(x, y, z, sp) {
    const f = rig.focus, w = world();
    if (!w || !game.state || !lensIn(x, y, z)) return 1;
    const dx = x - f.x, dy = y - f.y, dz = z - f.z, L = Math.hypot(dx, dy, dz);
    const dMin = sp > STILL_V ? GUARD_MIN : GUARD_MIN_STILL;
    if (!(L > dMin + GUARD_STEP)) return 1;
    const ux = dx / L, uy = dy / L, uz = dz / L;
    inTrees.length = 0; inRocks.length = 0;
    try {
      if (game.sim && w.trees) treesInRadius(game.sim, f.x + dx * 0.5, f.z + dz * 0.5, Math.hypot(dx, dz) * 0.5 + 1 + TREE_REACH, inTrees);
      rocksNear(f.x + dx * 0.5, f.z + dz * 0.5, Math.hypot(dx, dz) * 0.5 + 1, inRocks);
      for (let d = L - GUARD_STEP; d >= dMin; d -= GUARD_STEP) {
        if (insideAt(f.x + ux * d, f.y + uy * d, f.z + uz * d)) continue;
        const e = d - GUARD_FACE;
        return (e >= dMin && !insideAt(f.x + ux * e, f.y + uy * e, f.z + uz * e) ? e : d) / L;
      }
      return 1;
    } finally { inTrees.length = 0; inRocks.length = 0; }
  }
  /** Would a lens at (x, y, z) stand inside a crown, a trunk, a rock, a crag or a building? */
  function lensIn(x, y, z) {
    const w = world();
    if (!w || !game.state) return false;
    lensTrees.length = 0; lensRocks.length = 0;
    try {
      if (game.sim && w.trees) treesInRadius(game.sim, x, z, TREE_REACH + 1, lensTrees);
      rocksNear(x, z, 1, lensRocks);
      return pointInside(x, y, z, lensTrees, game.state.buildings, lensRocks, defOf, groundAt, w.nodes, profileOf, w, !!(engine.quality && engine.quality.name === 'low'), 0.25);
    } finally { lensTrees.length = 0; lensRocks.length = 0; }
  }
  // The near plane of the follow camera: the lens point stands clear (guardLens), but the near plane is a rectangle
  // `near` m in front of it, ~2.3 × near across at this lens: a lens waiting on a rock's face or by a crown had that
  // rectangle inside the rock or the leaves (the inside of the obstacle drawn over the view) in 1151 of 1161 such frames.
  // The near plane is brought in (down to NEAR_MIN m) until its centre, corners and edge midpoints are all clear.
  const NEAR_MIN = 0.1, NEAR_STEP = 0.5, NEAR_IN_V = 20, NEAR_OUT_V = 1, NEAR_FRAME = 0.3, NEAR_PTS = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
  const _nf = new THREE.Vector3(), _nr = new THREE.Vector3(), _nu = new THREE.Vector3();
  // the step off the face (m), eased: along the lens's line to the focus (either way) or straight up, the least of them
  // that clears the plane
  const nearShift = new THREE.Vector3(), nearWant = new THREE.Vector3(), nearBlds = [], nearNodes = [];
  function nearClear(n, fovDeg) {
    const want = nearWant.set(0, 0, 0);
    let m = n;
    try { m = nearPlane(n, fovDeg, want); } finally {
      // (the step is eased in at NEAR_IN_V and out at NEAR_OUT_V m/s: stepped at once, its 15 cm came and went in single
      // frames and the lens jittered by up to 40 m/s at 144 Hz)
      const rt = frameRt, cl = nearShift.length(), grow = want.length() > cl + 1e-6 || want.dot(nearShift) < 0, v = Math.min(NEAR_FRAME, (grow ? NEAR_IN_V : NEAR_OUT_V) * rt);
      const sx = nearShift.x, sy = nearShift.y, sz = nearShift.z;
      const ex = want.x - sx, ey = want.y - sy, ez = want.z - sz, el = Math.hypot(ex, ey, ez), c = el > v ? v / el : 1;
      nearShift.set(sx + ex * c, sy + ey * c, sz + ez * c);
      // (where the eased step would stand in an obstacle itself it is let go, eased out at the in rate: dropped in one
      // frame, the drawn lens jumped by the whole step — 1.1 m beyond the body's step at 144 Hz, 3.4 m at 30 fps)
      if (nearShift.lengthSq() > 1e-8 && lensIn(pos.x + nearShift.x, pos.y + nearShift.y, pos.z + nearShift.z)) {
        const l = Math.hypot(sx, sy, sz), vo = Math.min(NEAR_FRAME, NEAR_IN_V * rt), k = l > vo ? 1 - vo / l : 0;
        nearShift.set(sx * k, sy * k, sz * k);
      }
      if (nearShift.lengthSq() > 1e-8) { pos.add(nearShift); camera.position.copy(pos); } else nearShift.set(0, 0, 0);
    }
    return m;
  }
  function nearPlane(n, fovDeg, want) {
    const w = world();
    if (!w || !game.state || !(n > NEAR_MIN)) return n;
    const q = camera.quaternion, th = Math.tan(fovDeg * Math.PI / 360), asp = camera.aspect > 0 ? camera.aspect : 1;
    _nf.set(0, 0, -1).applyQuaternion(q); _nr.set(1, 0, 0).applyQuaternion(q); _nu.set(0, 1, 0).applyQuaternion(q);
    const lite = !!(engine.quality && engine.quality.name === 'low'), reach = n * Math.hypot(1, th, th * asp);
    lensTrees.length = 0; lensRocks.length = 0; nearBlds.length = 0; nearNodes.length = 0;
    try {
      if (game.sim && w.trees) treesInRadius(game.sim, pos.x, pos.z, TREE_REACH + reach + 0.5, lensTrees);
      rocksNear(pos.x, pos.z, reach + 0.5, lensRocks);
      // (only the buildings and crags within reach of the plane are looked at: every building and node of the world,
      // tested at 9 points a frame, made the rig 11-28 % dearer)
      const bs = game.state.buildings;
      if (bs) for (let i = 0; i < bs.length; i++) {
        const b = bs[i], def = b && defOf(b.type);
        if (!def || !(def.w > 0)) continue;
        const R = Math.max(def.w, def.d) * 0.75 * BLD_GROW + 0.3 + reach + NEAR_STEP;
        if ((b.x - pos.x) * (b.x - pos.x) + (b.z - pos.z) * (b.z - pos.z) < R * R) nearBlds.push(b);
      }
      const ns = w.nodes;
      if (ns) for (let i = 0; i < ns.length; i++) {
        const q = ns[i];
        if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z)) continue;
        const R = NP_HALF * 1.42 * 3 + reach + NEAR_STEP;
        if ((q.x - pos.x) * (q.x - pos.x) + (q.z - pos.z) * (q.z - pos.z) < R * R) nearNodes.push(q);
      }
      if (!lensTrees.length && !lensRocks.length && !nearBlds.length && !nearNodes.length) return n;
      const cut = (m) => {
        const hh = m * th, hw = hh * asp;
        for (let i = 0; i < NEAR_PTS.length; i++) {
          const u = NEAR_PTS[i][0] * hw, v = NEAR_PTS[i][1] * hh;
          if (pointInside(pos.x + _nf.x * m + _nr.x * u + _nu.x * v, pos.y + _nf.y * m + _nr.y * u + _nu.y * v, pos.z + _nf.z * m + _nr.z * u + _nu.z * v,
            lensTrees, nearBlds, lensRocks, defOf, groundAt, nearNodes, profileOf, w, lite, 0.05)) return true;
        }
        return false;
      };
      let m = n;
      for (let i = 0; i < 8 && m > NEAR_MIN && cut(m); i++) m = Math.max(NEAR_MIN, m * 0.6);
      if (m > NEAR_MIN || !cut(m)) return m;
      // (still cut at NEAR_MIN: the lens is on the obstacle's very face; it steps a little back off it, or in, along its
      // line to the focus — at most NEAR_STEP m, the least that clears the plane)
      const bx = pos.x, by = pos.y, bz = pos.z, fx = look.x - bx, fy = look.y - by, fz = look.z - bz, fl = Math.hypot(fx, fy, fz);
      if (!(fl > 1)) return m;
      for (let s = 0.05; s <= NEAR_STEP + 1e-9; s += 0.05) for (let j = 0; j < 5; j++) {
        // (back, in, up, then to either side)
        const g = j === 1 || j === 4 ? 1 : -1, sx = j < 2 ? fx / fl * s * g : j === 2 ? 0 : _nr.x * s * g, sy = j < 2 ? fy / fl * s * g : j === 2 ? s : _nr.y * s * g, sz = j < 2 ? fz / fl * s * g : j === 2 ? 0 : _nr.z * s * g;
        pos.set(bx + sx, by + sy, bz + sz);
        if (!pointInside(pos.x, pos.y, pos.z, lensTrees, nearBlds, lensRocks, defOf, groundAt, nearNodes, profileOf, w, lite, 0.25) && !cut(m)) { want.set(sx, sy, sz); pos.set(bx, by, bz); return m; }
      }
      pos.set(bx, by, bz);
      return m;
    } finally { lensTrees.length = 0; lensRocks.length = 0; nearBlds.length = 0; nearNodes.length = 0; }
  }
  /** Moves pos (the lens) out of any obstacle; inward: the lens is pulling in; rt: the frame's length. Returns the metres
   * moved toward f (negative: away), 0 when it was clear or nothing better was in reach. */
  function guardLens(f, inward, prevSpan, rt, outMax) {
    const w = world();
    guardHeld = false;
    if (!w || !game.state) return 0;
    const dx = pos.x - f.x, dy = pos.y - f.y, dz = pos.z - f.z, L = Math.hypot(dx, dy, dz);
    if (!(L > 1e-3)) return 0;
    const ux = dx / L, uy = dy / L, uz = dz / L, far = L + GUARD_OUT;
    inTrees.length = 0; inRocks.length = 0;
    const mx = f.x + ux * far * 0.5, mz = f.z + uz * far * 0.5, half = Math.hypot(ux, uz) * far * 0.5 + 1;
    if (game.sim && w.trees) treesInRadius(game.sim, mx, mz, half + TREE_REACH, inTrees);
    rocksNear(mx, mz, half, inRocks);
    try {
      if (!insideAt(pos.x, pos.y, pos.z)) return 0;
      let tin = -1, tout = -1;
      // a standing body may be dived to (and at a few fps, where each frame is a still, one short of the run)
      const sp = Math.hypot(fVel.x, fVel.z), still = rt >= LOOK_AHEAD * 0.5;
      const dMin = sp > RUN_V || (sp > STILL_V && !still) ? GUARD_MIN : GUARD_MIN_STILL;
      for (let d = L - GUARD_STEP; d >= dMin; d -= GUARD_STEP) if (!insideAt(f.x + ux * d, f.y + uy * d, f.z + uz * d)) { tin = d; break; }
      for (let d = L + GUARD_STEP; d <= far; d += GUARD_STEP) if (!insideAt(f.x + ux * d, f.y + uy * d, f.z + uz * d)) { tout = d; break; }
      // how far beyond the body's own step the lens would move this frame from where it was drawn last frame
      const bodyStep = lensPrevOk ? focusPrev.distanceTo(f) : 0;
      const over = (d) => (lensPrevOk ? _gc.set(f.x + ux * d, f.y + uy * d, f.z + uz * d).distanceTo(lensPrev) - bodyStep : 0);
      // (at a few fps, and while the camera glides in on descent, any hop: those frames move the lens far anyway)
      const gliding = Math.abs(fOff.x) + Math.abs(fOff.y) + Math.abs(fOff.z) > 2;
      // (the longest hop: GUARD_CUT m at 46 fps and less on shorter frames — 2.6 m in one 7 ms frame read as a pop)
      const cutMax = Math.min(GUARD_CUT, Math.max(GUARD_HOP_MIN, GUARD_CUT_V * rt));
      const hop = still || gliding ? Infinity : hiddenT > HOLD_LONG ? cutMax
        : Math.min(Math.max(GUARD_HOP_MIN, GUARD_V * rt, hiddenT > HOLD_HOP ? Math.min(GUARD_HOP, GUARD_CUT_V * rt) : 0), Math.max(GUARD_HOP_MIN, L * 0.2));
      // (never pushed out beyond the unpulled distance: a lens whose pose stood in a house was pushed out a little
      // further each frame, from 11 m to 19 m behind the house, the body hidden for 2 s)
      const okIn = tin >= 0 && over(tin) <= hop, okOut = tout >= 0 && over(tout) <= hop && tout <= outMax + 0.3;
      let to = -1;
      // (the side the body is seen from wins: a lens pushed out behind a crag it stood in front of lost a standing lion)
      const seenIn = okIn && okOut && sight(f.x + ux * tin, f.y + uy * tin, f.z + uz * tin) >= 1;
      const seenOut = okIn && okOut && sight(f.x + ux * tout, f.y + uy * tout, f.z + uz * tout) >= 1;
      if (okIn && okOut && seenIn !== seenOut) to = seenIn ? tin : tout;
      else if (okIn && okOut) {
        if (prevSpan <= tin + 0.3) to = tin;                         // it was in front: it stays in front
        else if (prevSpan >= tout - 0.3) to = inward ? tin : tout;  // it was behind: through at once if pulling in, else it waits
        else to = L - tin <= tout - L ? tin : tout;
      } else if (okIn) to = tin;
      else if (okOut) to = tout;
      if (to >= 0) { guardHeld = to === tout; pos.set(f.x + ux * to, f.y + uy * to, f.z + uz * to); return L - to; }
      // neither in reach: stop short where this frame's move (from the lens of last frame, carried with the body) meets
      // the obstacle; the move is the eased one, so nothing jumps
      let short = false;
      if (lensPrevOk) {
        _gs.set(lensPrev.x + f.x - focusPrev.x, lensPrev.y + f.y - focusPrev.y, lensPrev.z + f.z - focusPrev.z);
        // (carried into the obstacle — the lens waited on its face and the body moved on — it starts where it stood)
        if (insideAt(_gs.x, _gs.y, _gs.z)) _gs.copy(lensPrev);
        if (!insideAt(_gs.x, _gs.y, _gs.z)) {
          let lo = 0, hi = 1;
          for (let i = 0; i < 7; i++) { const m = (lo + hi) * 0.5; if (insideAt(_gs.x + (pos.x - _gs.x) * m, _gs.y + (pos.y - _gs.y) * m, _gs.z + (pos.z - _gs.z) * m)) hi = m; else lo = m; }
          _gss.set(_gs.x + (pos.x - _gs.x) * lo, _gs.y + (pos.y - _gs.y) * lo, _gs.z + (pos.z - _gs.z) * lo);
          // (only within the unpulled distance + 0.3 m — held where it stood while the body ran on, a lens fell 40 m
          // behind — or GUARD_SLACK m beyond it where the way to the nearer side would stand inside the obstacle itself;
          // beyond the pose instead, the lens fell 59 m behind a horse)
          const L2 = Math.hypot(_gss.x - f.x, _gss.y - f.y, _gss.z - f.z);
          short = L2 <= outMax + GUARD_SLACK && L2 >= dMin;
          // (and only where it sees the body: else a side within GUARD_CUT is better — held on a crown's face, unseen,
          // the hamlet serpent and the wood's horse were hidden 1.3 s in a stretch)
          if (short && L2 <= outMax + 0.3 && sight(_gss.x, _gss.y, _gss.z) >= 1) {
            pos.copy(_gss);
            guardHeld = true;
            return L - L2 || -1e-6;
          }
        }
      }
      const held = () => { pos.copy(_gss); guardHeld = true; return L - Math.hypot(pos.x - f.x, pos.y - f.y, pos.z - f.z) || -1e-6; };
      // (no such spot: the lens of last frame was inside too, or the body ran on) the nearer side, never more than
      // cutMax m beyond the body's step in a frame: a side further off is approached by that much a frame
      if (tout > outMax + 0.3) tout = -1;
      if (tin < 0 && tout < 0) {
        if (short) return held();
        // (the line in the obstacle from the lens to within dMin of the body — a serpent along a house wall — and
        // nothing short of it: the lens of last frame, carried with the body or where it stood, if that is clear;
        // left inside, it walked out through the house the next frame, a cut of 9 m)
        if (!lensPrevOk) return 0;
        _gs.set(lensPrev.x + f.x - focusPrev.x, lensPrev.y + f.y - focusPrev.y, lensPrev.z + f.z - focusPrev.z);
        if (insideAt(_gs.x, _gs.y, _gs.z)) _gs.copy(lensPrev);
        if (insideAt(_gs.x, _gs.y, _gs.z)) return 0;
        pos.copy(_gs); guardHeld = true;
        return L - Math.hypot(pos.x - f.x, pos.y - f.y, pos.z - f.z) || -1e-6;
      }
      to = tin < 0 ? tout : tout < 0 ? tin : (Math.abs(over(tin)) <= Math.abs(over(tout)) ? tin : tout);
      const o = over(to);
      // (a clear way there is flown at GUARD_CHASE_V m/s beyond the body's step, as fast as the pull-in: at GUARD_CUT_V
      // a 144 Hz lens moved 0.94 m a frame for a tenth of a second; the faster step only where the slower one would
      // stand inside the obstacle)
      const chase = Math.min(cutMax, Math.max(GUARD_HOP_MIN, GUARD_CHASE_V * rt));
      if (o > chase && lensPrevOk) {
        // the furthest point toward it within reach: lensPrev + the body's step + chase along the way there
        _gc.set(f.x + ux * to, f.y + uy * to, f.z + uz * to);
        const D = Math.max(1e-6, _gc.distanceTo(lensPrev));
        const toward = (m) => { const c = Math.min(1, (m + bodyStep) / D); pos.set(lensPrev.x + (_gc.x - lensPrev.x) * c, lensPrev.y + (_gc.y - lensPrev.y) * c, lensPrev.z + (_gc.z - lensPrev.z) * c); };
        toward(chase);
        if (insideAt(pos.x, pos.y, pos.z)) { if (o <= cutMax) pos.copy(_gc); else toward(cutMax); }
        // (that point may stand in the leaves or a house itself — a running horse's lens was left in a crown — then
        // the unseen spot short of the obstacle after all; on through the house to the first clear point cut 9 m)
        if (insideAt(pos.x, pos.y, pos.z)) {
          if (short) return held();
          // (no such spot: the lens of last frame carried with the body, when that stands clear; held where it stood
          // instead, the lens fell behind the body and it was hidden longer)
          _gs.set(lensPrev.x + f.x - focusPrev.x, lensPrev.y + f.y - focusPrev.y, lensPrev.z + f.z - focusPrev.z);
          if (!insideAt(_gs.x, _gs.y, _gs.z)) pos.copy(_gs);
        }
      } else pos.set(f.x + ux * to, f.y + uy * to, f.z + uz * to);
      guardHeld = to === tout;
      return L - Math.hypot(pos.x - f.x, pos.y - f.y, pos.z - f.z);
    } finally { inTrees.length = 0; inRocks.length = 0; }
  }

  /** The fraction of its distance the follow camera may keep with the line cut at fraction k: in front of the
   * obstacle if that leaves ≥ minKeep, or at least 1.2 m + 9 % of the distance; a deeper dive is held (1) while a
   * dodge is on its way round (`swinging`) or still being looked for, then (no other side clear) as near as it takes,
   * down to 0.5 m — but not for the head of a tall body in a crown, nor nearer a running body than RUN_NEAR m. */
  let keepRt = 0.016;   // the frame time keepFor decides for
  let frameRt = 0.016;  // the frame time of this update (at a few fps each frame is a still of its own)
  function keepFor(span, k, minKeep, swinging) {
    if (!(k < 1) || !(span > 0)) return 1;
    const cut = span * k, free = cut - 0.7;
    if (free >= minKeep) return free / span;
    // in front of it short of a dive: at once, while a dodge swings or is looked for too
    if (free >= 1.2 + rig.dist * 0.09) return free / span;
    // a deep dive only once the dodge search has found no other side (L5: a slow serpent dived from 12 m to 1.2 m)
    if (swinging || !dodgeFailed) return 1;
    // a moving body that stands in the obstacle itself (the cut within ENCLOSED m of the focus: a serpent sliding
    // along a crag, its head in a bush) is never dived after in smooth motion: every spot on that line sees the same
    // cut, and the lens would lurch in to a metre and back out as it passes; at a few fps each frame is a still of its
    // own and the body is dived to as when it stands
    const sp = Math.hypot(fVel.x, fVel.z);
    if (cut < ENCLOSED && sp > STILL_V && keepRt < LOOK_AHEAD * 0.5) return 1;
    // the head of a tall body (a possessed centaur, a minotaur) in a crown, or a body on the run whose cut is within
    // ~2 m of it: it passes in a moment, and diving in to a metre and back out is a lurch through the leaves; the lens
    // holds (a standing body is dived to)
    if ((free < 0.5 && fSize > 2) || (free < RUN_NEAR && sp > RUN_V)) return 1;
    return clamp(Math.max(free, Math.min(span, 0.5)) / span, 0, 1);
  }
  let fSize = 1, fLift = 0.8;   // the followed body's size and the focus height over its feet
  // the middle of the body (t.mid over its feet): the focus is near its head, and a line to the head can pass over a
  // rock or under a crown that hides the body itself, so the follow camera keeps both lines clear
  const mid = { x: 0, y: 0, z: 0 };
  let midOn = false;
  /** sightBlock of the lens at (x, y, z): the line to the focus and (third person) to the body's middle; dx/dz shift
   * both (the look-ahead). */
  function sight(x, y, z, dx = 0, dz = 0) {
    const f = rig.focus;
    const k = blockAt(x, y, z, f.x + dx, f.y, f.z + dz);
    // (a cut focus line rules: the body's middle only counts while the head is seen — unless the head itself is in the
    // obstacle, the cut within HEAD_IN of the line at it: a centaur's head in a low crown is hidden from every side,
    // and the body below it is what the lens can still show)
    if (!midOn || (k < 1 && (k >= HEAD_IN || frameRt >= LOOK_AHEAD * 0.5))) return k;
    if (k < 1) return blockAt(x, y, z, mid.x + dx, mid.y, mid.z + dz);
    // (a middle cut at the body itself — it stands in a crown, against a trunk or a rock — counts too: no lens spot on
    // that line helps, so keepFor holds the lens, but another side may, and aimDodge looks for one)
    const km = blockAt(x, y, z, mid.x + dx, mid.y, mid.z + dz);
    return km < k ? km : k;
  }
  /** sight() of a pose a dodge may head for: a pose inside an obstacle sees nothing (from inside a crag every line
   * "clears" it; a dodge chose such a pose and the guard then held the lens behind the crag, the lion hidden 0.8 s). */
  const sightOut = (x, y, z, dx = 0, dz = 0) => (frameRt < LOOK_AHEAD * 0.5 && lensIn(x, y, z) ? 0 : sight(x, y, z, dx, dz));
  const rawPrev = { x: 0, y: 0, z: 0 }, rawVel = { x: 0, y: 0, z: 0 };   // the unpulled lens pose last frame, its velocity
  let rawInit = false;
  let relYaw = 0;   // the view's yaw when relPrev was taken
  const relPrev = { x: 0, y: 0, z: 0 }, nomV = new THREE.Vector3();   // the obstacles' shift of the lens last frame (the LENS_V limit)
  let relInit = false;
  let aheadK = 1;            // the look-ahead's pull-in goal, held: it relaxes slowly, so a flickering prediction does not pull in by fits
  /** Where the dodge should head: kept DODGE_HOLD s once chosen; eased back toward behind the body once that view has
   * been clear BACK_CLEAR s (now and LOOK_AHEAD s on); a new one (findDodge) when the line at the target pose is cut too
   * close to the body, now or where the body will be in LOOK_AHEAD s (then the swing starts before the line is cut). */
  function aimDodge(rt) {
    dodgeHold = Math.max(0, dodgeHold - rt); dodgeWait = Math.max(0, dodgeWait - rt); sinceSwitch += rt;
    const minKeep = Math.min(rig.dist, 1.2 + rig.dist * 0.18);
    const sp = Math.hypot(fVel.x, fVel.z), reach = sp > 1 ? Math.min(LOOK_AHEAD, rig.dist * 0.6 / sp) : 0, ax = fVel.x * reach, az = fVel.z * reach;
    const cutNear = (p, kk) => kk < 1 && spanTo(p.x, p.y, p.z) * kk - 0.7 < minKeep;
    dodgePose(dodgeT.yaw, dodgeT.pitch, cand);
    let k = sightOut(cand.x, cand.y, cand.z), kP = reach > 0 ? sight(cand.x + ax, cand.y, cand.z + az, ax, az) : k;
    if ((dodgeT.yaw || dodgeT.pitch) && dodgeHold <= 0) {
      const e = Math.exp(-rt * 1.4);
      let ny = dodgeT.yaw * e, np = dodgeT.pitch * e;
      if (Math.abs(ny) < 0.01 && Math.abs(np) < 0.01) { ny = 0; np = 0; }
      dodgePose(ny, np, cand2);
      const kc = sightOut(cand2.x, cand2.y, cand2.z), kcP = reach > 0 && kc >= 1 ? sight(cand2.x + ax, cand2.y, cand2.z + az, ax, az) : kc;
      if (kc >= 1 && kcP >= 1) {
        backClear += rt;
        if (backClear >= BACK_CLEAR) { dodgeT.yaw = ny; dodgeT.pitch = np; cand.copy(cand2); k = kc; kP = kcP; }
      } else backClear = 0;
    }
    // (a view cut for a frame or two is not yet a reason to pick another: no flip-flopping between dodges)
    // (a cut still to come re-aims only a dodge no longer held, and only once it has been foreseen for a while)
    // (and only while the frames are shorter than the look-ahead: at a few fps the body is past the cut next frame)
    // (a lens held behind a crown it cannot pass counts as cut too close: the pull-in cannot clear that line)
    const blocked = guardBlocked && k < 1 && !cutNear(cand, k);
    const nowBad = cutNear(cand, k) || blocked, soonBad = !nowBad && dodgeHold <= 0 && rt < LOOK_AHEAD * 0.5 && cutNear(cand, kP);
    if (nowBad || soonBad) badT += rt; else { badT = 0; dodgeFailed = false; }
    if (badT >= (nowBad ? RETARGET : RETARGET_SOON) && dodgeWait <= 0) {
      // (the nearest clear view to where the camera IS; for a cut still to come, clear where the body will be)
      const sx = soonBad ? ax : 0, sz = soonBad ? az : 0, kNow = soonBad ? kP : k;
      prevT.yaw = dodgeT.yaw; prevT.pitch = dodgeT.pitch; prevT.hold = dodgeHold; prevT.since = sinceSwitch;
      rig.focus.x += sx; rig.focus.z += sz; mid.x += sx; mid.z += sz;
      try {
        // (blocked: only a view clear all the way, as another pull-in would be held behind the same leaves)
        findDodge(dodgePose, sightOut, spanTo, blocked ? Infinity : minKeep, dodge, dodgeOut);
        if (blocked && !dodgeOut.ok) dodgeOut.k = 0;
        // a clear view is taken (at most every SWITCH_MIN s); with none clear (a thicket) only a much better one, and not
        // while the last is held: swinging from one cut view to the next and back is worse than holding one
        const better = dodgeOut.ok ? sinceSwitch >= SWITCH_MIN
          : dodgeHold <= 0 && dodgeOut.k * spanTo(dodgeOut.x, dodgeOut.y, dodgeOut.z) > 1.3 * kNow * spanTo(cand.x + sx, cand.y, cand.z + sz) + 1;
        if (better && (dodgeOut.yaw !== dodgeT.yaw || dodgeOut.pitch !== dodgeT.pitch)) { dodgeT.yaw = dodgeOut.yaw; dodgeT.pitch = dodgeOut.pitch; dodgeHold = DODGE_HOLD; backClear = 0; sinceSwitch = 0; }
      } finally { rig.focus.x -= sx; rig.focus.z -= sz; mid.x -= sx; mid.z -= sz; }
      if (soonBad && sinceSwitch === 0) {   // a swing ahead of the cut must not cut the view it leaves now
        dodgePose(dodgeT.yaw, dodgeT.pitch, cand2);
        if (cutNear(cand2, sightOut(cand2.x, cand2.y, cand2.z))) { dodgeT.yaw = prevT.yaw; dodgeT.pitch = prevT.pitch; dodgeHold = prevT.hold; sinceSwitch = prevT.since; }
      }
      if (!dodgeOut.ok) dodgeWait = 0.25;
      dodgeFailed = !dodgeOut.ok;
    }
  }

  function update(rdtIn) {
    const rdt = clamp(fin(rdtIn, 0.016), 0, 0.1);
    const w = world();
    if (!w) return;
    prewarm();
    let mode = rig.mode;
    if (mode !== 'divine' && mode !== 'follow' && mode !== 'godseye' && mode !== 'cinematic') mode = rig.mode = 'divine';
    if (mode === 'follow' && !followFn) mode = rig.mode = 'divine';
    if (mode !== lastMode) {
      // whoever takes over continues from the pose on screen
      if (lastMode === 'cinematic' || lastMode === 'follow') rig.settle();
      if (mode === 'cinematic') cineT = 0;
      lastMode = mode;
    }
    const kPos = 1 - Math.exp(-rdt * 9), kRot = 1 - Math.exp(-rdt * 11);
    // the follow camera of a body runs on the frame's REAL length, as the body does (formControl moves it by the real
    // frame time, up to 2 s): on the clamped rdt the camera trailed a body at low frame rates
    const rt = clamp(Math.max(fin(rdtIn, 0.016), Number.isFinite(game.realDt) ? game.realDt : 0), 0, 2);
    let wantFov = L.FOV, focusLift = 0, third = false;

    if (mode === 'cinematic') {
      cineT += rdt;
      const c = (game.state.civ && game.state.civ.center) || { x: 0, z: 200 };
      tgt.x = clamp(fin(c.x, 0), -BOUND, BOUND); tgt.z = clamp(fin(c.z, 200), -BOUND, BOUND);
      tgt.yaw += rdt * 0.03;
      tgt.pitch = 0.3 + 0.07 * Math.sin(cineT * 0.041);
      tgt.dist = 560 + 150 * Math.sin(cineT * 0.027 + 1.3);
      focusLift = 20;
    } else if (mode === 'follow') {
      let t = null;
      try { t = followFn(); } catch { t = null; }
      if (t && Number.isFinite(t.x) && Number.isFinite(t.z)) {
        const size = clamp(fin(t.size, 1.7), 0.3, 80);
        if (Number.isFinite(t.heading)) {
          third = true;
          const want = t.heading + Math.PI;
          focusLift = fin(followOpts.height, size * 0.8);
          fSize = size; fLift = focusLift;
          const feet = Number.isFinite(t.y) ? Math.max(t.y, heightAt(w, t.x, t.z)) : surface(t.x, t.z), ty = feet + focusLift;   // never under the ground
          const midH = clamp(fin(t.mid, size * 0.4), 0.1, focusLift);
          midOn = focusLift - midH > 0.25; mid.x = t.x; mid.y = feet + midH; mid.z = t.z;
          if (!fInit || !fThird) {
            fInit = true; fThird = true; fYaw = want; fYawS = fYawOff;
            // the camera glides in from where it was (the divine view on descent): an offset of the focus from the
            // body that decays, never a lag behind a moving body
            fOff.x = rig.focus.x - t.x; fOff.z = rig.focus.z - t.z; fOff.y = rig.focus.y - ty;
            fY = ty; fTy = ty; fPrev.x = t.x; fPrev.z = t.z; fVel.x = 0; fVel.z = 0;
            dodge.yaw = dodge.pitch = dodgeT.yaw = dodgeT.pitch = dodgeV.yaw = dodgeV.pitch = swingV.yaw = swingV.pitch = 0;
            dodgeHold = 0; dodgeWait = 0; backClear = 0; outT = 0; hiddenT = 0; lensHid = false; badT = 0; dodgeFailed = false; guardBlocked = false; clearK = 1; aheadK = 1; rawInit = false; relInit = false; lensPrevOk = false;
          } else {
            const jx = t.x - fPrev.x, jz = t.z - fPrev.z;
            if (jx * jx + jz * jz > 150 * 150) { fOff.x -= jx; fOff.z -= jz; fOff.y += fY - ty; fY = ty; fTy = ty; }   // a jump: glide, do not cut
            else if (rt > 0) { const kv = 1 - Math.exp(-rt * 8); fVel.x += (jx / rt - fVel.x) * kv; fVel.z += (jz / rt - fVel.z) * kv; }
          }
          // the focus is the body itself (its head height eased exactly at 14/s); the heading the camera sits behind
          // comes smoothed from formControl (opts.smoothed: one smoother, taken as it is), else eased at 3.2/s here
          const ko = Math.exp(-rt * FOCUS_CATCH);
          fOff.x *= ko; fOff.y *= ko; fOff.z *= ko;
          if (Math.abs(fOff.x) + Math.abs(fOff.y) + Math.abs(fOff.z) < 1e-3) fOff.x = fOff.y = fOff.z = 0;
          fY = follow1(fY, fTy, ty, 14, rt); fTy = ty;
          // (a little behind the running body, as a steady lead of TRAIL s of its smoothed velocity: the old trailing
          // feel, but the same at every frame length; a lag eased toward the body changed with every frame time)
          // (at most 12 % of the camera's distance: pulled in close, the body stays on screen)
          const vv = Math.hypot(fVel.x, fVel.z) * TRAIL, trail = vv > 0.12 * lastSpan ? TRAIL * 0.12 * lastSpan / vv : TRAIL;
          rig.focus.x = t.x + fOff.x - fVel.x * trail; rig.focus.z = t.z + fOff.z - fVel.z * trail; rig.focus.y = fY + fOff.y;
          if (Math.abs(fOff.x) + Math.abs(fOff.y) + Math.abs(fOff.z) > 2) midOn = false;   // (gliding in: only the focus line)
          fPrev.x = t.x; fPrev.z = t.z;
          fYaw += followOpts.smoothed ? wrapPi(want - fYaw) : wrapPi(want - fYaw) * (1 - Math.exp(-rt * 3.2));
          fYawS += (fYawOff - fYawS) * (1 - Math.exp(-rt * 11));          // the player's orbit, lightly smoothed
          rig.yaw = fYaw + fYawS;
          tgt.x = t.x; tgt.z = t.z; tgt.yaw = rig.yaw;
          tgt.pitch = clamp(fin(followOpts.pitch, 0.3) + fPitchOff + (t.flying ? 0.08 : 0), 0.03, 1.35);
          tgt.dist = clamp(fin(followOpts.dist, Math.max(7, size * 7)) * fZoom, 2.5, 900);
          wantFov = 58;
        } else {
          fThird = false; midOn = false;
          tgt.x = clamp(t.x, -BOUND, BOUND); tgt.z = clamp(t.z, -BOUND, BOUND);
          if (Number.isFinite(t.y)) focusLift = Math.max(0, t.y - surface(t.x, t.z)) + size * 0.5;
        }
      }
    } else if (fly) {
      fly.t += rdt;
      const k = ease(clamp(fly.t / fly.dur, 0, 1)), a = fly.from, b = fly.to;
      tgt.x = a.x + (b.x - a.x) * k; tgt.z = a.z + (b.z - a.z) * k; tgt.yaw = a.yaw + (b.yaw - a.yaw) * k; tgt.pitch = a.pitch + (b.pitch - a.pitch) * k;
      // dolly in log space, with a gentle rise in the middle of long flights so the land sweeps by
      const hop = Math.hypot(b.x - a.x, b.z - a.z);
      tgt.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * k) + Math.sin(k * Math.PI) * Math.min(600, hop * 0.22);
      if (fly.t >= fly.dur) { Object.assign(tgt, b); fly = null; }
    }

    // damp toward the targets
    const snap = fly !== null;
    if (!third) {   // (third person: focus and yaw were set above)
      rig.focus.x += (tgt.x - rig.focus.x) * (snap ? 1 : kPos);
      rig.focus.z += (tgt.z - rig.focus.z) * (snap ? 1 : kPos);
      rig.yaw += (tgt.yaw - rig.yaw) * (snap ? 1 : kRot);
    }
    const eT = third ? rt : rdt;   // (third person: real time, as the body)
    rig.pitch += (tgt.pitch - rig.pitch) * (snap ? 1 : 1 - Math.exp(-eT * 11));
    rig.dist = snap ? tgt.dist : Math.exp(Math.log(Math.max(1, rig.dist)) + (Math.log(Math.max(1, tgt.dist)) - Math.log(Math.max(1, rig.dist))) * (1 - Math.exp(-eT * 7)));
    if (!third) rig.focus.y += (surface(rig.focus.x, rig.focus.z) + focusLift - rig.focus.y) * (1 - Math.exp(-rdt * 6));
    if (!Number.isFinite(rig.focus.y)) rig.focus.y = 0;

    // orbit pose (third person: the dodge round an obstacle first swings toward where it is heading)
    if (third) {
      frameRt = rt;
      try { aimDodge(rt); } catch { /* keep the last target */ }
      const hurry = hiddenT > HIDE_MAX ? HURRY : 1, w = DODGE_W * hurry;
      // (the swing's speed is capped in metres per second at the lens: a far camera swinging fast reads as a cut)
      const y0 = dodge.yaw, p0 = dodge.pitch, cap = SWING_V * hurry * rt / Math.max(1, rig.dist * clearK);
      springTo(dodge, dodgeV, 'yaw', dodgeT.yaw, w, rt); springTo(dodge, dodgeV, 'pitch', dodgeT.pitch, w, rt);
      const step = Math.hypot(dodge.yaw - y0, dodge.pitch - p0);
      if (step > cap) {
        const c = cap / step, vc = Math.min(1, c * 1.5);
        dodge.yaw = y0 + (dodge.yaw - y0) * c; dodge.pitch = p0 + (dodge.pitch - p0) * c; dodgeV.yaw *= vc; dodgeV.pitch *= vc;
      }
      // (and its speed changes by at most SWING_A m/s² at the lens: a hurried spring started a swing at 4 rad/s in one
      // frame, a jolt of the view)
      if (rt > 0 && rt < LOOK_AHEAD * 0.5) {
        const vy = (dodge.yaw - y0) / rt, vp = (dodge.pitch - p0) / rt, ey = vy - swingV.yaw, ep = vp - swingV.pitch, e = Math.hypot(ey, ep);
        const amax = SWING_A * (lensHid ? SWING_A_HID : 1) * rt / Math.max(1, rig.dist * clearK);
        if (e > amax) {
          const c = amax / e, ny = swingV.yaw + ey * c, np = swingV.pitch + ep * c;
          dodge.yaw = y0 + ny * rt; dodge.pitch = p0 + np * rt; dodgeV.yaw = ny; dodgeV.pitch = np;
        }
        swingV.yaw = (dodge.yaw - y0) / rt; swingV.pitch = (dodge.pitch - p0) / rt;
      } else { swingV.yaw = 0; swingV.pitch = 0; }
    } else { dodge.yaw = dodge.pitch = dodgeT.yaw = dodgeT.pitch = dodgeV.yaw = dodgeV.pitch = 0; }
    const f = rig.focus;
    orbitPos(dodge.yaw, dodge.pitch, pos);
    const clearance = third ? Math.max(0.6, rig.dist * 0.06) : Math.max(2.5, rig.dist * 0.035);
    let need = terrainLift(f.x, f.y, f.z, pos.x, pos.y, pos.z, clearance);
    // never inside a building: an orbiting camera that would stand within one rises over its roof (the follow camera
    // of a body pulls in in front of the walls instead, below). The margin outlasts the snap just after.
    if (!third) need += roofLift(pos.x, pos.y + need, pos.z, 1.5 + clearance * 0.5);
    lift += (need - lift) * (need > lift ? 1 - Math.exp(-eT * 18) : 1 - Math.exp(-eT * 2.5));
    if (need > lift + clearance) lift = need - clearance * 0.5; // never let a fast move bury the camera
    pos.y += lift;
    look.set(f.x, f.y, f.z);
    // third person: a tree, building, rock or outcrop between the lens and the body (or across the line where body and
    // lens will be in LOOK_AHEAD s) pulls the camera in front of it: fast but continuously (PULL_*), and back out gently
    // once the line has stayed clear OUT_HOLD s. If the body stays hidden longer than HIDE_MAX (a swing round the
    // obstacle, a pull-in still on its way) both hurry; nothing ever cuts, so the lens never lands on the body.
    if (third) {
      let k = 1, goal = 1;
      const span = pos.distanceTo(look);
      const minKeep = Math.min(span, 1.2 + rig.dist * 0.18);
      const swinging = Math.abs(dodgeT.yaw - dodge.yaw) + Math.abs(dodgeT.pitch - dodge.pitch) > 0.03;
      // the lens's own motion (a swing, the orbit, the run), for the look-ahead
      if (!rawInit || !(rt > 0)) { rawInit = true; rawVel.x = rawVel.y = rawVel.z = 0; } else {
        const kv = 1 - Math.exp(-rt * 8);
        rawVel.x += ((pos.x - rawPrev.x) / rt - rawVel.x) * kv; rawVel.y += ((pos.y - rawPrev.y) / rt - rawVel.y) * kv; rawVel.z += ((pos.z - rawPrev.z) / rt - rawVel.z) * kv;
      }
      rawPrev.x = pos.x; rawPrev.y = pos.y; rawPrev.z = pos.z;
      try {
        k = sight(pos.x, pos.y, pos.z);
        keepRt = rt; goal = keepFor(span, k, minKeep, swinging);
        const sp = Math.hypot(fVel.x, fVel.z), sc = Math.hypot(rawVel.x, rawVel.y, rawVel.z);
        if (sp > 1 || sc > 1) {
          const reach = Math.min(LOOK_AHEAD, rig.dist * 0.6 / Math.max(sp, sc, 1e-6)), ax = fVel.x * reach, az = fVel.z * reach;
          ahead.set(pos.x + rawVel.x * reach, pos.y + rawVel.y * reach, pos.z + rawVel.z * reach);
          const kA = sight(ahead.x, ahead.y, ahead.z, ax, az);
          aheadK = Math.min(Math.min(1, aheadK + rt * 1.5), kA < 1 ? keepFor(span, kA, minKeep, true) : 1);
        } else aheadK = Math.min(1, aheadK + rt * 1.5);
        // (a pull-in for a cut still to come is taken only where it does not hide the body NOW: pulled in early behind a
        // bush at the body's side, the lens lost a serpent for a second while the line from where it stood was clear)
        if (aheadK < goal - 1e-4 && k >= 1 && rt < LOOK_AHEAD * 0.5) {
          const a = Math.max(aheadK, clearK);
          if (a < 0.999 && sight(f.x + (pos.x - f.x) * a, f.y + (pos.y - f.y) * a, f.z + (pos.z - f.z) * a) < 1) aheadK = Math.max(aheadK, Math.min(goal, clearK));
        }
        goal = Math.min(goal, aheadK);
        // (the lens pose itself about to enter a crown, a rock or a crag — a swing round a standing body, a run past a
        // tree — pulls in in front of it before it gets there, eased as any pull-in: the guard had to jump the lens
        // across the obstacle in one frame, 0.83 m at 144 Hz)
        // (on short frames only: from ~40 fps down the guard's own reach, GUARD_V m/s, crosses a crown's edge in a frame)
        if (rt < GUARD_AHEAD_RT) {
          const sv = Math.hypot(rawVel.x, rawVel.y, rawVel.z);
          if (sv > 1) for (let j = 1; j <= 2; j++) {
            const tau = GUARD_AHEAD * j * 0.5, kq = guardAhead(pos.x + rawVel.x * tau, pos.y + rawVel.y * tau, pos.z + rawVel.z * tau, sp);
            // (only where the lens pulled in that far still sees the body: else the guard's hold does no worse)
            if (kq < 1) { if (kq < goal && sight(f.x + (pos.x - f.x) * kq, f.y + (pos.y - f.y) * kq, f.z + (pos.z - f.z) * kq) >= 1) goal = kq; break; }
          }
        }
      } catch { k = 1; goal = 1; }
      const hid = k < 1 && clearK * span > span * k - 0.2;   // the lens stands behind where the line is cut
      // (the lens as drawn last frame was hidden while the line from the unpulled pose is clear: the pull-in itself (or
      // an obstacle it was kept out of) hides the body; it backs out at once, as fast as it pulls in)
      const backOut = lensHid && k >= 1 && goal > clearK + 1e-4 && rt < LOOK_AHEAD * 0.5 && !lensIn(pos.x, pos.y, pos.z);
      if (goal < clearK - 1e-4) {
        outT = 0;
        const D = clearK * span, Dg = goal * span, hurry = hiddenT > HIDE_MAX ? HURRY : 1;
        const kp = (hid ? PULL_K_HID : PULL_K) * hurry, vmax = (hid ? PULL_V_HID : PULL_V) * hurry;
        clearK = span > 0 ? Math.max(Dg + (D - Dg) * Math.exp(-kp * rt), D - vmax * rt) / span : goal;
      } else {
        // (never back out while the line from the lens is cut: a swing on its way round held the pull-in, and the lens
        // drifted out with the body still hidden)
        outT = hid ? 0 : outT + rt;
        if (backOut) {
          const D = clearK * span, Dg = goal * span;
          clearK = span > 0 ? Math.min(Dg + (D - Dg) * Math.exp(-PULL_K_HID * rt), D + PULL_V_HID * rt) / span : goal;
        } else if (goal > clearK + 1e-4 && outT >= OUT_HOLD) {
          const G = Math.log(goal / clearK), v = Math.min(OUT_MAX, OUT_K * G + 0.05);
          clearK = goal * Math.exp(-Math.max(0, G - v * rt));
        }
      }
      if (clearK < 0.999) pos.set(f.x + (pos.x - f.x) * clearK, f.y + (pos.y - f.y) * clearK, f.z + (pos.z - f.z) * clearK);
      // what the obstacles do to the lens (a swing and a pull-in at once, a hurry) never moves it faster than LENS_V
      // m/s: beyond that a camera move reads as a cut; whatever is left is caught up over the next frames
      orbitPos(0, 0, nomV); nomV.y += lift;   // (the lens with no dodge and no pull-in)
      const rx = pos.x - nomV.x, ry = pos.y - nomV.y, rz = pos.z - nomV.z;
      if (relInit && rt > 0) {
        // (the shift of last frame turned with the view: a pull-in held while the view is dragged round turns with it
        // and is no lens move; limited as a move in the world, the lens lagged the turn and caught up, the view's turn
        // rate jumping 4.9 → 1.2 → 3.1 rad/s in a 4 rad/s drag)
        const dyw = wrapPi(rig.yaw - relYaw), cw = Math.cos(dyw), sw = Math.sin(dyw), qx = relPrev.x * cw + relPrev.z * sw;
        relPrev.z = relPrev.z * cw - relPrev.x * sw; relPrev.x = qx;
        const dx = rx - relPrev.x, dy = ry - relPrev.y, dz = rz - relPrev.z, m = Math.hypot(dx, dy, dz), lim = Math.max(LENS_V, rig.dist * 4) * rt;
        if (m > lim) {
          const c = lim / m;
          pos.set(nomV.x + relPrev.x + dx * c, nomV.y + relPrev.y + dy * c, nomV.z + relPrev.z + dz * c);
          pos.y = Math.max(pos.y, surface(pos.x, pos.z) + 0.3);
        }
      }
      let moved = 0;
      const inward = goal < clearK - 1e-4 || hid;
      // (at a few fps — each frame a still of its own — a body not on the run right against an obstacle, no side clear,
      // is dived to as before (keepFor, ≤ DIVE_STILL m) and the lens may join it in what it stands in; in smooth motion
      // never: a dive into a crown at 144 fps showed leaves for half a second and the body stayed hidden)
      const diveStill = rt >= LOOK_AHEAD * 0.5 && dodgeFailed && Math.hypot(fVel.x, fVel.z) <= RUN_V && goal * span <= DIVE_STILL;
      if (!diveStill) try { moved = guardLens(f, inward, lastSpan, rt, span); } catch { moved = 0; }
      // (held behind an obstacle it cannot hop: another side is looked for at once)
      guardBlocked = inward && guardHeld;
      if (moved !== 0 && span > 0) clearK = clamp(Math.hypot(pos.x - f.x, pos.y - f.y, pos.z - f.z) / span, 0.02, 1);
      relInit = true; relPrev.x = pos.x - nomV.x; relPrev.y = pos.y - nomV.y; relPrev.z = pos.z - nomV.z; relYaw = rig.yaw;
      lensPrev.copy(pos); focusPrev.set(f.x, f.y, f.z); lensPrevOk = true;
      // is the body seen from the lens as it will be drawn? (all of the above works on the unpulled pose's line; the
      // pull-in, the LENS_V limit and the guard can leave the lens where that line no longer holds)
      try { lensHid = sight(pos.x, pos.y, pos.z) < 1; } catch { lensHid = false; }
      hiddenT = lensHid ? hiddenT + rt : 0;
      lastSpan = pos.distanceTo(look);
      // pulled in close, the lens looks lower, toward the body's middle: it aims near the head, and from a metre or two
      // away the body would drop out of the bottom of the view
      const nearSpan = Math.max(3, fSize * 2);
      if (midOn && lastSpan < nearSpan) look.y -= (f.y - mid.y) * clamp(1 - lastSpan / nearSpan, 0, 1);
    } else { clearK = 1; hiddenT = 0; lensHid = false; outT = 0; relInit = false; lensPrevOk = false; }

    // god's-eye: blend toward the pose at the god's head
    godBlend = clamp(godBlend + (mode === 'godseye' ? rdt : -rdt) / 1.1, 0, 1);
    if (godBlend > 0) {
      godHead(godPos);
      tmp.set(f.x - godPos.x, f.y - godPos.y, f.z - godPos.z);
      const len = Math.max(1, tmp.length());
      tmp.multiplyScalar(1 / len);
      godPos.addScaledVector(tmp, 22); godPos.y += 5;                       // just in front of the brow
      const lens = 2 * Math.atan(rig.dist * Math.tan(L.FOV * Math.PI / 360) / Math.max(50, len - 22)) * 180 / Math.PI;
      const e = ease(godBlend);
      pos.lerp(godPos, e);
      wantFov = L.FOV + (clamp(lens, 3.5, 62) - L.FOV) * e;
    }

    // shake
    let rx = 0, ry = 0, rz = 0;
    if (shakeAmp > 0) {
      shakeT += rdt;
      const k = 1 - shakeT / shakeDur;
      if (k <= 0) shakeAmp = 0;
      else {
        const a = shakeAmp * k * k, t = shakeT * 31 + shakeSeed, d = Math.max(4, pos.distanceTo(look));
        const n1 = Math.sin(t * 1.0) + Math.sin(t * 2.3 + 1.7) * 0.5, n2 = Math.sin(t * 1.31 + 4.1) + Math.sin(t * 2.9 + 0.3) * 0.5, n3 = Math.sin(t * 0.83 + 2.2);
        pos.x += n1 * a * d * 0.004; pos.y += n2 * a * d * 0.004;
        rx = n2 * a * 0.012; ry = n1 * a * 0.012; rz = n3 * a * 0.01;
      }
    }

    if (!Number.isFinite(pos.x + pos.y + pos.z)) pos.set(0, 600, 800);
    camera.position.copy(pos);
    camera.lookAt(look);
    if (rx || ry || rz) { camera.rotateX(rx); camera.rotateY(ry); camera.rotateZ(rz); }

    // lens and depth range
    fov += (wantFov - fov) * (1 - Math.exp(-rdt * 5));
    const above = Math.max(0.5, pos.y - surface(pos.x, pos.z));
    const wantNear = clamp(Math.min(pos.distanceTo(look) * 0.06, above * 0.4), third ? 0.15 : 0.5, 40);
    near = wantNear < near ? wantNear : near + (wantNear - near) * (1 - Math.exp(-rdt * 4));
    // (third person: the near plane itself never cuts into a crown, a rock, a crag or a wall the lens stands by — the
    // lens point was clear, but the plane 0.5 m ahead of it, 1.2 m across, stood in the rock and showed its inside)
    if (third && godBlend <= 0) { try { near = nearClear(near, fov); } catch { /* keep near */ } } else nearShift.set(0, 0, 0);
    far = 30000;
    const key = fov.toFixed(2) + '|' + near.toFixed(2) + '|' + camera.aspect.toFixed(4);
    if (key !== projKey) { projKey = key; camera.fov = fov; camera.near = near; camera.far = far; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(true);
    rig.fov = fov;
  }

  // impacts shake the view, less with distance and more with size
  game.events.on('impact', (e) => {
    if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.z)) return;
    const r = clamp(fin(e.r, 20), 2, 400);
    const d = Math.min(Math.hypot(e.x - rig.focus.x, e.z - rig.focus.z), pos.distanceTo(tmp.set(e.x, fin(e.y, 0), e.z)));
    const reach = 250 + r * 14;
    const a = clamp(r / 70, 0.12, 1.2) * clamp(1 - d / reach, 0, 1);
    if (a > 0.01) rig.shake(a, 0.35 + r / 90);
  });
  game.events.on('state:replaced', () => {
    fly = null; lift = 0; fInit = false; dodge.yaw = 0; dodge.pitch = 0; dodgeT.yaw = 0; dodgeT.pitch = 0; dodgeV.yaw = 0; dodgeV.pitch = 0; dodgeWait = 0; clearK = 1; rockCells = null;
    const c = game.state.civ && game.state.civ.center;
    if (c && rig.mode !== 'follow') { tgt.x = fin(c.x, 0); tgt.z = fin(c.z, 200); rig.focus.x = tgt.x; rig.focus.z = tgt.z; rig.focus.y = surface(tgt.x, tgt.z); }
  });

  return rig;
}
