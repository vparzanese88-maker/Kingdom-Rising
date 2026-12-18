// DIVINE powers — Beasts: herd, wolves, banish, and one summon_<creature> per summonable creature.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { heightAt, cellIndex } from '../../world.js';
import { POWERS } from '../../data/powers.js';
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { fin } from '../env.js';
import { nearestShore } from '../hazards/sea.js';
import { ok, no, onLand, nearCiv, census } from './common.js';
import { pickCreature } from '../targets.js';

const STANCES = { guard: 1, roam: 1, ravage: 1 };

/** Summon the creature a power names. Shared by every summon_* power, Sown Men and Masterwork. */
export function summon(c, type, o = {}) {
  const { E, ops, st } = c, def = CREATURE_BY_ID[type], w = st.world;
  if (!def) return null;
  let x = fin(o.x, c.x), z = fin(o.z, c.z);
  if (def.loco === 'swim') {
    if (heightAt(w, x, z) > w.seaLevel - 2) { const s = nearestShore(w, x, z, true, 500, 20); if (!s) return null; x = s.x; z = s.z; }
  } else if (def.loco === 'walk' && heightAt(w, x, z) < w.seaLevel - 0.5) {
    const s = nearestShore(w, x, z, false, 300, 16); if (!s) return null; x = s.x; z = s.z;
  }
  const stance = STANCES[o.stance] ? o.stance : STANCES[c.opts.stance] ? c.opts.stance : STANCES[def.temper] ? def.temper : 'guard';
  // mastery adds a little size (Menagerie and Shepherd of Monsters are applied where the creature is made)
  const scale = (1 + 0.05 * (c.rank - 1)) * fin(o.scale, 1);
  const cr = ops.spawnCreature(type, x, z, { owner: 'god', stance, scale, data: { summonedBy: c.id } });
  if (cr) { E.god.deed('summoned'); E.impact('summon', x, z, Math.max(8, def.height * 1.5)); }
  return cr;
}

function summonPower(type) {
  return (c) => {
    const { E, st } = c, def = CREATURE_BY_ID[type];
    const same = st.creatures.reduce((n, v) => n + (v.alive && v.type === type && v.owner === 'god' ? 1 : 0), 0);
    const cr = summon(c, type);
    if (!cr) return no(def.loco === 'swim' ? 'Cast it on the sea' : 'It needs ground to stand on');
    c.x = cr.x; c.z = cr.z;
    // the first of a kind is a wonder; a crowd of them is not
    E.xp('wonder', (4 + def.level * 1.5) / (1 + same * 0.6), `summoned ${def.name}`, cr.x, cr.z, false);
    c.deed('summon', 10 + def.level * 3, cr.stance === 'guard', cr.stance === 'guard' && nearCiv(c, cr.x, cr.z) ? ['protect', 'sign'] : [], 120 + def.height * 4);
    return ok;
  };
}

/** Seconds a gifted herd stays calm at the place it was given (it grazes there rather than shying from people). */
export const HERD_CALM = 90;
const HERD_NOUN = { deer: ['a deer', 'deer'], goat: ['a goat', 'goats'], sheep: ['a sheep', 'sheep'], cattle: ['a cow', 'cattle'] };
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "A herd of 7 deer wanders out of the hills east of Eukarpia." */
export function herdLine(st, type, n, x, z) {
  const civ = st.civ, c = civ && civ.center, name = (civ && civ.alive !== false && civ.name) || '';
  const noun = HERD_NOUN[type] || [type, type];
  let where = '';
  if (c && name) {
    const dx = x - c.x, dz = z - c.z, R = fin(civ.radius, 40);
    where = dx * dx + dz * dz < R * R * 2.25 ? ` into the streets of ${name}` : ` ${COMPASS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8]} of ${name}`;
  }
  return n === 1 ? `${noun[0][0].toUpperCase()}${noun[0].slice(1)} wanders out of the hills${where}, a gift of the god.`
    : `A herd of ${n} ${noun[1]} wanders out of the hills${where}, a gift of the god.`;
}

export const BEAST_POWERS = {
  // Gift of Herds: deer, goats, sheep or cattle, as suits the land
  herd(c) {
    const { E, ops, st, x, z, r, rank } = c, w = st.world;
    if (!onLand(c)) return no('Herds need land to graze');
    const h = heightAt(w, x, z), woods = ops.trees(x, z, 60).length;
    const type = h > 120 ? 'goat' : woods > 8 ? 'deer' : w.fertility[cellIndex(w, x, z)] > 0.5 ? 'cattle' : 'sheep';
    const crowd = ops.fauna(x, z, 150).length;
    const herd = ops.spawnFauna(type, x, z, 5 + rank * 2, { makeRoom: true });
    const n = Array.isArray(herd) ? herd.length : 0;
    if (!n) return no('No beast answers');
    E.god.deed('herdsGiven');
    // the gift stays where it was given for a while (it does not bolt from the first mortal it sees), and is told of
    const H = st.living && Array.isArray(st.living.herds) ? st.living.herds.find((q) => q.id === herd[0].herd) : null;
    if (H) { H.calmUntil = st.time.t + HERD_CALM; H.tx = x; H.tz = z; H.until = Math.max(fin(H.until), st.time.t + HERD_CALM); if (H.mode === 'travel' || H.mode === 'flee') H.mode = 'graze'; }
    E.log(herdLine(st, type, n, x, z), 'good', x, z);
    const civ = st.civ, hungry = civ.alive && fin(civ.res.food) < census(c).pop * 3;
    E.xp('grace', crowd > 30 ? 0.5 : nearCiv(c) ? 6 + (hungry ? 6 : 0) : 1.5, 'gave herds', x, z, false);
    c.deed('food', n * 4, true, nearCiv(c) ? ['food'] : [], r + 100);
    return ok;
  },

  // Loose the Wolves: a hungry pack comes down from the hills
  wolves(c) {
    const { E, ops, x, z, r, rank } = c;
    if (!onLand(c)) return no('Wolves do not swim');
    const crowd = ops.fauna(x, z, 150, (f) => f.type === 'wolf').length;
    // the god's pack: great grey wolves, hungry, that raid the place they are sent to (people and folds) for a day or
    // more before slinking back to the hills; mastery makes the pack larger, tougher and longer at it
    const pack = ops.spawnFauna('wolf', x, z, 4 + rank, { raid: 120 * (1 + 0.5 * (rank - 1)), hpMult: 4 + rank, makeRoom: true });
    const n = Array.isArray(pack) ? pack.length : 0;
    if (!n) return no('No beast answers');
    E.god.deed('wolvesLoosed');
    E.xp('wrath', crowd > 20 ? 0.5 : nearCiv(c) ? 8 : 2, 'loosed the wolves', x, z, false);
    c.deed('wolves', n * 4, false, [], r + 100);
    return ok;
  },

  // Banish: unmake a creature and return it to myth
  banish(c) {
    const { E, ops, x, z } = c;
    // any creature at all — the Titan too, once it is worn down to a quarter of its strength (before that the mountain
    // holds it: sim.api.creatureRefuses says why). Slaying a monster is worth far more than sending it away.
    const first = pickCreature(E, x, z, c.entity, c.m);
    if (!first) return no('Choose a creature');
    const refused = ops.creatureRefuses(first, 'banish');
    if (refused) return no(refused);
    // mastery: from the second rank the word also takes the rest of its pack standing close by
    const gone = [first];
    const pack = first.data && first.data.pack;
    if (c.rank > 1 && pack) for (const v of ops.creatures(first.x, first.z, 30 * (c.rank - 1))) if (v !== first && v.alive && v.owner === first.owner && v.data && v.data.pack === pack) gone.push(v);
    c.x = first.x; c.z = first.z;
    let done = 0, sum = 0, anyHostile = false;
    for (const cr of gone) {
      if (cr !== first && ops.creatureRefuses(cr, 'banish')) continue;
      const hostile = ops.isHostile(cr), own = cr.owner === 'god', worth = Math.sqrt(Math.max(1, fin(cr.maxHp, 100))) * 1.5;
      const def = CREATURE_BY_ID[cr.type];
      ops.banishCreature(cr);
      if (cr.alive) continue;
      done++; sum += worth; anyHostile = anyHostile || hostile;
      E.god.deed('banished');
      E.impact('banish', cr.x, cr.z, Math.max(8, (def ? def.height : 3) * 1.5));
      if (own) E.xp('wonder', 1, 'unmade a creature', cr.x, cr.z, false);
      else { E.xp('wonder', worth * 0.5, 'banished a monster', cr.x, cr.z, false); if (hostile) { E.xp('grace', worth * 0.5, 'banished a monster', cr.x, cr.z, false); E.god.deed('monstersSlain'); } }
    }
    if (!done) return no('It will not go');
    if (first.type === 'titan') E.log('You speak one word, and the Titan is not.', 'divine', first.x, first.z);
    // sending a monster away is a rescue; unmaking a harmless thing is neither kind nor cruel
    c.deed('banish', sum * 2, anyHostile ? true : null, anyHostile ? ['protect', 'mercy'] : [], 150 * c.m);
    return ok;
  },
};
for (const p of POWERS) if (p.id.startsWith('summon_') && p.creature) BEAST_POWERS[p.id] = summonPower(p.creature);
