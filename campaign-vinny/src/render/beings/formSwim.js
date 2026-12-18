// The god as a serpent (a long skinned body that follows the very path its head has travelled, hugging the ground)
// and as a dolphin (a fusiform body with a beating tail, flukes, fins — swimming, surfacing and leaping).
import * as THREE from 'three';
import { mat } from '../util.js';
import { heightAt } from '../../sim/world.js';
import { Geo, lin, noise2 } from './geo.js';
import { Rig, heroTier } from './rig.js';
import { clamp, lerp, smooth01 } from './mx.js';

const sm = (a, b, x) => smooth01((x - a) / (b - a));
const mixc = (out, a, b, t, k) => { out[0] = (a[0] + (b[0] - a[0]) * t) * k; out[1] = (a[1] + (b[1] - a[1]) * t) * k; out[2] = (a[2] + (b[2] - a[2]) * t) * k; };

// ─────────────────────────────────────────────── serpent ───────────────────────────────────────────────
const SN = 30;                       // spine bones (bone 0 = head)
const TRAIL = 192;

export function createSerpentForm(engine, def, auraColor) {
  const L = def.length || 4, R = 0.023 * L * ((def.size || 0.5) / 0.5), seg = L / (SN - 1), headLen = R * 3.0;
  const C = lin(def.color), A = lin(def.accent), DARK = [C[0] * 0.3, C[1] * 0.3, C[2] * 0.3], BELLY = [A[0] * 0.9 + 0.08, A[1] * 0.9 + 0.08, A[2] * 0.8 + 0.06];
  const defs = [];
  for (let i = 0; i < SN; i++) defs.push({ name: 's' + i, parent: -1, pos: [0, R, -i * seg] });
  const JAW = SN, TONGUE = SN + 1;
  defs.push({ name: 'jaw', parent: 0, pos: [0, R * 0.8, R * 0.5] }, { name: 'tongue', parent: 0, pos: [0, R * 0.85, headLen * 0.9] });
  const radius = (d) => {            // d = distance behind the back of the head
    const u = clamp(d / L, 0, 1);
    return R * (u < 0.08 ? lerp(0.72, 0.9, u / 0.08) : u < 0.4 ? lerp(0.9, 1, (u - 0.08) / 0.32) : Math.pow(Math.max(0, 1 - (u - 0.4) / 0.6), 0.75) * 0.98 + 0.02);
  };
  const body = new Geo(true), hard = new Geo(true), eye = new Geo(true);
  // body: tail → neck
  const tier = heroTier(engine), rows = [], NRW = [150, 220, 300][tier];
  for (let i = 0; i <= NRW; i++) { const d = L * (1 - i / NRW), r = radius(d); rows.push([0, R, -d, r * 1.06, r * 0.92, r * 0.86]); }
  const hw = (t, w) => { w[0] = 0; w[1] = 0; w[2] = 0; };
  body.loft(rows, { seg: [18, 24, 32][tier], capS: true, vScale: 1 / (R * 6), uRepeat: 2,
    weights: (t, w) => { const f = clamp((L * (1 - t)) / seg, 0, SN - 1.001), i = Math.floor(f); w[0] = i; w[1] = i + 1; w[2] = f - i; },
    col: (t, s, out, a) => {
      const d = L * (1 - t), k = d / (R * 3.2), cell = Math.abs(((k % 1) + 1) % 1 - 0.5) * 2;      // diamonds down the back
      const saddle = s < 0.42 && cell > 0.25 + s * 1.3 ? 1 : 0, edge = s < 0.5 && Math.abs(cell - (0.25 + s * 1.3)) < 0.1 ? 1 : 0;
      mixc(out, C, DARK, saddle * 0.75, 0.85 + 0.3 * noise2(a * 40, d * 30));
      if (edge) mixc(out, out, A, 0.7, 1);
      if (s > 0.72) mixc(out, out, BELLY, sm(0.72, 0.86, s), 1);
    } });
  // head: a flattened wedge, upper part on the head bone, lower jaw on its own bone
  const hrow = (f, wide, top, bot) => [0, R * (0.95 - 0.1 * f), f * headLen, R * wide, R * top, R * bot];
  body.loft([hrow(-0.15, 0.74, 0.68, 0.3), hrow(0.1, 0.98, 0.78, 0.3), hrow(0.35, 1.16, 0.8, 0.24), hrow(0.6, 1.0, 0.64, 0.18), hrow(0.85, 0.68, 0.42, 0.12), hrow(1.0, 0.36, 0.2, 0.06)],
    { n: 12, seg: 16, capE: true, capS: true, weights: hw, e: 2.15, col: (t, s, out, a) => { mixc(out, C, DARK, s < 0.3 && t > 0.2 && t < 0.75 ? 0.6 : 0, 0.9 + 0.2 * noise2(a * 30, t * 20)); if (s > 0.8) mixc(out, out, BELLY, 0.8, 1); } });
  const jw = (t, w) => { w[0] = JAW; w[1] = JAW; w[2] = 0; };
  const jrow = (f, wide, top, bot) => [0, R * (0.66 - 0.04 * f), f * headLen, R * wide, R * top, R * bot];
  body.loft([jrow(-0.1, 0.7, 0.1, 0.56), jrow(0.3, 1.04, 0.1, 0.52), jrow(0.65, 0.84, 0.08, 0.34), jrow(0.95, 0.36, 0.05, 0.14)], { n: 8, seg: 12, capE: true, capS: true, weights: jw, col: (t, s, out) => { mixc(out, C, lin('#7a2a2a'), s < 0.15 ? 0.8 : 0, 0.8); if (s > 0.6) mixc(out, out, BELLY, 0.85, 1); } });
  for (const sx of [1, -1]) {
    eye.ball([sx * R * 0.92, R * 1.38, headLen * 0.52], [R * 0.2, R * 0.2, R * 0.22], lin('#e0b020'), { weights: hw, seg: 8, rings: 5 });
    eye.ball([sx * R * 1.04, R * 1.38, headLen * 0.54], [R * 0.09, R * 0.17, R * 0.1], [0.004, 0.004, 0.004], { weights: hw, seg: 6, rings: 4 });
    hard.loft([[sx * R * 0.42, R * 0.95, headLen * 0.8, R * 0.05, R * 0.05, R * 0.05], [sx * R * 0.42, R * 0.62, headLen * 0.76, R * 0.035, R * 0.035, R * 0.035], [sx * R * 0.42, R * 0.38, headLen * 0.7, R * 0.004, R * 0.004, R * 0.004]], { seg: 5, weights: hw, col: [0.9, 0.88, 0.8] });
  }
  const tw = (t, w) => { w[0] = TONGUE; w[1] = TONGUE; w[2] = 0; }, TG = lin('#b02030');
  hard.loft([[0, R * 0.85, headLen * 0.7, R * 0.07, R * 0.03, R * 0.03], [0, R * 0.85, headLen * 1.25, R * 0.06, R * 0.025, R * 0.025]], { seg: 5, weights: tw, col: TG, capS: true });
  for (const sx of [1, -1]) hard.loft([[0, R * 0.85, headLen * 1.25, R * 0.04, R * 0.02, R * 0.02], [sx * R * 0.22, R * 0.87, headLen * 1.6, R * 0.006, R * 0.006, R * 0.006]], { seg: 4, weights: tw, col: TG });

  const rig = new Rig(defs, { aura: auraColor, engine, axis: [0, 0, -1] });   // forms head first, along its length
  rig.setSize(Math.max(1, L * 0.35));
  rig.add(body.build(), mat(engine, 'scales', { color: 0xffffff, vertexColors: true, repeat: [1, 1], roughness: 0.38 }), true, true, { clearcoat: 0.35, clearcoatRoughness: 0.35 });
  rig.add(hard.build(), mat(engine, 'bone', { color: 0xffffff, vertexColors: true, roughness: 0.3 }), false, false);
  rig.add(eye.build(), mat(engine, 'obsidian', { color: 0xffffff, vertexColors: true, roughness: 0.05 }), false, false);
  const b = rig.bones;
  for (let i = 0; i < SN; i++) b[i].rotation.order = 'YXZ';

  // the path the head has travelled (world space), newest first in a ring
  const px = new Float32Array(TRAIL), pz = new Float32Array(TRAIL), ds = L / (TRAIL - 40);
  let headI = 0, count = 0, travelled = 0, lastX = 0, lastZ = 0, raise = 0, strike = 0;
  const bx = new Float32Array(SN + 1), by = new Float32Array(SN + 1), bz = new Float32Array(SN + 1);
  function seed(c) {
    count = TRAIL; headI = 0; travelled = 0; lastX = c.x; lastZ = c.z;
    const sh = Math.sin(c.heading), ch = Math.cos(c.heading);
    for (let i = 0; i < TRAIL; i++) { const d = i * ds, w = Math.sin(d / L * 7.5) * L * 0.09 * sm(0, L * 0.25, d); px[i] = c.x - sh * d + ch * w; pz[i] = c.z - ch * d - sh * w; }
  }

  return {
    object: rig.group,
    kit: rig,
    height: R * 2 + 0.12 * L,
    update(c, dt) {
      if (c.fresh || count === 0 || Math.hypot(c.x - lastX, c.z - lastZ) > L) seed(c);
      const mv = Math.hypot(c.x - lastX, c.z - lastZ);
      travelled += mv;
      let hx = px[headI], hz = pz[headI];
      // drop a new trail point every ds of travel
      let gap = Math.hypot(c.x - hx, c.z - hz);
      while (gap >= ds) {
        const k = ds / gap; hx += (c.x - hx) * k; hz += (c.z - hz) * k;
        headI = (headI + TRAIL - 1) % TRAIL; px[headI] = hx; pz[headI] = hz;
        gap = Math.hypot(c.x - hx, c.z - hz);
      }
      lastX = c.x; lastZ = c.z;
      const v = c.speed, world = c.world, sea = c.sea, t = c.t;
      const act = c.acting && c.actId === 'venom' ? c.actP : -1;
      const wantRaise = act >= 0 ? 1 : v < 0.3 ? 0.85 : 0.22;
      raise += (wantRaise - raise) * (1 - Math.exp(-dt * 3));
      const lunge = act >= 0 ? (act < 0.35 ? -0.4 * smooth01(act / 0.35) : act < 0.5 ? lerp(-0.4, 1, smooth01((act - 0.35) / 0.15)) : 1 - smooth01((act - 0.5) / 0.4)) : 0;
      strike += (lunge - strike) * (1 - Math.exp(-dt * 30));
      // walk the trail once, placing every bone at its arc distance behind the head
      const amp = L * 0.05 * (0.35 + 0.65 * Math.min(1, v / 3)), kw = 6.2832 / (L * 0.42);
      let j = headI, ax = c.x, az = c.z, acc = 0, n = 0, nx = px[j], nz = pz[j], segLen = Math.hypot(nx - ax, nz - az);
      const sh = Math.sin(c.heading), ch = Math.cos(c.heading);
      for (let i = 0; i <= SN; i++) {
        const want = i * seg;
        while (acc + segLen < want && n < count - 1) { acc += segLen; ax = nx; az = nz; j = (j + 1) % TRAIL; n++; nx = px[j]; nz = pz[j]; segLen = Math.hypot(nx - ax, nz - az); }
        const f = segLen > 1e-6 ? clamp((want - acc) / segLen, 0, 1.5) : 0;
        let x = ax + (nx - ax) * f, z = az + (nz - az) * f;
        const tl = segLen > 1e-6 ? segLen : 1, txn = (ax - nx) / tl, tzn = (az - nz) / tl;
        const env = sm(0, L * 0.2, want), wob = Math.sin((travelled - want) * kw + (v < 0.3 ? Math.sin(t * 0.6) * 0.4 : 0)) * amp * env;
        x += tzn * wob; z -= txn * wob;
        // the raised forebody: an S above the ground, head level; a strike throws it forward
        const u = want / (L * 0.24), up = u < 1 ? raise * L * 0.1 * (1 - u) * (1 - u) * (1 + 1.6 * u) : 0;
        if (u < 1) { const fw = strike * L * 0.12 * (1 - u) * (1 - u); x += sh * fw; z += ch * fw; }
        const g = heightAt(world, x, z), r = i === 0 ? R * 0.95 : radius(want);
        bx[i] = x; bz[i] = z; by[i] = Math.max(g, sea - r * 0.4) + r * 0.86 + up;
      }
      // bones: world → the group's frame; orient each along the body
      const ox = c.x, oy = c.y, oz = c.z;
      for (let i = 0; i < SN; i++) {
        const a = Math.max(0, i - 1), e = i + 1;
        let dx = bx[a] - bx[e], dy = by[a] - by[e], dz = bz[a] - bz[e];
        if (i === 0) { const k = 0.55; const l = Math.hypot(dx, dz) || 1; dx = dx / l * (1 - k) + sh * k; dz = dz / l * (1 - k) + ch * k; dy = dy / l * 0.35; }
        const wx = bx[i] - ox, wz = bz[i] - oz;
        b[i].position.set(wx * ch - wz * sh, by[i] - oy, wx * sh + wz * ch);
        const yaw = Math.atan2(dx, dz) - c.heading, hl = Math.hypot(dx, dz);
        b[i].rotation.set(-Math.atan2(dy, hl), yaw, i === 0 ? c.turn * 0.2 : 0);
      }
      b[JAW].rotation.x = act >= 0 ? 0.9 * sm(0.3, 0.5, act) * (1 - sm(0.6, 0.85, act)) : 0;
      const flick = Math.max(0, Math.sin(t * 1.3)) > 0.86 && act < 0 ? 1 : 0;
      b[TONGUE].scale.z = lerp(0.05, 1, flick); b[TONGUE].rotation.x = flick * 0.25 * Math.sin(t * 38);
    },
    dispose() { rig.dispose(); },
  };
}

// ─────────────────────────────────────────────── dolphin ───────────────────────────────────────────────
const DB = { root: 0, body: 1, chest: 2, head: 3, t1: 4, t2: 5, t3: 6, fluke: 7, finL: 8, finR: 9 };

export function createDolphinForm(engine, def, auraColor) {
  const L = def.length || 2.6, R = 0.105 * L * (def.size || 1), C = lin(def.color), A = lin(def.accent), CAPE = [C[0] * 0.55, C[1] * 0.55, C[2] * 0.6];
  const Z = (f) => (f - 0.56) * L;            // f = 0 at the fluke notch … 1 at the beak tip; the origin sits at the body's thickest part
  const defs = [
    { name: 'root', parent: -1, pos: [0, 0, 0] }, { name: 'body', parent: 0, pos: [0, 0, 0] }, { name: 'chest', parent: 1, pos: [0, 0, Z(0.68)] }, { name: 'head', parent: 2, pos: [0, 0, Z(0.8)] },
    { name: 't1', parent: 1, pos: [0, 0, Z(0.42)] }, { name: 't2', parent: 4, pos: [0, 0, Z(0.28)] }, { name: 't3', parent: 5, pos: [0, 0, Z(0.15)] },
    { name: 'fluke', parent: 6, pos: [0, 0, Z(0.06)] }, { name: 'finL', parent: 2, pos: [R * 0.8, -R * 0.55, Z(0.7)] }, { name: 'finR', parent: 2, pos: [-R * 0.8, -R * 0.55, Z(0.7)] },
  ];
  // radius profile [f, half width, dorsal, ventral, y offset]
  const P = [[0.02, 0.05, 0.1, 0.1, 0.02], [0.08, 0.1, 0.2, 0.2, 0.02], [0.18, 0.22, 0.38, 0.36, 0.02], [0.3, 0.5, 0.62, 0.6, 0.01], [0.42, 0.82, 0.86, 0.84, 0], [0.56, 1, 1, 1, 0], [0.68, 0.95, 0.94, 0.98, 0], [0.76, 0.8, 0.84, 0.86, 0],
    [0.82, 0.6, 0.74, 0.62, 0.02], [0.86, 0.42, 0.56, 0.4, -0.04], [0.895, 0.24, 0.2, 0.22, -0.16], [0.95, 0.17, 0.13, 0.14, -0.2], [0.99, 0.11, 0.09, 0.09, -0.22], [1.0, 0.04, 0.04, 0.04, -0.22]];
  const g = new Geo(true), eye = new Geo(true);
  const chain = [[0.06, DB.fluke], [0.15, DB.t3], [0.28, DB.t2], [0.42, DB.t1], [0.56, DB.body], [0.68, DB.chest], [0.8, DB.head]];
  const fOf = (t) => 0.02 + t * 0.98;
  const wfn = (f, w) => {
    if (f <= chain[0][0]) { w[0] = chain[0][1]; w[1] = w[0]; w[2] = 0; return; }
    for (let i = 0; i < chain.length - 1; i++) if (f <= chain[i + 1][0]) { w[0] = chain[i][1]; w[1] = chain[i + 1][1]; w[2] = sm(chain[i][0], chain[i + 1][0], f); return; }
    w[0] = DB.head; w[1] = DB.head; w[2] = 0;
  };
  const tier = heroTier(engine);
  g.loft(P.map((p) => [0, p[4] * R, Z(p[0]), p[1] * R, p[2] * R, p[3] * R]), { n: [46, 64, 64][tier], seg: [26, 32, 32][tier], capS: true, capE: true, vScale: 1 / L, weights: (t, w) => wfn(fOf(t), w),
    col: (t, s, out, a) => {
      const f = fOf(t), line = 0.5 + 0.12 * Math.sin(f * 9) + (f > 0.86 ? 0.14 : 0);
      mixc(out, C, A, sm(line, line + 0.16, s), 1);
      if (s < 0.28) mixc(out, out, CAPE, (1 - s / 0.28) * sm(0.2, 0.4, f) * (1 - sm(0.8, 0.9, f)) * 0.8, 1);
      if (f > 0.895 && s > 0.42 && s < 0.5) mixc(out, out, [0.02, 0.02, 0.03], 0.7, 1);       // the line of the mouth
      const k = 0.94 + 0.1 * noise2(a * 12, f * 30); out[0] *= k; out[1] *= k; out[2] *= k;
    } });
  // fins: lofted blades (chord along Z, a little thickness)
  const fin = (path, bone, col) => g.loft(path, { n: 9, seg: 10, hint: [0, 0, 1], capE: true, capS: true, col, weights: typeof bone === 'function' ? bone : (t, w) => { w[0] = bone; w[1] = bone; w[2] = 0; } });
  const th = R * 0.055;
  fin([[0, R * 0.8, Z(0.52), R * 0.62, th * 1.5, th * 1.5], [0, R * 1.3, Z(0.49), R * 0.46, th * 1.2, th * 1.2], [0, R * 1.75, Z(0.44), R * 0.28, th, th], [0, R * 2.02, Z(0.39), R * 0.1, th * 0.5, th * 0.5], [0, R * 2.06, Z(0.365), R * 0.02, th * 0.2, th * 0.2]], DB.body, CAPE);
  for (const sx of [1, -1]) {
    const bone = sx > 0 ? DB.finL : DB.finR;
    fin([[sx * R * 0.7, -R * 0.5, Z(0.7), R * 0.34, th * 1.4, th * 1.4], [sx * R * 1.2, -R * 0.85, Z(0.67), R * 0.36, th * 1.1, th * 1.1], [sx * R * 1.65, -R * 1.2, Z(0.62), R * 0.24, th * 0.8, th * 0.8], [sx * R * 1.9, -R * 1.42, Z(0.57), R * 0.06, th * 0.3, th * 0.3]], bone, CAPE);
    fin([[sx * R * 0.05, R * 0.02, Z(0.05), R * 0.42, th * 1.6, th * 1.6], [sx * R * 0.7, R * 0.02, Z(0.03), R * 0.44, th * 1.2, th * 1.2], [sx * R * 1.35, R * 0.02, Z(-0.02), R * 0.3, th * 0.8, th * 0.8], [sx * R * 1.75, R * 0.02, Z(-0.07), R * 0.08, th * 0.3, th * 0.3]], DB.fluke, CAPE);
    eye.ball([sx * R * 0.6, -R * 0.02, Z(0.855)], [R * 0.07, R * 0.07, R * 0.08], [0.004, 0.004, 0.006], { weights: (t, w) => { w[0] = DB.head; w[1] = DB.head; w[2] = 0; }, seg: 8, rings: 5 });
  }
  const rig = new Rig(defs, { aura: auraColor, engine, axis: [0, 0, -1] });
  rig.setSize(Math.max(1, def.length || 2.6));
  // wet skin: a clear coat over a softer base, so a sharp streak of sky runs along the body
  rig.add(g.build(), mat(engine, 'skin', { color: 0xffffff, vertexColors: true, roughness: 0.35, repeat: [1, 1] }), true, true, { clearcoat: 0.7, clearcoatRoughness: 0.15 });
  rig.add(eye.build(), mat(engine, 'obsidian', { color: 0xffffff, vertexColors: true, roughness: 0.05 }), false, false);
  const b = rig.bones;
  let ph = 0, beat = 0, pitch = 0, show = 0;

  return {
    object: rig.group,
    kit: rig,
    height: R * 2.1,
    update(c, dt) {
      const v = c.speed, t = c.t, k = 1 - Math.exp(-dt * 8);
      const guide = c.acting && c.actId === 'guide' ? smooth01(c.actP / 0.2) * (1 - smooth01((c.actP - 0.75) / 0.25)) : 0;
      show += (guide - show) * (1 - Math.exp(-dt * 10));
      const wantBeat = clamp(0.25 + v / 9 + Math.abs(c.vy) * 0.06, 0.25, 1.25) * (c.leap ? 0.6 : 1) + show * 0.6;
      beat += (wantBeat - beat) * k;
      ph += dt * (2.2 + Math.min(v, 22) * 0.42 + show * 5);
      if (ph > 6283.2) ph -= 6283.2;
      // beached: lying on the sand, barely moving
      const beached = c.ground > c.sea - 0.05 ? 1 : 0, amp = beat * (1 - beached * 0.8);
      pitch += ((-c.pitch - show * 1.25) - pitch) * k;
      const s0 = Math.sin(ph), s1 = Math.sin(ph - 0.9), s2 = Math.sin(ph - 1.8), s3 = Math.sin(ph - 2.7);
      b[DB.root].position.y = (1 - beached) * (c.leap ? 0 : 0.03 * Math.sin(t * 1.3)) + show * 0.55 * (def.length || 2.6) * 0.4;
      b[DB.body].rotation.set(pitch + 0.05 * amp * s0, 0, -c.roll - c.turn * 0.35 + beached * 0.5);
      b[DB.chest].rotation.x = -0.05 * amp * s0; b[DB.chest].rotation.y = c.turn * 0.18;
      b[DB.head].rotation.x = -0.07 * amp * s1 + show * 0.25 * Math.sin(t * 9); b[DB.head].rotation.y = c.turn * 0.22;
      b[DB.t1].rotation.set(0.1 * amp * s1, -c.turn * 0.2, 0);
      b[DB.t2].rotation.set(0.16 * amp * s2, -c.turn * 0.25, 0);
      b[DB.t3].rotation.set(0.24 * amp * s3, -c.turn * 0.2, 0);
      b[DB.fluke].rotation.x = 0.42 * amp * Math.sin(ph - 3.7);
      const sweep = clamp(v / 16, 0, 1);
      b[DB.finL].rotation.set(0, 0.35 * sweep - c.turn * 0.3, -0.25 * sweep + 0.12 * Math.sin(t * 1.9) * (1 - sweep) - show * 0.5);
      b[DB.finR].rotation.set(0, -0.35 * sweep - c.turn * 0.3, 0.25 * sweep - 0.12 * Math.sin(t * 1.9) * (1 - sweep) + show * 0.5);
    },
    dispose() { rig.dispose(); },
  };
}
