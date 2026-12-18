// Shared anatomy for four-legged and serpentine beasts: muzzled heads with hinged jaws and teeth, paws with claws,
// hooves, taloned bird feet, hair tufts. Everything is modelled in a local frame (rb.at) facing +Z.
import { R, lerp } from './builder.js';
import { chainOf } from './anim.js';

/**
 * A muzzled head in the CURRENT local frame: origin = skull pivot, +Z along the muzzle, +Y up.
 * Declares the jaw bone `o.jaw` (child of `o.head`, which must already exist at the local origin).
 * o: {head, jaw, slot, col, colFn, L (length), sk (skull half-width), skH (skull half-height), mz, mzH (muzzle half-width/height),
 *     nose, noseH, drop (how far the nose sits below the skull axis), noseCol, seg,
 *     eye: {slot, col, r, x, y, z}, brow: colour|false, ears: {len, w, x, y, z, dir:[x,y,z], col, tip}|null,
 *     teeth: {slot, col, n, len, fang}|null, jawCol, mouth: {slot, col}|null}
 */
export function beastHead(rb, o) {
  const { head, jaw, slot, L, sk, skH, mz, mzH, nose, noseH } = o, drop = o.drop || 0, seg = o.seg || 10;
  const base = { col: o.col, colFn: o.colFn, seg, sub: 3 };
  rb.boneAt(jaw, head, 0, -skH * 0.35, L * 0.1);
  rb.tube(slot, [
    R(0, skH * 0.1, -L * 0.2, sk * 0.6, skH * 0.65, head), R(0, skH * 0.12, L * 0.1, sk, skH, head),
    R(0, skH * 0.02 - drop * 0.25, L * 0.42, lerp(sk, mz, 0.6), lerp(skH, mzH, 0.55), head),
    R(0, -drop * 0.7 + mzH * 0.1, L * 0.76, mz, mzH, head, o.muzzleCol), R(0, -drop + noseH * 0.2, L, nose, noseH, head, o.noseCol || o.muzzleCol),
  ], { ...base, up: [0, 1, 0], capLen: 0.6, shape: o.shape });
  // lower jaw
  const jc = o.jawCol || o.muzzleCol || o.col;
  rb.tube(slot, [
    R(0, -skH * 0.55, L * 0.02, sk * 0.78, skH * 0.34, jaw), R(0, -drop * 0.7 - mzH * 0.85, L * 0.6, mz * 0.86, mzH * 0.36, jaw, jc),
    R(0, -drop - noseH * 0.75, L * 0.95, nose * 0.8, noseH * 0.3, jaw, jc),
  ], { ...base, up: [0, 1, 0], seg: Math.max(6, seg - 2), capLen: 0.6 });
  if (o.mouth) { // dark gullet / glowing throat between the jaws
    rb.tube(o.mouth.slot, [R(0, -skH * 0.3, L * 0.12, sk * 0.6, skH * 0.2, head), R(0, -drop * 0.7 - mzH * 0.45, L * 0.7, mz * 0.7, mzH * 0.18, head), R(0, -drop - noseH * 0.4, L * 0.93, nose * 0.6, noseH * 0.1, head)], { col: o.mouth.col, seg: 6, sub: 1, up: [0, 1, 0] });
  }
  if (o.teeth) {
    const T = o.teeth, n = T.n || 5;
    rb.sym(() => {
      for (let i = 0; i < n; i++) {
        const t = 0.5 + (i / (n - 1)) * 0.47, w = lerp(mz, nose, (t - 0.5) / 0.5) * 0.86, y = -drop * lerp(0.5, 1, (t - 0.5) / 0.5) - lerp(mzH, noseH, (t - 0.5) / 0.5) * 0.55;
        const big = T.fang && i === n - 2 ? T.fang : 1, len = T.len * big * (0.8 + 0.4 * ((i * 7) % 3) / 2);
        const x = w * (i === n - 1 ? 0.45 : 1);
        rb.tube(T.slot, [R(x, y, L * t, len * 0.3, null, head), R(x * 0.97, y - len, L * t + len * 0.1, len * 0.03, null, head)], { col: T.col, seg: 4, sub: 1, straight: true, fixed: true, capA: 'none', capB: 'point' });
        if (i % 2 === 0) rb.tube(T.slot, [R(x * 0.92, y - mzH * 0.25, L * (t - 0.04), len * 0.24, null, jaw), R(x * 0.9, y - mzH * 0.25 + len * 0.75, L * (t - 0.04), len * 0.03, null, jaw)], { col: T.col, seg: 4, sub: 1, straight: true, fixed: true, capA: 'none', capB: 'point' });
      }
    });
  }
  if (o.eye) {
    const E = o.eye;
    rb.sym(() => {
      rb.ball(E.slot, [E.x, E.y, E.z], E.r, head, { col: E.col, seg: 7, rings: 5 });
      if (E.pupil) rb.ball(E.pupil.slot, [E.x + E.r * 0.55, E.y, E.z + E.r * 0.55], E.r * 0.5, head, { col: E.pupil.col, seg: 5, rings: 3 });
      if (o.brow !== false) rb.tube(slot, [R(E.x * 0.55, E.y + E.r * 1.25, E.z + E.r * 1.2, E.r * 0.8, null, head), R(E.x * 1.08, E.y + E.r * 1.5, E.z, E.r * 0.95, null, head), R(E.x * 1.05, E.y + E.r * 0.9, E.z - E.r * 2, E.r * 0.7, null, head)], { col: o.brow || o.col, colFn: o.colFn, seg: 5, sub: 2 });
    });
  }
  if (o.ears) {
    const E = o.ears;
    rb.sym(() => rb.vane(E.slot || slot, [E.x, E.y, E.z], E.dir, E.len, E.w, E.side || [0, 0.3, -1], head, { col: E.col || o.col, tip: E.tip || o.col, pointed: 1, curl: E.curl === undefined ? 0.2 : E.curl, colFn: o.colFn }));
  }
  if (o.nostril) rb.sym(() => rb.ball(o.nostril.slot || slot, [nose * 0.5, -drop + noseH * 0.25, L * 1.03], [nose * 0.22, noseH * 0.2, nose * 0.16], head, { col: o.nostril.col, seg: 5, rings: 3 }));
}

/** A shaggy tuft / spike: tapered cone from p along dir. */
export function tuft(rb, slot, p, d, len, rad, bone, col, colFn, sag = 0.2, seg = 4) {
  const l = Math.hypot(d[0], d[1], d[2]) || 1, dx = d[0] / l, dy = d[1] / l, dz = d[2] / l;
  rb.tube(slot, [R(p[0], p[1], p[2], rad, null, bone), R(p[0] + dx * len * 0.5, p[1] + dy * len * 0.5 - len * sag * 0.25, p[2] + dz * len * 0.5, rad * 0.62, null, bone), R(p[0] + dx * len, p[1] + dy * len - len * sag, p[2] + dz * len, rad * 0.04, null, bone)],
    { col, colFn, seg, sub: 1, capA: 'none', capB: 'point', fixed: true });
}

/** Hoof below a fetlock at local (x, yF, zF): pastern + hoof wall. bones: [cannonBone, hoofBone]. */
export function hoof(rb, slot, x, yF, zF, r, bones, col, hoofCol) {
  rb.tube(slot, [R(x, yF, zF, r, null, bones[0], col), R(x, yF * 0.52, zF + yF * 0.28, r * 0.95, null, bones[1], col), R(x, yF * 0.3, zF + yF * 0.42, r * 1.25, r * 1.35, bones[1], hoofCol), R(x, 0, zF + yF * 0.55, r * 1.5, r * 1.7, bones[1], hoofCol)],
    { seg: 8, sub: 1, up: [0, 0, 1], capA: 'none', capB: 'flat' });
}

/** A cat / dog paw with four toes and claws at local (x, 0, z). size = paw half-width. */
export function paw(rb, slot, x, yF, zF, size, bones, col, colFn, claw) {
  rb.tube(slot, [R(x, yF, zF, size * 0.62, null, bones[0]), R(x, yF * 0.45, zF + size * 0.35, size * 0.85, size * 0.6, bones[1]), R(x, size * 0.32, zF + size * 1.1, size, size * 0.42, bones[1])], { col, colFn, seg: 8, sub: 2, up: [0, 1, 0] });
  for (let i = 0; i < 4; i++) {
    const tx = x + (i - 1.5) * size * 0.5, tz = zF + size * (1.45 - Math.abs(i - 1.5) * 0.22);
    rb.ball(slot, [tx, size * 0.28, tz], [size * 0.27, size * 0.27, size * 0.42], bones[1], { col, colFn, seg: 6, rings: 4 });
    if (claw) rb.tube(claw.slot, [R(tx, size * 0.34, tz + size * 0.3, size * 0.11, null, bones[1]), R(tx, size * 0.24, tz + size * 0.62, size * 0.07, null, bones[1]), R(tx, size * 0.02, tz + size * (0.78 + (claw.len || 0)), size * 0.01, null, bones[1])], { col: claw.col, seg: 4, sub: 1, fixed: true, capA: 'none', capB: 'point' });
  }
}

/** A raptor foot: three forward toes and a hallux, each ending in a hooked talon. */
export function talons(rb, slot, x, yF, zF, size, bones, col, clawSlot, clawCol) {
  rb.tube(slot, [R(x, yF, zF, size * 0.4, null, bones[0]), R(x, size * 0.5, zF + size * 0.15, size * 0.5, null, bones[1])], { col, seg: 6, sub: 1, up: [0, 0, 1], capA: 'none' });
  const toe = (ang, len) => {
    const dx = Math.sin(ang), dz = Math.cos(ang);
    rb.tube(slot, [R(x, size * 0.45, zF + size * 0.1, size * 0.3, null, bones[1]), R(x + dx * len * 0.5, size * 0.5, zF + dz * len * 0.5, size * 0.26, null, bones[1]), R(x + dx * len, size * 0.3, zF + dz * len, size * 0.22, null, bones[1])], { col, seg: 5, sub: 2 });
    rb.tube(clawSlot, [R(x + dx * len, size * 0.36, zF + dz * len, size * 0.17, null, bones[1]), R(x + dx * (len + size * 0.5), size * 0.36, zF + dz * (len + size * 0.5), size * 0.11, null, bones[1]), R(x + dx * (len + size * 0.8), 0, zF + dz * (len + size * 0.8), size * 0.01, null, bones[1])], { col: clawCol, seg: 4, sub: 2, fixed: true, capA: 'none', capB: 'point' });
  };
  toe(0, size * 1.5); toe(0.6, size * 1.3); toe(-0.6, size * 1.3); toe(Math.PI, size * 0.9);
}

/**
 * A jet of flame along local +Z from the local origin, bound to bone `fire` (declare it at the local origin; animate its scale).
 * Two nested additive cones with vertex alpha: a white-gold core in an orange-red sheath.
 */
export function flameCone(rb, slot, bone, len, rad, o = {}) {
  const core = o.core || [1.5, 1.05, 0.45], mid = o.mid || [1.3, 0.5, 0.08], edge = o.edge || [0.5, 0.06, 0.0];
  const mk = (k, rr, c0, c1, a) => rb.tube(slot, [
    R(0, 0, 0, rad * 0.12 * rr, null, bone, c0, a), R(0, len * 0.01, len * 0.22 * k, rad * 0.45 * rr, null, bone, c0, a), R(0, len * 0.03, len * 0.55 * k, rad * 0.85 * rr, null, bone, c1, a * 0.7),
    R(0, len * 0.07, len * 0.85 * k, rad * rr, null, bone, c1, a * 0.3), R(0, len * 0.11, len * k, rad * 0.7 * rr, null, bone, c1, 0),
  ], { seg: 8, sub: 2, up: [0, 1, 0], capA: 'none', capB: 'none', fixed: true, noise: rad * 0.12, noiseFreq: 2.2 / rad });
  mk(1, 1, mid, edge, 0.75); mk(0.72, 0.5, core, mid, 0.9);
}

/**
 * A raptor head in the CURRENT local frame (origin = skull pivot, +Z along the beak). Declares the jaw bone o.jaw.
 * o: {head, jaw, slot (feathers), col, colFn, r (skull radius), beak: {slot, col, tip, len}, eye: {slot, col, pupilSlot}, crown: colour (brow feathers)}
 */
export function birdHead(rb, o) {
  const r = o.r, head = o.head, jaw = o.jaw, Bk = o.beak, bl = Bk.len;
  rb.boneAt(jaw, head, 0, -r * 0.15, r * 0.55);
  rb.tube(o.slot, [R(0, r * 0.1, -r * 0.7, r * 0.7, r * 0.75, head), R(0, r * 0.2, 0, r, r * 0.95, head), R(0, r * 0.1, r * 0.7, r * 0.72, r * 0.68, head), R(0, 0, r * 1.05, r * 0.45, r * 0.44, head, o.faceCol)], { col: o.col, colFn: o.colFn, seg: 10, sub: 3, up: [0, 1, 0] });
  // upper mandible: deep at the cere, hooked at the tip
  rb.tube(Bk.slot, [R(0, r * 0.04, r * 0.95, r * 0.4, r * 0.36, head, Bk.cere || Bk.col), R(0, r * 0.02, r * 0.95 + bl * 0.4, r * 0.33, r * 0.32, head, Bk.col), R(0, -r * 0.1, r * 0.95 + bl * 0.8, r * 0.2, r * 0.24, head, Bk.col), R(0, -r * 0.38, r * 0.95 + bl * 1.0, r * 0.07, r * 0.1, head, Bk.tip), R(0, -r * 0.62, r * 0.95 + bl * 0.93, r * 0.01, null, head, Bk.tip)],
    { seg: 7, sub: 3, up: [0, 1, 0], capA: 'flat', capB: 'point' });
  rb.tube(Bk.slot, [R(0, -r * 0.22, r * 0.75, r * 0.34, r * 0.14, jaw, Bk.col), R(0, -r * 0.26, r * 0.95 + bl * 0.45, r * 0.24, r * 0.1, jaw, Bk.col), R(0, -r * 0.3, r * 0.95 + bl * 0.78, r * 0.06, r * 0.04, jaw, Bk.tip)], { seg: 6, sub: 2, up: [0, 1, 0], capB: 'point' });
  rb.sym(() => {
    rb.ball(o.eye.slot, [r * 0.74, r * 0.24, r * 0.55], r * 0.19, head, { col: o.eye.col, seg: 7, rings: 5 });
    if (o.eye.pupilSlot) rb.ball(o.eye.pupilSlot, [r * 0.87, r * 0.24, r * 0.6], r * 0.1, head, { col: 0x050404, seg: 5, rings: 3 });
    // the fierce brow shelf over each eye
    rb.tube(o.slot, [R(r * 0.4, r * 0.5, r * 0.95, r * 0.14, null, head), R(r * 0.78, r * 0.5, r * 0.6, r * 0.2, r * 0.13, head), R(r * 0.8, r * 0.42, r * 0.05, r * 0.14, null, head)], { col: o.crown || o.col, seg: 5, sub: 2 });
  });
}

/**
 * A body feather / leaf / scale lying on a surface: rooted at p, pointing along d (any length), on a surface whose outward
 * normal is n. The vane is kept tangent to the surface and lifted slightly at the tip so shingled rows overlap.
 */
export function plume(rb, slot, p, d, n, len, wid, bone, o) {
  let l = Math.hypot(d[0], d[1], d[2]) || 1;
  const dx = d[0] / l, dy = d[1] / l, dz = d[2] / l;
  let sx = dy * n[2] - dz * n[1], sy = dz * n[0] - dx * n[2], sz = dx * n[1] - dy * n[0];
  l = Math.hypot(sx, sy, sz);
  if (l < 1e-4) { sx = 1; sy = 0; sz = 0; l = 1; }
  rb.vane(slot, p, [dx, dy, dz], len, wid, [sx / l, sy / l, sz / l], bone, o);
}

/**
 * A serpent for a tail: skins the quadruped tail chain (Q.tail with a NEGATIVE droop, i.e. rising behind the rump) as a scaled
 * snake and puts a fanged head on the end. Declares bones o.head / o.jaw. Animate with serpentTailAnimate().
 * o: {slot, col, colFn, belly, head, jaw, headL, eye:{slot,col}, teeth:{slot,col}, mouth:{slot,col}}
 */
export function serpentTail(rb, Q, o) {
  const T = Q.tail, tb = Q.tailBase, n = T.n, dy = -T.droop, dz = -Math.sqrt(Math.max(0, 1 - T.droop * T.droop)), hl = o.headL;
  const rings = [R(0, tb[1] - T.r * 0.6, tb[2] + T.r * 2, T.r * 1.3, null, 'hipsB')];
  for (let i = 0; i <= n; i++) { const t = i / n; rings.push(R(0, tb[1] + dy * T.len * t, tb[2] + dz * T.len * t, T.r * lerp(1.05, 0.5, t), null, 'tl' + Math.min(n - 1, i))); }
  const scales = (c, i) => { c.multiplyScalar(0.75 + 0.3 * Math.abs(Math.sin(i.t * n * 9) * Math.sin(i.a * 4))); if (o.colFn) o.colFn(c, i); };
  rb.tube(o.slot, rings, { col: o.col, colFn: scales, seg: 8, sub: 3, up: [0, -dz, dy], capA: 'none', capB: 'flat' });
  const ex = tb[1] + dy * T.len, ez = tb[2] + dz * T.len;
  rb.bone(o.head, 'tl' + (n - 1), 0, ex, ez);
  rb.at([0, ex, ez], [Math.atan2(-dy, dz), 0, 0], () => beastHead(rb, { head: o.head, jaw: o.jaw, slot: o.slot, col: o.col, colFn: o.colFn, L: hl, sk: hl * 0.34, skH: hl * 0.2, mz: hl * 0.27, mzH: hl * 0.13,
    nose: hl * 0.13, noseH: hl * 0.07, drop: 0, jawCol: o.belly, seg: 8, brow: false, eye: { slot: o.eye.slot, col: o.eye.col, r: hl * 0.065, x: hl * 0.25, y: hl * 0.17, z: hl * 0.3 },
    teeth: { slot: o.teeth.slot, col: o.teeth.col, n: 3, len: hl * 0.14, fang: 1.8 }, mouth: o.mouth }));
}
/** Serpent tail life: arched up over the back, weaving, tongue-flick jaw; `strike` (0..1) whips the head forward and down. */
export function serpentTailAnimate(rig, A, n, head, jaw, curl, strike) {
  const tl = chainOf(rig, 'tl', n), t = A.t, live = 1 - A.w.die, lz = A.w.sleep;
  const c = (curl * (1 - lz * 0.6) + 0.12 * strike) * live;
  for (let i = 0; i < tl.length; i++) {
    const u = i / tl.length;
    tl[i].rotation.x += c * (0.55 + 0.9 * u) + Math.sin(t * 1.3 - i * 0.7 + A.seed * 9) * 0.07 * live - A.w.die * 0.12;
    tl[i].rotation.y += Math.sin(t * 0.83 - i * 0.55 + A.seed * 4) * 0.16 * live * (0.4 + u);
  }
  head.rotation.x += (-0.3 + 0.9 * strike) * live; head.rotation.y += Math.sin(t * 1.9 + A.seed) * 0.2 * live;
  jaw.rotation.x += (0.1 + 0.25 * Math.max(0, Math.sin(t * 0.9 + A.seed * 5)) + 0.6 * strike) * live;
}
