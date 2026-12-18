// ui-core: entity picking (ray vs. upright capsules) and world-seed parsing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickEntity, nearestEntity, isHostile, resolveEntity } from '../../src/game/picking.js';
import { parseSeed } from '../../src/ui/menus/seed.js';
import { generateWorld, heightAt } from '../../src/sim/world.js';

const world = generateWorld(7);
function land() { for (let x = -400; x <= 400; x += 40) for (let z = -400; z <= 400; z += 40) if (heightAt(world, x, z) > 3) return { x, z }; throw new Error('no land'); }
const L = land();
const gy = (x, z) => heightAt(world, x, z);
const state = () => ({
  world,
  people: [{ id: 1, x: L.x, z: L.z, alive: true, civId: 0 }, { id: 2, x: L.x + 30, z: L.z, alive: true, civId: 2 }],
  creatures: [{ id: 3, type: 'cyclops', x: L.x + 0.5, z: L.z + 14, y: gy(L.x + 0.5, L.z + 14), scale: 1, alive: true, owner: 'god', stance: 'guard' }],
  fauna: [{ id: 4, type: 'wolf', x: L.x - 20, z: L.z, y: gy(L.x - 20, L.z), alive: true }],
  buildings: [{ id: 5, type: 'roundhouse', x: L.x, z: L.z - 30, y: gy(L.x, L.z - 30), data: {} }],
  rivals: [],
});
/** A ray from high in the south-east looking at a point. */
function rayAt(x, y, z) {
  const o = { x: x + 60, y: y + 80, z: z + 60 };
  const d = { x: x - o.x, y: y - o.y, z: z - o.z }, l = Math.hypot(d.x, d.y, d.z);
  return { origin: o, dir: { x: d.x / l, y: d.y / l, z: d.z / l } };
}

test('a ray through a person picks that person', () => {
  const st = state();
  const p = st.people[0];
  assert.deepEqual(pickEntity(st, rayAt(p.x, gy(p.x, p.z) + 1, p.z), null), { kind: 'person', id: 1 });
});

test('tall creatures can be picked high on their body, and win over what stands behind', () => {
  const st = state();
  const c = st.creatures[0];
  assert.deepEqual(pickEntity(st, rayAt(c.x, c.y + 9, c.z), null), { kind: 'creature', id: 3 });
});

test('a ray into empty ground picks nothing; kinds and filters restrict the search', () => {
  const st = state();
  assert.equal(pickEntity(st, rayAt(L.x + 200, gy(L.x + 200, L.z + 200), L.z + 200), null), null);
  const p = st.people[0];
  const ray = rayAt(p.x, gy(p.x, p.z) + 1, p.z);
  assert.equal(pickEntity(st, ray, null, { kinds: ['fauna'] }), null);
  assert.equal(pickEntity(st, ray, null, { filter: (kind, e) => e.id !== 1 && kind === 'person' }), null);
});

test('buildings are picked by their footprint; without a ray the ground hit is used', () => {
  const st = state();
  const b = st.buildings[0];
  assert.deepEqual(pickEntity(st, rayAt(b.x + 1, b.y + 1, b.z), null), { kind: 'building', id: 5 });
  assert.deepEqual(pickEntity(st, null, { x: b.x + 1, y: b.y, z: b.z + 1 }), { kind: 'building', id: 5 });
});

test('nearestEntity honours radius and kind order', () => {
  const st = state();
  assert.deepEqual(nearestEntity(st, L.x - 18, L.z, 5, ['fauna']), { kind: 'fauna', id: 4 });
  assert.equal(nearestEntity(st, L.x - 18, L.z, 1, ['fauna']), null);
  assert.deepEqual(nearestEntity(st, L.x + 1, L.z + 2, 20), { kind: 'creature', id: 3 }, 'creatures first');
});

test('hostility falls back to sensible rules without the sim api, and resolveEntity scans state', () => {
  const st = state();
  const game = { state: st, sim: { api: {} } };
  assert.equal(isHostile(game, 'person', st.people[1]), true);
  assert.equal(isHostile(game, 'person', st.people[0]), false);
  assert.equal(isHostile(game, 'fauna', st.fauna[0]), true);
  assert.equal(isHostile(game, 'creature', st.creatures[0]), false);
  assert.equal(resolveEntity(game, { kind: 'fauna', id: 4 }), st.fauna[0]);
  assert.equal(resolveEntity(game, { kind: 'fauna', id: 99 }), null);
  assert.equal(resolveEntity(game, null), null);
});

test('parseSeed: empty, numeric and text seeds', () => {
  assert.equal(parseSeed(''), 0);
  assert.equal(parseSeed('   '), 0);
  assert.equal(parseSeed('42'), 42);
  assert.equal(parseSeed('0'), 1);
  assert.equal(parseSeed('Olympus'), parseSeed('  olympus '));
  assert.notEqual(parseSeed('olympus'), parseSeed('olympos'));
  const s = parseSeed('a very long seed phrase indeed');
  assert.ok(Number.isInteger(s) && s > 0 && s <= 0xffffffff);
});

// ── pickAt: whatever is under the cursor, scenery included ─────────────────────────────────────────
import { pickAt, pickTree, pickNode } from '../../src/game/picking.js';

test('pickAt names trees, resource nodes, bare ground and the sea, and prefers entities over scenery', () => {
  const st = state();
  const tx = L.x + 60, tz = L.z + 60;
  st.world = { ...world, trees: [{ id: 77, x: tx, z: tz, kind: 'oak', scale: 1, state: 0 }, { id: 78, x: tx + 200, z: tz, kind: 'pine', scale: 1, state: 0 }], nodes: [{ id: 90, x: L.x - 80, z: L.z - 80, kind: 'stone', amount: 500, r: 8 }] };
  const ground = (x, z) => ({ x, y: gy(x, z), z, water: false, dist: Math.hypot(60, 80, 60) });
  // a ray through the crown, well above the ground
  const crown = rayAt(tx, gy(tx, tz) + 7, tz);
  assert.equal(pickTree(st, crown, null).id, 77);
  assert.deepEqual(pickAt(st, crown, null).kind, 'tree');
  assert.equal(pickAt(st, crown, null).id, 77);
  // a ray at the node's footprint
  const nx = L.x - 80, nz = L.z - 80;
  assert.equal(pickNode(st, ground(nx + 3, nz)).id, 90);
  assert.equal(pickAt(st, rayAt(nx + 3, gy(nx, nz), nz), ground(nx + 3, nz)).kind, 'node');
  // bare ground and open water
  const ex = L.x + 130, ez = L.z - 130;
  assert.deepEqual(pickAt(st, rayAt(ex, gy(ex, ez), ez), ground(ex, ez)), { kind: 'ground', id: null, x: ex, y: gy(ex, ez), z: ez });
  assert.equal(pickAt(st, rayAt(ex, 0, ez), { x: ex, y: 0, z: ez, water: true, dist: 100 }).kind, 'sea');
  // nothing at all (a ray into the sky)
  assert.equal(pickAt(st, { origin: { x: 0, y: 500, z: 0 }, dir: { x: 0, y: 1, z: 0 } }, null), null);
  // a mortal standing under the tree still wins
  st.people.push({ id: 9, x: tx + 1, z: tz, alive: true, civId: 0 });
  const p = pickAt(st, rayAt(tx + 1, gy(tx + 1, tz) + 1, tz), ground(tx + 1, tz));
  assert.equal(p.kind, 'person'); assert.equal(p.id, 9);
});

test('pickTree ignores trees hidden behind the ground hit and works without a ray', () => {
  const st = state();
  const tx = L.x + 60, tz = L.z + 60;
  st.world = { ...world, trees: [{ id: 77, x: tx, z: tz, kind: 'cypress', scale: 1.2, state: 0 }], nodes: [] };
  const r = rayAt(tx, gy(tx, tz) + 3, tz);
  assert.equal(pickTree(st, r, { x: 0, y: 0, z: 0, dist: 20 }), null, 'the ground was hit long before the tree');
  assert.equal(pickTree(st, null, { x: tx + 0.5, y: 0, z: tz }).id, 77);
  assert.equal(pickTree(st, null, { x: tx + 40, y: 0, z: tz }), null);
});

test('in a crowd, the mortal the ray passes through wins over a neighbour who is merely nearer the camera', () => {
  const st = state();
  const p = st.people[0];
  // a neighbour 2.5 m toward the camera (inside the far-view slack, outside their own body)
  st.people.push({ id: 50, x: p.x + 1.8, z: p.z + 1.8, alive: true, civId: 0 });
  const far = (x, y, z) => { const o = { x: x + 150, y: y + 190, z: z + 150 }; const d = { x: x - o.x, y: y - o.y, z: z - o.z }, l = Math.hypot(d.x, d.y, d.z); return { origin: o, dir: { x: d.x / l, y: d.y / l, z: d.z / l } }; };
  assert.deepEqual(pickEntity(st, far(p.x, gy(p.x, p.z) + 0.9, p.z), null), { kind: 'person', id: 1 });
  assert.deepEqual(pickEntity(st, far(p.x + 1.8, gy(p.x + 1.8, p.z + 1.8) + 0.9, p.z + 1.8), null), { kind: 'person', id: 50 });
});
