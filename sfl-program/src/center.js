// The SFL Mission Control room: tiered rows of consoles facing a wall of giant screens,
// flight controllers at work, people walking the aisles, and the player's own station.
import * as THREE from 'three';
import { makePerson, randomLook, pose } from './people.js';
import { canvasTex, noiseTex, worldMap, rng, moonTexture } from './tex.js';
import { buildRocket, defaultDesign } from './rocket.js';
import { S, dateStr, money } from './state.js';
import { MILESTONES } from './data.js';

export const ROOM = { W: 56, D: 48, H: 13 };
const ROW0 = -11, ROWD = 4.4, ROWS = 5, STEP = 0.62;
const HALF_W = ROOM.W / 2, HALF_D = ROOM.D / 2, BACK = 17;

export function floorAt(x, z) {
  if (z < ROW0) return 0;
  const i = Math.floor((z - ROW0) / ROWD);
  return (Math.min(i, ROWS) + 1) * STEP;
}

const POSITIONS = ['FLIGHT', 'CAPCOM', 'FIDO', 'GUIDO', 'RETRO', 'EECOM', 'GNC', 'INCO', 'SURGEON', 'BOOSTER', 'PAO', 'NETWORK', 'FAO', 'PROP', 'EVA', 'ROBO', 'LAND', 'POWER', 'COMM', 'GEO', 'ISRU', 'HAB', 'ORBIT', 'TRAJ', 'RANGE', 'WEATHER', 'RECOVERY', 'SAFETY', 'PAYLOAD', 'LIFE SCI'];

export function buildCenter(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070b);
  scene.fog = new THREE.Fog(0x05070b, 40, 90);
  const r = rng(1969);
  const colliders = [];     // [x0, x1, z0, z1]
  const people = [];        // seated controllers
  const walkers = [];
  const animTex = [];       // monitor textures that refresh
  let center_globe = null;

  // Environment map for glossy reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.BoxGeometry(40, 20, 40), new THREE.MeshBasicMaterial({ color: 0x0a0e16, side: THREE.BackSide })));
  for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(30, 0.3, 1), new THREE.MeshBasicMaterial({ color: 0xffeacc })); l.position.set(0, 9.5, -15 + i * 6); envScene.add(l); }
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(20, 8), new THREE.MeshBasicMaterial({ color: 0x4aa8ff })); scr.position.set(0, 4, -19.5); envScene.add(scr);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;

  // Materials
  const carpetTex = noiseTex(256, '#1d2430', 26, 3, 600); carpetTex.repeat.set(14, 12);
  const carpet = new THREE.MeshStandardMaterial({ color: 0xa9b4c9, map: carpetTex, roughness: 0.95 });
  const panelTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#121822'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { g.fillStyle = x % 32 ? '#161e2a' : '#0e141d'; g.fillRect(x, 0, 14, h); }
  });
  panelTex.wrapS = panelTex.wrapT = THREE.RepeatWrapping; panelTex.repeat.set(10, 3);
  const wallM = new THREE.MeshStandardMaterial({ color: 0x9aa6bb, map: panelTex, roughness: 0.85 });
  const deskM = new THREE.MeshStandardMaterial({ color: 0x5d6673, roughness: 0.45, metalness: 0.25 });
  const deskTopM = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.1 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.4 });
  const chairM = new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.8 });
  const ledM = new THREE.MeshBasicMaterial({ color: 0x8fd3ff });
  const ceilM = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 1 });
  const lightPanelM = new THREE.MeshBasicMaterial({ color: 0xfff1da });

  // Floor tiers
  for (let i = 0; i <= ROWS; i++) {
    const z0 = ROW0 + i * ROWD, top = (i + 1) * STEP;
    const b = new THREE.Mesh(new THREE.BoxGeometry(ROOM.W, top, BACK - z0), carpet);
    b.position.set(0, top / 2, (z0 + BACK) / 2); b.receiveShadow = true; scene.add(b);
    const led = new THREE.Mesh(new THREE.BoxGeometry(ROOM.W, 0.025, 0.04), ledM); led.position.set(0, top - 0.015, z0 - 0.01); scene.add(led);
  }
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.W, ROW0 + HALF_D), carpet);
  pit.rotation.x = -Math.PI / 2; pit.position.set(0, 0, (ROW0 - HALF_D) / 2); scene.add(pit);

  // Walls and ceiling
  const wall = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallM); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
  wall(ROOM.W, ROOM.H, 0, ROOM.H / 2, -HALF_D, 0);
  wall(ROOM.W, ROOM.H, 0, ROOM.H / 2, BACK, Math.PI);
  wall(BACK + HALF_D, ROOM.H, -HALF_W, ROOM.H / 2, (BACK - HALF_D) / 2, Math.PI / 2);
  wall(BACK + HALF_D, ROOM.H, HALF_W, ROOM.H / 2, (BACK - HALF_D) / 2, -Math.PI / 2);
  colliders.push([-99, 99, BACK - 0.4, 99], [-99, 99, -99, -HALF_D + 0.4], [-99, -HALF_W + 0.4, -99, 99], [HALF_W - 0.4, 99, -99, 99]);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.W, BACK + HALF_D), ceilM); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, ROOM.H, (BACK - HALF_D) / 2); scene.add(ceil);
  for (let i = 0; i < 6; i++) for (const x of [-16, 0, 16]) {
    const lp = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 0.7), lightPanelM); lp.position.set(x, ROOM.H - 0.05, -18 + i * 6.5); scene.add(lp);
  }

  // Lights
  scene.add(new THREE.HemisphereLight(0x9cb8ff, 0x1a1f28, 0.55));
  for (let i = 0; i < 4; i++) for (const x of [-14, 14]) {
    const pl = new THREE.PointLight(0xffe6c4, 70, 26, 1.6); pl.position.set(x, ROOM.H - 1.5, -16 + i * 11); scene.add(pl);
  }
  const screenGlow = new THREE.PointLight(0x5aa8ff, 120, 34, 1.5); screenGlow.position.set(0, 6, -19); scene.add(screenGlow);

  // ---------- Big screens ----------
  const mkScreen = (w, h, tex, x, y, z, ry) => {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, h + 0.5, 0.3), darkM); g.add(frame);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); m.position.z = 0.16; g.add(m);
    g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
    return m;
  };
  const leftTex = canvasTex(1024, 576, () => {});
  const rightTex = canvasTex(1024, 576, () => {});
  const centerTex = canvasTex(1280, 720, () => {});
  const clockTex = canvasTex(1024, 96, () => {});
  const centerScreen = mkScreen(21, 11.8, centerTex, 0, 6.6, -HALF_D + 0.35, 0);
  mkScreen(13, 7.3, leftTex, -19.5, 6.4, -HALF_D + 1.6, 0.22);
  mkScreen(13, 7.3, rightTex, 19.5, 6.4, -HALF_D + 1.6, -0.22);
  mkScreen(12, 1.1, clockTex, 0, 12.25, -HALF_D + 0.35, 0);

  // Wall decor: flag, program banner, mission patches
  const flagTex = canvasTex(570, 300, (g) => {
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#fff' : '#b22234'; g.fillRect(0, i * 300 / 13, 570, 300 / 13 + 1); }
    g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 228, 161);
    g.fillStyle = '#fff'; for (let y = 0; y < 9; y++) for (let x = 0; x < (y % 2 ? 5 : 6); x++) { g.beginPath(); g.arc(19 + x * 38 + (y % 2) * 19, 9 + y * 17, 4.5, 0, 7); g.fill(); }
  });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 4), new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.9 }));
  flag.position.set(-HALF_W + 0.05, 8.5, 4); flag.rotation.y = Math.PI / 2; scene.add(flag);
  const bannerTex = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#0a1428'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d8b25a'; g.lineWidth = 10; g.beginPath(); g.arc(256, 256, 200, 0, 7); g.stroke();
    g.fillStyle = '#0f2650'; g.beginPath(); g.arc(256, 256, 190, 0, 7); g.fill();
    g.fillStyle = '#9fb7d8'; g.beginPath(); g.arc(330, 190, 46, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.ellipse(256, 280, 170, 60, -0.35, 0, 7); g.stroke();
    g.fillStyle = '#fff'; g.font = 'bold 120px Arial'; g.fillText('SFL', 150, 310);
    g.font = 'bold 76px Arial'; g.fillStyle = '#e9edf5'; g.fillText('SEARCH FOR', 500, 230); g.fillText('LIFE PROGRAM', 500, 320);
    g.font = '32px Arial'; g.fillStyle = '#d8b25a'; g.fillText('MISSION OPERATIONS CENTER', 504, 380);
  });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7 }));
  banner.position.set(HALF_W - 0.05, 8.5, 4); banner.rotation.y = -Math.PI / 2; scene.add(banner);
  const patchNames = ['MERCURY', 'GEMINI', 'APOLLO', 'SKYLAB', 'SHUTTLE', 'ISS', 'ARTEMIS', 'SFL-1'];
  patchNames.forEach((n, i) => {
    const t = canvasTex(256, 256, (g) => {
      const hue = (i * 47) % 360;
      g.fillStyle = `hsl(${hue},45%,30%)`; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
      g.strokeStyle = '#e8c868'; g.lineWidth = 10; g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 110, 40, 0, 7); g.fill();
      g.fillStyle = `hsl(${hue},45%,30%)`; g.beginPath(); g.arc(142, 100, 36, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.fillText(n, 128, 200);
    });
    const p = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
    p.position.set(-15.75 + i * 4.5, 9.5, BACK - 0.05); p.rotation.y = Math.PI; scene.add(p);
  });
  // Glass entrance doors at the back
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9fc7e8, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25 });
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 0.06), glassM); d.position.set(s * 0.82, floorAt(0, BACK - 1) + 1.3, BACK - 0.08); scene.add(d);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.7, 0.12), darkM); fr.position.set(s * 1.66, floorAt(0, BACK - 1) + 1.35, BACK - 0.08); scene.add(fr);
  }
  const exitTex = canvasTex(256, 64, (g) => { g.fillStyle = '#0a3'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#fff'; g.font = 'bold 44px Arial'; g.fillText('EXIT', 80, 48); });
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshBasicMaterial({ map: exitTex })); exitSign.position.set(0, floorAt(0, BACK - 1) + 3.1, BACK - 0.06); exitSign.rotation.y = Math.PI; scene.add(exitSign);

  // ---------- Console monitor textures ----------
  const apps = [];
  for (let i = 0; i < 12; i++) {
    const kind = i % 6;
    const c = document.createElement('canvas'); c.width = 384; c.height = 240;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const seed = r() * 1000;
    const draw = (t) => {
      const g = c.getContext('2d');
      g.fillStyle = '#031019'; g.fillRect(0, 0, 384, 240);
      g.fillStyle = '#0d3550'; g.fillRect(0, 0, 384, 18);
      g.fillStyle = '#9fe2ff'; g.font = 'bold 12px monospace'; g.fillText(['TELEMETRY', 'TRAJECTORY', 'POWER BUS', 'COMM LINK', 'WEATHER', 'PROP SYS'][kind] + '  ' + (100 + i), 6, 13);
      if (kind === 0 || kind === 5) {
        g.font = '12px monospace';
        for (let k = 0; k < 13; k++) { const v = Math.sin(t * 0.7 + k + seed) * 50 + 50; g.fillStyle = v > 90 ? '#ff6b5a' : v > 75 ? '#ffd24a' : '#6ef0a0'; g.fillText(('CH' + (k + 10)).padEnd(6) + v.toFixed(2).padStart(8) + '  ' + (k * 7 + 3).toString(16).toUpperCase().padStart(4, '0'), 8, 36 + k * 15); }
      } else if (kind === 1) {
        g.strokeStyle = '#2c5770'; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(0, 30 + k * 40); g.lineTo(384, 30 + k * 40); g.stroke(); }
        g.strokeStyle = '#69f0ff'; g.lineWidth = 2; g.beginPath();
        for (let x = 0; x < 384; x += 3) { const y = 140 - Math.sin(x * 0.02 + seed) * 70 * Math.min(1, x / 200); x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.lineWidth = 1;
        const px = (t * 30 + seed) % 384; g.fillStyle = '#fff'; g.beginPath(); g.arc(px, 140 - Math.sin(px * 0.02 + seed) * 70 * Math.min(1, px / 200), 4, 0, 7); g.fill();
      } else if (kind === 2) {
        for (let k = 0; k < 8; k++) { const v = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.5 + k * 1.7 + seed)); g.fillStyle = '#123'; g.fillRect(20 + k * 44, 40, 30, 180); g.fillStyle = v > 0.8 ? '#ffd24a' : '#4fd18b'; g.fillRect(20 + k * 44, 40 + 180 * (1 - v), 30, 180 * v); }
      } else if (kind === 3) {
        g.strokeStyle = '#6ef0a0'; g.beginPath();
        for (let x = 0; x < 384; x += 2) { const y = 130 + Math.sin(x * 0.11 + t * 6 + seed) * 30 * Math.sin(x * 0.013 + t) + (Math.random() - 0.5) * 6; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
        g.fillStyle = '#9fe2ff'; g.font = '12px monospace'; g.fillText('S-BAND  LOCK  ' + (2200 + (seed | 0) % 90) + ' MHz   SNR ' + (18 + Math.sin(t) * 2).toFixed(1) + ' dB', 8, 225);
      } else {
        g.save(); g.translate(0, 18); worldMap(g, 384, 222, t + seed); g.restore();
      }
    };
    draw(0); apps.push({ tex, draw });
  }
  animTex.push(...apps);
  const monitorGeo = new THREE.PlaneGeometry(0.85, 0.53);
  const monFrameGeo = new THREE.BoxGeometry(0.9, 0.58, 0.04);

  const nameplate = (text, green) => canvasTex(256, 48, (g) => {
    g.fillStyle = green ? '#0b3d1d' : '#1a1d22'; g.fillRect(0, 0, 256, 48);
    g.fillStyle = green ? '#7dffa8' : '#e9e2c8'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.fillText(text, 128, 34);
  });

  // ---------- Consoles ----------
  const playerStation = { x: 0, z: 0, floor: 0 };
  let posIdx = 0;
  const addConsoleRow = (z, floor, groups, row) => {
    for (const [x0, x1] of groups) {
      const w = x1 - x0, cx = (x0 + x1) / 2;
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.74, 0.8), deskM); base.position.set(cx, floor + 0.37, z - 0.1); scene.add(base);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, 1.0), deskTopM); top.position.set(cx, floor + 0.765, z); scene.add(top);
      const riser = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.35), deskM); riser.position.set(cx, floor + 1.12, z - 0.4); riser.rotation.x = -0.18; scene.add(riser);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, 0.02), ledM); edge.position.set(cx, floor + 0.74, z + 0.5); scene.add(edge);
      colliders.push([x0 - 0.1, x1 + 0.1, z - 0.6, z + 0.55]);
      const n = Math.round(w / 3.7);
      for (let k = 0; k < n; k++) {
        const sx = x0 + (k + 0.5) * (w / n);
        const isPlayer = row === 2 && x0 > 0 && k === 1;
        for (const off of [-0.48, 0.48]) {
          const fr = new THREE.Mesh(monFrameGeo, darkM); fr.position.set(sx + off, floor + 1.18, z - 0.3); fr.rotation.x = -0.12; scene.add(fr);
          const app = isPlayer ? null : apps[(posIdx * 2 + (off > 0 ? 1 : 0)) % apps.length];
          const mon = new THREE.Mesh(monitorGeo, new THREE.MeshBasicMaterial({ map: isPlayer ? playerScreenTex : app.tex, toneMapped: false }));
          mon.position.set(sx + off, floor + 1.18, z - 0.275); mon.rotation.x = -0.12; scene.add(mon);
        }
        const kb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.025, 0.17), darkM); kb.position.set(sx, floor + 0.8, z + 0.15); scene.add(kb);
        const np = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.12), new THREE.MeshBasicMaterial({ map: nameplate(isPlayer ? 'SFL LEAD' : POSITIONS[posIdx % POSITIONS.length], isPlayer) }));
        np.position.set(sx, floor + 0.68, z + 0.51); scene.add(np);
        // chair
        const ch = new THREE.Group();
        const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.5), chairM); seat.position.y = 0.48; ch.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.07), chairM); back.position.set(0, 0.85, 0.26); back.rotation.x = 0.12; ch.add(back);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), darkM); pole.position.y = 0.24; ch.add(pole);
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 5), darkM); foot.position.y = 0.04; ch.add(foot);
        ch.position.set(sx, floor, z + 1.15); scene.add(ch);
        if (isPlayer) {
          playerStation.x = sx; playerStation.z = z; playerStation.floor = floor; playerStation.chair = ch;
          const glow = new THREE.PointLight(0x5dff9a, 1.2, 3, 2); glow.position.set(sx, floor + 1.6, z + 0.6); scene.add(glow);
          const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 12), new THREE.MeshBasicMaterial({ color: 0x5dff9a })); beacon.position.set(sx + 1.2, floor + 1.55, z - 0.35); scene.add(beacon);
          playerStation.beacon = beacon;
        } else if (r() < 0.78) {
          const p = makePerson(randomLook(r));
          p.position.set(sx, floor, z + 1.1); p.rotation.y = Math.PI;
          p.userData.home = p.position.clone(); p.userData.mode = 'type';
          scene.add(p); people.push(p);
        }
        posIdx++;
      }
    }
  };
  const playerScreenTex = canvasTex(384, 240, (g) => {
    g.fillStyle = '#02140a'; g.fillRect(0, 0, 384, 240);
    g.fillStyle = '#7dffa8'; g.font = 'bold 30px Arial'; g.fillText('SFL MISSION OS', 70, 90);
    g.font = '18px Arial'; g.fillText('Science Lead station', 110, 125); g.fillText('Sit down to log in  [E]', 95, 175);
  });
  addConsoleRow(-16.5, 0, [[-12, 12]], -1);
  for (let i = 0; i < ROWS; i++) {
    const z = ROW0 + i * ROWD + 0.9;
    addConsoleRow(z, (i + 1) * STEP, [[-21.5, -2.6], [2.6, 21.5]], i);
  }

  // ---------- Lobby at the back: model rocket, Moon globe, plants, benches ----------
  const lobbyY = floorAt(0, 14);
  const pedM = new THREE.MeshStandardMaterial({ color: 0x20262f, roughness: 0.4, metalness: 0.5 });
  const spot = (x, z) => { const l = new THREE.SpotLight(0xfff0d8, 60, 14, 0.5, 0.5, 1.5); l.position.set(x, lobbyY + 7, z + 1.5); l.target.position.set(x, lobbyY + 1.5, z); scene.add(l, l.target); };
  {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.9, 32), pedM); ped.position.set(-9, lobbyY + 0.45, 14); scene.add(ped);
    const model = buildRocket(defaultDesign()); model.scale.setScalar(0.06); model.position.set(-9, lobbyY + 0.9 + 0.1, 14); scene.add(model);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), new THREE.MeshBasicMaterial({ map: canvasTex(256, 64, (g) => { g.fillStyle = '#111'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#d8b25a'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.fillText('SFL-1 LUNAR LIFTER', 128, 28); g.fillStyle = '#aaa'; g.font = '16px Arial'; g.fillText('1:16 scale model', 128, 52); }) }));
    plaque.position.set(-9, lobbyY + 0.5, 15.27); plaque.rotation.y = 0; scene.add(plaque);
    spot(-9, 14);
    const ped2 = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 0.9, 32), pedM); ped2.position.set(9, lobbyY + 0.45, 14); scene.add(ped2);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 32), new THREE.MeshStandardMaterial({ map: moonTexture(1024), roughness: 0.9 }));
    globe.position.set(9, lobbyY + 2.2, 14); scene.add(globe); center_globe = globe;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.03, 8, 64), new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 0.9, roughness: 0.3 })); ring.position.copy(globe.position); ring.rotation.x = Math.PI / 2 - 0.12; scene.add(ring);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), pedM); stem.position.set(9, lobbyY + 1.15, 14); scene.add(stem);
    spot(9, 14);
    colliders.push([-10.3, -7.7, 12.7, 15.3], [7.9, 10.1, 12.9, 15.1]);
    // plants and benches
    const potM = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.7 }), leafM = new THREE.MeshStandardMaterial({ color: 0x2f6b34, roughness: 0.8 });
    for (const [x, z] of [[-26, 16.2], [26, 16.2], [-26, 12], [26, 12], [-3.2, 16.3], [3.2, 16.3]]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.7, 16), potM); pot.position.set(x, lobbyY + 0.35, z); scene.add(pot);
      for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), leafM); l.scale.set(0.6, 1.6, 0.6); l.position.set(x + (r() - 0.5) * 0.5, lobbyY + 1.1 + r() * 0.6, z + (r() - 0.5) * 0.5); l.rotation.set((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8); scene.add(l); }
      colliders.push([x - 0.45, x + 0.45, z - 0.45, z + 0.45]);
    }
    const benchM = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.6 });
    for (const x of [-20, 20]) { const bn = new THREE.Mesh(new THREE.BoxGeometry(3, 0.45, 0.6), benchM); bn.position.set(x, lobbyY + 0.23, 16.3); scene.add(bn); colliders.push([x - 1.5, x + 1.5, 16, 16.6]); }
    for (const x of [-18, 0, 18]) { const pl = new THREE.PointLight(0xffe6c4, 30, 16, 1.6); pl.position.set(x, 9, 14); scene.add(pl); }
  }

  // ---------- Walkers and the Director ----------
  const loops = [
    [[-24, 14], [-24, -15], [-14, -20], [14, -20], [24, -15], [24, 14]],
    [[0, 14], [0, -13], [-13.5, -13], [-13.5, -20], [-13.5, -13], [0, -13]],
    [[24, 15], [24, -14], [16, -19.5], [24, -14]],
    [[-18, 11.8], [18, 11.8], [18, 15.6], [-18, 15.6]],
  ];
  loops.forEach((pts, i) => {
    const p = makePerson(randomLook(r));
    p.userData.path = pts.map(([x, z]) => new THREE.Vector3(x, 0, z)); p.userData.wp = 0;
    p.position.set(pts[0][0], floorAt(pts[0][0], pts[0][1]), pts[0][1]);
    p.userData.carry = i % 2 === 0; p.userData.pause = 0;
    scene.add(p); walkers.push(p);
  });
  const director = makePerson({ skin: 0xc68a62, hair: 0x2a1c12, shirt: 0xf4f4f2, pants: 0x1c2230, long: false, bald: false, glasses: true, headset: false, tie: true, h: 1.02 });
  director.position.set(0.6, floorAt(0, 13), 13); director.rotation.y = 0;
  scene.add(director);

  // ---------- Screen drawing ----------
  let screenT = 0, appI = 0;
  const drawLeft = (t) => { const g = leftTex.image.getContext('2d'); worldMap(g, 1024, 576, t); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, 1024, 40); g.fillStyle = '#9fe2ff'; g.font = 'bold 24px monospace'; g.fillText('GROUND TRACKS  ·  TRACKING NETWORK', 16, 29); leftTex.needsUpdate = true; };
  const drawRight = (t, moonImg) => {
    const g = rightTex.image.getContext('2d');
    g.fillStyle = '#020407'; g.fillRect(0, 0, 1024, 576);
    if (moonImg) {
      g.save(); g.beginPath(); g.arc(380, 300, 230, 0, 7); g.clip();
      g.drawImage(moonImg, moonImg.width * 0.25, 0, moonImg.width * 0.5, moonImg.height, 150, 70, 460, 460);
      const sh = g.createRadialGradient(330, 250, 120, 380, 300, 240); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.65)'); g.fillStyle = sh; g.fillRect(0, 0, 1024, 576);
      g.restore();
    }
    g.fillStyle = '#9fe2ff'; g.font = 'bold 24px monospace';
    g.fillText(S.orbit.mapper ? 'LUNAR MAPPER  ·  LIVE MOSAIC' : 'GROUND TELESCOPE  ·  THE MOON', 16, 32);
    g.font = '20px monospace'; g.fillStyle = '#cfe7f5';
    const lines = [];
    lines.push('Distance   ' + (384400 + Math.sin(t * 0.01) * 21000).toFixed(0) + ' km');
    lines.push('Satellites ' + (S.orbit.mapper + S.orbit.relay));
    lines.push('Site       ' + (S.site ? S.site.toUpperCase() : 'NOT CHOSEN'));
    lines.push('Robots     ' + (S.moon.rovers || 0));
    lines.push('Structures ' + S.moon.built.filter((b) => b.done).length);
    lines.push('Water      ' + (S.moon.water || 0).toFixed(0) + ' kg');
    lines.forEach((l, i) => g.fillText(l, 660, 110 + i * 34));
    rightTex.needsUpdate = true;
  };
  const drawCenter = (t) => {
    const g = centerTex.image.getContext('2d'); const W = 1280, H = 720;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#061628'); bg.addColorStop(1, '#020812'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d8b25a'; g.font = 'bold 44px Arial'; g.fillText('SFL PROGRAM  ·  MISSION STATUS', 40, 70);
    g.fillStyle = '#cfe7f5'; g.font = '30px monospace';
    g.fillText('BUDGET      ' + money(S.money), 40, 150);
    g.fillText('MONTHLY     ' + money(S.monthly), 40, 195);
    g.fillText('REPUTATION  ' + S.rep.toFixed(0) + ' / 100', 40, 240);
    g.fillText('LAUNCHES    ' + S.launches + '   (' + S.fails + ' lost)', 40, 285);
    g.fillText('SPONSORS    ' + S.sponsors.length, 40, 330);
    g.fillStyle = '#9fe2ff'; g.font = 'bold 30px Arial'; g.fillText('MILESTONES', 700, 150);
    g.font = '26px Arial'; let y = 195;
    for (const k in MILESTONES) { const done = S.milestones[k]; g.fillStyle = done ? '#6ef0a0' : '#5b6b7c'; g.fillText((done ? '✔ ' : '○ ') + MILESTONES[k].name, 700, y); y += 40; }
    g.fillStyle = '#ffd24a'; g.font = 'bold 28px Arial';
    g.fillText(S.flight ? '● LIVE: ' + S.flight.status : 'Next window: ready when you are', 40, 660);
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    g.fillStyle = `rgba(255,80,60,${S.flight ? pulse : 0})`; g.beginPath(); g.arc(W - 60, 60, 16, 0, 7); g.fill();
    centerTex.needsUpdate = true;
  };
  const drawClock = () => {
    const g = clockTex.image.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 96);
    g.fillStyle = '#ff4a3a'; g.font = 'bold 56px monospace'; g.textAlign = 'center';
    const f = S.flight;
    const met = f && f.t != null ? (f.t < 0 ? 'T-' : 'T+') + fmt(Math.abs(f.t)) : '';
    g.fillText(dateStr(S.hours, true) + (met ? '   ' + met : ''), 512, 70); g.textAlign = 'left';
    clockTex.needsUpdate = true;
  };
  const fmt = (s) => { s = Math.floor(s); return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  let moonImg = null;
  const center = {
    scene, colliders, people, walkers, director, playerStation, floorAt,
    setMoonImage(img) { moonImg = img; },
    setCenterFeed(tex) { centerScreen.material.map = tex || centerTex; centerScreen.material.needsUpdate = true; },
    cheer: 0,
    update(dt, t, playerPos) {
      // Screens
      screenT += dt;
      if (screenT > 0.25) { screenT = 0; drawLeft(t); drawRight(t, moonImg); drawCenter(t); drawClock(); }
      const a = apps[appI++ % apps.length]; a.draw(t); a.tex.needsUpdate = true;
      if (center_globe) center_globe.rotation.y += dt * 0.1;
      playerStation.beacon.material.color.setHSL(0.38, 1, 0.35 + 0.25 * Math.sin(t * 4));
      // Controllers
      const cheering = center.cheer > 0; if (cheering) center.cheer -= dt;
      for (const p of people) pose(p, cheering ? 'cheerSit' : 'type', dt);
      // Walkers
      for (const w of walkers) {
        const u = w.userData;
        if (cheering) { pose(w, 'clap', dt); continue; }
        if (u.pause > 0) { u.pause -= dt; pose(w, 'stand', dt); continue; }
        const tgt = u.path[u.wp];
        const dx = tgt.x - w.position.x, dz = tgt.z - w.position.z, d = Math.hypot(dx, dz);
        if (d < 0.3) { u.wp = (u.wp + 1) % u.path.length; if (r() < 0.3) u.pause = 2 + r() * 4; continue; }
        const sp = 1.25 * dt;
        w.position.x += dx / d * sp; w.position.z += dz / d * sp;
        // keep clear of the player
        if (playerPos) { const px = w.position.x - playerPos.x, pz = w.position.z - playerPos.z, pd = Math.hypot(px, pz); if (pd < 0.8) { w.position.x += px / pd * (0.8 - pd); w.position.z += pz / pd * (0.8 - pd); } }
        const fy = floorAt(w.position.x, w.position.z);
        w.position.y += (fy - w.position.y) * Math.min(1, dt * 8);
        const want = Math.atan2(dx, dz);
        let diff = want - w.rotation.y; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        w.rotation.y += diff * Math.min(1, dt * 6);
        pose(w, 'walk', dt, { carry: u.carry });
      }
    },
  };
  return center;
}
