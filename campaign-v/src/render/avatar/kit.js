// A small modelling kit for the god's hard-surface pieces (regalia, attributes, jewellery): thin wrappers over
// three.js primitives plus a few bespoke shapes (leaves, feathers, blades), and the Assembler that drops finished
// pieces into the avatar's part bins, bound rigidly to a bone.
import * as THREE from 'three';
import { partFromGeometry } from './parts.js';
import { mat } from '../util.js';

const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** Matrix from position, Euler rotation (XYZ, radians) and scale (number or [x,y,z]). */
export function xf(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  _q.setFromEuler(_e.set(r[0], r[1], r[2], 'XYZ'));
  if (typeof s === 'number') _s.set(s, s, s); else _s.set(s[0], s[1], s[2]);
  return new THREE.Matrix4().compose(_p.set(p[0], p[1], p[2]), _q, _s);
}

/** Matrix whose Y axis runs from a to b (for shafts, straps, strings); X/Z are arbitrary but stable. */
export function along(a, b, sx = 1, sz = 1) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length() || 1e-6;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / len));
  return new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(sx, len, sz));
}

// Segment density of the round shapes below: 1 = as authored; a coarse level of detail (seen from afar) sets it above 1
// while it is being built (figure.js), and every round section loses segments in proportion, down to a sound minimum.
let segK = 1;
/** @param {number} k  1 (or less) = full; 1.5 = two thirds of the segments … */
export function setKitDetail(k) { segK = Math.max(1, Number.isFinite(k) ? k : 1); }
const sg = (n, min) => (segK === 1 ? n : Math.max(min, Math.round(n / segK)));

export const shapes = {
  /** surface of revolution about Y from [radius, y] pairs */
  lathe(pts, seg = 16) { return new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), sg(seg, 6)); },
  /** unit-height cylinder centred on the origin (scale Y by the wanted length, e.g. through along()) */
  rod(r0 = 1, r1 = r0, seg = 8) { return new THREE.CylinderGeometry(r1, r0, 1, sg(seg, 4), 1, false); },
  cyl(r0, r1, h, seg = 10) { const g = new THREE.CylinderGeometry(r1, r0, h, sg(seg, 5), 1, false); g.translate(0, h / 2, 0); return g; },
  cone(r, h, seg = 8) { const g = new THREE.ConeGeometry(r, h, sg(seg, 4), 1, false); g.translate(0, h / 2, 0); return g; },
  ball(r, w = 12, h = 8) { return new THREE.SphereGeometry(r, sg(w, 6), sg(h, 4)); },
  box(x, y, z) { return new THREE.BoxGeometry(x, y, z); },
  torus(R, r, seg = 24, tube = 8, arc = Math.PI * 2) { const g = new THREE.TorusGeometry(R, r, sg(tube, 4), sg(seg, Math.max(3, Math.round(8 * arc / (Math.PI * 2)))), arc); g.rotateX(Math.PI / 2); return g; },
  /** tube through points with radius r (number or (t)=>radius) */
  tube(points, r, seg = 24, radial = 6, closed = false) {
    seg = sg(seg, Math.min(seg, Math.max(4, points.length))); radial = sg(radial, 4);
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed);
    const g = new THREE.TubeGeometry(curve, seg, typeof r === 'number' ? r : 1, radial, closed);
    if (typeof r === 'function') {
      // taper: rescale each ring about its centre
      const pos = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i <= seg; i++) {
        curve.getPointAt(Math.min(1, i / seg), c);
        const k = r(i / seg);
        for (let j = 0; j <= radial; j++) { const idx = i * (radial + 1) + j; v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c); pos.setXYZ(idx, v.x, v.y, v.z); }
      }
      g.computeVertexNormals();
    }
    return g;
  },
  /** a leaf / blade / feather: a lozenge in the XY plane (tip at +Y), creased along its midrib, cupped by `cup` */
  leaf(len, wid, cup = 0.15, base = 0.0) {
    const g = new THREE.BufferGeometry();
    const w = wid / 2, z = wid * cup;
    const v = [0, base, 0, -w, len * 0.4, z, 0, len * 0.42, -z * 0.5, w, len * 0.4, z, 0, len, z * 0.6];
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]);
    g.computeVertexNormals();
    return g;
  },
  /** flat outline (array of [x,y]) extruded to a thickness along Z, centred */
  plate(outline, depth, bevel = 0) {
    const sh = new THREE.Shape(outline.map((p) => new THREE.Vector2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    return g;
  },
};

/** Surface finishes: colour, metalness, roughness (taken from the engine's material library where it has them). */
export function finishes(engine, palette) {
  const ref = (name, color) => {
    const m = mat(engine, name);
    return { color: color ?? (m && m.color ? m.color.getHex() : 0xaaaaaa), metal: m ? m.metalness ?? 0 : 0, rough: m ? m.roughness ?? 0.6 : 0.6 };
  };
  const trim = new THREE.Color(palette.trim);
  return {
    gold: { ...ref('gold'), metal: 1, rough: 0.28 },
    trim: { color: trim.getHex(), metal: 1, rough: 0.3 },
    bronze: { ...ref('bronze'), metal: 1, rough: 0.36 },
    silver: { color: 0xd8dde6, metal: 1, rough: 0.22 },
    iron: { ...ref('iron'), metal: 1, rough: 0.5 },
    dark: { ...ref('obsidian'), metal: 0.6, rough: 0.2 },
    wood: { ...ref('wood'), metal: 0, rough: 0.8 },
    leather: { ...ref('leather'), metal: 0, rough: 0.75 },
    bone: { ...ref('bone'), metal: 0, rough: 0.6 },
    ivory: { color: 0xf2ecdd, metal: 0, rough: 0.35 },
    cloth: (color) => ({ color, metal: 0, rough: 0.85 }),
    paint: (color, rough = 0.6) => ({ color, metal: 0, rough }),
    metal: (color, rough = 0.3) => ({ color, metal: 1, rough }),
    glow: (color, glow = 1) => ({ color, metal: 0, rough: 0.4, glow }),
  };
}

/** Drops pieces into a PartBin. frame(matrix, bone, head) returns an adder working in that local frame. */
export class Assembler {
  constructor(bin, rig) { this.bin = bin; this.rig = rig; }
  /**
   * @param {THREE.Matrix4|null} matrix  local frame → model space (bind pose)
   * @param {string} bone  bone the pieces follow rigidly     @param {boolean} head  part of the head group
   */
  frame(matrix, bone, head = false) {
    const bi = Math.max(0, this.rig.i(bone));
    const base = matrix || new THREE.Matrix4();
    const bin = this.bin;
    const add = (geo, finish, local, material = 'hard') => {
      const m = local ? new THREE.Matrix4().multiplyMatrices(base, local) : base;
      bin.add(material, head, partFromGeometry(geo, { matrix: m, bone: bi, color: finish.color, metal: finish.metal ?? 0, rough: finish.rough ?? 0.6, glow: finish.glow ?? 0, sway: finish.sway ?? 0 }));
    };
    return add;
  }
}
