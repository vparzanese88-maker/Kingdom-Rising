// hud: the read-only summaries the top bar and the civilization panel are built from, and the power status the
// hotbar and codex show (with and without the divine sim's own api).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ageChecklist, buildingCounts, roleCounts, dayPhaseWord } from '../../src/ui/hud/civinfo.js';
import { powerStatus, powerTooltip, sortedDeeds, deedLabel, alignmentWord, usageHint, variantChoices, SHAPES, VARIANTS, STANCES } from '../../src/ui/hud/text.js';
import { fmt, fmtSigned, esc, roman, titleCase, plural } from '../../src/ui/hud/util.js';
import { AGES } from '../../src/sim/data/ages.js';
import { BUILDING_BY_ID } from '../../src/sim/data/buildings.js';
import { POWERS, POWER_BY_ID, MASTERY_USES } from '../../src/sim/data/powers.js';
import { STANCES as CTL_STANCES, POWER_SHAPES, POWER_VARIANTS } from '../../src/game/powerCasting.js';

const civState = (over = {}) => ({
  civ: { age: 0, ageProgress: 0, stats: { pop: 0 }, res: { knowledge: 0, aether: 0 }, ...over },
  buildings: [], people: [],
});

test('ageChecklist lists what the next age asks for and measures progress', () => {
  const req = AGES[0].requires;
  const empty = ageChecklist(civState());
  assert.equal(empty.final, false);
  assert.equal(empty.next, AGES[1]);
  assert.equal(empty.items.length, (req.pop ? 1 : 0) + (req.knowledge ? 1 : 0) + (req.aether ? 1 : 0) + (req.buildings || []).length);
  assert.ok(empty.items.every((it) => !it.ok));
  assert.equal(empty.frac, 0);

  const st = civState({ stats: { pop: req.pop || 0 }, res: { knowledge: req.knowledge || 0, aether: req.aether || 0 } });
  st.buildings = (req.buildings || []).map((type, i) => ({ id: i + 1, type, civId: 0, status: 'active', progress: 1 }));
  const done = ageChecklist(st);
  assert.ok(done.items.every((it) => it.ok), JSON.stringify(done.items));
  assert.equal(done.frac, 1);
});

test('ageChecklist: sites count as started, foreign buildings and ruins do not count, upgrades do', () => {
  const req = AGES[0].requires;
  const type = (req.buildings || [])[0];
  if (!type) return;
  const st = civState();
  st.buildings = [{ id: 1, type, civId: 0, status: 'site', progress: 0.4 }, { id: 2, type, civId: 3, status: 'active', progress: 1 }, { id: 3, type, civId: 0, status: 'ruin', progress: 1 }];
  const it = ageChecklist(st).items.find((x) => x.building === type);
  assert.equal(it.ok, false);
  assert.equal(it.have, 0.4);
  const up = BUILDING_BY_ID[type] && BUILDING_BY_ID[type].upTo;
  if (up) {
    st.buildings = [{ id: 4, type: up, civId: 0, status: 'active', progress: 1 }];
    assert.equal(ageChecklist(st).items.find((x) => x.building === type).ok, true, `a ${up} should satisfy the need for a ${type}`);
  }
});

test('ageChecklist trusts the sim’s ageProgress when it reports one, survives junk, and knows the last age', () => {
  assert.equal(ageChecklist(civState({ ageProgress: 0.37 })).frac, 0.37);
  assert.equal(ageChecklist(civState({ ageProgress: 7 })).frac, 1);
  const junk = ageChecklist({ civ: { age: NaN, stats: {}, res: {} } });
  assert.ok(Number.isFinite(junk.frac));
  const last = ageChecklist(civState({ age: AGES.length - 1 }));
  assert.equal(last.final, true);
  assert.equal(last.frac, 1);
  assert.equal(ageChecklist(civState({ age: 99 })).final, true);
});

test('buildingCounts and roleCounts only count the player’s living city', () => {
  const st = civState();
  const house = Object.keys(BUILDING_BY_ID).find((k) => BUILDING_BY_ID[k].cat === 'house');
  st.buildings = [{ type: house, civId: 0, status: 'active' }, { type: house, civId: 0, status: 'active' }, { type: house, civId: 0, status: 'site' }, { type: house, civId: 0, status: 'ruin' }, { type: house, civId: 2, status: 'active' }, { type: 'not_a_building', civId: 0, status: 'active' }];
  const b = buildingCounts(st);
  assert.deepEqual([b.total, b.sites, b.ruins, b.byCat.house, b.byType[house], b.byCat.civic], [3, 1, 1, 2, 2, 1]);
  st.people = [{ civId: 0, alive: true, role: 'farmer' }, { civId: 0, alive: true, role: 'farmer' }, { civId: 0, alive: false, role: 'farmer' }, { civId: 1, alive: true, role: 'raider' }, { civId: 0, alive: true, role: 'priest' }];
  assert.deepEqual(roleCounts(st), { byRole: { farmer: 2, priest: 1 }, total: 3 });
  assert.deepEqual(buildingCounts({}), { byCat: {}, byType: {}, total: 0, sites: 0, ruins: 0 });
});

test('dayPhaseWord wraps and never returns nothing', () => {
  assert.equal(dayPhaseWord(0.5), 'Midday');
  assert.equal(dayPhaseWord(0), 'Night');
  assert.equal(dayPhaseWord(1.5), 'Midday');
  assert.equal(dayPhaseWord(-0.5), 'Midday');
  assert.equal(dayPhaseWord(NaN), 'Night');
});

test('powerStatus works from state alone and prefers the sim api when there is one', () => {
  const first = POWERS.find((p) => !p.signature && p.level <= 1), late = POWERS.find((p) => !p.signature && p.level >= 10), sig = POWERS.find((p) => p.signature);
  const god = { id: 'nobody', level: 1, unlocked: { [first.id]: true }, powers: { [first.id]: { uses: 7, rank: 2 } } };
  const bare = { state: { god } };
  const a = powerStatus(bare, first.id);
  assert.deepEqual([a.known, a.rank, a.uses, a.nextRankAt], [true, 2, 7, MASTERY_USES[2]]);
  assert.ok(a.radius >= first.radius);
  const b = powerStatus(bare, late.id);
  assert.equal(b.known, false);
  assert.equal(b.reason, `Unlocks at level ${late.level}`);
  const c = powerStatus(bare, sig.id);
  assert.equal(c.foreign, true);
  assert.match(c.reason, /^Signature of /);
  assert.equal(powerStatus(bare, 'no_such_power').known, false);
  assert.equal(powerStatus({ state: null }, first.id).known, false);

  const withSim = { state: { god }, sim: { canCast: () => ({ ok: false, reason: 'Not while the world is ending.' }), api: { powerInfo: () => ({ rank: 4, uses: 80, nextRankAt: 150, radius: 55 }) } } };
  const d = powerStatus(withSim, first.id);
  assert.deepEqual([d.known, d.reason, d.rank, d.uses, d.nextRankAt, d.radius], [false, 'Not while the world is ending.', 4, 80, 150, 55]);
  const throwing = { state: { god }, sim: { canCast() { throw new Error('boom'); }, api: { powerInfo() { throw new Error('boom'); }, powerRadius() { throw new Error('boom'); } } } };
  assert.equal(powerStatus(throwing, first.id).known, true);
});

test('powerTooltip describes every power without leaking markup, timers or internals', () => {
  const game = { state: { god: { id: 'zeus', level: 30, unlocked: {}, powers: {} } } };
  for (const p of POWERS) {
    const html = powerTooltip(game, p.id, { hint: 'Click to arm' });
    assert.ok(html.includes('eoh-tt-title'), p.id);
    assert.ok(!/undefined|NaN|\[object|opts\./.test(html), `${p.id}: ${html}`);
    assert.ok(!/cooldown|mana|charges?\b/i.test(html), `${p.id} speaks of a limit the game does not have`);
    assert.ok(usageHint(p).length > 8);
  }
  assert.equal(powerTooltip(game, 'no_such_power'), '');
});

test('every choice the context strip offers is one the controller passes on', () => {
  assert.deepEqual(STANCES.map((s) => s.id), CTL_STANCES);
  assert.deepEqual(Object.keys(SHAPES).sort(), Object.keys(POWER_SHAPES).sort());
  for (const id of Object.keys(POWER_SHAPES)) { assert.ok(POWER_BY_ID[id], id); assert.deepEqual(SHAPES[id].map((o) => o.id), POWER_SHAPES[id]); }
  assert.deepEqual(Object.keys(VARIANTS).sort(), Object.keys(POWER_VARIANTS).sort());
  for (const id of Object.keys(VARIANTS)) {
    assert.ok(POWER_BY_ID[id], id);
    // the strip takes whichever spelling of a choice the controller knows; none may be unknown to it
    for (const o of variantChoices(id, POWER_VARIANTS[id], 5)) assert.ok(POWER_VARIANTS[id].includes(o.id), `${id}: the controller does not know "${o.id}"`);
  }
  for (const list of [STANCES, ...Object.values(SHAPES), ...Object.values(VARIANTS)]) for (const o of list) assert.ok(o.name && o.tip, JSON.stringify(o));
});

test('deeds, alignment and number formatting read well', () => {
  assert.deepEqual(sortedDeeds({ zebra: 2, slain: 3, healed: 1, nothing: 0, broken: NaN }), ['healed', 'slain', 'zebra']);
  assert.equal(deedLabel('prayersAnswered'), 'Prayers answered');
  assert.equal(deedLabel('somethingNew'), 'Something New');
  assert.deepEqual([100, 30, 0, -30, -100, NaN].map(alignmentWord), ['Beloved', 'Benevolent', 'Inscrutable', 'Fearsome', 'Terrible', 'Inscrutable']);
  assert.deepEqual([0, 999, 9999, 12345, 250000, 1500000, NaN, undefined].map(fmt), ['0', '999', '9999', '12.3k', '250k', '1.5M', '0', '0']);
  assert.equal(fmtSigned(3.26, 1), '+3.3');
  assert.equal(fmtSigned(-12), '−12');
  assert.equal(esc('<b a="1">&\'</b>'), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;&lt;/b&gt;');
  assert.deepEqual([1, 4, 9, 12].map(roman), ['I', 'IV', 'IX', '12']);
  assert.equal(titleCase('stone_circle'), 'Stone circle');
  assert.deepEqual([plural(1, 'ruin'), plural(3, 'ruin'), plural(2, 'city', 'cities')], ['1 ruin', '3 ruins', '2 cities']);
});
