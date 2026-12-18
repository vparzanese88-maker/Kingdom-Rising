// The god as a four-legged animal: wolf, stag, bull, horse, lion, boar. One skinned high-detail body from the shared
// quadruped builder, driven by the same pose solver as the herds (quadPose) plus the special acts of each form.
import { mat } from '../util.js';
import * as THREE from 'three';
import { buildQuad, QB } from './quadBuild.js';
import { formColours } from './quadSpecs.js';
import { quadPose, QP, QANIM, QACT, quadStride } from './quadPose.js';
import { Rig, heroTier } from './rig.js';
import { clamp } from './mx.js';

const ACT_OF = { bite: QACT.bite, gore: QACT.toss, charge: QACT.toss, roar: QACT.roar, rear: QACT.rear, verdure: QACT.paw };

export function createQuadForm(engine, def, auraColor) {
  const H = def.size;
  const q = buildQuad(def.id, { H, detail: 2, skinned: true, hero: heroTier(engine), colours: formColours(def.id, def.color, def.accent), antlers: def.id === 'stag', mane: def.id === 'lion' || def.id === 'horse' || def.id === 'boar' });
  const rig = new Rig(q.bones, { aura: auraColor, engine });   // forms feet up
  rig.setSize(H * 1.6);
  const base = new THREE.Color().setRGB(q.base[0], q.base[1], q.base[2]);
  // the fur texture at a constant size on any body (~0.35 m round the girth, ~0.45 m along it; v counts H units)
  const ku = Math.round(H * 1.3 * 100) / 100, kv = Math.round((H / 0.45) * 100) / 100, hex = base.getHex();
  // fur: a soft sheen in the coat's own colour, lightened; light coats (a white bull) lose half the texture's swirls
  const srgb = base.clone().convertLinearToSRGB(), lum = 0.2126 * srgb.r + 0.7152 * srgb.g + 0.0722 * srgb.b;
  const coat = { sheen: 0.5, sheenRoughness: 0.6, sheenColor: srgb.clone().lerp(new THREE.Color(1, 1, 1), 0.3).convertSRGBToLinear().getHex(), flatten: lum > 0.6 ? 0.5 : 0, flatColor: hex };
  rig.add(q.fur, mat(engine, 'fur', { color: hex, vertexColors: true, repeat: [ku, kv] }), true, true, coat);
  rig.add(q.hair, mat(engine, 'fur', { color: hex, vertexColors: true, repeat: [ku, kv * 2], side: THREE.DoubleSide, roughness: 0.7 }), false, true, { ...coat, sheen: 0.4 });
  rig.add(q.hard, mat(engine, 'bone', { color: hex, vertexColors: true, roughness: 0.45 }));
  rig.add(q.eye, mat(engine, 'obsidian', { color: hex, vertexColors: true, roughness: 0.08 }), false, false);

  const B = rig.bones, R = q.rest, rest = rig.rest;
  for (const i of [QB.hips, QB.neck1, QB.head, QB.tail1]) B[i].rotation.order = 'YXZ';
  const T = new Float32Array(QP.N), Q = new Float32Array(QP.N);
  const ctx = { anim: 0, phase: 0, t: 0, v: 0, r0: 0.37, r1: 0.61, act: 0, actKind: 0, turn: 0 };
  let phase = 0, posed = false;
  const hipY = rest[QB.hips][1];

  return {
    object: rig.group,
    kit: rig,
    height: R.headTop,
    /** c: the smoothed form context of forms.js */
    update(c, rdt) {
      const v = c.speed, moving = v > 0.25 && !c.acting;
      const u = Math.max(0.25, v / H);
      if (c.swim) phase += rdt * (0.9 + Math.min(1.2, v * 0.3));
      else if (v > 0.05) phase += (v * rdt) / Math.max(0.2, quadStride(u) * H);
      phase -= Math.floor(phase);
      const acting = c.acting && ACT_OF[c.actId] !== undefined;
      ctx.anim = c.swim ? QANIM.swim : acting ? QANIM.act : !moving ? QANIM.idle : !c.grounded || u > 2.0 ? QANIM.run : QANIM.walk;
      ctx.phase = phase; ctx.t = c.t; ctx.v = v; ctx.turn = c.turn; ctx.act = c.actP; ctx.actKind = acting ? ACT_OF[c.actId] : QACT.none;
      quadPose(T, R, ctx);
      if (!c.grounded && !c.swim) {             // a leap: gathered in the air, forelegs reaching
        const up = clamp(c.vy / 6, -1, 1);
        T[QP.PITCH] += -0.22 * up; T[QP.NECK1] += 0.12 * up;
      }
      if (!posed) { Q.set(T); posed = true; } else { const kp = 1 - Math.exp(-rdt * (acting ? 22 : 14)); for (let i = 0; i < QP.N; i++) Q[i] += (T[i] - Q[i]) * kp; }

      const thH = Q[QP.PITCH], thC = thH + Q[QP.SPINE] + Q[QP.CHEST];
      B[QB.root].rotation.y = Q[QP.YAW];
      B[QB.hips].position.y = hipY + Q[QP.Y] - (c.swim ? 0.3 * H : 0);
      B[QB.hips].rotation.set(thH, 0, Q[QP.ROLL] - c.lean);
      B[QB.spine].rotation.x = Q[QP.SPINE];
      B[QB.chest].rotation.x = Q[QP.CHEST];
      B[QB.neck1].rotation.set(Q[QP.NECK1], Q[QP.NECKYAW] + c.turn * 0.25, 0);
      B[QB.neck2].rotation.x = Q[QP.NECK2];
      B[QB.head].rotation.set(Q[QP.HEAD], Q[QP.HEADYAW] + c.turn * 0.25, Q[QP.HEADROLL]);
      B[QB.jaw].rotation.x = Q[QP.JAW];
      B[QB.earL].rotation.x = -Q[QP.EARL]; B[QB.earR].rotation.x = -Q[QP.EARR];
      // the solver's tail angles are "negative = lifted"; a drooping tail lifts with a positive turn about X
      B[QB.tail1].rotation.set(-Q[QP.TAIL1], Q[QP.TAILYAW], 0);
      B[QB.tail2].rotation.x = -Q[QP.TAIL2]; B[QB.tail3].rotation.x = -Q[QP.TAIL3];
      for (let i = 0; i < 4; i++) {
        const hind = i >= 2, b0 = (hind ? QB.HL : QB.FL) + (i % 2) * 3, ra = hind ? R.hAng : R.fAng, thP = hind ? thH : thC, slot = QP.LEG + i * 3;
        const t1 = -(Q[slot] - ra[0]), t2 = -(Q[slot + 1] - ra[1]), t3 = -(Q[slot + 2] - ra[2]);
        B[b0].rotation.x = t1 - thP; B[b0 + 1].rotation.x = t2 - t1; B[b0 + 2].rotation.x = t3 - t2;
      }
    },
    dispose() { rig.dispose(); },
  };
}
