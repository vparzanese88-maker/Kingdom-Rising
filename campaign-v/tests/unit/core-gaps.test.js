// Seams between the god, the creatures, the story and the living world — each on the REAL simulation (all systems).
// Every test here pins a rule that two modules must agree on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { heightAt } from '../../src/sim/world.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };
const citizens = (st) => st.people.filter((p) => p.alive && p.civId === 0);
const hearts = (st, skipId) => citizens(st).reduce((a, p) => (p.id === skipId ? a : [a[0] + p.faith, a[1] + p.fear]), [0, 0]);
const centre = (sim) => ({ x: sim.state.civ.center.x, z: sim.state.civ.center.z });
function openGround(sim, clear = 40, from = 70) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = from; r < 900; r += 35) for (let a = 0; a < 16; a++) {
    const x = c.x + Math.cos(a * 0.3927) * r, z = c.z + Math.sin(a * 0.3927) * r;
    if (heightAt(w, x, z) < w.seaLevel + 3) continue;
    if (st.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < clear)) continue;
    if (!sim.canCast('monument', { x, z }).ok) continue;      // nothing's footprint reaches here
    return { x, z };
  }
  throw new Error('no open ground');
}
function deepSea(sim) {
  const w = sim.state.world;
  for (let r = 900; r < 1500; r += 20) for (let a = 0; a < 12; a++) { const x = Math.cos(a * 0.5236) * r, z = Math.sin(a * 0.5236) * r; if (heightAt(w, x, z) < w.seaLevel - 10) return { x, z }; }
  throw new Error('no sea');
}

// ── orders ──────────────────────────────────────────────────────────────────────────────────────
test('sim.commandCreature answers {ok, reason} for good orders and bad ones', () => {
  const sim = fresh(), g = openGround(sim);
  const cr = sim.api.spawnCreature('centaur', g.x, g.z, { owner: 'god', stance: 'guard' });
  const good = sim.commandCreature(cr.id, { type: 'move', x: g.x + 40, z: g.z });
  assert.deepEqual(good, { ok: true });
  for (const [id, order] of [[cr.id, { type: 'dance' }], [cr.id, null], [987654, { type: 'move', x: 0, z: 0 }]]) {
    const res = sim.commandCreature(id, order);
    assert.equal(res.ok, false);
    assert.equal(typeof res.reason, 'string'); assert.ok(res.reason.length > 3, `"${res.reason}"`);
  }
  const wild = sim.api.spawnCreature('minotaur', g.x + 30, g.z, { owner: 'wild', stance: 'ravage' });
  const no = sim.commandCreature(wild.id, { type: 'move', x: g.x, z: g.z });
  assert.equal(no.ok, false, 'a wild monster does not take orders'); assert.ok(no.reason.length > 3);
});

// ── the story hears deeds, not appearances ──────────────────────────────────────────────────────
test('the story tracker ignores passive sightings and counts only deeds that are kind or cruel', () => {
  const sim = fresh(), run0 = { ...sim.state.story.run }, c = centre(sim);
  sim.events.emit('deed', { type: 'sign', x: c.x, z: c.z, r: 60, amount: 5, good: true, passive: true, form: 'eagle' });
  sim.events.emit('deed', { type: 'terror', x: c.x, z: c.z, r: 60, amount: 5, good: false, passive: true, form: 'lion' });
  sim.events.emit('deed', { type: 'creature', what: 'sight', creature: 'pegasus', x: c.x, z: c.z, r: 90, amount: 1, good: true });
  sim.events.emit('deed', { type: 'banish', x: c.x, z: c.z, r: 90, amount: 1, good: null });
  const r1 = sim.state.story.run;
  assert.equal(r1.good, run0.good); assert.equal(r1.bad, run0.bad);
  assert.equal(r1.deed_sign, run0.deed_sign); assert.equal(r1.deed_terror, run0.deed_terror); assert.equal(r1.deed_creature, run0.deed_creature);
  sim.events.emit('deed', { type: 'heal', x: c.x, z: c.z, r: 60, amount: 5, good: true });
  sim.events.emit('deed', { type: 'smite', x: c.x, z: c.z, r: 60, amount: 5, good: false });
  assert.equal(r1.good, run0.good + 1); assert.equal(r1.bad, run0.bad + 1);
});

test('walking among mortals as an eagle for a day does not move the tale toward shepherd or tyrant', () => {
  const sim = fresh(), c = centre(sim);
  sim.state.god.forms.eagle = true;
  assert.equal(sim.descend('eagle', c.x, c.z).ok, true);
  const before = { ...sim.state.story.run };
  let passive = 0; sim.events.on('deed', (d) => { if (d.passive) passive++; });
  run(sim, 120);
  assert.ok(passive >= 5, `${passive} sightings were reported`);
  assert.equal(sim.state.story.run.good, before.good); assert.equal(sim.state.story.run.bad, before.bad);
});

// ── the Titan ───────────────────────────────────────────────────────────────────────────────────
const titanOf = (sim) => sim.state.creatures.find((c) => c.type === 'titan' && c.alive);
function awake(sim) {
  assert.equal(sim.debug.story.wakeTitan(), true);
  const t = titanOf(sim); assert.ok(t, 'the Titan walks');
  return t;
}
const ENDS = ['apotheosis', 'dread_throne', 'free_city'];

test('the Titan can be possessed from both entry points once it is worn down, and leaving it gives it back to itself', () => {
  for (const enter of [(sim, t) => sim.possess(t.id), (sim, t) => sim.castPower('possess', { entity: { kind: 'creature', id: t.id } })]) {
    const sim = fresh(), t = awake(sim);
    // at full strength its will is older than the god's: refused, with a reason, and nothing changes
    const no = enter(sim, t);
    assert.equal(no.ok, false); assert.match(no.reason, /Break it to 25% \(it stands at 100%\)/, 'the refusal states the rule and how far there is to go');
    assert.equal(sim.state.god.form, null); assert.equal(t.possessed, false);
    t.hp = t.maxHp * 0.2;   // worn down to a fifth (the fight itself is the next tests' business)
    t.heading = Math.PI / 2;   // facing east, where the god will walk it (its waking heading would make this a test of turning)
    const res = enter(sim, t);
    assert.equal(res.ok, true, res.reason);
    assert.equal(sim.state.god.form.kind, 'creature'); assert.equal(sim.state.god.form.type, 'titan'); assert.equal(t.possessed, true);
    assert.ok(t.hp <= t.maxHp * 0.2 + 1e-6, 'the god\'s presence does not knit the Titan');
    const x0 = t.x, z0 = t.z;
    for (let i = 0; i < 60; i++) sim.stepForm(1 / 30, { moveX: 1, moveZ: 0 });
    assert.ok(Math.hypot(t.x - x0, t.z - z0) > 3, 'the god walks it');
    assert.equal(sim.formAction().ok, true, 'and it strikes at the god\'s word');
    assert.equal(sim.ascend().ok, true);
    assert.equal(t.possessed, false); assert.equal(t.alive, true); assert.equal(sim.state.story.titan.state, 'awake');
  }
});

test('banishing the Titan: the word takes it once it is worn down, from the power or the api alike, and always ends the trial', () => {
  for (const send of [(sim, t) => sim.castPower('banish', { entity: { kind: 'creature', id: t.id } }).ok, (sim, t) => sim.api.banishCreature(t), (sim, t) => { sim.possess(t.id); return sim.castPower('banish', { x: t.x, z: t.z }).ok; }]) {
    const sim = fresh(), t = awake(sim);
    const endings = []; sim.events.on('story:ending', (e) => endings.push(e));
    // at full strength the mountain holds it: the power is refused with a reason (the sim's own op is not a god's word)
    const no = sim.castPower('banish', { entity: { kind: 'creature', id: t.id } });
    assert.equal(no.ok, false); assert.match(no.reason, /above 25% \(it stands at 100%\)/, 'the refusal states the rule and how far there is to go');
    assert.equal(t.alive, true); assert.equal(sim.state.story.titan.state, 'awake');
    t.hp = t.maxHp * 0.2;
    assert.equal(send(sim, t), true);
    assert.equal(t.alive, false); assert.equal(sim.state.god.form, null);
    run(sim, 12);
    const T = sim.state.story.titan;
    assert.equal(T.state, 'fallen'); assert.equal(T.unmade, true); assert.ok(!T.slain);
    assert.equal(endings.length, 1); assert.ok(ENDS.includes(endings[0].endingId), endings[0].endingId);
    assert.match(endings[0].ending.kicker, /The Titan is unmade/);
    assert.doesNotMatch(endings[0].ending.epilogue.join(' '), /Titan (lies|is dead|fell at)/, 'the epilogue does not describe a corpse that is not there');
  }
  // the sim's own op (the story uses it when a Titan turns back) takes it at any strength
  const sim = fresh(), t = awake(sim);
  assert.equal(sim.api.banishCreature(t), true); assert.equal(t.alive, false);
});

test('killing the Titan ends the trial whoever the god had sided with, and is rewarded once', () => {
  for (const sided of [false, true]) {
    const sim = fresh(), t = awake(sim);
    if (sided) { sim.state.story.flags.sided = true; sim.state.story.flags.titan = 'join'; }
    const endings = []; sim.events.on('story:ending', (e) => endings.push(e));
    const gains = []; sim.events.on('god:xp', (e) => { if (/Titan/.test(e.reason)) gains.push(e); });
    const slain0 = sim.state.god.deeds.monstersSlain || 0;
    sim.api.killCreature(t, 'lightning', { byGod: true });
    run(sim, 12);
    assert.equal(sim.state.story.titan.state, 'fallen'); assert.equal(sim.state.story.titan.slain, true);
    assert.equal(endings.length, 1, `sided=${sided}`); assert.ok(ENDS.includes(endings[0].endingId));
    assert.equal(gains.length, 1, 'one reward for the one deed');
    assert.ok((sim.state.god.deeds.monstersSlain || 0) <= slain0 + 1);
    assert.equal(sim.state.god.chronicle.filter((r) => r.seed === sim.state.seed).length, 1, 'one chronicle record');
  }
});

test('the Titan can be brought down by the god\'s own powers with no waiting at all, but not by a handful of blows; the tale records whose hand it was', () => {
  const sim = fresh(), st = sim.state, t = awake(sim);
  const endings = []; sim.events.on('story:ending', (e) => endings.push(e));
  const lines = []; sim.events.on('log', (e) => lines.push(e.text));
  // nothing here is measured by the clock: the god may throw master bolts in one unbroken breath until it falls
  const t0 = st.time.t;
  let casts = 0;
  for (; casts < 5000 && t.alive; casts++) sim.castPower('sig_zeus', { x: t.x, z: t.z });
  assert.equal(st.time.t, t0, 'not a moment of sim time passed');
  assert.equal(t.alive, false, 'even 60,000 hit points fall to a god who keeps throwing');
  // … but it is a fight: a mountain is not felled by a few blows, and the same bolt over and over bites less and less
  assert.ok(casts >= 60, `a hard fight (${casts} master bolts)`);
  assert.ok(lines.filter((l) => /girds itself/.test(l)).length === 2, 'two stands, at two thirds and one third');
  assert.ok(lines.some((l) => /girding of stone breaks/.test(l)), 'the stone armour must be broken');
  run(sim, 12);
  assert.equal(endings.length, 1); assert.ok(ENDS.includes(endings[0].endingId));
  assert.equal(sim.state.story.titan.byGod, true);
});

test('a god who varies the attack wears the Titan down far faster than one who repeats a single kind of blow', () => {
  const wear = (causes) => {
    const sim = fresh(), t = awake(sim), hp0 = t.hp;
    for (let i = 0; i < 120 && t.alive; i++) sim.api.damageCreature(t, 900, causes[i % causes.length], { byGod: true });
    return hp0 - (t.alive ? t.hp : 0);
  };
  const one = wear(['earthquake']), many = wear(['earthquake', 'wave', 'tornado', 'fire', 'reaped', 'bite']);
  assert.ok(many > one * 2, `variety tells (${many.toFixed(0)} hp vs ${one.toFixed(0)} hp from the same blows)`);
});

test('the Titan hardens against one blow repeated, and a heavy blow of the god\'s staggers it', () => {
  const sim = fresh(), st = sim.state, t = awake(sim);
  const hit = (cause) => { const h = t.hp; sim.api.damageCreature(t, 600, cause, { byGod: true }); return h - t.hp; };
  run(sim, 120 * 2);                     // (time passing changes nothing: there is no daily allowance to wait for)
  const firstBolt = hit('lightning'), firstWave = hit('wave');
  assert.ok(firstBolt < firstWave, `thunderbolts have broken Titans before (${firstBolt.toFixed(0)} vs ${firstWave.toFixed(0)})`);
  for (let i = 0; i < 8; i++) { hit('lightning'); run(sim, 1); }
  const lateBolt = hit('lightning'), freshQuake = hit('earthquake');
  assert.ok(lateBolt < firstBolt * 0.8, `the same blow over and over tells less (${firstBolt.toFixed(0)} → ${lateBolt.toFixed(0)})`);
  assert.ok(freshQuake > lateBolt * 1.5, `a new kind of harm bites (${freshQuake.toFixed(0)} vs ${lateBolt.toFixed(0)})`);
  sim.api.damageCreature(t, t.maxHp * 0.02, 'earthquake', { byGod: true });
  assert.ok(t.data.staggerUntil > st.time.t, 'staggered');
  assert.equal(typeof t.data.taken, 'object');
});

// ── springs ─────────────────────────────────────────────────────────────────────────────────────
test('a spring is the same thing whoever strikes it: the power, the horse form, Pegasus', () => {
  const made = {};
  {
    const sim = fresh(), g = openGround(sim);
    assert.equal(sim.castPower('spring', g).ok, true);
    made.power = sim;
  }
  {
    const sim = fresh(), g = openGround(sim);
    sim.state.god.forms.horse = true;
    assert.equal(sim.descend('horse', g.x, g.z).ok, true);
    assert.equal(sim.formAction().ok, true);
    made.horse = sim;
  }
  {
    const sim = fresh(), g = openGround(sim);
    const peg = sim.api.spawnCreature('pegasus', g.x, g.z, { owner: 'god', stance: 'guard' });
    peg.data.springT = sim.state.time.t;
    for (let i = 0; i < 400 && !sim.state.hazards.some((h) => h.kind === 'spring'); i++) sim.step(0.25);
    made.pegasus = sim;
  }
  const shape = (sim) => {
    const st = sim.state, hs = st.hazards.filter((h) => h.kind === 'spring');
    assert.equal(hs.length, 1);
    const h = hs[0], node = st.world.nodes.find((n) => n.id === h.data.nodeId);
    assert.ok(node, 'the spring has water the mortals can draw'); assert.equal(node.kind, 'spring');
    assert.ok(Math.hypot(node.x - h.x, node.z - h.z) < 1);
    return { r: h.r, dur: h.dur, nodeAmount: node.amount };
  };
  const a = shape(made.power), b = shape(made.horse), c = shape(made.pegasus);
  assert.deepEqual(b, a, 'the horse\'s spring is the god\'s spring');
  assert.deepEqual(c, a, 'Pegasus\' spring is the god\'s spring');
  assert.equal(made.power.state.hazards[0].source, 'god'); assert.equal(made.pegasus.state.hazards.find((h) => h.kind === 'spring').source, 'creature');
  // and when a spring ends, its water goes with it
  for (const sim of Object.values(made)) {
    const h = sim.state.hazards.find((v) => v.kind === 'spring'), id = h.data.nodeId;
    sim.api.removeHazard(h.id);
    assert.equal(sim.state.world.nodes.some((n) => n.id === id), false);
  }
});

test('the world holds sixteen springs: a seventeenth displaces a hoof-struck one first, and a creature never dries up one of the god\'s', () => {
  const sim = fresh(), st = sim.state, c = st.civ.center, w = st.world;
  const spots = [];
  for (let r = 150; r < 1400 && spots.length < 18; r += 90) for (let a = 0; a < 10 && spots.length < 18; a++) {
    const x = c.x + Math.cos(a * 0.6283) * r, z = c.z + Math.sin(a * 0.6283) * r;
    if (Math.abs(x) < 1450 && Math.abs(z) < 1450 && heightAt(w, x, z) > w.seaLevel + 2 && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 80)) spots.push({ x, z });
  }
  assert.equal(spots.length, 18);
  const springs = () => st.hazards.filter((h) => h.kind === 'spring' && h.dur > 0);
  const natural = st.world.nodes.filter((n) => n.kind === 'spring').length;   // the island has springs of its own
  const creatureSpring = sim.api.spawnHazard('spring', spots[0].x, spots[0].z, { r: 60, dur: Infinity, source: 'creature' });
  for (let i = 1; i < 16; i++) assert.equal(sim.castPower('spring', spots[i]).ok, true);
  assert.equal(springs().length, 16);
  assert.equal(sim.castPower('spring', spots[16]).ok, true, 'the god is never told "too many"');
  run(sim, 1);
  assert.equal(springs().length, 16);
  assert.equal(springs().includes(creatureSpring), false, 'the hoof-struck spring gave way');
  assert.equal(springs().every((h) => h.source === 'god'), true);
  assert.equal(sim.api.spawnHazard('spring', spots[17].x, spots[17].z, { r: 60, dur: Infinity, source: 'creature' }), null, 'a creature cannot displace the god\'s springs');
  assert.equal(st.world.nodes.filter((n) => n.kind === 'spring').length, natural + 16, 'one water node per spring, no orphans');
  assert.equal(new Set(springs().map((h) => h.data.nodeId)).size, 16);
});

// ── one deed, felt once ─────────────────────────────────────────────────────────────────────────
test('a cast moves hearts only through its deed: replaying the deed alone gives the same faith and fear', () => {
  const targetOf = { hero: (sim) => { const p = citizens(sim.state).find((q) => !q.hero && q.age > 18); return { x: p.x, z: p.z, entity: { kind: 'person', id: p.id } }; }, monument: (sim) => openGround(sim, 60) };
  for (const id of ['rainbow', 'heal', 'golden_age', 'hearth', 'harvest', 'fertility', 'sig_hera', 'sig_athena', 'sig_aphrodite', 'monument', 'hero', 'terror', 'curse', 'quake']) {
    const a = fresh(), target = (targetOf[id] || centre)(a);
    const deeds = []; a.events.on('deed', (d) => deeds.push(d));
    assert.equal(a.castPower(id, target).ok, true, id);
    assert.equal(deeds.length, 1, `${id} announces one deed`);
    const b = fresh();
    b.events.emit('deed', deeds[0]);
    // (the anointed mortal's own heart is set by the touch itself; everyone else's is moved by the deed)
    const touched = id === 'hero' ? target.entity.id : -1;
    const ha = hearts(a.state, touched), hb = hearts(b.state, touched);
    assert.ok(Math.abs(ha[0] - hb[0]) < 1e-6, `${id}: faith after the cast ${ha[0]} vs after the deed alone ${hb[0]}`);
    assert.ok(Math.abs(ha[1] - hb[1]) < 1e-6, `${id}: fear after the cast ${ha[1]} vs after the deed alone ${hb[1]}`);
  }
});

test('an act in a beast\'s skin moves hearts only through its deed, and is paid in experience exactly once', () => {
  for (const [form, expectXp] of [['lion', true], ['eagle', true], ['stag', true]]) {
    const a = fresh(), c = centre(a);
    a.state.god.forms[form] = true;
    assert.equal(a.descend(form, c.x, c.z).ok, true, form);
    const deeds = []; a.events.on('deed', (d) => { if (!d.passive) deeds.push(d); });
    const gains = []; a.events.on('god:xp', (e) => gains.push(e));
    const h0 = hearts(a.state);
    assert.equal(a.formAction().ok, true);
    assert.equal(deeds.length, 1, `${form}: one deed`); assert.equal(deeds[0].xpAwarded, true);
    if (expectXp) assert.equal(gains.length, 1, `${form}: one award of experience, got ${gains.length}`);
    const ha = hearts(a.state);
    const b = fresh();
    b.events.emit('deed', deeds[0]);
    const hb = hearts(b.state);
    assert.ok(Math.abs(ha[0] - hb[0]) < 1e-6 && Math.abs(ha[1] - hb[1]) < 1e-6, `${form}: hearts after the act ${ha} vs the deed alone ${hb} (before ${h0})`);
  }
});

// ── Demeter and the veins ───────────────────────────────────────────────────────────────────────
test('Turn of the Seasons: spring, summer, autumn, winter and release, each at once, each different', () => {
  const sim = fresh(), st = sim.state;
  st.god.id = 'demeter';
  const seen = new Set(); const seasons = []; sim.events.on('time:newSeason', (e) => seasons.push(e.season));
  const natural = st.time.season;
  for (const [variant, index] of [['summer', 1], ['autumn', 2], ['winter', 3], ['spring', 0]]) {
    assert.equal(sim.castPower('sig_demeter', {}, { variant }).ok, true, variant);
    assert.equal(st.time.season, index, `${variant} is here at once`); assert.equal(st.time.seasonLock, index);
    assert.ok(st.civ.mods.demeter, 'the season bears on the harvest');
    seen.add(JSON.stringify(st.civ.mods.demeter));
    run(sim, 30);
    assert.equal(st.time.season, index, 'and it holds');
  }
  assert.equal(seen.size, 4, 'the four seasons are four different gifts');
  assert.deepEqual(seasons.filter((s, i) => i === 0 || s !== seasons[i - 1]).slice(0, 3), [1, 2, 3]);
  assert.equal(sim.castPower('sig_demeter', {}, { variant: 'release' }).ok, true);
  assert.equal(st.time.seasonLock, null); assert.equal(st.civ.mods.demeter, undefined);
  assert.equal(typeof natural, 'number');
});

test('Veins of the Earth takes the vein by either name: ore/metal, crystal/aether, stone, marble', () => {
  for (const [variant, kind] of [['ore', 'ore'], ['metal', 'ore'], ['crystal', 'crystal'], ['aether', 'crystal'], ['stone', 'stone'], ['marble', 'marble']]) {
    const sim = fresh(), g = openGround(sim, 30, 300), n0 = sim.state.world.nodes.length;
    assert.equal(sim.castPower('ore_gift', g, { variant }).ok, true, variant);
    const node = sim.state.world.nodes[sim.state.world.nodes.length - 1];
    assert.equal(sim.state.world.nodes.length, n0 + 1); assert.equal(node.kind, kind, `${variant} → ${kind}`);
    assert.ok(Math.hypot(node.x - g.x, node.z - g.z) < 2);
  }
});

// ── fire and rain ───────────────────────────────────────────────────────────────────────────────
test('rain weakens fire and puts it out; without rain the same fire burns on', () => {
  const burn = (weather) => {
    const sim = fresh(), g = openGround(sim, 60, 200);
    sim.api.setWeather(weather, 600);
    run(sim, 20);                                  // let the sky settle into it
    sim.api.growTrees(g.x, g.z, 50, 60);
    const h = sim.api.spawnHazard('fire', g.x, g.z, { r: 20, dur: 120, power: 1, source: 'world' });
    assert.ok(h, 'the fire catches');
    const p0 = h.power;
    run(sim, 6);
    const mid = sim.state.hazards.includes(h) ? h.power : 0;
    run(sim, 30);
    return { p0, mid, fires: sim.state.hazards.filter((v) => v.kind === 'fire').length, burning: sim.state.world.trees.filter((t) => t.state === 1).length };
  };
  const dry = burn('clear'), wet = burn('rain');
  assert.ok(wet.mid < dry.mid, `after six seconds the rained-on fire is weaker (${wet.mid} vs ${dry.mid})`);
  assert.equal(wet.fires, 0, 'the rain put it out');
  assert.ok(dry.fires >= 1, 'in dry weather it is still burning');
});

test('a firestorm thins and gutters out in a downpour; in dry weather it runs its course', () => {
  const storm = (weather) => {
    const sim = fresh(), g = openGround(sim, 60, 200);
    sim.api.setWeather(weather, 600);
    run(sim, 20);
    let stones = 0; sim.events.on('impact', () => { stones++; });
    const h = sim.api.spawnHazard('firestorm', g.x, g.z, { r: 150, dur: 40, power: 1, source: 'god' });
    let gone = 0;
    for (let s = 0; s < 60; s++) { run(sim, 1); if (!gone && !sim.state.hazards.includes(h)) gone = s + 1; }
    return { stones, gone };
  };
  const dry = storm('clear'), wet = storm('storm');
  assert.ok(dry.gone >= 38, `dry: lasted ${dry.gone}s of its 40`);
  assert.ok(wet.gone > 0 && wet.gone < dry.gone * 0.6, `wet: guttered out after ${wet.gone}s (dry ${dry.gone}s)`);
  assert.ok(wet.stones < dry.stones * 0.5, `wet: ${wet.stones} stones fell, dry: ${dry.stones}`);
});

// ── the world's own disasters are not the god's ─────────────────────────────────────────────────
test('hazards with source "world" neither credit nor blame the god, whatever they destroy', () => {
  for (const kind of ['fire', 'quake', 'meteor', 'tornado', 'miasma', 'wave', 'volcano', 'firestorm']) {
    const sim = fresh(), st = sim.state, c = centre(sim);
    const xp0 = { ...st.god.xp }, deeds0 = JSON.stringify(st.god.deeds), align0 = st.god.alignment, run0 = { ...st.story.run };
    const died = []; sim.events.on('person:died', (e) => died.push(e));
    const gains = []; sim.events.on('god:xp', (e) => gains.push(e));
    const deeds = []; sim.events.on('deed', (d) => deeds.push(d));
    const h = sim.api.spawnHazard(kind, c.x, c.z, { source: 'world', power: 1.5 });
    assert.ok(h, kind); assert.equal(h.source, 'world');
    run(sim, 45);
    assert.deepEqual(gains, [], `${kind}: no experience`);
    assert.deepEqual(st.god.xp, xp0, kind);
    assert.equal(JSON.stringify(st.god.deeds), deeds0, `${kind}: no deed counter moved`);
    assert.equal(st.god.alignment, align0, `${kind}: the god's alignment is untouched`);
    assert.equal(died.filter((e) => e.byGod).length, 0, `${kind}: none of the ${died.length} dead are laid at the god's door`);
    assert.deepEqual(deeds, [], `${kind}: no deed is announced in the god's name`);
    assert.equal(st.story.run.slain, run0.slain, `${kind}: the tale does not count them as slain by the god`);
  }
});

// ── impacts a listener can tell apart ───────────────────────────────────────────────────────────
test('footfalls are impacts of kind "step", marked minor; real blows are not', () => {
  const sim = fresh(), g = openGround(sim, 40, 200);
  const impacts = []; sim.events.on('impact', (e) => impacts.push(e));
  const col = sim.api.spawnCreature('colossus', g.x, g.z, { owner: 'god', stance: 'guard' });
  assert.equal(sim.commandCreature(col.id, { type: 'move', x: g.x + 120, z: g.z }).ok, true);
  run(sim, 25);
  const steps = impacts.filter((e) => e.kind === 'step');
  assert.ok(steps.length >= 3, `${steps.length} footfalls`);
  for (const e of steps) assert.equal(e.minor, true);
  for (const e of impacts) { assert.equal(typeof e.kind, 'string', 'every impact names its kind'); assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.z) && Number.isFinite(e.r)); }
  impacts.length = 0;
  sim.castPower('lightning', centre(sim)); sim.castPower('meteor', centre(sim)); run(sim, 8);
  const blows = impacts.filter((e) => e.kind !== 'step');
  assert.ok(blows.length >= 2);
  for (const e of blows.filter((v) => v.kind === 'bolt' || v.kind === 'meteor')) assert.ok(!e.minor, `${e.kind} is a real blow`);
});
