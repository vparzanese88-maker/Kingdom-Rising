// hud: every option the interface offers for a power is one the REAL simulation acts on (docs/ARCHITECTURE.md §5:
// castPower opts.variant / shape / stance), every deed counter the sim keeps has a proper label, and the creature
// list groups what is abroad in the world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt } from '../../src/sim/world.js';
import { POWERS, POWER_BY_ID } from '../../src/sim/data/powers.js';
import { AGES } from '../../src/sim/data/ages.js';
import { CREATURES } from '../../src/sim/data/creatures.js';
import { VARIANTS, SHAPES, STANCES, FOLLOW_STANCE, STANCE_NAME, takesStance, variantChoices, seasonChoice, deedLabel, sortedDeeds } from '../../src/ui/hud/text.js';
import { creatureGroups } from '../../src/ui/hud/creatures.js';

function world(godId = 'demeter', level = 30) {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId, peopleId: 'pedioi' });
  sim.debug.setLevel(level);
  return sim;
}
const at = (sim) => ({ x: sim.state.civ.center.x + 40, z: sim.state.civ.center.z + 40 });

test('Turn of the Seasons: each offered mode sets the season lock the strip then shows as chosen', () => {
  const sim = world('demeter');
  const expected = { spring: 0, summer: 1, autumn: 2, winter: 3, release: null };
  assert.deepEqual(VARIANTS.sig_demeter.map((v) => v.id), Object.keys(expected));
  for (const v of VARIANTS.sig_demeter) {
    const r = sim.castPower('sig_demeter', at(sim), { variant: v.id });
    assert.ok(r && r.ok, `${v.id}: ${r && r.reason}`);
    assert.equal(sim.state.time.seasonLock, expected[v.id], v.id);
    assert.equal(seasonChoice(sim.state.time.seasonLock), v.id);
    if (expected[v.id] !== null) assert.equal(sim.state.time.season, expected[v.id], 'the season is hers at once');
  }
});

test('Veins of the Earth: each offered kind seeds that kind of node, under either spelling, with a caution before its age', () => {
  const sim = world('hephaestus');
  const st = sim.state;
  const offered = variantChoices('ore_gift', null, 5);
  assert.deepEqual(offered.map((o) => o.ids[0]), ['stone', 'ore', 'marble', 'crystal']);
  assert.ok(offered.every((o) => o.early === ''), 'nothing is early in the last age');
  const crystal = VARIANTS.ore_gift.find((v) => v.id === 'crystal');
  st.civ.age = 0;
  const early = variantChoices('ore_gift', ['stone', 'metal', 'marble', 'aether'], st.civ.age, (i) => AGES[i].name);
  assert.deepEqual(early.map((o) => o.id), ['stone', 'metal', 'marble', 'aether'], 'the strip uses the spellings the controller knows');
  assert.equal(early[0].early, '');
  assert.match(early[3].early, new RegExp(AGES[crystal.minAge].name));
  let n = 0;
  // a fresh dry spot for every cast, well clear of the last (veins of one kind within 30 m merge)
  const spot = () => { for (;;) { const c = st.civ.center, ang = ++n * 0.61, r = 60 + n * 9, p = { x: c.x + Math.cos(ang) * r, z: c.z + Math.sin(ang) * r }; if (heightAt(st.world, p.x, p.z) > st.world.seaLevel + 3) return p; if (n > 400) throw new Error('no dry land'); } };
  const seed = (kind) => { const p = spot(); const before = st.world.nodes.length; const r = sim.castPower('ore_gift', p, { variant: kind }); assert.ok(r && r.ok, `${kind}: ${r && r.reason}`); return st.world.nodes.slice(before); };
  for (const o of offered) for (const spelling of o.ids) {
    const made = seed(spelling);
    assert.equal(made.length, 1, spelling);
    assert.equal(made[0].kind, o.ids[0], `${spelling} seeds ${o.ids[0]}`);
  }
});

test('Sunfire and the shape powers: the offered ids are the ones the sim branches on', () => {
  const sim = world('apollo');
  for (const v of VARIANTS.sig_apollo) {
    const before = sim.state.hazards.length;
    const r = sim.castPower('sig_apollo', at(sim), { variant: v.id });
    assert.ok(r && r.ok, `${v.id}: ${r && r.reason}`);
    const h = sim.state.hazards.slice(before).find((x) => x.kind === 'sunbeam');
    assert.ok(h, 'a sunbeam hazard');
    assert.equal(h.data.variant, v.id);
  }
  assert.deepEqual(SHAPES.metamorph.map((s) => s.id), ['beast', 'tree', 'stone', 'restore']);
  assert.deepEqual(SHAPES.sig_hades.map((s) => s.id), ['host', 'harvest']);
  const hades = world('hades');
  for (const s of SHAPES.sig_hades) {
    const before = hades.state.hazards.length;
    const r = hades.castPower('sig_hades', at(hades), { shape: s.id });
    assert.ok(r && r.ok, `${s.id}: ${r && r.reason}`);
    const gate = hades.state.hazards.slice(before).find((x) => x.kind === 'gate');
    assert.ok(gate, 'a gate hazard');
    assert.equal(gate.data.shape, s.id);
  }
});

test('stances: every summoning power takes the three the strip offers, and a creature also obeys Follow', () => {
  const sim = world('ares');
  assert.deepEqual(STANCES.map((s) => s.id), ['guard', 'roam', 'ravage']);
  for (const p of POWERS) if (p.id.startsWith('summon_')) assert.ok(takesStance(p.id), p.id);
  for (const id of ['sig_ares', 'shades', 'sig_hades']) { assert.ok(POWER_BY_ID[id], id); assert.ok(takesStance(id), id); }
  assert.ok(!takesStance('lightning') && !takesStance(''));
  for (const s of STANCES) {
    const before = sim.state.creatures.length;
    const r = sim.castPower('summon_dryad', at(sim), { stance: s.id });
    assert.ok(r && r.ok, `${s.id}: ${r && r.reason}`);
    const made = sim.state.creatures.slice(before);
    assert.ok(made.length >= 1);
    assert.ok(made.every((c) => c.stance === s.id && c.owner === 'god'), `summoned as ${s.id}`);
  }
  const before = sim.state.creatures.length;
  assert.ok(sim.castPower('sig_ares', at(sim), { stance: 'roam' }).ok);
  assert.ok(sim.state.creatures.slice(before).every((c) => c.type === 'spartos' && c.stance === 'roam'));
  const c = sim.state.creatures[0];
  for (const s of STANCES.concat([FOLLOW_STANCE])) {
    assert.deepEqual(sim.commandCreature(c.id, { stance: s.id }), { ok: true });
    assert.equal(c.stance, s.id);
    assert.ok(STANCE_NAME[s.id]);
  }
  // an order that cannot be carried out comes back with a reason the inspect panel can show
  c.owner = 'wild';
  const refused = sim.commandCreature(c.id, { stance: 'guard' });
  assert.equal(refused.ok, false);
  assert.ok(refused.reason && refused.reason.length > 5);
});

test('every deed counter the simulation keeps has a label; first-time markers are not listed as tallies', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const keys = new Set();
  const walk = (dir) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?:god\.deed|countDeed)\((?:st, )?'([a-zA-Z]+)'/g)) keys.add(m[1]); } };
  walk(new URL('../../src/sim', import.meta.url).pathname);
  assert.ok(keys.size > 30, 'found the sim\'s deed counters');
  const src = fs.readFileSync(new URL('../../src/ui/hud/text.js', import.meta.url), 'utf8');
  for (const k of keys) assert.match(src, new RegExp(`[ {]${k}: '`), `"${k}" has no written label`);
  for (const k of ['prayersAnswered', 'prayersIgnored']) assert.ok(/prayers/i.test(deedLabel(k)));
  assert.deepEqual(sortedDeeds({ possessed_gryphon: 1, healed: 2.6, casts: 4, shaped: 0.2 }), ['casts', 'healed']);
});

test('creatureGroups: one row per master and kind, the god\'s own first, the dead left out', () => {
  const mk = (id, type, owner, stance, hp = 10, extra = {}) => ({ id, type, owner, stance, hp, maxHp: 20, alive: true, anim: 'idle', ...extra });
  const groups = creatureGroups([
    mk(5, 'harpy', 'wild', 'ravage'), mk(2, 'spartos', 'god', 'guard'), mk(1, 'spartos', 'god', 'roam', 20), mk(9, 'titan', 'titan', 'ravage', 20, { anim: 'attack' }),
    mk(7, 'spartos', 'god', 'guard', 5, { alive: false }), mk(3, 'dryad', 'god', 'guard', 20, { possessed: true }),
  ]);
  assert.deepEqual(groups.map((g) => g.key), ['god|dryad', 'god|spartos', 'titan|titan', 'wild|harpy']);
  const sp = groups[1];
  assert.deepEqual(sp.members.map((c) => c.id), [1, 2]);
  assert.equal(sp.stance, 'mixed');
  assert.equal(sp.hp / sp.maxHp, 0.75);
  assert.equal(groups[0].possessed, true);
  assert.equal(groups[2].fighting, 1);
  assert.deepEqual(creatureGroups(null), []);
  for (const c of CREATURES) assert.ok(c.name && c.desc, c.id);
});
