// DIVINE hazards — the sea: wave, whirlpool, flood, deluge (+ the shared drowning pass and the sea-level driver).
// See ../hazards.js for the spec shape. PURE JS.
import { heightAt } from '../../world.js';
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { clamp, fin, smooth, EDGE } from '../env.js';

const TAU = Math.PI * 2;
const live = (b) => b.status !== 'ruin';

/** Nearest point around (x,z) that is open water (wantWater) or dry land, by widening rings; null if none within reach. */
export function nearestShore(world, x, z, wantWater, reach = 1500, step = 32) {
  const sea = world.seaLevel;
  for (let r = step; r <= reach; r += step) {
    const n = Math.max(12, Math.floor(r / 14));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) > EDGE || Math.abs(pz) > EDGE) { if (wantWater) return { x: clamp(px, -EDGE, EDGE), z: clamp(pz, -EDGE, EDGE) }; continue; }
      const h = heightAt(world, px, pz);
      if (wantWater ? h < sea - 1.5 : h > sea + 0.5) return { x: px, z: pz };
    }
  }
  return null;
}

/** The sea level before any hazard started lifting it. */
export function seaBase(E) {
  const H = E.state.hazards;
  for (let i = 0; i < H.length; i++) { const d = H[i].data; if (d && d.base !== undefined && d.level !== undefined && H[i].dur > 0) return d.base; }
  return E.state.world.seaLevel;
}

/** Called once per sim step after the hazards: the highest demand among the sea-lifting hazards becomes world.seaLevel. */
export function driveSea(E) {
  const st = E.state, H = st.hazards;
  let level = null;
  for (let i = 0; i < H.length; i++) { const d = H[i].data; if (d && d.level !== undefined && d.base !== undefined && H[i].dur > 0) level = level === null ? d.level : Math.max(level, d.level); }
  if (level === null || level !== level) return;
  if (Math.abs(level - st.world.seaLevel) > 0.005) { st.world.seaLevel = level; E.emit('world:seaLevel', { level }); }
}
/** When a sea-lifting hazard ends and no other remains, the sea returns to its bed. */
function releaseSea(h, E) {
  const st = E.state;
  for (const o of st.hazards) if (o !== h && o.data && o.data.level !== undefined && o.dur > 0) return;
  const base = fin(h.data.base);
  if (st.world.seaLevel !== base) { st.world.seaLevel = base; E.emit('world:seaLevel', { level: base }); }
}

/**
 * Whatever the risen sea covers drowns: mortals, buildings, forest, herds, walking creatures; fires go out.
 * `d` (the hazard's data) keeps a rolling cursor so the forest is checked a slice at a time.
 */
export function drownPass(E, d, dt) {
  const st = E.state, w = st.world, sea = w.seaLevel, ops = E.ops, t = st.time.t;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i]; if (!p.alive) continue;
    const depth = sea - heightAt(w, p.x, p.z);
    if (depth > 1.1) E.hurt(p, (depth > 3 ? 45 : 16) * dt, 'drowned');
    else if (depth > -4 && p.shape == null && !(p.urge && p.urge.until > t + 4)) {
      // the water is at their heels: run from the nearest sea toward higher ground
      const e = 12, gx = heightAt(w, p.x + e, p.z) - heightAt(w, p.x - e, p.z), gz = heightAt(w, p.x, p.z + e) - heightAt(w, p.x, p.z - e), g = Math.hypot(gx, gz) || 1;
      p.urge = { kind: 'flee', until: t + 10, x: p.x - (gx / g) * 30, z: p.z - (gz / g) * 30 };
    }
  }
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; if (b.status === 'ruin') continue;
    const depth = sea - fin(b.y, heightAt(w, b.x, b.z));
    if (depth > 0.6) {
      if (b.status === 'burning') ops.extinguishBuilding(b);
      if (b.type === 'farm' && b.data) b.data.growth = 0;
      E.wreck(b, (12 + fin(b.maxHp) * 0.07) * dt * Math.min(3, depth), 'flood');
    }
  }
  const F = st.fauna;
  for (let i = 0; i < F.length; i++) { const f = F[i]; if (f.alive && f.type !== 'gull' && sea - heightAt(w, f.x, f.z) > 1) E.cull(f, 'drowned'); }
  const Cr = st.creatures;
  for (let i = 0; i < Cr.length; i++) {
    const c = Cr[i]; if (!c.alive) continue;
    const def = CREATURE_BY_ID[c.type];
    if (!def || def.loco !== 'walk') continue;
    if (sea - heightAt(w, c.x, c.z) > def.height * fin(c.scale, 1) * 0.8) E.maul(c, fin(c.maxHp, 100) * 0.12 * dt, 'drowned');
  }
  // forest, an eighth at a time
  const T = w.trees, n = T.length;
  if (n) {
    let cur = fin(d.treeCur) % n, killed = 0;
    const count = Math.min(n, Math.max(200, n >> 3));
    for (let k = 0; k < count; k++) {
      const tr = T[cur]; cur = (cur + 1) % n;
      if (tr.state < 2 && sea - heightAt(w, tr.x, tr.z) > 1.2) { ops.killTree(tr); killed++; }
    }
    d.treeCur = cur;
    if (killed) E.xp(E.track(), killed * 0.05, 'forest drowned', 0, 0, false);
  }
  for (const o of st.hazards) if ((o.kind === 'fire' || o.kind === 'lava') && o.dur > 0 && heightAt(w, o.x, o.z) < sea - 0.3) E.expire(o);
}

export const SEA_HAZARDS = {
  // ── wave: the sea rears up and rushes inland toward the chosen place ──────────────────────────────
  wave: {
    every: 0.2,
    init(h, E) {
      const st = E.state, w = st.world, d = h.data, tx = h.x, tz = h.z;
      let fx, fz, ax = tx, az = tz;
      if (fin(d.fromX, NaN) === d.fromX && fin(d.fromZ, NaN) === d.fromZ) { fx = d.fromX; fz = d.fromZ; }     // the caller chose where the sea comes from
      else if (heightAt(w, tx, tz) > w.seaLevel + 0.3) {
        const s = nearestShore(w, tx, tz, true) || { x: tx, z: clamp(tz + 600, -EDGE, EDGE) };
        const dx = s.x - tx, dz = s.z - tz, l = Math.hypot(dx, dz) || 1;
        fx = clamp(s.x + (dx / l) * 90, -EDGE, EDGE); fz = clamp(s.z + (dz / l) * 90, -EDGE, EDGE);
      } else {
        // cast on the sea: the wave rises there and runs for the nearest shore (or the city, if no shore is near)
        const land = nearestShore(w, tx, tz, false, 900) || st.civ.center;
        fx = tx; fz = tz; ax = land.x; az = land.z;
      }
      let dx = ax - fx, dz = az - fz; const l = Math.hypot(dx, dz);
      if (l < 1) { dx = 0; dz = -1; } else { dx /= l; dz /= l; }
      d.fromX = fx; d.fromZ = fz; d.dirX = dx; d.dirZ = dz; d.travelled = 0;
      d.length = Math.max(120, l + h.r * 0.9);
      d.height = fin(d.height, 12 * h.power);
      d.speed = 42; d.base = w.seaLevel;
      h.x = fx; h.z = fz; h.y = w.seaLevel;
      h.dur = d.length / d.speed + 1;
    },
    tick(h, E, dt) {
      const st = E.state, w = st.world, d = h.data, ops = E.ops, rng = E.rng, pw = h.power;
      const s0 = d.travelled, s1 = Math.min(d.length, s0 + d.speed * dt);
      d.travelled = s1;
      h.x = d.fromX + d.dirX * s1; h.z = d.fromZ + d.dirZ * s1; h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
      // the crest loses height as it climbs: it reaches ground up to `top` above the sea
      const top = fin(d.base) + d.height * (1 - 0.55 * (s1 / d.length));
      const mx = d.fromX + d.dirX * (s0 + s1) * 0.5, mz = d.fromZ + d.dirZ * (s0 + s1) * 0.5;
      const reach = Math.hypot(h.r, (s1 - s0) * 0.5) + 6;
      // true if the crest swept over (x,z) during this tick
      const swept = (x, z) => {
        const rx = x - d.fromX, rz = z - d.fromZ, s = rx * d.dirX + rz * d.dirZ;
        return s > s0 && s <= s1 && Math.abs(rx * d.dirZ - rz * d.dirX) < h.r && heightAt(w, x, z) < top;
      };
      if (!d.landed && heightAt(w, h.x, h.z) > w.seaLevel + 0.3) { d.landed = true; E.impact('wave', h.x, h.z, h.r); }
      const ps = ops.people(mx, mz, reach);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]; if (!p.alive || !swept(p.x, p.z) || (p.civId === 0 && E.isProtected(p.x, p.z))) continue;
        const carry = rng.range(15, 40);
        p.x = clamp(p.x + d.dirX * carry, -EDGE, EDGE); p.z = clamp(p.z + d.dirZ * carry, -EDGE, EDGE); p.tx = p.x; p.tz = p.z;
        E.hurt(p, rng.range(45, 115) * pw, 'drowned');
      }
      const bs = ops.buildings(mx, mz, reach + 10, live);
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i]; if (!swept(b.x, b.z)) continue;
        if (b.status === 'burning') ops.extinguishBuilding(b);
        if (b.type === 'farm' && b.data) b.data.growth = 0;
        E.wreck(b, (140 + fin(b.maxHp) * 0.4) * pw, 'wave');
      }
      const fs = ops.fauna(mx, mz, reach);
      for (let i = 0; i < fs.length; i++) if (fs[i].alive && swept(fs[i].x, fs[i].z) && rng.chance(0.6)) E.cull(fs[i], 'drowned');
      const cs = ops.creatures(mx, mz, reach);
      for (let i = 0; i < cs.length; i++) { const c = cs[i], def = CREATURE_BY_ID[c.type]; if (c.alive && def && def.loco === 'walk' && swept(c.x, c.z)) E.maul(c, 260 * pw, 'wave'); }
      // forest: saplings torn out, some grown trees snapped
      const ts = ops.trees(mx, mz, reach);
      let gone = null, felled = 0;
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i]; if (t.state >= 2 || !swept(t.x, t.z) || E.isProtected(t.x, t.z)) continue;
        if (t.scale < 0.6 && rng.chance(0.7)) { (gone || (gone = [])).push(t); felled++; } else if (rng.chance(0.3)) { ops.killTree(t); felled++; }
      }
      if (gone) ops.removeTrees(gone);
      if (felled) E.xp(E.track(), felled * 0.08, 'forest laid waste', h.x, h.z, false);
      const boats = st.boats;
      for (let i = boats.length - 1; i >= 0; i--) if (swept(boats[i].x, boats[i].z)) { boats.splice(i, 1); E.xp(E.track(), 3, 'ships sunk', h.x, h.z, false); E.god.deed('shipsSunk'); }
      for (const o of st.hazards) if (o.kind === 'fire' && o.dur > 0 && swept(o.x, o.z)) E.expire(o);
      if (s1 >= d.length) { E.impact('wave', h.x, h.z, h.r); E.expire(h); }
    },
  },

  // ── whirlpool: a maw in the sea ───────────────────────────────────────────────────────────────────
  whirlpool: {
    every: 0.25,
    init(h, E) { const w = E.state.world; if (heightAt(w, h.x, h.z) > w.seaLevel - 0.5) return false; h.y = w.seaLevel; return undefined; },
    tick(h, E, dt, age) {
      const st = E.state, w = st.world, ops = E.ops, pw = h.power;
      const pull = 14 * pw * smooth(0, 3, age), core = h.r * 0.18;
      // drag (dx,dz from the centre) inward with a swirl; returns true once inside the core
      const drag = (e) => {
        const dx = e.x - h.x, dz = e.z - h.z, dd = Math.hypot(dx, dz) || 1;
        if (dd > h.r) return false;
        const k = (pull * dt) / dd, sw = 0.8;
        e.x -= (dx + dz * sw) * k; e.z -= (dz - dx * sw) * k;
        return dd < core;
      };
      const boats = st.boats;
      for (let i = boats.length - 1; i >= 0; i--) if (drag(boats[i])) { boats.splice(i, 1); E.xp(E.track(), 4, 'ships sunk', h.x, h.z, false); E.god.deed('shipsSunk'); E.impact('splash', h.x, h.z, 20); }
      const ps = ops.people(h.x, h.z, h.r);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]; if (!p.alive || heightAt(w, p.x, p.z) > w.seaLevel) continue;
        if (drag(p)) E.slay(p, 'drowned'); else { p.tx = p.x; p.tz = p.z; E.hurt(p, 6 * dt, 'drowned'); }
      }
      const cs = ops.creatures(h.x, h.z, h.r);
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i], def = CREATURE_BY_ID[c.type];
        if (!c.alive || !def || def.loco === 'fly' || heightAt(w, c.x, c.z) > w.seaLevel) continue;
        drag(c); E.maul(c, 140 * dt * pw, 'maelstrom');
      }
      const fs = ops.fauna(h.x, h.z, h.r);
      for (let i = 0; i < fs.length; i++) { const f = fs[i]; if (f.alive && f.type !== 'gull' && heightAt(w, f.x, f.z) < w.seaLevel && drag(f)) E.cull(f, 'drowned'); }
      // its surge: the low shore round the maw is battered, and whoever stands at the waterline is pulled in
      const reach = h.r * 1.5, sea = w.seaLevel;
      const bs = ops.buildings(h.x, h.z, reach, live);
      for (let i = 0; i < bs.length; i++) { const b = bs[i]; if (heightAt(w, b.x, b.z) < sea + 4) E.wreck(b, (6 + fin(b.maxHp) * 0.01) * dt * pw, 'maelstrom'); }
      const shore = ops.people(h.x, h.z, reach);
      for (let i = 0; i < shore.length; i++) {
        const p = shore[i], gy = heightAt(w, p.x, p.z);
        if (!p.alive || gy > sea + 2 || gy <= sea) continue;
        const dx = h.x - p.x, dz = h.z - p.z, dd = Math.hypot(dx, dz) || 1;
        p.x += (dx / dd) * 3 * dt * pw; p.z += (dz / dd) * 3 * dt * pw;
        E.hurt(p, 3 * dt * pw, 'drowned');
      }
      // and the shoals in reach are swallowed
      const N = w.nodes;
      for (let i = 0; i < N.length; i++) { const n = N[i]; if (n.kind === 'fish' && n.amount < 1e8 && Math.hypot(n.x - h.x, n.z - h.z) < h.r) n.amount = Math.max(0, n.amount - 15 * dt * pw); }
    },
  },

  // ── flood: the sea climbs the land for a season, then withdraws ───────────────────────────────────
  flood: {
    every: 0.2,
    init(h, E) {
      const d = h.data;
      d.base = seaBase(E);
      d.peak = fin(d.peak, d.base + 9 * h.power);
      d.level = E.state.world.seaLevel; d.drownT = 0; d.crest = d.peak;
      h.r = 0; h.y = d.base;
    },
    tick(h, E, dt, age) {
      const d = h.data, prog = age / h.dur;
      const env = smooth(0, 0.25, prog) * (1 - smooth(0.7, 1, prog));
      // the high-water mark itself moves smoothly when a second casting raises it
      const crest = fin(d.crest, d.peak);
      d.crest = crest < d.peak ? Math.min(d.peak, crest + 0.8 * dt) : Math.max(d.peak, crest - 0.8 * dt);
      d.level = d.base + (d.crest - d.base) * env;
      d.drownT = fin(d.drownT) + dt;
      if (d.drownT >= 1) { drownPass(E, d, d.drownT); d.drownT = 0; }
    },
    end(h, E) { releaseSea(h, E); E.log('The sea has gone back to its bed. It leaves salt, silt and silence.', 'info'); },
  },

  // ── deluge: the sea rises and does not stop ───────────────────────────────────────────────────────
  deluge: {
    every: 0.2,
    init(h, E) {
      const st = E.state, d = h.data;
      for (const o of st.hazards) if (o.kind === 'deluge' && o.dur > 0) return o;
      d.base = seaBase(E); d.level = st.world.seaLevel; d.phase = 0; d.drownT = 0; d.doom = true;
      d.top = fin(d.top, 330);                                         // only the highest peaks will remember the world
      d.span = fin(d.span, 100);                                       // seconds until the sea stands at its height
      h.y = d.base;
      return undefined;
    },
    tick(h, E, dt, age) {
      const st = E.state, d = h.data;
      d.phase = clamp(age / d.span, 0, 1);
      // slow at first — time to see it coming — then faster and faster
      d.level = Math.max(fin(d.level), d.base + d.top * (0.25 * d.phase + 0.75 * d.phase * d.phase));
      d.drownT = fin(d.drownT) + dt;
      if (d.drownT >= 1) { drownPass(E, d, d.drownT); d.drownT = 0; }
      // those who reached the last peaks do not outlast the storm
      if (age > d.span + 6 && !d.finished) {
        const P = st.people; let left = 0, taken = 0;
        for (let i = 0; i < P.length && taken < 40; i++) if (P[i].alive) { if (E.slay(P[i], 'drowned')) taken++; else left++; }
        if (!left && taken < 40) { d.finished = true; E.log('The waters close over the last roof. The world is sea.', 'divine'); }
      }
    },
    end(h, E) { releaseSea(h, E); },
  },
};
