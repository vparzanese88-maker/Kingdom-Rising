// LIVING WORLD — PRAYERS: mortals petition the god for needs that really exist in the simulation.
// A prayer is tied to a place and a person. It is ANSWERED when a matching 'deed' lands near it (or anywhere, for
// deeds that cover the whole land) before it expires; ignored prayers expire, costing a little faith and feeding hubris.
// At most MAX_OPEN are open at once. Nothing here limits the god: prayers are requests, never gates.
//
// Events emitted: 'prayer:new' {prayer} · 'prayer:answered' {prayer} · 'prayer:expired' {prayer, lapsed}
//   (lapsed = the need went away by itself; no penalty)
import { newId } from '../state.js';
import { living, DAY, clamp, clamp100, num, d2, fill, fresh } from './util.js';
import { log, urge } from './compat.js';
import { census } from './census.js';
import { raidNear } from './raids.js';
import { adjustFaith, addHubris } from './faith.js';
import { PRAYERS, PRAYER_ANSWERED, PRAYER_ANSWERED_LATE, PRAYER_IGNORED, SIGN_DREAD, vars } from './texts.js';

const MAX_OPEN = 8;
/**
 * Which deed types answer which prayer (generous on purpose). '*' = any deed the petitioner can see. A deed that
 * lists the prayers it answers itself (`deed.answers`) is believed as well.
 */
const ANSWERS = {
  rain: { rain: 1, storm: 1, water: 1, weather: 1, flood: 1 },
  heal: { heal: 1, bless: 1, resurrect: 1, water: 1 },
  food: { food: 1, bless: 1, grow: 1 },
  protect: { protect: 1, smite: 1, terror: 1, creature: 1, quake: 1, fire: 1, transform: 1, flood: 1, wave: 1, banish: 1, fury: 1, fog: 1, summon: 1, meteor: 1 },
  fire: { fire: 1, hearth: 1, bless: 1, clear: 1, weather: 1 },
  sign: { '*': 1 },
  mercy: { heal: 1, bless: 1, food: 1, protect: 1, rain: 1, resurrect: 1, sign: 1, build: 1, hearth: 1, clear: 1, water: 1 },
  victory: { protect: 1, bless: 1, smite: 1, creature: 1, terror: 1, sign: 1, fury: 1 },
  child: { bless: 1, resurrect: 1, heal: 1, child: 1 },
  calm: { heal: 1, bless: 1, sign: 1, protect: 1, weather: 1, clear: 1, hearth: 1 },
};
/**
 * The powers that plainly answer each kind of prayer (a hint for the UI: "Answered by: …"). Every one of them emits a
 * deed ANSWERS accepts for that kind when cast near the petitioner (tests/unit/living-prayers.test.js casts each).
 * Many other deeds answer too (ANSWERS is generous); these are the ones worth naming. Signatures are listed only for
 * the god who owns them (prayerAnswers filters what the god cannot cast at all).
 */
export const PRAYER_POWERS = {
  rain: ['rain', 'spring', 'storm'],
  heal: ['heal', 'spring', 'resurrect', 'sig_apollo', 'sig_hera', 'golden_age'],
  food: ['harvest', 'herd', 'sea_bounty', 'forest', 'sig_demeter', 'sig_hermes', 'golden_age'],
  protect: ['lightning', 'terror', 'fog', 'fury', 'banish', 'summon_centaur', 'sig_athena', 'sig_artemis', 'sig_zeus'],
  fire: ['hearth', 'clear'],
  sign: ['manifest', 'rainbow', 'monument', 'lightning', 'heal', 'rain'],
  mercy: ['heal', 'harvest', 'rain', 'clear', 'hearth', 'sig_hera', 'sig_athena'],
  victory: ['fury', 'lightning', 'terror', 'sig_artemis'],
  child: ['fertility', 'heal', 'resurrect', 'sig_hera', 'sig_aphrodite'],
  calm: ['heal', 'clear', 'rainbow', 'hearth', 'sig_hera', 'sig_aphrodite'],
};
/**
 * The powers that would answer a prayer (or a prayer kind), the ones the god knows first: [{powerId, known}], at most
 * `max`. A power the god can never cast (another god's signature) is left out.
 */
export function prayerAnswers(sim, prayer, max = 6) {
  const kind = typeof prayer === 'string' ? prayer : prayer && prayer.kind;
  const ids = PRAYER_POWERS[kind] || [];
  const st = sim.state, god = st && st.god, unlocked = (god && god.unlocked) || {};
  const out = [];
  for (const id of ids) {
    const known = !!unlocked[id];
    if (!known && id.startsWith('sig_')) continue;
    out.push({ powerId: id, known });
  }
  out.sort((a, b) => (b.known ? 1 : 0) - (a.known ? 1 : 0));
  return out.slice(0, max);
}
const isCitizen = (p) => p.civId === 0 && !p.shape && p.age >= 12;

function pickPerson(sim, pred, near) {
  // a petitioner: prefer someone matching `pred`, near `near` when given
  const st = sim.state, P = st.people, rng = sim.rng;
  let best = null, n = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (!p.alive || !isCitizen(p) || (pred && !pred(p))) continue;
    if (near) { if (!best || d2(p.x, p.z, near.x, near.z) < d2(best.x, best.z, near.x, near.z)) best = p; }
    else if (rng.next() < 1 / ++n) best = p;          // reservoir sample
  }
  return best;
}

/** What do the people need right now? Returns [{kind, sub?, urgency, who?, near?}] sorted by urgency. */
function needs(sim, k, L) {
  const st = sim.state, civ = st.civ, w = st.weather, t = st.time.t, F = L.faith, out = [];
  const s = civ.stats, pop = k.pop;
  // fire in the city
  if (k.burning > 0) out.push({ kind: 'rain', sub: 'rain_fire', urgency: 3 + k.burning, near: k.burningList[0] });
  // raiders / monsters / beasts
  const raid = raidNear(sim);
  let monster = null;
  for (const c of st.creatures) if (c.alive && c.stance === 'ravage' && c.owner !== 'god' && d2(c.x, c.z, civ.center.x, civ.center.z) < (num(civ.radius, 60) + 320) ** 2) { monster = c; break; }
  let pack = null;
  for (const h of L.herds) if (h.mode === 'raid' && h.n) { pack = h; break; }
  if (raid || monster || pack) {
    const src = raid || monster || { x: pack.cx, z: pack.cz };
    out.push({ kind: 'protect', urgency: 4, near: src });
    if (raid && k.soldiers > 0) out.push({ kind: 'victory', urgency: 2.5, who: (p) => p.role === 'soldier' });
  }
  // sickness and wounds
  if (k.sick >= Math.max(2, pop * 0.04) || k.hurt >= Math.max(3, pop * 0.1)) out.push({ kind: 'heal', urgency: 2 + (k.sick + k.hurt) / Math.max(4, pop * 0.1), who: (p) => p.sick > 0 || p.health < 45 });
  // hunger
  const perCap = num(civ.res.food) / Math.max(1, pop);
  if (perCap < 1.5 || k.hunger > 60) out.push({ kind: 'food', urgency: 2 + (k.hunger > 60 ? 1.5 : 0) + (perCap < 0.5 ? 1 : 0) });
  // drought / wilting crops
  const dry = num(w.drought) > 0.4 || w.kind === 'drought' || L.director.active.drought > t;
  if (dry && !(num(w.rain) > 0.2)) out.push({ kind: 'rain', urgency: 2.2, who: (p) => p.role === 'farmer' || p.role === 'herder', near: k.farms[0] });
  // hard winter
  if (st.time.season === 3 && (num(w.temp, 10) < 0 || num(w.snowCover) > 0.45 || L.director.active.winter > t)) out.push({ kind: 'fire', urgency: 1.8 + (L.director.active.winter > t ? 1 : 0), who: (p) => p.age > 50 });
  // after wrath
  if (t - F.lastWrathT < DAY * 1.5 && F.wrathHeat > 1.2 && k.fear > 35) out.push({ kind: 'mercy', urgency: 2 + F.wrathHeat * 0.3, near: { x: F.wrathX, z: F.wrathZ } });
  // panic
  if (k.fear > 62) out.push({ kind: 'calm', urgency: 1.6 + (k.fear - 62) / 15, who: (p) => p.fear > 60 });
  // doubt
  if (k.faith < 30 && num(s.hubris) < 60 && pop >= 6) out.push({ kind: 'sign', urgency: 0.6 + (30 - k.faith) / 40 });
  // few children
  if (pop >= 10 && k.children < pop * 0.12 && (!k.housing || pop < k.housing * 1.05)) out.push({ kind: 'child', urgency: 1.1, who: (p) => p.age >= 18 && p.age < 45 });
  out.sort((a, b) => b.urgency - a.urgency);
  return out;
}

function stillNeeded(sim, pr, k, L) {
  const st = sim.state, w = st.weather, t = st.time.t;
  switch (pr.kind) {
    case 'rain': return pr.sub === 'rain_fire' ? k.burning > 0 : !(num(w.rain) > 0.25 || w.kind === 'rain' || w.kind === 'storm');
    case 'heal': return k.sick + k.hurt > 0;
    case 'food': return num(st.civ.res.food) / Math.max(1, k.pop) < 2.5 || k.hunger > 55;
    case 'protect': case 'victory': return !!raidNear(sim) || st.creatures.some((c) => c.alive && c.stance === 'ravage' && c.owner !== 'god') || L.herds.some((h) => h.mode === 'raid' && h.n);
    case 'fire': return st.time.season === 3;
    case 'calm': return k.fear > 45;
    case 'mercy': return t - L.faith.lastWrathT < DAY * 3;
    default: return true;
  }
}

function open(sim, need, L) {
  const st = sim.state, rng = sim.rng, t = st.time.t;
  const p = pickPerson(sim, need.who, need.near) || pickPerson(sim, null, need.near);
  if (!p) return null;
  const bank = PRAYERS[need.sub || need.kind] || PRAYERS[need.kind];
  const prayer = { id: newId(st), kind: need.kind, x: p.x, z: p.z, personId: p.id, t0: t, expires: t + DAY * rng.range(1.1, 1.9) / clamp(need.urgency / 3, 0.8, 1.6),
    text: fill(rng.pick(bank), vars(sim)), answered: false };
  if (p.name) prayer.name = p.name;      // (kept on the prayer, so the answer can name them even if they are gone)
  if (need.sub) prayer.sub = need.sub;
  st.prayers.push(prayer);
  L.prayers.last[need.sub || need.kind] = t;
  if (!p.urge) urge(st, p, 'pray', rng.range(14, 22));
  sim.events.emit('prayer:new', { prayer });
  return prayer;
}

function answer(sim, pr, deed) {
  const st = sim.state, rng = sim.rng, god = st.god, L = living(st);
  if (pr.answered) return;
  pr.answered = true;
  pr.expires = st.time.t + 10;                           // lingers a moment so the answer can be seen, then is cleared
  // a plea for a sign met by a deed of wrath: they believe now — in dread, not in joy
  if (pr.kind === 'sign' && deed && deed.good === false) { answerInDread(sim, pr, deed); return; }
  const rank = num(god.aspects && god.aspects.answering_god, 0), boost = 1 + 0.3 * rank;
  adjustFaith(sim, { x: pr.x, z: pr.z, r: 85 }, 9 * boost, -4);
  adjustFaith(sim, null, 1.6 * boost, -0.5);
  god.deeds.prayersAnswered = num(god.deeds.prayersAnswered) + 1;
  L.faith.graceHeat += 1.2; L.faith.lastDeedT = st.time.t;
  addHubris(st, -2);
  const who = st.people.find((p) => p.id === pr.personId && p.alive);
  if (who) { who.faith = clamp100(num(who.faith, 30) + 20); who.fear = Math.max(0, num(who.fear) - 15); urge(st, who, 'cheer', rng.range(8, 12)); }
  if (sim.api.awardXp) sim.api.awardXp('grace', Math.round((14 + st.civ.age * 5) * boost), 'Answered a prayer', pr.x, pr.z);
  // a petitioner who has died since praying is not 'at the shrine, laughing': the answer is told of them, not by them
  if (who) log(sim, fill(fresh(sim, PRAYER_ANSWERED), { ...vars(sim), name: who.name || 'a mortal' }), 'divine', pr.x, pr.z);
  else if (pr.name) log(sim, fill(fresh(sim, PRAYER_ANSWERED_LATE), { ...vars(sim), name: pr.name }), 'divine', pr.x, pr.z);
  else log(sim, fill(PRAYER_ANSWERED[PRAYER_ANSWERED.length - 1], vars(sim)), 'divine', pr.x, pr.z);
  sim.events.emit('prayer:answered', { prayer: pr, deed: deed || null });
}

function answerInDread(sim, pr, deed) {
  const st = sim.state, rng = sim.rng, god = st.god, L = living(st);
  pr.dread = true;
  adjustFaith(sim, { x: pr.x, z: pr.z, r: 85 }, 4, 18);
  adjustFaith(sim, null, 0.5, 3);
  god.deeds.signsOfWrath = num(god.deeds.signsOfWrath) + 1;
  L.faith.lastDeedT = st.time.t;
  addHubris(st, -3);                                     // no one in the agora is mocking the god this evening
  const who = st.people.find((p) => p.id === pr.personId && p.alive);
  if (who) { who.faith = clamp100(num(who.faith, 30) + 10); who.fear = clamp100(num(who.fear) + 30); urge(st, who, 'cower', rng.range(8, 14)); }
  if (sim.api.awardXp) sim.api.awardXp('wrath', Math.round(6 + st.civ.age * 2), 'A sign of wrath', pr.x, pr.z);
  log(sim, fill(fresh(sim, SIGN_DREAD), { ...vars(sim), name: (who && who.name) || pr.name || 'a mortal' }), 'bad', pr.x, pr.z);
  sim.events.emit('prayer:answered', { prayer: pr, deed: deed || null });
}

function expire(sim, pr, k, L) {
  const st = sim.state, rng = sim.rng;
  const lapsed = !stillNeeded(sim, pr, k, L);
  if (!lapsed) {
    adjustFaith(sim, { x: pr.x, z: pr.z, r: 40 }, -1.5, 0);
    const who = st.people.find((p) => p.id === pr.personId && p.alive);
    if (who) who.faith = clamp100(num(who.faith, 30) - 8);
    addHubris(st, 1.5);
    st.god.deeds.prayersIgnored = num(st.god.deeds.prayersIgnored) + 1;
    if (rng.chance(0.35) && who) log(sim, fill(fresh(sim, PRAYER_IGNORED), { ...vars(sim), name: who.name || 'a mortal' }), 'info', pr.x, pr.z);
  }
  sim.events.emit('prayer:expired', { prayer: pr, lapsed });
}

function onDeed(sim, d) {
  const st = sim.state;
  if (!st || !d || !st.prayers.length) return;
  const global = !(d.x === d.x) || !(d.z === d.z) || !(d.r > 0) || d.r >= 900;
  for (let i = 0; i < st.prayers.length; i++) {
    const pr = st.prayers[i];
    if (pr.answered) continue;
    const map = ANSWERS[pr.kind];
    if (!map) continue;
    const listed = Array.isArray(d.answers) && d.answers.indexOf(pr.kind) >= 0;
    if (!listed && !(map[d.type] || (map['*'] && !d.passive))) continue;
    if (pr.kind === 'fire' && !map[d.type]) continue;      // they ask for warmth: rain on a burning roof is no answer
    if (d.good === false && pr.kind !== 'protect' && pr.kind !== 'victory' && pr.kind !== 'sign' && pr.kind !== 'fire' && pr.kind !== 'rain') continue;
    if (!global) {
      const reach = num(d.r, 20) + (pr.kind === 'protect' || pr.kind === 'victory' ? 260 : 90);
      if (d2(pr.x, pr.z, d.x, d.z) > reach * reach) continue;
    }
    answer(sim, pr, d);
  }
}

export const prayerSystem = {
  id: 'living-prayers',
  init(sim) {
    sim.events.on('deed', (d) => onDeed(sim, d));
    /** The powers that would answer a prayer, known ones first: [{powerId, known}] (a hint for the prayer tooltip). */
    sim.api.prayerAnswers = (prayer, max) => (sim.state ? prayerAnswers(sim, prayer, max) : []);
  },
  newGame(sim) { living(sim.state).prayers.nextT = sim.state.time.t + DAY * 0.6; },
  afterLoad(sim) { living(sim.state); },
  step(sim) {
    const st = sim.state, L = living(st), A = L.prayers, t = st.time.t;
    if (t < num(A.tickT)) return;
    A.tickT = t + 1;
    const PR = st.prayers;
    let k = null;
    // a people that is gone prays no more: what was still open lapses without a word
    if (!st.civ.alive) {
      for (let i = PR.length - 1; i >= 0; i--) { const pr = PR[i]; PR.splice(i, 1); if (!pr.answered) sim.events.emit('prayer:expired', { prayer: pr, lapsed: true }); }
      return;
    }
    // an epiphany, or the god seen stepping out of a beast's shape, answers those who asked for a sign
    const F = L.faith;
    for (let i = PR.length - 1; i >= 0; i--) {
      const pr = PR[i];
      if (!pr.answered && pr.kind === 'sign' && t - num(F.manifestT, -1e9) < 2 && (st.god.manifest || d2(pr.x, pr.z, num(F.signX), num(F.signZ)) < 120 * 120)) answer(sim, pr, null);
      if (!pr.answered && pr.kind === 'sign' && t - num(F.aweT, -1e9) < 1.5 && d2(pr.x, pr.z, num(F.aweX), num(F.aweZ)) < 30 * 30) answer(sim, pr, null);
      if (t >= pr.expires) {
        if (!pr.answered) { k = k || census(sim); expire(sim, pr, k, L); }
        PR.splice(i, 1);
      }
    }
    if (!st.civ.alive || t < A.nextT) return;
    k = k || census(sim);
    if (!k.pop) { A.nextT = t + 10; return; }
    let openN = 0; for (let i = 0; i < PR.length; i++) if (!PR[i].answered) openN++;
    A.nextT = t + sim.rng.range(7, 13);
    if (openN >= MAX_OPEN) return;
    const list = needs(sim, k, L);
    for (const need of list) {
      const key = need.sub || need.kind;
      if (PR.some((p) => !p.answered && (p.sub || p.kind) === key)) continue;                // one open prayer per need
      const gap = DAY * clamp(2.6 - need.urgency * 0.45, 0.5, 2.4);                           // urgent needs are voiced again sooner
      if (t - num(A.last[key], -1e9) < gap) continue;
      if (open(sim, need, L)) break;
    }
  },
};
