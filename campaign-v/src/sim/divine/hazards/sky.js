// DIVINE hazards — the sky: tornado, judgement. See ../hazards.js for the spec shape. PURE JS.
import { heightAt } from '../../world.js';
import { clamp, fin, EDGE } from '../env.js';

const live = (b) => b.status !== 'ruin';

/**
 * One divine thunderbolt: the flash goes through the weather system (the one place a bolt lands), and the god's own
 * kill radius, ignition and scorch are applied here. Shared by Thunderbolt, forks, Judgement and the world's end.
 * @returns {{killed:number, hit:number}} what it did
 */
export function divineBolt(E, x, z, o = {}) {
  const st = E.state, w = st.world, ops = E.ops, rng = E.rng;
  const R = fin(o.r, 12), m = fin(o.m, 1), big = !!o.big;
  if (E.byGod) E.god.deed('boltsThrown');
  // the god's own work first (so every death is counted as the god's), then the bolt itself lands
  let killed = 0, hit = 0;
  const ps = ops.people(x, z, R * 1.6);
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]; if (!p.alive) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    hit++;
    if (d < R * 0.55) { if (E.slay(p, 'lightning')) killed++; }
    else if (d < R) { if (E.hurt(p, 70 * m, 'lightning')) killed++; }
    else if (p.shape == null && !E.isProtected(p.x, p.z)) p.urge = { kind: 'flee', until: st.time.t + 10, x, z };
  }
  const bs = ops.buildings(x, z, R + 6, live);
  for (let i = 0; i < bs.length; i++) { hit++; E.wreck(bs[i], (big ? 900 : 260) * m + fin(bs[i].maxHp) * (big ? 0.5 : 0.12), 'lightning'); E.ignite(bs[i], big ? 0.9 : 0.6); }
  const cs = ops.creatures(x, z, R + 8);
  for (let i = 0; i < cs.length; i++) if (cs[i].alive) { hit++; E.maul(cs[i], (big ? 1200 : 320) * m, 'lightning'); }
  const fs = ops.fauna(x, z, R);
  for (let i = 0; i < fs.length; i++) if (fs[i].alive) { hit++; E.cull(fs[i], 'lightning'); }
  hit += E.burnTrees(x, z, R * 0.8, 0.85);
  ops.strikeLightning(x, z, { byGod: E.byGod, big });
  const land = heightAt(w, x, z) > w.seaLevel + 0.3;
  if (land && !E.isProtected(x, z)) {
    if (o.crater !== false) E.sculpt(x, z, Math.max(9, R * 0.7), 'crater', (big ? 2.2 : 1.1) * m);
    const dry = Math.max(fin(st.weather.rain), fin(st.weather.wetness) * 0.5) < 0.4;
    if (dry && rng.chance(big ? 0.9 : 0.5)) E.spawn('fire', x, z, { r: big ? 14 : 9, dur: 22, power: 0.9, source: E.byGod ? 'god' : 'world' });
  }
  return { killed, hit };
}

export const SKY_HAZARDS = {
  // ── tornado: wanders where it will ────────────────────────────────────────────────────────────────
  tornado: {
    every: 0.25,
    init(h, E) { const a = E.rng.range(0, Math.PI * 2), d = h.data; d.vx = fin(d.vx, Math.cos(a) * 9); d.vz = fin(d.vz, Math.sin(a) * 9); },
    move(h, E, dt, age) {
      const d = h.data, W = E.state.weather, rng = E.rng;
      let a = Math.atan2(d.vz, d.vx) + rng.gauss() * dt * 1.6;
      const sp = 9 + 3 * Math.sin(age * 0.7);
      d.vx = Math.cos(a) * sp + Math.sin(fin(W.windDir)) * fin(W.wind) * 0.15;
      d.vz = Math.sin(a) * sp + Math.cos(fin(W.windDir)) * fin(W.wind) * 0.15;
      h.x += d.vx * dt; h.z += d.vz * dt;
      if (Math.abs(h.x) > EDGE) { h.x = clamp(h.x, -EDGE, EDGE); d.vx = -d.vx; }
      if (Math.abs(h.z) > EDGE) { h.z = clamp(h.z, -EDGE, EDGE); d.vz = -d.vz; }
      h.y = E.ground(h.x, h.z);
    },
    tick(h, E, dt) {
      const ops = E.ops, rng = E.rng, st = E.state, pw = h.power;
      E.fellTrees(h.x, h.z, h.r, 0.9 * dt * pw, true);
      const bs = ops.buildings(h.x, h.z, h.r + 8, live);
      for (let i = 0; i < bs.length; i++) E.wreck(bs[i], (35 + fin(bs[i].maxHp) * 0.07) * dt * pw, 'tornado');
      const ps = ops.people(h.x, h.z, h.r * 2.6);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i]; if (!p.alive || (p.civId === 0 && E.isProtected(p.x, p.z))) continue;
        const dd = Math.hypot(p.x - h.x, p.z - h.z);
        if (dd < h.r * 1.2 && rng.next() < 1.2 * dt) {                 // snatched up and thrown
          const [dx, dz] = rng.disc(30 + h.r);
          p.x = clamp(p.x + dx, -EDGE, EDGE); p.z = clamp(p.z + dz, -EDGE, EDGE); p.tx = p.x; p.tz = p.z;
          E.hurt(p, rng.range(25, 75) * pw, 'tornado');
        } else if (p.shape == null) p.urge = { kind: 'flee', until: st.time.t + 8, x: h.x, z: h.z };
      }
      const fs = ops.fauna(h.x, h.z, h.r);
      for (let i = 0; i < fs.length; i++) if (rng.next() < 0.7 * dt) E.cull(fs[i], 'tornado');
      const cs = ops.creatures(h.x, h.z, h.r);
      for (let i = 0; i < cs.length; i++) if (cs[i].alive) E.maul(cs[i], 60 * dt * pw, 'tornado');
    },
  },

  // ── judgement: a hundred bolts in one breath ──────────────────────────────────────────────────────
  judgement: {
    every: 0.05,
    init(h) { h.data.bolts = 0; h.data.total = fin(h.data.total, 100); },
    tick(h, E, dt, age) {
      const d = h.data, rng = E.rng, ops = E.ops;
      const due = Math.min(d.total, Math.floor(d.total * Math.min(1, age / (h.dur * 0.9))));
      let n = Math.min(due - d.bolts, 12);
      if (n <= 0) return;
      // half the bolts seek out something standing; the rest fall anywhere in the circle
      const bs = ops.buildings(h.x, h.z, h.r, live), ps = ops.people(h.x, h.z, h.r);
      while (n-- > 0) {
        let x, z;
        const pick = rng.next();
        if (pick < 0.3 && bs.length) { const b = bs[Math.floor(rng.next() * bs.length)]; x = b.x + rng.range(-4, 4); z = b.z + rng.range(-4, 4); }
        else if (pick < 0.55 && ps.length) { const p = ps[Math.floor(rng.next() * ps.length)]; x = p.x; z = p.z; }
        else { const [dx, dz] = rng.disc(h.r); x = h.x + dx; z = h.z + dz; }
        d.bolts++;
        divineBolt(E, x, z, { r: 16, m: h.power * 1.5, big: d.bolts % 8 === 0, crater: d.bolts % 4 === 0 });
      }
    },
    end(h, E) {
      // nothing beneath is left standing
      const ops = E.ops;
      const bs = ops.buildings(h.x, h.z, h.r * 0.95, live);
      for (let i = 0; i < bs.length; i++) E.raze(bs[i], 'lightning');
      const ps = ops.people(h.x, h.z, h.r * 0.9);
      for (let i = 0; i < ps.length; i++) if (ps[i].alive) E.slay(ps[i], 'lightning');
      const cs = ops.creatures(h.x, h.z, h.r * 0.9);
      for (let i = 0; i < cs.length; i++) if (cs[i].alive) E.maul(cs[i], 4000 * h.power, 'lightning');
      E.burnTrees(h.x, h.z, h.r, 0.5);
      E.settle(h.x, h.z, h.r);
      E.impact('judgement', h.x, h.z, h.r);
    },
  },
};
