// ui-core: save store. In node there is neither IndexedDB nor localStorage, so this exercises the fallback chain
// down to the in-memory backend, plus validation of slots and records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, SAVE_SLOTS, slotLabel } from '../../src/core/save.js';
import { EventBus } from '../../src/core/events.js';

const makeGame = () => { const toasts = []; return { events: new EventBus(), ui: { toast: (t, k) => toasts.push([t, k]) }, toasts }; };
const rec = (over = {}) => ({ meta: { savedAt: 1000, godId: 'hera', level: 4, civName: 'Astraia', peopleId: 'aithrioi', age: 2, year: 9, pop: 133, alive: true, ending: null, ...over }, snap: { v: 1, world: { seed: 5 }, rest: { seed: 5 } } });

test('slots are auto, quick and 1-6', () => {
  assert.deepEqual(SAVE_SLOTS, ['auto', 'quick', 1, 2, 3, 4, 5, 6]);
  assert.equal(slotLabel('auto'), 'Autosave');
  assert.equal(slotLabel(3), 'Slot 3');
});

test('write / read / list / remove fall back to memory and round-trip', async () => {
  const game = makeGame();
  const store = createSaveStore(game);
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.read(1), null);
  const meta = await store.write(2, rec());
  assert.equal(meta.slot, 2);
  assert.equal(store.backend(), 'memory');
  assert.ok(game.toasts.some(([t, k]) => k === 'warn'), 'the player is told the save is temporary');
  await store.write('auto', rec({ savedAt: 3000, godId: 'zeus' }));
  const list = await store.list();
  assert.deepEqual(list.map((m) => m.slot), ['auto', 2], 'newest first');
  const got = await store.read('2');
  assert.equal(got.meta.civName, 'Astraia');
  assert.equal(got.meta.slot, 2);
  assert.deepEqual(got.snap.world, { seed: 5 });
  got.snap.world.seed = 99;
  assert.equal((await store.read(2)).snap.world.seed, 5, 'reads hand out copies');
  let removed = null;
  game.events.on('save:removed', (p) => { removed = p.slot; });
  await store.remove(2);
  assert.equal(removed, 2);
  assert.equal(await store.read(2), null);
});

test('bad slots and bad records are refused with a friendly message', async () => {
  const game = makeGame();
  const store = createSaveStore(game);
  await assert.rejects(() => store.write(7, rec()), (e) => e.friendly === true);
  await assert.rejects(() => store.write(1, { meta: {}, snap: { nope: true } }), (e) => e.friendly === true);
  assert.equal(await store.read('banana'), null);
  assert.ok(game.toasts.length >= 2);
});

test('metas are sanitised', async () => {
  const store = createSaveStore(makeGame());
  const meta = await store.write(1, { meta: { level: 'x', pop: -5, year: null, godId: 42, alive: 'yes' }, snap: rec().snap });
  assert.equal(meta.level, 1); assert.equal(meta.pop, 0); assert.equal(meta.year, 1); assert.equal(meta.godId, 'zeus'); assert.equal(meta.alive, true);
  assert.ok(meta.savedAt > 0);
});

test('importFile validates and lands in the first free slot', async () => {
  const game = makeGame();
  const store = createSaveStore(game);
  await store.write(1, rec());
  // (an import must hold a snapshot that would load: core tables present — see save-import.test.js)
  const loadable = { v: 1, world: { seed: 5 }, rest: { god: {}, civ: {}, time: {}, people: [], buildings: [] } };
  const irec = (over = {}) => ({ meta: { savedAt: 1000, godId: 'hera', level: 4, civName: 'Astraia', ...over }, snap: loadable });
  const file = (obj) => { const text = typeof obj === 'string' ? obj : JSON.stringify(obj); return { size: text.length, text: async () => text }; };
  const meta = await store.importFile(file({ format: 'eyes-of-olympus-save', version: 1, ...irec({ godId: 'ares' }) }));
  assert.equal(meta.slot, 2);
  assert.equal((await store.read(2)).meta.godId, 'ares');
  const into = await store.importFile(file(irec({ godId: 'hades' })), 5);
  assert.equal(into.slot, 5);
  await assert.rejects(() => store.importFile(file('not json at all')), (e) => e.friendly === true);
  await assert.rejects(() => store.importFile(file({ format: 'something-else', meta: {}, snap: irec().snap })), (e) => e.friendly === true);
  await assert.rejects(() => store.importFile(file({ meta: {} })), (e) => e.friendly === true);
  for (const s of [3, 4, 6]) await store.write(s, irec());
  await assert.rejects(() => store.importFile(file(irec())), /full/);
});

// A localStorage stand-in for node: setItem can be told to fail as a full disk does.
function fakeStorage() {
  const m = new Map();
  return { full: false, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { if (this.full) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); }, removeItem: (k) => m.delete(k), raw: m };
}

test('storage full: the save still lands (in memory, with a warning) and the older copy on disk is kept for a reload', async () => {
  const ls = fakeStorage();
  globalThis.localStorage = ls;
  try {
    const game = makeGame();
    const store = createSaveStore(game);
    await store.write(1, rec({ savedAt: 1000, year: 9 }));
    assert.equal(store.backend(), 'localstorage');
    ls.full = true;
    const meta = await store.write(1, rec({ savedAt: 2000, year: 12 }));
    assert.equal(meta.year, 12);
    assert.equal(store.backend(), 'memory');
    assert.ok(game.toasts.some(([t, k]) => k === 'warn' && /Export/.test(t)), 'the player is told to export');
    assert.equal((await store.read(1)).meta.year, 12, 'this page reads the newest copy');
    assert.equal(JSON.parse(ls.getItem('eoo-vinny.save.1.meta')).year, 9, 'the disk copy survives for the next page load');
    // a fresh page (new store, same disk) finds the older save rather than nothing
    ls.full = false;
    assert.equal((await createSaveStore(makeGame()).read(1)).meta.year, 9);
  } finally { delete globalThis.localStorage; }
});

test('status tells an empty slot from a damaged one', async () => {
  const ls = fakeStorage();
  globalThis.localStorage = ls;
  try {
    const store = createSaveStore(makeGame());
    assert.equal(await store.status(3), 'empty');
    await store.write(3, rec());
    assert.equal(await store.status(3), 'ok');
    ls.setItem('eoo-vinny.save.3.snap', '{not json');
    assert.equal(await store.read(3), null);
    assert.equal(await store.status(3), 'damaged');
  } finally { delete globalThis.localStorage; }
});

test('metas keep the run\'s home slot and the camera pose, and drop nonsense', async () => {
  const store = createSaveStore(makeGame());
  const cam = { x: 10, z: -4, yaw: 0.5, pitch: 0.7, dist: 220 };
  const m = await store.write('auto', rec({ home: 4, camera: cam, day: 77 }));
  assert.equal(m.home, 4); assert.deepEqual(m.camera, cam); assert.equal(m.day, 77);
  const bad = await store.write('quick', rec({ home: 9, camera: { x: 'a', z: 0, yaw: 0, pitch: 0, dist: 5 } }));
  assert.equal(bad.home, null); assert.equal(bad.camera, null);
});
