// LIVING WORLD — RAIDS: real war-bands. Raiders are Persons (civId = the rival's id, role 'raider') that this module
// drives: they muster at the rival town (or land from a boat), march on the player's city, fight its soldiers, loot its
// stores (addResource), torch its houses (igniteBuilding) and go home with whoever is left.
// The god can break a raid at any point: kill them on the march, terrify them, hide the city in fog, raise an aegis.
//
// Exports: launchRaid(sim, rival|null, {size?, war?}) → party|null · raidNear(sim) → the raid party threatening the city, or null
import { BUILDING_BY_ID } from '../data/buildings.js';
import { heightAt } from '../world.js';
import { living, peopleGrid, ctx, DAY, TAU, clamp, num, d2, mainCoast, snapToLand, fill, fresh, inWorld, findPath } from './util.js';
import { spawnPerson, damagePerson, killPerson, addResource, igniteBuilding, damageBuilding, isProtected, log, urge, hasCivCore, civMod, peopleNear } from './compat.js';
import { createParty, startJourney, beginReturn, registerPartyKind, moveToward, slot } from './walkers.js';
import { census } from './census.js';
import { wallRings, wallRing, firstCut, nearestOpening, standsAt, wallWay, wallBlocks, wallDamage, ringSide, setWallHit } from '../civ/walls.js';

// raid endings: varied, so a city that beats off twenty raids does not read the same sentence twenty times
const RAID_ROUTED = [
  'Bloodied, the raiders of {rival} break off and run from {city}.',
  'The war-band of {rival} has had enough of {city}: they scatter for the hills, dragging their wounded.',
  'The raiders of {rival} have lost more than half their number at {city}. The rest turn and run.',
];
const RAID_LOST = [
  'Not one of the raiders of {rival} lived to go home from {city}.',
  'The war-band of {rival} came to {city} and stayed there, in the ground.',
  'No raider of {rival} will boast of {city} tonight: none of them survived it.',
];

export const BRIGAND_CIV = 90;        // civId of landless raiders (no Rival behind them)
const LOOT_KINDS = ['food', 'food', 'metal', 'wood', 'marble', 'stone'];
const BRIGAND_NAMES = ['the Ash-Spear band', 'the Wolf-Shore clan', 'the Red Sail crew', 'a landless war-band', 'the Broken Oath company'];
const tmp = { x: 0, z: 0 };

const DEPART = [
  'Smoke-signals on the hills: a war-band of {n} has left {rival} and marches on {city}.',
  'Herdsmen run in from the far pastures. {n} spears of {rival} are on the road to {city}.',
  'The birds have gone quiet on the {rival} road. Scouts count {n} raiders coming.',
];
const DEPART_SEA = [
  'Dark sails off the coast: {n} raiders of {rival} are rowing for {city}.',
  'Fishermen pull for shore in a panic. A raiding ship of {rival}, {n} strong, is making for {city}.',
];
const DEPART_BRIGANDS = [
  'Strangers have beached their boats on the far shore: {rival}, {n} strong, is coming for {city}.',
  'Landless men are on the move. Scouts count {n} spears of {rival} heading for {city}.',
];
const FALL_ON = ['The raiders of {rival} fall upon {city}!', 'War-cries at the edge of {city}: {rival} is upon them!', 'The spears of {rival} have come. The horns of {city} are blowing.'];

function gearOf(rival, st) { return rival ? rival.age : Math.max(0, st.civ.age - 1); }

/** Launch a raid on the player's city. `rival` null = landless brigands from the far coast. */
export function launchRaid(sim, rival, opts = {}) {
  const st = sim.state, rng = sim.rng, civ = st.civ;
  if (!civ.alive) return null;
  let size, home, civId, name, route = null;
  if (rival) {
    if (!rival.alive || raidOut(st, rival.id)) return null;
    size = opts.size || Math.round(num(rival.strength, 6) * (opts.war ? 0.48 : 0.36));
    // before iron there are only cattle-raids; and no band is sent to a city too small to be worth robbing
    if (!opts.size) size = Math.min(size, civ.age < 2 ? 6 : Math.round(3 + census(sim).pop * 0.11));
    size = clamp(size, 4, Math.min(34, Math.floor(rival.pop) - 4));
    if (!(size >= 3)) return null;
    home = { x: rival.x, z: rival.z }; civId = rival.id; name = rival.name;
    route = journeyRoute(sim, rival, civ.center);
    if (route === false) return null;
  } else {
    const threat = 0.3 + civ.age * 0.14;
    size = clamp(opts.size || Math.round(3 + census(sim).pop * 0.05 * (0.6 + threat)), 4, 26);
    // they come ashore somewhere far from the city
    const base = Math.atan2(civ.center.z, civ.center.x) + Math.PI;
    let spot = null;
    for (let i = 0; i < 12 && !spot; i++) { const c = mainCoast(st.world, base + rng.range(-1.4, 1.4)); if (c && d2(c.x, c.z, civ.center.x, civ.center.z) > 380 * 380) spot = snapToLand(st.world, c.x * 0.96, c.z * 0.96, 80); }
    if (!spot) return null;
    home = spot; civId = BRIGAND_CIV; name = rng.pick(BRIGAND_NAMES);
  }
  const party = createParty(sim, 'raid', civId, home.x, home.z, { rivalId: rival ? rival.id : 0, home,
    data: { n: size, name, gear: gearOf(rival, st), loot: {}, lootN: 0, lootCap: size * 9, dead: 0, godKills: 0, torched: 0, maxTorch: Math.max(1, Math.round(size / 4)),
      speed: 3.0, returnSpeed: 3.3, arriveR: num(civ.radius, 60) + 55, thinkT: 0, war: !!opts.war, sea: !!route } });
  if (!startJourney(sim, party, civ.center, route)) return null;
  if (rival) rival.pop = Math.max(1, rival.pop - size);
  const vars = { n: size, rival: name, city: civ.name || 'the city' };
  log(sim, fill(fresh(sim, !rival ? DEPART_BRIGANDS : route ? DEPART_SEA : DEPART), vars), 'bad', party.x, party.z);
  return party;
}

/**
 * How a rival's people reach `target`: null = on foot all the way; a sea leg {port, shore, landing, boatKind} when no land
 * route exists; false = no way at all. Cached on the rival for two days (the god may have moved the land since).
 */
export function journeyRoute(sim, rival, target) {
  const st = sim.state, w = st.world, ai = rival.ai;
  if (ai.route !== undefined && ai.route !== 0 && st.time.t - num(ai.routeT, -1e9) < DAY * 2) return ai.route;
  ai.routeT = st.time.t;
  if (findPath(w, rival.x, rival.z, target.x, target.z)) { ai.isle = false; ai.route = null; return null; }
  ai.isle = true; ai.route = false;
  // the nearest deep water to the town, looking first toward the target
  const toward = Math.atan2(target.z - rival.z, target.x - rival.x);
  let port = null;
  for (let d = 24; d < 460 && !port; d += 14) for (let k = 0; k < 16 && !port; k++) {
    const a = toward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (TAU / 16), x = rival.x + Math.cos(a) * d, z = rival.z + Math.sin(a) * d;
    if (depth(w, x, z) > 1.2) port = { x, z };
  }
  if (!port) return false;
  // candidate landings on the main island, best first
  const base = Math.atan2(target.z, target.x), cands = [];
  for (let i = 0; i < 24; i++) {
    const a = base + (i / 24) * TAU, c = mainCoast(w, a);
    if (!c) continue;
    cands.push({ c, a, score: Math.hypot(c.x - target.x, c.z - target.z) + 0.4 * Math.hypot(c.x - port.x, c.z - port.z) });
  }
  cands.sort((p, q) => p.score - q.score);
  for (let i = 0; i < Math.min(6, cands.length); i++) {
    const { c, a } = cands[i];
    let shore = null;
    for (let d = 24; d < 200 && !shore; d += 12) { const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (depth(w, x, z) > 1) shore = { x, z }; }
    const landing = snapToLand(w, c.x * 0.97, c.z * 0.97, 60);
    if (!shore || !landing) continue;
    if (!findPath(w, port.x, port.z, shore.x, shore.z, true) || !findPath(w, landing.x, landing.z, target.x, target.z)) continue;
    ai.route = { port, shore, landing, boatKind: rival.age >= 3 ? 'trireme' : rival.age >= 2 ? 'galley' : 'raft' };
    return ai.route;
  }
  return false;
}
/** Water depth at (x,z); 0 on land and outside the map (boats keep to charted water). */
function depth(w, x, z) { return inWorld(x, z) ? Math.max(0, w.seaLevel - heightAt(w, x, z)) : 0; }

/** The raid party that currently threatens the city (marching within 500 m, or assaulting), or null. */
export function raidNear(sim) {
  const st = sim.state, list = living(st).parties, c = st.civ.center;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.kind !== 'raid') continue;
    if (p.state === 'assault' || (p.state === 'march' && d2(p.x, p.z, c.x, c.z) < 520 * 520)) return p;
  }
  return null;
}
/** Does this rival (0 = brigands) have a war-band out, coming or going? */
export function raidOut(state, rivalId) { const list = living(state).parties; for (let i = 0; i < list.length; i++) if (list[i].kind === 'raid' && list[i].rivalId === rivalId) return true; return false; }
export function anyRaid(state) { const list = living(state).parties; for (let i = 0; i < list.length; i++) if (list[i].kind === 'raid' && list[i].state !== 'return' && list[i].state !== 'sailhome') return true; return false; }

function rivalOf(st, party) { for (const r of st.rivals) if (r.id === party.rivalId) return r; return null; }

function rout(sim, party, members, why) {
  if (party.state === 'return') return;
  const st = sim.state, r = rivalOf(st, party);
  beginReturn(sim, party, members);
  for (let i = 0; i < members.length; i++) members[i].task = 'fleeing home';
  if (why) log(sim, fill(why, { rival: party.data.name, city: st.civ.name || 'the city' }), 'good', party.x, party.z);
  if (r && r.ai) r.ai.dread = num(r.ai.dread) + 1 + party.data.godKills * 0.3;
}

const CHARMED = [
  'Overcome by love, the raiders of {rival} let their spears fall and walk home from {city} hand in hand.',
  'The war-band of {rival} stands in the streets of {city} weeping, and then simply goes home.',
  'No one in the war-band of {rival} can remember why they came to {city}. They leave garlands at the gate.',
];
const MISTED = [
  'Lost in the mist, the raiders of {rival} turn back.',
  'The war-band of {rival} loses itself in the fog round {city}, and then loses heart.',
  'In the white blindness the raiders of {rival} start at each other\'s shadows. They give up on {city}.',
];

/**
 * The god laid a spell on a war-band (Charis, Veil of Mist): sim.api.swayRaids. Charis ('love') breaks it at the next
 * look; the mist ('mist') turns it within a few seconds of wandering in the fog (MIST_SURE), on the march or in the
 * streets. The god's reward is paid when the band actually turns.
 */
export function swayRaids(sim, x, z, r, spell) {
  const st = sim.state, list = living(st).parties;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const party = list[i];
    if (party.kind !== 'raid' || (party.state !== 'march' && party.state !== 'assault' && party.state !== 'muster')) continue;
    if (r !== null && r !== undefined && d2(party.x, party.z, x, z) > (r + 40) * (r + 40)) {
      // members may stand far from the rallying point: one of them inside the circle is enough
      let inside = false;
      for (const p of st.people) if (p.alive && p.party === party.id && d2(p.x, p.z, x, z) <= r * r) { inside = true; break; }
      if (!inside) continue;
    }
    party.data.spell = { kind: spell.kind, byGod: spell.byGod !== false, t: st.time.t };
    n++;
  }
  return n;
}
/** Does the god's spell break the band now? */
function spellBreaks(sim, party, members) {
  const sp = party.data.spell;
  if (!sp || sp.kind !== 'love') return false;
  const st = sim.state;
  rout(sim, party, members, fresh(sim, CHARMED));
  for (let i = 0; i < members.length; i++) { const p = members[i]; p.task = 'going home in peace'; p.anim = 'walk'; }
  const r = rivalOf(st, party);
  if (r && r.alive && r.attitude < 30) r.attitude = clamp(r.attitude + 20, -100, 100);
  if (sp.byGod && sim.api.awardXp) {
    const c = st.civ.center;
    sim.api.awardXp('grace', Math.min(250, 10 + members.length * 8), 'ended a war with love', c.x, c.z);
  }
  party.data.spell = null;
  return true;
}
function mistRout(sim, party, members) {
  const st = sim.state, sp = party.data.spell;
  rout(sim, party, members, fresh(sim, MISTED));
  // only a mist the god laid on them is the god's victory
  if (sp && sp.kind === 'mist' && sp.byGod && st.weather.forced && st.weather.forced.kind === 'fog' && sim.api.awardXp) {
    const c = st.civ.center;
    sim.api.awardXp('wonder', Math.min(200, 8 + members.length * 5), 'raiders lost in the mist', c.x, c.z);
    sim.api.awardXp('grace', Math.min(80, members.length * 2), 'defended the people', c.x, c.z);
  }
  party.data.spell = null;
}

/** A mist the god laid on this band (Veil of Mist) turns it surely once it has wandered in it a few seconds. */
const MIST_SURE = 4;
function godMistHolds(st, D) {
  const sp = D && D.spell;
  return !!(sp && sp.kind === 'mist' && st.time.t - sp.t >= MIST_SURE);
}

const handler = {
  muster(sim, party, x, z) {
    const rng = sim.rng, n = party.data.n;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const [dx, dz] = rng.disc(3 + Math.sqrt(n) * 1.6);
      const p = spawnPerson(sim, { x: x + dx, z: z + dz, civId: party.civId, role: 'raider', sex: 'm', age: rng.range(17, 40), faith: 20, fear: 0, task: 'marching to war' });
      if (!p) continue;
      p.party = party.id; p.health = 100; p.bt = 0; p.nt = 0; p.homeId = null; p.workId = null; p.urge = null;
      p.look.cloth = party.civId % 5;
      made++;
    }
    return made;
  },
  march(sim, party, members) {
    const st = sim.state, t = st.time.t, D = party.data, c = st.civ.center;
    if (t < D.thinkT) return;
    D.thinkT = t + 2;
    if (spellBreaks(sim, party, members, 2)) return;
    // the god has been at them: do they break?
    if (D.godKills >= Math.max(3, party.size0 * 0.25) || members.length <= party.size0 * 0.4) { rout(sim, party, members, 'The war-band of {rival} breaks and runs for home.'); return; }
    // fog hides the city: a band may lose its way and give up
    if (st.weather.kind === 'fog' && (sim.rng.chance(0.08) || godMistHolds(st, D))) { mistRout(sim, party, members); return; }
    if (!st.civ.alive) { rout(sim, party, members, null); return; }
    const dd = d2(party.x, party.z, c.x, c.z);
    if (dd < 480 * 480) musterDefence(sim, party);
  },
  arrive(sim, party, members) {
    const st = sim.state, rng = sim.rng, k = census(sim), D = party.data;
    party.state = 'assault';
    party.until = st.time.t + rng.range(150, 230);
    D.assaultT = st.time.t;
    log(sim, fill(fresh(sim, FALL_ON), { rival: D.name, city: st.civ.name || 'the city' }), 'bad', party.x, party.z);
    // walls and towers take their toll before a single house is reached
    const def = Math.max(num(st.civ.stats.defense), k.defenseFx) * clamp(civMod(st, 'defense'), 0.2, 4);
    if (def > 0) {
      let fell = 0;
      for (let i = 0; i < members.length; i++) {
        const p = members[i];
        const hit = Math.min(70, rng.next() * def * 0.45);
        p.health -= hit;
        if (p.health <= 0) { killPerson(sim, p, 'battle'); if (!p.alive) fell++; }
      }
      if (fell) log(sim, `${fell === 1 ? 'A raider of ' + D.name + ' falls' : fell + ' raiders of ' + D.name + ' fall'} at the walls of ${st.civ.name || 'the city'}.`, 'good', party.x, party.z);
    }
    for (let i = 0; i < members.length; i++) members[i].task = 'raiding';
  },
  act(sim, party, members, dt) {
    const st = sim.state, t = st.time.t, D = party.data, rng = sim.rng, c = st.civ.center;
    const goals = goalMap(sim);
    if (t >= D.thinkT) {
      D.thinkT = t + 1;
      if (!st.civ.alive) { rout(sim, party, members, null); return; }
      if (spellBreaks(sim, party, members, 1)) return;
      // even in the streets the mist turns them round: they lose each other, and then their nerve
      // (a mist the god laid on them turns them surely within a few seconds: it is no coin flip against the defenders)
      if (st.weather.kind === 'fog' && (sim.rng.chance(0.06) || godMistHolds(st, D))) { mistRout(sim, party, members); return; }
      if (members.length <= party.size0 * 0.45) { rout(sim, party, members, fresh(sim, RAID_ROUTED)); return; }
      if (D.godKills >= Math.max(3, party.size0 * 0.2)) { rout(sim, party, members, 'The raiders of {rival} flee the wrath of heaven.'); return; }
      if (t > party.until || D.lootN >= D.lootCap) {
        beginReturn(sim, party, members);
        log(sim, D.lootN > 0 ? `The raiders of ${D.name} make off with the stores of ${st.civ.name || 'the city'}.` : `The raiders of ${D.name} withdraw.`, D.lootN > 0 ? 'bad' : 'info', party.x, party.z);
        return;
      }
      if (isProtected(sim, c.x, c.z)) {
        if (!D.aegisT) D.aegisT = t;
        else if (t - D.aegisT > 18) { rout(sim, party, members, 'Their spears turn on a wall of light. The raiders of {rival} give up the attack.'); return; }
      }
      // drift the rallying point into the city: in by a gate, or up to the stretch of wall they mean to break
      planAssault(sim, party);
      driftRally(sim, party, c);
      musterDefence(sim, party);
      scatterCivilians(sim, members);
      if (!D.breach) assignGoals(sim, party, members, goals);
    }
    const ring = D.breach ? wallRing(st, D.breach.id) : null;
    const grid = peopleGrid(sim), gear = D.gear;
    for (let m = 0; m < members.length; m++) {
      const p = members[m];
      if (p.health <= 0) { killPerson(sim, p, 'battle'); continue; }
      // look for someone to fight (twice a second)
      if (t >= num(p.nt)) {
        p.nt = t + 0.5;
        // at the wall they fight only who comes out to them (a defender behind the wall is out of reach)
        const foe = grid.nearest(p.x, p.z, 16, ring ? (q) => isDefender(q) && ringSide(ring.b, q.x, q.z) === ringSide(ring.b, p.x, p.z) : isDefender);
        if (foe) goals.set(p.id, foe);
        else if (rng.chance(st.weather.kind === 'fog' ? 0.08 : 0.2)) {
          const civ = grid.nearest(p.x, p.z, 2.4, isCivilian);
          if (civ && !isProtected(sim, civ.x, civ.z)) { damagePerson(sim, civ, (7 + gear * 2) * rng.range(0.6, 1.2), 'raid'); p.anim = 'fight'; p.bt = t + 0.9; living(st).faith.worldFear += 1; }
        }
      }
      if (num(p.bt) > t) { p.speed = 0; continue; }
      const g = goals.get(p.id);
      if (g && g.alive === false) goals.delete(p.id);
      if (g && g.alive === true) {                                   // a person
        const left = moveToward(st, p, g.x, g.z, 3.4, dt, 'run');
        if (left < 1.9) {
          p.anim = 'fight'; p.speed = 0; p.bt = t + rng.range(1.1, 1.5);
          if (!isProtected(sim, g.x, g.z)) damagePerson(sim, g, (9 + gear * 3) * rng.range(0.7, 1.3), 'battle');
          // with no civ core to drive the soldiers, the defender strikes back here
          if (!hasCivCore(sim) && g.alive) { g.anim = 'fight'; g.heading = Math.atan2(p.x - g.x, p.z - g.z); damagePerson(sim, p, rng.range(9, 17), 'battle'); }
        }
      } else if (g && g.maxHp !== undefined && g.status !== 'ruin') { // a building
        const def = BUILDING_BY_ID[g.type], reach = (def ? Math.max(def.w, def.d) * 0.5 : 4) + 1.5;
        const left = moveToward(st, p, g.x, g.z, 3.2, dt, 'run');
        if (left < reach) {
          p.anim = 'work'; p.speed = 0;
          if (!p.workT) p.workT = t + (p.torch ? 3 : 6);
          else if (t >= p.workT) { p.workT = 0; finishJob(sim, party, p, g); goals.delete(p.id); }
        }
      } else if (ring && ringSide(ring.b, p.x, p.z) > 0) {        // battering the wall
        goals.delete(p.id);
        batter(sim, party, p, m, ring, dt);
      } else {
        goals.delete(p.id);
        const s = slot(party, m, tmp);
        moveToward(st, p, s.x + Math.sin(p.id) * 6, s.z + Math.cos(p.id) * 6, 2.6, dt);
        if (p.speed === 0) p.anim = 'idle';
      }
    }
  },
  home(sim, party, survivors) {
    const st = sim.state, r = rivalOf(st, party), D = party.data;
    if (!r) return;
    r.pop += survivors;
    if (!r.alive) return;
    const crushed = survivors < party.size0 * 0.45, ai = r.ai;
    if (D.lootN > 0) { r.pop += D.lootN * 0.04; ai.favour = num(ai.favour) + 0.5; }
    if (crushed) {
      r.attitude = clamp(r.attitude + 14, -100, 100);
      ai.dread = num(ai.dread) + 1.5;
      ai.raidT = Math.max(num(ai.raidT), st.time.t + DAY * sim.rng.range(9, 15));      // they will think twice before trying again
      log(sim, `What is left of ${r.name}'s war-band limps home: ${survivors} of ${party.size0}.`, 'good', r.x, r.z);
    } else if (D.lootN > 0 || D.torched > 0) {
      r.attitude = clamp(r.attitude - 4, -100, 100);
      log(sim, `${r.name}'s raiders are home, loud with plunder.`, 'bad', r.x, r.z);
    }
  },
  lost(sim, party) {
    const st = sim.state, r = rivalOf(st, party);
    log(sim, fill(fresh(sim, RAID_LOST), { rival: party.data.name, city: st.civ.name || 'the city' }), 'good', party.x, party.z);
    if (r && r.alive) { r.attitude = clamp(r.attitude + 18, -100, 100); r.ai.dread = num(r.ai.dread) + 2.5 + party.data.godKills * 0.2; r.ai.raidT = Math.max(num(r.ai.raidT), st.time.t + DAY * sim.rng.range(12, 18)); }
  },
};

/** A section of the wall within this many metres of an opening is not worth breaking: the band goes in by the opening. */
const BREACH_IF = 40;
/**
 * Before the streets, the wall (civ/walls.js): when a standing stretch lies between the rallying point and the heart of
 * the city, the band goes in by the nearest opening if one is at hand, else sets about breaking the wall where it
 * stands (D.breach = {id, a}); once that section is open (or the wall is gone) it goes in through the breach.
 */
function planAssault(sim, party) {
  const st = sim.state, D = party.data, c = st.civ.center;
  if (D.breach) {
    const ring = wallRing(st, D.breach.id);
    if (!ring || !standsAt(ring, D.breach.a) || ringSide(ring.b, party.x, party.z) < 0) D.breach = null;
    else return;
  }
  if (D.breachDone) return;                       // one plan per assault: once in, they stay in
  const rings = wallRings(st);
  const cut = rings.length ? firstCut(rings, party.x, party.z, c.x, c.z) : null;
  if (!cut) return;
  const ring = cut.ring, a = cut.a, op = nearestOpening(ring, a);
  if (op && op.d <= BREACH_IF) { D.breachDone = 1; return; }
  D.breach = { id: ring.id, a: Math.round(a * 1e4) / 1e4 };
  D.breachDone = 1;
  log(sim, `The raiders of ${D.name} set about the wall of ${st.civ.name || 'the city'}.`, 'bad', party.x, party.z);
}
/** The rallying point moves 5 m into the city each think: round by an opening, never through a standing wall. */
function driftRally(sim, party, c) {
  const st = sim.state, D = party.data;
  let gx = c.x, gz = c.z;
  if (D.breach) {
    const ring = wallRing(st, D.breach.id);
    if (ring) { const r = ring.R + ring.off + 4; gx = ring.cx + Math.sin(D.breach.a) * r; gz = ring.cz + Math.cos(D.breach.a) * r; }
  } else {
    const way = wallWay(st, party, D, c.x, c.z);
    if (way) { if (way.blocked) return; gx = way.x; gz = way.z; }
  }
  const dx = gx - party.x, dz = gz - party.z, dl = Math.hypot(dx, dz);
  if (Math.hypot(c.x - party.x, c.z - party.z) <= 25 || dl < 0.5) return;
  const k = Math.min(5, dl) / dl, nx = party.x + dx * k, nz = party.z + dz * k;
  if (wallBlocks(st, party.x, party.z, nx, nz)) return;
  party.x = nx; party.z = nz; party.heading = Math.atan2(dx, dz);
}
/** A raider at the wall: up to its outer face at the section the band is breaking, then blow on blow. */
function batter(sim, party, p, m, ring, dt) {
  const st = sim.state, t = st.time.t, D = party.data, rng = sim.rng;
  const a = D.breach.a + (((m % 5) - 2) * 1.1) / ring.R, r = ring.R + ring.fo;   // at the outer face, clear of the masonry
  const x = ring.cx + Math.sin(a) * r, z = ring.cz + Math.cos(a) * r;
  const left = moveToward(st, p, x, z, 2.8, dt, 'run');
  if (left > 1.5) return;
  p.speed = 0; p.anim = 'fight'; p.heading = Math.atan2(ring.cx - p.x, ring.cz - p.z);
  if (t < num(p.workT)) return;
  p.workT = t + rng.range(1.1, 1.6);
  const hx = ring.cx + Math.sin(D.breach.a) * ring.R, hz = ring.cz + Math.cos(D.breach.a) * ring.R;
  if (isProtected(sim, hx, hz)) return;
  const b = ring.b, dmg = (1.6 + num(D.gear) * 0.4) * rng.range(0.7, 1.3);
  // the section first (walls.js), then the wall's own hit points: enough breaches and the whole ring falls
  // (with the civ core, hurtBuilding reads the place of the blow and tells of a breach)
  setWallHit(st, b.id, hx, hz);
  if (!sim.api.damageBuilding) wallDamage(b, hx, hz, dmg);
  damageBuilding(sim, b, dmg, 'raid');
  setWallHit(st, 0);
}

const isDefender = (q) => q.civId === 0 && !q.shape && (q.role === 'soldier' || (q.hero && q.age >= 16));   // a marked child is not sent to the wall
const isCivilian = (q) => q.civId === 0 && !q.shape && q.role !== 'soldier';

/** Runtime map raiderId → the entity he is after (never serialised; rebuilt as raiders look around). */
function goalMap(sim) { const c = ctx(sim); if (c.goalState !== sim.state) { c.goals = new Map(); c.goalState = sim.state; } return c.goals; }

function musterDefence(sim, party) {
  const st = sim.state, P = st.people, c = st.civ.center;
  // soldiers rally between the city and the threat
  let dx = party.x - c.x, dz = party.z - c.z;
  const dl = Math.hypot(dx, dz) || 1, rr = Math.min(dl, num(st.civ.radius, 60) * 0.85);
  const mx = party.state === 'assault' ? party.x : c.x + (dx / dl) * rr, mz = party.state === 'assault' ? party.z : c.z + (dz / dl) * rr;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || p.civId !== 0 || p.shape) continue;
    if (p.role === 'soldier' || (p.hero && p.age >= 16)) urge(st, p, 'muster', 12, mx, mz);
  }
  st.civ.atWar = true;
}
function scatterCivilians(sim, members) {
  const st = sim.state;
  for (let m = 0; m < members.length; m += 2) {
    const r = members[m];
    const near = peopleNear(sim, r.x, r.z, 30, isCivilian);
    for (let i = 0; i < near.length; i++) {
      const q = near[i];
      if (q.urge && q.urge.kind === 'muster') continue;
      q.fear = clamp(num(q.fear) + 1.5, 0, 100);
      urge(st, q, 'flee', 8, r.x, r.z);
    }
  }
  living(st).faith.worldFear += 0.5;
}
function assignGoals(sim, party, members, goals) {
  const k = census(sim), D = party.data, rng = sim.rng;
  for (let m = 0; m < members.length; m++) {
    const p = members[m];
    if (goals.has(p.id) || p.carry) continue;
    if (!rng.chance(0.5)) continue;
    let b = null;
    if (D.lootN < D.lootCap && k.stores.length && rng.chance(0.65)) { b = nearestOf(k.stores, p); p.torch = false; }
    else if (D.torched < D.maxTorch && k.houses.length) { b = rng.chance(0.5) ? nearestOf(k.houses, p) : rng.pick(k.houses); p.torch = true; }
    if (b && !isProtected(sim, b.x, b.z)) { goals.set(p.id, b); p.workT = 0; }
  }
}
function nearestOf(list, p) { let best = null, bd = 1e12; for (let i = 0; i < list.length; i++) { const b = list[i]; if (b.status === 'ruin') continue; const d = d2(b.x, b.z, p.x, p.z); if (d < bd) { bd = d; best = b; } } return best; }
function finishJob(sim, party, p, b) {
  const st = sim.state, D = party.data, rng = sim.rng;
  if (p.torch) {
    if (b.status !== 'burning' && igniteBuilding(sim, b, 0.55)) D.torched++;
    return;
  }
  // carry off what the stores hold
  const res = st.civ.res;
  for (let i = 0; i < 4; i++) {
    const kind = rng.pick(LOOT_KINDS), have = num(res[kind]);
    if (have < 1) continue;
    const take = Math.min(have, rng.range(6, 13));
    addResource(sim, kind, -take);
    D.loot[kind] = num(D.loot[kind]) + take; D.lootN += take;
    p.carry = { kind, amount: Math.round(take) };
    return;
  }
}

/** A raider died: remember it for morale (called from the rivals system's 'person:died' listener). */
export function raiderDied(sim, p, byGod) {
  const list = living(sim.state).parties;
  for (let i = 0; i < list.length; i++) if (list[i].id === p.party) { list[i].data.dead = num(list[i].data.dead) + 1; if (byGod) list[i].data.godKills = num(list[i].data.godKills) + 1; return; }
}
/** Terror (or any frightful deed) landed on a war-band: it may break at once. */
export function frightenRaids(sim, x, z, r, strength) {
  const st = sim.state, list = living(st).parties;
  for (let i = 0; i < list.length; i++) {
    const party = list[i];
    if (party.kind !== 'raid' || (party.state !== 'march' && party.state !== 'assault')) continue;
    const reach = r + 45;
    if (d2(party.x, party.z, x, z) > reach * reach) continue;
    party.data.godKills = num(party.data.godKills) + strength;
  }
}

registerPartyKind('raid', handler);
