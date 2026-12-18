// Fix 7 (shell) S1, second round: the gaps the verifier found in "no save may bring a fallen people back, and none
// may set the god back". Real Game save path, real save store (memory backend in node), real simulation.
//   B  an old save without a world id, loaded twice, is the same world both times (deterministic legacy id)
//   C  the god's growth after the fall is sealed into every save of the world (on any save of it, before a load, on
//      leaving for the title — even "Exit without saving")
//   D  a Titanomachy save whose city still stands reads "They have fallen"
//   E  the fallen-world list: a pre-fall export is not imported, a pre-fall record is not loaded, and the list lasts
//      across page loads (localStorage)
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Simulation } from '../../src/sim/sim.js';
import { createSaveStore } from '../../src/core/save.js';
import { createFateKeeper, hasFallen } from '../../src/ui/menus/fate.js';
import { createExitToTitle } from '../../src/ui/menus/leave.js';
import { ENDING_WORDS } from '../../src/ui/menus/slots.js';
import { legacyWorldId, effectiveWorldId, runKey } from '../../src/core/worldId.js';
import { totalXp } from '../../src/sim/divine/god.js';

register('data:text/javascript,' + encodeURIComponent('export async function load(url, ctx, next) { if (url.endsWith(\'.css\')) return { format: \'module\', source: \'export default {};\', shortCircuit: true }; return next(url, ctx); }'));
const { Game } = await import('../../src/game.js');

function quiet(fn) {
  return async () => {
    const w = console.warn; console.warn = () => {};
    try { await fn(); } finally { console.warn = w; }
  };
}

function makeGame({ autosave = true } = {}) {
  const game = new Game(null, null, {});
  const settings = { autosave, get: (k) => (k === 'autosave' ? settings.autosave : undefined) };
  game.settings = settings;
  game.sim = new Simulation(game.events);
  game.sim.newGame({ seed: 1, godId: 'zeus', peopleId: 'pedioi' });
  game.save = createSaveStore(game);
  const story = { opened: 0, isOpen: () => false, openEnding() { story.opened++; return true; } };
  game.ui = { toast() {}, story, menus: null };
  game.ui.menus = { fate: createFateKeeper(game, game.ui) };
  return game;
}
const fate = (g) => g.ui.menus.fate;
const flush = (g) => g.queueSave(() => {});
const settle = async (g) => { for (let i = 0; i < 3; i++) { await fate(g).settle(); await flush(g); await Promise.resolve(); } };
function killEveryone(game) {
  const api = game.sim.api;
  for (let i = 0; i < 8; i++) game.sim.step(0.25);
  for (const p of [...game.state.people]) if (p.civId === 0 && p.alive !== false && !p.dead) api.killPerson(p, 'smite', { byGod: true });
  for (let i = 0; i < 60 && !game.state.story.ending; i++) game.sim.step(0.25);
}
const rec = (g, s) => g.save.read(s);
const aliveIn = async (g, s) => { const r = await rec(g, s); return r ? r.snap.rest.civ.alive : undefined; };
const xpIn = async (g, s) => { const r = await rec(g, s); return r ? totalXp(r.snap.rest.god) : undefined; };
const fileOf = (obj) => { const text = JSON.stringify(obj); return { size: text.length, text: async () => text }; };

test('B: an old save without a world id is the same world at every load, so a save made from it is sealed with it', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 55, slot: 2 });
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(2);
  const old = await rec(g, 2); delete old.snap.rest.worldId; old.meta.worldId = null;
  await g.save.write(2, old);                                   // slot 2: a save from before world ids
  assert.equal(await g.loadFromSlot(2), true);
  const id1 = g.state.worldId;
  assert.equal(id1, legacyWorldId(runKey(old.snap)), 'the legacy id comes from seed, god, people and city');
  assert.equal(id1, effectiveWorldId(old.snap));
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(4);                                        // the player keeps the old world in slot 4 too
  assert.equal(await g.loadFromSlot(2), true);                  // and loads the old save again
  assert.equal(g.state.worldId, id1, 'the same id the second time');
  killEveryone(g); await settle(g);
  assert.ok(hasFallen(g.state));
  assert.equal(await aliveIn(g, 2), false, 'the old save is sealed');
  assert.equal(await aliveIn(g, 4), false, 'and so is the save made from it after the first load');
}));

test('C: the god\'s growth after the fall reaches every save of the world — on a save of it, before a load, on leaving', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  await g.saveToSlot(1);                                        // the founding save
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(3); g.slot = 3;
  await g.saveToSlot('quick');
  killEveryone(g); await settle(g);
  const atFall = totalXp(g.state.god);
  for (const s of [1, 3, 'auto', 'quick']) assert.equal(await xpIn(g, s), atFall);

  // (1) walking the silent world, the god grows; the autosave (or a manual save, or F5) writes one slot …
  g.state.god.xp.grace += 300;
  await g.saveToSlot('auto');
  assert.ok(fate(g).pending(), 'the save of the fallen world starts a new seal');
  await fate(g).pending(); await flush(g);
  const grown = totalXp(g.state.god);
  for (const s of [1, 3, 'auto', 'quick']) assert.equal(await xpIn(g, s), grown, `${s} holds the god as they are after a save`);

  // (2) … more growth, nothing saved, then Esc > Load > Slot 1 (menus.loadSlot / F9 settle first)
  g.state.god.xp.wonder += 120;
  const more = totalXp(g.state.god);
  await fate(g).settle(); await flush(g);
  assert.equal(await g.loadFromSlot(1), true);
  assert.equal(g.state.civ.alive, false, 'still fallen');
  assert.equal(totalXp(g.state.god), more, 'loading Slot 1 does not set the god back');
  for (const s of [3, 'auto', 'quick']) assert.equal(await xpIn(g, s), more);

  // (3) more growth, then Exit to Title with autosave off and "Exit without saving": the growth is sealed all the same
  g.settings.autosave = false;
  g.state.god.xp.wrath += 77;
  const last = totalXp(g.state.god);
  let autosaved = 0;
  const exit = createExitToTitle(g, { modal: async () => 'discard' }, { autosave: async () => { autosaved++; return true; } }, fate(g));
  assert.equal(await exit(), true);
  await flush(g);
  assert.equal(autosaved, 0, 'nothing else is saved');
  assert.equal(g.mode, 'menu');
  for (const s of [1, 3, 'auto', 'quick']) assert.equal(await xpIn(g, s), last, `${s} holds the god as they left`);
  // from the title: Load > Slot 1
  assert.equal(await g.loadFromSlot(1), true);
  assert.equal(totalXp(g.state.god), last);

  // a world whose people live on is never re-sealed into the player's other slots by this
  const h = makeGame();
  h.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 2 });
  for (let i = 0; i < 10; i++) h.sim.step(0.25);
  await h.saveToSlot(5);
  h.state.god.xp.grace += 50;
  await h.saveToSlot(2); await settle(h);
  assert.equal(await xpIn(h, 5), totalXp(h.state.god) - 50, 'a living world\'s other slot is the player\'s to keep');
}));

test('D: a Titanomachy save whose city still stands reads "They have fallen" on the Load screen', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  await g.saveToSlot(1);
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(4);
  assert.ok(g.sim.debug.story.endRun('titanomachy'));
  assert.ok(hasFallen(g.state));
  await settle(g);
  const metas = await g.save.list();
  for (const s of [1, 4, 'auto']) {
    const m = metas.find((x) => x.slot === s);
    assert.equal(m.ending, 'titanomachy');
    assert.equal(ENDING_WORDS(m), 'They have fallen', `${s}`);
  }
  assert.equal(ENDING_WORDS({ alive: true, ending: 'apotheosis' }), 'The tale is told');
  assert.equal(ENDING_WORDS({ alive: true, ending: null }), 'They endure');
  assert.equal(ENDING_WORDS({ alive: true, ending: null }, true), 'They have fallen', 'a save of a world on the fallen list');
}));

test('E: a save from before the fall, wherever it comes from, cannot call them back', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(1);
  const before = await rec(g, 1);                               // what Export would have written
  const exported = { format: 'eyes-of-olympus-save', version: 1, meta: before.meta, snap: JSON.parse(JSON.stringify(before.snap)) };
  const legacyExport = { format: 'eyes-of-olympus-save', version: 1, meta: { ...before.meta, worldId: null }, snap: JSON.parse(JSON.stringify(before.snap)) };
  delete legacyExport.snap.rest.worldId;
  // a stranger's save imports as ever
  const other = makeGame(); other.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 77, slot: null });
  const strangerFile = { format: 'eyes-of-olympus-save', version: 1, meta: {}, snap: JSON.parse(JSON.stringify(other.sim.serialize())) };

  killEveryone(g); await settle(g);
  const id = g.state.worldId;
  assert.equal(await g.save.isSealed(id), true, 'the fall is on the list');
  assert.ok((await g.save.sealedWorlds()).has(id));

  // Import of the pre-fall file is refused, with a sentence; nothing lands in the slot
  await assert.rejects(g.save.importFile(fileOf(exported), 5), (e) => e.friendly && /before their fall/.test(e.message));
  await assert.rejects(g.save.importFile(fileOf(legacyExport), 5), (e) => e.friendly && /before their fall/.test(e.message), 'also without its id');
  assert.equal(await rec(g, 5), null);
  assert.equal((await g.save.importFile(fileOf(strangerFile), 5)).slot, 5, 'another world imports');
  // a record from before the fall that reached a slot anyway (here written straight into the store) does not load
  await g.save.write(6, { meta: before.meta, snap: JSON.parse(JSON.stringify(before.snap)) });
  const runBefore = g.state;
  assert.equal(await g.loadFromSlot(6), false);
  assert.equal(g.lastLoadError.reason, 'fallen');
  assert.match(g.lastLoadError.message, /Slot 6 holds a people from before their fall/);
  assert.equal(g.state, runBefore, 'the world in play is untouched');
  // the sealed saves themselves load (fallen), and a sealed export imports
  assert.equal(await g.loadFromSlot(1), true);
  assert.equal(g.state.civ.alive, false);
  const after = await rec(g, 1);
  assert.equal((await g.save.importFile(fileOf({ format: 'eyes-of-olympus-save', version: 1, meta: after.meta, snap: after.snap }), 4)).alive, false);
}));

test('E: the fallen-world list is kept in localStorage, so it lasts across page loads', quiet(async () => {
  const mem = new Map();
  const ls = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  try {
    const a = createSaveStore(null);
    await a.sealWorld('w-1'); await a.sealWorld('w-2'); await a.sealWorld('w-1');
    assert.deepEqual(JSON.parse(mem.get('eoo-vinny.fallen')), ['w-1', 'w-2']);
    const b = createSaveStore(null);                            // the next page load
    assert.equal(await b.isSealed('w-2'), true);
    assert.equal(await b.isSealed('w-3'), false);
    assert.equal(await b.isSealed(''), false);
    mem.set('eoo-vinny.fallen', '{damaged');
    assert.equal(await createSaveStore(null).isSealed('w-1'), false, 'a damaged list is read as empty, never throws');
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage;
  }
}));
