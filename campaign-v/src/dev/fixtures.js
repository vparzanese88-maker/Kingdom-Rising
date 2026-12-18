// DEV FIXTURES — schema-true test entities pushed straight into game.state, so render/UI/audio work can be
// seen before (and independently of) the simulation systems. Exposed as window.__fixtures. Not used by the game itself.
// Everything here is plain data matching the typedefs in src/sim/state.js. Positions are relative to (x,z) you pass.
import { BUILDINGS, BUILDING_BY_ID } from '../sim/data/buildings.js';
import { CREATURES, FAUNA } from '../sim/data/creatures.js';
import { FORM_BY_ID } from '../sim/data/forms.js';
import { heightAt, sculpt } from '../sim/world.js';
import { newId } from '../sim/state.js';

export function installFixtures(game) {
  const S = () => game.state;
  const gy = (x, z) => heightAt(S().world, x, z);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const ROLES = ['idle', 'forager', 'farmer', 'builder', 'woodcutter', 'miner', 'priest', 'scholar', 'soldier', 'trader', 'child', 'crafter', 'fisher', 'mage', 'leader'];
  const ANIMS = ['idle', 'walk', 'run', 'work', 'carry', 'pray', 'fight', 'sit', 'sleep', 'cheer', 'cower', 'mourn', 'dead'];

  function person(x, z, o = {}) {
    const st = S();
    const p = { id: newId(st), civId: 0, x, z, heading: rnd() * 6.28, speed: 0, sex: rnd() < 0.5 ? 'm' : 'f', age: 8 + rnd() * 55, role: 'idle', task: 'standing about', anim: 'idle',
      health: 100, hunger: 20, faith: 40, fear: 5, homeId: null, workId: null, tx: x, tz: z, carry: null, sick: 0, burning: 0, hero: false, name: 'Fixture ' + st.nextId,
      look: { skin: Math.floor(rnd() * 6), hair: Math.floor(rnd() * 6), cloth: Math.floor(rnd() * 5), height: 0.92 + rnd() * 0.16, build: 0.92 + rnd() * 0.16 },
      urge: null, shape: null, alive: true, deadT: 0, ...o };
    if (p.age < 14) p.role = 'child';
    st.people.push(p); game.events.emit('person:spawned', { p }); return p;
  }
  function building(type, x, z, o = {}) {
    const st = S(), def = BUILDING_BY_ID[type];
    const b = { id: newId(st), type, civId: 0, x, z, y: gy(x, z), rot: 0, progress: 1, hp: def.hp, maxHp: def.hp, status: 'active', fire: 0, seed: Math.floor(rnd() * 1e9), blessedUntil: 0, data: {}, ...o };
    if (def.shape === 'ring' && !b.data.radius) b.data.radius = 120;
    if (def.shape === 'linear' && b.data.x2 === undefined) { b.data.x2 = x + 260; b.data.z2 = z - 40; }
    if (type === 'farm' && b.data.growth === undefined) b.data.growth = rnd();
    if (type === 'floating_sanctum') b.floating = true;
    st.buildings.push(b); game.events.emit('building:added', { b }); return b;
  }
  function creature(type, x, z, o = {}) {
    const st = S(), def = CREATURES.find((c) => c.id === type);
    const fly = def.loco === 'fly', swim = def.loco === 'swim';
    const c = { id: newId(st), type, x, z, y: swim ? st.world.seaLevel : gy(x, z) + (fly ? def.height * 2 + 12 : 0), heading: 0, speed: 0, stance: def.temper, owner: 'god', hp: def.hp, maxHp: def.hp, scale: 1,
      anim: fly ? 'fly' : swim ? 'swim' : 'idle', target: null, order: null, homeX: x, homeZ: z, possessed: false, alive: true, deadT: 0, bornT: st.time.t, data: {}, ...o };
    st.creatures.push(c); game.events.emit('creature:spawned', { c }); return c;
  }
  function fauna(type, x, z, o = {}) {
    const st = S();
    const f = { id: newId(st), type, x, z, y: gy(x, z), heading: rnd() * 6.28, speed: 0, anim: 'idle', hp: 30, herd: 0, alive: true, deadT: 0, penId: null, ...o };
    st.fauna.push(f); return f;
  }
  function hazard(kind, x, z, o = {}) {
    const st = S();
    const h = { id: newId(st), kind, x, z, y: Math.max(gy(x, z), st.world.seaLevel), r: 60, t0: st.time.t, dur: 60, power: 1, source: 'god', data: {}, ...o };
    st.hazards.push(h); game.events.emit('hazard:added', { h }); return h;
  }
  function flatten(x, z, r) { const rect = sculpt(S().world, x, z, r, 'flatten', 1); if (rect) game.events.emit('world:heightChanged', rect); }

  const api = {
    person, building, creature, fauna, hazard, flatten, ROLES, ANIMS,
    /** n people in a disc, cycling through roles and animations (walkers get speed). */
    crowd(n = 60, x = 0, z = 200, r = 40) {
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r, anim = ANIMS[i % ANIMS.length];
        out.push(person(x + Math.cos(a) * d, z + Math.sin(a) * d, { role: ROLES[i % ROLES.length], anim, speed: anim === 'walk' || anim === 'carry' ? 1.4 : anim === 'run' ? 4 : 0, alive: anim !== 'dead',
          carry: anim === 'carry' ? { kind: ['wood', 'stone', 'food'][i % 3], amount: 5 } : null, burning: i % 29 === 0 ? 5 : 0, sick: i % 17 === 0 ? 1 : 0, hero: i % 31 === 0 }));
      }
      return out.length;
    },
    /** One of every building type in a grid on flattened ground. Rows by age. Returns [{type,x,z}]. status variants: add {variants:true}. */
    showcaseBuildings(x = 0, z = 200, opts = {}) {
      flatten(x, z, 520);
      const out = []; let cx = x - 420, cz = z - 300, rowH = 0, age = 0;
      for (const def of BUILDINGS) {
        if (def.shape === 'ring') continue;
        if (def.age !== age) { age = def.age; cx = x - 420; cz += rowH + 26; rowH = 0; }
        const w = Math.max(def.w, 6), d = Math.max(def.d, 6);
        if (cx + w > x + 440) { cx = x - 420; cz += rowH + 26; rowH = 0; }
        const b = building(def.id, cx + w / 2, cz + d / 2, def.shape === 'linear' ? { data: { x2: cx + w / 2 + 160, z2: cz + d / 2 } } : {});
        out.push({ type: def.id, x: b.x, z: b.z });
        cx += (def.shape === 'linear' ? 190 : w) + 22; rowH = Math.max(rowH, d);
      }
      if (opts.variants) {
        building('roundhouse', x - 400, z + 330, { status: 'site', progress: 0.1 }); building('stonehouse', x - 380, z + 330, { status: 'site', progress: 0.55 });
        building('temple', x - 350, z + 330, { status: 'site', progress: 0.8 }); building('domus', x - 320, z + 330, { status: 'burning', fire: 0.8, hp: 150 });
        building('stonehouse', x - 295, z + 330, { status: 'ruin', hp: 0 }); building('insula', x - 270, z + 330, { status: 'ruin', hp: 0 });
      }
      return out;
    },
    /** Three ring walls (palisade, stone wall, great wall) at different radii around (x,z). */
    showcaseWalls(x = 0, z = 200) {
      return [building('palisade', x, z, { data: { radius: 90 } }), building('stone_wall', x, z, { data: { radius: 150 } }), building('great_wall', x, z, { data: { radius: 220 } })].map((b) => b.id);
    },
    /** One of every creature in a row, spaced by size. Returns [{type,id,x,z}]. */
    showcaseCreatures(x = 0, z = 200) {
      const out = []; let cx = x - 500;
      for (const def of CREATURES) {
        const gap = Math.max(10, def.height * 1.6);
        cx += gap; const zz = def.loco === 'swim' ? z : z;
        const c = creature(def.id, cx, zz); out.push({ type: def.id, id: c.id, x: cx, z: zz }); cx += gap;
      }
      return out;
    },
    showcaseFauna(x = 0, z = 200) {
      const out = []; let cx = x - 40;
      for (const def of FAUNA) for (let i = 0; i < 3; i++) { const f = fauna(def.id, cx, z + i * 5, { anim: ['idle', 'walk', 'graze'][i], speed: i === 1 ? 2 : 0 }); out.push({ type: def.id, id: f.id }); cx += 5; }
      return out;
    },
    /** A few trees of each kind and state near (x,z) (bumps treeVersion). */
    showcaseTrees(x = 0, z = 200) {
      const st = S(), kinds = ['oak', 'pine', 'olive', 'cypress', 'palm', 'crystal'];
      kinds.forEach((kind, k) => { for (let s = 0; s < 4; s++) for (let i = 0; i < 3; i++) st.world.trees.push({ id: newId(st), x: x - 60 + k * 22 + i * 5, z: z - 30 + s * 16, kind, scale: 0.5 + i * 0.4, state: s }); });
      st.world.treeVersion++; game.events.emit('world:treesChanged', {});
    },
    /** Put the god into an animal form at (x,z) without the sim controller (static pose). */
    form(type = 'eagle', x = 0, z = 200) {
      const def = FORM_BY_ID[type]; const fly = def.loco === 'fly';
      S().god.form = { kind: 'animal', type, creatureId: null, x, y: gy(x, z) + (fly ? 30 : 0), z, heading: 0, pitch: 0, vx: 0, vy: 0, vz: 0, anim: fly ? 'fly' : 'idle', grounded: !fly, actT: 0 };
      game.events.emit('form:changed', { form: S().god.form });
    },
    /** A small believable hamlet: hearth, houses, people — for quick ground-level looks. */
    hamlet(x = 0, z = 200) {
      flatten(x, z, 90);
      building('campfire', x, z); building('standing_stone', x + 14, z - 10);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; building(i % 2 ? 'shelter' : 'roundhouse', x + Math.cos(a) * 30, z + Math.sin(a) * 30, { rot: a }); }
      building('farm', x + 60, z + 10); building('stone_circle', x - 70, z - 20);
      return api.crowd(40, x, z, 35);
    },
  };
  window.__fixtures = api;
  return api;
}
