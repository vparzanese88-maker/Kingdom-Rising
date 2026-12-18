// How the god moves. Poses are authored as directions ("upper arm points here, thumb points there") in ARM
// COORDINATES (out = away from the body's midline, up, forward) so one table serves both arms; gestures are short
// key-framed phrases of such poses. Everything is driven through springs, which gives the weight and follow-through
// of something four hundred metres tall, and nothing here allocates after construction.
import * as THREE from 'three';
import { ARM_DIR_L } from './anatomy.js';

// pose layout: ua[0..2] fa[3..5] hand-u[6..8] hand-t[9..11] curls thumb,index,middle,ring,pinky [12..16]
//              aim weights ua, fa, hand [17..19] (how far each segment leans toward the target)  yaw weight [20]
const N = 21;
const OPEN = [0.1, 0.05, 0.07, 0.11, 0.17], SOFT = [0.2, 0.16, 0.2, 0.27, 0.34], RELAX = [0.3, 0.3, 0.36, 0.42, 0.48];
const FIST = [0.85, 1, 1, 1, 1], HOLD = [0.75, 0.93, 0.96, 0.98, 1], CLAW = [0.45, 0.5, 0.5, 0.5, 0.5];
const pose = (ua, fa, hu, ht, f, aim = [0, 0, 0], yaw = 0) => Float32Array.of(ua[0], ua[1], ua[2], fa[0], fa[1], fa[2], hu[0], hu[1], hu[2], ht[0], ht[1], ht[2], f[0], f[1], f[2], f[3], f[4], aim[0], aim[1], aim[2], yaw);

/** How a hand is carried at rest. The left hand usually bears the god's attribute. */
export const ARM_POSES = {
  relaxed: pose([0.17, -0.98, 0.04], [0.1, -0.92, 0.36], [0.06, -0.9, 0.43], [-0.2, 0.2, 0.95], RELAX),
  staff: pose([0.25, -0.93, 0.15], [0.3, 0.05, 0.95], [0.3, 0.02, 0.95], [0.04, 1, -0.03], HOLD),
  shield: pose([0.22, -0.96, 0.08], [-0.5, -0.1, 0.86], [-0.5, -0.1, 0.86], [0, 1, 0.1], HOLD),
  cradle: pose([0.2, -0.97, 0.1], [-0.25, 0.3, 0.92], [-0.4, 0.35, 0.85], [0.5, 0.85, -0.1], HOLD),
  lyre: pose([0.2, -0.96, 0.12], [0.05, 0.3, 0.95], [0.05, 0.3, 0.95], [0.12, 0.95, -0.3], HOLD),
  bow: pose([0.22, -0.97, 0.05], [0.5, -0.5, 0.7], [0.7, -0.25, 0.67], [0.1, 0.95, 0.25], HOLD),
  sword: pose([0.22, -0.96, 0.1], [0.4, -0.25, 0.88], [0.4, -0.25, 0.88], [0.3, 0.93, 0.13], HOLD),
  mirror: pose([0.2, -0.93, 0.3], [-0.05, 0.4, 0.92], [-0.55, 0.15, 0.82], [0.1, 0.98, -0.11], HOLD),
  hammer: pose([0.2, -0.97, 0.05], [0.18, -0.85, 0.5], [0.15, -0.9, 0.4], [0, 0.42, 0.9], HOLD),
  wand: pose([0.22, -0.95, 0.18], [0.2, 0.25, 0.95], [0.2, 0.25, 0.95], [0.1, 0.94, -0.27], HOLD),
  bolt: pose([0.2, -0.96, 0.1], [0.3, -0.6, 0.74], [0.3, -0.6, 0.74], [-0.25, 0.6, 0.76], HOLD),
};
// the casting arm
const ARMED = pose([0.4, -0.35, 0.85], [0.05, -0.1, 1], [0, -0.2, 1], [-1, 0, 0.1], OPEN, [0.55, 0.9, 0.85], 1);
const COCKED = pose([0.78, 0.42, -0.36], [0.1, 0.93, -0.25], [0.05, 0.9, -0.4], [-0.3, 0.35, 0.9], HOLD, [0, 0, 0], 1);
const HERO = pose([0.45, 0.8, 0.25], [0.12, 0.97, 0.2], [0, 1, 0.1], [-1, 0, 0.1], OPEN);
const HERO_BOLT = pose([0.6, 0.7, 0.05], [0.15, 0.97, 0.0], [0.1, 0.95, -0.2], [-0.2, 0.25, 0.95], HOLD);
const EYE_LEAN = [0.82, 0.93, 0.7];   // upper arm, forearm, hand
const EXALT = pose([0.62, -0.3, 0.7], [0.55, 0.35, 0.75], [0.45, 0.6, 0.65], [0.9, -0.1, -0.4], OPEN);

/**
 * Gestures by domain: keys {t seconds, p pose}; `end` = when the arm is home again; `hold` = key time at which a
 * channelled power keeps the arm (it sweeps there until the channel stops); `release` = when a held attribute
 * leaves the hand (Zeus' bolt).
 */
const GESTURES = {
  // overhand hurl
  sky: {
    end: 1.5, release: 0.27, keys: [
      { t: 0.15, p: COCKED },
      { t: 0.3, p: pose([0.3, 0.2, 0.93], [0, 0.05, 1], [0, -0.1, 1], [-1, 0, 0], OPEN, [0.5, 0.92, 1], 1) },
      { t: 0.56, p: pose([0.1, -0.45, 0.88], [-0.25, -0.6, 0.75], [-0.3, -0.75, 0.6], [-0.9, 0.1, -0.4], RELAX, [0.2, 0.2, 0.2], 1) },
    ],
  },
  // a slow push of the open palm, swept across the land while the power is channelled
  earth: {
    end: 1.5, hold: 0.42, sweep: 0.2, keys: [
      { t: 0.42, p: pose([0.35, -0.2, 0.9], [0.1, 0.05, 1], [0, 0.72, 0.68], [-1, 0, 0], OPEN, [0.5, 0.65, 0], 1) },
      { t: 0.85, p: pose([0.32, -0.3, 0.9], [0.1, -0.1, 1], [0, 0.55, 0.82], [-1, 0, 0], OPEN, [0.55, 0.75, 0], 1) },
    ],
  },
  // open-handed blessing: the palm offered up, then turned to bestow
  life: {
    end: 2.1, hold: 0.5, keys: [
      { t: 0.5, p: pose([0.3, -0.1, 0.95], [0, 0.35, 0.93], [0, 0.2, 0.98], [1, 0, 0.1], SOFT, [0.3, 0.2, 0], 1) },
      { t: 1.15, p: pose([0.3, -0.15, 0.94], [0, 0.15, 0.98], [0, -0.3, 0.95], [-1, 0, 0], OPEN, [0.4, 0.5, 0.6], 1) },
    ],
  },
  // a hand raised like a claw, clenched and driven down
  death: {
    end: 1.9, hold: 0.62, keys: [
      { t: 0.3, p: pose([0.4, 0.35, 0.85], [0, 0.8, 0.6], [0, 0.9, 0.45], [-1, 0, 0], CLAW, [0, 0, 0], 1) },
      { t: 0.52, p: pose([0.3, -0.35, 0.88], [0.05, -0.75, 0.66], [0, -0.9, 0.4], [-1, 0, 0.2], FIST, [0.35, 0.3, 0], 1) },
      { t: 1.05, p: pose([0.3, -0.4, 0.86], [0.05, -0.8, 0.6], [0, -0.92, 0.38], [-1, 0, 0.2], FIST, [0.35, 0.3, 0], 1) },
    ],
  },
  // a kindling snap of the fingers
  fire: {
    end: 1.4, hold: 0.5, keys: [
      { t: 0.24, p: pose([0.3, -0.3, 0.9], [-0.1, 0.55, 0.83], [-0.1, 0.72, 0.68], [-0.6, 0.3, -0.74], [0.8, 0.3, 0.85, 0.9, 0.92], [0.2, 0, 0], 1) },
      { t: 0.32, p: pose([0.3, -0.3, 0.9], [-0.1, 0.5, 0.86], [-0.1, 0.55, 0.83], [-0.6, 0.3, -0.74], [0.4, 0.12, 1, 0.92, 0.94], [0.2, 0, 0], 1) },
      { t: 0.5, p: pose([0.32, -0.28, 0.9], [0, 0.25, 0.97], [0, 0.1, 1], [-1, 0, 0], OPEN, [0.35, 0.55, 0.6], 1) },
    ],
  },
  // beckoning call: palm up, the fingers drawn in twice
  beasts: {
    end: 2.0, hold: 0.36, keys: [
      { t: 0.36, p: pose([0.3, -0.3, 0.9], [0, 0.1, 1], [0, 0.1, 1], [1, 0, 0.1], OPEN, [0.3, 0.4, 0.3], 1) },
      { t: 0.62, p: pose([0.3, -0.3, 0.9], [0, 0.18, 0.98], [0, 0.55, 0.84], [1, 0, 0.1], [0.25, 0.9, 0.92, 0.94, 0.96], [0.3, 0.3, 0], 1) },
      { t: 0.86, p: pose([0.3, -0.3, 0.9], [0, 0.1, 1], [0, 0.1, 1], [1, 0, 0.1], OPEN, [0.3, 0.4, 0.3], 1) },
      { t: 1.1, p: pose([0.3, -0.3, 0.9], [0, 0.18, 0.98], [0, 0.55, 0.84], [1, 0, 0.1], [0.25, 0.9, 0.92, 0.94, 0.96], [0.3, 0.3, 0], 1) },
      { t: 1.36, p: pose([0.3, -0.3, 0.9], [0, 0.1, 1], [0, 0.1, 1], [1, 0, 0.1], OPEN, [0.3, 0.4, 0.3], 1) },
    ],
  },
  // regal presenting: the arm swept wide, palm up — behold
  form: {
    end: 2.0, hold: 0.55, keys: [
      { t: 0.55, p: pose([0.8, -0.2, 0.56], [0.85, 0.15, 0.5], [0.9, 0.1, 0.42], [0, 0, -1], SOFT, [0, 0, 0], 0.5) },
      { t: 1.2, p: pose([0.82, -0.18, 0.54], [0.88, 0.2, 0.44], [0.92, 0.16, 0.36], [0, 0, -1], OPEN, [0, 0, 0], 0.5) },
    ],
  },
  // the tide lifted from below and sent forward
  sea: {
    end: 2.0, hold: 0.9, keys: [
      { t: 0.38, p: pose([0.3, -0.75, 0.58], [0.1, -0.3, 0.95], [0, -0.1, 1], [1, 0, 0], RELAX, [0, 0, 0], 1) },
      { t: 0.9, p: pose([0.3, 0.15, 0.94], [0.05, 0.6, 0.8], [0, 0.7, 0.7], [1, 0, 0], SOFT, [0.2, 0, 0], 1) },
      { t: 1.25, p: pose([0.32, -0.1, 0.95], [0.05, 0.05, 1], [0, 0.25, 0.97], [-1, 0, 0], OPEN, [0.5, 0.8, 0.3], 1) },
    ],
  },
};
export const GESTURE_KINDS = Object.keys(GESTURES);

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// thumb flexion axis (left hand, model axes at bind): across the thumb, in the plane of the palm
const TH = (() => { const u = ARM_DIR_L, x = -0.76 * u[0], y = -0.76 * u[1], z = 0.6, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })();

class Spring {
  constructor(n) { this.x = new Float32Array(n); this.v = new Float32Array(n); this.fresh = true; }
  /** critically-damped-ish step toward target (omega = stiffness, zeta = damping ratio) */
  step(target, dt, omega, zeta) {
    const x = this.x, v = this.v, n = x.length;
    if (this.fresh) { for (let i = 0; i < n; i++) { x[i] = target[i]; v[i] = 0; } this.fresh = false; return; }
    const steps = dt > 0.034 ? Math.ceil(dt / 0.034) : 1, h = dt / steps;
    for (let s = 0; s < steps; s++) for (let i = 0; i < n; i++) {
      v[i] += (omega * omega * (target[i] - x[i]) - 2 * zeta * omega * v[i]) * h;
      x[i] += v[i] * h;
    }
  }
}

/**
 * @param {import('./rig.js').Rig} rig
 * @param {{left:string, right:string}} design   resting carriage of each hand
 */
export function createAnimator(rig, design) {
  const B = (n) => rig.i(n);
  const bones = rig.bones;
  const id = {
    hips: B('hips'), spine: B('spine'), chest: B('chest'), neck: B('neck'), head: B('head'),
    eyeL: B('eyeL'), eyeR: B('eyeR'), lidL: B('lidL'), lidR: B('lidR'),
    thighL: B('thighL'), shinL: B('shinL'), thighR: B('thighR'), shinR: B('shinR'), footR: B('footR'),
  };
  const arm = (s) => ({
    side: s, sx: s === 'L' ? 1 : -1, clav: B('clav' + s), upper: B('upperArm' + s), fore: B('foreArm' + s), hand: B('hand' + s), prop: B('prop' + s),
    fingers: ['thumb', 'index', 'middle', 'ring', 'pinky'].map((f) => [B(f + 1 + s), B(f + 2 + s), B(f + 3 + s)]),
    spring: new Spring(17), target: new Float32Array(17), raw: new Float32Array(N),
  });
  const L = arm('L'), R = arm('R');
  const restL = ARM_POSES[design.left] || ARM_POSES.relaxed, restR = ARM_POSES[design.right] || ARM_POSES.relaxed;
  const holdsBolt = design.right === 'bolt';

  const look = new Spring(2), lookT = new Float32Array(2);   // yaw, pitch of the gaze (model space)
  const _u = new THREE.Vector3(), _t = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const fwd = new THREE.Vector3(0, -0.12, 1).normalize();

  let clock = 0;
  let gest = null, gestT = 0, gestHoldUntil = 0, gestYaw = 0, eyeLean = 0;
  let blink = 0, nextBlink = 2.5, saccT = 0, sacX = 0, sacY = 0;
  let armedW = 0, heroW = 0, propR = 1, exaltW = 0, aimYaw = 0, seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const api = {
    /** model-space grip centre of the casting hand and centre of the head, refreshed by update() */
    handModel: new THREE.Vector3(), headModel: new THREE.Vector3(0, 1.69, 0),
    /** Start a gesture. kind: a domain id (sky, sea, earth, life, death, fire, beasts, form); channel: keep it held */
    gesture(kind, channel = false) {
      const g = GESTURES[kind] || GESTURES.life;
      if (gest === g && channel && g.hold !== undefined && gestT <= g.hold + 0.05) { gestHoldUntil = clock + 0.5; return; }  // rising or held: keep channelling
      gest = g; gestT = 0;
      gestHoldUntil = clock + (channel ? 0.5 : 0);
    },
    update,
    /** Snap every spring to its target on the next update (after a rebuild or a teleport). */
    settle() { L.spring.fresh = true; R.spring.fresh = true; look.fresh = true; },
  };

  function blendPose(out, a, b, k) { for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * k; }

  /** arm-coordinate pose → model-space spring target, leaning toward the aim direction (lean: at least this much) */
  function toModel(A, aim, yaw, lean) {
    const raw = A.raw, tg = A.target, sx = A.sx;
    const ya = yaw * raw[20], cy = Math.cos(ya), sy = Math.sin(ya);
    for (let k = 0; k < 4; k++) {
      const o = raw[k * 3] * sx, u = raw[k * 3 + 1], f = raw[k * 3 + 2];
      let x = o * cy + f * sy, y = u, z = -o * sy + f * cy;
      const w = k < 3 && aim ? Math.max(raw[17 + k], lean * EYE_LEAN[k]) : 0;
      if (w > 0) { const l = Math.hypot(x, y, z) || 1; x = x / l + (aim.x - x / l) * w; y = y / l + (aim.y - y / l) * w; z = z / l + (aim.z - z / l) * w; }
      tg[k * 3] = x; tg[k * 3 + 1] = y; tg[k * 3 + 2] = z;
    }
    for (let i = 12; i < 17; i++) tg[i] = raw[i];
  }

  function applyArm(A, shrugExtra) {
    const p = A.spring.x, s = A.side;
    _u.set(p[0], p[1], p[2]).normalize();
    _a.set(p[3], p[4], p[5]).normalize();
    // the shoulder girdle follows a raised arm
    rig.localAxisAngle(A.clav, s, 0, 0, 1, clamp(_u.y + 0.25, 0, 1) * 0.42 + shrugExtra);
    rig.touch(A.clav);
    // the elbow hinges toward the forearm; a straight arm keeps its thumb forward
    _t.copy(_a).addScaledVector(Z, 0.25).addScaledVector(Y, 0.05);
    rig.orient(A.upper, s, _u, _t);
    _b.set(p[9], p[10], p[11]);
    _t.copy(_b).multiplyScalar(0.6).add(_d.set(0, 0, 0).copy(_a).cross(_u).cross(_a).multiplyScalar(-0.4));
    rig.orient(A.fore, s, _a, _t.lengthSq() > 1e-4 ? _t : _b);
    _u.set(p[6], p[7], p[8]).normalize();
    rig.orient(A.hand, s, _u, _b);
    for (let f = 0; f < 5; f++) {
      const c = clamp(p[12 + f], -0.1, 1.15), j = A.fingers[f];
      if (f === 0) {
        rig.localAxisAngle(j[0], s, ARM_DIR_L[0], ARM_DIR_L[1], ARM_DIR_L[2], 0.75 * c);
        rig.localAxisAngle(j[1], s, TH[0], TH[1], TH[2], 0.55 * c);
        rig.localAxisAngle(j[2], s, TH[0], TH[1], TH[2], 0.8 * c);
      } else {
        rig.localAxisAngle(j[0], s, 0, 0, 1, -1.35 * c);
        rig.localAxisAngle(j[1], s, 0, 0, 1, -1.6 * c);
        rig.localAxisAngle(j[2], s, 0, 0, 1, -1.0 * c);
      }
    }
    rig.touch(A.prop);
  }

  /**
   * @param {number} dt  seconds
   * @param {object} c   { look: Vector3|null (model-space unit direction to regard), aim: Vector3|null (model-space
   *                       unit direction from the casting shoulder to the hover point), armed: bool, armedSky: bool,
   *                       hero: bool, eye: bool (the camera sits in the god's head), alignment: -1..1, radiance: 0..1,
   *                       calm: 0..1 (1 = descended, nearly still) }
   */
  function update(dt, c) {
    dt = clamp(dt, 0, 0.1);
    clock += dt;
    const al = clamp(c.alignment || 0, -1, 1), wrath = Math.max(0, -al), grace = Math.max(0, al);
    const still = 1 - 0.7 * (c.calm || 0);
    const k3 = 1 - Math.exp(-dt * 3);
    armedW += ((c.armed && !c.hero ? 1 : 0) - armedW) * (1 - Math.exp(-dt * 5));
    heroW += ((c.hero ? 1 : 0) - heroW) * k3;
    exaltW += (clamp(c.radiance || 0, 0, 1) - exaltW) * k3;

    // ── body: breath, weight, bearing ──
    const breath = Math.sin(clock * 0.9), breath2 = Math.sin(clock * 0.9 - 0.9);
    const sway = Math.sin(clock * 0.23) * still, sway2 = Math.sin(clock * 0.31 + 1.3) * still;
    const lift = 0.5 * exaltW + 0.35 * heroW;
    const h = bones[id.hips];
    h.position.copy(rig.rest[id.hips]);
    h.position.x += 0.018 + sway * 0.012; h.position.y += -0.004 + breath * 0.0012; h.position.z += sway2 * 0.006;
    h.quaternion.setFromEuler(_e.set(0.01 * sway2, 0.05 * sway, 0.05 + 0.016 * sway, 'YXZ'));
    bones[id.spine].quaternion.setFromEuler(_e.set(0.02 + 0.045 * wrath - 0.03 * grace - 0.05 * lift + 0.006 * breath2, -0.03 * sway, -0.045 - 0.012 * sway, 'YXZ'));
    bones[id.chest].quaternion.setFromEuler(_e.set(-0.03 - 0.014 * breath + 0.05 * wrath - 0.035 * grace - 0.07 * lift, -0.04 * sway, -0.04 - 0.008 * sway, 'YXZ'));
    // contrapposto: the weight on the figure's left leg, the right knee eased
    bones[id.thighL].quaternion.setFromEuler(_e.set(0.02, 0, -0.05 - 0.016 * sway, 'YXZ'));
    bones[id.thighR].quaternion.setFromEuler(_e.set(-0.07 - 0.015 * sway, -0.1, -0.03 - 0.016 * sway, 'YXZ'));
    bones[id.shinR].quaternion.setFromAxisAngle(X, 0.15 + 0.03 * sway);
    bones[id.footR].quaternion.setFromAxisAngle(X, -0.08);

    // ── gaze ──
    const g = c.look || fwd;
    lookT[0] = clamp(Math.atan2(g.x, g.z), -1.05, 1.05);
    lookT[1] = clamp(Math.asin(clamp(g.y, -1, 1)), -0.75, 0.4) + 0.06 * grace - 0.05 * wrath + 0.18 * lift;
    look.step(lookT, dt, 2.6, 1);
    const yawH = look.x[0], pitchH = look.x[1];
    const nod = 0.012 * Math.sin(clock * 0.37) * still;
    bones[id.neck].quaternion.setFromEuler(_e.set(-pitchH * 0.35 + 0.05 * wrath, yawH * 0.4, -yawH * 0.05, 'YXZ'));
    bones[id.head].quaternion.setFromEuler(_e.set(-pitchH * 0.42 + nod + 0.09 * wrath - 0.03 * grace, yawH * 0.42, 0.03 * sway2 - yawH * 0.04, 'YXZ'));
    // the eyes run ahead of the head and flick about a little
    saccT -= dt;
    if (saccT <= 0) { saccT = 0.6 + rnd() * 2.4; sacX = (rnd() - 0.5) * 0.09; sacY = (rnd() - 0.5) * 0.05; }
    const ey = clamp((lookT[0] - yawH) * 0.9 + yawH * 0.18 + sacX, -0.42, 0.42), ep = clamp((lookT[1] - pitchH) * 0.9 + pitchH * 0.23 + sacY, -0.35, 0.3);
    _q.setFromEuler(_e.set(-ep, ey, 0, 'YXZ'));
    bones[id.eyeL].quaternion.copy(_q); bones[id.eyeR].quaternion.copy(_q);
    // blinking: slow, as befits the size; the lids also ride the gaze
    nextBlink -= dt;
    if (nextBlink <= 0) { blink = 0.0001; nextBlink = 2.8 + rnd() * 5 + (rnd() < 0.15 ? -2.4 : 0); }
    let lid = 0;
    if (blink > 0) { blink += dt / 0.42; if (blink >= 1) blink = 0; else lid = Math.sin(blink * Math.PI); }
    _q.setFromAxisAngle(X, 0.2 - ep * 0.55 + 0.1 * wrath + lid * 0.7);
    bones[id.lidL].quaternion.copy(_q); bones[id.lidR].quaternion.copy(_q);

    rig.fk();

    // ── the left arm: carries the attribute ──
    for (let i = 0; i < N; i++) L.raw[i] = restL[i];
    L.raw[0] += 0.02 * grace + 0.012 * breath; L.raw[5] += 0.02 * sway2; L.raw[4] += 0.012 * breath2;
    toModel(L, null, 0, 0);
    L.spring.step(L.target, dt, 5, 1);
    applyArm(L, 0.02 * breath + 0.05 * wrath);

    // ── the right arm: rest → armed → gesture ──
    const aim = c.aim || null;
    if (aim) aimYaw += (clamp(Math.atan2(aim.x, aim.z), -1.25, 0.95) - aimYaw) * (1 - Math.exp(-dt * 6));
    const raw = R.raw;
    const cocked = holdsBolt && c.armedSky;
    blendPose(raw, restR, cocked ? COCKED : ARMED, smooth(armedW));
    if (heroW > 0.001) blendPose(raw, raw, holdsBolt ? HERO_BOLT : HERO, smooth(heroW));
    if (exaltW > 0.001 && !holdsBolt) blendPose(raw, raw, EXALT, smooth(exaltW) * (1 - armedW));
    if (!holdsBolt || armedW > 0.5) for (let i = 12; i < 17; i++) raw[i] += 0.3 * wrath * (1 - armedW);   // wrath closes the hand
    let omega = 5.5, propWant = !holdsBolt ? 1 : armedW > 0.3 && !cocked ? 0 : 1;
    gestYaw = 0;
    if (gest) {
      const G = gest, keys = G.keys, last = keys[keys.length - 1];
      gestT += dt;
      if (G.hold !== undefined && clock < gestHoldUntil && gestT > G.hold) { gestT = G.hold; if (G.sweep) gestYaw = Math.sin(clock * 1.3) * G.sweep; }
      if (gestT >= G.end) gest = null;
      else {
        omega = 13;
        if (gestT <= keys[0].t) blendPose(raw, raw, keys[0].p, smooth(gestT / keys[0].t));
        else if (gestT >= last.t) blendPose(raw, last.p, raw, smooth((gestT - last.t) / (G.end - last.t)));
        else for (let i = 1; i < keys.length; i++) if (gestT <= keys[i].t) { blendPose(raw, keys[i - 1].p, keys[i].p, smooth((gestT - keys[i - 1].t) / (keys[i].t - keys[i - 1].t))); break; }
        // a held attribute: gripped through the wind-up of a hurl, otherwise set aside for the gesture
        if (holdsBolt) {
          if (G.release !== undefined) { if (gestT < G.release) { for (let i = 12; i < 17; i++) raw[i] = HOLD[i - 12]; } else propWant = gestT > G.end - 0.45 ? 1 : 0; }
          else propWant = gestT > G.end - 0.45 ? 1 : 0;
        }
      }
    }
    propR += (propWant - propR) * (1 - Math.exp(-dt * (propWant < propR ? 26 : 5)));
    raw[0] += 0.02 * grace + 0.01 * breath; raw[4] += 0.012 * breath2;
    // seen from the god's own eyes the casting arm must reach into view: it leans out along the gaze
    eyeLean += ((c.eye && (gest || armedW > 0.2) ? 1 : 0) - eyeLean) * (1 - Math.exp(-dt * 5));
    toModel(R, aim, aimYaw + gestYaw, eyeLean);
    R.spring.step(R.target, dt, omega, gest ? 0.72 : 1);
    applyArm(R, 0.02 * breath + 0.05 * wrath);
    const ps = Math.max(0.0001, propR);
    bones[R.prop].scale.set(ps, ps, ps);

    api.handModel.copy(rig.mp[R.prop]);
    rig.point(id.head, 0, 0.09, 0.005, api.headModel);
  }

  return api;
}
