// GROUND COVER — what you see when the god leans close or walks the land as an animal:
//   fine ring   (8 m patches, tens of metres):  wind-blown grass tussocks, drifts of wildflowers, reed beds at the water
//   coarse ring (32 m patches, ~200 m):          maquis bushes and loose stones
// Patches are generated deterministically from (patch coordinates, world seed) as the rings follow the camera, a
// few per frame, into fixed slots of static instance buffers. The GPU does the rest: instances shrink away toward
// the edge of their distance band, thin out with distance, sway in the wind and take the season's colours.
// Nothing grows on sand, bare rock, steep slopes, under water, high alpine ground, roads or building footprints;
// snow buries it (vegMaterials.js). Height edits and new buildings re-generate the patches they touch.
import * as THREE from 'three';
import { heightAt, WORLD } from '../../sim/world.js';
import { fbm } from '../../core/rng.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { prng } from './geo.js';
import { buildGrassTuft, buildReedClump, buildFlowerSprig } from './coverModels.js';
import { buildBush } from './treeModels.js';
import { buildRock } from './rocks.js';
import { makeLeafTexture } from './leafTextures.js';
import { terrainOf } from '../terrain/shared.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HALF = WORLD.HALF;

// ground-cover palettes per season (linear RGB): [lush, dry, luminance gain]. They follow the terrain shader's turf colours.
// (watered green is deep and a little blue, never lime; the dry end is straw and ochre — the Aegean summer)
const GRASS = [
  [[0.058, 0.112, 0.034], [0.3, 0.245, 0.105], 4.5],
  [[0.105, 0.125, 0.048], [0.34, 0.265, 0.11], 4.5],
  [[0.09, 0.1, 0.036], [0.3, 0.205, 0.09], 4.3],
  [[0.08, 0.095, 0.055], [0.25, 0.215, 0.135], 4.1],
];
const REED = [[[0.11, 0.2, 0.05], [0.3, 0.26, 0.12], 3.6], [[0.14, 0.2, 0.05], [0.33, 0.28, 0.12], 3.6], [[0.22, 0.2, 0.08], [0.33, 0.26, 0.12], 3.6], [[0.26, 0.22, 0.12], [0.3, 0.25, 0.15], 3.4]];
const FLOWER_A = [[0.72, 0.05, 0.035], [0.85, 0.6, 0.06]]; // poppy red … broom yellow
const FLOWER_B = [[0.85, 0.83, 0.76], [0.42, 0.2, 0.62]];  // chamomile white … anemone violet
const FLOWER_SHARE = [1, 0.4, 0.12, 0];                    // how much blooms, by season

function bilinear(arr, world, x, z) {
  const G = world.grid, fx = clamp((x + HALF) / world.cell, 0, G - 1.001), fz = clamp((z + HALF) / world.cell, 0, G - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, i = iz * G + ix;
  return arr[i] * (1 - tx) * (1 - tz) + arr[i + 1] * tx * (1 - tz) + arr[i + G] * (1 - tx) * tz + arr[i + G + 1] * tx * tz;
}

/**
 * A ring of patches streamed around a moving centre. layers: [{mesh, per}] — every patch owns `per` consecutive
 * instances of each layer. generate(px, pz, put) fills a patch: put(layer, x, y, z, rot, sx, sy, sz, a0, a1, a2, a3).
 */
function createStreamer(patch, maxRadius, layers, generate) {
  const rp = Math.ceil(maxRadius / patch) + 1, maxSlots = (2 * rp + 1) * (2 * rp + 1);
  const slotKey = new Int32Array(maxSlots).fill(-1), slotPx = new Int32Array(maxSlots), slotPz = new Int32Array(maxSlots);
  const bySlot = new Map(); // key → slot
  const queue = [];
  let lastPcx = 1e9, lastPcz = 1e9, lastR = -1, used = 0;
  const keyOf = (px, pz) => (pz + 2048) * 4096 + (px + 2048);
  const cursor = new Int32Array(layers.length);
  let curSlot = 0;
  function put(li, x, y, z, rot, sx, sy, sz, a0, a1, a2, a3) {
    const L = layers[li];
    if (cursor[li] >= L.per) return;
    const k = curSlot * L.per + cursor[li]++, m = L.im.array, o = k * 16, a = L.ia.array, e = k * 4;
    const c = Math.cos(rot), s = Math.sin(rot);
    m[o] = c * sx; m[o + 1] = 0; m[o + 2] = -s * sx; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = sy; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s * sz; m[o + 9] = 0; m[o + 10] = c * sz; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    a[e] = a0; a[e + 1] = a1; a[e + 2] = a2; a[e + 3] = a3;
  }
  function clearSlot(slot) {
    for (const L of layers) {
      L.im.array.fill(0, slot * L.per * 16, (slot + 1) * L.per * 16);
      L.im.addUpdateRange(slot * L.per * 16, L.per * 16); L.im.needsUpdate = true;
    }
  }
  function fillSlot(slot, px, pz) {
    curSlot = slot; cursor.fill(0);
    for (const L of layers) L.im.array.fill(0, slot * L.per * 16, (slot + 1) * L.per * 16);
    generate(px, pz, put);
    for (const L of layers) {
      L.im.addUpdateRange(slot * L.per * 16, L.per * 16); L.ia.addUpdateRange(slot * L.per * 4, L.per * 4);
      L.im.needsUpdate = true; L.ia.needsUpdate = true;
    }
  }
  function recount() {
    used = 0;
    for (let s = maxSlots - 1; s >= 0; s--) if (slotKey[s] >= 0) { used = s + 1; break; }
    for (const L of layers) L.mesh.count = used * L.per;
  }
  return {
    get live() { return bySlot.size; },
    /** Follow (cx, cz) with the given radius; generates at most `budget` patches. */
    update(cx, cz, radius, budget) {
      const pcx = Math.floor(cx / patch), pcz = Math.floor(cz / patch), r = Math.min(rp - 1, Math.ceil(radius / patch));
      if (pcx !== lastPcx || pcz !== lastPcz || r !== lastR) {
        lastPcx = pcx; lastPcz = pcz; lastR = r;
        let freed = false;
        for (let s = 0; s < maxSlots; s++) {
          if (slotKey[s] < 0) continue;
          const dx = slotPx[s] - pcx, dz = slotPz[s] - pcz;
          if (dx * dx + dz * dz > (r + 1.5) * (r + 1.5)) { bySlot.delete(slotKey[s]); slotKey[s] = -1; clearSlot(s); freed = true; }
        }
        queue.length = 0;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > r * r) continue;
          const px = pcx + dx, pz = pcz + dz;
          if (!bySlot.has(keyOf(px, pz))) queue.push({ px, pz, d2 });
        }
        queue.sort((a, b) => b.d2 - a.d2); // nearest last → pop()
        if (freed) recount();
      }
      let made = 0;
      while (queue.length && made < budget) {
        const q = queue.pop(), key = keyOf(q.px, q.pz);
        if (bySlot.has(key)) continue;
        let slot = -1;
        for (let s = 0; s < maxSlots; s++) if (slotKey[s] < 0) { slot = s; break; }
        if (slot < 0) break;
        slotKey[slot] = key; slotPx[slot] = q.px; slotPz[slot] = q.pz; bySlot.set(key, slot);
        fillSlot(slot, q.px, q.pz);
        made++;
      }
      if (made) recount();
      return made;
    },
    /** Re-generate live patches touching a world rect (terrain edit, new building). */
    invalidate(x0, z0, x1, z1) {
      for (let s = 0; s < maxSlots; s++) {
        if (slotKey[s] < 0) continue;
        const ax = slotPx[s] * patch, az = slotPz[s] * patch;
        if (ax + patch < x0 || ax > x1 || az + patch < z0 || az > z1) continue;
        bySlot.delete(slotKey[s]); slotKey[s] = -1; clearSlot(s);
      }
      lastPcx = 1e9; // forces the queue to be rebuilt
      recount();
    },
    reset() { for (let s = 0; s < maxSlots; s++) if (slotKey[s] >= 0) { slotKey[s] = -1; clearSlot(s); } bySlot.clear(); queue.length = 0; lastPcx = 1e9; recount(); },
    maxSlots,
  };
}

/** Grass tussocks generated per 8 m patch at grassDensity 1. */
const GRASS_PER_PATCH = 96;

export function createGroundCover(game, engine, mats) {
  const group = new THREE.Group();
  group.name = 'groundcover';
  (engine.groups && engine.groups.world ? engine.groups.world : engine.scene).add(group);
  const maxAniso = engine.renderer && engine.renderer.capabilities ? Math.min(4, engine.renderer.capabilities.getMaxAnisotropy()) : 1;
  const tex = { grass: makeLeafTexture('grass', maxAniso), reed: makeLeafTexture('reed', maxAniso), bush: makeLeafTexture('bush', maxAniso), sage: makeLeafTexture('olive', maxAniso) };

  // distance bands + soft edges
  const bandFine = { value: new THREE.Vector4(0, 70, 0.35, 30) }, fadeFine = { value: 1 / 20 };
  const bandCoarse = { value: new THREE.Vector4(0, 220, 1, 1e9) }, fadeCoarse = { value: 1 / 50 };
  const FINE_MAX = 72, COARSE_MAX = 330, PF = 8, PC = 32;

  const allMeshes = [], geos = [];
  function layer(geometry, material, per, slots, opts = {}) {
    geos.push(geometry);
    const im = new THREE.InstancedBufferAttribute(new Float32Array(slots * per * 16), 16), ia = new THREE.InstancedBufferAttribute(new Float32Array(slots * per * 4), 4);
    geometry.setAttribute('aInst', ia);
    const mesh = new THREE.InstancedMesh(geometry, material, 0);
    mesh.instanceMatrix = im; mesh.count = 0;
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    mesh.receiveShadow = true; mesh.castShadow = !!opts.cast;
    if (opts.depth) mesh.customDepthMaterial = opts.depth;
    group.add(mesh); allMeshes.push(mesh);
    return { mesh, im, ia, per };
  }
  const slotsOf = (maxR, patch) => { const rp = Math.ceil(maxR / patch) + 1; return (2 * rp + 1) * (2 * rp + 1); };
  const sF = slotsOf(FINE_MAX, PF), sC = slotsOf(COARSE_MAX, PC);
  const groundOpts = { ground: true, fade: fadeFine };
  const fine = [
    layer(buildGrassTuft(), mats.leaf(bandFine, 'grass', tex.grass, groundOpts), GRASS_PER_PATCH, sF),
    layer(buildFlowerSprig(11), mats.leaf(bandFine, 'flowerA', tex.grass, groundOpts), 5, sF),
    layer(buildFlowerSprig(23), mats.leaf(bandFine, 'flowerB', tex.grass, groundOpts), 4, sF),
    layer(buildReedClump(), mats.leaf(bandFine, 'reed', tex.reed, groundOpts), 8, sF),
  ];
  const coarseFade = { fade: fadeCoarse };
  const coarse = [
    layer(buildBush(0), mats.leaf(bandCoarse, 'bush', tex.bush, coarseFade), 6, sC, { cast: true, depth: mats.depth(bandCoarse, 'bush', tex.bush, coarseFade) }),
    layer(buildBush(1), mats.leaf(bandCoarse, 'olive', tex.sage, coarseFade), 4, sC, { cast: true, depth: mats.depth(bandCoarse, 'olive', tex.sage, coarseFade) }),
    layer(buildRock(77, 1, [1, 0.7, 0.85]), mats.stone(bandCoarse, coarseFade), 5, sC, { cast: true, depth: mats.depth(bandCoarse, null, null, coarseFade) }),
  ];

  // ── obstacles (buildings, roads) around the patch being generated ──
  const obs = [];
  let nObs = 0;
  function gatherObstacles(x0, z0, x1, z1) {
    nObs = 0;
    const st = game.state, bs = st.buildings || [], roads = st.roads || [];
    const add = (kind, a, b, c, d, e, f) => { let o = obs[nObs]; if (!o) o = obs[nObs] = {}; o.kind = kind; o.a = a; o.b = b; o.c = c; o.d = d; o.e = e; o.f = f; nObs++; };
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], def = BUILDING_BY_ID[b.type];
      if (!def) continue;
      if (def.shape === 'ring') {
        const R = (b.data && b.data.radius) || 0, cxm = clamp(b.x, x0, x1), czm = clamp(b.z, z0, z1);
        const dNear = Math.hypot(cxm - b.x, czm - b.z), dFar = Math.max(Math.hypot(x0 - b.x, z0 - b.z), Math.hypot(x1 - b.x, z0 - b.z), Math.hypot(x0 - b.x, z1 - b.z), Math.hypot(x1 - b.x, z1 - b.z));
        if (R > 0 && dNear <= R + 6 && dFar >= R - 6) add(1, b.x, b.z, R, Math.max(3, def.d * 0.5 + 1.5), 0, 0);
      } else if (def.shape === 'linear') {
        const x2 = b.data && Number.isFinite(b.data.x2) ? b.data.x2 : b.x, z2 = b.data && Number.isFinite(b.data.z2) ? b.data.z2 : b.z;
        if (Math.max(b.x, x2) > x0 - 8 && Math.min(b.x, x2) < x1 + 8 && Math.max(b.z, z2) > z0 - 8 && Math.min(b.z, z2) < z1 + 8) add(2, b.x, b.z, x2, z2, Math.max(2.5, def.d * 0.5 + 1.5), 0);
      } else {
        const rad = Math.hypot(def.w, def.d) * 0.5 + 2;
        if (b.x + rad > x0 && b.x - rad < x1 && b.z + rad > z0 && b.z - rad < z1) add(0, b.x, b.z, def.w * 0.5 + 1.2, def.d * 0.5 + 1.2, Math.cos(b.rot || 0), Math.sin(b.rot || 0));
      }
    }
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (Math.max(r.ax, r.bx) > x0 - 6 && Math.min(r.ax, r.bx) < x1 + 6 && Math.max(r.az, r.bz) > z0 - 6 && Math.min(r.az, r.bz) < z1 + 6) add(2, r.ax, r.az, r.bx, r.bz, 1.6 + (r.tier || 0) * 0.9, 0);
    }
  }
  function blocked(x, z, pad) {
    for (let i = 0; i < nObs; i++) {
      const o = obs[i];
      if (o.kind === 0) { // oriented box: a,b centre · c,d half extents · e,f cos/sin of rot
        const dx = x - o.a, dz = z - o.b, lx = dx * o.e - dz * o.f, lz = dx * o.f + dz * o.e;
        if (Math.abs(lx) < o.c + pad && Math.abs(lz) < o.d + pad) return true;
      } else if (o.kind === 1) { // ring wall
        if (Math.abs(Math.hypot(x - o.a, z - o.b) - o.c) < o.d + pad) return true;
      } else { // segment a,b → c,d with half width e
        const vx = o.c - o.a, vz = o.d - o.b, l2 = vx * vx + vz * vz || 1;
        const t = clamp(((x - o.a) * vx + (z - o.b) * vz) / l2, 0, 1), dx = x - o.a - vx * t, dz = z - o.b - vz * t;
        if (dx * dx + dz * dz < (o.e + pad) * (o.e + pad)) return true;
      }
    }
    return false;
  }

  // ── generation ──
  let density = 0.5, flowerShare = 1, seed = 1, coarseLite = false; // coarseLite ('low'): half the scrub and stones
  const slope = (w, x, z, h) => Math.hypot(heightAt(w, x + 1.5, z) - h, heightAt(w, x, z + 1.5) - h) / 1.5;
  function genFine(px, pz, put) {
    const w = game.state.world, sea = w.seaLevel, x0 = px * PF, z0 = pz * PF;
    if (x0 < -HALF + 8 || z0 < -HALF + 8 || x0 > HALF - 16 || z0 > HALF - 16) return;
    const hc = heightAt(w, x0 + PF / 2, z0 + PF / 2);
    if (hc < sea - 3 || hc > 300) return;
    gatherObstacles(x0 - 2, z0 - 2, x0 + PF + 2, z0 + PF + 2);
    const rnd = prng(((px * 73856093) ^ (pz * 19349663) ^ (seed * 83492791)) >>> 0);
    const nGrass = Math.round(GRASS_PER_PATCH * clamp(density, 0.25, 1));
    const drift = fbm(x0 / 37, z0 / 37, seed + 5, 3); // flower drifts
    const tr = terrainOf(engine), town = tr && tr.settlement && tr.settlement.map.w ? tr.settlement : null;
    for (let i = 0; i < nGrass; i++) {
      const x = x0 + rnd() * PF, z = z0 + rnd() * PF, r1 = rnd(), r2 = rnd(), r3 = rnd();
      const h = heightAt(w, x, z);
      if (h < sea + 1.7 + r1 * 1.6 || h > 150 + r2 * 110) continue;
      const fert = bilinear(w.fertility, w, x, z);
      if (fert < 0.035 || r2 > 0.3 + fert * 2.2) continue;
      const sl = slope(w, x, z, h);
      if (sl > 0.42 + r3 * 0.25) continue;
      if (nObs && blocked(x, z, 0.3)) continue;
      // yards and lanes are trodden bare: only the odd dry tuft survives along the walls
      const yard = town ? town.settledAt(x, z) : 0;
      if (yard > 0.2 && r3 > 0.25 - yard * 0.2) continue;
      const lush = smooth(0.42, 0.85, fert + (r1 - 0.5) * 0.2) * (1 - yard);
      const hgt = (0.24 + 0.46 * lush + 0.2 * r3) * (1 - 0.4 * smooth(120, 240, h)), wid = 0.7 + 0.6 * rnd();
      put(0, x, h - 0.03, z, r1 * 6.283, wid, hgt, wid, r2, 1, 1 - lush, 0);
      // blooms ride along with the richer tussocks inside a drift
      if (flowerShare > 0 && lush > 0.3 && drift > 0.52 && rnd() < 0.1 * flowerShare * (drift - 0.4) * 5) {
        const which = fbm(x / 23 + 9, z / 23, seed + 17, 2) > 0.5 ? 1 : 2, s = 0.8 + rnd() * 0.7;
        put(which, x + (rnd() - 0.5) * 0.4, h - 0.01, z + (rnd() - 0.5) * 0.4, rnd() * 6.283, s, s * (0.9 + hgt), s, rnd(), 1, which === 1 ? (rnd() < 0.75 ? rnd() * 0.25 : 0.75 + rnd() * 0.25) : (rnd() < 0.6 ? rnd() * 0.2 : 0.8 + rnd() * 0.2), 0);
      }
    }
    // reed beds: calm, fertile shallows (river banks, lagoon edges)
    if (hc < sea + 2.2 && hc > sea - 1.2 && fbm(x0 / 55, z0 / 55, seed + 31, 3) > 0.47) {
      const inland = Math.max(bilinear(w.fertility, w, x0 + 22, z0), bilinear(w.fertility, w, x0 - 22, z0), bilinear(w.fertility, w, x0, z0 + 22), bilinear(w.fertility, w, x0, z0 - 22));
      if (inland > 0.22) {
        for (let i = 0; i < 8; i++) {
          const x = x0 + rnd() * PF, z = z0 + rnd() * PF, h = heightAt(w, x, z), r = rnd();
          if (h > sea + 0.75 || h < sea - 0.45 || slope(w, x, z, h) > 0.45 || (nObs && blocked(x, z, 0.5))) continue;
          const s = 0.9 + r * 0.9;
          put(3, x, Math.min(h, sea) - 0.25, z, r * 6.283, s * 1.1, 1.5 + rnd() * 1.3, s * 1.1, rnd(), 1, rnd() * 0.6, 0);
        }
      }
    }
  }
  function genCoarse(px, pz, put) {
    const w = game.state.world, sea = w.seaLevel, x0 = px * PC, z0 = pz * PC;
    if (x0 < -HALF + 8 || z0 < -HALF + 8 || x0 > HALF - 40 || z0 > HALF - 40) return;
    const hc = heightAt(w, x0 + PC / 2, z0 + PC / 2);
    if (hc < sea - 6) return;
    gatherObstacles(x0 - 3, z0 - 3, x0 + PC + 3, z0 + PC + 3);
    const rnd = prng(((px * 2654435761) ^ (pz * 40503) ^ (seed * 97)) >>> 0);
    const maquis = fbm(x0 / 110, z0 / 110, seed + 41, 3);
    for (let i = 0; i < 10; i++) {
      const x = x0 + rnd() * PC, z = z0 + rnd() * PC, r1 = rnd(), r2 = rnd(), kind = rnd() < 0.6 ? 0 : 1;
      const h = heightAt(w, x, z);
      if (h < sea + 2.4 || h > 235) continue;
      const fert = bilinear(w.fertility, w, x, z), sl = slope(w, x, z, h);
      // scrub likes poor-to-middling soil and hillsides; rich flat land is left to meadow and plough
      const want = (maquis - 0.36) * 2.4 + sl * 0.9 - smooth(0.5, 0.8, fert) * 0.9 - (fert < 0.03 ? 0.5 : 0);
      if (r1 > want || sl > 0.85 || blocked(x, z, 1.2) || (coarseLite && (i & 1))) continue;
      const s = (kind === 0 ? 0.9 + r2 * 1.1 : 0.7 + r2 * 0.7);
      put(kind, x, h - 0.08 * s, z, rnd() * 6.283, s * (0.9 + rnd() * 0.3), s * (0.75 + rnd() * 0.4), s * (0.9 + rnd() * 0.3), rnd(), 1, 0, 0);
    }
    for (let i = 0; i < 5; i++) {
      const x = x0 + rnd() * PC, z = z0 + rnd() * PC, r1 = rnd(), r2 = rnd();
      const h = heightAt(w, x, z);
      if (h < sea - 1.5) continue;
      const sl = slope(w, x, z, h);
      const want = smooth(0.25, 0.6, sl) * 0.9 + smooth(110, 220, h) * 0.6 + (h < sea + 2.5 ? 0.3 : 0) + 0.04;
      if (r1 > want || blocked(x, z, 0.8) || (coarseLite && (i & 1))) continue;
      const s = 0.22 + r2 * r2 * 0.9;
      put(2, x, h - s * 0.1, z, rnd() * 6.283, s * (0.8 + rnd() * 0.5), s * (0.7 + rnd() * 0.5), s * (0.8 + rnd() * 0.5), rnd(), 0, 0, 0);
    }
  }
  const fineStream = createStreamer(PF, FINE_MAX, fine, genFine);
  const coarseStream = createStreamer(PC, COARSE_MAX, coarse, genCoarse);

  // ── season / quality ──
  let world = null, lastSeason = -1, fineOn = false, coarseOn = false, snap = true, seaSeen = 0;
  const fwd = new THREE.Vector3();
  function setSeasonUniforms(rdt) {
    const st = game.state, season = clamp((st.time && st.time.season) | 0, 0, 3), k = snap ? 1 : Math.min(1, rdt * 0.6);
    const ease = (u, row) => {
      const a = u.uVegHueA.value, b = u.uVegHueB.value, s = u.uVegSeason.value;
      a.x += (row[0][0] - a.x) * k; a.y += (row[0][1] - a.y) * k; a.z += (row[0][2] - a.z) * k;
      b.x += (row[1][0] - b.x) * k; b.y += (row[1][1] - b.y) * k; b.z += (row[1][2] - b.z) * k;
      s.x = 1; s.y = 0; s.z = 0; s.w += ((row[2] || 1) - s.w) * k;
    };
    ease(mats.seasonOf('grass'), GRASS[season]);
    ease(mats.seasonOf('reed'), REED[season]);
    ease(mats.seasonOf('flowerA'), [FLOWER_A[0], FLOWER_A[1], 1]);
    ease(mats.seasonOf('flowerB'), [FLOWER_B[0], FLOWER_B[1], 1]);
    if (season !== lastSeason) {
      lastSeason = season; flowerShare = FLOWER_SHARE[season];
      if (!snap) fineStream.reset(); // blooms come and go with the season
    }
    snap = false;
  }

  const offs = [
    game.events.on('world:heightChanged', (r) => {
      if (!r || !Number.isFinite(r.x0 + r.z0 + r.x1 + r.z1)) { fineStream.reset(); coarseStream.reset(); return; }
      fineStream.invalidate(r.x0 - 2, r.z0 - 2, r.x1 + 2, r.z1 + 2); coarseStream.invalidate(r.x0 - 2, r.z0 - 2, r.x1 + 2, r.z1 + 2);
    }),
    game.events.on('world:seaLevel', (e) => { const lv = e && Number.isFinite(e.level) ? e.level : 0; if (Math.abs(lv - seaSeen) > 0.4) { seaSeen = lv; fineStream.reset(); } }),
  ];
  const onBuilding = (e) => {
    const b = e && e.b, def = b && BUILDING_BY_ID[b.type];
    if (!def) return;
    if (def.shape === 'ring' || def.shape === 'linear') { fineStream.reset(); coarseStream.reset(); return; }
    const r = Math.hypot(def.w, def.d) * 0.5 + 4;
    fineStream.invalidate(b.x - r, b.z - r, b.x + r, b.z + r); coarseStream.invalidate(b.x - r, b.z - r, b.x + r, b.z + r);
  };
  offs.push(game.events.on('building:added', onBuilding), game.events.on('building:removed', onBuilding));

  const stats = { finePatches: 0, coarsePatches: 0, fineOn: false, coarseOn: false };
  // per-cascade shadow cull: the casting bushes and rocks all lie within coarseReach of the camera, so a cascade whose
  // casters start farther out never draws them
  let coarseReach = 1e9;
  return {
    group, stats,
    shadowCull(lo, hi, cs) {
      // below 'high', scrub and stones cast only into the first cascade (beyond it their shadows are a pixel or two)
      const q = engine.quality ? engine.quality.name : 'medium';
      const on = coarseOn && lo <= coarseReach && !(cs && cs.i > 0 && (q === 'medium' || q === 'low'));
      for (const L of coarse) L.mesh.visible = on;
    },
    shadowRestore() { for (const L of coarse) L.mesh.visible = coarseOn; },
    /** @param {THREE.Vector3} cam camera position  @param {THREE.Camera} camera */
    update(rdt, cam, camera) {
      const st = game.state;
      if (!st || !st.world) return;
      if (st.world !== world) { world = st.world; seed = world.seed | 0; fineStream.reset(); coarseStream.reset(); snap = true; lastSeason = -1; }
      const q = engine.quality || {};
      density = clamp(q.grassDensity === undefined ? 0.5 : Number(q.grassDensity) || 0, 0, 1.5);
      if ((q.name === 'low') !== coarseLite) { coarseLite = q.name === 'low'; coarseStream.reset(); }
      const bias = clamp(Number(q.lodBias) || 1, 0.4, 2);
      setSeasonUniforms(rdt);
      // ring centre: a little ahead of the camera along its view direction
      camera.getWorldDirection(fwd);
      const fl = Math.hypot(fwd.x, fwd.z) || 1;
      const ground = Math.max(heightAt(world, cam.x, cam.z), world.seaLevel), above = cam.y - ground;
      // fine ring
      const rFine = clamp(30 + 38 * density, 30, FINE_MAX - 2);
      const wantFine = density > 0.02 && above < 62 && (st.weather ? (st.weather.snowCover || 0) < 0.97 : true);
      if (wantFine) {
        // seen from above, tussocks read as dark speckles on the turf: draw the ring in as the camera climbs
        const lift = smooth(20, 60, above);
        bandFine.value.set(0, rFine * 1.4 * (1 - lift) + above * 0.9 * lift, 0.35, rFine * 0.5); fadeFine.value = 1 / (rFine * 0.4);
        fineStream.update(cam.x + (fwd.x / fl) * rFine * 0.45 * Math.min(1, fl * 3), cam.z + (fwd.z / fl) * rFine * 0.45 * Math.min(1, fl * 3), rFine, 4);
      }
      if (wantFine !== fineOn) { fineOn = wantFine; for (const L of fine) L.mesh.visible = fineOn; }
      // coarse ring
      const rCoarse = clamp((q.name === 'low' ? 130 : q.name === 'medium' ? 180 : q.name === 'ultra' ? 300 : 240) * bias, 90, COARSE_MAX - 4);
      const wantCoarse = above < rCoarse * 1.3;
      if (wantCoarse) {
        bandCoarse.value.set(0, rCoarse, 1, 1e9); fadeCoarse.value = 1 / (rCoarse * 0.25);
        coarseStream.update(cam.x + (fwd.x / fl) * rCoarse * 0.35 * Math.min(1, fl * 3), cam.z + (fwd.z / fl) * rCoarse * 0.35 * Math.min(1, fl * 3), rCoarse, 2);
      }
      if (wantCoarse !== coarseOn) { coarseOn = wantCoarse; for (const L of coarse) L.mesh.visible = coarseOn; }
      coarseReach = Math.hypot(rCoarse * 1.4 + 12, above + 12);
      // low: the ground's own contact shade stands in for the bushes' shadows; medium: so it does seen from above (a
      // bush's shadow is a few pixels from more than ~35 m up), the bushes cast once the camera comes down among them
      const castCoarse = q.name === 'low' ? false : q.name === 'medium' ? above < 35 : true;
      if (coarse[0].mesh.castShadow !== castCoarse) for (const L of coarse) L.mesh.castShadow = castCoarse;
      stats.finePatches = fineStream.live; stats.coarsePatches = coarseStream.live; stats.fineOn = fineOn; stats.coarseOn = coarseOn;
    },
    reset() { world = null; },
    dispose() {
      for (const off of offs) off();
      for (const m of allMeshes) { group.remove(m); m.dispose(); }
      for (const g of geos) g.dispose();
      for (const k in tex) tex[k].dispose();
      (group.parent || engine.scene).remove(group);
    },
  };
}
