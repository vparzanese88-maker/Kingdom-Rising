// THE POWER MATRIX — every one of the god's powers, cast on the REAL simulation (all systems) over a grown city.
//
// One city is grown once and snapshotted; every case starts from a fresh load of that snapshot, so cases cannot
// disturb one another and each can be compared with a control run in which the god did nothing.
//   1. every power: castable with a valid target, returns ok, announces itself once, and has the concrete effect its
//      description promises (measured in the state, not assumed)
//   2. a place that will not do gets a readable reason — the same sentence from canCast(id, target) and castPower
//   3. there is no cooldown, charge, mana or cost anywhere: 20 casts of the same power inside one step all succeed
//   4. every mastery rank changes the magnitude of every power
//   5. each of the 18 aspects has a real, measurable effect
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { POWERS, POWER_BY_ID, ASPECTS, MASTERY_USES } from '../../src/sim/data/powers.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { heightAt } from '../../src/sim/world.js';

// ── the city ────────────────────────────────────────────────────────────────────────────────────
const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
function fresh(mutate) {
  const sim = new Simulation();
  sim.load(SNAP);
  if (mutate) mutate(sim);
  return sim;
}
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);

/** A numeric picture of the world, wide enough that any power's work shows up in it somewhere. */
function obs(sim) {
  const st = sim.state, w = st.world, o = {};
  let alive = 0, hp = 0, sick = 0, faith = 0, fear = 0, shapes = 0, heroes = 0, urges = 0;
  for (const p of st.people) {
    if (p.civId !== 0 || !p.alive) continue;
    alive++; hp += p.health; sick += p.sick > 0 ? 1 : 0; faith += p.faith; fear += p.fear; shapes += p.shape ? 1 : 0; heroes += p.hero ? 1 : 0; urges += p.urge ? 1 : 0;
  }
  Object.assign(o, { alive, hp, sick, faith, fear, shapes, heroes, urges });
  let bhp = 0, ruin = 0, burning = 0, site = 0, blessed = 0, n = 0, growth = 0;
  for (const b of st.buildings) {
    if (b.civId !== 0) continue;
    n++; bhp += b.hp; ruin += b.status === 'ruin' ? 1 : 0; burning += b.status === 'burning' ? 1 : 0; site += b.status === 'site' ? 1 : 0;
    blessed += b.blessedUntil > st.time.t ? 1 : 0; if (b.type === 'farm') growth += b.data.growth || 0;
  }
  Object.assign(o, { buildings: n, bhp, ruin, burning, site, blessed, growth });
  o.haz = {}; for (const h of st.hazards) o.haz[h.kind] = (o.haz[h.kind] || 0) + 1;
  o.cre = {}; for (const c of st.creatures) if (c.alive) o.cre[c.type] = (o.cre[c.type] || 0) + 1;
  o.fauna = st.fauna.filter((f) => f.alive).length;
  o.res = { ...st.civ.res };
  o.weather = st.weather.forced ? st.weather.forced.kind : '';
  o.mods = Object.keys(st.civ.mods);
  o.sea = w.seaLevel; o.season = st.time.season; o.lock = st.time.seasonLock; o.manifest = !!st.god.manifest; o.form = st.god.form ? st.god.form.type : null;
  let hs = 0, fs = 0;
  for (let i = 0; i < w.height.length; i++) { hs += w.height[i]; fs += w.fertility[i]; }
  o.land = hs; o.fert = fs; o.trees = w.trees.filter((t) => t.state === 0).length; o.nodes = w.nodes.length;
  o.xp = st.god.xp.grace + st.god.xp.wrath + st.god.xp.wonder;
  o.rivals = st.rivals.reduce((a, r) => a + r.attitude, 0);
  o.sun = st.weather.sunBoost || 0;
  return o;
}
/** Everything whose SIZE a mastery rank could change, right after a cast. */
function magnitude(sim, res) {
  const st = sim.state, o = obs(sim);
  o.radius = res && res.radius;
  o.hz = st.hazards.map((h) => [h.kind, +h.r.toFixed(3), h.dur === Infinity ? 'inf' : +h.dur.toFixed(3), +h.power.toFixed(4)]);
  o.cr = st.creatures.filter((c) => c.alive).map((c) => [c.type, Math.round(c.maxHp), Math.round(c.hp), +(c.scale || 1).toFixed(3)]);
  o.forced = st.weather.forced ? [st.weather.forced.kind, st.weather.forced.until === Infinity ? 'inf' : Math.round(st.weather.forced.until)] : null;
  o.modv = JSON.stringify(st.civ.mods);
  o.monument = st.buildings.filter((b) => b.type === 'divine_monument').map((b) => b.data.faith);
  o.nodeSum = st.world.nodes.reduce((a, n) => a + Math.min(1e6, n.amount), 0);
  o.formHp = st.god.form && st.god.form.id != null ? (st.creatures.find((c) => c.id === st.god.form.id) || {}).hp : null;
  o.urgeUntil = st.people.reduce((a, p) => a + (p.alive && p.urge ? p.urge.until : 0), 0);
  return JSON.stringify(o);
}

// ── places ──────────────────────────────────────────────────────────────────────────────────────
function seaNear(sim, depth = 6) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = 60; r < 1500; r += 20) for (let a = 0; a < 24; a++) {
    const x = c.x + Math.cos(a * 0.2618) * r, z = c.z + Math.sin(a * 0.2618) * r;
    if (Math.abs(x) < 1500 && Math.abs(z) < 1500 && heightAt(w, x, z) < w.seaLevel - depth) return { x, z };
  }
  throw new Error('no sea');
}
/** Open ground near the city with nothing built within `clear` metres; the i-th such place. */
function openGround(sim, i = 0, clear = 30) {
  const st = sim.state, w = st.world, c = st.civ.center;
  let k = 0;
  for (let r = 70; r < 700; r += 35) for (let a = 0; a < 16; a++) {
    const x = c.x + Math.cos(a * 0.3927) * r, z = c.z + Math.sin(a * 0.3927) * r;
    if (heightAt(w, x, z) < w.seaLevel + 3) continue;
    if (st.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < clear)) continue;
    if (clear >= 60 && !sim.canCast('monument', { x, z }).ok) continue;   // (the footprint of a great building reaches further than its centre)
    if (k++ === i) return { x, z };
  }
  throw new Error('no open ground');
}
const centre = (sim) => ({ x: sim.state.civ.center.x, z: sim.state.civ.center.z });
function aHouse(sim) {
  const st = sim.state, c = st.civ.center;
  const hs = st.buildings.filter((b) => b.civId === 0 && b.status === 'active' && /house|shelter|domus|insula/.test(b.type) && Math.hypot(b.x - c.x, b.z - c.z) > 40);
  return { x: hs[0].x, z: hs[0].z };
}
function mortal(sim, i = 0) {
  const ps = citizens(sim.state).filter((p) => !p.hero && p.age > 18 && !p.shape);
  const p = ps[i];
  return { x: p.x, z: p.z, entity: { kind: 'person', id: p.id } };
}
function beast(sim, type = 'centaur', o = { owner: 'god' }) {
  const c = sim.state.civ.center, cr = sim.api.spawnCreature(type, c.x + 20, c.z, o);
  return { x: cr.x, z: cr.z, entity: { kind: 'creature', id: cr.id }, cr };
}

/** Where (and after what preparation) each power is cast. `i` varies the target for repeated casts. */
function aim(sim, id, i = 0) {
  const st = sim.state, def = POWER_BY_ID[id];
  if (def.creature && CREATURE_BY_ID[def.creature].loco === 'swim') return seaNear(sim);
  switch (id) {
    case 'whirlpool': case 'wave': case 'sea_bounty': return seaNear(sim, 2);
    case 'banish': case 'possess': return beast(sim);
    case 'hero': return mortal(sim, i);
    case 'monument': return openGround(sim, 0, 60);   // (each monument raised takes its place off the list)
    case 'fire': return aHouse(sim);
    case 'clear': if (i === 0) sim.api.setWeather('storm', 600); return centre(sim);
    case 'heal': if (i === 0) for (const p of sim.api.peopleInRadius(st.civ.center.x, st.civ.center.z, 50)) if (p.civId === 0) { p.health = 40; } return centre(sim);
    case 'resurrect': if (i === 0) for (const p of sim.api.peopleInRadius(st.civ.center.x, st.civ.center.z, 50).slice(0, 8)) sim.api.killPerson(p, 'test', {}); return centre(sim);
    case 'herd': case 'wolves': case 'spring': case 'ore_gift': case 'forest': return openGround(sim, 0, 20);
    default: return centre(sim);
  }
}
function cast(sim, id, target, opts = {}) {
  const def = POWER_BY_ID[id];
  if (def.mode !== 'channel') return sim.castPower(id, target, opts);
  const res = sim.castPower(id, target, { ...opts, phase: 'start', dt: 0.05 });
  for (let k = 0; k < 40; k++) sim.castPower(id, target, { ...opts, phase: 'hold', dt: 0.05 });
  sim.castPower(id, target, { ...opts, phase: 'end' });
  return res;
}

// ── what each power must be seen to do ──────────────────────────────────────────────────────────
// k = { b: before, a: right after the cast, l: 20 s later, c: the control (no cast) 20 s later, ev: event counts, sim }
const hz = (kind) => (k) => (k.a.haz[kind] || 0) > (k.b.haz[kind] || 0);
const summoned = (type) => (k) => (k.a.cre[type] || 0) > (k.b.cre[type] || 0);
const EFFECT = {
  lightning: (k) => k.ev.lightning >= 1 && k.ev.impact >= 1 && (k.a.bhp < k.b.bhp || k.a.hp < k.b.hp || k.a.land !== k.b.land),
  rain: (k) => k.a.weather === 'rain',
  clear: (k) => k.b.weather === 'storm' && k.a.weather === 'clear',
  fog: (k) => k.a.weather === 'fog' && k.a.mods.includes('mist'),
  storm: (k) => k.a.weather === 'storm' && k.ev.lightning >= 1,
  rainbow: (k) => hz('blessing')(k) && k.l.faith > k.c.faith,
  snow: (k) => k.a.weather === 'snow' && k.a.growth < k.b.growth,
  tornado: (k) => hz('tornado')(k) && k.l.bhp < k.c.bhp,
  judgement: (k) => hz('judgement')(k) && k.l.alive < k.c.alive && k.ev.lightning > 20,
  sea_bounty: (k) => k.a.nodes === k.b.nodes + 1 && hz('blessing')(k),
  spring: (k) => hz('spring')(k) && k.a.nodes === k.b.nodes + 1 && k.a.fert > k.b.fert,
  wave: (k) => hz('wave')(k),
  whirlpool: (k) => hz('whirlpool')(k),
  flood: (k) => hz('flood')(k) && k.l.sea > k.c.sea + 1,
  deluge: (k) => hz('deluge')(k) && k.l.sea > k.c.sea + 1 && k.l.alive < k.c.alive,
  raise: (k) => k.a.land > k.b.land + 100,
  lower: (k) => k.a.land < k.b.land - 100,
  smooth: (k) => k.a.land !== k.b.land && k.ev['world:heightChanged'] >= 1,
  fertile: (k) => k.a.fert > k.b.fert && hz('blessing')(k),
  ore_gift: (k) => k.a.nodes === k.b.nodes + 1,
  quake: (k) => hz('quake')(k) && k.l.bhp < k.c.bhp,
  meteor: (k) => hz('meteor')(k) && k.l.bhp < k.c.bhp && k.l.land < k.c.land,
  volcano: (k) => hz('volcano')(k) && k.l.bhp < k.c.bhp,
  heal: (k) => k.a.hp > k.b.hp + 100 && k.a.xp > k.b.xp,
  harvest: (k) => k.a.res.food > k.b.res.food && hz('blessing')(k),
  forest: (k) => k.a.trees > k.b.trees,
  fertility: (k) => hz('blessing')(k) && k.l.mods.includes('fertility'),
  inspire: (k) => k.a.res.knowledge > k.b.res.knowledge,
  hero: (k) => k.a.heroes === k.b.heroes + 1,
  resurrect: (k) => k.a.alive > k.b.alive,
  golden_age: (k) => k.a.mods.includes('golden') && k.a.blessed > k.b.blessed,
  terror: (k) => hz('terror')(k) && k.a.fear > k.b.fear,
  curse: (k) => hz('curse')(k) && k.a.fert < k.b.fert,
  plague: (k) => k.a.sick > k.b.sick,
  reap: (k) => k.a.alive < k.b.alive,
  shades: summoned('shade'),
  tartarus: (k) => hz('chasm')(k) && k.l.land !== k.c.land && k.sim.state.hazards.some((h) => h.kind === 'chasm' && h.data.plan && h.data.plan.length > 100),
  fire: (k) => k.a.burning > k.b.burning || hz('fire')(k),
  hearth: (k) => k.a.blessed > k.b.blessed && hz('blessing')(k),
  forge: (k) => k.a.res.metal > k.b.res.metal || k.a.site < k.b.site,
  fury: (k) => k.a.mods.includes('fury'),
  scorch: (k) => k.a.alive < k.b.alive || k.a.bhp < k.b.bhp,
  firestorm: (k) => hz('firestorm')(k) && k.l.bhp < k.c.bhp && k.ev.impact > 10,
  herd: (k) => k.a.fauna > k.b.fauna,
  wolves: (k) => k.a.fauna > k.b.fauna,
  banish: (k) => !k.a.cre.centaur && k.ev['creature:banished'] === 1,
  manifest: (k) => k.a.manifest && !k.b.manifest && k.ev['god:manifest'] === 1,
  metamorph: (k) => k.a.shapes > k.b.shapes && k.ev.deed >= 1,
  monument: (k) => k.a.buildings === k.b.buildings + 1 && k.sim.state.buildings.some((b) => b.type === 'divine_monument'),
  possess: (k) => k.a.form === 'centaur' && k.ev['form:changed'] === 1,
  petrify: (k) => hz('petrify')(k) && k.l.shapes > k.c.shapes,
  world_end: (k) => hz('worldend')(k) && k.l.bhp < k.c.bhp && !!k.sim.state.story.flags.worldEnded,
  sig_zeus: (k) => k.a.alive < k.b.alive && k.a.bhp < k.b.bhp,
  sig_hera: (k) => k.a.mods.includes('decree') && k.a.rivals > k.b.rivals,
  sig_poseidon: (k) => hz('quake')(k) && hz('wave')(k) && k.a.land < k.b.land,
  sig_demeter: (k) => k.a.lock === 0 && k.a.mods.includes('demeter') && k.a.growth > k.b.growth,
  sig_athena: hz('aegis'),
  sig_apollo: (k) => hz('sunbeam')(k) && k.l.sun > 0.5,
  sig_artemis: hz('hunt'),
  sig_ares: summoned('spartos'),
  sig_aphrodite: (k) => hz('blessing')(k) && k.a.mods.includes('charis'),
  sig_hephaestus: (k) => summoned('colossus')(k) && k.a.bhp > k.b.bhp,
  sig_hermes: (k) => k.a.res.wood > k.b.res.wood && k.a.res.stone > k.b.res.stone && k.a.mods.includes('sandals'),
  sig_hades: (k) => hz('gate')(k) && (k.l.cre.shade || 0) > 0,
};
for (const p of POWERS) if (p.id.startsWith('summon_')) EFFECT[p.id] = summoned(p.creature);

const WATCHED = ['power:cast', 'deed', 'impact', 'lightning', 'hazard:added', 'creature:spawned', 'creature:banished', 'person:died', 'god:xp', 'god:manifest', 'world:heightChanged', 'form:changed'];

test('the matrix covers exactly the 78 powers of the game, and every one has a handler', () => {
  assert.equal(POWERS.length, 78);
  assert.deepEqual(Object.keys(EFFECT).sort(), POWERS.map((p) => p.id).sort());
});

// the control: the same city, 20 seconds on, the god's hands in its lap
const control = (() => { const sim = fresh(); run(sim, 20); return obs(sim); })();

for (const P of POWERS) {
  test(`power ${P.id}: castable on a real city, returns ok, and does what it says`, () => {
    const sim = fresh();
    const ev = Object.fromEntries(WATCHED.map((t) => [t, 0]));
    for (const t of WATCHED) sim.events.on(t, () => { ev[t]++; });
    const errors = []; const ce = console.error; console.error = (...a) => errors.push(a.join(' '));
    try {
      const target = aim(sim, P.id);
      assert.deepEqual(sim.canCast(P.id, target), { ok: true }, 'canCast agrees the target is good');
      const b = obs(sim);
      const res = cast(sim, P.id, target);
      assert.equal(res.ok, true, `refused: ${res.reason}`);
      assert.ok(ev['power:cast'] >= 1, 'power:cast announced');
      if (P.mode !== 'channel') assert.equal(ev['power:cast'], 1, 'announced exactly once');
      const a = obs(sim);
      run(sim, 20);
      const l = obs(sim);
      assert.ok(EFFECT[P.id]({ b, a, l, c: control, ev, sim }), `no concrete effect.\n before ${JSON.stringify(b)}\n after  ${JSON.stringify(a)}\n later  ${JSON.stringify(l)}\n control ${JSON.stringify(control)}\n events ${JSON.stringify(ev)}`);
    } finally { console.error = ce; }
    assert.deepEqual(errors, [], 'nothing was logged as an error');
  });
}

test('manifesting does something for every one of the twelve gods', () => {
  for (const godId of ['zeus', 'hera', 'poseidon', 'demeter', 'athena', 'apollo', 'artemis', 'ares', 'aphrodite', 'hephaestus', 'hermes', 'hades']) {
    const sim = fresh((s) => { s.state.god.id = godId; });
    const b = obs(sim), xp0 = b.xp;
    const res = sim.castPower('manifest', centre(sim));
    assert.equal(res.ok, true, godId);
    const a = obs(sim);
    assert.equal(sim.state.god.manifest, true, godId);
    assert.ok(a.xp > xp0, `${godId}: manifesting is a deed`);
    assert.ok(a.urges > b.urges || Object.keys(a.haz).length > 0 || a.faith !== b.faith || a.fear !== b.fear, `${godId}: the city reacts`);
    assert.equal(sim.castPower('manifest', centre(sim)).ok, true);
    assert.equal(sim.state.god.manifest, false, `${godId}: a second casting withdraws`);
  }
});

// ── 2. reasons ─────────────────────────────────────────────────────────────────────────────────────
test('a place that will not do gets the same readable reason from canCast and from castPower, and nothing changes', () => {
  const sim = fresh(), st = sim.state;
  const sea = seaNear(sim, 12);
  const built = (() => { const b = st.buildings.find((v) => v.civId === 0 && v.status === 'active'); return { x: b.x, z: b.z }; })();
  const hero = st.people.find((p) => p.alive && p.hero);
  const cases = [
    ['spring', sea, 'A spring needs rock to break from'],
    ['ore_gift', sea, 'The veins must be set in land'],
    ['herd', sea, 'Herds need land to graze'],
    ['wolves', sea, 'Wolves do not swim'],
    ['monument', sea, 'It needs ground to stand on'],
    ['monument', built, 'Something already stands here'],
    ['hero', sea, 'Choose a mortal'],
    ['banish', sea, 'Choose a creature'],
    ['possess', sea, 'Choose a creature'],
    ['hero', { x: hero.x, z: hero.z, entity: { kind: 'person', id: hero.id } }, `${hero.name} already carries your spark`],
    ['lightning', {}, 'Choose a place'],
    ['hero', {}, 'Choose a target'],
  ];
  for (const [id, target, reason] of cases) {
    const before = JSON.stringify(obs(sim)), casts = st.god.deeds.casts || 0;
    const can = sim.canCast(id, target);
    assert.deepEqual(can, { ok: false, reason }, `canCast ${id}`);
    const res = sim.castPower(id, target);
    assert.equal(res.ok, false, id); assert.equal(res.reason, reason, `castPower ${id}`);
    assert.match(res.reason, /^[A-Z][^{}<>_]+$/, 'a sentence a player can read');
    assert.equal(JSON.stringify(obs(sim)), before, `${id}: a refused cast changes nothing`);
    assert.equal(st.god.deeds.casts || 0, casts, 'and is not counted as a cast');
  }
  // without a target, canCast only answers "do I know this power?" (the HUD's power bar)
  for (const P of POWERS) assert.deepEqual(sim.canCast(P.id), { ok: true }, P.id);
  assert.equal(sim.canCast('no_such_power').ok, false);
  assert.match(sim.canCast('no_such_power').reason, /\w/);
});

test('a power not yet learned says at what level it comes; nothing else ever holds a power back', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const c = sim.state.civ.center;
  const can = sim.canCast('judgement', { x: c.x, z: c.z });
  assert.equal(can.ok, false);
  assert.match(can.reason, /20/, `"${can.reason}" names the level`);
  assert.equal(sim.castPower('judgement', { x: c.x, z: c.z }).ok, false);
  sim.debug.setLevel(20);
  assert.deepEqual(sim.canCast('judgement', { x: c.x, z: c.z }), { ok: true });
});

// ── 3. no timed limits ──────────────────────────────────────────────────────────────────────────
test('no power, power record or god state carries a cooldown, charge, mana, energy or cost', () => {
  const banned = /cooldown|cool_down|recharge|charges|mana|energy|stamina|cost|price|uses_left|ready(At|In)|nextCast|lockout/i;
  for (const P of POWERS) for (const key of Object.keys(P)) assert.doesNotMatch(key, banned, `${P.id}.${key}`);
  const sim = fresh(), g = sim.state.god;
  for (const key of Object.keys(g)) assert.doesNotMatch(key, banned, `god.${key}`);
  for (const P of POWERS) {
    const info = sim.api.powerInfo(P.id);
    for (const key of Object.keys(info)) assert.doesNotMatch(key, banned, `powerInfo(${P.id}).${key}`);
    const rec = g.powers[P.id];
    if (rec) assert.deepEqual(Object.keys(rec).sort(), ['rank', 'uses'], `${P.id} record holds only uses and rank`);
  }
});

for (const P of POWERS) {
  test(`power ${P.id}: twenty casts inside one step all succeed`, () => {
    const sim = fresh();
    const ce = console.error; const errors = []; console.error = (...a) => errors.push(a.join(' '));
    try {
      const t0 = sim.state.time.t;
      for (let i = 0; i < 20; i++) {
        const target = aim(sim, P.id, i);
        const res = P.mode === 'channel' ? sim.castPower(P.id, target, { phase: i === 0 ? 'start' : 'hold', dt: 0.05 }) : sim.castPower(P.id, target);
        assert.equal(res.ok, true, `cast ${i + 1} refused: ${res.reason}`);
      }
      assert.equal(sim.state.time.t, t0, 'no time passed between the casts');
      if (P.mode === 'channel') sim.castPower(P.id, aim(sim, P.id), { phase: 'end' });
      run(sim, 2);
      const st = sim.state;
      for (const p of st.people) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.health), 'people stay finite');
      for (const h of st.hazards) assert.ok(Number.isFinite(h.x) && Number.isFinite(h.r) && Number.isFinite(h.power), 'hazards stay finite');
    } finally { console.error = ce; }
    assert.deepEqual(errors, []);
  });
}

// ── 4. mastery ──────────────────────────────────────────────────────────────────────────────────
test('mastery: ranks come at 5, 20, 60 and 150 casts, and never lock anything', () => {
  assert.deepEqual(MASTERY_USES, [0, 5, 20, 60, 150]);
  const sim = fresh(), c = centre(sim);
  const ranks = [];
  sim.events.on('god:mastery', (e) => { if (e.powerId === 'rain') ranks.push([sim.state.god.powers.rain.uses, e.rank]); });
  for (let i = 0; i < 150; i++) assert.equal(sim.castPower('rain', c).ok, true);
  assert.deepEqual(ranks, [[5, 2], [20, 3], [60, 4], [150, 5]]);
});

for (const P of POWERS) {
  test(`power ${P.id}: every mastery rank changes its magnitude`, () => {
    const seen = [];
    for (let rank = 1; rank <= 5; rank++) {
      const sim = fresh((s) => { s.state.god.powers[P.id] = { uses: MASTERY_USES[rank - 1], rank }; });
      const target = aim(sim, P.id);
      let announced = null;
      sim.events.on('power:cast', (e) => { if (!announced) announced = e; });
      const res = cast(sim, P.id, target);
      assert.equal(res.ok, true, `rank ${rank} refused: ${res.reason}`);
      assert.equal(announced.rank, rank, 'cast at the rank the god holds');
      let m = magnitude(sim, announced);
      if (seen.includes(m)) { run(sim, 12); m = magnitude(sim, announced); }   // an effect that only shows as it plays out
      assert.ok(!seen.includes(m), `rank ${rank} is indistinguishable from a lower rank`);
      seen.push(m);
    }
  });
}

// ── 5. aspects ──────────────────────────────────────────────────────────────────────────────────
// Each measure returns a number from a fresh city with the aspect at the given rank; `up` says which way it must move.
const withAspect = (id, rank, mutate) => fresh((s) => { s.state.god.aspects[id] = rank; if (mutate) mutate(s); });
const xpOf = (sim) => { const x = sim.state.god.xp; return x.grace + x.wrath + x.wonder; };
const SCORCH_DICE = 16;
const ASPECT = {
  gentle_hand: { up: true, measure: (r) => withAspect('gentle_hand', r).api.powerRadius('heal') },
  answering_god: { up: true, measure: (r) => { const sim = withAspect('answering_god', r), c = centre(sim), x0 = xpOf(sim); sim.api.awardXp('grace', 100, 'answered a prayer', c.x, c.z); return xpOf(sim) - x0; } },
  evergreen: { up: true, measure: (r) => { const sim = withAspect('evergreen', r); sim.castPower('fertile', openGround(sim)); return sim.state.hazards.find((h) => h.kind === 'blessing').dur; } },
  shepherd: { up: true, measure: (r) => { const sim = withAspect('shepherd', r), t = beast(sim, 'cyclops', { owner: 'god', stance: 'guard' }); sim.api.damageCreature(t.cr, 100, 'test', {}); return t.cr.hp; } },
  mercy: { up: true, measure: (r) => {
    const sim = withAspect('mercy', r), c = centre(sim);
    sim.castPower('hearth', c);                                 // blessed ground
    const struck = sim.api.peopleInRadius(c.x, c.z, 60).filter((p) => p.civId === 0).slice(0, 10);
    for (const p of struck) sim.api.damagePerson(p, 1000, 'fever', {});       // a death blow for each of ten standing on it
    return struck.filter((p) => p.alive).length;
  } },
  beloved: { up: true, measure: (r) => { const sim = withAspect('beloved', r); for (const p of citizens(sim.state)) p.faith = 80; run(sim, 240); return citizens(sim.state).reduce((a, p) => a + p.faith, 0); } },
  forked_lightning: { up: true, measure: (r) => { const sim = withAspect('forked_lightning', r); let n = 0; sim.events.on('lightning', () => { n++; }); sim.castPower('lightning', centre(sim)); return n; } },
  dread_aspect: { up: true, measure: (r) => { const sim = withAspect('dread_aspect', r); for (const p of citizens(sim.state)) p.fear = 70; run(sim, 30); const m = sim.state.civ.mods.fear; return m ? m.work : 1; } },
  scorched_earth: { up: true, measure: (r) => {
    // three fires in three groves under a dry sky, measured while the blaze still spreads (20 s). A blaze is a chain of
    // embers, each a roll of the shared sim RNG, so one run is at the mercy of where an ember lands (one rng state put
    // rank 3 at 159 trees against rank 2's 175). The rule is about the fire, not one throw of the dice: the mean over
    // SCORCH_DICE fixed rng states (0 = the snapshot's own, then k·golden-ratio hashes) is what each rank must raise.
    // Measured (16 states): rank 0..3 means 85 / 114 / 176 / 213 trees, standard errors 5 / 6 / 6 / 9, so each step up
    // clears the noise of the difference by more than 3 standard errors.
    let sum = 0;
    for (let k = 0; k < SCORCH_DICE; k++) {
      const sim = withAspect('scorched_earth', r, (s) => { if (k) s.rng.s = Math.imul(k, 0x9e3779b1) >>> 0 || 1; }), st = sim.state;
      sim.api.setWeather('clear', 600);
      const burnt0 = st.world.trees.filter((t) => t.state !== 0).length;
      for (const i of [0, 3, 6]) { const g = openGround(sim, i, 20); sim.api.growTrees(g.x, g.z, 60, 80); sim.castPower('fire', g); }
      run(sim, 20);
      sum += st.world.trees.filter((t) => t.state !== 0).length - burnt0;
    }
    return sum / SCORCH_DICE;
  } },
  aftershock: { up: true, measure: (r) => withAspect('aftershock', r).api.powerRadius('quake') },
  reaper: { up: true, measure: (r) => { const sim = withAspect('reaper', r), x0 = sim.state.god.xp.wrath; sim.castPower('reap', centre(sim)); return sim.state.god.xp.wrath - x0; } },
  terrible_beauty: { up: true, measure: (r) => {
    const sim = withAspect('terrible_beauty', r);
    for (const p of citizens(sim.state)) p.faith = 5;           // a faithless city
    sim.castPower('manifest', centre(sim));
    return citizens(sim.state).filter((p) => p.urge && (p.urge.kind === 'pray' || p.urge.kind === 'kneel' || p.urge.kind === 'bow')).length;
  } },
  world_shaper: { up: true, measure: (r) => { const sim = withAspect('world_shaper', r), g = openGround(sim), h0 = obs(sim).land; cast(sim, 'raise', g); return obs(sim).land - h0; } },
  menagerie: { up: true, measure: (r) => { const sim = withAspect('menagerie', r); sim.castPower('summon_cyclops', openGround(sim)); return sim.state.creatures.find((c) => c.type === 'cyclops').maxHp; } },
  many_forms: { up: true, measure: (r) => {
    const sim = new Simulation(); sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
    sim.state.god.skillPoints = 1; if (r) assert.equal(sim.api.buyAspect('many_forms').ok, true);
    let n = 0; for (const f of FORMS) { const c = sim.state.civ.center; if (sim.descend(f.id, c.x, c.z).ok) { n++; sim.ascend(); } }
    return n;
  } },
  swift_descent: { up: true, measure: (r) => {
    const sim = withAspect('swift_descent', r), g = openGround(sim, 2, 60);
    assert.equal(sim.descend('wolf', g.x, g.z).ok, true);
    const f = sim.state.god.form, x0 = f.x, z0 = f.z;
    for (let i = 0; i < 60; i++) sim.stepForm(1 / 30, { moveX: 1, moveZ: 0, sprint: true });
    return Math.hypot(f.x - x0, f.z - z0);
  } },
  architect: { up: true, measure: (r) => { const sim = withAspect('architect', r); sim.castPower('monument', openGround(sim)); return sim.state.buildings.find((b) => b.type === 'divine_monument').data.faith; } },
  mythmaker: { up: true, measure: (r) => { const sim = withAspect('mythmaker', r), x0 = xpOf(sim); sim.api.awardXp('wonder', 100, 'a wonder'); return xpOf(sim) - x0; } },
};

test('the aspect table covers exactly the 18 aspects', () => {
  assert.equal(ASPECTS.length, 18);
  assert.deepEqual(Object.keys(ASPECT).sort(), ASPECTS.map((a) => a.id).sort());
});
for (const A of ASPECTS) {
  test(`aspect ${A.id}: "${A.desc}" has a real effect, greater at each rank`, () => {
    const spec = ASPECT[A.id];
    let prev = spec.measure(0);
    assert.ok(Number.isFinite(prev), 'measurable');
    for (let r = 1; r <= A.max; r++) {
      const v = spec.measure(r);
      assert.ok(v > prev, `rank ${r} measured ${v}, rank ${r - 1} measured ${prev}`);
      prev = v;
    }
  });
}
