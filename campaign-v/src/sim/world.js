// The world: a square heightfield island in a sea. PURE JS (no DOM / three.js) so it runs in node tests.
//
// Coordinates: world space is metres, origin at the centre of the map, +X east, +Z south, +Y up.
// x,z ∈ [-HALF, +HALF]. The heightfield has GRID×GRID vertices, CELL metres apart.
// Sea level is world.seaLevel (0 by default; powers may raise it). "Land" means height > seaLevel.
import { fbm, ridged, vnoise, clamp, smoothstep, RNG } from '../core/rng.js';

export const WORLD = { SIZE: 3072, GRID: 385, CELL: 8, HALF: 1536, MAX_HEIGHT: 520, MIN_HEIGHT: -120 };

/**
 * @typedef {Object} World
 * @property {number} seed
 * @property {number} size   world edge length in metres (WORLD.SIZE)
 * @property {number} grid   vertices per edge (WORLD.GRID)
 * @property {number} cell   metres between vertices
 * @property {Float32Array} height     GRID*GRID heights in metres, row-major: index = iz*grid + ix
 * @property {Float32Array} fertility  GRID*GRID, 0..1 (soil richness; farms, forests and grass colour read this)
 * @property {number} seaLevel         current sea level (metres); 0 normally
 * @property {number} heightVersion    bumped on every height edit (renderers compare)
 * @property {number} treeVersion      bumped whenever trees are added/removed/changed in bulk
 * @property {Array<Tree>} trees
 * @property {Array<ResourceNode>} nodes
 * @property {{x:number,z:number,h:number}} peak   the sacred mountain summit (the god's seat)
 * @property {Array<{x:number,z:number,r:number}>} isles  minor islands
 * @property {Array<{x:number,z:number,w:number}>} river  centre line of the river from its head (foot of the massif) to the sea; w = channel width (m)
 * @property {{x:number,z:number,r:number}} harbour   the sheltered natural bay
 * @property {Array<{x:number,z:number,r:number,rs:number}>} [volcanoes]  volcanoes the god woke (newest last; r = cone radius,
 *   rs = lava-shelf radius in the sea); set by divine/hazards/elements.js, read by the minimap
 *
 * @typedef {Object} Tree
 * @property {number} id  @property {number} x  @property {number} z
 * @property {'oak'|'pine'|'olive'|'cypress'|'palm'|'crystal'} kind
 * @property {number} scale  size multiplier, 0.2 (sapling) .. 1.6
 * @property {0|1|2|3} state 0 alive · 1 burning · 2 burnt/dead snag · 3 stump (felled)
 *
 * @typedef {Object} ResourceNode
 * @property {number} id  @property {number} x  @property {number} z
 * @property {'stone'|'ore'|'marble'|'crystal'|'berries'|'fish'|'spring'} kind
 * @property {number} amount  remaining units (Infinity-like nodes use 1e9)
 * @property {number} r       visual radius in metres
 */

// ── Terrain generation ──────────────────────────────────────────────────────────────────────────────────────────
// A Mediterranean island: a multi-peak massif in the north (ridges, spurs, escarpments, high valleys) crowned by the
// sacred summit; foothills; broad fertile plains to the south; a river carved to just below sea level from the foot
// of the massif to an estuary; bays, capes, a sheltered natural harbour, sea stacks and 3–5 minor islands; beaches that
// shelve smoothly into shallows. Everything that influences height/fertility is derived from `seed` alone, because
// sim.serialize() regenerates the base world from the seed to compute save deltas.

/** Last generated base worlds by seed (heights/fertility are copied out), so save/load and tests do not regenerate. */
const baseCache = new Map();

function segDist(px, pz, s) {
  let t = ((px - s.ax) * s.dx + (pz - s.az) * s.dz) / s.len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = s.ax + s.dx * t - px, qz = s.az + s.dz * t - pz;
  segDist.t = t;
  return Math.sqrt(qx * qx + qz * qz);
}
const mkSeg = (ax, az, ah, bx, bz, bh) => ({ ax, az, bx, bz, ah, bh, dx: bx - ax, dz: bz - az, len2: Math.max(1, (bx - ax) ** 2 + (bz - az) ** 2), wa: 150 + 400 * ah, wb: 150 + 400 * bh });

/** Ridge skeleton of the massif: a main crest through the summit with secondary peaks, and spurs falling to the foothills. */
function buildMassif(rng, mx, mz) {
  const segs = [];
  const ridgeAng = rng.range(-0.45, 0.45); // the main crest runs roughly east–west
  const nodes = [{ x: mx, z: mz, h: 1, a: ridgeAng }];
  for (const dir of [1, -1]) {
    let x = mx, z = mz, h = 1, a = ridgeAng + (dir < 0 ? Math.PI : 0);
    for (let i = 0; i < 2; i++) {
      a += rng.range(-0.42, 0.42);
      const len = rng.range(230, 330);
      const nx = x + Math.cos(a) * len, nz = z + Math.sin(a) * len, nh = h * rng.range(0.68, 0.84);
      segs.push(mkSeg(x, z, h, nx, nz, nh));
      nodes.push({ x: nx, z: nz, h: nh, a });
      x = nx; z = nz; h = nh;
    }
  }
  let side = rng.chance(0.5) ? 1 : -1;
  for (const n of nodes) {
    const count = n.h === 1 ? 2 : rng.int(1, 2);
    for (let k = 0; k < count; k++) {
      side = -side;
      let a = n.a + side * (Math.PI / 2 + rng.range(-0.5, 0.5));
      let x = n.x, z = n.z, h = n.h * 0.92;
      for (let i = 0; i < 2; i++) {
        const len = rng.range(150, 240);
        const nx = x + Math.cos(a) * len, nz = z + Math.sin(a) * len, nh = h * rng.range(0.5, 0.66);
        segs.push(mkSeg(x, z, h, nx, nz, nh));
        x = nx; z = nz; h = nh; a += rng.range(-0.5, 0.5);
      }
    }
  }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const s of segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); z0 = Math.min(z0, s.az, s.bz); z1 = Math.max(z1, s.az, s.bz); }
  return { segs, x0: x0 - 560, x1: x1 + 560, z0: z0 - 560, z1: z1 + 560 };
}
/** Massif profile 0..1 at a point: the highest ridge tent over it (crest dips into saddles between peaks). */
function massifAt(m, x, z) {
  if (x < m.x0 || x > m.x1 || z < m.z0 || z > m.z1) return 0;
  let best = 0;
  const segs = m.segs;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const d = segDist(x, z, s), t = segDist.t;
    const w = s.wa + (s.wb - s.wa) * t;
    if (d >= w) continue;
    const q = 1 - d / w;
    const crest = (s.ah + (s.bh - s.ah) * t) * (1 - 0.2 * Math.sin(Math.PI * t));
    const v = crest * q * Math.sqrt(q) * (0.75 + 0.25 * q);
    if (v > best) best = v;
  }
  return best;
}

/** Create a new world for a seed. Deterministic. Only terrain + fertility; flora, fauna and nodes are added by the civ sim's worldgen. */
export function generateWorld(seed) {
  const G = WORLD.GRID, N = G * G;
  const world = {
    seed, size: WORLD.SIZE, grid: G, cell: WORLD.CELL,
    height: null, fertility: null,
    seaLevel: 0, heightVersion: 1, treeVersion: 1,
    trees: [], nodes: [], peak: { x: 0, z: 0, h: 0 }, isles: [], river: [], harbour: { x: 0, z: 0, r: 0 },
  };
  let base = baseCache.get(seed);
  if (!base) {
    base = buildBase(seed);
    if (baseCache.size >= 3) baseCache.delete(baseCache.keys().next().value);
    baseCache.set(seed, base);
  }
  world.height = base.height.slice();
  world.fertility = base.fertility.slice();
  world.peak = { ...base.peak };
  world.isles = base.isles.map((i) => ({ ...i }));
  world.river = base.river.map((p) => ({ ...p }));
  world.harbour = { ...base.harbour };
  return world;
}

function buildBase(seed) {
  const G = WORLD.GRID, N = G * G, C = WORLD.CELL, HALF = WORLD.HALF;
  const height = new Float32Array(N), fertility = new Float32Array(N);
  const mount = new Float32Array(N);   // mountain component, rescaled so the summit lands on its target height
  const rng = new RNG(seed ^ 0x9e3779b9);
  const s = seed | 0;
  const R = WORLD.SIZE * 0.36; // nominal island radius

  // ── layout decisions (all from the seeded rng) ──
  const mAng = rng.range(-0.45, 0.45) - Math.PI / 2;      // the massif sits north (−Z) of centre
  const mDist = WORLD.SIZE * rng.range(0.15, 0.2);
  const mx = Math.cos(mAng) * mDist, mz = Math.sin(mAng) * mDist;
  const massif = buildMassif(rng, mx, mz);
  const peakTarget = rng.range(490, 512);

  const coastLobes = (ang) => 1 + 0.15 * (fbm(Math.cos(ang) * 1.6 + 7.1, Math.sin(ang) * 1.6 + 3.3, s + 11, 3) - 0.5) * 2;
  /** Signed coast field without bays/capes: >0 inland, <0 at sea; value·R ≈ metres from the shoreline. */
  const coastField = (x, z) => {
    const wx = x + 80 * (fbm(x / 330 + 5.2, z / 330 + 1.3, s + 31, 3) - 0.5) * 2;
    const wz = z + 80 * (fbm(x / 330 - 3.7, z / 330 + 8.1, s + 37, 3) - 0.5) * 2;
    return (R * coastLobes(Math.atan2(z, x)) - Math.sqrt(x * x + z * z)) / R + 0.07 * (fbm(wx / 260, wz / 260, s + 23, 4) - 0.5) * 2;
  };
  /** Distance from the map centre to the (feature-less) shoreline along a bearing. */
  const shoreDist = (ang) => {
    const cx = Math.cos(ang), cz = Math.sin(ang);
    let d = R * 1.45;
    while (d > 200 && coastField(cx * d, cz * d) < 0) d -= 12;
    return d;
  };
  // bays (negative) and capes (positive) pressed into the coastline; the first bay is the natural harbour with two guarding capes
  const feats = [];
  const harbourAng = Math.PI / 2 + (rng.chance(0.5) ? 1 : -1) * rng.range(0.75, 1.25); // south-east or south-west shore
  {
    const cr = shoreDist(harbourAng), r = rng.range(140, 170);
    const hx = Math.cos(harbourAng) * (cr - 110), hz = Math.sin(harbourAng) * (cr - 110);
    feats.push({ x: hx, z: hz, r, amp: -0.3 });
    const tx = -Math.sin(harbourAng), tz = Math.cos(harbourAng);
    for (const sd of [1, -1]) feats.push({ x: hx + tx * sd * r * 1.3 + Math.cos(harbourAng) * 150, z: hz + tz * sd * r * 1.3 + Math.sin(harbourAng) * 150, r: 85, amp: 0.2 });
  }
  const harbour = { x: feats[0].x, z: feats[0].z, r: feats[0].r };
  const capeAngs = [];
  for (let i = 0; i < 5; i++) {
    const a = harbourAng + 0.9 + (i / 5) * (Math.PI * 2 - 1.8) + rng.range(-0.25, 0.25);
    const cr = shoreDist(a);
    if (i % 2 === 0) { const amp = rng.range(0.12, 0.19); feats.push({ x: Math.cos(a) * (cr + 40), z: Math.sin(a) * (cr + 40), r: rng.range(85, 135), amp }); capeAngs.push({ a, d: cr + 40 + amp * R * 0.75 }); }
    else feats.push({ x: Math.cos(a) * (cr - 30), z: Math.sin(a) * (cr - 30), r: rng.range(120, 200), amp: -rng.range(0.16, 0.24) });
  }
  // sea stacks off the capes
  const stacks = [];
  for (const cp of capeAngs) {
    const n = rng.int(2, 3);
    for (let k = 0; k < n; k++) {
      const a = cp.a + rng.range(-0.07, 0.07), d = cp.d + rng.range(45, 150);
      stacks.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: rng.range(15, 26), h: rng.range(10, 30) });
    }
  }
  // minor islands
  const isles = [];
  const nIsles = rng.int(3, 5);
  for (let i = 0; i < nIsles; i++) {
    const a = (i / nIsles) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const d = WORLD.SIZE * rng.range(0.4, 0.44);
    isles.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: rng.range(75, 150), h: rng.range(14, 55) });
  }
  // the river: from the foot of the massif, meandering south to the sea
  const rAng = Math.PI / 2 + rng.range(-0.4, 0.4) - (harbourAng > Math.PI / 2 ? 0.25 : -0.25); // lean away from the harbour
  const rdx = Math.cos(rAng), rdz = Math.sin(rAng);
  let hd = 180;
  while (hd < 900 && massifAt(massif, mx + rdx * hd, mz + rdz * hd) > 0.085) hd += 20;
  const headX = mx + rdx * (hd + 30), headZ = mz + rdz * (hd + 30);
  // river length: out past the nominal coast so the estuary always opens to the sea
  let rLen = 400;
  while (rLen < 2600 && Math.hypot(headX + rdx * rLen, headZ + rdz * rLen) < R * 1.24) rLen += 40;
  const mk = rng.range(2.4, 3.6), mph = rng.range(0, 6.28), mph2 = rng.range(0, 6.28), mAmp = rng.range(70, 105);
  const RSEG = 56, river = [];
  for (let i = 0; i <= RSEG; i++) {
    const u = i / RSEG;
    const off = (Math.sin(u * Math.PI * mk + mph) * mAmp + Math.sin(u * Math.PI * mk * 2.3 + mph2) * mAmp * 0.33) * smoothstep(0, 0.12, u);
    river.push({ x: headX + rdx * rLen * u - rdz * off, z: headZ + rdz * rLen * u + rdx * off, u });
  }
  let rx0 = 1e9, rx1 = -1e9, rz0 = 1e9, rz1 = -1e9;
  for (const p of river) { rx0 = Math.min(rx0, p.x); rx1 = Math.max(rx1, p.x); rz0 = Math.min(rz0, p.z); rz1 = Math.max(rz1, p.z); }
  const VALLEY_W = 330;
  rx0 -= VALLEY_W; rx1 += VALLEY_W; rz0 -= VALLEY_W; rz1 += VALLEY_W;

  // ── pass 1: heights without the final mountain scale ──
  for (let iz = 0; iz < G; iz++) {
    const z = iz * C - HALF;
    for (let ix = 0; ix < G; ix++) {
      const x = ix * C - HALF, i = iz * G + ix;
      const wx = x + 80 * (fbm(x / 330 + 5.2, z / 330 + 1.3, s + 31, 3) - 0.5) * 2;
      const wz = z + 80 * (fbm(x / 330 - 3.7, z / 330 + 8.1, s + 37, 3) - 0.5) * 2;
      // signed coast field: >0 inland, <0 at sea; c·R ≈ metres from the shoreline (same formula as coastField)
      let c = (R * coastLobes(Math.atan2(z, x)) - Math.sqrt(x * x + z * z)) / R + 0.07 * (fbm(wx / 260, wz / 260, s + 23, 4) - 0.5) * 2;
      for (let f = 0; f < feats.length; f++) {
        const ft = feats[f], dx = x - ft.x, dz = z - ft.z, d2 = dx * dx + dz * dz, r2 = ft.r * ft.r;
        if (d2 < r2 * 9) c += ft.amp * Math.exp(-d2 / (2 * r2));
      }
      const dC = c * R;
      let h, m = 0;
      if (dC > -40) {
        m = massifAt(massif, wx, wz) * smoothstep(-30, 170, dC);
      }
      if (dC >= 0) {
        // shore profile: beach → coastal plain, rising very gently inland
        h = 13 * (1 - Math.exp(-dC / 240)) + dC * 0.011;
        const inl = smoothstep(30, 420, dC);
        const hills = fbm(wx / 540, wz / 540, s + 101, 4);
        h += smoothstep(0.46, 0.82, hills) * 70 * inl;                       // hill country in places, flat plains elsewhere
        h += (hills - 0.5) * 16 * inl;
        h += (fbm(x / 95, z / 95, s + 211, 3) - 0.5) * 7 * smoothstep(15, 160, dC);
        // cliffed stretches of coast
        const cliffN = fbm(wx / 480 + 1.3, wz / 480 + 9.1, s + 47, 2);
        h += smoothstep(0.54, 0.68, cliffN) * 24 * smoothstep(2, 34, dC) * (1 - smoothstep(180, 480, dC));
      } else {
        const dS = -dC;
        h = -7 * (1 - Math.exp(-dS / 85)) - 20 * smoothstep(90, 420, dS) - 62 * smoothstep(300, 1000, dS);
        h += (fbm(x / 150, z / 150, s + 811, 3) - 0.5) * 22 * smoothstep(60, 380, dS);
      }
      let mh = 0;
      if (m > 0.004) {
        const mod = 0.78 + 0.44 * fbm(x / 240, z / 240, s + 401, 3);
        mh = Math.pow(m, 1.12) * 430 * mod;
        mh += ridged(wx / 310 + 3.1, wz / 310 - 1.7, s + 307, 4) * 120 * Math.sqrt(m) * (1 - 0.45 * m);
        mh += (fbm(x / 46, z / 46, s + 409, 3) - 0.5) * 26 * smoothstep(0.12, 0.45, m);
        // escarpments: terraces that step up along noise contours — the cliffs of the massif
        const tn = fbm(wx / 240 + 11.3, wz / 240 - 4.9, s + 503, 3);
        mh += 36 * (smoothstep(0.46, 0.54, tn) - 0.5) * smoothstep(0.14, 0.4, m) * (1 - smoothstep(0.8, 1, m));
        mh += 55 * smoothstep(0.015, 0.3, m) * fbm(wx / 210, wz / 210, s + 557, 3);   // foothills
        if (mh < 0) mh = 0;
      }
      height[i] = h; mount[i] = mh;
    }
  }
  // ── scale the mountain so the sacred summit reaches its target height ──
  let k = 1, pi = 0;
  for (let it = 0; it < 4; it++) {
    let best = -1e9;
    for (let i = 0; i < N; i++) { const v = height[i] + mount[i] * k; if (v > best) { best = v; pi = i; } }
    if (Math.abs(best - peakTarget) < 0.5 || mount[pi] < 1) break;
    k = (peakTarget - height[pi]) / mount[pi];
  }
  for (let i = 0; i < N; i++) height[i] += mount[i] * k;

  // ── pass 2: river valley + channel, isles, stacks, fertility ──
  const rsegs = [];
  for (let i = 0; i < RSEG; i++) rsegs.push(mkSeg(river[i].x, river[i].z, river[i].u, river[i + 1].x, river[i + 1].z, river[i + 1].u));
  let peakH = -1e9, peak = { x: 0, z: 0, h: 0 };
  for (let iz = 0; iz < G; iz++) {
    const z = iz * C - HALF;
    for (let ix = 0; ix < G; ix++) {
      const x = ix * C - HALF, i = iz * G + ix;
      let h = height[i], riverBoost = 0;
      if (x > rx0 && x < rx1 && z > rz0 && z < rz1 && h > -6) {
        let bd = 1e9, bu = 0;
        for (let k2 = 0; k2 < RSEG; k2++) {
          const sg = rsegs[k2];
          const d = segDist(x, z, sg);
          if (d < bd) { bd = d; bu = sg.ah + (sg.bh - sg.ah) * segDist.t; }
        }
        if (bd < VALLEY_W) {
          const est = smoothstep(0.62, 0.95, bu);                       // 0 upper course → 1 estuary
          const hw = 11 + 9 * bu + 52 * est * est;                      // channel half-width
          const floorH = 1.6 + 7 * (1 - bu) * (1 - bu);                 // valley floor beside the channel
          if (bd < hw) {
            const q = bd / hw;
            h = Math.min(h, -(0.5 + 0.45 * (1 - q * q)) * (1 + 2.2 * est));
            riverBoost = 0;
          } else {
            const e = bd - hw;
            const vm = Math.exp(-(e * e) / (2 * 105 * 105));
            const target = floorH + e * 0.03;
            if (h > target) h += (target - h) * vm;
            if (e < 22) { const bank = smoothstep(0, 1, e / 22); h = Math.min(h, -0.25 * (1 - bank) + h * bank); } // soft bank up from the water's edge
            riverBoost = vm;
          }
        }
      }
      for (let n = 0; n < isles.length; n++) {
        const il = isles[n], dx = x - il.x, dz = z - il.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d < il.r * 2.6) {
          const rr = il.r * (0.78 + 0.44 * fbm(x / 110 + n * 7.3, z / 110 - n * 3.1, s + 601, 3));
          const dI = rr - d;
          let hi;
          if (dI >= 0) {
            const e = dI / rr;
            hi = 9 * (1 - Math.exp(-dI / 38)) + il.h * e * Math.sqrt(e) * (0.55 + 0.9 * fbm(x / 60, z / 60, s + 613, 3));
          } else hi = -7 * (1 - Math.exp(dI / 60)) + dI * 0.09;
          if (hi > h) h = hi;
        }
      }
      for (let n = 0; n < stacks.length; n++) {
        const sk = stacks[n], dx = x - sk.x, dz = z - sk.z, d2 = dx * dx + dz * dz, r2 = sk.r * sk.r;
        if (d2 < r2 && h < 3) { const q = 1 - d2 / r2; const hs = -5 + (sk.h + 5) * q * q; if (hs > h) h = hs; }
      }
      h = clamp(h, WORLD.MIN_HEIGHT, WORLD.MAX_HEIGHT);
      height[i] = h;
      if (h > peakH) { peakH = h; peak = { x, z, h }; }
      // fertility: lowlands and the river valley are rich; heights, beaches and rock are poor
      if (h <= 0.2) fertility[i] = 0;
      else {
        const lowland = 1 - smoothstep(45, 170, h), beach = smoothstep(1.2, 6, h);
        fertility[i] = clamp((0.22 + 0.6 * fbm(x / 300, z / 300, s + 701, 3) + riverBoost * 0.4) * lowland * beach, 0, 1);
      }
    }
  }
  // thin the river polyline to its land course (for renderers and the founding logic) and record widths
  const riverOut = [];
  for (const p of river) {
    const est = smoothstep(0.62, 0.95, p.u);
    riverOut.push({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, w: Math.round((11 + 9 * p.u + 52 * est * est) * 2) });
    if (Math.hypot(p.x, p.z) > R * 1.2) break;
  }
  return { height, fertility, peak, isles: isles.map((i) => ({ x: i.x, z: i.z, r: i.r })), river: riverOut, harbour };
}

export const inBounds = (x, z) => x > -WORLD.HALF && x < WORLD.HALF && z > -WORLD.HALF && z < WORLD.HALF;
/** Grid index (nearest vertex) for a world position. */
export function cellIndex(world, x, z) {
  const G = world.grid;
  const ix = clamp(Math.round((x + WORLD.HALF) / WORLD.CELL), 0, G - 1);
  const iz = clamp(Math.round((z + WORLD.HALF) / WORLD.CELL), 0, G - 1);
  return iz * G + ix;
}
/** Bilinear terrain height (metres) at a world position. Outside the map → deep sea. */
export function heightAt(world, x, z) {
  const G = world.grid;
  const fx = (x + WORLD.HALF) / WORLD.CELL, fz = (z + WORLD.HALF) / WORLD.CELL;
  if (fx < 0 || fz < 0 || fx > G - 1 || fz > G - 1) return -80;
  const ix = Math.min(G - 2, Math.floor(fx)), iz = Math.min(G - 2, Math.floor(fz));
  const tx = fx - ix, tz = fz - iz;
  const h = world.height, i = iz * G + ix;
  const a = h[i], b = h[i + 1], c = h[i + G], d = h[i + G + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
/** Height of whatever a walker stands on / a swimmer floats in: max(terrain, sea level). */
export function surfaceAt(world, x, z) { return Math.max(heightAt(world, x, z), world.seaLevel); }
export function isLand(world, x, z) { return heightAt(world, x, z) > world.seaLevel + 0.15; }
export function isWater(world, x, z) { return !isLand(world, x, z); }
export function waterDepth(world, x, z) { return Math.max(0, world.seaLevel - heightAt(world, x, z)); }
/** Terrain normal → [nx, ny, nz] (unit). */
export function normalAt(world, x, z) {
  const e = WORLD.CELL * 0.5;
  const dx = heightAt(world, x + e, z) - heightAt(world, x - e, z);
  const dz = heightAt(world, x, z + e) - heightAt(world, x, z - e);
  const nx = -dx, ny = 2 * e, nz = -dz, l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}
/** Slope as rise/run (0 flat, 1 = 45°). */
export function slopeAt(world, x, z) {
  const e = WORLD.CELL * 0.5;
  const dx = (heightAt(world, x + e, z) - heightAt(world, x - e, z)) / (2 * e);
  const dz = (heightAt(world, x, z + e) - heightAt(world, x, z - e)) / (2 * e);
  return Math.hypot(dx, dz);
}
export function fertilityAt(world, x, z) { return world.fertility[cellIndex(world, x, z)]; }

/**
 * How high ground may be RAISED at vertex (ix, iz): the rim of the world stays deep under the sea (RIM.DEPTH below it at
 * the edge, rising at RIM.SLOPE from RIM.BAND metres in; ground already higher is never lowered). Outside the world the
 * field texture repeats the rim row, so land raised on the rim drew a straight strip without water from the island to
 * the horizon, above a curtain of skirt hanging to the abyss.
 */
export const RIM = { DEPTH: 60, BAND: 40, SLOPE: 0.9 };
/** Metres from vertex (ix, iz) to the nearest edge of the world. */
export const rimDist = (world, ix, iz) => Math.min(ix, iz, world.grid - 1 - ix, world.grid - 1 - iz) * WORLD.CELL;
export function rimCap(world, ix, iz) {
  return world.seaLevel - RIM.DEPTH + Math.max(0, rimDist(world, ix, iz) - RIM.BAND) * RIM.SLOPE;
}
/**
 * Where a volcano cast at (x, z) with the power's ring radius `ring` is born. Only a cast right by the rim of the world
 * moves, and only a little (at most VOLCANO_SITE.MOST·ring, well inside the ring the player aimed with), so that the
 * vent keeps VOLCANO_SITE.KEEP·ring of sea between itself and the band where the rim must stay deep; volcanoPlan
 * (`fit`) then makes the mountain small enough to sink under the sea before that band. (Moving the vent far enough for
 * the full-size island put it a quarter of a kilometre from the cast, on another coast.)
 */
export const VOLCANO_SITE = { KEEP: 1.3, MOST: 0.5, SQUEEZE: 1.4 };
export function volcanoSite(x, z, ring) {
  const need = WORLD.HALF - RIM.BAND - VOLCANO_SITE.KEEP * ring, most = VOLCANO_SITE.MOST * ring;
  const pull = (v) => { const over = Math.abs(v) - need; return over > 0 ? Math.sign(v) * over : 0; };
  // (in a corner the two pulls together still move the vent at most `most`)
  const dx = pull(x), dz = pull(z), d = Math.hypot(dx, dz), k = d > most ? most / d : 1;
  return { x: x - dx * k, z: z - dz * k };
}
/**
 * Sculpt the heightfield with a soft circular brush. Returns the dirty rect in WORLD coords
 * `{x0,z0,x1,z1}` (or null if nothing changed) and bumps world.heightVersion.
 * The CALLER is responsible for emitting 'world:heightChanged' with that rect.
 * @param {'raise'|'lower'|'smooth'|'flatten'|'crater'|'noise'|'plan'|'volcano'} mode
 * @param {number} amount metres at the brush centre (raise/lower/crater/noise) or blend 0..1 (smooth/flatten);
 *   for 'plan' the fraction of the plan to apply now (negative undoes it)
 * @param {number|number[]} [target] flatten target height (default: height at centre); for 'plan' the plan itself, a
 *   flat array [vertexIndex, metres to lower (negative raises), …] (the pit of Tartarus, divine/hazards/earth.js);
 *   for 'volcano' a volcanoPlan() object, `amount` the share of it grown so far (0..1; the ground only ever rises)
 */
export function sculpt(world, x, z, radius, mode, amount, target) {
  const G = world.grid, C = WORLD.CELL, H = world.height;
  const cx = (x + WORLD.HALF) / C, cz = (z + WORLD.HALF) / C, rr = radius / C;
  const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(G - 1, Math.ceil(cx + rr));
  const z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(G - 1, Math.ceil(cz + rr));
  if (x0 > x1 || z0 > z1) return null;
  if (mode === 'plan') {
    if (!Array.isArray(target) || !(amount === amount)) return null;
    const N = H.length;
    for (let k = 0; k + 1 < target.length; k += 2) {
      const i = target[k];
      if (i >= 0 && i < N) H[i] = clamp(H[i] - target[k + 1] * amount, WORLD.MIN_HEIGHT, WORLD.MAX_HEIGHT);
    }
    world.heightVersion++;
    return { x0: x0 * C - WORLD.HALF, z0: z0 * C - WORLD.HALF, x1: x1 * C - WORLD.HALF, z1: z1 * C - WORLD.HALF };
  }
  if (mode === 'volcano') {
    // grow toward an absolute volcanic profile (volcanoProfile below): the finished mountain rises out of the ground
    // as a whole, h = max(h, S(ρ) − (1 − amount)·(top − f0)), amount 0..1 — so no cell is ever lifted above where the
    // finished mountain would put it (blending from a flat f0 lifted a whole disc to f0 at the start)
    const p = target;
    if (!p || !(amount === amount)) return null;
    const drop = (1 - clamp(amount, 0, 1)) * (p.top - p.f0);
    // only the ring where the grown profile stands above the lowest ground under the brush can change (the profile
    // falls away from the crater rim): early in an eruption that is a small disc, so the loop and the dirty rect (which
    // the civ core rebuilds its walk grid over) stay small
    let low = Infinity;
    for (let iz = z0; iz <= z1; iz++) for (let i = iz * G + x0, e = iz * G + x1; i <= e; i++) if (H[i] < low) low = H[i];
    let reach = radius;
    if (volcanoProfile(p, p.rk > 0 ? p.rk : 0) - drop <= low) reach = 0;
    else if (volcanoProfile(p, radius) - drop <= low) {
      let a = p.rk > 0 ? p.rk : 0, b = radius;
      for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (volcanoProfile(p, m) - drop > low) a = m; else b = m; }
      reach = b + C;
    }
    const rc = reach / C;
    let bx0 = G, bx1 = -1, bz0 = G, bz1 = -1;
    const lx0 = Math.max(x0, Math.floor(cx - rc)), lx1 = Math.min(x1, Math.ceil(cx + rc));
    const lz0 = Math.max(z0, Math.floor(cz - rc)), lz1 = Math.min(z1, Math.ceil(cz + rc));
    for (let iz = lz0; iz <= lz1; iz++) {
      for (let ix = lx0; ix <= lx1; ix++) {
        const ox = ix - cx, oz = iz - cz;
        if (Math.hypot(ox, oz) * C >= radius) continue;
        // squeezed on the side that faces a near rim of the world (sx/sz > 1 there): the island stays round, a little
        // steeper toward the edge, and sinks under the sea before it (the cap below then only trims the deep shelf)
        const rho = Math.hypot(ox * (ox * fin1(p.sxDir) > 0 ? fin1(p.sx) : 1), oz * (oz * fin1(p.szDir) > 0 ? fin1(p.sz) : 1)) * C;
        if (rho >= reach) continue;
        const i = iz * G + ix, s = Math.min(volcanoProfile(p, rho) - drop, rimCap(world, ix, iz));
        if (s > H[i]) {
          H[i] = clamp(s, WORLD.MIN_HEIGHT, WORLD.MAX_HEIGHT);
          if (ix < bx0) bx0 = ix; if (ix > bx1) bx1 = ix; if (iz < bz0) bz0 = iz; if (iz > bz1) bz1 = iz;
        }
      }
    }
    if (bx1 < 0) return null;   // nothing rose this time
    world.heightVersion++;
    // (one cell of margin: the normals of the ring round a raised vertex change too)
    return { x0: Math.max(0, bx0 - 1) * C - WORLD.HALF, z0: Math.max(0, bz0 - 1) * C - WORLD.HALF, x1: Math.min(G - 1, bx1 + 1) * C - WORLD.HALF, z1: Math.min(G - 1, bz1 + 1) * C - WORLD.HALF };
  }
  const centre = target !== undefined ? target : heightAt(world, x, z);
  let avg = 0, n = 0;
  if (mode === 'smooth') {
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(ix - cx, iz - cz) / rr; if (d < 1) { avg += H[iz * G + ix]; n++; }
    }
    avg = n ? avg / n : centre;
  }
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(ix - cx, iz - cz) / rr;
      if (d >= 1) continue;
      const w = (1 - d * d) * (1 - d * d); // smooth falloff
      const i = iz * G + ix;
      let h = H[i];
      switch (mode) {
        case 'raise': h += amount * w; break;
        case 'lower': h -= amount * w; break;
        case 'smooth': h += (avg - h) * clamp(amount, 0, 1) * w; break;
        case 'flatten': h += (centre - h) * clamp(amount, 0, 1) * Math.min(1, w * 2.5); break;
        case 'crater': { // bowl with a raised rim
          const bowl = d < 0.72 ? -(1 - (d / 0.72) * (d / 0.72)) : 0;
          const rim = Math.exp(-((d - 0.8) * (d - 0.8)) / 0.012) * 0.28;
          h += amount * (bowl + rim); break; }
        case 'noise': h += amount * w * (vnoise(ix * 0.9, iz * 0.9, world.heightVersion) - 0.5) * 2; break;
      }
      if (h > H[i]) h = Math.max(H[i], Math.min(h, rimCap(world, ix, iz)));   // no new land on the rim of the world
      H[i] = clamp(h, WORLD.MIN_HEIGHT, WORLD.MAX_HEIGHT);
    }
  }
  world.heightVersion++;
  return { x0: x0 * C - WORLD.HALF, z0: z0 * C - WORLD.HALF, x1: x1 * C - WORLD.HALF, z1: z1 * C - WORLD.HALF };
}

/**
 * The finished shape of a volcano (absolute metres) at distance `rho` from its vent, for world.sculpt mode 'volcano'.
 * `p` = {top, base, rc, rk, ck, rs, sea, f0, flank} (see volcanoPlan): a concave stratovolcano cone toward the
 * summit `top` down to `base` at radius rc (slope 1.6·(top−base)/rc near the top, easing to 0 at its foot), its top
 * hollowed into a caldera ck metres deep inside the crater rim at radius rk; a vent below the sea
 * first builds a lava shield under it: a shelf just under the water (sea−1 at the cone's foot, sea−6 at rs) whose
 * outer flank drops at `flank` (rise over run) to the old sea bed, so the island rises out of the sea with a beach.
 */
export function volcanoProfile(p, rho) {
  let s = -Infinity;
  if (rho < p.rc) {
    const cone = (q) => p.base + (p.top - p.base) * Math.pow(1 - q / p.rc, 1.6);
    // the caldera: a bowl ck deep inside the crater rim at rk
    if (rho < p.rk) { const q = rho / p.rk; s = cone(p.rk) - p.ck * (1 - q * q); } else s = cone(rho);
  }
  if (p.rs > 0) {
    const shelf = rho <= p.rs ? p.sea - 1 - 5 * (rho / p.rs) * (rho / p.rs) : p.sea - 6 - (rho - p.rs) * p.flank;
    if (shelf > s) s = shelf;
  } else if (rho >= p.rc) s = p.base - (rho - p.rc) * p.flank;   // on land the foot runs on down into any lower ground
  return s;
}
const fin1 = (v) => (typeof v === 'number' && v === v ? v : 1);
/** Lowest ground on a ring of 16 points `r` metres round (x,z). */
function ringLow(world, x, z, r) {
  let lo = Infinity;
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, h = heightAt(world, x + Math.cos(a) * r, z + Math.sin(a) * r); if (h < lo) lo = h; }
  return lo;
}
/**
 * Plan a volcano at (x,z): `rise` metres above the vent's ground (in the sea: nearly that high above the water), base
 * radius at least `r`. Returns {top, base, rc, rk, ck, rs, sea, f0, lo, flank, reach, sink, room, sx, sxDir, sz, szDir}:
 * reach = how far from the vent the mountain touches ground, lo = the lowest ground it stands on, sink = the radius
 * where it is RIM.DEPTH under the sea, room = metres from the vent to the rim's band.
 * On land the cone stands on the lowest ground round it (never on the vent's own height, which on a hillside or an
 * older volcano left a plateau ending in a cliff), and it widens with its height (mean flank slope ≤ 0.75), so a
 * volcano woken on a volcano makes a bigger mountain, not a tower; the summit stays below MAX_HEIGHT.
 * PURE: the same world and arguments give the same plan (it is stored on the hazard, so a loaded game grows on).
 */
export function volcanoPlan(world, x, z, rise, r) {
  // by the rim of the world the whole mountain is made smaller (its height and its width together) until, squeezed at
  // most VOLCANO_SITE.SQUEEZE on that side, it has sunk RIM.DEPTH under the sea before the rim's band
  const room = Math.max(0, Math.min(WORLD.HALF - Math.abs(x), WORLD.HALF - Math.abs(z)) - RIM.BAND);
  let p = planAt(world, x, z, rise, r, room);
  if (p.sink > VOLCANO_SITE.SQUEEZE * room) {
    let lo = 0.2, hi = 1;
    const small = planAt(world, x, z, rise * lo, r * lo, room);
    if (small.sink >= VOLCANO_SITE.SQUEEZE * room) p = small;
    else {
      for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (planAt(world, x, z, rise * m, r * m, room).sink > VOLCANO_SITE.SQUEEZE * room) hi = m; else lo = m; }
      p = planAt(world, x, z, rise * lo, r * lo, room);
    }
  }
  return p;
}
function planAt(world, x, z, rise, r, room) {
  const sea = world.seaLevel, g0 = heightAt(world, x, z), flank = 0.9, roof = WORLD.MAX_HEIGHT - 20;
  const wet = g0 < sea - 1;
  // (the lowest ground out to twice the radius: an older mountain under the vent is part of the new one)
  let low = g0;
  for (let k = 1; k <= 4; k++) low = Math.min(low, ringLow(world, x, z, r * 0.5 * k));
  const base = wet ? sea - 1 : Math.max(sea - 1, low);
  // in the sea the summit stands nearly as high above the water as a land cone above its plain
  const top = Math.min(roof, wet ? Math.max(g0 + rise, sea + rise * 0.8) : g0 + rise);
  const rc = Math.max(r, (top - base) / 0.75);
  const rs = wet ? rc * 1.08 : 0;
  // the outer flank runs on down at `flank` until it meets the lowest ground round it (a sea bed that falls away
  // from the vent included: stopping short left an underwater cliff at the edge of the sculpt)
  const edge = wet ? rs : rc, foot = wet ? sea - 6 : base;
  let lo = Math.min(g0, foot);
  for (let k = 1; k <= 6; k++) lo = Math.min(lo, ringLow(world, x, z, edge * (1 + 0.15 * k)));
  const reach = edge + Math.max(0, foot - lo) / flank;
  const rk = rc * 0.2, ck = (top - base) * 0.2;
  // the radius where the mountain has sunk RIM.DEPTH under the sea; toward a rim nearer than that (beyond its band) the
  // profile is squeezed by sx (x axis, on the side sxDir) and sz, so it is that deep at the band and never cut there
  const floor = sea - RIM.DEPTH, sink = wet ? rs + Math.max(0, sea - 6 - floor) / flank : rc + Math.max(0, base - floor) / flank;
  const squeeze = (v) => Math.max(1, sink / Math.max(sink / 3, WORLD.HALF - Math.abs(v) - RIM.BAND));
  return { top, base, rc, rk, ck, rs, sea, f0: Math.min(g0, base), lo, flank, reach, sink, room, sx: squeeze(x), sxDir: x < 0 ? -1 : 1, sz: squeeze(z), szDir: z < 0 ? -1 : 1 };
}

/**
 * Ray vs. terrain-and-sea. Returns `{x,y,z,water:boolean,dist}` or null. Used for mouse picking.
 * (ox,oy,oz) origin, (dx,dy,dz) unit direction.
 */
export function raycastTerrain(world, ox, oy, oz, dx, dy, dz, maxDist = 12000) {
  let t = 0, step = 6, prevT = 0;
  // skip ahead to the top of the height envelope
  if (oy > WORLD.MAX_HEIGHT && dy < 0) t = (oy - WORLD.MAX_HEIGHT) / -dy;
  else if (oy > WORLD.MAX_HEIGHT) return null;
  prevT = t;
  for (let i = 0; i < 4000 && t < maxDist; i++) {
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    const g = Math.max(heightAt(world, x, z), world.seaLevel);
    if (y <= g) {
      let a = prevT, b = t;
      for (let k = 0; k < 18; k++) {
        const m = (a + b) / 2;
        const mx = ox + dx * m, my = oy + dy * m, mz = oz + dz * m;
        if (my <= Math.max(heightAt(world, mx, mz), world.seaLevel)) b = m; else a = m;
      }
      const hx = ox + dx * b, hz = oz + dz * b, th = heightAt(world, hx, hz);
      const water = th <= world.seaLevel;
      return { x: hx, y: water ? world.seaLevel : th, z: hz, water, dist: b };
    }
    prevT = t;
    step = Math.max(2, Math.min(60, (y - g) * 0.4));
    t += step;
    if (y < WORLD.MIN_HEIGHT - 50) break;
  }
  return null;
}
