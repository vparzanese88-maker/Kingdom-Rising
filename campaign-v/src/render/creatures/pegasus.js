// PEGASUS — a luminous white winged horse: deep chest, arched neck, flowing silver mane and tail, great
// layered wings. Gallops on the ground with wings folded along the flanks; powerful slow wingbeats in flight.
import { R, prng, lerp } from './builder.js';
import { quadSpec, quadSkeleton, quadBody, quadAnimate, quadLegs } from './quadruped.js';
import { beastHead, hoof } from './beast.js';
import { featherWing, poseWings } from './wings.js';
import { organic, mix } from './humanoid.js';
import { TAU, win, wave, chainOf, sat, cyclePh } from './anim.js';

let Q = null;
const HEAD_PITCH = 0.8;

/** Shared horse construction (pegasus and the centaur's lower body). opt: {slot, col, colFn, hoofCol, head: bool} */
export function horseSpec(Hs, over) {
  const L = Hs * 0.9;
  return quadSpec(Hs, L, {
    chest: [Hs * 0.2, Hs * 0.265], barrel: [Hs * 0.225, Hs * 0.25], hip: [Hs * 0.21, Hs * 0.23], legX: [Hs * 0.125, Hs * 0.135],
    neck: { len: Hs * 0.56, ang: 0.92, r0: [Hs * 0.115, Hs * 0.2], r1: [Hs * 0.07, Hs * 0.1], n: 3, arch: 0.07 },
    tail: { len: Hs * 0.5, n: 5, droop: 0.86, r: Hs * 0.03 },
    legF: { sh: Hs * 0.085, el: Hs * 0.052, fo: Hs * 0.042, ca: Hs * 0.034, cn: Hs * 0.024, fe: Hs * 0.028 },
    legH: { th: Hs * 0.1, st: Hs * 0.06, ga: Hs * 0.045, ho: Hs * 0.036, cn: Hs * 0.026, fe: Hs * 0.029 },
    ...(over || {}),
  });
}
export function horseHooves(rb, Q, slot, col, hoofCol) {
  const j = Q.j;
  rb.sym(() => {
    hoof(rb, slot, j.fF[0], j.fF[1], j.fF[2], Q.legF.fe, ['f2L', 'f3L'], col, hoofCol);
    hoof(rb, slot, j.hF[0], j.hF[1], j.hF[2], Q.legH.fe, ['h2L', 'h3L'], col, hoofCol);
  });
}
/** Long hair: a fan of soft ribbons hanging from the tail chain. */
export function horseTail(rb, Q, slot, col, tip, n = 9) {
  const T = Q.tail, tb = Q.tailBase, rnd = prng(31), tn = T.n || 5;
  rb.tube(slot, [0, 1, 2].map((i) => R(0, tb[1] - i * T.len * 0.12, tb[2] - i * T.len * 0.1, T.r * (1 - i * 0.25), null, 'tl' + i)), { col, seg: 6, sub: 1 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, ox = Math.cos(a) * T.r * 0.9, oz = Math.sin(a) * T.r * 0.9, len = T.len * (1.5 + rnd() * 0.5), w = T.r * (1.6 + rnd());
    const st = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5, y = tb[1] - T.len * 0.1 - len * t * (0.75 + 0.25 * t), z = tb[2] - T.len * 0.12 - len * 0.42 * Math.sin(t * 1.4) + oz * (1 + t * 2);
      const x = ox * (1 + t * 2.5), ww = w * (0.5 + Math.sin(t * Math.PI) * 0.8) * (1 - t * 0.5);
      st.push({ l: [x - ww * Math.sin(a), y, z + ww * Math.cos(a)], r: [x + ww * Math.sin(a), y, z - ww * Math.cos(a)], bone: 'tl' + Math.min(tn - 1, Math.round(t * (tn - 1))), col: mix(col, tip, t), a: 1 });
    }
    rb.ribbon(slot, st, {});
  }
}

export default {
  materials: {
    coat: { lib: 'fur', rough: 0.62, emissive: 0xaebcff, emissiveIntensity: 0.07 }, hair: { lib: 'fur', side: 2, rough: 0.55, emissive: 0xaebcff, emissiveIntensity: 0.08 },
    feather: { lib: 'feather', side: 2, rough: 0.6, emissive: 0xaebcff, emissiveIntensity: 0.1 }, horn: { lib: 'bone', rough: 0.4 }, eye: { lib: 'obsidian', rough: 0.12 },
  },
  build(rb, def) {
    const Hs = def.height * 0.86;
    Q = horseSpec(Hs);
    rb.uvScale = 1.2;
    quadSkeleton(rb, Q);
    const white = def.color, shade = mix(def.color, def.accent, 0.8).multiplyScalar(0.8), silver = mix(def.accent, 0xffffff, 0.3);
    const paint = organic({ dark: 0.62, light: 1.06, mottle: 0.07, freq: 2.5, belly: shade.getHex(), bellyK: 0.5 });
    quadBody(rb, Q, { slot: 'coat', col: white, colFn: paint, seg: 14 });
    horseHooves(rb, Q, 'horn', mix(white, 0x8a8f9c, 0.3), 0x70737c);
    // muscle masses: shoulder, haunch, breast
    rb.sym(() => {
      rb.ball('coat', [Q.j.fS[0] * 0.9, Q.chestY + Hs * 0.02, Q.L * 0.42], [Hs * 0.1, Hs * 0.2, Hs * 0.16], 'chestB', { col: white, colFn: paint, seg: 9, rings: 6 });
      rb.ball('coat', [Q.j.hH[0] * 0.85, Q.hipY - Hs * 0.03, -Q.L * 0.47], [Hs * 0.12, Hs * 0.22, Hs * 0.2], ['hipsB', 'h0L', 0.3], { col: white, colFn: paint, seg: 9, rings: 6 });
    });
    // head
    const hp = Q.headPos;
    rb.at(hp, [HEAD_PITCH, 0, 0], () => {
      beastHead(rb, { head: 'head', jaw: 'jaw', slot: 'coat', col: white, colFn: paint, L: Hs * 0.37, sk: Hs * 0.068, skH: Hs * 0.088, mz: Hs * 0.046, mzH: Hs * 0.056, nose: Hs * 0.044, noseH: Hs * 0.05, drop: Hs * 0.03,
        muzzleCol: mix(white, 0x9a9aa6, 0.35), noseCol: 0x6f6a72, seg: 10,
        eye: { slot: 'eye', col: 0x0c0a10, r: Hs * 0.016, x: Hs * 0.06, y: Hs * 0.03, z: Hs * 0.1 }, brow: white,
        ears: { len: Hs * 0.1, w: Hs * 0.045, x: Hs * 0.042, y: Hs * 0.085, z: -Hs * 0.03, dir: [0.25, 1, -0.1], side: [0.9, 0, 0.45], col: white, tip: shade },
        nostril: { col: 0x2a2428 } });
    });
    // mane: overlapping locks falling to the left of the crest, plus a forelock
    const rnd = prng(9), nb = Q.neckBase, N = Q.neck, ca = Math.cos(N.ang), sa = Math.sin(N.ang);
    for (let i = 0; i < 16; i++) {
      const t = i / 15, crest = Math.sin(t * Math.PI) * N.arch * N.len;
      const rD = lerp(N.r0[1], N.r1[1], t);
      const px = 0, py = lerp(nb[1], hp[1], t) + crest * ca + rD * ca, pz = lerp(nb[2], hp[2], t) - crest * sa - rD * sa;
      const len = Hs * (0.26 + rnd() * 0.1) * (1 - t * 0.25), sideS = i % 3 === 0 ? -1 : 1, bone = t > 0.9 ? 'head' : 'nk' + Math.min(2, Math.floor(t * 3));
      const st = [];
      for (let k = 0; k <= 3; k++) {
        const u = k / 3, x = px + sideS * (lerp(N.r0[0], N.r1[0], t) * 0.7 * Math.sin(u * 1.5) + 0.01), y = py - len * u * u * 0.95 - (1 - ca) * len * u * 0.2, z = pz - len * u * 0.35, ww = Hs * 0.035 * (1 - u * 0.6);
        st.push({ l: [x, y + ww * sa, z + ww * ca], r: [x, y - ww * sa, z - ww * ca], bone, col: mix(silver, white, 0.3 + 0.5 * rnd()).multiplyScalar(1 - u * 0.12) });
      }
      rb.ribbon('hair', st, {});
    }
    for (let i = 0; i < 3; i++) rb.vane('hair', [(i - 1) * Hs * 0.02, hp[1] + Hs * 0.09, hp[2] + Hs * 0.02], [(i - 1) * 0.25, -0.75, 0.6], Hs * 0.16, Hs * 0.04, [1, 0, 0], 'head', { col: silver, tip: white, pointed: 1, curl: 0.2 });
    horseTail(rb, Q, 'hair', silver, def.color, 9);
    // wings
    const span = Hs * 2.0, chord = Hs * 0.68;
    rb.sym(() => featherWing(rb, { prefix: 'w', parent: 'chestB', root: [Q.chest[0] * 0.55, Q.chestY + Q.chest[1] * 0.78, Q.L * 0.2], span, chord, slot: 'feather', nSec: 12, nPri: 10,
      cols: { base: 0xf7f5ef, mid: mix(def.color, def.accent, 0.45), tip: mix(def.accent, 0x8a9ac4, 0.35), covert: 0xfbfaf6, covertTip: mix(def.color, def.accent, 0.3) } }));
    return { Q, anchor: 'head', anchorOff: [0, -Hs * 0.2, Hs * 0.25], ringR: Hs * 0.75, shadowR: Hs * 1.6, stride: [Hs * 1.25, Hs * 2.5], dieTime: 2.8, headH: def.height * 1.2, slope: Q.L * 0.5, blend: 5 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, air = Math.max(A.airborne, w.fly);
    quadAnimate(rig, A, Q, { gallop: true, grounded: 1 - air * (1 - w.die), tailAmp: 0.1, tailSpeed: 1.7, tailAxis: 'z' });
    const legs = quadLegs(rig), live = 1 - w.die;
    // ears flick, jaw works the bit of the wind
    b.jaw.rotation.x += 0.03 + 0.03 * Math.max(0, Math.sin(t * 0.9 + A.seed * 9)) * w.idle;
    // flight: legs gathered, neck stretched, the whole body riding each wingbeat
    const flapHz = 1.15 + 0.5 * sat(A.climb / 6), ph = cyclePh(A, 'flapPh', flapHz) * TAU, fly = air * live;
    if (fly > 0.001) {
      const run = Math.sin(t * 3.1);
      for (let i = 0; i < 4; i++) {
        const leg = legs[i], s = i < 2 ? 1 : -1;
        if (leg.front) { leg.b0.rotation.x -= fly * (0.5 + 0.12 * run * s); leg.b1.rotation.x -= fly * 0.25; leg.b2.rotation.x += fly * (1.5 + 0.2 * run * s); leg.b3.rotation.x += fly * 0.5; } else { leg.b0.rotation.x += fly * (0.55 + 0.1 * run * s); leg.b1.rotation.x += fly * 0.35; leg.b2.rotation.x -= fly * 0.3; leg.b3.rotation.x += fly * 0.7; }
      }
      const nk = chainOf(rig, 'nk', 3);
      for (let i = 0; i < 3; i++) nk[i].rotation.x += fly * 0.14;
      b.head.rotation.x -= fly * 0.2;
      A.rootY += -Math.sin(ph - 0.5) * 0.11 * Q.Hs * fly; A.rootPitch += -0.05 * fly + 0.03 * Math.cos(ph) * fly;
      wave(chainOf(rig, 'tl', 5), t, 0.05 * fly, 3, 0.6, 'x', 1.1, -0.22 * fly);
    }
    // rearing strike (attack), rearing display (roar / cast)
    const rear = (w.attack * win((A.at % 1.5) / 1.5, 0.0, 0.3, 0.6, 0.9) + w.roar * 0.9 + w.cast * 0.8) * (1 - air) * live;
    if (rear > 0.001) {
      b.body.rotation.x -= 0.62 * rear; b.body.position.y += 0.16 * Q.Hs * rear;
      const paw = Math.sin(t * 9);
      for (let i = 0; i < 4; i++) {
        const leg = legs[i], s = i < 2 ? 1 : -1;
        if (leg.front) { leg.b0.rotation.x -= rear * (0.55 + 0.25 * paw * s); leg.b1.rotation.x -= rear * 0.5; leg.b2.rotation.x += rear * (1.3 + 0.5 * paw * s); } else { leg.b0.rotation.x += rear * 0.5; leg.b1.rotation.x -= rear * 0.2; leg.b2.rotation.x += rear * 0.22; }
      }
      const nk = chainOf(rig, 'nk', 3);
      for (let i = 0; i < 3; i++) nk[i].rotation.x += rear * 0.16;
      b.jaw.rotation.x += 0.3 * (w.roar + w.attack * 0.5);
    }
    const mantle = sat(w.roar + w.cast + w.attack * 0.7) * (1 - air);
    const fold = sat((1 - air) * (1 - mantle * 0.85) + w.die * (1 - A.die * 0.3)) * (w.sleep > 0.5 ? 1 : 1);
    const amp = (0.62 + 0.2 * sat(A.climb / 5)) * air + 0.25 * mantle;
    poseWings(rig, 'w', sat(fold), air > 0.01 ? ph : t * 5, amp * live + 0.02 * Math.sin(t * 1.3) * w.idle, { dihedral: 0.1 + 0.25 * mantle, twist: 0.3, lag: 0.85 });
  },
};
