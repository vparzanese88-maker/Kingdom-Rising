// MINIMAP — a 2D canvas map of the island: hillshaded terrain, sea depth, forests, fertile ground, roads,
// buildings, rival towns, creatures, hazards, prayers, the god's animal form and the camera's ground footprint.
// The terrain layer is cached in an offscreen canvas and re-rendered (throttled) only when the land, sea or
// forests change; the moving overlay is redrawn about five times a second. Click or drag to move the camera.
// Markers differ by SHAPE as well as colour (guard ▲, roam ●, ravage ◆, prayer ✦ ring, rival town ◇). Owner: hud.
import { WORLD } from '../../sim/world.js';
import { BUILDING_BY_ID } from '../../sim/data/buildings.js';
import { PEOPLE_BY_ID } from '../../sim/data/peoples.js';
import { icon } from '../icons.js';
import { el, ico, esc, num, clamp, tipHtml, keyOf, flyTo, setting } from './util.js';

const SIZES = { small: 212, large: 400 };
const BASE_MIN_INTERVAL = 0.8;   // seconds between terrain re-renders
const OVERLAY_INTERVAL = 0.2;    // seconds between overlay redraws
const TREE_BIN = 3;              // tree density bins are 3 × 3 height cells (24 m)
const HAZARD_COLOR = {
  fire: '#ff8a3a', lava: '#ff5a1a', firestorm: '#ff8a3a', volcano: '#ff5a1a', meteor: '#ffb35a', sunray: '#ffd45a', sunbeam: '#ffd45a',
  wave: '#59d0ff', whirlpool: '#59d0ff', flood: '#59d0ff', deluge: '#59d0ff', spring: '#7fe0d8',
  blessing: '#9be27a', aegis: '#cfe3ff', tornado: '#c9d4e6', quake: '#c9a36a', judgement: '#9cc7ff',
  miasma: '#a8c24a', curse: '#9a7dff', terror: '#9a7dff', petrify: '#b9b4a8', chasm: '#9a7dff', gate: '#9a7dff', hunt: '#bfe8d0', worldend: '#ff4a3a',
};

/**
 * How much of a land cell the map paints as fresh volcanic rock (0..1): barren ground (fertility ~0) on a volcano the god
 * woke (`v` = 0..1, from world.volcanoes), above the beach. e = metres above the sea, f = fertility. Elsewhere the map
 * is painted exactly as before (natural barren highlands stay dry ochre fading into grey rock). Without it a new
 * volcanic island read as a pale sandbank. Exported for tests.
 */
export function basaltShare(e, f, v) {
  if (!(v > 0)) return 0;
  const s = v * (1 - clamp((f - 0.03) / 0.12, 0, 1)) * clamp((e - 2.5) / 4, 0, 1);
  return s * s * (3 - 2 * s);
}
/** Hillshade factor, light from the north-west, at most `hi` (fresh basalt is not burnt out to cream on its lit side). */
export function hillShade(dx, dz, hi = 1.4) {
  return clamp(0.92 + (dx * 0.62 + dz * 0.62) * 0.9, 0.5, hi);
}
/** Fill `out` (GRID² weights) with how much each cell lies on a remembered volcano: 1 on the cone, fading past it. */
export function volcanoMask(world, out) {
  out.fill(0);
  const vs = world && world.volcanoes;
  if (!vs || !vs.length) return false;
  const G = WORLD.GRID, C = WORLD.CELL, HALF = WORLD.HALF;
  for (const v of vs) {
    const R = num(v.r) * 1.25, cx = (num(v.x) + HALF) / C, cz = (num(v.z) + HALF) / C, rr = R / C;
    if (!(R > 0)) continue;
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(G - 1, Math.ceil(cx + rr));
    const z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(G - 1, Math.ceil(cz + rr));
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const d = Math.hypot(ix - cx, iz - cz) * C / num(v.r);
      const wgt = d <= 1.05 ? 1 : 1 - clamp((d - 1.05) / 0.2, 0, 1);
      const i = iz * G + ix;
      if (wgt > out[i]) out[i] = wgt;
    }
  }
  return true;
}

export function createMinimap(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let size = 'small', collapsed = false;
  let baseDirty = true, baseAge = 1e9, overlayAge = 1e9, footprint = null, footprintAge = 1e9, footprintSig = '';
  let dragging = false;

  const canvas = el('canvas.eoh-map-canvas', { role: 'img', 'aria-label': 'Map of the island. Click to move the view.' });
  const g = canvas.getContext('2d');
  const base = document.createElement('canvas');
  base.width = base.height = WORLD.GRID;
  const bg = base.getContext('2d');
  let img = null;
  let treeBins = null;
  let volc = null;

  const chev = el('span.eoh-ico', { html: icon('ui:chevron-up', 14), 'aria-hidden': 'true' });
  const sizeBtn = el('button.eoh-btn.eoh-map-size', { type: 'button', 'aria-label': 'Larger map', onclick: (e) => { e.stopPropagation(); toggleSize(); } }, ico('ui:expand', 13));
  const headBtn = el('button.eoh-side-head', { type: 'button', 'aria-expanded': 'true', onclick: () => toggleCollapsed() }, ico('ui:map', 16), el('span.eoh-side-title', 'Map'), chev);
  const node = el('section.eoh-side.eoh-map', { 'aria-label': 'Map', dataset: { size } }, el('div.eoh-map-headrow', headBtn, sizeBtn), el('div.eoh-map-frame', canvas));
  ctx.tip(sizeBtn, () => tipHtml(size === 'small' ? 'Larger map' : 'Smaller map', `Key: ${esc(keyOf(game, 'panelMap', 'M'))}`, ''));
  ctx.tip(headBtn, () => tipHtml('Map', 'Click or drag on the map to move your gaze', '<div class="eoh-legend"><span><i class="lg-b"></i>your buildings</span><span><i class="lg-r"></i>rival town</span><span><i class="lg-g"></i>creature on guard</span><span><i class="lg-o"></i>roaming</span><span><i class="lg-x"></i>ravaging</span><span><i class="lg-p"></i>prayer</span><span><i class="lg-h"></i>divine or natural hazard</span><span><i class="lg-c"></i>what you see</span></div>'));

  // ── terrain layer ─────────────────────────────────────────────────────────────────────────────
  function binTrees(world) {
    const n = Math.ceil(WORLD.GRID / TREE_BIN);
    if (!treeBins || treeBins.length !== n * n) treeBins = new Uint8Array(n * n); else treeBins.fill(0);
    const trees = world.trees || [];
    const k = 1 / (WORLD.CELL * TREE_BIN);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (t.state !== 0 && t.state !== 1) continue;
      const bx = ((t.x + WORLD.HALF) * k) | 0, bz = ((t.z + WORLD.HALF) * k) | 0;
      if (bx < 0 || bz < 0 || bx >= n || bz >= n) continue;
      const j = bz * n + bx;
      if (treeBins[j] < 255) treeBins[j]++;
    }
    return n;
  }
  function renderBase() {
    const st = S();
    if (!st || !st.world || !st.world.height) return;
    const w = st.world, G = WORLD.GRID, H = w.height, F = w.fertility, sea = num(w.seaLevel);
    if (!img) img = bg.createImageData(G, G);
    const d = img.data;
    const nb = binTrees(w);
    const snowCover = clamp(num(st.weather && st.weather.snowCover), 0, 1);
    if (!volc) volc = new Float32Array(G * G);
    const hasVolc = volcanoMask(w, volc);
    for (let iz = 0; iz < G; iz++) {
      const zUp = iz > 0 ? iz - 1 : iz, zDn = iz < G - 1 ? iz + 1 : iz;
      for (let ix = 0; ix < G; ix++) {
        const i = iz * G + ix, h = H[i];
        let r, gr, b;
        if (h <= sea) {
          const t = clamp((sea - h) / 70, 0, 1), u = 1 - t;
          r = 44 * u + 10 * t; gr = 104 * u + 30 * t; b = 132 * u + 62 * t;
        } else {
          const e = h - sea, f = F ? F[i] : 0.4;
          // lowland: dry ochre → fertile green
          r = 176 - 78 * f; gr = 160 - 22 * f; b = 112 - 44 * f;
          if (e < 3.5) { const s = 1 - e / 3.5; r += (216 - r) * s; gr += (200 - gr) * s; b += (156 - b) * s; }                 // beach
          const bs = hasVolc ? basaltShare(e, f, volc[i]) : 0;
          if (bs > 0) { r += (94 - r) * bs; gr += (86 - gr) * bs; b += (80 - b) * bs; }                                       // fresh volcanic rock
          if (e > 110) { const s = clamp((e - 110) / 120, 0, 1); r += (138 - r) * s; gr += (130 - gr) * s; b += (120 - b) * s; } // rock
          if (e > 330) { const s = clamp((e - 330) / 90, 0, 1); r += (236 - r) * s; gr += (240 - gr) * s; b += (244 - b) * s; }  // summit snow
          const td = treeBins[((iz / TREE_BIN) | 0) * nb + ((ix / TREE_BIN) | 0)];
          if (td) { const s = Math.min(0.8, td * 0.16); r += (44 - r) * s; gr += (72 - gr) * s; b += (44 - b) * s; }              // forest
          if (snowCover > 0.05) { const s = snowCover * 0.7; r += (232 - r) * s; gr += (238 - gr) * s; b += (244 - b) * s; }
          // hillshade, light from the north-west
          const xL = ix > 0 ? i - 1 : i, xR = ix < G - 1 ? i + 1 : i;
          const dx = (H[xR] - H[xL]) / 16, dz = (H[zDn * G + ix] - H[zUp * G + ix]) / 16;
          const shade = hillShade(dx, dz, bs > 0.5 ? 1.15 : 1.4);
          r *= shade; gr *= shade; b *= shade;
        }
        const o = i * 4;
        d[o] = r > 255 ? 255 : r; d[o + 1] = gr > 255 ? 255 : gr; d[o + 2] = b > 255 ? 255 : b; d[o + 3] = 255;
      }
    }
    bg.putImageData(img, 0, 0);
    baseDirty = false; baseAge = 0;
  }

  // ── overlay ───────────────────────────────────────────────────────────────────────────────────
  /** Map edge in CSS pixels: follows the interface scale and never outgrows the space between the bars. */
  function px() {
    const scale = clamp(num(setting(game, 'uiScale', 1), 1), 0.7, 1.6);
    const text = clamp(num(setting(game, 'textSize', 1), 1), 0.8, 1.6);
    let vs = 1;
    try { vs = clamp(parseFloat(game.uiRoot && game.uiRoot.style.getPropertyValue('--eoo-vscale')) || 1, 1, 2); } catch { vs = 1; }
    // what the right column must also hold: the top bar and hotbar rooms, the map's own header, and the headers
    // of the prayer and creature lists below it (in layout units: 15 px × interface scale × window factor)
    const u = 15 * scale * vs * clamp(num(ctx.fit ? ctx.fit() : 1, 1), 0.3, 1);   // the HUD's fit to the window (index.js)
    const others = (4.4 + 8.6 + 2.2 + 2 * 2.4) * u * text + 3 * u;
    return Math.round(Math.max(110, Math.min(SIZES[size] * u / 15, window.innerHeight - others, window.innerWidth * 0.42)));
  }
  function fitCanvas() {
    const css = px(), dpr = Math.min(2, window.devicePixelRatio || 1), want = Math.round(css * dpr);
    if (canvas.width !== want) { canvas.width = canvas.height = want; canvas.style.width = canvas.style.height = css + 'px'; }
    return want;
  }
  function computeFootprint() {
    const eng = game.engine;
    footprintAge = 0;
    if (!eng || typeof eng.pickGround !== 'function') { footprint = null; return; }
    const W = window.innerWidth, Hh = window.innerHeight;
    // the terrain rays are the costliest thing the minimap does: only cast them again once the view has moved
    const cam = eng.camera, w = S() && S().world;
    if (cam && cam.position && cam.quaternion) {
      const p = cam.position, q = cam.quaternion;
      const sig = `${p.x.toFixed(1)}|${p.y.toFixed(1)}|${p.z.toFixed(1)}|${q.x.toFixed(3)}|${q.y.toFixed(3)}|${q.z.toFixed(3)}|${q.w.toFixed(3)}|${W}|${Hh}|${w ? w.heightVersion : ''}`;
      if (sig === footprintSig) return;
      footprintSig = sig;
    }
    const pts = [];
    try {
      // bottom corners always hit; for the top edge walk down until the ray meets ground (the horizon may be in view)
      const corner = (fx, fromTop) => {
        for (let k = 0; k < 6; k++) {
          const fy = fromTop ? 0.02 + k * 0.12 : 0.98;
          const hit = eng.pickGround(fx * W, fy * Hh);
          if (hit && Number.isFinite(hit.x) && Number.isFinite(hit.z)) return hit;
          if (!fromTop) break;
        }
        return null;
      };
      const a = corner(0.01, true), b = corner(0.99, true), c = corner(0.99, false), d = corner(0.01, false);
      for (const p of [a, b, c, d]) if (p) pts.push(p.x, p.z);
    } catch { pts.length = 0; }
    footprint = pts.length >= 6 ? pts : null;
  }

  function drawOverlay(now) {
    const st = S();
    if (!st) return;
    const W = fitCanvas(), k = W / WORLD.SIZE, big = size === 'large';
    const X = (x) => (x + WORLD.HALF) * k, Z = (z) => (z + WORLD.HALF) * k;
    const u = W / px(); // device pixels per CSS pixel
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(base, 0, 0, W, W);

    // roads
    const roads = st.roads || [];
    if (roads.length) {
      g.lineCap = 'round';
      for (let t = 0; t < 3; t++) {
        g.beginPath();
        let any = false;
        for (let i = 0; i < roads.length; i++) { const r = roads[i]; if ((r.tier | 0) !== t) continue; g.moveTo(X(r.ax), Z(r.az)); g.lineTo(X(r.bx), Z(r.bz)); any = true; }
        if (!any) continue;
        g.strokeStyle = t === 2 ? 'rgba(240,232,214,.9)' : t === 1 ? 'rgba(214,190,140,.8)' : 'rgba(190,160,110,.6)';
        g.lineWidth = (t === 2 ? 1.3 : 1) * u;
        g.stroke();
      }
    }

    // buildings
    const pdef = PEOPLE_BY_ID[st.civ.peopleId];
    const own = (pdef && pdef.trim) || '#e6b84f';
    const buildings = st.buildings || [];
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i], def = BUILDING_BY_ID[b.type];
      const mine = b.civId === 0;
      const col = b.status === 'burning' ? '#ff7a2a' : b.status === 'ruin' ? '#6f6a60' : mine ? (b.status === 'site' ? '#b9b4a8' : own) : '#e5735e';
      if (def && def.shape === 'ring') {
        g.beginPath(); g.arc(X(b.x), Z(b.z), Math.max(2 * u, num(b.data && b.data.radius, 100) * k), 0, 6.2832);
        g.strokeStyle = col; g.lineWidth = 1.2 * u; g.stroke();
        continue;
      }
      if (def && def.shape === 'linear' && b.data && Number.isFinite(b.data.x2)) {
        g.beginPath(); g.moveTo(X(b.x), Z(b.z)); g.lineTo(X(b.data.x2), Z(b.data.z2)); g.strokeStyle = col; g.lineWidth = 1.2 * u; g.stroke();
        continue;
      }
      const s = Math.max((big ? 2.2 : 1.6) * u, (def ? Math.max(def.w, def.d) : 8) * k);
      g.fillStyle = 'rgba(10,12,18,.75)';
      g.fillRect(X(b.x) - s / 2 - 0.5 * u, Z(b.z) - s / 2 - 0.5 * u, s + u, s + u);
      g.fillStyle = col;
      g.fillRect(X(b.x) - s / 2, Z(b.z) - s / 2, s, s);
    }

    // rival towns: hollow diamonds
    const rivals = st.rivals || [];
    for (let i = 0; i < rivals.length; i++) {
      const r = rivals[i];
      const x = X(r.x), z = Z(r.z), s = (big ? 6 : 4.5) * u;
      g.beginPath(); g.moveTo(x, z - s); g.lineTo(x + s, z); g.lineTo(x, z + s); g.lineTo(x - s, z); g.closePath();
      g.fillStyle = r.alive === false ? 'rgba(60,58,54,.8)' : r.relation === 'war' ? 'rgba(229,115,94,.9)' : 'rgba(20,24,36,.8)';
      g.fill();
      g.strokeStyle = r.alive === false ? '#8a857a' : '#f0a090'; g.lineWidth = 1.4 * u; g.stroke();
    }

    // hazards: rings
    const hazards = st.hazards || [];
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      g.beginPath(); g.arc(X(h.x), Z(h.z), Math.max(2.5 * u, num(h.r, 30) * k), 0, 6.2832);
      const col = HAZARD_COLOR[h.kind] || '#d8b45a';
      g.fillStyle = col + '33'; g.fill();
      g.strokeStyle = col; g.lineWidth = 1.2 * u; g.setLineDash([3 * u, 2 * u]); g.stroke(); g.setLineDash([]);
    }

    // strangers and raiders among the people (your own people would only be clutter at this scale)
    const people = st.people || [];
    g.fillStyle = '#ff5a4a';
    for (let i = 0; i < people.length; i++) { const p = people[i]; if (p.civId === 0 || !p.alive) continue; g.fillRect(X(p.x) - u, Z(p.z) - u, 2 * u, 2 * u); }

    // creatures: guard ▲ · roam ● · ravage ◆
    const creatures = st.creatures || [];
    for (let i = 0; i < creatures.length; i++) {
      const c = creatures[i];
      if (c.alive === false) continue;
      const x = X(c.x), z = Z(c.z), s = (big ? 4.5 : 3.6) * u;
      g.beginPath();
      if (c.stance === 'guard' || c.stance === 'follow') { g.moveTo(x, z - s); g.lineTo(x + s, z + s * 0.8); g.lineTo(x - s, z + s * 0.8); g.closePath(); g.fillStyle = '#8fe08a'; }
      else if (c.stance === 'ravage') { g.moveTo(x, z - s); g.lineTo(x + s, z); g.lineTo(x, z + s); g.lineTo(x - s, z); g.closePath(); g.fillStyle = '#ff5a4a'; }
      else { g.arc(x, z, s * 0.8, 0, 6.2832); g.fillStyle = '#f0c85a'; }
      g.fill();
      g.strokeStyle = c.owner === 'god' ? '#0a0c12' : '#ffffff'; g.lineWidth = u; g.stroke();
    }

    // prayers: a pulsing ringed dot
    const prayers = st.prayers || [];
    const t = num(st.time.t), pulse = (now * 0.0016) % 1;
    for (let i = 0; i < prayers.length; i++) {
      const p = prayers[i];
      if (p.answered || num(p.expires, Infinity) <= t) continue;
      const x = X(p.x), z = Z(p.z);
      g.beginPath(); g.arc(x, z, (2 + pulse * 6) * u, 0, 6.2832); g.strokeStyle = `rgba(255,244,200,${(1 - pulse).toFixed(2)})`; g.lineWidth = 1.2 * u; g.stroke();
      g.beginPath(); g.arc(x, z, 2 * u, 0, 6.2832); g.fillStyle = '#fff4c8'; g.fill(); g.strokeStyle = '#0a0c12'; g.lineWidth = 0.8 * u; g.stroke();
    }

    // what the camera sees
    if (footprint) {
      g.beginPath(); g.moveTo(X(footprint[0]), Z(footprint[1]));
      for (let i = 2; i < footprint.length; i += 2) g.lineTo(X(footprint[i]), Z(footprint[i + 1]));
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,.10)'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2 * u; g.stroke();
    } else {
      const rig = game.engine && game.engine.cameraRig;
      const f = rig && rig.focus;
      if (f && Number.isFinite(f.x)) { g.beginPath(); g.arc(X(f.x), Z(f.z), Math.max(4 * u, num(rig.dist, 300) * 0.6 * k), 0, 6.2832); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2 * u; g.stroke(); }
    }

    // the god's animal body: a white arrowhead pointing along its heading
    const form = st.god && st.god.form;
    if (form && Number.isFinite(form.x)) {
      const x = X(form.x), z = Z(form.z), s = 5.5 * u, a = num(form.heading);
      const fx = Math.sin(a), fz = Math.cos(a);
      g.beginPath();
      g.moveTo(x + fx * s, z + fz * s);
      g.lineTo(x - fx * s * 0.7 + fz * s * 0.7, z - fz * s * 0.7 - fx * s * 0.7);
      g.lineTo(x - fx * s * 0.25, z - fz * s * 0.25);
      g.lineTo(x - fx * s * 0.7 - fz * s * 0.7, z - fz * s * 0.7 + fx * s * 0.7);
      g.closePath();
      g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = '#d8b45a'; g.lineWidth = 1.2 * u; g.stroke();
    }
    overlayAge = 0;
  }

  // ── pointer: click or drag moves the camera focus ─────────────────────────────────────────────
  function toWorld(e) {
    const r = canvas.getBoundingClientRect();
    const fx = clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1), fz = clamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1);
    return { x: fx * WORLD.SIZE - WORLD.HALF, z: fz * WORLD.SIZE - WORLD.HALF };
  }
  function moveCamera(e, instant) {
    const p = toWorld(e);
    const rig = game.engine && game.engine.cameraRig;
    try { if (instant && rig && rig.flyTo) rig.flyTo({ x: p.x, z: p.z }, 0); else flyTo(game, p.x, p.z); } catch (err) { console.warn('[hud] minimap could not move the camera', err); }
    footprintAge = 1e9; footprintSig = ''; overlayAge = 1e9;
  }
  canvas.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; dragging = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* not capturable */ } moveCamera(e, false); e.preventDefault(); });
  canvas.addEventListener('pointermove', (e) => { if (dragging) moveCamera(e, true); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { canvas.releasePointerCapture(e.pointerId); } catch { /* fine */ } };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ── state ─────────────────────────────────────────────────────────────────────────────────────
  function toggleSize(to) {
    size = to || (size === 'small' ? 'large' : 'small');
    node.dataset.size = size;
    sizeBtn.setAttribute('aria-label', size === 'small' ? 'Larger map' : 'Smaller map');
    if (collapsed) toggleCollapsed(false);
    overlayAge = 1e9;
  }
  function toggleCollapsed(to) {
    collapsed = to === undefined ? !collapsed : !!to;
    node.classList.toggle('collapsed', collapsed);
    headBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    chev.innerHTML = icon(collapsed ? 'ui:chevron-down' : 'ui:chevron-up', 14);
    overlayAge = 1e9;
  }
  const dirty = () => { baseDirty = true; };
  ctx.on('world:heightChanged', dirty);
  ctx.on('world:seaLevel', dirty);
  ctx.on('world:treesChanged', dirty);
  let lastVersions = '';

  /** Called every frame with real seconds; does real work only on its own slower clocks. */
  function frame(rdt) {
    if (collapsed) return;
    baseAge += rdt; overlayAge += rdt; footprintAge += rdt;
    const st = S();
    if (!st || !st.world) return;
    if (overlayAge < OVERLAY_INTERVAL) return;
    // version counters catch edits whose events we did not see (other systems must bump them: ARCHITECTURE §5)
    const v = `${st.world.heightVersion}|${st.world.treeVersion}|${num(st.world.seaLevel).toFixed(1)}|${num(st.weather && st.weather.snowCover).toFixed(1)}`;
    if (v !== lastVersions) { lastVersions = v; baseDirty = true; }
    if (baseDirty && baseAge >= BASE_MIN_INTERVAL) renderBase();
    if (footprintAge >= 0.4) computeFootprint();
    drawOverlay(performance.now());
  }

  return {
    el: node, frame, tick() {},
    toggle: () => toggleSize(),
    isOpen: () => size === 'large' && !collapsed,
    reset() { baseDirty = true; baseAge = 1e9; overlayAge = 1e9; footprint = null; footprintSig = ''; lastVersions = ''; },
  };
}
