// PACKAGE FOR ITCH.IO — turns the built game (index.html + dist/) into the ZIP that itch.io plays in the browser.
//
//   node tools/package-itch.mjs [--root <game folder>] [--out <file.zip>]
//   npm run package:itch          (builds dist/ first, then packages)
//
// itch.io's HTML5 rules (https://itch.io/docs/creators/html5), checked here before anything is written:
//   · index.html at the top of the ZIP (not in a sub-folder): it is the page itch.io opens in its iframe;
//   · file names are case-sensitive on itch.io's server: every file index.html loads must be in the ZIP with that
//     exact spelling (a Windows or macOS disk forgives a wrong case, the server does not);
//   · limits on the extracted files. The sizes are the documented ones (500 MB in all, 200 MB a file); for the
//     file count and path length, quoted limits differ, so the strictest seen (100 files, 80 characters a path)
//     is used: the game is three files.
// The ZIP is deterministic (sorted entries, a fixed timestamp), so the same build gives the same bytes.
// Nothing else is packed: no sources, no tests, no maps.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const ITCH = { maxFiles: 100, maxPath: 80, maxFileBytes: 200 * 1024 * 1024, maxTotalBytes: 500 * 1024 * 1024 };

/** The files the itch.io build is made of, as [zip path, absolute path]. */
export function itchEntries(root) {
  return [['index.html', path.join(root, 'index.html')], ['dist/game.js', path.join(root, 'dist', 'game.js')], ['dist/game.css', path.join(root, 'dist', 'game.css')]];
}

/** The local files index.html loads (script src, stylesheet / icon href), as written in it. */
export function referencedFiles(html) {
  const out = new Set();
  const re = /<(script|link|img|source|audio|video)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    const u = m[2].trim();
    if (/^(?:[a-z]+:|\/\/|#|data:)/i.test(u)) continue; // absolute URLs and data are not files of the ZIP
    out.add(u.replace(/^\.\//, '').split(/[?#]/)[0]);
  }
  return [...out];
}

/**
 * Check a list of {name, bytes} against itch.io's HTML5 rules. Returns a list of problems (empty: fine).
 * html: the text of index.html (its references are checked against the names, case and all).
 */
export function checkItch(files, html) {
  const bad = [], names = new Set(files.map((f) => f.name));
  if (!names.has('index.html')) {
    const nested = files.find((f) => /(^|\/)index\.html$/i.test(f.name));
    bad.push(nested ? `index.html must be at the top of the ZIP, not at ${nested.name}` : 'no index.html in the ZIP');
  }
  if (files.length > ITCH.maxFiles) bad.push(`${files.length} files (itch.io: at most ${ITCH.maxFiles})`);
  let total = 0;
  for (const f of files) {
    total += f.bytes;
    if (f.name.length > ITCH.maxPath) bad.push(`path longer than ${ITCH.maxPath} characters: ${f.name}`);
    if (f.bytes > ITCH.maxFileBytes) bad.push(`${f.name} is ${f.bytes} bytes (itch.io: at most ${ITCH.maxFileBytes} a file)`);
    if (f.name.startsWith('/') || f.name.split('/').includes('..') || f.name.includes('\\')) bad.push(`unsafe path in the ZIP: ${f.name}`);
  }
  if (total > ITCH.maxTotalBytes) bad.push(`${total} bytes extracted (itch.io: at most ${ITCH.maxTotalBytes})`);
  for (const ref of html == null ? [] : referencedFiles(html)) {
    if (ref.startsWith('/')) { bad.push(`index.html loads ${ref} from the site root: itch.io serves the game from a sub-folder, use a relative path`); continue; }
    if (names.has(ref)) continue;
    const other = [...names].find((n) => n.toLowerCase() === ref.toLowerCase());
    bad.push(other ? `index.html loads ${ref} but the ZIP has ${other} (itch.io file names are case-sensitive)` : `index.html loads ${ref}, which is not in the ZIP`);
  }
  return bad;
}

// ── a small ZIP writer (deflate, UTF-8 names) ─────────────────────────────────────────────────────
const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
export function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// a fixed timestamp (2026-01-01 00:00): the same files always make the same ZIP
const DOS_TIME = 0, DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

/** files: [{name, data: Buffer}] → the ZIP as a Buffer. */
export function zipFiles(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of [...files].sort((a, b) => (a.name === 'index.html' ? -1 : b.name === 'index.html' ? 1 : a.name < b.name ? -1 : 1))) {
    const name = Buffer.from(f.name, 'utf8'), data = f.data, crc = crc32(data);
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const store = packed.length >= data.length, body = store ? data : packed, method = store ? 0 : 8;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE((3 << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE((0o100644 << 16) >>> 0, 38); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, body);
    centrals.push(ch, name);
    offset += lh.length + name.length + body.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}

/** Read a ZIP written by zipFiles (or any plain deflate/store ZIP) back into [{name, data}]. */
export function unzipFiles(zip) {
  let e = zip.length - 22;
  while (e >= 0 && zip.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a ZIP file');
  const n = zip.readUInt16LE(e + 10), out = [];
  let p = zip.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory');
    const method = zip.readUInt16LE(p + 10), crc = zip.readUInt32LE(p + 16), csize = zip.readUInt32LE(p + 20), nl = zip.readUInt16LE(p + 28), xl = zip.readUInt16LE(p + 30), cl = zip.readUInt16LE(p + 32), lo = zip.readUInt32LE(p + 42);
    const name = zip.toString('utf8', p + 46, p + 46 + nl);
    const start = lo + 30 + zip.readUInt16LE(lo + 26) + zip.readUInt16LE(lo + 28), body = zip.subarray(start, start + csize);
    const data = method === 0 ? Buffer.from(body) : method === 8 ? zlib.inflateRawSync(body) : null;
    if (!data) throw new Error(`${name}: unsupported compression ${method}`);
    if (crc32(data) !== crc) throw new Error(`${name}: CRC mismatch`);
    out.push({ name, data });
    p += 46 + nl + xl + cl;
  }
  return out;
}

/** Package root's built game into out. Returns {out, files, bytes, zipBytes}; throws with every problem found. */
export function packageItch(root, out) {
  const files = itchEntries(root).map(([name, abs]) => {
    if (!fs.existsSync(abs)) throw new Error(`${abs} does not exist: build the game first (npm run build)`);
    return { name, data: fs.readFileSync(abs) };
  });
  const html = files.find((f) => f.name === 'index.html').data.toString('utf8');
  const problems = checkItch(files.map((f) => ({ name: f.name, bytes: f.data.length })), html);
  if (problems.length) throw new Error('not ready for itch.io:\n  · ' + problems.join('\n  · '));
  // the build must be newer than every source file, or the ZIP would ship an old game
  const js = fs.statSync(path.join(root, 'dist', 'game.js')).mtimeMs;
  const stale = [];
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (fs.statSync(p).mtimeMs > js + 1000) stale.push(path.relative(root, p)); } };
  walk(path.join(root, 'src'));
  if (stale.length) throw new Error(`dist/ is older than ${stale.length} source file(s) (${stale.slice(0, 3).join(', ')}…): run npm run build first`);
  const zip = zipFiles(files);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip);
  return { out, files: files.map((f) => f.name), bytes: files.reduce((s, f) => s + f.data.length, 0), zipBytes: zip.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), out = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root') root = path.resolve(argv[++i]);
    else if (argv[i] === '--out') out = path.resolve(argv[++i]);
    else { console.error(`unknown argument ${argv[i]}`); process.exit(2); }
  }
  out = out || path.join(root, 'release', 'eyes-of-olympus-html5.zip');
  try {
    const r = packageItch(root, out);
    console.log(`itch.io build: ${path.relative(process.cwd(), r.out) || r.out}`);
    console.log(`  ${r.files.join(', ')} · ${(r.bytes / 1e6).toFixed(2)} MB extracted, ${(r.zipBytes / 1e6).toFixed(2)} MB zipped`);
    console.log('  upload it as an HTML game and tick "This file will be played in the browser" (docs/ITCH.md)');
  } catch (e) { console.error(e.message); process.exit(1); }
}
