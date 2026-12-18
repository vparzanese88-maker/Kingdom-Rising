// Fix 7 (shell 8)
//   U2  the title shows Continue and Load from its first paint when saves exist: the save store keeps the slot list it
//       last read (store.peek(), kept up to date by write / remove) and Game.init reads it before the title first shows
//   U3  after a people falls and the player shepherds a new one, F9 does not go back to the ended world: the quick save
//       still holds that world until the new people is quick-saved, so F9 says there is no quick save of this people
//       yet; the title's Continue opens the newest save of a living world before a sealed one. Sealed slots stay
//       loadable from the Load screen. Real Game save path, real save store (memory backend in node), real simulation,
//       real controller (over stub input and camera).
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Simulation } from '../../src/sim/sim.js';
import { createSaveStore } from '../../src/core/save.js';
import { createFateKeeper } from '../../src/ui/menus/fate.js';
import { continueChoice, quickSaveElsewhere, hasFallen } from '../../src/core/worldId.js';
import { createController } from '../../src/game/controller.js';

register('data:text/javascript,' + encodeURIComponent('export async function load(url, ctx, next) { if (url.endsWith(\'.css\')) return { format: \'module\', source: \'export default {};\', shortCircuit: true }; return next(url, ctx); }'));
const { Game, readSlotsBeforeTitle } = await import('../../src/game.js');

function quiet(fn) {
  return async () => {
    const w = console.warn; console.warn = () => {};
    try { await fn(); } finally { console.warn = w; }
  };
}

// ── U3: pure rules ───────────────────────────────────────────────────────────────────────────────────────────────
const M = (slot, savedAt, worldId, extra = {}) => ({ slot, savedAt, worldId, alive: true, ending: null, ...extra });

test('Continue: the newest save of a living world, before a newer save of a fallen or sealed one', () => {
  const fallen = M(1, 300, 'wA', { alive: false });
  const sealedOnly = M(2, 250, 'wB');                      // a living-looking save of a world on the fallen list
  const living = M('auto', 200, 'wC');
  const older = M(3, 100, 'wC');
  assert.equal(continueChoice([fallen, sealedOnly, living, older], new Set(['wB'])), living);
  assert.equal(continueChoice([fallen, sealedOnly, living], null), sealedOnly, 'without the list, a living-looking save counts');
  assert.equal(continueChoice([M(1, 9, 'wA', { ending: 'titanomachy' })].concat([living]), new Set()).slot, 'auto', 'an ending they did not survive');
  assert.equal(continueChoice([fallen, M(2, 50, 'wA', { alive: false })], new Set()), fallen, 'only fallen worlds: the newest of all');
  assert.equal(continueChoice([], new Set()), null);
  assert.equal(continueChoice(null, null), null);
  const survived = M(4, 400, 'wD', { ending: 'golden_age' });
  assert.equal(continueChoice([survived, living], new Set()), survived, 'a tale that ended with the people alive is a living world');
});

test('quickSaveElsewhere: only a quick save of ANOTHER world whose tale is over is passed over', () => {
  const live = { worldId: 'wNew', fallen: false };
  assert.equal(quickSaveElsewhere(M('quick', 1, 'wOld', { alive: false }), live, new Set()), true, 'the fallen world left behind');
  assert.equal(quickSaveElsewhere(M('quick', 1, 'wOld'), live, new Set(['wOld'])), true, 'a world on the fallen list');
  assert.equal(quickSaveElsewhere(M('quick', 1, 'wOld', { ending: 'golden_age' }), live, new Set()), true, 'a tale that has ended');
  assert.equal(quickSaveElsewhere(M('quick', 1, 'wOld'), live, new Set()), false, 'a living world: the player\'s quick save as ever');
  assert.equal(quickSaveElsewhere(M('quick', 1, 'wNew', { alive: false }), { worldId: 'wNew', fallen: true }, new Set()), false, 'the fallen world in play itself');
  assert.equal(quickSaveElsewhere(M('quick', 1, null, { alive: false }), live, new Set()), true, 'no world id: a fallen save is not of a people still alive');
  assert.equal(quickSaveElsewhere(M('quick', 1, null, { alive: false }), { worldId: 'x', fallen: true }, new Set()), false);
  assert.equal(quickSaveElsewhere(null, live, null), false);
});

// ── U2: the store remembers the slot list; Game.init reads it before the title ────────────────────────────────────
test('store.peek(): null before the first list, then the list, kept up to date by write and remove', quiet(async () => {
  const store = createSaveStore(null);
  assert.equal(store.peek(), null);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(store.peek(), []);
  const snap = { v: 1, world: { seed: 1 }, rest: { time: { t: 0 }, civ: {}, god: {} } };
  await store.write(2, { meta: { savedAt: 100, civName: 'A' }, snap });
  await store.write('quick', { meta: { savedAt: 200, civName: 'B' }, snap });
  assert.deepEqual(store.peek().map((m) => m.slot), ['quick', 2], 'newest first, without another list()');
  await store.write(2, { meta: { savedAt: 300, civName: 'A2' }, snap });
  assert.deepEqual(store.peek().map((m) => [m.slot, m.civName]), [[2, 'A2'], ['quick', 'B']]);
  await store.remove('quick');
  assert.deepEqual(store.peek().map((m) => m.slot), [2]);
  assert.deepEqual(store.peek(), await store.list());
  store.peek().length = 0;
  assert.equal(store.peek().length, 1, 'a copy');
  assert.ok(store.sealedNow() instanceof Set);
}));

test('readSlotsBeforeTitle: waits for the list, but never longer than its limit', async () => {
  const store = createSaveStore(null);
  assert.deepEqual(await readSlotsBeforeTitle(store), []);
  assert.deepEqual(store.peek(), [], 'the store now holds the list for the title\'s first paint');
  const t0 = Date.now();
  assert.equal(await readSlotsBeforeTitle({ list: () => new Promise(() => {}) }, 40), null, 'storage that never answers');
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(await readSlotsBeforeTitle({ list: async () => { throw new Error('x'); } }, 40), null);
  assert.equal(await readSlotsBeforeTitle(null), null);
});

// ── U3: the real thing ───────────────────────────────────────────────────────────────────────────────────────────
function makeGame() {
  const game = new Game(null, null, {});
  game.settings = { get: (k) => (k === 'autosave' ? true : undefined) };
  game.sim = new Simulation(game.events);
  game.sim.newGame({ seed: 1, godId: 'zeus', peopleId: 'pedioi' });
  game.save = createSaveStore(game);
  const log = [];
  const story = { isOpen: () => false, openEnding: () => true };
  game.ui = {
    toast: (t) => log.push('toast:' + t), story, menus: null,
    confirm: async (o) => { log.push('confirm:' + o.title); return true; },
    isPointerOverUI: () => false, isModalOpen: () => false, closePanels: () => false, openPauseMenu() {},
  };
  game.ui.menus = { fate: createFateKeeper(game, game.ui) };
  game.input = { mouse: { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, buttons: 0, pressed: 0 }, device: 'mouse', wasPressed: () => false, isDown: () => false, axis: () => 0, bindingLabel: (a) => (a === 'quickSave' ? 'F5' : 'F9') };
  game.engine = { cameraRig: { focus: { x: 0, y: 0, z: 0 }, mode: 'divine', pan() {}, rotate() {}, zoom() {}, limits: {} } };
  return { game, log };
}
const fate = (g) => g.ui.menus.fate;
const flush = (g) => g.queueSave(() => {});
function killEveryone(game) {
  const api = game.sim.api;
  for (let i = 0; i < 8; i++) game.sim.step(0.25);
  for (const p of [...game.state.people]) if (p.civId === 0 && p.alive !== false && !p.dead) api.killPerson(p, 'smite', { byGod: true });
  for (let i = 0; i < 60 && !game.state.story.ending; i++) game.sim.step(0.25);
}

test('Shepherd a new people, then F9: the ended world is not loaded; F5 then F9 works on the new people', quiet(async () => {
  const { game: g, log } = makeGame();
  const ctl = createController(g);
  g.startNewRun({ godId: 'zeus', peopleId: 'pedioi', seed: 31, slot: 1 });
  for (let i = 0; i < 20; i++) g.sim.step(0.25);
  await g.saveToSlot(1);
  await g.saveToSlot(2);                                         // the player's own slot of the first people
  await ctl.quickSave();                                         // F5 on the first people
  const oldId = g.state.worldId;
  killEveryone(g);
  await fate(g).pending(); await flush(g);
  assert.ok(hasFallen(g.state));
  // still in the fallen world: F9 is the quick save of THIS world (sealed), loaded as before
  log.length = 0;
  await ctl.quickLoad();
  assert.equal(g.state.worldId, oldId);
  assert.equal(g.state.civ.alive, false, 'the fallen people stays fallen');

  g.nextCivilization({ peopleId: 'pedioi' });                    // "Shepherd a new people"
  await fate(g).pending(); await flush(g);
  const newId = g.state.worldId;
  assert.notEqual(newId, oldId);
  for (let i = 0; i < 80; i++) g.sim.step(0.25);                 // twenty seconds of the new people: unsaved progress
  assert.equal(g.hasUnsavedProgress(), true);
  const quick = (await g.save.list()).find((m) => m.slot === 'quick');
  assert.equal(quick.worldId, oldId, 'the quick save still holds the ended world');

  log.length = 0;
  await ctl.quickLoad();                                         // F9
  assert.equal(g.state.worldId, newId, 'F9 does not take the player back to the ended world');
  assert.equal(g.state.civ.alive, true);
  assert.ok(!log.some((l) => l.startsWith('confirm:')), 'nor asks to throw the new people away');
  assert.ok(log.some((l) => /no quick save of this people yet.*F5/.test(l)), `told so: ${log.join(' / ')}`);

  // the title: Continue opens the new people's save, not the fallen world's, even when a fallen save is the newest
  const metas = await g.save.list();
  const fallenFirst = [{ ...metas.find((m) => m.worldId === oldId), savedAt: Date.now() + 1e6 }, ...metas];
  const pick = continueChoice(fallenFirst, g.save.sealedNow());
  assert.equal(pick.worldId, newId, 'Continue: the living world');
  const s2 = metas.find((m) => m.slot === 2);
  assert.equal(s2.worldId, oldId); assert.equal(s2.alive, false, 'slot 2 holds the fallen people (sealed)');

  // F5 on the new people, then F9: the quick save of this people loads
  await ctl.quickSave();
  for (let i = 0; i < 80; i++) g.sim.step(0.25);
  const tBefore = g.state.time.t;
  log.length = 0;
  await ctl.quickLoad();
  assert.equal(g.state.worldId, newId);
  assert.ok(g.state.time.t < tBefore, 'went back to the quick save of the new people');
  assert.ok(log.some((l) => /Quick save loaded/.test(l)), log.join(' / '));

  // the ended world can still be opened from the Load screen
  assert.equal(await g.loadFromSlot(2), true);
  assert.equal(g.state.worldId, oldId);
  assert.equal(g.state.civ.alive, false);
}));
