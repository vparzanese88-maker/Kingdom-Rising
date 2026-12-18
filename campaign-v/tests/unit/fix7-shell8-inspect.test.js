// Fix 7 (shell 8) U1: nothing a player clicks in the inspect panel moves under the cursor. The creature's stance buttons
// used to sit below "Hunting" and "Posted at", rows that come and go every few seconds, so the buttons jumped ~21 px and a
// click meant for Roam landed on Follow. Now, in every kind of view, everything above the buttons and links is shown for
// the whole life of the selection; what comes and goes sits below. The real inspect panel on a small fake DOM.
import test from 'node:test';
import assert from 'node:assert/strict';

// ── a minimal DOM: enough for the HUD's el()/setText()/show() helpers ──────────────────────────────────────────────
class FakeClassList {
  constructor() { this.set = new Set(); }
  add(c) { this.set.add(c); } remove(c) { this.set.delete(c); }
  toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; }
  contains(c) { return this.set.has(c); }
}
class FakeNode {
  constructor(tag, text) {
    this.nodeType = tag ? 1 : 3; this.tagName = tag; this.children = []; this.parentNode = null; this.attrs = {};
    this.classList = new FakeClassList(); this.dataset = {}; this.style = { setProperty() {}, cssText: '' };
    this.hidden = false; this._text = text || ''; this.listeners = {}; this.id = '';
  }
  appendChild(c) { if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1); c.parentNode = this; this.children.push(c); return c; }
  append(...cs) { for (const c of cs) this.appendChild(typeof c === 'string' ? new FakeNode(null, c) : c); }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  set textContent(v) { for (const c of this.children) c.parentNode = null; this.children = []; this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(v) { for (const c of this.children) c.parentNode = null; this.children = []; this._html = String(v); }
  get innerHTML() { return this._html || ''; }
  setAttribute(k, v) { if (k === 'hidden') this.hidden = true; this.attrs[k] = String(v); }
  removeAttribute(k) { if (k === 'hidden') this.hidden = false; delete this.attrs[k]; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
  closest() { return null; }
  contains(n) { for (let p = n; p; p = p.parentNode) if (p === this) return true; return false; }
  has(cls) { return this.classList.contains(cls); }
}
globalThis.document = { createElement: (tag) => new FakeNode(tag), createTextNode: (t) => new FakeNode(null, t), activeElement: null };

const { createInspect } = await import('../../src/ui/hud/inspect.js');

function makeHud(state, extra = {}) {
  const orders = [];
  const game = {
    state, ui: null, engine: null,
    events: { emit() {} },
    controller: { selection: null, select(sel) { this.selection = sel; } },
    sim: {
      api: { upgradeInfo: () => ({ ok: false, def: null }), councilView: () => ({ alive: true }), ...(extra.api || {}) },
      canCast: () => ({ ok: true }),
      commandCreature: (id, o) => { orders.push({ id, ...o }); const c = state.creatures.find((x) => x.id === id); if (c && o.stance) c.stance = o.stance; return { ok: true }; },
    },
  };
  const ctx = { game, tip() {}, on() {} };
  const insp = createInspect(ctx);
  const body = insp.el.children[1];
  return { game, insp, body, orders, select(kind, id) { game.controller.selection = { kind, id }; insp.tick(); } };
}
const baseState = () => ({
  time: { t: 1000 }, civ: { alive: true, res: { wood: 50, stone: 50, food: 50 } }, people: [], buildings: [], creatures: [], fauna: [], rivals: [], hazards: [],
  world: { seaLevel: 0 },
});
/** Visibility of every row above `target` in the panel body (what could push the target up or down). */
function above(body, target) {
  const i = body.children.indexOf(target);
  assert.ok(i >= 0, 'the target row is in the panel body');
  // (a row's colour classes do not move anything; its being there, and an empty line collapsing, do)
  return body.children.slice(0, i).map((n) => (n.hidden ? 'hidden' : 'shown' + (n.has('eoh-insp-task') && !n.textContent ? ':empty' : ''))).join(' | ');
}

test('creature: the stance buttons hold still while "Hunting", "Posted at" and the status chips come and go', () => {
  const st = baseState();
  st.people.push({ id: 7, name: 'Lykos', alive: true, x: 5, z: 5 });
  const cen = { id: 3, type: 'centaur', owner: 'god', alive: true, hp: 120, maxHp: 150, stance: 'guard', x: 0, z: 0, order: null, target: null, anim: 'idle', data: {} };
  st.creatures.push(cen, { id: 4, type: 'centaur', owner: 'god', alive: true, hp: 150, stance: 'guard', x: 9, z: 0, data: {} });
  const hud = makeHud(st);
  hud.select('creature', 3);
  const stances = hud.body.children.find((n) => n.has('eoh-insp-stances'));
  assert.ok(stances && !stances.hidden, 'the stance row is shown');
  const ref = above(hud.body, stances);
  // every few seconds in the field: sent somewhere, arriving, picking a foe, fighting, sleeping, hurt
  const moments = [
    { order: { x: 50, z: 60 } }, { order: null }, { target: { kind: 'person', id: 7 } }, { target: { kind: 'point', x: 1, z: 2 }, order: { x: 1, z: 2 } },
    { anim: 'attack' }, { anim: 'sleep', target: null, order: null }, { hp: 10 }, { anim: 'roar', order: { x: 3, z: 3 }, target: { kind: 'person', id: 7 } },
  ];
  for (const m of moments) {
    Object.assign(cen, m);
    hud.insp.tick();
    assert.equal(above(hud.body, stances), ref, `rows above the stance buttons changed for ${JSON.stringify(m)}`);
    assert.equal(stances.hidden, false);
  }
  // the rows the moment brings do show (below): "Posted at" and "Hunting"
  const kvs = hud.body.children.filter((n) => n.has('eoh-kv'));
  assert.ok(kvs.some((n) => !n.hidden && /Hunting/.test(n.textContent)), 'the hunting row shows (below the buttons)');
  assert.ok(kvs.some((n) => !n.hidden && /Posted at/.test(n.textContent)), 'the posted-at row shows (below the buttons)');
  assert.ok(hud.body.children.indexOf(kvs[0]) > hud.body.children.indexOf(stances), 'they come after the stance row');
  // the Possess / Banish row holds still too
  const actions = hud.body.children.find((n) => n.has('eoh-insp-actions'));
  const refA = above(hud.body, actions);
  for (const m of moments) { Object.assign(cen, m); hud.insp.tick(); assert.equal(above(hud.body, actions), refA); }
  // and a click on Roam gives Roam
  const roam = stances.children.find((b) => /roam/i.test(b.textContent));
  roam.click();
  assert.equal(cen.stance, 'roam');
  assert.equal(hud.orders.at(-1).stance, 'roam');
});

test('person: the Home and Work links hold still while the task line and the status chips change', () => {
  const st = baseState();
  st.buildings.push({ id: 1, type: 'house', civId: 0, status: 'active', x: 0, z: 0, hp: 100, maxHp: 100, data: {} }, { id: 2, type: 'farm', civId: 0, status: 'active', x: 9, z: 0, hp: 100, maxHp: 100, data: {} });
  const p = { id: 5, name: 'Ione', sex: 'f', age: 30, role: 'farmer', alive: true, health: 90, hunger: 20, faith: 40, fear: 5, homeId: 1, workId: 2, civId: 0, task: 'farm', x: 1, z: 1 };
  st.people.push(p);
  const hud = makeHud(st);
  hud.select('person', 5);
  const home = hud.body.children.find((n) => n.has('eoh-kv') && /Home/.test(n.textContent));
  const ref = above(hud.body, home);
  const moments = [{ task: null }, { task: 'haul', carry: { kind: 'wood' } }, { carry: null, sick: 2 }, { task: '', sick: 0, burning: 1 }, { burning: 0, urge: { kind: 'pray', until: 2000 } }, { hunger: 90, task: 'eat' }];
  for (const m of moments) {
    Object.assign(p, m);
    hud.insp.tick();
    assert.equal(above(hud.body, home), ref, `rows above the Home link changed for ${JSON.stringify(m)}`);
  }
  const task = hud.body.children[0];
  assert.ok(task.has('eoh-insp-task') && !task.hidden, 'the task line is always there (it keeps its height when empty)');
});

test('building: the god’s buttons hold still while the status, the works and the razing change; Repair comes and goes last', () => {
  const st = baseState();
  const b = { id: 9, type: 'house', civId: 0, status: 'active', x: 0, z: 0, hp: 100, maxHp: 100, progress: 1, data: {} };
  st.buildings.push(b);
  let up = { ok: false, def: null };
  const hud = makeHud(st, { api: { upgradeInfo: () => up } });
  hud.select('building', 9);
  const will = hud.body.children.find((n) => n.has('eoh-insp-will'));
  assert.ok(will && !will.hidden);
  const ref = above(hud.body, will);
  const visibleButtons = () => will.children.filter((n) => n.tagName === 'button' && !n.hidden).map((n) => n.textContent.replace(/\s+/g, ' ').trim());
  const moments = [
    { status: 'burning', hp: 60 }, { status: 'active', hp: 100 }, { blessedUntil: 1500 }, { data: { repairFirst: true }, hp: 40 },
    { data: {}, hp: 100, floating: true }, { status: 'site', progress: 0.3, data: { need: { wood: 4 } } }, { status: 'active', progress: 1, data: {} },
  ];
  for (const m of moments) {
    Object.assign(b, m);
    hud.insp.tick();
    assert.equal(above(hud.body, will), ref, `rows above the god's buttons changed for ${JSON.stringify(m)}`);
    // whatever else shows, the buttons before Repair stay where they were
    const vis = visibleButtons().filter((t) => !/repair|build it first|rebuild/i.test(t));
    // (the first place is Demolish, worded for what it would tear down; Bless keeps the second)
    assert.equal(vis.length, 2, `buttons before Repair for ${JSON.stringify(m)}: ${vis}`);
    assert.match(vis[0], /Demolish|Abandon the works|Clear the ruins/);
    assert.match(vis[1], /^Bless/);
  }
  const kids = will.children;
  const iRepair = kids.findIndex((n) => /Prioritise repair|Build it first|Rebuild/i.test(n.textContent));
  const iBless = kids.findIndex((n) => /^Bless/.test(n.textContent.trim()));
  const iUp = kids.findIndex((n) => /Upgrade/.test(n.textContent));
  assert.ok(iRepair > iBless && iRepair > iUp, 'Repair, the button that comes and goes most, is last of the buttons');
  // the razing row and the works needed come after the buttons
  const flags = hud.body.children.find((n) => n.has('eoh-flags'));
  assert.ok(hud.body.children.indexOf(flags) > hud.body.children.indexOf(will), 'status chips below the buttons');
  // Demolish → the citizens tear it down: Spare takes Demolish's place, nothing above moves
  b.data = { raze: 0.1 }; hud.insp.tick();
  assert.equal(above(hud.body, will), ref);
  assert.deepEqual(visibleButtons().filter((t) => !/repair/i.test(t)).map((t) => t.replace(/\(.*\)/, '')), ['Spare it', 'Bless']);
});

test('animal: its pen link holds still while the grazing / running chips change', () => {
  const st = baseState();
  st.buildings.push({ id: 2, type: 'pasture', civId: 0, status: 'active', x: 0, z: 0, hp: 100, maxHp: 100, data: {} });
  const f = { id: 11, type: 'sheep', alive: true, hp: 20, penId: 2, anim: 'idle', x: 1, z: 1 };
  st.fauna.push(f);
  const hud = makeHud(st);
  hud.select('fauna', 11);
  const pen = hud.body.children.find((n) => n.has('eoh-kv') && /Kept at/.test(n.textContent));
  const ref = above(hud.body, pen);
  for (const anim of ['graze', 'run', 'attack', 'idle', 'graze']) { f.anim = anim; hud.insp.tick(); assert.equal(above(hud.body, pen), ref, anim); }
});
