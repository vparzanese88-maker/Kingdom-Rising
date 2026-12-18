// PLACEMENT — the god's hand on the city map: where a building of the Divine Plans palette, or a road, shall go.
// Owner: ui-core (feature: build & manage). Read by the ghost renderer (src/render/placement.js) and the HUD.
//
// createPlacement(game, ctl) → placement, exposed as game.controller.placement:
//   active        bool — a building or the road tool is in the god's hand
//   kind          'building' | 'road' | null
//   type          building type id (kind 'building')
//   rot           heading in radians (three.js rotation.y) the building will be turned to
//   raiseToggle   bool — the HUD's "Raise by divine will" toggle; raise = raiseToggle || Shift held (placeRaise)
//   raise         bool — this click raises (complete at once, free) instead of ordaining (the city builds it)
//   x, y, z       where the footprint is (snapped to whole paces; a ring wall: the city centre) · valid: a point is set
//   w, d, h       footprint and height of the type (road: width 6)          ring: radius of a ring wall | 0
//   ok, reason    can it stand there (canPlace / canLayRoad), and if not, why — a sentence for the player
//   road          {ax, az} the first end of the road being drawn | null       bx, bz, len: the second end, snapped
//   seq           bumps whenever any of the above changes (renderers / HUD compare it)
//   begin(type) · beginRoad() · end() · rotate(steps = 1) · setRaise(on) · update(rdt, usable, pad) → bool (consumed the click)
//   cancelStep() → bool  (Esc: the road's first end, else the whole tool)
// Events: 'ui:placement' {active, kind, type, raise} on begin / end / mode change
//         'ui:placed' {kind, type, raise, ok, id, x, z} after every placing click (ok false: reason)
// The god's hand costs nothing and never waits: no cooldown, no mana. The city pays for what it is asked to build.
// The verdict is the city's own (canPlace / canLayRoad: no road through a building, no building on the god's roads,
// no second road over the same ground), so the ghost is red with the city's reason wherever the click would fail.
import { BUILDING_BY_ID } from '../sim/data/buildings.js';
import { heightAt } from '../sim/world.js';
import { PEOPLE_GONE, buildingAt } from './planRules.js';

const STEP = Math.PI / 4;        // R: an eighth of a turn
const FINE = Math.PI / 12;       // Alt / Ctrl + wheel: 15°
const RECHECK = 0.1;             // canPlace at most ten times a second
const ROAD_W = 6;

export function createPlacement(game, ctl) {
  const P = {
    active: false, kind: null, type: null, rot: 0, raiseToggle: false, raise: false,
    x: 0, y: 0, z: 0, valid: false, w: 0, d: 0, h: 0, ring: 0, ok: false, reason: '',
    road: null, bx: 0, bz: 0, len: 0, seq: 0,
  };
  let userRot = 0, faceRot = 0, checkT = 0, lastKey = '', autoFace = true;
  const api = () => (game.sim && game.sim.api) || {};
  const toast = (text, kind) => { if (game.ui && game.ui.toast) game.ui.toast(text, kind); };
  const announce = () => { P.seq++; game.events.emit('ui:placement', { active: P.active, kind: P.kind, type: P.type, raise: P.raise }); };

  function begin(type) {
    const def = BUILDING_BY_ID[type];
    if (!def || def.cat === 'divine') return false;
    const can = api().canPlace ? api().canPlace(type) : { ok: false, reason: 'The city cannot hear you.' };
    if (!can.ok) { toast(can.reason || `The ${def.name} cannot be built yet.`, 'warn'); return false; }
    if (ctl.selectedPower && ctl.selectPower) ctl.selectPower(null);
    if (P.kind !== 'building' || P.type !== type) { userRot = 0; autoFace = true; }
    Object.assign(P, { active: true, kind: 'building', type, road: null, ring: def.shape === 'ring' ? 1 : 0, w: def.shape === 'linear' ? ROAD_W : def.w, d: def.shape === 'linear' ? ROAD_W : def.d, h: def.h || 4, valid: false, ok: false, reason: '' });
    lastKey = ''; checkT = 0;
    announce();
    return true;
  }
  function beginRoad() {
    const st = game.state;
    if (st && st.civ && st.civ.alive === false) { toast(PEOPLE_GONE.road, 'warn'); return false; }
    if (ctl.selectedPower && ctl.selectPower) ctl.selectPower(null);
    Object.assign(P, { active: true, kind: 'road', type: null, road: null, ring: 0, w: ROAD_W, d: ROAD_W, h: 0, valid: false, ok: false, reason: 'Click where the road begins.' });
    lastKey = ''; checkT = 0;
    announce();
    return true;
  }
  function end() {
    if (!P.active) return false;
    Object.assign(P, { active: false, kind: null, type: null, road: null, valid: false, ok: false, reason: '' });
    announce();
    return true;
  }
  /** Esc: drop the road's first end, else put the tool away. */
  function cancelStep() {
    if (!P.active) return false;
    if (P.kind === 'road' && P.road) { P.road = null; P.reason = 'Click where the road begins.'; lastKey = ''; P.seq++; return true; }
    return end();
  }
  function rotate(steps = 1, fine = false) {
    if (!P.active || P.kind !== 'building' || P.ring) return;
    // the first turn starts from the way it faced the hearth; from then on it keeps the god's turn wherever it goes
    if (autoFace) { userRot = faceRot; autoFace = false; }
    userRot = (userRot + steps * (fine ? FINE : STEP)) % (Math.PI * 2);
    lastKey = ''; checkT = 0;
  }
  function setRaise(on) {
    const v = !!on;
    if (P.raiseToggle === v) return;
    P.raiseToggle = v;
    refreshRaise(true);
  }
  function refreshRaise(force) {
    const r = P.raiseToggle || !!(game.input && game.input.isDown && game.input.isDown('placeRaise'));
    if (r !== P.raise || force) { P.raise = r; announce(); }
  }

  /** Re-check the ground under the cursor (throttled; at once when the spot or the turn changes). */
  function check(rdt) {
    const hit = ctl.hover;
    const A = api(), st = game.state;
    if (!hit || !st || !Number.isFinite(hit.x)) { if (P.valid) { P.valid = false; P.seq++; } return; }
    let x = Math.round(hit.x), z = Math.round(hit.z);
    if (P.kind === 'building') {
      const c = st.civ && st.civ.center;
      // a new building faces the hearth unless the god has turned it; R / the wheel turn it from there
      if (c) { const f = Math.atan2(c.x - x, c.z - z); faceRot = Math.round(f / FINE) * FINE; }
      P.rot = autoFace ? faceRot : userRot;
      const key = `${x},${z},${P.rot.toFixed(3)}`;
      checkT -= rdt;
      if (key === lastKey && checkT > 0) return;
      if (key !== lastKey && checkT > 0 && P.valid) {
        // follow the cursor at once, re-judge it a moment later
        P.x = x; P.z = z; P.y = groundY(st, x, z, hit); P.seq++;
        return;
      }
      checkT = RECHECK; lastKey = key;
      const r = A.canPlace ? A.canPlace(P.type, x, z, P.rot) : { ok: false, reason: 'The city cannot hear you.' };
      if (r.ring) { x = r.x; z = r.z; P.ring = r.ring; P.rot = 0; }
      P.x = Number.isFinite(r.x) ? r.x : x; P.z = Number.isFinite(r.z) ? r.z : z; P.y = groundY(st, P.x, P.z, hit);
      P.ok = !!r.ok; P.reason = r.ok ? '' : r.reason || 'It cannot stand there.';
      P.valid = true; P.seq++;
      return;
    }
    // road tool: snap to road ends; with a first end set, judge the whole stretch
    const s = A.snapRoad ? A.snapRoad(x, z) : { x, z };
    const key = `${s.x},${s.z},${P.road ? P.road.ax + ':' + P.road.az : '-'}`;
    checkT -= rdt;
    if (key === lastKey && checkT > 0) return;
    checkT = RECHECK; lastKey = key;
    P.x = s.x; P.z = s.z; P.y = groundY(st, s.x, s.z, hit); P.valid = true;
    if (!P.road) {
      // a road cannot begin inside a building (the city would refuse the whole road): red before the first click
      const inside = buildingAt(st, s.x, s.z);
      P.ok = !inside; P.len = 0;
      P.reason = inside ? `Begin the road beside the ${inside.ruin ? 'ruins of the ' + inside.name : inside.name}, not inside it.` : s.snapped ? 'Click to begin the road here, joined to the road.' : 'Click where the road begins.';
    }
    else {
      const r = A.canLayRoad ? A.canLayRoad(P.road.ax, P.road.az, s.x, s.z) : { ok: false, reason: 'The city cannot hear you.' };
      P.bx = Number.isFinite(r.bx) ? r.bx : s.x; P.bz = Number.isFinite(r.bz) ? r.bz : s.z; P.len = Number.isFinite(r.len) ? r.len : Math.hypot(s.x - P.road.ax, s.z - P.road.az);
      P.ok = !!r.ok; P.reason = r.ok ? '' : r.reason || 'No road can run there.';
      if (!r.ok && P.len < 6) P.reason = 'Draw the road out from where it begins; right-click or Esc to start again.';
    }
    P.seq++;
  }
  function groundY(st, x, z, hit) {
    try { return Math.max(heightAt(st.world, x, z), st.world.seaLevel); } catch { return hit && Number.isFinite(hit.y) ? hit.y : 0; }
  }

  function place() {
    const A = api();
    if (!P.valid) return false;
    if (P.kind === 'building') {
      const def = BUILDING_BY_ID[P.type];
      const fn = P.raise ? A.raiseBuilding : A.ordainBuilding;
      const res = fn ? fn(P.type, P.x, P.z, P.rot) : { ok: false, reason: 'The city cannot hear you.' };
      game.events.emit('ui:placed', { kind: 'building', type: P.type, raise: P.raise, ok: !!res.ok, id: res.id, reason: res.reason, x: P.x, z: P.z });
      if (!res.ok) { toast(res.reason || `The ${def.name} cannot stand there.`, 'warn'); return true; }
      toast(P.raise ? `The ${def.name} rises by your will.` : `The ${def.name} is ordained: the people will build it first.`, P.raise ? 'divine' : 'good');
      lastKey = ''; checkT = 0;
      // a type the city may have only so many of puts itself away once the last is placed
      if (A.canPlace && !A.canPlace(P.type).ok) end();
      return true;
    }
    if (!P.road) {
      const inside = buildingAt(game.state, P.x, P.z);
      if (inside) { toast(`Begin the road beside the ${inside.name}, not inside it.`, 'warn'); return true; }
      P.road = { ax: P.x, az: P.z }; lastKey = ''; checkT = 0; P.seq++; return true;
    }
    const res = A.layRoad ? A.layRoad(P.road.ax, P.road.az, P.x, P.z, { raise: P.raise }) : { ok: false, reason: 'The city cannot hear you.' };
    game.events.emit('ui:placed', { kind: 'road', raise: P.raise, ok: !!res.ok, id: res.id, reason: res.reason, x: P.x, z: P.z });
    if (!res.ok) { toast(res.reason || 'No road can run there.', 'warn'); return true; }
    toast(P.raise ? 'The road is laid by your will.' : 'The road is ordained: builders will pave it a stretch at a time.', P.raise ? 'divine' : 'good');
    // chain: the next stretch starts where this one ended
    P.road = { ax: P.bx || P.x, az: P.bz || P.z };
    lastKey = ''; checkT = 0; P.seq++;
    return true;
  }

  /**
   * Once a frame from the controller, before the camera reads the wheel. usable: the pointer is over the world (or
   * the pad is in use). Returns true when the placement tool took the click, so nothing else (selection) does.
   */
  function update(rdt, usable, pad) {
    if (!P.active) return false;
    const input = game.input, m = input.mouse;   // (Alt / Ctrl + wheel is turned into rotate() by the controller before the camera sees it)
    refreshRaise(false);
    if (input.wasPressed('rotatePlacement')) rotate(input.isDown('placeRaise') ? -1 : 1);
    if (pad && input.wasPressed('brushSmaller')) rotate(-1);
    if (pad && input.wasPressed('brushLarger')) rotate(1);
    if (pad && input.wasPressed('padOrder')) setRaise(!P.raiseToggle);
    check(rdt);
    let took = false;
    if (usable && ((m.clicked & 1) || (pad && input.wasPressed('padCast')))) { place(); took = true; }
    if (usable && (m.clicked & 2)) { if (!cancelStep()) end(); took = true; }
    return took;
  }

  game.events.on('ui:powerSelected', (p) => { if (p && p.powerId) end(); });
  game.events.on('state:replaced', () => { end(); userRot = 0; autoFace = true; });

  return Object.assign(P, { begin, beginRoad, end, cancelStep, rotate, setRaise, update, placeNow: place });
}
