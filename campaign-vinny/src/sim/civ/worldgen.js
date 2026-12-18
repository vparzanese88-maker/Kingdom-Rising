// Civ core · world dressing at newGame: forests by biome and resource nodes. Uses sim.rng (deterministic per seed).
import { WORLD, heightAt, slopeAt, fertilityAt } from '../world.js';
import { newId } from '../state.js';
import { fbm, smoothstep } from '../../core/rng.js';
import { kindFor } from './trees.js';

const TARGET_TREES = 15500;

/** Fill world.trees and world.nodes. Called once per new world, before founding. */
export function dressWorld(sim) {
  const st = sim.state, w = st.world, rng = sim.rng, s = st.seed | 0;
  w.trees.length = 0; w.nodes.length = 0;
  const sea = w.seaLevel;
  // ── forests: candidates on a jittered lattice, accepted with a density built from noise + biome ──
  const STEP = 11, cand = [];
  let sum = 0;
  for (let z = -WORLD.HALF + 20; z < WORLD.HALF - 20; z += STEP) {
    for (let x = -WORLD.HALF + 20; x < WORLD.HALF - 20; x += STEP) {
      const h = heightAt(w, x, z);
      if (h < sea + 1.4 || h > 350) continue;
      const forestN = fbm(x / 270 + 3.3, z / 270 - 8.2, s + 901, 3);
      let dens = smoothstep(0.46, 0.6, forestN) * 0.85;
      const up = smoothstep(80, 150, h);
      dens = Math.max(dens, up * (0.35 + 0.5 * smoothstep(0.35, 0.6, forestN)));     // pine uplands are wooded almost everywhere
      const olive = fbm(x / 170 - 5.1, z / 170 + 2.7, s + 911, 2);
      if (h < 90 && olive > 0.6) dens = Math.max(dens, 0.3);                           // open olive groves
      if (h < 7) dens = Math.max(dens * 0.4, (z / 1100 > 0 ? 0.3 : 0.06) * smoothstep(0.48, 0.62, fbm(x / 120, z / 120, s + 917, 2))); // palms on warm strands
      dens = Math.max(dens, 0.012);                                                    // lone trees on the plains
      if (fbm(x / 75 + 1.7, z / 75 + 4.4, s + 907, 2) < 0.32) dens *= 0.06;            // clearings and glades
      dens *= 1 - smoothstep(265, 345, h);                                             // treeline
      if (h < 150) dens *= 0.55 + 0.75 * fertilityAt(w, x, z);
      if (dens < 0.004) continue;
      const sl = slopeAt(w, x, z);
      if (sl > 1.0) continue;
      dens *= 1 - smoothstep(0.55, 1.0, sl);
      cand.push(x, z, h, dens); sum += dens;
    }
  }
  let scale = sum > 0 ? TARGET_TREES / sum : 0;
  // second estimate with clamping at 1, so dense forests do not make us undershoot
  let est = 0;
  for (let i = 0; i < cand.length; i += 4) est += Math.min(1, cand[i + 3] * scale);
  if (est > 0) scale *= TARGET_TREES / est;
  for (let i = 0; i < cand.length; i += 4) {
    const p = Math.min(1, cand[i + 3] * scale);
    if (rng.next() >= p) continue;
    const x = cand[i] + rng.range(-STEP * 0.48, STEP * 0.48), z = cand[i + 1] + rng.range(-STEP * 0.48, STEP * 0.48);
    const h = cand[i + 2];
    if (heightAt(w, x, z) < sea + 0.7) continue;                                        // the jitter must not push it into the surf
    const olive = fbm(x / 170 - 5.1, z / 170 + 2.7, s + 911, 2);
    let kind = kindFor(w, x, z, h, rng.next());
    if (h < 90 && h >= 7 && olive > 0.6 && p < 0.6) kind = rng.chance(0.85) ? 'olive' : 'cypress';
    const young = rng.chance(0.06);
    w.trees.push({ id: newId(st), x, z, kind, scale: young ? rng.range(0.3, 0.6) : rng.range(0.72, 1.12) + Math.min(0.2, p * 0.2), state: 0 });
  }
  w.treeVersion++;

  // ── resource nodes ──
  const node = (kind, x, z, amount, r) => { const n = { id: newId(st), x, z, kind, amount, r }; w.nodes.push(n); return n; };
  const far = (kind, x, z, d) => { for (const n of w.nodes) if (n.kind === kind && (n.x - x) ** 2 + (n.z - z) ** 2 < d * d) return false; return true; };
  const scatter = (kind, count, tries, ok, amount, radius, minDist) => {
    let made = 0;
    for (let i = 0; i < tries && made < count; i++) {
      const x = rng.range(-WORLD.HALF * 0.9, WORLD.HALF * 0.9), z = rng.range(-WORLD.HALF * 0.9, WORLD.HALF * 0.9);
      const h = heightAt(w, x, z);
      if (!ok(x, z, h) || !far(kind, x, z, minDist)) continue;
      node(kind, x, z, amount(), radius());
      made++;
    }
    return made;
  };
  const land = (h) => h > sea + 2;
  scatter('stone', 30, 6000, (x, z, h) => land(h) && h < 150 && slopeAt(w, x, z) < 0.6 && (h > 22 || rng.chance(0.3)), () => rng.int(700, 1800), () => rng.range(5, 10), 110);
  scatter('ore', 14, 8000, (x, z, h) => h > 35 && h < 230 && slopeAt(w, x, z) > 0.08 && slopeAt(w, x, z) < 0.8, () => rng.int(900, 2200), () => rng.range(4, 7), 150);
  scatter('marble', 10, 12000, (x, z, h) => h > 70 && h < 300 && slopeAt(w, x, z) > 0.2 && slopeAt(w, x, z) < 1.0, () => rng.int(2500, 4000), () => rng.range(6, 10), 130);
  scatter('crystal', 6, 20000, (x, z, h) => h > 290 && slopeAt(w, x, z) < 1.2, () => rng.int(1500, 2500), () => rng.range(4, 6), 90);
  scatter('berries', 40, 8000, (x, z, h) => land(h) && h < 90 && fertilityAt(w, x, z) > 0.35, () => rng.int(160, 320), () => rng.range(3, 5), 60);
  scatter('spring', 8, 8000, (x, z, h) => h > 25 && h < 220 && slopeAt(w, x, z) < 0.5, () => 1e9, () => 3, 220);
  // fish shoals: shallow-ish water with land not far off
  scatter('fish', 22, 12000, (x, z, h) => {
    if (h > sea - 3 || h < sea - 32) return false;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (heightAt(w, x + Math.cos(a) * 170, z + Math.sin(a) * 170) > sea + 0.5) return true; }
    return false;
  }, () => 1e9, () => rng.range(10, 18), 140);
  // the river rises from a spring at the foot of the massif
  if (w.river && w.river.length) node('spring', w.river[0].x, w.river[0].z, 1e9, 4);
}

/** Make sure a new settlement has the basics within reach: stone, forage, and a little wood nearby. */
export function ensureStartResources(sim, cx, cz) {
  const st = sim.state, w = st.world, rng = sim.rng;
  const has = (kind, d) => w.nodes.some((n) => n.kind === kind && (n.x - cx) ** 2 + (n.z - cz) ** 2 < d * d);
  const place = (kind, d0, d1, amount, r) => {
    for (let i = 0; i < 60; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(d0, d1), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const h = heightAt(w, x, z);
      if (h > w.seaLevel + 2 && slopeAt(w, x, z) < 0.5) { w.nodes.push({ id: newId(st), x, z, kind, amount, r }); return true; }
    }
    return false;
  };
  if (!has('stone', 260)) place('stone', 130, 220, rng.int(900, 1500), rng.range(6, 9));
  if (!has('berries', 170)) { place('berries', 60, 140, 260, 4); place('berries', 80, 160, 220, 4); }
  // the later ages need ore, marble and crystal within a day's haul: a city founded far from the hills finds a vein in the
  // nearest high ground it has (a workplace a kilometre off is never built — nobody can carry its stone there)
  const vein = (kind, d0, d1, amount, r, minH) => {
    let best = null, bh = -1e9;
    for (let i = 0; i < 90; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(d0, d1), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const h = heightAt(w, x, z), sl = slopeAt(w, x, z);
      if (h < w.seaLevel + Math.max(4, minH) || sl > 0.9) continue;
      const score = h - sl * 30;
      if (score > bh) { bh = score; best = { x, z }; }
    }
    if (!best) return false;
    w.nodes.push({ id: newId(st), x: best.x, z: best.z, kind, amount, r });
    return true;
  };
  if (!has('ore', 400)) vein('ore', 180, 360, rng.int(1400, 2200), rng.range(4, 7), 8);
  if (!has('marble', 420)) vein('marble', 200, 380, rng.int(2600, 3800), rng.range(6, 9), 10);
  if (!has('crystal', 440)) vein('crystal', 220, 400, rng.int(1600, 2400), rng.range(4, 6), 12);
}
