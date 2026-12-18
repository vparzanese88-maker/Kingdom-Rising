// Procedural alpha-cutout foliage textures, painted on a 2D canvas and uploaded as DataTextures with a hand-built
// mip chain. Two details make distant foliage hold together:
//   · transparent texels carry the average leaf colour (no dark fringes when filtered), and
//   · every mip level's alpha is rescaled so the share of texels passing the alpha test stays what it is at level 0
//     (otherwise crowns thin out and vanish with distance).
// Every leaf is painted with its own opacity (0.62‥1): raising the cut-off in the shader removes leaves one by one,
// which is how autumn thinning, bare winter crowns and scorched trees are drawn.
// Layout: 2 × 2 tiles of leaf sprays per texture; the palm texture holds two whole fronds stacked (u along the frond).
import * as THREE from 'three';
import { prng } from './geo.js';

const SIZE = 512;
const lerp = (a, b, t) => a + (b - a) * t;

function leafPath(ctx, len, wid, lobes, lobeDepth) {
  // outline of a leaf lying along +x from the origin; lobes > 0 gives the wavy margin of an oak leaf
  const n = 14;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let i = 1; i <= n; i++) {
    const t = i / n, w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.96 + 0.02)), 0.75) * (1 + lobeDepth * Math.sin(t * lobes * Math.PI * 2));
    ctx.lineTo(t * len, -w);
  }
  for (let i = n - 1; i >= 1; i--) {
    const t = i / n, w = wid * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.96 + 0.02)), 0.75) * (1 + lobeDepth * Math.sin(t * lobes * Math.PI * 2 + 1.3));
    ctx.lineTo(t * len, w);
  }
  ctx.closePath();
}

function hsl(h, s, l) { return `hsl(${h.toFixed(1)},${Math.max(0, Math.min(100, s)).toFixed(1)}%,${Math.max(0, Math.min(100, l)).toFixed(1)}%)`; }

function twig(ctx, x0, y0, x1, y1, w, col) {
  ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
}

function drawBroadleafTile(ctx, ox, oy, S, rnd, o) {
  const cx = ox + S / 2, cy = oy + S / 2;
  // a few twigs first so leaves overlap them
  for (let i = 0; i < 5; i++) { const a = rnd() * 6.283, d = S * (0.2 + rnd() * 0.2); twig(ctx, cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * 0.012, o.twig); }
  for (let i = 0; i < o.count; i++) {
    const f = i / o.count, a = rnd() * 6.283, d = Math.pow(rnd(), 0.62) * S * 0.36;
    const len = S * lerp(o.len[0], o.len[1], rnd()), wid = len * o.aspect;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a + (rnd() - 0.5) * 2.4);
    // back leaves are darker (shaded inside the spray), front leaves catch the light
    const light = o.light[0] + (o.light[1] - o.light[0]) * (0.25 + 0.75 * f) + (rnd() - 0.5) * 6;
    ctx.globalAlpha = 0.62 + 0.38 * rnd();
    ctx.fillStyle = hsl(o.hue + (rnd() - 0.5) * o.hueVar, o.sat + (rnd() - 0.5) * 12, light);
    leafPath(ctx, len, wid, o.lobes, o.lobeDepth);
    ctx.fill();
    ctx.globalAlpha *= 0.5; ctx.strokeStyle = hsl(o.hue + 8, o.sat - 8, light + 9); ctx.lineWidth = Math.max(0.6, S * 0.004);
    ctx.beginPath(); ctx.moveTo(len * 0.05, 0); ctx.lineTo(len * 0.9, 0); ctx.stroke();
    ctx.restore();
  }
}

function drawOliveTile(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, cy = oy + S * 0.56;
  const twigs = 9;
  for (let k = 0; k < twigs; k++) {
    const a = -Math.PI / 2 + (k / (twigs - 1) - 0.5) * 4.6 + (rnd() - 0.5) * 0.3, L = S * (0.26 + rnd() * 0.14);
    const bend = (rnd() - 0.5) * 0.5;
    let px = cx, py = cy, dir = a;
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const nx = px + Math.cos(dir) * L / steps, ny = py + Math.sin(dir) * L / steps;
      twig(ctx, px, py, nx, ny, S * 0.007, '#6f6a55');
      // leaves in opposite pairs along the twig
      for (const side of [-1, 1]) {
        const len = S * (0.075 + rnd() * 0.045), la = dir + side * (0.7 + rnd() * 0.5);
        const silver = rnd() < 0.42; // pale underside flashing through
        ctx.save(); ctx.translate(nx, ny); ctx.rotate(la);
        ctx.globalAlpha = 0.62 + 0.38 * rnd();
        ctx.fillStyle = silver ? hsl(70 + rnd() * 12, 14 + rnd() * 8, 42 + rnd() * 10) : hsl(74 + rnd() * 18, 24 + rnd() * 12, 26 + rnd() * 13 + i * 0.8);
        leafPath(ctx, len, len * 0.14, 0, 0); ctx.fill();
        ctx.restore();
      }
      px = nx; py = ny; dir += bend / steps * 3;
    }
  }
}

/** Oleander / myrtle: narrow dark leathery leaves in whorls, with clusters of pink and white blossom. */
function drawShrubTile(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, cy = oy + S / 2;
  for (let i = 0; i < 6; i++) { const a = rnd() * 6.283, d = S * (0.2 + rnd() * 0.18); twig(ctx, cx, cy, cx + Math.cos(a) * d, cy + Math.sin(a) * d, S * 0.01, '#4a3d2c'); }
  for (let i = 0; i < 150; i++) {
    const f = i / 150, a = rnd() * 6.283, d = Math.pow(rnd(), 0.6) * S * 0.36;
    const len = S * lerp(0.09, 0.15, rnd()), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + (rnd() - 0.5) * 2.2);
    ctx.globalAlpha = 0.65 + 0.35 * rnd();
    ctx.fillStyle = hsl(104 + (rnd() - 0.5) * 20, 30 + (rnd() - 0.5) * 10, 12 + 18 * (0.25 + 0.75 * f) + (rnd() - 0.5) * 5);
    leafPath(ctx, len, len * 0.13, 0, 0); ctx.fill();
    ctx.restore();
  }
  // blossom clusters on the outside of the spray (oleander pink, a few white myrtle stars)
  for (let k = 0; k < 7; k++) {
    const a = rnd() * 6.283, d = S * (0.16 + rnd() * 0.18), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const white = rnd() < 0.25;
    for (let i = 0; i < 9; i++) {
      const px = x + (rnd() - 0.5) * S * 0.07, py = y + (rnd() - 0.5) * S * 0.07;
      ctx.globalAlpha = 0.85 + 0.15 * rnd();
      ctx.fillStyle = white ? hsl(50, 30, 82 + rnd() * 8) : hsl(338 + rnd() * 14, 58 + rnd() * 14, 52 + rnd() * 14);
      ctx.beginPath(); ctx.arc(px, py, S * (0.012 + rnd() * 0.008), 0, 6.283); ctx.fill();
    }
  }
}

function drawPineTile(ctx, ox, oy, S, rnd) {
  const cx = ox + S / 2, cy = oy + S / 2;
  const tufts = 13;
  for (let k = 0; k < tufts; k++) {
    const a = rnd() * 6.283, d = k === 0 ? 0 : Math.sqrt(rnd()) * S * 0.27;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    twig(ctx, cx, cy, x, y, S * 0.012, '#4a3a2a');
    // dark core keeps the tuft solid at a distance
    ctx.globalAlpha = 0.9; ctx.fillStyle = hsl(100, 26, 10);
    ctx.beginPath(); ctx.arc(x, y, S * 0.045, 0, 6.283); ctx.fill();
    const needles = 70, dirA = a + (rnd() - 0.5), fan = 2.2 + rnd() * 2.4;
    for (let i = 0; i < needles; i++) {
      const na = dirA + (rnd() - 0.5) * fan, len = S * (0.09 + rnd() * 0.075), f = i / needles;
      ctx.globalAlpha = 0.62 + 0.38 * rnd();
      ctx.strokeStyle = hsl(86 + rnd() * 20, 26 + rnd() * 14, 15 + f * 15 + rnd() * 6);
      ctx.lineWidth = S * (0.0085 + rnd() * 0.005); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * len, y + Math.sin(na) * len); ctx.stroke();
    }
  }
}

function drawCypressTile(ctx, ox, oy, S, rnd) {
  // dense upswept scale-leaf sprays: recursive stubby branching
  const spray = (x, y, dir, len, depth, light) => {
    const nx = x + Math.cos(dir) * len, ny = y + Math.sin(dir) * len;
    ctx.globalAlpha = 0.62 + 0.38 * rnd();
    ctx.strokeStyle = hsl(90 + rnd() * 18, 26 + rnd() * 12, light + rnd() * 7);
    ctx.lineWidth = S * (0.012 + depth * 0.006); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    if (depth <= 0) return;
    const kids = depth > 1 ? 3 : 4;
    for (let k = 0; k < kids; k++) {
      const t = 0.25 + (k / kids) * 0.75 * rnd() + 0.1, side = k % 2 ? 1 : -1;
      spray(lerp(x, nx, t), lerp(y, ny, t), dir + side * (0.35 + rnd() * 0.45), len * (0.5 + rnd() * 0.2), depth - 1, light + 4);
    }
    spray(nx, ny, dir + (rnd() - 0.5) * 0.3, len * 0.6, depth - 1, light + 5);
  };
  const cx = ox + S / 2;
  for (let k = 0; k < 15; k++) {
    const x = cx + (rnd() - 0.5) * S * 0.5, y = oy + S * (0.9 - rnd() * 0.42);
    spray(x, y, -Math.PI / 2 + (x - cx) / S * 1.3 + (rnd() - 0.5) * 0.5, S * (0.15 + rnd() * 0.09), 3, 11 + (k / 15) * 13);
  }
}

function drawPalmFrond(ctx, ox, oy, W, Hh, rnd) {
  const midY = oy + Hh / 2, x0 = ox + W * 0.012, x1 = ox + W * 0.985;
  const leaflets = 46;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < leaflets; i++) {
      const t = (i + rnd() * 0.5) / leaflets, x = lerp(x0, x1, t);
      const len = Hh * 0.47 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)), 0.6) * (0.85 + rnd() * 0.2);
      const side = pass ? 1 : -1, rake = 0.5 + t * 0.35 + (rnd() - 0.5) * 0.12; // leaflets sweep toward the tip
      ctx.save(); ctx.translate(x, midY); ctx.rotate(side * (Math.PI / 2 - rake));
      ctx.globalAlpha = 0.66 + 0.34 * rnd();
      ctx.fillStyle = hsl(86 + rnd() * 22, 36 + rnd() * 14, 22 + rnd() * 13 + t * 5);
      leafPath(ctx, len, Math.max(1.6, W * 0.0085), 0, 0); ctx.fill();
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1; ctx.strokeStyle = hsl(70, 34, 38); ctx.lineCap = 'round';
  ctx.lineWidth = Hh * 0.035; ctx.beginPath(); ctx.moveTo(x0, midY); ctx.lineTo(lerp(x0, x1, 0.5), midY); ctx.stroke();
  ctx.lineWidth = Hh * 0.02; ctx.beginPath(); ctx.moveTo(lerp(x0, x1, 0.5), midY); ctx.lineTo(x1, midY); ctx.stroke();
}

function drawGrassTile(ctx, ox, oy, S, rnd, flowers) {
  // reeds / seed heads for the reed cards: tall stems with a plume
  const n = 9;
  for (let k = 0; k < n; k++) {
    const x = ox + S * (0.12 + 0.76 * (k + rnd() * 0.6) / n), lean = (rnd() - 0.5) * 0.22, h = S * (0.62 + rnd() * 0.3);
    const tipX = x + lean * h, tipY = oy + S - h;
    ctx.globalAlpha = 0.7 + 0.3 * rnd();
    ctx.strokeStyle = hsl(62 + rnd() * 30, 30 + rnd() * 14, 26 + rnd() * 14); ctx.lineWidth = S * 0.012; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, oy + S); ctx.quadraticCurveTo(x, oy + S - h * 0.5, tipX, tipY); ctx.stroke();
    // a blade
    ctx.save(); ctx.translate(x, oy + S - h * (0.15 + rnd() * 0.3)); ctx.rotate(-Math.PI / 2 + (rnd() - 0.5) * 1.3);
    ctx.fillStyle = hsl(70 + rnd() * 26, 32, 24 + rnd() * 12); leafPath(ctx, h * 0.55, S * 0.016, 0, 0); ctx.fill(); ctx.restore();
    if (flowers) {
      ctx.save(); ctx.translate(tipX, tipY); ctx.rotate(-Math.PI / 2 + lean * 2);
      ctx.fillStyle = hsl(32 + rnd() * 10, 30, 34 + rnd() * 12); leafPath(ctx, S * 0.16, S * 0.022, 3, 0.25); ctx.fill(); ctx.restore();
    }
  }
}

function drawTurfTile(ctx, ox, oy, S, rnd) {
  // a tussock of grass blades seen from the side; painted in greys-greens, the shader recolours by luminance
  const n = 30;
  for (let k = 0; k < n; k++) {
    const f = k / n, x = ox + S * (0.1 + 0.8 * rnd()), h = S * (0.3 + 0.62 * Math.pow(rnd(), 0.7)), lean = (rnd() - 0.5) * 0.7;
    const w = S * (0.016 + rnd() * 0.014), tipX = x + lean * h * 0.6, tipY = oy + S - h, cX = x + lean * h * 0.1, cY = oy + S - h * 0.6;
    const g = ctx.createLinearGradient(0, oy + S, 0, tipY);
    const l0 = 9 + f * 8, l1 = 30 + f * 16 + rnd() * 8;
    g.addColorStop(0, hsl(84, 30, l0)); g.addColorStop(1, hsl(78, 34, l1));
    ctx.globalAlpha = 0.72 + 0.28 * rnd(); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x - w, oy + S); ctx.quadraticCurveTo(cX - w * 0.7, cY, tipX, tipY); ctx.quadraticCurveTo(cX + w * 0.7, cY, x + w, oy + S); ctx.closePath(); ctx.fill();
  }
}

/** Finish a painted canvas: bleed colour into transparent texels and build an alpha-coverage-preserving mip chain. */
function toTexture(canvas, anisotropy) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const W = canvas.width, H = canvas.height;
  const src = ctx.getImageData(0, 0, W, H).data;
  let level = new Uint8Array(src.buffer.slice(0));
  // average leaf colour → texels that are (nearly) transparent
  let r = 0, g = 0, b = 0, wsum = 0;
  for (let i = 0; i < level.length; i += 4) { const a = level[i + 3]; if (a > 128) { r += level[i]; g += level[i + 1]; b += level[i + 2]; wsum++; } }
  if (wsum) { r /= wsum; g /= wsum; b /= wsum; }
  for (let i = 0; i < level.length; i += 4) {
    const a = level[i + 3] / 255;
    if (a < 0.999) { level[i] = level[i] * a + r * (1 - a); level[i + 1] = level[i + 1] * a + g * (1 - a); level[i + 2] = level[i + 2] * a + b * (1 - a); }
  }
  const coverage = (data) => { let c = 0; for (let i = 3; i < data.length; i += 4) if (data[i] >= 128) c++; return c / (data.length / 4); };
  const target = coverage(level);
  const mips = [{ data: level, width: W, height: H }];
  let w = W, h = H;
  const hist = new Uint32Array(256);
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        const o = (y * nw + x) * 4, x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2), y1 = Math.min(h - 1, y * 2 + 1);
        const i0 = (y0 * w + x0) * 4, i1 = (y0 * w + x1) * 4, i2 = (y1 * w + x0) * 4, i3 = (y1 * w + x1) * 4;
        for (let c = 0; c < 4; c++) next[o + c] = (level[i0 + c] + level[i1 + c] + level[i2 + c] + level[i3 + c] + 2) >> 2;
      }
    }
    // rescale alpha so the same share of texels survives the 0.5 cut-off
    hist.fill(0);
    for (let i = 3; i < next.length; i += 4) hist[next[i]]++;
    const want = target * nw * nh;
    let acc = 0, th = 255;
    for (; th > 1; th--) { acc += hist[th]; if (acc >= want) break; }
    const k = Math.min(4, 128 / Math.max(8, th));
    if (k > 1.01) for (let i = 3; i < next.length; i += 4) next[i] = Math.min(255, next[i] * k);
    mips.push({ data: next, width: nw, height: nh });
    level = next; w = nw; h = nh;
  }
  const tex = new THREE.DataTexture(mips[0].data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy || 1;
  tex.userData.avgSRGB = [r / 255, g / 255, b / 255]; // mean colour of the opaque texels (far-tree crowns are tinted with it)
  tex.flipY = false;
  tex.unpackAlignment = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paint one foliage texture. kind: 'oak' | 'olive' | 'pine' | 'cypress' | 'palm' | 'plane' | 'fig' | 'shrub' | 'bush' | 'grass' | 'reed'.
 * @returns {THREE.DataTexture}
 */
export function makeLeafTexture(kind, anisotropy = 4) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, SIZE, SIZE);
  // paint with +y up: data row 0 (v = 0) is then the visual bottom, so sprays and reeds grow toward v = 1
  ctx.setTransform(1, 0, 0, -1, 0, SIZE);
  const rnd = prng(kind.length * 7919 + kind.charCodeAt(0) * 131 + kind.charCodeAt(1));
  const T = SIZE / 2;
  if (kind === 'palm') {
    drawPalmFrond(ctx, 0, 0, SIZE, T, rnd); drawPalmFrond(ctx, 0, T, SIZE, T, rnd);
  } else {
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.beginPath(); ctx.rect(i * T + 2, j * T + 2, T - 4, T - 4); ctx.clip(); // keep tiles from bleeding into each other
      if (kind === 'oak') drawBroadleafTile(ctx, i * T, j * T, T, rnd, { count: 130, len: [0.1, 0.16], aspect: 0.3, lobes: 3.5, lobeDepth: 0.22, hue: 96, hueVar: 22, sat: 42, light: [13, 34], twig: '#3e3024' });
      else if (kind === 'bush') drawBroadleafTile(ctx, i * T, j * T, T, rnd, { count: 170, len: [0.06, 0.1], aspect: 0.3, lobes: 0, lobeDepth: 0, hue: 104, hueVar: 26, sat: 34, light: [11, 30], twig: '#3a2e22' });
      // plane: big palmate leaves, fresh mid green · fig: few huge deep-lobed leaves, dark and glossy
      else if (kind === 'plane') drawBroadleafTile(ctx, i * T, j * T, T, rnd, { count: 70, len: [0.16, 0.24], aspect: 0.62, lobes: 2.5, lobeDepth: 0.3, hue: 84, hueVar: 16, sat: 40, light: [14, 36], twig: '#5a4c3c' });
      else if (kind === 'fig') drawBroadleafTile(ctx, i * T, j * T, T, rnd, { count: 46, len: [0.2, 0.28], aspect: 0.75, lobes: 1.5, lobeDepth: 0.38, hue: 92, hueVar: 12, sat: 28, light: [9, 26], twig: '#5c5448' });
      else if (kind === 'shrub') drawShrubTile(ctx, i * T, j * T, T, rnd);
      else if (kind === 'olive') drawOliveTile(ctx, i * T, j * T, T, rnd);
      else if (kind === 'pine') drawPineTile(ctx, i * T, j * T, T, rnd);
      else if (kind === 'cypress') drawCypressTile(ctx, i * T, j * T, T, rnd);
      else if (kind === 'grass') drawTurfTile(ctx, i * T, j * T, T, rnd);
      else drawGrassTile(ctx, i * T, j * T, T, rnd, (i + j) % 2 === 0);
      ctx.restore();
    }
  }
  return toTexture(canvas, anisotropy);
}
