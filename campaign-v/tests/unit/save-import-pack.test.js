// Save store: imports that could never load are refused before they take a slot, and the localStorage copy of a
// snapshot is packed so a full set of late-game saves fits the few megabytes a page is given there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveStore, packText, unpackText } from '../../src/core/save.js';
import { EventBus } from '../../src/core/events.js';
import { Simulation } from '../../src/sim/sim.js';
import { STATE_VERSION } from '../../src/sim/state.js';

const makeGame = () => { const toasts = [], errors = []; const events = new EventBus(); events.on('save:error', (e) => errors.push(e)); return { events, ui: { toast: (t, k) => toasts.push([t, k]) }, toasts, errors }; };
const file = (obj) => { const text = typeof obj === 'string' ? obj : JSON.stringify(obj); return { size: text.length, text: async () => text }; };
const quiet = async (fn) => { const w = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = w; } };

function fakeStorage(limitChars = Infinity) {
  const m = new Map();
  const used = () => { let n = 0; for (const [k, v] of m) n += k.length + v.length; return n; };
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { v = String(v); const before = m.get(k); m.set(k, v); if (used() > limitChars) { if (before === undefined) m.delete(k); else m.set(k, before); const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } },
    removeItem: (k) => m.delete(k), raw: m, used,
  };
}

let realSnap = null;
function snapshot() {
  if (realSnap) return realSnap;
  const sim = new Simulation(); sim.newGame({ seed: 11, godId: 'athena', peopleId: 'pedioi' });
  sim.debug.setAge(2);
  for (let i = 0; i < 40; i++) sim.step(0.25);
  realSnap = JSON.parse(JSON.stringify(sim.serialize()));
  return realSnap;
}

test('an import from a newer version is refused with its own sentence, and no slot is used', async () => {
  const game = makeGame(), store = createSaveStore(game);
  const snap = { ...snapshot(), v: STATE_VERSION + 9000 };
  await assert.rejects(() => store.importFile(file({ format: 'eyes-of-olympus-save', version: 1, meta: {}, snap })), (e) => e.friendly && /newer version/.test(e.message) && /Nothing was imported/.test(e.message));
  assert.deepEqual(await store.list(), [], 'no slot was taken');
  assert.equal(game.errors.at(-1).reason, 'newer');
  assert.ok(game.toasts.some(([t, k]) => /newer version/.test(t) && k === 'bad'), 'the player is told why');
});

test('a damaged import (core tables missing) is refused, and no slot is used', async () => {
  const game = makeGame(), store = createSaveStore(game);
  await assert.rejects(() => store.importFile(file({ meta: {}, snap: { v: 1, world: { seed: 1 }, rest: { god: null } } })), (e) => e.friendly && /damaged/.test(e.message));
  assert.equal(game.errors.at(-1).reason, 'damaged');
  // the reviewer's file: a newer version with an empty world
  await assert.rejects(() => store.importFile(file({ format: 'eyes-of-olympus-save', version: 1, meta: {}, snap: { v: 9999, world: {}, rest: {} } })), (e) => e.friendly);
  assert.deepEqual(await store.list(), []);
  assert.equal(store.check(snapshot()).ok, true);
  assert.equal(store.check({ v: 1, world: {}, rest: {} }).reason, 'damaged');
});

test('an import with an empty meta gets its slot card from the world itself, not a default Zeus', async () => {
  const store = createSaveStore(makeGame());
  const snap = snapshot();
  const meta = await store.importFile(file({ meta: {}, snap }));
  assert.equal(meta.slot, 1);
  assert.equal(meta.godId, 'athena');
  assert.equal(meta.civName, snap.rest.civ.name);
  assert.ok(meta.civName.length > 0);
  assert.equal(meta.peopleId, 'pedioi');
  assert.equal(meta.age, snap.rest.civ.age);
  assert.equal(meta.pop, snap.rest.civ.stats.pop);
  assert.equal(meta.alive, true);
  assert.equal(meta.ending, null);
});

test('packText round-trips any JSON text, including non-ASCII, and never emits surrogates', () => {
  const samples = ['', 'a', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'abababababababab', 'héllo wörld ✓ 😀 «Ἀθῆναι»', JSON.stringify({ x: [1, 2, 3], s: '\u0000 \ud800' }), JSON.stringify(snapshot())];
  for (const s of samples) {
    const p = packText(s);
    assert.equal(unpackText(p), s);
    for (let i = 0; i < p.length; i++) { const c = p.charCodeAt(i); assert.ok(c < 0xd800, 'no surrogate halves'); }
  }
  const big = JSON.stringify(snapshot());
  assert.ok(packText(big).length < big.length * 0.35, 'a world packs to about a fifth');
  assert.throws(() => unpackText('{"a":1}'));
  const p = packText(big);
  assert.throws(() => unpackText(p.slice(0, p.length >> 1)), 'a truncated pack is refused rather than read as garbage');
});

test('localStorage holds the packed snapshot; older unpacked records still read; the world loads from it', async () => {
  const ls = fakeStorage();
  globalThis.localStorage = ls;
  try {
    const store = createSaveStore(makeGame());
    const snap = snapshot();
    await quiet(() => store.write(2, { meta: { savedAt: 5, civName: 'X' }, snap }));
    assert.equal(store.backend(), 'localstorage');
    const raw = ls.getItem('eoo-vinny.save.2.snap');
    assert.ok(!raw.startsWith('{') && raw.length < JSON.stringify(snap).length * 0.35, 'stored packed');
    const back = await store.read(2);
    assert.deepEqual(back.snap, snap);
    const sim = new Simulation(); sim.load(back.snap);
    assert.equal(sim.state.civ.name, snap.rest.civ.name);
    // a record written before packing existed
    ls.setItem('eoo-vinny.save.3.meta', JSON.stringify({ savedAt: 4, civName: 'Old' }));
    ls.setItem('eoo-vinny.save.3.snap', JSON.stringify(snap));
    assert.deepEqual((await store.read(3)).snap, snap);
    // a damaged pack reads as damaged, not as a crash
    ls.setItem('eoo-vinny.save.4.meta', JSON.stringify({ savedAt: 3 }));
    ls.setItem('eoo-vinny.save.4.snap', raw.slice(0, 200));
    assert.equal(await store.read(4), null);
    assert.equal(await store.status(4), 'damaged');
  } finally { delete globalThis.localStorage; }
});

test('a full set of eight saves fits where the raw JSON would not; when storage is full the player is told so', async () => {
  const snap = snapshot();
  const rawChars = JSON.stringify(snap).length;
  // a page's localStorage, scaled to this snapshot: room for about three raw copies
  const ls = fakeStorage(rawChars * 3.2);
  globalThis.localStorage = ls;
  try {
    const game = makeGame(), store = createSaveStore(game);
    for (const slot of ['auto', 'quick', 1, 2, 3, 4, 5, 6]) await quiet(() => store.write(slot, { meta: { savedAt: 10 }, snap }));
    assert.equal(store.backend(), 'localstorage', 'all eight landed on disk');
    assert.ok(!game.toasts.some(([, k]) => k === 'warn'));
    // now fill it with something else: the next save stays in memory and the toast says storage is full
    ls.setItem('other', 'x'.repeat(Math.floor(rawChars * 3.2 - ls.used() - 10)));
    await quiet(() => store.write(1, { meta: { savedAt: 20, year: 7 }, snap: { ...snap, extra: 'y'.repeat(rawChars) } }));
    assert.equal(store.backend(), 'memory');
    assert.ok(game.toasts.some(([t, k]) => k === 'warn' && /storage is full/.test(t) && /Export/.test(t)), JSON.stringify(game.toasts));
  } finally { delete globalThis.localStorage; }
});
