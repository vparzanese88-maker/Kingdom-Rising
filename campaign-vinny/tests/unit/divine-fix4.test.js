// Divine · fix wave 4: sculpting damage is the god's deed; early levelling (helping is rewarded like harming, a massacre
// gets no young-god boost); the crisis lines (a war-band is 'them'); the Maw of the Deep is told.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { CRISES, prosperityXp } from '../../src/sim/divine/index.js';
import { youngMult } from '../../src/sim/divine/god.js';
import { nearestShore } from '../../src/sim/divine/hazards/sea.js';

const DAY = 120;
const fresh = (seed = 7, godId = 'zeus') => { const s = new Simulation(); s.newGame({ seed, godId, peopleId: 'pedioi' }); return s; };
const step = (s, secs) => { for (let i = 0; i < secs * 4; i++) s.step(0.25); };

test('Raise Land under a home: what it cracks and topples is the god\'s deed (byGod), told once, and felt as harm', () => {
  const s = fresh(7); step(s, 120);
  const st = s.state, b = st.buildings.find((o) => o.civId === 0 && o.type !== 'campfire' && o.status === 'active');
  const ruined = [], deeds = [], rects = [];
  s.events.on('building:ruined', (e) => ruined.push(e));
  s.events.on('deed', (d) => deeds.push(d));
  s.events.on('world:heightChanged', (r) => rects.push(r));
  s.castPower('raise', { x: b.x, z: b.z }, { phase: 'start', dt: 1 / 30, scale: 1 });
  for (let i = 0; i < 60; i++) s.castPower('raise', { x: b.x + 3, z: b.z }, { phase: 'hold', dt: 1 / 30, scale: 1 });
  s.castPower('raise', { x: b.x, z: b.z }, { phase: 'end', scale: 1 });
  assert.ok(rects.length && rects.every((r) => r.byGod === true), 'the god\'s sculpting marks its heave as the god\'s');
  assert.equal(b.status, 'ruin');
  assert.ok(ruined.length >= 1 && ruined.every((e) => e.byGod === true && e.cause === 'earth'));
  assert.ok(deeds.some((d) => d.type === 'ruin' && d.good === false), 'the people feel it as harm');
});

test('ground moved by something other than the god (the city terracing its own site) is not the god\'s', () => {
  const s = fresh(7); step(s, 30);
  const rects = []; s.events.on('world:heightChanged', (r) => rects.push(r));
  const c = s.state.civ.center;
  s.events.emit('world:heightChanged', { x0: c.x - 5, z0: c.z - 5, x1: c.x + 5, z1: c.z + 5 });
  assert.equal(rects[0].byGod, undefined);
});

test('razing gets no young-god boost (like killing); helping does', () => {
  const s = fresh(7);
  const got = [];
  s.events.on('god:xp', (e) => got.push(e));
  s.api.awardXp('wrath', 10, 'buildings razed');
  s.api.awardXp('grace', 10, 'sent rain');
  assert.equal(got[0].amount, 10);
  assert.ok(Math.abs(got[1].amount - 10 * youngMult(1)) < 1e-9);
});

test('one early Bolt of Zeus on a day-1 tribe no longer out-levels days of helping (and still pays)', () => {
  const s = fresh(7);
  s.debug.fastForward(1);
  let xp = 0; s.events.on('god:xp', (e) => { xp += e.amount; });
  const c = s.state.civ.center;
  s.castPower('sig_zeus', { x: c.x, z: c.z });
  step(s, 30);
  assert.ok(xp > 60, `destruction still rewards (${Math.round(xp)} XP)`);
  assert.ok(xp < 224, `but one blow is not level 3 at once (${Math.round(xp)} XP)`);
});

test('the prosperity watch: a city that grows while the god helps earns grace once a day; not while the god harms it', () => {
  assert.equal(prosperityXp(0, 0), 6);
  assert.equal(prosperityXp(2, 1), 6 + 8 + 2);
  assert.equal(prosperityXp(50, 50), 30, 'capped: a great city\'s day adds little to a great god');
  const run = (harm) => {
    const s = fresh(7); step(s, 10);
    const got = []; s.events.on('god:xp', (e) => { if (e.reason === 'the people prosper') got.push(e.amount); });
    const c = s.state.civ.center;
    for (let d = 0; d < 4; d++) {
      s.events.emit('deed', { type: harm ? 'smite' : 'heal', x: c.x, z: c.z, r: 40, amount: 1, powerId: 'heal', good: !harm, answers: [] });
      step(s, DAY);
    }
    return got;
  };
  const kind = run(false), cruel = run(true);
  assert.ok(kind.length >= 3, `a day's grace for each day of help (${kind.length})`);
  assert.equal(cruel.length, 0);
});

test('a kind god levels in its first days by the city it keeps', () => {
  const s = fresh(7);
  const st = s.state;
  for (let d = 0; d < 5; d++) {
    const c = st.civ.center;
    s.castPower('harvest', { x: c.x, z: c.z }); s.castPower('hearth', { x: c.x, z: c.z });
    step(s, DAY);
  }
  assert.ok(st.god.level >= 2, `level ${st.god.level} after five days of tending`);
});

test('the crisis lines take turns, and a war-band is "them", never "him"', () => {
  for (const c of CRISES) {
    assert.ok(Array.isArray(c.text) && c.text.length >= 3, c.key);
    for (const line of c.text) assert.ok(!/\bhim\b/.test(line), line);
  }
  assert.ok(CRISES.find((c) => c.key === 'Siege').text[0].includes('turned them back'));
});

test('the Maw of the Deep is told when it opens', () => {
  const s = fresh(13, 'poseidon'); s.debug.unlockAll(); step(s, 5);
  const logs = []; s.events.on('log', (e) => logs.push(e.text));
  const c = s.state.civ.center, at = nearestShore(s.state.world, c.x, c.z, true, 1500, 16);
  assert.ok(at, 'there is sea in reach');
  assert.equal(s.castPower('whirlpool', at).ok, true);
  assert.ok(logs.some((t) => /maw of the deep/.test(t)), logs.join(' | '));
});
