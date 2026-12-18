// ORDINARY ANIMALS — hundreds of instanced, animated beasts. Quadrupeds are rigs of rigid pieces (quadBuild.js) posed by
// the shared solver (quadPose.js); gulls are a small five-piece bird. Near animals get the full rig, distant ones a
// single static silhouette, the most distant a fifth of that (quadBuild dot). Positions/headings are smoothed and gait
// phase follows distance covered, as for people. Near animals cast shadows only into the cascades their tier allows.
import { heightAt } from '../../sim/world.js';
import { FAUNA_BY_ID } from '../../sim/data/creatures.js';
import { mat } from '../util.js';
import { Batch } from './batch.js';
import { Geo, lin } from './geo.js';
import { mNew, mCopy, mRoot, mT, mRX, mRY, mRZ, angDiff, hash01, clamp } from './mx.js';
import { buildQuad, QB } from './quadBuild.js';
import { QP, QANIM, quadPose, quadStride } from './quadPose.js';
import { deckLookup } from './decks.js';

const HALF_PI = Math.PI / 2;
const ANIM_ID = { idle: QANIM.idle, walk: QANIM.walk, run: QANIM.run, graze: QANIM.graze, attack: QANIM.attack, dead: QANIM.dead, fly: QANIM.walk };
const PART_NAMES = ['body', 'neck', 'head', 'tail', 'f1', 'f2', 'f3', 'h1', 'h2', 'h3'];
// coat variations per species: multipliers on the base colour (picked by id)
const COATS = {
  horse: [[1, 1, 1], [0.45, 0.42, 0.42], [1.5, 1.05, 0.7], [2.1, 2.0, 1.9], [1.25, 1.2, 1.1]],
  cattle: [[1, 1, 1], [1.5, 1.45, 1.3], [0.6, 0.55, 0.5], [1.2, 0.95, 0.75]],
  goat: [[1, 1, 1], [0.75, 0.62, 0.5], [0.4, 0.37, 0.35], [1.08, 1.06, 1.0]],
  sheep: [[1, 1, 1], [0.95, 0.93, 0.9], [1.04, 1.03, 1.0], [0.55, 0.5, 0.45]],
};

function buildGull(H) {
  const s = H / 0.3, W = lin('#f1f1ee'), G = lin('#9aa3ab'), K = lin('#1c1c1e'), Y = lin('#d9a53a');
  const body = new Geo();
  // body: tail tip → beak. [y, z, halfWidth, up, down]
  body.sag([[0.0, -0.2, 0.004, 0.003, 0.003], [0.005, -0.13, 0.03, 0.012, 0.012], [0.01, -0.06, 0.05, 0.045, 0.045], [0.012, 0.03, 0.058, 0.055, 0.06], [0.03, 0.11, 0.04, 0.04, 0.042], [0.055, 0.16, 0.034, 0.036, 0.034], [0.05, 0.2, 0.014, 0.014, 0.014]].map((r) => r.map((v) => v * s)), {
    n: 9, seg: 7, capS: true, capE: true,
    col: (t, sd, out) => { const c = t < 0.2 ? (sd < 0.5 ? K : W) : sd < 0.42 && t < 0.72 ? G : W; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; },
  });
  body.sag([[0.05 * s, 0.195 * s, 0.01 * s, 0.01 * s, 0.01 * s], [0.042 * s, 0.25 * s, 0.003 * s, 0.004 * s, 0.004 * s]], { seg: 4, col: Y, capE: true });
  const wing = (side, outer) => {
    const g = new Geo(), len = (outer ? 0.36 : 0.28) * s, c0 = (outer ? 0.075 : 0.085) * s, c1 = (outer ? 0.012 : 0.075) * s;
    const rows = [];
    for (let i = 0; i <= 3; i++) { const t = i / 3; rows.push([side * len * t, 0, -(outer ? 0.05 * t * t : 0.01 * t) * s * 3, c0 + (c1 - c0) * (outer ? t * t : t), 0.006 * s, 0.006 * s]); }
    g.loft(rows, { seg: 4, hint: [0, 0, 1], capS: true, capE: true, col: (t, sd, out) => { const c = outer && t > 0.62 ? K : G; out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; } });
    return g;
  };
  const parts = { body: body.build(), wiL: wing(1, false).build(), woL: wing(1, true).build(), wiR: wing(-1, false).build(), woR: wing(-1, true).build() };
  // far silhouette: gliding
  const whole = new Geo(); whole.merge(body);
  for (const sd of [1, -1]) { whole.merge(wing(sd, false), sd * 0.04 * s, 0.03 * s, 0.03 * s); whole.merge(wing(sd, true), sd * 0.32 * s, 0.03 * s, 0.03 * s); }
  return { parts, whole: whole.build(), s };
}

export function createFauna(game, group) {
  const engine = game.engine;
  const decks = deckLookup(game);   // bridge decks: a beast crossing one walks on it, not in the river below
  const fur = mat(engine, 'fur', { color: 0xffffff, vertexColors: true, repeat: [2, 2] });
  const feather = mat(engine, 'feather', { color: 0xffffff, vertexColors: true, repeat: [2, 2] });
  /** kind → { rest, bones, batches:{name:Batch}, far:Batch, base:[r,g,b], H } (built lazily: a world without lions pays nothing for them) */
  const kinds = new Map();
  let gull = null;
  const all = [];
  const recs = new Map(), beastRecs = new Map();
  let frame = 0, clock = 0, nearScale = 1;
  const stats = { total: 0, near: 0, far: 0, dot: 0, culled: 0, ms: 0 };
  let reach = 0, reachNow = 0;   // how far from the camera the near (rigged) animals reach (m), last frame / this frame
  const planes = new Float64Array(24);
  const T = new Float32Array(QP.N), ctx = { anim: 0, phase: 0, t: 0, v: 0, r0: 0, r1: 0, act: 0, actKind: 0, turn: 0 };
  const R = mNew(), HP = mNew(), CH = mNew(), NK = mNew(), M = mNew();

  function kindFor(type, id) {
    if (type === 'deer') return id % 3 === 0 ? 'stag' : 'deer';
    if (type === 'lion') return id % 2 === 0 ? 'lion' : 'lioness';
    if (type === 'cattle') return id % 5 === 0 ? 'bull' : 'cattle';
    return type;
  }
  function getKind(kind) {
    let k = kinds.get(kind);
    if (k) return k;
    const type = kind === 'stag' ? 'deer' : kind === 'lioness' ? 'lion' : kind === 'bull' ? 'cattle' : kind;
    const def = FAUNA_BY_ID[type] || FAUNA_BY_ID.deer, H = def.height * (kind === 'bull' ? 1.08 : kind === 'stag' ? 1.08 : 1);
    const spec = kind === 'lioness' ? 'lion' : kind === 'bull' ? 'bull' : kind;
    const colours = kind === 'bull' ? { base: '#4a3526', belly: '#5e4634', points: '#2a1f18', horn: '#d8cfb8', muzzle: '#8a7868' } : { base: def.color };
    const near = buildQuad(spec, { H, detail: 1, colours, mane: kind !== 'lioness' });
    const far = buildQuad(spec, { H, detail: 0, colours, mane: kind !== 'lioness' });
    const dot = buildQuad(spec, { H, dot: true, colours });
    for (const g of Object.values(far.parts)) g.dispose();
    near.whole.dispose();
    const batches = {};
    for (const n of PART_NAMES) { batches[n] = new Batch(group, near.parts[n], fur, { cap: 24, cast: n !== 'tail' && n !== 'f3' && n !== 'h3' }); all.push(batches[n]); }
    const farB = new Batch(group, far.whole, fur, { cap: 48, cast: false }); all.push(farB);
    const dotB = new Batch(group, dot.whole, fur, { cap: 48, cast: false }); all.push(dotB);
    k = { rest: near.rest, bones: near.bones, batches, far: farB, dot: dotB, base: near.base, H, list: PART_NAMES.map((n) => batches[n]) };
    kinds.set(kind, k);
    return k;
  }
  function getGull() {
    if (gull) return gull;
    const g = buildGull(FAUNA_BY_ID.gull ? FAUNA_BY_ID.gull.height : 0.3);
    gull = { s: g.s, body: new Batch(group, g.parts.body, feather, { cap: 32 }), wiL: new Batch(group, g.parts.wiL, feather, { cap: 32 }), woL: new Batch(group, g.parts.woL, feather, { cap: 32 }),
      wiR: new Batch(group, g.parts.wiR, feather, { cap: 32 }), woR: new Batch(group, g.parts.woR, feather, { cap: 32 }), far: new Batch(group, g.whole, feather, { cap: 64, cast: false }) };
    all.push(gull.body, gull.wiL, gull.woL, gull.wiR, gull.woR, gull.far);
    return gull;
  }

  function newRec(id, x, z, h) {
    const seed = hash01(id * 6151 + 3);
    return { x, z, h, y: 0, phase: seed, seen: 0, r0: seed, r1: hash01(id * 92821 + 11), pose: new Float32Array(QP.N), posed: false, v: 0, turn: 0, air: 0 };
  }

  /** Compose and emit one rigged quadruped. */
  function emitQuad(k, r, x, y, z, heading, scale, cr, cg, cb, dead) {
    const Q = r.pose, B = k.bones, bt = k.batches;
    mRoot(R, x, y, z, heading + Q[QP.YAW], scale);
    if (dead) { mT(R, 0, k.H * 0.16, 0); mRZ(R, (r.r0 < 0.5 ? 1 : -1) * (HALF_PI - 0.08)); mT(R, 0, -k.H * 0.55, 0); }
    const hp = B[QB.hips].pos, cp = B[QB.chest].pos, thH = Q[QP.PITCH], thC = thH + Q[QP.SPINE] + Q[QP.CHEST];
    mCopy(HP, R); mT(HP, 0, hp[1] + Q[QP.Y], hp[2]); mRX(HP, thH); mRZ(HP, Q[QP.ROLL]);
    mCopy(M, HP); mRX(M, (Q[QP.SPINE] + Q[QP.CHEST]) * 0.5); bt.body.put(M, cr, cg, cb);
    mCopy(CH, HP); mT(CH, 0, cp[1] - hp[1], cp[2] - hp[2]); mRX(CH, Q[QP.SPINE] + Q[QP.CHEST]);
    // neck and head
    const n1 = B[QB.neck1].pos, hd = B[QB.head].pos;
    mCopy(NK, CH); mT(NK, 0, n1[1] - cp[1], n1[2] - cp[2]); mRY(NK, Q[QP.NECKYAW]); mRX(NK, Q[QP.NECK1] + Q[QP.NECK2] * 0.6); bt.neck.put(NK, cr, cg, cb);
    mT(NK, 0, hd[1] - n1[1], hd[2] - n1[2]); mRY(NK, Q[QP.HEADYAW]); mRX(NK, Q[QP.NECK2] * 0.4 + Q[QP.HEAD]); mRZ(NK, Q[QP.HEADROLL]); bt.head.put(NK, cr, cg, cb);
    // tail
    const tp = B[QB.tail1].pos;
    mCopy(M, HP); mT(M, 0, tp[1] - hp[1], tp[2] - hp[2]); mRY(M, Q[QP.TAILYAW]); mRX(M, -(Q[QP.TAIL1] + Q[QP.TAIL2] * 0.6)); bt.tail.put(M, cr, cg, cb);
    // legs
    const rest = k.rest;
    for (let i = 0; i < 4; i++) {
      const hind = i >= 2, base = hind ? QB.HL : QB.FL, par = hind ? hp : cp, thP = hind ? thH : thC, ra = hind ? rest.hAng : rest.fAng, side = i % 2 === 0 ? 1 : -1, slot = QP.LEG + i * 3;
      const j0 = B[base].pos, j1 = B[base + 1].pos, j2 = B[base + 2].pos;
      const t1 = -(Q[slot] - ra[0]), t2 = -(Q[slot + 1] - ra[1]), t3 = -(Q[slot + 2] - ra[2]);
      mCopy(M, hind ? HP : CH); mT(M, side * j0[0], j0[1] - par[1], j0[2] - par[2]); mRX(M, t1 - thP); (hind ? bt.h1 : bt.f1).put(M, cr, cg, cb);
      mT(M, 0, j1[1] - j0[1], j1[2] - j0[2]); mRX(M, t2 - t1); (hind ? bt.h2 : bt.f2).put(M, cr, cg, cb);
      mT(M, 0, j2[1] - j1[1], j2[2] - j1[2]); mRX(M, t3 - t2); (hind ? bt.h3 : bt.f3).put(M, cr, cg, cb);
    }
  }

  function emitGull(g, r, x, y, z, heading, scale, anim, dist, near) {
    const flying = anim === 'fly' || r.air > 0.5;
    if (!near) { mRoot(R, x, y, z, heading, scale * clamp(dist / 260, 1, 3)); if (flying) mRZ(R, -r.turn * 1.2); g.far.put(R, 1, 1, 1); return; }
    const s = g.s, t = clock + r.r0 * 30;
    mRoot(R, x, y, z, heading, scale);
    let up, out2, foldY, foldO;
    if (anim === 'dead') { mRZ(R, 1.3); up = 0.2; out2 = 0.4; foldY = -0.6; foldO = 0.9; }
    else if (flying) {
      // bouts of flapping between long glides
      const flap = clamp(Math.sin(t * 0.37 + r.r1 * 6) * 2.2 + 0.4, 0, 1), w = t * 17;
      mRZ(R, -r.turn * 1.4); mRX(R, -0.06 + 0.04 * Math.sin(t * 0.9));
      mT(R, 0, flap * 0.02 * s * Math.sin(w + 2.4), 0);
      up = 0.12 + flap * 0.62 * Math.sin(w); out2 = -0.16 + flap * 0.5 * Math.sin(w - 1.0); foldY = -0.1; foldO = 0.2;
    } else { up = -0.15; out2 = 0.1; foldY = -1.25; foldO = 2.45; mRX(R, -0.25); }
    g.body.put(R, 1, 1, 1);
    for (let side = 1; side >= -1; side -= 2) {
      mCopy(M, R); mT(M, side * 0.04 * s, 0.03 * s, 0.03 * s); mRY(M, side * foldY); mRZ(M, side * up);
      (side > 0 ? g.wiL : g.wiR).put(M, 1, 1, 1);
      mT(M, side * 0.28 * s, 0, -0.03 * s); mRY(M, side * foldO); mRZ(M, side * out2);
      (side > 0 ? g.woL : g.woR).put(M, 1, 1, 1);
    }
  }

  function begin(rdt, simDt) {
    frame++;
    clock += Math.min(simDt, rdt * 3);
    for (let i = 0; i < all.length; i++) all[i].begin();
  }

  /** Smooth, cull, pose and emit one animal. Returns nothing; used for state.fauna and for mortals turned into beasts. */
  function animal(r, type, kindName, id, px, pz, ph, fy, speed, animName, alive, rdt, adt, scaleMul, env) {
    const first = r.seen === 0 || frame - r.seen > 2;
    r.seen = frame;
    let moved = 0;
    if (first) { r.x = px; r.z = pz; r.h = ph; }
    else {
      const dx = px - r.x, dz = pz - r.z, d2 = dx * dx + dz * dz;
      if (d2 > 1600) { r.x = px; r.z = pz; r.h = ph; }
      else { const k = env.kPos, mx = dx * k, mz = dz * k; r.x += mx; r.z += mz; moved = Math.sqrt(mx * mx + mz * mz); const dh = angDiff(r.h, ph) * env.kTurn; r.h += dh; r.turn += ((rdt > 0 ? clamp(dh / rdt, -2, 2) * 0.25 : 0) - r.turn) * env.kTurn; }
    }
    const world = env.world, gy = heightAt(world, r.x, r.z), sea = world.seaLevel;
    const isGull = type === 'gull', dead = animName === 'dead' || alive === false;
    let y = gy;
    if (isGull) {
      const wantAir = animName === 'fly' && !dead ? 1 : 0;
      r.air += (wantAir - r.air) * env.kTurn;
      const base = Math.max(gy, sea), alt = Number.isFinite(fy) && fy > base + 1.5 ? fy : base + 7 + 5 * r.r1;   // sims that leave y on the ground still get birds in the air
      y = base + (alt - base) * r.air + (wantAir ? Math.sin(clock * 0.6 + r.r0 * 6) * 0.6 : 0);
    } else {
      const dk = gy < sea + 2.5 ? decks.y(r.x, r.z) : NaN;
      if (dk > gy) y = dk;
      else if (gy < sea - 0.2) y = Math.max(gy, sea - (FAUNA_BY_ID[type] ? FAUNA_BY_ID[type].height : 1) * 0.72);
    }
    const ddx = r.x - env.cx, ddy = y - env.cy, ddz = r.z - env.cz, dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
    const sp = speed > 0 ? speed : 0, scale = (0.92 + 0.16 * r.r1) * scaleMul;
    const anim = ANIM_ID[animName] === undefined ? QANIM.idle : ANIM_ID[animName];
    const loco = !dead && (anim === QANIM.walk || anim === QANIM.run);
    if (!isGull && loco) {
      const H = (FAUNA_BY_ID[type] ? FAUNA_BY_ID[type].height : 1) * scale, v = rdt > 0 ? Math.max(sp, moved / rdt) : sp, adv = Math.max(sp * adt, moved * 0.92);
      r.phase += Math.min(adv / (quadStride(Math.max(0.25, v / H)) * H), 4 * rdt); if (r.phase > 1e4) r.phase -= 1e4;
      r.v = v / scale;
    } else r.v = 0;
    let vis = dist < env.farD;
    if (vis) { const rad = 5 + dist * 0.004; for (let k = 0; k < 24; k += 4) if (planes[k] * r.x + planes[k + 1] * y + planes[k + 2] * r.z + planes[k + 3] < -rad) { vis = false; break; } }
    if (!vis) { stats.culled++; r.posed = false; return; }
    const near = dist < env.nearD;
    if (near && dist > reachNow) reachNow = dist;
    if (isGull) { emitGull(getGull(), r, r.x, y, r.z, r.h, scale, dead ? 'dead' : animName, dist, near); if (near) stats.near++; else stats.far++; return; }
    const k = getKind(kindName);
    // coat: species colour with an individual cast
    const coats = COATS[type], cv = coats ? coats[Math.floor(r.r0 * coats.length) % coats.length] : null, vv = 0.88 + 0.24 * r.r1;
    const cr = k.base[0] * vv * (cv ? cv[0] : 1), cg = k.base[1] * vv * (cv ? cv[1] : 1), cb = k.base[2] * vv * (cv ? cv[2] : 1);
    if (!near) {
      const dot = dist > env.dotD;
      if (dot) stats.dot++; else stats.far++;
      r.posed = false;
      mRoot(R, r.x, y, r.z, r.h, scale * clamp(dist / 420, 1, 2.4));
      if (dead) { mT(R, 0, k.H * 0.16, 0); mRZ(R, (r.r0 < 0.5 ? 1 : -1) * (HALF_PI - 0.08)); mT(R, 0, -k.H * 0.55, 0); }
      (dot ? k.dot : k.far).put(R, cr, cg, cb);
      return;
    }
    stats.near++;
    const swimming = !dead && gy < sea - k.H * 0.6;
    ctx.anim = dead ? QANIM.dead : swimming ? QANIM.swim : anim; ctx.phase = swimming && !loco ? clock * 0.8 + r.r0 : r.phase; ctx.t = clock + r.r0 * 50; ctx.v = r.v || (loco ? k.H : 0);
    ctx.r0 = r.r0; ctx.r1 = r.r1; ctx.turn = r.turn;
    quadPose(T, k.rest, ctx);
    const Q = r.pose;
    if (!r.posed) { Q.set(T); r.posed = true; } else { const kp = env.kPose; for (let i = 0; i < QP.N; i++) Q[i] += (T[i] - Q[i]) * kp; }
    emitQuad(k, r, r.x, y, r.z, r.h, scale, cr, cg, cb, dead);
  }

  const env = { world: null, cx: 0, cy: 0, cz: 0, nearD: 0, farD: 0, dotD: 0, kPos: 1, kTurn: 1, kPose: 1 };
  function update(rdt, simDt, planesIn) {
    const t0 = performance.now();
    const st = game.state;
    stats.near = 0; stats.far = 0; stats.dot = 0; stats.culled = 0;
    if (!st || !st.fauna) return;
    decks.sync();
    const cam = engine.camera;
    for (let i = 0; i < 24; i++) planes[i] = planesIn[i];
    const qn = (engine.quality && engine.quality.name) || 'medium', qs = qn === 'low' ? 0.6 : qn === 'medium' ? 0.82 : qn === 'ultra' ? 1.35 : 1;
    const fovK = Math.tan(((cam.fov || 50) * Math.PI) / 360) / 0.4663;
    env.world = st.world; env.cx = cam.position.x; env.cy = cam.position.y; env.cz = cam.position.z;
    env.nearD = (150 * qs * nearScale) / fovK; env.farD = (1700 * Math.min(1.15, qs + 0.15)) / fovK;
    // beyond dotD an animal is a few pixels long, however much it is grown: the dot silhouette
    env.dotD = Math.max(env.nearD * 1.5, (qn === 'low' ? 220 : qn === 'medium' ? 300 : qn === 'ultra' ? 460 : 380) / fovK);
    env.kPos = 1 - Math.exp(-rdt * 12); env.kTurn = 1 - Math.exp(-rdt * 7); env.kPose = 1 - Math.exp(-Math.max(rdt, 0.001) * 12);
    const adt = Math.min(simDt, rdt * 3), fauna = st.fauna;
    for (let i = 0, n = fauna.length; i < n; i++) {
      const f = fauna[i];
      let r = recs.get(f.id);
      if (!r) { r = newRec(f.id, +f.x || 0, +f.z || 0, +f.heading || 0); recs.set(f.id, r); }
      animal(r, f.type, kindFor(f.type, f.id), f.id, +f.x || 0, +f.z || 0, +f.heading || 0, f.y, f.speed, f.anim, f.alive, rdt, adt, 1, env);
    }
    const cap = qn === 'low' ? 60 : qn === 'medium' ? 120 : qn === 'ultra' ? 320 : 200;
    if (stats.near > cap) nearScale = Math.max(0.25, nearScale * 0.9); else if (stats.near < cap * 0.7 && nearScale < 1) nearScale = Math.min(1, nearScale * 1.04);
    if (frame % 120 === 0) { if (recs.size > fauna.length) for (const [id, r] of recs) if (r.seen !== frame) recs.delete(id); for (const [id, r] of beastRecs) if (frame - r.seen > 5) beastRecs.delete(id); }
    stats.total = fauna.length;
    stats.ms += (performance.now() - t0 - stats.ms) * 0.1;
  }

  // ── shadows, cascade by cascade (as people.js): near animals cast into the first cascade at low, the first two at
  // medium, any at high — and never into a cascade that starts beyond them ──
  const SHADOW_PAD = 30;
  const shadowCull = (lo, hi, cs) => {
    const i = cs && Number.isFinite(cs.i) ? cs.i : 0, qn = (engine.quality && engine.quality.name) || 'medium';
    const ok = reach > 0 && lo <= reach + SHADOW_PAD && (qn === 'low' ? i === 0 : qn === 'medium' ? i <= 1 : true);
    for (let k = 0; k < all.length; k++) { const b = all[k]; if (b.cast) b.mesh.visible = b.n > 0 && ok; }
  };
  const shadowRestore = () => { for (let k = 0; k < all.length; k++) all[k].mesh.visible = all[k].n > 0; };
  const culler = { cull: shadowCull, restore: shadowRestore };
  (engine.shadowCullers || (engine.shadowCullers = [])).push(culler);

  return {
    stats, begin, update, shadowCull, shadowRestore,
    /** Draw a mortal who was turned into a beast: a small deer where the person stands. Call between begin() and end(). */
    drawBeast(id, x, y, z, heading, speed, adt, dist) {
      let r = beastRecs.get(id);
      if (!r) { r = newRec(id, x, z, heading); beastRecs.set(id, r); }
      // people.js has already smoothed and culled this one; feed the smoothed pose straight through
      const kPos = env.kPos, kTurn = env.kTurn; env.kPos = 1; env.kTurn = 1;
      animal(r, 'deer', id % 2 ? 'deer' : 'stag', id, x, z, heading, y, speed, speed > 3 ? 'run' : speed > 0.2 ? 'walk' : (Math.sin(clock * 0.2 + r.r0 * 9) > 0 ? 'graze' : 'idle'), true, 0.016, adt, 0.72, env);
      env.kPos = kPos; env.kTurn = kTurn;
    },
    end() { for (let i = 0; i < all.length; i++) all[i].end(); reach = reachNow; reachNow = 0; },
    reset() { recs.clear(); beastRecs.clear(); nearScale = 1; },
    dispose() {
      const ci = engine.shadowCullers ? engine.shadowCullers.indexOf(culler) : -1;
      if (ci >= 0) engine.shadowCullers.splice(ci, 1);
      for (const b of all) b.dispose(); recs.clear(); beastRecs.clear(); kinds.clear(); gull = null;
    },
  };
}
