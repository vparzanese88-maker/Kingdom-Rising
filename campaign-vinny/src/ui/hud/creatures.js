// CREATURE LIST (right side, under the prayers): every mythological creature abroad in the world, the god's own
// first. Creatures of one kind under one master share a row; clicking a row selects the next of them and brings
// the camera to it, and the inspect panel then offers its orders. Folded to its header until asked for. Owner: hud.
import { CREATURE_BY_ID } from '../../sim/data/creatures.js';
import { icon } from '../icons.js';
import { el, ico, esc, num, clamp, setText, setHTML, setClass, setAttr, setFill, show, tipHtml, flyTo, titleCase } from './util.js';
import { STANCE_NAME, OWNER_NAME } from './text.js';

const OWNER_ORDER = { god: 0, titan: 1, rival: 2, wild: 3 };
const MAX_ROWS = 24;

/** Group living creatures by master and kind. Pure: used by the widget and by the unit tests. */
export function creatureGroups(creatures) {
  const map = new Map();
  for (const c of creatures || []) {
    if (!c || c.alive === false) continue;
    const key = (c.owner || 'wild') + '|' + c.type;
    let g = map.get(key);
    if (!g) { g = { key, owner: c.owner || 'wild', type: c.type, members: [], hp: 0, maxHp: 0, stances: {}, possessed: false, fighting: 0 }; map.set(key, g); }
    g.members.push(c);
    g.hp += Math.max(0, num(c.hp)); g.maxHp += Math.max(1, num(c.maxHp, 1));
    g.stances[c.stance] = (g.stances[c.stance] || 0) + 1;
    if (c.possessed) g.possessed = true;
    if (c.anim === 'attack' || c.anim === 'roar') g.fighting++;
  }
  const out = [...map.values()];
  for (const g of out) {
    const keys = Object.keys(g.stances);
    g.stance = keys.length === 1 ? keys[0] : 'mixed';
    g.members.sort((a, b) => a.id - b.id);
  }
  out.sort((a, b) => (num(OWNER_ORDER[a.owner], 9) - num(OWNER_ORDER[b.owner], 9)) || a.type.localeCompare(b.type));
  return out;
}

export function createCreatureList(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  let collapsed = true;
  const count = el('span.eoh-count', '0');
  const list = el('div.eoh-prayer-list.eoh-creature-list', { role: 'list', hidden: true });
  const empty = el('div.eoh-side-empty', { hidden: true }, 'No creature of myth walks this world. Summon one from the codex.');
  const chev = el('span.eoh-ico', { html: icon('ui:chevron-down', 14), 'aria-hidden': 'true' });
  const head = el('button.eoh-side-head', { type: 'button', 'aria-expanded': 'false', onclick: () => toggle() }, ico('creature:gryphon', 16), el('span.eoh-side-title', 'Creatures'), count, chev);
  const node = el('section.eoh-side.eoh-prayers.eoh-creatures.collapsed', { 'aria-label': 'Creatures' }, head, list, empty);
  ctx.tip(head, () => tipHtml('Creatures', '', 'The creatures of myth abroad in the world: yours first, then the wild and the hostile. Click one to select it and look there; its orders appear in the selection panel.'));

  /** key → row */
  const rows = new Map();

  function makeRow(g) {
    const def = CREATURE_BY_ID[g.type] || { name: titleCase(g.type) };
    const fill = el('span.eoh-bar-fill');
    const name = el('span.eoh-prayer-kind');
    const note = el('span.eoh-prayer-text.eoh-creature-note');
    const btn = el('button.eoh-prayer.eoh-creature', { type: 'button', role: 'listitem', dataset: { owner: g.owner, type: g.type } },
      el('span.eoh-prayer-ico', { html: icon('creature:' + g.type, 22), 'aria-hidden': 'true' }),
      el('span.eoh-prayer-main', name, note, el('span.eoh-bar.eoh-prayer-bar', fill)));
    const row = { key: g.key, btn, fill, name, note, def, group: g, gen: 0 };
    btn.addEventListener('click', () => {
      const m = row.group.members;
      if (!m.length) return;
      // repeated clicks walk through a pack, starting from whichever of them is already selected
      const sel = game.controller && game.controller.selection;
      const at = sel && sel.kind === 'creature' ? m.findIndex((c) => c.id === sel.id) : -1;
      const i = at >= 0 ? (at + 1) % m.length : 0;
      const c = m[i];
      if (ctx.select) ctx.select({ kind: 'creature', id: c.id });
      flyTo(game, c.x, c.z, clamp(60 + num(row.def.height, 3) * 8, 70, 260));
    });
    ctx.tip(btn, () => {
      const gg = row.group, n = gg.members.length;
      const stances = Object.keys(gg.stances).map((k) => `${gg.stances[k]} ${(STANCE_NAME[k] || titleCase(k)).toLowerCase()}`).join(', ');
      return tipHtml(esc(row.def.name) + (n > 1 ? ` ×${n}` : ''), esc(OWNER_NAME[gg.owner] || titleCase(gg.owner)),
        `${esc(row.def.desc || '')}<div class="eoh-tt-row"><span>Stance</span><b>${esc(n > 1 ? stances : STANCE_NAME[gg.stance] || titleCase(gg.stance))}</b></div><div class="eoh-tt-row"><span>Vigour</span><b>${Math.round((gg.hp / Math.max(1, gg.maxHp)) * 100)}%</b></div><div class="eoh-tt-hint">${n > 1 ? 'Click to step through them' : 'Click to select and look there'}</div>`);
    });
    return row;
  }

  let gen = 0;
  function tick() {
    const st = S();
    if (!st) return;
    const groups = creatureGroups(st.creatures);
    let total = 0, mine = 0;
    for (const g of groups) { total += g.members.length; if (g.owner === 'god') mine += g.members.length; }
    setText(count, mine === total ? total : `${mine} / ${total}`);
    setClass(count, 'some', mine > 0);
    setAttr(head, 'aria-label', `Creatures: ${mine} yours, ${total - mine} others. ${collapsed ? 'Expand' : 'Collapse'}`);
    show(list, !collapsed && groups.length > 0);
    show(empty, !collapsed && groups.length === 0);
    if (collapsed) return;
    gen++;
    let prev = null, shown = 0;
    for (const g of groups) {
      if (shown >= MAX_ROWS) break;
      shown++;
      let row = rows.get(g.key);
      if (!row) { row = makeRow(g); rows.set(g.key, row); }
      row.group = g; row.gen = gen;
      // keep the DOM order equal to the sorted order without touching rows that are already in place
      const want = prev ? prev.btn.nextSibling : list.firstChild;
      if (row.btn !== want) list.insertBefore(row.btn, want);
      prev = row;
      const n = g.members.length;
      setText(row.name, row.def.name + (n > 1 ? ` ×${n}` : ''));
      const who = g.owner === 'god' ? '' : (OWNER_NAME[g.owner] || titleCase(g.owner)) + ' · ';
      const doing = g.possessed ? 'You are within it' : g.fighting ? 'Fighting' : g.stance === 'mixed' ? 'Mixed stances' : STANCE_NAME[g.stance] || titleCase(g.stance);
      setText(row.note, who + doing);
      setFill(row.fill, g.hp / Math.max(1, g.maxHp));
      setClass(row.btn, 'urgent', g.owner !== 'god' && (g.stance === 'ravage' || g.owner === 'titan'));
      setClass(row.btn, 'mine', g.owner === 'god');
      setAttr(row.btn, 'aria-label', `${row.def.name}${n > 1 ? ', ' + n + ' of them' : ''}: ${who}${doing}`);
    }
    for (const row of rows.values()) if (row.gen !== gen) { row.btn.remove(); rows.delete(row.key); }
  }

  function toggle(force) {
    collapsed = force === undefined ? !collapsed : !force;
    node.classList.toggle('collapsed', collapsed);
    head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    setHTML(chev, icon(collapsed ? 'ui:chevron-down' : 'ui:chevron-up', 14));
    tick();
  }

  ctx.on('creature:spawned', () => tick());
  ctx.on('creature:died', () => tick());

  return {
    el: node, tick, toggle, isOpen: () => !collapsed,
    reset() { for (const r of rows.values()) r.btn.remove(); rows.clear(); tick(); },
  };
}
