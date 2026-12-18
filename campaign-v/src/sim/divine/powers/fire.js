// DIVINE powers — Fire: fire, hearth, forge, fury, scorch (channel), firestorm.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { fin } from '../env.js';
import { ok, mine, live, isHouse, setMod, nearCiv, onLand } from './common.js';
import { dampness, willedWet } from '../hazards/elements.js';

/** Say so when the weather takes the edge off the god's fire (so a fizzle is never silent). */
function rainNote(c) {
  const W = c.st.weather;
  if (dampness(W) <= 0.3) return;
  if (willedWet(W)) c.E.log('Your own rain is falling here: the fire gutters out in it. Clear the sky first if you want it to burn.', 'divine', c.x, c.z);
  else c.E.log('Rain hisses on your fire. It burns on, but more slowly, and spreads less.', 'divine', c.x, c.z);
}

const hasHearth = (b) => { const d = BUILDING_BY_ID[b.type]; return !!d && (d.cat === 'house' || d.cat === 'industry' || b.type === 'campfire'); };

/** Finish a construction site at once. Returns the labour the god saved (0 if it was not a site). */
export function finishSite(c, b) {
  if (b.status !== 'site' && fin(b.progress, 1) >= 1) return 0;
  const def = BUILDING_BY_ID[b.type], left = 1 - fin(b.progress);
  c.ops.completeBuilding(b);
  if (fin(b.progress, 1) < 1) return 0;
  c.E.god.deed('built');
  return (def ? def.work : 60) * left;
}

export const FIRE_POWERS = {
  // Kindle Flame: set forest, field or roof alight
  fire(c) {
    const { E, ops, x, z, r, m } = c;
    if (!onLand(c)) { E.impact('steam', x, z, r); return ok; }           // it hisses out on the water
    const hearths = ops.buildings(x, z, r, (b) => b.type === 'campfire' && live(b));
    if (hearths.length && !ops.buildings(x, z, r, (b) => live(b) && b.type !== 'campfire').length) {
      // touched to the Great Hearth alone, the flame is a gift
      for (const b of hearths) b.blessedUntil = Math.max(fin(b.blessedUntil), c.st.time.t + 240);
      ops.sway({ x, z, r: 80 }, 6, 0);
      E.xp('grace', 4, 'rekindled the hearth', x, z, false);
      c.deed('fire', 10, true, ['fire', 'sign'], 80);
      return ok;
    }
    let lit = E.burnTrees(x, z, r, 1);
    for (const b of ops.buildings(x, z, r + 4, live)) if (E.ignite(b, 0.7 * m)) lit++;
    for (const p of ops.people(x, z, r * 0.6)) if (p.alive && !E.isProtected(p.x, p.z)) { p.burning = Math.max(fin(p.burning), 5); E.hurt(p, 20 * m, 'fire'); lit++; }
    if (!E.isProtected(x, z)) { E.spawn('fire', x, z, { r, dur: 34, power: m }); rainNote(c); }
    c.deed('fire', lit * 3 + 2, false, [], r + 60);
    return ok;
  },

  // Sacred Hearth: warmth in winter, tireless craft
  hearth(c) {
    const { E, ops, st, x, z, r, m } = c;
    let homes = 0, forges = 0, warmed = 0;
    const until = st.time.t + 240 * m;
    for (const b of ops.buildings(x, z, r, (v) => live(v) && v.civId === 0 && hasHearth(v))) {
      if (fin(b.blessedUntil) < st.time.t + 60) { if (isHouse(b)) homes++; else forges++; }
      b.blessedUntil = Math.max(fin(b.blessedUntil), until);
    }
    for (const p of ops.people(x, z, r, mine)) { if (p.health < 100) { ops.healPerson(p, 10 * m); warmed++; } }
    const cold = st.weather.kind === 'snow' || st.time.season === 3;
    E.spawn('blessing', x, z, { r, dur: 240 * m, power: m, data: { type: 'hearth' } });
    ops.sway({ x, z, r }, 2, -5);
    E.xp('grace', Math.min(70, (0.3 + homes * 1 + forges * 3 + warmed * 0.3) * (cold ? 2 : 1)), cold ? 'warmth in winter' : 'blessed the hearths', x, z, false);
    c.deed('hearth', homes * 2 + forges * 4, true, homes + forges ? ['fire', 'calm'] : [], r);
    return ok;
  },

  // Divine Forge: finish every building under construction and fill the stores with worked metal
  forge(c) {
    const { E, ops, x, z, r, m } = c;
    let saved = 0, n = 0, civHere = false;
    for (const b of ops.buildings(x, z, r, (v) => v.civId === 0 && live(v))) { civHere = true; const w = finishSite(c, b); if (w > 0) { saved += w; n++; } }
    if (civHere || nearCiv(c, x, z, 0)) { const metal = 20 * m + n * 10; ops.addResource('metal', metal); E.god.deed('metalGiven', metal); }
    E.impact('forge', x, z, r);
    E.xp('wonder', Math.min(260, 0.3 + saved / 20 + (civHere ? 3 : 0)), n ? 'finished their works' : 'struck the anvil', x, z, false);
    c.deed('create', saved / 10 + 10, true, n ? ['sign'] : [], r);
    return ok;
  },

  // Fury of War: soldiers become terrible
  fury(c) {
    const { E, ops, st, x, z, r, m } = c;
    let soldiers = 0, foes = 0;
    for (const p of ops.people(x, z, r)) {
      if (!p.alive) continue;
      if (p.civId === 0 && (p.role === 'soldier' || p.hero)) { soldiers++; p.fear = 0; p.health = 100; if (p.urge && p.urge.kind !== 'muster') p.urge = null; }
      else if (p.civId !== 0 && ops.isHostile(p)) foes++;
    }
    const before = st.hazards.length;
    E.spawn('blessing', x, z, { r, dur: 60 * Math.sqrt(m), power: m, data: { type: 'fury' } });
    const fresh = st.hazards.length > before;
    setMod(c, 'fury', { defense: 2 }, 60);
    if (soldiers) st.civ.stats.hubris = Math.min(100, fin(st.civ.stats.hubris) + 3);
    const war = st.civ.atWar || foes > 0;
    E.xp('wrath', fresh ? Math.min(80, 0.3 + soldiers * 2 * (war ? 2 : 1)) : 0.3, 'roused the fury of war', x, z, false);
    c.deed('fury', soldiers * 5, war, war && soldiers ? ['victory', 'protect'] : [], r);
    return ok;
  },

  // Glare of Helios: hold to sweep a beam of sunfire across the land
  scorch(c) {
    const { E, ops, st, x, z, r, m, dt, phase, session: s } = c, w = st.world;
    if (phase === 'start') { s.burnT = 0; s.fireD = 0; s.deedT = 10; s.lx = x; s.lz = z; s.hazard = null; s.lit = false; }
    let h = s.hazard != null ? ops.getById('hazard', s.hazard) : null;
    if (phase === 'end') { if (h) E.remove(h.id); s.hazard = null; return ok; }
    if (!h) { h = E.spawn('sunray', x, z, { r, dur: Infinity, power: m, data: { last: st.time.t } }); s.hazard = h ? h.id : null; }
    if (h) { h.x = x; h.z = z; h.y = E.ground(x, z); h.r = r; h.data.last = st.time.t; }
    if (!(dt > 0)) return ok;
    s.burnT += dt; s.deedT += dt;
    s.fireD += Math.hypot(x - s.lx, z - s.lz); s.lx = x; s.lz = z;
    if (s.burnT >= 0.1) {
      const k = s.burnT; s.burnT = 0;
      for (const p of ops.people(x, z, r)) if (p.alive) { p.burning = Math.max(fin(p.burning), 4); E.hurt(p, 90 * m * k, 'sunfire'); }
      for (const b of ops.buildings(x, z, r + 4, live)) { E.wreck(b, (160 + fin(b.maxHp) * 0.25) * m * k, 'sunfire'); E.ignite(b, 0.8); }
      for (const cr of ops.creatures(x, z, r)) if (cr.alive && !cr.possessed) E.maul(cr, 380 * m * k, 'sunfire');
      for (const f of ops.fauna(x, z, r)) E.cull(f, 'sunfire');
      E.burnTrees(x, z, r, 2.5 * k);
      if (onLand(c) && !E.isProtected(x, z)) {
        E.blight(x, z, r, (i, wt) => { w.fertility[i] = Math.max(0, w.fertility[i] - 0.5 * k * wt); });
        // the beam leaves a line of fire behind it: where it first touches, one patch per brush-width swept, and where it lingers
        if (!s.lit || s.fireD > r * 0.9 || c.rng.chance(0.5 * k)) { s.lit = true; s.fireD = 0; E.spawn('fire', x, z, { r: r * 0.6, dur: 26, power: m }); }
      }
    }
    if (s.deedT > 2) { s.deedT = 0; E.fertilityChanged(x, z, r * 2); c.deed('fire', 40, false, [], r + 80); }
    return ok;
  },

  // Rain of Fire: burning stones fall like hail
  firestorm(c) {
    const { E, x, z, r, m } = c;
    E.spawn('firestorm', x, z, { r, dur: 14, power: m });
    rainNote(c);
    E.scare(x, z, r * 1.2, 20, 35);
    E.xp('wrath', 1, 'rained fire', x, z, false);
    c.deed('fire', 150, false, [], r * 1.5);
    return ok;
  },
};
