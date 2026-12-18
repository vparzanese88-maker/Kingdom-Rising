// PHOENIX — the undying firebird: crimson-to-gold plumage that glows from within, a crest and wing edges of
// living flame, three long tail streamers ending in burning eyes, sparks trailing wherever it flies.
// "die" burns it down to a mound of embers (the sim may relight it).
import { R, lerp } from './builder.js';
import { featherWing, poseWings, plumage } from './wings.js';
import { talons, birdHead } from './beast.js';
import { mix } from './humanoid.js';
import { TAU, ss, win, wob, sat, wave, chainOf, cyclePh } from './anim.js';
import * as THREE from 'three';

const ATTACK_T = 1.6, TAILS = ['ta', 'tb', 'tc'], TN = 5, _v = new THREE.Vector3();

export default {
  materials: {
    plume: { lib: 'feather', side: 2, rough: 0.55, emissive: 0xff5a14, emissiveIntensity: 0.55 }, body: { lib: 'feather', rough: 0.6, emissive: 0xff4a10, emissiveIntensity: 0.5 },
    horn: { lib: 'gold', rough: 0.35, metal: 0.6, emissive: 0xffa030, emissiveIntensity: 0.3 }, eye: { kind: 'glow', boost: 1.8 }, core: { kind: 'glow', boost: 1.25 },
    flame: { kind: 'flame', side: 2, boost: 1.1 }, pupil: { lib: 'obsidian', rough: 0.1 },
  },
  build(rb, def) {
    const u = def.height / 3.0;
    rb.uvScale = 1.2;
    const crimson = mix(def.color, 0x8a1408, 0.55), orange = def.color, gold = def.accent, white = mix(def.accent, 0xffffff, 0.5);
    rb.bone('root', null, 0, 0, 0);
    rb.bone('body', 'root', 0, 1.1 * u, 0);
    rb.bone('chest', 'body', 0, 1.2 * u, 0.3 * u);
    const NK = [[0, 1.36 * u, 0.5 * u], [0, 1.7 * u, 0.7 * u], [0, 2.02 * u, 0.72 * u], [0, 2.3 * u, 0.62 * u], [0, 2.5 * u, 0.64 * u]];
    for (let i = 0; i < 4; i++) rb.bone('nk' + i, i ? 'nk' + (i - 1) : 'chest', NK[i][0], NK[i][1], NK[i][2]);
    rb.bone('head', 'nk3', NK[4][0], NK[4][1], NK[4][2]);
    rb.bone2('lg0', 'body', 0.15 * u, 0.98 * u, 0.02 * u); rb.bone2('lg1', 'lg0L', 0.16 * u, 0.62 * u, 0.16 * u); rb.bone2('lg2', 'lg1L', 0.16 * u, 0.12 * u, 0.0);
    rb.bone('ash', 'root', 0, 0, 0);
    // body and neck
    const hot = (c, i) => { c.multiplyScalar(0.7 + 0.45 * (i.ny * 0.5 + 0.5)); };
    rb.tube('body', [R(0, 0.98 * u, -0.62 * u, 0.1 * u, 0.1 * u, 'body', crimson), R(0, 1.08 * u, -0.3 * u, 0.25 * u, 0.24 * u, 'body', crimson), R(0, 1.14 * u, 0.1 * u, 0.3 * u, 0.3 * u, 'body', orange),
      R(0, 1.22 * u, 0.4 * u, 0.24 * u, 0.27 * u, 'chest', orange), R(0, 1.36 * u, 0.52 * u, 0.15 * u, 0.17 * u, 'chest', gold)], { colFn: hot, seg: 12, sub: 3, up: [0, 1, 0] });
    rb.tube('body', NK.map((p, i) => R(p[0], p[1], p[2], lerp(0.13, 0.07, i / 4) * u, null, i === 4 ? 'head' : 'nk' + i, mix(orange, gold, i / 4))), { colFn: hot, seg: 8, sub: 3, up: [0, 0, 1], capA: 'round', capB: 'flat' });
    rb.ball('core', [0, 1.1 * u, 0.36 * u], [0.17 * u, 0.2 * u, 0.14 * u], 'chest', { col: [1.5, 0.75, 0.2], seg: 8, rings: 5 }); // the furnace heart showing through the breast
    plumage(rb, 'plume', { path: [[0, 1.3 * u, 0.5 * u, 0.2 * u, 0.22 * u, 'chest'], [0, 1.16 * u, 0.1 * u, 0.31 * u, 0.31 * u, 'body'], [0, 1.06 * u, -0.35 * u, 0.24 * u, 0.23 * u, 'body'], [0, 0.98 * u, -0.6 * u, 0.12 * u, 0.12 * u, 'body']], up: [0, 1, 0], rows: 7, per: 14, len: 1.25, wid: 0.62,
      col: (t) => mix(orange, crimson, t), tip: (t, a) => mix(gold, orange, 0.3 + 0.3 * Math.sin(a * 7 + t * 9)), skip: (t, a) => t < 0.35 && Math.sin(a) < -0.55 });
    plumage(rb, 'plume', { path: NK.slice().reverse().map((p, i) => [p[0], p[1], p[2], lerp(0.075, 0.14, i / 4) * u, lerp(0.075, 0.14, i / 4) * u, i === 0 ? 'head' : 'nk' + (4 - i)]), up: [0, 0, 1], rows: 7, per: 9, len: 1.6, wid: 0.9, col: (t) => mix(gold, orange, t), tip: () => white });
    // head, golden beak, crest of flame
    const r = 0.115 * u;
    rb.at(NK[4], [0.25, 0, 0], () => {
      birdHead(rb, { head: 'head', jaw: 'jaw', slot: 'body', col: gold, faceCol: white, r, beak: { slot: 'horn', col: 0xe8b040, cere: 0xffd070, tip: 0x8a5a18, len: r * 1.5 }, eye: { slot: 'eye', col: [2.2, 1.8, 0.9], pupilSlot: 'pupil' }, crown: orange });
      rb.boneAt('crest', 'head', 0, r * 0.8, -r * 0.2);
      for (let i = 0; i < 7; i++) {
        const a = (i - 3) * 0.2, len = r * (3.4 - Math.abs(i - 3) * 0.5);
        rb.vane('plume', [Math.sin(a) * r * 0.3, r * 0.85, -r * 0.2], [Math.sin(a) * 0.5, 0.75, -0.6], len, r * 0.5, [1, 0, 0], ['head', 'crest', 0.7], { col: gold, tip: orange, pointed: 1, curl: -0.25, boneFn: (t) => (t < 0.3 ? 'head' : 'crest') });
        rb.vane('flame', [Math.sin(a) * r * 0.3, r * 1.2, -r * 0.5], [Math.sin(a) * 0.5, 0.8, -0.55], len * 1.25, r * 0.7, [1, 0, 0], 'crest', { col: [1.4, 0.7, 0.15], tip: [1.0, 0.15, 0.0], a: 0.7, aTip: 0, pointed: 1, curl: -0.3 });
      }
    });
    // wings: crimson shoulders burning out to gold tips, a rim of flame along the trailing edge
    const span = 3.3 * u, chord = 1.02 * u, wr = [0.2 * u, 1.38 * u, 0.3 * u];
    rb.sym(() => {
      featherWing(rb, { prefix: 'w', parent: 'chest', root: wr, span, chord, slot: 'plume', nSec: 12, nPri: 10, cols: { base: crimson, mid: orange, tip: gold, covert: mix(crimson, orange, 0.5), covertTip: gold } });
      for (let i = 0; i < 12; i++) {
        const t = i / 11, xf = lerp(0.1, 0.98, t), th = xf > 0.6 ? (xf - 0.6) * 2.6 : 0;
        rb.vane('flame', [wr[0] + span * Math.min(xf, 0.75), wr[1] - 0.02 * u, wr[2] - chord * (0.55 + 0.25 * Math.sin(t * 3)) * Math.cos(th)], [Math.sin(th) * 0.9 + 0.1, 0, -Math.cos(th)], chord * (0.75 + 0.3 * Math.sin(i * 2.3)), chord * 0.3, [Math.cos(th), 0.1, Math.sin(th)], xf < 0.3 ? 'w0L' : xf < 0.58 ? 'w1L' : 'w2L',
          { col: [1.3, 0.6, 0.1], tip: [0.9, 0.1, 0.0], a: 0.55, aTip: 0, pointed: 1 });
      }
      // legs
      rb.tube('body', [R(0.13 * u, 1.02 * u, 0, 0.11 * u, 0.13 * u, ['body', 'lg0L', 0.5], crimson), R(0.155 * u, 0.82 * u, 0.08 * u, 0.09 * u, 0.1 * u, 'lg0L', crimson), R(0.16 * u, 0.62 * u, 0.16 * u, 0.045 * u, null, ['lg0L', 'lg1L', 0.5], orange)], { seg: 7, sub: 2, up: [0, 0, 1], colFn: hot });
      plumage(rb, 'plume', { path: [[0.14 * u, 1.0 * u, 0.02 * u, 0.11 * u, 0.13 * u, 'lg0L'], [0.16 * u, 0.66 * u, 0.15 * u, 0.06 * u, 0.06 * u, 'lg0L']], up: [0, 0, 1], rows: 3, per: 8, len: 1.6, wid: 0.9, col: () => crimson, tip: () => orange });
      rb.tube('horn', [R(0.16 * u, 0.62 * u, 0.16 * u, 0.032 * u, null, 'lg1L'), R(0.16 * u, 0.36 * u, 0.07 * u, 0.025 * u, null, 'lg1L'), R(0.16 * u, 0.12 * u, 0, 0.028 * u, null, ['lg1L', 'lg2L', 0.5])], { col: 0xd9a030, seg: 6, sub: 2, up: [0, 0, 1] });
      talons(rb, 'horn', 0.16 * u, 0.12 * u, 0, 0.07 * u, ['lg1L', 'lg2L'], 0xd9a030, 'horn', 0x5a3a10);
    });
    // tail: a fan of coverts and three long streamers, each ending in a burning "eye"
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.17; rb.vane('plume', [Math.sin(a) * 0.08 * u, 1.0 * u, -0.55 * u], [Math.sin(a), -0.18, -Math.cos(a)], 0.95 * u, 0.2 * u, [Math.cos(a), 0, Math.sin(a)], 'body', { col: crimson, tip: orange, curl: 0.04 }); }
    TAILS.forEach((nm, k) => {
      const sx = (k - 1) * 0.09 * u, yaw = (k - 1) * 0.16, len = (k === 1 ? 3.4 : 2.9) * u, p0 = [sx, 1.0 * u, -0.6 * u];
      const at = (t) => [p0[0] + Math.sin(yaw) * len * t, p0[1] - len * t * 0.22 - len * 0.1 * t * t, p0[2] - Math.cos(yaw) * len * t];
      for (let i = 0; i < TN; i++) { const p = at(i / TN); rb.bone(nm + i, i ? nm + (i - 1) : 'body', p[0], p[1], p[2]); }
      const bn = (t) => nm + Math.min(TN - 1, Math.floor(t * TN));
      const st = [], fl = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, p = at(t), wdt = 0.075 * u * (0.5 + Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * 0.8) * (t > 0.9 ? 1.5 : 1), c = Math.cos(yaw), s = Math.sin(yaw);
        st.push({ l: [p[0] + c * wdt, p[1], p[2] - s * wdt], r: [p[0] - c * wdt, p[1], p[2] + s * wdt], bone: bn(t), col: mix(orange, gold, t), a: 1 });
        fl.push({ l: [p[0] + c * wdt * 2.6, p[1] - 0.01 * u, p[2] - s * wdt * 2.6], r: [p[0] - c * wdt * 2.6, p[1] - 0.01 * u, p[2] + s * wdt * 2.6], bone: bn(t), col: t < 0.6 ? [1.1, 0.35, 0.03] : [1.4, 0.7, 0.12], a: 0.42 * Math.sin(t * Math.PI * 0.9) + 0.1 * t });
      }
      rb.ribbon('plume', st, {}); rb.ribbon('flame', fl, { mid: 1 });
      // barbs along the shaft
      for (let i = 1; i < 11; i++) { const t = i / 11, p = at(t); for (const sgn of [-1, 1]) rb.vane('plume', p, [sgn * 0.75, -0.1, -0.66], 0.3 * u, 0.09 * u, [0, 0.15, -1], bn(t), { col: mix(orange, gold, t), tip: crimson, pointed: 1 }); }
      const e = at(1);
      rb.ball('plume', [e[0], e[1], e[2] - 0.08 * u], [0.17 * u, 0.02 * u, 0.24 * u], nm + (TN - 1), { col: gold, seg: 8, rings: 4 });
      rb.ball('eye', [e[0], e[1] + 0.012 * u, e[2] - 0.08 * u], [0.085 * u, 0.02 * u, 0.12 * u], nm + (TN - 1), { col: [2.0, 1.3, 0.4], seg: 7, rings: 4 });
      rb.ball('core', [e[0], e[1] + 0.02 * u, e[2] - 0.08 * u], [0.04 * u, 0.02 * u, 0.06 * u], nm + (TN - 1), { col: [0.5, 0.05, 0.02], seg: 6, rings: 3 });
    });
    // ember mound left by the burning (scaled up from nothing during "die")
    rb.ball('core', [0, 0.1 * u, 0], [0.75 * u, 0.24 * u, 0.7 * u], 'ash', { col: [0.75, 0.2, 0.03], seg: 10, rings: 5, noise: 0.07 * u, noiseFreq: 3 / u, facet: true, colFn: (c, i) => { const k = Math.abs(Math.sin(i.x * 9 / u + i.z * 7 / u)) * Math.abs(Math.sin(i.z * 11 / u - i.y * 5)); c.multiplyScalar(0.12 + 1.7 * k * k); } });
    return { anchor: 'head', anchorOff: [0, 0, r * 2.4], ringR: def.height * 0.5, shadowR: def.height * 1.4, stride: [def.height * 0.6, def.height * 5], dieTime: 3.4, linger: 3, fadeTime: 3, headH: def.height * 0.9, blend: 4 };
  },

  animate(rig, A) {
    const b = rig.b, w = A.w, t = A.t, sd = A.seed, live = 1 - w.die, air = Math.max(A.airborne, w.fly) * (1 - w.sleep), grounded = 1 - air;
    const nk = chainOf(rig, 'nk', 4);
    // the inner fire gutters as it burns down
    A.glow = 1 - 0.85 * w.die * ss(0.3, 1, A.die);
    const br = Math.sin(t * 1.6) * live;
    b.chest.scale.setScalar(1 + 0.02 * br);
    // neck: proud S on the ground, stretched forward in flight; head tracks
    const ly = A.lookYaw * live, lp = A.lookPitch * live, drift = wob(t * 0.35, sd) * 0.3 * w.idle;
    for (let i = 0; i < 4; i++) { nk[i].rotation.y += (ly + drift) * 0.2; nk[i].rotation.x += (i < 2 ? 0.38 : 0.05) * air - lp * 0.12 + 0.02 * br; }
    b.head.rotation.x += -0.25 * air - lp * 0.4 + 0.06 * Math.sin(t * 0.6 + sd) * w.idle; b.head.rotation.y += (ly + drift) * 0.3; b.head.rotation.z += 0.15 * wob(t * 0.5, sd + 2) * w.idle;
    b.crest.rotation.x += 0.12 * Math.sin(t * 3.1) + 0.5 * air - 0.4 * sat(w.roar + w.cast); b.crest.rotation.z += 0.08 * Math.sin(t * 4.3);
    b.jaw.rotation.x += 0.04;
    // legs: stride on the ground, tucked up in flight
    const loc = sat(w.walk + w.run) * grounded, ph = A.cyc * TAU;
    if (loc > 0.001) {
      const sw = Math.sin(ph);
      b.lg0L.rotation.x -= 0.45 * sw * loc; b.lg0R.rotation.x += 0.45 * sw * loc; b.lg1L.rotation.x += 0.7 * Math.max(0, Math.cos(ph)) * loc; b.lg1R.rotation.x += 0.7 * Math.max(0, -Math.cos(ph)) * loc;
      b.body.position.y += 0.04 * Math.abs(sw) * loc; b.body.rotation.z += 0.04 * sw * loc; nk[1].rotation.x += 0.1 * Math.sin(ph * 2) * loc;
    }
    b.lg0L.rotation.x += 0.9 * air; b.lg0R.rotation.x += 0.9 * air; b.lg1L.rotation.x += 0.9 * air; b.lg1R.rotation.x += 0.9 * air; b.lg2L.rotation.x += 0.8 * air; b.lg2R.rotation.x += 0.8 * air;
    b.body.rotation.x += 0.12 * air - 0.22 * grounded; nk[0].rotation.x += 0.2 * grounded;
    // tail streamers: long travelling waves, lifted and spread in flight
    for (let k = 0; k < 3; k++) {
      const ch = chainOf(rig, TAILS[k], TN);
      wave(ch, t + k * 0.7, 0.07 * live, 1.7, 0.75, 'x', 1.25, 0.05 * grounded - 0.03 * air);
      wave(ch, t + k * 1.3 + sd, 0.06 * live, 1.2, 0.6, 'y', 1.2, (k - 1) * 0.05 * air);
      ch[0].rotation.x += 0.2 * grounded;
    }
    // wings
    const flapHz = 0.95 + 0.5 * sat(A.climb / 6), wp = cyclePh(A, 'flapPh', flapHz) * TAU;
    let fold = grounded, amp = (0.5 + 0.25 * sat(A.climb / 5)) * air, mantle = 0;
    A.rootY += -Math.sin(wp - 0.5) * 0.16 * air * live;
    if (w.attack > 0.001) { // stoop: wings swept half back, talons out, then a buffet of flame
      const k = w.attack * live, p = (A.at % ATTACK_T) / ATTACK_T, dive = win(p, 0.05, 0.25, 0.45, 0.6), hit = win(p, 0.45, 0.58, 0.7, 0.95);
      fold = Math.max(fold * (1 - hit), 0.45 * k * dive * air); mantle = k * hit;
      A.rootPitch += 0.5 * k * dive * air - 0.4 * k * hit * air;
      b.lg0L.rotation.x -= 1.8 * k * hit; b.lg0R.rotation.x -= 1.8 * k * hit; b.lg1L.rotation.x -= 0.6 * k * hit; b.lg1R.rotation.x -= 0.6 * k * hit; b.lg2L.rotation.x -= 0.9 * k * hit; b.lg2R.rotation.x -= 0.9 * k * hit;
      b.jaw.rotation.x += 0.5 * k * hit; b.body.rotation.x -= 0.5 * k * hit * grounded;
    }
    const cry = sat(w.roar + w.cast);
    if (cry > 0.001) { // wings flung wide, head thrown back, a pillar of sparks (see fx)
      mantle = Math.max(mantle, cry); b.body.rotation.x -= 0.35 * cry; for (let i = 0; i < 4; i++) nk[i].rotation.x -= 0.14 * cry; b.head.rotation.x -= 0.3 * cry; b.jaw.rotation.x += 0.6 * cry;
    }
    if (w.sleep > 0.001) { for (let i = 0; i < 4; i++) { nk[i].rotation.x += 0.1 * w.sleep; nk[i].rotation.y += 0.55 * w.sleep; } b.head.rotation.x += 0.5 * w.sleep; b.lg0L.rotation.x -= 0.9 * w.sleep; b.lg0R.rotation.x -= 0.9 * w.sleep; b.lg1L.rotation.x += 1.8 * w.sleep; b.lg1R.rotation.x += 1.8 * w.sleep; b.lg2L.rotation.x -= 0.9 * w.sleep; b.lg2R.rotation.x -= 0.9 * w.sleep; b.body.position.y -= 0.36 * w.sleep * b.body.userData.ry; }
    // die: the fire turns on itself — the bird folds inward, shrinks and leaves a mound of embers
    let ash = 0.001;
    if (w.die > 0.001) {
      const d = A.die, k = w.die, curl = ss(0, 0.45, d), burn = ss(0.3, 0.9, d);
      for (let i = 0; i < 4; i++) nk[i].rotation.x += 0.45 * k * curl;
      b.body.rotation.x += 0.3 * k * curl; fold = Math.max(fold, k * curl * 0.9); amp *= 1 - k;
      const sc = 1 - 0.97 * k * burn;
      b.body.scale.setScalar(sc); b.body.position.y -= k * burn * b.body.userData.ry * 0.85;
      ash = Math.max(0.001, k * ss(0.35, 0.85, d));
    }
    b.ash.scale.set(ash, Math.max(0.001, ash * (0.9 + 0.1 * Math.sin(t * 3))), ash);
    fold = sat(fold * (1 - mantle));
    poseWings(rig, 'w', fold, wp, amp * live + 0.25 * mantle * Math.sin(t * 5) + 0.02 * Math.sin(t * 1.2) * w.idle, { dihedral: 0.1 + 0.5 * mantle, twist: 0.3, lag: 0.95, droop: 1.0 });
  },

  fx(rig, A, fx) {
    const b = rig.b, w = A.w, s = A.scale, air = Math.max(A.airborne, w.fly);
    const burn = w.die * ss(0.1, 0.8, A.die), heat = Math.max(0, A.glow);
    // sparks shed from tail and wingtips (thicker in flight), a fountain on the cry, a storm as it burns down
    let n = A.dt * ((6 + 16 * air + 60 * sat(w.roar + w.cast) + 30 * w.attack) * heat * (1 - w.die) + 140 * burn * (1 - ss(0.9, 1, A.die)) + (w.die > 0.5 && A.die >= 1 ? 3 : 0));
    const src = rig._src || (rig._src = [b.ta4, b.tb4, b.tc4, b.ta2, b.tc2, b.w2L, b.w2R, b.crest, b.body]);
    while (n > 0) {
      if (n < 1 && Math.random() > n) break;
      n -= 1;
      const bone = burn > 0.05 || w.die > 0.5 ? b.ash : src[(Math.random() * src.length) | 0], rr = bone === b.ash ? 0.6 : 0.25;
      fx.world(bone, _v, (Math.random() - 0.5) * rr, Math.random() * 0.3, (Math.random() - 0.5) * rr);
      const up = (0.6 + Math.random() * 1.6 + 3 * sat(w.roar + w.cast) + 2.5 * burn) * s;
      fx.sparks.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 1.2 * s, up, (Math.random() - 0.5) * 1.2 * s, 0.8 + Math.random() * 1.4, (0.07 + Math.random() * 0.1) * s, 1.5, 0.55 + Math.random() * 0.35, 0.1, -0.5 * s, 0.6);
    }
  },
};
