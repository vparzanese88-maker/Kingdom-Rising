// STRUCTURES · construction sites. A site shows the finished model cut off at a height that rises with progress,
// inside a growing timber scaffold, on trampled ground with stacked materials. Rebuilt at SITE_STEPS milestones.
import * as THREE from 'three';
import { Kit } from './kit.js';
import { clipGeometry } from './clip.js';
import { GLOW_KEYS } from './mats.js';
import { P, mix, logPile, blockStack, crate, sack, rubble } from './archkit.js';

export const SITE_STEPS = 40;
export function siteStep(progress) { return Math.max(0, Math.min(SITE_STEPS, Math.floor((progress || 0) * SITE_STEPS))); }

/**
 * @param model  detailed model from the registry   @param def building def   @param step 0..SITE_STEPS
 * @param mats   material provider                   @param seed per-building seed
 * @returns {THREE.Group} (geometries are owned by the group: dispose with disposeSite)
 */
export function buildSite(model, def, step, mats, seed) {
  const p = step / SITE_STEPS, H = Math.max(1.5, model.h);
  const group = new THREE.Group();
  // footprint of what is being built (from the model, not the nominal def, so scaffolds hug odd shapes)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const g of model.groups) { if (g.anim) continue; for (const part of g.parts) { const bb = part.geo.boundingBox; x0 = Math.min(x0, bb.min.x); x1 = Math.max(x1, bb.max.x); z0 = Math.min(z0, bb.min.z); z1 = Math.max(z1, bb.max.z); } }
  if (!Number.isFinite(x0)) { x0 = -def.w / 2; x1 = def.w / 2; z0 = -def.d / 2; z1 = def.d / 2; }
  const lim = Math.max(def.w, def.d) * 0.75 + 2;
  x0 = Math.max(x0, -lim); x1 = Math.min(x1, lim); z0 = Math.max(z0, -lim); z1 = Math.min(z1, lim);
  // walls rise after the foundations are in (first ~8 %)
  const rise = Math.max(0, (p - 0.08) / 0.92), cut = p >= 1 ? H + 1 : -0.02 + (H + 0.3) * Math.pow(rise, 0.92);
  const field = (x, y) => y - cut;
  for (const g of model.groups) {
    if (g.anim) continue; // floating and turning parts are raised last, by the finished building
    for (const part of g.parts) {
      if (GLOW_KEYS.has(part.mat) && part.mat !== 'water') continue; // no lamps in an unfinished house
      const geo = clipGeometry(part.geo, field);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mats.get(part.mat, true));
      if (!geo.boundingBox) geo.computeBoundingBox();
      mesh.castShadow = geo.boundingBox.max.y > 0.4; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
  }
  // everything the builders bring: ground, pegs, scaffold, stores
  const k = new Kit((seed >>> 0) || 7, 0);
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  k.box('soil', cx, -1.2, cz, w + 3, 1.23, d + 3, { c: 0xc9b596 });
  if (p < 0.2) { // setting out: corner pegs and stretched cords, the first trench stones
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; k.cyl('wood', a[0], -0.2, a[1], 0.05, 0.04, 0.9, 4, { c: P.woodPale }); k.beam('linen', a[0], 0.55, a[1], b[0], 0.55, b[1], 0.025, 0.025, { c: 0xd8cfb8 }); }
    rubble(k, 'rough', cx, cz, Math.min(w, d) * 0.45, 8 + Math.round(p * 60), { s: [0.3, 0.6] });
  }
  const top = Math.min(H, Math.max(0, cut) + 2.3);
  if (p >= 0.08 && p < 1 && top > 1.2) {
    // scaffold: standards round the perimeter, ledgers at each lift, a plank deck at the working level, ladders
    const sx0 = x0 - 0.7, sx1 = x1 + 0.7, sz0 = z0 - 0.7, sz1 = z1 + 0.7;
    const per = 2 * (sx1 - sx0 + sz1 - sz0), nPole = Math.max(4, Math.min(44, Math.round(per / 3.4))), lift = Math.max(2.1, top / 22);
    const along = (t) => { // perimeter parametrised 0..1
      let s = t * per; const a = sx1 - sx0, b = sz1 - sz0;
      if (s < a) return [sx0 + s, sz1]; s -= a; if (s < b) return [sx1, sz1 - s]; s -= b; if (s < a) return [sx1 - s, sz0]; s -= a; return [sx0, sz0 + s];
    };
    for (let i = 0; i < nPole; i++) { const q = along(i / nPole); k.cyl('wood', q[0], -0.2, q[1], 0.065, 0.05, top + 0.5 + k.rr(0, 0.5), 5, { c: mix(P.woodPale, P.woodDark, k.r()) }); }
    const corners = [[sx0, sz1], [sx1, sz1], [sx1, sz0], [sx0, sz0]];
    for (let y = lift; y <= top + 0.01; y += lift) for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; k.beam('wood', a[0], y, a[1], b[0], y, b[1], 0.07, 0.07, { c: P.woodPale }); }
    const deckY = Math.max(lift, Math.floor(top / lift) * lift);
    k.box('planks', cx, deckY + 0.04, sz1 + 0.05, w + 1.4, 0.06, 0.9, { c: P.woodPale, bot: true });
    k.box('planks', sx0 - 0.05, deckY + 0.04, cz, 0.9, 0.06, d + 1.4, { c: P.woodPale, bot: true });
    // braces and a ladder up the front
    k.beam('wood', sx0, 0.2, sz1, sx0 + Math.min(w, top), Math.min(top, w), sz1, 0.05, 0.05, { c: P.woodDark });
    k.beam('wood', sx1, 0.2, sz0, sx1, Math.min(top, d), sz0 + Math.min(d, top), 0.05, 0.05, { c: P.woodDark });
    for (const s of [-0.25, 0.25]) k.beam('wood', sx1 - 1.2 + s, 0, sz1 + 1.3, sx1 - 1.2 + s, deckY + 0.6, sz1 + 0.1, 0.05, 0.05, { c: P.woodPale });
    const rungs = Math.min(40, Math.round(deckY / 0.35));
    for (let i = 1; i < rungs; i++) { const t = i / rungs; k.beam('wood', sx1 - 1.45, t * deckY, sz1 + 1.3 - t * 1.2, sx1 - 0.95, t * deckY, sz1 + 1.3 - t * 1.2, 0.03, 0.03, { c: P.woodPale }); }
    // a lifting sheer-legs for anything tall
    if (H > 7) { const ay = top + 3; k.limb('wood', [sx0 - 1.5, 0, sz1 + 1.2], [sx0 + 0.6, ay, sz1 - 0.4], 0.11, 0.07, 5, { c: P.woodDark }); k.limb('wood', [sx0 + 2.6, 0, sz1 + 1.2], [sx0 + 0.6, ay, sz1 - 0.4], 0.11, 0.07, 5, { c: P.woodDark }); k.beam('linen', sx0 + 0.6, ay, sz1 - 0.4, sx0 + 0.6, Math.max(1, top - 1), sz1 - 0.4, 0.04, 0.04, { c: 0x8a7a5a }); }
  }
  if (p < 1) { // stores dwindle as the work goes up
    const left = 1 - p, cost = def.cost || {}, sx = x1 + 1.6, sz = z1 + 0.4;
    if (cost.wood) logPile(k, sx, 0, sz - 1.2, Math.min(3.2, 1.6 + def.w * 0.08), Math.max(1, Math.round(4 * left)), 0.15, { r: 0.13 });
    if (cost.stone) blockStack(k, 'ashlar', sx - 0.2, 0, sz - 4, Math.max(1, Math.round(9 * left)), 0.75);
    if (cost.marble) blockStack(k, 'marble', x0 - 1.8, 0, sz - 1, Math.max(1, Math.round(8 * left)), 0.8, { c: P.pale });
    if (cost.metal) { crate(k, x0 - 1.6, 0, sz - 3.2, 0.7); crate(k, x0 - 2.3, 0, sz - 3.5, 0.6); }
    if (cost.aether) k.crystal('crystal', x0 - 1.7, 0, z0 + 1, 0.3, 1.1, { c: P.aether, rx: 0.2 });
    sack(k, sx - 0.4, 0, sz + 0.6, 0.55);
  }
  for (const g of k.build().groups) for (const part of g.parts) {
    const mesh = new THREE.Mesh(part.geo, mats.get(part.mat));
    // the levelled pad, cords and trench stones lie on the ground: only what stands up takes a shadow pass
    if (!part.geo.boundingBox) part.geo.computeBoundingBox();
    mesh.castShadow = part.geo.boundingBox.max.y > 0.4; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  group.matrixAutoUpdate = false;
  return group;
}
export function disposeGroup(group) {
  if (!group) return;
  if (group.parent) group.parent.remove(group);
  group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
}
