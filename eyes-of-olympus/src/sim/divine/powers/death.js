// DIVINE powers — Underworld: terror, curse, plague, reap, shades, tartarus.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { clamp, fin, EDGE } from '../env.js';
import { ok, live, nearCiv } from './common.js';

/** Spawn n creatures of a type scattered in a circle. Returns how many appeared. */
export function summonHost(c, type, n, radius, stance, scale = 1) {
  const { E, ops, rng } = c;
  let made = 0;
  for (let i = 0; i < n; i++) {
    const [dx, dz] = rng.disc(radius);
    const cr = ops.spawnCreature(type, clamp(c.x + dx, -EDGE, EDGE), clamp(c.z + dz, -EDGE, EDGE), { owner: 'god', stance, scale, count: 1, data: { summonedBy: c.id } });
    if (cr) made++;
  }
  if (made) E.god.deed('summoned', made);
  return made;
}

export const DEATH_POWERS = {
  // Dread of Phobos: blind panic
  terror(c) {
    const { E, ops, x, z, r, m } = c;
    let hostile = 0, own = 0;
    for (const p of ops.people(x, z, r)) { if (!p.alive) continue; if (p.civId !== 0 && ops.isHostile(p)) hostile++; else own++; }
    const h = E.spawn('terror', x, z, { r, dur: 12 * Math.sqrt(m), power: m });
    const fled = h ? fin(h.data.fled) : 0;
    E.god.deed('terrified', fled);
    E.xp('wrath', 0.3 + own * 0.3 + hostile * 3, hostile ? 'routed the raiders' : 'spread terror', x, z, false);
    if (hostile) E.xp('grace', hostile * 2, 'defended the people', x, z, false);
    c.deed('terror', fled * 2, hostile > own, hostile > own ? ['protect', 'victory'] : [], r);
    return ok;
  },

  // Withering Curse: crops blacken, trees die, the soil turns sour
  curse(c) {
    const { E, ops, x, z, r, m } = c;
    if (E.isProtected(x, z)) { c.deed('ruin', 0, false, [], r); return ok; }      // it slides off the Aegis
    const soured = E.enrich(x, z, r, -0.6);
    let farms = 0;
    for (const b of ops.buildings(x, z, r, (v) => v.type === 'farm' && live(v))) if (!E.isProtected(b.x, b.z) && b.data) { if (b.data.growth > 0.05) farms++; b.data.growth = 0; }
    const trees = E.fellTrees(x, z, r, 0.6, false);
    E.spawn('curse', x, z, { r, dur: 120, power: m });
    E.god.deed('cursed');
    E.xp('wrath', Math.min(80, 0.3 + soured * 0.1 + farms * 4), 'withered the land', x, z, false);
    c.deed('ruin', soured * 0.2 + farms * 10 + trees * 0.2, false, [], r);
    return ok;
  },

  // Miasma: a creeping sickness
  plague(c) {
    const { E, ops, x, z, r, m, rng } = c;
    let n = 0;
    for (const p of ops.people(x, z, r)) {
      if (!p.alive || p.sick > 0 || (p.civId === 0 && E.isProtected(p.x, p.z)) || !rng.chance(0.5)) continue;
      ops.infect(p, 1 + Math.round(m)); if (p.sick > 0) n++;
    }
    E.spawn('miasma', x, z, { r, dur: 60 * Math.sqrt(m), power: m });
    E.god.deed('infected', n);
    E.xp('wrath', 0.3 + n * 2, 'loosed a plague', x, z, false);
    c.deed('plague', n * 5 + 5, false, [], r);
    return ok;
  },

  // Touch of Thanatos: quiet, certain death for every living thing in a small circle
  reap(c) {
    const { E, ops, st, x, z, r } = c, w = st.world;
    let dead = 0, hostile = 0;
    for (const p of ops.people(x, z, r)) { if (!p.alive) continue; const foe = p.civId !== 0 && ops.isHostile(p); if (E.slay(p, 'reaped')) { dead++; if (foe) hostile++; } }
    for (const f of ops.fauna(x, z, r)) if (E.cull(f, 'reaped')) dead++;
    for (const cr of ops.creatures(x, z, r)) {
      if (!cr.alive || cr.possessed) continue;
      const def = CREATURE_BY_ID[cr.type];
      // even the great ones feel it; lesser things simply stop
      if (cr.owner === 'titan' || (def && def.metal)) E.maul(cr, 5000 * c.m, 'reaped'); else if (E.maul(cr, fin(cr.maxHp) * 10 + 1, 'reaped')) dead++;
    }
    const trees = E.fellTrees(x, z, r, 1, false);
    E.blight(x, z, r, (i, wt) => { w.fertility[i] *= 1 - 0.5 * wt; }); E.fertilityChanged(x, z, r);
    E.god.deed('reaped', dead);
    E.impact('reap', x, z, r);
    c.deed('smite', dead * 10 + trees, hostile > 0 && hostile === dead, hostile ? ['protect'] : [], r + 60);
    return ok;
  },

  // Host of Shades: the unquiet dead rise and fall upon the living
  shades(c) {
    const { E, r, rank, opts } = c;
    const stance = opts.stance === 'guard' || opts.stance === 'roam' ? opts.stance : 'ravage';
    const n = summonHost(c, 'shade', 5 + 2 * rank, r, stance);
    E.xp('wrath', 4 + n, 'raised the unquiet dead', c.x, c.z, false);
    c.deed('summon', n * 6, stance === 'guard' && nearCiv(c), [], r + 80);
    return ok;
  },

  // Gate of Tartarus: the earth opens to the pit
  tartarus(c) {
    const { E, x, z, r, m } = c;
    E.spawn('chasm', x, z, { r, dur: 30, power: m });
    E.xp('wrath', 3, 'opened the pit', x, z, false);
    c.deed('quake', 300, false, [], r * 2);
    return ok;
  },
};
