// Art package A: the god's four-legged forms are one smooth body (continuous smooth-skinned legs, a head whose lower
// face turns with the jaw, a domed muzzle), while the herds' rigid per-bone parts stay exactly as they were.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildQuad, QB, HERO_SEG } from '../../src/render/beings/quadBuild.js';
import { QUAD_SPECS, formColours } from '../../src/render/beings/quadSpecs.js';
import { FORMS } from '../../src/sim/data/forms.js';

const QUADS = FORMS.filter((f) => f.rig === 'quadruped');
const hero = (def, tier = 0) => buildQuad(def.id, { H: def.size, detail: 2, skinned: true, hero: tier, colours: formColours(def.id, def.color, def.accent), antlers: def.id === 'stag', mane: def.id === 'lion' || def.id === 'horse' || def.id === 'boar' });
const isLeg = (b) => b >= QB.FL && b < QB.N;

/** connected pieces of the triangles whose three vertices all belong to the legs */
function legPieces(g) {
  const SI = g.attributes.skinIndex, I = g.index.array, parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const leg = (v) => isLeg(SI.getX(v)) && isLeg(SI.getY(v));
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!leg(a) || !leg(b) || !leg(c)) continue;
    for (const v of [a, b, c]) if (!parent.has(v)) parent.set(v, v);
    parent.set(find(b), find(a)); parent.set(find(c), find(a));
  }
  return new Set([...parent.keys()].map(find)).size;
}

test('each leg of a god\'s form is ONE loft from inside the trunk to the toes, skinned smoothly across its joints', () => {
  for (const def of QUADS) for (const tier of [0, 2]) {
    const g = hero(def, tier).fur, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    assert.equal(legPieces(g), 4, `${def.id} tier ${tier}: four continuous legs (it was three capped tubes each)`);
    let n = 0, blended = 0;
    for (let i = 0; i < SI.count; i++) {
      if (!isLeg(SI.getX(i)) || !isLeg(SI.getY(i))) continue;
      n++;
      if (SW.getY(i) > 0.02 && SW.getY(i) < 0.98) { blended++; assert.equal(Math.floor((SI.getX(i) - QB.FL) / 3), Math.floor((SI.getY(i) - QB.FL) / 3), 'a blend stays within one leg'); }
    }
    assert.ok(blended / n >= 0.35, `${def.id}: ${(100 * blended / n).toFixed(1)} % of leg vertices blend two bones (was 0 %)`);
    // the ring count of the hero tier
    assert.ok(n >= 4 * HERO_SEG.leg[tier][0] * HERO_SEG.leg[tier][1], `${def.id}: leg resolution of tier ${tier}`);
  }
});

test('the head is one surface: its lower face turns with the jaw (no separate jaw tube), a domed muzzle, a nose pad', () => {
  for (const def of QUADS) {
    const q = hero(def), g = q.fur, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, P = g.attributes.position;
    let jawFace = 0, hinge = 0, jawOnly = 0;
    for (let i = 0; i < SI.count; i++) {
      const a = SI.getX(i), b = SI.getY(i), w = SW.getY(i);
      if (a === QB.head && b === QB.jaw && w > 0.5) jawFace++;
      if (a === QB.head && b === QB.jaw && w > 0.02 && w < 0.98) hinge++;
      if (a === QB.jaw && b === QB.jaw) jawOnly++;
    }
    assert.ok(jawFace > 60, `${def.id}: the lower face turns with the jaw (${jawFace})`);
    assert.ok(hinge > 10, `${def.id}: blended from the head toward the hinge (${hinge})`);
    assert.equal(jawOnly, 0, `${def.id}: no rigid jaw tube in the fur`);
    // the muzzle closes on a dome: the head's furthest point is a narrow tip, not a flat disc as wide as the muzzle
    const Hj = q.rest.Hj, pitch = q.rest.pitch, dir = [-Math.sin(pitch), Math.cos(pitch)];
    let far = -Infinity; const along = [];
    for (let i = 0; i < SI.count; i++) { if (SI.getX(i) !== QB.head || SW.getY(i) > 0.5 && SI.getY(i) === QB.jaw) continue; const d = (P.getY(i) - Hj[0]) * dir[0] + (P.getZ(i) - Hj[1]) * dir[1]; along.push([d, Math.abs(P.getX(i))]); if (d > far) far = d; }
    const tipW = Math.max(...along.filter(([d]) => d > far - 0.004 * def.size).map(([, x]) => x)), st = QUAD_SPECS[def.id].head.st;
    assert.ok(tipW < st[st.length - 1][2] * def.size * 0.4, `${def.id}: the muzzle ends in a dome (tip half width ${tipW.toFixed(3)})`);
    assert.ok(q.eye && q.eye.attributes.position.count > 0, `${def.id}: eyes and nose pad`);
  }
});

test('the god\'s form shades smoothly: few hard edges in its fur (was 23-26 % of edges over 20° at Low)', () => {
  for (const def of QUADS) for (const [tier, cap] of [[0, 14], [1, 8], [2, 6]]) {
    const g = hero(def, tier).fur, p = g.attributes.position, idx = g.index, FN = [], edges = new Map();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < idx.count / 3; t++) {
      const i0 = idx.getX(t * 3), i1 = idx.getX(t * 3 + 1), i2 = idx.getX(t * 3 + 2);
      a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
      FN.push(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize());
      for (const [u, v] of [[i0, i1], [i1, i2], [i2, i0]]) { const k = u < v ? u * 1e6 + v : v * 1e6 + u; const L = edges.get(k); if (L) L.push(t); else edges.set(k, [t]); }
    }
    let n = 0, s = 0;
    for (const L of edges.values()) if (L.length === 2) { n++; if (FN[L[0]].dot(FN[L[1]]) < Math.cos(20 * Math.PI / 180)) s++; }
    assert.ok(100 * s / n <= cap, `${def.id} tier ${tier}: ${(100 * s / n).toFixed(1)} % sharp edges > ${cap} %`);
  }
});

test('the herds are untouched: fauna parts (detail 0 and 1, rigid) keep their exact triangle counts', () => {
  // measured on the build before the form changes (beb739c); the fauna path must not move by a single triangle
  const GOLD = { 'horse|0': 516, 'horse|1': 1024, 'deer|0': 456, 'deer|1': 964, 'cattle|0': 574, 'cattle|1': 1096, 'boar|0': 548, 'boar|1': 1070, 'goat|0': 544, 'goat|1': 1052, 'sheep|0': 456, 'sheep|1': 964, 'wolf|0': 456, 'wolf|1': 940, 'lion|0': 544, 'lion|1': 1122, 'bull|0': 574, 'bull|1': 1096, 'stag|0': 736, 'stag|1': 1244 };
  for (const [k, want] of Object.entries(GOLD)) {
    const [id, d] = k.split('|'), q = buildQuad(id, { H: 1.3, detail: +d });
    const n = Object.values(q.parts).reduce((s, g) => s + g.index.count / 3, 0);
    assert.equal(n, want, k);
    assert.ok(!q.parts.body.attributes.skinIndex, 'rigid parts');
  }
  assert.equal(buildQuad('deer', { H: 1.3, dot: true }).whole.index.count, 411);
});
