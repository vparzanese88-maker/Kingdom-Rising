// DIVINE powers — Earth: raise, lower, smooth (channels), fertile, ore_gift, quake, meteor, volcano.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { heightAt } from '../../world.js';
import { fin } from '../env.js';
import { ok, no, onLand, nearCiv } from './common.js';

/** opts.variant spellings accepted by Veins of the Earth: node kinds, and the resources they become. */
const VEINS = ['stone', 'ore', 'marble', 'crystal'];
export const VEIN_ALIAS = { metal: 'ore', aether: 'crystal', rock: 'stone' };
const SAMPLES = [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]];
const sample = (w, x, z, r, out) => { for (let i = 0; i < 5; i++) out[i] = heightAt(w, x + SAMPLES[i][0] * r, z + SAMPLES[i][1] * r); };
const hA = new Float64Array(5), hB = new Float64Array(5);

/** Ground the god's hand has moved, in SHAPE_CELL-metre buckets: key → [height when first touched, furthest moved]. */
const SHAPE_CELL = 48;
/**
 * How much NEW change a sculpting frame made: the part of each sample's distance from where the land first stood that
 * goes beyond the furthest it had ever been moved. Raising a hill and lowering it again, or rocking the same patch up and
 * down, earns nothing the second time — the land must really end up somewhere it has not been.
 */
function freshShaping(st, before, after, x, z, r) {
  const g = st.god, mem = g.shaped || (g.shaped = {});
  let gain = 0;
  for (let i = 0; i < 5; i++) {
    const sx = x + SAMPLES[i][0] * r, sz = z + SAMPLES[i][1] * r;
    const key = Math.floor(sx / SHAPE_CELL) + ',' + Math.floor(sz / SHAPE_CELL);
    let e = mem[key];
    if (!e) e = mem[key] = [Math.round(before[i] * 100) / 100, 0];
    const dev = Math.abs(after[i] - e[0]);
    if (dev > e[1]) { gain += dev - e[1]; e[1] = Math.round(dev * 100) / 100; }
  }
  return gain / 5;
}

/**
 * The three sculpting channels. Called every frame while held: about 40 m of height in 2 s at rank 1 (World-Shaper and
 * mastery make it faster and wider; opts.scale multiplies the brush). XP follows the height actually moved.
 */
function sculptChannel(mode) {
  return (c) => {
    const { E, st, x, z, r, m, dt, phase, session: s } = c, w = st.world;
    if (phase === 'start') { s.targetH = heightAt(w, x, z); s.moved = 0; s.settleT = 0; s.deedT = 10; }
    if (dt > 0) {
      sample(w, x, z, r, hA);
      if (mode === 'smooth') {
        // pull toward the height where the stroke began (a building plateau that follows the hand), and soften its rim
        E.sculpt(x, z, r, 'flatten', Math.min(1, dt * 4 * m), s.targetH);
        E.sculpt(x, z, r * 1.25, 'smooth', Math.min(1, dt * 3));
      } else {
        const speed = 20 * m * (1 + 0.3 * E.aspect('world_shaper'));
        E.sculpt(x, z, r, mode, speed * dt);
      }
      sample(w, x, z, r, hB);
      let dh = 0; for (let i = 0; i < 5; i++) dh += Math.abs(hB[i] - hA[i]);
      dh = mode === 'smooth' ? dh * 0.5 : Math.abs(hB[0] - hA[0]);
      if (dh > 0) {
        E.god.deed('shaped', dh);
        // XP (and the mortals' wonder) follow only the land moved somewhere new; the power itself works every time
        const fresh = freshShaping(st, hA, hB, x, z, r) * (mode === 'smooth' ? 2.5 : 1);
        if (fresh > 0) {
          s.moved += fresh;
          E.xp('wonder', fresh * 0.08 * Math.min(6, (r / 40) * (r / 40)), 'shaped the land', x, z, false);
        }
      }
      s.settleT += dt; s.deedT += dt;
      if (s.settleT > 0.3) { s.settleT = 0; E.settle(x, z, r); }
      if (s.deedT > 2.5) {
        s.deedT = 0;
        const crowded = c.ops.people(x, z, r).length > 0 || c.ops.buildings(x, z, r).length > 0;
        c.deed('shape', s.moved, !crowded, crowded ? [] : ['sign'], r);
      }
    }
    if (phase === 'end') E.settle(x, z, r * 1.3);
    return ok;
  };
}

export const EARTH_POWERS = {
  raise: sculptChannel('raise'),
  lower: sculptChannel('lower'),
  smooth: sculptChannel('smooth'),

  // Fertile Earth: black soil, deep and rich
  fertile(c) {
    const { E, ops, x, z, r, m } = c;
    if (!onLand(c) && !ops.buildings(x, z, r).length) return no('Only the sea bed is here');
    const gained = E.enrich(x, z, r, 0.8, 1);
    let farms = 0;
    for (const b of ops.buildings(x, z, r, (v) => v.type === 'farm' && v.status === 'active')) { b.data.growth = Math.min(1, fin(b.data.growth) + 0.3); farms++; }
    E.spawn('blessing', x, z, { r, dur: 60 * (1 + 0.5 * E.aspect('evergreen')), power: m, data: { type: 'fertile' } });
    E.xp('grace', Math.min(60, 0.3 + gained * 0.15 + farms * 2), 'enriched the earth', x, z, false);
    E.god.deed('enriched', gained);
    c.deed('food', gained * 0.2 + farms * 5, true, farms || nearCiv(c) ? ['food'] : [], r);
    return ok;
  },

  // Veins of the Earth: seed the rock with stone, ore, marble — or, in a later age, crystal
  ore_gift(c) {
    const { E, ops, st, x, z, m, opts } = c, civ = st.civ, w = st.world;
    if (!onLand(c)) return no('The veins must be set in land');
    const allowed = ['stone', 'ore', 'marble'];
    if (civ.age >= 4) allowed.push('crystal');
    // the vein may be asked for by what is dug (ore, crystal) or by what the mortals make of it (metal, aether).
    // Asked for by name, any vein is given in any age: crystal seeded under a tribe simply waits for a people who can see it.
    const asked = VEIN_ALIAS[opts.variant] || opts.variant;
    let kind = VEINS.includes(asked) ? asked : null;
    if (kind === 'crystal' && civ.age < 4) E.log('Crystal grows in the rock, cold and singing. No mortal yet has a name for it.', 'divine', x, z);
    if (!kind) {
      // unasked, the god gives what the mortals of this age lack most
      const stock = { stone: fin(civ.res.stone), ore: civ.age >= 1 ? fin(civ.res.metal) * 2 : 1e9, marble: civ.age >= 3 ? fin(civ.res.marble) * 2 : 1e9, crystal: civ.age >= 4 ? fin(civ.res.aether) * 3 : 1e9 };
      kind = allowed.reduce((a, b) => (stock[b] < stock[a] ? b : a), 'stone');
    }
    const amount = Math.round(800 * m);
    const same = w.nodes.find((n) => n.kind === kind && Math.hypot(n.x - x, n.z - z) < 30);
    if (same) { if (same.amount < 1e8) same.amount += amount; E.xp('wonder', 3, 'deepened a vein', x, z, false); }
    else {
      ops.addNode(kind, x, z, amount, 10 + (kind === 'crystal' ? 2 : 0));
      E.xp('wonder', nearCiv(c, x, z, 600) ? 20 : 8, 'seeded the rock', x, z, false);
    }
    E.god.deed('veinsSeeded');
    E.impact('veins', x, z, 20);
    c.deed('create', 20, true, [], 60);
    return ok;
  },

  // Earthshaker: walls crack, towers fall, cliffs slide
  quake(c) {
    const { E, x, z, r, m } = c;
    E.spawn('quake', x, z, { r, dur: 7, power: m });
    E.xp('wrath', 1, 'shook the earth', x, z, false);
    c.deed('quake', 80, false, [], r * 1.3);
    return ok;
  },

  // Fallen Star: a crater — and star-metal for whoever survives
  meteor(c) {
    const { E, x, z, r, m } = c;
    E.spawn('meteor', x, z, { r, power: m });
    E.scare(x, z, r * 2, 12, 30);
    E.xp('wrath', 1, 'pulled down a star', x, z, false);
    c.deed('meteor', 120, false, [], r * 3);
    return ok;
  },

  // Forge of Typhon: a mountain of fire is born
  volcano(c) {
    const { E, x, z, r, m } = c;
    const h = E.spawn('volcano', x, z, { r, dur: 90, power: m });
    if (!h) return no('The earth will not open here');
    E.god.deed('volcanoes');
    E.log('A mountain of fire is being born.', 'divine', x, z);
    E.xp('wrath', 12, 'woke a volcano', x, z, false);
    E.xp('wonder', 12, 'raised a mountain', x, z, false);
    c.deed('eruption', 300, false, [], r * 3);
    return ok;
  },
};
