// Test kit for the living-world unit tests (not a test file itself).
// `isolated: true` builds a Simulation that runs ONLY the living-world systems with an empty sim.api, so the local
// fallbacks in src/sim/living/compat.js are exercised and results do not depend on the other owners' modules.
import { Simulation } from '../../src/sim/sim.js';
import { EventBus } from '../../src/core/events.js';
import { systems as livingSystems } from '../../src/sim/living/index.js';
import { heightAt, slopeAt } from '../../src/sim/world.js';
import { spawnPerson, spawnBuilding } from '../../src/sim/living/compat.js';
import { FAUNA_BY_ID } from '../../src/sim/data/creatures.js';

export const DAY = 120;

export function makeSim({ seed = 7, isolated = true, godId = 'zeus', peopleId = 'pedioi' } = {}) {
  const sim = new Simulation();
  if (isolated) {
    sim.events = new EventBus(); sim.api = {}; sim.debug = {};
    sim.systems = livingSystems;
    for (const s of livingSystems) if (s.init) s.init(sim);
  }
  sim.newGame({ seed, godId, peopleId });
  return sim;
}

/** A level, dry site near the map centre. */
export function findSite(sim, x0 = 0, z0 = 0) {
  const w = sim.state.world;
  for (let r = 0; r < 700; r += 24) for (let a = 0; a < 12; a++) {
    const x = x0 + Math.cos(a * 0.524) * r, z = z0 + Math.sin(a * 0.524) * r;
    let ok = heightAt(w, x, z) > 3 && slopeAt(w, x, z) < 0.2;
    for (let k = 0; k < 8 && ok; k++) { const px = x + Math.cos(k * 0.785) * 60, pz = z + Math.sin(k * 0.785) * 60; if (heightAt(w, px, pz) < 1.5 || slopeAt(w, px, pz) > 0.5) ok = false; }
    if (ok) return { x, z };
  }
  throw new Error('no site');
}

/**
 * Found a small schema-true settlement for civ 0 (only meaningful in isolated sims, where no civ core exists).
 * opts: {pop, soldiers, priests, food, shrine, houses, stores}
 */
export function village(sim, opts = {}) {
  const st = sim.state, rng = sim.rng, o = { pop: 40, soldiers: 0, priests: 0, food: 400, shrine: true, houses: 8, stores: 1, ...opts };
  const site = opts.site || findSite(sim, st.civ.center.x, st.civ.center.z);
  st.civ.center = { x: site.x, z: site.z }; st.civ.radius = 60; st.civ.name = st.civ.name && st.civ.name !== 'Stubopolis' ? st.civ.name : 'Testopolis';
  st.civ.res.food = o.food; st.civ.res.wood = 100; st.civ.res.stone = 100;
  const B = [];
  B.push(spawnBuilding(sim, 'campfire', site.x, site.z, { civId: 0, complete: true }));
  for (let i = 0; i < o.houses; i++) { const a = (i / o.houses) * Math.PI * 2; B.push(spawnBuilding(sim, 'roundhouse', site.x + Math.cos(a) * 30, site.z + Math.sin(a) * 30, { civId: 0, complete: true })); }
  for (let i = 0; i < o.stores; i++) B.push(spawnBuilding(sim, 'granary', site.x + 12 + i * 10, site.z + 8, { civId: 0, complete: true }));
  if (o.shrine) B.push(spawnBuilding(sim, 'shrine', site.x - 14, site.z - 10, { civId: 0, complete: true }));
  const P = [];
  for (let i = 0; i < o.pop; i++) {
    const [dx, dz] = rng.disc(42);
    const role = i < o.soldiers ? 'soldier' : i < o.soldiers + o.priests ? 'priest' : undefined;
    const age = role ? 25 : i % 5 === 0 ? 4 + (i % 9) : 16 + ((i * 7) % 30);
    const p = spawnPerson(sim, { x: site.x + dx, z: site.z + dz, civId: 0, age, sex: i % 2 ? 'm' : 'f', role, faith: 35, fear: 5 });
    P.push(p);
  }
  return { site, people: P, buildings: B.filter(Boolean) };
}

export function run(sim, seconds, dt = 0.25) { for (let t = 0; t < seconds - 1e-9; t += dt) sim.step(dt); }

/** Throws if any number the renderer or the sim relies on has gone NaN / out of range. */
export function checkSane(sim) {
  const st = sim.state, w = st.world, bad = (msg) => { throw new Error('insane state: ' + msg); };
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  for (const p of st.people) {
    if (!fin(p.x) || !fin(p.z) || !fin(p.heading) || !fin(p.speed)) bad(`person ${p.id} pos/heading ${p.x},${p.z},${p.heading},${p.speed}`);
    if (!fin(p.faith) || p.faith < 0 || p.faith > 100) bad(`person ${p.id} faith ${p.faith}`);
    if (!fin(p.fear) || p.fear < 0 || p.fear > 100) bad(`person ${p.id} fear ${p.fear}`);
    if (!fin(p.sick) || p.sick < 0) bad(`person ${p.id} sick ${p.sick}`);
    if (!fin(p.health)) bad(`person ${p.id} health ${p.health}`);
  }
  for (const f of st.fauna) {
    if (!fin(f.x) || !fin(f.z) || !fin(f.y) || !fin(f.heading) || !fin(f.speed) || !fin(f.hp)) bad(`fauna ${f.id} ${f.type} ${f.x},${f.z},${f.y},${f.heading},${f.speed},${f.hp}`);
    if (Math.abs(f.x) > 1536 || Math.abs(f.z) > 1536) bad(`fauna ${f.id} out of the map`);
    if (f.alive && !FAUNA_BY_ID[f.type].flying && heightAt(w, f.x, f.z) < w.seaLevel - 1.7) bad(`fauna ${f.id} ${f.type} in deep water at ${f.x},${f.z} h=${heightAt(w, f.x, f.z)}`);
  }
  for (const r of st.rivals) if (!fin(r.pop) || !fin(r.attitude) || !fin(r.strength) || r.attitude < -100 || r.attitude > 100) bad(`rival ${r.name} ${r.pop} ${r.attitude} ${r.strength}`);
  const s = st.civ.stats;
  for (const k of ['faith', 'fear', 'hubris', 'happiness']) if (!fin(s[k]) || s[k] < 0 || s[k] > 100) bad(`stat ${k} = ${s[k]}`);
  for (const k in st.civ.res) if (!fin(st.civ.res[k]) || st.civ.res[k] < 0) bad(`res ${k} = ${st.civ.res[k]}`);
  for (const pr of st.prayers) if (!fin(pr.x) || !fin(pr.z) || !pr.text) bad(`prayer ${pr.id}`);
  for (const b of st.boats) if (!fin(b.x) || !fin(b.z)) bad(`boat ${b.id}`);
  return true;
}
