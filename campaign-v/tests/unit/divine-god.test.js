// The god's progression: XP tracks, levels, unlocks, mastery, aspects, canCast / powerInfo, debug helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { POWERS, POWER_BY_ID, ASPECTS, MASTERY_USES, LEVEL_CAP, xpForLevel, renownForXp } from '../../src/sim/data/powers.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { GODS } from '../../src/sim/data/gods.js';
import { youngMult, levelForXp, rankForUses, rankMult } from '../../src/sim/divine/index.js';
import { soloSim, fullSim, run, meadow, town, person, crowd, building, creature, trees } from './divine-kit.js';

const total = (g) => g.xp.grace + g.xp.wrath + g.xp.wonder;
const give = (sim, id, n = 1) => { sim.state.god.skillPoints += n; for (let i = 0; i < n; i++) assert.equal(sim.buyAspect(id).ok, true, id); };

test('the divine api is attached and a fresh god knows only the starting powers and their own signature', () => {
  for (const sim of [soloSim(), fullSim()]) {
    for (const fn of ['castPower', 'canCast', 'awardXp', 'buyAspect', 'powerRadius', 'powerInfo', 'spawnHazard', 'removeHazard', 'isProtected']) assert.equal(typeof sim.api[fn], 'function', fn);
    assert.equal(typeof sim.debug.setLevel, 'function'); assert.equal(typeof sim.debug.unlockAll, 'function');
    assert.equal(sim.canCast('lightning').ok, true);
    assert.equal(sim.canCast('sig_zeus').ok, true);
    const locked = sim.canCast('quake');
    assert.equal(locked.ok, false); assert.match(locked.reason, /level 6/);
    const foreign = sim.canCast('sig_hera');
    assert.equal(foreign.ok, false); assert.match(foreign.reason, /Hera/);
    assert.equal(sim.canCast('nope').ok, false);
  }
});

test('locked powers refuse to cast and change nothing', () => {
  const sim = soloSim(), { m } = town(sim);
  const before = JSON.stringify(sim.state.god);
  for (const p of POWERS) {
    if (sim.state.god.unlocked[p.id]) continue;
    const r = sim.castPower(p.id, { x: m.x, z: m.z });
    assert.equal(r.ok, false, p.id); assert.equal(typeof r.reason, 'string');
  }
  assert.equal(JSON.stringify(sim.state.god), before);
  assert.equal(sim.state.hazards.length, 0);
});

test('awardXp feeds its track, emits god:xp, applies the domain affinity only while that domain acts', () => {
  const sim = soloSim({ godId: 'zeus' }), ev = [];
  sim.events.on('god:xp', (e) => ev.push(e));
  const got = sim.api.awardXp('grace', 10, 'a kindness', 5, 6);
  assert.equal(got, 25, 'a young god learns fast: x2.5 at level 1'); assert.equal(sim.state.god.xp.grace, 25);
  assert.deepEqual(ev[0], { track: 'grace', amount: 25, reason: 'a kindness', x: 5, z: 6 });
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 30].map((l) => Math.round(youngMult(l) * 10) / 10), [2.5, 2.2, 1.9, 1.6, 1.3, 1, 1, 1]);
  assert.equal(sim.api.awardXp('wrath', -5, 'x'), 0); assert.equal(sim.api.awardXp('wrath', NaN, 'x'), 0);
  assert.equal(sim.state.god.xp.wrath, 0);
  // Zeus has sky ×1.5: a monument (form) gives the plain amount, the same effect measured under a sky power gives more
  const { m } = town(sim, 12);
  sim.debug.unlockAll();
  const zeusSky = soloSim({ godId: 'zeus' }), heraSky = soloSim({ godId: 'hera' });
  const gain = [zeusSky, heraSky].map((s) => { const t = town(s, 12); s.debug.setLevel(8); const g0 = s.state.god.xp.grace; s.castPower('rainbow', { x: t.m.x, z: t.m.z }); return s.state.god.xp.grace - g0; });
  assert.ok(gain[1] > 3 && Math.abs(gain[0] / gain[1] - 1.5) < 0.01, `${gain[0]} vs ${gain[1]}`);
  assert.ok(m);
});

test('levels derive from total XP: each level grants a skill point and unlocks powers and forms', () => {
  const sim = soloSim(), g = sim.state.god, ups = [], unlocks = [];
  sim.events.on('god:levelup', (e) => ups.push(e.level));
  sim.events.on('god:unlock', (e) => unlocks.push(e.powerId || 'form:' + e.formId));
  sim.api.awardXp('wonder', (xpForLevel(2) - 1) / youngMult(1), 'almost');
  assert.equal(g.level, 1); assert.ok(Math.abs(total(g) - 59) < 1e-9);
  sim.api.awardXp('wonder', 1, 'there');
  assert.equal(g.level, 2); assert.equal(g.skillPoints, 1); assert.deepEqual(ups, [2]);
  for (const p of POWERS) if (!p.signature && p.level === 2) assert.ok(unlocks.includes(p.id), p.id);
  for (const f of FORMS) if (f.level === 2) assert.ok(g.forms[f.id], f.id);
  assert.ok(unlocks.includes('form:wolf'));
  // one big award crosses several levels at once
  sim.api.awardXp('wrath', (xpForLevel(6) - total(g)) / youngMult(2) + 0.01, 'a great deed');
  assert.equal(g.level, 6); assert.equal(g.skillPoints, 5); assert.deepEqual(ups, [2, 3, 4, 5, 6]);
  assert.equal(sim.canCast('quake').ok, true);
  assert.equal(sim.canCast('sig_hera').ok, false, 'levels never unlock another god’s signature');
  // the cap holds
  sim.api.awardXp('grace', 1e7, 'everything');
  assert.equal(g.level, LEVEL_CAP);
  // past the cap the god grows in renown: a skill point a mark, until every aspect rank could be bought
  let ranks = 0; for (const a of ASPECTS) ranks += a.max;
  assert.equal(g.renown, renownForXp(total(g)));
  assert.equal(g.skillPoints, Math.min(LEVEL_CAP - 1 + g.renown, ranks));
  for (const p of POWERS) if (!p.signature) assert.ok(g.unlocked[p.id], p.id);
  for (const f of FORMS) assert.ok(g.forms[f.id], f.id);
});

test('alignment rolls toward the pole of the deeds and stays within −100..100', () => {
  const sim = soloSim(), g = sim.state.god;
  for (let i = 0; i < 30; i++) sim.api.awardXp('wrath', 80, 'ruin');
  assert.ok(g.alignment < -80 && g.alignment >= -100, String(g.alignment));
  for (let i = 0; i < 60; i++) sim.api.awardXp('grace', 80, 'mercy');
  assert.ok(g.alignment > 80 && g.alignment <= 100, String(g.alignment));
});

test('debug.setLevel sets XP to match and unlocks; debug.unlockAll knows everything', () => {
  const sim = soloSim(), g = sim.state.god;
  sim.debug.setLevel(12);
  assert.equal(g.level, 12); assert.ok(total(g) >= xpForLevel(12) && total(g) < xpForLevel(13)); assert.equal(g.skillPoints, 11);
  assert.equal(sim.canCast('flood').ok, true); assert.equal(sim.canCast('volcano').ok, false);
  sim.debug.setLevel(3);
  assert.equal(g.level, 3); assert.ok(total(g) < xpForLevel(4));
  sim.debug.unlockAll();
  for (const p of POWERS) assert.equal(sim.canCast(p.id).ok, true, p.id);
  for (const f of FORMS) assert.ok(g.forms[f.id]);
});

test('mastery: uses raise the rank at MASTERY_USES, each rank +15% radius; powerInfo reports it', () => {
  const sim = soloSim(), { m } = town(sim, 6), ranks = [];
  sim.events.on('god:mastery', (e) => ranks.push(e.rank));
  const base = POWER_BY_ID.heal.radius;
  let info = sim.api.powerInfo('heal');
  assert.deepEqual({ unlocked: info.unlocked, rank: info.rank, uses: info.uses, nextRankAt: info.nextRankAt, radius: info.radius }, { unlocked: true, rank: 1, uses: 0, nextRankAt: MASTERY_USES[1], radius: base });
  for (let i = 0; i < MASTERY_USES[1]; i++) assert.equal(sim.castPower('heal', { x: m.x, z: m.z }).ok, true);
  info = sim.api.powerInfo('heal');
  assert.equal(info.rank, 2); assert.equal(info.uses, MASTERY_USES[1]); assert.equal(info.nextRankAt, MASTERY_USES[2]);
  assert.ok(Math.abs(sim.api.powerRadius('heal') - base * 1.15) < 1e-9);
  sim.state.god.powers.heal.uses = MASTERY_USES[4] - 1;
  sim.castPower('heal', { x: m.x, z: m.z });
  info = sim.api.powerInfo('heal');
  assert.equal(info.rank, 5); assert.equal(info.nextRankAt, null); assert.ok(Math.abs(info.radius - base * 1.6) < 1e-9);
  assert.deepEqual(ranks, [2, 5]);
  const lockedInfo = sim.api.powerInfo('volcano');
  assert.equal(lockedInfo.unlocked, false); assert.match(lockedInfo.reason, /level 15/);
  assert.equal(sim.api.powerRadius('rain'), 0);
  // channel powers count one use per stroke, not per frame
  for (let i = 0; i < 20; i++) sim.castPower('raise', { x: m.x + 200, z: m.z }, { dt: 0.05, phase: i === 0 ? 'start' : 'hold' });
  sim.castPower('raise', { x: m.x + 200, z: m.z }, { phase: 'end' });
  assert.equal(sim.state.god.powers.raise.uses, 1);
});

test('buyAspect spends points, respects max ranks and rejects nonsense', () => {
  const sim = soloSim(), g = sim.state.god, seen = [];
  sim.events.on('god:aspect', (e) => seen.push(e.aspectId + e.rank));
  assert.equal(sim.buyAspect('mythmaker').ok, false);
  assert.equal(sim.buyAspect('nonsense').ok, false);
  g.skillPoints = 5;
  assert.deepEqual(sim.buyAspect('mercy'), { ok: true, rank: 1 });
  assert.equal(sim.buyAspect('mercy').ok, false, 'max 1');
  for (let i = 0; i < 3; i++) assert.equal(sim.buyAspect('mythmaker').ok, true);
  assert.equal(sim.buyAspect('mythmaker').ok, false, 'max 3');
  assert.equal(g.skillPoints, 1); assert.equal(g.aspects.mythmaker, 3);
  assert.deepEqual(seen, ['mercy1', 'mythmaker1', 'mythmaker2', 'mythmaker3']);
  // every aspect in the table can be bought to its maximum and is stored
  const all = soloSim(); all.debug.unlockAll();
  for (const a of ASPECTS) for (let r = 0; r < a.max; r++) assert.equal(all.buyAspect(a.id).ok, true, a.id);
  for (const a of ASPECTS) assert.equal(all.state.god.aspects[a.id], a.max, a.id);
});

test('aspects: mythmaker, reaper and answering_god scale XP as they say', () => {
  const sim = soloSim();
  sim.debug.setLevel(6);
  give(sim, 'mythmaker', 3);
  assert.ok(Math.abs(sim.api.awardXp('wonder', 100, 'a marvel') - 124) < 1e-9);
  give(sim, 'answering_god', 2);
  assert.ok(Math.abs(sim.api.awardXp('grace', 100, 'prayer answered') - 124 * 1.6) < 1e-9);
  give(sim, 'reaper', 2);
  assert.ok(Math.abs(sim.api.awardXp('wrath', 100, 'raider slain') - 124 * 1.5) < 1e-9);
  // reaper also applies to kills made by powers
  const a = soloSim(), b = soloSim();
  give(b, 'reaper', 3);
  const before = [];
  for (const s of [a, b]) { const m = meadow(s); s.debug.setLevel(8); before.push(s.state.god.xp.wrath); crowd(s, 10, m.x, m.z, 5); s.castPower('reap', { x: m.x, z: m.z }); }
  assert.ok(a.state.god.deeds.slain === 10 && b.state.god.deeds.slain === 10);
  assert.ok(Math.abs((b.state.god.xp.wrath - before[1]) / (a.state.god.xp.wrath - before[0]) - 1.75) < 0.01, `${b.state.god.xp.wrath} / ${a.state.god.xp.wrath}`);
  // answering_god: an answered prayer deepens devotion where it was prayed
  const c = soloSim(), m = meadow(c), p = person(c, m.x, m.z, { faith: 40 });
  give(c, 'answering_god', 3);
  c.events.emit('prayer:answered', { prayer: { id: 1, kind: 'rain', x: m.x, z: m.z } });
  assert.equal(p.faith, 49);
});

test('aspects: gentle_hand, aftershock, world_shaper and architect widen what they name', () => {
  const sim = soloSim();
  const r0 = { heal: sim.api.powerRadius('heal'), quake: sim.api.powerRadius('quake'), raise: sim.api.powerRadius('raise'), forge: sim.api.powerRadius('forge'), fire: sim.api.powerRadius('fire') };
  give(sim, 'gentle_hand', 3); give(sim, 'aftershock', 2); give(sim, 'world_shaper', 1); give(sim, 'architect', 2);
  assert.ok(Math.abs(sim.api.powerRadius('heal') / r0.heal - 1.6) < 1e-9);
  assert.ok(Math.abs(sim.api.powerRadius('quake') / r0.quake - 1.4) < 1e-9);
  assert.ok(Math.abs(sim.api.powerRadius('raise') / r0.raise - 1.3) < 1e-9);
  assert.ok(Math.abs(sim.api.powerRadius('forge') / r0.forge - 1.5) < 1e-9);
  assert.equal(sim.api.powerRadius('fire'), r0.fire);
});

test('aspect world_shaper sculpts faster; evergreen grows forests faster', () => {
  const lift = (ranks) => {
    const s = soloSim(), m = meadow(s);
    if (ranks) give(s, 'world_shaper', ranks);
    const h0 = s.state.world.height.slice();
    for (let i = 0; i < 20; i++) s.castPower('raise', { x: m.x, z: m.z }, { dt: 0.05, phase: i ? 'hold' : 'start' });
    let max = 0; for (let i = 0; i < h0.length; i++) max = Math.max(max, s.state.world.height[i] - h0[i]);
    return max;
  };
  const plain = lift(0), shaped = lift(3);
  assert.ok(plain > 14 && plain < 22, `1 s of raising lifts about 20 m (got ${plain})`);
  assert.ok(shaped > plain * 1.6, `${shaped} vs ${plain}`);
  const grove = (ranks) => {
    const s = soloSim(), m = meadow(s);
    s.debug.unlockAll(); if (ranks) give(s, 'evergreen', ranks);
    for (let i = 0; i < 20; i++) s.castPower('forest', { x: m.x, z: m.z }, { dt: 0.05, phase: i ? 'hold' : 'start' });
    return s.state.world.trees.length;
  };
  const g0 = grove(0), g3 = grove(3);
  assert.ok(g0 >= 8, `a second of holding plants a copse (${g0})`);
  assert.ok(g3 > g0 * 1.8, `${g3} vs ${g0}`);
});

test('aspect forked_lightning: the bolt leaps to one more target per rank', () => {
  const strike = (ranks) => {
    const s = soloSim(), m = meadow(s);
    if (ranks) give(s, 'forked_lightning', ranks);
    person(s, m.x, m.z); person(s, m.x + 40, m.z); person(s, m.x - 40, m.z); person(s, m.x, m.z + 45);
    let bolts = 0; s.events.on('lightning', () => bolts++);
    s.castPower('lightning', { x: m.x, z: m.z });
    return { bolts, dead: s.state.people.filter((p) => !p.alive).length };
  };
  assert.deepEqual(strike(0), { bolts: 1, dead: 1 });
  assert.deepEqual(strike(2), { bolts: 3, dead: 3 });
  assert.deepEqual(strike(3), { bolts: 4, dead: 4 });
});

test('aspect scorched_earth: fire spreads further; menagerie: bigger summons; many_forms: every form at once', () => {
  const burn = (ranks) => {
    let burnt = 0;
    for (const seed of [3, 5, 9]) {
      const s = soloSim({ seed }), m = meadow(s);
      if (ranks) give(s, 'scorched_earth', ranks);
      trees(s, 900, m.x, m.z, 150);
      s.castPower('fire', { x: m.x, z: m.z });
      run(s, 150);
      burnt += s.state.world.trees.filter((t) => t.state !== 0).length;
    }
    return burnt;
  };
  const plain = burn(0), hot = burn(3);
  assert.ok(plain > 20, `a kindled forest burns (${plain})`);
  assert.ok(hot > plain * 1.25, `${hot} vs ${plain}`);

  const s = soloSim(), m = meadow(s);
  s.debug.unlockAll();
  s.castPower('summon_minotaur', { x: m.x, z: m.z });
  give(s, 'menagerie', 3);
  s.castPower('summon_minotaur', { x: m.x + 30, z: m.z });
  const [a, b] = s.state.creatures;
  assert.ok(Math.abs(b.scale / a.scale - 1.6) < 1e-9); assert.ok(b.maxHp > a.maxHp * 1.5);

  const f = soloSim(), unlocked = [];
  f.events.on('god:unlock', (e) => { if (e.formId) unlocked.push(e.formId); });
  give(f, 'many_forms', 1);
  for (const form of FORMS) assert.ok(f.state.god.forms[form.id], form.id);
  assert.equal(unlocked.length, FORMS.length - 1);
});

test('aspect mercy spares the dying on blessed ground; terrible_beauty makes the faithless kneel', () => {
  const smite = (mercy) => {
    const s = soloSim(), m = meadow(s);
    s.debug.unlockAll(); if (mercy) give(s, 'mercy', 1);
    const ps = crowd(s, 8, m.x + 30, m.z, 6);
    s.api.spawnHazard('blessing', m.x, m.z, { r: 90, dur: 60, data: { type: 'hearth' } });
    s.api.spawnHazard('firestorm', m.x + 30, m.z, { r: 20, dur: 10, power: 3 });
    run(s, 12);
    return ps.filter((p) => p.alive).length;
  };
  assert.ok(smite(false) < 8, 'without mercy the fire kills');
  assert.equal(smite(true), 8, 'with mercy no one dies on blessed ground');

  const show = (beauty) => {
    const s = soloSim(), m = meadow(s);
    s.debug.unlockAll(); if (beauty) give(s, 'terrible_beauty', 1);
    const ps = crowd(s, 10, m.x, m.z, 20, { faith: 5 });
    s.castPower('manifest', {});
    assert.equal(s.state.god.manifest, true);
    return ps.filter((p) => p.urge && p.urge.kind === 'pray').length;
  };
  assert.equal(show(false), 0); assert.equal(show(true), 10);
});

test('aspect architect: monuments radiate more devotion; shepherd, swift_descent, dread_aspect, beloved are stored for their owners', () => {
  const raise = (ranks) => {
    const s = soloSim(), m = meadow(s);
    s.debug.unlockAll(); if (ranks) give(s, 'architect', ranks);
    const far = person(s, m.x + 260, m.z, { faith: 20 }), near = person(s, m.x + 40, m.z, { faith: 20 });
    assert.equal(s.castPower('monument', { x: m.x, z: m.z }).ok, true);
    return { far: far.faith, near: near.faith, b: s.state.buildings.find((b) => b.type === 'divine_monument') };
  };
  const plain = raise(0), grand = raise(2);
  assert.equal(plain.far, 20); assert.equal(plain.near, 30);
  assert.equal(grand.far, 40); assert.equal(grand.near, 40);
  assert.ok(grand.b.data.faith > plain.b.data.faith);
  const s = soloSim();
  for (const id of ['shepherd', 'swift_descent', 'dread_aspect', 'beloved']) { give(s, id, 2); assert.equal(s.state.god.aspects[id], 2); }
  // shepherd also hardens guards in the fallback summon
  const m = meadow(s); s.debug.unlockAll();
  s.castPower('summon_gryphon', { x: m.x, z: m.z }, { stance: 'guard' });
  s.castPower('summon_gryphon', { x: m.x + 40, z: m.z }, { stance: 'ravage' });
  assert.ok(s.state.creatures[0].maxHp > s.state.creatures[1].maxHp * 1.4);
});

test('XP comes from effect: empty casts yield next to nothing, real deeds yield a lot', () => {
  const sim = soloSim(), { m, people } = town(sim, 40);
  sim.debug.unlockAll();
  const g = sim.state.god, xp = () => total(g);
  let x0 = xp();
  sim.castPower('heal', { x: m.x, z: m.z });
  assert.ok(xp() - x0 < 1, `healing the healthy: ${xp() - x0}`);
  for (const p of people) { p.health = 20; p.sick = 1; }
  x0 = xp();
  sim.castPower('heal', { x: m.x, z: m.z });
  assert.ok(xp() - x0 > 150, `healing a dying town: ${xp() - x0}`);
  assert.ok(people.every((p) => p.health >= 80 && p.sick === 0));
  const sea = { x: 1500, z: 1500 };
  x0 = xp();
  sim.castPower('lightning', sea); sim.castPower('reap', sea); sim.castPower('fire', sea);
  assert.ok(xp() - x0 < 1, `bombing the empty sea: ${xp() - x0}`);
  // a starving town fed
  for (const p of people) p.hunger = 90;
  sim.state.civ.res.food = 0;
  x0 = xp();
  sim.castPower('harvest', { x: m.x, z: m.z });
  assert.ok(xp() - x0 > 100, `feeding the starving: ${xp() - x0}`);
  assert.ok(sim.state.civ.res.food > 50); assert.ok(people.every((p) => p.hunger < 50));
  // slaying a monster
  const hydra = creature(sim, 'hydra', m.x + 300, m.z, { stance: 'ravage' });
  x0 = xp();
  while (hydra.alive) sim.castPower('sig_zeus', { x: hydra.x, z: hydra.z });
  assert.ok(xp() - x0 > 80, `slaying the hydra: ${xp() - x0}`);
  assert.equal(g.deeds.monstersSlain, 1);
  // levelling the town
  x0 = xp();
  sim.castPower('judgement', { x: m.x, z: m.z });
  run(sim, 8);
  assert.ok(xp() - x0 > 200, `levelling a town: ${xp() - x0}`);
  assert.ok(g.deeds.slain >= 40 && g.deeds.razed >= 10);
});

test('XP for the world: a new age, hostile dead, and a civilization saved from a crisis', () => {
  const sim = soloSim(), { m, people } = town(sim, 20), g = sim.state.god;
  sim.debug.setLevel(8);
  const wonder0 = g.xp.wonder;
  sim.events.emit('age:advanced', { age: 2, def: {} });
  assert.ok(Math.abs(g.xp.wonder - wonder0 - 240) < 1e-6); assert.equal(g.deeds.agesWitnessed, 1);
  // raiders killed by a power: wrath for the kill, grace for the defence
  const raiders = crowd(sim, 5, m.x + 250, m.z, 4, { civId: 2, role: 'raider' });
  const grace0 = g.xp.grace;
  sim.castPower('reap', { x: m.x + 250, z: m.z });
  assert.ok(raiders.every((p) => !p.alive)); assert.equal(g.deeds.hostilesSlain, 5); assert.ok(g.xp.grace - grace0 >= 20);
  // famine: the god feeds them during it, it ends → the rescue is credited
  for (const p of people) p.hunger = 95;
  run(sim, 16);
  assert.ok(sim.state.civ.flags.crisisFamine > 0, 'the famine is noticed');
  sim.castPower('harvest', { x: m.x, z: m.z });
  const before = g.xp.grace;
  run(sim, 12);
  assert.ok(g.xp.grace - before >= 60, `saved from famine: ${g.xp.grace - before}`);
  assert.equal(g.deeds.crisesAverted, 1); assert.equal(sim.state.civ.flags.crisisFamine, 0);
  // a death by the god's hand dealt by another module still counts
  const slain0 = g.deeds.slain;
  sim.events.emit('person:died', { p: people[0], cause: 'bitten', byGod: true });
  assert.equal(g.deeds.slain, slain0 + 1);
});

test('the pure progression helpers: level for XP, rank for uses, the mastery multiplier', () => {
  assert.equal(levelForXp(0), 1); assert.equal(levelForXp(xpForLevel(2) - 0.01), 1); assert.equal(levelForXp(xpForLevel(2)), 2);
  assert.equal(levelForXp(xpForLevel(17) + 1), 17); assert.equal(levelForXp(1e12), LEVEL_CAP); assert.equal(levelForXp(NaN), 1);
  assert.deepEqual([0, 4, 5, 19, 20, 59, 60, 149, 150, 1e6].map(rankForUses), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.deepEqual([1, 2, 3, 4, 5].map((r) => Math.round(rankMult(r) * 100)), [100, 115, 130, 145, 160]);
  assert.equal(rankMult(99), rankMult(5)); assert.equal(rankMult(undefined), 1);
});

test('the god profile carries into a new civilization and old profiles are upgraded', () => {
  const sim = soloSim();
  sim.debug.setLevel(9); sim.state.god.skillPoints = 4; sim.buyAspect('many_forms');
  const god = sim.state.god;
  delete god.powers.heal; delete god.deeds; god.xp.wrath = NaN;
  sim.newGame({ seed: 11, godId: 'zeus', peopleId: 'pedioi', god });
  const g = sim.state.god;
  assert.equal(g, god); assert.ok(g.level >= 1); assert.deepEqual(g.powers.heal, { uses: 0, rank: 1 }); assert.deepEqual(g.deeds, {}); assert.equal(g.xp.wrath, 0);
  assert.equal(sim.canCast('summon_cerberus').ok, true);
  for (const f of FORMS) assert.ok(g.forms[f.id]);
  assert.equal(GODS.length, 12);
});
