// The build script's command line: --outdir makes a separate playable copy and never aims at ./dist or the project.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, buildOptions } from '../../build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('build options: one classic script bundle (works from file://), minified by default', () => {
  assert.equal(buildOptions.format, 'iife');
  assert.equal(buildOptions.bundle, true);
  assert.equal(buildOptions.outdir, 'dist');
  assert.equal(buildOptions.minify, true);
  assert.deepEqual(buildOptions.entryPoints, { game: 'src/main.js' });
});

test('parseArgs: flags, --outdir in both spellings, and refusals', () => {
  assert.deepEqual(parseArgs([]), { watch: false, dev: false, outdir: null });
  assert.equal(parseArgs(['--dev']).dev, true);
  assert.equal(parseArgs(['--outdir', '/tmp/x']).outdir, path.resolve('/tmp/x'));
  assert.equal(parseArgs(['--outdir=/tmp/y']).outdir, path.resolve('/tmp/y'));
  assert.throws(() => parseArgs(['--outdir']), /needs a directory/);
  assert.throws(() => parseArgs(['--outdir', '--dev']), /needs a directory/);
  assert.throws(() => parseArgs(['--outdir', path.join(root, 'dist')]), /inside \.\/dist/);
  assert.throws(() => parseArgs(['--outdir', root]), /project folder/);
  assert.throws(() => parseArgs(['--fast']), /unknown option/);
});
