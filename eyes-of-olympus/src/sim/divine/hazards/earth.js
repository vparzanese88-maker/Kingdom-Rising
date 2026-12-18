// DIVINE hazards — the earth: quake, chasm. See ../hazards.js for the spec shape. PURE JS.
import { heightAt, slopeAt, WORLD } from '../../world.js';
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { clamp, fin, smooth, EDGE } from '../env.js';

const live = (b) => b.status !== 'ruin';

export const EARTH_HAZARDS = {
  // ── quake: several seconds of shaking; damage by distance; cliffs slide ───────────────────────────
  quake: {
    every: 0.5,
    init(h, E) {
      E.impact('quake', h.x, h.z, h.r);
      E.scare(h.x, h.z, h.r * 1.3, h.dur + 8, 20);
    },
    tick(h, E, dt, age) {
      const st = E.state, w = st.world, ops = E.ops, rng = E.rng, pw = h.power;
      const share = dt / h.dur;                                        // fraction of the whole quake this tick carries
      // (a giant's stride — data.shake — frightens and fells trees but leaves roofs to the foot that treads on them)
      const bs = h.data && h.data.shake ? [] : ops.buildings(h.x, h.z, h.r, live);
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], k = Math.pow(1 - Math.hypot(b.x - h.x, b.z - h.z) / h.r, 1.4);
        if (k <= 0) continue;
        // over the whole quake: 450 + 75% of its strength at the epicentre, shaken unevenly
        if (E.wreck(b, (450 + fin(b.maxHp) * 0.75) * pw * k * share * rng.range(0.5, 1.5), 'earthquake') && rng.chance(0.12)) E.spawn('fire', b.x, b.z, { r: 9, dur: 20, power: 0.8, source: h.source });
      }
      const ps = ops.people(h.x, h.z, h.r);
      for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.alive) E.hurt(p, 26 * pw * share * (1 - Math.hypot(p.x - h.x, p.z - h.z) / h.r) * rng.range(0, 2), 'earthquake'); }
      const cs = ops.creatures(h.x, h.z, h.r * 0.6);
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i], def = CREATURE_BY_ID[c.type];
        if (h.source === 'titan' && def && def.titan) continue;             // the Titan's own stride does not shake it down
        if (c.alive && def && def.loco === 'walk') E.maul(c, 400 * pw * share, 'earthquake');
      }
      E.fellTrees(h.x, h.z, h.r * 0.7, 0.03 * dt * pw, false);
      // landslides: steep ground inside the circle gives way
      for (let k = 0; k < 4; k++) {
        const [dx, dz] = rng.disc(h.r), x = h.x + dx, z = h.z + dz;
        if (Math.abs(x) > EDGE || Math.abs(z) > EDGE || E.isProtected(x, z)) continue;
        if (heightAt(w, x, z) > w.seaLevel && slopeAt(w, x, z) > 0.55) {
          E.sculpt(x, z, 34, 'smooth', 0.55);
          E.sculpt(x, z, 26, 'noise', 1.2);
          E.fellTrees(x, z, 30, 0.6, true);
          E.settle(x, z, 36);
          E.impact('landslide', x, z, 34);
        }
      }
      // halfway through, the ground itself breaks: cracks and heaves across the heart of the quake
      if (age > h.dur * 0.5 && !h.data.settled) {
        h.data.settled = true;
        if (heightAt(w, h.x, h.z) > w.seaLevel - 2) E.sculpt(h.x, h.z, h.r * 0.6, 'noise', 1.6 * Math.min(2, pw));
        E.settle(h.x, h.z, h.r * 0.65);
      }
    },
  },

  // ── chasm: the pit opens, swallows, and closes to a scar ──────────────────────────────────────────
  chasm: {
    every: 0.5,
    init(h, E) {
      const d = h.data;
      d.open = 0; d.dug = 0; d.depth = fin(d.depth, 70 * Math.min(1.6, h.power));
      E.impact('quake', h.x, h.z, h.r * 1.5);
      E.scare(h.x, h.z, h.r * 1.6, h.dur, 40);
    },
    move(h, E, dt, age) {
      const d = h.data, left = h.dur - age;
      d.open = clamp(Math.min(smooth(0, 4, age), smooth(0, 5, left)), 0, 1);
    },
    tick(h, E, dt, age) {
      const st = E.state, w = st.world, d = h.data, ops = E.ops, R = h.r * 0.85;
      const left = h.dur - age;
      if (!E.isProtected(h.x, h.z)) swallow(h, E, dt, R * Math.max(0.3, d.open) * 0.92);
      // dig while opening; fill most of it back while closing (what stays is the scar)
      const want = left < 5 ? d.depth * (0.12 + 0.88 * smooth(0, 5, left)) : d.depth * smooth(0, 4, age);
      const delta = want - fin(d.dug);
      if (Math.abs(delta) > 0.4) {
        // the pit is carved to a plan made at the first stroke (a chasm already dug by an older save keeps the old brush)
        if (!d.plan && !(fin(d.dug) > 0)) d.plan = pitPlan(h, E, R);
        const ok = d.plan ? E.sculpt(h.x, h.z, R, 'plan', delta / d.depth, d.plan) : E.sculpt(h.x, h.z, R, delta > 0 ? 'lower' : 'raise', Math.abs(delta));
        if (ok) d.dug = want;
        h.y = Math.max(heightAt(w, h.x, h.z), w.seaLevel);
      }
    },
    end(h, E) {
      // the scar: dead, broken ground
      const w = E.state.world, R = h.r * 0.85, d = h.data;
      if (fin(d.dug) > d.depth * 0.15) {   // closed early
        const back = d.dug - d.depth * 0.12;
        if (d.plan) E.sculpt(h.x, h.z, R, 'plan', -back / d.depth, d.plan); else E.sculpt(h.x, h.z, R, 'raise', back);
        d.dug = d.depth * 0.12;
      }
      if (E.sculpt(h.x, h.z, R, 'noise', 3)) { E.blight(h.x, h.z, R, (i) => { w.fertility[i] = 0; }); E.fertilityChanged(h.x, h.z, R); }
      E.settle(h.x, h.z, R);
      E.god.deed('chasmsOpened');
    },
  },
};

/**
 * The shape of the pit, fixed at its first stroke: [vertex, metres to lower (negative: raised), …] (world.sculpt 'plan').
 * The sea is one surface over the whole map, so ground dug below it would read as a flat pool: the pit is carved down to
 * PIT_FLOOR metres above the sea and no lower (ground already under the sea is left alone). Where that leaves it shallow
 * (the low ground of a river town), the torn earth heaves up into a broken lip instead (up to LIP_MAX metres, a share of
 * the depth it could not dig): a steep inner wall round a glowing floor, a longer fall outside, so the chasm still gapes deep from its rim.
 */
export const PIT_FLOOR = 4, LIP_MAX = 22;
function pitPlan(h, E, R) {
  const w = E.state.world, d = h.data, sea = w.seaLevel, floor = sea + PIT_FLOOR, D = d.depth;
  const G = w.grid, C = WORLD.CELL, half = WORLD.HALF;
  const lip = clamp((D - Math.max(0, heightAt(w, h.x, h.z) - floor)) * 0.35, 0, LIP_MAX);
  const ph = (fin(h.id) * 2.399) % 6.283;
  const plan = [];
  E.cells(h.x, h.z, R, (i, wt, dd) => {
    const h0 = w.height[i];
    if (!(h0 > sea + 0.5)) return;                                   // the sea floor and the shore's edge stay as they are
    let a = Math.min(D * wt, Math.max(0, h0 - floor));
    if (lip > 0) {
      const ang = Math.atan2((Math.floor(i / G)) * C - half - h.z, (i % G) * C - half - h.x);
      const jag = 1 + 0.2 * Math.sin(3 * ang + ph) + 0.12 * Math.sin(7 * ang + 2 * ph) + 0.07 * Math.sin(13 * ang + 3 * ph);
      a -= lip * jag * smooth(0.42, 0.66, dd) * (1 - smooth(0.7, 1, dd));   // a steep inner wall, a longer fall outside
    }
    a = Math.round(a * 100) / 100;
    if (a !== 0) plan.push(i, a);
  });
  return plan;
}

/** Whatever stands within rr of the pit falls forever. */
function swallow(h, E, dt, rr) {
  const st = E.state, w = st.world, d = h.data, ops = E.ops;
  const ps = ops.people(h.x, h.z, rr);
  for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (p.alive && E.slay(p, 'tartarus')) { p.lost = true; p.deadT = st.time.t - 1e6; } }
  for (const p of ops.corpses(h.x, h.z, rr)) { p.lost = true; p.deadT = st.time.t - 1e6; }
  const bs = ops.buildings(h.x, h.z, rr, live);
  for (let i = 0; i < bs.length; i++) { E.raze(bs[i], 'tartarus'); bs[i].y = heightAt(w, bs[i].x, bs[i].z); }
  const cs = ops.creatures(h.x, h.z, rr);
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i], def = CREATURE_BY_ID[c.type];
    if (!c.alive || c.possessed || (def && def.loco === 'fly' && c.y > h.y + d.depth)) continue;
    // a Titan was chained down there for an age: the pit drags at it once, terribly, and it climbs out again
    if (def && def.titan) { const got = d.titans || (d.titans = {}); if (!got[c.id]) { got[c.id] = 1; E.maul(c, 0.12 * c.maxHp * h.power, 'tartarus'); } continue; }
    E.maul(c, 25000 * dt, 'tartarus');
  }
  const fs = ops.fauna(h.x, h.z, rr);
  for (let i = 0; i < fs.length; i++) if (fs[i].type !== 'gull') E.cull(fs[i], 'tartarus');
  // boats over the pit go down into it (a skyship rides high above); the civ core refits a fleet from a harbour still standing
  const B = st.boats;
  if (B) for (let i = B.length - 1; i >= 0; i--) {
    const bt = B[i];
    if (bt.kind === 'skyship' || Math.hypot(bt.x - h.x, bt.z - h.z) >= rr) continue;
    B.splice(i, 1);
    E.god.deed('shipsSunk');
    E.emit('boat:sunk', { boat: bt, by: null });
  }
  E.fellTrees(h.x, h.z, rr, 1, true);
  for (const o of st.hazards) if ((o.kind === 'fire' || o.kind === 'lava') && o.dur > 0 && Math.hypot(o.x - h.x, o.z - h.z) < rr) E.expire(o);
}
