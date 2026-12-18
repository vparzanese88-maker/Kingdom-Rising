// The heightfield as a grid of chunk meshes: frustum-culled, distance LOD, and partially updatable.
//
// Every chunk owns a position buffer (world-space vertices, so the meshes sit at the origin) and shares ONE index
// buffer that holds four levels of detail back to back; a chunk picks its level by moving its draw range.
// Normals and colours come from data textures in the material, so switching LOD never changes the shading —
// only the silhouette — and a sculpt only has to rewrite the Y of the touched vertices.
// Each chunk carries a skirt (a short wall hanging from its border) that hides the cracks between LODs; along the
// edge of the world the skirt drops to the abyssal floor so the map never shows a hollow edge.
import * as THREE from 'three';
import { WORLD } from '../../sim/world.js';

export const CHUNK_CELLS = 48;                 // cells per chunk edge → 8 × 8 chunks of 384 m
const N = CHUNK_CELLS + 1;                     // vertices per chunk edge
const GRID_VERTS = N * N;
const VERTS = GRID_VERTS + 4 * N;              // + skirt: north, south, west, east
const STRIDES = [1, 2, 4, 8];
const SKIRT_DROP = 28;                         // metres an interior skirt hangs below the surface
export const FLOOR_Y = WORLD.MIN_HEIGHT - 100; // the abyssal plain under and around the world
const DIR8 = new Float32Array(16);
for (let k = 0; k < 8; k++) { DIR8[k * 2] = Math.cos(k * Math.PI / 4); DIR8[k * 2 + 1] = Math.sin(k * Math.PI / 4); }

/**
 * Can any of this chunk's ground face away from a light coming from direction (lx, ly, lz) (unit, toward the light),
 * i.e. throw a shadow? True where the ground somewhere rises toward the light's azimuth more steeply than the light
 * stands. Conservative: the bound from the two neighbouring compass directions is divided by cos 22.5°.
 */
export function shadowCasts(ch, lx, ly, lz) {
  const R = ch.rise; if (!R) return true;
  const h = Math.hypot(lx, lz);
  if (h < 1e-4) return false;                     // the light straight overhead: nothing faces away from it
  let a = Math.atan2(lz, lx) / (Math.PI / 4); if (a < 0) a += 8;
  const k0 = Math.floor(a) % 8, k1 = (k0 + 1) % 8;
  return Math.max(R[k0], R[k1]) / 0.9239 > ly / h;
}

/** Shared index buffer: for each LOD the surface triangles followed by the four skirt walls. Exported for tests. */
export function buildIndices() {
  const idx = [];
  const lods = [];
  for (const s of STRIDES) {
    const start = idx.length;
    for (let z = 0; z < CHUNK_CELLS; z += s) {
      for (let x = 0; x < CHUNK_CELLS; x += s) {
        const a = z * N + x, b = a + s, c = a + s * N, d = c + s;
        // alternate the diagonal in a checker pattern so ridges and gullies have no preferred direction
        if ((((x + z) / s) & 1) === 0) idx.push(a, c, b, b, c, d);
        else idx.push(a, c, d, a, d, b);
      }
    }
    const north = GRID_VERTS, south = GRID_VERTS + N, west = GRID_VERTS + 2 * N, east = GRID_VERTS + 3 * N;
    for (let i = 0; i < CHUNK_CELLS; i += s) {
      let t0 = i, t1 = i + s, b0 = north + i, b1 = north + i + s;                       // z = 0, faces −Z
      idx.push(t0, t1, b0, t1, b1, b0);
      t0 = CHUNK_CELLS * N + i; t1 = t0 + s; b0 = south + i; b1 = south + i + s;        // z = max, faces +Z
      idx.push(t0, b0, t1, t1, b0, b1);
      t0 = i * N; t1 = (i + s) * N; b0 = west + i; b1 = west + i + s;                   // x = 0, faces −X
      idx.push(t0, b0, t1, t1, b0, b1);
      t0 = i * N + CHUNK_CELLS; t1 = (i + s) * N + CHUNK_CELLS; b0 = east + i; b1 = east + i + s; // x = max, faces +X
      idx.push(t0, t1, b0, t1, b1, b0);
    }
    lods.push({ start, count: idx.length - start });
  }
  return { array: new Uint16Array(idx), lods };
}

/**
 * @param {THREE.Material} material  the terrain material (shared by all chunks)
 * @returns chunk set bound to no world yet; call setWorld(world).
 */
export function createChunks(material) {
  const group = new THREE.Group();
  group.name = 'terrain-chunks';
  const { array: indexArray, lods } = buildIndices();
  const index = new THREE.BufferAttribute(indexArray, 1);
  const perSide = Math.floor((WORLD.GRID - 1) / CHUNK_CELLS);
  const chunks = [];
  let world = null;

  for (let cz = 0; cz < perSide; cz++) {
    for (let cx = 0; cx < perSide; cx++) {
      const positions = new Float32Array(VERTS * 3);
      const attr = new THREE.BufferAttribute(positions, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', attr);
      geo.setIndex(index);
      geo.setDrawRange(lods[0].start, lods[0].count);
      geo.boundingSphere = new THREE.Sphere();
      geo.boundingBox = new THREE.Box3();
      const mesh = new THREE.Mesh(geo, material);
      mesh.name = `terrain-${cx}-${cz}`;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);
      chunks.push({ cx, cz, ix0: cx * CHUNK_CELLS, iz0: cz * CHUNK_CELLS, positions, attr, geo, mesh, lod: 0, minY: 0, maxY: 0, rise: null, steep: 0,
        // which of this chunk's skirts lie on the rim of the world (they drop to the floor)
        rimN: cz === 0, rimS: cz === perSide - 1, rimW: cx === 0, rimE: cx === perSide - 1 });
    }
  }

  /** Write the constant X/Z of a chunk's vertices (once). */
  function initXZ(ch) {
    const p = ch.positions, C = WORLD.CELL, H = WORLD.HALF;
    for (let lz = 0; lz < N; lz++) for (let lx = 0; lx < N; lx++) {
      const o = (lz * N + lx) * 3;
      p[o] = (ch.ix0 + lx) * C - H; p[o + 2] = (ch.iz0 + lz) * C - H;
    }
    for (let i = 0; i < N; i++) {
      let o = (GRID_VERTS + i) * 3; p[o] = (ch.ix0 + i) * C - H; p[o + 2] = ch.iz0 * C - H;                              // north
      o = (GRID_VERTS + N + i) * 3; p[o] = (ch.ix0 + i) * C - H; p[o + 2] = (ch.iz0 + CHUNK_CELLS) * C - H;              // south
      o = (GRID_VERTS + 2 * N + i) * 3; p[o] = ch.ix0 * C - H; p[o + 2] = (ch.iz0 + i) * C - H;                          // west
      o = (GRID_VERTS + 3 * N + i) * 3; p[o] = (ch.ix0 + CHUNK_CELLS) * C - H; p[o + 2] = (ch.iz0 + i) * C - H;          // east
    }
  }
  for (const ch of chunks) initXZ(ch);

  /** Copy heights for local rows/columns [lx0..lx1] × [lz0..lz1] of a chunk, refresh skirts and bounds. */
  function writeHeights(ch, lx0, lz0, lx1, lz1) {
    const G = world.grid, Hs = world.height, p = ch.positions;
    for (let lz = lz0; lz <= lz1; lz++) {
      let src = (ch.iz0 + lz) * G + ch.ix0 + lx0, o = (lz * N + lx0) * 3 + 1;
      for (let lx = lx0; lx <= lx1; lx++, src++, o += 3) { const h = Hs[src]; p[o] = h === h ? h : 0; }
    }
    let first = lz0 * N + lx0, last = lz1 * N + lx1;
    // skirts follow their border row / column
    const touchN = lz0 === 0, touchS = lz1 === CHUNK_CELLS, touchW = lx0 === 0, touchE = lx1 === CHUNK_CELLS;
    if (touchN || touchS || touchW || touchE) {
      for (let i = 0; i < N; i++) {
        if (touchN) p[(GRID_VERTS + i) * 3 + 1] = ch.rimN ? FLOOR_Y : p[i * 3 + 1] - SKIRT_DROP;
        if (touchS) p[(GRID_VERTS + N + i) * 3 + 1] = ch.rimS ? FLOOR_Y : p[(CHUNK_CELLS * N + i) * 3 + 1] - SKIRT_DROP;
        if (touchW) p[(GRID_VERTS + 2 * N + i) * 3 + 1] = ch.rimW ? FLOOR_Y : p[(i * N) * 3 + 1] - SKIRT_DROP;
        if (touchE) p[(GRID_VERTS + 3 * N + i) * 3 + 1] = ch.rimE ? FLOOR_Y : p[(i * N + CHUNK_CELLS) * 3 + 1] - SKIRT_DROP;
      }
      last = VERTS - 1;
    }
    ch.attr.addUpdateRange(first * 3, (last - first + 1) * 3);
    ch.attr.needsUpdate = true;
    // bounds from the whole chunk (2401 reads) so they can shrink as well as grow
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, o = 1; i < GRID_VERTS; i++, o += 3) { const y = p[o]; if (y < lo) lo = y; if (y > hi) hi = y; }
    ch.minY = lo; ch.maxY = hi;
    // the steepest rise of the ground in each of eight compass directions (rise over run, ch.rise[k] for direction
    // angle k·45° from +X toward +Z). A triangle turns its back on the sun, and so can cast a shadow, only where the
    // ground rises toward the sun more steeply than the sun stands (see shadowCasts)
    const R = ch.rise || (ch.rise = new Float32Array(8));
    R.fill(-1e9);
    const inv = 1 / WORLD.CELL;
    for (let z = 0; z < CHUNK_CELLS; z++) for (let x = 0; x < CHUNK_CELLS; x++) {
      const o = (z * N + x) * 3 + 1, h00 = p[o], h10 = p[o + 3], h01 = p[o + N * 3], h11 = p[o + N * 3 + 3];
      // the two triangles of a quad take their gradients from one x-edge and one z-edge each: try all four pairings
      const gxa = (h10 - h00) * inv, gxb = (h11 - h01) * inv, gza = (h01 - h00) * inv, gzb = (h11 - h10) * inv;
      for (let k = 0; k < 8; k++) {
        const ux = DIR8[k * 2], uz = DIR8[k * 2 + 1];
        const a = Math.max(gxa * ux, gxb * ux) + Math.max(gza * uz, gzb * uz);
        if (a > R[k]) R[k] = a;
      }
    }
    ch.steep = Math.max(R[0], R[1], R[2], R[3], R[4], R[5], R[6], R[7]);
    const half = CHUNK_CELLS * WORLD.CELL * 0.5;
    const cxw = ch.ix0 * WORLD.CELL - WORLD.HALF + half, czw = ch.iz0 * WORLD.CELL - WORLD.HALF + half;
    const bottom = lo - SKIRT_DROP;
    ch.geo.boundingBox.min.set(cxw - half, bottom, czw - half);
    ch.geo.boundingBox.max.set(cxw + half, hi, czw + half);
    const hy = (hi - bottom) * 0.5;
    ch.geo.boundingSphere.center.set(cxw, bottom + hy, czw);
    ch.geo.boundingSphere.radius = Math.sqrt(half * half * 2 + hy * hy) + 1;
  }

  return {
    group, chunks, lodCount: STRIDES.length,
    /** Rebuild every chunk from a (new) world. */
    setWorld(w) {
      world = w;
      for (const ch of chunks) {
        writeHeights(ch, 0, 0, CHUNK_CELLS, CHUNK_CELLS);
        ch.attr.clearUpdateRanges(); // whole buffer goes up
        ch.attr.needsUpdate = true;
      }
    },
    /** Heights changed inside this vertex rectangle (inclusive grid indices): rewrite only the touched vertices. Returns chunks touched. */
    updateHeights(ix0, iz0, ix1, iz1) {
      if (!world) return 0;
      let n = 0;
      // a vertex on a chunk border belongs to both neighbours, hence the inclusive overlap test
      const c0x = Math.max(0, Math.floor((ix0 - 1) / CHUNK_CELLS)), c1x = Math.min(perSide - 1, Math.floor(ix1 / CHUNK_CELLS));
      const c0z = Math.max(0, Math.floor((iz0 - 1) / CHUNK_CELLS)), c1z = Math.min(perSide - 1, Math.floor(iz1 / CHUNK_CELLS));
      for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
        const ch = chunks[cz * perSide + cx];
        const lx0 = Math.max(0, ix0 - ch.ix0), lx1 = Math.min(CHUNK_CELLS, ix1 - ch.ix0);
        const lz0 = Math.max(0, iz0 - ch.iz0), lz1 = Math.min(CHUNK_CELLS, iz1 - ch.iz0);
        if (lx0 > lx1 || lz0 > lz1) continue;
        writeHeights(ch, lx0, lz0, lx1, lz1);
        n++;
      }
      return n;
    },
    /**
     * Pick a level of detail per chunk from its distance to the camera. `detail` scales the switch distances
     * (1 = full detail out to ~650 m). Allocation-free. `sea` (the sea level) marks steep coasts as rugged too: the
     * shading and the water read the full-resolution field, so a coarse mesh of a cliff that rises out of the sea
     * would draw land where the water should be (and sea-bed colours above the water).
     */
    selectLod(camPos, detail, sea = 0) {
      const d0 = 650 * detail, half = CHUNK_CELLS * WORLD.CELL * 0.5;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i], c = ch.geo.boundingSphere.center;
        // distance to the chunk's box in XZ, plus height above its top
        const dx = Math.max(0, Math.abs(camPos.x - c.x) - half), dz = Math.max(0, Math.abs(camPos.z - c.z) - half);
        const dy = Math.max(0, camPos.y - ch.maxY, ch.minY - camPos.y);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        let lod = d < d0 ? 0 : d < d0 * 2.1 ? 1 : d < d0 * 4.4 ? 2 : 3;
        // rugged chunks keep one more level: their silhouette is what the eye reads
        if (lod > 0 && (ch.maxY - ch.minY > 150 || (ch.steep > 1.1 && ch.minY < sea && ch.maxY > sea))) lod--;
        if (lod !== ch.lod) { ch.lod = lod; ch.geo.setDrawRange(lods[lod].start, lods[lod].count); }
      }
    },
    setCastShadow(on) { for (const ch of chunks) ch.mesh.castShadow = on; },
    dispose() {
      for (const ch of chunks) { group.remove(ch.mesh); ch.geo.dispose(); }
      chunks.length = 0; world = null;
    },
  };
}
