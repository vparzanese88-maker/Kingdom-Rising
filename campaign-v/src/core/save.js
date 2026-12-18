// SAVE STORE — named save slots that work from file:// and http:// alike. Owner: ui-core.
//
// Slots: 'auto', 'quick', 1 … 6. A record is {meta, snap}: `meta` is the small summary shown on slot cards
// (see Game.saveToSlot; it also carries the camera pose so a loaded world opens where it was left), `snap` is
// Simulation.serialize().
//
// Backends, tried in this order for every operation:
//   1. IndexedDB  (database "eoo-vinny-saves": object stores "meta" and "snap", keyed by the slot name)
//   2. localStorage ("eoo-vinny.save.<slot>.meta" / ".snap")
//   3. memory     (last resort: survives until the tab closes; the player is told so)
// A write that fails on one backend (quota, private mode, blocked storage) falls through to the next one.
//
//   const store = createSaveStore(game)
//   await store.list()               → meta[] (newest first), never throws
//   store.peek()                     → the slot list as last read (kept up to date by write/remove), or null before
//                                      the first list(): lets the title draw Continue / Load in its very first paint
//   await store.read(slot)           → {meta, snap} | null (null also for corrupt records)
//   await store.status(slot)         → 'ok' | 'empty' | 'damaged'   (why read() gave null)
//   await store.write(slot, rec)     → meta (throws Error with a friendly .message only if even memory failed)
//   await store.remove(slot)
//   await store.exportSlot(slot)     → true if a .json download was started
//   await store.importFile(file, slot?) → meta of the imported save (rejects with a friendly message)
//   store.backend()                  → 'indexeddb' | 'localstorage' | 'memory'  (where the last write landed)
//   store.SLOTS / store.PLAYER_SLOTS / store.slotLabel(slot)
//   store.check(snap)                → {ok, reason?, message?}  would this snapshot load in this version of the game
//   await store.sealWorld(id)        record that the people of world `id` has fallen (ui/menus/fate.js, at the fall)
//   await store.isSealed(id)         → bool: has that world's people fallen? (core/worldId.js effectiveWorldId)
//   await store.sealedWorlds()       → Set of fallen world ids    store.sealedNow() → the same, synchronously
// The fallen-world list ("eoo-vinny.fallen" in localStorage, a JSON array of ids; memory when storage is blocked) lets the
// game refuse a save of a fallen world from before the fall wherever it comes from (an imported file, a write that
// failed during the seal): Game.loadFromSlot will not load it and importFile will not import it.
// Events emitted: 'save:error' {slot, message, reason?}   'save:removed' {slot}   'save:imported' {slot, meta}
//
// localStorage keeps the snapshot packed (packText: LZW over UTF-8, 15 bits per character, about a fifth of the JSON),
// so a full set of late-game saves fits the ~5 MB a page is given there. Older unpacked records still read.
import { isSnapshotLoadable } from './loop.js';
import { STATE_VERSION } from '../sim/state.js';
import { effectiveWorldId, hasFallen } from './worldId.js';

export const SAVE_SLOTS = ['auto', 'quick', 1, 2, 3, 4, 5, 6];
export const PLAYER_SLOTS = [1, 2, 3, 4, 5, 6];
const DB_NAME = 'eoo-vinny-saves';
const LS_PREFIX = 'eoo-vinny.save.';
const FILE_FORMAT = 'eyes-of-olympus-save';
const FALLEN_KEY = 'eoo-vinny.fallen';
const FALLEN_MAX = 512;
const OPEN_TIMEOUT_MS = 4000;

const keyOf = (slot) => String(slot);
const slotOf = (key) => (/^[1-6]$/.test(key) ? Number(key) : key);
const validSlot = (slot) => SAVE_SLOTS.some((s) => keyOf(s) === keyOf(slot));

export function slotLabel(slot) {
  const k = keyOf(slot);
  if (k === 'auto') return 'Autosave';
  if (k === 'quick') return 'Quick save';
  return 'Slot ' + k;
}

// ── packing for localStorage ─────────────────────────────────────────────────────────────────────
// packText(json) → a string of characters U+0020…U+801F (no surrogates, so every browser stores it as it is):
// PACK_MARK, the UTF-8 byte length, ':', the code count, ':', then LZW codes over the UTF-8 bytes, written most
// significant bit first, 15 bits to a character. Code i is (8 + bit length of i + 255) wide; both sides know i, so
// the dictionary needs no reset and no width codes. JSON never starts with PACK_MARK, so readers tell them apart.
const PACK_MARK = '\u0001EOZ1:';
const bitlen = (x) => 32 - Math.clz32(x);

export function packText(str) {
  const bytes = new TextEncoder().encode(String(str));
  const n = bytes.length;
  if (!n) return PACK_MARK + '0:0:';
  const parts = [];
  let out = [], acc = 0, nacc = 0;
  const put = (v, w) => {
    while (w > 0) {
      const take = Math.min(w, 15 - nacc);
      acc = (acc << take) | ((v >>> (w - take)) & ((1 << take) - 1));
      nacc += take; w -= take;
      if (nacc === 15) { out.push(0x20 + acc); acc = 0; nacc = 0; }
    }
  };
  const flush = () => { if (out.length) parts.push(String.fromCharCode.apply(null, out)); out = []; };
  const dict = new Map();
  let next = 256, w = bytes[0], i = 0;
  for (let p = 1; p < n; p++) {
    const k = bytes[p], key = w * 256 + k, c = dict.get(key);
    if (c !== undefined) { w = c; continue; }
    put(w, bitlen(255 + i)); i++;
    dict.set(key, next++);
    w = k;
    if (out.length >= 8192) flush();
  }
  put(w, bitlen(255 + i)); i++;
  if (nacc) out.push(0x20 + (acc << (15 - nacc)));
  flush();
  return PACK_MARK + n + ':' + i + ':' + parts.join('');
}

/** The text packText() was given. Throws on anything that is not a packed string. */
export function unpackText(s) {
  if (typeof s !== 'string' || !s.startsWith(PACK_MARK)) throw new Error('not packed');
  const c1 = s.indexOf(':', PACK_MARK.length), c2 = c1 < 0 ? -1 : s.indexOf(':', c1 + 1);
  const n = Number(s.slice(PACK_MARK.length, c1)), count = Number(s.slice(c1 + 1, c2));
  if (c2 < 0 || !Number.isInteger(n) || !Number.isInteger(count) || n < 0 || count < 0 || count > n) throw new Error('damaged pack');
  if (!n) return '';
  let pos = c2 + 1, acc = 0, nacc = 0;
  const get = (w) => {
    let v = 0;
    while (w > 0) {
      if (nacc === 0) { if (pos >= s.length) throw new Error('damaged pack'); acc = s.charCodeAt(pos++) - 0x20; nacc = 15; }
      const take = Math.min(w, nacc);
      v = (v << take) | ((acc >>> (nacc - take)) & ((1 << take) - 1));
      nacc -= take; w -= take;
    }
    return v;
  };
  const size = 256 + count;
  const prefix = new Int32Array(size), suffix = new Uint8Array(size), first = new Uint8Array(size);
  for (let b = 0; b < 256; b++) { prefix[b] = -1; suffix[b] = b; first[b] = b; }
  const out = new Uint8Array(n), stack = new Uint8Array(n);
  let o = 0, next = 256;
  const emit = (code) => {
    let sp = 0;
    while (code >= 0) { if (sp >= n) throw new Error('damaged pack'); stack[sp++] = suffix[code]; code = prefix[code]; }
    if (o + sp > n) throw new Error('damaged pack');
    while (sp) out[o++] = stack[--sp];
  };
  let prev = get(bitlen(255));
  if (prev > 255) throw new Error('damaged pack');
  emit(prev);
  for (let i = 1; i < count; i++) {
    const code = get(bitlen(255 + i));
    if (code > next) throw new Error('damaged pack');
    // code === next: the entry being defined right now (prev + its own first byte)
    prefix[next] = prev; suffix[next] = code < next ? first[code] : first[prev]; first[next] = first[prev]; next++;
    emit(code);
    prev = code;
  }
  if (o !== n) throw new Error('damaged pack');
  return new TextDecoder().decode(out);
}

const parseStored = (raw) => JSON.parse(raw.startsWith(PACK_MARK) ? unpackText(raw) : raw);
const isQuota = (e) => !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014 || /quota|exceeded|full/i.test(String(e.message || '')));

function validSnap(snap) { return !!snap && typeof snap === 'object' && !!snap.world && typeof snap.world === 'object' && !!snap.rest && typeof snap.rest === 'object'; }

/** Coerce anything meta-like into a well-formed meta (never throws). */
function cleanMeta(meta, slot) {
  const m = meta && typeof meta === 'object' ? meta : {};
  const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    slot: slotOf(keyOf(slot)),
    name: typeof m.name === 'string' ? m.name.slice(0, 80) : '',
    savedAt: n(m.savedAt, 0),
    godId: typeof m.godId === 'string' ? m.godId : 'zeus',
    level: Math.max(1, Math.floor(n(m.level, 1))),
    civName: typeof m.civName === 'string' ? m.civName.slice(0, 80) : '',
    peopleId: typeof m.peopleId === 'string' ? m.peopleId : '',
    age: Math.max(0, Math.floor(n(m.age, 0))),
    year: Math.max(1, Math.floor(n(m.year, 1))),
    pop: Math.max(0, Math.floor(n(m.pop, 0))),
    day: Math.max(0, Math.floor(n(m.day, 0))),
    alive: m.alive !== false,
    ending: typeof m.ending === 'string' ? m.ending : null,
    camera: cleanCamera(m.camera),
    // the numbered slot the run belongs to (kept in autosaves and quick saves so a run loaded from them keeps it)
    home: PLAYER_SLOTS.includes(Number(m.home)) ? Number(m.home) : null,
    // the stable id of the world the save belongs to (Game.startNewRun); null for saves from before world ids
    worldId: typeof m.worldId === 'string' && m.worldId ? m.worldId.slice(0, 64) : null,
  };
}

/** {x, z, yaw, pitch, dist} with finite numbers, or null. */
function cleanCamera(c) {
  if (!c || typeof c !== 'object') return null;
  const out = { x: Number(c.x), z: Number(c.z), yaw: Number(c.yaw), pitch: Number(c.pitch), dist: Number(c.dist) };
  for (const k of Object.keys(out)) if (!Number.isFinite(out[k])) return null;
  if (!(out.dist > 0)) return null;
  return out;
}

// ── backend: IndexedDB ──────────────────────────────────────────────────────────────────────────
function createIdb() {
  let dbPromise = null;   // an open() in flight
  let live = null;        // the open database
  let dead = false;       // IndexedDB can never work here
  function open() {
    if (dead) return Promise.reject(new Error('IndexedDB unavailable'));
    if (live) return Promise.resolve(live);
    if (dbPromise) return dbPromise;
    let attempt = null;   // (assigned below; fail() may run synchronously inside the executor)
    attempt = new Promise((resolve, reject) => {
      let settled = false;
      // fatal = this browser will never give us a database (no API, security error); otherwise we may try again
      const fail = (e, fatal) => {
        if (fatal) dead = true;
        if (dbPromise === attempt) dbPromise = null;
        if (!settled) { settled = true; reject(e instanceof Error ? e : new Error('IndexedDB unavailable')); }
      };
      try {
        const idb = globalThis.indexedDB;
        if (!idb) return fail(new Error('no IndexedDB'), true);
        const req = idb.open(DB_NAME, 1);
        // Some browsers never answer on file:// or in private mode: stop waiting after a moment (the other
        // backends take over). If the answer does arrive later, the database is kept for the next operation.
        const timer = setTimeout(() => fail(new Error('IndexedDB timed out'), false), OPEN_TIMEOUT_MS);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
          if (!db.objectStoreNames.contains('snap')) db.createObjectStore('snap');
        };
        req.onsuccess = () => {
          clearTimeout(timer);
          const db = req.result;
          live = db;
          db.onversionchange = () => { try { db.close(); } catch { /* ignore */ } if (live === db) live = null; };
          db.onclose = () => { if (live === db) live = null; };
          if (dbPromise === attempt) dbPromise = null;
          if (!settled) { settled = true; resolve(db); }
        };
        req.onerror = () => { clearTimeout(timer); fail(req.error, true); };
        req.onblocked = () => { clearTimeout(timer); fail(new Error('IndexedDB blocked'), false); };
      } catch (e) { fail(e, true); }
    });
    dbPromise = attempt;
    return attempt;
  }
  function tx(mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      let out;
      let t;
      try { t = db.transaction(['meta', 'snap'], mode); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error || new Error('IndexedDB transaction failed'));
      t.onabort = () => reject(t.error || new Error('IndexedDB transaction aborted'));
      try { fn(t.objectStore('meta'), t.objectStore('snap'), (v) => { out = v; }); } catch (e) { try { t.abort(); } catch { /* ignore */ } reject(e); }
    }));
  }
  return {
    name: 'indexeddb',
    list: () => tx('readonly', (meta, snap, done) => {
      const out = [];
      const req = meta.openCursor();
      req.onsuccess = () => { const c = req.result; if (c) { out.push({ key: String(c.key), meta: c.value }); c.continue(); } else done(out); };
    }),
    read: (key) => tx('readonly', (meta, snap, done) => {
      const rec = { meta: null, snap: null };
      const a = meta.get(key); a.onsuccess = () => { rec.meta = a.result || null; };
      const b = snap.get(key); b.onsuccess = () => { rec.snap = b.result || null; done(rec.meta && rec.snap ? rec : null); };
    }),
    has: (key) => tx('readonly', (meta, snap, done) => {
      let found = false;
      const a = meta.count(key); a.onsuccess = () => { found = found || a.result > 0; };
      const b = snap.count(key); b.onsuccess = () => { done(found || b.result > 0); };
    }),
    write: (key, rec) => tx('readwrite', (meta, snap) => { meta.put(rec.meta, key); snap.put(rec.snap, key); }),
    remove: (key) => tx('readwrite', (meta, snap) => { meta.delete(key); snap.delete(key); }),
  };
}

// ── backend: localStorage ───────────────────────────────────────────────────────────────────────
function createLs() {
  const ls = () => { const s = globalThis.localStorage; if (!s) throw new Error('no localStorage'); return s; };
  return {
    name: 'localstorage',
    async list() {
      const s = ls(), out = [];
      for (const slot of SAVE_SLOTS) {
        const raw = s.getItem(LS_PREFIX + keyOf(slot) + '.meta');
        if (!raw) continue;
        try { out.push({ key: keyOf(slot), meta: JSON.parse(raw) }); } catch { /* corrupt meta: skip */ }
      }
      return out;
    },
    async read(key) {
      const s = ls();
      const m = s.getItem(LS_PREFIX + key + '.meta'), d = s.getItem(LS_PREFIX + key + '.snap');
      if (!m || !d) return null;
      return { meta: JSON.parse(m), snap: parseStored(d) };
    },
    async has(key) { const s = ls(); return s.getItem(LS_PREFIX + key + '.meta') !== null || s.getItem(LS_PREFIX + key + '.snap') !== null; },
    async write(key, rec) {
      const s = ls();
      const oldMeta = s.getItem(LS_PREFIX + key + '.meta'), oldSnap = s.getItem(LS_PREFIX + key + '.snap');
      try {
        s.setItem(LS_PREFIX + key + '.snap', packText(JSON.stringify(rec.snap)));
        s.setItem(LS_PREFIX + key + '.meta', JSON.stringify(rec.meta));
      } catch (e) {
        // roll back so a half-written record never replaces a good one
        try {
          if (oldSnap !== null) s.setItem(LS_PREFIX + key + '.snap', oldSnap); else s.removeItem(LS_PREFIX + key + '.snap');
          if (oldMeta !== null) s.setItem(LS_PREFIX + key + '.meta', oldMeta); else s.removeItem(LS_PREFIX + key + '.meta');
        } catch { /* ignore */ }
        throw e;
      }
    },
    async remove(key) { const s = ls(); s.removeItem(LS_PREFIX + key + '.meta'); s.removeItem(LS_PREFIX + key + '.snap'); },
  };
}

// ── backend: memory ─────────────────────────────────────────────────────────────────────────────
function createMem() {
  const map = new Map();
  return {
    name: 'memory',
    async list() { return [...map.entries()].map(([key, rec]) => ({ key, meta: rec.meta })); },
    async read(key) { const r = map.get(key); return r ? { meta: r.meta, snap: JSON.parse(r.snap) } : null; },
    async has(key) { return map.has(key); },
    async write(key, rec) { map.set(key, { meta: rec.meta, snap: JSON.stringify(rec.snap) }); },
    async remove(key) { map.delete(key); },
  };
}

export function createSaveStore(game) {
  const backends = [createIdb(), createLs(), createMem()];
  let lastBackend = backends[0].name;
  let warnedFallback = '';

  const toast = (text, kind) => { try { game && game.ui && game.ui.toast && game.ui.toast(text, kind); } catch { /* ui not ready */ } };
  const emit = (type, payload) => { try { game && game.events && game.events.emit(type, payload); } catch { /* ignore */ } };
  function fail(slot, message, reason) {
    emit('save:error', reason ? { slot, message, reason } : { slot, message });
    toast(message, 'bad');
    const e = new Error(message); e.friendly = true;
    return e;
  }

  // ── fallen worlds ──
  const fallenMem = new Set();
  function readFallen() {
    const out = new Set(fallenMem);
    try {
      const s = globalThis.localStorage;
      const raw = s ? s.getItem(FALLEN_KEY) : null;
      const arr = raw ? JSON.parse(raw) : [];
      if (Array.isArray(arr)) for (const id of arr) if (typeof id === 'string' && id) out.add(id);
    } catch { /* storage blocked or the list is damaged: memory still knows this session's falls */ }
    return out;
  }
  async function sealedWorlds() { return readFallen(); }
  async function isSealed(id) { return typeof id === 'string' && !!id && readFallen().has(id); }
  async function sealWorld(id) {
    if (typeof id !== 'string' || !id) return;
    fallenMem.add(id);
    try {
      const s = globalThis.localStorage;
      if (!s) return;
      const all = [...readFallen()];
      const keep = all.length > FALLEN_MAX ? [...all.filter((x) => x !== id).slice(-(FALLEN_MAX - 1)), id] : all;
      s.setItem(FALLEN_KEY, JSON.stringify(keep));
    } catch (e) { console.warn('[save] the fallen-world list could not be written (kept for this session)', e); }
  }

  // the slot list as last read, kept up to date by write() and remove() (store.peek(); null until the first list())
  let known = null;
  const byNewest = (a, b) => b.savedAt - a.savedAt;
  function noteWritten(meta) {
    if (!known || !meta) return;
    known = known.filter((m) => keyOf(m.slot) !== keyOf(meta.slot)).concat([meta]).sort(byNewest);
  }
  function noteRemoved(slot) { if (known) known = known.filter((m) => keyOf(m.slot) !== keyOf(slot)); }
  function peek() { return known ? known.slice() : null; }

  async function list() {
    const best = new Map();
    for (const b of backends) {
      let rows;
      try { rows = await b.list(); } catch { continue; }
      for (const row of rows || []) {
        if (!validSlot(row.key) || !row.meta || typeof row.meta !== 'object') continue;
        const meta = cleanMeta(row.meta, row.key);
        const prev = best.get(row.key);
        if (!prev || meta.savedAt > prev.savedAt) best.set(row.key, meta);
      }
    }
    const out = [...best.values()].sort(byNewest);
    known = out.slice();
    return out;
  }

  async function read(slot) {
    if (!validSlot(slot)) return null;
    const key = keyOf(slot);
    let best = null;
    for (const b of backends) {
      let rec = null;
      try { rec = await b.read(key); } catch { rec = null; } // unreadable / corrupt JSON → try the next backend
      if (!rec || !validSnap(rec.snap)) continue;
      const meta = cleanMeta(rec.meta, key);
      if (!best || meta.savedAt > best.meta.savedAt) best = { meta, snap: rec.snap };
    }
    return best;
  }

  /** Why would read(slot) come back empty-handed? 'ok' (it would not) · 'empty' · 'damaged' (something is stored but unusable). */
  async function status(slot) {
    if (!validSlot(slot)) return 'empty';
    if (await read(slot)) return 'ok';
    const key = keyOf(slot);
    for (const b of backends) { try { if (await b.has(key)) return 'damaged'; } catch { /* that backend is unavailable */ } }
    return 'empty';
  }

  async function write(slot, rec) {
    if (!validSlot(slot)) throw fail(slot, 'That is not a save slot.');
    if (!rec || !validSnap(rec.snap)) throw fail(slot, 'There is nothing to save yet.');
    const key = keyOf(slot);
    const clean = { meta: cleanMeta(rec.meta, key), snap: rec.snap };
    if (!clean.meta.savedAt) clean.meta.savedAt = Date.now();
    let full = false;   // an earlier backend refused for lack of room (rather than being blocked)
    for (let i = 0; i < backends.length; i++) {
      const b = backends[i];
      try {
        await b.write(key, clean);
        lastBackend = b.name;
        // drop stale copies of this slot from the other backends so list()/read() never resurrect them — except
        // when only memory took it (storage full or blocked): then the older copy on disk is all that survives a
        // reload, and read() prefers the newer memory copy for as long as the page lives
        if (b.name !== 'memory') for (const other of backends) if (other !== b) { try { await other.remove(key); } catch { /* ignore */ } }
        if (b.name === 'memory' && warnedFallback !== 'memory') {
          warnedFallback = 'memory';
          toast(full ? 'Browser storage is full: this save lasts only until the page is closed. Delete saves you no longer need, or use Export to keep it.'
            : 'Your browser is blocking storage: this save lasts only until the page is closed. Use Export to keep it.', 'warn');
        }
        noteWritten(clean.meta);
        return clean.meta;
      } catch (e) {
        if (isQuota(e)) full = true;
        console.warn(`[save] ${b.name} write failed for slot ${key}`, e);
      }
    }
    throw fail(slot, 'The save could not be written. Free some browser storage, or use Export to keep your world.');
  }

  async function remove(slot) {
    if (!validSlot(slot)) return;
    const key = keyOf(slot);
    for (const b of backends) { try { await b.remove(key); } catch { /* ignore */ } }
    noteRemoved(key);
    emit('save:removed', { slot: slotOf(key) });
  }

  async function exportSlot(slot) {
    const rec = await read(slot);
    if (!rec) { toast('That slot is empty: there is nothing to export.', 'warn'); return false; }
    try {
      const body = JSON.stringify({ format: FILE_FORMAT, version: 1, exportedAt: Date.now(), meta: rec.meta, snap: rec.snap });
      const blob = new Blob([body], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safe = (rec.meta.civName || 'world').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'world';
      a.href = url;
      a.download = `eyes-of-olympus-${rec.meta.godId}-${safe}-year-${rec.meta.year}.json`;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch (e) {
      console.warn('[save] export failed', e);
      toast('The save could not be exported.', 'bad');
      return false;
    }
  }

  /** Would this snapshot load in this version of the game? {ok} or {ok: false, reason: 'damaged'|'newer', message}. */
  function check(snap) {
    let verdict;
    try { verdict = isSnapshotLoadable(snap, STATE_VERSION); } catch { verdict = { ok: false, reason: 'damaged' }; }
    if (verdict.ok) return { ok: true };
    const message = verdict.reason === 'newer'
      ? 'That file was saved by a newer version of Eyes of Olympus and cannot be opened by this one. Nothing was imported.'
      : 'That file is damaged: parts of its world are missing, so it could never be loaded. Nothing was imported.';
    return { ok: false, reason: verdict.reason, message };
  }

  /** The slot card's facts, read from the snapshot itself (an imported file's meta may be missing or wrong). */
  function metaFromSnap(meta, snap) {
    const m = { ...(meta && typeof meta === 'object' ? meta : {}) };
    const r = snap.rest || {}, god = r.god || {}, civ = r.civ || {}, time = r.time || {}, story = r.story || {};
    const put = (k, v) => { if (v !== undefined && v !== null && v !== '') m[k] = v; };
    put('godId', typeof god.id === 'string' ? god.id : undefined);
    put('level', Number.isFinite(god.level) ? god.level : undefined);
    put('civName', typeof civ.name === 'string' ? civ.name : undefined);
    put('peopleId', typeof civ.peopleId === 'string' ? civ.peopleId : undefined);
    put('age', Number.isFinite(civ.age) ? civ.age : undefined);
    put('year', Number.isFinite(time.year) ? time.year : undefined);
    put('day', Number.isFinite(time.day) ? time.day : undefined);
    put('pop', civ.stats && Number.isFinite(civ.stats.pop) ? civ.stats.pop : undefined);
    if (typeof civ.alive === 'boolean') m.alive = civ.alive;
    m.worldId = typeof r.worldId === 'string' && r.worldId ? r.worldId : null;
    if ('ending' in story) m.ending = typeof story.ending === 'string' ? story.ending : null;
    return m;
  }

  /** Import a previously exported .json. Lands in `slot` if given, else the first empty numbered slot. */
  async function importFile(file, slot) {
    if (!file) throw fail(slot, 'No file was chosen.');
    if (file.size > 64 * 1024 * 1024) throw fail(slot, 'That file is far too large to be a save of this game.');
    let text;
    try { text = typeof file.text === 'function' ? await file.text() : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(file); }); }
    catch { throw fail(slot, 'That file could not be read.'); }
    let obj;
    try { obj = JSON.parse(text); } catch { throw fail(slot, 'That file is not a save of this game (it is not valid JSON).'); }
    // accept both the export envelope and a bare {meta, snap} record
    const snap = obj && obj.snap, meta = obj && obj.meta;
    if (!obj || (obj.format && obj.format !== FILE_FORMAT) || !validSnap(snap)) throw fail(slot, 'That file is not a save of this game.');
    // a save that could never be opened must not take up a slot (and pose as a level 1 Zeus)
    const verdict = check(snap);
    if (!verdict.ok) throw fail(slot, verdict.message, verdict.reason);
    // a people that has fallen cannot be called back by a file saved before their fall (ui/menus/fate.js)
    if (!hasFallen(snap.rest) && (await isSealed(effectiveWorldId(snap)))) {
      const civ = (snap.rest.civ && typeof snap.rest.civ.name === 'string' && snap.rest.civ.name) || 'that people';
      throw fail(slot, `That file holds ${civ} from before their fall. Their fall is sealed, so no save can call them back. Nothing was imported.`, 'fallen');
    }
    let target = slot;
    if (target === undefined || target === null || !validSlot(target)) {
      const used = new Set((await list()).map((m) => keyOf(m.slot)));
      target = PLAYER_SLOTS.find((s) => !used.has(keyOf(s)));
      if (target === undefined) throw fail(slot, 'All six slots are full. Delete one, then import again.');
    }
    const out = await write(target, { meta: { ...metaFromSnap(meta, snap), savedAt: (meta && Number(meta.savedAt)) || Date.now() }, snap });
    emit('save:imported', { slot: out.slot, meta: out });
    return out;
  }

  return {
    SLOTS: SAVE_SLOTS, PLAYER_SLOTS, slotLabel,
    list, peek, read, status, write, remove, exportSlot, importFile, check,
    sealWorld, isSealed, sealedWorlds, sealedNow: readFallen,
    backend: () => lastBackend,
  };
}
