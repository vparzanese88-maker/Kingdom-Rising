// CPU → GPU data textures describing the terrain, with cheap partial updates.
//
//   field texture ("heightTexture")   grid × grid RGBA float, one texel per heightfield vertex, bilinear:
//        R  height in metres          G  dh/dx (rise over run, +X)        B  dh/dz (+Z)        A  fertility 0..1
//        → world normal = normalize(vec3(-G, 1, -B)).  uv = worldXZ * map.x + map.y   (see `map`)
//   mask texture                      MASK × MASK RGBA8 over the same square, bilinear:
//        R  living tree cover 0..1 (forest floor)     G  burnt / dead tree cover (charred ground)
//        B  water exposure 0..1 (0 = pond, river, sheltered cove · 1 = open sea)       A  unused (255)
import * as THREE from 'three';
import { WORLD } from '../../sim/world.js';

export const MASK_SIZE = 256;

/** Fill RGBA rows [iz0..iz1] × columns [ix0..ix1] of `out` (4 floats per vertex) from the world arrays. Exported for tests. */
export function packField(out, world, ix0, iz0, ix1, iz1) {
  const G = world.grid, H = world.height, F = world.fertility, c = world.cell;
  for (let iz = iz0; iz <= iz1; iz++) {
    const zu = iz > 0 ? iz - 1 : iz, zd = iz < G - 1 ? iz + 1 : iz;
    const kz = 1 / ((zd - zu) * c);
    for (let ix = ix0; ix <= ix1; ix++) {
      const xl = ix > 0 ? ix - 1 : ix, xr = ix < G - 1 ? ix + 1 : ix;
      const i = iz * G + ix, o = i * 4;
      const h = H[i];
      out[o] = h === h ? h : 0; // NaN guard: a broken height must never reach the GPU
      out[o + 1] = (H[iz * G + xr] - H[iz * G + xl]) / ((xr - xl) * c) || 0;
      out[o + 2] = (H[zd * G + ix] - H[zu * G + ix]) * kz || 0;
      const f = F[i];
      out[o + 3] = f > 0 ? (f < 1 ? f : 1) : 0;
    }
  }
}

/**
 * Water exposure for the mask: the share of water within ~±130 m of each texel, reshaped so that ponds, rivers and
 * the first metres off a beach read calm (0) and open sea reads 1. `tmpA/tmpB` are Float32Array(M*M) scratch buffers.
 * Writes bytes into channel 2 of `rgba`. Exported for tests.
 */
export function packExposure(rgba, world, tmpA, tmpB, M = MASK_SIZE) {
  const G = world.grid, H = world.height, sea = world.seaLevel;
  const k = (G - 1) / M;
  for (let y = 0; y < M; y++) {
    const iz = Math.min(G - 1, Math.round((y + 0.5) * k));
    for (let x = 0; x < M; x++) {
      const ix = Math.min(G - 1, Math.round((x + 0.5) * k));
      tmpA[y * M + x] = H[iz * G + ix] < sea ? 1 : 0;
    }
  }
  // two passes of a separable box blur ≈ a tent filter; everything outside the map counts as open water
  const R = 6, norm = 1 / (2 * R + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < M; y++) { // horizontal: tmpA → tmpB
      const o = y * M;
      let s = 0;
      for (let d = -R; d <= R; d++) s += d < 0 || d >= M ? 1 : tmpA[o + d];
      for (let x = 0; x < M; x++) {
        tmpB[o + x] = s * norm;
        const add = x + R + 1, sub = x - R;
        s += (add >= M ? 1 : tmpA[o + add]) - (sub < 0 ? 1 : tmpA[o + sub]);
      }
    }
    for (let x = 0; x < M; x++) { // vertical: tmpB → tmpA
      let s = 0;
      for (let d = -R; d <= R; d++) s += d < 0 || d >= M ? 1 : tmpB[d * M + x];
      for (let y = 0; y < M; y++) {
        tmpA[y * M + x] = s * norm;
        const add = y + R + 1, sub = y - R;
        s += (add >= M ? 1 : tmpB[add * M + x]) - (sub < 0 ? 1 : tmpB[sub * M + x]);
      }
    }
  }
  for (let i = 0; i < M * M; i++) {
    let t = (tmpA[i] - 0.3) / 0.62;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    rgba[i * 4 + 2] = Math.round(t * t * (3 - 2 * t) * 255);
  }
}

/** Tree cover for the mask (channels 0 and 1 of `rgba`). `acc` is a Float32Array(M*M*2) scratch buffer. Exported for tests. */
export function packTrees(rgba, world, acc, M = MASK_SIZE) {
  acc.fill(0);
  const trees = world.trees || [];
  const k = M / world.size, half = world.size / 2;
  for (let t = 0; t < trees.length; t++) {
    const tr = trees[t];
    if (!tr || tr.state === 3) continue; // stumps shade nothing
    const fx = (tr.x + half) * k - 0.5, fz = (tr.z + half) * k - 0.5;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    if (!(x0 >= -1 && z0 >= -1 && x0 < M && z0 < M)) continue; // also rejects NaN
    const tx = fx - x0, tz = fz - z0;
    const s = tr.scale > 0 ? tr.scale : 1;
    const w = 0.55 * s * s, ch = tr.state === 0 ? 0 : 1;
    for (let dz = 0; dz < 2; dz++) {
      const z = z0 + dz; if (z < 0 || z >= M) continue;
      const wz = dz ? tz : 1 - tz;
      for (let dx = 0; dx < 2; dx++) {
        const x = x0 + dx; if (x < 0 || x >= M) continue;
        acc[(z * M + x) * 2 + ch] += w * wz * (dx ? tx : 1 - tx);
      }
    }
  }
  for (let i = 0; i < M * M; i++) {
    rgba[i * 4] = Math.round((1 - Math.exp(-acc[i * 2] * 1.6)) * 255);
    rgba[i * 4 + 1] = Math.round((1 - Math.exp(-acc[i * 2 + 1] * 2.2)) * 255);
  }
}

/**
 * Owns the two data textures for one world. All update methods are allocation-free.
 * @param {THREE.WebGLRenderer} renderer
 */
export function createTerrainData(renderer) {
  const G = WORLD.GRID, M = MASK_SIZE;
  // Full float keeps centimetre precision on the summit; it needs the float-linear extension for bilinear filtering.
  // Half float filters everywhere in WebGL 2 and is precise to < 2 cm near sea level (0.25–0.5 m on the peaks).
  const fullFloat = !!(renderer && renderer.extensions && renderer.extensions.has('OES_texture_float_linear'));
  const cpu = new Float32Array(G * G * 4);
  const gpu = fullFloat ? cpu : new Uint16Array(G * G * 4);
  const texture = new THREE.DataTexture(gpu, G, G, THREE.RGBAFormat, fullFloat ? THREE.FloatType : THREE.HalfFloatType);
  texture.name = 'terrain-field';
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;

  const maskData = new Uint8Array(M * M * 4);
  for (let i = 3; i < maskData.length; i += 4) maskData[i] = 255;
  const mask = new THREE.DataTexture(maskData, M, M, THREE.RGBAFormat, THREE.UnsignedByteType);
  mask.name = 'terrain-mask';
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.wrapS = mask.wrapT = THREE.ClampToEdgeWrapping;
  mask.generateMipmaps = false;
  mask.colorSpace = THREE.NoColorSpace;

  // uv = worldXZ * map.x + map.y puts texel centres exactly on heightfield vertices;  map.z = 1/grid (one texel), map.w = cell size
  const sc = (G - 1) / (G * WORLD.SIZE);
  const map = new THREE.Vector4(sc, WORLD.HALF * sc + 0.5 / G, 1 / G, WORLD.CELL);
  // the mask covers the same square edge to edge:  uv = worldXZ * maskMap.x + maskMap.y
  const maskMap = new THREE.Vector2(1 / WORLD.SIZE, 0.5);

  const tmpA = new Float32Array(M * M), tmpB = new Float32Array(M * M), acc = new Float32Array(M * M * 2);
  const region = new THREE.Box2(), dst = new THREE.Vector2();
  let world = null, uploaded = false, scanRow = 0;

  function toGpu(ix0, iz0, ix1, iz1) {
    if (fullFloat) return;
    for (let iz = iz0; iz <= iz1; iz++) {
      const a = (iz * G + ix0) * 4, b = (iz * G + ix1) * 4 + 4;
      for (let i = a; i < b; i++) gpu[i] = THREE.DataUtils.toHalfFloat(cpu[i]);
    }
  }
  /** Push rows/columns of the field texture to the GPU (sub-image upload once the texture exists there). */
  function upload(ix0, iz0, ix1, iz1) {
    toGpu(ix0, iz0, ix1, iz1);
    const props = renderer && renderer.properties ? renderer.properties.get(texture) : null;
    if (!uploaded || !props || !props.__webglTexture || typeof renderer.copyTextureToTexture !== 'function') {
      texture.needsUpdate = true; // first use (or lost context): three uploads the whole image when it is next bound
      uploaded = true;
      return;
    }
    region.min.set(ix0, iz0); region.max.set(ix1 + 1, iz1 + 1);
    dst.set(ix0, iz0);
    // copyTextureToTexture binds the destination to unit 0 through three's state cache, which skips gl.activeTexture
    // when the texture is already cached there — the sub-image would then land on whatever unit was last active.
    // Selecting unit 0 first makes the upload hit our texture for certain.
    if (renderer.state && renderer.state.activeTexture) renderer.state.activeTexture(renderer.getContext().TEXTURE0);
    renderer.copyTextureToTexture(texture, texture, region, dst);
  }

  return {
    texture, mask, map, maskMap, grid: G, fullFloat,
    /** Bind to a (new) world and rebuild everything. */
    setWorld(w) {
      world = w;
      packField(cpu, w, 0, 0, G - 1, G - 1);
      toGpu(0, 0, G - 1, G - 1);
      texture.needsUpdate = true; uploaded = true; scanRow = 0;
      this.rebuildMask(true, true);
    },
    /** Heights changed inside this vertex rectangle (inclusive grid indices). Slopes change one vertex further out. */
    updateHeights(ix0, iz0, ix1, iz1) {
      if (!world) return;
      ix0 = Math.max(0, ix0 - 1); iz0 = Math.max(0, iz0 - 1); ix1 = Math.min(G - 1, ix1 + 1); iz1 = Math.min(G - 1, iz1 + 1);
      if (ix0 > ix1 || iz0 > iz1) return;
      packField(cpu, world, ix0, iz0, ix1, iz1);
      upload(ix0, iz0, ix1, iz1);
    },
    /**
     * Fertility has no change event, so a rolling scan compares `rows` rows per call with the texture and uploads
     * the rows that differ (the whole map is re-checked about twice a second at 60 fps).
     */
    scanFertility(rows) {
      if (!world) return;
      const F = world.fertility;
      let dirty0 = -1, dirty1 = -1;
      for (let r = 0; r < rows; r++) {
        const iz = scanRow; scanRow = (scanRow + 1) % G;
        let changed = false;
        for (let ix = 0, i = iz * G, o = iz * G * 4 + 3; ix < G; ix++, i++, o += 4) {
          let f = F[i]; f = f > 0 ? (f < 1 ? f : 1) : 0;
          if (Math.abs(cpu[o] - f) > 0.004) { cpu[o] = f; changed = true; }
        }
        if (changed) { if (dirty0 < 0) dirty0 = iz; dirty1 = iz; }
        if (scanRow === 0) break; // wrapped: flush what we have, continue next frame
      }
      if (dirty0 >= 0) upload(0, dirty0, G - 1, dirty1);
    },
    /** Recompute mask channels (cheap: a few hundred microseconds each). */
    rebuildMask(trees, exposure) {
      if (!world) return;
      if (trees) packTrees(maskData, world, acc, M);
      if (exposure) packExposure(maskData, world, tmpA, tmpB, M);
      mask.needsUpdate = true;
    },
    dispose() { texture.dispose(); mask.dispose(); world = null; },
  };
}
