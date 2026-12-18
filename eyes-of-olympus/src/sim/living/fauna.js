// LIVING WORLD — FAUNA: wild herds (deer, boar, horses) that graze, travel and flee together; predators (wolf packs,
// lion prides) that hunt them, and sometimes livestock or a lone mortal; gulls wheeling over the coast; and the sheep,
// goats and cattle kept in the mortals' pastures. Populations breed toward a carrying capacity, can be wiped out, and
// drift back from the wilds at the edge of the map.
//
// Model: every animal belongs to a HERD (state.living.herds). The herd has a brain (mode, anchor, destination) that
// thinks every few seconds; each animal only follows `anchor + its own offset`, so the per-step cost is a few flops.
// A herd the god has just given (Gift of Herds) carries `calmUntil`: until then it grazes where it was given instead of
// shying from the mortals about it.
//
// sim.api:   spawnFauna(type, x, z, n?, {herd?, penId?}) → Fauna[]     killFauna(f, cause)     faunaInRadius(x, z, r, filter?) → Fauna[]
// sim.debug: showcaseFauna(x, z)
// Events emitted: 'fauna:died' {f, cause}
import { FAUNA, FAUNA_BY_ID } from '../data/creatures.js';
import { FORM_BY_ID } from '../data/forms.js';
import { newId } from '../state.js';
import { heightAt, fertilityAt } from '../world.js';
import { living, ctx, peopleGrid, DAY, TAU, clamp, num, d2, gentle, randomLand, mainCoast, snapToLand, turnToward, inWorld, mayLog } from './util.js';
import { log, damagePerson, urge, peopleNear } from './compat.js';
import { census } from './census.js';
import { wallBlocks } from '../civ/walls.js';
import { withArticle } from '../story/grammar.js';

/** Per-type ecology. cap = island carrying capacity · herd = [min,max] founding size · roam = grazing range (m) · shy = flight distance from mortals. */
const ECO = {
  deer: { cap: 46, herd: [4, 8], roam: 170, shy: 34, breed: 0.26 },
  boar: { cap: 22, herd: [2, 5], roam: 120, shy: 18, breed: 0.24 },
  horse: { cap: 20, herd: [4, 7], roam: 260, shy: 42, breed: 0.2 },
  wolf: { cap: 12, herd: [3, 5], roam: 420, shy: 0, breed: 0.13 },
  lion: { cap: 5, herd: [1, 3], roam: 380, shy: 0, breed: 0.09 },
  gull: { cap: 26, herd: [4, 7], roam: 320, shy: 0, breed: 0.3 },
  sheep: { cap: 8, herd: [3, 5], roam: 60, shy: 0, breed: 0.3 },
  goat: { cap: 7, herd: [3, 4], roam: 60, shy: 0, breed: 0.3 },
  cattle: { cap: 5, herd: [2, 3], roam: 60, shy: 0, breed: 0.2 },
};
const MAX_FAUNA = 420;          // hard ceiling (performance guard; gifts of herds beyond it are trimmed)
const CORPSE_SECONDS = 50;      // a carcass stays this long
const SCARY = { fire: 1, lava: 1, tornado: 1, meteor: 1, firestorm: 1, wave: 1, quake: 1, volcano: 1, terror: 1, hunt: 1, judgement: 1, chasm: 1, worldend: 1, sunray: 1, miasma: 1 };
const PREY_OF = { wolf: ['deer', 'boar', 'sheep', 'goat'], lion: ['deer', 'horse', 'boar', 'cattle', 'sheep', 'goat'] };

function herdMap(sim) {
  const c = ctx(sim), L = living(sim.state);
  if (c.herdState !== sim.state || c.herdV !== L.fauna.hv || !c.herdMap) {
    const m = c.herdMap || (c.herdMap = new Map());
    m.clear();
    for (const h of L.herds) m.set(h.id, h);
    c.herdState = sim.state; c.herdV = L.fauna.hv;
  }
  return c.herdMap;
}
function newHerd(sim, type, x, z, penId = null) {
  const L = living(sim.state), def = FAUNA_BY_ID[type];
  const h = { id: L.nextHerd++, type, x, z, tx: x, tz: z, cx: x, cz: z, n: 0, mode: penId != null ? 'pen' : def.flying ? 'wheel' : def.predator ? 'prowl' : 'graze',
    until: sim.state.time.t + sim.rng.range(20, 90), nextT: sim.state.time.t + sim.rng.range(0.5, 4), hunger: def.predator ? sim.rng.range(0.2, 0.9) : 0, prey: null, penId, raidUntil: 0 };
  L.herds.push(h);
  L.fauna.hv = (L.fauna.hv || 0) + 1;
  return h;
}
function spreadOf(h) { return h.mode === 'pen' ? 6.5 : h.mode === 'feed' ? 2.5 : 5 + Math.sqrt(Math.max(1, h.n)) * 3.2; }
function rollOffset(sim, f, h) {
  const [ox, oz] = sim.rng.disc(spreadOf(h));
  f.ox = ox; f.oz = oz; f.nt = sim.state.time.t + sim.rng.range(5, 22);
}

// ── public operations ───────────────────────────────────────────────────────────────────────────
function spawnFauna(sim, type, x, z, n = 1, opts = {}) {
  const def = FAUNA_BY_ID[type], st = sim.state;
  if (!def || !st || !(x === x) || !(z === z)) return [];
  const map = herdMap(sim);
  let h = opts.herd != null ? map.get(opts.herd) : null;
  if (!h || h.type !== type) h = newHerd(sim, type, x, z, opts.penId != null ? opts.penId : null);
  const out = [], w = st.world;
  if (opts.makeRoom && st.fauna.length + Math.floor(num(n, 1)) > MAX_FAUNA) makeRoom(st, st.fauna.length + Math.floor(num(n, 1)) - MAX_FAUNA, x, z, h.id);
  n = Math.max(0, Math.min(Math.floor(num(n, 1)), MAX_FAUNA - st.fauna.length));
  for (let i = 0; i < n; i++) {
    let px = x, pz = z;
    for (let k = 0; k < 6; k++) {
      const [dx, dz] = sim.rng.disc(2 + Math.sqrt(n) * 2.5);
      if (def.flying || heightAt(w, x + dx, z + dz) > w.seaLevel + 0.2) { px = x + dx; pz = z + dz; break; }
    }
    const gy = heightAt(w, px, pz);
    const f = { id: newId(st), type, x: px, z: pz, y: def.flying ? Math.max(gy, w.seaLevel) + sim.rng.range(14, 30) : gy, heading: sim.rng.range(0, TAU), speed: 0,
      anim: def.flying ? 'fly' : 'idle', hp: def.hp, herd: h.id, alive: true, deadT: 0, penId: h.penId, ox: 0, oz: 0, nt: 0, bt: 0 };
    if (def.flying) { f.ox = sim.rng.range(18, 60); f.oz = sim.rng.range(0, TAU); f.nt = sim.rng.range(0, 100); }
    else rollOffset(sim, f, h);
    if (num(opts.hpMult) > 1) f.hp = def.hp * opts.hpMult;
    st.fauna.push(f); out.push(f); h.n++;
  }
  // a pack sent by the god: it comes down hungry and raids the place it was sent to, people and folds alike
  if (out.length && def.predator && num(opts.raid) > 0) {
    const t = st.time.t;
    h.mode = 'raid'; h.raidUntil = t + opts.raid; h.hunger = 2.5; h.fierce = true; h.nextT = t + 0.5;
    h.rx = x; h.rz = z; h.tx = x; h.tz = z; h.prey = null;
  }
  return out;
}

/** The world is full of beasts and the god sends more: carcasses go first, then the wild animals farthest away wander off. */
function makeRoom(st, need, x, z, keepHerd) {
  const F = st.fauna;
  for (let i = F.length - 1; i >= 0 && need > 0; i--) if (!F[i].alive) { F.splice(i, 1); need--; }
  if (need <= 0) return;
  const far = F.filter((f) => f.alive && f.penId == null && f.herd !== keepHerd).sort((a, b) => d2(b.x, b.z, x, z) - d2(a.x, a.z, x, z));
  const gone = new Set(far.slice(0, need));
  for (let i = F.length - 1; i >= 0; i--) if (gone.has(F[i])) F.splice(i, 1);
}

function killFauna(sim, f, cause) {
  if (!f || !f.alive) return;
  f.alive = false; f.hp = 0; f.anim = 'dead'; f.speed = 0; f.deadT = sim.state.time.t; f.cause = cause || 'unknown';
  const def = FAUNA_BY_ID[f.type];
  if (def && def.flying) f.y = Math.max(heightAt(sim.state.world, f.x, f.z), sim.state.world.seaLevel);
  sim.events.emit('fauna:died', { f, cause: f.cause });
}

function faunaInRadius(sim, x, z, r, filter) {
  const out = [], F = sim.state.fauna, r2 = r * r;
  for (let i = 0; i < F.length; i++) { const f = F[i]; if (!f.alive) continue; const dx = f.x - x, dz = f.z - z; if (dx * dx + dz * dz <= r2 && (!filter || filter(f))) out.push(f); }
  return out;
}

/** Bring wolves (or lions) down on the settlement: used by the threats director. Returns the animals. */
export function beastRaid(sim, type, x, z, n, seconds) {
  const out = spawnFauna(sim, type, x, z, n);
  if (!out.length) return out;
  const h = herdMap(sim).get(out[0].herd), c = sim.state.civ.center;
  if (h) { h.mode = 'raid'; h.raidUntil = sim.state.time.t + seconds; h.tx = c.x; h.tz = c.z; h.hunger = 2; h.nextT = sim.state.time.t + 1; }
  return out;
}

// ── founding population ─────────────────────────────────────────────────────────────────────────
function wildSpot(sim, minCivDist, needFertile) {
  const st = sim.state, w = st.world, c = st.civ.center, rng = sim.rng;
  for (let i = 0; i < 70; i++) {
    const x = rng.range(-1150, 1150), z = rng.range(-1150, 1150);
    if (!gentle(w, x, z, 0.5, 170)) continue;
    if (d2(x, z, c.x, c.z) < minCivDist * minCivDist) continue;
    if (needFertile && fertilityAt(w, x, z) < 0.16 && i < 50) continue;
    return { x, z };
  }
  return null;
}
function coastSpot(sim, nearAngle, spread) {
  const w = sim.state.world;
  for (let i = 0; i < 10; i++) {
    const a = nearAngle === undefined ? sim.rng.range(0, TAU) : nearAngle + sim.rng.range(-spread, spread);
    const p = mainCoast(w, a);
    if (p && p.r > 200) return p;
  }
  return null;
}
function seed(sim) {
  const rng = sim.rng;
  const plan = [['deer', 5, 190], ['boar', 3, 190], ['horse', 2, 320], ['wolf', 2, 600], ['lion', 1, 760]];
  for (const [type, herds, far] of plan) {
    const eco = ECO[type];
    for (let i = 0; i < herds; i++) {
      const s = wildSpot(sim, far, !FAUNA_BY_ID[type].predator);
      if (s) spawnFauna(sim, type, s.x, s.z, rng.int(eco.herd[0], eco.herd[1]));
    }
  }
  for (let i = 0; i < 4; i++) { const s = coastSpot(sim); if (s) spawnFauna(sim, 'gull', s.x, s.z, rng.int(4, 6)); }
}

// ── herd brains ─────────────────────────────────────────────────────────────────────────────────
/** Point the herd's destination away from (fx,fz), on land if at all possible. */
function fleeFrom(sim, h, fx, fz, dist) {
  const w = sim.state.world;
  let ax = h.cx - fx, az = h.cz - fz;
  const l = Math.hypot(ax, az);
  if (l < 0.01) { const a = sim.rng.range(0, TAU); ax = Math.cos(a); az = Math.sin(a); } else { ax /= l; az /= l; }
  const base = Math.atan2(az, ax);
  for (let k = 0; k < 7; k++) {
    const a = base + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5);
    for (let d = dist; d >= dist * 0.4; d -= dist * 0.3) {
      const x = h.cx + Math.cos(a) * d, z = h.cz + Math.sin(a) * d;
      if (gentle(w, x, z, 0.9, 260)) { h.tx = x; h.tz = z; h.mode = 'flee'; h.until = sim.state.time.t + sim.rng.range(10, 18); h.prey = null; return; }
    }
  }
  h.mode = 'flee'; h.until = sim.state.time.t + 6; h.tx = h.cx; h.tz = h.cz;
}
function dangerNear(sim, h, reach) {
  const st = sim.state, H = st.hazards;
  for (let i = 0; i < H.length; i++) {
    const z = H[i];
    if (!SCARY[z.kind]) continue;
    const r = num(z.r, 30) + reach;
    if (d2(h.cx, h.cz, z.x, z.z) < r * r) return z;
  }
  const C = st.creatures;
  for (let i = 0; i < C.length; i++) { const c = C[i]; if (c.alive && c.stance === 'ravage' && d2(h.cx, h.cz, c.x, c.z) < 80 * 80) return c; }
  const g = st.god.form;
  if (g) {
    const fd = FORM_BY_ID[g.type];
    const scary = g.kind === 'creature' || (fd && fd.reaction === 'fear');
    if (scary && d2(h.cx, h.cz, g.x, g.z) < 55 * 55) return g;
  }
  return null;
}
function hunterNear(L, h) {
  for (const o of L.herds) {
    if (o === h || !o.n) continue;
    if ((o.mode === 'hunt' || o.mode === 'raid') && d2(o.cx, o.cz, h.cx, h.cz) < 75 * 75) return o;
  }
  return null;
}
function newPasture(sim, h, eco, wild) {
  const st = sim.state, c = st.civ.center, keep = wild ? num(st.civ.radius, 40) + 70 : 0;
  for (let i = 0; i < 6; i++) {
    const p = randomLand(sim, h.x, h.z, 30, eco.roam, 4, 0.5);
    if (!p) continue;
    if (wild && d2(p.x, p.z, c.x, c.z) < keep * keep) continue;
    if (i < 4 && !FAUNA_BY_ID[h.type].predator && fertilityAt(st.world, p.x, p.z) < 0.14) continue;
    h.tx = p.x; h.tz = p.z; return true;
  }
  return false;
}
function pickPrey(sim, h, L) {
  const st = sim.state, rng = sim.rng, kinds = PREY_OF[h.type] || [];
  const raid = h.mode === 'raid', starving = h.hunger > 2.2;
  let best = null, bd = 650 * 650;
  for (const o of L.herds) {
    if (!o.n || kinds.indexOf(o.type) < 0) continue;
    const pen = o.penId != null;
    if (pen && !(raid || starving || rng.chance(0.12))) continue;
    const d = d2(o.cx, o.cz, h.cx, h.cz) * (pen && raid ? 0.4 : 1);
    if (d < bd) { bd = d; best = o; }
  }
  // a lone mortal: only for a raiding or starving pack, mostly after dark
  const night = st.time.dayPhase < 0.22 || st.time.dayPhase > 0.8;
  if (h.fierce && raid && rng.chance(0.85)) {
    // the god's pack fears no crowd: anyone in reach, the unarmed first
    const g = peopleGrid(sim);
    const p = g.nearest(h.cx, h.cz, 220, (q) => q.civId === 0 && !q.shape && q.role !== 'soldier') || g.nearest(h.cx, h.cz, 220, (q) => q.civId === 0 && !q.shape);
    if (p) return { kind: 'person', id: p.id };
  } else if ((raid || starving) && (night || raid) && rng.chance(raid ? 0.45 : 0.25)) {
    const g = peopleGrid(sim);
    const p = g.nearest(h.cx, h.cz, 220, (q) => q.civId === 0 && !q.shape && q.role !== 'soldier');
    if (p) {
      const tmp = peopleNear(sim, p.x, p.z, 14);
      if (tmp.length <= 3) return { kind: 'person', id: p.id };
    }
  }
  if (!best) return null;
  // the victim: the animal of that herd nearest to the pack
  let victim = null, vd = 1e12;
  const F = st.fauna;
  for (let i = 0; i < F.length; i++) { const f = F[i]; if (f.alive && f.herd === best.id) { const d = d2(f.x, f.z, h.cx, h.cz); if (d < vd) { vd = d; victim = f; } } }
  return victim ? { kind: 'fauna', id: victim.id, herd: best.id } : null;
}
function resolvePrey(sim, h) {
  const pr = h.prey;
  if (!pr) return null;
  const list = pr.kind === 'person' ? sim.state.people : sim.state.fauna;
  for (let i = 0; i < list.length; i++) if (list[i].id === pr.id) return list[i].alive ? list[i] : null;
  return null;
}

function think(sim, h, L, elapsed) {
  const st = sim.state, t = st.time.t, rng = sim.rng, def = FAUNA_BY_ID[h.type], eco = ECO[h.type];
  if (!h.n) return;
  // keep the anchor on dry ground
  if (!def.flying && heightAt(st.world, h.x, h.z) <= st.world.seaLevel + 0.2) {
    const s = snapToLand(st.world, h.cx, h.cz, 160) || snapToLand(st.world, h.x, h.z, 240);
    if (s) { h.x = s.x; h.z = s.z; h.tx = s.x; h.tz = s.z; }
  }
  if (def.flying) {
    if (t > h.until) {
      const s = coastSpot(sim, Math.atan2(h.z, h.x), 0.35);
      if (s) { h.tx = s.x; h.tz = s.z; }
      h.until = t + rng.range(50, 170);
    }
    h.nextT = t + 6;
    return;
  }
  if (h.mode === 'pen') {
    const pen = L.pens[h.penId];
    if (pen && pen.x !== undefined) { h.x = h.tx = pen.x; h.z = h.tz = pen.z; }
    h.nextT = t + 8;
    return;
  }
  const danger = dangerNear(sim, h, def.predator ? 30 : 60);
  if (danger) { fleeFrom(sim, h, danger.x, danger.z, 220); h.nextT = t + 3; return; }

  if (def.predator) {
    h.hunger += elapsed / (DAY * 1.5);
    const raid = h.mode === 'raid';
    if (raid && t > h.raidUntil) { h.mode = 'prowl'; h.prey = null; h.fierce = false; fleeFrom(sim, h, st.civ.center.x, st.civ.center.z, 420); h.mode = 'travel'; h.until = t + 90; h.nextT = t + 5; return; }
    if (h.mode === 'feed') { if (t > h.until) { h.mode = 'prowl'; h.until = t + rng.range(40, 120); } h.nextT = t + 4; return; }
    if (h.mode === 'flee') { if (t > h.until) h.mode = 'prowl'; h.nextT = t + 3; return; }
    if (h.mode === 'hunt' || raid) {
      let victim = resolvePrey(sim, h);
      if (h.mode === 'hunt' && t > h.until) { h.mode = 'prowl'; h.prey = null; h.until = t + rng.range(30, 80); h.nextT = t + 3; return; }
      if (!victim) { h.prey = pickPrey(sim, h, L); victim = resolvePrey(sim, h); if (h.prey && h.mode === 'hunt') h.until = Math.max(h.until, t + 30); }
      if (victim) { h.tx = victim.x; h.tz = victim.z; }
      else if (!raid) { h.mode = 'prowl'; h.until = t + rng.range(30, 80); }
      else if (h.fierce && h.rx !== undefined) { const a = rng.range(0, TAU), r = rng.range(10, 60); h.tx = h.rx + Math.cos(a) * r; h.tz = h.rz + Math.sin(a) * r; }
      else { const c = st.civ.center, a = rng.range(0, TAU), r = num(st.civ.radius, 60) * rng.range(0.6, 1.1); h.tx = c.x + Math.cos(a) * r; h.tz = c.z + Math.sin(a) * r; }
      // soldiers nearby in force: break off (the god's own pack only before a wall of spears three deep)
      if (h.prey && h.prey.kind !== 'fauna' || raid) {
        const guards = peopleNear(sim, h.cx, h.cz, 26, (q) => q.civId === 0 && q.role === 'soldier').length;
        if (guards >= Math.max(2, h.n) * (h.fierce ? 3 : 1)) { fleeFrom(sim, h, h.tx, h.tz, 260); h.hunger = Math.min(h.hunger, 1.2); }
      }
      h.nextT = t + 1;
      return;
    }
    if (h.hunger > 1) {
      h.prey = pickPrey(sim, h, L);
      if (h.prey) { h.mode = 'hunt'; h.until = t + rng.range(45, 75); h.nextT = t + 0.5; return; }
    }
    if (h.hunger > 4 && rng.chance(0.3)) {           // starvation thins the pack
      const F = st.fauna;
      for (let i = 0; i < F.length; i++) if (F[i].alive && F[i].herd === h.id) { killFauna(sim, F[i], 'starved'); break; }
    }
  } else {
    if (h.mode === 'flee') { if (t > h.until) { h.mode = 'graze'; h.until = t + rng.range(30, 90); } h.nextT = t + 2; return; }
    const hunters = hunterNear(L, h);
    if (hunters) { fleeFrom(sim, h, hunters.cx, hunters.cz, 240); h.nextT = t + 2.5; return; }
    if (eco.shy > 0 && !(t < num(h.calmUntil))) {        // a herd the god has just given grazes where it was given
      const p = peopleGrid(sim).nearest(h.cx, h.cz, eco.shy);
      if (p) { fleeFrom(sim, h, p.x, p.z, 110); h.nextT = t + 3; return; }
    }
  }
  // graze / prowl: amble to a new patch now and then; rest at night
  if (h.mode === 'travel') { if (d2(h.x, h.z, h.tx, h.tz) < 36 || t > h.until + 120) { h.mode = def.predator ? 'prowl' : 'graze'; h.until = t + rng.range(40, 130); } }
  else if (t > h.until) {
    const night = st.time.dayPhase < 0.2 || st.time.dayPhase > 0.85;
    if (night && !def.predator) h.until = t + rng.range(20, 50);
    else if (newPasture(sim, h, eco, true)) { h.mode = 'travel'; h.until = t + 60; }
    else h.until = t + 30;
  }
  h.nextT = t + rng.range(2.5, 4.5);
}

// ── slow ecology ────────────────────────────────────────────────────────────────────────────────
function countByType(st) {
  const n = {};
  for (const f of st.fauna) if (f.alive) n[f.type] = (n[f.type] || 0) + 1;
  return n;
}
function breed(sim, L) {
  const st = sim.state, rng = sim.rng, counts = countByType(st);
  for (const h of L.herds.slice()) {
    const eco = ECO[h.type];
    if (!eco || h.n < 2) continue;
    const pen = h.penId != null;
    const N = pen ? h.n : counts[h.type] || 0, K = eco.cap;
    if (N >= K) continue;
    if (FAUNA_BY_ID[h.type].predator && h.hunger > 1.6) continue;
    const p = clamp(eco.breed * (1 - N / K) * h.n * 0.5, 0, 0.85);
    if (rng.chance(p)) { spawnFauna(sim, h.type, h.cx, h.cz, 1, { herd: h.id }); counts[h.type] = (counts[h.type] || 0) + 1; }
    // an over-large wild herd splits and the daughter herd wanders off
    if (!pen && h.n > eco.herd[1] * 1.6) {
      const d = newHerd(sim, h.type, h.cx, h.cz);
      let move = Math.floor(h.n / 2);
      for (const f of st.fauna) if (move > 0 && f.alive && f.herd === h.id) { f.herd = d.id; move--; }
      newPasture(sim, d, eco, true); d.mode = 'travel'; d.until = st.time.t + 80;
    }
  }
}
function returnFromWilds(sim, L) {
  const st = sim.state, rng = sim.rng, counts = countByType(st), c = st.civ.center;
  for (const def of FAUNA) {
    if (!def.wild) continue;
    const eco = ECO[def.id], N = counts[def.id] || 0;
    if (N >= eco.cap * 0.3) continue;
    if (!rng.chance(N === 0 ? 0.3 : 0.18)) continue;
    let spot = null;
    for (let i = 0; i < 8 && !spot; i++) {
      const s = coastSpot(sim);
      if (!s) continue;
      if (def.flying) { spot = s; break; }
      const inl = rng.range(50, 140), k = Math.max(0, s.r - inl) / Math.max(1, s.r);
      const x = s.x * k, z = s.z * k;
      if (gentle(st.world, x, z, 0.6, 200) && d2(x, z, c.x, c.z) > 420 * 420) spot = { x, z };
    }
    if (!spot) continue;
    spawnFauna(sim, def.id, spot.x, spot.z, def.predator ? rng.int(2, 3) : rng.int(2, 4));
    if (N === 0 && mayLog(sim, 'faunaBack:' + def.id, DAY * 16)) log(sim, RETURNS[def.id] || `${def.name}s are seen again at the edge of the wilds.`, 'info', spot.x, spot.z);
  }
}
const RETURNS = {
  deer: 'Hunters report fresh slots in the mud: deer have come back to the far woods.',
  boar: 'Rooted-up earth by the marsh. The boar have returned.',
  horse: 'A string of wild horses was seen running the shore at dawn.',
  wolf: 'A long howl carries down from the hills. The wolves are back.',
  lion: 'Shepherds found a kill dragged into the rocks. A lion walks the high country again.',
  gull: 'Gulls are crying over the headland again.',
};
/** Stock new pastures, re-pen strays, release the animals of a ruined fold. */
function tendPens(sim, L) {
  const st = sim.state, rng = sim.rng, t = st.time.t, k = census(sim), map = herdMap(sim);
  const live = {};
  for (const b of k.pastures) {
    live[b.id] = 1;
    let pen = L.pens[b.id];
    if (!pen) pen = L.pens[b.id] = { x: b.x, z: b.z, herd: 0, emptyT: 0, kind: null };
    pen.x = b.x; pen.z = b.z;
    let h = map.get(pen.herd);
    if (!h || h.penId !== b.id) { h = null; for (const o of L.herds) if (o.penId === b.id && o.n) { h = o; pen.herd = o.id; break; } }
    if (h && h.n >= 3) { pen.emptyT = 0; continue; }
    // strays close by are rounded up first
    let stray = null, sd = 170 * 170;
    for (const o of L.herds) {
      if (o.penId != null || !o.n || FAUNA_BY_ID[o.type].wild) continue;
      if (h && o.type !== h.type) continue;
      const d = d2(o.cx, o.cz, b.x, b.z);
      if (d < sd) { sd = d; stray = o; }
    }
    if (stray) {
      if (h) { for (const f of st.fauna) if (f.alive && f.herd === stray.id) { f.herd = h.id; f.penId = b.id; } }
      else { stray.penId = b.id; stray.mode = 'pen'; stray.x = stray.tx = b.x; stray.z = stray.tz = b.z; pen.herd = stray.id; for (const f of st.fauna) if (f.herd === stray.id) f.penId = b.id; }
      pen.emptyT = 0;
      continue;
    }
    if (h && h.n > 0) continue;
    // an empty fold is stocked once it has stood empty a little while (at once when brand new)
    if (!pen.emptyT) { pen.emptyT = pen.kind ? t + DAY * 3 : t + 4; continue; }
    if (t < pen.emptyT || !st.civ.alive) continue;
    const fert = fertilityAt(st.world, b.x, b.z);
    const kind = pen.kind || (fert > 0.55 && rng.chance(0.6) ? 'cattle' : rng.chance(0.55) ? 'sheep' : 'goat');
    const eco = ECO[kind];
    const made = spawnFauna(sim, kind, b.x, b.z, rng.int(eco.herd[0], eco.herd[1]), { penId: b.id });
    if (made.length) { pen.herd = made[0].herd; pen.kind = kind; pen.emptyT = 0; }
  }
  for (const id in L.pens) {
    if (live[id]) continue;
    // the fold is gone: its animals stray
    const h = map.get(L.pens[id].herd);
    if (h && h.penId == id) { h.penId = null; h.mode = 'graze'; h.until = t; for (const f of st.fauna) if (f.herd === h.id) f.penId = null; }
    delete L.pens[id];
  }
}
function pruneHerds(sim, L) {
  let changed = false;
  for (let i = L.herds.length - 1; i >= 0; i--) if (!L.herds[i].n) { L.herds.splice(i, 1); changed = true; }
  // a lone wild animal joins the nearest herd of its kind
  for (const h of L.herds) {
    if (h.n !== 1 || h.penId != null || FAUNA_BY_ID[h.type].predator) continue;
    let best = null, bd = 420 * 420;
    for (const o of L.herds) { if (o === h || o.type !== h.type || o.penId != null || o.n < 2) continue; const d = d2(o.cx, o.cz, h.cx, h.cz); if (d < bd) { bd = d; best = o; } }
    if (best) for (const f of sim.state.fauna) if (f.alive && f.herd === h.id) { f.herd = best.id; }
  }
  if (changed) L.fauna.hv = (L.fauna.hv || 0) + 1;
}

// ── per-step animal motion ──────────────────────────────────────────────────────────────────────
function adopt(sim, f, map) {
  // an animal pushed into the state by something else (fixtures, an old save): give it a herd of its own kind nearby, or a new one
  const L = living(sim.state);
  let best = null, bd = 60 * 60;
  for (const o of L.herds) { if (o.type !== f.type || (o.penId ?? null) !== (f.penId ?? null)) continue; const d = d2(o.x, o.z, f.x, f.z); if (d < bd) { bd = d; best = o; } }
  const h = best || newHerd(sim, f.type, num(f.x), num(f.z), f.penId ?? null);
  f.herd = h.id;
  if (!best) map.set(h.id, h);
  if (FAUNA_BY_ID[f.type].flying) { f.ox = sim.rng.range(18, 60); f.oz = sim.rng.range(0, TAU); f.nt = sim.rng.range(0, 100); }
  else rollOffset(sim, f, h);
  f.bt = 0; f.hp = num(f.hp, FAUNA_BY_ID[f.type].hp); f.x = num(f.x); f.z = num(f.z); f.heading = num(f.heading);
  return h;
}

function bite(sim, f, h, def, victim, isPerson) {
  const st = sim.state, t = st.time.t, rng = sim.rng;
  f.bt = t + rng.range(1.0, 1.6);
  f.anim = 'attack';
  const dmg = (def.dmg || 8) * rng.range(0.7, 1.3) * (h.fierce ? 1.6 : 1);
  if (isPerson) {
    damagePerson(sim, victim, dmg * 0.8, 'beast');
    const near = peopleNear(sim, victim.x, victim.z, 28, (q) => q.civId === 0 && q.role !== 'soldier');
    for (let i = 0; i < near.length; i++) { const q = near[i]; q.fear = clamp(num(q.fear) + 6, 0, 100); urge(st, q, 'flee', 9, f.x, f.z); }
    const L = living(st);
    L.faith.worldFear += 4;
    if (!victim.alive) {
      if (num(L.fauna.logDay, -9) !== st.time.day) { L.fauna.logDay = st.time.day; log(sim, `${def.id === 'lion' ? 'A lion' : 'Wolves'} killed ${victim.name || 'a mortal'} at the edge of ${st.civ.name || 'the settlement'}.`, 'bad', victim.x, victim.z); }
      h.hunger = 0; h.mode = h.mode === 'raid' ? 'raid' : 'feed'; h.until = t + 25; h.prey = null; h.x = h.tx = victim.x; h.z = h.tz = victim.z;
    }
  } else {
    victim.hp -= dmg;
    if (victim.hp <= 0) {
      killFauna(sim, victim, 'predator');
      h.hunger = 0; h.prey = null; h.x = h.tx = victim.x; h.z = h.tz = victim.z;
      if (h.mode !== 'raid') { h.mode = 'feed'; h.until = t + rng.range(20, 35); }
      if (victim.penId != null) {
        const L = living(st);
        if (num(L.fauna.penLogDay, -9) !== st.time.day) { L.fauna.penLogDay = st.time.day; log(sim, `${def.id === 'lion' ? 'A lion' : 'Wolves'} got into the fold and carried off ${victim.type === 'cattle' ? 'a heifer' : withArticle(victim.type)}.`, 'bad', victim.x, victim.z); }
      }
    }
  }
}

function stepAnimals(sim, dt, L) {
  const st = sim.state, w = st.world, t = st.time.t, sea = w.seaLevel, F = st.fauna;
  const map = herdMap(sim), herds = L.herds;
  const c = ctx(sim);
  for (let i = 0; i < herds.length; i++) { const h = herds[i]; h.sx = 0; h.sz = 0; h.n = 0; }
  // resolve live prey objects once per step for hunting herds
  const preyRef = c.preyRef || (c.preyRef = new Map());
  preyRef.clear();
  for (let i = 0; i < herds.length; i++) { const h = herds[i]; if (h.prey && (h.mode === 'hunt' || h.mode === 'raid')) { const v = resolvePrey(sim, h); if (v) preyRef.set(h.id, v); } }

  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i];
    if (!f.alive) { if (t - num(f.deadT) > CORPSE_SECONDS) F.splice(i, 1); continue; }
    const def = FAUNA_BY_ID[f.type];
    if (!def) { F.splice(i, 1); continue; }
    if (!(f.hp > 0)) { killFauna(sim, f, f.hp === f.hp ? 'hunted' : 'unknown'); continue; }
    if (!(f.x === f.x) || !(f.z === f.z)) { F.splice(i, 1); continue; }
    let h = map.get(f.herd);
    if (!h || h.type !== f.type || f.ox === undefined) h = adopt(sim, f, map);
    h.n++; h.sx += f.x; h.sz += f.z;

    if (def.flying) {
      // wheel round the flock's anchor; height breathes slowly
      const v = 7, rad = clamp(num(f.ox, 30), 12, 80);
      f.oz = num(f.oz) + (v / rad) * dt * (f.id & 1 ? 1 : -1);
      const px = h.x + Math.cos(f.oz) * rad, pz = h.z + Math.sin(f.oz) * rad;
      const dx = px - f.x, dz = pz - f.z, dl = Math.hypot(dx, dz);
      if (dl > 1e-4) {
        const stepLen = Math.min(dl, 11 * dt);
        f.x += (dx / dl) * stepLen; f.z += (dz / dl) * stepLen;
        f.heading = turnToward(f.heading, dx, dz, 3 * dt);
      }
      const ground = Math.max(heightAt(w, f.x, f.z), sea);
      const want = ground + 18 + 9 * Math.sin(t * 0.13 + num(f.nt));
      f.y = num(f.y, want) + clamp(want - num(f.y, want), -4 * dt, 4 * dt);
      f.speed = v; f.anim = 'fly';
      continue;
    }

    // where does this animal want to be?
    let gx = h.x + f.ox, gz = h.z + f.oz, run = false, chase = null;
    const mode = h.mode;
    if (mode === 'hunt' || mode === 'raid') {
      chase = h.prey ? preyRef.get(h.id) || null : null;   // (another of the pack may have made the kill this very step)
      if (chase && chase.alive) {
        const dd = d2(chase.x, chase.z, f.x, f.z);
        if (dd < 45 * 45) { gx = chase.x; gz = chase.z; run = true; if (dd < 2.6 * 2.6 && f.bt <= t) bite(sim, f, h, def, chase, h.prey.kind === 'person'); }
        else run = true;
      } else run = mode === 'hunt';
    } else if (mode === 'flee') run = true;
    else if (f.nt < t && (mode === 'graze' || mode === 'prowl' || mode === 'pen' || mode === 'feed')) rollOffset(sim, f, h);

    const dx = gx - f.x, dz = gz - f.z, dist = Math.hypot(dx, dz);
    const here = heightAt(w, f.x, f.z);
    let v = 0;
    if (run) v = dist > 1.2 ? def.speed * (mode === 'flee' ? 0.9 : 1) : 0;
    else if (dist > (mode === 'travel' ? 3 : 1.5)) v = dist > 45 ? def.speed * 0.8 : def.speed * (mode === 'travel' ? 0.3 : 0.2);
    if (v > 0) {
      const stepLen = Math.min(dist, v * dt);
      const nx = f.x + (dx / dist) * stepLen, nz = f.z + (dz / dist) * stepLen;
      const nh = heightAt(w, nx, nz);
      // (a standing ring wall stops a land animal as it stops a walker: wolves on a raid wait at the wall, a herd grazes
      // round it — they walked through the masonry before)
      if ((nh > sea + 0.2 || here <= sea + 0.2) && inWorld(nx, nz) && !wallBlocks(st, f.x, f.z, nx, nz)) { f.x = nx; f.z = nz; f.y = nh > sea ? nh : sea - 0.4; f.heading = turnToward(f.heading, dx, dz, 6 * dt); }
      else { v = 0; f.ox *= 0.5; f.oz *= 0.5; f.nt = Math.min(num(f.nt), t + 1.5); }   // water or a wall ahead: turn back toward the herd
    } else f.y = here > sea ? here : sea - 0.4;
    // out of its depth (flood, a sunk shore): it drowns unless it reaches land
    if (here < sea - 1.6) { f.hp -= 5 * dt; if (f.hp <= 0) { killFauna(sim, f, 'drowned'); continue; } }
    f.speed = v;
    if (f.anim === 'attack' && f.bt - t > 0.7) continue;      // hold the bite pose briefly
    f.anim = v > def.speed * 0.55 ? 'run' : v > 0 ? 'walk' : mode === 'feed' ? 'attack' : (mode === 'graze' || mode === 'pen') && ((f.id + Math.floor(t / 9)) % 4 !== 0) && !def.predator ? 'graze' : 'idle';
  }

  // herd centroids and anchor motion
  for (let i = 0; i < herds.length; i++) {
    const h = herds[i];
    if (!h.n) continue;
    h.cx = h.sx / h.n; h.cz = h.sz / h.n;
    if (h.mode === 'pen' || h.mode === 'feed') continue;
    const dx = h.tx - h.x, dz = h.tz - h.z, dist = Math.hypot(dx, dz);
    if (dist < 0.5) continue;
    const def = FAUNA_BY_ID[h.type];
    const sp = def.flying ? 5 : h.mode === 'flee' || h.mode === 'hunt' ? def.speed * 0.95 : h.mode === 'raid' ? def.speed * 0.6 : def.speed * 0.3;
    const stepLen = Math.min(dist, sp * dt);
    // the anchor may not outrun its animals
    if (!def.flying && d2(h.x, h.z, h.cx, h.cz) > 55 * 55 && h.mode !== 'hunt') continue;
    h.x += (dx / dist) * stepLen; h.z += (dz / dist) * stepLen;
  }
}

// ── the system ──────────────────────────────────────────────────────────────────────────────────
export const faunaSystem = {
  id: 'living-fauna',
  init(sim) {
    sim.api.spawnFauna = (type, x, z, n, opts) => spawnFauna(sim, type, x, z, n === undefined ? 1 : n, opts || {});
    sim.api.killFauna = (f, cause) => killFauna(sim, f, cause);
    sim.api.faunaInRadius = (x, z, r, filter) => faunaInRadius(sim, x, z, r, filter);
    /** One small group of every animal near (x,z), alive and behaving, for looking at them. Returns [{type, ids}]. */
    sim.debug.showcaseFauna = (x = 0, z = 200) => {
      const out = [];
      if (!sim.state) return out;
      let k = 0;
      for (const def of FAUNA) {
        const a = (k++ / FAUNA.length) * TAU, px = x + Math.cos(a) * 26, pz = z + Math.sin(a) * 26;
        const made = spawnFauna(sim, def.id, px, pz, 3);
        const h = made.length ? herdMap(sim).get(made[0].herd) : null;
        if (h) { h.until = sim.state.time.t + DAY; if (h.mode === 'prowl') h.hunger = 0; }
        out.push({ type: def.id, ids: made.map((f) => f.id) });
      }
      return out;
    };
  },
  newGame(sim) {
    living(sim.state);
    seed(sim);
  },
  afterLoad(sim) { living(sim.state); },
  step(sim, dt) {
    const st = sim.state, L = living(st), t = st.time.t, A = L.fauna;
    stepAnimals(sim, dt, L);
    // herd brains, staggered by their own timers
    const herds = L.herds;
    for (let i = 0; i < herds.length; i++) {
      const h = herds[i];
      if (t >= h.nextT) { const el = clamp(t - num(h.lastT, t - 3), 0, 12); h.lastT = t; think(sim, h, L, el); }
    }
    if (t >= num(A.pensT)) { A.pensT = t + 9; tendPens(sim, L); pruneHerds(sim, L); }
    if (t >= num(A.breedT)) { A.breedT = t + DAY * 0.5; breed(sim, L); }
    if (t >= num(A.wildsT)) { A.wildsT = t + DAY; if (t > DAY) returnFromWilds(sim, L); }
  },
};
export { ECO };
