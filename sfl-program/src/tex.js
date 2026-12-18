// Textures drawn in code: the Moon, the Earth, the mission-control world map, carpet and panels.
import * as THREE from 'three';

export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); }

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Rough continent outlines (longitude, latitude)
export const LAND = [
  [[-168,66],[-162,70],[-140,70],[-125,72],[-95,75],[-80,73],[-62,66],[-56,52],[-66,45],[-70,42],[-76,35],[-81,31],[-80,25],[-83,29],[-90,30],[-97,26],[-97,21],[-90,21],[-87,15],[-83,9],[-79,8],[-86,13],[-92,15],[-105,20],[-110,24],[-115,30],[-118,34],[-124,40],[-124,48],[-133,56],[-148,60],[-158,57],[-166,60]],
  [[-50,60],[-42,60],[-20,70],[-20,80],[-40,83],[-60,80],[-72,77],[-55,70]],
  [[-79,8],[-72,12],[-62,10],[-50,0],[-35,-6],[-39,-15],[-48,-26],[-58,-35],[-65,-42],[-68,-50],[-73,-53],[-75,-46],[-73,-37],[-71,-25],[-70,-18],[-76,-14],[-81,-5],[-80,1]],
  [[-17,15],[-17,21],[-10,30],[-6,35],[10,37],[20,32],[32,31],[35,28],[43,12],[51,12],[44,-2],[40,-10],[40,-16],[35,-24],[33,-30],[27,-34],[19,-35],[15,-27],[12,-17],[13,-6],[9,-1],[9,4],[4,6],[-8,4],[-13,8]],
  [[-10,36],[-9,43],[-2,44],[-5,48],[0,50],[5,53],[8,57],[5,62],[15,69],[25,71],[40,67],[60,69],[70,73],[90,76],[110,77],[130,72],[150,71],[170,70],[180,66],[175,62],[160,60],[155,55],[141,53],[135,44],[127,38],[121,31],[121,23],[110,20],[106,10],[100,13],[100,3],[104,1],[98,8],[93,17],[88,22],[80,15],[77,8],[72,20],[67,25],[57,25],[52,27],[48,30],[56,24],[59,22],[52,16],[44,13],[39,21],[34,28],[35,36],[27,37],[26,40],[23,36],[20,40],[13,45],[15,40],[12,38],[8,44],[3,43],[-1,37]],
  [[114,-22],[122,-18],[130,-12],[137,-12],[142,-11],[146,-19],[153,-26],[150,-37],[141,-38],[135,-34],[129,-31],[115,-34]],
  [[-5,50],[1,51],[-2,56],[-5,58],[-6,54]],
  [[130,31],[141,36],[142,43],[139,40],[132,34]],
  [[44,-25],[50,-15],[49,-12],[44,-17]],
  [[95,5],[105,-6],[115,-8],[120,-9],[110,-3],[104,2]],
  [[167,-46],[174,-41],[178,-38],[172,-35],[170,-44]],
];

function drawLand(g, w, h, fill) {
  g.fillStyle = fill;
  for (const poly of LAND) {
    g.beginPath();
    poly.forEach(([lo, la], i) => { const x = (lo + 180) / 360 * w, y = (90 - la) / 180 * h; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.closePath(); g.fill();
  }
  g.fillRect(0, h * (160 / 180), w, h);
}

export function earthTexture() {
  return canvasTex(2048, 1024, (g, w, h) => {
    const sea = g.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#0d2b55'); sea.addColorStop(0.5, '#1a4f8f'); sea.addColorStop(1, '#0d2b55');
    g.fillStyle = sea; g.fillRect(0, 0, w, h);
    drawLand(g, w, h, '#4c6b34');
    // deserts and ice tint
    g.globalAlpha = 0.5; g.fillStyle = '#b59a63';
    for (const [lo, la, r] of [[15, 23, 60], [45, 25, 40], [133, -25, 40], [-112, 34, 18], [68, 42, 30]]) { g.beginPath(); g.ellipse((lo + 180) / 360 * w, (90 - la) / 180 * h, r * 1.6, r, 0, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = '#eef3f7'; g.fillRect(0, 0, w, h * 0.04); g.fillRect(0, h * 0.89, w, h);
    // clouds
    const r = rng(7); g.globalAlpha = 0.55; g.fillStyle = '#fff';
    for (let i = 0; i < 260; i++) {
      const x = r() * w, y = h * (0.1 + r() * 0.8), len = 40 + r() * 220;
      g.beginPath(); g.ellipse(x, y, len, 6 + r() * 16, (r() - 0.5) * 0.4, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  });
}

const MARIA = [[33,-16,23,18],[28,17,11,10],[8,31,13,10],[17,59,8,6],[-8,51,10,8],[-21,-17,13,10],[10,-57,30,24],[56,0,28,5],[-15,35,7,6],[-24,-39,7,6],[-4,-10,8,9],[22,-48,16,12]];
export function moonTexture(size = 2048) {
  return canvasTex(size, size / 2, (g, w, h) => {
    g.fillStyle = '#9a9893'; g.fillRect(0, 0, w, h);
    const r = rng(42);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,250' : '40,40,40'},${0.03 + r() * 0.04})`; g.beginPath(); g.arc(r() * w, r() * h, 2 + r() * 30, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(52,52,56,0.75)';
    for (const [la, lo, a, b] of MARIA) {
      for (let k = 0; k < 9; k++) {
        g.beginPath(); g.ellipse((lo + 180 + (r() - 0.5) * a * 0.6) / 360 * w, (90 - la + (r() - 0.5) * b * 0.6) / 180 * h, a / 360 * w * (0.5 + r() * 0.5), b / 180 * h * (0.5 + r() * 0.5), r() * 3, 0, 7); g.fill();
      }
    }
    // craters
    for (let i = 0; i < 1400; i++) {
      const x = r() * w, y = r() * h, cr = Math.pow(r(), 3) * 26 + 1.5;
      g.fillStyle = 'rgba(30,30,30,0.35)'; g.beginPath(); g.arc(x + cr * 0.15, y + cr * 0.15, cr, 0, 7); g.fill();
      g.fillStyle = 'rgba(230,230,225,0.3)'; g.beginPath(); g.arc(x - cr * 0.12, y - cr * 0.12, cr * 0.85, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,120,118,0.6)'; g.beginPath(); g.arc(x, y, cr * 0.7, 0, 7); g.fill();
    }
    // Tycho with rays
    const tx = (-11 + 180) / 360 * w, ty = (90 + 43) / 180 * h;
    g.strokeStyle = 'rgba(235,235,230,0.18)';
    for (let i = 0; i < 40; i++) { g.lineWidth = 1 + r() * 3; const a = r() * 6.28, l = 40 + r() * 260; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + Math.cos(a) * l * 2, ty + Math.sin(a) * l); g.stroke(); }
    g.fillStyle = '#ddd'; g.beginPath(); g.arc(tx, ty, 6, 0, 7); g.fill();
  });
}

export function worldMap(g, w, h, t) {
  g.fillStyle = '#04121f'; g.fillRect(0, 0, w, h);
  drawLand(g, w, h, '#0f3d36');
  g.strokeStyle = 'rgba(80,180,200,0.18)'; g.lineWidth = 1;
  for (let lo = -180; lo <= 180; lo += 30) { const x = (lo + 180) / 360 * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let la = -60; la <= 60; la += 30) { const y = (90 - la) / 180 * h; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  // ground tracks
  const tracks = [['#ffd24a', 28.5, 0], ['#69f0ff', 51.6, 2.1], ['#ff6a6a', 97, 4.2]];
  for (const [col, inc, off] of tracks) {
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const lo = x / w * 360 - 180; const la = Math.min(inc, 180 - inc) * Math.sin((lo / 360 * 2 * Math.PI) * 1 + off + t * 0.05);
      const y = (90 - la) / 180 * h; x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    const lo = ((t * 6 + off * 50) % 360) - 180; const la = Math.min(inc, 180 - inc) * Math.sin((lo / 360) * 2 * Math.PI + off + t * 0.05);
    g.fillStyle = col; g.beginPath(); g.arc((lo + 180) / 360 * w, (90 - la) / 180 * h, 6, 0, 7); g.fill();
  }
  // Cape Canaveral
  const cx = (-80.6 + 180) / 360 * w, cy = (90 - 28.5) / 180 * h;
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 8 + (t * 8 % 10), 0, 7); g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 16px monospace'; g.fillText('LC-39 CAPE CANAVERAL', cx + 14, cy + 5);
}

export function noiseTex(size, base, vary, seed = 1, specks = 0) {
  const t = canvasTex(size, size, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = rng(seed);
    const img = g.getImageData(0, 0, w, h); const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = (r() - 0.5) * vary; d[i] += v; d[i + 1] += v; d[i + 2] += v; }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < specks; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.15})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
