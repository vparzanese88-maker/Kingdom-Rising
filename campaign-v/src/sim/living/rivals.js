// LIVING WORLD — RIVALS: two or three other mortal settlements (civId ≥ 1). Each has a real cluster of buildings in
// state.buildings, a handful of visible townsfolk, and an abstract population that grows and ages up more slowly than
// the player's people. They trade when friendly, demand tribute when they feel strong, raid and make war when hostile,
// can be blessed into friendship, enraged or cowed by the god's wrath, and destroyed.
//
// sim.api:  rivalById(id) → Rival|null      adjustRival(id, {attitude?, pop?, relation?})   (attitude and pop are DELTAS; relation is set)
// Party kinds registered here: 'trade' (also tribute and aid caravans, envoys).   Raids live in raids.js.
import { BUILDING_BY_ID } from '../data/buildings.js';
import { AGES } from '../data/ages.js';
import { sculpt, heightAt, fertilityAt } from '../world.js';
import { living, DAY, TAU, clamp, num, d2, gentle, walkable, findPath, listJoin, mayLog } from './util.js';
import { spawnBuilding, spawnPerson, addResource, log, civMod, igniteBuilding, destroyBuilding, removePerson } from './compat.js';
import { createParty, startJourney, beginReturn, registerPartyKind, stepParties, foreignIndex, moveToward } from './walkers.js';
import { launchRaid, journeyRoute, raiderDied, frightenRaids, anyRaid, raidNear, swayRaids } from './raids.js';
import { census } from './census.js';

const NAMES = ['Kerythos', 'Orchyra', 'Thalmene', 'Pyrrhassa', 'Argeleia', 'Hesydra', 'Lykoreion', 'Phaisane', 'Dromakis', 'Ixalene', 'Okythera', 'Nephalis', 'Sarpethon', 'Melanthis'];
/** Temperament: base attitude, courage (how much divine dread it takes to cow them), strength multiplier. */
const TEMPER = {
  warlike: { base: -28, courage: 6, might: 1.35, word: 'spear-proud' },
  proud: { base: -6, courage: 4.5, might: 1.0, word: 'haughty' },
  mercantile: { base: 26, courage: 3, might: 0.8, word: 'trading' },
  pious: { base: 12, courage: 2.5, might: 0.85, word: 'god-fearing' },
};
const POPCAP = [36, 95, 190, 320, 450, 600];
const FOUNDING = ['campfire', 'shelter', 'shelter', 'shelter', 'shelter', 'forager_hut', 'storage_pit', 'standing_stone', 'shelter'];
/** What a town adds on entering each age (its houses, shrine, stores and kiln are upgraded in place as well). */
const ADDS = [
  [],
  ['farm', 'well', 'roundhouse', 'pasture', 'potter', 'watchtower', 'farm', 'roundhouse'],
  ['market', 'barracks', 'stonehouse', 'healer', 'watchtower', 'stonehouse'],
  ['stoa', 'academy', 'statue', 'domus', 'domus'],
  ['palace', 'statue', 'insula', 'insula'],
  ['aether_spire', 'crystal_garden', 'aether_manor', 'aether_manor'],
];
const UPGRADABLE = { shelter: 1, roundhouse: 1, stonehouse: 1, domus: 1, insula: 1, standing_stone: 1, shrine: 1, storage_pit: 1, potter: 1 };
const OUTER = { farm: 1, pasture: 1, watchtower: 1 };
const WRATH = { smite: 1, fire: 1, quake: 1, flood: 1, plague: 1, terror: 1, ruin: 1, transform: 0.6, creature: 0.5 };
const GRACE = { heal: 1, food: 1, rain: 0.5, protect: 1, bless: 1, resurrect: 1.2, build: 0.8, sign: 0.4 };

/** The next of a few lines told in turn (the count is kept on `o[key]`), so a recurring event reads differently each time. */
function turn(o, key, bank) { const n = num(o[key]); o[key] = n + 1; return bank[n % bank.length]; }
function rivalById(state, id) { const R = state.rivals; for (let i = 0; i < R.length; i++) if (R[i].id === id) return R[i]; return null; }

// ── founding ────────────────────────────────────────────────────────────────────────────────────
function siteOk(sim, x, z, others, minCiv) {
  const st = sim.state, w = st.world, c = st.civ.center;
  if (!gentle(w, x, z, 0.3, 110)) return false;
  if (d2(x, z, c.x, c.z) < minCiv * minCiv) return false;
  if (d2(x, z, w.peak.x, w.peak.z) < 330 * 330) return false;
  for (const o of others) if (d2(x, z, o.x, o.z) < 520 * 520) return false;
  const h0 = heightAt(w, x, z);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, px = x + Math.cos(a) * 48, pz = z + Math.sin(a) * 48;
    if (!walkable(w, px, pz) || Math.abs(heightAt(w, px, pz) - h0) > 9 || heightAt(w, px, pz) < 1.5) return false;
  }
  return true;
}
function clearTrees(sim, x, z, r) {
  const w = sim.state.world, r2 = r * r, before = w.trees.length;
  w.trees = w.trees.filter((t) => d2(t.x, t.z, x, z) > r2);
  if (w.trees.length !== before) w.treeVersion++;
}
function footprint(def) { return Math.max(def.w, def.d, 4) * 0.5; }
/** A free building spot in the town, spiralling out from the hearth. */
function findSite(sim, r, type) {
  const st = sim.state, w = st.world, def = BUILDING_BY_ID[type], fr = footprint(def), rng = sim.rng;
  const mine = st.buildings.filter((b) => d2(b.x, b.z, r.x, r.z) < 140 * 140);
  const start = OUTER[type] ? 46 : type === 'campfire' ? 0 : 13;
  if (type === 'campfire') return { x: r.x, z: r.z, rot: 0 };
  for (let ring = start; ring <= 112; ring += 7) {
    const n = Math.max(6, Math.floor((TAU * ring) / (fr * 2 + 5))), a0 = rng.range(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * TAU, x = r.x + Math.cos(a) * ring, z = r.z + Math.sin(a) * ring;
      if (!gentle(w, x, z, 0.45, 160)) continue;
      let free = true;
      for (const b of mine) { const od = BUILDING_BY_ID[b.type]; const need = fr + (od ? footprint(od) : 4) + 2.5; if (d2(b.x, b.z, x, z) < need * need) { free = false; break; } }
      if (free) return { x, z, rot: Math.atan2(r.x - x, r.z - z) };
    }
  }
  return null;
}
function raise(sim, r, type, complete) {
  const s = findSite(sim, r, type);
  if (!s) return null;
  const b = spawnBuilding(sim, type, s.x, s.z, { civId: r.id, complete, rot: s.rot });
  if (b) { b.civId = r.id; if (b.type === 'farm' && b.data && b.data.growth === undefined) b.data.growth = sim.rng.next(); }
  return b;
}
function foundRival(sim, x, z, isle) {
  const st = sim.state, rng = sim.rng, L = living(st);
  const used = st.rivals.map((r) => r.name);
  const name = rng.pick(NAMES.filter((n) => !used.includes(n)));
  // temperaments are dealt without repeats, and one of the first two towns is always the quarrelsome kind
  if (!L.tempers || !L.tempers.length) {
    L.tempers = rng.shuffle(['warlike', 'proud', 'mercantile', 'pious']);
    const w = L.tempers.indexOf('warlike');
    if (w > 1) { const k = rng.int(0, 1); L.tempers[w] = L.tempers[k]; L.tempers[k] = 'warlike'; }
  }
  const temper = L.tempers.shift();
  const T = TEMPER[temper], id = ++L.rivalSeq;
  const pop = rng.int(15, 24);
  const r = { id, name, x, z, pop, strength: 0, age: 0, attitude: clamp(T.base + rng.range(-10, 10), -100, 100), relation: 'peace', alive: true,
    ai: { temper, isle: !!isle, built: 0, lastStand: 0, queue: [], siteId: 0, buildT: 0, ageProg: 0, dread: 0, favour: 0, trades: 0,
      tradeT: st.time.t + DAY * rng.range(2, 5), raidT: st.time.t + DAY * rng.range(8, 14), demandT: st.time.t + DAY * rng.range(10, 18), aidT: 0, warT: 0, folkT: 0, tickT: st.time.t + rng.range(1, 5), sackT: 0, repairT: 0, route: 0, routeT: -1e9 } };
  r.strength = Math.round(pop * 0.16 * T.might);
  st.rivals.push(r);
  // level the ground a little and clear the wood, then raise the first hearths
  sculpt(st.world, x, z, isle ? 60 : 85, 'flatten', 0.7);
  clearTrees(sim, x, z, isle ? 50 : 62);
  for (const type of FOUNDING) raise(sim, r, type, true);
  r.ai.built = r.ai.lastStand = st.buildings.filter((b) => b.civId === id).length;
  return r;
}
function foundAll(sim) {
  const st = sim.state, rng = sim.rng, w = st.world;
  const want = 2 + (rng.chance(0.7) ? 1 : 0);
  for (let tries = 0; tries < 400 && st.rivals.length < 2; tries++) {
    const x = rng.range(-1150, 1150), z = rng.range(-1150, 1150);
    const minCiv = tries < 250 ? 640 : 480;
    if (!siteOk(sim, x, z, st.rivals, minCiv)) continue;
    if (fertilityAt(w, x, z) < 0.08 && tries < 200) continue;
    // reachable on foot from the player's valley (otherwise they could never meet)
    if (!findPath(w, x, z, st.civ.center.x, st.civ.center.z)) continue;
    foundRival(sim, x, z, false);
  }
  if (st.rivals.length < want) {
    // sea-folk on one of the minor isles, if one is big and level enough and truly cut off from the mainland
    const isles = (w.isles || []).slice().sort((a, b) => b.r - a.r);
    for (const il of isles) {
      if (il.r < 85 || st.rivals.length >= want) continue;
      let spot = null;
      for (let i = 0; i < 30 && !spot; i++) {
        const [dx, dz] = rng.disc(il.r * 0.35);
        const x = il.x + dx, z = il.z + dz, h0 = heightAt(w, x, z);
        if (h0 < 3 || !gentle(w, x, z, 0.5, 90)) continue;
        let ok = true;
        for (let k = 0; k < 6 && ok; k++) { const a = (k / 6) * TAU; if (heightAt(w, x + Math.cos(a) * 34, z + Math.sin(a) * 34) < 1.2) ok = false; }
        if (ok) spot = { x, z };
      }
      if (!spot || findPath(w, spot.x, spot.z, st.civ.center.x, st.civ.center.z)) continue;
      // an isle in the player's own harbour mouth is too close a neighbour: the sea-folk need a crossing to be strangers
      if (Math.hypot(spot.x - st.civ.center.x, spot.z - st.civ.center.z) < 480) continue;
      foundRival(sim, spot.x, spot.z, true);
    }
  }
  for (let tries = 0; tries < 200 && st.rivals.length < want; tries++) {
    const x = rng.range(-1150, 1150), z = rng.range(-1150, 1150);
    if (siteOk(sim, x, z, st.rivals, 520) && findPath(w, x, z, st.civ.center.x, st.civ.center.z)) foundRival(sim, x, z, false);
  }
}

// ── town life ───────────────────────────────────────────────────────────────────────────────────
function standing(st, r, out) {
  let n = 0;
  const B = st.buildings;
  for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.civId === r.id && b.status !== 'ruin') { n++; if (out) out.push(b); } }
  return n;
}
function upgradeTown(sim, r) {
  const st = sim.state;
  for (const b of st.buildings) {
    if (b.civId !== r.id || b.status === 'ruin' || !UPGRADABLE[b.type]) continue;
    const def = BUILDING_BY_ID[b.type], up = def && def.upTo ? BUILDING_BY_ID[def.upTo] : null;
    if (!up || up.age > r.age || up.shape) continue;
    if (b.type === 'shrine' && r.age < 2) continue;
    b.type = up.id; b.maxHp = up.hp; b.hp = up.hp; b.progress = 1; if (b.status === 'site') b.status = 'active';
    sim.events.emit('building:changed', { b });
  }
}
function ageUp(sim, r) {
  r.age = Math.min(AGES.length - 1, r.age + 1);
  r.ai.ageProg = 0;
  upgradeTown(sim, r);
  for (const t of ADDS[r.age] || []) r.ai.queue.push(t);
  log(sim, `${r.name} has entered the ${AGES[r.age].name}.`, 'info', r.x, r.z);
}
/** One building rises at a time: a visible site whose progress this module advances (the town's own abstract builders). */
function construct(sim, r, el) {
  const st = sim.state, ai = r.ai;
  if (ai.siteId) {
    const b = st.buildings.find((q) => q.id === ai.siteId);
    if (!b || b.status === 'ruin') { ai.siteId = 0; return; }
    if (b.status !== 'site') { ai.siteId = 0; return; }
    const def = BUILDING_BY_ID[b.type];
    b.progress = clamp(num(b.progress) + el / (DAY * (0.5 + (def ? def.work : 100) / 900)), 0, 1);
    b.hp = Math.max(b.hp, b.maxHp * b.progress);
    if (b.progress >= 1) {
      if (sim.api.completeBuilding) sim.api.completeBuilding(b);
      if (b.status === 'site') { b.status = 'active'; b.progress = 1; b.hp = b.maxHp; sim.events.emit('building:changed', { b }); }
      ai.siteId = 0; ai.built = Math.max(ai.built, standing(st, r));
    }
    return;
  }
  if (!ai.queue.length || st.time.t < ai.buildT) return;
  const type = ai.queue.shift();
  const b = raise(sim, r, type, false);
  ai.buildT = st.time.t + DAY * 0.3;
  if (b) { if (b.status !== 'site') { b.status = 'site'; b.progress = 0.02; } ai.siteId = b.id; }
}
const FOLK_ROLES = ['farmer', 'forager', 'crafter', 'idle', 'herder', 'woodcutter', 'priest', 'idle'];
function tendFolk(sim, r, folk) {
  const st = sim.state, rng = sim.rng, ai = r.ai, want = Math.min(10, 4 + r.age + Math.floor(r.pop / 60));
  if (folk.length >= want || st.time.t < ai.folkT || r.pop < 6) return;
  ai.folkT = st.time.t + (folk.length < 3 ? 2 : DAY * 0.5);
  const [dx, dz] = rng.disc(22);
  const x = r.x + dx, z = r.z + dz;
  if (!walkable(st.world, x, z)) return;
  const kid = rng.chance(0.2);
  const p = spawnPerson(sim, { x, z, civId: r.id, role: kid ? 'child' : rng.pick(FOLK_ROLES), age: kid ? rng.range(5, 13) : rng.range(16, 60), faith: 30, fear: 0, task: `at home in ${r.name}` });
  if (!p) return;
  p.town = r.id; p.nt = 0; p.homeId = null; p.workId = null; p.urge = null; p.look.cloth = r.id % 5;
}
/** Townsfolk amble between the buildings of their town, work a while, and sleep at night. */
function stepFolk(sim, r, folk, dt) {
  const st = sim.state, t = st.time.t, rng = sim.rng, night = st.time.dayPhase < 0.2 || st.time.dayPhase > 0.85;
  for (let i = 0; i < folk.length; i++) {
    const p = folk[i];
    if (t >= num(p.nt)) {
      // choose the next thing to do
      const a = rng.range(0, TAU), d = rng.range(6, 44);
      let x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d;
      if (!walkable(st.world, x, z)) { x = r.x; z = r.z; }
      p.tx = x; p.tz = z;
      p.nt = t + rng.range(14, 40);
      p.rest = night ? 'sleep' : rng.chance(0.5) ? 'work' : rng.chance(0.4) ? 'sit' : 'idle';
      if (!r.alive) {
        // the town is dead: its last people scatter into the hills and are gone
        if (p.exile) { removePerson(sim, p, 'scattered'); continue; }
        p.tx = p.x + Math.cos(a) * 300; p.tz = p.z + Math.sin(a) * 300; p.rest = 'cower'; p.nt = t + rng.range(25, 50); p.exile = true;
      }
    }
    const left = moveToward(st, p, p.tx, p.tz, p.exile ? 2.8 : 1.25, dt);
    if (left < 0.6 || p.speed === 0) { p.speed = 0; p.anim = p.rest || 'idle'; }
  }
}

// ── caravans, envoys, tribute ───────────────────────────────────────────────────────────────────
const GOODS = [['food', 22], ['wood', 16], ['stone', 12], ['metal', 9], ['marble', 7], ['aether', 3]];
function sendCaravan(sim, r, purpose) {
  const st = sim.state, civ = st.civ, rng = sim.rng, k = census(sim);
  let target = civ.center;
  for (const b of k.stores) if (b.type === 'market') { target = b; break; }
  const route = journeyRoute(sim, r, civ.center);
  if (route === false) return null;
  const n = purpose === 'envoy' ? 2 : rng.int(2, 4);
  const party = createParty(sim, 'trade', r.id, r.x, r.z, { rivalId: r.id, home: { x: r.x, z: r.z },
    data: { n, purpose, name: r.name, speed: 2.3, returnSpeed: 2.3, arriveR: 9, sea: !!route } });
  if (!startJourney(sim, party, { x: target.x + rng.range(-5, 5), z: target.z + rng.range(-5, 5) }, route)) return null;
  return party;
}
function councilPays(sim, r, k) {
  // the mortals' own decision: pay when the demand looks cheaper than a fight, refuse when proud or strong
  const st = sim.state, s = st.civ.stats;
  const might = k.soldiers * 1.6 + Math.max(num(s.defense), k.defenseFx) * 0.12 + 2;
  if (num(s.hubris) > 55) return false;
  if (might > r.strength * 1.25) return false;
  return num(st.civ.res.food) > 50;
}
const tradeHandler = {
  muster(sim, party, x, z) {
    const rng = sim.rng, D = party.data, r = rivalById(sim.state, party.rivalId);
    const age = r ? r.age : 0;
    let made = 0;
    for (let i = 0; i < D.n; i++) {
      const p = spawnPerson(sim, { x: x + rng.range(-3, 3), z: z + rng.range(-3, 3), civId: party.civId, role: 'trader', age: rng.range(20, 55), faith: 30, fear: 0,
        task: D.purpose === 'envoy' ? `envoy of ${D.name}` : `trader of ${D.name}` });
      if (!p) continue;
      p.party = party.id; p.homeId = null; p.workId = null; p.urge = null; p.look.cloth = party.civId % 5;
      if (D.purpose !== 'envoy') { const g = GOODS[rng.int(0, Math.min(GOODS.length - 1, 1 + age))]; p.carry = { kind: g[0], amount: g[1] }; }
      made++;
    }
    return made;
  },
  arrive(sim, party, members) {
    const st = sim.state, rng = sim.rng, D = party.data, r = rivalById(st, party.rivalId), civ = st.civ, city = civ.name || 'the city';
    party.state = 'visit'; party.until = st.time.t + rng.range(25, 40);
    if (!r || !civ.alive) return;
    const k = census(sim), F = living(st).faith;
    if (D.purpose === 'envoy') {
      const amount = Math.round(clamp(k.pop * 0.6, 15, 160));
      if (councilPays(sim, r, k)) {
        addResource(sim, 'food', -amount);
        r.attitude = clamp(r.attitude + 14, -100, 100); r.pop += amount * 0.03;
        F.moods.push({ v: -3, until: st.time.t + DAY * 2 });
        r.ai.paid = (r.ai.paid | 0) + 1;
        log(sim, r.ai.paid > 1 ? turn(r.ai, 'paidTold', [`${city} pays ${r.name} again: ${amount} measures of grain. It is becoming a habit.`,
          `Again ${city} loads the carts for ${r.name}: ${amount} measures of grain, counted out in silence.`,
          `${amount} measures of grain go to ${r.name}. The council of ${city} calls it the price of quiet; the granary keepers call it other things.`])
          : `${city} pays the tribute ${r.name} demands: ${amount} measures of grain, and its pride.`, 'bad', party.x, party.z);
      } else {
        r.attitude = clamp(r.attitude - 26, -100, 100);
        r.ai.raidT = Math.min(r.ai.raidT, st.time.t + DAY * rng.range(1, 2.2));
        r.ai.grudge = true;
        log(sim, turn(r.ai, 'refusedTold', [`${city} sends the envoys of ${r.name} home empty-handed. There will be an answer.`,
          `The envoys of ${r.name} leave ${city} with nothing but a speech to carry home. Spears will follow it.`,
          `${city} will not pay. The envoys of ${r.name} spit at the gate as they go.`]), 'bad', party.x, party.z);
      }
      return;
    }
    // goods change hands
    const mult = clamp(civMod(st, 'trade'), 0.2, 5) * (D.purpose === 'tribute' ? 1.6 : D.purpose === 'aid' ? 2.2 : 1);
    const kinds = [];
    for (const p of members) {
      if (!p.carry) continue;
      const kind = D.purpose === 'aid' ? 'food' : p.carry.kind, amt = Math.round(p.carry.amount * mult * rng.range(0.8, 1.3));
      addResource(sim, kind, amt);
      if (!kinds.includes(kind)) kinds.push(kind);
      p.carry = D.purpose === 'trade' ? { kind: 'food', amount: 4 } : null;      // they take a little home in exchange
    }
    const what = listJoin(kinds);
    r.ai.trades++; r.pop += 1.5;
    if (D.purpose === 'trade') {
      r.attitude = clamp(r.attitude + 3, -100, 100);
      F.moods.push({ v: 2, until: st.time.t + DAY * 2 });
      log(sim, `A caravan from ${r.name} trades ${what || 'goods'} in ${city}.`, 'good', party.x, party.z);
    } else if (D.purpose === 'tribute') log(sim, `${r.name} delivers its tribute of ${what || 'goods'} to ${city}.`, 'good', party.x, party.z);
    else { F.moods.push({ v: 4, until: st.time.t + DAY * 2 }); log(sim, `${r.name} sends ${what || 'food'} to its hungry allies in ${city}.`, 'good', party.x, party.z); }
  },
  act(sim, party, members) {
    for (let i = 0; i < members.length; i++) { const p = members[i]; p.speed = 0; p.anim = i % 2 ? 'idle' : 'work'; }
    if (sim.state.time.t > party.until) beginReturn(sim, party, members);
  },
  home(sim, party, survivors) {
    const r = rivalById(sim.state, party.rivalId);
    if (r && survivors < party.size0) r.attitude = clamp(r.attitude - 6 * (party.size0 - survivors), -100, 100);
  },
  lost(sim, party) {
    const r = rivalById(sim.state, party.rivalId);
    if (!r || !r.alive) return;
    r.attitude = clamp(r.attitude - 22, -100, 100);
    log(sim, `The ${party.data.purpose === 'envoy' ? 'envoys' : 'traders'} of ${r.name} never came home. ${r.name} will remember.`, 'bad', r.x, r.z);
  },
};
registerPartyKind('trade', tradeHandler);

// ── diplomacy ───────────────────────────────────────────────────────────────────────────────────
function setRelation(sim, r, rel, text, kind) {
  if (r.relation === rel) return;
  r.relation = rel;
  if (text) log(sim, text, kind || 'info', r.x, r.z);
}
function destroyRival(sim, r, why) {
  const st = sim.state;
  r.alive = false; r.relation = 'destroyed'; r.pop = 0; r.strength = 0; r.ai.queue.length = 0;
  log(sim, why || `${r.name} is no more. Its hearths are cold and its name will be forgotten.`, 'info', r.x, r.z);
  const k = census(sim);
  if (st.civ.alive && k.pop > 0) living(st).faith.moods.push({ v: r.attitude < -20 ? 4 : -2, until: st.time.t + DAY * 3 });
}
/** Age progress a day for a rival, from where it stands against the god's people (0 = it waits for them). */
export function rivalPace(civ, r) {
  if (!civ.alive) return 0.03;
  const lead = r.age - num(civ.age);
  return lead <= -2 ? 0.14 : lead === -1 ? 0.08 : lead === 0 ? 0.012 : 0;
}
function tickRival(sim, r, el, k) {
  const st = sim.state, civ = st.civ, t = st.time.t, rng = sim.rng, ai = r.ai, T = TEMPER[ai.temper] || TEMPER.proud, days = el / DAY;
  const city = civ.name || 'the city';
  const stand = standing(st, r);
  ai.built = Math.max(ai.built, stand);
  // losses to fire, flood and the god
  if (stand < ai.lastStand) r.pop = Math.max(0, r.pop - (ai.lastStand - stand) * (r.pop / Math.max(1, ai.lastStand)) * 0.55);
  ai.lastStand = stand;
  if ((ai.built >= 4 && stand <= ai.built * 0.4) || r.pop < 4) { destroyRival(sim, r); return; }
  // growth toward what the town can hold
  const cap = POPCAP[r.age] * clamp(stand / Math.max(1, ai.built), 0.3, 1);
  const g = r.pop < cap ? 0.1 * (1 + num(ai.favour) * 0.12) * (1 - r.pop / cap) : -0.05;
  r.pop = Math.max(1, r.pop + r.pop * g * days + (r.pop < cap ? 0.12 * days : 0));
  ai.favour = Math.max(0, num(ai.favour) - 0.25 * days);
  ai.dread = Math.max(0, num(ai.dread) - 0.45 * days);
  r.strength = Math.max(1, Math.round(r.pop * (0.16 + 0.05 * r.age) * T.might));
  if (r.age < AGES.length - 1 && r.pop >= POPCAP[r.age] * 0.6) {
    // the world moves at the pace of the god's people: those behind them learn fast; a rival level with them may
    // edge one age ahead, slowly, and no further while they live (so an attended city is never left a village among
    // spires). With the god's people gone, the world goes on at its own slow pace.
    ai.ageProg += days * rivalPace(civ, r);
    if (ai.ageProg >= 1) ageUp(sim, r);
  }
  construct(sim, r, el);
  if (stand < ai.built && t >= ai.repairT && !ai.siteId) {
    // one ruin is cleared and rebuilt every few days
    ai.repairT = t + DAY * 3;
    const b = st.buildings.find((q) => q.civId === r.id && q.status === 'ruin' && BUILDING_BY_ID[q.type]);
    if (b) { b.status = 'site'; b.progress = 0.05; b.fire = 0; b.hp = b.maxHp * 0.05; ai.siteId = b.id; sim.events.emit('building:changed', { b }); }
  }
  if (!civ.alive) return;

  // attitude drifts toward temperament; envy and admiration of the player's city
  let base = T.base;
  if (k.pop > r.pop * 1.6) base += ai.temper === 'warlike' ? -14 : ai.temper === 'mercantile' ? 10 : -4;
  if (ai.temper === 'pious') base += (num(civ.stats.faith, 30) - 40) * 0.4;
  const threat = AGES[civ.age].threat;
  if (r.relation === 'war') r.attitude += 1.3 * days;
  else r.attitude += (base - threat * 18 * (ai.temper === 'mercantile' ? 0.3 : 1) - r.attitude) * 0.03 * days;
  r.attitude = clamp(r.attitude, -100, 100);

  switch (r.relation) {
    case 'peace':
      if (r.attitude <= -68 && r.strength >= 8 && civ.age >= 2 && t >= num(ai.truceT)) {   // open war is an Iron Age invention
        ai.warT = t; ai.raidT = t + DAY * rng.range(0.8, 1.6); ai.warPop = k.pop;
        setRelation(sim, r, 'war', `${r.name} has declared war on ${city}. Their heralds broke a spear on the boundary stone.`, 'bad');
      } else if (r.attitude >= 76 && ai.trades >= 3) setRelation(sim, r, 'ally', `${r.name} and ${city} have sworn friendship over a shared altar.`, 'good');
      else if (r.attitude <= -42 && t >= ai.raidT && civ.age >= 1 && rng.chance(days * 0.5 * (0.4 + threat))) {
        if (launchRaid(sim, r, {})) { ai.raidT = t + DAY * rng.range(5, 9); r.attitude += 8; } else ai.raidT = t + DAY;
      } else if (ai.grudge && t >= ai.raidT) { ai.grudge = false; if (launchRaid(sim, r, {})) ai.raidT = t + DAY * rng.range(5, 9); }
      else if (r.attitude < -8 && t >= ai.demandT && civ.age >= 1 && k.pop >= 20) {
        const might = k.soldiers * 1.6 + Math.max(num(civ.stats.defense), k.defenseFx) * 0.12 + 2;
        if (r.strength > might * 1.4 && rng.chance(days * 0.35)) {
          ai.demandT = t + DAY * rng.range(9, 15);
          if (sendCaravan(sim, r, 'envoy') && mayLog(sim, 'envoy:' + r.id, DAY * 12)) log(sim, turn(r.ai, 'envoyTold', [
            `Envoys are on the road from ${r.name}: the ${T.word} town means to demand tribute of ${city}.`,
            `${r.name} sends its envoys again, with spears behind them. They will ask ${city} for grain.`,
            `Riders from ${r.name} are coming with a tally-stick: the ${T.word} town wants its tribute from ${city}.`,
            `Once more the envoys of ${r.name} are on the road to ${city}, and once more they will not ask politely.`]), 'info', r.x, r.z);
        }
      }
      break;
    case 'war':
      if (r.attitude >= -30 || r.pop < 12 || t - ai.warT > DAY * 14 || k.pop < Math.max(30, num(ai.warPop) * 0.6)) {
        // wars end: from weariness, or because a beaten city has nothing left worth the march
        const beaten = k.pop < Math.max(30, num(ai.warPop) * 0.6) && r.attitude < -30 && r.pop >= 12;
        r.attitude = Math.max(r.attitude, -22);
        ai.truceT = t + DAY * rng.range(14, 22);
        setRelation(sim, r, 'peace', beaten ? `${r.name} calls its spears home: ${city} is beaten, and there is nothing left there worth the march.` : `${r.name} has had its fill of war. An uneasy peace returns.`, 'good');
      } else if (t >= ai.raidT) { launchRaid(sim, r, { war: true }); ai.raidT = t + DAY * rng.range(4, 7); }
      else if (t >= ai.sackT && k.soldiers > r.strength * 1.5 && rng.chance(days * 0.25)) {
        // the city's spearmen strike back at the enemy town
        ai.sackT = t + DAY * 4;
        const mine = []; standing(st, r, mine);
        const b = mine.length ? rng.pick(mine) : null;
        if (b) { if (!igniteBuilding(sim, b, 0.6)) destroyBuilding(sim, b, 'war'); r.pop *= 0.92; r.attitude += 6; log(sim, `The spearmen of ${city} burn the outer houses of ${r.name}.`, 'info', b.x, b.z); }
      }
      break;
    case 'ally':
      if (r.attitude < 40) setRelation(sim, r, 'peace', `The friendship between ${r.name} and ${city} has cooled.`, 'info');
      else if (t >= ai.aidT && k.pop > 0 && num(civ.res.food) < k.pop * 1.2) { ai.aidT = t + DAY * 4; sendCaravan(sim, r, 'aid'); }
      break;
    case 'vassal':
      r.attitude = Math.max(r.attitude, 5);
      if (ai.dread < T.courage * 0.25 && rng.chance(days * 0.2)) { r.attitude = Math.min(r.attitude, -15); setRelation(sim, r, 'peace', `${r.name} has stopped sending tribute. The fear has worn off.`, 'info'); }
      break;
    default:
  }
  // caravans
  if (t >= ai.tradeT && k.pop >= 8 && !anyRaid(st) && (r.relation === 'vassal' || r.relation === 'ally' || (r.relation === 'peace' && r.attitude >= 10))) {
    ai.tradeT = t + DAY * rng.range(4, 7) / clamp(civMod(st, 'trade'), 0.5, 3);
    sendCaravan(sim, r, r.relation === 'vassal' ? 'tribute' : 'trade');
  }
}

/** The god did something at or near a rival town. */
function onDeed(sim, d) {
  const st = sim.state;
  if (!st || !d || !(d.x === d.x)) return;
  const wr = WRATH[d.type] || 0, gr = d.good === false ? 0 : GRACE[d.type] || 0;
  const mag = clamp(Math.sqrt(Math.abs(num(d.amount, 1)) || 1), 0.5, 4), reach = num(d.r, 20) + 150;
  if (wr > 0) frightenRaids(sim, d.x, d.z, num(d.r, 20), d.type === 'terror' ? 4 : 0.5 * mag);
  for (const r of st.rivals) {
    if (!r.alive || d2(r.x, r.z, d.x, d.z) > reach * reach) continue;
    const ai = r.ai, T = TEMPER[ai.temper] || TEMPER.proud, city = st.civ.name || 'the city';
    if (gr > 0 && d.good !== false) {
      ai.favour = num(ai.favour) + gr * mag;
      r.attitude = clamp(r.attitude + 5 * gr * mag, -100, 100);
      if (num(ai.blessDay, -9) !== st.time.day) { ai.blessDay = st.time.day; log(sim, `The folk of ${r.name} whisper that the god of ${city} has walked their fields. They speak more warmly of your people.`, 'divine', r.x, r.z); }
      if (r.relation === 'war' && r.attitude > -30) setRelation(sim, r, 'peace', `${r.name} lays down its spears: they will not fight the people of a god who feeds them.`, 'good');
    } else if (wr > 0) {
      r.pop = Math.max(0, r.pop - clamp(r.pop * 0.05 * wr * mag, 1, r.pop * 0.3));
      ai.dread = num(ai.dread) + wr * mag;
      if (ai.dread < T.courage) {
        r.attitude = clamp(r.attitude - 9 * wr * mag, -100, 100);
        if (num(ai.rageDay, -9) !== st.time.day) { ai.rageDay = st.time.day; log(sim, `${r.name} buries its dead and blames ${city}, whose god did this.`, 'bad', r.x, r.z); }
      } else if (r.relation !== 'vassal') {
        r.attitude = Math.max(r.attitude, 8);
        setRelation(sim, r, 'vassal', `${r.name} sends earth and water to ${city}: they will pay tribute rather than be struck again.`, 'divine');
        ai.tradeT = Math.min(ai.tradeT, st.time.t + DAY * 0.5);
      }
    }
  }
}

function adjustRival(sim, id, o) {
  const r = rivalById(sim.state, id);
  if (!r || !o) return null;
  if (typeof o.attitude === 'number') r.attitude = clamp(r.attitude + o.attitude, -100, 100);
  if (typeof o.pop === 'number') r.pop = Math.max(0, r.pop + o.pop);
  if (o.relation && r.alive) {
    if (o.relation === 'destroyed') destroyRival(sim, r);
    else { if (o.relation === 'war') { r.ai.warT = sim.state.time.t; r.ai.raidT = sim.state.time.t + DAY; r.ai.warPop = 0; r.attitude = Math.min(r.attitude, -70); } r.relation = o.relation; }
  }
  return r;
}

/** The most hostile living rival that could field a raid (for the threats director), or null. */
export function angriestRival(state) {
  let best = null;
  for (const r of state.rivals) if (r.alive && r.relation !== 'ally' && r.relation !== 'vassal' && r.pop >= 10 && (!best || r.attitude < best.attitude)) best = r;
  return best;
}

export const rivalsSystem = {
  id: 'living-rivals',
  init(sim) {
    sim.api.rivalById = (id) => (sim.state ? rivalById(sim.state, id) : null);
    sim.api.adjustRival = (id, o) => adjustRival(sim, id, o);
    sim.api.swayRaids = (x, z, r, spell) => (sim.state ? swayRaids(sim, x, z, r, spell || {}) : 0);
    sim.events.on('deed', (d) => onDeed(sim, d));
    sim.events.on('person:died', (e) => {
      const p = e && e.p, st = sim.state;
      if (!p || !st || p.civId === 0) return;
      if (p.role === 'raider' && p.party) { raiderDied(sim, p, !!e.byGod); return; }
      const r = rivalById(st, p.civId);
      if (!r || !r.alive) return;
      r.pop = Math.max(0, r.pop - 1);
      if (e.byGod) { r.ai.dread = num(r.ai.dread) + 0.4; if (r.ai.dread < (TEMPER[r.ai.temper] || TEMPER.proud).courage) r.attitude = clamp(r.attitude - 4, -100, 100); }
    });
  },
  newGame(sim) {
    living(sim.state);
    foundAll(sim);
  },
  afterLoad(sim) { living(sim.state); },
  step(sim, dt) {
    const st = sim.state, t = st.time.t, R = st.rivals, L = living(st);
    const ix = foreignIndex(sim);
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      if (!r.ai) r.ai = { temper: 'proud', isle: false, built: 0, lastStand: 0, queue: [], siteId: 0, buildT: 0, ageProg: 0, dread: 0, favour: 0, trades: 0, tradeT: t + DAY * 3, raidT: t + DAY * 8, demandT: t + DAY * 10, aidT: 0, warT: 0, folkT: 0, tickT: t, sackT: 0, repairT: 0, route: 0, routeT: -1e9 };
      const folk = ix.towns.get(r.id);
      if (folk) stepFolk(sim, r, folk, dt);
      if (t < r.ai.tickT) continue;
      const el = clamp(t - num(r.ai.lastT, t - 5), 0, 30);
      r.ai.lastT = t; r.ai.tickT = t + 5;
      if (!r.alive) continue;
      tickRival(sim, r, el, census(sim));
      if (r.alive) tendFolk(sim, r, folk || NONE);
    }
    stepParties(sim, dt);
    // the war flag: a war-band abroad or a declared war
    if (t >= num(L.warFlagT)) {
      L.warFlagT = t + 2;
      let war = !!raidNear(sim);
      if (!war) for (let i = 0; i < R.length; i++) if (R[i].alive && R[i].relation === 'war') war = true;
      st.civ.atWar = war;
    }
  },
};
const NONE = [];
