// THE CONTROLLER — turns input into camera motion, power casts, selection, creature orders and descent.
// Owner: ui-core. Contract: docs/ARCHITECTURE.md §7.
//
// game.controller
//   selectedPower            id | null — the armed power            selectPower(id | null) → bool
//   selection                {kind, id} | null                      select(sel | null)        selectedEntity() → state object | null
//   hover                    ground hit under the cursor {x, y, z, water, dist} | null (null over the UI / off-world)
//   hoverTarget              what the cursor is on: {kind, id, x, y, z} | null — kind: person | creature | fauna | building |
//                            rival | tree | node | ground | sea        pickAt(clientX, clientY) → the same, for any screen point
//   summonStance             'guard' | 'roam' | 'ravage'   → opts.stance for summons
//   powerShape               'beast' | 'tree' | 'stone' | 'restore' (Metamorphosis) · 'host' | 'harvest' (Gates of the Underworld) → opts.shape
//   powerVariant             free-form → opts.variant ('heal' | 'burn' for Chariot of the Sun, a season for Turn of the Seasons …)
//   brushScale               0.4 … 3, multiplies the reach of channelled powers → opts.scale        setBrushScale(v)
//                            (reads as 1 while an instant power is armed: its reach is fixed, and the targeting ring follows this)
//   setSummonStance(s) · setPowerShape(s) · setPowerVariant(v)   the option setters the HUD strip calls
//   shapeChoices(powerId) / variantChoices(powerId) → string[] | null       (what the HUD may offer for a power)
//   descend(formId?) · ascend() · inForm (bool) · lastForm
//   setStance(stance)        order the selected creature (else: the stance for the next summon)
//   possessSelected() · banishSelected() · orderSelected({x, z} | {attack: {kind, id}})
//   toggleGodsEye() · hotbarSlot(index 0-9) · quickSave() · quickLoad() · cancel()  (the Esc ladder)
//   confirmLoseProgress(slot, title) → Promise<bool>  ask before a load throws away progress since the last save
//                            (quickLoad uses it; true at once when nothing would be lost or the slot is empty)
//   placement                the Divine Plans tool (src/game/placement.js): {active, kind, type, rot, raise, raiseToggle, x, y, z,
//                            w, d, h, ring, ok, reason, road, bx, bz, len, seq, begin(type), beginRoad(), end(), rotate(), setRaise(on)}
//   beginPlacement(type) · beginRoad() · endPlacement()
//   demolishSelected() · spareSelected() · upgradeSelected() · repairSelected() · blessSelected()   (the selected building)
//   blessChoice(building) → the blessing power the Bless button would cast on it | null
//   update(rdt)
// Events emitted: 'ui:powerSelected' {powerId} · 'ui:selection' {kind, id}|null · 'ui:order' {x, z, kind:'move'|'attack', creatureId, target?}
//                 'ui:brush' {scale} · 'ui:stance' {stance} · 'ui:shape' {shape} · 'ui:variant' {variant} · 'ui:hotkey' {action}
//                 (panel keys, for the HUD) · 'ui:pick' {kind, id, x, y, z} (every click on the world with no power armed) ·
//                 'ui:camera' {mode}
// Gamepad: the pad aims with a reticle at the centre of the view (#pad-reticle in index.html, shown while the pad
// is the active device). A casts the armed power there, or selects what the reticle is on; X orders the selected creature.
import { POWER_BY_ID } from '../sim/data/powers.js';
import { TIME } from '../sim/data/ages.js';
import { createCameraControl } from './cameraControl.js';
import { createPowerCasting, STANCES, POWER_SHAPES, POWER_VARIANTS } from './powerCasting.js';
import { createFormControl } from './formControl.js';
import { pickEntity, pickAt as pickWorld, nearestEntity, resolveEntity, isHostile } from './picking.js';
import { createPlacement } from './placement.js';
import { PEOPLE_GONE } from './planRules.js';
import { BUILDING_BY_ID } from '../sim/data/buildings.js';
import { quickSaveElsewhere, hasFallen } from '../core/worldId.js';

/** The key bound to quick save, for a toast (first binding only; F5 when unbound or unknown). */
function quickSaveKeyOf(game) {
  try { const l = game.input && game.input.bindingLabel ? game.input.bindingLabel('quickSave') : null; if (l && l !== '\u2014') return String(l).split(' / ')[0]; } catch { /* fall back */ }
  return 'F5';
}

// panel hotkeys → the panel names tried, in order (whichever the HUD / story modules registered)
const PANEL_KEYS = {
  codex: ['codex', 'powers', 'powerCodex'],
  panelGod: ['god'],
  panelCiv: ['civ', 'civilization', 'city'],
  panelChronicle: ['chronicle', 'journal', 'story'],
  panelMap: ['map'],
  panelPrayers: ['prayers', 'prayer'],
  buildPalette: ['build'],
  panelCouncil: ['council'],
};
// The blessing the Bless button pours on a building, by what the building is for (the first the god commands).
const BLESS_BY_CAT = {
  house: ['fertility', 'hearth', 'heal'], food: ['harvest', 'fertile', 'heal'], industry: ['hearth', 'inspire', 'heal'],
  knowledge: ['inspire', 'heal'], faith: ['rainbow', 'heal'], civic: ['inspire', 'heal'], wonder: ['rainbow', 'heal'],
  defense: ['heal'], travel: ['sea_bounty', 'heal'], aether: ['inspire', 'heal'],
};
const BRUSH_MIN = 0.4, BRUSH_MAX = 3;

export function createController(game) {
  const ctl = {
    selectedPower: null,
    selection: null,
    hover: null,
    summonStance: 'guard',
    summonStanceChosen: false, // false: each summon takes its creature's own temper (defaultStance)
    powerShape: 'beast',
    powerVariant: null,
    hoverTarget: null,
    lastForm: null,
    inForm: false,
  };
  let brush = 1;
  // An instant power's reach is fixed by the god's mastery; only channelled powers take the brush. Reporting 1 for
  // the others keeps the targeting ring (which multiplies by this) the true size of what the click will do.
  Object.defineProperty(ctl, 'brushScale', {
    enumerable: true,
    get() { const def = ctl.selectedPower ? POWER_BY_ID[ctl.selectedPower] : null; return def && def.mode !== 'channel' ? 1 : brush; },
    set(v) { setBrushScale(v); },
  });
  const camera = createCameraControl(game);
  const casting = createPowerCasting(game, ctl, () => pickRay());
  const forms = createFormControl(game, ctl, camera);
  ctl.selectPower = (id) => casting.select(id);
  const placement = createPlacement(game, ctl);
  ctl.placement = placement;
  const ui = () => game.ui;
  const toast = (text, kind) => { if (game.ui && game.ui.toast) game.ui.toast(text, kind); };
  let selCheckT = 0, hotbarIndex = -1, busySave = false;

  // ── selection ─────────────────────────────────────────────────────────────────────────────────
  function select(sel) {
    const next = sel && sel.kind && sel.id !== undefined && sel.id !== null ? { kind: sel.kind, id: sel.id } : null;
    const cur = ctl.selection;
    if ((!next && !cur) || (next && cur && next.kind === cur.kind && next.id === cur.id)) return;
    ctl.selection = next;
    game.events.emit('ui:selection', next ? { kind: next.kind, id: next.id } : null);
  }
  function selectedEntity() { return resolveEntity(game, ctl.selection); }
  function selectedGodCreature() {
    if (!ctl.selection || ctl.selection.kind !== 'creature') return null;
    const c = selectedEntity();
    return c && c.alive !== false && c.owner === 'god' ? c : null;
  }
  /** The screen point the player is aiming with: the mouse, or the centre reticle while the gamepad is in use. */
  const aim = { x: 0, y: 0 };
  function aimPoint() {
    if (game.input.device === 'gamepad') { aim.x = window.innerWidth / 2; aim.y = window.innerHeight / 2; }
    else { aim.x = game.input.mouse.x; aim.y = game.input.mouse.y; }
    return aim;
  }
  function rayAt(x, y) { try { return game.engine.screenToRay ? game.engine.screenToRay(x, y) : null; } catch { return null; } }
  function pickRay() { const a = aimPoint(); return rayAt(a.x, a.y); }
  /** What is at a screen point: {kind, id, x, y, z} | null (see picking.js pickAt). */
  function pickAt(clientX, clientY) {
    if (!game.state) return null;
    let hit = null;
    try { hit = game.engine.pickGround(clientX, clientY) || null; } catch { hit = null; }
    return pickWorld(game.state, rayAt(clientX, clientY), hit);
  }
  const SELECTABLE = { creature: 1, person: 1, fauna: 1, building: 1, rival: 1 };
  function clickSelect() {
    const st = game.state;
    let found = pickWorld(st, pickRay(), ctl.hover);
    if ((!found || !SELECTABLE[found.kind]) && ctl.hover) {
      // a near miss on something small still counts
      const near = nearestEntity(st, ctl.hover.x, ctl.hover.z, 2.5, ['creature', 'person', 'fauna']);
      if (near) { const e = resolveEntity(game, near); found = { kind: near.kind, id: near.id, x: e ? e.x : ctl.hover.x, y: ctl.hover.y, z: e ? e.z : ctl.hover.z }; }
    }
    select(found && SELECTABLE[found.kind] ? found : null);
    if (found) game.events.emit('ui:pick', found);
  }

  // ── creature orders ───────────────────────────────────────────────────────────────────────────
  function orderSelected(order) {
    const c = selectedGodCreature();
    if (!c || !order) return false;
    try { game.sim.commandCreature(c.id, order); } catch (e) { console.error('[controller] commandCreature threw', e); return false; }
    if (order.attack) game.events.emit('ui:order', { x: order.x, z: order.z, kind: 'attack', creatureId: c.id, target: order.attack });
    else if (Number.isFinite(order.x)) game.events.emit('ui:order', { x: order.x, z: order.z, kind: 'move', creatureId: c.id });
    return true;
  }
  function clickOrder() {
    const hit = ctl.hover;
    if (!hit || !selectedGodCreature()) return false;
    const st = game.state;
    const hostile = (kind, e) => e.alive !== false && e.id !== ctl.selection.id && isHostile(game, kind, e);
    const foe = pickEntity(st, pickRay(), hit, { kinds: ['creature', 'person', 'fauna'], filter: hostile }) || nearestEntity(st, hit.x, hit.z, 6, ['creature', 'person', 'fauna'], hostile);
    if (foe) { const e = resolveEntity(game, foe); return orderSelected({ attack: foe, x: e ? e.x : hit.x, z: e ? e.z : hit.z }); }
    return orderSelected({ x: hit.x, z: hit.z });
  }
  function setStance(stance) {
    if (!STANCES.includes(stance)) return false;
    const c = selectedGodCreature();
    if (c) { try { game.sim.commandCreature(c.id, { stance }); } catch (e) { console.error('[controller] commandCreature threw', e); } }
    else { ctl.summonStance = stance; ctl.summonStanceChosen = true; }
    game.events.emit('ui:stance', { stance, creatureId: c ? c.id : null });
    return true;
  }
  function possessSelected() {
    const c = selectedGodCreature();
    if (!c) { toast('Select one of your creatures first.', 'warn'); return false; }
    const can = casting.canCast('possess');
    if (!can.ok) { toast(can.reason && can.reason !== 'unavailable' ? can.reason : 'You cannot yet wear a creature’s body.', 'warn'); return false; }
    const ok = casting.cast('possess', { x: c.x, y: c.y, z: c.z, entity: { kind: 'creature', id: c.id } }, casting.optsFor('possess'));
    // a sim whose possess power only marks the deed still needs the body entered
    if (ok && !game.state.god.form) { try { game.sim.possess(c.id); } catch (e) { console.error('[controller] possess threw', e); } }
    return ok;
  }
  function banishSelected() {
    if (!ctl.selection || ctl.selection.kind !== 'creature') { toast('Select a creature first.', 'warn'); return false; }
    const c = selectedEntity();
    if (!c) return false;
    const can = casting.canCast('banish');
    if (!can.ok) { toast(can.reason && can.reason !== 'unavailable' ? can.reason : 'You cannot banish that.', 'warn'); return false; }
    const ok = casting.cast('banish', { x: c.x, y: c.y, z: c.z, entity: { kind: 'creature', id: c.id } }, casting.optsFor('banish'));
    if (ok) select(null);
    return ok;
  }

  // ── the selected building (inspector buttons) ─────────────────────────────────────────────────
  function selectedBuilding() {
    if (!ctl.selection || ctl.selection.kind !== 'building') return null;
    return selectedEntity();
  }
  function buildingVerb(fn, okText) {
    const b = selectedBuilding(), api = game.sim && game.sim.api;
    if (!b) { toast('Select a building of your people first.', 'warn'); return null; }
    if (!api || !api[fn]) { toast('The city cannot hear you.', 'warn'); return null; }
    // a fallen people: no one is left to do the work (the sim may still say yes; the god is not told a lie)
    const st = game.state;
    if (st && st.civ && st.civ.alive === false && PEOPLE_GONE[fn]) { toast(PEOPLE_GONE[fn], 'warn'); return { ok: false, reason: PEOPLE_GONE[fn] }; }
    let res;
    try { res = api[fn](b); } catch (e) { console.error(`[controller] ${fn} threw`, e); res = { ok: false, reason: 'Nothing happened.' }; }
    if (!res || !res.ok) { toast((res && res.reason) || 'Nothing happened.', 'warn'); return res || { ok: false }; }
    const text = typeof okText === 'function' ? okText(res, b) : okText;
    if (text) toast(text, 'good');
    game.events.emit('ui:buildingAction', { action: fn, id: b.id, result: res });
    return res;
  }
  const nameOf = (b) => ((BUILDING_BY_ID[b.type] || {}).name || 'building');
  const demolishSelected = () => buildingVerb('demolish', (r, b) => (r.mode === 'razing' ? `The people begin to tear down the ${nameOf(b)}.` : r.mode === 'abandoned' ? `The works of the ${nameOf(b)} are abandoned; what was brought goes back to the stores.` : 'The ruins are cleared away.'));
  const spareSelected = () => buildingVerb('cancelDemolish', (r, b) => `The ${nameOf(b)} is spared.`);
  const upgradeSelected = () => buildingVerb('upgradeNow', (r) => `It becomes ${((BUILDING_BY_ID[r.type] || {}).name) ? 'the ' + BUILDING_BY_ID[r.type].name : 'something greater'} by your will.`);
  const repairSelected = () => buildingVerb('prioritiseRepair', (r, b) => (r.mode === 'rebuild' ? `The people will raise the ${nameOf(b)} again before anything else.` : r.mode === 'hurry' ? `The people will finish the ${nameOf(b)} before anything else.` : `The ${nameOf(b)} will be mended before anything else.`));
  function blessChoice(b) {
    if (!b) return null;
    const cat = (BUILDING_BY_ID[b.type] || {}).cat;
    for (const id of BLESS_BY_CAT[cat] || ['heal']) if (POWER_BY_ID[id] && casting.canCast(id).ok) return id;
    return null;
  }
  function blessSelected() {
    const b = selectedBuilding();
    if (!b) { toast('Select a building first.', 'warn'); return false; }
    const id = blessChoice(b);
    if (!id) { toast('You know no blessing yet: Healing Light comes first.', 'warn'); return false; }
    if (ctl.selectedPower) casting.disarm();
    return casting.cast(id, { x: b.x, y: b.y, z: b.z, entity: { kind: 'building', id: b.id } }, casting.optsFor(id));
  }

  // ── misc verbs ────────────────────────────────────────────────────────────────────────────────
  function setBrushScale(v) {
    const s = Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, Number(v) || 1));
    if (s === brush) return;
    brush = s;
    game.events.emit('ui:brush', { scale: s });
  }
  function setSummonStance(stance) {
    if (!STANCES.includes(stance)) return false;
    const was = ctl.summonStanceChosen; ctl.summonStanceChosen = true;
    if (ctl.summonStance === stance) return !was;
    ctl.summonStance = stance;
    game.events.emit('ui:stance', { stance, creatureId: null });
    return true;
  }
  function setPowerShape(shape) {
    if (typeof shape !== 'string' || !shape || ctl.powerShape === shape) return false;
    ctl.powerShape = shape;
    game.events.emit('ui:shape', { shape });
    return true;
  }
  function setPowerVariant(variant) {
    const v = typeof variant === 'string' && variant ? variant : null;
    if (ctl.powerVariant === v) return false;
    ctl.powerVariant = v;
    game.events.emit('ui:variant', { variant: v });
    return true;
  }
  function toggleGodsEye() {
    const rig = game.engine && game.engine.cameraRig;
    if (!rig || forms.isActive()) return;
    rig.mode = rig.mode === 'godseye' ? 'divine' : 'godseye';
    game.events.emit('ui:camera', { mode: rig.mode });
  }
  function hotbarSlot(i) {
    const bar = game.state && game.state.god && game.state.god.hotbar;
    const id = bar && bar[i];
    if (!id) { toast(`Hotbar slot ${i === 9 ? 0 : i + 1} is empty.`, 'info'); return false; }
    hotbarIndex = i;
    return casting.select(id);
  }
  function cycleHotbar(dir) {
    const bar = (game.state && game.state.god && game.state.god.hotbar) || [];
    for (let n = 1; n <= bar.length; n++) {
      const i = (((hotbarIndex + dir * n) % bar.length) + bar.length) % bar.length;
      // step over empty slots and powers not yet unlocked (silently: stepping is not asking)
      if (!POWER_BY_ID[bar[i]] || !casting.canCast(bar[i]).ok) continue;
      hotbarIndex = i;
      // arm only: a world-wide power (rain, a flood) waits for the cast button instead of firing as it is passed
      casting.arm(bar[i]);
      return;
    }
  }
  async function quickSave() {
    if (busySave || game.mode !== 'play') return;
    busySave = true;
    try { await game.saveToSlot('quick'); toast('Quick save written.', 'good'); }
    catch (e) { if (!e || !e.friendly) toast('The quick save failed.', 'bad'); }
    busySave = false;
  }
  async function quickLoad() {
    if (busySave) return;
    busySave = true;
    try {
      // a fallen people is being written over the quick save this very moment (menus/fate.js): let it finish, so
      // F9 cannot bring back the world from before the end; a fallen world in play is first sealed with the god as
      // they are now, so F9 cannot set the god back either (fate.settle)
      const fate = ui() && ui().menus && ui().menus.fate;
      const lock = fate && typeof fate.settle === 'function' ? fate.settle() : fate && typeof fate.pending === 'function' ? fate.pending() : null;
      if (lock) { try { await lock; } catch { /* the lock reports its own failure */ } }
      // quick load acts on the world in play: a quick save left from another world whose tale is over (the fallen
      // world before "Shepherd a new people") is not this people's, so it is not loaded (the Load screen still opens it)
      if (await quickSaveOfAnotherTale()) {
        toast('There is no quick save of this people yet. Press ' + quickSaveKeyOf(game) + ' to make one.', 'info');
        busySave = false; return;
      }
      // progress since the last save would be lost: ask first (only when there is a quick save to go back to)
      if (!(await confirmLoseProgress('quick', 'Load the quick save?'))) { busySave = false; return; }
      if (await game.loadFromSlot('quick')) toast('Quick save loaded.', 'good');
      else if (game.lastLoadError && game.lastLoadError.slot === 'quick') toast(game.lastLoadError.message, 'bad');
      else if (game.mode === 'play') toast('There is no quick save yet. Press ' + quickSaveKeyOf(game) + ' to make one.', 'info');
    } catch (e) { console.error('[controller] quick load failed', e); toast('The quick save could not be loaded.', 'bad'); }
    busySave = false;
  }
  /** Does the quick save hold another world, one whose tale is over (core/worldId.js quickSaveElsewhere)? */
  async function quickSaveOfAnotherTale() {
    const st = game.state;
    if (game.mode !== 'play' || !st || !game.save || typeof game.save.list !== 'function') return false;
    let meta = null, sealed = null;
    try { meta = (await game.save.list()).find((m) => m && String(m.slot) === 'quick') || null; } catch { meta = null; }
    if (!meta) return false;
    try { sealed = game.save.sealedWorlds ? await game.save.sealedWorlds() : null; } catch { sealed = null; }
    return quickSaveElsewhere(meta, { worldId: st.worldId, fallen: hasFallen(st) }, sealed);
  }
  /**
   * Before a load replaces a world in play that changed since it was last saved: ask. Resolves true to go on.
   * Nothing to ask (no progress to lose, no such save, no dialog service) → true.
   */
  async function confirmLoseProgress(slot, title) {
    const u = ui();
    if (game.mode !== 'play' || typeof game.hasUnsavedProgress !== 'function' || !game.hasUnsavedProgress()) return true;
    if (!u || typeof u.confirm !== 'function') return true;
    let exists = true;
    try { if (game.save && game.save.list) { const list = await game.save.list(); exists = list.some((m) => m && String(m.slot) === String(slot)); } } catch { exists = true; }
    if (!exists) return true;   // the load will only say there is nothing there
    return !!(await u.confirm({ title, text: 'Progress since your last save will be lost.', yes: 'Load', no: 'Keep playing', danger: true }));
  }
  function changeSpeed(dir) {
    const speeds = TIME.SPEEDS.filter((s) => s > 0);
    if (game.paused) { if (dir > 0) game.setPaused(false); return; }
    const i = speeds.indexOf(game.speed);
    if (dir < 0 && i <= 0) { game.setPaused(true); return; }
    game.setSpeed(speeds[Math.max(0, Math.min(speeds.length - 1, (i < 0 ? 0 : i) + dir))]);
  }
  /** Esc: put the building or road away → put the power away → shrink the large map → close panels → clear the selection → pause menu. */
  function cancel() {
    if (placement.active) { placement.cancelStep(); return; }
    if (ctl.selectedPower) { casting.disarm(); return; }
    const u = ui();
    // the enlarged map (a HUD widget, not a docked panel) shrinks back first
    const hud = u && u.hud;
    if (hud && typeof hud.isOpen === 'function' && typeof hud.toggle === 'function' && hud.isOpen('map')) { hud.toggle('map'); return; }
    if (u && u.closePanels && u.closePanels()) return;
    if (ctl.selection) { select(null); return; }
    if (u && u.openPauseMenu) u.openPauseMenu();
  }
  function panelKey(action) {
    game.events.emit('ui:hotkey', { action });
    const u = ui();
    if (!u || !u.togglePanel) return;
    for (const name of PANEL_KEYS[action]) if (!u.hasPanel || u.hasPanel(name)) { u.togglePanel(name); return; }
  }

  function hotkeys(inForm) {
    const input = game.input;
    for (let i = 0; i < 10; i++) if (input.wasPressed('slot' + (i + 1))) hotbarSlot(i);
    if (input.wasPressed('hotbarNext')) cycleHotbar(1);
    if (input.wasPressed('hotbarPrev')) cycleHotbar(-1);
    for (const action of Object.keys(PANEL_KEYS)) if (input.wasPressed(action)) panelKey(action);
    if (input.wasPressed('descend')) { if (inForm) forms.ascend(); else forms.descend(); }
    if (!inForm && input.wasPressed('godseye')) toggleGodsEye();
    if (!inForm && input.wasPressed('pause')) game.togglePause();   // in a body, Space is "climb / flap / jump"
    if (input.wasPressed('slower')) changeSpeed(-1);
    if (input.wasPressed('faster')) changeSpeed(1);
    if (input.wasPressed('brushSmaller')) setBrushScale(brush / 1.15);
    if (input.wasPressed('brushLarger')) setBrushScale(brush * 1.15);
    if (input.wasPressed('quickSave')) quickSave();
    if (input.wasPressed('quickLoad')) quickLoad();
    if (input.wasPressed('toggleHud')) { const u = ui(); if (u && u.setHudHidden) u.setHudHidden(!u.hudHidden); }
    if (input.wasPressed('cancel')) cancel();
  }

  let hoverT = 0, hoverAtX = NaN, hoverAtY = NaN;
  function updateHover(overUI, rdt) {
    const m = game.input.mouse;
    if (overUI || !game.state) { ctl.hover = null; ctl.hoverTarget = null; return; }
    const pad = game.input.device === 'gamepad';
    if (!pad && !m.inside) { ctl.hover = null; ctl.hoverTarget = null; return; }
    const a = aimPoint();
    try { ctl.hover = game.engine.pickGround(a.x, a.y) || null; } catch { ctl.hover = null; }
    // what the cursor is on (entities, trees, ground, sea): refreshed a few times a second, at once when the aim moves
    hoverT -= rdt;
    if (hoverT <= 0 || a.x !== hoverAtX || a.y !== hoverAtY) {
      hoverT = 0.15; hoverAtX = a.x; hoverAtY = a.y;
      try { ctl.hoverTarget = pickWorld(game.state, rayAt(a.x, a.y), ctl.hover); } catch { ctl.hoverTarget = null; }
    }
  }

  // the gamepad's aiming reticle (a plain element in index.html; absent in embedded test pages)
  const reticle = typeof document !== 'undefined' ? document.getElementById('pad-reticle') : null;
  let reticleOn = false;
  function showReticle(on, armed) {
    if (!reticle) return;
    if (on !== reticleOn) { reticleOn = on; reticle.classList.toggle('on', on); }
    if (on) reticle.classList.toggle('armed', !!armed);
  }

  function update(rdt) {
    const canvas = game.canvas;
    if (game.mode !== 'play' || !game.state) {
      // menu: the controller sleeps and the camera drifts on its own
      ctl.hover = null;
      const rig = game.engine && game.engine.cameraRig;
      if (rig && rig.mode !== 'cinematic') { forms.reset(); try { if (rig.follow && rig.mode === 'follow') rig.follow(null); } catch { /* ignore */ } rig.mode = 'cinematic'; }
      if (canvas && canvas.style.cursor) canvas.style.cursor = '';
      ctl.hoverTarget = null;
      showReticle(false);
      return;
    }
    const u = ui();
    const blocked = !!(u && u.isModalOpen && u.isModalOpen());
    const overUI = blocked || !!(u && u.isPointerOverUI && u.isPointerOverUI());
    const m = game.input.mouse;

    // the body moves in real time even while a dialog is up (it just receives no input)
    const inForm = forms.update(rdt, !blocked);
    ctl.inForm = inForm;
    if (blocked) { ctl.hover = null; ctl.hoverTarget = null; casting.stopChannel(); showReticle(false); return; }

    const rig = game.engine && game.engine.cameraRig;
    if (rig && rig.mode === 'cinematic') rig.mode = 'divine';
    const pad = game.input.device === 'gamepad';
    // Alt / Ctrl + wheel turns the building being placed; the camera must not zoom on it too
    if (placement.active && m.wheel && (m.wheelMod & 3) && placement.kind === 'building') { placement.rotate(m.wheel > 0 ? 1 : -1, true); m.wheel = 0; }
    const dragging = camera.update(rdt, inForm ? 'form' : 'divine', pad ? null : ctl.hover);
    updateHover(overUI && !pad, rdt);
    showReticle(pad, ctl.selectedPower);
    hotkeys(inForm);
    if (game.mode !== 'play' || !game.state) return; // a hotkey may have loaded a save or opened a menu

    // left button / pad A: the building or road being placed, else the armed power, else selection
    const usable = pad ? true : !overUI;
    if (inForm && placement.active) placement.end();
    const placed = placement.update(rdt, usable, pad);
    if (placed) m.clicked &= ~3;
    const consumed = placed || casting.update(rdt, usable, inForm);
    if (!ctl.selectedPower && !consumed) {
      if ((m.clicked & 1) && !overUI) clickSelect();
      else if (pad && !inForm && game.input.wasPressed('padCast')) clickSelect();
    }
    // right click (not a drag) / pad X: put the power away, or command the selected creature
    if ((m.clicked & 2) && !overUI) { if (ctl.selectedPower) casting.disarm(); else clickOrder(); }
    else if (pad && !inForm && game.input.wasPressed('padOrder')) clickOrder();

    // drop a selection whose subject is gone
    selCheckT -= rdt;
    if (selCheckT <= 0) {
      selCheckT = 0.4;
      if (ctl.selection) { const e = selectedEntity(); if (!e || (e.alive === false && ctl.selection.kind !== 'person')) select(null); }
    }
    if (canvas) {
      const t = ctl.hoverTarget;
      const cur = (m.buttons & 6) && dragging ? 'grabbing' : placement.active ? (placement.ok ? 'copy' : 'not-allowed') : ctl.selectedPower ? 'crosshair' : t && SELECTABLE[t.kind] && !inForm ? 'pointer' : '';
      if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
    }
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────────────────────────
  game.events.on('state:replaced', () => {
    casting.stopChannel();
    if (ctl.selectedPower) { ctl.selectedPower = null; game.events.emit('ui:powerSelected', { powerId: null }); }
    select(null);
    forms.reset();
    hotbarIndex = -1;
  });
  game.events.on('game:mode', (p) => {
    const rig = game.engine && game.engine.cameraRig;
    casting.disarm();
    select(null);
    if (!rig) return;
    if (game.mode === 'play') {
      rig.mode = 'divine';
      // open on the people's first hearth
      const c = game.state && game.state.civ && game.state.civ.center;
      const cam = p && p.reason === 'load' ? p.camera : null;
      const ok = cam && [cam.x, cam.z, cam.yaw, cam.pitch, cam.dist].every(Number.isFinite);
      // a loaded world opens exactly where the god was looking (in a body the follow camera takes over anyway)
      if (ok && rig.flyTo && !(game.state && game.state.god && game.state.god.form)) { try { rig.flyTo({ x: cam.x, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }, 0); } catch { /* ignore */ } }
      else if (c && rig.flyTo && p && (p.reason === 'new' || p.reason === 'load')) { try { rig.flyTo({ x: c.x, z: c.z, dist: 340, pitch: 0.72 }, 0); } catch { /* ignore */ } }
    } else rig.mode = 'cinematic';
  });

  Object.assign(ctl, {
    select, selectedEntity,
    beginPlacement: (type) => placement.begin(type), beginRoad: () => placement.beginRoad(), endPlacement: () => placement.end(),
    demolishSelected, spareSelected, upgradeSelected, repairSelected, blessSelected, blessChoice,
    descend: (formId) => forms.descend(formId),
    ascend: () => forms.ascend(),
    setStance, setSummonStance, setPowerShape, setPowerVariant, possessSelected, banishSelected, orderSelected,
    pickAt,
    setBrushScale, toggleGodsEye, hotbarSlot, quickSave, quickLoad, cancel, confirmLoseProgress,
    shapeChoices: (id) => POWER_SHAPES[id] || null,
    variantChoices: (id) => POWER_VARIANTS[id] || null,
    isChannelling: () => casting.isChannelling(),
    update,
  });
  return ctl;
}
