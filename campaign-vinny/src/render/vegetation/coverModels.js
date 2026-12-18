// Ground-cover models: grass tussocks, wildflower sprigs and reed clumps. Same vertex layout as the trees (geo.js),
// so they run through the same wind / season / LOD-band shader. All are ~1 unit tall and scaled per instance.
import { GeoBuilder, addCard, prng } from './geo.js';

const tileUV = (rnd) => { const i = Math.floor(rnd() * 2), j = Math.floor(rnd() * 2); return [i * 0.5 + 0.004, j * 0.5 + 0.004, i * 0.5 + 0.496, j * 0.5 + 0.496]; };

/** `cards` upright crossed cards (1 wide × 1 tall, foot at y = 0) with sky-facing normals so turf shades like the ground it grows on. */
function crossedCards(seed, cards, spread, lean, bend) {
  const gb = new GeoBuilder(), rnd = prng(seed);
  const a0 = rnd() * Math.PI;
  for (let k = 0; k < cards; k++) {
    const a = a0 + (k / cards) * Math.PI + (rnd() - 0.5) * 0.4, c = Math.cos(a), s = Math.sin(a);
    const ox = (rnd() - 0.5) * spread, oz = (rnd() - 0.5) * spread, lx = (rnd() - 0.5) * lean, lz = (rnd() - 0.5) * lean;
    const ul = Math.hypot(lx, 1, lz);
    addCard(gb, ox + lx * 0.5, 0.5, oz + lz * 0.5, [c, 0, s], [lx / ul, 1 / ul, lz / ul], 1, 1, tileUV(rnd), [ox * 0.3, -2.5, oz * 0.3], [1, 1, 1],
      (y) => [y * y * bend, y > 0.5 ? 0.9 : 0], rnd(), 0.6);
  }
  return gb.build();
}

export function buildGrassTuft() { return crossedCards(4101, 3, 0.25, 0.3, 0.55); }
export function buildReedClump() { return crossedCards(4202, 3, 0.35, 0.16, 0.35); }

/**
 * A sprig of wildflowers: thin green stems (solid wood flag → vertex colour) topped by small cupped blooms
 * (solid canopy flag → recoloured per instance between the material's two hues). ~0.4 units tall.
 */
export function buildFlowerSprig(seed) {
  const gb = new GeoBuilder(), rnd = prng(seed);
  const stem = [0.035, 0.11, 0.02];
  for (let f = 0; f < 3; f++) {
    const bx = (rnd() - 0.5) * 0.22, bz = (rnd() - 0.5) * 0.22, h = 0.22 + rnd() * 0.2, tx = bx + (rnd() - 0.5) * 0.14, tz = bz + (rnd() - 0.5) * 0.14;
    const a = rnd() * Math.PI, wx = Math.cos(a) * 0.007, wz = Math.sin(a) * 0.007, ph = rnd();
    const s0 = [0, 0], s1 = [h * h * 0.5, 0.5];
    // stem: one thin upright quad
    const v0 = gb.v(bx - wx, 0, bz - wz, 0, 1, 0, 0.25, 0.25, stem[0], stem[1], stem[2], s0[0], s0[1], ph, 0.25);
    const v1 = gb.v(bx + wx, 0, bz + wz, 0, 1, 0, 0.25, 0.25, stem[0], stem[1], stem[2], s0[0], s0[1], ph, 0.25);
    const v2 = gb.v(tx + wx, h, tz + wz, 0, 1, 0, 0.25, 0.25, stem[0], stem[1], stem[2], s1[0], s1[1], ph, 0.25);
    const v3 = gb.v(tx - wx, h, tz - wz, 0, 1, 0, 0.25, 0.25, stem[0], stem[1], stem[2], s1[0], s1[1], ph, 0.25);
    gb.quad(v0, v1, v2, v3);
    // bloom: a shallow cup of 6 petals around a darker eye, tilted a little
    const r = 0.035 + rnd() * 0.02, tiltX = (rnd() - 0.5) * 0.6, tiltZ = (rnd() - 0.5) * 0.6;
    const eye = gb.v(tx, h, tz, 0, 1, 0, 0.25, 0.25, 0.45, 0.45, 0.45, s1[0], s1[1], ph, 0.5);
    const rim = [];
    for (let k = 0; k < 6; k++) {
      const pa = (k / 6) * Math.PI * 2, px = Math.cos(pa) * r, pz = Math.sin(pa) * r, b = 0.85 + rnd() * 0.3;
      rim.push(gb.v(tx + px, h + 0.012 + px * tiltX + pz * tiltZ, tz + pz, px * 4, 1, pz * 4, 0.25, 0.25, b, b, b, s1[0], s1[1], ph, 0.5));
    }
    for (let k = 0; k < 6; k++) gb.tri(eye, rim[(k + 1) % 6], rim[k]);
  }
  return gb.build();
}
