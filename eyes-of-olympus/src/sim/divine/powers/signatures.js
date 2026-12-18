// DIVINE powers — the twelve signatures, one per god, known from the first moment.
// One small handler per power: (c) → {ok, reason?}. PURE JS.
import { heightAt } from '../../world.js';
import { TIME } from '../../data/ages.js';
import { BUILDING_BY_ID } from '../../data/buildings.js';
import { clamp, fin, EDGE } from '../env.js';
import { divineBolt } from '../hazards/sky.js';
import { nearestShore } from '../hazards/sea.js';
import { ok, no, mine, live, isHouse, setMod, blessAll, census, nearCiv } from './common.js';
import { summon } from './beasts.js';
import { summonHost } from './death.js';
import { finishSite } from './fire.js';

/** opts.variant names for Turn of the Seasons → time.season index. */
export const SEASON_INDEX = { spring: 0, summer: 1, autumn: 2, winter: 3 };
const SEASON_YEAR = 960, SEASON = TIME.DAY_SECONDS * TIME.DAYS_PER_SEASON;
/** Trident Strike: half-width of the trench the earth splits along, and of the sea that follows it (metres). */
export const tridentTrenchW = (m) => 20 + 4 * m;
export const tridentWaveR = (r, m) => Math.max(tridentTrenchW(m) * 1.2, r * 0.5);

export const SIGNATURE_POWERS = {
  // Zeus — Keraunos, the Master Bolt: a crater where a hill was
  sig_zeus(c) {
    const { E, ops, st, x, z, r, m } = c, w = st.world;
    divineBolt(E, x, z, { r: r * 0.5, m: m * 4, big: true, crater: false });
    const land = heightAt(w, x, z) > w.seaLevel - 3;
    E.impact('masterbolt', x, z, r * 2);
    let killed = 0;
    for (const p of ops.people(x, z, r * 1.4)) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - x, p.z - z) / r;
      if (d < 0.75 ? E.slay(p, 'lightning') : E.hurt(p, 120 * m * (1.4 - d), 'lightning')) killed++;
    }
    for (const b of ops.buildings(x, z, r * 1.3, live)) { const d = Math.hypot(b.x - x, b.z - z) / r; if (d < 1) E.raze(b, 'lightning'); else { E.wreck(b, 1500 * m * (1.3 - d), 'lightning'); E.ignite(b, 0.8); } }
    for (const cr of ops.creatures(x, z, r)) if (cr.alive && !cr.possessed) E.maul(cr, 3000 * m, 'lightning');
    for (const f of ops.fauna(x, z, r)) E.cull(f, 'lightning');
    if (land) E.sculpt(x, z, r * 0.9, 'crater', 24 * m);
    E.fellTrees(x, z, r * 0.65, 1, true);
    E.burnTrees(x, z, r * 1.3, 0.7);
    E.settle(x, z, r);
    if (land && !E.isProtected(x, z)) {
      E.blight(x, z, r * 0.8, (i) => { w.fertility[i] *= 0.2; }); E.fertilityChanged(x, z, r);
      for (let k = 0; k < 5; k++) { const a = k * 1.2566 + c.rng.range(0, 0.5); E.spawn('fire', x + Math.cos(a) * r, z + Math.sin(a) * r, { r: 13, dur: 28, power: 1 }); }
    }
    E.scare(x, z, r * 3, 25, 40);
    c.deed('smite', 100 + killed * 10, false, [], r * 3);
    return ok;
  },

  // Hera — The Queen’s Decree: every quarrel ends, every oath binds, every hearth is blessed; hubris is forgotten
  sig_hera(c) {
    const { E, ops, st, m } = c, civ = st.civ, t = st.time.t;
    let riots = 0;
    for (const p of st.people) {
      if (!mine(p)) continue;
      if (p.urge && p.urge.kind === 'riot') { p.urge = { kind: 'pray', until: t + 20 }; riots++; }
    }
    const hubris = fin(civ.stats.hubris);
    civ.stats.hubris = 0;
    for (const k of Object.keys(civ.flags)) if (/quarrel|feud|strife|riot|unrest/i.test(k)) civ.flags[k] = 0;
    const fresh = setMod(c, 'decree', { work: 1.2, defense: 1.25, faithDecay: 0.5, births: 1.15 }, 480 * m);
    const homes = blessAll(c, 480 * m, (b) => isHouse(b) || b.type === 'campfire');
    ops.sway(null, 10, -20);
    // oaths bind beyond the walls too: every neighbour is held to peace a little more firmly
    for (const rv of st.rivals) if (rv.alive && rv.relation !== 'destroyed') ops.adjustRival(rv.id, { attitude: 15 });
    E.god.deed('decrees');
    if (fresh) E.log('The Queen has spoken. Quarrels end; oaths bind; every hearth is blessed.', 'divine');
    E.xp('grace', (fresh ? 20 + homes * 0.4 : 1) + hubris * 1 + riots * 3, 'the Queen’s decree', civ.center.x, civ.center.z, false);
    c.deed('bless', 100 + hubris, true, ['calm', 'sign', 'child'], 0);
    return ok;
  },

  // Poseidon — Trident Strike: the earth splits, and the sea comes hunting along the wound
  sig_poseidon(c) {
    const { E, st, x, z, r, m } = c, w = st.world;
    E.impact('trident', x, z, r);
    E.spawn('quake', x, z, { r, dur: 7, power: m * 1.2 });
    // find the sea and cut a trench from it to the strike
    const h0 = heightAt(w, x, z), land = h0 > w.seaLevel + 0.3;
    const sea = land ? nearestShore(w, x, z, true) : { x, z };
    if (sea && land && !E.isProtected(x, z)) {
      const dx = x - sea.x, dz = z - sea.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
      const steps = Math.min(70, Math.ceil(len / 18)), width = tridentTrenchW(m);
      for (let i = 0; i <= steps; i++) {
        const px = sea.x + ux * (len * i) / steps, pz = sea.z + uz * (len * i) / steps;
        const depth = Math.max(4, heightAt(w, px, pz) - w.seaLevel + 6);           // deep enough for the sea to follow
        E.sculpt(px, pz, width, 'lower', depth);
        E.fellTrees(px, pz, width, 1, true);
        if (i % 3 === 0) E.settle(px, pz, width + 6);
      }
      const from = { x: clamp(sea.x - ux * 90, -EDGE, EDGE), z: clamp(sea.z - uz * 90, -EDGE, EDGE) };
      // the wave that follows is tall enough to still be over the strike when it arrives (a crest loses 55% on the way)
      const height = Math.min(45 * m, Math.max(16 * m, (h0 - w.seaLevel) / 0.45 + 6));
      // the flood follows the wound: a crest as wide as the trench, not a wall across the whole ring
      E.spawn('wave', x, z, { r: tridentWaveR(r, m), power: m * 1.2, data: { fromX: from.x, fromZ: from.z, height } });
      E.god.deed('shaped', len * 0.2);
    } else if (!land) {
      E.spawn('wave', x, z, { r: tridentWaveR(r, m), power: m * 1.2, data: { height: 16 * m } });
    }
    E.scare(x, z, r * 1.4, 25, 35);
    E.xp('wrath', 4, 'struck with the trident', x, z, false);
    c.deed('quake', 200, false, [], r * 1.5);
    return ok;
  },

  // Demeter — Turn of the Seasons: endless spring, or winter without end (cast again to change)
  sig_demeter(c) {
    const { E, ops, st, opts, m } = c, T = st.time, civ = st.civ;
    const cur = T.seasonLock == null ? null : T.seasonLock;
    // opts.variant: 'spring' | 'summer' | 'autumn' | 'winter' hold that season until told otherwise; 'release' lets the
    // year run again. Unasked, each cast turns the wheel one step: spring → summer → autumn → winter → release.
    let next;
    if (opts.variant in SEASON_INDEX) next = SEASON_INDEX[opts.variant];
    else if (opts.variant === 'release') next = null;
    else next = cur == null ? 0 : cur >= 3 ? null : cur + 1;
    const changed = next !== cur;
    T.seasonLock = next;
    const natural = Math.floor((T.day % TIME.DAYS_PER_YEAR) / TIME.DAYS_PER_SEASON);
    const season = next == null ? natural : next;
    if (T.season !== season) { T.season = season; E.emit('time:newSeason', { season }); }     // the season is hers at once, not at the next dawn
    delete civ.mods.demeter;
    const farms = (fn) => { for (const b of st.buildings) if (b.type === 'farm' && b.civId === 0 && b.status === 'active' && b.data) fn(b); };
    const wasWinter = cur === 3;
    if (next === 0) {
      civ.mods.demeter = { farm: 1 + 0.5 * m, births: 1 + 0.2 * m, health: 1 + 0.15 * m };
      ops.setWeather('clear', 120);
      st.weather.snowCover = 0;
      farms((b) => { b.data.growth = Math.min(1, fin(b.data.growth) + 0.4 * m); });
      if (changed) E.log('Demeter smiles. Spring will not end until she wills it.', 'divine');
    } else if (next === 1) {
      // high summer held still: long days, fast work, the fields racing — and no rain unless a god sends it
      civ.mods.demeter = { farm: 1 + 0.25 * m, work: 1 + 0.15 * m, speed: 1 + 0.05 * m };
      ops.setWeather('clear', 240 * m);
      st.weather.snowCover = 0;
      farms((b) => { b.data.growth = Math.min(1, fin(b.data.growth) + 0.2 * m); });
      if (changed) E.log('Demeter holds the sun at its height. Summer will not end until she wills it.', 'divine');
    } else if (next === 2) {
      // the harvest month without end: every field comes ripe, and the barns fill
      civ.mods.demeter = { farm: 1 + 0.35 * m, hunger: 1 - 0.1 * Math.min(2, m), knowledge: 1 + 0.1 * m };
      if (wasWinter) ops.setWeather('clear', 60);
      st.weather.snowCover = 0;
      farms((b) => { b.data.growth = 1; });
      if (changed) E.log('Demeter gathers in. Autumn will not end until she wills it.', 'divine');
    } else if (next === 3) {
      civ.mods.demeter = { farm: 0.15 / m, hunger: 1 + 0.2 * m, speed: 0.9 };
      ops.setWeather('snow', Infinity);
      for (const b of st.buildings) if (b.type === 'farm' && b.data && !E.isProtected(b.x, b.z)) b.data.growth = 0;
      if (changed) E.log('Demeter grieves. Winter has come, and it will stay.', 'divine');
    } else {
      if (wasWinter) ops.setWeather('clear', 60);
      if (changed) E.log('The seasons turn again as they always have.', 'divine');
    }
    if (changed) E.god.deed('seasonsTurned');
    const { pop } = census(c);
    E.xp('wonder', changed ? 20 + pop * 0.1 : 0.3, 'turned the seasons', civ.center.x, civ.center.z, false);
    c.deed(next === 3 ? 'snow' : 'bless', 100, next !== 3, next === 0 || next === 2 ? ['food', 'sign'] : next === 3 ? [] : next === 1 ? ['sign'] : ['mercy', 'calm'], 0);
    return ok;
  },

  // Athena — The Aegis: a shining dome over the city
  sig_athena(c) {
    const { E, ops, st, x, z, r, m } = c;
    let threat = 0;
    for (const p of ops.people(x, z, r + 120)) if (p.alive && p.civId !== 0 && ops.isHostile(p)) threat += 4;
    for (const cr of ops.creatures(x, z, r + 120)) if (cr.alive && ops.isHostile(cr)) threat += 10;
    for (const h of st.hazards) if (h.dur > 0 && (h.kind === 'fire' || h.kind === 'miasma' || h.kind === 'curse') && Math.hypot(h.x - x, h.z - z) < r) threat += 3;
    const sheltered = ops.people(x, z, r, mine).length;
    const before = st.hazards.length;
    E.spawn('aegis', x, z, { r, dur: 300 * Math.sqrt(m), power: m });
    const fresh = st.hazards.length > before;
    ops.sway({ x, z, r }, 4, -25);
    E.god.deed('aegisRaised');
    E.xp('grace', Math.min(200, (fresh ? 3 + sheltered * 0.15 : 0.5) + threat), threat ? 'shielded the city' : 'raised the Aegis', x, z, false);
    c.deed('protect', 50 + threat * 5, true, ['protect', 'calm', 'mercy'], r);
    return ok;
  },

  // Apollo — Chariot of the Sun: at your word it heals and ripens, or it burns
  sig_apollo(c) {
    const { E, ops, st, x, z, r, m, opts } = c;
    const variant = opts.variant === 'burn' ? 'burn' : 'heal';
    const night = st.time.dayPhase < 0.22 || st.time.dayPhase > 0.78;
    const before = st.hazards.length;
    E.spawn('sunbeam', x, z, { r, dur: 40 * Math.sqrt(m), power: m, data: { variant } });
    const fresh = st.hazards.length > before;
    if (variant === 'heal') {
      let sick = 0;
      for (const p of ops.people(x, z, r, mine)) if (p.sick > 0 || p.health < 60) sick++;
      ops.sway({ x, z, r }, 5, -10);
      E.xp('wonder', fresh ? 3 + (night ? 6 : 0) + Math.min(40, sick * 1.5) : 0.5, night ? 'drove night into day' : 'brought the sun low', x, z, false);
      c.deed('bless', 30 + sick * 3, true, ['heal', 'sign', 'food'], r);
    } else {
      E.scare(x, z, r, 10, 25);
      E.xp('wonder', fresh ? 3 : 0.5, 'brought the sun low', x, z, false);
      c.deed('fire', 80, false, [], r + 60);
    }
    return ok;
  },

  // Artemis — The Wild Hunt: monsters, raiders and the impious are its quarry
  sig_artemis(c) {
    const { E, ops, x, z, r, m } = c;
    let quarry = 0;
    for (const cr of ops.creatures(x, z, r)) if (cr.alive && ops.isHostile(cr)) quarry++;
    for (const p of ops.people(x, z, r)) if (p.alive && p.civId !== 0 && ops.isHostile(p)) quarry++;
    E.spawn('hunt', x, z, { r, dur: 45 * Math.sqrt(m), power: m });
    E.god.deed('huntsCalled');
    E.xp('wrath', 2, 'called the Wild Hunt', x, z, false);
    c.deed(quarry ? 'protect' : 'creature', 40 + quarry * 10, quarry > 0, quarry ? ['protect', 'victory'] : [], r);
    return ok;
  },

  // Ares — Sown Men: armed warriors climb out of the furrow and fight for whoever you favour
  sig_ares(c) {
    const { E, r, rank, opts, m } = c;
    const stance = opts.stance === 'ravage' || opts.stance === 'roam' ? opts.stance : 'guard';
    E.impact('furrow', c.x, c.z, r);
    const n = summonHost(c, 'spartos', 8 + 2 * rank, r, stance, 1 + 0.05 * (rank - 1));
    if (!n) return no('The furrow stays empty');
    E.xp('wrath', 6 + n * 1.2 * m, 'sowed the dragon’s teeth', c.x, c.z, false);
    c.deed('summon', n * 8, stance === 'guard', stance === 'guard' && nearCiv(c) ? ['protect', 'victory'] : [], r + 100);
    return ok;
  },

  // Aphrodite — Charis: weapons drop, feuds end, and the next spring is full of births
  sig_aphrodite(c) {
    const { E, ops, st, x, z, r, m } = c, civ = st.civ, t = st.time.t;
    let disarmed = 0, soothed = 0;
    const rivals = new Set();
    for (const p of ops.people(x, z, r)) {
      if (!p.alive) continue;
      if (p.civId !== 0) { if (ops.isHostile(p)) { disarmed++; rivals.add(p.civId); } p.urge = { kind: 'flee', until: t + 60, x: civ.center.x, z: civ.center.z }; p.fear = 0; continue; }
      if (p.fear > 20 || (p.urge && (p.urge.kind === 'riot' || p.urge.kind === 'flee'))) soothed++;
      p.fear = 0; if (p.urge && p.urge.kind !== 'pray') p.urge = { kind: 'cheer', until: t + 12 };
    }
    for (const id of rivals) ops.adjustRival(id, { attitude: 50, relation: 'peace' });
    // every war-band in reach lays down its spears at its next breath (its reward, 'ended a war with love', is paid then)
    const bands = ops.swayRaids(x, z, r, { kind: 'love' });
    if (rivals.size && nearCiv(c, x, z, r)) civ.atWar = st.rivals.some((rv) => rv.alive && rv.relation === 'war');
    civ.stats.hubris = Math.max(0, fin(civ.stats.hubris) - 10);
    const houses = ops.buildings(x, z, r, (b) => isHouse(b) && b.civId === 0 && b.status === 'active').length;
    const fresh = houses > 0 && setMod(c, 'charis', { births: 2 }, SEASON_YEAR);     // the next spring is full of births
    const before = st.hazards.length;
    E.spawn('blessing', x, z, { r, dur: 60, power: m, data: { type: 'charis' } });
    const newAura = st.hazards.length > before;
    ops.sway({ x, z, r }, 6, -40);
    E.god.deed('charis');
    E.xp('grace', Math.min(250, (newAura ? 2 : 0.3) + disarmed * 1 + soothed * 0.8 + (fresh ? 10 + houses : 0)), 'overcame them with love', x, z, false);
    c.deed('bless', 40 + disarmed * 10, true, disarmed || bands ? ['calm', 'child', 'protect', 'mercy'] : ['calm', 'child', 'mercy'], r);
    return ok;
  },

  // Hephaestus — Masterwork: finished, repaired and raised to the finest form its age knows; a bronze sentinel is left on guard
  sig_hephaestus(c) {
    const { E, ops, st, x, z, r, m } = c;
    let labour = 0, touched = 0;
    for (const b of ops.buildings(x, z, r, (v) => v.civId === 0 && v.type !== 'ruin')) {
      const def = BUILDING_BY_ID[b.type];
      if (!def) continue;
      let did = false;
      if (b.status === 'ruin') { ops.repairBuilding(b); if (b.status !== 'ruin') { labour += def.work * 0.8; did = true; } }
      const saved = finishSite(c, b);
      if (saved > 0) { labour += saved; did = true; }
      if (b.status === 'burning') { ops.extinguishBuilding(b); did = true; }
      if (b.status !== 'ruin' && fin(b.hp) < fin(b.maxHp)) { labour += def.work * 0.5 * (1 - fin(b.hp) / fin(b.maxHp, 1)); ops.repairBuilding(b); did = true; }
      if (b.status !== 'ruin' && ops.upgradeBuilding(b)) { const nd = BUILDING_BY_ID[b.type]; labour += nd ? nd.work * 0.6 : 60; did = true; E.god.deed('upgraded'); }
      if (did) { touched++; b.blessedUntil = Math.max(fin(b.blessedUntil), st.time.t + 240); }
    }
    // the sentinel: one per place — a second masterwork here mends the first instead
    const guard = ops.creatures(x, z, r, (v) => v.alive && v.type === 'colossus' && v.owner === 'god')[0];
    if (guard) guard.hp = guard.maxHp;
    else summon(c, 'colossus', { stance: 'guard' });
    E.impact('forge', x, z, r);
    E.xp('wonder', Math.min(500, (guard ? 0.5 : 14) + labour / 20), 'a masterwork', x, z, false);
    c.deed('create', labour / 10 + 20, true, ['sign', 'protect'], r);
    return ok;
  },

  // Hermes — Winged Sandals: for a season every mortal moves and works as if the wind carried them; trade brings riches from nowhere
  sig_hermes(c) {
    const { E, ops, st, m } = c, civ = st.civ;
    const fresh = setMod(c, 'sandals', { speed: 1.6, work: 1.35, trade: 2 }, SEASON * m);
    const { pop } = census(c);
    // riches from nowhere: more for a bigger market, and of the kinds this age can use
    const k = m * (1 + civ.age * 0.6) * (fresh ? 1 : 0.25);
    const gifts = { food: 60, wood: 40, stone: 40 };
    if (civ.age >= 1) gifts.metal = 20;
    if (civ.age >= 3) gifts.marble = 20;
    if (civ.age >= 5) gifts.aether = 8;
    let worth = 0;
    if (civ.alive && pop > 0) for (const kind in gifts) { const amt = Math.round(gifts[kind] * k); ops.addResource(kind, amt); worth += amt; }
    E.god.deed('sandals');
    if (fresh && pop > 0) E.log('The whole people move as if the wind carried them, and strange cargoes come up every road.', 'divine');
    E.xp('grace', pop > 0 ? (fresh ? 20 + pop * 0.2 : 1) + worth * 0.03 : 0.3, 'lent his sandals', civ.center.x, civ.center.z, false);
    c.deed('bless', worth * 0.2 + 20, true, ['food', 'sign'], 0);
    return ok;
  },

  // Hades — Gates of the Underworld: the dead walk out as your host — or the living are called down
  sig_hades(c) {
    const { E, x, z, r, m, opts, rank } = c;
    const shape = opts.shape === 'harvest' ? 'harvest' : 'host';
    const stance = opts.stance === 'ravage' || opts.stance === 'roam' ? opts.stance : 'guard';
    E.spawn('gate', x, z, { r, dur: 40 * Math.sqrt(m), power: m, data: { shape, cap: 8 + 2 * rank, stance } });
    E.god.deed('gatesOpened');
    E.xp('wonder', 4, 'opened the way below', x, z, false);
    c.deed(shape === 'harvest' ? 'smite' : 'summon', 120, shape === 'host' && stance === 'guard', [], r + 100);
    return ok;
  },
};
