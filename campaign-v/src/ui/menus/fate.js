// FATE KEEPER — a people's end is final. Owner: ui-core.
//
// When the player's civilization dies ('civ:died') or its tale ends ('story:ending'), the ended world is written at
// once, without waiting for the next autosave. Which slots take it:
//   · a FALLEN people (civ.alive false, or an ending that does not survive: Kataklysm, the Lost People, Titanomachy):
//     EVERY save of that world — every numbered slot (the founding save and the player's own saves included), the
//     autosave and the quick save — is sealed with the fallen world, so no save can call them back and none holds the
//     god below what the god carries on. Plus the run's own numbered slot, and the autosave when Settings → Autosave
//     is on, whatever they held. The world's id also goes on the store's fallen-world list (core/save.js sealWorld), so
//     a save of it from before the fall that the seal could not reach (an exported file imported later, a failed
//     write) is refused by Game.loadFromSlot and by importFile.
//   · a people whose tale ends but who live on: the run's own slot, the autosave (when autosave is on, or when it holds
//     this world) and the quick save of this world, as before; the player's other slots are theirs to keep.
// "This world" = the stable world id given at founding (state.worldId, also in each save's meta); a world from before
// world ids is given the same legacy id at every load (core/worldId.js), and its id-less saves are known by seed, god,
// people and city name (runKey). Saves of other worlds are never touched.
// While a fallen world is in play the god can still grow (walking the silent world). That growth is sealed into every
// save of the world again whenever one of its saves is written (a manual save, the autosave, F5), before anything
// replaces the world in play (menus.loadSlot, F9, exit to the title — even "Exit without saving" — via fate.settle())
// and when the god goes on to a new people (game.nextCivilization → fate.depart()). So no save of a fallen world holds
// the god below what the god has carried on.
// A world loaded from a sealed save opens its ending card again (the new-people flow, with the god it carried).
// The snapshot is taken at the moment of the end; the writes go through the game's save queue (game.queueSave), so
// they land in order with every other save, even when the player has moved on to a new world meanwhile.
// ?noautosave=1 (tests) writes nothing.
//
//   const fate = createFateKeeper(game, ui)
//   fate.slotsFor()        → ['Slot 2', 'the autosave', …] — the slots an ending of the run in play is sure to reach
//   fate.endingNote(view)  → the sentence for the ending card ('' when nothing is written)
//   fate.pending()         → Promise of the lock in progress (resolves to the slots written), or null
//   fate.settle()          → Promise: the lock in progress is done and a fallen world in play is sealed with the god as
//                            they are now (menus.loadSlot, F9, exitToTitle and pagehide call it before the world goes)
//   fate.lock(reason)      → Promise<slots written>   (called by the events above; exposed for tests)
//   fate.depart()          → Promise<slots written>   (game.nextCivilization, before the new world is founded)
import { runKey, worldIdOf, hasFallen, legacyWorldId } from '../../core/worldId.js';

export { runKey, worldIdOf, hasFallen };

/** What the god has become (everything but the body worn and the last gesture): a change means growth to seal. */
function godSig(god) {
  if (!god) return '';
  try { return JSON.stringify(god, (k, v) => (k === 'form' || k === 'manifest' || k === 'lastCast' ? undefined : v)); } catch { return String(Math.random()); }
}

/**
 * Does the save in `slot` hold the world `live` = {id, key}? `meta` is its entry from store.list() (cheap check by id);
 * saves without an id in their meta are read and matched by the snapshot's id, else by runKey.
 */
export async function slotHoldsWorld(store, slot, meta, live) {
  if (!live) return false;
  const mid = meta && typeof meta.worldId === 'string' && meta.worldId ? meta.worldId : null;
  if (mid && live.id) return mid === live.id;
  let rec = null;
  try { rec = await store.read(slot); } catch { rec = null; }
  if (!rec || !rec.snap) return false;
  const sid = worldIdOf(rec.snap);
  if (sid && live.id) return sid === live.id;
  return !!live.key && runKey(rec.snap) === live.key;
}

export function createFateKeeper(game, ui) {
  let inFlight = null;
  let lockedState = null;   // the state object whose end has been written (one lock per ending, per event)
  let lockedFor = '';
  let begunState = null, begunSig = '';   // the world and the god the last lock was started with

  const enabled = () => !(game.params && game.params.noautosave);
  const autosaveOn = () => { try { return game.settings.get('autosave') !== false; } catch { return true; } };
  const numbered = () => (typeof game.slot === 'number' ? game.slot : null);
  const label = (slot) => (game.save && game.save.slotLabel ? game.save.slotLabel(slot) : String(slot));
  const allSlots = () => (game.save && Array.isArray(game.save.SLOTS) ? game.save.SLOTS : ['auto', 'quick', 1, 2, 3, 4, 5, 6]);

  function lock(reason) {
    if (!enabled() || game.mode !== 'play' || !game.state || !game.save) return Promise.resolve([]);
    const st = game.state;
    const live = { id: worldIdOf(st), key: runKey({ world: st.world, rest: st }) };
    if (!live.id && !live.key) return Promise.resolve([]);
    const fallen = hasFallen(st);
    const home = numbered(), autoOn = autosaveOn();
    begunState = st; begunSig = godSig(st.god);
    if (fallen && typeof game.save.sealWorld === 'function') {
      // on the fallen-world list at once (its id, and the id its id-less saves are known by)
      for (const id of new Set([live.id, legacyWorldId(live.key)].filter(Boolean))) {
        Promise.resolve().then(() => game.save.sealWorld(id)).catch((e) => console.warn('[fate] could not record the fall', e));
      }
    }
    // the world as it stands now, taken at once: the writes below may run after the god has gone on to another world
    let base = null;
    if (typeof game.snapshotRecord === 'function') {
      try { base = game.snapshotRecord(null); } catch (e) { return Promise.resolve([]); }   // (already told the player)
    }
    const job = async () => {
      const still = game.state === st && game.mode === 'play';
      if (!base && !still) return [];   // (no snapshot of our own: only the live world can be written)
      let metas = [];
      try { metas = await game.save.list(); } catch { metas = []; }
      const bySlot = new Map(metas.map((m) => [String(m.slot), m]));
      const targets = [];
      for (const slot of allSlots()) {
        const m = bySlot.get(String(slot)) || null;
        const ours = m ? await slotHoldsWorld(game.save, slot, m, live) : false;
        // a fallen people: every save of the world · a tale that ends with the people alive: the run's slot, the autosave, the quick save
        let write = ours && (fallen || slot === home || slot === 'auto' || slot === 'quick');
        // the run's own slot, and the autosave when autosave is on, take the end whatever they held — unless the god has
        // already gone on to another world (then they may hold that one)
        if (!write && still && (slot === home || (slot === 'auto' && autoOn))) write = true;
        if (write) targets.push([slot, m]);
      }
      const written = [];
      for (const [slot, m] of targets) {
        try {
          if (base) {
            const meta = { ...base.meta, slot, name: (m && m.name) || '', home: typeof slot === 'number' ? slot : (base.meta.home ?? (m ? m.home : null)) };
            await game.storeRecord(slot, { ...base, meta });
          } else await game.saveToSlot(slot, m && m.name);
          written.push(slot);
        } catch (e) { if (!e || !e.friendly) console.warn(`[fate] could not write the end into ${label(slot)}`, e); }
      }
      return written;
    };
    const run = base && typeof game.queueSave === 'function' && typeof game.storeRecord === 'function' ? game.queueSave(job) : job();
    return run.then((written) => { lockedState = st; lockedFor = reason; return written; });
  }

  function track(job) {
    inFlight = job;
    job.then(() => { if (inFlight === job) inFlight = null; });
    return job;
  }

  function schedule(reason) {
    if (!enabled() || game.mode !== 'play' || !game.state || !game.save) return;
    if (lockedState === game.state && lockedFor === reason) return;
    // after the simulation step that raised the event has finished (the world is never written mid-step)
    track(Promise.resolve().then(() => lock(reason)).catch((e) => { console.warn('[fate] the end could not be written', e); return []; }));
  }

  /** Is the world in play fallen, with a god who has changed since its saves were last sealed? */
  function needsSeal() {
    const st = game.state;
    if (!enabled() || game.mode !== 'play' || !st || !game.save || !hasFallen(st)) return false;
    return !(begunState === st && begunSig === godSig(st.god));
  }

  /** Before the world in play is replaced or left: finish the lock in progress, then seal any growth since. */
  function settle() {
    const go = () => (needsSeal() ? track(lock('settle').catch((e) => { console.warn('[fate] the fallen world could not be sealed', e); return []; })) : Promise.resolve([]));
    const busy = inFlight;
    return busy ? busy.then(go, go) : go();
  }

  /** The god leaves this world for a new people: seal it once more as it stands (called before the new world exists). */
  function depart() {
    const st = game.state;
    if (!enabled() || game.mode !== 'play' || !st || !(hasFallen(st) || (st.story && st.story.ending))) return Promise.resolve([]);
    return track(lock('depart').catch((e) => { console.warn('[fate] the world left behind could not be sealed', e); return []; }));
  }

  game.events.on('civ:died', () => schedule('died'));
  game.events.on('story:ending', () => schedule('ending'));
  // a save of a fallen world in play (manual, autosave, F5) while the god has grown since the seal: seal them all again
  game.events.on('save:written', (e) => {
    const st = game.state;
    const wid = e && e.meta && typeof e.meta.worldId === 'string' ? e.meta.worldId : null;
    if (!st || (wid && wid !== worldIdOf(st)) || !needsSeal()) return;
    track(Promise.resolve().then(() => (needsSeal() ? lock('resave') : [])).catch((err) => { console.warn('[fate] the fallen world could not be sealed', err); return []; }));
  });
  // a world loaded from a sealed save is a fallen one: its ending card (and the new-people choice) comes straight back
  game.events.on('game:mode', (e) => {
    if (!e || e.mode !== 'play' || e.reason !== 'load' || !hasFallen(game.state) || !(game.state.story && game.state.story.ending)) return;
    const st = game.state;
    setTimeout(() => {
      if (game.state !== st || game.mode !== 'play') return;
      try { const story = ui && ui.story; if (story && typeof story.openEnding === 'function' && !story.isOpen()) story.openEnding(); } catch (err) { console.warn('[fate] could not reopen the ending', err); }
    }, 0);
  });

  function slotsFor() {
    if (!enabled()) return [];
    const out = [];
    if (numbered() !== null) out.push(label(numbered()));
    if (autosaveOn()) out.push('the autosave');
    return out;
  }
  const joinWords = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0] || '');

  return {
    lock,
    depart,
    settle,
    pending: () => inFlight,
    /** Where an ending of the run in play is sure to be written, in words. Empty when nothing is. */
    slotsFor,
    /** The ending card's sentence on where the end is kept ('' when nothing is written: ?noautosave). */
    endingNote(view) {
      if (!enabled()) return '';
      const list = slotsFor();
      const fallen = view && typeof view.survives === 'boolean' ? !view.survives || hasFallen(game.state) : hasFallen(game.state);
      if (fallen) {
        return 'Their fall is sealed into every save of this world' + (list.length ? ` (${list.join(', ')} and any other slot or quick save that held them)` : ' (every slot, autosave and quick save that held them)')
          + ', so no save can call them back. Your levels and powers go on with you.';
      }
      if (!list.length) return '';
      const where = joinWords(list);
      return 'This ending is written into ' + where + (/autosave/.test(where) ? ', and over any quick save of this world' : ', and over any autosave or quick save of this world') + '. Your levels and powers go on with you.';
    },
  };
}
