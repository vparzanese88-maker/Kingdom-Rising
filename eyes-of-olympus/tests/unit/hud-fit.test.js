// The HUD's fit to the window (src/ui/hud/fit.js): the player's interface and text sizes are honoured as far as the
// window allows — detail collapses into tooltips before anything shrinks, a larger chosen size is never shown
// smaller than a smaller one, the last-resort steps (city name, god plate name) only come once the HUD has shrunk
// well below the chosen size — and the level-up banner lets clicks through to the world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFit, fitLadder, FIT_MIN, FIT_STEP, DROP_BELOW, TOP_COLLAPSE, TOP_MAX, BOTTOM_COLLAPSE, BOTTOM_MAX } from '../../src/ui/hud/fit.js';
import { SECONDARY_METERS } from '../../src/ui/hud/topbar.js';

// A model of the HUD measured in the browser (HUD em, src/ui/hud/hud.css): what each shedding step leaves the top bar
// and the bottom row needing, and the height the side columns need between the bars.
const BAR_EM = [92, 84, 84, 66, 58, 48];            // top bar width at compact 0..5
const PLATE_EM = [20, 12.5, 12.5, 5.3];             // god plate width at tight 0..3
const HOTBAR_EM = [51.8, 51.8, 42.7, 42.7];         // hotbar width at tight 0..3
const TIPBOX_EM = 19.6;
function model(W, H, ui, text) {
  const vs = Math.min(19, Math.max(15, 0.0055 * H + 0.003 * W + 7.2)) / 15;
  const em = 13 * vs * ui * text;
  return {
    em,
    probe: {
      top: (f, c) => BAR_EM[c] * em * f <= W,
      // the hotbar steps aside for the plate; unfolded (t0) it must also clear the tips box
      bottom: (f, t) => (PLATE_EM[t] + HOTBAR_EM[t] + 1.2 + (t === 0 ? TIPBOX_EM : 0)) * em * f + 12 <= W,
      columns: (f) => H - 16.1 * em * f >= 16 * em * f,
    },
  };
}
const SIZES = [[1280, 720], [1366, 768], [1920, 1080]];

test('the fit ladder runs from 1 down to the floor in small steps', () => {
  const l = fitLadder();
  assert.equal(l[0], 1);
  assert.equal(l[l.length - 1], FIT_MIN);
  for (let i = 1; i < l.length; i++) assert.ok(Math.abs(l[i - 1] - l[i] - FIT_STEP) < 1e-6);
});

test('at the default sizes nothing is shed or shrunk', () => {
  for (const [W, H] of SIZES) assert.deepEqual(planFit(model(W, H, 1, 1).probe), { fit: 1, compact: 0, tight: 0 }, `${W}x${H}`);
});

test('detail collapses before the HUD shrinks: 150% interface keeps its full size on a laptop screen', () => {
  for (const [W, H] of [[1280, 720], [1366, 768]]) {
    const p = planFit(model(W, H, 1.5, 1).probe);
    assert.equal(p.fit, 1, `${W}x${H}`);
    assert.ok(p.compact > 0 && p.compact <= TOP_COLLAPSE, `${W}x${H}: collapse only, got c${p.compact}`);
    assert.ok(p.tight <= BOTTOM_COLLAPSE, `${W}x${H}: the god plate keeps its name, got t${p.tight}`);
  }
});

test('150% interface + 140% text at 1366x768 stays far larger than the default (was 0.55 fit, about 0.83x of 150%)', () => {
  const m = model(1366, 768, 1.5, 1.4), p = planFit(m.probe);
  assert.ok(p.fit >= 0.8, `fit ${p.fit}`);
  assert.ok(p.compact <= TOP_COLLAPSE && p.tight <= BOTTOM_COLLAPSE, 'nothing dropped from view');
  const alone = model(1366, 768, 1.5, 1), pa = planFit(alone.probe);
  assert.ok(m.em * p.fit > alone.em * pa.fit, 'larger text gives a larger HUD than 150% alone');
});

test('a larger interface or text size is never shown smaller than a smaller one (within one step)', () => {
  for (const [W, H] of SIZES) {
    for (const ui of [0.8, 1, 1.25, 1.5]) {
      let prev = 0;
      for (let text = 0.9; text <= 1.401; text += 0.05) {
        const m = model(W, H, ui, text), p = planFit(m.probe), eff = m.em * p.fit;
        assert.ok(eff >= prev - m.em * FIT_STEP - 1e-9, `${W}x${H} ui ${ui} text ${text.toFixed(2)}: ${eff.toFixed(2)} < ${prev.toFixed(2)}`);
        prev = Math.max(prev, eff);
      }
    }
    for (const text of [1, 1.4]) {
      let prev = 0;
      for (let ui = 0.8; ui <= 1.501; ui += 0.05) {
        const m = model(W, H, ui, text), p = planFit(m.probe), eff = m.em * p.fit;
        assert.ok(eff >= prev - m.em * FIT_STEP - 1e-9, `${W}x${H} text ${text} ui ${ui.toFixed(2)}`);
        prev = Math.max(prev, eff);
      }
    }
  }
});

test('the last-resort steps are used only once the HUD has shrunk below DROP_BELOW, and the fit never goes under the floor', () => {
  for (let W = 800; W <= 2560; W += 160) for (let H = 480; H <= 1440; H += 120) for (const ui of [1, 1.5]) for (const text of [1, 1.4]) {
    const p = planFit(model(W, H, ui, text).probe);
    assert.ok(p.fit >= FIT_MIN, `${W}x${H}`);
    if (p.compact > TOP_COLLAPSE || p.tight > BOTTOM_COLLAPSE) assert.ok(p.fit < DROP_BELOW, `${W}x${H} ${ui}/${text}: dropped at ${p.fit}`);
    assert.ok(p.compact <= TOP_MAX && p.tight <= BOTTOM_MAX);
  }
  // a window too small for anything: the floor, with everything shed
  assert.deepEqual(planFit({ top: () => false, bottom: () => false, columns: () => false }), { fit: FIT_MIN, compact: TOP_MAX, tight: BOTTOM_MAX });
});

test('planning takes a handful of measurements, not one per step', () => {
  let n = 0;
  const m = model(1280, 720, 1.5, 1.4);
  const counted = { top: (f, c) => (n++, m.probe.top(f, c)), bottom: (f, t) => (n++, m.probe.bottom(f, t)), columns: (f) => (n++, m.probe.columns(f)) };
  planFit(counted);
  assert.ok(n <= 40, `${n} measurements`);
});

test('the top bar folds only the secondary meters; Devotion and Dread stay in view', () => {
  assert.deepEqual(SECONDARY_METERS.slice().sort(), ['happiness', 'health', 'hubris']);
  const css = readFileSync(new URL('../../src/ui/hud/hud.css', import.meta.url), 'utf8');
  for (const id of ['faith', 'fear']) assert.ok(!new RegExp(`data-shed~='c4'\\] \\.eoh-meter\\[data-meter='${id}'\\]`).test(css), id);
});

test('the god plate keeps the god\'s name and level until the last resort', () => {
  const css = readFileSync(new URL('../../src/ui/hud/hud.css', import.meta.url), 'utf8');
  const rules = css.split('}').map((r) => r.trim());
  const hiding = (sel) => rules.filter((r) => r.includes(sel) && /display:\s*none/.test(r));
  for (const r of hiding('.eoh-plate-main')) assert.match(r, /data-shed~='t3'/, r);
  for (const r of hiding('.eoh-god-name')) assert.match(r, /data-shed~='t3'/, r);
  for (const r of hiding('.eoh-xp-text')) assert.match(r, /data-shed~='t3'/, r);
  assert.ok(hiding('.eoh-plate-main').length > 0, 'the sigil-only fold still exists as the last resort');
});

test('the level-up / unlock banner lets clicks through to the world; only its Dismiss button takes the pointer', () => {
  const css = readFileSync(new URL('../../src/ui/hud/feedback.css', import.meta.url), 'utf8');
  const block = (sel) => { const i = css.indexOf(sel + ' {'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(block('.eoh-banner'), /pointer-events:\s*none/);
  assert.doesNotMatch(block('.eoh-banner'), /cursor:\s*pointer/);
  assert.match(block('.eoh-banner *'), /pointer-events:\s*none/);
  assert.match(block('.eoh-banner .eoh-banner-x'), /pointer-events:\s*auto/);
  assert.match(block('.eoh-banner.eoh-through'), /opacity/);
  const js = readFileSync(new URL('../../src/ui/hud/feedback.js', import.meta.url), 'utf8');
  assert.doesNotMatch(js, /banner\.addEventListener\(\s*'click'/, 'the whole banner no longer catches clicks');
  assert.match(js, /eoh-banner-x/);
});
