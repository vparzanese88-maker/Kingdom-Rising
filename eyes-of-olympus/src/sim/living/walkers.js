// LIVING WORLD — walkers: mortals of OTHER civilizations (raiders, traders, envoys, rival townsfolk) and exiles are
// driven here, because the civ core's person FSM only owns civId 0. A PARTY is a group that follows one anchor along a
// coarse path (state.living.parties); its members keep a loose formation behind the anchor.
import { newId } from '../state.js';
import { heightAt } from '../world.js';
import { living, ctx, findPath, turnToward, num, WADE, inWorld } from './util.js';
import { removePerson } from './compat.js';
import { wallWay, wallBlocks, slideStep } from '../civ/walls.js';

/**
 * Step a mortal toward (x,z) at v m/s. Wades fords, refuses deep water (slides along it instead).
 * Sets heading / speed / anim / tx / tz. Returns the distance still to go.
 */
export function moveToward(st, p, x, z, v, dt, runAnim) {
  let dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz), extra = 0;
  p.tx = x; p.tz = z;
  if (dist < 0.35 || !(v > 0)) { p.speed = 0; return dist; }
  // a ring wall across the way: round by its nearest opening (civ/walls.js); the distance to go is the way round
  const way = wallWay(st, p, p, x, z);
  if (way) {
    if (way.blocked) { p.speed = 0; return dist + 1e3; }
    extra = way.rest; dx = way.x - p.x; dz = way.z - p.z; dist = Math.max(1e-3, Math.hypot(dx, dz));
  }
  const w = st.world, len = Math.min(dist, v * dt);
  let nx = p.x + (dx / dist) * len, nz = p.z + (dz / dist) * len;
  const floor = w.seaLevel - WADE - 0.3;
  if (!(heightAt(w, nx, nz) > floor) || !inWorld(nx, nz)) {
    // deep water ahead: try to slip sideways along the bank
    const sx = -dz / dist, sz = dx / dist, side = (p.id & 1) ? 1 : -1;
    nx = p.x + sx * side * len; nz = p.z + sz * side * len;
    if (!(heightAt(w, nx, nz) > floor) || !inWorld(nx, nz)) { p.speed = 0; return dist + extra; }
  }
  const wading = heightAt(w, nx, nz) < w.seaLevel - 0.2;
  if (wading) { nx = p.x + (nx - p.x) * 0.55; nz = p.z + (nz - p.z) * 0.55; }
  if (wallBlocks(st, p.x, p.z, nx, nz)) {                    // never a step through a standing wall (a graze: slip along)
    const l = Math.hypot(nx - p.x, nz - p.z), sl = l > 1e-6 ? slideStep(st, p.x, p.z, (nx - p.x) / l, (nz - p.z) / l, l) : null;
    if (!sl) { p.speed = 0; return dist + extra; }
    nx = p.x + sl.x * l; nz = p.z + sl.z * l;
  }
  p.x = nx; p.z = nz;
  p.heading = turnToward(p.heading, dx, dz, 8 * dt);
  p.speed = wading ? v * 0.55 : v;
  p.anim = runAnim || (v > 2.4 ? 'run' : 'walk');
  return dist - len + extra;
}

export function createParty(sim, kind, civId, x, z, o = {}) {
  const st = sim.state, L = living(st);
  if (!L.parties) L.parties = [];
  const party = { id: newId(st), kind, civId, rivalId: o.rivalId || 0, x, z, heading: 0, path: null, wp: 0, state: o.state || 'march', t0: st.time.t, until: num(o.until, Infinity),
    size0: 0, home: o.home || { x, z }, target: o.target || null, boat: null, data: o.data || {} };
  L.parties.push(party);
  return party;
}
/** Plan the party's route to (x,z). Returns false when no route exists. */
function routeParty(sim, party, x, z, sea = false) {
  const path = findPath(sim.state.world, party.x, party.z, x, z, sea);
  if (!path) return false;
  party.path = path; party.wp = 0;
  return true;
}
/**
 * Move the anchor along its path. Returns true once the end is reached (or there is no path). On foot (`st` given) the
 * anchor goes round the ring walls by their openings like any walker (party.data.wv keeps the way round).
 */
function advanceParty(party, speed, dt, st) {
  const path = party.path;
  if (!path || party.wp >= path.length) return true;
  let left = speed * dt;
  for (let guard = 0; left > 0 && party.wp < path.length && guard < 8; guard++) {
    const wpt = path[party.wp];
    let gx = wpt.x, gz = wpt.z, via = false;
    if (st) {
      const way = wallWay(st, party, party.data, wpt.x, wpt.z);
      if (way) { if (way.blocked) return false; gx = way.x; gz = way.z; via = !way.end; }   // (end: the waypoint, at the wall's face)
    }
    const dx = gx - party.x, dz = gz - party.z, d = Math.hypot(dx, dz);
    if (d <= left) { party.x = gx; party.z = gz; left -= d; if (!via) party.wp++; }
    else { party.x += (dx / d) * left; party.z += (dz / d) * left; party.heading = Math.atan2(dx, dz); left = 0; }
  }
  return party.wp >= path.length;
}
/** Where member #i of a party should stand: three abreast behind the anchor. */
export function slot(party, i, out) {
  const row = Math.floor(i / 3) + 0.4, col = (i % 3) - 1;
  const s = Math.sin(party.heading), c = Math.cos(party.heading);
  out.x = party.x - s * row * 2.3 + c * col * 1.9;
  out.z = party.z - c * row * 2.3 - s * col * 1.9;
  return out;
}

/**
 * Group the living foreign mortals by party (and by rival town) for this step. Returns the runtime index
 * { parties: Map<partyId, Person[]>, towns: Map<rivalId, Person[]>, exiles: Person[] } with pooled arrays.
 */
export function foreignIndex(sim) {
  const c = ctx(sim), st = sim.state;
  let ix = c.foreign;
  if (!ix) ix = c.foreign = { parties: new Map(), towns: new Map(), pool: [], used: 0, t: -1, state: null };
  if (ix.t === st.time.t && ix.state === st) return ix;
  ix.t = st.time.t; ix.state = st;
  ix.parties.clear(); ix.towns.clear(); ix.used = 0;
  const P = st.people;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.civId === 0 || !p.alive) continue;
    const map = p.party ? ix.parties : p.town ? ix.towns : null;
    if (!map) continue;
    const key = p.party || p.town;
    let arr = map.get(key);
    if (!arr) { arr = ix.pool[ix.used] || (ix.pool[ix.used] = []); ix.used++; arr.length = 0; map.set(key, arr); }
    arr.push(p);
  }
  return ix;
}
/** New foreign mortals were created this step: rebuild the index on its next use. */
function staleForeign(sim) { const ix = ctx(sim).foreign; if (ix) ix.t = -1; }
function removeParty(state, party) {
  const list = living(state).parties || [], i = list.indexOf(party);
  if (i >= 0) list.splice(i, 1);
}

// ── journeys: sail (isle folk) → march → [kind-specific business] → return → sail home ──────────
// Each party kind registers a handler:
//   muster(sim, party, x, z)            create the members at (x,z) (they must get p.party = party.id); returns how many
//   arrive(sim, party, members)         the march reached its target: set party.state to the kind's own state
//   act(sim, party, members, dt)        every step while in a kind-specific state
//   march?(sim, party, members, dt)     every step while marching (optional)
//   home(sim, party, survivors)         the party is back where it started (members are already removed)
//   lost(sim, party)                    every member died or vanished before getting home
const KINDS = {};
export function registerPartyKind(kind, handler) { KINDS[kind] = handler; }
const EMPTY = [];
const BOAT_SPEED = { raft: 3.2, fishing: 4, galley: 6, trireme: 8, skyship: 10 };
const tmpSlot = { x: 0, z: 0 };

function boatOf(st, party) {
  if (!party.boat) return null;
  for (let i = 0; i < st.boats.length; i++) if (st.boats[i].id === party.boat.id) return st.boats[i];
  return null;                          // gone from the world: sunk (a wave, a maelstrom, the god's whim)
}
function dropBoat(st, party) {
  if (!party.boat) return;
  const i = st.boats.findIndex((b) => b.id === party.boat.id);
  if (i >= 0) st.boats.splice(i, 1);
  party.boat = null;
}

/**
 * Send a party on its way from (party.x, party.z) to `target`. `route` (optional) describes a sea leg:
 * {port:{x,z}, landing:{x,z}, shore:{x,z}, boatKind}. Returns false (and removes the party) when no way exists.
 */
export function startJourney(sim, party, target, route) {
  const st = sim.state, H = KINDS[party.kind];
  party.target = { x: target.x, z: target.z };
  if (route) {
    party.x = route.port.x; party.z = route.port.z;
    if (!routeParty(sim, party, route.shore.x, route.shore.z, true)) { removeParty(st, party); return false; }
    // (copies, not the rival's own route objects: a save writes every object once per path that reaches it)
    party.data.landing = { x: route.landing.x, z: route.landing.z }; party.data.port = { x: route.port.x, z: route.port.z };
    const boat = { id: newId(st), civId: party.civId, kind: route.boatKind || 'galley', x: party.x, z: party.z, y: st.world.seaLevel, heading: 0, speed: 0 };
    st.boats.push(boat);
    // the party keeps only the boat's id: the boat itself lives in state.boats alone (boatOf finds it), so a saved
    // and loaded game has one boat, not two copies that drift apart
    party.boat = { id: boat.id };
    party.state = 'sail';
    return true;
  }
  if (!routeParty(sim, party, target.x, target.z)) { removeParty(st, party); return false; }
  party.size0 = H.muster(sim, party, party.x, party.z);
  staleForeign(sim);
  party.state = 'march';
  return true;
}

/** Turn a party for home (its landing beach when it came by sea). */
export function beginReturn(sim, party, members) {
  if (members && members.length) {
    let sx = 0, sz = 0;
    for (let i = 0; i < members.length; i++) { sx += members[i].x; sz += members[i].z; }
    party.x = sx / members.length; party.z = sz / members.length;
  }
  const dest = party.data.landing || party.home;
  if (!routeParty(sim, party, dest.x, dest.z)) { party.path = [{ x: dest.x, z: dest.z }]; party.wp = 0; }
  party.state = 'return';
  party.data.returnT = sim.state.time.t;
}

function sailStep(st, party, dt) {
  const boat = boatOf(st, party);
  const v = BOAT_SPEED[boat ? boat.kind : 'galley'] || 6;
  const done = advanceParty(party, v, dt);
  if (boat) { boat.x = party.x; boat.z = party.z; boat.y = st.world.seaLevel; boat.heading = party.heading; boat.speed = done ? 0 : v; }
  return done;
}

export function stepParties(sim, dt) {
  const st = sim.state, list = living(st).parties;
  if (!list || !list.length) return;
  let ix = foreignIndex(sim);
  const t = st.time.t, wk = st.weather.kind;
  const slow = wk === 'fog' ? 0.6 : wk === 'storm' || wk === 'snow' ? 0.8 : 1;
  for (let i = list.length - 1; i >= 0; i--) {
    const party = list[i], H = KINDS[party.kind];
    if (!H) { list.splice(i, 1); continue; }
    const members = ix.parties.get(party.id) || EMPTY;
    switch (party.state) {
      case 'sail': {
        if (!boatOf(st, party)) { H.lost(sim, party); party.boat = null; list.splice(i, 1); break; }   // sunk with all hands
        if (!sailStep(st, party, dt * slow)) break;
        const land = party.data.landing;
        party.x = land.x; party.z = land.z;
        party.size0 = H.muster(sim, party, land.x, land.z);
        staleForeign(sim); ix = foreignIndex(sim);            // new members: re-index
        if (!party.size0 || !routeParty(sim, party, party.target.x, party.target.z)) { party.state = 'sailhome'; party.path = [{ x: party.data.port.x, z: party.data.port.z }]; party.wp = 0; break; }
        party.state = 'march';
        break;
      }
      case 'march': {
        if (!members.length) { H.lost(sim, party); dropBoat(st, party); list.splice(i, 1); break; }
        const sp = (party.data.speed || 1.8) * slow;
        const done = advanceParty(party, sp, dt, st);
        for (let m = 0; m < members.length; m++) { const p = members[m], s = slot(party, m, tmpSlot); moveToward(st, p, s.x, s.z, sp * 1.35, dt); if (p.speed === 0) p.anim = 'idle'; }
        if (H.march) H.march(sim, party, members, dt);
        if (party.state !== 'march') break;
        const tg = party.target, ar = party.data.arriveR || 12;
        if (done || (party.x - tg.x) ** 2 + (party.z - tg.z) ** 2 < ar * ar) H.arrive(sim, party, members);
        break;
      }
      case 'return': {
        if (!members.length) { H.lost(sim, party); dropBoat(st, party); list.splice(i, 1); break; }
        const sp = (party.data.returnSpeed || 2.4) * slow;
        const done = advanceParty(party, sp, dt, st);
        let near = 0;
        for (let m = 0; m < members.length; m++) {
          const p = members[m], s = slot(party, m, tmpSlot);
          const left = moveToward(st, p, s.x, s.z, sp * 1.3, dt);
          if (left < 14) near++;
          if (p.speed === 0) p.anim = 'idle';
        }
        // home when the anchor is in and the party has closed up (stragglers get a short grace, then melt away)
        if (done) {
          if (!party.data.doneT) party.data.doneT = t;
          if (near >= members.length || t - party.data.doneT > 25) {
            const survivors = members.length;
            for (let m = members.length - 1; m >= 0; m--) removePerson(sim, members[m], party.kind);
            staleForeign(sim); ix = foreignIndex(sim);
            party.data.survivors = survivors;
            if (party.boat && !boatOf(st, party)) { H.lost(sim, party); party.boat = null; list.splice(i, 1); }   // their ship is gone: no one gets home
            else if (party.boat) { const b = boatOf(st, party); party.state = 'sailhome'; party.x = b.x; party.z = b.z; if (!routeParty(sim, party, party.data.port.x, party.data.port.z, true)) { party.path = [{ x: party.data.port.x, z: party.data.port.z }]; party.wp = 0; } }
            else { H.home(sim, party, survivors); list.splice(i, 1); }
          }
        }
        break;
      }
      case 'sailhome': {
        if (!boatOf(st, party)) { H.lost(sim, party); party.boat = null; list.splice(i, 1); break; }
        if (!sailStep(st, party, dt * slow)) break;
        dropBoat(st, party);
        H.home(sim, party, party.data.survivors || 0);
        list.splice(i, 1);
        break;
      }
      default:
        if (!members.length) { H.lost(sim, party); dropBoat(st, party); list.splice(i, 1); break; }
        H.act(sim, party, members, dt);
    }
  }
}
