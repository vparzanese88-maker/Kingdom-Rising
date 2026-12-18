// SETTLEMENT MASK — a low-resolution picture of where people live, painted on the CPU from state.buildings,
// state.roads and the trees around the town, for the terrain shader. It is what turns the lawn around the houses into
// trodden earth, dust, kitchen gardens and dry grass, and what darkens the ground at the feet of walls and under trees
// (a cheap, baked contact-occlusion term that works on every quality tier).
//
//   texture   SETTLE_SIZE² RGBA8 over a SETTLE_SPAN-metre square window centred on the player's town (2 m texels).
//             Mipmapped: the shader reads the same texture at several mip levels to get the blur radius it wants
//             (level 1 ≈ 4 m, 3 ≈ 16 m, 5 ≈ 64 m), so the CPU only stamps hard shapes and never blurs.
//               R  tall footprints (walls, houses, temples …): contact darkening at their feet
//               G  settled ground (footprints, yards, roads): trodden earth and dust, gardens at the fringe
//               B  roads: worn verges
//               A  tree canopies: the darker, bare ground under trees
//   map       Vector4: uv = worldXZ * map.x + (map.y, map.z);  map.w = 1 while the window holds anything
// Every texel on the window's rim is kept at zero, so clamped sampling outside the window reads "nothing here".
// Stamping is allocation-free; a full repaint costs well under a millisecond for a large town.
import * as THREE from 'three';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { TREE_INFO } from '../vegetation/treeModels.js';

export const SETTLE_SIZE = 512;
export const SETTLE_SPAN = 1024;
const TEXEL = SETTLE_SPAN / SETTLE_SIZE;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Paint the four channels into `px` (Uint8 RGBA, size²) for a window whose lower-left corner is (ox, oz).
 * Exported for tests. Returns the number of shapes stamped.
 */
export function paintSettlement(px, state, ox, oz, size = SETTLE_SIZE, texel = TEXEL) {
  px.fill(0);
  let shapes = 0;
  const S = size, lo = 1, hi = S - 2; // the rim stays empty
  const put = (c, x, y, v) => { const i = (y * S + x) * 4 + c; const b = v * 255 + 0.5 | 0; if (b > px[i]) px[i] = b > 255 ? 255 : b; };
  // oriented box (centre cx,cz · half extents hx,hz · rotation) into channel c with value v, soft by `soft` metres
  const box = (c, cx, cz, hx, hz, rot, v, soft) => {
    const co = Math.cos(rot || 0), si = Math.sin(rot || 0), R = Math.hypot(hx, hz) + soft;
    const x0 = Math.max(lo, Math.floor((cx - R - ox) / texel)), x1 = Math.min(hi, Math.ceil((cx + R - ox) / texel));
    const y0 = Math.max(lo, Math.floor((cz - R - oz) / texel)), y1 = Math.min(hi, Math.ceil((cz + R - oz) / texel));
    for (let y = y0; y <= y1; y++) {
      const wz = oz + (y + 0.5) * texel - cz;
      for (let x = x0; x <= x1; x++) {
        const wx = ox + (x + 0.5) * texel - cx;
        const lx = Math.abs(wx * co - wz * si) - hx, lz = Math.abs(wx * si + wz * co) - hz;
        const d = Math.max(lx, lz);
        if (d >= soft) continue;
        put(c, x, y, d <= 0 ? v : v * (1 - d / soft));
      }
    }
  };
  // capsule a→b of half width hw
  const seg = (c, ax, az, bx, bz, hw, v, soft) => {
    const R = hw + soft;
    const x0 = Math.max(lo, Math.floor((Math.min(ax, bx) - R - ox) / texel)), x1 = Math.min(hi, Math.ceil((Math.max(ax, bx) + R - ox) / texel));
    const y0 = Math.max(lo, Math.floor((Math.min(az, bz) - R - oz) / texel)), y1 = Math.min(hi, Math.ceil((Math.max(az, bz) + R - oz) / texel));
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
    for (let y = y0; y <= y1; y++) {
      const wz = oz + (y + 0.5) * texel;
      for (let x = x0; x <= x1; x++) {
        const wx = ox + (x + 0.5) * texel;
        const t = clamp(((wx - ax) * vx + (wz - az) * vz) / l2, 0, 1), dx = wx - ax - vx * t, dz = wz - az - vz * t;
        const d = Math.sqrt(dx * dx + dz * dz) - hw;
        if (d >= soft) continue;
        put(c, x, y, d <= 0 ? v : v * (1 - d / soft));
      }
    }
  };
  // annulus (ring wall) of radius r and half thickness hw
  const ring = (c, cx, cz, r, hw, v, soft) => {
    const R = r + hw + soft;
    const x0 = Math.max(lo, Math.floor((cx - R - ox) / texel)), x1 = Math.min(hi, Math.ceil((cx + R - ox) / texel));
    const y0 = Math.max(lo, Math.floor((cz - R - oz) / texel)), y1 = Math.min(hi, Math.ceil((cz + R - oz) / texel));
    for (let y = y0; y <= y1; y++) {
      const wz = oz + (y + 0.5) * texel - cz;
      for (let x = x0; x <= x1; x++) {
        const wx = ox + (x + 0.5) * texel - cx;
        const d = Math.abs(Math.sqrt(wx * wx + wz * wz) - r) - hw;
        if (d >= soft) continue;
        put(c, x, y, d <= 0 ? v : v * (1 - d / soft));
      }
    }
  };

  const bs = (state && state.buildings) || [];
  for (let i = 0; i < bs.length; i++) {
    const b = bs[i], def = b && BUILDING_BY_ID[b.type];
    if (!def || !(b.x === b.x) || !(b.z === b.z) || (b.data && b.data.show)) continue;
    const tall = def.h >= 1.6 && b.status !== 'site' ? clamp(def.h / 5, 0.55, 1) : 0;
    const field = def.cat === 'food' && def.h <= 1.2; // tilled fields are their own surface: trodden only at the edges
    if (def.shape === 'ring') {
      const r = (b.data && b.data.radius) || 0;
      if (!(r > 0)) continue;
      const hw = Math.max(1.5, def.d * 0.5);
      if (tall) ring(0, b.x, b.z, r, hw, tall, 2.5);
      ring(1, b.x, b.z, r, hw + 3, 0.55, 8);
    } else if (def.shape === 'linear') {
      const x2 = b.data && Number.isFinite(b.data.x2) ? b.data.x2 : b.x, z2 = b.data && Number.isFinite(b.data.z2) ? b.data.z2 : b.z;
      const hw = Math.max(1.2, def.d * 0.5);
      if (tall) seg(0, b.x, b.z, x2, z2, hw, tall * 0.8, 2.5);
      seg(1, b.x, b.z, x2, z2, hw + 1.5, 0.45, 5);
    } else {
      const hx = def.w * 0.5, hz = def.d * 0.5;
      if (tall) box(0, b.x, b.z, hx, hz, b.rot, tall, 2.5);
      // the yard: beaten earth right round the walls, fading out over a few metres (wider for big public buildings)
      const yard = field ? 2 : clamp(Math.hypot(hx, hz) * 0.45, 3, 9);
      box(1, b.x, b.z, hx, hz, b.rot, field ? 0.35 : 1, yard);
    }
    shapes++;
  }
  const roads = (state && state.roads) || [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r || !(r.ax === r.ax) || !(r.bz === r.bz)) continue;
    const hw = 1.6 + (r.tier || 0) * 0.9;
    seg(2, r.ax, r.az, r.bx, r.bz, hw, 1, 3.5);
    seg(1, r.ax, r.az, r.bx, r.bz, hw + 1, 0.8, 6);
    shapes++;
  }
  const trees = (state && state.world && state.world.trees) || [];
  const wx0 = ox + 2 * texel, wz0 = oz + 2 * texel, wx1 = ox + (S - 2) * texel, wz1 = oz + (S - 2) * texel;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (!t || t.state === 3 || t.state === 2 || !(t.x > wx0 && t.x < wx1 && t.z > wz0 && t.z < wz1)) continue;
    const info = TREE_INFO[t.kind] || TREE_INFO.oak, s = t.scale > 0 ? t.scale : 1;
    const r = Math.max(1, info.radius * s * 0.5);
    ring(3, t.x, t.z, 0, r, 0.85, r * 0.9); // a disc: annulus of radius 0
    shapes++;
  }
  return shapes;
}

/** Owns the settlement texture for the current state. */
export function createSettlement() {
  const S = SETTLE_SIZE;
  const px = new Uint8Array(S * S * 4);
  const texture = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'terrain-settlement';
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  const map = new THREE.Vector4(1 / SETTLE_SPAN, 0.5, 0.5, 0);
  let ox = -SETTLE_SPAN / 2, oz = -SETTLE_SPAN / 2, dirty = true, debounce = 0, checkT = 0, sig = 0;

  function centre(state) {
    const c = state && state.civ && state.civ.center;
    if (c && Number.isFinite(c.x) && Number.isFinite(c.z)) return c;
    const bs = (state && state.buildings) || [];
    if (!bs.length) return null;
    let x = 0, z = 0, n = 0;
    for (const b of bs) if (Number.isFinite(b.x) && Number.isFinite(b.z)) { x += b.x; z += b.z; n++; }
    return n ? { x: x / n, z: z / n } : null;
  }
  return {
    texture, map,
    get stats() { return { origin: [ox, oz], span: SETTLE_SPAN, active: map.w }; },
    markDirty() { dirty = true; },
    /** CPU read of the (unblurred) settled channel at a world point: 1 on footprints, yards and lanes, 0 outside town. */
    settledAt(x, z) {
      if (!map.w) return 0;
      const ix = Math.floor((x - ox) / TEXEL), iz = Math.floor((z - oz) / TEXEL);
      if (ix < 0 || iz < 0 || ix >= S || iz >= S) return 0;
      return px[(iz * S + ix) * 4 + 1] / 255;
    },
    /** Repaint when something changed (debounced), checked against a cheap signature once a second. */
    update(state, rdt, treeVersion) {
      checkT -= rdt; debounce -= rdt;
      if (checkT <= 0) {
        checkT = 1;
        const bs = (state && state.buildings) || [], rs = (state && state.roads) || [];
        let h = bs.length * 7 + rs.length * 131 + (treeVersion | 0) * 17;
        for (let i = 0; i < bs.length; i++) { const b = bs[i]; h = (Math.imul(h, 31) + (b.status === 'site' ? 1 : b.status === 'ruin' ? 2 : 3) + (b.id | 0)) | 0; }
        if (h !== sig) { sig = h; dirty = true; }
      }
      if (!dirty || debounce > 0) return; // bursts of building events are folded into one repaint
      dirty = false; debounce = 0.4;
      const c = centre(state);
      if (!c) { if (map.w !== 0) { px.fill(0); texture.needsUpdate = true; map.w = 0; } return; }
      // the window snaps to 64 m so a drifting town centre does not repaint (or shimmer) every time
      ox = Math.round((c.x - SETTLE_SPAN / 2) / 64) * 64; oz = Math.round((c.z - SETTLE_SPAN / 2) / 64) * 64;
      const n = paintSettlement(px, state, ox, oz);
      map.set(1 / SETTLE_SPAN, -ox / SETTLE_SPAN, -oz / SETTLE_SPAN, n > 0 ? 1 : 0);
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); },
  };
}
