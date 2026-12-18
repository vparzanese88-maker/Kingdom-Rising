// ROCKS — boulders, crags and outcrops scattered over slopes, shores and mountainsides.
//
// Placement is decided per 26 m grid cell from hash(cell, world seed) and the land under it, so a loaded game shows
// the same rocks (only cells whose terrain was reshaped may differ). Afterwards rocks ride on the heightfield:
// 'world:heightChanged' rects re-seat the rocks they touch. Rocks standing in a building's footprint are tucked away while the building exists.
// Three InstancedMeshes per shape: large rocks near (fine) and far (coarse), which read from the divine view, and small
// ones only within a distance band. Only rocks in (or just around) the view are copied into the instance buffers, and
// only when the camera has moved a few metres or turned, so off-screen rocks cost nothing.
import * as THREE from 'three';
import { heightAt, slopeAt, WORLD } from '../../sim/world.js';
import { fbm } from '../../core/rng.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { prng } from './geo.js';

// ── rock shapes ─────────────────────────────────────────────────────────────────────────────────
function noise3(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => {
    let n = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647) + Math.imul(seed, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  };
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
}

/**
 * One rock: a subdivided icosahedron pushed around by 3D noise, sliced by a few random planes (fracture faces),
 * squashed to `shape` [sx, sy, sz] and sunk so its lower third is underground. Smooth normals, box-projected UVs
 * (per face, so the stone texture never stretches), vertex colours = baked crevice shading + a pale weathered top.
 * The vertex layout matches the vegetation materials (aSway all zero: rocks do not sway).
 */
export function buildRock(seed, detail, shape) {
  const rnd = prng(seed * 7717 + 13);
  const ico = new THREE.IcosahedronGeometry(1, detail);
  const src = ico.attributes.position.array;
  // weld the non-indexed icosphere so displacement and normals are continuous
  const map = new Map(), verts = [], index = [];
  for (let i = 0; i < src.length; i += 3) {
    const key = Math.round(src[i] * 1e4) + ',' + Math.round(src[i + 1] * 1e4) + ',' + Math.round(src[i + 2] * 1e4);
    let id = map.get(key);
    if (id === undefined) { id = verts.length / 3; map.set(key, id); verts.push(src[i], src[i + 1], src[i + 2]); }
    index.push(id);
  }
  ico.dispose();
  const n = verts.length / 3, pos = new Float32Array(verts), shade = new Float32Array(n);
  const planes = [];
  for (let k = 0; k < 5; k++) {
    const z = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - z * z);
    planes.push([r * Math.cos(a), z * 0.7 + 0.15, r * Math.sin(a), 0.62 + rnd() * 0.3]);
  }
  for (let i = 0; i < n; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const big = noise3(x * 1.3 + 5, y * 1.3, z * 1.3, seed) - 0.5, mid = noise3(x * 3.1, y * 3.1 + 9, z * 3.1, seed + 7) - 0.5, fine = noise3(x * 7.5, y * 7.5, z * 7.5 + 3, seed + 19) - 0.5;
    let d = 1 + big * 0.55 + mid * 0.24 + fine * 0.08;
    x *= d; y *= d; z *= d;
    let cut = 0;
    for (const p of planes) {
      const l = Math.hypot(p[0], p[1], p[2]), nx = p[0] / l, ny = p[1] / l, nz = p[2] / l;
      const over = x * nx + y * ny + z * nz - p[3];
      if (over > 0) { x -= nx * over; y -= ny * over; z -= nz * over; cut = 1; }
    }
    if (y < -0.42) y = -0.42 - (y + 0.42) * 0.15; // flat, buried underside
    pos[i * 3] = x * shape[0]; pos[i * 3 + 1] = (y + 0.3) * shape[1]; pos[i * 3 + 2] = z * shape[2];
    shade[i] = Math.min(1.12, Math.max(0.55, 0.9 + mid * 0.7 + fine * 0.5 + cut * 0.06));
  }
  // smooth normals on the welded mesh
  const nrm = new Float32Array(n * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
    const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
    const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    for (const v of [a, b, c]) { nrm[v] += fx; nrm[v + 1] += fy; nrm[v + 2] += fz; }
  }
  for (let i = 0; i < n; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
  // un-weld with per-face box projection
  const tris = index.length / 3;
  const P = new Float32Array(tris * 9), N = new Float32Array(tris * 9), UV = new Float32Array(tris * 6), C = new Float32Array(tris * 9), S = new Float32Array(tris * 12);
  const uvS = 0.42;
  for (let t = 0; t < tris; t++) {
    const ia = index[t * 3], ib = index[t * 3 + 1], ic = index[t * 3 + 2];
    const ax = Math.abs(nrm[ia * 3] + nrm[ib * 3] + nrm[ic * 3]), ay = Math.abs(nrm[ia * 3 + 1] + nrm[ib * 3 + 1] + nrm[ic * 3 + 1]), az = Math.abs(nrm[ia * 3 + 2] + nrm[ib * 3 + 2] + nrm[ic * 3 + 2]);
    const axis = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
    for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k], o = (t * 3 + k);
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      P[o * 3] = x; P[o * 3 + 1] = y; P[o * 3 + 2] = z;
      N[o * 3] = nrm[v * 3]; N[o * 3 + 1] = nrm[v * 3 + 1]; N[o * 3 + 2] = nrm[v * 3 + 2];
      UV[o * 2] = (axis === 0 ? z : x) * uvS; UV[o * 2 + 1] = (axis === 1 ? z : y) * uvS;
      // darker toward the foot (damp, shaded), paler lichen-bleached crown
      const up = Math.max(0, nrm[v * 3 + 1]), foot = Math.min(1, Math.max(0, (y / shape[1] + 0.1) / 0.5));
      // warm limestone: a neutral pale grey turns blue-white under the open sky and stands out like snow
      const s = shade[v] * (0.56 + 0.34 * foot);
      C[o * 3] = s * (1 + up * 0.1); C[o * 3 + 1] = s * 0.95 * (1 + up * 0.07); C[o * 3 + 2] = s * 0.84;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(S, 4));
  g.computeBoundingSphere();
  return g;
}

const SHAPES = [[1, 0.78, 0.9], [1.3, 0.55, 0.95], [0.8, 1.3, 0.75]]; // boulder · slab · spire
const HALF = WORLD.HALF, GRID = 26, NG = Math.floor(WORLD.SIZE / GRID), BIG = 4.5;

function hash3(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Deterministic placement for a world → array of {x, z, s, rot, v (shape), tilt, big}. Every 26 m grid cell decides
 * for itself from hash(cell, seed) and the land under it, so sculpting one valley never reshuffles the rocks elsewhere.
 * Exported for tests.
 */
export function scatterRocks(world, density = 1) {
  const out = [], sea = 0;
  for (let cz = 1; cz < NG - 1; cz++) {
    for (let cx = 1; cx < NG - 1; cx++) {
      const rnd = prng(hash3(cx, cz, world.seed) || 1);
      const x = (cx + rnd()) * GRID - HALF, z = (cz + rnd()) * GRID - HALF, pick = rnd();
      const h = heightAt(world, x, z);
      if (h < sea - 2.5) continue;
      const sl = slopeAt(world, x, z);
      const shore = h < 3 ? 0.5 : 0;
      const steep = Math.min(1, Math.max(0, (sl - 0.24) / 0.5));
      const alpine = Math.min(1, Math.max(0, (h - 110) / 170));
      const field = fbm(x / 140, z / 140, world.seed + 911, 3);
      const want = Math.max(steep * 0.6, alpine * 0.3, shore * (field > 0.5 ? 0.8 : 0.15), field > 0.68 ? 0.08 : 0.008) * density;
      if (pick > want) continue;
      const mountain = alpine > 0.3 || steep > 0.6;
      const bigS = mountain ? 3 + rnd() * rnd() * 11 : shore ? 1.6 + rnd() * 3 : 1.4 + rnd() * 3.2;
      out.push({ x, z, s: bigS, rot: rnd() * 6.283, v: Math.floor(rnd() * SHAPES.length), tilt: (rnd() - 0.5) * 0.3, big: bigS >= BIG });
      const kids = 1 + Math.floor(rnd() * (mountain ? 5 : 4));
      for (let k = 0; k < kids; k++) {
        const a = rnd() * 6.283, d = bigS * (0.9 + rnd() * 2.4), kx = x + Math.cos(a) * d, kz = z + Math.sin(a) * d;
        const s = 0.45 + rnd() * rnd() * bigS * 0.55, rot = rnd() * 6.283, v = Math.floor(rnd() * SHAPES.length), tilt = (rnd() - 0.5) * 0.5;
        if (heightAt(world, kx, kz) < sea - 2) continue;
        out.push({ x: kx, z: kz, s, rot, v, tilt, big: s >= BIG });
      }
    }
  }
  return out;
}

export function createRocks(game, engine, mats) {
  const group = new THREE.Group();
  group.name = 'rocks';
  (engine.groups && engine.groups.world ? engine.groups.world : engine.scene).add(group);
  // three meshes per shape: big rocks close (fine), big rocks far (coarse), small rocks (only within a band)
  const geoNear = SHAPES.map((s, i) => buildRock(101 + i * 17, 3, s)), geoFar = SHAPES.map((s, i) => buildRock(101 + i * 17, 1, s));
  const geoSmall = SHAPES.map((s, i) => buildRock(301 + i * 29, 1, s));
  const bandAll = { value: new THREE.Vector4(0, 1e9, 1, 1e9) }, bandSmall = { value: new THREE.Vector4(0, 700, 1, 1e9) };
  const fadeSmall = { value: 1 / 120 };
  const matBig = mats.stone(bandAll), matSmall = mats.stone(bandSmall, { fade: fadeSmall });
  const depthBig = mats.depth(bandAll, null, null);
  const NS = SHAPES.length, KIND_NEAR = 0, KIND_FAR = 1, KIND_SMALL = 2;

  let rocks = [], sets = [], world = null, obstaclesDirty = false, obstacleTimer = 0, qualitySig = '';
  // per rock: master transform (16 floats) and aInst (4); rocks are bucketed into 64 m cells for view gathering
  let M = new Float32Array(0), AI = new Float32Array(0);
  const CELL = 64, NC = Math.ceil(WORLD.SIZE / CELL);
  const cellStart = new Int32Array(NC * NC + 1), cellY = new Float32Array(NC * NC), cellFlag = new Uint8Array(NC * NC);
  let cellItems = new Int32Array(0);
  let lodDirty = true, lastSig = 0, nearEnd = 260, shadowFar = false;
  const lastCam = new THREE.Vector3(1e9, 0, 0), sphere = new THREE.Sphere();
  const pending = [];
  const stats = { rocks: 0, big: 0, small: 0, near: 0, far: 0, drawnSmall: 0, buildMs: 0, fills: 0, fillMs: 0 };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

  function disposeSets() {
    for (const s of sets) {
      group.remove(s.mesh);
      // free only what this shallow geometry owns (aInst); the rock shapes' vertex buffers are shared
      for (const name of Object.keys(s.geo.attributes)) if (name !== 'aInst') s.geo.deleteAttribute(name);
      s.geo.dispose(); s.mesh.dispose();
    }
    sets = [];
  }
  function writeRock(i) {
    const r = rocks[i], m = M, o = i * 16;
    const y = heightAt(world, r.x, r.z);
    const s = r.hidden ? 0 : r.s, c = Math.cos(r.rot) * s, sn = Math.sin(r.rot) * s;
    m[o] = c; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
    m[o + 4] = r.tilt * s; m[o + 5] = s; m[o + 6] = r.tilt * 0.6 * s; m[o + 7] = 0;
    m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
    m[o + 12] = r.x; m[o + 13] = y - r.s * 0.12; m[o + 14] = r.z; m[o + 15] = 1;
    r.y = y;
    lodDirty = true;
  }
  const cellOf = (x, z) => Math.min(NC - 1, Math.max(0, Math.floor((z + HALF) / CELL))) * NC + Math.min(NC - 1, Math.max(0, Math.floor((x + HALF) / CELL)));
  function rebuild() {
    const t0 = now();
    world = game.state.world;
    disposeSets();
    const q = engine.quality || {};
    const density = q.name === 'low' ? 0.55 : q.name === 'medium' ? 0.8 : 1;
    rocks = scatterRocks(world, density);
    const n = rocks.length;
    M = new Float32Array(n * 16); AI = new Float32Array(n * 4); cellItems = new Int32Array(n);
    const counts = new Array(NS * 3).fill(0);
    cellStart.fill(0); cellY.fill(-1e9);
    for (let i = 0; i < n; i++) {
      const r = rocks[i];
      r.hidden = false; r.y = 0; r.cell = cellOf(r.x, r.z);
      if (r.big) { counts[KIND_NEAR * NS + r.v]++; counts[KIND_FAR * NS + r.v]++; } else counts[KIND_SMALL * NS + r.v]++;
      cellStart[r.cell + 1]++;
      AI[i * 4] = (r.rot / 6.283) % 1;
    }
    for (let c = 0; c < NC * NC; c++) cellStart[c + 1] += cellStart[c];
    const fill = cellStart.slice(0, NC * NC);
    for (let i = 0; i < n; i++) cellItems[fill[rocks[i].cell]++] = i;
    for (let k = 0; k < 3; k++) for (let v = 0; v < NS; v++) {
      const base = k === KIND_NEAR ? geoNear[v] : k === KIND_FAR ? geoFar[v] : geoSmall[v];
      const geo = new THREE.BufferGeometry();
      for (const name in base.attributes) geo.setAttribute(name, base.attributes[name]);
      geo.boundingSphere = base.boundingSphere;
      const cap = Math.max(1, counts[k * NS + v]);
      const ia = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      ia.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aInst', ia);
      const mesh = new THREE.InstancedMesh(geo, k === KIND_SMALL ? matSmall : matBig, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.visible = false;
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
      mesh.castShadow = k === KIND_NEAR || (k === KIND_FAR && shadowFar); mesh.receiveShadow = true;
      if (k !== KIND_SMALL) mesh.customDepthMaterial = depthBig;
      group.add(mesh);
      sets.push({ mesh, geo, ia, kind: k, cap, count: 0 });
    }
    for (let i = 0; i < n; i++) { writeRock(i); const c = rocks[i].cell; if (rocks[i].y + rocks[i].s > cellY[c]) cellY[c] = rocks[i].y + rocks[i].s; }
    obstaclesDirty = true; pending.length = 0; lodDirty = true;
    stats.rocks = n; stats.big = rocks.filter((r) => r.big).length; stats.small = n - stats.big; stats.buildMs = now() - t0;
  }

  /**
   * Copy the rocks the camera can see into the instance buffers (big ones split near / far by distance, small ones
   * only inside their band). Runs only when the camera has moved a few metres or the set of visible cells changed.
   */
  function gather(cam, frustum) {
    const camX = cam.x, camY = cam.y, camZ = cam.z, CR = CELL * 0.71, smallMax = bandSmall.value.y, keep = 140;
    let sig = 11;
    for (let c = 0, nc = NC * NC; c < nc; c++) {
      if (cellStart[c] === cellStart[c + 1]) continue;
      const cx = (c % NC + 0.5) * CELL - HALF, cz = (Math.floor(c / NC) + 0.5) * CELL - HALF, cy = cellY[c];
      const dx = cx - camX, dz = cz - camZ, dy = cy - camY, d3 = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let vis = 0;
      if (d3 < keep + CR) vis = 1; // close enough to throw a shadow into view
      else if (frustum) { sphere.center.set(cx, cy - 10, cz); sphere.radius = CR + 25 + d3 * 0.06; if (frustum.intersectsSphere(sphere)) vis = 1; }
      else vis = 1;
      cellFlag[c] = vis;
      if (vis) sig = (Math.imul(sig, 31) + c) | 0;
    }
    const moved = Math.abs(camX - lastCam.x) + Math.abs(camY - lastCam.y) + Math.abs(camZ - lastCam.z) > 10;
    if (!lodDirty && sig === lastSig && !moved) return;
    const t0 = now();
    lodDirty = false; lastSig = sig; lastCam.set(camX, camY, camZ);
    for (const s of sets) s.count = 0;
    const smallOn = camY < WORLD.MAX_HEIGHT + smallMax;
    for (let c = 0, nc = NC * NC; c < nc; c++) {
      if (!cellFlag[c]) continue;
      for (let j = cellStart[c], e = cellStart[c + 1]; j < e; j++) {
        const i = cellItems[j], r = rocks[i];
        if (r.hidden) continue;
        const dx = r.x - camX, dy = r.y - camY, dz = r.z - camZ, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        let s;
        if (r.big) s = sets[(d < nearEnd ? KIND_NEAR : KIND_FAR) * NS + r.v];
        else { if (!smallOn || d > smallMax) continue; s = sets[KIND_SMALL * NS + r.v]; }
        if (s.count >= s.cap) continue;
        const k = s.count++, im = s.mesh.instanceMatrix.array, o = i * 16, p = k * 16;
        for (let q = 0; q < 16; q++) im[p + q] = M[o + q];
        const ia = s.ia.array; ia[k * 4] = AI[i * 4]; ia[k * 4 + 1] = 0; ia[k * 4 + 2] = 0; ia[k * 4 + 3] = 0;
      }
    }
    let near = 0, far = 0, small = 0;
    for (const s of sets) {
      const m = s.mesh;
      m.count = s.count; m.visible = s.count > 0;
      if (s.count > 0) {
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, s.count * 16); m.instanceMatrix.needsUpdate = true;
        s.ia.clearUpdateRanges(); s.ia.addUpdateRange(0, s.count * 4); s.ia.needsUpdate = true;
      }
      if (s.kind === KIND_NEAR) near += s.count; else if (s.kind === KIND_FAR) far += s.count; else small += s.count;
    }
    stats.near = near; stats.far = far; stats.drawnSmall = small; stats.fills++; stats.fillMs = now() - t0;
  }
  /** Hide rocks that a building now stands on (and bring back those whose building is gone). */
  function applyObstacles() {
    const bs = game.state.buildings || [];
    for (let k = 0; k < rocks.length; k++) {
      const r = rocks[k];
      let hide = false;
      for (let i = 0; i < bs.length && !hide; i++) {
        const b = bs[i], def = BUILDING_BY_ID[b.type];
        if (!def || def.shape === 'ring' || def.shape === 'linear') continue;
        const rad = Math.max(def.w, def.d) * 0.6 + r.s * 0.8;
        const dx = r.x - b.x, dz = r.z - b.z;
        if (dx * dx + dz * dz < rad * rad) hide = true;
      }
      if (hide !== r.hidden) { r.hidden = hide; writeRock(k); }
    }
  }

  const offs = [
    game.events.on('world:heightChanged', (r) => { if (pending.length < 32) pending.push(r && Number.isFinite(r.x0 + r.z0 + r.x1 + r.z1) ? { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 } : { x0: -HALF, z0: -HALF, x1: HALF, z1: HALF }); }),
    game.events.on('building:added', () => { obstaclesDirty = true; }),
    game.events.on('building:removed', () => { obstaclesDirty = true; }),
  ];

  return {
    group, stats,
    /** @param {THREE.Vector3} cam main camera position · frustum last frame's view frustum (optional) */
    update(rdt, cam, frustum) {
      const st = game.state;
      if (!st || !st.world) return;
      const q = engine.quality || {}, bias = Math.min(3, Math.max(0.4, Number(q.lodBias) || 1)), sig = String(q.name) + '|' + bias;
      if (st.world !== world || sig !== qualitySig) {
        qualitySig = sig;
        bandSmall.value.y = 700 * bias * (q.name === 'low' ? 0.55 : q.name === 'medium' ? 0.8 : 1);
        nearEnd = 260 * bias;
        shadowFar = q.name === 'high' || q.name === 'ultra';
        rebuild();
      }
      if (pending.length) {
        for (const p of pending) for (let i = 0; i < rocks.length; i++) { const r = rocks[i]; if (r.x >= p.x0 - 12 && r.x <= p.x1 + 12 && r.z >= p.z0 - 12 && r.z <= p.z1 + 12) { const y = heightAt(world, r.x, r.z); if (Math.abs(y - r.y) > 0.02) { writeRock(i); if (y + r.s > cellY[r.cell]) cellY[r.cell] = y + r.s; } } }
        pending.length = 0;
      }
      obstacleTimer -= rdt;
      if (obstaclesDirty && obstacleTimer <= 0) { obstaclesDirty = false; obstacleTimer = 0.5; applyObstacles(); }
      gather(cam, frustum);
    },
    reset() { world = null; },
    dispose() { for (const off of offs) off(); disposeSets(); for (const g of geoNear) g.dispose(); for (const g of geoFar) g.dispose(); for (const g of geoSmall) g.dispose(); (group.parent || engine.scene).remove(group); },
  };
}
