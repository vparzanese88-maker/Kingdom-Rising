// END-TO-END TEST RUNNER — plays the real game in headless Chromium and checks what a player would see.
//
//   npm run test:e2e                      run every scenario against the CURRENT src/ (bundled in memory; dist/ is not touched)
//   node tests/e2e/run.mjs --only boot-title,weather       run some scenarios (comma separated)
//   node tests/e2e/run.mjs --skip soak,looks               run all but these
//   node tests/e2e/run.mjs --quality medium                force a render quality tier (low | medium | high | ultra)
//   node tests/e2e/run.mjs --headed                        show the browser window
//   node tests/e2e/run.mjs --out /some/dir                 where screenshots and report.json go (default tests/e2e/output)
//   node tests/e2e/run.mjs --dist [dir]                    test the BUILT game over file:// with the network blocked
//                                                          (dir must hold index.html and dist/; default: the project root)
//   node tests/e2e/run.mjs --jobs 2                        scenarios run in this many browsers at once (default 2)
//   node tests/e2e/run.mjs --soak-minutes 10               length of the soak scenario in real minutes (default 10)
//   node tests/e2e/run.mjs --timeout-scale 2               multiply every scenario timeout (slow or busy machines)
//   node tests/e2e/run.mjs --merge                         keep the other scenarios' results already in <out>/report.json
//                                                          (re-run a few scenarios, or run groups in separate processes)
//   node tests/e2e/run.mjs --list                          print the scenario names and stop
//
// Each scenario runs in a fresh browser context and page (clean storage) with console errors and page exceptions
// captured; a failing or hanging scenario never stops the others. Results: a summary table on stdout, screenshots
// in <out>/<scenario>/, and the machine-readable <out>/report.json. Exit code 1 if any scenario failed.
// See docs/TESTING.md for what every scenario covers.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createContext, SkipSignal, AssertionFailure } from './lib/context.mjs';
import { installE2E } from './lib/inpage.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const require = createRequire(import.meta.url);

// The order scenarios run and are listed in. Files in scenarios/ that are not named here run afterwards, by name.
const ORDER = ['boot-title', 'new-god-flow', 'hud-panels', 'sim-progress', 'powers-all', 'sculpt-terrain', 'weather', 'forms', 'creatures', 'story', 'civ-death',
  'ages', 'save-load', 'settings-accessibility', 'gamepad', 'no-limits', 'offline-dist', 'looks', 'performance', 'soak'];

// ── arguments ───────────────────────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const opts = { only: null, skip: [], quality: null, headed: false, out: path.join(here, 'output'), dist: null, jobs: 2, soakMinutes: 10, timeoutScale: 1, list: false, merge: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i], v = argv[i + 1];
  const need = () => { if (v === undefined || v.startsWith('--')) { console.error(`${a} needs a value`); process.exit(2); } i++; return v; };
  switch (a) {
    case '--only': opts.only = need().split(',').map((s) => s.trim()).filter(Boolean); break;
    case '--skip': opts.skip = need().split(',').map((s) => s.trim()).filter(Boolean); break;
    case '--quality': opts.quality = need(); break;
    case '--headed': opts.headed = true; break;
    case '--out': opts.out = path.resolve(need()); break;
    case '--dist': if (v !== undefined && !v.startsWith('--')) { opts.dist = path.resolve(v); i++; } else opts.dist = root; break;
    case '--jobs': opts.jobs = Math.max(1, Math.min(4, Number(need()) || 1)); break;
    case '--soak-minutes': opts.soakMinutes = Math.max(0.2, Number(need()) || 10); break;
    case '--timeout-scale': opts.timeoutScale = Math.max(0.1, Number(need()) || 1); break;
    case '--list': opts.list = true; break;
    case '--merge': opts.merge = true; break;
    case '--help': case '-h': console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n')); process.exit(0); break;
    default: console.error(`unknown argument ${a} (try --help)`); process.exit(2);
  }
}
if (opts.quality && !['low', 'medium', 'high', 'ultra'].includes(opts.quality)) { console.error('--quality must be low, medium, high or ultra'); process.exit(2); }

// ── scenarios ───────────────────────────────────────────────────────────────────────────────────────
const scenDir = path.join(here, 'scenarios');
const files = fs.readdirSync(scenDir).filter((f) => f.endsWith('.mjs')).sort();
let scenarios = [];
for (const f of files) {
  const mod = await import(pathToFileURL(path.join(scenDir, f)).href);
  const s = mod.default;
  if (!s || typeof s.run !== 'function') { console.error(`tests/e2e/scenarios/${f} has no default export with run(t)`); process.exit(2); }
  s.name = s.name || f.replace(/\.mjs$/, '');
  scenarios.push(s);
}
const rank = (s) => { const i = ORDER.indexOf(s.name); return i < 0 ? ORDER.length : i; };
scenarios.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
if (opts.list) { for (const s of scenarios) console.log(`${s.name.padEnd(24)} ${s.about || ''}`); process.exit(0); }
if (opts.only) {
  const unknown = opts.only.filter((n) => !scenarios.some((s) => s.name === n));
  if (unknown.length) { console.error(`unknown scenario(s): ${unknown.join(', ')}\nknown: ${scenarios.map((s) => s.name).join(', ')}`); process.exit(2); }
  scenarios = scenarios.filter((s) => opts.only.includes(s.name));
}
scenarios = scenarios.filter((s) => !opts.skip.includes(s.name));

// ── the game under test ─────────────────────────────────────────────────────────────────────────────
let baseUrl, server = null;
const t0 = Date.now();
if (opts.dist) {
  const index = path.join(opts.dist, 'index.html');
  for (const f of [index, path.join(opts.dist, 'dist', 'game.js'), path.join(opts.dist, 'dist', 'game.css')]) if (!fs.existsSync(f)) { console.error(`--dist: ${f} does not exist (build the game first)`); process.exit(2); }
  baseUrl = pathToFileURL(index).href;
  console.log(`testing the built game at ${baseUrl} (network blocked)`);
} else {
  const esbuild = await import('esbuild');
  const { buildOptions } = await import(pathToFileURL(path.join(root, 'build.mjs')).href);
  const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'serve.mjs')).href);
  let bundle = null, lastError = null;
  // Another person may be mid-edit: a broken bundle is retried for a while before giving up.
  for (let attempt = 1; attempt <= 6 && !bundle; attempt++) {
    try {
      const r = await esbuild.build({ ...buildOptions, write: false, minify: false, logLevel: 'silent' });
      bundle = { js: '', css: '' };
      for (const f of r.outputFiles) { if (f.path.endsWith('.js')) bundle.js = f.text; if (f.path.endsWith('.css')) bundle.css = f.text; }
    } catch (e) {
      lastError = e.errors ? e.errors.map((x) => `${x.location ? x.location.file + ':' + x.location.line + ': ' : ''}${x.text}`).join('\n') : e.message;
      console.error(`bundle failed (attempt ${attempt} of 6):\n${lastError}`);
      if (attempt < 6) await new Promise((r) => setTimeout(r, 20000));
    }
  }
  if (!bundle) { console.error('BUILD FAILED — no scenario was run.'); process.exit(3); }
  server = await startServer({ port: 0, bundle });
  baseUrl = `http://127.0.0.1:${server.port}/index.html`;
  console.log(`bundled src/ in ${Date.now() - t0} ms (${(bundle.js.length / 1e6).toFixed(2)} MB js, ${(bundle.css.length / 1e3).toFixed(0)} kB css) → ${baseUrl}`);
}

let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const launchArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
if (opts.dist) launchArgs.push('--allow-file-access-from-files');

fs.mkdirSync(opts.out, { recursive: true });
const log = (line) => console.log(line);
const results = [];

async function runScenario(s) {
  const started = Date.now();
  const result = { name: s.name, about: s.about || '', status: 'fail', durationMs: 0, assertions: 0, failures: [], errors: [], screenshots: [], notes: [], data: {} };
  if (s.distOnly && !opts.dist) { result.status = 'skip'; result.notes.push('runs only with --dist (the built game over file://)'); return result; }
  const timeout = Math.round((s.timeout || 300000) * opts.timeoutScale * (s.name === 'soak' ? 1 : 1));
  let browser = null, t = null, timer = null;
  log(`▶ ${s.name}`);
  try {
    browser = await chromium.launch({ headless: !opts.headed, args: launchArgs });
    const size = s.viewport || { width: 1280, height: 720 };
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
    if (opts.dist) await context.route('**/*', (route) => (/^(file|data|blob|about):/.test(route.request().url()) ? route.continue() : route.abort('blockedbyclient')));
    await context.addInitScript(installE2E);
    const page = await context.newPage();
    t = createContext({ scenario: s, page, baseUrl, outDir: opts.out, opts: { ...opts, viewport: size }, log });
    t.context = context;
    t.baseUrl = baseUrl;
    let timedOut = false;
    const work = (async () => { await s.run(t); })();
    const guard = new Promise((_, reject) => { timer = setTimeout(() => { timedOut = true; reject(new Error(`scenario timed out after ${Math.round(timeout / 1000)} s`)); }, timeout); });
    try {
      await Promise.race([work, guard]);
    } catch (e) {
      if (e instanceof SkipSignal) { result.status = 'skip'; result.notes.push(e.message); }
      else if (e instanceof AssertionFailure) { /* already recorded as a failure */ }
      else {
        t.rec.failures.push((timedOut ? '' : 'scenario threw: ') + String(e && e.message ? e.message : e).split('\n').slice(0, 3).join(' '));
        log(`  [${s.name}] ${timedOut ? 'TIMEOUT' : 'threw'}: ${String(e && e.message ? e.message : e).split('\n')[0]}`);
      }
      if (result.status !== 'skip') { try { await Promise.race([t.shot('failure', { timeout: 30000 }), new Promise((r) => setTimeout(r, 35000))]); } catch { /* the page may be gone */ } }
      work.catch(() => {});
    }
    clearTimeout(timer);
    if (result.status !== 'skip') {
      // page errors fail a scenario unless it declared that it expects some (allowErrors: regex list)
      const allowed = s.allowErrors || [];
      const errs = t.rec.errors.filter((e) => !allowed.some((re) => re.test(e.text)));
      if (errs.length) t.rec.failures.push(`${errs.length} page error(s): ` + [...new Set(errs.map((e) => e.text.split('\n')[0]))].slice(0, 5).join(' | '));
      result.status = t.rec.failures.length ? 'fail' : 'pass';
    }
  } catch (e) {
    result.failures.push('harness error: ' + String(e && e.message ? e.message : e).split('\n')[0]);
    result.status = 'fail';
  } finally {
    clearTimeout(timer);
    if (t) {
      result.assertions = t.rec.assertions;
      result.failures.push(...t.rec.failures);
      result.errors = t.rec.errors.map((e) => ({ kind: e.kind, text: e.text }));
      result.screenshots = t.rec.screenshots.map((f) => path.relative(opts.out, f));
      result.notes.push(...t.rec.notes);
      result.data = t.rec.data;
    }
    try { if (browser) await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 15000))]); } catch { /* ignore */ }
  }
  result.durationMs = Date.now() - started;
  result.finishedAt = new Date().toISOString();
  // each result is also kept beside its screenshots, so separate runs can be merged into one report (--merge)
  try { fs.mkdirSync(path.join(opts.out, s.name), { recursive: true }); fs.writeFileSync(path.join(opts.out, s.name, 'result.json'), JSON.stringify(result, null, 2)); } catch { /* the report still has it */ }
  log(`${result.status === 'pass' ? '✔' : result.status === 'skip' ? '–' : '✘'} ${s.name} ${result.status} in ${(result.durationMs / 1000).toFixed(0)} s (${result.assertions} assertions${result.failures.length ? ', ' + result.failures.length + ' failed' : ''})`);
  return result;
}

function writeReport(final) {
  const file = path.join(opts.out, 'report.json');
  let all = results;
  if (opts.merge) {
    // the newest result of every scenario found in <out>/<scenario>/result.json, the old report and this run
    // (read again on every write: another runner may be writing other scenarios at the same time)
    const best = new Map();
    const offer = (r) => { if (!r || !r.name) return; const o = best.get(r.name); if (!o || String(r.finishedAt || '') >= String(o.finishedAt || '')) best.set(r.name, r); };
    try { for (const r of JSON.parse(fs.readFileSync(file, 'utf8')).scenarios || []) offer(r); } catch { /* no report yet */ }
    try { for (const d of fs.readdirSync(opts.out)) { try { offer(JSON.parse(fs.readFileSync(path.join(opts.out, d, 'result.json'), 'utf8'))); } catch { /* not a scenario folder */ } } } catch { /* empty */ }
    for (const r of results) offer(r);
    all = [...best.values()];
  }
  const totals = { pass: 0, fail: 0, skip: 0 };
  for (const r of all) totals[r.status]++;
  const report = {
    game: 'Eyes of Olympus', startedAt: new Date(t0).toISOString(), finishedAt: final ? new Date().toISOString() : null, durationMs: Date.now() - t0,
    mode: opts.dist ? 'dist (file://, network blocked)' : 'in-memory bundle of src/', baseUrl, quality: opts.quality || 'per scenario (low unless stated)', jobs: opts.jobs,
    totals, scenarios: all.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
  };
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  return report;
}

// Scenarios marked `exclusive` (timing measurements) run alone, after the others.
const pool = scenarios.filter((s) => !s.exclusive), alone = scenarios.filter((s) => s.exclusive);
let next = 0;
async function worker() {
  while (next < pool.length) {
    const s = pool[next++];
    results.push(await runScenario(s));
    writeReport(false);
  }
}
await Promise.all(Array.from({ length: Math.min(opts.jobs, Math.max(1, pool.length)) }, () => worker()));
for (const s of alone) { results.push(await runScenario(s)); writeReport(false); }
if (server) await server.close();

const report = writeReport(true);
const pad = (s, n) => String(s).padEnd(n);
console.log('\n' + pad('SCENARIO', 26) + pad('STATUS', 8) + pad('TIME', 8) + pad('CHECKS', 8) + 'FIRST FAILURE / NOTE');
console.log('─'.repeat(110));
for (const r of report.scenarios) {
  const first = r.failures[0] || (r.status === 'skip' ? r.notes[0] : '') || '';
  console.log(pad(r.name, 26) + pad(r.status.toUpperCase(), 8) + pad((r.durationMs / 1000).toFixed(0) + ' s', 8) + pad(r.assertions, 8) + String(first).slice(0, 150));
}
console.log('─'.repeat(110));
console.log(`${report.totals.pass} passed · ${report.totals.fail} failed · ${report.totals.skip} skipped · ${(report.durationMs / 60000).toFixed(1)} min · report: ${path.join(opts.out, 'report.json')}`);
process.exit(results.some((r) => r.status === 'fail') ? 1 : 0);
