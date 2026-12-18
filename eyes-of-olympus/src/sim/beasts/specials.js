// BEASTS — what makes each creature itself, beyond walking and biting. Called on a slow per-creature tick
// (SPEC_PERIOD sim-seconds), plus the footfalls of giants.
//
//   dryad     regrows forest, quenches burning trees, heals and cures mortals, enriches the soil; ravaging,
//             withers the fields about her and fills mortals with dread
//   pegasus   lifts every heart nearby; now and then lands and strikes a spring from the rock
//   centaur   on guard teaches mortals (knowledge); roaming it hunts game
//   harpy     harries: fear wherever the flock circles
//   gryphon   adopts the nearest temple or treasury as its charge
//   cyclops   on guard, hauls stone at building sites (adds construction progress)
//   cerberus  terrifies: raiders (on guard) or citizens (ravaging) bolt from it; its howl carries
//   phoenix   drops fertile ash as it flies
//   hydra     regrows fast (unless seared by fire); exhales miasma when it ravages
//   colossus  its tread shakes the ground
//   kraken    drags down boats within reach of its arms
//   titan     quake at every stride, crushes what it steps on, hurls mountainsides at the city and at whoever defies it
// Also here: slow natural healing, mortals witnessing the god's creatures ('deed' {type:'creature'}), dread of monsters,
// and monsters-by-nature slipping their leash when set to guard (unless the god has the Shepherd aspect).
// PURE JS. Deterministic (sim.rng only).
import { BUILDING_BY_ID } from '../data/buildings.js';
import { TIME } from '../data/ages.js';
import { heightAt } from '../world.js';
import { clamp, fin, findSpot } from './util.js';
import { sideOf, BANE, WARD, NEUTRAL, powerOf, reachOf, traitsOf } from './traits.js';
import { beastState } from './registry.js';
import { srcOf, blast, queueStrike } from './strike.js';
import { drownBoats } from './attack.js';
import * as ops from './compat.js';
import { razeLeft } from './rampage.js';

export const SPEC_PERIOD = 1.5;
const DAY = TIME.DAY_SECONDS;

/** Tell the faith system that mortals saw one of the god's creatures do something. Rate-limited per creature and globally. */
export function witness(sim, c, what, good, amount, force) {
  const st = sim.state, bs = beastState(st), t = st.time.t, d = c.data;
  if (c.owner !== 'god') return false;
  if (!force && (t < d.wit || t < bs.witT)) return false;
  d.wit = t + 30 + sim.rng.next() * 30;
  bs.witT = t + 4;
  // a pack (a harpy flock, a host of shades) is one sight to the mortals, not five: its members share the wait
  if (d.pack > 0) {
    const L = st.creatures;
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o !== c && o.alive && o.data && o.data.pack === d.pack) o.data.wit = Math.max(fin(o.data.wit), d.wit); }
  }
  sim.events.emit('deed', { type: 'creature', what, creature: c.type, id: c.id, x: c.x, z: c.z, r: 90, amount: amount || 1, powerId: null, good: !!good });
  return true;
}

const landOK = (w, x, z) => heightAt(w, x, z) > w.seaLevel + 0.6;

/** The slow tick. */
export function special(sim, c, def) {
  const st = sim.state, t = st.time.t, d = c.data, rng = sim.rng;
  const side = sideOf(c), size = def.height * c.scale;
  const tick = (d.tick = (fin(d.tick) + 1) % 1000000);

  // Wounds close slowly when nothing has hurt it for a while (the hydra has its own, faster rule).
  // The Titan does not heal at all: every wound dealt to it counts.
  if (c.type !== 'hydra' && c.type !== 'titan' && c.hp < c.maxHp && t - d.hurtT > 12) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.004 * SPEC_PERIOD);

  // Mortals notice. The god's creatures become signs; wild monsters and the Titan simply frighten.
  if (tick % 4 === 0) {
    if (c.owner === 'god') {
      if (t >= d.wit && t >= beastState(st).witT) {
        const n = ops.countCitizens(st, c.x, c.z, 70 + size * 2);
        if (n > 0) witness(sim, c, 'sight', side !== BANE, n);
        else d.wit = t + 8;
      }
    } else if (side === BANE && ops.countCitizens(st, c.x, c.z, 80 + size * 4) > 0) {
      ops.adjustFaith(sim, { x: c.x, z: c.z, r: 80 + size * 4 }, 0, c.type === 'titan' ? 6 : 1.5 + def.level * 0.15);
    }
  }

  // A monster by nature, set to guard, may remember what it is.
  if (c.owner === 'god' && c.stance === 'guard' && traitsOf(c.type).restless && !ops.aspect(st, 'shepherd')) {
    // ≈ 6% per day; a wounded monster is three times as likely to turn
    const p = (0.06 * SPEC_PERIOD / DAY) * (c.hp < c.maxHp * 0.4 ? 3 : 1);
    if (rng.chance(p)) {
      c.stance = 'ravage'; d.turned = true; c.target = null; d.think = 0; d.mode = 'idle';
      ops.log(sim, `Your ${def.name.toLowerCase()} has slipped its leash and turned on the mortals.`, 'bad', c.x, c.z);
      // counsel, once per god: the story keeps the tally of tips already given (standalone: once per creature module state)
      if (sim.api.showTip) sim.api.showTip('creature_turned');
      else if (!beastState(st).tipTurned) { beastState(st).tipTurned = true; sim.events.emit('tip', { id: 'creature_turned', title: 'A leash slipped', text: 'Monsters set to guard may turn. Command it back to heel, banish it, or take the Shepherd of Monsters aspect.' }); }
    }
  }

  switch (c.type) {
    case 'dryad': dryad(sim, c, side, tick); break;
    case 'pegasus': pegasus(sim, c, side, tick); break;
    case 'centaur': centaur(sim, c, side, tick); break;
    case 'harpy':
      if (side === BANE && tick % 3 === 0 && ops.countCitizens(st, c.x, c.z, 40) > 0) ops.adjustFaith(sim, { x: c.x, z: c.z, r: 40 }, 0, 1);
      break;
    case 'gryphon': if (d.ward === undefined || (tick % 20 === 0 && !d.ward)) adoptWard(sim, c); break;
    case 'cyclops': if (d.mode === 'work') haulStone(sim, c, def); break;
    case 'cerberus': cerberus(sim, c, def, side); break;
    case 'phoenix':
      if (d.air && tick % 5 === 0 && heightAt(st.world, c.x, c.z) > st.world.seaLevel) ops.addFertility(sim, c.x, c.z, 26, 0.03);
      break;
    case 'hydra': hydra(sim, c, def, side, tick); break;
    case 'kraken':
      if ((side === BANE || side === WARD) && t >= d.atk && drownBoats(sim, c, c.x, c.z, reachOf(c, def, traitsOf('kraken')), false) > 0) {
        d.atk = t + 4; d.animT = t + 2; c.anim = 'attack';
      } else if (side === BANE && !c.target && !c.possessed) krakenLash(sim, c, def);
      break;
    case 'titan': if (side === BANE) titan(sim, c, def, tick); break;
    default:
  }
}

// ── dryad ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function dryad(sim, c, side, tick) {
  const st = sim.state, r = 30 * c.scale;
  if (side === BANE) {
    // a grove gone wild: the fields about her wither and the mortals near her go in dread of the woods
    if (tick % 4 === 0 && heightAt(st.world, c.x, c.z) > st.world.seaLevel + 1) {
      ops.addFertility(sim, c.x, c.z, r * 1.5, -0.05);
      ops.forPeople(st, c.x, c.z, r * 1.5, (p) => { if (p.civId === 0 && !p.shape) p.fear = clamp(fin(p.fear) + 6, 0, 100); });
    }
    return;
  }
  let healed = 0;
  ops.forPeople(st, c.x, c.z, r, (p) => {
    if (p.civId !== 0 || p.shape) return;
    if (p.health < 100) { ops.healPerson(sim, p, 5); healed++; }
    if (p.sick > 0 && sim.rng.chance(0.15)) { ops.curePerson(sim, p); healed++; }
  });
  if (healed) witness(sim, c, 'heal', true, healed);
  if (tick % 4 === 0 && heightAt(st.world, c.x, c.z) > st.world.seaLevel + 1) {
    // the grove thickens around her, and fire dies at her touch
    const trees = ops.treesInRadius(sim, c.x, c.z, r);
    let burning = 0, alive = 0;
    for (let i = 0; i < trees.length; i++) { if (trees[i].state === 1) { if (burning < 3) ops.quenchTree(sim, trees[i]); burning++; } else if (trees[i].state === 0) alive++; }
    if (alive < 40) ops.growTrees(sim, c.x, c.z, r * 0.9, alive < 12 ? 2 : 1);
    ops.addFertility(sim, c.x, c.z, r, 0.035);
  }
}

// ── pegasus ────────────────────────────────────────────────────────────────────────────────────────────────────────
function pegasus(sim, c, side, tick) {
  if (side === BANE) return;
  const st = sim.state, t = st.time.t, d = c.data;
  if (tick % 4 === 0 && ops.countCitizens(st, c.x, c.z, 90) > 0) ops.adjustFaith(sim, { x: c.x, z: c.z, r: 90 }, 1.5, -1.5);
  if (d.springT === undefined) d.springT = t + sim.rng.range(0.3, 1.2) * DAY;
  if (t >= d.springT && d.mode !== 'fight' && d.mode !== 'duty' && d.mode !== 'go' && d.mode !== 'escort') {
    // come down and strike the rock
    const s = findSpot(st.world, c.x + Math.sin(c.heading) * 25, c.z + Math.cos(c.heading) * 25, landOK, 160, 16);
    if (s) { d.mode = 'duty'; d.duty = 'spring'; d.gx = s.x; d.gz = s.z; d.gs = 0.7; }
    else d.springT = t + 0.3 * DAY;
  }
}
/** Hooves on stone: a sacred spring. Called by the AI when the pegasus has landed for it (or by the god wearing one). */
export function strikeSpring(sim, x, z, source) {
  const st = sim.state;
  if (heightAt(st.world, x, z) <= st.world.seaLevel) return null;
  ops.addFertility(sim, x, z, 28, 0.15);
  // the same spring the god's own power strikes (the same reach, running until it is drowned or displaced; the hazard
  // brings its own water node) — only the credit differs by source
  return ops.spawnHazard(sim, 'spring', x, z, { r: 60, dur: Infinity, power: 1, source: source || 'creature' });
}

// ── centaur ────────────────────────────────────────────────────────────────────────────────────────────────────────
function centaur(sim, c, side, tick) {
  const st = sim.state, d = c.data;
  if (side === WARD && tick % 2 === 0) {
    // Chiron's way: those who keep company with a centaur learn.
    const n = ops.countCitizens(st, c.x, c.z, 40);
    if (n > 0) { ops.addResource(sim, 'knowledge', Math.min(3, 0.5 + n * 0.25)); witness(sim, c, 'teach', true, n); }
  } else if (side === NEUTRAL && !d.cmd && !c.target && tick % 40 === 7) {
    // roaming centaurs hunt game
    let best = null, bd = 160 * 160;
    const F = st.fauna;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (!f.alive || f.penId != null || ops.isPredator(f) || f.type === 'gull') continue;
      const dx = f.x - c.x, dz = f.z - c.z, q = dx * dx + dz * dz;
      if (q < bd) { bd = q; best = f; }
    }
    if (best) { d.cmd = { kind: 'fauna', id: best.id }; d.think = 0; }
  }
}

// ── gryphon ────────────────────────────────────────────────────────────────────────────────────────────────────────
function adoptWard(sim, c) {
  const st = sim.state, d = c.data;
  d.ward = 0;
  if (sideOf(c) !== WARD) return;
  let best = null, bs = 420;
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i], def = BUILDING_BY_ID[b.type];
    if (!def || b.status === 'ruin' || b.civId !== 0) continue;
    const treasure = def.cat === 'faith' || b.type === 'market' || b.type === 'palace' || b.type === 'divine_monument' || b.type === 'granary';
    if (!treasure) continue;
    const dist = Math.hypot(b.x - c.homeX, b.z - c.homeZ) * (def.cat === 'faith' ? 0.6 : 1);
    if (dist < bs) { bs = dist; best = b; }
  }
  if (best && !c.order && !d.post) {
    const def = BUILDING_BY_ID[best.type];
    d.ward = best.id;
    // perch just in front of its charge
    c.homeX = best.x + Math.sin(best.rot || 0) * (def.d * 0.5 + 6);
    c.homeZ = best.z + Math.cos(best.rot || 0) * (def.d * 0.5 + 6);
  }
}

// ── cyclops ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Nearest unfinished building of the player's civ within r of (x,z), or null. */
export function findSite(st, x, z, r) {
  let best = null, bd = r;
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    if (b.status !== 'site' || b.civId !== 0 || !(b.progress < 1)) continue;
    const d = ops.buildingDist(b, x, z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
function haulStone(sim, c, def) {
  const st = sim.state, d = c.data;
  const b = d.dutyId ? st.buildings.find((x) => x.id === d.dutyId) : null;
  if (!b || b.status !== 'site' || ops.buildingDist(b, c.x, c.z) > def.height * c.scale + 14) { d.mode = 'idle'; d.think = 0; return; }
  const bdef = BUILDING_BY_ID[b.type];
  // one cyclops does the work of a dozen masons
  const before = b.progress;
  b.progress = Math.min(1, fin(b.progress) + (SPEC_PERIOD * 12 * powerOf(c)) / Math.max(20, bdef ? bdef.work : 100));
  b.hp = Math.max(fin(b.hp), fin(b.maxHp, 1) * b.progress);
  d.animT = st.time.t + SPEC_PERIOD; c.anim = 'attack';
  if (b.progress >= 1) {
    ops.completeBuilding(sim, b);
    ops.log(sim, `A cyclops sets the last stone of the ${bdef ? bdef.name : 'building'}.`, 'good', b.x, b.z);
    witness(sim, c, 'build', true, 1, true);
    d.mode = 'idle'; d.think = 0;
  } else if (Math.floor(before * 4) !== Math.floor(b.progress * 4)) sim.events.emit('building:changed', { b });
}

// ── cerberus ───────────────────────────────────────────────────────────────────────────────────────────────────────
function cerberus(sim, c, def, side) {
  const st = sim.state, t = st.time.t, d = c.data, r = 45 * c.scale;
  let scared = 0;
  if (side === WARD) {
    ops.forPeople(st, c.x, c.z, r, (p) => { if (p.civId !== 0 && ops.isHostilePerson(sim, p)) { ops.setUrge(sim, p, 'flee', 8, c.x, c.z); p.fear = clamp(fin(p.fear) + 10, 0, 100); scared++; } });
  } else if (side === BANE) {
    ops.forPeople(st, c.x, c.z, r, (p) => { if (!p.shape) { ops.setUrge(sim, p, 'flee', 8, c.x, c.z); scared++; } });
    if (scared) ops.adjustFaith(sim, { x: c.x, z: c.z, r }, 0, 4);
  }
  if (scared && !(t < d.roarT)) { d.roarT = t + 9; d.animT = t + 1.6; c.anim = 'roar'; sim.events.emit('creature:roar', { c }); }   // three throats, one howl
}

// ── hydra ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function hydra(sim, c, def, side, tick) {
  const st = sim.state, t = st.time.t, d = c.data;
  // heads regrow: fast healing unless the stumps were seared
  if (c.hp < c.maxHp && !(d.seared > t)) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.012 * SPEC_PERIOD);
  if (side === BANE && tick % 8 === 0) {
    const r = 28 * c.scale;
    if (ops.countCitizens(st, c.x, c.z, 70) > 0 && !ops.isProtected(sim, c.x, c.z)) {
      if (sim.api.spawnHazard) sim.api.spawnHazard('miasma', c.x, c.z, { r, dur: 40, power: 0.7, source: 'creature' });
      else ops.forPeople(st, c.x, c.z, r, (p) => { if (sim.rng.chance(0.5)) ops.infectPerson(sim, p, 1); });
      d.animT = t + 1.5; c.anim = 'cast';
    }
  }
}

// ── giants' tread ──────────────────────────────────────────────────────────────────────────────────────────────────
/** One footfall of a giant (size ≥ 20 m). The Titan's shakes the earth and crushes what is under it. */
export function footfall(sim, c, def) {
  const st = sim.state, size = def.height * c.scale;
  const y = Math.max(heightAt(st.world, c.x, c.z), st.world.seaLevel);
  sim.events.emit('impact', { kind: 'step', minor: true, x: c.x, y, z: c.z, r: size * 0.8 });   // a footfall, not a blow: listeners filter on kind 'step' / minor
  if (c.type !== 'titan' || sideOf(c) !== BANE) return;   // a Titan that has been stayed treads carefully
  // the stride shakes the land and frightens; what it breaks, it breaks underfoot (the blast below, within its share)
  ops.spawnHazard(sim, 'quake', c.x, c.z, { r: 120 * c.scale, dur: 2.5, power: 0.5, source: 'titan', data: { shake: true } });
  if (!c.data.leave) blast(sim, srcOf(c, false), c.x, c.z, size * 0.22, def.dmg * 0.5 * powerOf(c), { bmul: 0.8, skipId: c.id });   // (turning back, it picks its way)
  const trees = ops.treesInRadius(sim, c.x, c.z, size * 0.25);
  for (let i = 0, n = 0; i < trees.length && n < 8; i++) if (trees[i].state !== 3) { ops.fellTree(sim, trees[i]); n++; }
}

// ── titan ──────────────────────────────────────────────────────────────────────────────────────────────────────────
function titan(sim, c, def, tick) {
  const st = sim.state, t = st.time.t, d = c.data, civ = st.civ;
  if (d.hurlT === undefined) d.hurlT = t + 12;
  if (!d.announced) {
    d.announced = true;
    ops.log(sim, 'The mountain splits. A Titan walks the earth again.', 'bad', c.x, c.z);
    ops.adjustFaith(sim, null, 0, 20);
  }
  if (t < d.hurlT || t < d.animT) return;
  if (fin(d.staggerUntil) > t) { d.hurlT = d.staggerUntil + 2; return; }   // reeling from the god's blows, it cannot throw (elder.js)
  // Whoever defies it comes first; otherwise the city.
  let tx = NaN, tz = NaN;
  if (d.aggro && d.aggro.kind === 'creature') {
    const a = st.creatures.find((o) => o.id === d.aggro.id && o.alive);
    if (a) { tx = a.x; tz = a.z; }
  }
  if (!Number.isFinite(tx) && civ.alive && !d.leave && razeLeft(sim, c) > 0) {
    // aim at a standing building near the heart of the city (while it has not yet broken its share of it: rampage.js)
    let pick = null, n = 0;
    const B = st.buildings;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (b.status === 'ruin' || b.type === 'ruin' || b.civId !== 0 || ops.isRing(b)) continue;
      n++;
      if (sim.rng.next() < 1 / n) pick = b;   // reservoir sample: one building, uniformly, in one pass
    }
    if (pick) { tx = pick.x + sim.rng.range(-12, 12); tz = pick.z + sim.rng.range(-12, 12); }
    else if (tick % 3 === 0) { tx = civ.center.x; tz = civ.center.z; }
  }
  if (!Number.isFinite(tx)) { d.hurlT = t + 10; return; }
  const dist = Math.hypot(tx - c.x, tz - c.z);
  if (dist < 110 * c.scale || dist > 1100) { d.hurlT = t + 6; return; }   // too close to throw (it will simply tread on it) or out of range
  queueStrike(sim, c, 'mountain', tx, tz, 34 * c.scale, def.dmg * 0.7 * powerOf(c), 1.5 + dist / 90, false);
  d.animT = t + 3; c.anim = 'cast';
  d.hurlT = t + (22 + sim.rng.next() * 12) * (fin(d.phase, 1) >= 3 ? 0.5 : 1);   // in its last third it throws twice as often
}

// ── kraken ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A ravaging kraken with nothing in reach of its arms rears up and drives the sea at the nearest shore the mortals
 * use: a wave (source 'creature', or 'god' when it is the god's own beast loosed to ravage) runs from where it lies to
 * the nearest building, moored hull or citizen within 720 m. Every 20-30 s. A harbour on a shallow coast is thus never
 * safe from it, even where its body cannot follow.
 */
function krakenLash(sim, c, def) {
  const st = sim.state, t = st.time.t, d = c.data, R = 720;
  if (t < fin(d.lashT)) return;
  let tx = NaN, tz = NaN, bd = R;
  const B = st.boats || [];
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; if (b.safeUntil > t) continue;
    const q = Math.hypot(b.x - c.x, b.z - c.z); if (q < bd) { bd = q; tx = b.x; tz = b.z; }
  }
  ops.forBuildings(st, c.x, c.z, R, (b) => {
    if (b.civId !== 0 || b.status === 'ruin') return;
    const q = Math.hypot(b.x - c.x, b.z - c.z); if (q < bd) { bd = q; tx = b.x; tz = b.z; }
  });
  if (!Number.isFinite(tx)) ops.forPeople(st, c.x, c.z, R, (p) => {
    if (p.civId !== 0) return;
    const q = Math.hypot(p.x - c.x, p.z - c.z); if (q < bd) { bd = q; tx = p.x; tz = p.z; }
  });
  if (!Number.isFinite(tx) || ops.isProtected(sim, tx, tz)) { d.lashT = t + 6; return; }
  d.lashT = t + sim.rng.range(20, 30);
  d.animT = t + 2.5; c.anim = 'attack';
  const own = c.owner === 'god';
  const h = ops.spawnHazard(sim, 'wave', tx, tz, { r: 36 * c.scale, power: 0.75 * c.scale, source: own ? 'god' : 'creature', data: { fromX: c.x, fromZ: c.z } });
  if (!h) return;
  sim.events.emit('creature:roar', { c });
  if (!d.lashed) { d.lashed = true; ops.log(sim, 'The kraken rears from the deep and hurls the sea at the shore.', 'bad', c.x, c.z); }
  ops.adjustFaith(sim, { x: tx, z: tz, r: 200 }, 0, 3);
}
