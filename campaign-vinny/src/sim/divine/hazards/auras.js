// DIVINE hazards — auras: miasma, blessing (ten types), curse, terror, petrify, aegis, spring, hunt, gate.
// See ../hazards.js for the spec shape. PURE JS.
import { heightAt, cellIndex } from '../../world.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { CREATURE_BY_ID, FAUNA_BY_ID } from '../../data/creatures.js';
import { clamp, fin, EDGE } from '../env.js';

const TAU = Math.PI * 2;
/** The Withering Curse wastes mortals down to this much health, never further by itself. */
export const CURSE_FLOOR = 25;
/** How many sacred springs the world holds at once. */
export const MAX_SPRINGS = 16;
const live = (b) => b.status !== 'ruin';
const mine = (p) => p.alive && p.civId === 0;
const isHouse = (b) => { const d = BUILDING_BY_ID[b.type]; return !!d && d.cat === 'house' && b.status === 'active'; };
const THINKERS = { scholar: 1, crafter: 1, priest: 1, mage: 1, leader: 1 };
const bless = (b, until) => { if (fin(b.blessedUntil) < until) b.blessedUntil = until; };

/** Per-type behaviour of a blessing aura: tick(h, E, dt) once a second. */
const BLESSINGS = {
  // Healing Light lingers: wounds close, fevers break, fear lifts
  heal(h, E, dt) {
    const ops = E.ops, ps = ops.people(h.x, h.z, h.r, mine);
    let xp = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], before = fin(p.health, 100);
      ops.healPerson(p, 7 * dt * h.power);
      xp += Math.max(0, fin(p.health, 100) - before) * 0.03;
      if (p.sick > 0 && E.rng.next() < 0.3 * dt) { ops.cure(p); xp += 4; E.god.deed('cured'); }
      if (p.burning > 0) p.burning = 0;
    }
    ops.adjustFaith({ x: h.x, z: h.z, r: h.r }, 0, -4 * dt);
    if (xp > 0) E.xp('grace', xp, 'healed', h.x, h.z, false);
  },
  // Bountiful Harvest: fields keep ripening and yield half again as much
  harvest(h, E, dt) {
    const until = E.t + 30;
    for (const b of E.ops.buildings(h.x, h.z, h.r, live)) {
      const def = BUILDING_BY_ID[b.type];
      if (!def || def.cat !== 'food') continue;
      bless(b, until);
      if (b.type === 'farm' && b.data) b.data.growth = Math.min(1, fin(b.data.growth) + 0.15 * dt);
    }
  },
  // Sacred Hearth: warmth and tireless craft in every home and forge
  hearth(h, E, dt) {
    const ops = E.ops, st = E.state, until = E.t + 30;
    for (const b of ops.buildings(h.x, h.z, h.r, live)) {
      const def = BUILDING_BY_ID[b.type];
      if (def && (def.cat === 'house' || def.cat === 'industry' || b.type === 'campfire')) bless(b, until);
    }
    const cold = st.weather.kind === 'snow' || st.time.season === 3 ? 2 : 1;
    for (const p of ops.people(h.x, h.z, h.r, mine)) ops.healPerson(p, 1.2 * cold * dt);
    st.civ.mods.hearth = { health: 1.3, work: 1.12, until: Math.max(fin(st.civ.mods.hearth && st.civ.mods.hearth.until), E.t + 20) };
  },
  // Bow of Iris: joy, fertility and devotion for all beneath it
  rainbow(h, E, dt) {
    const ops = E.ops, st = E.state;
    ops.adjustFaith({ x: h.x, z: h.z, r: h.r }, 1.2 * dt * h.power, -2 * dt);
    const until = E.t + 30;
    for (const b of ops.buildings(h.x, h.z, h.r, (v) => v.type === 'farm' || isHouse(v))) bless(b, until);
    st.civ.mods.rainbow = { births: 1.25, faithDecay: 0.5, until: Math.max(fin(st.civ.mods.rainbow && st.civ.mods.rainbow.until), E.t + 20) };
  },
  // Blessing of the Hearth: homes beneath the hand are soon loud with children
  fertility(h, E, dt) {
    const ops = E.ops, st = E.state, d = h.data;
    const houses = ops.buildings(h.x, h.z, h.r, isHouse), until = E.t + 60;
    for (const b of houses) bless(b, until);
    st.civ.mods.fertility = { births: 2, until: Math.max(fin(st.civ.mods.fertility && st.civ.mods.fertility.until), E.t + 30) };
    // and some arrive at once: one child for every two blessed homes over the life of the blessing, where there is a family to bear it
    d.cradle = fin(d.cradle) + (houses.length * 0.5 * dt) / Math.max(10, h.dur);
    // the children are the god's own people's: a rival town's roofs under the hand are blessed, but no child is homed there
    const own = houses.filter((b) => fin(b.civId) === 0);
    while (d.cradle >= 1 && own.length) {
      d.cradle -= 1;
      // no child is promised where the city has no roof left to give (the civ core would refuse it anyway)
      if (!ops.roomForChild()) { d.cradle = 0; break; }
      const b = own[Math.floor(E.rng.next() * own.length)];
      const adults = ops.people(b.x, b.z, 40, (p) => mine(p) && p.age >= 16 && p.shape == null);
      if (adults.length < 2) continue;
      const [dx, dz] = E.rng.disc(4);
      if (ops.spawnChild(b.x + dx, b.z + dz, b.id)) { E.god.deed('childrenBlessed'); E.xp('grace', 3, 'children of the blessing', b.x, b.z, false); }
    }
  },
  // Whisper of the Muse: scholars, crafters and poets are seized by ideas
  inspire(h, E, dt) {
    const ops = E.ops, st = E.state, until = E.t + 30;
    let thinkers = 0;
    for (const p of ops.people(h.x, h.z, h.r, mine)) if (THINKERS[p.role]) thinkers++;
    // lore follows the city's diminishing returns of study, as its own scholars' does
    if (thinkers) ops.addResource('knowledge', thinkers * 0.2 * dt * h.power * ops.learnRate());
    for (const b of ops.buildings(h.x, h.z, h.r, live)) { const def = BUILDING_BY_ID[b.type]; if (def && (def.cat === 'knowledge' || def.role === 'crafter')) bless(b, until); }
    st.civ.mods.inspire = { knowledge: 1.5, until: Math.max(fin(st.civ.mods.inspire && st.civ.mods.inspire.until), E.t + 20) };
  },
  // Fury of War: soldiers become terrible — fearless, tireless, merciless
  fury(h, E, dt) {
    const ops = E.ops, st = E.state;
    const soldiers = ops.people(h.x, h.z, h.r, (p) => mine(p) && (p.role === 'soldier' || p.hero));
    for (const p of soldiers) { ops.healPerson(p, 12 * dt); p.fear = 0; if (p.urge && (p.urge.kind === 'flee' || p.urge.kind === 'cower')) p.urge = null; }
    st.civ.mods.fury = { defense: 2, until: Math.max(fin(st.civ.mods.fury && st.civ.mods.fury.until), E.t + 20) };
    if (!soldiers.length) return;
    // every enemy in reach of the frenzied feels it
    const might = Math.min(12, soldiers.length) * 4 * dt * h.power;
    for (const p of ops.people(h.x, h.z, h.r, (v) => v.alive && v.civId !== 0)) if (ops.isHostile(p)) E.hurt(p, might, 'battle');
    for (const c of ops.creatures(h.x, h.z, h.r)) if (c.alive && ops.isHostile(c)) E.maul(c, might * 2, 'battle');
  },
  // Charis: all beneath the hand are overcome with love — weapons drop, feuds end
  charis(h, E, dt) {
    const ops = E.ops, st = E.state, t = E.t;
    ops.adjustFaith({ x: h.x, z: h.z, r: h.r }, 0.6 * dt, -6 * dt);
    for (const p of ops.people(h.x, h.z, h.r, (v) => v.alive)) {
      if (p.civId !== 0) { p.urge = { kind: 'flee', until: t + 30, x: st.civ.center.x, z: st.civ.center.z }; p.fear = 0; }   // raiders lay down their spears and go home
      else if (p.urge && (p.urge.kind === 'riot' || p.urge.kind === 'flee' || p.urge.kind === 'cower')) p.urge = { kind: 'cheer', until: t + 12 };
    }
    for (const c of ops.creatures(h.x, h.z, h.r)) if (c.alive && c.stance === 'ravage' && c.owner !== 'titan' && fin(c.maxHp) < 1000) { c.stance = 'roam'; c.target = null; }
    if (E.byGod) ops.swayRaids(h.x, h.z, h.r, { kind: 'love' });     // a war-band that walks in under it goes home too
  },
  // Fertile Earth: the black soil keeps giving for a while
  fertile(h, E, dt) {
    const w = E.state.world, until = E.t + 30;
    E.cells(h.x, h.z, h.r, (i, wt) => { if (w.height[i] > w.seaLevel) w.fertility[i] = Math.min(1, w.fertility[i] + 0.004 * dt * wt); });
    for (const b of E.ops.buildings(h.x, h.z, h.r, (v) => v.type === 'farm' && v.status === 'active')) { bless(b, until); b.data.growth = Math.min(1, fin(b.data.growth) + 0.05 * dt); }
  },
  // Bounty of the Deep: shoals crowd the shore; nets come up full
  bounty(h, E, dt) {
    const ops = E.ops, until = E.t + 30;
    let boats = 0;
    for (const b of ops.buildings(h.x, h.z, h.r + 80, live)) { const def = BUILDING_BY_ID[b.type]; if (def && def.role === 'fisher' && b.status === 'active') { bless(b, until); boats++; } }
    if (boats) ops.addResource('food', boats * 0.3 * dt * h.power);
    for (const n of E.state.world.nodes) if (n.kind === 'fish' && n.amount < 1e8 && Math.hypot(n.x - h.x, n.z - h.z) < h.r) n.amount += 2 * dt;
  },
};
export const BLESSING_TYPES = Object.keys(BLESSINGS);

export const AURA_HAZARDS = {
  // ── miasma: a creeping sickness that passes from mortal to mortal ─────────────────────────────────
  miasma: {
    every: 1,
    move(h, E, dt) {
      const W = E.state.weather;
      h.x = clamp(h.x + Math.sin(fin(W.windDir)) * Math.min(3, fin(W.wind) * 0.2) * dt, -EDGE, EDGE);
      h.z = clamp(h.z + Math.cos(fin(W.windDir)) * Math.min(3, fin(W.wind) * 0.2) * dt, -EDGE, EDGE);
      h.y = E.ground(h.x, h.z);
    },
    tick(h, E, dt) {
      const ops = E.ops, rng = E.rng, W = E.state.weather;
      if (W.rain > 0.5) h.power -= 0.03 * dt;                          // heavy rain washes it out of the air
      if (h.power <= 0.05) { E.expire(h); return; }
      if (E.isProtected(h.x, h.z)) { E.expire(h); return; }
      let n = 0;
      for (const p of ops.people(h.x, h.z, h.r)) {
        if (!p.alive || (p.civId === 0 && E.isProtected(p.x, p.z))) continue;
        if (!(p.sick > 0)) { if (rng.next() < 0.3 * dt * h.power) { ops.infect(p, 1 + Math.round(h.power)); if (p.sick > 0) n++; } }
        else E.hurt(p, 2.2 * dt * h.power, 'plague');
      }
      if (n) { E.xp(E.track(), n * 2, 'plague spread', h.x, h.z, false); E.god.deed('infected', n); }
      for (const f of ops.fauna(h.x, h.z, h.r)) if (f.alive && rng.next() < 0.04 * dt) E.cull(f, 'plague');
    },
  },

  // ── blessing: one aura, ten kinds of kindness ─────────────────────────────────────────────────────
  blessing: {
    every: 1,
    init(h, E) {
      const d = h.data;
      if (!BLESSINGS[d.type]) d.type = 'heal';
      // a second blessing of the same kind on the same ground renews the first instead of piling up
      for (const o of E.state.hazards) {
        if (o.kind !== 'blessing' || o.data.type !== d.type || !(o.dur > 0)) continue;
        if (Math.hypot(o.x - h.x, o.z - h.z) < Math.max(o.r, h.r) * 0.5) {
          o.t0 = E.t; o.dur = Math.max(o.dur, h.dur); o.r = Math.max(o.r, h.r); o.power = Math.max(o.power, h.power); o.x = h.x; o.z = h.z; o.y = h.y;
          return o;
        }
      }
      return undefined;
    },
    tick(h, E, dt) {
      BLESSINGS[h.data.type](h, E, dt);
      // Mercy: no one dies slowly on blessed ground
      if (E.byGod && E.aspect('mercy') > 0) for (const p of E.ops.people(h.x, h.z, h.r, mine)) if (p.health < 15) { E.ops.healPerson(p, 25 - p.health); E.god.deed('spared'); }
    },
  },

  // ── curse: crops blacken, trees die, the soil turns sour; those who linger waste and sicken ─────────
  // It kills slowly and indirectly: the blight wastes mortals down to a frail floor (never to death by itself), and a
  // few of the wasted fall sick — the fever, and the famine of the blackened fields, do the killing.
  curse: {
    every: 1,
    tick(h, E, dt) {
      const ops = E.ops, rng = E.rng, w = E.state.world;
      if (E.isProtected(h.x, h.z)) { E.expire(h); return; }
      for (const b of ops.buildings(h.x, h.z, h.r, (v) => v.type === 'farm' && v.status !== 'ruin')) if (!E.isProtected(b.x, b.z) && b.data) b.data.growth = 0;
      for (const p of ops.people(h.x, h.z, h.r)) {
        if (!p.alive || (p.civId === 0 && E.isProtected(p.x, p.z))) continue;
        const hp = fin(p.health, 100), waste = Math.min(1.1 * dt * h.power, hp - CURSE_FLOOR);
        if (waste > 0) E.hurt(p, waste, 'curse');
        if (p.alive && !(p.sick > 0) && hp < 60 && rng.next() < 0.006 * dt * h.power) ops.infect(p, 1, { byGod: E.byGod });
      }
      E.fellTrees(h.x, h.z, h.r, 0.03 * dt * h.power, false);
      for (const f of ops.fauna(h.x, h.z, h.r)) if (f.alive && rng.next() < 0.03 * dt) E.cull(f, 'curse');
      E.blight(h.x, h.z, h.r, (i, wt) => { if (w.height[i] > w.seaLevel) w.fertility[i] = Math.max(0, w.fertility[i] - 0.003 * dt * wt); });
      ops.adjustFaith({ x: h.x, z: h.z, r: h.r }, 0, 1.5 * dt);
    },
    end(h, E) { E.fertilityChanged(h.x, h.z, h.r); },
  },

  // ── terror: blind panic ───────────────────────────────────────────────────────────────────────────
  terror: {
    every: 0.5,
    init(h, E) { h.data.fled = E.scare(h.x, h.z, h.r, h.dur + 10, 60 * h.power); },
    tick(h, E) {
      const ops = E.ops, t = E.t;
      for (const p of ops.people(h.x, h.z, h.r)) if (p.alive && p.shape == null && !(p.civId === 0 && E.isProtected(p.x, p.z))) p.urge = { kind: 'flee', until: t + 12, x: h.x, z: h.z };
      // beasts bolt; lesser monsters lose their nerve and break off
      for (const c of ops.creatures(h.x, h.z, h.r)) {
        if (!c.alive || c.possessed || c.owner === 'titan' || fin(c.maxHp) > 1500) continue;
        const dx = c.x - h.x, dz = c.z - h.z, dd = Math.hypot(dx, dz) || 1;
        c.target = null; c.order = { x: clamp(c.x + (dx / dd) * 160, -EDGE, EDGE), z: clamp(c.z + (dz / dd) * 160, -EDGE, EDGE) };
      }
      for (const f of ops.fauna(h.x, h.z, h.r)) {
        if (!f.alive || f.penId != null) continue;
        const dx = f.x - h.x, dz = f.z - h.z;
        f.heading = Math.atan2(dx, dz); f.anim = 'run'; f.speed = fin((FAUNA_BY_ID[f.type] || {}).speed, 8);
      }
    },
  },

  // ── petrify: one flash; everything living in the circle is stone ──────────────────────────────────
  petrify: {
    every: 0.1,
    tick(h, E) {
      const d = h.data;
      if (d.done) return;
      d.done = true;
      const ops = E.ops;
      let n = 0;
      for (const p of ops.people(h.x, h.z, h.r)) {
        if (!p.alive || p.shape === 'stone' || (p.civId === 0 && E.isProtected(p.x, p.z))) continue;
        ops.transformPerson(p, 'stone');
        if (p.shape === 'stone') { n++; E.xp(E.track(), ops.isHostile(p) ? 5 : 3, 'turned to stone', p.x, p.z, true); }
      }
      E.god.deed('petrified', n);
      for (const f of ops.fauna(h.x, h.z, h.r)) if (E.cull(f, 'petrified')) n++;
      for (const c of ops.creatures(h.x, h.z, h.r)) {
        if (!c.alive || c.possessed) continue;
        const def = CREATURE_BY_ID[c.type];
        // the great ones are only slowed to a crawl of cracking stone; the rest are statues
        if (c.owner === 'titan' || (def && def.metal)) E.maul(c, fin(c.maxHp) * 0.15, 'petrified'); else if (E.maul(c, fin(c.maxHp) * 10 + 1, 'petrified')) { c.data = c.data || {}; c.data.stone = true; n++; }
      }
      E.fellTrees(h.x, h.z, h.r, 1, false);
      const w = E.state.world;
      E.blight(h.x, h.z, h.r, (i, wt) => { w.fertility[i] *= 1 - 0.7 * wt; }); E.fertilityChanged(h.x, h.z, h.r);
      d.count = n;
      E.impact('petrify', h.x, h.z, h.r);
    },
  },

  // ── aegis: a shining dome; nothing within may be harmed ───────────────────────────────────────────
  aegis: {
    every: 0.5,
    init(h, E) {
      for (const o of E.state.hazards) {
        if (o.kind !== 'aegis' || !(o.dur > 0)) continue;
        if (Math.hypot(o.x - h.x, o.z - h.z) < o.r * 0.4) { o.t0 = E.t; o.dur = Math.max(o.dur, h.dur); o.r = Math.max(o.r, h.r); o.power = Math.max(o.power, h.power); return o; }
      }
      return undefined;
    },
    tick(h, E, dt) {
      const st = E.state, ops = E.ops, t = st.time.t;
      let saved = 0;
      // fire, plague and curses cannot stay inside
      for (const o of st.hazards) {
        if (o === h || !(o.dur > 0) || o.data.doom) continue;
        if ((o.kind === 'fire' || o.kind === 'miasma' || o.kind === 'curse' || o.kind === 'lava') && Math.hypot(o.x - h.x, o.z - h.z) < h.r) { E.expire(o); saved += 3; }
      }
      for (const b of ops.buildings(h.x, h.z, h.r, (v) => v.status === 'burning' && v.civId === 0)) { ops.extinguishBuilding(b); saved += 3; }
      for (const p of ops.people(h.x, h.z, h.r, (v) => v.alive)) {
        if (p.civId === 0) { if (p.burning > 0) { p.burning = 0; saved += 1; } continue; }
        if (!ops.isHostile(p)) continue;
        // enemies are pressed back out through the wall of light
        const dx = p.x - h.x, dz = p.z - h.z, dd = Math.hypot(dx, dz) || 1, push = Math.min(h.r + 6 - dd, 30 * dt);
        p.x = clamp(p.x + (dx / dd) * push, -EDGE, EDGE); p.z = clamp(p.z + (dz / dd) * push, -EDGE, EDGE);
        p.urge = { kind: 'flee', until: t + 20, x: h.x, z: h.z };
        saved += 0.5 * dt;
      }
      for (const c of ops.creatures(h.x, h.z, h.r)) {
        if (!c.alive || c.possessed || !ops.isHostile(c)) continue;
        const dx = c.x - h.x, dz = c.z - h.z, dd = Math.hypot(dx, dz) || 1, push = Math.min(h.r + 10 - dd, 40 * dt);
        c.x = clamp(c.x + (dx / dd) * push, -EDGE, EDGE); c.z = clamp(c.z + (dz / dd) * push, -EDGE, EDGE);
        c.target = null;
        saved += 1 * dt;
      }
      if (saved > 0) E.xp('grace', saved, 'sheltered by the Aegis', h.x, h.z, false);
    },
  },

  // ── spring: sweet water breaks from the rock; long-lived ──────────────────────────────────────────
  spring: {
    every: 2,
    init(h, E) {
      const st = E.state, w = st.world;
      if (heightAt(w, h.x, h.z) < w.seaLevel + 0.3) return false;
      const springs = st.hazards.filter((o) => o.kind === 'spring' && o.dur > 0);
      for (const o of springs) if (Math.hypot(o.x - h.x, o.z - h.z) < o.r * 0.5) { o.r = Math.max(o.r, h.r); o.power = Math.max(o.power, h.power); return o; }
      if (springs.length >= MAX_SPRINGS) {
        // the oldest runs dry when a seventeenth is struck — a hoof-struck one first; a creature never dries up a spring of the god's
        const old = springs.find((o) => o.source !== 'god') || (h.source === 'god' ? springs[0] : null);
        if (!old) return false;
        E.expire(old);
      }
      // every spring, whoever struck it (the god's hand, the horse form's hoof, Pegasus), is the same thing: sweet water
      // the mortals can draw on — a 'spring' node in the world, taken away again when the spring ends
      const node = E.ops.addNode('spring', h.x, h.z, 1e9, 6);
      if (node) h.data.nodeId = node.id;
      return undefined;
    },
    tick(h, E, dt) {
      const st = E.state, w = st.world, ops = E.ops, rng = E.rng, d = h.data;
      if (heightAt(w, h.x, h.z) < w.seaLevel - 0.5) { E.expire(h); return; }   // drowned by a risen sea or sunk land
      // the land around greens, a few vertices at a time (lasting; Evergreen makes it quicker and richer)
      const green = E.byGod ? E.aspect('evergreen') : 0, cap = Math.min(1, 0.8 + 0.07 * green);
      let changed = false;
      for (let k = 0; k < 6 + green * 2; k++) {
        const [dx, dz] = rng.disc(h.r), x = h.x + dx, z = h.z + dz;
        if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) continue;
        const i = cellIndex(w, x, z);
        if (w.height[i] > w.seaLevel && w.fertility[i] < cap) { w.fertility[i] = Math.min(cap, w.fertility[i] + 0.05); changed = true; }
      }
      d.greenT = fin(d.greenT) + dt;
      if (changed && d.greenT > 20) { d.greenT = 0; E.fertilityChanged(h.x, h.z, h.r); }
      // the sick who drink are eased
      let xp = 0;
      for (const p of ops.people(h.x, h.z, h.r, mine)) {
        if (p.health < 100) ops.healPerson(p, 1 * dt);
        if (p.sick > 0 && rng.next() < 0.06 * dt) { ops.cure(p); xp += 4; E.god.deed('cured'); }
      }
      if (xp) E.xp('grace', xp, 'eased by the spring', h.x, h.z, false);
      // reeds and saplings come up along the water
      d.growT = fin(d.growT) + dt;
      if (d.growT > 40 / (1 + 0.5 * green)) { d.growT = 0; if (ops.trees(h.x, h.z, h.r * 0.6).length < 10 + green * 4) ops.growTrees(h.x, h.z, h.r * 0.6, 1); }
    },
    end(h, E) {
      const nodes = E.state.world.nodes;
      for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].id === h.data.nodeId) { nodes.splice(i, 1); E.emit('world:nodesChanged', {}); }
    },
  },

  // ── hunt: the Wild Hunt sweeps round the circle ───────────────────────────────────────────────────
  hunt: {
    every: 0.5,
    init(h) { const d = h.data; d.angle = fin(d.angle); d.hx = h.x; d.hz = h.z; d.taken = 0; },
    move(h, E, dt, age) {
      const d = h.data;
      d.angle = (fin(d.angle) + 0.85 * dt) % TAU;
      const rad = h.r * (0.55 + 0.3 * Math.sin(age * 0.37));
      d.hx = h.x + Math.cos(d.angle) * rad; d.hz = h.z + Math.sin(d.angle) * rad;
    },
    tick(h, E, dt) {
      const ops = E.ops, d = h.data, reach = h.r * 0.75;
      let shots = 3;
      const arrow = (e) => { shots--; d.taken++; E.emit('impact', { kind: 'arrow', minor: true, x: e.x, y: fin(e.y, E.ground(e.x, e.z)), z: e.z, r: 4 }); };
      // monsters first
      const cs = ops.creatures(d.hx, d.hz, reach, (c) => c.alive && !c.possessed && ops.isHostile(c));
      cs.sort((a, b) => Math.hypot(a.x - d.hx, a.z - d.hz) - Math.hypot(b.x - d.hx, b.z - d.hz));
      for (let i = 0; i < cs.length && shots > 0; i++) { arrow(cs[i]); E.maul(cs[i], 260 * h.power, 'the Hunt'); }
      // then raiders, then the impious of the god's own people
      if (shots > 0) {
        const ps = ops.people(d.hx, d.hz, reach, (p) => p.alive && p.shape == null && (p.civId !== 0 ? ops.isHostile(p) : p.faith < 8 && Math.hypot(p.x - h.x, p.z - h.z) < h.r));
        for (let i = 0; i < ps.length && shots > 0; i++) {
          const p = ps[i]; arrow(p);
          if (p.civId !== 0) E.slay(p, 'the Hunt'); else { E.hurt(p, 35, 'the Hunt'); if (p.alive) { p.fear = clamp(fin(p.fear) + 40, 0, 100); p.faith = clamp(fin(p.faith) + 15, 0, 100); } }
        }
      }
      if (shots > 0) {
        const fs = ops.fauna(d.hx, d.hz, reach, (f) => f.alive && !!(FAUNA_BY_ID[f.type] || {}).predator);
        for (let i = 0; i < fs.length && shots > 0; i++) { arrow(fs[i]); E.cull(fs[i], 'the Hunt'); }
      }
    },
  },

  // ── gate: the way below stands open ───────────────────────────────────────────────────────────────
  gate: {
    every: 1,
    init(h, E) { const d = h.data; d.shape = d.shape === 'harvest' ? 'harvest' : 'host'; d.host = 0; d.cap = fin(d.cap, 10); d.stance = d.stance || 'guard'; if (d.shape === 'harvest') E.scare(h.x, h.z, h.r * 1.4, 6, 35); },
    tick(h, E, dt, age) {
      const st = E.state, ops = E.ops, rng = E.rng, d = h.data;
      if (d.shape === 'host') {
        if (age > h.dur * 0.7 || d.host >= d.cap) return;
        // the dead in reach walk first; then the gate gives up its own, one each second
        const corpses = ops.corpses(h.x, h.z, h.r);
        let x = h.x, z = h.z;
        if (corpses.length) { const p = corpses[0]; x = p.x; z = p.z; p.lost = true; p.deadT = st.time.t - 1e6; }
        else { const [dx, dz] = rng.disc(h.r * 0.25); x += dx; z += dz; }
        const c = ops.spawnCreature('shade', x, z, { owner: 'god', stance: d.stance, scale: fin(d.scale, 1), data: { fromGate: h.id } });
        if (c) { d.host++; E.god.deed('summoned'); E.xp('wonder', 2.5, 'the dead walk', x, z, false); }
        return;
      }
      // harvest: the living are called down
      if (E.isProtected(h.x, h.z)) return;
      const t = st.time.t;
      for (const p of ops.people(h.x, h.z, h.r, (v) => v.alive && v.shape == null)) {
        if (p.civId === 0 && E.isProtected(p.x, p.z)) continue;
        const dx = h.x - p.x, dz = h.z - p.z, dd = Math.hypot(dx, dz);
        if (dd < 14) { if (E.slay(p, 'the underworld')) { p.lost = true; p.deadT = t - 1e6; E.god.deed('harvested'); } continue; }
        // they walk, unwilling, toward the dark
        const stepLen = Math.min(dd - 6, 9 * dt);
        p.x += (dx / dd) * stepLen; p.z += (dz / dd) * stepLen; p.tx = h.x; p.tz = h.z; p.heading = Math.atan2(dx, dz);
        p.urge = { kind: 'gather', until: t + 3, x: h.x, z: h.z };
      }
      for (const f of ops.fauna(h.x, h.z, 20)) E.cull(f, 'the underworld');
    },
  },
};
