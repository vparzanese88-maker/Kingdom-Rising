// DIVINE powers — Form: manifest, metamorph, monument, possess, petrify, world_end.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { CREATURE_BY_ID } from '../../data/creatures.js';
import { GOD_BY_ID } from '../../data/gods.js';
import { fin } from '../env.js';
import { ok, no, mine, live, onLand } from './common.js';
import { pickCreature } from '../targets.js';
import { beginWorldEnd } from './sea.js';

const SHAPES = { beast: 'beast', tree: 'tree', stone: 'stone' };
/** Metamorphosis 'restore' reaches at least this far (Gorgon's Gaze's own radius), times mastery. */
export const RESTORE_R = 45;

export const FORM_POWERS = {
  // Epiphany: let mortals see you as you are. (Cast again to withdraw.)
  manifest(c) {
    const { E, st, m } = c, god = st.god, t = st.time.t, civ = st.civ;
    if (god.manifest) {
      god.manifest = false;
      E.emit('god:manifest', { manifest: false });
      return ok;
    }
    god.manifest = true;
    // The living world, when present, works the epiphany on its own people's hearts the moment it sees god.manifest
    // (devotion, dread, humbled pride). Then only what mastery ADDS is applied here, and no 'sign' deed is announced
    // for it — one epiphany, felt once. Standalone, the whole of it happens here.
    const theirs = c.ops.heartsFollowDeeds();
    const beauty = E.aspect('terrible_beauty') > 0;
    const adore = beauty ? 18 : 10, extra = adore * (m - 1);
    let gained = 0, kneeling = 0, trembling = 0;
    for (const p of st.people) {
      if (!p.alive || p.shape != null) continue;
      if (p.civId !== 0) { p.fear = Math.min(100, fin(p.fear) + 40 * m); p.urge = { kind: 'flee', until: t + 40 * m, x: civ.center.x, z: civ.center.z }; trembling++; continue; }
      const f0 = fin(p.faith);
      if (f0 >= 35 || beauty) {
        // the devout adore (with Terrible Beauty, even the faithless kneel)
        gained += Math.min(100, f0 + adore * m) - f0;
        p.faith = Math.min(100, f0 + (theirs ? extra : adore * m)); p.urge = { kind: 'pray', until: t + 30 * m }; kneeling++;
      } else {
        gained += 3;
        if (!theirs) { p.fear = Math.min(100, fin(p.fear) + 30); p.faith = Math.min(100, f0 + 3); }
        p.urge = { kind: 'cower', until: t + 25 * m }; trembling++;
      }
    }
    if (!theirs) civ.stats.hubris = Math.max(0, fin(civ.stats.hubris) - (beauty ? 30 : 15));
    E.god.deed('epiphanies');
    E.emit('god:manifest', { manifest: true });
    // XP follows the devotion won, so showing yourself to the already-adoring is worth little
    E.xp('wonder', Math.min(120, 0.5 + gained * 0.12), 'revealed in glory', civ.center.x, civ.center.z, false);
    if (!theirs) c.deed('sign', kneeling * 2 + trembling, kneeling >= trembling, ['sign'], 0);
    return ok;
  },

  // Metamorphosis: change mortals into beasts, trees or stone — or change them back
  metamorph(c) {
    const { E, ops, x, z, opts } = c;
    const restore = opts.shape === 'restore', shape = restore ? null : SHAPES[opts.shape] || 'beast';
    // giving back a shape reaches as wide as a Gorgon's gaze takes one (undoing a petrification is one cast, not forty)
    const r = restore ? Math.max(c.r, RESTORE_R * c.m) : c.r;
    const one = !restore && c.entity && c.entity.role !== undefined && c.entity.alive ? [c.entity] : null;
    let changed = 0;
    for (const p of one || ops.people(x, z, r)) {
      if (!p.alive || (p.shape || null) === shape) continue;
      if (!restore && p.civId === 0 && E.isProtected(p.x, p.z)) continue;
      ops.transformPerson(p, shape);
      if ((p.shape || null) === shape) changed++;
    }
    E.god.deed(restore ? 'restored' : 'transformed', changed);
    E.xp('wonder', 0.2 + changed * 5, restore ? 'gave back their shape' : 'changed their shape', x, z, false);
    E.impact('metamorph', x, z, r);
    c.deed('transform', changed * 10, restore, restore && changed ? ['mercy'] : [], r + 80);
    return ok;
  },

  // Divine Monument: a towering monolith bearing your sign
  monument(c) {
    const { E, ops, st, x, z } = c;
    if (!onLand(c)) return no('It needs ground to stand on');
    if (ops.buildings(x, z, 14, live).length) return no('Something already stands here');
    const arch = E.aspect('architect'), m = c.m;
    E.sculpt(x, z, 16, 'flatten', 0.9);
    const b = ops.spawnBuilding('divine_monument', x, z, { civId: 0, complete: true, rot: c.rng.range(0, 6.28), data: { godId: st.god.id, faith: 25 * (1 + 0.5 * arch) * m } });
    if (!b) return no('The stone will not rise');
    // Divine Architect and mastery: the stone is seen, and felt, from further off
    const reach = 220 * (1 + 0.5 * arch) * m;
    const others = ops.buildings(x, z, 300, (v) => v.type === 'divine_monument' && v !== b && live(v)).length;
    const ps = ops.people(x, z, reach, mine);
    ops.sway({ x, z, r: reach }, 10 * (1 + 0.5 * arch) * m, 0);
    for (const p of ps) if (p.shape == null && !p.urge) p.urge = { kind: 'pray', until: st.time.t + 15, x, z };
    E.god.deed('monuments');
    E.impact('monument', x, z, 20);
    E.log(`A monolith of ${GOD_BY_ID[st.god.id] ? GOD_BY_ID[st.god.id].name : 'the god'} stands where there was nothing.`, 'divine', x, z);
    // the first stone in a place is a wonder; a forest of them is masonry
    E.xp('wonder', (30 + Math.min(30, ps.length * 0.5)) / (1 + others * 2), 'raised a monument', x, z, false);
    c.deed('sign', 40 * m * (1 + 0.5 * arch), true, ['sign'], reach);
    return ok;
  },

  // Possess Creature: enter a creature and wear it like a garment
  possess(c) {
    const { E, ops, x, z } = c;
    // any living creature, the Titan too once it is worn down (the same rule as sim.possess: the beasts module decides)
    const cr = pickCreature(E, x, z, c.entity, c.m);
    if (!cr) return no('Choose a creature');
    const res = ops.possess(cr);
    if (!res || !res.ok) return no((res && res.reason) || 'It resists you');
    c.x = cr.x; c.z = cr.z;
    // the god's presence knits the body it enters: a tenth of its strength per rank of mastery
    // (not the Titan: what knits it is the mountain, not the god)
    if (cr.alive && cr.hp < cr.maxHp && cr.owner !== 'titan') cr.hp = Math.min(cr.maxHp, cr.hp + cr.maxHp * 0.1 * c.rank);
    const key = 'possessed_' + cr.type, first = !c.st.god.deeds[key];
    E.god.deed(key);
    E.xp('wonder', first ? 12 : 1, 'wore a creature', cr.x, cr.z, false);
    c.deed('creature', 10 * c.m, cr.stance === 'guard', [], 100 * c.m);   // mastery: the god-ridden beast is known for what it is from further off
    return ok;
  },

  // Gorgon’s Gaze: everything living in the circle turns to stone
  petrify(c) {
    const { E, x, z, r, m } = c;
    E.spawn('petrify', x, z, { r, dur: 3, power: m });
    c.deed('transform', 60, false, [], r + 80);
    return ok;
  },

  // Unmake the World: sky, sea and earth turn on the mortals all at once
  world_end(c) {
    beginWorldEnd(c, 'worldend', 'The unmaking has begun. Sky, sea and earth turn on the mortals. There is no taking this back.');
    return ok;
  },
};
