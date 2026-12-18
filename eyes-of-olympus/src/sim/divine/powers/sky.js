// DIVINE powers — Sky: lightning, rain, clear, fog, storm, rainbow, snow, tornado, judgement.
// One small handler per power: (c) → {ok, reason?}. `c` is the cast context built in ../cast.js. PURE JS.
import { clamp, fin, EDGE } from '../env.js';
import { divineBolt } from '../hazards/sky.js';
import { ok, mine, live, setMod, census, nearCiv } from './common.js';

/** Fires burning anywhere (hazards and roofs): what rain would put out. */
function firesBurning(c) {
  let n = 0;
  for (const h of c.st.hazards) if (h.kind === 'fire' && h.dur > 0) n++;
  for (const b of c.st.buildings) if (b.status === 'burning') n++;
  return n;
}

export const SKY_POWERS = {
  // Thunderbolt: slays, shatters and sets alight
  lightning(c) {
    const { E, ops, x, z, r, m } = c;
    const first = divineBolt(E, x, z, { r, m });
    let killed = first.killed, hit = first.hit;
    // Forked Lightning: the bolt leaps to one more target per rank
    const forks = E.aspect('forked_lightning');
    if (forks > 0) {
      const reach = 70 + r * 2, cand = [];
      for (const p of ops.people(x, z, reach)) if (p.alive && Math.hypot(p.x - x, p.z - z) > r) cand.push({ e: p, w: ops.isHostile(p) ? 0 : 2 });
      for (const cr of ops.creatures(x, z, reach)) if (cr.alive && !cr.possessed && Math.hypot(cr.x - x, cr.z - z) > r) cand.push({ e: cr, w: ops.isHostile(cr) ? 0 : 3 });
      for (const b of ops.buildings(x, z, reach, live)) if (Math.hypot(b.x - x, b.z - z) > r + 6) cand.push({ e: b, w: 4 });
      // hostile things first, then by distance
      cand.sort((a, b) => a.w - b.w || Math.hypot(a.e.x - x, a.e.z - z) - Math.hypot(b.e.x - x, b.e.z - z));
      for (let i = 0; i < forks && i < cand.length; i++) { const f = divineBolt(E, cand[i].e.x, cand[i].e.z, { r: r * 0.7, m: m * 0.7 }); killed += f.killed; hit += f.hit; }
    }
    c.deed('smite', killed * 10 + hit, false, [], r + 40);
    return ok;
  },

  // Gentle Rain: crops drink, fires die, wells fill
  rain(c) {
    const { E, ops, st, m } = c, W = st.weather;
    const already = W.forced && W.forced.kind === 'rain' && W.rain > 0.3;
    const fires = firesBurning(c), dry = fin(W.drought) > 0.3 || W.kind === 'drought';
    ops.setWeather('rain', 360 * m);
    for (const h of st.hazards) if (h.kind === 'fire' && h.dur > 0) h.power *= 0.6;       // the first drops already bite
    if (!already) {
      const { pop } = census(c);
      let xp = W.wetness < 0.3 ? 3 : 0.5;
      if (fires) xp += Math.min(60, fires * 4);
      if (dry) { xp += 30 + pop * 0.15; E.god.deed('droughtsBroken'); }
      E.xp('grace', xp, dry ? 'broke the drought' : fires ? 'quenched the fires' : 'sent rain', c.x, c.z, false);
      for (const b of st.buildings) if (b.type === 'farm' && b.civId === 0 && b.status === 'active' && b.data) b.data.growth = Math.min(1, fin(b.data.growth) + 0.1);
    }
    c.deed('rain', fires * 5 + (dry ? 50 : 5), true, fires ? ['rain', 'fire', 'protect'] : ['rain'], 0);
    return ok;
  },

  // Clear Skies: ends storms, fog, snow and drought
  clear(c) {
    const { E, ops, st, m } = c, W = st.weather, was = W.kind;
    const harsh = was === 'storm' || was === 'snow' || was === 'drought' || was === 'ash';
    const dull = was === 'fog' || was === 'rain' || was === 'cloudy';
    ops.setWeather('clear', 240 * m);
    if (W.snowCover > 0) W.snowCover = Math.max(0, W.snowCover - 0.3);
    if (st.civ.mods.boreas) delete st.civ.mods.boreas;
    if (st.civ.mods.mist) delete st.civ.mods.mist;
    E.xp('grace', harsh ? 16 + census(c).pop * 0.08 : dull ? 3 : 0.3, harsh ? 'calmed the heavens' : 'cleared the sky', c.x, c.z, false);
    c.deed('clear', harsh ? 30 : 4, true, harsh ? ['calm', 'mercy', 'sign'] : ['sign'], 0);
    return ok;
  },

  // Veil of Mist: raiders lose their way; so do shepherds
  fog(c) {
    const { E, ops, st, m } = c, t = st.time.t, civ = st.civ;
    const already = st.weather.forced && st.weather.forced.kind === 'fog';
    ops.setWeather('fog', 240 * m);
    setMod(c, 'mist', { work: 0.92, speed: 0.9 }, 240 * m);
    let lost = 0;
    for (const p of st.people) {
      if (!p.alive || p.civId === 0 || !ops.isHostile(p)) continue;
      // they wander off, away from the city they came for
      p.urge = { kind: 'flee', until: t + 90 * m, x: civ.center.x, z: civ.center.z };
      lost++;
    }
    // war-bands on the march or in the streets lose their way, one by one; the reward comes when a band turns back
    ops.swayRaids(0, 0, null, { kind: 'mist' });
    E.xp('wonder', already ? 0.3 : 3, 'veiled the land', c.x, c.z, false);
    c.deed('fog', lost * 8 + 3, lost > 0, lost ? ['protect'] : [], 0);
    return ok;
  },

  // Tempest: gales, floods of rain, and bolts that fall where they will
  storm(c) {
    const { E, ops, st, m, rng } = c, W = st.weather;
    const already = W.forced && W.forced.kind === 'storm';
    const dry = fin(W.drought) > 0.3 || W.kind === 'drought';
    ops.setWeather('storm', 240 * m);
    for (const h of st.hazards) if (h.kind === 'fire' && h.dur > 0) h.power *= 0.5;
    // the first bolts come down at once, wherever they will
    const n = Math.round(4 * m), civ = st.civ;
    for (let i = 0; i < n; i++) {
      const [dx, dz] = rng.disc(Math.max(350, fin(civ.radius, 100) * 2.5));
      divineBolt(E, clamp(civ.center.x + dx, -EDGE, EDGE), clamp(civ.center.z + dz, -EDGE, EDGE), { r: 11, m, big: i === 0 });
    }
    E.xp('wrath', already ? 0.5 : 5, 'loosed the tempest', c.x, c.z, false);
    if (dry) E.xp('grace', 20, 'broke the drought', c.x, c.z, false);
    c.deed('storm', 25, dry, dry ? ['rain'] : [], 0);
    return ok;
  },

  // Bow of Iris: joy, fertility and devotion for all beneath it
  rainbow(c) {
    const { E, ops, x, z, r, m } = c;
    const ps = ops.people(x, z, r, mine);
    let before = 0; for (const p of ps) before += fin(p.faith);
    ops.sway({ x, z, r }, 10 * m, -10);
    let gained = 0; for (const p of ps) gained += fin(p.faith);
    // (when the living world moves the hearts, it does so from the deed below: reckon what the sign is worth to them)
    gained = ops.heartsFollowDeeds() ? ps.reduce((a, p) => a + Math.min(10 * m, 100 - fin(p.faith)), 0) : Math.max(0, gained - before);
    E.spawn('blessing', x, z, { r, dur: 120, power: m, data: { type: 'rainbow' } });
    E.xp('grace', Math.min(70, 2 + gained * 0.06 + ps.length * 0.15), 'a sign in the sky', x, z, false);
    c.deed('sign', ps.length, true, ['sign', 'calm'], r);
    return ok;
  },

  // Breath of Boreas: winter out of season
  snow(c) {
    const { E, ops, st, m } = c, W = st.weather;
    const already = W.forced && W.forced.kind === 'snow';
    ops.setWeather('snow', 300 * m);
    setMod(c, 'boreas', { farm: 0.35, hunger: 1.25, speed: 0.85 }, 300 * m);
    let frozen = 0;
    for (const b of st.buildings) if (b.type === 'farm' && b.status !== 'ruin' && b.data && !E.isProtected(b.x, b.z)) { if (b.data.growth > 0.05) frozen++; b.data.growth = fin(b.data.growth) * 0.3; }
    for (const h of st.hazards) if (h.kind === 'fire' && h.dur > 0) h.power *= 0.6;
    E.xp('wrath', already ? 0.5 : Math.min(70, 6 + frozen * 2), 'winter out of season', c.x, c.z, false);
    c.deed('snow', 20 + frozen * 3, false, [], 0);
    return ok;
  },

  // Whirlwind: a funnel that wanders
  tornado(c) {
    const { E, x, z, r, m } = c;
    E.spawn('tornado', x, z, { r, dur: 45 * Math.sqrt(m), power: m });
    E.xp('wrath', 1, 'loosed a whirlwind', x, z, false);
    c.deed('storm', 30, false, [], r * 4);
    return ok;
  },

  // Storm of Judgement: a hundred thunderbolts in one breath
  judgement(c) {
    const { E, ops, x, z, r, m } = c;
    E.spawn('judgement', x, z, { r, dur: 5, power: m, data: { total: Math.round(100 * m) } });
    ops.setWeather('storm', 90);
    E.scare(x, z, r * 1.5, 30, 50);
    E.xp('wrath', nearCiv(c) ? 12 : 2, 'passed judgement', x, z, false);
    c.deed('smite', 200, false, [], r * 1.5);
    return ok;
  },
};
