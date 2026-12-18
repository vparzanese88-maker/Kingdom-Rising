// Minimal PNG decoding and picture comparison for the e2e scenarios (node:zlib only, no third-party code).
//   decodePng(buf)        → {width, height, data: Uint8Array RGBA}
//   statsPng(buf, region?)   → {r, g, b, luma, lumaStd, darkFraction, brightFraction, saturation}   (0..255)
//   diffPng(a, b, opts?)     → {pixels, changed, changedFraction, meanDiff, maxDiff, sameSize}
// Handles what Chromium's screenshots produce: 8-bit greyscale / RGB / RGBA / grey+alpha, non-interlaced, all 5 filters.
import zlib from 'node:zlib';

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

export function decodePng(buf) {
  for (let i = 0; i < 8; i++) if (buf[i] !== SIG[i]) throw new Error('not a PNG');
  let off = 8, width = 0, height = 0, depth = 0, ctype = 0, interlace = 0, palette = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8), body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; ctype = body[9]; interlace = body[12]; }
    else if (type === 'PLTE') palette = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8) throw new Error(`PNG bit depth ${depth} is not supported`);
  if (interlace) throw new Error('interlaced PNG is not supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!channels) throw new Error(`PNG colour type ${ctype} is not supported`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels, out = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const ft = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4, s = x * channels;
      if (ctype === 0) { out[o] = out[o + 1] = out[o + 2] = cur[s]; out[o + 3] = 255; }
      else if (ctype === 4) { out[o] = out[o + 1] = out[o + 2] = cur[s]; out[o + 3] = cur[s + 1]; }
      else if (ctype === 2) { out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; out[o + 3] = 255; }
      else if (ctype === 6) { out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; out[o + 3] = cur[s + 3]; }
      else { const p = cur[s] * 3; out[o] = palette ? palette[p] : 0; out[o + 1] = palette ? palette[p + 1] : 0; out[o + 2] = palette ? palette[p + 2] : 0; out[o + 3] = 255; }
    }
    const t = prev; prev = cur; cur = t;
  }
  return { width, height, data: out };
}

const img = (x) => (x && x.data && x.width ? x : decodePng(x));
const clampRegion = (a, r) => {
  r = r || { x: 0, y: 0, w: a.width, h: a.height };
  return [Math.max(0, r.x | 0), Math.max(0, r.y | 0), Math.min(a.width, (r.x + r.w) | 0), Math.min(a.height, (r.y + r.h) | 0)];
};

/**
 * Statistics of one image (optionally a region {x, y, w, h}): mean colour, mean luma, luma standard deviation,
 * fraction of nearly black (luma < 8) and nearly white (> 235) pixels, mean saturation. Tells a real picture from a
 * blank or black frame.
 */
export function statsPng(buf, region) {
  const a = img(buf);
  const [x0, y0, x1, y1] = clampRegion(a, region);
  let n = 0, sr = 0, sg = 0, sb = 0, sum = 0, sum2 = 0, dark = 0, bright = 0, sat = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * a.width + x) * 4, r = a.data[o], g = a.data[o + 1], b = a.data[o + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sr += r; sg += g; sb += b; sum += l; sum2 += l * l; n++;
    if (l < 8) dark++;
    if (l > 235) bright++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat += mx ? (mx - mn) / mx : 0;
  }
  const luma = n ? sum / n : 0;
  return { width: a.width, height: a.height, r: n ? sr / n : 0, g: n ? sg / n : 0, b: n ? sb / n : 0, luma, lumaStd: n ? Math.sqrt(Math.max(0, sum2 / n - luma * luma)) : 0,
    darkFraction: n ? dark / n : 0, brightFraction: n ? bright / n : 0, saturation: n ? sat / n : 0 };
}

/**
 * Compare two images of the same size. opts.region {x, y, w, h} limits the comparison; opts.threshold is the
 * per-channel difference (0..255) above which a pixel counts as changed (default 24). A number as the third argument
 * is taken as the threshold.
 * → {pixels, changed, changedFraction, meanDiff (mean absolute channel difference, 0..255), maxDiff, sameSize}
 */
export function diffPng(bufA, bufB, opts = {}) {
  if (typeof opts === 'number') opts = { threshold: opts };
  const a = img(bufA), b = img(bufB);
  if (a.width !== b.width || a.height !== b.height) return { pixels: 0, changed: 0, changedFraction: 1, meanDiff: 255, maxDiff: 255, sameSize: false };
  const [x0, y0, x1, y1] = clampRegion(a, opts.region);
  const thr = opts.threshold ?? 24;
  let changed = 0, sum = 0, pixels = 0, max = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * a.width + x) * 4;
    const dr = Math.abs(a.data[o] - b.data[o]), dg = Math.abs(a.data[o + 1] - b.data[o + 1]), db = Math.abs(a.data[o + 2] - b.data[o + 2]);
    sum += dr + dg + db;
    if (dr > thr || dg > thr || db > thr) changed++;
    const m = Math.max(dr, dg, db); if (m > max) max = m;
    pixels++;
  }
  return { pixels, changed, changedFraction: pixels ? changed / pixels : 0, meanDiff: pixels ? sum / (pixels * 3) : 0, maxDiff: max, sameSize: true };
}
