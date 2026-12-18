// Review fixes (god powers, XP and the living world's answers to them), on the REAL sim. Each test names the finding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { CURSE_FLOOR } from '../../src/sim/divine/hazards/auras.js';
import { HARD_CAP } from '../../src/sim/divine/hazards.js';
import { KILL_FULL_POP } from '../../src/sim/divine/env.js';
import { RNG } from '../../src/core/rng.js';
import { heightAt } from '../../src/sim/world.js';
import { actNovelty } from '../../src/sim/beasts/formActions.js';
import { fill, listJoin } from '../../src/sim/living/util.js';
import { proseName } from '../../src/sim/living/threats.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { POWER_BY_ID } from '../../src/sim/data/powers.js';
import { nameOk, coinName, NAME_PARTS } from '../../src/sim/data/peoples.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
base.debug.setLevel(30);
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const nearestSea = (st, c) => {
  for (let r = 20; r < 900; r += 20) for (let k = 0; k < 24; k++) {
    const x = c.x + Math.sin(k / 24 * Math.PI * 2) * r, z = c.z + Math.cos(k / 24 * Math.PI * 2) * r;
    if (heightAt(st.world, x, z) < st.world.seaLevel - 3) return { x, z };
  }
  return null;
};
const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);
const xpLog = (sim) => { const xp = {}; sim.events.on('god:xp', (e) => { xp[e.reason] = (xp[e.reason] || 0) + e.amount; }); return xp; };

test('Withering Curse wastes and sickens but never kills by itself (finding: curse was a silent mass-killer)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const deaths = []; sim.events.on('person:died', (e) => { if (e.p.civId === 0) deaths.push(e.cause); });
  assert.equal(sim.castPower('curse', { x: c.x, z: c.z }).ok, true);
  run(sim, 90);
  assert.equal(deaths.filter((k) => k === 'curse').length, 0, 'no one dies of the curse itself: ' + deaths.join(','));
  const hurt = citizens(st).filter((p) => Math.hypot(p.x - c.x, p.z - c.z) < 60 && p.health < 90);
  assert.ok(hurt.length > 0, 'those in it are wasting');
  for (const p of hurt) assert.ok(p.health >= CURSE_FLOOR - 1e-6 || p.sick > 0, 'wasted only to the floor');
  assert.match(POWER_BY_ID.curse.desc, /famine/, 'the description says how it kills');
});

test('Loose the Wolves sends a pack that raids the people (finding: the pack hurt no one)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  let bitten = 0; const hp0 = new Map(citizens(st).map((p) => [p.id, p.health]));
  sim.events.on('person:died', (e) => { if (e.p.civId === 0 && /beast|wolf|maul/.test(String(e.cause))) bitten++; });
  assert.equal(sim.castPower('wolves', { x: c.x + 40, z: c.z }).ok, true);
  run(sim, 90);
  for (const p of citizens(st)) if (hp0.has(p.id) && p.health < hp0.get(p.id) - 1) bitten++;
  assert.ok(bitten > 0, 'the pack drew blood');
});

test('a cast at the hazard cap still takes effect: the least important hazard gives way (finding: silent hard cap)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  st.hazards.length = 0;
  for (let i = 0; st.hazards.length < HARD_CAP; i++) {
    st.hazards.push({ id: 900000 + i, kind: 'quake', x: -1500 + (i % 30), z: -1500, y: 0, r: 1, t0: i, dur: 1e6, power: 0.05, source: 'world', data: { tk: 0 } });
  }
  assert.equal(sim.castPower('curse', { x: c.x, z: c.z }).ok, true);
  assert.ok(st.hazards.length <= HARD_CAP, 'never above the cap');
  assert.ok(st.hazards.some((h) => h.kind === 'curse'), 'the curse exists');
  assert.ok(!st.hazards.some((h) => h.id === 900000), 'the oldest world tremor gave way');
});

test('a Golden Age keeps natural sickness out, but not a plague the god sends (finding: plague during golden age)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  assert.equal(sim.castPower('golden_age', {}).ok, true);
  const p = citizens(st).find((q) => !(q.sick > 0));
  assert.equal(sim.api.infectPerson(p, 1), false, 'nature cannot take hold');
  assert.equal(sim.api.infectPerson(p, 1, { byGod: true }), true, 'the god still can');
  assert.match(POWER_BY_ID.golden_age.desc, /save one you send yourself/);
  void c;
});

test('a plea for a sign met by wrath is answered in dread, not joy (finding: curse answered a sign prayer with grace XP)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const who = citizens(st)[0];
  const pr = { id: 777777, kind: 'sign', x: who.x, z: who.z, personId: who.id, t0: st.time.t, expires: st.time.t + 500, text: 'Show us', answered: false };
  st.prayers.push(pr);
  const xp = xpLog(sim);
  sim.events.emit('deed', { type: 'curse', good: false, x: who.x, z: who.z, r: 40, amount: 10 });
  assert.equal(pr.answered, true);
  assert.equal(pr.dread, true);
  assert.ok(!xp['Answered a prayer'], 'no grace for it');
  assert.ok(xp['A sign of wrath'] > 0);
  assert.ok(who.fear >= 30);
  void c;
});

test('repeating a form action on the same spot earns less each time; a new place is fresh (finding: form spam XP)', () => {
  const sim = fresh(), st = sim.state;
  const a = actNovelty(st, 'roar', 100, 100), b = actNovelty(st, 'roar', 105, 100), d = actNovelty(st, 'roar', 110, 100);
  assert.equal(a, 1);
  assert.ok(b < 0.3 && d < b, `${a} > ${b} > ${d}`);
  assert.equal(actNovelty(st, 'roar', 900, 900), 1, 'elsewhere it is new');
  assert.equal(actNovelty(st, 'leap', 100, 100), 1, 'another act is new');
});

test('reshaping the same ground back and forth earns almost nothing after the first stroke (finding: sculpt XP farm)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center, x = c.x + 260, z = c.z + 260;
  const per = [];
  for (let k = 0; k < 6; k++) {
    const xp = xpLog(sim);
    const id = k % 2 ? 'lower' : 'raise';
    sim.castPower(id, { x, z }, { phase: 'start', dt: 0 });
    for (let i = 0; i < 8; i++) sim.castPower(id, { x, z }, { phase: 'hold', dt: 0.25 });
    sim.castPower(id, { x, z }, { phase: 'end', dt: 0 });
    run(sim, 1);
    per.push(Object.values(xp).reduce((s, v) => s + v, 0));
  }
  const later = per.slice(2).reduce((s, v) => s + v, 0);
  assert.ok(per[0] > 0, 'the first stroke is a deed');
  assert.ok(later < per[0] * 1.5, `four more strokes on the same spot add little: ${per.map((v) => v.toFixed(1)).join(' ')}`);
});

test('Charis routs a war-band and pays for the war it ends only when it ends (finding: Charis did not stop a raid)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  sim.debug.spawnThreat('raid');
  const raiders = () => st.people.filter((p) => p.alive && p.civId !== 0 && sim.api.isHostileToCiv(p));
  for (let t = 0; t < 900 && !(raiders().length && Math.min(...raiders().map((p) => Math.hypot(p.x - c.x, p.z - c.z))) < 500); t += 0.25) sim.step(0.25);
  const r0 = raiders(); assert.ok(r0.length > 0, 'a war-band is coming');
  const x = r0.reduce((a, p) => a + p.x, 0) / r0.length, z = r0.reduce((a, p) => a + p.z, 0) / r0.length;
  const xp = xpLog(sim);
  assert.equal(sim.castPower('sig_aphrodite', { x, z }).ok, true);
  run(sim, 30);
  const party = st.living.parties.find((p) => p.kind === 'raid');
  assert.ok(!party || ['return', 'home', 'lost'].includes(party.state), 'the band turned for home: ' + (party && party.state));
  assert.ok(xp['ended a war with love'] > 0, 'XP for the war it ended');
});

test('early kill XP is scaled to how many people there are (finding: one early bolt out-levels helping)', () => {
  const sim = new Simulation(); sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' }); run(sim, 2);
  const st = sim.state, pop = citizens(st).length;
  let base4 = 0, kills = 0;
  sim.events.on('person:died', (e) => { if (e.p.civId === 0 && e.byGod) { kills++; base4 += e.p.hero ? 25 : 4; } });
  const xp = xpLog(sim);
  const p = citizens(st).find((q) => !q.hero);
  sim.castPower('lightning', { x: p.x, z: p.z });
  run(sim, 1);
  assert.ok(kills > 0, 'the bolt killed');
  assert.ok(pop < KILL_FULL_POP);
  assert.ok(xp['mortals slain'] < base4 * 0.6, `${xp['mortals slain'].toFixed(2)} XP for ${kills} lives (full weight ${base4}) in a people of ${pop}`);
});

test('one Metamorphosis "restore" gives back everyone shaped nearby; Breath of Life wakes statues (finding: tedious undo)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  assert.equal(sim.castPower('petrify', { x: c.x, z: c.z }).ok, true);
  run(sim, 4);
  const stone = () => st.people.filter((p) => p.alive && p.civId === 0 && p.shape === 'stone').length;
  const n = stone(); assert.ok(n >= 5, `${n} turned to stone`);
  sim.castPower('metamorph', { x: c.x, z: c.z }, { shape: 'restore' });
  assert.ok(stone() <= n * 0.2, `${stone()} of ${n} still stone`);
  sim.castPower('petrify', { x: c.x, z: c.z });
  run(sim, 4);
  const m = stone(); assert.ok(m > 0);
  sim.castPower('resurrect', { x: c.x, z: c.z });
  assert.ok(stone() < m, 'Breath of Life gave some back their shape');
});

test('Bounty of the Deep feeds a city with no boats (finding: sea powers did nothing in a boatless city)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const food0 = st.civ.res.food, sea = nearestSea(st, c);
  assert.ok(sea, 'the city has a coast');
  const r = sim.castPower('sea_bounty', sea);
  assert.equal(r.ok, true, r.reason);
  assert.ok(st.civ.res.food > food0 + 20, `food ${food0} -> ${st.civ.res.food}`);
});

test('a descending animal lands clear of the great hearth (finding: horse inside the fire)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const fire = st.buildings.find((b) => b.type === 'campfire');
  assert.ok(fire);
  assert.equal(sim.descend('horse', fire.x, fire.z).ok, true);
  const f = st.god.form;
  assert.ok(Math.hypot(f.x - fire.x, f.z - fire.z) > 4, 'not in the flames');
  assert.ok(Math.hypot(f.x - fire.x, f.z - fire.z) < 20, 'but close by');
  sim.ascend();
  void c;
});

test('the text helpers: capitalised sentence starts, lower-case creatures in prose, lists with "and", filtered names', () => {
  assert.equal(fill('{name} prays.', { name: 'a mortal' }), 'A mortal prays.');
  assert.equal(fill('says {name}.', { name: 'a mortal' }), 'says a mortal.');
  assert.equal(proseName(CREATURE_BY_ID.harpy), 'harpy flock');
  assert.equal(proseName({ name: 'Pegasus', properName: true }), 'Pegasus');
  assert.equal(listJoin(['wood']), 'wood');
  assert.equal(listJoin(['wood', 'food']), 'wood and food');
  assert.equal(listJoin(['wood', 'stone', 'food']), 'wood, stone and food');
  for (const [a, b] of [['Iph', 'one'], ['Dem', 'on'], ['Dem', 'one'], ['Iph', 'phone'], ['Dem', 'xios'], ['Hel', 'xia'], ['Leo', 'on'], ['Ale', 'eia']]) assert.equal(nameOk(a, b), false, a + b);
  const rng = new RNG(5);
  for (let i = 0; i < 400; i++) for (const sx of ['m', 'f']) {
    const n = coinName(NAME_PARTS[sx], rng);
    assert.ok(!/^(iphone|demon|demone)$/i.test(n) && !/[^aeiou]x/i.test(n), n);
  }
});

test('power descriptions say what the powers now do', () => {
  assert.match(POWER_BY_ID.wolves.desc, /falls on the people/);
  assert.match(POWER_BY_ID.fog.desc, /turn for home/);
  assert.match(POWER_BY_ID.sig_aphrodite.desc, /go home/);
  assert.match(POWER_BY_ID.firestorm.desc, /rain/i);
  assert.match(POWER_BY_ID.metamorph.desc, /wide circle/);
  assert.match(POWER_BY_ID.banish.desc, /quarter/);
});

test('Veil of Mist turns back a war-band already in the streets, and pays for it only then (finding: fog did nothing)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  sim.debug.spawnThreat('raid');
  const party = () => st.living.parties.find((p) => p.kind === 'raid');
  for (let t = 0; t < 1200 && !(party() && party().state === 'assault'); t += 0.25) sim.step(0.25);
  assert.equal(party() && party().state, 'assault', 'the band is in the streets');
  const xp = xpLog(sim);
  assert.equal(sim.castPower('fog', {}).ok, true);
  assert.ok(!xp['raiders lost in the mist'], 'nothing paid at the cast');
  run(sim, 120);
  const p = party();
  assert.ok(!p || ['return', 'home', 'lost'].includes(p.state), 'they lost their way home: ' + (p && p.state));
  assert.ok(xp['raiders lost in the mist'] > 0);
  void c;
});

test('fire in rain says so; the god\'s own rain puts the god\'s fire out (finding: firestorm fizzled silently)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const lines = []; sim.events.on('log', (e) => lines.push(e.text));
  sim.api.setWeather('rain', 200); st.weather.rain = 1; st.weather.wetness = 1;
  sim.castPower('firestorm', { x: c.x + 60, z: c.z });
  assert.ok(lines.some((t) => /Rain hisses on your fire/.test(t)), 'the rain is named');
  sim.api.setWeather('rain', 200, { byGod: true });
  sim.castPower('fire', { x: c.x - 60, z: c.z });
  assert.ok(lines.some((t) => /Your own rain is falling here/.test(t)), 'the god\'s own rain');
});

test('a possessed Pegasus strikes a spring and wounds no one (finding: its act hurt a citizen)', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center;
  const peg = sim.api.spawnCreature('pegasus', c.x + 30, c.z + 30, { owner: 'god', stance: 'guard', count: 1 });
  assert.equal(sim.possess(peg.id).ok, true);
  const hp = new Map(citizens(st).map((p) => [p.id, p.health]));
  let springs = 0; sim.events.on('hazard:added', (e) => { if (e.h.kind === 'spring') springs++; });
  for (let i = 0; i < 12; i++) sim.api.stepForm(0.25, { moveX: 0, moveZ: 0, sprint: false, up: false, down: false, action: i === 0 });
  assert.ok(springs >= 1, 'a spring runs');
  for (const p of citizens(st)) if (hp.has(p.id)) assert.ok(p.health >= hp.get(p.id) - 1e-6, `${p.name} was not hurt`);
  sim.ascend();
});
