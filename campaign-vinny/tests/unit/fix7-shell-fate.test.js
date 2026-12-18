// Fix 7 (shell) S1: once a people has fallen, NO save of their world (the founding slot, the player's own slots, the
// autosave, the quick save) brings them back alive, and none holds the god below what the god carried on. The real
// Game save path (snapshotRecord / queueSave / storeRecord / nextCivilization / loadFromSlot) runs over the real save
// store (memory backend in node) and the real simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Simulation } from '../../src/sim/sim.js';
import { createSaveStore } from '../../src/core/save.js';
import { createFateKeeper, runKey, worldIdOf, hasFallen, slotHoldsWorld } from '../../src/ui/menus/fate.js';
import { ENDING_WORDS } from '../../src/ui/menus/slots.js';
import { totalXp } from '../../src/sim/divine/god.js';

// game.js pulls in the whole client (its .css imports included): stub the stylesheets for node
register('data:text/javascript,' + encodeURIComponent('export async function load(url, ctx, next) { if (url.endsWith(\'.css\')) return { format: \'module\', source: \'export default {};\', shortCircuit: true }; return next(url, ctx); }'));
const { Game } = await import('../../src/game.js');

function quiet(fn) {
  return async () => {
    const w = console.warn; console.warn = () => {};
    try { await fn(); } finally { console.warn = w; }
  };
}

function makeGame({ autosave = true, params = {} } = {}) {
  const game = new Game(null, null, params);
  const settings = { autosave, get: (k) => (k === 'autosave' ? settings.autosave : undefined) };
  game.settings = settings;
  game.sim = new Simulation(game.events);
  game.sim.newGame({ seed: 1, godId: 'zeus', peopleId: 'pedioi' });   // (the backdrop world behind the title)
  game.save = createSaveStore(game);
  const story = { opened: 0, isOpen: () => false, openEnding() { story.opened++; return true; } };
  game.ui = { toast() {}, story, menus: null };
  game.ui.menus = { fate: createFateKeeper(game, game.ui) };
  return game;
}
const fate = (g) => g.ui.menus.fate;
const flush = (g) => g.queueSave(() => {});   // every write asked for so far has landed

function killEveryone(game) {
  const api = game.sim.api;
  for (let i = 0; i < 8; i++) game.sim.step(0.25);
  for (const p of [...game.state.people]) if (p.civId === 0 && p.alive !== false && !p.dead) api.killPerson(p, 'smite', { byGod: true });
  for (let i = 0; i < 60 && !game.state.story.ending; i++) game.sim.step(0.25);
}
const rec = async (g, slot) => g.save.read(slot);
const aliveIn = async (g, slot) => { const r = await rec(g, slot); return r ? r.snap.rest.civ.alive : undefined; };
const xpIn = async (g, slot) => { const r = await rec(g, slot); return r ? totalXp(r.snap.rest.god) : undefined; };

/** A save of another world, written straight into the store. */
function foreign(seed, { worldId = 'w-other-' + seed, peopleId = 'pedioi' } = {}) {
  const sim = new Simulation(new (class { emit() {} on() { return () => {}; } })());
  sim.newGame({ seed, godId: 'zeus', peopleId });
  sim.state.worldId = worldId;
  return { meta: { savedAt: 5, civName: sim.state.civ.name, godId: 'zeus', peopleId, alive: true, worldId }, snap: JSON.parse(JSON.stringify(sim.serialize())) };
}

test('a founded world has a stable id, kept in its saves (meta and snapshot) and through a load', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  const id = g.state.worldId;
  assert.match(id, /^w[0-9a-z]+-[0-9a-z]+$/);
  const meta = await g.saveToSlot(1);
  assert.equal(meta.worldId, id, 'the slot card knows the world');
  assert.equal(worldIdOf((await rec(g, 1)).snap), id, 'and so does the snapshot');
  const listed = (await g.save.list()).find((m) => m.slot === 1);
  assert.equal(listed.worldId, id);
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 2 });
  assert.notEqual(g.state.worldId, id, 'the same seed founded again is another world');
  assert.equal(await g.loadFromSlot(1), true);
  assert.equal(g.state.worldId, id, 'loading keeps the id');
  // a save from before world ids loads as before and is given one
  const old = foreign(44, { worldId: '' }); delete old.snap.rest.worldId; delete old.meta.worldId;
  await g.save.write(4, old);
  assert.equal((await g.save.list()).find((m) => m.slot === 4).worldId, null);
  assert.equal(await g.loadFromSlot(4), true);
  assert.equal(typeof g.state.worldId, 'string');
}));

test('the fall seals every save of the world — founding slot, own slots, an id-less older save, autosave, quick save — and nothing else', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  await g.saveToSlot(1);                                       // the founding save ("Keep this world in Slot 1")
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  const st = g.state, id = st.worldId;
  await g.saveToSlot('quick');
  await g.saveToSlot(3); g.slot = 3;                           // Esc > Save > Slot 3 (slots.js takes the slot after the write)
  // an older save of this same world from before world ids (no id anywhere): known by seed, god, people and city
  const legacy = { meta: { ...(await rec(g, 3)).meta, worldId: null, slot: 6 }, snap: JSON.parse(JSON.stringify((await rec(g, 3)).snap)) };
  delete legacy.snap.rest.worldId;
  await g.save.write(6, legacy);
  // another world founded on the same seed with the same god and people (same runKey): its id tells it apart
  const twin = foreign(31, { worldId: 'w-twin' });
  assert.equal(runKey(twin.snap), runKey({ world: st.world, rest: st }));
  await g.save.write(2, twin);
  await g.save.write(5, foreign(77));                          // a stranger
  g.state.god.xp.wonder += 1234;                               // the god grew before the end
  killEveryone(g);
  assert.ok(hasFallen(g.state) && g.state.story.ending, 'the people fell and the tale ended');
  assert.ok(fate(g).pending(), 'the end is being written');
  await fate(g).pending(); await flush(g);
  const carried = totalXp(g.state.god);
  for (const slot of [1, 3, 6, 'auto', 'quick']) {
    assert.equal(await aliveIn(g, slot), false, `${slot} holds the fallen people`);
    assert.equal((await rec(g, slot)).snap.rest.story.ending, g.state.story.ending, `${slot} holds the ending`);
    assert.equal(await xpIn(g, slot), carried, `${slot} holds the god as they are now`);
  }
  assert.equal((await rec(g, 1)).meta.home, 1, 'a sealed numbered slot stays its own home');
  assert.equal(await aliveIn(g, 2), true, 'a twin world (same seed, other id) is left alone');
  assert.equal((await rec(g, 5)).snap.world.seed, 77, 'a stranger is never touched');
  // the Load screen shows them as fallen, not "They endure"
  const metas = await g.save.list();
  for (const slot of [1, 3, 6]) assert.equal(ENDING_WORDS(metas.find((m) => m.slot === slot)), 'They have fallen');
  assert.equal(ENDING_WORDS(metas.find((m) => m.slot === 2)), 'They endure');
  assert.equal(metas.find((m) => m.slot === 1).worldId, id);
  // and the ending card says so
  const note = fate(g).endingNote({ survives: false });
  assert.match(note, /every save of this world/);
  assert.match(note, /Slot 3/);
  assert.match(note, /no save can call them back/);
}));

test('Shepherd a new people: the world left behind is sealed with the god as they leave; loading any of it never revives them or lowers the god', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  await g.saveToSlot(1);
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(3); g.slot = 3;
  const oldId = g.state.worldId;
  killEveryone(g);
  await fate(g).pending();
  g.state.god.xp.grace += 500;                                  // walking the silent world, the god grew still more
  const carried = totalXp(g.state.god), level = g.state.god.level;
  g.nextCivilization({ peopleId: 'pedioi' });                    // "Shepherd a new people"
  const newId = g.state.worldId;
  assert.notEqual(newId, oldId);
  await fate(g).pending(); await flush(g);
  // the new world took the run's slot and the autosave; the founding slot holds the fallen world with the god as they left
  assert.equal(worldIdOf((await rec(g, 3)).snap), newId);
  assert.equal(worldIdOf((await rec(g, 'auto')).snap), newId);
  assert.equal(worldIdOf((await rec(g, 1)).snap), oldId);
  assert.equal(await aliveIn(g, 1), false);
  assert.equal(await xpIn(g, 1), carried);
  // Esc > Load > Slot 1 > Load
  g.state.god.xp.wonder += 10;
  assert.equal(await g.loadFromSlot(1), true);
  assert.equal(g.state.civ.alive, false, 'the fallen people stays fallen');
  assert.equal(g.state.worldId, oldId);
  assert.ok(totalXp(g.state.god) >= carried && g.state.god.level >= level, 'the god is not set back');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(g.ui.story.opened, 1, 'the ending card (and the new-people choice) opens again');
}));

test('an ending the people survive keeps the old rule: the run\'s slot, the autosave and the quick save, not the player\'s other slots', quiet(async () => {
  const g = makeGame();
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 2 });
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(1);
  await g.saveToSlot('quick');
  await g.saveToSlot(2);
  assert.ok(g.sim.debug.story.endRun('apotheosis'), 'the tale ends in Apotheosis');
  assert.equal(hasFallen(g.state), false);
  await fate(g).pending(); await flush(g);
  for (const slot of [2, 'auto', 'quick']) assert.equal((await rec(g, slot)).snap.rest.story.ending, 'apotheosis', `${slot} holds the ending`);
  assert.equal((await rec(g, 1)).snap.rest.story.ending, null, 'the player\'s own other slot is theirs to keep');
  assert.match(fate(g).endingNote({ survives: true }), /^This ending is written into Slot 2 and the autosave/);
}));

test('slotHoldsWorld matches by id, then by runKey for saves without one; ?noautosave seals nothing', quiet(async () => {
  const g = makeGame();
  const live = { id: 'w-a', key: '31|zeus|pedioi|X' };
  const store = { read: async () => ({ snap: { world: { seed: 31 }, rest: { god: { id: 'zeus' }, civ: { peopleId: 'pedioi', name: 'X' } } } }) };
  assert.equal(await slotHoldsWorld(store, 1, { worldId: 'w-a' }, live), true);
  assert.equal(await slotHoldsWorld(store, 1, { worldId: 'w-b' }, live), false);
  assert.equal(await slotHoldsWorld(store, 1, { worldId: null }, live), true, 'an id-less save of the same seed, god, people and city');
  assert.equal(await slotHoldsWorld(store, 1, null, { id: 'w-a', key: 'other' }), false);
  const quietGame = makeGame({ params: { noautosave: '1' } });
  quietGame.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  killEveryone(quietGame);
  await Promise.resolve();
  assert.equal(fate(quietGame).pending(), null);
  assert.deepEqual(await quietGame.save.list(), []);
  assert.equal(fate(quietGame).endingNote({ survives: false }), '');
  void g;
}));
