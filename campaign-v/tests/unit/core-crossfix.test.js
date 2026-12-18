// Seams fixed between the creatures, the living world, the god and the civ core (cross-module requests), on the REAL sim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const run = (sim, s) => { for (let t = 0; t < s - 1e-9; t += 0.25) sim.step(0.25); };

test('the simulation can change a wild creature\'s stance (setCreatureStance), and a sated monster goes through it', () => {
  const sim = fresh(), st = sim.state, c0 = st.civ.center;
  const m = sim.api.spawnCreature('minotaur', c0.x + 300, c0.z, { owner: 'wild', stance: 'ravage', count: 1 });
  m.target = { kind: 'point', x: 0, z: 0 }; m.data.aggro = { kind: 'person', id: 1, until: 1e9 }; m.data.cmd = { kind: 'person', id: 1 };
  m.data.marchX = c0.x; m.data.marchZ = c0.z;
  assert.equal(sim.commandCreature(m.id, { stance: 'roam' }).ok, false, 'the god\'s order is still refused for a wild beast');
  const r = sim.api.setCreatureStance(m, 'roam');
  assert.equal(r.ok, true);
  assert.equal(m.stance, 'roam'); assert.equal(m.target, null); assert.equal(m.data.aggro, null); assert.equal(m.data.cmd, null);
  assert.equal(m.data.marchX, undefined); assert.equal(m.data.marchZ, undefined);
  assert.equal(sim.api.setCreatureStance(m, 'sleepy').ok, false, 'unknown stance');
  assert.equal(sim.api.setCreatureStance(m.id, 'guard').ok, true, 'by id too');
  // a possessed body is the god's: the world does not change its mind for it
  assert.equal(sim.possess(m.id).ok, true);
  assert.equal(sim.api.setCreatureStance(m, 'ravage').ok, false);
  sim.ascend();
  run(sim, 4);
  assert.ok(m.alive);
});

test('Pegasus\'s springs are told at most once in thirty days per place, and the chronicle names where', () => {
  const sim = fresh(), st = sim.state, c0 = st.civ.center;
  const lines = [];
  sim.events.on('log', (e) => { if (/Pegasus strikes the rock/.test(e.text)) lines.push({ text: e.text, t: st.time.t, x: e.x, z: e.z }); });
  let struck = 0; sim.events.on('hazard:added', (e) => { if (e.h.kind === 'spring') struck++; });
  for (let i = 0; i < 2; i++) sim.api.spawnCreature('pegasus', c0.x + 40 * i, c0.z + 30, { owner: 'god', stance: 'guard', count: 1 });
  run(sim, 120 * 22);
  assert.ok(struck >= 4, `${struck} springs struck`);
  assert.ok(lines.length >= 1, 'a spring is still worth a line');
  assert.ok(lines.length < struck, `${lines.length} lines for ${struck} springs`);
  for (const l of lines) assert.match(l.text, /Pegasus strikes the rock (above|(north|south|east|west)[-a-z]* of) \S/, l.text);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    if (Math.hypot(lines[i].x - lines[j].x, lines[i].z - lines[j].z) < 260) assert.ok(Math.abs(lines[j].t - lines[i].t) >= 3600, 'not twice in thirty days in one place');
  }
});

test('the Blessing of the Hearth brings no child the city has no roof for', () => {
  const sim = fresh(), st = sim.state, c0 = st.civ.center;
  run(sim, 2);
  const s = st.civ.stats;
  assert.equal(sim.api.roomForNewborn(), s.pop <= s.housing * 1.15 + 4);
  // crowd the city far past its roofs with grown newcomers (adults are not refused)
  const over = Math.ceil(s.housing * 1.2 + 10 - s.pop);
  for (let i = 0; i < over; i++) sim.api.spawnPerson({ x: c0.x + (i % 20) - 10, z: c0.z + Math.floor(i / 20) - 10, age: 25 });
  st.civ.stats.pop = st.people.filter((p) => p.alive && p.civId === 0).length;
  assert.equal(sim.api.roomForNewborn(), false);
  let babies = 0; sim.events.on('person:spawned', (e) => { if (e.p.civId === 0 && e.p.age === 0) babies++; });
  const blessed0 = st.god.deeds.childrenBlessed || 0;
  assert.equal(sim.castPower('fertility', { x: c0.x, z: c0.z }).ok, true, 'the power itself is never refused');
  for (let i = 0; i < 40; i++) { st.civ.stats.pop = Math.max(st.civ.stats.pop, st.civ.stats.housing * 1.2 + 10); sim.step(0.25); }
  assert.equal(st.god.deeds.childrenBlessed || 0, blessed0, 'no child of the blessing was promised');
  assert.equal(babies, 0);
});

test('Whisper of the Muse follows the city\'s diminishing returns of study', () => {
  const gain = (lore) => {
    const sim = fresh(), st = sim.state, c0 = st.civ.center;
    st.civ.res.knowledge = lore;
    const rate = sim.api.learnRate();
    const k0 = st.civ.res.knowledge;
    assert.equal(sim.castPower('inspire', { x: c0.x, z: c0.z }).ok, true);
    return { got: st.civ.res.knowledge - k0, rate };
  };
  const young = gain(0), old = gain(5000);
  assert.equal(young.rate, 1);
  assert.ok(old.rate < 0.1, `rate ${old.rate}`);
  assert.ok(young.got > 0);
  assert.ok(Math.abs(old.got - young.got * old.rate) < 1e-6 * Math.max(1, young.got), `${old.got} ≈ ${young.got} × ${old.rate}`);
});

test('a save keeps the terrain and soil exactly: the reloaded world is bit-identical, so a loaded run goes on as the saved one', () => {
  const sim = fresh(), w = sim.state.world;
  // small changes below the old 1/50 m and 1/200 save quanta, and large ones
  const n = w.height.length;
  for (let i = 0; i < 400; i++) { const k = (i * 7919) % n; w.height[k] += 0.0037 * (i % 5 + 1); w.fertility[k] = Math.min(1, w.fertility[k] + 0.0011); }
  const json = JSON.stringify(sim.serialize());
  const back = new Simulation(); back.load(JSON.parse(json));
  const W = back.state.world;
  let dh = 0, df = 0;
  for (let i = 0; i < n; i++) { if (W.height[i] !== w.height[i]) dh++; if (W.fertility[i] !== w.fertility[i]) df++; }
  assert.equal(dh, 0, 'height cells differ after load');
  assert.equal(df, 0, 'fertility cells differ after load');
  assert.ok(json.length < 2e6, `save stays small (${(json.length / 1024) | 0} KB)`);
});

test('a citizen is never left living in another town\'s house, and the Blessing of the Hearth homes no child there', () => {
  const sim = fresh(), st = sim.state, c0 = st.civ.center;
  const rivalId = st.rivals.length ? st.rivals[0].id : 3;
  const foreign = sim.api.spawnBuilding('stonehouse', c0.x + 30, c0.z + 30, { civId: rivalId, complete: true });
  assert.ok(foreign && foreign.civId === rivalId);
  const p = st.people.find((q) => q.alive && q.civId === 0 && q.age >= 16);
  p.homeId = foreign.id;
  run(sim, 4);
  assert.notEqual(p.homeId, foreign.id, 'the council moves the citizen out');
  // a blessing that covers only a rival's roofs brings no child of the city
  const born = []; sim.events.on('person:spawned', (e) => { if (e.p && e.p.age < 1) born.push(e.p.homeId); });
  const far = { x: c0.x + 700, z: c0.z + 700 };
  for (let i = 0; i < 8; i++) sim.api.spawnBuilding('stonehouse', far.x + (i % 4) * 10, far.z + Math.floor(i / 4) * 10, { civId: rivalId, complete: true });
  // a few of the city's own folk happen to stand there (families to bear a child, were the roofs their own)
  const visitors = st.people.filter((q) => q.alive && q.civId === 0 && q.age >= 18 && q.age < 40).slice(0, 6);
  const stay = () => { for (const q of visitors) { q.x = far.x + 10; q.z = far.z + 3; q.tx = q.x; q.tz = q.z; } };
  sim.castPower('fertility', far);
  for (let k = 0; k < 320; k++) { stay(); sim.step(0.25); }
  const byId = new Map(st.buildings.map((b) => [b.id, b]));
  for (const q of st.people) if (q.alive && q.civId === 0 && byId.has(q.homeId)) assert.equal(byId.get(q.homeId).civId, 0, `person ${q.id} lives in a foreign house`);
  assert.ok(!born.some((h) => byId.has(h) && byId.get(h).civId !== 0), 'no child of the city is born under a rival\'s roof');
});
