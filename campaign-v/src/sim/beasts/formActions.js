// BEASTS — what the god can DO while walking the world as an animal: one special act per form (data/forms.js),
// and, when wearing a creature, that creature's own attack.
//
//   eagle   screech   mortals look up in awe; beasts and raiders scatter
//   owl     whisper   scholars nearby are struck by insight (knowledge)
//   raven   omen      each witness reads it as their heart leans: the devout grow more devout, the fearful more afraid
//   swan    grace     fear and quarrels melt away; small wild monsters are gentled
//   peacock display   all nearby are transfixed and their loyalty renewed
//   wolf    bite      savage what is in front of you
//   stag    verdure   saplings spring up, the soil grows rich, crops ripen
//   bull    charge    a short unstoppable rush that smashes walls, mortals and monsters
//   horse   rear      strike the earth: a sacred spring
//   lion    roar      everything nearby flees in terror
//   boar    gore      gore what is in front of you and trample the crops
//   serpent venom     bite a mortal: the faithful are healed, the faithless sicken
//   dolphin guide     ships and fishers nearby are blessed: safe passage (the kraken spares them) and full nets
//
// There is no cooldown on any of them: each simply takes as long as its animation.
// Every act emits 'form:action' {form, action, x, z, n} and a 'deed' {type, x, z, r, amount, powerId:null, good, answers,
// form, action, xpAwarded:true}; XP for the act is awarded here (sim.api.awardXp) — hence xpAwarded.
// PURE JS. No randomness.
import { FORM_BY_ID } from '../data/forms.js';
import { CREATURE_BY_ID } from '../data/creatures.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { TIME } from '../data/ages.js';
import { heightAt } from '../world.js';
import { clamp, fin, angDiff } from './util.js';
import { sideOf, BANE, WARD, bodyRadius, reachOf, traitsOf } from './traits.js';
import { beastState, damageCreature, creatureById } from './registry.js';
import { performAttack } from './attack.js';
import { strikeSpring } from './specials.js';
import * as ops from './compat.js';
import { withArticle } from '../story/grammar.js';

const DAY = TIME.DAY_SECONDS;
const CAUSE = 'form';
const HIT = { kind: '', e: null, dist: 0 };

function front(f, x, z, reach, cone, rad) {
  const dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz) - rad;
  if (d > reach) return -1;
  if (d > 1 && Math.abs(angDiff(f.heading, Math.atan2(dx, dz))) > cone) return -1;
  return Math.max(0, d);
}
/** Nearest living thing in front of the form: mortal, animal or creature. Writes HIT; returns true if found. */
function victim(st, f, reach, cone, peopleOnly) {
  HIT.kind = ''; HIT.e = null; HIT.dist = Infinity;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.shape === 'stone') continue;
    const d = front(f, p.x, p.z, reach, cone, 0.3);
    if (d >= 0 && d < HIT.dist) { HIT.kind = 'person'; HIT.e = p; HIT.dist = d; }
  }
  if (peopleOnly) return !!HIT.e;
  const F = st.fauna;
  for (let i = 0; i < F.length; i++) {
    const a = F[i];
    if (!a.alive) continue;
    const d = front(f, a.x, a.z, reach, cone, 0.4);
    if (d >= 0 && d < HIT.dist) { HIT.kind = 'fauna'; HIT.e = a; HIT.dist = d; }
  }
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const c = L[i];
    if (!c.alive || c.id === f.creatureId) continue;
    const def = CREATURE_BY_ID[c.type];
    if (def && def.loco === 'fly' && c.data && c.data.air && c.y - f.y > reach + 2) continue;   // out of reach overhead
    const d = front(f, c.x, c.z, reach, cone, def ? bodyRadius(c, def) : 1);
    if (d >= 0 && d < HIT.dist) { HIT.kind = 'creature'; HIT.e = c; HIT.dist = d; }
  }
  return !!HIT.e;
}
/** Was that a thing mortals are glad to see hurt? */
function wasFoe(sim, kind, e) {
  if (kind === 'person') return ops.isHostilePerson(sim, e);
  if (kind === 'creature') return sideOf(e) === BANE;
  if (kind === 'fauna') return ops.isPredator(e);
  return false;
}
function wound(sim, kind, e, dmg) {
  if (kind === 'person') ops.damagePerson(sim, e, dmg, CAUSE, true);
  else if (kind === 'fauna') ops.damageFauna(sim, e, dmg, CAUSE);
  else if (kind === 'creature') damageCreature(sim, e, dmg, CAUSE, { byGod: true });
  // the god's retinue falls on whatever the god attacks
  const st = sim.state;
  if (e.alive) beastState(st).assist = { kind, id: e.id, until: st.time.t + 20 };
}
/** Small wild or hostile creatures bolt from a point for a while. */
function scatterCreatures(st, x, z, r, maxSize) {
  const L = st.creatures, t = st.time.t;
  let n = 0;
  for (let i = 0; i < L.length; i++) {
    const c = L[i], def = CREATURE_BY_ID[c.type];
    if (!c.alive || !def || c.owner === 'god' || c.possessed || def.height * c.scale > maxSize) continue;
    if (Math.hypot(c.x - x, c.z - z) > r) continue;
    const d = c.data || (c.data = {});
    d.fleeT = t + 9; d.fleeX = x; d.fleeZ = z; d.think = 0; n++;
  }
  return n;
}

// ── novelty: the same act, again and again in the same place, impresses less each time ────────────────────────────
// Each act always does what it does (no cooldown, no refusal). But the XP it earns, and how far it moves the hearts of
// those who see it (faith and fear), shrink when the same act was just performed close by: 1 for the first, 1/4 for the
// second in a row, 1/100 for the tenth (so a whole minute of it adds up to less than two acts) … and the memory fades
// over about a day, or the god goes elsewhere.
const MEMORY = 48, NOVELTY_R = 90;
let NOVELTY = 1;
/** How fresh this act is here (and remember it). Exported for tests. */
export function actNovelty(st, id, x, z) {
  const bs = beastState(st), mem = bs.actMemory || (bs.actMemory = []), t = st.time.t;
  let seen = 0;
  for (let i = 0; i < mem.length; i++) {
    const e = mem[i];
    if (e.a !== id || (e.x - x) * (e.x - x) + (e.z - z) * (e.z - z) > NOVELTY_R * NOVELTY_R) continue;
    seen += Math.exp(-Math.max(0, t - e.t) / DAY);
  }
  mem.push({ a: id, x: Math.round(x), z: Math.round(z), t });
  if (mem.length > MEMORY) mem.splice(0, mem.length - MEMORY);
  return 1 / ((1 + seen) * (1 + seen));
}
/** Faith and fear of the god's people before an act, to scale what the act moved by its novelty. */
function moodBefore(st) {
  const P = st.people, out = [];
  for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.alive && p.civId === 0) out.push(p, fin(p.faith), fin(p.fear)); }
  return out;
}
function scaleMood(snap, k) {
  for (let i = 0; i < snap.length; i += 3) {
    const p = snap[i], f0 = snap[i + 1], d0 = snap[i + 2];
    if (!p.alive) continue;
    const f = fin(p.faith), d = fin(p.fear);
    if (f !== f0) p.faith = f0 + (f - f0) * k;
    if (d !== d0) p.fear = d0 + (d - d0) * k;
  }
}

function finish(sim, f, id, type, r, amount, good, answers, track, xp, reason) {
  const k = NOVELTY;
  sim.events.emit('deed', { type, x: f.x, z: f.z, r, amount: fin(amount) * k, powerId: null, good: !!good, answers: answers || [], form: f.type, action: id, xpAwarded: true, novelty: k });
  if (xp * k > 0.05) ops.awardXp(sim, track, xp * k, reason, f.x, f.z);
}

const ACTS = {
  screech(sim, f) {
    const st = sim.state, r = 120;
    let n = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.shape) return;
      if (p.civId === 0) { n++; if (Math.hypot(p.x - f.x, p.z - f.z) < 60) ops.setUrge(sim, p, 'cheer', 4); }
      else if (ops.isHostilePerson(sim, p)) { ops.setUrge(sim, p, 'flee', 6, f.x, f.z); p.fear = clamp(fin(p.fear) + 15, 0, 100); }
    });
    if (n) ops.sway(sim, { x: f.x, z: f.z, r }, 3, 0);
    const beasts = ops.scareFauna(sim, f.x, f.z, r) + scatterCreatures(st, f.x, f.z, 100, 4);
    finish(sim, f, 'screech', 'sign', r, n, true, n ? ['sign'] : [], 'wonder', n ? 3 + Math.min(6, n * 0.2) : 0, 'a cry from heaven');
    return n + beasts;
  },
  whisper(sim, f) {
    const st = sim.state, r = 60;
    let thinkers = 0, others = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.civId !== 0 || p.shape) return;
      if (p.role === 'scholar' || p.role === 'mage' || p.role === 'priest' || p.role === 'leader') { thinkers++; ops.setUrge(sim, p, 'cheer', 5); } else others++;
    });
    const gain = thinkers ? 3 + 4 * Math.min(12, thinkers) : others ? 1 : 0;
    if (gain) ops.addResource(sim, 'knowledge', gain);
    finish(sim, f, 'whisper', 'inspire', r, gain, true, thinkers ? ['sign'] : [], 'grace', gain * 0.5, 'whispered wisdom');
    return thinkers + (others ? 1 : 0);
  },
  omen(sim, f) {
    const st = sim.state, r = 90;
    let devout = 0, afraid = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.civId !== 0 || p.shape) return;
      if (fin(p.faith) >= fin(p.fear)) { p.faith = clamp(fin(p.faith) + 6, 0, 100); devout++; if (devout % 3 === 0) ops.setUrge(sim, p, 'pray', 6); }
      else { p.fear = clamp(fin(p.fear) + 6, 0, 100); afraid++; if (afraid % 3 === 0) ops.setUrge(sim, p, 'cower', 5); }
    });
    const n = devout + afraid;
    finish(sim, f, 'omen', 'sign', r, n, devout >= afraid, devout ? ['sign'] : [], 'wonder', n ? 3 + Math.min(6, n * 0.2) : 0, 'an omen read');
    return n;
  },
  grace(sim, f) {
    const st = sim.state, r = 80;
    let n = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.civId !== 0 || p.shape) return;
      n++;
      if (p.urge && (p.urge.kind === 'flee' || p.urge.kind === 'cower' || p.urge.kind === 'riot')) p.urge = null;
    });
    if (n) ops.sway(sim, { x: f.x, z: f.z, r }, 2, -15);
    // small wild monsters are gentled
    let tamed = 0;
    const L = st.creatures;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], def = CREATURE_BY_ID[c.type];
      if (!c.alive || !def || c.owner !== 'wild' || c.stance !== 'ravage' || def.height * c.scale > 6 || Math.hypot(c.x - f.x, c.z - f.z) > 60) continue;
      c.stance = 'roam'; c.target = null; if (c.data) { c.data.think = 0; c.data.aggro = null; c.data.mode = 'idle'; }
      tamed++;
    }
    finish(sim, f, 'grace', 'calm', r, n + tamed * 5, true, n ? ['calm'] : [], 'grace', n || tamed ? 3 + Math.min(6, n * 0.2) + tamed * 3 : 0, 'grace of the swan');
    return n + tamed;
  },
  display(sim, f) {
    const st = sim.state, r = 70;
    let n = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.civId !== 0 || p.shape) return;
      n++;
      if (Math.hypot(p.x - f.x, p.z - f.z) < 45) ops.setUrge(sim, p, 'gather', 8, f.x, f.z);
    });
    if (n) ops.sway(sim, { x: f.x, z: f.z, r }, 8, -2);
    finish(sim, f, 'display', 'sign', r, n, true, n ? ['sign'] : [], 'wonder', n ? 3 + Math.min(8, n * 0.25) : 0, 'the hundred eyes');
    return n;
  },
  bite(sim, f, def) { return maul(sim, f, 'bite', 3.2 + def.size, 1.1, 60); },
  gore(sim, f, def) {
    const st = sim.state;
    let n = maul(sim, f, 'gore', 2.8 + def.size, 1.0, 70);
    // trample the crops underfoot
    ops.forBuildings(st, f.x, f.z, 14, (b) => {
      if (b.type !== 'farm') return;
      if (b.data) b.data.growth = 0;
      ops.damageBuilding(sim, b, 40, CAUSE, true);
      sim.events.emit('building:changed', { b });
      n++;
    });
    return n;
  },
  verdure(sim, f) {
    const st = sim.state;
    if (heightAt(st.world, f.x, f.z) <= st.world.seaLevel) return 0;
    let n = ops.growTrees(sim, f.x, f.z, 14, 4);
    if (ops.addFertility(sim, f.x, f.z, 34, 0.25)) n++;
    ops.forBuildings(st, f.x, f.z, 45, (b) => { if (b.type === 'farm' && b.data) { b.data.growth = Math.min(1, fin(b.data.growth) + 0.3); n++; } });
    const seen = ops.countCitizens(st, f.x, f.z, 50);
    if (seen) ops.sway(sim, { x: f.x, z: f.z, r: 50 }, 2, 0);
    finish(sim, f, 'verdure', 'grow', 40, n * 4, true, seen ? ['food', 'sign'] : [], 'grace', 4, 'the verdant step');
    return n;
  },
  charge(sim, f) {
    f.charge = 0.7;   // the rush itself is driven by the controller; it strikes again where it ends
    return ram(sim, f, true);
  },
  rear(sim, f) {
    const st = sim.state;
    const sx = f.x + Math.sin(f.heading) * 2.5, sz = f.z + Math.cos(f.heading) * 2.5;
    const h = strikeSpring(sim, sx, sz, 'god');
    if (!h) return 0;
    ops.log(sim, 'A black horse strikes the earth, and a spring bursts from the ground.', 'divine', sx, sz);
    ops.countDeed(st, 'springs');
    const seen = ops.countCitizens(st, f.x, f.z, 80);
    if (seen) ops.sway(sim, { x: f.x, z: f.z, r: 80 }, 4, 0);
    finish(sim, f, 'rear', 'water', 60, 10, true, ['rain', 'sign'], 'wonder', 6, 'struck a spring');
    return 1;
  },
  roar(sim, f) {
    const st = sim.state, r = 70;
    let n = 0, mine = 0;
    ops.forPeople(st, f.x, f.z, r, (p) => {
      if (p.shape) return;
      n++;
      ops.setUrge(sim, p, 'flee', 12, f.x, f.z);
      if (p.civId === 0) mine++; else p.fear = clamp(fin(p.fear) + 30, 0, 100);
    });
    if (mine) ops.sway(sim, { x: f.x, z: f.z, r }, 0, 12);
    n += ops.scareFauna(sim, f.x, f.z, 90) + scatterCreatures(st, f.x, f.z, 80, 5);
    // a beast's roar is a fright, not the Terror itself: its weight grows only a little with the crowd that hears it
    // (the living world turns 'terror' of this amount into a scare of about a fifth of a full fear)
    finish(sim, f, 'roar', 'terror', r, mine ? Math.min(3, 1 + mine * 0.05) : 0, false, [], 'wrath', mine ? 3 + Math.min(6, mine * 0.2) : 0, 'the lion roars');
    return n;
  },
  venom(sim, f, def) {
    const st = sim.state;
    if (!victim(st, f, 2.6 + def.size, 1.7, true)) return 0;
    const p = HIT.e;
    if (fin(p.faith) >= 50) {
      ops.healPerson(sim, p, 100); ops.curePerson(sim, p); p.burning = 0;
      ops.setUrge(sim, p, 'cheer', 5);
      ops.countDeed(st, 'healed');
      finish(sim, f, 'venom', 'heal', 30, 20, true, ['heal', 'mercy'], 'grace', 6, 'the serpent cures');
    } else {
      ops.infectPerson(sim, p, 2);
      ops.damagePerson(sim, p, 20, 'venom', true);
      finish(sim, f, 'venom', 'smite', 30, 10, false, [], 'wrath', 4, 'the serpent strikes');
    }
    return 1;
  },
  guide(sim, f) {
    const st = sim.state, t = st.time.t, r = 160;
    let boats = 0, fishers = 0, huts = 0;
    const B = st.boats || [];
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (b.civId !== 0 || Math.hypot(b.x - f.x, b.z - f.z) > r) continue;
      b.safeUntil = t + DAY; boats++;
    }
    ops.forPeople(st, f.x, f.z, r, (p) => { if (p.civId === 0 && p.role === 'fisher') { fishers++; ops.setUrge(sim, p, 'cheer', 4); } });
    ops.forBuildings(st, f.x, f.z, 220, (b) => {
      if (b.civId !== 0 || (b.type !== 'fisher_hut' && b.type !== 'harbor' && b.type !== 'shipyard')) return;
      b.blessedUntil = Math.max(fin(b.blessedUntil), t + DAY); huts++;
    });
    const food = Math.min(8, boats) * 5 + Math.min(10, fishers) * 3;
    if (food) { ops.addResource(sim, 'food', food); ops.countDeed(st, 'fed', food); }
    const n = boats + fishers + huts;
    finish(sim, f, 'guide', 'food', r, food + huts * 5, true, n ? ['food', 'protect'] : [], 'grace', n ? 3 + Math.min(8, n) : 0, 'guided the fleet');
    return n;
  },
};

/** Tear at whatever is in front (wolf, boar). */
function maul(sim, f, id, reach, cone, dmg) {
  const st = sim.state;
  if (!victim(st, f, reach, cone, false)) return 0;   // snapped at the air
  const kind = HIT.kind, e = HIT.e, foe = wasFoe(sim, kind, e);
  wound(sim, kind, e, dmg);
  if (!foe && ops.countCitizens(st, f.x, f.z, 30) > 0) ops.sway(sim, { x: f.x, z: f.z, r: 30 }, 0, 6);
  const dead = !e.alive;
  finish(sim, f, id, foe ? 'protect' : 'smite', 30, dmg * 0.2 + (dead ? 10 : 0), foe, foe ? ['protect'] : [], foe ? 'grace' : 'wrath', dead ? 6 : 2, id === 'bite' ? 'the wolf savages' : 'the boar gores');
  return 1;
}

/** The bull's impact: everything in a short cone ahead — walls included. `announce` = emit the deed (first impact only). */
export function ram(sim, f, announce) {
  const st = sim.state, reach = 7.5, cone = 0.95;
  let n = 0, foes = 0, harm = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.shape === 'stone' || front(f, p.x, p.z, reach, cone, 0.3) < 0) continue;
    if (ops.isHostilePerson(sim, p)) foes++; else harm++;
    ops.damagePerson(sim, p, 80, CAUSE, true); n++;
  }
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const c = L[i], def = CREATURE_BY_ID[c.type];
    if (!c.alive || !def || front(f, c.x, c.z, reach, cone, bodyRadius(c, def)) < 0) continue;
    if (sideOf(c) === BANE) foes++; else harm++;
    damageCreature(sim, c, 250, CAUSE, { byGod: true }); n++;
    if (c.alive) beastState(st).assist = { kind: 'creature', id: c.id, until: st.time.t + 20 };
  }
  const F = st.fauna;
  for (let i = 0; i < F.length; i++) {
    const a = F[i];
    if (!a.alive || front(f, a.x, a.z, reach, cone, 0.4) < 0) continue;
    ops.damageFauna(sim, a, 80, CAUSE); n++;
  }
  // walls and houses: anything whose footprint is within a horn's length ahead
  const hx = f.x + Math.sin(f.heading) * 4, hz = f.z + Math.cos(f.heading) * 4;
  ops.forBuildings(st, hx, hz, 4.5, (b) => {
    const bd = BUILDING_BY_ID[b.type];
    ops.damageBuilding(sim, b, bd && bd.cat === 'defense' ? 700 : 450, CAUSE, true); n++; harm++;
  });
  if (n) sim.events.emit('impact', { kind: 'charge', minor: true, x: hx, y: Math.max(heightAt(st.world, hx, hz), st.world.seaLevel), z: hz, r: 8 });
  if (announce) finish(sim, f, 'charge', foes > harm ? 'protect' : 'smite', 30, n * 10, foes > harm, foes > harm ? ['protect', 'victory'] : [], foes > harm ? 'grace' : 'wrath', n ? 3 + Math.min(8, n * 2) : 0, 'the bull charges');
  return n;
}

/** The god wearing a creature uses that creature's own attack on whatever is in front of it. */
function creatureAct(sim, f) {
  const st = sim.state, c = creatureById(st, f.creatureId), def = CREATURE_BY_ID[f.type];
  if (!c || !c.alive || !def) return 0;
  const tr = traitsOf(c.type), reach = reachOf(c, def, tr);
  // keep the body where the god is before it strikes
  c.x = f.x; c.z = f.z; c.heading = f.heading;
  let n = 0;
  if (c.type === 'pegasus') {
    // a pegasus's act is to strike a spring from the rock, as it would of its own accord — never to wound. Aloft, its
    // hoof-blow comes down on the ground beneath it; over the sea there is no rock to strike.
    if (heightAt(st.world, f.x, f.z) > st.world.seaLevel && strikeSpring(sim, f.x, f.z, 'god')) { n = 1; c.data.animT = st.time.t + 2; }
  } else if (c.type === 'dryad') {
    // her touch: the grove thickens, the hurt are mended
    n = ops.growTrees(sim, f.x, f.z, 16, 3);
    ops.addFertility(sim, f.x, f.z, 30, 0.15);
    ops.forPeople(st, f.x, f.z, 30, (p) => { if (p.civId === 0 && !p.shape) { ops.healPerson(sim, p, 40); if (p.sick > 0) ops.curePerson(sim, p); n++; } });
  } else {
    const found = victim(st, f, reach, tr.ranged ? 0.5 : 1.0, false);
    let kind = 'point', e = null, tx, tz, dist;
    if (found) { kind = HIT.kind; e = HIT.e; tx = e.x; tz = e.z; dist = HIT.dist; }
    else {
      // nothing living ahead: strike the ground (or the building) where the blow would land
      dist = tr.ranged ? Math.min(reach, 30 + def.height * c.scale) : Math.max(2, reach * 0.7);
      tx = f.x + Math.sin(f.heading) * dist; tz = f.z + Math.cos(f.heading) * dist;
      let near = null, nd = Math.max(4, reach * 0.5);
      ops.forBuildings(st, tx, tz, nd, (b, d) => { if (d < nd) { nd = d; near = b; } });
      if (near) { kind = 'building'; e = near; }
    }
    n = performAttack(sim, c, def, kind, e, tx, tz, dist, true);
    if (e && kind !== 'building' && e.alive) beastState(st).assist = { kind, id: e.id, until: st.time.t + 20 };
  }
  const good = sideOf(c) === WARD || c.type === 'dryad' || c.type === 'pegasus';
  finish(sim, f, 'creature', good && n ? 'sign' : 'smite', 60, n * 5, good, [], good ? 'wonder' : 'wrath', n ? 3 : 0, `acting as ${withArticle(def.name.toLowerCase())}`);
  return n;
}

/**
 * Perform the current form's special act. Returns {ok, action, n} where n counts what it touched, or {ok:false, reason}.
 */
export function performFormAction(sim, f) {
  const st = sim.state;
  let id = 'creature', n = 0, anim = 'attack', dur = 0.9;
  const def = f.kind === 'creature' ? null : FORM_BY_ID[f.type];
  if (f.kind !== 'creature' && (!def || !def.action || !ACTS[def.action.id])) return { ok: false, reason: 'This form has no special act.' };
  const key = f.kind === 'creature' ? 'creature:' + f.type : def.action.id;
  const k = actNovelty(st, key, f.x, f.z), mood = k < 0.999 ? moodBefore(st) : null;
  NOVELTY = k;
  try {
    if (f.kind === 'creature') {
      n = creatureAct(sim, f);
      const tr = traitsOf(f.type);
      anim = tr.style === 'fire' || f.type === 'dryad' || f.type === 'pegasus' ? 'act' : 'attack';
      dur = clamp(0.8 + (CREATURE_BY_ID[f.type] ? CREATURE_BY_ID[f.type].height * 0.03 : 0), 0.8, 2.2);
    } else {
      id = def.action.id;
      n = ACTS[id](sim, f, def);
      anim = id === 'bite' || id === 'gore' || id === 'charge' || id === 'venom' ? 'attack' : 'act';
      dur = id === 'display' ? 2.4 : id === 'rear' || id === 'roar' || id === 'screech' ? 1.4 : id === 'charge' ? 0.9 : 0.8;
    }
  } finally { NOVELTY = 1; }
  if (mood) scaleMood(mood, k);
  f.actT = st.time.t; f.actLeft = dur; f.actAnim = anim; f.actId = id; f.anim = anim;
  sim.events.emit('form:action', { form: f, action: id, x: f.x, z: f.z, n });
  return { ok: true, action: id, n };
}
