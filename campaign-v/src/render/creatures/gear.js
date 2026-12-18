// Hoplite gear shared by the bronze colossus and the earthborn: round shield, spear and crested Corinthian helm.
// Each piece is modelled in the caller's current local frame and bound rigidly to one bone.
import { R } from './builder.js';

/**
 * Round, dished shield (aspis). Local frame: disc centre at the origin, the convex face toward +Y.
 * o: {slot, bone, r, col, rimCol, blazon: colour|null, blazonSlot}
 */
export function aspis(rb, o) {
  const r = o.r;
  rb.lathe(o.slot, [[r * 0.02, -r * 0.03], [r, -r * 0.03], [r * 1.0, r * 0.02], [r * 0.9, r * 0.05], [r * 0.84, r * 0.1], [r * 0.6, r * 0.19], [r * 0.3, r * 0.245], [r * 0.02, r * 0.26]], o.bone,
    { seg: 20, col: o.col, capA: 'flat', capB: 'flat', colFn: (c, i) => { if (i.t > 0.2 && i.t < 0.5) c.set(o.rimCol); c.multiplyScalar(0.8 + 0.25 * Math.sin(i.a * 16) * (i.t > 0.5 ? 0.25 : 1)); if (o.colFn) o.colFn(c, i); } });
  if (o.blazon !== undefined && o.blazon !== null) { // a ring and boss device standing proud of the face
    rb.torus(o.blazonSlot || o.slot, r * 0.5, r * 0.035, o.bone, { at: [0, r * 0.2, 0], seg: 18, tseg: 5, col: o.blazon });
    rb.ball(o.blazonSlot || o.slot, [0, r * 0.25, 0], [r * 0.16, r * 0.07, r * 0.16], o.bone, { col: o.blazon, seg: 8, rings: 4 });
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; rb.tube(o.blazonSlot || o.slot, [R(Math.cos(a) * r * 0.2, r * 0.235, Math.sin(a) * r * 0.2, r * 0.03, null, o.bone), R(Math.cos(a) * r * 0.46, r * 0.2, Math.sin(a) * r * 0.46, r * 0.012, null, o.bone)], { col: o.blazon, seg: 4, sub: 1, straight: true, fixed: true }); }
  }
}

/**
 * Spear along local +Y: origin at the grip, `up` metres of shaft above it and `down` below.
 * o: {shaftSlot, headSlot, bone, up, down, r, shaftCol, headCol}
 */
export function spear(rb, o) {
  const r = o.r, hl = r * 14;
  rb.tube(o.shaftSlot, [R(0, -o.down, 0, r * 0.9, null, o.bone), R(0, 0, 0, r, null, o.bone), R(0, o.up - hl * 0.9, 0, r * 0.85, null, o.bone)], { col: o.shaftCol, seg: 6, sub: 1, straight: true, capA: 'flat', capB: 'flat' });
  // leaf-shaped head with a mid-rib, socket, and a butt-spike
  rb.tube(o.headSlot, [R(0, o.up - hl, 0, r * 1.25, null, o.bone), R(0, o.up - hl * 0.8, 0, r * 1.1, null, o.bone), R(0, o.up - hl * 0.62, 0, r * 3.4, r * 0.7, o.bone), R(0, o.up - hl * 0.3, 0, r * 2.4, r * 0.55, o.bone), R(0, o.up, 0, r * 0.05, null, o.bone)], { col: o.headCol, seg: 6, sub: 2, up: [0, 0, 1], capA: 'flat', capB: 'point', fixed: true });
  rb.tube(o.headSlot, [R(0, -o.down, 0, r * 1.2, null, o.bone), R(0, -o.down - hl * 0.35, 0, r * 0.05, null, o.bone)], { col: o.headCol, seg: 5, sub: 1, straight: true, capA: 'flat', capB: 'point', fixed: true });
}

/**
 * Corinthian helm over a head of half-height r (local frame of humanHead: skull pivot at the origin, face +Z):
 * dome, flared neck guard, cheek plates leaving a dark T-shaped opening, and a tall fore-and-aft horsehair crest.
 * o: {slot, bone, r, col, colFn, slotCol (colour inside the T opening), crest: {slot, col, tip, h} | null}
 */
export function corinthianHelm(rb, o) {
  const r = o.r, hb = o.bone;
  const inSlot = (a, t) => { const da = Math.abs(a - Math.PI / 2); return (t > 0.05 && t < 0.5 && da < 0.2) || (t > 0.38 && t < 0.52 && da < 0.85); };
  rb.tube(o.slot, [R(0, -r * 0.42, 0, r * 0.98, r * 1.12, hb), R(0, -r * 0.2, r * 0.02, r * 0.86, r * 1.02, hb), R(0, r * 0.4, r * 0.04, r * 0.9, r * 1.08, hb), R(0, r * 0.95, r * 0.0, r * 0.96, r * 1.12, hb), R(0, r * 1.6, -r * 0.06, r * 0.86, r * 1.02, hb), R(0, r * 2.02, -r * 0.08, r * 0.42, r * 0.5, hb)],
    { col: o.col, seg: 20, sub: 4, up: [0, 0, 1], capA: 'none', capB: 'round', shape: (a, t) => (inSlot(a, t) ? 0.86 : 1),
      colFn: (c, i) => { if (inSlot(i.a, i.t)) c.set(o.slotCol === undefined ? 0x050404 : o.slotCol); else if (o.colFn) o.colFn(c, i); } });
  // brow ridge and nasal
  rb.tube(o.slot, [R(-r * 0.78, r * 0.92, r * 0.72, r * 0.07, null, hb), R(0, r * 1.0, r * 1.14, r * 0.09, null, hb), R(r * 0.78, r * 0.92, r * 0.72, r * 0.07, null, hb)], { col: o.col, colFn: o.colFn, seg: 5, sub: 3 });
  rb.tube(o.slot, [R(0, r * 0.98, r * 1.13, r * 0.08, r * 0.05, hb), R(0, r * 0.55, r * 1.17, r * 0.07, r * 0.04, hb), R(0, r * 0.3, r * 1.14, r * 0.03, r * 0.03, hb)], { col: o.col, colFn: o.colFn, seg: 5, sub: 2, up: [0, 0, 1] });
  if (o.crest) {
    const C = o.crest, n = 15;
    // crest box along the midline, then the fan of hair
    rb.tube(o.slot, [R(0, r * 1.75, r * 0.7, r * 0.07, r * 0.09, hb), R(0, r * 2.12, r * 0.0, r * 0.08, r * 0.1, hb), R(0, r * 1.7, -r * 0.9, r * 0.07, r * 0.09, hb), R(0, r * 0.9, -r * 1.2, r * 0.05, r * 0.07, hb)], { col: o.col, colFn: o.colFn, seg: 5, sub: 3 });
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = 0.9 - t * 2.75, ca = Math.cos(a), sa = Math.sin(a); // angle from +Y toward +Z (front) … round the back
      const by = r * 0.95 + ca * r * 1.12, bz = -r * 0.1 + sa * r * 1.0;
      rb.vane(C.slot, [0, by, bz], [0, ca * 0.94 - 0.1 * t, sa * 0.94 - 0.35 * t], C.h * (0.75 + 0.25 * Math.sin(t * Math.PI)) * (1 + 0.5 * t * t), r * 0.62, [0, -sa, ca], C.bone || hb, { col: C.col, tip: C.tip, curl: 0, boneFn: C.boneFn });
    }
  }
}
