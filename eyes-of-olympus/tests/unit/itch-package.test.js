// The itch.io package (tools/package-itch.mjs): the ZIP itch.io plays in the browser, and the rules it is checked
// against before it is written (index.html at the top, case-sensitive names, size and count limits).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkItch, referencedFiles, zipFiles, unzipFiles, crc32, packageItch, ITCH } from '../../tools/package-itch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HTML = '<html><head><link rel="stylesheet" href="dist/game.css"></head><body><script src="dist/game.js"></script></body></html>';
const ok = [{ name: 'index.html', bytes: 300 }, { name: 'dist/game.js', bytes: 3e6 }, { name: 'dist/game.css', bytes: 1e5 }];

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('the files index.html loads are found, absolute URLs and data are not files of the ZIP', () => {
  const html = HTML + '<script src="https://example.com/x.js"></script><link rel="icon" href="data:,"><img src="./img/a.png?v=2">';
  assert.deepEqual(referencedFiles(html).sort(), ['dist/game.css', 'dist/game.js', 'img/a.png']);
});

test('the game as built passes the itch.io rules', () => {
  assert.deepEqual(checkItch(ok, HTML), []);
  assert.deepEqual(checkItch(ok, fs.readFileSync(path.join(root, 'index.html'), 'utf8')), [], 'the real index.html');
});

test('each itch.io rule is caught', () => {
  const has = (list, re) => list.some((p) => re.test(p));
  assert.ok(has(checkItch([{ name: 'game/index.html', bytes: 1 }], ''), /at the top of the ZIP, not at game\/index.html/));
  assert.ok(has(checkItch([{ name: 'Index.html', bytes: 1 }], ''), /at the top|no index.html/));
  assert.ok(has(checkItch([{ name: 'index.html', bytes: 1 }, { name: 'dist/Game.js', bytes: 1 }, { name: 'dist/game.css', bytes: 1 }], HTML), /loads dist\/game.js but the ZIP has dist\/Game.js/));
  assert.ok(has(checkItch([{ name: 'index.html', bytes: 1 }], HTML), /loads dist\/game.js, which is not in the ZIP/));
  assert.ok(has(checkItch(ok, '<script src="/dist/game.js"></script>'), /from the site root/));
  const many = [{ name: 'index.html', bytes: 1 }, ...Array.from({ length: ITCH.maxFiles }, (_, i) => ({ name: `f${i}.js`, bytes: 1 }))];
  assert.ok(has(checkItch(many, ''), /files \(itch.io: at most/));
  assert.ok(has(checkItch([...ok, { name: 'a/'.repeat(41) + 'x', bytes: 1 }], HTML), /path longer than/));
  assert.ok(has(checkItch([...ok, { name: 'big.bin', bytes: ITCH.maxFileBytes + 1 }], HTML), /at most .* a file/));
  assert.ok(has(checkItch([...ok, { name: '../x', bytes: 1 }], HTML), /unsafe path/));
});

test('a ZIP written by the packer reads back byte for byte, and the same files make the same bytes', () => {
  const files = [{ name: 'index.html', data: Buffer.from(HTML) }, { name: 'dist/game.js', data: Buffer.from('x'.repeat(5000) + 'console.log(1)') }, { name: 'dist/tiny.css', data: Buffer.from('a') }];
  const zip = zipFiles(files), back = unzipFiles(zip);
  assert.equal(back[0].name, 'index.html', 'index.html comes first');
  for (const f of files) assert.ok(back.find((b) => b.name === f.name).data.equals(f.data), f.name);
  assert.ok(zipFiles([...files].reverse()).equals(zip), 'deterministic, whatever the order given');
});

test('the packed ZIP is read by the system unzip as well (when it is installed)', (t) => {
  let unzip = null;
  try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }); unzip = 'unzip'; } catch { t.skip('no unzip on this machine'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itch-zip-')), zipPath = path.join(dir, 'g.zip');
  try {
    fs.writeFileSync(zipPath, zipFiles([{ name: 'index.html', data: Buffer.from(HTML) }, { name: 'dist/game.js', data: Buffer.from('y'.repeat(9000)) }]));
    const outp = execFileSync(unzip, ['-t', zipPath]).toString();
    assert.match(outp, /No errors detected/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('packaging refuses a game folder with no build, and packs a built one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itch-root-'));
  try {
    fs.writeFileSync(path.join(dir, 'index.html'), HTML);
    assert.throws(() => packageItch(dir, path.join(dir, 'out.zip')), /build the game first/);
    fs.mkdirSync(path.join(dir, 'dist'));
    fs.writeFileSync(path.join(dir, 'dist', 'game.js'), 'console.log("eoo")');
    fs.writeFileSync(path.join(dir, 'dist', 'game.css'), 'body{}');
    const r = packageItch(dir, path.join(dir, 'out', 'g.zip'));
    assert.deepEqual(r.files, ['index.html', 'dist/game.js', 'dist/game.css']);
    assert.deepEqual(unzipFiles(fs.readFileSync(r.out)).map((f) => f.name).sort(), ['dist/game.css', 'dist/game.js', 'index.html']);
    // a source newer than the build: the ZIP would ship an old game
    fs.mkdirSync(path.join(dir, 'src'));
    const later = new Date(Date.now() + 60000);
    fs.writeFileSync(path.join(dir, 'src', 'x.js'), '1');
    fs.utimesSync(path.join(dir, 'src', 'x.js'), later, later);
    assert.throws(() => packageItch(dir, path.join(dir, 'out', 'g.zip')), /older than 1 source file/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
