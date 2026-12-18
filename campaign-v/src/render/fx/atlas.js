// FX · procedural sprite atlas. Every soft blob, smoke puff, flame, glyph and silhouette used by the particle
// and sprite systems is painted here in code (canvas 2D + per-pixel noise). 8×4 cells of 128 px.
// Texture rows run top → bottom (flipY = false): a quad's top edge maps to the top of its cell.
import * as THREE from 'three';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
const CELL = 128;

/** Cell indices. */
export const C = {
  BLOB: 0, SMOKE_A: 1, SMOKE_B: 2, FLAME: 3, SPARK: 4, STREAK: 5, RING: 6, FLARE: 7,
  PETAL: 8, CHUNK: 9, CHAFF: 10, SOUL: 11, BEAM: 12, HOUND: 13, SHADE: 14, DROP: 15,
  G_RAIN: 16, G_HEAL: 17, G_FOOD: 18, G_PROTECT: 19, G_FIRE: 20, G_SIGN: 21, G_MERCY: 22, G_VICTORY: 23,
  G_CHILD: 24, G_CALM: 25, RUNE_A: 26, RUNE_B: 27, RUNE_C: 28, FOAM: 29, ARROW: 30, SHEET: 31,
};

/** Glyph cell for each prayer kind (unknown kinds use the "sign" eye). */
export const PRAYER_GLYPH = {
  rain: C.G_RAIN, heal: C.G_HEAL, food: C.G_FOOD, protect: C.G_PROTECT, fire: C.G_FIRE, sign: C.G_SIGN,
  mercy: C.G_MERCY, victory: C.G_VICTORY, child: C.G_CHILD, calm: C.G_CALM,
};

// ── tiny value noise for painting (init time only) ──
function h2(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(x, y, oct) { let a = 0.5, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * vn(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.2; a *= 0.5; } return s / n; }
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/**
 * Paint the atlas. Returns a THREE.CanvasTexture (linear data: RGB = luminance detail, A = coverage).
 * Needs a DOM (document.createElement('canvas')).
 */
export function createAtlas() {
  const cv = document.createElement('canvas');
  cv.width = ATLAS_COLS * CELL; cv.height = ATLAS_ROWS * CELL;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, cv.width, cv.height);

  // per-pixel cell painter: fn(u, v) with u,v ∈ [-1,1] (v down) → sets o.l (luminance 0..1), o.a (alpha 0..1)
  const o = { l: 1, a: 0 };
  function pixels(cell, fn) {
    const cx = (cell % ATLAS_COLS) * CELL, cy = Math.floor(cell / ATLAS_COLS) * CELL;
    const img = ctx.createImageData(CELL, CELL), d = img.data;
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const u = ((x + 0.5) / CELL) * 2 - 1, v = ((y + 0.5) / CELL) * 2 - 1;
      o.l = 1; o.a = 0; fn(u, v);
      // hard guarantee of an empty margin so neighbouring cells never bleed through mipmaps
      const m = Math.max(Math.abs(u), Math.abs(v));
      const edge = 1 - ss(0.9, 0.985, m);
      const i = (y * CELL + x) * 4, L = Math.round(sat(o.l) * 255);
      d[i] = L; d[i + 1] = L; d[i + 2] = L; d[i + 3] = Math.round(sat(o.a * edge) * 255);
    }
    ctx.putImageData(img, cx, cy);
  }
  // vector cell painter: draw(ctx) in a 128×128 box with origin at the cell's top-left, clipped to the cell
  function vector(cell, draw, blur = 0) {
    const cx = (cell % ATLAS_COLS) * CELL, cy = Math.floor(cell / ATLAS_COLS) * CELL;
    ctx.save();
    ctx.beginPath(); ctx.rect(cx + 3, cy + 3, CELL - 6, CELL - 6); ctx.clip();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (blur > 0) { ctx.shadowColor = '#fff'; ctx.shadowBlur = blur; }
    draw(ctx);
    ctx.restore();
  }

  // 0 BLOB — gaussian glow
  pixels(C.BLOB, (u, v) => { const r2 = u * u + v * v; o.a = Math.exp(-r2 * 5.2) * (1 - ss(0.75, 0.95, Math.sqrt(r2))); });
  // 1,2 SMOKE — billowing puffs with self-shadowed luminance
  const smoke = (ox, oy) => (u, v) => {
    const r = Math.hypot(u, v);
    const n = fbm(u * 2.6 + ox, v * 2.6 + oy, 5), n2 = fbm(u * 5.5 + oy, v * 5.5 - ox, 3);
    const body = 1 - ss(0.28, 0.86, r + (n - 0.5) * 0.62);
    o.a = sat(body * (0.55 + 0.75 * n2));
    // lit from the upper left: brighter on top, denser/darker beneath
    o.l = sat(0.62 + 0.38 * (n2 - 0.35) - 0.16 * v - 0.08 * u + 0.1 * n);
  };
  pixels(C.SMOKE_A, smoke(3.1, 7.7));
  pixels(C.SMOKE_B, smoke(41.3, 12.9));
  // 3 FLAME — a licking tongue, hot at the base, torn at the tip (v = +1 is the bottom)
  pixels(C.FLAME, (u, v) => {
    const t = (1 - v) * 0.5;                                   // 0 bottom → 1 top
    const wob = (fbm(u * 2.2 + 5.0, v * 2.4 + 2.0, 4) - 0.5) * 0.55 * (0.3 + t);
    const half = 0.56 * Math.pow(sat(1 - t), 0.75) * (0.55 + 0.45 * ss(0, 0.18, t));
    const d = Math.abs(u + wob) / Math.max(half, 0.001);
    const core = sat(1 - d);
    const torn = 0.55 + 0.6 * fbm(u * 4.5 + 9.0, v * 3.2 + t * 2.0, 3);
    o.a = sat(Math.pow(core, 1.25) * torn * ss(0, 0.1, t) * (1 - ss(0.82, 1, t)) * 1.5);
    o.l = sat(0.55 + 0.6 * core * (1 - t * 0.5));
  });
  // 4 SPARK — needle-bright core with a faint halo
  pixels(C.SPARK, (u, v) => { const r2 = u * u + v * v; o.a = sat(Math.exp(-r2 * 60) + 0.22 * Math.exp(-r2 * 7)); });
  // 5 STREAK — soft horizontal dash (velocity-stretched sparks, rain, trails)
  pixels(C.STREAK, (u, v) => { o.a = Math.exp(-v * v * 46) * Math.pow(sat(1 - u * u), 1.6) * (0.55 + 0.45 * sat(u * 0.5 + 0.5)); });
  // 6 RING — thin soft annulus
  pixels(C.RING, (u, v) => { const r = Math.hypot(u, v); o.a = Math.exp(-Math.pow((r - 0.7) / 0.07, 2)) + 0.12 * Math.exp(-Math.pow((r - 0.7) / 0.2, 2)); });
  // 7 FLARE — four-point star glint with a hot heart
  pixels(C.FLARE, (u, v) => {
    const r2 = u * u + v * v, ax = Math.abs(u), ay = Math.abs(v);
    const spikes = Math.exp(-ay * 34) * Math.pow(sat(1 - ax), 2.4) + Math.exp(-ax * 34) * Math.pow(sat(1 - ay), 2.4);
    const du = Math.abs(u + v) * 0.7071, dv = Math.abs(u - v) * 0.7071;
    const diag = (Math.exp(-du * 46) * Math.pow(sat(1 - dv * 1.5), 3) + Math.exp(-dv * 46) * Math.pow(sat(1 - du * 1.5), 3)) * 0.45;
    o.a = sat(Math.exp(-r2 * 26) + spikes * 0.85 + diag + 0.18 * Math.exp(-r2 * 5));
  });
  // 11 SOUL — a pale comet: bright head (+x), long fraying tail
  pixels(C.SOUL, (u, v) => {
    const hx = u - 0.45, head = Math.exp(-(hx * hx + v * v) * 22);
    const t = sat((0.5 - u) / 1.4);                               // 0 at head → 1 at tail end
    const wav = (fbm(u * 3.0 + 1.0, v * 2.0 + 4.0, 3) - 0.5) * 0.3 * t;
    const tail = u < 0.5 ? Math.exp(-Math.pow((v + wav) / (0.06 + 0.2 * (1 - t)), 2)) * Math.pow(1 - t, 1.6) * 0.7 : 0;
    o.a = sat(head + tail * (0.6 + 0.6 * fbm(u * 6, v * 6, 2)));
  });
  // 12 BEAM — axis sprite: u = −1 base … +1 top; soft across, fading upward
  pixels(C.BEAM, (u, v) => {
    const t = u * 0.5 + 0.5;
    o.a = (0.75 * Math.exp(-v * v * 9) + 0.25 * Math.exp(-v * v * 60)) * Math.pow(sat(1 - t), 0.85) * ss(0, 0.04, t) * (1 - ss(0.7, 0.9, Math.abs(v)));
  });
  // 15 DROP — crisp water bead with a lit rim
  pixels(C.DROP, (u, v) => { const r = Math.hypot(u, v); o.a = 1 - ss(0.5, 0.66, r); o.l = sat(0.6 + 0.5 * ss(0.2, 0.6, r) - 0.25 * v); });
  // 29 FOAM — lacy sea foam patch
  pixels(C.FOAM, (u, v) => {
    const r = Math.hypot(u, v), n = fbm(u * 4.2 + 3.3, v * 4.2 + 8.1, 4), cells = fbm(u * 9.0 + 1.7, v * 9.0 + 5.9, 2);
    o.a = sat((1 - ss(0.3, 0.85, r + (n - 0.5) * 0.5)) * ss(0.36, 0.62, cells + n * 0.4) * 1.25);
    o.l = sat(0.82 + 0.3 * (cells - 0.5));
  });
  // 31 SHEET — a curtain of falling rain (axis sprite: the fall runs along u), streaked and soft at every edge
  pixels(C.SHEET, (u, v) => {
    const n = fbm(v * 26.0, u * 1.3 + 4.0, 2), n2 = fbm(v * 3.0 + 9.0, u * 0.8, 3);
    o.a = sat(ss(0.42, 0.75, n) * (0.35 + 0.8 * n2) * (1 - ss(0.55, 0.92, Math.abs(u))) * (1 - ss(0.5, 0.92, Math.abs(v))) * 0.9);
  });

  // 8 PETAL
  vector(C.PETAL, (c) => {
    c.beginPath(); c.moveTo(64, 14); c.bezierCurveTo(104, 40, 100, 92, 64, 114); c.bezierCurveTo(28, 92, 24, 40, 64, 14); c.fill();
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 0.28; c.lineWidth = 3;
    c.beginPath(); c.moveTo(64, 24); c.quadraticCurveTo(70, 66, 64, 106); c.stroke();
  }, 2);
  // 9 CHUNK — angular rock fragment with a shaded facet
  vector(C.CHUNK, (c) => {
    c.beginPath(); c.moveTo(30, 44); c.lineTo(58, 20); c.lineTo(96, 30); c.lineTo(108, 66); c.lineTo(88, 102); c.lineTo(48, 108); c.lineTo(22, 78); c.closePath(); c.fill();
    c.fillStyle = 'rgba(96,96,96,1)';
    c.beginPath(); c.moveTo(58, 20); c.lineTo(64, 62); c.lineTo(108, 66); c.lineTo(88, 102); c.lineTo(48, 108); c.lineTo(64, 62); c.closePath(); c.fill();
    c.fillStyle = 'rgba(160,160,160,1)';
    c.beginPath(); c.moveTo(30, 44); c.lineTo(64, 62); c.lineTo(48, 108); c.lineTo(22, 78); c.closePath(); c.fill();
  });
  // 10 CHAFF — a sliver of husk
  vector(C.CHAFF, (c) => { c.translate(64, 64); c.rotate(0.5); c.beginPath(); c.ellipse(0, 0, 46, 7, 0, 0, Math.PI * 2); c.fill(); c.lineWidth = 2.5; c.beginPath(); c.moveTo(-54, 0); c.lineTo(54, 0); c.stroke(); }, 2);
  // 13 HOUND — a lean hound at full stretch, running toward +x
  vector(C.HOUND, (c) => {
    c.beginPath();
    c.moveTo(18, 58); c.quadraticCurveTo(6, 50, 10, 40);            // tail
    c.quadraticCurveTo(14, 52, 26, 54);
    c.bezierCurveTo(44, 46, 66, 46, 84, 50);                          // back
    c.lineTo(92, 40); c.lineTo(96, 50);                               // ear
    c.bezierCurveTo(106, 50, 116, 56, 122, 62);                       // muzzle
    c.lineTo(108, 66); c.bezierCurveTo(100, 68, 94, 70, 90, 72);      // jaw, throat
    c.bezierCurveTo(98, 80, 110, 84, 120, 88); c.lineTo(116, 93);     // fore leg reaching
    c.bezierCurveTo(100, 90, 86, 86, 76, 76);
    c.bezierCurveTo(64, 78, 52, 78, 44, 74);                          // belly
    c.bezierCurveTo(34, 82, 20, 88, 8, 86); c.lineTo(7, 80);          // hind leg trailing
    c.bezierCurveTo(18, 78, 26, 70, 26, 64); c.closePath(); c.fill();
  }, 5);
  // 14 SHADE — a ragged wraith with hollow eyes
  vector(C.SHADE, (c) => {
    c.beginPath(); c.moveTo(64, 10); c.bezierCurveTo(98, 14, 98, 56, 94, 78);
    c.lineTo(102, 112); c.lineTo(86, 96); c.lineTo(80, 118); c.lineTo(70, 98); c.lineTo(62, 120); c.lineTo(54, 98); c.lineTo(44, 116); c.lineTo(40, 94); c.lineTo(26, 110); c.lineTo(34, 78);
    c.bezierCurveTo(30, 56, 30, 14, 64, 10); c.fill();
    c.globalCompositeOperation = 'destination-out'; c.shadowBlur = 0;
    c.beginPath(); c.ellipse(52, 44, 5, 8, 0.2, 0, Math.PI * 2); c.ellipse(76, 44, 5, 8, -0.2, 0, Math.PI * 2); c.fill();
  }, 6);
  // 30 ARROW — slender shaft flying toward +x
  vector(C.ARROW, (c) => {
    c.lineWidth = 4; c.beginPath(); c.moveTo(10, 64); c.lineTo(104, 64); c.stroke();
    c.beginPath(); c.moveTo(120, 64); c.lineTo(98, 54); c.lineTo(102, 64); c.lineTo(98, 74); c.closePath(); c.fill();
    c.lineWidth = 2.5; c.beginPath(); c.moveTo(10, 64); c.lineTo(2 + 6, 54); c.moveTo(10, 64); c.lineTo(8, 74); c.moveTo(20, 64); c.lineTo(14, 55); c.moveTo(20, 64); c.lineTo(14, 73); c.stroke();
  }, 6);

  // ── glyphs: luminous line-drawings, original designs ──
  const glyph = (cell, draw) => vector(cell, (c) => { c.lineWidth = 9; draw(c); }, 7);
  glyph(C.G_RAIN, (c) => {            // a falling drop above two ripples
    c.beginPath(); c.moveTo(64, 16); c.bezierCurveTo(88, 46, 86, 70, 64, 72); c.bezierCurveTo(42, 70, 40, 46, 64, 16); c.stroke();
    c.beginPath(); c.moveTo(34, 92); c.quadraticCurveTo(64, 80, 94, 92); c.stroke();
    c.beginPath(); c.moveTo(46, 110); c.quadraticCurveTo(64, 102, 82, 110); c.stroke();
  });
  glyph(C.G_HEAL, (c) => {            // staff and coil
    c.beginPath(); c.moveTo(64, 14); c.lineTo(64, 114); c.stroke();
    c.beginPath(); c.moveTo(64, 30); c.bezierCurveTo(100, 36, 100, 56, 64, 62); c.bezierCurveTo(30, 68, 30, 88, 64, 94); c.stroke();
    c.beginPath(); c.arc(64, 22, 5, 0, Math.PI * 2); c.fill();
  });
  glyph(C.G_FOOD, (c) => {            // an ear of barley
    c.beginPath(); c.moveTo(64, 116); c.lineTo(64, 22); c.stroke();
    for (let i = 0; i < 4; i++) { const y = 34 + i * 18; c.beginPath(); c.moveTo(64, y + 14); c.quadraticCurveTo(46, y + 6, 40, y - 10); c.moveTo(64, y + 14); c.quadraticCurveTo(82, y + 6, 88, y - 10); c.stroke(); }
  });
  glyph(C.G_PROTECT, (c) => {         // a round shield with boss
    c.beginPath(); c.arc(64, 64, 44, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(64, 64, 10, 0, Math.PI * 2); c.fill();
    c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 27, 0.3, 1.3); c.arc(64, 64, 27, 2.4, 3.4); c.arc(64, 64, 27, 4.5, 5.5); c.stroke();
  });
  glyph(C.G_FIRE, (c) => {            // a flame in a bowl
    c.beginPath(); c.moveTo(64, 14); c.bezierCurveTo(96, 48, 90, 76, 64, 84); c.bezierCurveTo(38, 76, 40, 54, 54, 44); c.bezierCurveTo(54, 56, 62, 58, 64, 14); c.stroke();
    c.beginPath(); c.moveTo(30, 96); c.quadraticCurveTo(64, 122, 98, 96); c.stroke();
  });
  glyph(C.G_SIGN, (c) => {            // the watching eye
    c.beginPath(); c.moveTo(14, 64); c.quadraticCurveTo(64, 16, 114, 64); c.quadraticCurveTo(64, 112, 14, 64); c.stroke();
    c.beginPath(); c.arc(64, 64, 13, 0, Math.PI * 2); c.fill();
  });
  glyph(C.G_MERCY, (c) => {           // a soul held in cupped hands
    c.beginPath(); c.arc(64, 40, 12, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(18, 58); c.bezierCurveTo(24, 100, 52, 108, 64, 84); c.bezierCurveTo(76, 108, 104, 100, 110, 58); c.stroke();
  });
  glyph(C.G_VICTORY, (c) => {         // an open wreath
    c.beginPath(); c.arc(64, 62, 40, -1.15, Math.PI + 1.15, true); c.stroke();
    c.lineWidth = 6;
    for (let i = 0; i < 5; i++) { const a = 0.35 + i * 0.5; for (const s of [1, -1]) { const x = 64 + s * Math.sin(a) * 40, y = 62 + Math.cos(a) * 40; c.beginPath(); c.moveTo(x, y); c.lineTo(x + s * 13 * Math.cos(a * 0.6), y - 14); c.stroke(); } }
  });
  glyph(C.G_CHILD, (c) => {           // a spiral: life beginning
    c.beginPath();
    for (let i = 0; i <= 60; i++) { const a = i * 0.21, r = 5 + i * 0.68, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r; if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
  });
  glyph(C.G_CALM, (c) => {            // three quiet waves
    for (let i = 0; i < 3; i++) { const y = 38 + i * 26; c.beginPath(); c.moveTo(16, y); c.bezierCurveTo(36, y - 18, 52, y + 18, 64, y); c.bezierCurveTo(76, y - 18, 92, y + 18, 112, y); c.stroke(); }
  });
  glyph(C.RUNE_A, (c) => {            // meander key
    c.lineWidth = 8; c.beginPath(); c.moveTo(18, 104); c.lineTo(18, 24); c.lineTo(108, 24); c.lineTo(108, 104); c.lineTo(46, 104); c.lineTo(46, 54); c.lineTo(80, 54); c.lineTo(80, 78); c.stroke();
  });
  glyph(C.RUNE_B, (c) => {            // delta with a star
    c.beginPath(); c.moveTo(64, 16); c.lineTo(110, 104); c.lineTo(18, 104); c.closePath(); c.stroke();
    c.beginPath(); c.arc(64, 76, 8, 0, Math.PI * 2); c.fill();
  });
  glyph(C.RUNE_C, (c) => {            // a lyre
    c.beginPath(); c.moveTo(40, 18); c.bezierCurveTo(10, 60, 30, 104, 64, 108); c.bezierCurveTo(98, 104, 118, 60, 88, 18); c.stroke();
    c.lineWidth = 5; c.beginPath(); c.moveTo(38, 34); c.lineTo(90, 34); for (const x of [52, 64, 76]) { c.moveTo(x, 34); c.lineTo(x, 102); } c.stroke();
  });

  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.premultiplyAlpha = false;
  tex.needsUpdate = true;
  return tex;
}
