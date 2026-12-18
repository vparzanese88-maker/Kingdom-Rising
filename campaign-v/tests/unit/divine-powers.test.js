// Every divine power: castable after unlockAll, never throws, and produces its primary effect.
import test from 'node:test';
import assert from 'node:assert/strict';
import { POWERS, POWER_BY_ID } from '../../src/sim/data/powers.js';
import { CREATURE_BY_ID } from '../../src/sim/data/creatures.js';
import { heightAt, cellIndex } from '../../src/sim/world.js';
import { POWER_HANDLERS } from '../../src/sim/divine/index.js';
import { soloSim, fullSim, run, meadow, seaSpot, town, person, crowd, building, creature, fauna, trees, assertFinite } from './divine-kit.js';
import { KILL_FULL_POP } from '../../src/sim/divine/env.js';

const alive = (list) => list.filter((e) => e.alive).length;
const haz = (sim, kind) => sim.state.hazards.filter((h) => h.kind === kind);
const fert = (sim, x, z) => sim.state.world.fertility[cellIndex(sim.state.world, x, z)];
const hold = (sim, id, at, seconds, opts = {}) => {
  let r;
  for (let t = 0, i = 0; t < seconds - 1e-9; t += 0.05, i++) { r = sim.castPower(id, at, { ...opts, dt: 0.05, phase: i ? 'hold' : 'start' }); if (i % 5 === 4) sim.step(0.25); }
  sim.castPower(id, at, { ...opts, phase: 'end' });
  return r;
};

/**
 * One row per power: prepare(k) arranges the world and returns [target, opts]; verify(k) asserts the primary effect.
 * k = {sim, st, m (meadow centre), people, buildings, sea, events (count of every event emitted, by type), added (hazard
 * kinds spawned), deaths (count by cause)}.
 */
const CASES = {
  lightning: {
    prepare: (k) => { k.victim = person(k.sim, k.m.x + 200, k.m.z); return [{ x: k.victim.x, z: k.victim.z }]; },
    verify: (k) => { assert.equal(k.victim.alive, false); assert.ok(k.events.lightning >= 1); assert.equal(k.st.god.deeds.slain, 1); },
  },
  rain: { prepare: () => [{}], verify: (k) => { assert.equal(k.st.weather.kind, 'rain'); assert.ok(k.st.weather.forced.until > k.st.time.t + 300); } },
  clear: {
    prepare: (k) => { k.sim.castPower('storm', {}); k.st.civ.mods.boreas = { farm: 0.3 }; return [{}]; },
    verify: (k) => { assert.equal(k.st.weather.kind, 'clear'); assert.equal(k.st.civ.mods.boreas, undefined); },
  },
  fog: {
    prepare: (k) => { k.raiders = crowd(k.sim, 4, k.m.x + 120, k.m.z, 5, { civId: 3, role: 'raider' }); return [{}]; },
    verify: (k) => { assert.equal(k.st.weather.kind, 'fog'); assert.ok(k.st.civ.mods.mist); assert.ok(k.raiders.every((p) => p.urge && p.urge.kind === 'flee')); },
  },
  storm: { prepare: () => [{}], verify: (k) => { assert.equal(k.st.weather.kind, 'storm'); assert.ok(k.events.lightning >= 4); } },
  rainbow: {
    prepare: (k) => { for (const p of k.people) p.faith = 30; return [k.m]; },
    verify: (k) => { assert.ok(k.people.every((p) => p.faith === 40)); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'rainbow'); },
  },
  snow: {
    prepare: (k) => { k.farm = k.buildings.find((b) => b.type === 'farm'); k.farm.data.growth = 0.8; return [{}]; },
    verify: (k) => { assert.equal(k.st.weather.kind, 'snow'); assert.ok(k.st.civ.mods.boreas.farm < 1); assert.ok(k.farm.data.growth < 0.3); },
  },
  tornado: {
    prepare: (k) => { trees(k.sim, 60, k.m.x, k.m.z, 60); return [k.m]; },
    verify: (k) => {
      assert.equal(haz(k.sim, 'tornado').length, 1);
      run(k.sim, 50);
      assert.equal(haz(k.sim, 'tornado').length, 0);
      const hurt = k.buildings.filter((b) => b.hp < b.maxHp || b.status === 'ruin').length + (k.people.length - alive(k.people)) + (60 - k.st.world.trees.filter((t) => t.state === 0).length);
      assert.ok(hurt >= 5, `the funnel wrecked ${hurt} things`);
    },
  },
  judgement: {
    prepare: (k) => [k.m],
    verify: (k) => {
      run(k.sim, 7);
      assert.equal(haz(k.sim, 'judgement').length, 0);
      assert.ok(alive(k.people) <= 2, `${alive(k.people)} survived judgement`);
      assert.ok(k.buildings.filter((b) => b.status === 'ruin').length >= k.buildings.length - 2);
      assert.ok(k.events.lightning >= 60);
    },
  },
  sea_bounty: {
    prepare: (k) => [k.sea],
    verify: (k) => { const n = k.st.world.nodes.find((v) => v.kind === 'fish'); assert.ok(n && n.amount >= 600); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'bounty'); assert.ok(k.events['world:nodesChanged'] >= 1); },
  },
  spring: {
    prepare: (k) => { k.at = { x: k.m.x + 130, z: k.m.z }; k.f0 = fert(k.sim, k.at.x, k.at.z); k.st.world.fertility.fill(0.2); return [k.at]; },
    verify: (k) => {
      const h = haz(k.sim, 'spring')[0];
      assert.equal(h.dur, Infinity);
      assert.ok(k.st.world.nodes.some((n) => n.kind === 'spring' && n.id === h.data.nodeId));
      assert.ok(fert(k.sim, k.at.x, k.at.z) > 0.4);
    },
  },
  wave: {
    prepare: (k) => {
      // a fishing camp on the beach nearest the meadow
      const w = k.st.world; let bx = k.m.x, bz = k.m.z;
      for (let d = 0; d < 1500; d += 8) { if (heightAt(w, k.m.x + d, k.m.z) < w.seaLevel + 2.5) { bx = k.m.x + d - 8; break; } }
      k.beach = { x: bx, z: bz };
      k.camp = crowd(k.sim, 12, bx, bz, 6); k.hut = building(k.sim, 'fisher_hut', bx - 4, bz);
      return [k.beach];
    },
    verify: (k) => {
      const h = haz(k.sim, 'wave')[0];
      assert.ok(h && h.data.length > 0 && Math.abs(Math.hypot(h.data.dirX, h.data.dirZ) - 1) < 1e-6);
      run(k.sim, h.dur + 2);
      assert.equal(haz(k.sim, 'wave').length, 0);
      assert.ok(alive(k.camp) <= 6, `${alive(k.camp)} of 12 on the beach survived the wave`);
      assert.ok(k.hut.status === 'ruin' || k.hut.hp < k.hut.maxHp);
      assert.ok(k.events.impact >= 1);
    },
  },
  whirlpool: {
    prepare: (k) => { k.st.boats.push({ id: 9001, x: k.sea.x + 20, z: k.sea.z, heading: 0, kind: 'fishing' }); k.swimmer = person(k.sim, k.sea.x + 10, k.sea.z + 5); return [k.sea]; },
    verify: (k) => {
      assert.equal(haz(k.sim, 'whirlpool').length, 1);
      run(k.sim, 30);
      assert.equal(k.st.boats.length, 0, 'the boat went down');
      assert.equal(k.swimmer.alive, false);
      run(k.sim, 15);
      assert.equal(haz(k.sim, 'whirlpool').length, 0);
    },
  },
  flood: {
    prepare: (k) => { k.sea0 = k.st.world.seaLevel; return [{}]; },
    verify: (k) => { run(k.sim, 70); assert.ok(k.st.world.seaLevel > k.sea0 + 7, `sea ${k.st.world.seaLevel}`); assert.ok(k.events['world:seaLevel'] > 10); },
  },
  deluge: {
    prepare: (k) => { k.sea0 = k.st.world.seaLevel; return [{}]; },
    verify: (k) => {
      assert.equal(k.st.story.flags.worldEnded, 'deluge');
      assert.equal(haz(k.sim, 'deluge')[0].dur, Infinity);
      run(k.sim, 60);
      const mid = k.st.world.seaLevel;
      assert.ok(mid > k.sea0 + 40);
      run(k.sim, 60);
      assert.ok(k.st.world.seaLevel > mid + 100);
      assert.equal(alive(k.people), 0);
    },
  },
  raise: {
    prepare: (k) => { k.at = { x: k.m.x + 250, z: k.m.z }; k.h0 = heightAt(k.st.world, k.at.x, k.at.z); return [k.at, {}, 2]; },
    verify: (k) => { const dh = heightAt(k.st.world, k.at.x, k.at.z) - k.h0; assert.ok(dh > 34 && dh < 46, `raised ${dh} m in 2 s`); assert.ok(k.events['world:heightChanged'] >= 30); },
  },
  lower: {
    prepare: (k) => { k.at = { x: k.m.x + 250, z: k.m.z }; k.h0 = heightAt(k.st.world, k.at.x, k.at.z); return [k.at, {}, 2]; },
    verify: (k) => { const dh = k.h0 - heightAt(k.st.world, k.at.x, k.at.z); assert.ok(dh > 34 && dh < 46, `lowered ${dh} m in 2 s`); },
  },
  smooth: {
    prepare: (k) => {
      k.at = { x: k.m.x + 250, z: k.m.z };
      k.sim.castPower('raise', { x: k.at.x + 25, z: k.at.z }, { dt: 0.1, phase: 'start' }); for (let i = 0; i < 9; i++) k.sim.castPower('raise', { x: k.at.x + 25, z: k.at.z }, { dt: 0.1 });
      k.rough = Math.abs(heightAt(k.st.world, k.at.x + 25, k.at.z) - heightAt(k.st.world, k.at.x - 10, k.at.z));
      return [k.at, {}, 2];
    },
    verify: (k) => { const rough = Math.abs(heightAt(k.st.world, k.at.x + 25, k.at.z) - heightAt(k.st.world, k.at.x - 10, k.at.z)); assert.ok(k.rough > 8 && rough < k.rough * 0.35, `${k.rough} → ${rough}`); },
  },
  fertile: {
    prepare: (k) => { k.st.world.fertility.fill(0.2); k.farm = k.buildings.find((b) => b.type === 'farm'); k.farm.data.growth = 0.2; return [{ x: k.farm.x, z: k.farm.z }]; },
    verify: (k) => { assert.ok(fert(k.sim, k.farm.x, k.farm.z) > 0.9); assert.ok(Math.abs(k.farm.data.growth - 0.5) < 1e-9); assert.ok(k.events['world:fertilityChanged'] >= 1); },
  },
  ore_gift: {
    prepare: (k) => { k.at = { x: k.m.x + 150, z: k.m.z }; return [k.at, { variant: 'ore' }]; },
    verify: (k) => { const n = k.st.world.nodes.find((v) => v.kind === 'ore'); assert.ok(n && n.amount === 800 && Math.hypot(n.x - k.at.x, n.z - k.at.z) < 1); },
  },
  quake: {
    prepare: (k) => [k.m],
    verify: (k) => { run(k.sim, 9); assert.equal(haz(k.sim, 'quake').length, 0); assert.ok(k.buildings.filter((b) => b.hp < b.maxHp || b.status === 'ruin').length >= 8); assert.ok(k.people.some((p) => p.fear > 30 || !p.alive)); },
  },
  meteor: {
    prepare: (k) => { k.h0 = heightAt(k.st.world, k.m.x, k.m.z); return [k.m]; },
    verify: (k) => {
      const h = haz(k.sim, 'meteor')[0];
      assert.equal(h.data.phase, 'fall'); assert.ok(h.data.fallTime > 1 && h.data.fromY > 300);
      run(k.sim, h.data.fallTime + 1);
      assert.ok(k.h0 - heightAt(k.st.world, k.m.x, k.m.z) > 8, 'a crater');
      assert.ok(alive(k.people) < 6);
      assert.ok(k.st.world.nodes.some((n) => n.kind === 'ore'), 'star-metal');
      run(k.sim, 14);
      assert.equal(haz(k.sim, 'meteor').length, 0);
    },
  },
  volcano: {
    prepare: (k) => { k.at = { x: k.m.x + 300, z: k.m.z }; k.h0 = heightAt(k.st.world, k.at.x, k.at.z); return [k.at]; },
    verify: (k) => {
      let lava = 0; k.sim.events.on('hazard:added', (e) => { if (e.h.kind === 'lava') lava++; });
      run(k.sim, 60);
      assert.ok(k.st.weather.darkness > 0.5, 'ash darkens the sky');
      run(k.sim, 35);
      assert.equal(haz(k.sim, 'volcano').length, 0);
      const peak = Math.max(heightAt(k.st.world, k.at.x + 30, k.at.z), heightAt(k.st.world, k.at.x, k.at.z + 30), heightAt(k.st.world, k.at.x - 30, k.at.z));
      assert.ok(peak - k.h0 > 60, `the cone stands ${peak - k.h0} m`);
      assert.ok(lava >= 5, `${lava} lava flows`);
    },
  },
  heal: {
    prepare: (k) => { for (const p of k.people) { p.health = 30; p.sick = 2; } return [k.m]; },
    verify: (k) => { assert.ok(k.people.every((p) => p.health >= 90 && p.sick === 0)); },
  },
  harvest: {
    prepare: (k) => { k.food0 = k.st.civ.res.food; for (const b of k.buildings) if (b.type === 'farm') b.data.growth = 0.1; return [k.m]; },
    verify: (k) => { assert.ok(k.st.civ.res.food > k.food0 + 100); assert.ok(k.buildings.filter((b) => b.type === 'farm').every((b) => b.data.growth === 1)); },
  },
  forest: {
    prepare: (k) => { k.at = { x: k.m.x, z: k.m.z - 105 }; return [k.at, {}, 3]; },
    verify: (k) => { const ts = k.st.world.trees; assert.ok(ts.length >= 60, `${ts.length} trees`); assert.ok(ts.every((t) => Math.hypot(t.x - k.at.x, t.z - k.at.z) <= 51 && t.state === 0)); assert.ok(k.events['world:treesChanged'] >= 1); },
  },
  fertility: {
    prepare: (k) => { k.pop0 = alive(k.st.people); return [k.m]; },
    verify: (k) => { assert.equal(haz(k.sim, 'blessing')[0].data.type, 'fertility'); run(k.sim, 95); assert.ok(alive(k.st.people) > k.pop0, 'children are born under the blessing'); assert.equal(haz(k.sim, 'blessing').length, 0); },
  },
  inspire: {
    prepare: (k) => { k.kn0 = k.st.civ.res.knowledge; return [k.m]; },
    verify: (k) => { assert.ok(k.st.civ.res.knowledge >= k.kn0 + 8 * 4 * 2); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'inspire'); },
  },
  hero: {
    prepare: (k) => { k.one = k.people[3]; k.one.health = 40; return [{ x: k.one.x, z: k.one.z, entity: { kind: 'person', id: k.one.id } }]; },
    verify: (k) => { assert.equal(k.one.hero, true); assert.equal(k.one.health, 100); assert.equal(k.people.filter((p) => p.hero).length, 1); assert.equal(k.sim.castPower('hero', { entity: { kind: 'person', id: k.one.id } }).ok, false); },
  },
  resurrect: {
    prepare: (k) => { k.sim.castPower('reap', k.m); k.dead = k.people.filter((p) => !p.alive); assert.ok(k.dead.length >= 3); return [k.m]; },
    verify: (k) => { assert.ok(k.dead.every((p) => p.alive && p.health > 0)); assert.equal(k.st.god.deeds.raised, k.dead.length); },
  },
  golden_age: {
    prepare: (k) => { for (const p of k.people) p.sick = 1; return [{}]; },
    verify: (k) => { const g = k.st.civ.mods.golden; assert.ok(g && g.work > 1 && g.until >= k.st.time.t + 960); assert.ok(k.people.every((p) => p.sick === 0)); assert.ok(k.buildings.every((b) => b.blessedUntil >= k.st.time.t + 900)); },
  },
  terror: {
    prepare: (k) => [k.m],
    verify: (k) => { assert.ok(k.people.every((p) => p.fear >= 60 && p.urge && p.urge.kind === 'flee')); run(k.sim, 14); assert.equal(haz(k.sim, 'terror').length, 0); },
  },
  curse: {
    prepare: (k) => { k.farm = k.buildings.find((b) => b.type === 'farm'); k.farm.data.growth = 0.9; k.st.world.fertility.fill(0.8); trees(k.sim, 40, k.farm.x, k.farm.z, 40); return [{ x: k.farm.x, z: k.farm.z }]; },
    verify: (k) => { assert.equal(k.farm.data.growth, 0); assert.ok(fert(k.sim, k.farm.x, k.farm.z) < 0.35); assert.ok(k.st.world.trees.filter((t) => t.state >= 2).length >= 12); assert.equal(haz(k.sim, 'curse').length, 1); },
  },
  plague: {
    prepare: (k) => [k.m],
    verify: (k) => { const sick = k.people.filter((p) => p.sick > 0).length; assert.ok(sick >= 10, `${sick} sick at once`); run(k.sim, 30); assert.ok(k.people.filter((p) => p.sick > 0 || !p.alive).length > sick, 'the cloud keeps infecting'); },
  },
  reap: {
    prepare: (k) => { k.deer = fauna(k.sim, 'deer', k.m.x + 3, k.m.z); k.near = k.people.filter((p) => Math.hypot(p.x - k.m.x, p.z - k.m.z) <= 18); return [k.m]; },
    verify: (k) => { assert.ok(k.near.length >= 5 && k.near.every((p) => !p.alive)); assert.equal(k.deer.alive, false); assert.equal(alive(k.people), k.people.length - k.near.length, 'no one outside the circle is touched'); },
  },
  shades: {
    prepare: (k) => [{ x: k.m.x + 250, z: k.m.z }],
    verify: (k) => { const s = k.st.creatures.filter((c) => c.type === 'shade'); assert.equal(s.length, 7); assert.ok(s.every((c) => c.owner === 'god' && c.stance === 'ravage' && c.alive)); },
  },
  tartarus: {
    prepare: (k) => { k.h0 = heightAt(k.st.world, k.m.x, k.m.z); return [k.m]; },
    verify: (k) => {
      run(k.sim, 12);
      const c = haz(k.sim, 'chasm')[0];
      assert.ok(c.data.open > 0.8);
      // the pit is carved down to a little above the sea (the one water surface), never below it; where that is
      // shallow the torn lip heaves up, so from the rim it still gapes deep
      const w = k.st.world, floor = heightAt(w, k.m.x, k.m.z), R = c.r * 0.85;
      assert.ok(floor >= w.seaLevel + 3 && floor <= Math.max(w.seaLevel + 5, k.h0 - 30), `the pit floor stays above the sea (${floor.toFixed(1)} m)`);
      let rim = -1e9, low = 1e9;
      for (let a = 0; a < 6.28; a += 0.2) for (let f = 0; f <= 1; f += 0.05) {
        const y = heightAt(w, k.m.x + Math.cos(a) * R * f, k.m.z + Math.sin(a) * R * f);
        if (f >= 0.5) rim = Math.max(rim, y);
        if (y < w.seaLevel - 0.01) continue;   // water the pit never touched (a river, the sea)
        low = Math.min(low, y);
      }
      assert.ok(low >= w.seaLevel + 3, `no part of the pit is dug below the sea (${low.toFixed(1)} m)`);
      assert.ok(rim - floor > 25, `the pit is open and deep (${(rim - floor).toFixed(1)} m from its lip)`);
      assert.ok(alive(k.people) <= 4, `${alive(k.people)} left`);
      run(k.sim, 22);
      assert.equal(haz(k.sim, 'chasm').length, 0);
      const scar = k.h0 - heightAt(k.st.world, k.m.x, k.m.z);
      assert.ok(scar > 1 && scar < 25, `it closes to a scar (${scar} m)`);
    },
  },
  fire: {
    prepare: (k) => { k.at = { x: k.m.x + 220, z: k.m.z }; trees(k.sim, 80, k.at.x, k.at.z, 40); return [k.at]; },
    verify: (k) => { assert.equal(haz(k.sim, 'fire').length, 1); assert.ok(k.st.world.trees.some((t) => t.state === 1)); run(k.sim, 40); assert.ok(k.st.world.trees.filter((t) => t.state !== 0).length >= 6); },
  },
  hearth: {
    prepare: (k) => [k.m],
    verify: (k) => { const homes = k.buildings.filter((b) => b.type === 'shelter' || b.type === 'roundhouse' || b.type === 'campfire'); assert.ok(homes.every((b) => b.blessedUntil >= k.st.time.t + 239)); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'hearth'); },
  },
  forge: {
    prepare: (k) => { k.site = building(k.sim, 'shrine', k.m.x + 20, k.m.z + 70, { status: 'site', progress: 0.2, hp: 60 }); k.metal0 = k.st.civ.res.metal; return [k.m]; },
    verify: (k) => { assert.equal(k.site.status, 'active'); assert.equal(k.site.progress, 1); assert.equal(k.site.hp, k.site.maxHp); assert.ok(k.st.civ.res.metal >= k.metal0 + 30); },
  },
  fury: {
    prepare: (k) => { k.soldiers = k.people.filter((p) => p.role === 'soldier'); for (const p of k.soldiers) { p.fear = 80; p.health = 50; } return [k.m]; },
    verify: (k) => { assert.ok(k.soldiers.length >= 5 && k.soldiers.every((p) => p.fear === 0 && p.health === 100)); assert.equal(k.st.civ.mods.fury.defense, 2); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'fury'); },
  },
  scorch: {
    prepare: (k) => { k.at = { x: k.m.x + 230, z: k.m.z }; k.targets = crowd(k.sim, 6, k.at.x, k.at.z, 10); trees(k.sim, 30, k.at.x, k.at.z, 20); k.cyclops = creature(k.sim, 'cyclops', k.at.x + 5, k.at.z, { stance: 'ravage' }); return [k.at, {}, 3]; },
    verify: (k) => {
      assert.equal(alive(k.targets), 0); assert.ok(k.cyclops.hp < k.cyclops.maxHp); assert.ok(k.st.world.trees.filter((t) => t.state !== 0).length >= 20);
      assert.equal(haz(k.sim, 'sunray').length, 0, 'the beam ends with the stroke'); assert.ok(k.added.includes('sunray')); assert.ok(haz(k.sim, 'fire').length >= 1);
    },
  },
  firestorm: {
    prepare: (k) => [k.m],
    verify: (k) => { run(k.sim, 16); assert.equal(haz(k.sim, 'firestorm').length, 0); assert.ok(k.buildings.filter((b) => b.hp < b.maxHp || b.status !== 'active').length >= 6); assert.ok(alive(k.people) < k.people.length - 5); assert.ok(k.events.impact >= 20); },
  },
  herd: {
    prepare: (k) => [{ x: k.m.x + 200, z: k.m.z }],
    verify: (k) => { const f = k.st.fauna.filter((v) => v.alive); assert.equal(f.length, 7); assert.ok(f.every((v) => ['deer', 'goat', 'sheep', 'cattle'].includes(v.type))); },
  },
  wolves: {
    prepare: (k) => [{ x: k.m.x + 200, z: k.m.z }],
    verify: (k) => { const f = k.st.fauna.filter((v) => v.alive && v.type === 'wolf'); assert.equal(f.length, 5); },
  },
  banish: {
    prepare: (k) => { k.beast = creature(k.sim, 'minotaur', k.m.x + 200, k.m.z, { stance: 'ravage' }); k.titan = creature(k.sim, 'titan', k.m.x + 600, k.m.z, { owner: 'titan', stance: 'ravage' }); return [{ entity: { kind: 'creature', id: k.beast.id } }]; },
    verify: (k) => {
      assert.equal(k.beast.alive, false); assert.equal(k.st.god.deeds.banished, 1);
      assert.equal(k.sim.castPower('banish', { x: k.m.x - 300, z: k.m.z }).ok, false, 'nothing there');
      // a god's word is final: even a Titan goes when it is told to
      assert.equal(k.sim.castPower('banish', { entity: { kind: 'creature', id: k.titan.id } }).ok, true, 'a Titan can be banished');
      assert.equal(k.titan.alive, false);
      assert.equal(k.st.god.deeds.banished, 2);
    },
  },
  manifest: {
    prepare: (k) => { for (const p of k.people) p.faith = 50; return [{}]; },
    verify: (k) => { assert.equal(k.st.god.manifest, true); assert.ok(k.people.every((p) => p.faith === 60 && p.urge.kind === 'pray')); k.sim.castPower('manifest', {}); assert.equal(k.st.god.manifest, false); },
  },
  metamorph: {
    prepare: (k) => { k.near = k.people.filter((p) => Math.hypot(p.x - k.m.x, p.z - k.m.z) <= 10); return [k.m, { shape: 'tree' }]; },
    verify: (k) => {
      assert.ok(k.near.length >= 2 && k.near.every((p) => p.shape === 'tree' && p.alive));
      k.sim.castPower('metamorph', k.m, { shape: 'restore' });
      assert.ok(k.near.every((p) => p.shape == null));
    },
  },
  monument: {
    prepare: (k) => { k.at = { x: k.m.x + 120, z: k.m.z + 20 }; return [k.at]; },
    verify: (k) => {
      const b = k.st.buildings.find((v) => v.type === 'divine_monument');
      assert.ok(b && b.status === 'active' && b.progress === 1 && b.civId === 0 && b.data.godId === 'zeus');
      assert.equal(k.sim.castPower('monument', k.at).ok, false, 'not on top of another');
      assert.equal(k.sim.castPower('monument', k.sea).ok, false, 'not on the sea');
    },
  },
  possess: {
    prepare: (k) => { k.beast = creature(k.sim, 'gryphon', k.m.x + 200, k.m.z, { owner: 'god', stance: 'guard' }); return [{ entity: { kind: 'creature', id: k.beast.id } }]; },
    verify: (k) => { assert.equal(k.beast.possessed, true); assert.equal(k.st.god.form.creatureId, k.beast.id); assert.equal(k.st.god.form.kind, 'creature'); assert.equal(k.sim.castPower('possess', { x: k.m.x - 300, z: k.m.z }).ok, false); },
  },
  petrify: {
    prepare: (k) => { k.near = k.people.filter((p) => Math.hypot(p.x - k.m.x, p.z - k.m.z) <= 40); k.deer = fauna(k.sim, 'deer', k.m.x + 5, k.m.z); return [k.m]; },
    verify: (k) => { run(k.sim, 4); assert.ok(k.near.length >= 20 && k.near.every((p) => p.shape === 'stone')); assert.equal(k.deer.alive, false); assert.equal(haz(k.sim, 'petrify').length, 0); },
  },
  world_end: {
    prepare: () => [{}],
    verify: (k) => { assert.equal(k.st.story.flags.worldEnded, 'world_end'); const h = haz(k.sim, 'worldend')[0]; assert.equal(h.dur, Infinity); assert.equal(h.data.powerId, 'world_end'); run(k.sim, 20); assert.ok(h.data.phase > 0.1 && h.data.phase < 0.5); },
  },
  sig_zeus: {
    prepare: (k) => { k.h0 = heightAt(k.st.world, k.m.x, k.m.z); return [k.m]; },
    verify: (k) => { assert.ok(k.h0 - heightAt(k.st.world, k.m.x, k.m.z) > 12, 'a crater where a hill was'); assert.ok(alive(k.people) <= 2); assert.ok(k.buildings.filter((b) => b.status === 'ruin').length >= 9); },
  },
  sig_hera: {
    god: 'hera',
    prepare: (k) => { k.st.civ.stats.hubris = 70; k.people[0].urge = { kind: 'riot', until: 1e9 }; return [{}]; },
    verify: (k) => { assert.equal(k.st.civ.stats.hubris, 0); assert.equal(k.people[0].urge.kind, 'pray'); assert.ok(k.st.civ.mods.decree.work > 1); assert.ok(k.buildings.filter((b) => b.type === 'shelter').every((b) => b.blessedUntil > k.st.time.t + 400)); },
  },
  sig_poseidon: {
    god: 'poseidon',
    prepare: (k) => { k.h0 = heightAt(k.st.world, k.m.x, k.m.z); return [k.m]; },
    verify: (k) => {
      assert.equal(haz(k.sim, 'quake').length, 1); assert.equal(haz(k.sim, 'wave').length, 1);
      assert.ok(k.h0 - heightAt(k.st.world, k.m.x, k.m.z) > 4, 'the trench reaches the strike');
      run(k.sim, 60);
      assert.equal(haz(k.sim, 'wave').length, 0);
      assert.ok(k.deaths.drowned >= 4, `${k.deaths.drowned} drowned when the sea came up the wound`);
      assert.ok(k.buildings.filter((b) => b.status === 'ruin').length >= 4);
    },
  },
  sig_demeter: {
    god: 'demeter',
    prepare: () => [{}],
    verify: (k) => {
      // unasked, the wheel turns one season at a time and then runs free again; the season changes at once
      assert.equal(k.st.time.seasonLock, 0); assert.equal(k.st.time.season, 0); assert.ok(k.st.civ.mods.demeter.farm > 1);
      k.sim.castPower('sig_demeter', {});
      assert.equal(k.st.time.seasonLock, 1); assert.equal(k.st.time.season, 1); assert.ok(k.st.civ.mods.demeter.farm > 1);
      k.sim.castPower('sig_demeter', {});
      assert.equal(k.st.time.seasonLock, 2); assert.equal(k.st.time.season, 2);
      k.sim.castPower('sig_demeter', {});
      assert.equal(k.st.time.seasonLock, 3); assert.equal(k.st.time.season, 3); assert.ok(k.st.civ.mods.demeter.farm < 1); assert.equal(k.st.weather.kind, 'snow');
      k.sim.castPower('sig_demeter', {});
      assert.equal(k.st.time.seasonLock, null); assert.equal(k.st.civ.mods.demeter, undefined);
      // asked by name, any season comes at once
      for (const [name, i] of [['winter', 3], ['spring', 0], ['autumn', 2], ['summer', 1]]) {
        assert.equal(k.sim.castPower('sig_demeter', {}, { variant: name }).ok, true, name);
        assert.equal(k.st.time.seasonLock, i, name); assert.equal(k.st.time.season, i, name);
      }
      assert.equal(k.sim.castPower('sig_demeter', {}, { variant: 'release' }).ok, true);
      assert.equal(k.st.time.seasonLock, null); assert.equal(k.st.civ.mods.demeter, undefined);
    },
  },
  sig_athena: {
    god: 'athena',
    prepare: (k) => [k.m],
    verify: (k) => { const a = haz(k.sim, 'aegis')[0]; assert.ok(a && a.r === 260); assert.equal(k.sim.api.isProtected(k.m.x + 100, k.m.z), true); assert.equal(k.sim.api.isProtected(k.m.x + 400, k.m.z), false); },
  },
  sig_apollo: {
    god: 'apollo',
    prepare: (k) => { for (const p of k.people) { p.health = 40; p.sick = 1; } return [k.m, { variant: 'heal' }]; },
    verify: (k) => { assert.equal(haz(k.sim, 'sunbeam')[0].data.variant, 'heal'); run(k.sim, 20); assert.ok(k.st.weather.sunBoost > 0.9); assert.ok(k.people.every((p) => p.health > 60)); run(k.sim, 30); assert.equal(haz(k.sim, 'sunbeam').length, 0); assert.ok(k.st.weather.sunBoost < 0.05); },
  },
  sig_artemis: {
    god: 'artemis',
    prepare: (k) => { k.monster = creature(k.sim, 'minotaur', k.m.x + 100, k.m.z, { stance: 'ravage' }); k.raiders = crowd(k.sim, 5, k.m.x - 110, k.m.z, 5, { civId: 2, role: 'raider' }); k.wolf = fauna(k.sim, 'wolf', k.m.x, k.m.z + 120); return [k.m]; },
    verify: (k) => { const h = haz(k.sim, 'hunt')[0]; assert.ok(Number.isFinite(h.data.angle) && Number.isFinite(h.data.hx)); run(k.sim, 46); assert.equal(k.monster.alive, false); assert.equal(alive(k.raiders), 0); assert.equal(k.wolf.alive, false); assert.ok(alive(k.people) >= k.people.length - 1, 'the faithful are not its quarry'); },
  },
  sig_ares: {
    god: 'ares',
    prepare: (k) => [{ x: k.m.x + 200, z: k.m.z }],
    verify: (k) => { const s = k.st.creatures.filter((c) => c.type === 'spartos'); assert.equal(s.length, 10); assert.ok(s.every((c) => c.owner === 'god' && c.stance === 'guard')); },
  },
  sig_aphrodite: {
    god: 'aphrodite',
    prepare: (k) => { k.raiders = crowd(k.sim, 5, k.m.x + 100, k.m.z, 5, { civId: 2, role: 'raider' }); for (const p of k.people) p.fear = 70; return [k.m]; },
    verify: (k) => { assert.ok(k.raiders.every((p) => p.urge && p.urge.kind === 'flee')); assert.ok(k.people.every((p) => p.fear === 0)); assert.equal(k.st.civ.mods.charis.births, 2); assert.equal(haz(k.sim, 'blessing')[0].data.type, 'charis'); },
  },
  sig_hephaestus: {
    god: 'hephaestus',
    prepare: (k) => { k.ruin = k.buildings[0]; k.ruin.status = 'ruin'; k.ruin.hp = 0; k.hurt = k.buildings[1]; k.hurt.hp = 10; k.site = building(k.sim, 'shrine', k.m.x + 20, k.m.z + 70, { status: 'site', progress: 0.1, hp: 30 }); k.burning = k.buildings[2]; k.burning.status = 'burning'; k.burning.fire = 0.8; return [k.m]; },
    verify: (k) => {
      assert.notEqual(k.ruin.status, 'ruin'); assert.equal(k.hurt.hp, k.hurt.maxHp); assert.equal(k.site.status, 'active'); assert.equal(k.burning.status, 'active');
      const g = k.st.creatures.filter((c) => c.type === 'colossus');
      assert.equal(g.length, 1); assert.equal(g[0].stance, 'guard');
      k.sim.castPower('sig_hephaestus', k.m);
      assert.equal(k.st.creatures.filter((c) => c.type === 'colossus').length, 1, 'one sentinel per place');
    },
  },
  sig_hermes: {
    god: 'hermes',
    prepare: (k) => { k.res0 = { ...k.st.civ.res }; return [{}]; },
    verify: (k) => { const s = k.st.civ.mods.sandals; assert.ok(s.speed > 1.5 && s.until > k.st.time.t + 200); assert.ok(k.st.civ.res.food >= k.res0.food + 60 && k.st.civ.res.wood >= k.res0.wood + 40); },
  },
  sig_hades: {
    god: 'hades',
    prepare: (k) => { for (let i = 0; i < 12; i++) { k.people[i].alive = false; k.people[i].health = 0; k.people[i].deadT = k.st.time.t; } return [k.m, { shape: 'host' }]; },
    verify: (k) => { assert.equal(haz(k.sim, 'gate')[0].data.shape, 'host'); run(k.sim, 42); const s = k.st.creatures.filter((c) => c.type === 'shade'); assert.ok(s.length >= 6 && s.length <= 10, `${s.length} shades walked out`); assert.ok(s.every((c) => c.stance === 'guard')); assert.equal(haz(k.sim, 'gate').length, 0); },
  },
};
// every summon_* power: the named creature appears, the god's own
for (const p of POWERS) {
  if (!p.id.startsWith('summon_')) continue;
  const def = CREATURE_BY_ID[p.creature];
  CASES[p.id] = {
    prepare: (k) => [def.loco === 'swim' ? k.sea : { x: k.m.x + 220, z: k.m.z }],
    verify: (k) => {
      const cs = k.st.creatures.filter((c) => c.type === p.creature);
      assert.equal(cs.length, def.pack || 1, p.creature);
      for (const c of cs) { assert.equal(c.owner, 'god'); assert.equal(c.alive, true); assert.ok(c.hp > 0 && c.hp === c.maxHp); assert.equal(c.data.summonedBy, p.id); }
      if (def.loco === 'swim') assert.ok(heightAt(k.st.world, cs[0].x, cs[0].z) < k.st.world.seaLevel);
      assert.ok(k.events['creature:spawned'] >= 1);
    },
  };
}

test('every power in the data table has a handler and a test row', () => {
  for (const p of POWERS) { assert.equal(typeof POWER_HANDLERS[p.id], 'function', `handler ${p.id}`); assert.ok(CASES[p.id], `test row ${p.id}`); }
  assert.deepEqual(Object.keys(CASES).filter((id) => !POWER_BY_ID[id]), []);
});

for (const p of POWERS) {
  test(`power ${p.id}: castable once known, never throws, does what it says`, (t) => {
    const row = CASES[p.id];
    const sim = soloSim({ godId: row.god || 'zeus' });
    const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
    const { m, people, buildings } = town(sim);
    sim.debug.unlockAll();
    const k = { sim, st: sim.state, m, people, buildings, sea: seaSpot(sim), events: {}, added: [], deaths: {} };
    sim.events.on('person:died', (e) => { k.deaths[e.cause] = (k.deaths[e.cause] || 0) + 1; });
    const emit = sim.events.emit.bind(sim.events);
    sim.events.emit = (type, payload) => { k.events[type] = (k.events[type] || 0) + 1; return emit(type, payload); };
    sim.events.on('hazard:added', (e) => k.added.push(e.h.kind));
    let cast = null; sim.events.on('power:cast', (e) => { if (e.powerId === p.id && !cast) cast = e; });
    const [target, opts, seconds] = row.prepare(k);
    const uses0 = sim.state.god.powers[p.id].uses;
    for (const key in k.events) delete k.events[key];
    const res = p.mode === 'channel' ? hold(sim, p.id, target, seconds || 1, opts) : sim.castPower(p.id, target, opts);
    assert.deepEqual(res, { ok: true }, `${p.id}: ${res && res.reason}`);
    assert.equal(sim.state.god.powers[p.id].uses, uses0 + 1);
    assert.ok(cast, 'power:cast was emitted');
    assert.ok(Number.isFinite(cast.x) && Number.isFinite(cast.y) && Number.isFinite(cast.z) && Number.isFinite(cast.radius) && cast.rank === 1);
    assert.equal(sim.state.god.lastCast.powerId, p.id);
    row.verify(k);
    run(sim, 5);
    assert.deepEqual(errors, []);
    assertFinite(sim, assert);
  });
}

test('there are no cooldowns, charges or costs: the same power fires as fast as it is asked', () => {
  const sim = soloSim(), m = meadow(sim);
  let bolts = 0; sim.events.on('lightning', () => bolts++);
  for (let i = 0; i < 200; i++) assert.equal(sim.castPower('lightning', { x: m.x + i, z: m.z }).ok, true);
  assert.equal(bolts, 200); assert.equal(sim.state.god.powers.lightning.uses, 200); assert.equal(sim.state.god.powers.lightning.rank, 5);
  sim.debug.unlockAll();
  for (let i = 0; i < 5; i++) assert.equal(sim.castPower('meteor', { x: m.x, z: m.z }).ok, true);
  assert.equal(sim.state.hazards.filter((h) => h.kind === 'meteor').length, 5);
});

test('casting needs a place or a target when the power does, and survives nonsense input', (t) => {
  const sim = soloSim(), m = meadow(sim);
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  sim.debug.unlockAll();
  assert.equal(sim.castPower('lightning').ok, false);
  assert.equal(sim.castPower('lightning', { x: NaN, z: 3 }).ok, false);
  assert.equal(sim.castPower('hero', {}).ok, false);
  assert.equal(sim.castPower('hero', { x: m.x, z: m.z }).reason, 'Choose a mortal');
  assert.equal(sim.castPower('rain').ok, true);
  assert.equal(sim.castPower('lightning', { x: 1e9, z: -1e9 }).ok, true, 'clamped to the world');
  assert.equal(sim.castPower('raise', { x: m.x, z: m.z }, { dt: NaN, scale: 'big', phase: 'wobble' }).ok, true);
  assert.equal(sim.castPower('raise', { x: m.x, z: m.z }, { phase: 'end' }).ok, true);
  assert.equal(sim.castPower('lower', { x: m.x, z: m.z }, { phase: 'end' }).ok, true, 'an end with no stroke is a no-op');
  assert.equal(sim.castPower('metamorph', { x: m.x, z: m.z, entity: { kind: 'person', id: 987654 } }, { shape: 42 }).ok, true);
  assert.equal(sim.castPower(undefined).ok, false);
  assert.deepEqual(errors, []);
  assertFinite(sim, assert);
});

test('with the whole simulation present every power still casts without throwing', (t) => {
  const sim = fullSim();
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  sim.debug.unlockAll();
  const m = meadow(sim, 0), sea = seaSpot(sim);
  let ok = 0;
  for (const p of POWERS) {
    if (p.id === 'deluge' || p.id === 'world_end') continue;
    const def = p.creature ? CREATURE_BY_ID[p.creature] : null;
    const at = p.id === 'whirlpool' || p.id === 'sea_bounty' || (def && def.loco === 'swim') ? sea : { x: m.x + (ok % 7) * 20, z: m.z + (ok % 5) * 20 };
    const res = p.mode === 'channel' ? hold(sim, p.id, at, 1) : sim.castPower(p.id, at, {});
    assert.equal(typeof res.ok, 'boolean', p.id);
    if (res.ok) ok++; else assert.equal(typeof res.reason, 'string', p.id);
    run(sim, 2);
  }
  assert.ok(ok >= POWERS.length - 12, `${ok} of ${POWERS.length} cast`);
  run(sim, 120);
  sim.castPower('world_end', {});
  run(sim, 130);
  assert.ok(sim.state.story.flags.worldEnded);
  assert.deepEqual(errors, []);
  assertFinite(sim, assert);
});

test('with the whole simulation present: kills are credited once, the dead rise, the Aegis holds, the sea returns', (t) => {
  const sim = fullSim(), st = sim.state, c = st.civ.center;
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a.join(' ')));
  sim.debug.setLevel(30);
  const own = () => st.people.filter((p) => p.alive && p.civId === 0);
  // a kill is the god's, and is counted exactly once whoever carries it out
  const victim = person(sim, c.x + 150, c.z + 10), deaths = [];
  sim.events.on('person:died', (e) => deaths.push(e));
  const slain0 = st.god.deeds.slain || 0, credit = [];
  sim.events.on('god:xp', (e) => { if (e.reason === 'mortals slain') credit.push(e); });
  assert.equal(sim.castPower('lightning', { x: victim.x, z: victim.z }).ok, true);
  assert.equal(victim.alive, false);
  assert.equal(deaths.length, 1); assert.equal(deaths[0].byGod, true);
  assert.equal(st.god.deeds.slain, slain0 + 1);
  assert.equal(credit.length, 1, 'credited once');
  // one mortal, with Zeus's sky affinity, weighed by the size of the people it belonged to (env.js peopleWeight)
  const n = own().length, weight = (k) => Math.min(1, Math.max(0.3, (k + 1) / KILL_FULL_POP));
  assert.ok(credit[0].track === 'wrath' && [n, n + 1].some((k) => Math.abs(credit[0].amount - 4 * 1.5 * weight(k)) < 1e-9), `one mortal, with Zeus’s sky affinity: ${credit[0].amount}`);
  // … and can be called back
  assert.equal(sim.castPower('resurrect', { x: victim.x, z: victim.z }).ok, true);
  assert.equal(victim.alive, true);
  // the Aegis holds against the god's own fire with the real civilization under it
  const people = own(), standing = st.buildings.filter((b) => b.civId === 0 && b.status === 'active');
  for (const p of people) { p.x = c.x + (p.id % 7) * 4 - 12; p.z = c.z + (p.id % 5) * 4 - 8; p.tx = p.x; p.tz = p.z; }
  sim.api.spawnHazard('aegis', c.x, c.z, { r: 400, dur: Infinity });
  for (const id of ['firestorm', 'judgement', 'quake', 'plague']) assert.equal(sim.castPower(id, c).ok, true);
  run(sim, 20);
  assert.ok(people.every((p) => p.alive), 'no citizen died under the dome');
  assert.ok(standing.every((b) => b.status !== 'ruin' && b.status !== 'burning'), 'no building fell or burned under the dome');
  for (const h of st.hazards.filter((v) => v.kind === 'aegis')) sim.api.removeHazard(h.id);
  // the sea rises and comes back to exactly where it was
  const sea0 = st.world.seaLevel;
  sim.castPower('flood', {});
  run(sim, 70);
  assert.ok(st.world.seaLevel > sea0 + 8);
  run(sim, 140);
  assert.equal(st.world.seaLevel, sea0);
  assert.equal(st.hazards.filter((h) => h.kind === 'flood').length, 0);
  assert.deepEqual(errors, []);
  assertFinite(sim, assert);
});
