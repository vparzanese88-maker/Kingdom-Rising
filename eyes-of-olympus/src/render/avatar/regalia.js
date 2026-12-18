// What the gods wear that is not cloth: eyes (with blinking lids), crowns, wreaths and helms, armour shells drawn
// off the sculpted body, sandals and jewellery. Head pieces are authored in the HEAD frame (origin HEAD_C, model axes).
import * as THREE from 'three';
import { shapes as K, xf, along } from './kit.js';
import { Sculpt, polygonise, skinFromSculpt, axis, noise3, pruneMesh } from './sdf.js';
import { HEAD_C, ARM_DIR_L, G } from './anatomy.js';
import { partFromSurface, partFromGeometry, mirrorPart } from './parts.js';
import { mirrorBoneMap } from './skin.js';
import { rose } from './props.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const headM = (l) => (l ? new THREE.Matrix4().multiplyMatrices(xf(HEAD_C), l) : xf(HEAD_C));

/** Eyeballs (white, glowing iris, pupil) on the eye bones and upper lids on the lid bones. */
export function buildEyes(bin, rig, pal) {
  const R = 0.0128;
  for (const s of ['L', 'R']) {
    const c = rig.bind[rig.i('eye' + s)];
    const m = xf([c.x, c.y, c.z]);
    const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
    const eye = rig.i('eye' + s), lid = rig.i('lid' + s);
    const piece = (geo, o, local) => bin.add('hard', true, partFromGeometry(geo, { matrix: local ? at(local) : m, bone: eye, ...o }));
    piece(K.ball(R, 18, 12), { color: 0xbfb9ae, metal: 0, rough: 0.22 });
    // iris: a cap on the front of the globe, shading from a dark rim to a bright heart; it carries the aura's glow
    const iris = new THREE.SphereGeometry(R * 1.012, 20, 5, 0, TAU, 0, 0.62);
    iris.rotateX(Math.PI / 2);
    const cols = [], pos = iris.attributes.position, aura = new THREE.Color(pal.aura), rim = aura.clone().multiplyScalar(0.12);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.hypot(pos.getX(i), pos.getY(i)) / (R * 0.58));
      const cc = aura.clone().multiplyScalar(0.75).lerp(rim, Math.pow(t, 2.4));
      cols.push(cc.r, cc.g, cc.b);
    }
    iris.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    piece(iris, { metal: 0, rough: 0.15, glow: 0.38 });
    const pupil = new THREE.SphereGeometry(R * 1.02, 12, 3, 0, TAU, 0, 0.23);
    pupil.rotateX(Math.PI / 2);
    piece(pupil, { color: new THREE.Color(pal.aura).multiplyScalar(0.1).getHex(), metal: 0, rough: 0.1 });
    // upper lid: a shell between globe and skin; it waits under the brow and swings down to blink (rotation about X)
    // (SphereGeometry: phi 0..π is the +Z half, theta is measured from +Y — the patch spans elevations 21°..81°)
    const lidGeo = new THREE.SphereGeometry(R * 1.1, 14, 7, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.5 - 1.42, 1.13);
    bin.add('skin', true, partFromGeometry(lidGeo, { matrix: m, bone: lid, color: 0xb9b2ac }));
  }
}

/** A wreath of leaves (laurel, olive) circling the head: two sprays running from the nape to meet above the brow. */
export function wreath(add, finish, o = {}) {
  const n = o.n ?? 15, rx = o.rx ?? 0.09, rz = o.rz ?? 0.107, len = o.len ?? 0.042;
  const ring = headM(xf([0, 0.053, -0.014], [o.tilt ?? -0.24, 0, 0]));
  const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const s of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI - (i + 0.5) * ((Math.PI - 0.1) / n);
      const p = [Math.sin(a) * rx * s, 0, Math.cos(a) * rz];
      const out = nrm([Math.sin(a) * s, 0, Math.cos(a)]), run = nrm([-Math.cos(a) * rx * s, 0, Math.sin(a) * rz]);
      for (let k = 0; k < 3; k++) {
        // each node bears a leaf lying along the spray, one lifted above it and one below
        const rise = k === 0 ? 0.16 : k === 1 ? 0.62 : -0.18, flare = k === 0 ? 0.35 : 0.2;
        const y = nrm([run[0] + out[0] * flare, rise, run[2] + out[2] * flare]);
        const x = nrm(cross(y, out)), z = cross(x, y);
        const l = len * (0.85 + 0.3 * (((i * 7 + k * 3) % 5) / 5)) * (k === 0 ? 1 : 0.82);
        add(K.leaf(l, l * 0.4, 0.24), finish, new THREE.Matrix4().multiplyMatrices(ring, new THREE.Matrix4().set(
          x[0], y[0], z[0], p[0] + out[0] * 0.003, x[1], y[1], z[1], 0.004 * (k === 1 ? 1 : k === 2 ? -1 : 0), x[2], y[2], z[2], p[2] + out[2] * 0.003, 0, 0, 0, 1)));
      }
    }
  }
  add(K.torus(1, 0.03, 36, 6), o.band || finish, new THREE.Matrix4().multiplyMatrices(ring, xf([0, 0, 0], [0, 0, 0], [rx, 0.1, rz])));
}

/** Hera's stephane: a flaring golden diadem set with peacock eyes. */
export function diadem(add, f) {
  const m = headM(xf([0, 0.05, -0.012], [-0.2, 0, 0], [1, 1, 1.16]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  // a crown that rises toward the front: lathe then shear the height by z
  const g = K.lathe([[0.088, -0.008], [0.091, 0.006], [0.097, 0.03], [0.108, 0.058], [0.111, 0.06], [0.101, 0.03], [0.094, 0.004]], 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0) p.setY(i, y * (0.2 + 0.5 * sm(-0.09, 0.09, p.getZ(i)))); }
  g.computeVertexNormals();
  add(g, f.gold, m);
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.36, r = 0.103, h = 0.03 * (0.2 + 0.5 * sm(-0.09, 0.09, Math.cos(a) * r));
    const pos = [Math.sin(a) * r, h, Math.cos(a) * r];
    add(K.ball(1, 8, 6), f.metal(0x1d8a8f, 0.2), at(xf(pos, [0, a, 0], [0.011, 0.014, 0.005])));
    add(K.ball(1, 8, 6), { ...f.metal(0x23327a, 0.2), glow: 0.3 }, at(xf([pos[0] * 1.03, pos[1], pos[2] * 1.03], [0, a, 0], [0.0055, 0.0075, 0.004])));
    add(K.cone(0.004, 0.022, 5), f.gold, at(xf([Math.sin(a) * 0.111, h * 2 + 0.002, Math.cos(a) * 0.111])));
  }
}

/** Artemis' crescent: the young moon riding a silver fillet. */
export function crescent(add, f, pal) {
  const m = headM(xf([0, 0.047, -0.012], [-0.22, 0, 0]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  add(K.torus(1, 0.03, 36, 6), f.silver, at(xf([0, 0, 0], [0, 0, 0], [0.089, 0.1, 0.105])));
  const out = [];
  for (let i = 0; i <= 14; i++) { const a = Math.PI * (1.12 - 1.24 * (i / 14)) + Math.PI; out.push([Math.cos(a) * 0.04, Math.sin(a) * 0.04]); }
  for (let i = 14; i >= 0; i--) { const a = Math.PI * (1.12 - 1.24 * (i / 14)) + Math.PI; out.push([Math.cos(a) * 0.031, Math.sin(a) * 0.031 - 0.011]); }
  add(K.plate(out, 0.006, 0.002), { ...f.metal(0xeef4f8, 0.15), glow: 0.75, color: new THREE.Color(pal.aura).lerp(new THREE.Color(0xffffff), 0.6).getHex() }, at(xf([0, 0.058, 0.106], [0.12, 0, 0])));
}

/** Demeter's crown of wheat ears. */
export function wheatCrown(add, f) {
  const m = headM(xf([0, 0.052, -0.012], [-0.24, 0, 0]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  const ear = { ...f.paint(0xe3bf52, 0.55), glow: 0.08 };
  add(K.torus(1, 0.04, 36, 6), f.paint(0xb8973f, 0.7), at(xf([0, 0, 0], [0, 0, 0], [0.09, 0.1, 0.106])));
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + 0.14, x = Math.sin(a) * 0.092, z = Math.cos(a) * 0.108;
    const lean = 0.5 + 0.25 * ((i * 5) % 3);
    add(K.ball(1, 6, 5), ear, at(xf([x, 0.03, z], [Math.cos(a) * lean, 0, -Math.sin(a) * lean], [0.0085, 0.034, 0.0085])));
    add(K.cone(0.0022, 0.045, 3), ear, at(xf([x + Math.sin(a) * 0.014, 0.058, z + Math.cos(a) * 0.014], [Math.cos(a) * lean, 0, -Math.sin(a) * lean])));
    if (i % 2 === 0) add(K.leaf(0.05, 0.012, 0.2), f.paint(0xc9a94a, 0.7), at(xf([x, 0.004, z], [Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2])));
  }
}

/** Aphrodite's circlet of roses and myrtle. */
export function roseCrown(add, f) {
  const m = headM(xf([0, 0.053, -0.014], [-0.24, 0, 0]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  const sub = (geo, fin, l) => add(geo, fin, l ? at(l) : m);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TAU, x = Math.sin(a) * 0.094, z = Math.cos(a) * 0.111;
    const front = Math.cos(a) > 0.2;
    rose((g, fin, l) => sub(g, fin, new THREE.Matrix4().multiplyMatrices(xf([x, 0.006, z], [Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9]), l || new THREE.Matrix4())), f, [0, 0, 0], front ? 0.015 : 0.011, i % 3 === 0 ? 0xe8a3ae : 0xc43a52);
    for (const k of [-1, 1]) sub(K.leaf(0.03, 0.013, 0.2), f.paint(0x4f7a46, 0.6), xf([x, 0, z], [1.1, a + k * 1.4, 0]));
  }
}

/** Hades' crown: tall black tines over a band set with cold violet stones. */
export function darkCrown(add, f, pal) {
  const m = headM(xf([0, 0.052, -0.012], [-0.2, 0, 0]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  add(K.lathe([[0.089, -0.012], [0.094, -0.008], [0.094, 0.014], [0.09, 0.018]], 36), f.dark, at(xf([0, 0, 0], [0, 0, 0], [1, 1, 1.17])));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * TAU, x = Math.sin(a) * 0.092, z = Math.cos(a) * 0.108;
    const h = 0.07 + 0.045 * Math.max(0, Math.cos(a)) + (i % 2 ? 0.0 : 0.02);
    add(K.cone(0.0085, h, 4), f.dark, at(xf([x, 0.014, z], [Math.cos(a) * 0.14, a, -Math.sin(a) * 0.14], [1, 1, 0.55])));
    add(K.ball(1, 6, 5), f.glow(pal.aura, 1.3), at(xf([Math.sin(a) * 0.0955, 0.003, Math.cos(a) * 0.112], [0, a, 0], [0.006, 0.008, 0.004])));
  }
}

/** Poseidon's circlet: gold breakers and pearls. */
export function seaCrown(add, f, pal) {
  const m = headM(xf([0, 0.048, -0.012], [-0.22, 0, 0]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  add(K.torus(1, 0.045, 36, 6), f.gold, at(xf([0, 0, 0], [0, 0, 0], [0.093, 0.1, 0.11])));
  for (let i = 0; i < 9; i++) {
    const a = (i - 4) * 0.42, x = Math.sin(a) * 0.094, z = Math.cos(a) * 0.111, h = 0.05 - Math.abs(i - 4) * 0.006;
    // a curling wave-crest
    const nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
    add(K.tube([[x, 0, z], [x + nx * 0.004, h * 0.6, z + nz * 0.004], [x + tx * 0.008, h, z + tz * 0.008], [x + tx * 0.02, h * 0.92, z + tz * 0.02], [x + tx * 0.022, h * 0.74, z + tz * 0.022]], (t) => 0.006 * (1 - 0.7 * t) + 0.0012, 12, 5), f.gold, m);
    add(K.ball(0.0052, 6, 5), f.paint(0xf2f6f4, 0.15), at(xf([x * 1.03, 0.002, z * 1.03])));
  }
  add(K.ball(0.008, 8, 6), f.glow(pal.aura, 0.9), at(xf([0, 0.012, 0.114])));
}

/** Hermes' petasos: the traveller's broad hat, winged. */
export function petasos(add, f, pal) {
  const m = headM(xf([0, 0.07, -0.012], [-0.12, 0, 0], [1, 1, 1.12]));
  const at = (l) => new THREE.Matrix4().multiplyMatrices(m, l);
  const felt = f.paint(new THREE.Color(pal.robe).multiplyScalar(0.75).getHex(), 0.85);
  add(K.lathe([[0.0, 0.085], [0.04, 0.08], [0.072, 0.058], [0.088, 0.024], [0.093, 0.004], [0.13, -0.006], [0.172, -0.012], [0.178, -0.008], [0.172, -0.004], [0.094, 0.012]], 36), felt, m);
  add(K.torus(0.092, 0.005, 36, 5), f.trim, at(xf([0, 0.008, 0])));
  add(K.ball(0.009, 8, 6), f.trim, at(xf([0, 0.088, 0])));
  for (const s of [1, -1]) {
    const base = at(xf([0.09 * s, 0.022, -0.012], [0.25, s > 0 ? 0.5 : Math.PI - 0.5, 0.75]));
    for (let i = 0; i < 7; i++) {
      const t = i / 6, l = 0.15 * (1 - 0.4 * t);
      add(K.leaf(l, 0.036, 0.18), i < 2 ? f.gold : f.ivory, new THREE.Matrix4().multiplyMatrices(base, xf([0, 0, 0.003 * i * s], [0, 0, -0.5 + 1.05 * t - Math.PI / 2])));
    }
  }
}

/** Hephaestus' pilos: the smith's conical felt cap. */
export function pilos(add, f) {
  const m = headM(xf([0, 0.064, -0.016], [-0.16, 0, 0], [1, 1, 1.15]));
  add(K.lathe([[0.0, 0.118], [0.028, 0.108], [0.058, 0.078], [0.08, 0.036], [0.09, 0.0], [0.093, -0.012], [0.089, -0.014]], 32), f.paint(0x6b4a33, 0.9), m);
  add(K.torus(0.092, 0.006, 32, 5), f.leather, new THREE.Matrix4().multiplyMatrices(m, xf([0, -0.006, 0])));
}

/** A winged ankle (Hermes' talaria) — MODEL space, left side at +X, follows the foot. */
export function ankleWings(addL, addR, f) {
  for (const [add, s] of [[addL, 1], [addR, -1]]) {
    const base = xf([0.132 * s, 0.1, -0.03], [0.1, s > 0 ? 0.3 : Math.PI - 0.3, 0.9]);
    for (let i = 0; i < 6; i++) {
      const t = i / 5, l = 0.13 * (1 - 0.42 * t);
      add(K.leaf(l, 0.032, 0.18), i < 2 ? f.gold : f.ivory, new THREE.Matrix4().multiplyMatrices(base, xf([0, 0, 0.003 * i * s], [0, 0, -0.55 + 1.1 * t - Math.PI / 2])));
    }
  }
}

/** Sandals — sole, heel cup and straps. MODEL space; add(side) gives the adder for that foot. */
export function sandals(addL, addR, finish, strap) {
  for (const [add, s] of [[addL, 1], [addR, -1]]) {
    const outline = [[-0.04, -0.09], [0.035, -0.092], [0.052, -0.02], [0.058, 0.09], [0.04, 0.205], [-0.01, 0.222], [-0.045, 0.19], [-0.052, 0.06]];
    add(K.plate(outline.map((p) => [p[0] * s, p[1]]), 0.012, 0.003), finish, xf([0.103 * s, 0.001, 0.0], [Math.PI / 2, 0, 0]));
    add(K.torus(0.041, 0.005, 14, 5), strap, xf([0.1 * s, 0.1, -0.014], [0.12, 0, 0]));
    add(K.torus(0.037, 0.005, 14, 5), strap, xf([0.1 * s, 0.16, -0.012], [0.1, 0, 0]));
    add(K.tube([[0.062 * s, 0.012, 0.12], [0.078 * s, 0.056, 0.095], [0.103 * s, 0.076, 0.07], [0.128 * s, 0.056, 0.095], [0.15 * s, 0.012, 0.12]], 0.0045, 12, 5), strap);
    add(K.tube([[0.064 * s, 0.012, 0.03], [0.08 * s, 0.07, 0.03], [0.1 * s, 0.092, 0.03], [0.122 * s, 0.07, 0.03], [0.138 * s, 0.012, 0.03]], 0.0045, 12, 5), strap);
    add(K.rod(0.004, 0.004, 5), strap, along([0.1 * s, 0.088, 0.036], [0.103 * s, 0.07, 0.078]));
  }
}

/** A band (torus) around the left arm at distance d from the shoulder (upper arm) or the elbow (forearm); mirrored. */
export function armRing(addL, addR, rig, bone, d, radius, thick, finish) {
  const j = rig.bind[rig.i(bone + 'L')];
  const c = [j.x + ARM_DIR_L[0] * d, j.y + ARM_DIR_L[1] * d, j.z + ARM_DIR_L[2] * d];
  const rot = [0, 0, -Math.asin(ARM_DIR_L[0])];
  addL(K.torus(radius, thick, 18, 6), finish, xf(c, rot, [1, 1.6, 1]));
  addR(K.torus(radius, thick, 18, 6), finish, xf([-c[0], c[1], c[2]], [0, 0, -rot[2]], [1, 1.6, 1]));
}

/** Necklace resting on the collar-bones (MODEL space, chest bone). */
export function necklace(add, finish, gem) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * TAU, front = 0.5 + 0.5 * Math.cos(a);
    pts.push([Math.sin(a) * 0.082, 1.492 - 0.05 * front * front, -0.012 + Math.cos(a) * 0.07 + 0.022 * front]);
  }
  add(K.tube(pts.slice(0, -1), 0.0042, 48, 5, true), finish);
  if (gem) for (let i = -2; i <= 2; i++) { const a = i * 0.2, fr = 0.5 + 0.5 * Math.cos(a); add(K.ball(1, 6, 5), gem, xf([Math.sin(a) * 0.082, 1.492 - 0.05 * fr * fr - 0.012, -0.012 + Math.cos(a) * 0.07 + 0.022 * fr + 0.004], [0, 0, 0], [0.006, 0.01 - Math.abs(i) * 0.0015, 0.005])); }
}

/** A round brooch (fibula) lying on the surface at p with outward normal n. */
export function brooch(add, finish, p, n, r = 0.022, gem = null) {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], n[1], n[2]).normalize());
  const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), q, new THREE.Vector3(1, 1, 1));
  add(K.lathe([[0.0, 0.01], [r * 0.55, 0.009], [r * 0.9, 0.004], [r, 0.0], [r, -0.004]], 16), finish, m);
  if (gem) add(K.ball(1, 8, 6), gem, new THREE.Matrix4().multiplyMatrices(m, xf([0, 0.009, 0], [0, 0, 0], [r * 0.42, r * 0.3, r * 0.42])));
}

// ───────────────────────── armour drawn off the body ─────────────────────────

/** Polygonise a shell field and skin it from the figure sculpt. */
function shell(S, field, bounds, cell, style) {
  const m = polygonise(field, axis(bounds.min[0], bounds.max[0], cell), axis(bounds.min[1], bounds.max[1], cell), axis(bounds.min[2], bounds.max[2], cell));
  if (m.vertexCount === 0) return null;
  return partFromSurface(m, skinFromSculpt(S, m.positions), style);
}

function shade(part, field, strength = 1) {
  for (let v = 0; v < part.n; v++) {
    const x = part.pos[v * 3], y = part.pos[v * 3 + 1], z = part.pos[v * 3 + 2];
    const nx = part.nor[v * 3], ny = part.nor[v * 3 + 1], nz = part.nor[v * 3 + 2];
    let occ = 0;
    for (const h of [0.008, 0.02, 0.045]) occ += Math.max(0, h - field(x + nx * h, y + ny * h, z + nz * h)) / h;
    const ao = Math.max(0.35, 1 - occ * 0.3 * strength);
    part.col[v * 3] *= ao; part.col[v * 3 + 1] *= ao; part.col[v * 3 + 2] *= ao;
  }
  return part;
}

/**
 * The helm sculpt (Attic for Athena: open face; Corinthian-like for Ares: nasal and cheek-pieces).
 * Returns a frozen Sculpt (bone 'head') — also used as an occluder when baking the face's shading. The bronze is only a
 * centimetre thick, thinner than the cells it is meshed with, so it is not meshed from this hollow shell (a surface net
 * breaks a sheet that thin into lumps and holes): S.solid is the same helm without the hollow, and S.hollow the space
 * the head fills; buildHelm meshes the solid and drops whatever lies inside the hollow.
 */
export function sculptHelm(kind, names) {
  const c = HEAD_C;
  const P = (x, y, z) => [c[0] + x, c[1] + y, c[2] + z];
  const hd = (e) => ({ bone: 'head', side: 0, ...e });
  const make = (hollow) => {
    const S = new Sculpt(names);
    S.ell(P(0, 0.036, -0.014), [0.0885, 0.0935, 0.108], hd({ k: 0.012 }));
    S.ell(P(0, -0.035, -0.07), [0.078, 0.05, 0.05], hd({ k: 0.02 }));                          // neck guard
    S.cone(P(0, 0.112, 0.04), P(0, 0.06, -0.125), 0.011, 0.012, hd({ k: 0.022 }));              // crest ridge, faired into the bowl
    S.sym('cone', P(0.012, 0.064, 0.088), P(0.078, 0.04, 0.03), 0.0075, 0.007, hd({ k: 0.016 })); // brow band, faired in
    if (kind === 'ares') {
      S.sym('ell', P(0.06, -0.05, 0.028), [0.014, 0.05, 0.04], hd({ k: 0.012, rot: [0, 0.5, 0] }));
      S.sym('ell', P(0.04, -0.075, 0.07), [0.014, 0.03, 0.02], hd({ k: 0.01, rot: [0, 0.9, 0] }));
    } else {
      S.sym('ell', P(0.074, -0.02, -0.004), [0.012, 0.036, 0.03], hd({ k: 0.012 }));           // ear flaps
    }
    // open the face
    if (kind === 'ares') {
      S.ell(P(0, -0.1, 0.09), [0.05, 0.11, 0.08], { sub: true, k: 0.008 });
      S.sym('ell', P(0.032, 0.006, 0.1), [0.024, 0.017, 0.05], { sub: true, k: 0.006, side: 0 });
      S.cone(P(0, 0.034, 0.098), P(0, -0.028, 0.115), 0.0075, 0.006, hd({ k: 0.004 }));        // nasal
    } else {
      S.ell(P(0, -0.062, 0.1), [0.074, 0.115, 0.085], { sub: true, k: 0.008 });
    }
    S.ell(P(0, -0.15, -0.0), [0.11, 0.075, 0.14], { sub: true, k: 0.01 });                      // open below
    // hollow it so the head fits inside
    if (hollow) {
      S.ell(P(0, 0.03, -0.012), [0.0795, 0.0845, 0.099], { sub: true, k: 0.004 });
      S.ell(P(0, -0.06, 0.0), [0.068, 0.09, 0.085], { sub: true, k: 0.004 });
    }
    return S.freeze();
  };
  const S = make(true);
  S.solid = make(false);
  const H = new Sculpt(names);
  H.ell(P(0, 0.03, -0.012), [0.0795, 0.0845, 0.099], { bone: 'head', k: 0.004 });
  H.ell(P(0, -0.06, 0.0), [0.068, 0.09, 0.085], { bone: 'head', k: 0.004 });
  S.hollow = H.freeze();
  return S;
}

/** Mesh a helm sculpt and add its crest. plume: THREE.Color for the horsehair. */
export function buildHelm(bin, S, rig, finish, plumeColor, detail, kind) {
  const solid = S.solid || S, hollow = S.hollow || null;
  const bb = solid.bounds(0xffff, 0.01);
  const field = (x, y, z) => S.eval(x, y, z);
  const cell = 0.0085 * detail;
  const m = polygonise((x, y, z) => solid.eval(x, y, z), axis(bb.min[0], bb.max[0], cell), axis(bb.min[1], bb.max[1], cell), axis(bb.min[2], bb.max[2], cell));
  // keep the outer shell and the rims of the openings; drop the cut faces that would lie across the head
  pruneMesh(m, 30, hollow ? (x, y, z) => hollow.eval(x, y, z) > -0.0015 : null);
  const part = partFromSurface(m, skinFromSculpt(solid, m.positions), { color: finish.color, metal: finish.metal, rough: finish.rough });
  shade(part, field, 0.8);
  bin.add('hard', true, part);
  // horsehair crest: a tall fan from brow to nape, set on the ridge
  const head = rig.i('head');
  const pts = [], n = 22;
  const tall = kind === 'ares' ? 0.085 : 0.075;
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = -0.62 + t * 2.75;                       // angle from "forward-up" over the crown to the nape
    const ry = 0.1, rz = 0.115;
    const by = 0.036 + Math.cos(a) * ry, bz = -0.014 + Math.sin(a) * -rz;
    const h = tall * (0.55 + 0.6 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.72)) + (t > 0.8 ? (t - 0.8) * 0.25 : 0);
    pts.push([by, bz, Math.cos(a), -Math.sin(a), h]);
  }
  const g = new THREE.BufferGeometry();
  const v = [], idx = [], col = [];
  const W = 5;
  for (let i = 0; i <= n; i++) {
    const [by, bz, ny, nz, h] = pts[i];
    for (let k = 0; k <= W; k++) {
      const u = k / W;
      for (const s of [1, -1]) {
        const wdt = 0.011 * (1 - 0.75 * u * u);
        v.push(HEAD_C[0] + s * wdt, HEAD_C[1] + by + ny * h * u, HEAD_C[2] + bz + nz * h * u);
        const shadeK = 0.72 + 0.28 * u + 0.12 * noise3(i * 1.7, k * 2.1, s);
        col.push(plumeColor.r * shadeK, plumeColor.g * shadeK, plumeColor.b * shadeK);
      }
    }
  }
  const at = (i, k, side) => (i * (W + 1) + k) * 2 + side;
  for (let i = 0; i < n; i++) for (let k = 0; k < W; k++) for (const side of [0, 1]) {
    const a = at(i, k, side), b = at(i + 1, k, side), c2 = at(i + 1, k + 1, side), d = at(i, k + 1, side);
    if (side === 0) idx.push(a, b, c2, a, c2, d); else idx.push(a, c2, b, a, d, c2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const plume = partFromGeometry(g, { bone: head, rough: 0.8 });
  for (let i = 0; i < plume.n; i++) plume.aux[i * 4] = 0.35 * Math.min(1, Math.max(0, (Math.hypot(plume.pos[i * 3 + 1] - HEAD_C[1] - 0.036, plume.pos[i * 3 + 2] - HEAD_C[2] + 0.014) - 0.1) / tall));
  bin.add('cloth', true, plume);
}

/**
 * Armour shells offset from the body sculpt.
 * kind: 'cuirass' (muscled breastplate, waist to collar) | 'aegis' (scaled cape over shoulders and breast)
 *       | 'bracers' (forearms) | 'greaves' (shins)
 */
export function buildArmour(bin, S, B, names, kind, finish, detail, o = {}) {
  const sw = B.sw;
  const torso = (x, y, z) => S.eval(x, y, z, G.TORSO);
  let part = null;
  if (kind === 'cuirass') {
    const field = (x, y, z) => {
      let d = torso(x, y, z) - 0.011;
      d = Math.max(d, 1.0 - 0.03 * Math.cos(x * 9) - y);                                   // lower edge dips at the belly
      d = Math.max(d, 0.066 - Math.hypot(x, (y - 1.53) * 0.85, z + 0.01));                 // neck opening
      const ax = Math.abs(x);
      d = Math.max(d, 0.062 - Math.hypot((ax - sw - 0.012) * 0.9, y - 1.425, z + 0.005));   // arm openings
      return d;
    };
    part = shell(S, field, { min: [-sw - 0.06, 0.94, -0.19], max: [sw + 0.06, 1.56, 0.2] }, 0.018 * detail, finish);
    if (part) shade(part, field);
  } else if (kind === 'aegis') {
    const field = (x, y, z) => {
      let d = torso(x, y, z) - 0.014;
      const scallop = 0.016 * Math.cos(Math.atan2(x, z) * 9);
      d = Math.max(d, (1.285 + scallop + 0.05 * sm(0.0, 0.12, -z)) - y);                    // hangs lower on the back
      d = Math.max(d, 0.062 - Math.hypot(x, (y - 1.535) * 0.85, z + 0.012));
      return d;
    };
    part = shell(S, field, { min: [-sw - 0.07, 1.22, -0.2], max: [sw + 0.07, 1.56, 0.2] }, 0.0115 * detail, finish);
    if (part) {
      // overlapping scales: rows of rounded plates, alternately lit
      const base = new THREE.Color(finish.color), alt = new THREE.Color(o.alt ?? 0x6f8f6a);
      for (let v = 0; v < part.n; v++) {
        const x = part.pos[v * 3], y = part.pos[v * 3 + 1], z = part.pos[v * 3 + 2];
        const row = y * 46, th = Math.atan2(x, z) * 15 + (Math.floor(row) % 2) * 0.5;
        const fy = row - Math.floor(row), fx = th - Math.floor(th);
        const sc = Math.hypot(fx - 0.5, (fy - 0.62) * 0.9);
        const k = sm(0.5, 0.2, sc);
        part.col[v * 3] = (alt.r + (base.r - alt.r) * k) * (0.55 + 0.45 * k);
        part.col[v * 3 + 1] = (alt.g + (base.g - alt.g) * k) * (0.55 + 0.45 * k);
        part.col[v * 3 + 2] = (alt.b + (base.b - alt.b) * k) * (0.55 + 0.45 * k);
      }
      shade(part, field);
    }
  } else if (kind === 'bracers' || kind === 'greaves') {
    const map = mirrorBoneMap(names);
    let field, bounds;
    if (kind === 'bracers') {
      const sh = [sw, 1.455, -0.005], el = [sh[0] + ARM_DIR_L[0] * 0.3, sh[1] + ARM_DIR_L[1] * 0.3, sh[2]];
      const arm = (x, y, z) => S.eval(x, y, z, G.ARM);
      field = (x, y, z) => {
        const t = (x - el[0]) * ARM_DIR_L[0] + (y - el[1]) * ARM_DIR_L[1];
        return Math.max(arm(x, y, z) - 0.007, 0.075 - t, t - 0.235);
      };
      bounds = { min: [el[0] - 0.02, el[1] - 0.27, -0.09], max: [el[0] + 0.24, el[1] + 0.03, 0.09] };
    } else {
      const leg = (x, y, z) => S.eval(x, y, z, G.LEG);
      field = (x, y, z) => Math.max(leg(x, y, z) - 0.008, 0.12 - y, y - (0.52 + 0.035 * sm(-0.02, 0.05, z)), -x);
      bounds = { min: [0.0, 0.1, -0.12], max: [0.2, 0.58, 0.1] };
    }
    const left = shell(S, field, bounds, 0.015 * detail, finish);
    if (left) { shade(left, field, 0.6); bin.add('hard', false, left); bin.add('hard', false, mirrorPart(left, map)); }
    return;
  }
  if (part) bin.add('hard', false, part);
}
