// The Moon: the mapped globe with landing sites, then the base site seen from orbit,
// where robots build the base, the power grid runs and resources are mined.
import * as THREE from 'three';
import { S, news, milestone, changed, save } from './state.js';
import { CARGO, SITES } from './data.js';
import { moonTexture, earthTexture, canvasTex, rng } from './tex.js';
import { Particles } from './fx.js';

const SIZE = 900, SEG = 240, BASE_R = 320;
const SYNODIC = 708.7; // hours in a lunar day
const SITE_LL = { ridge: [-89.4, -137], malapert: [-85.9, 2.9], mare: [0.7, 23.4] };

function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) { let s = 0, a = 1, f = 1; for (let i = 0; i < 5; i++) { s += (vnoise(x * f, z * f) - 0.5) * a; a *= 0.5; f *= 2.1; } return s; }

export function buildMoon(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  {
    // soft reflections: grey ground below, black sky, a bright sun patch
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8), new THREE.MeshBasicMaterial({ color: 0x050505, side: THREE.BackSide })));
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x6a6864 })); gnd.rotation.x = -Math.PI / 2; gnd.position.y = -5; es.add(gnd);
    const sp2 = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); sp2.position.set(40, 10, 20); es.add(sp2);
    scene.environment = pm.fromScene(es, 0.04).texture;
  }
  const cam = new THREE.PerspectiveCamera(45, 1, 0.5, 20000);
  const moonTex = moonTexture(2048);
  const fx = new Particles(scene, 2500, false);
  const glow = new Particles(scene, 600, true);

  // ---------- Stars ----------
  const r0 = rng(5); const sp = [];
  for (let i = 0; i < 3000; i++) { const v = new THREE.Vector3(r0() * 2 - 1, r0() * 2 - 1, r0() * 2 - 1).normalize().multiplyScalar(9000); sp.push(v.x, v.y, v.z); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false }));
  scene.add(stars);

  // ---------- Globe (site selection) ----------
  const globe = new THREE.Group(); scene.add(globe);
  const gMesh = new THREE.Mesh(new THREE.SphereGeometry(100, 96, 64), new THREE.MeshStandardMaterial({ map: moonTex, roughness: 1, bumpMap: moonTex, bumpScale: 1.5 }));
  gMesh.rotation.y = -Math.PI / 2; globe.add(gMesh);
  const gSun = new THREE.DirectionalLight(0xffffff, 3); gSun.position.set(300, 80, 260); globe.add(gSun);
  const gAmb = new THREE.AmbientLight(0x404858, 0.6); globe.add(gAmb);
  const markers = {};
  for (const k in SITE_LL) {
    const [la, lo] = SITE_LL[k];
    const phi = THREE.MathUtils.degToRad(la), th = THREE.MathUtils.degToRad(lo);
    const p = new THREE.Vector3(Math.cos(phi) * Math.sin(th), Math.sin(phi), Math.cos(phi) * Math.cos(th)).multiplyScalar(101.5);
    const m = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x3dff8a }));
    m.position.copy(p); m.userData.site = k; globe.add(m); markers[k] = m;
    const ring = new THREE.Mesh(new THREE.RingGeometry(4, 5, 32), new THREE.MeshBasicMaterial({ color: 0x3dff8a, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }));
    ring.position.copy(p); ring.lookAt(p.clone().multiplyScalar(2)); globe.add(ring); m.userData.ring = ring;
  }
  const gView = { yaw: 0.3, pitch: -0.75, dist: 330 };

  // ---------- Local site ----------
  const local = new THREE.Group(); local.visible = false; scene.add(local);
  const sun = new THREE.DirectionalLight(0xfffaf0, 4.2); sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 3000 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
  local.add(sun, sun.target);
  const amb = new THREE.HemisphereLight(0x8fa6c8, 0x2a2a2a, 0.35); local.add(amb);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: 0.7, emissive: 0x0a1a33, emissiveIntensity: 0.4 }));
  local.add(earth);
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,250,235,1)'); gr.addColorStop(0.3, 'rgba(255,240,210,0.25)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sunDisc.scale.set(900, 900, 1); local.add(sunDisc);

  let terrain = null, heights = null, iceMask = null, colA = null, colIce = null, site = null;
  let craterBig = null;

  function heightFn(x, z) {
    let h = fbm(x / 90, z / 90) * 10 * site.rough + fbm(x / 18, z / 18) * 1.2 * site.rough;
    for (const c of site.craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      if (d < 1) h -= c.d * (1 - d * d); else if (d < 1.6) h += c.d * 0.35 * Math.exp(-Math.pow((d - 1) / 0.25, 2));
    }
    if (craterBig) {
      const d = Math.hypot(x - craterBig.x, z - craterBig.z) / craterBig.r;
      if (d < 1) h -= craterBig.d * Math.pow(1 - d * d, 0.8); else h += craterBig.d * 0.18 * Math.exp(-Math.pow((d - 1) / 0.3, 2));
    }
    const cd = Math.hypot(x, z);
    if (cd < 140) h *= 0.35 + 0.65 * (cd / 140) ** 2; // flatter ground at the base centre
    return h;
  }

  function buildTerrain(key) {
    const sd = SITES[key];
    const rr = rng(key.length * 999 + 7);
    site = { key, ...sd, craters: [] };
    for (let i = 0; i < 90; i++) {
      const rad = 3 + Math.pow(rr(), 2.5) * 45;
      const x = (rr() - 0.5) * SIZE, z = (rr() - 0.5) * SIZE;
      if (Math.hypot(x, z) < 70 + rad) continue;
      site.craters.push({ x, z, r: rad, d: rad * 0.22 });
    }
    craterBig = sd.ice ? { x: -360, z: -300, r: 290, d: 85 } : null;
    if (terrain) { local.remove(terrain); terrain.geometry.dispose(); }
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, n = pos.count;
    heights = new Float32Array(n); iceMask = new Uint8Array(n);
    colA = new Float32Array(n * 3); colIce = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightFn(x, z); pos.setY(i, h); heights[i] = h;
      const tone = 0.56 + fbm(x / 6, z / 6) * 0.2 + (sd.key === 'mare' ? -0.06 : 0) + fbm(x / 60, z / 60) * 0.1;
      colA[i * 3] = tone; colA[i * 3 + 1] = tone * 0.99; colA[i * 3 + 2] = tone * 0.97;
      let ice = false;
      if (craterBig) { const d = Math.hypot(x - craterBig.x, z - craterBig.z) / craterBig.r; ice = d < 0.78 && fbm(x / 25 + 9, z / 25) > -0.02; }
      iceMask[i] = ice ? 1 : 0;
      colIce[i * 3] = ice ? 0.35 : tone * 0.8; colIce[i * 3 + 1] = ice ? 0.75 : tone * 0.8; colIce[i * 3 + 2] = ice ? 1.2 : tone * 0.85;
    }
    geo.computeVertexNormals();
    geo.setAttribute('color', new THREE.BufferAttribute(colA.slice(), 3));
    const detail = canvasTex(512, 512, (g) => { g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); const r = rng(3); for (let i = 0; i < 9000; i++) { const v = 100 + r() * 60; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); } for (let i = 0; i < 300; i++) { g.strokeStyle = 'rgba(60,60,60,0.4)'; g.beginPath(); g.arc(r() * 512, r() * 512, 2 + r() * 10, 0, 7); g.stroke(); } });
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.repeat.set(60, 60);
    terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 1, metalness: 0 }));
    terrain.receiveShadow = true; terrain.castShadow = true;
    local.add(terrain);
    // horizon mountains
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rr() * 0.2, d = 1500 + rr() * 1500, hgt = 120 + rr() * (sd.key === 'mare' ? 80 : 600);
      const m = new THREE.Mesh(new THREE.ConeGeometry(400 + rr() * 500, hgt, 7), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 1, flatShading: true }));
      m.position.set(Math.cos(a) * d, hgt / 2 - 40, Math.sin(a) * d); m.castShadow = true; local.add(m);
    }
    // landing zone marker
    const lz = new THREE.Mesh(new THREE.RingGeometry(9, 10, 40), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    lz.rotation.x = -Math.PI / 2; lz.position.set(0, heightAt(0, 0) + 0.3, 0); local.add(lz); lzRing = lz;
    const range = new THREE.Mesh(new THREE.RingGeometry(BASE_R - 1, BASE_R, 96), new THREE.MeshBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
    range.rotation.x = -Math.PI / 2; range.position.y = 2; local.add(range);
    // Earth position: low on the horizon at the poles, high at the equator
    const eEl = sd.key === 'mare' ? 0.95 : 0.06;
    earth.position.set(Math.cos(eEl) * -3200, Math.sin(eEl) * 3200 + 40, -1600);
  }
  let lzRing = null;

  function heightAt(x, z) {
    if (!heights) return 0;
    const gx = (x + SIZE / 2) / SIZE * SEG, gz = (z + SIZE / 2) / SIZE * SEG;
    const ix = Math.max(0, Math.min(SEG - 1, Math.floor(gx))), iz = Math.max(0, Math.min(SEG - 1, Math.floor(gz)));
    const fx = gx - ix, fz = gz - iz, W = SEG + 1;
    const h00 = heights[iz * W + ix], h10 = heights[iz * W + ix + 1], h01 = heights[(iz + 1) * W + ix], h11 = heights[(iz + 1) * W + ix + 1];
    return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
  }
  function iceAt(x, z) {
    if (!iceMask) return false;
    const ix = Math.round((x + SIZE / 2) / SIZE * SEG), iz = Math.round((z + SIZE / 2) / SIZE * SEG);
    return !!iceMask[iz * (SEG + 1) + ix];
  }
  let iceShown = false;
  function showIce(on) {
    iceShown = on; if (!terrain) return;
    terrain.geometry.attributes.color.array.set(on ? colIce : colA); terrain.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- Models ----------
  const M = {
    white: new THREE.MeshStandardMaterial({ color: 0xe8e8e4, roughness: 0.5, metalness: 0.1 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8a63a, roughness: 0.35, metalness: 0.75, emissive: 0x2a1c05 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.4 }),
    regolith: new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 1 }),
    sintered: new THREE.MeshStandardMaterial({ color: 0x4c4a47, roughness: 0.85 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xffd890, emissive: 0xffb84a, emissiveIntensity: 2 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x1b2d5c, roughness: 0.25, metalness: 0.6, map: canvasTex(128, 256, (g) => { g.fillStyle = '#1b2d5c'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#8899bb'; g.lineWidth = 2; for (let x = 0; x <= 128; x += 21) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); } for (let y = 0; y <= 256; y += 21) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); } }) }),
    ghost: new THREE.MeshBasicMaterial({ color: 0x55c8ff, transparent: true, opacity: 0.35, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: 0xff4a4a, transparent: true, opacity: 0.4, depthWrite: false }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff1c0 }),
  };
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; };

  const FOOT = { solar: 4, battery: 4, sinter: 16, hab: 8, ecls: 4, drill: 5, isru: 6, depot: 6, lander: 6 };
  function model(kind) {
    const g = new THREE.Group();
    if (kind === 'lander') {
      g.add(mesh(new THREE.CylinderGeometry(2.6, 2.8, 3.2, 12), M.gold, 0, 3.2));
      g.add(mesh(new THREE.CylinderGeometry(2.7, 2.7, 0.3, 12), M.steel, 0, 4.9));
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; const l = mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.2, 6), M.steel, Math.cos(a) * 3.3, 1.6, Math.sin(a) * 3.3); l.rotation.z = Math.cos(a) * 0.45; l.rotation.x = -Math.sin(a) * 0.45; g.add(l); g.add(mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.12, 12), M.steel, Math.cos(a) * 4.2, 0.06, Math.sin(a) * 4.2)); }
      g.add(mesh(new THREE.ConeGeometry(0.8, 1.4, 12, 1, true), M.dark, 0, 1.2));
    } else if (kind === 'rover') {
      g.add(mesh(new THREE.BoxGeometry(1.6, 0.5, 2.4), M.white, 0, 0.75));
      g.add(mesh(new THREE.BoxGeometry(1.7, 0.06, 2.0), M.panel, 0, 1.05));
      for (const x of [-0.9, 0.9]) for (const z of [-0.8, 0, 0.8]) { const w = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.25, 12), M.dark, x, 0.32, z); w.rotation.z = Math.PI / 2; g.add(w); }
      const arm = new THREE.Group(); arm.position.set(0, 1.0, 1.1); const a1 = mesh(new THREE.BoxGeometry(0.15, 0.15, 1.3), M.steel, 0, 0.2, 0.55); a1.rotation.x = -0.4; arm.add(a1); g.add(arm); g.userData.arm = arm;
      g.add(mesh(new THREE.BoxGeometry(1.4, 0.35, 0.4), M.steel, 0, 0.5, 1.35));
      const cam = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.2), M.dark, 0, 1.5, 0.9); g.add(cam); g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), M.steel, 0, 1.25, 0.9));
      const lamp = mesh(new THREE.BoxGeometry(0.5, 0.08, 0.05), M.lamp, 0, 0.85, 1.22); g.add(lamp);
    } else if (kind === 'solar') {
      g.add(mesh(new THREE.CylinderGeometry(0.25, 0.4, 13, 10), M.steel, 0, 6.5));
      g.add(mesh(new THREE.BoxGeometry(2.6, 0.8, 2.6), M.white, 0, 0.4));
      const head = new THREE.Group(); head.position.y = 8.5;
      for (const s of [-1, 1]) head.add(mesh(new THREE.BoxGeometry(3.4, 8.5, 0.1), M.panel, s * 1.9, 0, 0));
      g.add(head); g.userData.head = head;
    } else if (kind === 'battery') {
      g.add(mesh(new THREE.BoxGeometry(3.2, 1.6, 2.2), M.white, 0, 0.8));
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(0.05, 1.3, 2.0), M.steel, -1.3 + i * 0.52, 2.0, 0));
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.2, 0.05), new THREE.MeshBasicMaterial({ color: 0x40ff80 }), 1.0, 1.2, 1.12));
    } else if (kind === 'sinter') {
      const pad = mesh(new THREE.CylinderGeometry(16, 16.5, 0.6, 48), M.sintered, 0, 0.3); g.add(pad);
      const mk = canvasTex(256, 256, (gg) => { gg.fillStyle = '#4c4a47'; gg.fillRect(0, 0, 256, 256); gg.strokeStyle = '#e8e2c8'; gg.lineWidth = 8; gg.beginPath(); gg.arc(128, 128, 100, 0, 7); gg.stroke(); gg.font = 'bold 110px Arial'; gg.fillStyle = '#e8e2c8'; gg.textAlign = 'center'; gg.fillText('H', 128, 166); });
      const top = new THREE.Mesh(new THREE.CircleGeometry(15.5, 48), new THREE.MeshStandardMaterial({ map: mk, roughness: 0.85 })); top.rotation.x = -Math.PI / 2; top.position.y = 0.62; top.receiveShadow = true; g.add(top);
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (i % 6 === 0) continue; const b = mesh(new THREE.BoxGeometry(5, 2.4, 2), M.regolith, Math.cos(a) * 21, 1.0, Math.sin(a) * 21); b.rotation.y = -a + Math.PI / 2; g.add(b); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(mesh(new THREE.SphereGeometry(0.25, 8, 6), M.lamp, Math.cos(a) * 16.6, 0.8, Math.sin(a) * 16.6)); }
    } else if (kind === 'hab') {
      const body = mesh(new THREE.CapsuleGeometry(2.4, 6, 8, 20), M.white, 0, 2.6); body.rotation.z = Math.PI / 2; g.add(body);
      const berm = mesh(new THREE.SphereGeometry(4.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.regolith, 0, 0); berm.scale.set(1.75, 0.95, 1.05); g.add(berm); g.userData.berm = berm;
      const lock = mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 16), M.white, 0, 1.6, 4.0); lock.rotation.x = Math.PI / 2; g.add(lock);
      g.add(mesh(new THREE.CircleGeometry(0.6, 16), M.glass, 0, 1.7, 5.12));
      for (const x of [-3, 3]) { const w = mesh(new THREE.CircleGeometry(0.35, 12), M.glass, x, 3.3, 3.85); w.rotation.x = -0.4; g.add(w); }
    } else if (kind === 'ecls') {
      g.add(mesh(new THREE.BoxGeometry(3, 2.2, 2.4), M.white, 0, 1.1));
      g.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 12), M.steel, 1.9, 1.3, 0));
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.06, 1.6, 2.2), M.steel, -1.2 + i * 0.5, 2.9, 0));
    } else if (kind === 'drill') {
      g.add(mesh(new THREE.BoxGeometry(3.6, 1.2, 3.6), M.white, 0, 0.6));
      const tower = mesh(new THREE.CylinderGeometry(0.2, 0.35, 7, 6), M.steel, 0, 4.5); g.add(tower);
      const dome = mesh(new THREE.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd6dde6, roughness: 0.2, metalness: 0.6 }), 0, 0.1, 3.4); g.add(dome);
      g.add(mesh(new THREE.SphereGeometry(0.35, 8, 6), M.lamp, 0, 8.1, 0));
    } else if (kind === 'isru') {
      g.add(mesh(new THREE.BoxGeometry(4.5, 2.4, 3), M.white, 0, 1.2));
      for (const x of [-1.5, 0, 1.5]) g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 3.2, 14), M.steel, x, 1.6, -2.3));
      g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.5, 6), M.dark, 2.6, 2.5, 0));
    } else if (kind === 'depot') {
      for (const x of [-2.2, 2.2]) { g.add(mesh(new THREE.SphereGeometry(2, 20, 14), M.white, x, 2.6, 0)); g.add(mesh(new THREE.CylinderGeometry(1.4, 1.6, 1.2, 12), M.steel, x, 0.6, 0)); }
      g.add(mesh(new THREE.BoxGeometry(4.4, 0.3, 0.3), M.steel, 0, 2.6, 0));
    }
    return g;
  }
  function ghostify(g, mat) { g.traverse((o) => { if (o.isMesh) { o.userData.realMat ??= o.material; o.material = mat; o.castShadow = false; } }); }
  function realify(g) { g.traverse((o) => { if (o.isMesh && o.userData.realMat) { o.material = o.userData.realMat; o.castShadow = true; } }); }

  // ---------- Base objects ----------
  const objs = local; // container
  const built = [];   // { entry, g, ring }
  const rovers = [];  // { g, job, state }
  const landers = [];
  const cables = new THREE.Group(); local.add(cables);
  const cableM = new THREE.LineBasicMaterial({ color: 0x1a1a1a });

  function placeEntry(e) {
    const g = model(e.kind);
    g.position.set(e.x, heightAt(e.x, e.z), e.z); g.rotation.y = e.ry || 0;
    if (!e.done) ghostify(g, M.ghost);
    const ring = new THREE.Mesh(new THREE.RingGeometry(FOOT[e.kind] * 0.9 + 1, FOOT[e.kind] * 0.9 + 1.6, 40, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0x5dff9a, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4; g.add(ring); ring.visible = !e.done;
    objs.add(g);
    built.push({ e, g, ring });
  }
  function addLanderMesh(L) { const g = model('lander'); g.position.set(L.x, heightAt(L.x, L.z), L.z); objs.add(g); landers.push(g); return g; }
  function ensureRovers() {
    while (rovers.length < (S.moon.rovers || 0)) {
      const g = model('rover'); const a = rovers.length * 1.3;
      g.position.set(Math.cos(a) * 14, 0, Math.sin(a) * 14 + 8); g.position.y = heightAt(g.position.x, g.position.z);
      objs.add(g); rovers.push({ g, job: null, state: 'idle', t: Math.random() * 5 });
    }
  }
  function rebuildCables() {
    cables.clear();
    const prod = built.filter((b) => b.e.done && (b.e.kind === 'solar' || b.e.kind === 'battery'));
    for (const b of built) {
      if (!b.e.done || !(CARGO[b.e.kind].kw < 0)) continue;
      let best = null, bd = 1e9; for (const p of prod) { const d = Math.hypot(p.e.x - b.e.x, p.e.z - b.e.z); if (d < bd) { bd = d; best = p; } }
      if (!best) continue;
      const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; const x = b.e.x + (best.e.x - b.e.x) * t, z = b.e.z + (best.e.z - b.e.z) * t; pts.push(new THREE.Vector3(x, heightAt(x, z) + 0.15, z)); }
      cables.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableM));
    }
  }

  function loadSite() {
    if (!S.site) return;
    buildTerrain(S.site);
    for (const b of built) objs.remove(b.g); built.length = 0;
    for (const r of rovers) objs.remove(r.g); rovers.length = 0;
    for (const l of landers) objs.remove(l); landers.length = 0;
    for (const e of S.moon.built) placeEntry(e);
    for (const L of S.moon.landers) addLanderMesh(L);
    ensureRovers(); rebuildCables();
    showIce(iceShown);
  }

  // ---------- Camera (top-down from orbit) ----------
  const view = { tx: 0, tz: 20, yaw: 0.6, pitch: 0.95, dist: 170 };
  const keys = {};
  addEventListener('keydown', (e) => { keys[e.code] = true; });
  addEventListener('keyup', (e) => { keys[e.code] = false; });

  // ---------- Placement ----------
  let placing = null; // { kind, ghost, ok }
  const ray = new THREE.Raycaster();
  function startPlacing(kind) {
    cancelPlacing();
    const g = model(kind); ghostify(g, M.ghost); objs.add(g);
    placing = { kind, g, ok: false, ry: 0 };
  }
  function cancelPlacing() { if (placing) { objs.remove(placing.g); placing = null; } }
  function validate(kind, x, z) {
    const f = FOOT[kind];
    if (Math.hypot(x, z) > BASE_R) return 'Too far from the landing zone (robots work within ' + BASE_R + ' m).';
    let hmin = 1e9, hmax = -1e9;
    for (const [dx, dz] of [[-f, -f], [f, -f], [-f, f], [f, f], [0, 0]]) { const h = heightAt(x + dx, z + dz); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); }
    if (hmax - hmin > Math.max(1.2, f * 0.35)) return 'Ground too steep here.';
    for (const b of built) if (Math.hypot(b.e.x - x, b.e.z - z) < FOOT[b.e.kind] + f + 1.5) return 'Too close to the ' + CARGO[b.e.kind].name.toLowerCase() + '.';
    for (const L of S.moon.landers) if (Math.hypot(L.x - x, L.z - z) < FOOT.lander + f + 1) return 'A lander is parked here.';
    if (kind === 'drill' && !iceAt(x, z)) return 'The ice extractor has to sit on mapped ice (blue, inside the shadowed crater).';
    if (kind === 'sinter' && Math.hypot(x, z) < 26) return 'Keep the pad away from the landers at the drop zone.';
    return null;
  }
  function pointerGround(ndc) {
    if (!terrain) return null;
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObject(terrain, false)[0];
    return hit ? hit.point : null;
  }

  // ---------- Landing animation ----------
  let descent = null;
  function landingSpot() {
    const i = S.moon.landers.length;
    const a = i * 2.39996, d = 32 + i * 5;
    return { x: Math.cos(a) * d, z: Math.sin(a) * d };
  }
  function descend(onDone, ok) {
    const spot = landingSpot();
    const g = model('lander'); objs.add(g);
    descent = { g, spot, t: 0, onDone, ok, gy: heightAt(spot.x, spot.z) };
    g.position.set(spot.x + 300, descent.gy + 420, spot.z - 200);
  }

  const moon = {
    scene, camera: cam, texImage: moonTex.image, inputActive: false, selected: null,
    get mode() { return S.site ? 'local' : 'globe'; },
    markers, loadSite, heightAt, iceAt, showIce, get iceShown() { return iceShown; },
    startPlacing, cancelPlacing, get placing() { return placing; },
    descend, get descending() { return !!descent; }, get descentInfo() { return descent; },
    view,
    // ---- input from the desk viewport ----
    pointer: { ndc: new THREE.Vector2(), down: false, btn: 0, sx: 0, sy: 0, moved: false, lx: 0, ly: 0 },
    onDown(e, ndc) { const p = this.pointer; p.down = true; p.btn = e.button; p.sx = p.lx = e.clientX; p.sy = p.ly = e.clientY; p.moved = false; p.ndc.copy(ndc); },
    onMove(e, ndc) {
      const p = this.pointer; p.ndc.copy(ndc);
      if (!p.down) return;
      const dx = e.clientX - p.lx, dy = e.clientY - p.ly; p.lx = e.clientX; p.ly = e.clientY;
      if (Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy) > 5) p.moved = true;
      if (!S.site) { gView.yaw -= dx * 0.006; gView.pitch = THREE.MathUtils.clamp(gView.pitch - dy * 0.006, -1.4, 1.4); return; }
      if (p.btn === 2 || e.shiftKey) { view.yaw -= dx * 0.006; view.pitch = THREE.MathUtils.clamp(view.pitch + dy * 0.004, 0.35, 1.45); }
      else if (p.btn === 0 && !placing) {
        const k = view.dist / 700; const c = Math.cos(view.yaw), s = Math.sin(view.yaw);
        view.tx -= (dx * c + dy * s) * k; view.tz -= (-dx * s + dy * c) * k;
        const d = Math.hypot(view.tx, view.tz); if (d > BASE_R + 100) { view.tx *= (BASE_R + 100) / d; view.tz *= (BASE_R + 100) / d; }
      }
    },
    onUp(e, ndc) {
      const p = this.pointer; p.down = false;
      if (p.moved) return null;
      if (!S.site) {
        ray.setFromCamera(ndc, cam);
        const hit = ray.intersectObjects(Object.values(markers), false)[0];
        return hit ? { site: hit.object.userData.site } : null;
      }
      if (e.button === 2 && placing) { cancelPlacing(); return { cancel: true }; }
      if (e.button === 0 && placing) {
        const pt = pointerGround(ndc); if (!pt) return null;
        const err = validate(placing.kind, pt.x, pt.z);
        if (err) return { error: err };
        const entry = { kind: placing.kind, x: pt.x, z: pt.z, ry: placing.ry, progress: 0, done: false };
        S.moon.cargo[placing.kind]--;
        S.moon.built.push(entry); placeEntry(entry);
        const kind = placing.kind; cancelPlacing(); save(); changed();
        return { placed: kind };
      }
      return null;
    },
    onWheel(e) { if (!S.site) gView.dist = THREE.MathUtils.clamp(gView.dist * (1 + Math.sign(e.deltaY) * 0.1), 160, 600); else view.dist = THREE.MathUtils.clamp(view.dist * (1 + Math.sign(e.deltaY) * 0.1), 25, 420); },
    rotatePlacing() { if (placing) placing.ry += Math.PI / 4; },
    focusOn(x, z) { view.tx = x; view.tz = z; },

    // ---- simulation and drawing ----
    stats: { prod: 0, cons: 0, cap: 0, kwh: 0, lit: true, offline: false, waterRate: 0, o2Rate: 0, commLink: true },
    update(dt, dh, aspect) {
      cam.aspect = aspect; cam.updateProjectionMatrix();
      fx.setScale(innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)));
      glow.setScale(innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)));
      globe.visible = !S.site; local.visible = !!S.site;
      if (!S.site) {
        globe.rotation.y += dt * 0.01;
        for (const k in markers) { const m = markers[k]; m.userData.ring.scale.setScalar(1 + 0.25 * Math.sin(performance.now() / 300)); }
        cam.position.set(Math.sin(gView.yaw) * Math.cos(gView.pitch), Math.sin(gView.pitch), Math.cos(gView.yaw) * Math.cos(gView.pitch)).multiplyScalar(gView.dist);
        cam.lookAt(0, 0, 0);
        stars.position.copy(cam.position);
        return;
      }
      if (!terrain || terrain.userData.site !== S.site) { loadSite(); terrain.userData.site = S.site; }
      ensureRovers();
      // keyboard pan / rotate
      const sp = view.dist * 0.9 * dt, c = Math.cos(view.yaw), s = Math.sin(view.yaw);
      if (this.inputActive) {
        let mx = 0, mz = 0;
        if (keys.KeyW || keys.ArrowUp) mz -= 1; if (keys.KeyS || keys.ArrowDown) mz += 1;
        if (keys.KeyA || keys.ArrowLeft) mx -= 1; if (keys.KeyD || keys.ArrowRight) mx += 1;
        view.tx += (mx * c + mz * s) * sp; view.tz += (-mx * s + mz * c) * sp;
        if (keys.KeyQ) view.yaw += dt * 1.2; if (keys.KeyE) view.yaw -= dt * 1.2;
      }
      view.lift = descent ? Math.max(0, (descent.alt ?? 400) + 3) : (view.lift || 0) * Math.max(0, 1 - dt * 2);
      const ty = heightAt(view.tx, view.tz) + view.lift;
      cam.position.set(view.tx + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, ty + Math.sin(view.pitch) * view.dist, view.tz + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
      cam.lookAt(view.tx, ty, view.tz);
      stars.position.copy(cam.position);

      // Sun: circles the horizon at the poles; rises and sets at the equator
      const ph = (S.hours / SYNODIC) % 1;
      let el, az = ph * Math.PI * 2 + 0.8, lit;
      if (site.night) { el = Math.sin(ph * Math.PI * 2) * 1.2; lit = el > 0.02; }
      else { el = THREE.MathUtils.degToRad(13 + 2 * Math.sin(ph * Math.PI * 2)); lit = ((ph * 5) % 1) < site.sun; }
      const sd = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
      sun.position.copy(sd).multiplyScalar(1200).add(new THREE.Vector3(view.tx, 0, view.tz));
      sun.target.position.set(view.tx, 0, view.tz);
      sun.intensity += ((lit ? 5.5 : 0.0) - sun.intensity) * Math.min(1, dt * 2);
      sunDisc.position.copy(sd).multiplyScalar(4000).add(cam.position); sunDisc.visible = el > -0.02 && lit;
      amb.intensity = lit ? 0.9 : 0.55;
      for (const b of built) if (b.e.kind === 'solar' && b.g.userData.head) b.g.userData.head.rotation.y = -az + Math.PI / 2;

      // ghost follows the mouse
      if (placing) {
        const pt = pointerGround(this.pointer.ndc);
        if (pt) {
          placing.g.position.copy(pt); placing.g.rotation.y = placing.ry;
          const err = validate(placing.kind, pt.x, pt.z);
          if (placing.ok !== !err) { placing.ok = !err; ghostify(placing.g, err ? M.bad : M.ghost); }
          placing.err = err;
        }
      }

      // ---- Power, construction, resources (game hours dh) ----
      const st = this.stats;
      st.commLink = !(site.relay && S.orbit.relay < 1);
      let prod = 0, cons = 0, cap = 0;
      for (const b of built) {
        if (!b.e.done) continue;
        const c2 = CARGO[b.e.kind];
        if (c2.kw > 0) prod += c2.kw; else if (c2.kw < 0) cons -= c2.kw;
        if (c2.kwh) cap += c2.kwh;
      }
      st.capKw = prod; st.cap = cap; st.cons = cons; st.lit = lit;
      st.prod = lit ? prod : 0;
      S.moon.battery = Math.max(0, Math.min(cap, (S.moon.battery || 0) + (st.prod - cons) * dh));
      st.offline = cons > 0 && st.prod < cons && S.moon.battery <= 0.01;
      st.kwh = S.moon.battery;
      const powered = (k) => built.some((b) => b.e.done && b.e.kind === k) && !st.offline;
      // resources
      const drills = built.filter((b) => b.e.done && b.e.kind === 'drill').length;
      const isrus = built.filter((b) => b.e.done && b.e.kind === 'isru').length;
      const hasDepot = powered('depot');
      st.waterRate = powered('drill') ? drills * 8 : 0;
      S.moon.water = (S.moon.water || 0) + st.waterRate * dh;
      st.o2Rate = 0;
      if (powered('isru')) {
        if (site.ice) { const use = Math.min(S.moon.water, isrus * 4 * dh); S.moon.water -= use; S.moon.o2 = (S.moon.o2 || 0) + use * 0.889 * (hasDepot ? 1 : 0.2); S.moon.h2 = (S.moon.h2 || 0) + use * 0.111 * (hasDepot ? 1 : 0); st.o2Rate = dh > 0 ? use * 0.889 / dh : 0; }
        else { const o = isrus * 1.5 * dh * (hasDepot ? 1 : 0.2); S.moon.o2 = (S.moon.o2 || 0) + o; st.o2Rate = isrus * 1.5; }
      }
      if (S.moon.water > 0 && !S.milestones.water) milestone('water');
      if (prod >= 60 && !S.milestones.power) milestone('power');

      // construction jobs for rovers
      const jobs = built.filter((b) => !b.e.done);
      for (const rv of rovers) {
        const g = rv.g; rv.t += dt;
        if (!st.commLink) { rv.state = 'nolink'; continue; }
        if (rv.job && rv.job.e.done) rv.job = null;
        if (!rv.job) {
          let best = null, bd = 1e9;
          for (const j of jobs) { const n = rovers.filter((o) => o.job === j).length; const d = Math.hypot(j.e.x - g.position.x, j.e.z - g.position.z) + n * 60; if (d < bd) { bd = d; best = j; } }
          rv.job = best; rv.state = best ? 'drive' : 'idle';
          if (best) { const a = Math.random() * 6.28, rr = FOOT[best.e.kind] + 2.5; rv.tx = best.e.x + Math.cos(a) * rr; rv.tz = best.e.z + Math.sin(a) * rr; }
        }
        if (rv.state === 'drive') {
          const dx = rv.tx - g.position.x, dz = rv.tz - g.position.z, d = Math.hypot(dx, dz);
          if (d < 0.6) rv.state = 'build';
          else {
            const v = Math.min(d, 9 * dt);
            g.position.x += dx / d * v; g.position.z += dz / d * v;
            const want = Math.atan2(dx, dz); let df = want - g.rotation.y; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI; g.rotation.y += df * Math.min(1, dt * 5);
            if (Math.random() < 0.3) fx.emit(g.position.x, g.position.y + 0.2, g.position.z, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, { size: 0.5, grow: 0.3, life: 1.2, alpha: 0.35, drag: 0, grav: 1.62, color: [0.6, 0.58, 0.55] });
          }
        } else if (rv.state === 'build' && rv.job) {
          const j = rv.job;
          g.rotation.y += ((Math.atan2(j.e.x - g.position.x, j.e.z - g.position.z)) - g.rotation.y) * Math.min(1, dt * 3);
          g.userData.arm.rotation.x = -0.3 + Math.sin(rv.t * 4) * 0.3;
          if (!st.offline || j.e.kind === 'solar' || j.e.kind === 'battery') {
            j.e.progress += dh / CARGO[j.e.kind].hours;
            if (Math.random() < 0.5) glow.emit(j.e.x + (Math.random() - 0.5) * FOOT[j.e.kind], j.g.position.y + Math.random() * 3, j.e.z + (Math.random() - 0.5) * FOOT[j.e.kind], (Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 3, { size: 0.25, grow: 0, life: 0.5, alpha: 1, drag: 0, grav: 1.62, color: [1, 0.8, 0.4] });
          }
          if (j.e.progress >= 1) {
            j.e.progress = 1; j.e.done = true; realify(j.g); j.ring.visible = false;
            news(CARGO[j.e.kind].name + ' complete at ' + SITES[S.site].name + '.', 'good');
            if (j.e.kind === 'hab') milestone('habitat');
            if (j.e.kind === 'sinter') S.moon.padBuilt = true;
            rebuildCables(); save(); changed();
          }
        }
        g.position.y = heightAt(g.position.x, g.position.z);
      }
      for (const b of built) if (!b.e.done) { b.ring.geometry.dispose(); b.ring.geometry = new THREE.RingGeometry(FOOT[b.e.kind] * 0.9 + 1, FOOT[b.e.kind] * 0.9 + 1.6, 40, 1, 0, Math.max(0.01, b.e.progress * Math.PI * 2)); }

      // landing animation
      if (descent) {
        const D = descent; D.t += dt;
        const T = 14, k = Math.min(1, D.t / T);
        const e = 1 - Math.pow(1 - k, 2.4);
        const x = D.spot.x + 300 * (1 - e), z = D.spot.z - 200 * (1 - e), y = D.gy + 420 * Math.pow(1 - k, 1.6);
        D.g.position.set(x, y, z);
        D.g.rotation.z = (1 - e) * 0.5;
        const alt = y - D.gy;
        if (alt < 60 && k < 1) {
          const pad = S.moon.padBuilt;
          // in vacuum the blast throws dust in flat, straight sheets
          const k2 = 1 - alt / 60;
          for (let i = 0; i < (pad ? 3 : 14); i++) { const a = Math.random() * 6.28, v = 30 + Math.random() * 50; fx.emit(x + Math.cos(a) * 3, D.gy + 0.3, z + Math.sin(a) * 3, Math.cos(a) * v, 0.5 + Math.random() * 2.5, Math.sin(a) * v, { size: 2.5, grow: 5, life: 1.4, alpha: 0.16 * k2, drag: 0, grav: 1.62, color: [0.7, 0.68, 0.64] }); }
        }
        if (k < 1) glow.emit(x, y + 0.5, z, (Math.random() - 0.5) * 2, -20, (Math.random() - 0.5) * 2, { size: 1.6, grow: 2, life: 0.25, alpha: 0.6, drag: 0, color: [1, 0.75, 0.45] });
        D.alt = alt; D.v = (420 * 1.6 * Math.pow(1 - k, 0.6)) / T;
        view.tx += (x - view.tx) * Math.min(1, dt * 5); view.tz += (z - view.tz) * Math.min(1, dt * 5);
        view.dist += (110 - view.dist) * Math.min(1, dt);
        if (k >= 1) {
          const ok = D.ok; descent = null;
          if (ok) { S.moon.landers.push({ x: D.spot.x, z: D.spot.z }); landers.push(D.g); }
          else { objs.remove(D.g); for (let i = 0; i < 300; i++) { const v = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).normalize().multiplyScalar(10 + Math.random() * 40); glow.emit(x, D.gy + 1, z, v.x, v.y, v.z, { size: 2, grow: 3, life: 1.2, alpha: 0.9, drag: 0, grav: 1.62, color: [1, 0.6, 0.25] }); fx.emit(x, D.gy + 1, z, v.x * 0.7, v.y * 0.7, v.z * 0.7, { size: 1, grow: 1, life: 4, alpha: 0.6, drag: 0, grav: 1.62, color: [0.5, 0.48, 0.45] }); } }
          D.onDone(ok);
        }
      }
      if (lzRing) lzRing.material.opacity = 0.35 + 0.25 * Math.sin(performance.now() / 400);
      fx.update(dt); glow.update(dt);
    },
    checklist() {
      const done = (k) => S.moon.built.some((b) => b.kind === k && b.done);
      const st = this.stats;
      const demand = st.cons + 10;
      const avg = (st.capKw || 0) * (site ? site.sun : 0.8);
      return [
        { label: 'Habitat built', ok: done('hab') },
        { label: 'Life support running', ok: done('ecls') && !st.offline },
        { label: 'Power: average sunlight output covers demand', ok: avg >= demand && done('solar'), info: avg.toFixed(0) + ' / ' + demand.toFixed(0) + ' kW' },
        { label: 'Battery storage for shadows' + (site && site.night ? ' and the 14-day night' : ''), ok: (st.cap || 0) >= (site && site.night ? 3000 : 600), info: (st.cap || 0) + ' kWh' },
        { label: 'Sintered landing pad', ok: done('sinter') },
        { label: 'Oxygen production (1 t in store)', ok: (S.moon.o2 || 0) >= 1000, info: ((S.moon.o2 || 0) / 1000).toFixed(2) + ' t' },
        { label: 'Propellant depot for the trip home', ok: done('depot') },
      ];
    },
  };
  return moon;
}
