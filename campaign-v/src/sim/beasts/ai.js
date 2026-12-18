// BEASTS — the mind of every mythological creature.
//
// Each living, un-possessed creature runs three things:
//   think()   every ~0.7 sim-seconds (staggered): choose a target or something to do            → c.target, data.mode/gx/gz
//   act()     every step: steer toward the goal, strike when in reach, keep a meaningful anim   → x,y,z,heading,speed,anim
//   special() every 1.5 sim-seconds: the creature's own nature (specials.js)
//
// Stances:  guard  — keep to home / the city; fight ravagers, raiders and predators; otherwise patrol, rest or do its duty
//           roam   — wander the wilds, avoid the city, fight only when attacked (and flee when badly hurt)
//           ravage — hunt mortals, their buildings, livestock and guardians; march on the city when nothing is near
//           follow — escort the god's animal form (or hold the last order point) and fight what threatens it
//
// data.mode: idle | fight | go (order) | escort | patrol | wander | march | duty | work | rest | flee | detour
//
// Events emitted here: 'creature:reborn' {c, from} (phoenix), 'creature:removed' via registry, 'creature:roar' {c}.
// PURE JS. Deterministic (sim.rng only). No allocation in the per-step path.
import { CREATURE_BY_ID } from '../data/creatures.js';
import { BUILDING_BY_ID } from '../data/buildings.js';
import { heightAt } from '../world.js';
import { clamp, approach, turnToward, angDiff, idUnit, isNight, TAU, EDGE, depthAt, findSpot, fin, GRAVITY } from './util.js';
import { traitsOf, sideOf, BANE, WARD, NEUTRAL, bodyRadius, reachOf, cruiseAlt, wadeDepth, minSwimDepth, turnRate } from './traits.js';
import { beastState, spawnCreature, removeCreature, lookup, isLive, adoptCreature } from './registry.js';
import { moveWalk, moveFly, moveSwim, haltWalk, refreshAegis, inAegis } from './locomotion.js';
import { performAttack, isLarder } from './attack.js';
import { special, SPEC_PERIOD, footfall, strikeSpring, findSite, witness } from './specials.js';
import { stepStrikes } from './strike.js';
import * as ops from './compat.js';
import { razeLeft } from './rampage.js';
import { wallRings, firstCut, nearestOpening, wallWay, wallBlocks, setWallHit, faceOffset, ringSide } from '../civ/walls.js';

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "above Eukarpia" / "north-east of Eukarpia" (−z is north on the map). */
function placeFromCity(st, x, z) {
  const civ = st.civ, c = civ && civ.center, name = (civ && civ.name) || 'the city';
  if (!c) return 'in the wilds';
  const dx = x - c.x, dz = z - c.z, R = fin(civ.radius, 40);
  if (dx * dx + dz * dz < R * R * 2.25) return `above ${name}`;
  const k = ((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8;
  return `${COMPASS[k]} of ${name}`;
}
/** Spring strikes are frequent: the chronicle hears of one at most every SPRING_LOG_GAP seconds within SPRING_LOG_R. */
const SPRING_LOG_GAP = 30 * 120, SPRING_LOG_R = 260, SPRING_LOG_ANY = 8 * 120;
function logSpring(sim, c) {
  const st = sim.state, bs = beastState(st), t = st.time.t;
  const L = Array.isArray(bs.springLog) ? bs.springLog : (bs.springLog = []);
  for (let i = L.length - 1; i >= 0; i--) if (!(t - fin(L[i].t, -1e9) < SPRING_LOG_GAP)) L.splice(i, 1);
  for (let i = 0; i < L.length; i++) if (Math.hypot(L[i].x - c.x, L[i].z - c.z) < SPRING_LOG_R) return false;
  if (t - fin(bs.springLogT, -1e9) < SPRING_LOG_ANY) return false;          // one such line in a while, wherever it is
  bs.springLogT = t;
  L.push({ x: Math.round(c.x), z: Math.round(c.z), t });
  if (L.length > 12) L.shift();
  const where = placeFromCity(st, c.x, c.z), n = (bs.springLines = (bs.springLines | 0) + 1);
  ops.log(sim, n === 1 ? `Pegasus strikes the rock ${where} with a hoof, and a spring runs clear.`
    : n % 3 === 2 ? `Another spring runs ${where}: the winged horse has been at the rocks again.`
    : `Shepherds ${where} water their flocks at a new spring, and point out the hoof-mark above it.`, 'good', c.x, c.z);
  return true;
}

/** creature → the entity its c.target refers to (runtime cache; rebuilt by think() after a load). */
const RT = new WeakMap();
/** Intact ring walls of the player's city this step: {b, x, z, r, h}. */
const WALLS = [];
let wallCount = 0;
const PT = { x: 0, z: 0 };
const BEST = { e: null, kind: '', score: Infinity };

function refreshWalls(st) {
  wallCount = 0;
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) {
    const b = B[i], def = BUILDING_BY_ID[b.type];
    if (!def || def.shape !== 'ring' || b.status === 'ruin' || b.status === 'site' || !(b.progress >= 1)) continue;
    const r = fin(b.data && b.data.radius, 0);
    if (!(r > 0)) continue;
    let w = WALLS[wallCount];
    if (!w) w = WALLS[wallCount] = { b: null, x: 0, z: 0, r: 0, h: 0 };
    w.b = b; w.x = b.x; w.z = b.z; w.r = r; w.h = def.h;
    wallCount++;
  }
}
/** Ring walls stop this creature (on foot and not a spirit that slips through; giants step over low walls in firstCut)? */
const walled = (def) => def.loco === 'walk' && !def.spectral;
/**
 * The standing stretch of ring wall (civ/walls.js: gates, breaches and unbuilt spans are open) between a ground creature
 * and a point: {ring, a} (the crossing) or null. Giants step over walls lower than two thirds of their height.
 */
function wallBetween(st, c, def, tr, tx, tz) {
  if (!walled(def, tr)) return null;
  const rings = wallRings(st);
  return rings.length ? firstCut(rings, c.x, c.z, tx, tz, def.height * c.scale) : null;
}

/** Advance every creature by dt sim-seconds. */
export function stepCreatures(sim, dt) {
  const st = sim.state, list = st.creatures, t = st.time.t;
  stepStrikes(sim);
  if (!list.length) return;
  refreshAegis(st);
  refreshWalls(st);
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    if (!c) continue;
    const def = CREATURE_BY_ID[c.type];
    if (!def) continue;
    const d = c.data || (c.data = {});
    if (!c.alive) { stepCorpse(sim, c, def, dt); continue; }
    // records made elsewhere (fixtures, fallbacks) or gone bad are made whole before anything reads them
    if (d.gx === undefined || d.mode === undefined || !Number.isFinite(c.x) || !Number.isFinite(c.z) || !Number.isFinite(c.y)) adoptCreature(st, c, def);
    if (c.possessed || d.frozen) continue;
    if (d.grow) grow(c, def, d, dt);
    const tr = traitsOf(c.type);
    if (!(t < d.think)) { think(sim, c, def, tr); d.think = t + 0.6 + idUnit(c.id, 3) * 0.2; }
    act(sim, c, def, tr, dt);
    if (!c.alive) continue;
    if (!(t < d.spec)) { special(sim, c, def); d.spec = t + SPEC_PERIOD; }
  }
}

// ── death, decay, rebirth ──────────────────────────────────────────────────────────────────────────────────────────
function stepCorpse(sim, c, def, dt) {
  const st = sim.state, w = st.world, t = st.time.t, d = c.data;
  c.anim = 'die'; c.speed = 0;
  // the body comes to rest on the ground (fliers fall out of the sky)
  const floor = def.loco === 'swim' ? w.seaLevel - def.height * c.scale * 0.4 : Math.max(heightAt(w, c.x, c.z), w.seaLevel - def.height * c.scale * 0.5);
  if (c.y > floor) { d.fall = fin(d.fall) + GRAVITY * dt; c.y = Math.max(floor, c.y - d.fall * dt); } else c.y = approach(c.y, floor, 2 * dt);
  if (c.type === 'phoenix' && d.rebornAt > 0 && !d.banished) {
    if (t >= d.rebornAt) rebirth(sim, c, def);
    return;
  }
  const linger = clamp(8 + def.height * c.scale * 0.9, 10, 90);
  if (t - c.deadT > linger) removeCreature(sim, c, 'decay');
}
function rebirth(sim, c, def) {
  const st = sim.state, full = c.scale;
  removeCreature(sim, c, 'reborn');
  const chick = spawnCreature(sim, 'phoenix', c.x, c.z, { owner: c.owner, stance: c.data.turned ? 'guard' : c.stance, scale: 1, silent: true,
    data: { rebirths: fin(c.data.rebirths) + 1, post: c.data.post || null } });
  if (!chick) return;
  // it rises small from the ash and grows back to what it was
  chick.homeX = c.homeX; chick.homeZ = c.homeZ;
  chick.scale = full * 0.4; chick.maxHp = c.maxHp; chick.hp = c.maxHp * 0.4;
  chick.data.power = fin(c.data.power, 1); chick.data.grow = { to: full, hp: c.maxHp };
  chick.y = Math.max(heightAt(st.world, c.x, c.z), st.world.seaLevel) + 1; chick.data.air = true;
  chick.data.animT = st.time.t + 2.5; chick.anim = 'roar';
  sim.events.emit('creature:spawned', { c: chick });
  sim.events.emit('creature:reborn', { c: chick, from: c.id });
  ops.log(sim, 'From the ashes, the phoenix rises again.', 'divine', c.x, c.z);
  if (chick.owner === 'god') witness(sim, chick, 'rebirth', true, 1, true);
}
function grow(c, def, d, dt) {
  const g = d.grow;
  c.scale = Math.min(g.to, c.scale + g.to * 0.012 * dt);   // about a sim-minute to full size
  if (c.hp < g.hp) c.hp = Math.min(g.hp, c.hp + g.hp * 0.008 * dt);
  if (c.scale >= g.to) d.grow = null;
}

// ── thinking ───────────────────────────────────────────────────────────────────────────────────────────────────────
function setTarget(c, kind, e) {
  const tg = c.target;
  if (!tg || tg.kind !== kind || tg.id !== e.id) c.target = { kind, id: e.id };
  RT.set(c, e);
  c.data.mode = 'fight';
}
function clearTarget(c) {
  c.target = null; RT.delete(c);
  if (c.data.mode === 'fight') c.data.mode = 'idle';
}

function think(sim, c, def, tr) {
  const st = sim.state, t = st.time.t, d = c.data;
  const side = sideOf(c);
  let e = null, kind = '';
  // 0. the Titan of the finale turning back to its mountain (story/titan.js sets data.leave): it seeks no more fights
  if (d.leave && Number.isFinite(d.leave.x) && Number.isFinite(d.leave.z)) {
    clearTarget(c); d.aggro = null; d.cmd = null;
    d.mode = 'march'; d.gx = d.leave.x; d.gz = d.leave.z; d.gs = 1; d.sleep = false;
    return;
  }
  // 1. an explicit attack order from the god
  if (d.cmd) {
    e = lookup(st, d.cmd.kind, d.cmd.id);
    if (isLive(d.cmd.kind, e)) kind = d.cmd.kind; else { d.cmd = null; e = null; }
  }
  // 2. whoever is hurting it
  if (!e && d.aggroScan) { d.aggroScan = false; findAttacker(sim, c, side); }
  if (!e && d.aggro) {
    const a = t <= d.aggro.until ? lookup(st, d.aggro.kind, d.aggro.id) : null;
    const loyal = a && d.aggro.kind === 'person' && a.civId === 0 && c.owner === 'god' && side === WARD && ops.aspect(st, 'shepherd') > 0;
    if (!isLive(d.aggro.kind, a) || loyal || Math.hypot(a.x - c.x, a.z - c.z) > 280) d.aggro = null;
    else if ((side === NEUTRAL && c.hp < c.maxHp * 0.3) || (c.type === 'dryad' && side !== BANE && c.hp < c.maxHp * 0.5)) {
      // timid things run rather than fight to the death
      d.fleeT = t + 12; d.fleeX = a.x; d.fleeZ = a.z; d.aggro = null;
    } else { e = a; kind = d.aggro.kind; }
  }
  if (d.fleeT > t) { clearTarget(c); d.mode = 'flee'; return; }
  if (d.mode === 'flee') d.mode = 'idle';
  // 3. prey or threats, by allegiance
  if (!e) {
    BEST.e = null; BEST.kind = ''; BEST.score = Infinity;
    if (side === WARD) scanWard(sim, c, def, tr);
    else if (side === BANE) scanBane(sim, c, def, tr);
    if (!BEST.e && tr.pack) packTarget(st, c, side);
    e = BEST.e; kind = BEST.kind;
    BEST.e = null;
  }
  if (e) {
    // a wall in the way (of a house inside it too) becomes the target, unless an opening is at hand (the beast goes in
    // by it); a beast that may break no more turns away rather than pass through
    const ring = !(kind === 'building' && ops.isRing(e)) ? wallBetween(st, c, def, tr, e.x, e.z) : null;
    if (ring && side === BANE) {
      const op = nearestOpening(ring.ring, ring.a), size = def.height * c.scale;
      if (!op || op.d > 30 + size) {
        if (tr.bmul > 0 && razeLeft(sim, c) > 0) { e = ring.ring.b; kind = 'building'; }
        else { clearTarget(c); idle(sim, c, def, tr, side); return; }
      }
    }
    setTarget(c, kind, e);
    d.sleep = false;
    return;
  }
  clearTarget(c);
  idle(sim, c, def, tr, side);
}

/** An unnamed attacker hurt it: blame the nearest armed mortal or opposing creature at hand. */
function findAttacker(sim, c, side) {
  const st = sim.state, d = c.data, t = st.time.t;
  let best = null, bk = '', bd = 22 * 22;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || (p.role !== 'soldier' && p.role !== 'raider' && p.role !== 'hunter')) continue;
    if (side === WARD && p.civId === 0) continue;
    const dx = p.x - c.x, dz = p.z - c.z, q = dx * dx + dz * dz;
    if (q < bd) { bd = q; best = p; bk = 'person'; }
  }
  if (!best) {
    const L = st.creatures;
    bd = 60 * 60;
    for (let i = 0; i < L.length; i++) {
      const o = L[i];
      if (!o.alive || o === c || sideOf(o) === side) continue;
      const dx = o.x - c.x, dz = o.z - c.z, q = dx * dx + dz * dz;
      if (q < bd) { bd = q; best = o; bk = 'creature'; }
    }
  }
  if (best) d.aggro = { kind: bk, id: best.id, until: t + 20 };
}

function consider(kind, e, score) { if (score < BEST.score) { BEST.e = e; BEST.kind = kind; BEST.score = score; } }

/** Guardians and followers: look for what threatens mortals near me, near my post, or inside the city I keep. */
function scanWard(sim, c, def, tr) {
  const st = sim.state, civ = st.civ, d = c.data;
  const size = def.height * c.scale;
  let alert = 80 + reachOf(c, def, tr) + size * 3;
  if (c.type === 'gryphon' || c.type === 'cerberus') alert *= 1.6;
  let hx = c.homeX, hz = c.homeZ;
  if (c.stance === 'follow') {
    const f = st.god.form;
    if (f) { hx = f.x; hz = f.z; } else if (d.post) { hx = d.post.x; hz = d.post.z; }
  }
  const guardR = tr.patrol + 110, leash = def.loco === 'fly' ? 650 : 380;
  const cityR = civ.alive && Math.hypot(hx - civ.center.x, hz - civ.center.z) < civ.radius + 250 ? civ.radius + 90 : 0;
  const cx = civ.center.x, cz = civ.center.z;
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const o = L[i];
    if (!o.alive || o === c || sideOf(o) !== BANE || (o.data && o.data.frozen)) continue;
    if (def.loco === 'swim' && depthAt(st.world, o.x, o.z) < 1 && Math.hypot(o.x - c.x, o.z - c.z) > reachOf(c, def, tr)) continue;
    const od = CREATURE_BY_ID[o.type];
    const dist = Math.hypot(o.x - c.x, o.z - c.z) - (od ? bodyRadius(o, od) : 0);
    const dh = Math.hypot(o.x - hx, o.z - hz);
    const inCity = cityR > 0 && Math.hypot(o.x - cx, o.z - cz) < cityR;
    if (!(inCity || (dh < leash && (dist < alert || dh < guardR)))) continue;
    consider('creature', o, dist);
  }
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.civId === 0) continue;
    const dx = p.x - c.x, dz = p.z - c.z, dist = Math.hypot(dx, dz);
    const dh = Math.hypot(p.x - hx, p.z - hz);
    const inCity = cityR > 0 && Math.hypot(p.x - cx, p.z - cz) < cityR;
    if (!(inCity || (dh < leash && (dist < alert || dh < guardR)))) continue;
    if (!ops.isHostilePerson(sim, p)) continue;
    consider('person', p, dist);
  }
  if (def.loco !== 'swim') {
    const F = st.fauna, a2 = alert * 0.6;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (!f.alive || !ops.isPredator(f)) continue;
      const dist = Math.hypot(f.x - c.x, f.z - c.z);
      if (dist > a2 || Math.hypot(f.x - hx, f.z - hz) > leash) continue;
      consider('fauna', f, dist * 1.5 + 10);
    }
  }
  // followers join whatever the god's own form is fighting
  if (!BEST.e && c.stance === 'follow') {
    const as = beastState(st).assist;
    if (as && as.until > st.time.t) {
      const a = lookup(st, as.kind, as.id);
      if (isLive(as.kind, a) && a !== c) consider(as.kind, a, 0);
    }
  }
}

/** Ravagers: weigh mortals, buildings, guardians and livestock by this creature's appetites. */
function scanBane(sim, c, def, tr) {
  const st = sim.state, pref = tr.pref;
  const size = def.height * c.scale;
  const sense = 150 + size * 4 + (c.type === 'titan' ? 200 : 0);
  const rival = c.owner === 'rival';
  const water = def.loco === 'swim';
  const reach = reachOf(c, def, tr);
  if (water) deepNeed = minSwimDepth(c, def);
  // mortals it has lately given up chasing (they outran it) are let be for a while
  let shun = c.data.shun;
  if (shun) { shun = shun.filter((s) => st.time.t < s.until); c.data.shun = shun.length ? shun : null; }
  if (pref.p > 0) {
    const P = st.people, soldierly = c.type === 'spartos';
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (!p.alive || p.shape === 'stone' || p.shape === 'tree' || (rival && p.civId !== 0)) continue;
      if (shun && shun.some((s) => s.id === p.id)) continue;
      const dist = Math.hypot(p.x - c.x, p.z - c.z);
      if (dist > sense || inAegis(p.x, p.z)) continue;
      if (water && dist > reach && depthAt(st.world, p.x, p.z) < 1) continue;
      consider('person', p, dist * pref.p * (soldierly && (p.role === 'soldier' || p.role === 'raider') ? 0.5 : 1));
    }
  }
  if (pref.c > 0) {
    const L = st.creatures;
    for (let i = 0; i < L.length; i++) {
      const o = L[i];
      if (!o.alive || o === c || sideOf(o) !== WARD || (o.data && o.data.frozen)) continue;
      const od = CREATURE_BY_ID[o.type];
      const dist = Math.hypot(o.x - c.x, o.z - c.z) - (od ? bodyRadius(o, od) : 0);
      if (dist > sense) continue;
      if (water && dist > reach && depthAt(st.world, o.x, o.z) < 1) continue;
      consider('creature', o, dist * pref.c);
    }
  }
  const raider = c.type === 'harpy';
  // a monster of the world that has broken its share of the city today looks for nothing more to break (rampage.js)
  if ((pref.b > 0 || raider) && razeLeft(sim, c) > 0) {
    const B = st.buildings, wb = raider ? 0.9 : pref.b;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], bd = BUILDING_BY_ID[b.type];
      if (!bd || b.status === 'ruin' || b.type === 'ruin' || bd.shape === 'ring' || (rival && b.civId !== 0)) continue;
      if (raider && !isLarder(b)) continue;
      const dist = ops.buildingDist(b, c.x, c.z);
      if (dist > sense * (raider ? 2.5 : 1) || inAegis(b.x, b.z)) continue;
      if (water && dist > reach * 0.9) {
        // a swimmer can only reach what stands by deep water
        ops.buildingPoint(b, c.x, c.z, PT);
        if (!findSpot(st.world, PT.x, PT.z, deepOK, reach * 0.8, 16)) continue;
      }
      consider('building', b, dist * wb);
    }
  }
  if (pref.f > 0) {
    const F = st.fauna;
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (!f.alive || !ops.isLivestock(f)) continue;
      const dist = Math.hypot(f.x - c.x, f.z - c.z);
      if (dist > sense * 0.7 || inAegis(f.x, f.z)) continue;
      consider('fauna', f, dist * pref.f);
    }
  }
}
let deepNeed = 6;
const deepOK = (w, x, z) => depthAt(w, x, z) >= deepNeed;

/** Pack animals take up the quarrel of the nearest packmate. */
function packTarget(st, c, side) {
  const L = st.creatures;
  let bd = 70 * 70;
  for (let i = 0; i < L.length; i++) {
    const o = L[i];
    if (o === c || !o.alive || o.type !== c.type || o.owner !== c.owner || !o.target || sideOf(o) !== side) continue;
    const dx = o.x - c.x, dz = o.z - c.z, q = dx * dx + dz * dz;
    if (q > bd) continue;
    const e = RT.get(o);
    if (e && isLive(o.target.kind, e)) { bd = q; BEST.e = e; BEST.kind = o.target.kind; BEST.score = 0; }
  }
}

// ── what to do when there is nothing to fight ──────────────────────────────────────────────────────────────────────
function idle(sim, c, def, tr, side) {
  const st = sim.state, t = st.time.t, d = c.data, rng = sim.rng, civ = st.civ;
  if (c.order) { d.mode = 'go'; d.gx = c.order.x; d.gz = c.order.z; d.gs = 0.9; d.sleep = false; return; }
  if (c.stance === 'follow') {
    const f = st.god.form;
    if (f && !(f.kind === 'creature' && f.creatureId === c.id)) { d.mode = 'escort'; d.sleep = false; return; }
  }
  if (d.mode === 'escort' || d.mode === 'go') d.mode = 'idle';
  if (d.mode === 'patrol' || d.mode === 'wander' || d.mode === 'march' || d.mode === 'duty' || d.mode === 'work' || d.mode === 'detour') return;   // already on its way
  if (d.mode === 'rest' && t < d.rest) {
    if (d.sleep && !isNight(st)) d.rest = 0;   // dawn wakes sleepers
    else return;
  }
  d.sleep = false; d.perch = false;
  const size = def.height * c.scale;
  const fly = def.loco === 'fly', swim = def.loco === 'swim';
  const night = isNight(st) && !tr.sleepless && !swim;
  const hx = c.stance === 'follow' && d.post ? d.post.x : c.homeX, hz = c.stance === 'follow' && d.post ? d.post.z : c.homeZ;

  if (side === BANE) {
    // nothing in sight: go where the mortals are
    if (swim) { prowl(sim, c, def); return; }
    // (whoever woke a Titan may have told it where to march: data.marchX / data.marchZ)
    const mx = Number.isFinite(d.marchX) ? d.marchX : civ.center.x, mz = Number.isFinite(d.marchZ) ? d.marchZ : civ.center.z;
    if ((civ.alive || Number.isFinite(d.marchX)) && Math.hypot(mx - c.x, mz - c.z) > 40) {
      d.mode = 'march'; d.gx = mx; d.gz = mz; d.gs = c.type === 'titan' ? 1 : 0.7;
      return;
    }
    d.marchX = undefined; d.marchZ = undefined;   // arrived: from here on it goes wherever there is something left to break
    wander(sim, c, def, 60, 240, 0.5);
    return;
  }

  if (side === WARD) {
    // duties first
    if (c.type === 'cyclops' && !night) {
      const site = findSite(st, hx, hz, 340);
      if (site) {
        ops.buildingPoint(site, c.x, c.z, PT);
        const reachR = (ops.isRing(site) ? 2 : ops.buildingRadius(site)) + size * 0.5;
        if (Math.hypot(PT.x - c.x, PT.z - c.z) <= reachR + 6) { d.mode = 'work'; d.dutyId = site.id; }
        else { d.mode = 'duty'; d.duty = 'build'; d.dutyId = site.id; d.gx = PT.x; d.gz = PT.z; d.gs = 0.7; d.dutyR = reachR; }
        return;
      }
    }
    if (c.type === 'dryad' && rng.chance(0.6)) {
      // go to whoever is hurt
      let best = null, bd = 160 * 160;
      const P = st.people;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (!p.alive || p.civId !== 0 || p.shape || (p.health >= 70 && !(p.sick > 0))) continue;
        const dx = p.x - c.x, dz = p.z - c.z, q = dx * dx + dz * dz;
        if (q < bd && Math.hypot(p.x - hx, p.z - hz) < 260) { bd = q; best = p; }
      }
      if (best) { d.mode = 'duty'; d.duty = 'tend'; d.gx = best.x; d.gz = best.z; d.gs = 0.8; d.dutyR = 8; return; }
    }
    if (c.type === 'colossus' && civ.alive) {
      // pace the circuit of the walls (or the edge of the city when it has none)
      let ring = civ.radius + 25, rx = civ.center.x, rz = civ.center.z;
      for (let i = 0; i < wallCount; i++) if (WALLS[i].b.civId === 0) { ring = Math.max(ring, WALLS[i].r + 12 + size * 0.5); rx = WALLS[i].x; rz = WALLS[i].z; }
      if (Math.hypot(hx - rx, hz - rz) < ring + 420) {
        const ang = Math.atan2(c.x - rx, c.z - rz) + ((c.id & 1) ? 1 : -1) * clamp(45 / ring, 0.08, 0.6);
        d.mode = 'patrol'; d.gx = rx + Math.sin(ang) * ring; d.gz = rz + Math.cos(ang) * ring; d.gs = 0.6;
        return;
      }
    }
    if (c.type === 'spartos') {
      // dress the line: ranks of eight around the post
      const slot = formationSlot(st, c);
      const face = civ.alive ? Math.atan2(hx - civ.center.x, hz - civ.center.z) : 0;
      const col = (slot % 8) - 3.5, row = Math.floor(slot / 8);
      const sx = hx + Math.cos(face) * col * 2.2 - Math.sin(face) * row * 2.4, sz = hz - Math.sin(face) * col * 2.2 - Math.cos(face) * row * 2.4;
      if (Math.hypot(sx - c.x, sz - c.z) > 1.5) { d.mode = 'patrol'; d.gx = sx; d.gz = sz; d.gs = 0.6; d.face = face; return; }
      d.mode = 'rest'; d.rest = t + 6; d.face = face;
      return;
    }
    const restful = c.type === 'gryphon' || c.type === 'cerberus' ? 0.7 : 0.35;
    if (night || rng.chance(restful)) {
      d.mode = 'rest'; d.rest = t + (night ? rng.range(18, 40) : rng.range(5, 14)); d.sleep = night;
      d.perch = fly && (night || c.type === 'gryphon' || rng.chance(0.5));
      d.gx = hx; d.gz = hz;
      return;
    }
    const a = rng.range(0, TAU), r = tr.patrol * Math.sqrt(rng.next()) * (fly ? 1 : 0.9) + 4;
    d.mode = 'patrol'; d.gx = clamp(hx + Math.sin(a) * r, -EDGE, EDGE); d.gz = clamp(hz + Math.cos(a) * r, -EDGE, EDGE); d.gs = fly ? 0.6 : 0.4;
    if (!fly && !swim && depthAt(st.world, d.gx, d.gz) > wadeDepth(c, def)) { d.gx = hx; d.gz = hz; }
    if (swim) { deepNeed = minSwimDepth(c, def); if (!deepOK(st.world, d.gx, d.gz)) { d.gx = hx; d.gz = hz; } }
    return;
  }

  // roamers
  if (night || rng.chance(0.3)) {
    d.mode = 'rest'; d.rest = t + (night ? rng.range(18, 40) : rng.range(5, 16)); d.sleep = night; d.perch = fly; d.gx = c.x; d.gz = c.z;
    return;
  }
  wander(sim, c, def, fly ? 150 : 60, fly ? 480 : 260, c.type === 'centaur' ? 0.65 : 0.4);
}

function formationSlot(st, c) {
  let n = 0;
  const L = st.creatures;
  for (let i = 0; i < L.length; i++) {
    const o = L[i];
    if (o.alive && o.type === c.type && o.owner === c.owner && o.stance === c.stance && o.id < c.id && Math.hypot(o.homeX - c.homeX, o.homeZ - c.homeZ) < 90) n++;
  }
  return n;
}

/** Pick a wander goal: somewhere this body can go, not too far from home, and not through the middle of the city. */
function wander(sim, c, def, rMin, rMax, speed) {
  const st = sim.state, w = st.world, d = c.data, rng = sim.rng, civ = st.civ;
  const fly = def.loco === 'fly', swim = def.loco === 'swim';
  deepNeed = minSwimDepth(c, def);
  for (let k = 0; k < 5; k++) {
    const a = rng.range(0, TAU), r = rng.range(rMin, rMax);
    let gx = clamp(c.x + Math.sin(a) * r, -EDGE, EDGE), gz = clamp(c.z + Math.cos(a) * r, -EDGE, EDGE);
    // drift back toward home when far afield
    const dh = Math.hypot(gx - c.homeX, gz - c.homeZ);
    if (dh > 700) { gx += (c.homeX - gx) * 0.5; gz += (c.homeZ - gz) * 0.5; }
    // wild things keep clear of the city
    if (civ.alive && sideOf(c) === NEUTRAL) {
      const dc = Math.hypot(gx - civ.center.x, gz - civ.center.z), keep = civ.radius + 70;
      if (dc < keep) { const s = keep / Math.max(dc, 1); gx = civ.center.x + (gx - civ.center.x) * s; gz = civ.center.z + (gz - civ.center.z) * s; }
    }
    if (swim ? !deepOK(w, gx, gz) : (!fly && depthAt(w, gx, gz) > wadeDepth(c, def) * 0.6)) continue;
    d.mode = 'wander'; d.gx = gx; d.gz = gz; d.gs = speed;
    return;
  }
  d.mode = 'rest'; d.rest = st.time.t + 4; d.gx = c.x; d.gz = c.z;
}

/** A ravaging sea-monster with nothing in reach goes looking for hulls and harbours. */
function prowl(sim, c, def) {
  const st = sim.state, d = c.data, t = st.time.t;
  let bx = NaN, bz = NaN, bd = 1e18;
  const B = st.boats || [];
  const reach = reachOf(c, def, traitsOf(c.type));
  deepNeed = minSwimDepth(c, def);
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    if (b.safeUntil > t) continue;
    const q = (b.x - c.x) * (b.x - c.x) + (b.z - c.z) * (b.z - c.z);
    if (q >= bd) continue;
    // a hull moored in the shallows is only prey if there is deep water within an arm's length of it
    const s = findSpot(st.world, b.x, b.z, deepOK, reach * 0.8, 16);
    if (!s) continue;
    bd = q; bx = s.x; bz = s.z;
  }
  if (Number.isFinite(bx) && Math.hypot(bx - c.x, bz - c.z) < 12) { wander(sim, c, def, 30, 80, 0.4); return; }
  if (!Number.isFinite(bx) && st.civ.alive) {
    // the nearest water to the city: where the harbour will be
    deepNeed = minSwimDepth(c, def);
    const s = findSpot(st.world, st.civ.center.x, st.civ.center.z, deepOK, 1400, 32);
    if (s && Math.hypot(s.x - c.x, s.z - c.z) > 60) { bx = s.x; bz = s.z; }
  }
  if (Number.isFinite(bx)) { d.mode = 'march'; d.gx = bx; d.gz = bz; d.gs = 0.8; return; }
  wander(sim, c, def, 80, 300, 0.4);
}

// ── acting ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function go(sim, c, def, dt, gx, gz, speed, arriveR, alt, orbit) {
  // a flier "arrives" when it is overhead: it cannot stop on a point, it wheels above it
  if (def.loco === 'fly') return moveFly(sim, c, def, dt, gx, gz, speed, alt, alt < 0 ? arriveR : Math.max(arriveR, def.speed * 0.9), orbit);
  if (def.loco === 'swim') return moveSwim(sim, c, def, dt, gx, gz, speed, arriveR);
  return walkTo(sim, c, def, dt, gx, gz, speed, arriveR);
}
/** On foot toward (gx, gz), round the ring walls by their openings (civ/walls.js; c.data.wv keeps the way round). */
function walkTo(sim, c, def, dt, gx, gz, speed, arriveR) {
  if (walled(def, traitsOf(c.type))) {
    const way = wallWay(sim.state, c, c.data, gx, gz, def.height * c.scale);
    if (way) {
      if (way.blocked) { haltWalk(sim, c, def, dt); return false; }
      if (way.end) return moveWalk(sim, c, def, dt, way.x, way.z, speed, arriveR);   // the goal, at the wall's face
      moveWalk(sim, c, def, dt, way.x, way.z, speed, 0.5);
      return false;
    }
  }
  return moveWalk(sim, c, def, dt, gx, gz, speed, arriveR);
}
function halt(sim, c, def, dt, perch) {
  const d = c.data;
  if (def.loco === 'fly') {
    // perch at the goal, or wheel above it
    if (perch) moveFly(sim, c, def, dt, d.gx, d.gz, def.speed * 0.5, -1, 4, false);
    else moveFly(sim, c, def, dt, d.gx, d.gz, def.speed * 0.5, cruiseAlt(c, def), 10, true);
  } else if (def.loco === 'swim') { c.speed = approach(c.speed, 0, def.speed * dt); c.y = sim.state.world.seaLevel; }
  else haltWalk(sim, c, def, dt);
}

function act(sim, c, def, tr, dt) {
  const st = sim.state, t = st.time.t, d = c.data, w = st.world;
  const size = def.height * c.scale;
  const px = c.x, pz = c.z, py = c.y;
  let moving = true;
  switch (d.mode) {
    case 'fight': moving = fight(sim, c, def, tr, dt); break;
    case 'flee': {
      const ax = c.x - d.fleeX, az = c.z - d.fleeZ, l = Math.hypot(ax, az) || 1;
      go(sim, c, def, dt, clamp(c.x + (ax / l) * 120, -EDGE, EDGE), clamp(c.z + (az / l) * 120, -EDGE, EDGE), def.speed, 2, cruiseAlt(c, def), false);
      break;
    }
    case 'go': {
      if (!c.order) { d.mode = 'idle'; d.think = 0; moving = false; halt(sim, c, def, dt, false); break; }
      if (go(sim, c, def, dt, c.order.x, c.order.z, def.speed * 0.9, Math.max(3, size * 0.6), cruiseAlt(c, def), true)) {
        // arrived: this is home now
        c.homeX = c.order.x; c.homeZ = c.order.z; c.order = null; if (d.ward) d.ward = 0;
        d.mode = 'rest'; d.rest = t + 3; d.gx = c.homeX; d.gz = c.homeZ; d.perch = false;
      }
      break;
    }
    case 'escort': {
      const f = st.god.form;
      if (!f) { d.mode = 'idle'; d.think = 0; moving = false; halt(sim, c, def, dt, false); break; }
      // a place in the retinue: a ring round the god, each follower at its own bearing
      const a = idUnit(c.id, 5) * TAU, ring = 6 + size * 1.4;
      const gx = f.x + Math.sin(a) * ring, gz = f.z + Math.cos(a) * ring;
      const fs = Math.hypot(fin(f.vx), fin(f.vz));
      const far = Math.hypot(gx - c.x, gz - c.z);
      const sp = clamp(Math.max(fs * 1.1, far * 0.8), def.speed * 0.3, def.speed * 1.2);
      moving = !go(sim, c, def, dt, gx, gz, sp, Math.max(2, size * 0.4), cruiseAlt(c, def) * 0.7, true) || def.loco === 'fly';
      break;
    }
    case 'patrol': case 'wander': case 'march': case 'detour': {
      const alt = cruiseAlt(c, def);
      if (go(sim, c, def, dt, d.gx, d.gz, def.speed * d.gs, Math.max(4, size * 0.7), alt, true)) {
        d.mode = d.mode === 'march' || d.mode === 'detour' ? 'idle' : 'rest';
        d.rest = t + (c.type === 'colossus' ? 0 : 2 + idUnit(c.id + (t | 0), 9) * 6);
        d.think = Math.min(d.think, t + 0.2);
      }
      break;
    }
    case 'duty': {
      const landing = d.duty === 'spring';
      const arrived = go(sim, c, def, dt, d.gx, d.gz, def.speed * d.gs, landing ? 3 : Math.max(3, fin(d.dutyR, 4)), landing ? -1 : cruiseAlt(c, def), false);
      if (arrived && (!landing || !d.air)) {
        if (d.duty === 'spring') {
          if (strikeSpring(sim, c.x, c.z, 'creature')) {
            d.animT = t + 2.2; c.anim = 'cast';
            logSpring(sim, c);
            witness(sim, c, 'spring', true, 1, true);
          }
          d.springT = t + sim.rng.range(1.5, 3) * 120;
          d.mode = 'rest'; d.rest = t + 4; d.perch = true; d.gx = c.x; d.gz = c.z;
        } else if (d.duty === 'build') { d.mode = 'work'; }
        else { d.mode = 'rest'; d.rest = t + 6; d.gx = c.x; d.gz = c.z; }
        d.duty = '';
      }
      break;
    }
    case 'work': moving = false; halt(sim, c, def, dt, false); break;
    case 'rest': {
      moving = false;
      halt(sim, c, def, dt, !!d.perch);
      if (d.face !== undefined && def.loco === 'walk') c.heading = turnToward(c.heading, d.face, turnRate(c, def) * dt);
      break;
    }
    default: moving = false; halt(sim, c, def, dt, false);
  }

  // No stride through a standing ring wall, whatever the chase or the steering proposed (civ/walls.js)
  if ((c.x !== px || c.z !== pz) && walled(def, tr) && wallBlocks(st, px, pz, c.x, c.z, size)) { c.x = px; c.z = pz; c.y = py; c.speed = 0; }

  // A ground or sea creature that wants to move but cannot is stuck behind water or a cliff: try another way round.
  if (moving && def.loco !== 'fly' && d.mode !== 'fight') {
    if (c.speed < 0.2) {
      d.stuck = fin(d.stuck) + dt;
      if (d.stuck > 2.5) { d.stuck = 0; detour(sim, c, def); }
    } else d.stuck = 0;
  }

  // giants shake the ground as they walk
  if (size >= 20 && def.loco === 'walk') {
    d.stride = fin(d.stride) + Math.hypot(c.x - px, c.z - pz);
    if (d.stride >= size * 0.45) { d.stride = 0; footfall(sim, c, def); if (!c.alive) return; }
  }

  // what the body is seen doing
  if (!(t < d.animT)) {
    if (def.loco === 'fly') c.anim = d.air ? 'fly' : d.sleep ? 'sleep' : 'idle';
    else if (def.loco === 'swim') c.anim = c.speed > 0.4 ? 'swim' : 'idle';
    else if (d.swim && w.seaLevel - heightAt(w, c.x, c.z) > wadeDepth(c, def)) c.anim = 'swim';
    else if (c.speed < 0.15) c.anim = d.sleep && d.mode === 'rest' ? 'sleep' : 'idle';
    else c.anim = c.speed > def.speed * 0.62 ? 'run' : 'walk';
  }
}

function detour(sim, c, def) {
  const st = sim.state, d = c.data, rng = sim.rng;
  deepNeed = minSwimDepth(c, def);
  for (let k = 0; k < 6; k++) {
    const a = rng.range(0, TAU), r = rng.range(40, 110);
    const gx = clamp(c.x + Math.sin(a) * r, -EDGE, EDGE), gz = clamp(c.z + Math.cos(a) * r, -EDGE, EDGE);
    if (def.loco === 'swim' ? !deepOK(st.world, gx, gz) : depthAt(st.world, gx, gz) > wadeDepth(c, def) * 0.6) continue;
    d.mode = 'detour'; d.gx = gx; d.gz = gz; d.gs = 0.7; d.think = st.time.t + 5;
    return;
  }
  d.mode = 'rest'; d.rest = st.time.t + 3; d.gx = c.x; d.gz = c.z;
}

/** Close with the target and strike. Returns true while it is still trying to get somewhere. */
function fight(sim, c, def, tr, dt) {
  const st = sim.state, t = st.time.t, d = c.data, w = st.world;
  const tg = c.target;
  let e = RT.get(c);
  if (tg && (!e || e.id !== tg.id)) { e = lookup(st, tg.kind, tg.id); if (e) RT.set(c, e); }   // after a load the cache is empty
  if (!tg || !e || e.id !== tg.id || !isLive(tg.kind, e)) {
    // the quarry is gone: stop, and think again at once
    const killed = e && tg && e.id === tg.id && !isLive(tg.kind, e);
    if (killed && c.owner === 'god' && sideOf(c) === WARD) witness(sim, c, 'defend', true, 1);
    if (d.cmd && tg && d.cmd.id === tg.id) d.cmd = null;
    clearTarget(c); d.think = 0;
    halt(sim, c, def, dt, false);
    return false;
  }
  const size = def.height * c.scale;
  let tx = e.x, tz = e.z, tRad = 0.4, ty = 0;
  if (tg.kind === 'building') {
    ops.buildingPoint(e, c.x, c.z, PT); tx = PT.x; tz = PT.z;
    // a ring wall is struck from outside its masonry (civ/walls.js: nobody walks into it)
    tRad = ops.isRing(e) ? Math.max(1.5, faceOffset(e.type, ringSide(e, c.x, c.z))) : (tx !== e.x || tz !== e.z) ? 1.5 : ops.buildingRadius(e);
  } else if (tg.kind === 'creature') {
    const od = CREATURE_BY_ID[e.type];
    if (od) { tRad = bodyRadius(e, od); ty = Math.max(0, e.y - Math.max(heightAt(w, e.x, e.z), w.seaLevel)); }
  }
  const dx = tx - c.x, dz = tz - c.z;
  const dist = Math.max(0, Math.hypot(dx, dz) - tRad);
  const reach = reachOf(c, def, tr);
  let ready = !(t < d.atk);
  let trying = true;

  if (def.loco === 'fly') {
    // swoop, strike, climb away, come round again
    const cruise = cruiseAlt(c, def);
    if (t < d.passT) {
      moveFly(sim, c, def, dt, c.x + Math.sin(c.heading) * 80, c.z + Math.cos(c.heading) * 80, def.speed, cruise, 1, false);
    } else {
      const alt = tr.ranged ? Math.max(ty, cruise * 0.55) : clamp(ty + 1 + size * 0.3, 1.2, cruise + ty);
      moveFly(sim, c, def, dt, tx, tz, def.speed, alt, 1, false);
      // overshot without a clean line: fly on a little before turning back, or it would circle the prey for ever
      const turnR = c.speed / turnRate(c, def);
      if (dist > reach && dist < turnR * 2.2 && Math.abs(angDiff(c.heading, Math.atan2(dx, dz))) > 1.2) d.passT = t + 0.8 + (turnR * 1.6) / def.speed;
    }
    const here = Math.max(heightAt(w, c.x, c.z), w.seaLevel);
    const dy = (c.y - here) - ty;
    const d3 = Math.max(0, Math.hypot(dx, dz, tr.ranged ? dy * 0.5 : dy) - tRad);
    if (ready && d3 <= reach) {
      if (tg.kind === 'building' && ops.isRing(e)) setWallHit(st, e.id, tx, tz);
      performAttack(sim, c, def, tg.kind, e, tx, tz, dist, false);
      setWallHit(st, 0);
      d.passT = t + 1.4 + reach / Math.max(4, def.speed);
    }
    return true;
  }

  const want = Math.atan2(dx, dz);
  if (dist > reach * 0.9) {
    const arrive = tRad + reach * 0.8;
    if (def.loco === 'swim') moveSwim(sim, c, def, dt, tx, tz, def.speed, arrive);
    else if (tg.kind === 'building' && ops.isRing(e)) moveWalk(sim, c, def, dt, tx, tz, def.speed, arrive);   // up to the wall's face
    else walkTo(sim, c, def, dt, tx, tz, def.speed, arrive);
    // a quarry that keeps running faster than it can follow is given up for nearer prey
    if (tg.kind === 'person' && !d.cmd && !c.possessed) {
      const ch = d.chase;
      if (!ch || ch.id !== e.id) d.chase = { id: e.id, best: dist, t0: t };
      else if (dist < ch.best - 2) { ch.best = dist; ch.t0 = t; }
      else if (t - ch.t0 > 6) {
        d.shun = (Array.isArray(d.shun) ? d.shun.slice(-5) : []).concat([{ id: e.id, until: t + 25 }]); d.chase = null;
        clearTarget(c); d.think = 0; return true;
      }
    }
    // could not close the distance (shore, cliff, wall of water): after a while, look for other prey
    if (c.speed < 0.2 && dist > reach) {
      d.stuck = fin(d.stuck) + dt;
      if (d.stuck > 4) { d.stuck = 0; d.cmd = null; clearTarget(c); detour(sim, c, def); return true; }
    } else d.stuck = 0;
  } else {
    trying = false;
    if (d.chase) { d.chase.best = dist; d.chase.t0 = t; }
    if (def.loco === 'swim') { c.speed = approach(c.speed, 0, def.speed * 2 * dt); c.y = w.seaLevel; }
    else haltWalk(sim, c, def, dt);
    c.heading = turnToward(c.heading, want, turnRate(c, def) * 1.5 * dt);
  }
  if (ready && dist <= reach && (def.loco === 'swim' || Math.abs(angDiff(c.heading, want)) < 0.9)) {
    // a blow on a ring wall breaks the section it lands on (civ/buildings.js hurtBuilding reads where)
    if (tg.kind === 'building' && ops.isRing(e)) setWallHit(st, e.id, tx, tz);
    performAttack(sim, c, def, tg.kind, e, tx, tz, dist, false);
    setWallHit(st, 0);
  }
  return trying;
}

/** Drop any runtime target cache for a creature (used when the god takes or leaves a body). */
export function forgetTarget(c) { RT.delete(c); c.target = null; if (c.data && c.data.mode === 'fight') c.data.mode = 'idle'; }
