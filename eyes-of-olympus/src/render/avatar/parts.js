// Geometry "parts": plain typed-array bundles in the avatar's common vertex format, gathered per material and merged
// into a handful of skinned meshes (so a god with forty separate pieces of regalia still costs a few draw calls).
//   pos, nor (xyz) · col (rgb: albedo tint × baked occlusion) · aux (sway, glow, metalness, roughness)
//   skinI, skinW (four bone influences)
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _c = new THREE.Color();

export function emptyPart(n, triCount) {
  return {
    pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 3).fill(1), aux: new Float32Array(n * 4),
    skinI: new Uint16Array(n * 4), skinW: new Float32Array(n * 4), idx: new Uint32Array(triCount * 3), n,
  };
}

/** A part from a polygonised sculpt ({positions, normals, indices}) with skin arrays. */
export function partFromSurface(m, skin, o = {}) {
  const n = m.vertexCount;
  const p = { pos: m.positions, nor: m.normals, col: new Float32Array(n * 3).fill(1), aux: new Float32Array(n * 4), skinI: skin.skinIndex, skinW: skin.skinWeight, idx: m.indices, n };
  style(p, o);
  return p;
}

/**
 * A rigid part from a three.js geometry: transformed by o.matrix (model space, bind pose) and bound to one bone.
 * o: {matrix, bone (index), color, glow, metal, rough, sway}
 */
export function partFromGeometry(geo, o = {}) {
  const g = geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const src = g.attributes.position, sn = g.attributes.normal;
  const index = g.index ? g.index.array : null;
  const p = emptyPart(n, (index ? index.length : n) / 3);
  const mtx = o.matrix || null;
  if (mtx) _nm.getNormalMatrix(mtx);
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(src, i); if (mtx) _v.applyMatrix4(mtx);
    p.pos[i * 3] = _v.x; p.pos[i * 3 + 1] = _v.y; p.pos[i * 3 + 2] = _v.z;
    _v.fromBufferAttribute(sn, i); if (mtx) _v.applyMatrix3(_nm).normalize();
    p.nor[i * 3] = _v.x; p.nor[i * 3 + 1] = _v.y; p.nor[i * 3 + 2] = _v.z;
    p.skinI[i * 4] = o.bone || 0; p.skinW[i * 4] = 1;
  }
  const flip = mtx ? mtx.determinant() < 0 : false;
  const cnt = p.idx.length;
  for (let t = 0; t < cnt; t += 3) {
    const a = index ? index[t] : t, b = index ? index[t + 1] : t + 1, c = index ? index[t + 2] : t + 2;
    p.idx[t] = a; p.idx[t + 1] = flip ? c : b; p.idx[t + 2] = flip ? b : c;
  }
  const vc = g.attributes.color;
  if (vc) for (let i = 0; i < n; i++) { p.col[i * 3] = vc.getX(i); p.col[i * 3 + 1] = vc.getY(i); p.col[i * 3 + 2] = vc.getZ(i); }
  style(p, o, !!vc);
  geo.dispose();
  return p;
}

/** Apply colour / aux defaults to a part. Colour multiplies any existing vertex colour. */
export function style(p, o, keepColor) {
  if (o.color !== undefined) {
    _c.set(o.color);
    for (let i = 0; i < p.n; i++) { p.col[i * 3] = (keepColor ? p.col[i * 3] : 1) * _c.r; p.col[i * 3 + 1] = (keepColor ? p.col[i * 3 + 1] : 1) * _c.g; p.col[i * 3 + 2] = (keepColor ? p.col[i * 3 + 2] : 1) * _c.b; }
  }
  const sway = o.sway ?? 0, glow = o.glow ?? 0, metal = o.metal ?? 0, rough = o.rough ?? 0.7;
  for (let i = 0; i < p.n; i++) { p.aux[i * 4] = sway; p.aux[i * 4 + 1] = glow; p.aux[i * 4 + 2] = metal; p.aux[i * 4 + 3] = rough; }
  return p;
}

/** Mirror a part across x = 0 (left ↔ right). boneMap: Uint16Array mapping each bone index to its mirror twin. */
export function mirrorPart(p, boneMap) {
  const q = { pos: p.pos.slice(), nor: p.nor.slice(), col: p.col.slice(), aux: p.aux.slice(), skinI: p.skinI.slice(), skinW: p.skinW.slice(), idx: p.idx.slice(), n: p.n };
  for (let i = 0; i < q.n; i++) { q.pos[i * 3] = -q.pos[i * 3]; q.nor[i * 3] = -q.nor[i * 3]; }
  if (boneMap) for (let i = 0; i < q.skinI.length; i++) q.skinI[i] = boneMap[q.skinI[i]];
  for (let t = 0; t < q.idx.length; t += 3) { const b = q.idx[t + 1]; q.idx[t + 1] = q.idx[t + 2]; q.idx[t + 2] = b; }
  return q;
}

/** Merge parts into one BufferGeometry in the avatar vertex format. */
export function mergeParts(parts) {
  let n = 0, t = 0;
  for (const p of parts) { n += p.n; t += p.idx.length; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), aux = new Float32Array(n * 4);
  const skinI = new Uint16Array(n * 4), skinW = new Float32Array(n * 4), idx = new Uint32Array(t);
  let vo = 0, io = 0;
  for (const p of parts) {
    pos.set(p.pos, vo * 3); nor.set(p.nor, vo * 3); col.set(p.col, vo * 3); aux.set(p.aux, vo * 4); skinI.set(p.skinI, vo * 4); skinW.set(p.skinW, vo * 4);
    for (let i = 0; i < p.idx.length; i++) idx[io + i] = p.idx[i] + vo;
    vo += p.n; io += p.idx.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aAux', new THREE.BufferAttribute(aux, 4));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skinW, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/** Collects parts under "material:head" keys. */
export class PartBin {
  constructor() { this.bins = new Map(); }
  /** @param {'skin'|'cloth'|'hair'|'hard'} material  @param {boolean} head  belongs to the head group (hidden in god's-eye view) */
  add(material, head, part) {
    if (!part || part.n === 0) return;
    const key = material + (head ? ':head' : ':body');
    let a = this.bins.get(key);
    if (!a) { a = []; this.bins.set(key, a); }
    a.push(part);
  }
  triangles() { let t = 0; for (const a of this.bins.values()) for (const p of a) t += p.idx.length / 3; return t; }
}
