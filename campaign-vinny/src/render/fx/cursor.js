// FX · world-space UI: the targeting cursor draped on the terrain under the pointer, the selection ring under the
// selected entity, and creature order markers. Reads the controller defensively (it may be a stub).
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { DOMAINS } from '../../sim/data/gods.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { CREATURES } from '../../sim/data/creatures.js';
import { STYLE } from './decals.js';
import { clamp, fin, linearRgb, rgb } from './common.js';

const DOMAIN_RGB = {};
for (const d of DOMAINS) DOMAIN_RGB[d.id] = rgb(d.color);
const CREATURE_BY_ID = Object.fromEntries(CREATURES.map((c) => [c.id, c]));
const WHITE = [1, 0.95, 0.85];
const STATE_LIST = { person: 'people', building: 'buildings', creature: 'creatures', fauna: 'fauna', rival: 'rivals', hazard: 'hazards', prayer: 'prayers' };

export function createCursor(F) {
  const game = F.game;
  const cur = F.decals.acquire(STYLE.CURSOR, 23);
  const sel = F.decals.acquire(STYLE.SELECT, 22);
  // the edge marker (a ring wider than the view shows where its reach runs on past the frame) and the Trident's wound
  const edgeM = F.decals.acquire(STYLE.CURSOR, 23);
  const path = F.decals.acquire(STYLE.PATH, 23);
  let curA = 0, pulse = 0, lastX = 0, lastZ = 0, lastR = 10, lastMode = 0;
  const lastCol = [1, 1, 1];
  // danger read (POWER_BY_ID danger and sim.api.powerFootprint), asked a few times a second, not every frame
  let dng = 0, dngT = 0, fpT = 0, fpKey = '', fp = null, edgeA = 0, pathA = 0;
  const RED = [2.1, 0.3, 0.2];
  const pathSeg = { ax: 0, az: 0, bx: 0, bz: 0, w: 0 };
  let selKind = null, selId = null, selObj = null, selA = 0, selRetry = 0;
  const tmp = [1, 1, 1];

  /** world metres covered by one pixel at distance d */
  function pixel(d) {
    const cam = F.engine.camera;
    return (d * 2 * Math.tan(((cam && cam.fov) || 50) * Math.PI / 360)) / Math.max(200, F.viewHeight());
  }
  function resolve(kind, id) {
    const api = game.sim && game.sim.api;
    if (api && api.getById) { try { const e = api.getById(kind, id); if (e) return e; } catch (e) { /* fall through */ } }
    const list = game.state[STATE_LIST[kind]];
    if (list) for (let i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  function updateCursor(dt) {
    const ctl = game.controller;
    const pid = ctl && ctl.selectedPower;
    const def = pid ? POWER_BY_ID[pid] : null;
    const hover = ctl && ctl.hover;
    let show = !!(def && def.target !== 'none' && hover && hover.x === hover.x && hover.z === hover.z && game.mode !== 'menu');
    if (show && game.ui && game.ui.isPointerOverUI) { try { if (game.ui.isPointerOverUI()) show = false; } catch (e) { /* ui not ready */ } }
    if (show) {
      const api = game.sim && game.sim.api;
      let radius = def.radius || 0;
      if (api && api.powerRadius) { try { radius = fin(api.powerRadius(pid), radius); } catch (e) { /* keep the table value */ } }
      radius *= clamp(fin(ctl.brushScale, 1), 0.1, 10);
      const x = hover.x, z = hover.z, d = F.dist(x, fin(hover.y, F.sy(x, z)), z), px = pixel(d);
      lastMode = def.target === 'unit' ? 1 : def.mode === 'channel' ? 2 : 0;
      // powers with no area get a marker of constant on-screen size
      lastR = radius > 0.5 ? radius : clamp(px * (lastMode === 1 ? 26 : 20), 1.6, 40);
      lastX = x; lastZ = z;
      const c = DOMAIN_RGB[def.domain] || WHITE;
      lastCol[0] = c[0]; lastCol[1] = c[1]; lastCol[2] = c[2];
      // a power that can end the people burns red; brighter and quicker where it would (the footprint's honest read)
      let want = def.danger === 'city' || def.worldEnder ? 0.6 : 0;
      fpT -= dt;
      const key = pid + '|' + Math.round(x) + ',' + Math.round(z);
      if (api && api.powerFootprint && fpT <= 0 && (key !== fpKey || fpT < -0.3)) {
        fpT = 0.2; fpKey = key;
        try { fp = api.powerFootprint(pid, x, z); } catch (e) { fp = null; }
      }
      if (fp && fp.powerId !== pid) fp = null;
      if (fp && fp.lethal) want = 1;
      dngT = want;
      // the Trident's wound: from the nearest shore to the strike, as wide as the sea that follows it
      if (fp && fp.path && pid === 'sig_poseidon' && Number.isFinite(fp.path.ax + fp.path.az + fp.path.bx + fp.path.bz)) {
        pathSeg.ax = fp.path.ax; pathSeg.az = fp.path.az; pathSeg.bx = x; pathSeg.bz = z; pathSeg.w = Math.max(4, fin(fp.path.w, 20));
      } else pathSeg.w = 0;
    } else { dngT = 0; pathSeg.w = 0; }
    dng += (dngT - dng) * Math.min(1, dt * 8);
    curA += ((show ? 1 : 0) - curA) * Math.min(1, dt * 14);
    pulse = Math.max(0, pulse - dt * 2.4);
    if (curA < 0.01) { cur.alpha(0); if (cur.mesh) cur.mesh.visible = false; hideExtras(); return; }
    const R = lastR / 0.965;
    const d = F.dist(lastX, F.sy(lastX, lastZ), lastZ), px = pixel(d);
    // in a body (the low follow camera) the ring is seen at a glancing angle over bright ground: thicker, darker-edged
    const rig = F.engine.cameraRig, low = rig && rig.mode === 'follow' ? 1 : 0;
    const wet = F.wet(lastX, lastZ);
    cur.place(lastX, lastZ, R, F.lift(lastX, lastZ) + (wet ? 0.7 : 0.08) + low * 0.12);
    const boost = 1.15 + 0.5 * pulse + 0.35 * low;
    const k = clamp(dng, 0, 1), cr = lastCol[0] + (RED[0] - lastCol[0]) * k, cg = lastCol[1] + (RED[1] - lastCol[1]) * k, cb = lastCol[2] + (RED[2] - lastCol[2]) * k;
    cur.color(cr * boost + 0.08, cg * boost + 0.08, cb * boost + 0.08);
    cur.color2(low, clamp((dng - 0.6) / 0.4, 0, 1) * 0.7 + Math.min(dng, 0.6) * 0.5, 0);
    cur.params(lastMode, clamp((px * (1.7 + 1.1 * low)) / R, 0.007, 0.09), wet ? 1 : 0, pulse);
    cur.alpha(curA);
    updateEdge(R, d, px, cr, cg, cb, low, dt);
    updatePath(cr, cg, cb, low, dt);
  }
  function hideExtras() {
    edgeA = 0; pathA = 0;
    edgeM.alpha(0); if (edgeM.mesh) edgeM.mesh.visible = false;
    path.alpha(0); if (path.mesh) path.mesh.visible = false;
  }
  /** Is the ring's rim anywhere in the frame? (12 points round it, at the ground) */
  function rimInView(R) {
    const eng = F.engine; if (!eng.worldToScreen) return true;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = lastX + Math.cos(a) * R * 0.965, z = lastZ + Math.sin(a) * R * 0.965;
      const p = eng.worldToScreen(x, F.sy(x, z), z);
      if (p && p.visible) return true;
    }
    return false;
  }
  function updateEdge(R, d, px, cr, cg, cb, low, dt) {
    // when the reach is wider than the view, a marker of view size round the cursor says so: its chevrons point out
    // toward the rim beyond the frame
    const view = px * Math.min(F.viewHeight(), 4000) * 0.36;
    const want = R > view * 1.15 && !rimInView(R) ? 1 : 0;
    edgeA += (want - edgeA) * Math.min(1, dt * 8);
    if (edgeA < 0.01) { edgeM.alpha(0); if (edgeM.mesh) edgeM.mesh.visible = false; return; }
    const r = Math.max(4, view);
    edgeM.place(lastX, lastZ, r, F.lift(lastX, lastZ) + (F.wet(lastX, lastZ) ? 0.7 : 0.1));
    edgeM.color(cr * 1.2 + 0.1, cg * 1.2 + 0.1, cb * 1.2 + 0.1);
    edgeM.color2(low, 0, 0);
    edgeM.params(3, clamp((px * 1.6) / r, 0.007, 0.07), 0, 0);
    edgeM.alpha(curA * edgeA * 0.85);
  }
  function updatePath(cr, cg, cb, low, dt) {
    const on = pathSeg.w > 0;
    pathA += ((on ? 1 : 0) - pathA) * Math.min(1, dt * 10);
    if (!on && pathA < 0.01) { path.alpha(0); if (path.mesh) path.mesh.visible = false; return; }
    if (!on) { path.alpha(curA * pathA); return; }
    const mx = (pathSeg.ax + pathSeg.bx) / 2, mz = (pathSeg.az + pathSeg.bz) / 2;
    const half = Math.hypot(pathSeg.bx - pathSeg.ax, pathSeg.bz - pathSeg.az) / 2, Rp = half + pathSeg.w + 6;
    // the disc is quantised a little so the drape is not redone for every pixel the cursor moves
    const q = Math.max(2, Rp * 0.02), qx = Math.round(mx / q) * q, qz = Math.round(mz / q) * q, qR = Math.ceil(Rp / q) * q;
    path.place(qx, qz, qR, F.lift(qx, qz) + 0.25);
    // the wound may run hundreds of metres over folded land: drawn over the scene rather than sunk into the hills
    path.overlay(qR > 90);
    path.params((pathSeg.ax - qx) / qR, (pathSeg.az - qz) / qR, (pathSeg.bx - qx) / qR, (pathSeg.bz - qz) / qR);
    path.u.uRot.value = pathSeg.w / qR;
    path.color(cr * 1.1 + 0.05, cg * 1.1 + 0.05, cb * 1.1 + 0.05);
    path.color2(low, 0, 0);
    path.alpha(curA * pathA * 0.9);
  }

  function updateSelection(dt) {
    const ctl = game.controller, s = ctl && ctl.selection;
    const kind = s ? s.kind : null, id = s ? s.id : null;
    if (kind !== selKind || id !== selId) { selKind = kind; selId = id; selObj = kind ? resolve(kind, id) : null; selRetry = 1; }
    else if (selKind && (selRetry -= dt) <= 0) { selRetry = 1; const e = resolve(selKind, selId); selObj = e; }   // notice removals
    const e = selObj;
    const ok = !!(e && e.id === selId && e.x === e.x && e.z === e.z && game.mode !== 'menu');
    selA += ((ok ? 1 : 0) - selA) * Math.min(1, dt * 12);
    if (!ok || selA < 0.01) { sel.alpha(0); if (sel.mesh) sel.mesh.visible = false; return; }
    let R = 1.3, rect = 0, hx = 0, hz = 0, rot = 0;
    let c = WHITE;
    if (selKind === 'building') {
      const def = BUILDING_BY_ID[e.type];
      if (def && def.shape === 'ring') R = fin(e.data && e.data.radius, 100) / 0.9;
      else if (def) {
        const w = Math.max(def.w, 3) * 0.5 + 1.2, dd = Math.max(def.d, 3) * 0.5 + 1.2;
        R = Math.hypot(w, dd) * 1.12; rect = 1; hx = w / R; hz = dd / R; rot = e.rot || 0;
      }
    } else if (selKind === 'creature') {
      const def = CREATURE_BY_ID[e.type];
      R = Math.max(1.8, (def ? def.height : 3) * fin(e.scale, 1) * 0.62);
      if (def && (def.glow || def.accent)) c = linearRgb(def.glow || def.accent, tmp);
    } else if (selKind === 'rival') R = 60;
    else if (selKind === 'hazard') R = Math.max(4, fin(e.r, 20));
    else if (selKind === 'fauna') R = 1.2;
    const d = F.dist(e.x, F.sy(e.x, e.z), e.z), px = pixel(d);
    // never let the ring shrink below a readable size on screen
    if (!rect) R = Math.max(R, px * 9);
    sel.place(e.x, e.z, R, F.lift(e.x, e.z) + (F.wet(e.x, e.z) ? 0.6 : 0.06));
    sel.color(c[0] * 1.5 + 0.25, c[1] * 1.5 + 0.25, c[2] * 1.5 + 0.2);
    sel.params(rect, hx, hz, clamp((px * 1.5) / R, 0.008, 0.09));
    sel.u.uRot.value = rot;
    sel.alpha(selA);
  }

  return {
    update() { updateCursor(F.rdt); updateSelection(F.rdt); },
    /** a cast just landed: kick the ring */
    castPulse(powerId) { const ctl = game.controller; if (ctl && ctl.selectedPower === powerId) pulse = 1; },
    reset() { selKind = null; selId = null; selObj = null; selA = 0; curA = 0; dng = 0; fp = null; fpKey = ''; pathSeg.w = 0; hideExtras(); },
  };
}
