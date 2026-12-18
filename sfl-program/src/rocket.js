// Rocket design: the rocket equation, thrust-to-weight checks, cost and reliability,
// and a 3D model built from the design.
import * as THREE from 'three';
import { G0, MOON_G, DV, DEST, FUELS, ENGINES, CARGO, LAUNCH_OPS } from './data.js';

export function defaultDesign() {
  return {
    s1: { engine: 'kestrel', n: 9, prop: 410, reuse: true },
    s2: { engine: 'kestrelV', n: 1, prop: 120 },
    s3: { on: true, engine: 'aegis', n: 2, prop: 6 },
    cargo: { mapper: 1 },
    dest: 'llo', insure: false,
  };
}

export function cargoMass(cargo) { let m = 0; for (const k in cargo) m += (CARGO[k]?.mass || 0) * cargo[k]; return m; }
export function cargoCost(cargo) { let c = 0; for (const k in cargo) c += (CARGO[k]?.cost || 0) * cargo[k]; return c; }

const LANDER_FIXED = 0.6;   // legs, avionics, cargo deck (t)
const REUSE_DRY = 2.5;      // landing legs, grid fins, heat shielding (t)
const REUSE_RESERVE = 0.11; // propellant kept for boostback and landing

function stageCalc(st, n, prop, payload, idx, reuse) {
  const e = ENGINES[st]; const f = FUELS[e.fuel];
  let dry = prop * f.tank + n * e.mass;
  if (idx === 1 && reuse) dry += REUSE_DRY;
  if (idx === 2) dry += 1.0 + 0.04 * payload;       // payload fairing and adapter
  if (idx === 3) dry += LANDER_FIXED;
  const used = idx === 1 && reuse ? prop * (1 - REUSE_RESERVE) : prop;
  const m0 = payload + dry + prop;
  const mf = m0 - used;
  const isp = idx === 1 ? (e.ispSL + e.ispVac) / 2 : e.ispVac;
  const dv = isp * G0 * Math.log(m0 / mf);
  const thrust = n * (idx === 1 ? e.thrustSL : e.thrustVac);
  return { engine: e, fuel: f, n, prop, dry, m0, mf, isp, dv, thrust };
}

export function analyze(d, payloadOverride) {
  const pay = payloadOverride ?? cargoMass(d.cargo);
  const r = { pay, stages: [], errors: [], warns: [] };
  let above = pay;
  let s3 = null;
  if (d.s3.on) { s3 = stageCalc(d.s3.engine, d.s3.n, d.s3.prop, above, 3); above = s3.m0; }
  const s2 = stageCalc(d.s2.engine, d.s2.n, d.s2.prop, above, 2); above = s2.m0;
  const s1 = stageCalc(d.s1.engine, d.s1.n, d.s1.prop, above, 1, d.s1.reuse);
  r.stages = [s1, s2, s3].filter(Boolean);
  r.s1 = s1; r.s2 = s2; r.s3 = s3;
  r.mass = s1.m0;
  r.dv = s1.dv + s2.dv + (s3 ? s3.dv : 0);
  r.twr = s1.thrust / (s1.m0 * G0);
  r.twr2 = s2.thrust / (s2.m0 * G0);
  r.twr3 = s3 ? s3.thrust / (s3.m0 * MOON_G) : 0;
  const need = DEST[d.dest].need;
  r.need = need;
  r.reaches = { leo: r.dv >= DEST.leo.need, llo: r.dv >= DEST.llo.need, surf: !!s3 && r.dv >= DEST.surf.need && s3.dv >= DV.land && r.twr3 >= 1.2 };

  // Cost
  const tankCost = (st, k) => (st.dry - st.n * st.engine.mass) * k;
  const hw1 = s1.n * s1.engine.cost + tankCost(s1, 0.8) + (d.s1.reuse ? 3 : 0);
  const hw2 = s2.n * s2.engine.cost + tankCost(s2, 0.8);
  const hw3 = s3 ? s3.n * s3.engine.cost + tankCost(s3, 1.6) : 0;
  const prop = s1.prop * s1.fuel.price + s2.prop * s2.fuel.price + (s3 ? s3.prop * s3.fuel.price : 0);
  const cc = cargoCost(d.cargo);
  r.cost = { s1: hw1, s2: hw2, s3: hw3, prop, ops: LAUNCH_OPS, cargo: cc, insure: d.insure ? cc * 0.1 : 0 };
  r.cost.rocket = hw1 + hw2 + hw3 + prop + LAUNCH_OPS;
  r.cost.total = r.cost.rocket + cc + r.cost.insure;
  r.refund = d.s1.reuse ? hw1 * 0.85 : 0;

  // Reliability: every engine is something that can go wrong
  r.pFail = 0.008 + 0.0011 * s1.n + 0.004 * s2.n + (s3 ? 0.006 + 0.002 * s3.n : 0);
  r.pLand = d.s1.reuse ? 0.93 : 0;

  // Checks
  if (r.twr < 1.15) r.errors.push('Liftoff thrust-to-weight is ' + r.twr.toFixed(2) + '. It must be at least 1.15 to clear the tower: add first-stage engines or cut propellant.');
  if (r.twr2 < 0.4) r.warns.push('Upper stage thrust-to-weight is only ' + r.twr2.toFixed(2) + '; gravity losses make it struggle (aim for 0.5 or more).');
  for (const k in d.cargo) {
    if (!d.cargo[k]) continue;
    const c = CARGO[k];
    if (c.dest === 'surf' && d.dest !== 'surf') r.errors.push(c.name + ' has to land on the Moon: set the destination to Lunar surface.');
    if (c.dest === 'llo' && d.dest === 'leo') r.errors.push(c.name + ' belongs in lunar orbit: set the destination to Lunar orbit or further.');
  }
  if (d.dest === 'surf') {
    if (!s3) r.errors.push('Landing on the Moon needs a third stage (the lander). Switch on Stage 3.');
    else {
      if (s3.dv < DV.land) r.errors.push('The lander has ' + Math.round(s3.dv) + ' m/s but landing from lunar orbit takes ' + DV.land + ' m/s. Give it more propellant.');
      if (r.twr3 < 1.2) r.errors.push('Lander thrust-to-weight in lunar gravity is ' + r.twr3.toFixed(2) + '. It needs 1.2 or more to slow down and hover: add lander engines.');
    }
  }
  if (r.dv < need) r.errors.push('Delta-v is ' + Math.round(r.dv) + ' m/s but ' + DEST[d.dest].short + ' needs ' + need + ' m/s. ' + Math.round(need - r.dv) + ' m/s short.');
  if (d.dest !== 'leo' && cargoMass(d.cargo) === 0) r.warns.push('No cargo aboard. This will only be a test flight.');
  r.ok = r.errors.length === 0;
  return r;
}

// Largest payload the design can carry to a destination (binary search on the rocket equation)
export function maxPayload(d, dest) {
  let lo = 0, hi = 400;
  const test = (p) => {
    const a = analyze({ ...d, cargo: {} , dest }, p);
    if (a.twr < 1.15) return false;
    if (dest === 'surf') return a.reaches.surf;
    return a.dv >= DEST[dest].need;
  };
  if (!test(0)) return 0;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (test(m)) lo = m; else hi = m; }
  return lo;
}

/* ---------------- 3D model ---------------- */
const mats = {};
function mat(key, make) { return mats[key] || (mats[key] = make()); }
const white = () => mat('white', () => new THREE.MeshStandardMaterial({ color: 0xf1f2f0, roughness: 0.45, metalness: 0.15 }));
const black = () => mat('black', () => new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.6, metalness: 0.3 }));
const steel = () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.28, metalness: 0.85 }));
const nozzleM = () => mat('nozzle', () => new THREE.MeshStandardMaterial({ color: 0x3a3634, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }));
const goldM = () => mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xd6a73a, roughness: 0.35, metalness: 0.9 }));

let logoTex = null;
function logo() {
  if (logoTex) return logoTex;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f1f2f0'; g.fillRect(0, 0, 1024, 256);
  // flag
  for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f1f2f0' : '#b22234'; g.fillRect(60, 40 + i * 13.5, 260, 13.5); }
  g.fillStyle = '#3c3b6e'; g.fillRect(60, 40, 110, 94);
  g.fillStyle = '#fff';
  for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc(70 + x * 18 + (y % 2) * 9, 50 + y * 18, 3, 0, 7); g.fill(); }
  g.fillStyle = '#111'; g.font = 'bold 120px Arial'; g.fillText('SFL', 380, 150);
  g.font = 'bold 34px Arial'; g.fillText('SEARCH FOR LIFE', 384, 200);
  logoTex = new THREE.CanvasTexture(c); logoTex.colorSpace = THREE.SRGBColorSpace;
  return logoTex;
}

function nozzleGeo(r, len) {
  const pts = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(r * (0.35 + 0.65 * Math.pow(t, 0.7)), -t * len)); }
  return new THREE.LatheGeometry(pts, 20);
}

function enginePositions(n, R) {
  const out = [];
  if (n === 1) return [[0, 0]];
  let left = n;
  if (n >= 7) { out.push([0, 0]); left--; }
  // inner ring then outer ring
  const inner = left > 12 ? Math.round(left * 0.35) : left, outer = left - inner;
  
  const place = (cnt, rad) => { for (let i = 0; i < cnt; i++) { const a = (i / cnt) * Math.PI * 2; out.push([Math.cos(a) * rad, Math.sin(a) * rad]); } };
  if (outer > 0) { place(inner, R * 0.4); place(outer, R * 0.78); } else place(inner, n <= 4 ? R * 0.45 : R * 0.68);
  return out;
}

function engineCluster(e, n, R, vac) {
  const g = new THREE.Group();
  const pos = enginePositions(n, R);
  const er = Math.min(R * (n === 1 ? 0.55 : n <= 4 ? 0.36 : n <= 9 ? 0.27 : 0.16), vac ? R * 0.75 : 9);
  const len = er * (vac ? 2.6 : 1.6);
  const geo = nozzleGeo(er, len);
  for (const [x, z] of pos) {
    const m = new THREE.Mesh(geo, nozzleM()); m.position.set(x, 0, z); g.add(m);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(er * 0.35, er * 0.45, er * 0.6, 10), steel());
    pump.position.set(x, er * 0.25, z); g.add(pump);
  }
  g.userData = { len, er, pos };
  return g;
}

function cyl(r, h, m, seg = 32) { const x = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); x.castShadow = true; x.receiveShadow = true; return x; }

export function stageDims(d) {
  const e1 = ENGINES[d.s1.engine];
  const big = e1.thrustSL > 2000 ? 1.25 : 1;
  const R = Math.max(1.2, 0.62 * Math.sqrt(d.s1.n) * big);
  const len = (prop, fuel) => prop / FUELS[fuel].density / (Math.PI * R * R) * 1.12;
  const L1 = len(d.s1.prop, e1.fuel) + 3;
  const L2 = len(d.s2.prop, ENGINES[d.s2.engine].fuel) + 2.5;
  const L3 = d.s3.on ? Math.max(2.4, len(d.s3.prop, ENGINES[d.s3.engine].fuel) * 0.9 + 2) : 0;
  return { R, L1, L2, L3 };
}

// Build the whole stack. Each stage is its own group so the launch can drop them.
export function buildRocket(d) {
  const { R, L1, L2, L3 } = stageDims(d);
  const root = new THREE.Group();
  const pay = cargoMass(d.cargo);

  // Stage 1
  const s1 = new THREE.Group();
  const body1 = cyl(R, L1, white()); body1.position.y = L1 / 2; s1.add(body1);
  const band = cyl(R * 1.005, 1.2, black()); band.position.y = 1.0; s1.add(band);
  const lg = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.006, R * 1.006, R * 1.4, 32, 1, true, -0.55, 1.1),
    new THREE.MeshStandardMaterial({ map: logo(), roughness: 0.45, metalness: 0.1 }));
  lg.position.y = L1 * 0.62; s1.add(lg);
  const eng1 = engineCluster(ENGINES[d.s1.engine], d.s1.n, R, false); s1.add(eng1);
  const legs = [], fins = [];
  if (d.s1.reuse) {
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const piv = new THREE.Group(); piv.position.set(Math.cos(a) * R, 1.2, Math.sin(a) * R); piv.rotation.y = -a;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, Math.max(5, L1 * 0.22), 0.5), black());
      leg.position.set(0.18, Math.max(5, L1 * 0.22) / 2, 0); piv.add(leg); piv.userData.len = Math.max(5, L1 * 0.22);
      s1.add(piv); legs.push(piv);
      const fp = new THREE.Group(); fp.position.set(Math.cos(a + Math.PI / 4) * R, L1 - 1.2, Math.sin(a + Math.PI / 4) * R); fp.rotation.y = -(a + Math.PI / 4);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(R * 0.55, 0.12, R * 0.7), steel()); fin.position.x = R * 0.3; fin.rotation.z = Math.PI / 2;
      fp.add(fin); s1.add(fp); fins.push(fp);
    }
  }
  const inter = cyl(R, 3, black()); inter.position.y = L1 + 1.5; s1.add(inter);
  root.add(s1);

  // Stage 2
  const s2 = new THREE.Group(); s2.position.y = L1 + 0.6;
  const eng2 = engineCluster(ENGINES[d.s2.engine], d.s2.n, R, true); eng2.position.y = 2.2; s2.add(eng2);
  const body2 = cyl(R, L2, white()); body2.position.y = 2.4 + L2 / 2; s2.add(body2);
  const ring = cyl(R * 1.01, 0.4, black()); ring.position.y = 2.4 + L2 - 0.2; s2.add(ring);
  root.add(s2);
  let top = L1 + 0.6 + 2.4 + L2;

  // Stage 3: the lander (or transfer stage)
  let s3 = null;
  if (d.s3.on) {
    s3 = new THREE.Group(); s3.position.y = top;
    const lr = R * 0.92;
    const deck = cyl(lr, L3 * 0.75, goldM()); deck.position.y = L3 * 0.5; s3.add(deck);
    const frame = cyl(lr * 1.01, 0.25, steel()); frame.position.y = L3 * 0.9; s3.add(frame);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, L3 * 1.1, 6), steel());
      leg.position.set(Math.cos(a) * lr * 1.05, L3 * 0.45, Math.sin(a) * lr * 1.05);
      leg.rotation.z = Math.cos(a) * 0.3; leg.rotation.x = -Math.sin(a) * 0.3; s3.add(leg);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.1, 12), steel());
      foot.position.set(Math.cos(a) * (lr * 1.05 + L3 * 0.17), -0.05, Math.sin(a) * (lr * 1.05 + L3 * 0.17)); s3.add(foot);
    }
    const eng3 = engineCluster(ENGINES[d.s3.engine], d.s3.n, lr, false); eng3.position.y = 0.4; eng3.scale.setScalar(0.6); s3.add(eng3);
    s3.userData.eng = eng3;
    root.add(s3);
    top += L3;
  }

  // Fairing (ogive)
  const fr = R * (pay > 12 ? 1.15 : 1);
  const fl = Math.max(6, 4 + pay * 0.45);
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; const y = t * fl; const k = t < 0.45 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.45) / 0.55, 2))); pts.push(new THREE.Vector2(fr * k + 0.001, y)); }
  const fairing = new THREE.Group(); fairing.position.y = top;
  const halfA = new THREE.Mesh(new THREE.LatheGeometry(pts, 24, 0, Math.PI), white()); halfA.castShadow = true;
  const halfB = new THREE.Mesh(new THREE.LatheGeometry(pts, 24, Math.PI, Math.PI), white()); halfB.castShadow = true;
  fairing.add(halfA, halfB); fairing.userData.halves = [halfA, halfB];
  root.add(fairing);
  top += fl;

  root.userData = { s1, s2, s3, fairing, legs, fins, eng1, eng2, R, L1, L2, L3, height: top };
  return root;
}

/* ---------------- Plumes ---------------- */
let plumeTex = null;
function plumeTexture() {
  if (plumeTex) return plumeTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.12, 'rgba(255,230,150,1)');
  gr.addColorStop(0.45, 'rgba(255,140,40,0.75)'); gr.addColorStop(1, 'rgba(255,80,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  const h = g.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = h; g.fillRect(0, 0, 64, 256);
  plumeTex = new THREE.CanvasTexture(c); plumeTex.colorSpace = THREE.SRGBColorSpace;
  return plumeTex;
}
export function makePlume(r, len, color = 0xffffff) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ map: plumeTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.ConeGeometry(r * (1 + i * 0.35), len * (1 - i * 0.2), 20, 1, true), m);
    p.rotation.x = Math.PI; p.position.y = -len * (1 - i * 0.2) / 2; g.add(p);
  }
  g.userData.mat = m; g.userData.len = len; g.userData.r = r;
  return g;
}
