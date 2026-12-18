// DIVINE powers — Sea: sea_bounty, spring, wave, whirlpool, flood, deluge.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { heightAt } from '../../world.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { fin } from '../env.js';
import { nearestShore } from '../hazards/sea.js';
import { ok, no, mine, live, onLand, nearCiv, census } from './common.js';

/** Begin a world-ender: mark the story, tell the world, and make sure nothing shelters anyone. */
export function beginWorldEnd(c, kind, text) {
  const { E, st } = c;
  if (!st.story.flags) st.story.flags = {};
  const first = !st.story.flags.worldEnded;
  if (first) { st.story.flags.worldEnded = c.id; st.story.flags.worldEndedT = st.time.t; E.god.deed('worldsEnded'); }
  const h = E.spawn(kind, st.civ.center.x, st.civ.center.z, { dur: Infinity, power: c.m, data: { powerId: c.id, doom: true } });
  if (first) {
    for (const o of st.hazards) if (o.kind === 'aegis') E.expire(o);
    E.log(text, 'divine', st.civ.center.x, st.civ.center.z);
    E.xp('wrath', 60, 'began the end of the world', st.civ.center.x, st.civ.center.z, false);
  }
  c.deed('doom', 1000, false, [], 0);
  return h;
}

export const SEA_POWERS = {
  // Bounty of the Deep: shoals crowd the shore
  sea_bounty(c) {
    const { E, ops, st, x, z, r, m } = c, w = st.world;
    const sea = onLand(c) ? nearestShore(w, x, z, true, r, 16) : { x, z };
    const fishers = ops.buildings(x, z, r + 80, (b) => { const d = BUILDING_BY_ID[b.type]; return live(b) && !!d && d.role === 'fisher'; });
    let xp = 0.3;
    if (sea) {
      // one shoal per place: a second casting fattens the first
      const near = w.nodes.find((n) => n.kind === 'fish' && Math.hypot(n.x - sea.x, n.z - sea.z) < 60);
      if (near) { if (near.amount < 1e8) near.amount += 300 * m; xp += 1; }
      else { ops.addNode('fish', sea.x, sea.z, Math.round(600 * m), 14); xp += nearCiv(c, sea.x, sea.z, 500) ? 8 : 1.5; }
    }
    if (fishers.length) { ops.addResource('food', fishers.length * 15 * m); xp += fishers.length * 3; E.god.deed('fed', fishers.length * 15); }
    if (!sea && !fishers.length) return no('There is no sea here to fill');
    // near the god's people the shoals come right up the beaches: whoever has a basket gathers fish, boats or none
    if (sea && nearCiv(c, sea.x, sea.z, 300)) {
      const { pop, hungry } = census(c), food = Math.round((30 + Math.min(150, pop * 0.8)) * m);
      ops.addResource('food', food); E.god.deed('fed', food);
      xp += Math.min(30, food * 0.08) + (hungry ? Math.min(20, hungry) : 0);
      for (const p of ops.people(sea.x, sea.z, r + 120, mine)) if (p.hunger > 50) p.hunger = Math.max(20, p.hunger - 35);
      E.log('Silver fish leap onto the beaches in their thousands. The people gather them by the basket.', 'divine', sea.x, sea.z);
    }
    E.spawn('blessing', sea ? sea.x : x, sea ? sea.z : z, { r, dur: 180, power: m, data: { type: 'bounty' } });
    E.xp('grace', Math.min(80, xp), 'filled the nets', x, z, false);
    c.deed('food', fishers.length * 15 + 5, true, ['food'], r);
    return ok;
  },

  // Sacred Spring: sweet water breaks from the rock
  spring(c) {
    const { E, ops, st, x, z, r, m } = c;
    if (!onLand(c)) return no('A spring needs rock to break from');
    const before = st.hazards.length;
    const h = E.spawn('spring', x, z, { r, dur: Infinity, power: m });
    if (!h) return no('The rock will not give water here');
    const fresh = st.hazards.length > before;
    if (fresh) E.god.deed('springs');                                   // (the water itself — a 'spring' node — comes with the hazard)
    const greened = E.enrich(x, z, r, 0.35, 0.85);
    let eased = 0;
    for (const p of ops.people(x, z, r, mine)) {
      if (p.sick > 0 && c.rng.chance(0.5)) { ops.cure(p); eased++; E.god.deed('cured'); }
      if (p.health < 100) ops.healPerson(p, 30 * m);
    }
    E.xp('grace', Math.min(90, (fresh ? 6 : 0.5) + eased * 5 + greened * 0.3), 'struck a spring', x, z, false);
    c.deed('water', 10 + eased * 5, true, ['rain', 'heal'], r);
    return ok;
  },

  // Great Wave: the sea rears up and rushes inland
  wave(c) {
    const { E, x, z, r, m } = c;
    const h = E.spawn('wave', x, z, { r, power: m });
    if (!h) return no('The sea will not rise');
    E.xp('wrath', 1, 'raised the sea', x, z, false);
    c.deed('wave', 60, false, [], r * 2);
    return ok;
  },

  // Maw of the Deep: a whirlpool opens in the sea
  whirlpool(c) {
    const { E, st, x, z, r, m } = c, w = st.world;
    let at = { x, z };
    if (heightAt(w, x, z) > w.seaLevel - 0.5) at = nearestShore(w, x, z, true, 400, 16);
    if (!at) return no('Cast it on the sea');
    const h = E.spawn('whirlpool', at.x, at.z, { r, dur: 40 * Math.sqrt(m), power: m });
    if (!h) return no('Cast it on the sea');
    c.x = at.x; c.z = at.z;
    E.xp('wrath', 1, 'opened the deep', at.x, at.z, false);
    E.log(st.boats.length ? 'The sea turns about a maw of the deep. Every hull within reach of it is being drawn in.'
      : 'The sea turns about a maw of the deep. The shoals go down into it, and the waves batter the low shore.', 'divine', at.x, at.z);
    c.deed('maelstrom', 20, false, [], r * 2);
    return ok;
  },

  // Rising Tide: the sea climbs the land for a season, then withdraws
  flood(c) {
    const { E, st, m } = c;
    const cur = st.hazards.find((h) => h.kind === 'flood' && h.dur > 0);
    if (cur) {
      // already rising: it climbs higher and the season starts again from high water
      cur.data.peak = Math.min(fin(cur.data.base) + 60, fin(cur.data.peak) + 4 * m);
      const age = st.time.t - cur.t0;
      if (age > cur.dur * 0.25) cur.t0 = st.time.t - cur.dur * 0.25;
    } else {
      E.spawn('flood', st.civ.center.x, st.civ.center.z, { dur: 200, power: m });
      E.log('The sea is climbing the land.', 'divine');
    }
    E.xp('wrath', cur ? 1 : 8, 'raised the tide', c.x, c.z, false);
    c.deed('flood', 120, false, [], 0);
    return ok;
  },

  // The Great Deluge: the sea rises and does not stop
  deluge(c) {
    beginWorldEnd(c, 'deluge', 'The Great Deluge has begun. The sea rises, and it will not stop.');
    c.ops.setWeather('storm', Infinity);
    return ok;
  },
};
