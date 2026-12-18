// HARPY — a gaunt bird-woman: a hag's face and wild hair on a vulture's hunched, feathered body, wings where arms
// should be, scaled shanks and hooked talons. Flies raggedly in flocks; swoops feet-first, screeching.
import { R } from './builder.js';
import { featherWing, poseWings, plumage } from './wings.js';
import { talons } from './beast.js';
import { organic, mix, humanHead } from './humanoid.js';
import { TAU, ss, win, wob, sat, cyclePh } from './anim.js';

const ATTACK_T = 1.3;

export default {
  materials: {
    skin: { lib: 'skin', rough: 0.7 }, feather: { lib: 'feather', side: 2, rough: 0.7 }, hair: { lib: 'fur', side: 2, rough: 0.7 },
    scale: { lib: 'scales', rough: 0.55, metal: 0 }, horn: { lib: 'bone', rough: 0.4 }, eye: { kind: 'glow', boost: 1.2 },
  },
  build(rb, def) {
    const H = def.height, u = H / 1.6;
    rb.uvScale = 2;
    rb.bone('root', null, 0, 0, 0);
    rb.bone('body', 'root', 0, 0.74 * u, 0);
    rb.bone('chest', 'body', 0, 0.98 * u, 0.02 * u);
    rb.bone('neck', 'chest', 0, 1.26 * u, 0.04 * u);
    rb.bone('head', 'neck', 0, 1.36 * u, 0.06 * u);
    rb.bone('jaw', 'head', 0, 1.4 * u, 0.09 * u);
    rb.bone('tail', 'body', 0, 0.7 * u, -0.1 * u);
    rb.bone2('th', 'body', 0.1 * u, 0.72 * u, 0.0); rb.bone2('sh', 'thL', 0.11 * u, 0.42 * u, 0.07 * u); rb.bone2('ft', 'shL', 0.11 * u, 0.09 * u, -0.01 * u);
    const grey = def.color, pale = def.accent, dark = mix(def.color, 0x1a1512, 0.6), skinC = mix(0xa89886, def.accent, 0.4), rust = mix(def.color, 0x6a3a22, 0.4);
    const skinFn = organic({ dark: 0.55, light: 1.05, mottle: 0.12, freq: 7 });
    // torso: gaunt bare breast and shoulders above, feathered below
    rb.tube('skin', [R(0, 0.6 * u, -0.01 * u, 0.09 * u, 0.085 * u, 'body', dark), R(0, 0.74 * u, 0, 0.125 * u, 0.11 * u, 'body', grey), R(0, 0.92 * u, 0.02 * u, 0.105 * u, 0.09 * u, 'chest', mix(grey, skinC, 0.5)), R(0, 1.1 * u, 0.03 * u, 0.135 * u, 0.1 * u, 'chest', skinC),
      R(0, 1.22 * u, 0.03 * u, 0.13 * u, 0.08 * u, 'chest', skinC), R(0, 1.28 * u, 0.04 * u, 0.045 * u, 0.045 * u, 'neck', skinC), R(0, 1.38 * u, 0.06 * u, 0.04 * u, 0.04 * u, 'head', skinC)], { colFn: skinFn, seg: 10, sub: 3, up: [0, 0, 1], capB: 'flat' });
    rb.sym(() => rb.ball('skin', [0.055 * u, 1.08 * u, 0.1 * u], [0.055 * u, 0.05 * u, 0.04 * u], 'chest', { col: skinC, colFn: skinFn, seg: 7, rings: 4 }));
    for (let i = 0; i < 4; i++) rb.tube('skin', [R(-0.1 * u, (1.0 - i * 0.045) * u, 0.07 * u, 0.008 * u, null, 'chest'), R(0, (0.985 - i * 0.045) * u, 0.115 * u - i * 0.004 * u, 0.01 * u, null, 'chest'), R(0.1 * u, (1.0 - i * 0.045) * u, 0.07 * u, 0.008 * u, null, 'chest')], { col: mix(skinC, 0xffffff, 0.12), seg: 4, sub: 2, fixed: true }); // ribs
    plumage(rb, 'feather', { path: [[0, 1.0 * u, 0.02 * u, 0.11 * u, 0.095 * u, 'chest'], [0, 0.76 * u, 0, 0.13 * u, 0.115 * u, 'body'], [0, 0.56 * u, -0.03 * u, 0.09 * u, 0.09 * u, 'body']], up: [0, 0, 1], rows: 5, per: 11, len: 1.5, wid: 0.75,
      col: (t) => mix(grey, dark, t * 0.6), tip: (t, a) => mix(pale, rust, 0.5 + 0.5 * Math.sin(a * 5)), skip: (t, a) => t < 0.3 && Math.sin(a) > 0.4 });
    // ruff of pale down at the base of the neck, vulture-fashion
    plumage(rb, 'feather', { path: [[0, 1.27 * u, 0.035 * u, 0.06 * u, 0.06 * u, 'neck'], [0, 1.18 * u, 0.03 * u, 0.12 * u, 0.085 * u, 'chest']], up: [0, 0, 1], rows: 2, per: 12, len: 1.1, wid: 0.6, lift: 0.7, col: () => pale, tip: () => mix(pale, grey, 0.5) });
    // head: a hag's face, hooked nose, ember-yellow eyes, wild hair
    rb.at([0, 1.36 * u, 0.06 * u], [0.1, 0, 0], () => humanHead(rb, { head: 'head', jaw: 'jaw', slot: 'skin', col: skinC, colFn: skinFn, r: 0.098 * u, brow: 1, nose: 1.5, gaunt: 1, ears: false,
      eye: { slot: 'eye', col: [1.6, 1.2, 0.2], r: 0.11 }, hair: { slot: 'hair', col: 0x1c1816, tip: 0x5a5048, long: 0.42 * u, bone: 'neck', n: 8 }, lipCol: 0x2a1614 }));
    // wings in place of arms
    const span = 1.55 * u, chord = 0.5 * u;
    rb.sym(() => featherWing(rb, { prefix: 'w', parent: 'chest', root: [0.14 * u, 1.2 * u, 0.0], span, chord, slot: 'feather', nSec: 8, nPri: 8,
      cols: { base: grey, mid: mix(grey, dark, 0.5), tip: dark, covert: mix(grey, rust, 0.35), covertTip: mix(grey, pale, 0.3) } }));
    // legs: feathered thighs, scaled shanks, talons
    rb.sym(() => {
      rb.tube('skin', [R(0.09 * u, 0.74 * u, 0, 0.07 * u, 0.08 * u, ['body', 'thL', 0.5], grey), R(0.105 * u, 0.58 * u, 0.04 * u, 0.065 * u, 0.075 * u, 'thL', grey), R(0.11 * u, 0.42 * u, 0.07 * u, 0.036 * u, null, ['thL', 'shL', 0.5], dark)], { seg: 7, sub: 2, up: [0, 0, 1], colFn: skinFn });
      plumage(rb, 'feather', { path: [[0.1 * u, 0.72 * u, 0.01 * u, 0.075 * u, 0.085 * u, 'thL'], [0.11 * u, 0.46 * u, 0.065 * u, 0.045 * u, 0.05 * u, 'thL']], up: [0, 0, 1], rows: 3, per: 8, len: 1.7, wid: 0.9, col: () => grey, tip: () => dark });
      rb.tube('scale', [R(0.11 * u, 0.42 * u, 0.07 * u, 0.026 * u, null, 'shL'), R(0.11 * u, 0.25 * u, 0.03 * u, 0.02 * u, null, 'shL'), R(0.11 * u, 0.09 * u, -0.01 * u, 0.022 * u, null, ['shL', 'ftL', 0.5])], { col: 0x8a7a4a, seg: 6, sub: 2, up: [0, 0, 1], colFn: (c, i) => { c.multiplyScalar(0.75 + 0.3 * Math.abs(Math.sin(i.t * 30))); } });
      talons(rb, 'scale', 0.11 * u, 0.09 * u, -0.01 * u, 0.05 * u, ['shL', 'ftL'], 0x8a7a4a, 'horn', 0x14100e);
    });
    // tail fan
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.2; rb.vane('feather', [Math.sin(a) * 0.04 * u, 0.66 * u, -0.1 * u], [Math.sin(a) * 0.75, -0.45, -Math.cos(a) * 0.8], 0.46 * u * (1 - Math.abs(i - 3) * 0.05), 0.11 * u, [Math.cos(a), 0, Math.sin(a) * 0.6], 'tail', { col: grey, tip: dark, curl: -0.05 }); }
    return { anchor: 'head', anchorOff: [0, 0.1 * u, 0.1 * u], ringR: H * 0.5, shadowR: H * 1.0, stride: [H * 0.5, H * 3.5], dieTime: 2.2, headH: H, blend: 6, fadeTime: 2 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, live = 1 - w.die, air = Math.max(A.airborne, w.fly) * (1 - w.sleep);
    const grounded = 1 - air;
    // hunched vulture stance on the ground; stretched nearly level in the air
    const br = Math.sin(t * 2.1 + sd * 9) * live;
    b.chest.rotation.x += 0.38 * grounded + 0.02 * br; b.neck.rotation.x -= 0.12 * grounded; b.head.rotation.x -= 0.2 * grounded;
    b.body.rotation.x += 1.05 * air; b.neck.rotation.x -= 0.45 * air; b.head.rotation.x -= 0.5 * air;
    // jerky, bird-like head: holds still, then snaps to a new angle
    const snap = Math.floor(t * 1.3 + sd * 10), hy = (Math.sin(snap * 12.9898 + sd * 40) * 0.6) * w.idle, hz = Math.sin(snap * 7.233 + sd * 13) * 0.25 * w.idle;
    b.neck.rotation.y += A.lookYaw * 0.5 * live + hy * 0.4; b.head.rotation.y += A.lookYaw * 0.5 * live + hy * 0.6; b.head.rotation.z += hz; b.head.rotation.x -= A.lookPitch * 0.6 * live;
    b.jaw.rotation.x += 0.05 + 0.25 * Math.max(0, Math.sin(t * 5 + sd * 20) - 0.6) * live;
    b.tail.rotation.x += 0.2 * Math.sin(t * 1.7 + sd) * live * 0.3 - 0.35 * air;
    // ground gait: an ungainly hopping strut
    const loc = sat(w.walk + w.run) * grounded;
    if (loc > 0.001) {
      const ph = A.cyc * TAU, sw = Math.sin(ph);
      b.body.position.y += 0.05 * Math.abs(sw) * loc; b.body.rotation.z += 0.08 * sw * loc; b.chest.rotation.x += 0.1 * loc;
      b.thL.rotation.x -= 0.5 * sw * loc; b.thR.rotation.x += 0.5 * sw * loc; b.shL.rotation.x += 0.6 * Math.max(0, Math.cos(ph)) * loc; b.shR.rotation.x += 0.6 * Math.max(0, -Math.cos(ph)) * loc;
      b.head.rotation.x += 0.15 * Math.sin(ph * 2) * loc;
    }
    // crouch on the perch
    b.body.position.y -= 0.12 * grounded * (1 + w.sleep); b.thL.rotation.x -= 0.5 * grounded; b.thR.rotation.x -= 0.5 * grounded; b.shL.rotation.x += 0.95 * grounded; b.shR.rotation.x += 0.95 * grounded; b.ftL.rotation.x -= 0.45 * grounded; b.ftR.rotation.x -= 0.45 * grounded;
    // flight: legs trail, ragged uneven beats
    const flapHz = 2.6 + 0.5 * Math.sin(sd * 30) + 0.8 * sat(A.climb / 4), ph = cyclePh(A, 'flapPh', flapHz) * TAU + sd * 20;
    let amp = (0.62 + 0.2 * wob(t * 1.1, sd)) * air, fold = grounded, legsFwd = 0, mantle = 0;
    b.thL.rotation.x += 0.75 * air; b.thR.rotation.x += 0.75 * air; b.shL.rotation.x += 0.5 * air; b.shR.rotation.x += 0.5 * air; b.ftL.rotation.x += 0.7 * air; b.ftR.rotation.x += 0.7 * air;
    A.rootY += -Math.sin(ph - 0.4) * 0.07 * air * live; A.rootRoll += 0.1 * wob(t * 0.9, sd + 3) * air;
    if (w.attack > 0.001) { // the swoop: wings thrown up and back, talons thrust forward
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, reach = win(p, 0.15, 0.38, 0.6, 0.85);
      legsFwd = k * reach; mantle = k * reach;
      b.body.rotation.x -= 0.9 * k * reach * (air > 0.3 ? 1 : 0.3); b.jaw.rotation.x += 0.5 * k * reach; b.head.rotation.x += 0.4 * k * reach * air;
      b.body.position.y += 0.25 * k * reach * grounded;
    }
    const scr = sat(w.roar + w.cast);
    if (scr > 0.001) { mantle = Math.max(mantle, scr); b.jaw.rotation.x += 0.6 * scr; b.neck.rotation.x += 0.3 * scr; b.head.rotation.x -= 0.2 * scr + 0.03 * Math.sin(t * 40) * scr; b.chest.rotation.x += 0.15 * scr * grounded; }
    b.thL.rotation.x -= 1.7 * legsFwd; b.thR.rotation.x -= 1.7 * legsFwd; b.shL.rotation.x -= 0.4 * legsFwd; b.shR.rotation.x -= 0.4 * legsFwd; b.ftL.rotation.x -= 0.9 * legsFwd; b.ftR.rotation.x -= 0.9 * legsFwd;
    if (w.sleep > 0.001) { b.head.rotation.y += 1.2 * w.sleep; b.head.rotation.x += 0.5 * w.sleep; b.neck.rotation.x += 0.3 * w.sleep; }
    if (w.die > 0.001) { // wings fail: a limp, tumbling fall, then a heap of feathers
      const d = A.die, k = w.die;
      b.body.rotation.x += k * (0.6 * ss(0, 0.5, d) * grounded + 0.3 * air); b.body.position.y -= k * ss(0.1, 0.7, d) * 0.5 * grounded;
      b.neck.rotation.x += 0.5 * k * d; b.head.rotation.z += 0.5 * k * d; b.jaw.rotation.x += 0.3 * k;
      b.thL.rotation.x -= 0.6 * k * d * grounded; b.thR.rotation.x -= 0.9 * k * d * grounded;
      A.rootRoll += k * air * Math.sin(t * 5) * 0.9; A.rootPitch += k * air * 0.5;
      amp *= 1 - k; fold = Math.max(fold, 0.45 * k);
    }
    fold = sat(fold * (1 - mantle * 0.8));
    if (mantle > 0) { rig.b.w0L.rotation.y = -0.35 * mantle * air; rig.b.w0R.rotation.y = 0.35 * mantle * air; }
    poseWings(rig, 'w', fold, ph, amp * live * (1 - mantle * 0.6) + 0.03 * Math.sin(t * 1.3 + sd * 7) * w.idle, { dihedral: 0.08 + 0.55 * mantle, twist: 0.35, lag: 1.0, droop: 0.25, pitch: -1.25 * fold });
  },
};
