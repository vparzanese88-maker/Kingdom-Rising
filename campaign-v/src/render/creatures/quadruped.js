// Shared four-legged foundation: skeleton, trunk + neck + leg skins and the gait animator
// (walk, trot/gallop, idle, sleep, roar, die). Pegasus, centaur, gryphon, cerberus and chimera build on it.
import { R, lerp } from './builder.js';
import { TAU, sat, ss, wob, wave, chainOf } from './anim.js';

/**
 * Normalise a quadruped spec. Hs = height at the withers, L = shoulder–hip length. Sizes in metres.
 * o: {chest:[w,h], barrel:[w,h], hip:[w,h] (half extents), legX:[front,hind], neck:{len, ang, r0:[w,h], r1:[w,h], n}, tail:{len, n, droop, r},
 *     legF:{sh,el,fo,ca,cn,fe}, legH:{th,st,ga,ho,cn,fe} radii}
 */
export function quadSpec(Hs, L, o) {
  const Q = { Hs, L, ...o };
  Q.chestY = o.chestY || Hs * 0.8; Q.hipY = o.hipY || Hs * 0.83; Q.bellyY = o.bellyY || Hs * 0.76;
  const fx = Q.legX[0], hx = Q.legX[1], zf = L / 2, zh = -L / 2;
  Q.j = {
    fS: [fx, Q.chestY - Q.chest[1] * 0.1, zf - 0.02 * L], fE: [fx, Hs * 0.56, zf - 0.09 * L], fC: [fx, Hs * 0.3, zf - 0.04 * L], fF: [fx, Hs * 0.085, zf - 0.045 * L],
    hH: [hx, Q.hipY - Q.hip[1] * 0.15, zh], hK: [hx, Hs * 0.54, zh + 0.11 * L], hO: [hx, Hs * 0.31, zh - 0.1 * L], hF: [hx, Hs * 0.085, zh - 0.07 * L],
  };
  const nb = [0, Q.chestY + Q.chest[1] * 0.45, zf + 0.1 * L], N = o.neck;
  Q.neckBase = nb; Q.headPos = [0, nb[1] + Math.sin(N.ang) * N.len, nb[2] + Math.cos(N.ang) * N.len];
  Q.tailBase = [0, Q.hipY + Q.hip[1] * 0.55, zh - 0.15 * L];
  return Q;
}

export function quadSkeleton(rb, Q) {
  const j = Q.j, N = Q.neck, nn = N.n || 3;
  rb.bone('root', null, 0, 0, 0);
  rb.bone('body', 'root', 0, Q.Hs * 0.8, 0);
  rb.bone('hipsB', 'body', 0, Q.hipY, -Q.L * 0.3);
  rb.bone('chestB', 'body', 0, Q.chestY, Q.L * 0.3);
  rb.chain('nk', 'chestB', Q.neckBase, Q.headPos, nn);
  rb.bone('head', 'nk' + (nn - 1), Q.headPos[0], Q.headPos[1], Q.headPos[2]);
  rb.bone2('f0', 'chestB', j.fS[0], j.fS[1], j.fS[2]); rb.bone2('f1', 'f0L', j.fE[0], j.fE[1], j.fE[2]); rb.bone2('f2', 'f1L', j.fC[0], j.fC[1], j.fC[2]); rb.bone2('f3', 'f2L', j.fF[0], j.fF[1], j.fF[2]);
  rb.bone2('h0', 'hipsB', j.hH[0], j.hH[1], j.hH[2]); rb.bone2('h1', 'h0L', j.hK[0], j.hK[1], j.hK[2]); rb.bone2('h2', 'h1L', j.hO[0], j.hO[1], j.hO[2]); rb.bone2('h3', 'h2L', j.hF[0], j.hF[1], j.hF[2]);
  if (Q.tail) {
    const T = Q.tail, tb = Q.tailBase;
    rb.chain('tl', 'hipsB', tb, [0, tb[1] - T.len * (T.droop === undefined ? 0.75 : T.droop), tb[2] - T.len * Math.sqrt(Math.max(0, 1 - Math.pow(T.droop === undefined ? 0.75 : T.droop, 2)))], T.n || 5);
  }
}

/** Trunk, neck and four legs. S: {slot, col, colFn, seg, neck: true, legs: true, trunk: true} */
export function quadBody(rb, Q, S) {
  const { Hs, L, j } = Q, slot = S.slot, o = { col: S.col, colFn: S.colFn, seg: S.seg || 12, sub: 3, noise: S.noise, noiseFreq: S.noiseFreq };
  const zf = L / 2, zh = -L / 2, c = Q.chest, b = Q.barrel, h = Q.hip;
  if (S.trunk !== false) {
    rb.tube(slot, [
      R(0, Q.hipY - h[1] * 0.15, zh - 0.2 * L, h[0] * 0.5, h[1] * 0.55, 'hipsB'), R(0, Q.hipY, zh - 0.03 * L, h[0], h[1], 'hipsB'),
      R(0, Q.bellyY, -0.1 * L, b[0], b[1], 'body'), R(0, Q.chestY - c[1] * 0.12, 0.28 * L, c[0], c[1], 'chestB'),
      R(0, Q.chestY, zf + 0.05 * L, c[0] * 0.86, c[1] * 0.9, 'chestB'), R(0, Q.chestY + c[1] * 0.1, zf + 0.17 * L, c[0] * 0.5, c[1] * 0.58, 'chestB'),
    ], { ...o, up: [0, 1, 0], shape: S.trunkShape });
  }
  if (S.neck !== false) {
    const N = Q.neck, nn = N.n || 3, nb = Q.neckBase, hp = Q.headPos, rings = [];
    rings.push(R(0, nb[1] - c[1] * 0.45, nb[2] - 0.1 * L, N.r0[0] * 1.15, N.r0[1] * 1.25, 'chestB'));
    for (let i = 0; i <= nn; i++) {
      const t = i / nn, crest = Math.sin(t * Math.PI) * (N.arch || 0) * N.len;
      rings.push(R(0, lerp(nb[1], hp[1], t) + crest * Math.cos(N.ang), lerp(nb[2], hp[2], t) - crest * Math.sin(N.ang), lerp(N.r0[0], N.r1[0], t), lerp(N.r0[1], N.r1[1], t), i === nn ? 'head' : 'nk' + i));
    }
    rb.tube(slot, rings, { ...o, seg: Math.max(7, (S.seg || 12) - 2), up: [0, Math.cos(N.ang), -Math.sin(N.ang)], capA: 'round', capB: 'flat' });
  }
  if (S.legs !== false) {
    const F = Q.legF, H = Q.legH;
    rb.sym(() => {
      rb.tube(slot, [
        R(j.fS[0] * 0.82, j.fS[1] + c[1] * 0.25, j.fS[2] + 0.01 * L, F.sh * 0.9, F.sh * 1.35, ['chestB', 'f0L', 0.4]), R(j.fS[0], lerp(j.fS[1], j.fE[1], 0.45), lerp(j.fS[2], j.fE[2], 0.4), F.sh, F.sh * 1.2, 'f0L'),
        R(j.fE[0], j.fE[1], j.fE[2], F.el, F.el * 1.15, ['f0L', 'f1L', 0.5]), R(j.fE[0], lerp(j.fE[1], j.fC[1], 0.35), lerp(j.fE[2], j.fC[2], 0.35) + 0.005 * L, F.fo, F.fo * 1.2, 'f1L'),
        R(j.fC[0], j.fC[1], j.fC[2], F.ca, F.ca * 1.05, ['f1L', 'f2L', 0.5]), R(j.fC[0], lerp(j.fC[1], j.fF[1], 0.5), lerp(j.fC[2], j.fF[2], 0.5), F.cn, null, 'f2L'),
        R(j.fF[0], j.fF[1], j.fF[2], F.fe, null, ['f2L', 'f3L', 0.5]),
      ], { ...o, seg: Math.max(6, (S.seg || 12) - 4), up: [0, 0, 1], capA: 'round', capB: 'flat' });
      rb.tube(slot, [
        R(j.hH[0] * 0.8, j.hH[1] + h[1] * 0.3, j.hH[2] + 0.02 * L, H.th * 0.9, H.th * 1.5, ['hipsB', 'h0L', 0.4]), R(j.hH[0], lerp(j.hH[1], j.hK[1], 0.5), lerp(j.hH[2], j.hK[2], 0.45), H.th, H.th * 1.5, 'h0L'),
        R(j.hK[0], j.hK[1], j.hK[2], H.st, H.st * 1.3, ['h0L', 'h1L', 0.5]), R(j.hK[0], lerp(j.hK[1], j.hO[1], 0.4), lerp(j.hK[2], j.hO[2], 0.4), H.ga, H.ga * 1.3, 'h1L'),
        R(j.hO[0], j.hO[1], j.hO[2], H.ho, H.ho * 1.25, ['h1L', 'h2L', 0.5]), R(j.hO[0], lerp(j.hO[1], j.hF[1], 0.5), lerp(j.hO[2], j.hF[2], 0.5), H.cn, null, 'h2L'),
        R(j.hF[0], j.hF[1], j.hF[2], H.fe, null, ['h2L', 'h3L', 0.5]),
      ], { ...o, seg: Math.max(6, (S.seg || 12) - 4), up: [0, 0, 1], capA: 'round', capB: 'flat' });
    });
  }
}

/** Cached leg bone sets: [LH, LF, RH, RF] each {b0..b3, front}. */
export function quadLegs(rig) {
  if (rig._legs) return rig._legs;
  const b = rig.b, mk = (p, S, front) => ({ b0: b[p + '0' + S], b1: b[p + '1' + S], b2: b[p + '2' + S], b3: b[p + '3' + S], front });
  return (rig._legs = [mk('h', 'L', false), mk('f', 'L', true), mk('h', 'R', false), mk('f', 'R', true)]);
}

const OFF_WALK = [0, 0.25, 0.5, 0.75], OFF_TROT = [0, 0.5, 0.5, 0], OFF_GALLOP = [0, 0.44, 0.12, 0.56];

/**
 * Base quadruped animation (additive on a reset pose).
 * o: {gallop (run gait: true gallop / false trot), swingW, swingR, fold, bob, tailAmp, tailSpeed, tailAxis, lieDrop, neckN, lookShare, grounded (0..1 scales leg motion, for fliers)}
 */
export function quadAnimate(rig, A, Q, o = {}) {
  const b = rig.b, w = A.w, t = A.t, Hs = Q.Hs, legs = quadLegs(rig);
  const g = o.grounded === undefined ? 1 : o.grounded;
  const wl = (w.walk + w.swim) * g, wr = w.run * g, loc = sat(wl + wr), live = 1 - w.die;
  const offR = o.gallop === false ? OFF_TROT : OFF_GALLOP;
  const swingA = (o.swingW || 0.34) * wl + (o.swingR || 0.62) * wr, fold = (o.fold || 1) * (0.75 * wl + 1.25 * wr);
  const sf = 0.4 * wl + 0.52 * wr + (loc < 1e-3 ? 0.4 : 0), mix = loc > 1e-3 ? wr / (wl + wr) : 0;
  const nk = chainOf(rig, 'nk', (Q.neck.n || 3));
  // breathing and idle life
  const br = Math.sin(t * (o.breath || 1.5)) * live;
  b.chestB.scale.x = 1 + 0.018 * br; b.chestB.scale.y = 1 + 0.014 * br;
  b.body.position.y += 0.004 * Hs * br;
  const shift = Math.sin(t * 0.37 + A.seed * 5) * w.idle;
  b.body.rotation.z += 0.012 * shift; b.hipsB.rotation.y += 0.02 * shift;
  // head / neck: look at the target, idle glances, breathing nod
  const ly = A.lookYaw * live, lp = A.lookPitch * live;
  const drift = wob(t * 0.3, A.seed) * 0.3 * w.idle * (1 - Math.min(1, Math.abs(ly) * 3));
  const nN = nk.length;
  for (let i = 0; i < nN; i++) { nk[i].rotation.y += (ly + drift) * 0.55 / nN; nk[i].rotation.x -= lp * 0.5 / nN - 0.012 * br; }
  b.head.rotation.y += (ly + drift) * 0.45; b.head.rotation.x -= lp * 0.5 - 0.03 * Math.sin(t * 0.41 + 1) * w.idle;

  if (loc > 0.001) {
    const ph = A.cyc * TAU;
    // trunk: walk sway / gallop rock with spine flexion
    b.body.position.y += Hs * (-0.012 * Math.cos(ph * 2) * wl + (o.bob || 0.045) * Math.sin(ph + 0.4) * wr);
    b.body.rotation.x += 0.07 * Math.sin(ph + 1.3) * wr;
    b.body.rotation.z += 0.022 * Math.sin(ph) * wl;
    b.chestB.rotation.y += 0.05 * Math.sin(ph) * wl; b.hipsB.rotation.y -= 0.06 * Math.sin(ph) * wl;
    b.chestB.rotation.x += -0.1 * Math.sin(ph + 0.5) * wr; b.hipsB.rotation.x += 0.16 * Math.sin(ph + 0.2) * wr;
    for (let i = 0; i < nN; i++) nk[i].rotation.x += (0.04 * Math.sin(ph * 2 + 0.6) * wl - 0.07 * Math.sin(ph + 1.3) * wr + 0.1 * wr) / nN * 1.5;
    b.head.rotation.x += 0.03 * Math.sin(ph * 2 + 1.2) * wl + 0.05 * wr;
    for (let k = 0; k < 4; k++) {
      const leg = legs[k];
      let p = A.cyc + lerp(OFF_WALK[k], offR[k], mix);
      p -= Math.floor(p);
      let ang, lift;
      if (p < 1 - sf) { ang = 1 - 2 * (p / (1 - sf)); lift = 0; } else { const u = (p - (1 - sf)) / sf, e = u * u * (3 - 2 * u); ang = -1 + 2 * e; lift = Math.sin(Math.PI * u); }
      if (leg.front) {
        leg.b0.rotation.x += -ang * swingA * 0.85 - 0.12 * lift * fold;
        leg.b1.rotation.x += -0.42 * lift * fold - ang * swingA * 0.12;
        leg.b2.rotation.x += 1.05 * lift * fold + Math.max(0, -ang) * 0.12 * loc;
        leg.b3.rotation.x += 0.55 * lift * fold - Math.max(0, ang) * 0.18 * loc * (1 - lift);
      } else {
        leg.b0.rotation.x += -ang * swingA * 0.8 - 0.28 * lift * fold;
        leg.b1.rotation.x += 0.62 * lift * fold - ang * swingA * 0.1;
        leg.b2.rotation.x += -0.72 * lift * fold + Math.max(0, -ang) * 0.14 * loc;
        leg.b3.rotation.x += 0.6 * lift * fold;
      }
    }
  }

  // sleep: couched, forelegs stretched out, head lowered
  if (w.sleep > 0.001) {
    const k = w.sleep * g;
    b.body.position.y -= k * Hs * (o.lieDrop || 0.46);
    for (let i = 0; i < 4; i++) {
      const leg = legs[i];
      if (leg.front) { leg.b0.rotation.x += 0.75 * k; leg.b1.rotation.x -= 2.15 * k; leg.b2.rotation.x += 0.1 * k; leg.b3.rotation.x -= 0.1 * k; } else { leg.b0.rotation.x -= 1.0 * k; leg.b1.rotation.x += 2.1 * k; leg.b2.rotation.x -= 2.35 * k; leg.b3.rotation.x += 1.2 * k; }
    }
    for (let i = 0; i < nN; i++) nk[i].rotation.x += 0.9 * k / nN * (o.sleepNeck === undefined ? 1 : o.sleepNeck);
    b.head.rotation.x += 0.15 * k;
  }

  // roar: braced forelegs, chest low, head thrust out
  if (w.roar > 0.001) {
    const k = w.roar * g, shake = Math.sin(t * 33) * 0.012 * k;
    b.chestB.rotation.x += 0.1 * k; b.body.position.y -= 0.03 * Hs * k; b.body.rotation.x += 0.04 * k;
    for (let i = 0; i < 4; i++) { const leg = legs[i]; if (leg.front) { leg.b0.rotation.x -= 0.22 * k; leg.b1.rotation.x += 0.2 * k; leg.b0.rotation.z += (i === 1 ? 0.1 : -0.1) * k; } }
    for (let i = 0; i < nN; i++) nk[i].rotation.x += (-0.25 * k + shake) / nN;
  }

  // die: the legs give way and the body rolls onto its side
  if (w.die > 0.001 && !o.customDie) {
    const d = A.die, wd = sat(w.die * 2) * g, k1 = ss(0.0, 0.45, d), k2 = ss(0.3, 0.9, d);
    b.body.position.y -= wd * (k1 * Hs * 0.42 * (1 - k2) + k2 * (Hs * 0.8 - Q.barrel[0] * 0.9));
    b.body.rotation.z += wd * k2 * 1.45;
    b.body.position.x -= wd * k2 * Hs * 0.2;
    for (let i = 0; i < 4; i++) {
      const leg = legs[i], sgn = leg.front ? -1 : 1;
      leg.b0.rotation.x += wd * (k1 * (1 - k2) * (leg.front ? 0.7 : -0.9) + k2 * sgn * 0.35);
      leg.b1.rotation.x += wd * (k1 * (1 - k2) * (leg.front ? -1.6 : 1.7) + k2 * (leg.front ? -0.3 : 0.5));
      leg.b2.rotation.x += wd * (k1 * (1 - k2) * (leg.front ? 0.9 : -1.6) + k2 * (leg.front ? 0.5 : -0.4));
    }
    for (let i = 0; i < nN; i++) { nk[i].rotation.x += wd * (0.5 * k1) / nN; nk[i].rotation.z -= wd * 0.5 * k2 / nN; }
  }

  // tail
  if (Q.tail && o.tailAmp !== 0) {
    const tl = chainOf(rig, 'tl', Q.tail.n || 5);
    wave(tl, t, (o.tailAmp || 0.12) * live * (1 + loc), o.tailSpeed || 2.1, 0.7, o.tailAxis || 'y', 1.15);
    wave(tl, t, 0.04 * live, 1.3, 0.5, 'x', 1.1, 0.06 * wr);
  }
}
