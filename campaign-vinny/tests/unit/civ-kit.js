// Test kit for the civ-core unit tests (not a test file itself).
// `isolated: true` (the default) builds a Simulation that runs ONLY the civ core, so results do not depend on the
// other owners' modules (weather, raids, plague …) and the civ core's defensive `sim.api.x?.()` paths are exercised.
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { systems as civSystems } from '../../src/sim/civ/index.js';
import { heightAt } from '../../src/sim/world.js';

export const DAY = 120;

export function makeSim({ seed = 4242, isolated = true, godId = 'zeus', peopleId = 'pedioi' } = {}) {
  const sim = new Simulation();
  if (isolated) {
    sim.events = new EventBus(); sim.api = {}; sim.debug = {}; sim._civOps = null; sim._civ = null;
    sim.systems = civSystems;
    for (const s of civSystems) if (s.init) s.init(sim);
  }
  sim.newGame({ seed, godId, peopleId });
  return sim;
}

export function run(sim, seconds, dt = 0.25) { for (let t = 0; t < seconds - 1e-9; t += dt) sim.step(dt); }
export const citizens = (sim) => sim.state.people.filter((p) => p.civId === 0 && p.alive);
export const mine = (sim) => sim.state.buildings.filter((b) => b.civId === 0);

/** Throws if any number the renderer or the other modules rely on has gone NaN / out of range. */
export function checkSane(sim) {
  const st = sim.state, w = st.world, bad = (msg) => { throw new Error('insane state: ' + msg); };
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  for (const p of st.people) {
    if (!fin(p.x) || !fin(p.z) || !fin(p.heading) || !fin(p.speed)) bad(`person ${p.id} ${p.x},${p.z},${p.heading},${p.speed}`);
    if (Math.abs(p.x) > 1536 || Math.abs(p.z) > 1536) bad(`person ${p.id} left the map`);
    if (!fin(p.health) || !fin(p.hunger) || p.hunger < 0 || p.hunger > 100 || !fin(p.age) || p.age < 0) bad(`person ${p.id} vitals ${p.health},${p.hunger},${p.age}`);
    if (!fin(p.faith) || !fin(p.fear)) bad(`person ${p.id} faith/fear`);
    if (typeof p.anim !== 'string' || typeof p.task !== 'string' || typeof p.name !== 'string' || !p.name) bad(`person ${p.id} strings`);
    if (p.alive && p.health <= 0) bad(`person ${p.id} alive with no health`);
  }
  for (const b of st.buildings) {
    if (!fin(b.x) || !fin(b.z) || !fin(b.y) || !fin(b.rot) || !fin(b.hp) || !fin(b.maxHp) || !fin(b.progress) || !fin(b.fire)) bad(`building ${b.id} ${b.type}`);
    if (b.progress < 0 || b.progress > 1 || b.hp > b.maxHp + 1e-6) bad(`building ${b.id} ${b.type} progress ${b.progress} hp ${b.hp}/${b.maxHp}`);
    if (!['site', 'active', 'burning', 'ruin'].includes(b.status)) bad(`building ${b.id} status ${b.status}`);
  }
  const civ = st.civ;
  for (const k in civ.res) if (!fin(civ.res[k]) || civ.res[k] < 0) bad(`res.${k} = ${civ.res[k]}`);
  for (const k of ['pop', 'adults', 'children', 'housing', 'happiness', 'health', 'faith', 'fear', 'foodPerDay', 'defense', 'soldiers']) if (!fin(civ.stats[k])) bad(`stats.${k} = ${civ.stats[k]}`);
  if (!fin(civ.center.x) || !fin(civ.center.z) || !fin(civ.radius) || !fin(civ.ageProgress)) bad('civ centre / radius');
  for (const r of st.roads) if (!fin(r.ax) || !fin(r.az) || !fin(r.bx) || !fin(r.bz) || !(r.tier >= 0 && r.tier <= 2)) bad(`road ${r.id}`);
  for (const bt of st.boats) if (!fin(bt.x) || !fin(bt.z) || !fin(bt.y) || !fin(bt.heading)) bad(`boat ${bt.id}`);
  for (let i = 0; i < w.height.length; i += 97) if (!fin(w.height[i])) bad('heightfield');
  return true;
}

/** A dry, fairly level spot `d` metres from the city centre (for placing test buildings). */
export function spotNear(sim, d = 120) {
  const st = sim.state, c = st.civ.center, w = st.world;
  for (let dd = d; dd < d + 300; dd += 20) for (let a = 0; a < 16; a++) {
    const x = c.x + Math.cos(a * 0.3927) * dd, z = c.z + Math.sin(a * 0.3927) * dd;
    let ok = heightAt(w, x, z) > w.seaLevel + 2;
    for (let k = 0; k < 8 && ok; k++) if (Math.abs(heightAt(w, x + Math.cos(k * 0.785) * 12, z + Math.sin(k * 0.785) * 12) - heightAt(w, x, z)) > 3) ok = false;
    if (ok && !st.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 30)) return { x, z };
  }
  throw new Error('no free spot');
}
