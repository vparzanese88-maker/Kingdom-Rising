// Civ core · stock and flow: eating, storage and spoilage, the daily round of marriages, births and newcomers,
// and civ.stats (refreshed every sim second). PURE JS.
import { heightAt } from '../world.js';
import { ctxOf, defOf, lists, modOf, bonusOf, personById, learnRate, DAY, fin } from './ctx.js';
import { spawnPerson, logEvent } from './core.js';
import { walkGrid, NN, NC } from './nav.js';
import { WORLD } from '../world.js';
import { townRadius } from './plan.js';
import { mayLog } from '../living/util.js';

export const POP_CAP = 960;
/** What the tools, fields and roads of each age can carry: growth slows to a stop as the city nears it. */
export const AGE_CAPACITY = [34, 98, 212, 368, 525, 900];
const EAT_ADULT = 1.0, EAT_CHILD = 0.5;   // food per day
/** Families grow smaller as the city grows greater: each age's share of the founding birth rate (this sets the pace of the ages). */
const BIRTH_PACE = [0.75, 0.5, 0.27, 0.21, 0.17, 0.15];
/** …and fewer strangers walk all the way to a great city than drift into a village (share of the newcomer chance). */
const NEWCOMER_PACE = [1, 1, 0.85, 0.7, 0.6, 0.6];

/** Once per sim second: mods upkeep, feeding, spoilage, stats and the values the people loop reads. */
export function stepEconomy(sim, dt) {
  const st = sim.state, civ = st.civ, ctx = ctxOf(sim), L = lists(sim), res = civ.res, t = st.time.t;
  for (const k in civ.mods) { const m = civ.mods[k]; if (!m || m.until < t) delete civ.mods[k]; }
  for (const k in res) if (!Number.isFinite(res[k]) || res[k] < 0) res[k] = 0;

  // census
  let pop = 0, adults = 0, children = 0, soldiers = 0, sick = 0, homeless = 0, faith = 0, fear = 0, hunger = 0, health = 0, need = 0;
  const people = st.people;
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    // a fallen people counts no one, not even those it left standing in stone
    if (p.civId !== 0 || !p.alive || !civ.alive) continue;
    pop++;
    if (p.age < 14) { children++; need += EAT_CHILD; } else { adults++; need += p.shape === 'stone' || p.shape === 'tree' ? 0 : EAT_ADULT; }
    if (p.role === 'soldier') soldiers++;
    if (p.sick > 0) sick++;
    if (p.homeId == null) homeless++;
    faith += fin(p.faith); fear += fin(p.fear); hunger += fin(p.hunger); health += fin(p.health);
  }
  // eating
  const want = need * modOf(st, 'hunger') * dt / DAY;
  const eaten = Math.min(res.food, want);
  res.food -= eaten;
  ctx.fed = want > 0 ? eaten / want : 1;
  if (ctx.fed > 0.999) ctx.fed = 1;
  // storage and spoilage
  let storage = 100, fxHappy = 0, fxHealth = 0, fxDef = 0, housing = 0, fxKnow = 0;
  for (const b of L.active) {
    if (b.data.show) continue;
    const fx = defOf(b).fx;
    if (fx) { storage += fx.storage || 0; fxHappy += fx.happiness || 0; fxHealth += fx.health || 0; fxDef += fx.defense || 0; fxKnow += fx.knowledge || 0; }
  }
  for (const b of st.buildings) { if (b.civId !== 0 || b.status === 'ruin' || b.data.show) continue; const d = defOf(b); if (d.housing && (b.progress >= 1 || b.data.up)) housing += d.housing; }
  civ.storage = storage;
  if (fxKnow > 0 && pop > 0) res.knowledge += fxKnow * bonusOf(st, 'knowledge') * modOf(st, 'knowledge') * learnRate(st) * dt / DAY;
  res.food -= res.food * 0.012 * dt / DAY;
  if (res.food > storage) res.food -= (res.food - storage) * 0.3 * dt / DAY;

  // production rate (rolling) → net food per day
  ctx.prodT += dt;
  if (ctx.prodT >= 12) { const rate = ctx.prodAcc.food * DAY / ctx.prodT; ctx.foodRate = ctx.foodRate ? ctx.foodRate * 0.6 + rate * 0.4 : rate; ctx.prodAcc.food = 0; ctx.prodT = 0; }

  const s = civ.stats, n = pop || 1;
  s.pop = pop; s.adults = adults; s.children = children; s.housing = housing; s.soldiers = soldiers; s.sick = sick;
  s.faith = pop ? faith / n : s.faith; s.fear = pop ? fear / n : s.fear;
  s.peakPop = Math.max(s.peakPop || 0, pop);
  s.foodPerDay = Math.round((ctx.foodRate - need * modOf(st, 'hunger')) * 10) / 10;
  s.defense = Math.round((fxDef + soldiers * 3) * modOf(st, 'defense'));
  const avgHunger = hunger / n, avgHealth = pop ? health / n : 0;
  const amen = 45 * (1 - Math.exp(-fxHappy / (18 + pop * 0.12)));
  // civ.stats.happiness has ONE writer — this line. The living world contributes its share (grief, festivals, burning roofs,
  // the malaise of the godless, a hard winter) as the additive term civ.flags.moodShift, which it alone writes.
  s.happiness = pop ? Math.max(0, Math.min(100, 47 + amen - Math.max(0, avgHunger - 30) * 0.55 - (homeless / n) * 25 - (fear / n) * 0.22 - (sick / n) * 30 + (faith / n) * 0.08 - (civ.atWar ? 5 : 0) + fin(civ.flags.moodShift))) : 0;
  s.health = pop ? Math.max(0, Math.min(100, avgHealth * 0.85 + 15 * (1 - sick / n) + Math.min(8, fxHealth * 0.12) - 8)) : 0;
  if (!Number.isFinite(s.hubris)) s.hubris = 0;

  ctx.healRate = modOf(st, 'health') * bonusOf(st, 'health') * (1 + Math.min(1.5, fxHealth / (20 + pop * 0.15)));
  ctx.speedMod = Math.max(0.2, Math.min(3, modOf(st, 'speed')));
  ctx.fires = L.burning;
  ctx.fireCrew.clear();
  ctx.homeless = homeless;
}

function pairUp(sim) {
  const st = sim.state, men = [], women = [];
  for (const p of st.people) {
    if (p.civId !== 0 || !p.alive || p.shape || p.age < 16 || p.age > 55) continue;
    if (p.spouse) { const s = personById(sim, p.spouse); if (s && s.alive) continue; p.spouse = null; }
    (p.sex === 'm' ? men : women).push(p);
  }
  men.sort((a, b) => a.age - b.age || a.id - b.id); women.sort((a, b) => a.age - b.age || a.id - b.id);
  const n = Math.min(men.length, women.length);
  for (let i = 0; i < n; i++) {
    const m = men[i], w = women[i];
    if (Math.abs(m.age - w.age) > 22 || (m.out || 0) !== (w.out || 0)) continue;
    m.spouse = w.id; w.spouse = m.id;
    // one roof
    if (m.homeId && !w.homeId) w.homeId = m.homeId; else if (w.homeId && m.homeId !== w.homeId) m.homeId = w.homeId;
  }
}

/** A reachable spot some way outside the town where newcomers appear. */
function arrivalPoint(sim) {
  const st = sim.state, wk = walkGrid(sim), rng = sim.rng, sea = st.world.seaLevel;
  const lo = townRadius(sim) + 130, hi = lo + 260;
  for (let i = 0; i < 80; i++) {
    const gi = (rng.next() * NN * NN) | 0, c = wk.cost[gi];
    if (c < lo || c > hi || wk.h[gi] < sea + 0.5) continue;
    return { x: ((gi % NN) + 0.5) * NC - WORLD.HALF, z: (((gi / NN) | 0) + 0.5) * NC - WORLD.HALF };
  }
  const c = st.civ.center, a = rng.range(0, 6.283);
  const x = c.x + Math.cos(a) * 60, z = c.z + Math.sin(a) * 60;
  return heightAt(st.world, x, z) > sea ? { x, z } : { x: c.x, z: c.z };
}

/** How the chronicle tells of m newcomers (the k-th such telling: the lines take turns). */
export function newcomerLine(m, city, k) {
  const one = [`A wanderer has come to live in ${city}.`, `A stranger with a bundle on a stick asked for a roof in ${city}, and was given one.`,
    `A lone traveller has decided to stay in ${city}.`];
  const few = [`${m} wanderers have come to settle in ${city}.`, `A family of ${m} came down the road with all they own on a donkey, and stayed in ${city}.`,
    `${m} strangers asked for room in ${city}, and were found it.`, `${m} more mouths, and ${m} more pairs of hands: wanderers have settled in ${city}.`];
  const many = [`${m} newcomers have settled in ${city} of late, drawn by its full granaries.`, `Word of ${city} has spread: ${m} settlers have come in from the hills since it was last told.`,
    `The roads into ${city} are busy. ${m} newcomers have made their homes there of late.`, `${city} grows by strangers as well as by births: ${m} have come to stay of late.`];
  const bank = m === 1 ? one : m <= 4 ? few : many;
  return bank[Math.max(0, k - 1) % bank.length];
}

/** Once per sim day: marriages, births, newcomers. */
export function dailyPeople(sim) {
  const st = sim.state, civ = st.civ, rng = sim.rng, s = civ.stats;
  if (!civ.alive) return;
  pairUp(sim);
  const pop = s.pop, free = s.housing - pop, food = civ.res.food;
  if (pop <= 0) return;
  const housingF = free > 0 ? 1 : free > -pop * 0.15 ? 0.35 : 0.08;
  const foodF = food > pop * 1.6 ? 1 : food > pop * 0.6 ? 0.55 : 0.12;
  const cap = Math.min(POP_CAP, AGE_CAPACITY[civ.age] || POP_CAP);
  const crowd = Math.max(0, Math.min(1, (cap - pop) / (cap * 0.22)));
  const base = 0.105 * (BIRTH_PACE[civ.age] || 0.22) * bonusOf(st, 'births') * modOf(st, 'births') * housingF * foodF * Math.max(0.05, crowd) * (0.6 + s.happiness / 125);
  let born = 0;
  const mothers = [];
  for (const p of st.people) if (p.civId === 0 && p.alive && p.sex === 'f' && !p.shape && p.age >= 16 && p.age <= 42 && p.spouse && p.hunger < 75 && !(p.sick > 0)) mothers.push(p);
  for (const m of mothers) {
    const f = personById(sim, m.spouse);
    if (!f || !f.alive) continue;
    if (!rng.chance(base)) continue;
    const sex = rng.chance(0.5) ? 'm' : 'f';
    const baby = spawnPerson(sim, { x: m.x + rng.range(-1, 1), z: m.z + rng.range(-1, 1), age: 0, sex, homeId: m.homeId, out: m.out || 0, look: { skin: rng.chance(0.5) ? m.look.skin : f.look.skin, hair: rng.chance(0.5) ? m.look.hair : f.look.hair } });
    baby.hunger = 10; baby.faith = (m.faith + f.faith) / 2;
    born++;
  }
  if (born) { s.births = (s.births || 0) + born; }
  // wanderers join a place that has room, food and good cheer — and a struggling remnant draws the pity of strangers
  const remnant = s.adults < 8;
  if (crowd > 0 && ((free >= 2 && food > pop * 1.2 && s.happiness > 45) || remnant)) {
    const chance = remnant ? 0.5 : Math.min(0.75, (0.24 + (s.happiness - 50) * 0.008 + civ.travel * 0.05) * (0.5 + Math.min(1.5, free / 12))) * crowd * (NEWCOMER_PACE[civ.age] || 0.6);
    if (rng.chance(chance)) {
      const n = Math.max(1, Math.min(remnant ? 3 : free, Math.max(1, Math.ceil(cap - pop)), rng.int(1, 2 + Math.floor(pop / 220))));
      const at = arrivalPoint(sim);
      for (let i = 0; i < n; i++) {
        const child = i >= 2 && rng.chance(0.35);
        spawnPerson(sim, { x: at.x + rng.range(-4, 4), z: at.z + rng.range(-4, 4), age: child ? rng.range(3, 12) : rng.range(16, 34) });
      }
      // told once in a while, with the running count, not family by family
      civ.flags.newcomers = fin(civ.flags.newcomers) + n;
      if (mayLog(sim, 'settlers', DAY * (pop < 40 ? 3 : 12))) {
        const m = civ.flags.newcomers; civ.flags.newcomers = 0; civ.flags.newcomerDay = st.time.day;
        const k = civ.flags.newcomerTold = fin(civ.flags.newcomerTold) + 1;
        logEvent(sim, newcomerLine(m, civ.name, k), 'good', at.x, at.z);
      }
    }
  }
  // the granary, morning by morning: a store that shrank since yesterday sends more hands to the fields (the council
  // plans with civ.flags.foodBias), one that is full or growing lets them go back to other work
  const fy = fin(civ.flags.foodY, food), storeDays = food / Math.max(1, pop * 0.9);
  let bias = Math.max(1, Math.min(2.5, fin(civ.flags.foodBias, 1)));
  if (food < fy - pop * 0.05 && storeDays < 25) bias += storeDays < 6 ? 0.25 : 0.1;
  else if (food >= fy && (storeDays > 20 || food > fin(civ.storage, 100) * 0.8)) bias -= 0.06;
  civ.flags.foodBias = Math.round(Math.max(1, Math.min(2.5, bias)) * 1000) / 1000;
  civ.flags.foodY = Math.round(food);
  famineTrade(sim);
  // berries grow back; the ground under buildings settles
  for (const nd of st.world.nodes) if (nd.kind === 'berries' && nd.amount < 300 && st.time.season !== 3) nd.amount = Math.min(300, nd.amount + 35);
  for (const b of st.buildings) if (b.data.shift) b.data.shift *= 0.5;
}

const TRADE_GOODS = { wood: 'timber', stone: 'stone', metal: 'bronze and iron', marble: 'marble' };
/**
 * Famine relief: when the granaries are all but empty, a city with a market or a harbour buys grain abroad with what its
 * storehouses hold in plenty (three measures of goods for one of food), keeping a working reserve of each.
 */
function famineTrade(sim) {
  const st = sim.state, civ = st.civ, res = civ.res, pop = civ.stats.pop;
  if (!(pop > 0)) return;
  const need = Math.max(1, pop * 0.9);
  if (res.food >= need * 3) return;
  const L = lists(sim);
  let port = false;
  for (const t of ['market', 'harbor', 'shipyard']) { const a = L.byType.get(t); if (a && a.some((b) => b.progress >= 1 && b.status === 'active' && !b.data.out)) { port = true; break; } }
  if (!port) return;
  const want = need * 5 - res.food, reserve = 120 + pop * 1.5;
  let bought = 0;
  const paid = [];
  for (const k of Object.keys(TRADE_GOODS).sort((a, b) => fin(res[b]) - fin(res[a]) || (a < b ? -1 : 1))) {
    const spare = fin(res[k]) - reserve;
    if (spare <= 0 || bought >= want) continue;
    const take = Math.min(spare, (want - bought) * 3);
    res[k] -= take; bought += take / 3; paid.push(TRADE_GOODS[k]);
  }
  if (bought < 1) return;
  res.food += bought;
  if (st.time.day - fin(civ.flags.famineTradeDay, -99) >= 5) {
    civ.flags.famineTradeDay = st.time.day;
    const what = paid.length > 1 ? paid.slice(0, -1).join(', ') + ' and ' + paid[paid.length - 1] : paid[0];
    logEvent(sim, `The granaries of ${civ.name} are nearly bare: its merchants buy ${Math.round(bought)} measures of grain abroad with ${what}.`, 'info', civ.center.x, civ.center.z);
  }
}
