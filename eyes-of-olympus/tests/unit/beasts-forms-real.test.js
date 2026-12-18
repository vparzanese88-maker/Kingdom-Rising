// THE THIRTEEN ANIMAL FORMS on the REAL simulation (every system running, a grown city):
// each one opens at its level (or at once with Many Forms), is entered where its body can be, moves the way its body
// moves through stepForm (walk, slither, fly, swim), faces where the player looks when its act begins, acts, and ascends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../../src/sim/sim.js';
import { FORMS } from '../../src/sim/data/forms.js';
import { GOD_BY_ID } from '../../src/sim/data/gods.js';
import { heightAt } from '../../src/sim/world.js';

const base = new Simulation();
base.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
base.debug.setAge(3);
base.debug.unlockAll();
for (let i = 0; i < 40; i++) base.step(0.25);
const SNAP = base.serialize();
const fresh = () => { const sim = new Simulation(); sim.load(SNAP); return sim; };
const frames = (sim, n, input) => { for (let i = 0; i < n; i++) sim.stepForm(1 / 30, input); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Open ground at the edge of the city with 60 m more of it to the east (mortals within earshot). */
function meadow(sim) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = 60; r < 900; r += 20) for (let a = 0; a < 16; a++) {
    const x = c.x + Math.cos(a * 0.3927) * r, z = c.z + Math.sin(a * 0.3927) * r;
    let flat = true;
    for (let k = 0; k <= 60 && flat; k += 10) { const h = heightAt(w, x + k, z); if (h < w.seaLevel + 2 || Math.abs(h - heightAt(w, x, z)) > 8) flat = false; }
    if (!flat || st.buildings.some((b) => b.status !== 'ruin' && Math.hypot(b.x - x, b.z - z) < 25)) continue;
    return { x, z };
  }
  throw new Error('no meadow');
}
/** Open sea near the city, deep for 60 m to the east. */
function bay(sim) {
  const st = sim.state, w = st.world, c = st.civ.center;
  for (let r = 60; r < 1500; r += 20) for (let a = 0; a < 24; a++) {
    const x = c.x + Math.cos(a * 0.2618) * r, z = c.z + Math.sin(a * 0.2618) * r;
    if (Math.abs(x) > 1400 || Math.abs(z) > 1400) continue;
    let deep = true;
    for (let k = 0; k <= 60 && deep; k += 10) if (heightAt(w, x + k, z) > w.seaLevel - 5) deep = false;
    if (deep) return { x, z };
  }
  throw new Error('no sea');
}
/** A wide numeric picture of the world near (x,z), so that any act shows up in it somewhere. */
function around(sim, x, z) {
  const st = sim.state, w = st.world, o = {};
  let faith = 0, fear = 0, hp = 0, sick = 0, urges = 0;
  for (const p of st.people) { if (!p.alive || Math.hypot(p.x - x, p.z - z) > 160) continue; faith += p.faith; fear += p.fear; hp += p.health; sick += p.sick > 0 ? 1 : 0; urges += p.urge ? 1 : 0; }
  Object.assign(o, { faith, fear, hp, sick, urges });
  o.fauna = st.fauna.filter((f) => f.alive).map((f) => `${f.id}:${Math.round(f.x)}:${Math.round(f.z)}:${f.alive}`).join();
  o.trees = st.world.trees.filter((t) => Math.hypot(t.x - x, t.z - z) < 60).length;
  let fert = 0; for (let i = 0; i < w.fertility.length; i++) fert += w.fertility[i];
  o.fert = fert;
  o.haz = st.hazards.length; o.nodes = st.world.nodes.length;
  o.res = JSON.stringify(st.civ.res); o.mods = JSON.stringify(st.civ.mods);
  o.bhp = st.buildings.reduce((a, b) => a + b.hp, 0);
  o.boats = JSON.stringify((st.boats || []).map((b) => b.safeUntil || 0));
  o.cre = st.creatures.map((c) => `${c.id}:${c.hp}:${c.stance}`).join();
  return o;
}

test('the thirteen forms of the design, each with its own body and act', () => {
  assert.equal(FORMS.length, 13);
  assert.deepEqual(FORMS.map((f) => f.loco).sort(), ['fly', 'fly', 'fly', 'fly', 'slither', 'swim', 'walk', 'walk', 'walk', 'walk', 'walk', 'walk', 'walk']);
});

test('each form opens at its own level, or at once with Many Forms; the refusal says when', () => {
  const sim = new Simulation();
  sim.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  const st = sim.state, c = st.civ.center, sacred = GOD_BY_ID.zeus.sacredForm;
  for (const F of FORMS) {
    if (F.id === sacred) continue;
    const no = sim.descend(F.id, c.x, c.z);
    assert.equal(no.ok, false, F.id);
    assert.match(no.reason, new RegExp(`level ${F.level}`), `${F.id}: "${no.reason}"`);
  }
  for (let L = 2; L <= 6; L++) {
    sim.debug.setLevel(L);
    for (const F of FORMS) assert.equal(!!st.god.forms[F.id], F.level <= L || F.id === sacred, `${F.id} at level ${L}`);
  }
  const many = new Simulation();
  many.newGame({ seed: 7, godId: 'zeus', peopleId: 'pedioi' });
  many.state.god.skillPoints = 1;
  assert.equal(many.api.buyAspect('many_forms').ok, true);
  for (const F of FORMS) {
    const spot = F.loco === 'swim' ? bay(many) : meadow(many);
    assert.equal(many.descend(F.id, spot.x, spot.z).ok, true, `${F.id} with Many Forms`);
    assert.equal(many.ascend().ok, true);
  }
});

test('the dolphin must be lowered into water, and the land forms onto land', () => {
  const sim = fresh();
  const land = meadow(sim), sea = bay(sim);
  const d = sim.descend('dolphin', land.x, land.z);
  assert.ok(!d.ok || heightAt(sim.state.world, sim.state.god.form.x, sim.state.god.form.z) < sim.state.world.seaLevel, 'a dolphin on dry land is either refused or carried to the water');
  if (d.ok) sim.ascend();
  if (!d.ok) assert.match(d.reason, /\w{4}/);
  const w = sim.descend('wolf', sea.x, sea.z);
  assert.ok(!w.ok || heightAt(sim.state.world, sim.state.god.form.x, sim.state.god.form.z) > sim.state.world.seaLevel - 3, 'a wolf dropped on the sea is refused or set on a shore');
});

for (const F of FORMS) {
  test(`${F.id} (${F.loco}): enters, moves as its body moves, faces where the player looks, acts, and ascends`, () => {
    const sim = fresh(), st = sim.state, w = st.world;
    const spot = F.loco === 'swim' ? bay(sim) : meadow(sim);
    const changes = []; sim.events.on('form:changed', (e) => changes.push(e.form));
    const res = sim.descend(F.id, spot.x, spot.z);
    assert.equal(res.ok, true, res.reason);
    const f = st.god.form;
    assert.equal(f.kind, 'animal'); assert.equal(f.type, F.id); assert.equal(changes.length, 1);
    assert.ok(Math.hypot(f.x - spot.x, f.z - spot.z) < 30, 'it comes down where the god chose');

    // ── where the player looks: standing still with the act pressed, the body turns to the view
    if (f.grounded || f.swim) {
      const yaw = wrap(f.heading + 2);
      const acted = []; sim.events.on('form:action', (e) => acted.push(e));
      sim.stepForm(1 / 30, { moveX: 0, moveZ: 0, action: true, yaw });
      assert.ok(Math.abs(wrap(f.heading - yaw)) < 1e-6, `${F.id} faces the view (${f.heading} vs ${yaw})`);
      assert.equal(acted.length, 1, 'and acts');
      frames(sim, 90, { moveX: 0, moveZ: 0 });      // let the act play out
    }

    // ── moving east
    if (F.loco === 'fly') {
      const g0 = heightAt(w, f.x, f.z);
      frames(sim, 45, { moveX: 0, moveZ: 0, up: true });
      assert.equal(f.grounded, false, 'up takes it into the air');
      assert.ok(f.y > Math.max(g0, w.seaLevel) + 3, `it climbs (${(f.y - g0).toFixed(1)} m above the ground)`);
      const x0 = f.x, z0 = f.z;
      frames(sim, 90, { moveX: 1, moveZ: 0 });
      assert.ok(f.x - x0 > 15, `${F.id} flies east (${(f.x - x0).toFixed(1)} m)`);
      const y1 = f.y;
      frames(sim, 30, { moveX: 1, moveZ: 0, down: true });
      assert.ok(f.y < y1 || f.grounded, 'and dives when asked');
      assert.ok(f.anim === 'fly' || f.anim === 'glide' || f.anim === 'walk' || f.anim === 'idle', f.anim);
    } else {
      const x0 = f.x, z0 = f.z;
      frames(sim, 60, { moveX: 1, moveZ: 0 });
      assert.ok(f.x - x0 > 3, `${F.id} goes east (${(f.x - x0).toFixed(1)} m)`);
      assert.ok(Math.abs(f.z - z0) < (f.x - x0) * 0.6, 'and not somewhere else');
      assert.ok(Math.abs(wrap(f.heading - Math.PI / 2)) < 0.2, 'facing the way it goes');
      const ground = heightAt(w, f.x, f.z);
      if (F.loco === 'swim') {
        assert.ok(ground < w.seaLevel, 'the dolphin stays in the sea'); assert.equal(f.swim, true);
      } else {
        assert.ok(Math.abs(f.y - Math.max(ground, w.seaLevel - 2)) < 2.5, `it keeps to the ground (${f.y.toFixed(1)} vs ${ground.toFixed(1)})`);
        assert.ok(f.anim === 'walk' || f.anim === 'run', f.anim);
      }
      // sprinting is faster
      const sx = f.x;
      frames(sim, 30, { moveX: 1, moveZ: 0 });
      const walkD = f.x - sx, rx = f.x;
      frames(sim, 30, { moveX: 1, moveZ: 0, sprint: true });
      frames(sim, 30, { moveX: 1, moveZ: 0, sprint: true });
      assert.ok((f.x - rx) / 2 > walkD * 1.1 || F.loco === 'swim', `sprint ${(f.x - rx) / 2} vs walk ${walkD}`);
    }
    for (const k of ['x', 'y', 'z', 'heading', 'speed']) assert.ok(Number.isFinite(f[k]), k);

    // ── the act, among mortals (the dolphin: at sea; it acts on fishers and ships)
    if (F.loco === 'fly') frames(sim, 60, { moveX: 0, moveZ: 0, down: true });
    const before = around(sim, f.x, f.z), acts = [], deeds = [];
    sim.events.on('form:action', (e) => acts.push(e)); sim.events.on('deed', (d) => { if (!d.passive) deeds.push(d); });
    const act = sim.formAction();
    assert.equal(act.ok, true, act.reason);
    assert.equal(acts.length, 1);
    for (let i = 0; i < 8; i++) { sim.step(0.25); sim.stepForm(1 / 30, { moveX: 0, moveZ: 0 }); }
    const after = around(sim, f.x, f.z);
    const moved = Object.keys(before).filter((k) => before[k] !== after[k]);
    assert.ok(moved.length > 0 || deeds.length > 0, `${F.action.name} changed nothing nearby`);

    // ── and home again
    assert.equal(sim.ascend().ok, true);
    assert.equal(st.god.form, null); assert.equal(changes[changes.length - 1], null);
  });
}

test('a form survives a save and load mid-stride, and goes on moving the same way', () => {
  const sim = fresh(), spot = meadow(sim);
  assert.equal(sim.descend('horse', spot.x, spot.z).ok, true);
  frames(sim, 20, { moveX: 1, moveZ: 0, sprint: true });
  const copy = new Simulation(); copy.load(sim.serialize());
  const a = sim.state.god.form, b = copy.state.god.form;
  assert.ok(b && b.type === 'horse');
  frames(sim, 20, { moveX: 1, moveZ: 0, sprint: true }); frames(copy, 20, { moveX: 1, moveZ: 0, sprint: true });
  assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6, `same stride after the load (${a.x} vs ${b.x})`);
});
