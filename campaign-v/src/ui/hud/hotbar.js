// HOTBAR (bottom-centre): ten power slots, the DESCEND button with its form picker, the CODEX button, and the
// CONTEXT STRIP that appears above the bar for whichever power is armed. There are no cooldown clocks: a god
// acts whenever they wish. Owner: hud.
//
// A power with nothing to aim (target 'none') is cast by the controller the moment it is selected. Where such a
// power also has modes (Turn of the Seasons), clicking it opens the strip first and the chosen mode casts it.
//
// Events emitted: 'ui:hotbarChanged' {hotbar}   (the HUD edits state.god.hotbar directly: it is a UI preference
// carried in the god profile; there is no sim verb for it)
import { POWER_BY_ID } from '../../sim/data/powers.js';
import { GOD_BY_ID } from '../../sim/data/gods.js';
import { FORMS } from '../../sim/data/forms.js';
import { CREATURE_BY_ID } from '../../sim/data/creatures.js';
import { icon } from '../icons.js';
import { el, ico, esc, num, clamp, setText, setClass, setAttr, show, tipHtml, keyOf, toast } from './util.js';
import { AGES } from '../../sim/data/ages.js';
import { DOMAIN_BY_ID, STANCES, SHAPES, VARIANTS, takesStance, variantChoices, seasonChoice, powerStatus, powerTooltip, usageHint } from './text.js';

const SLOT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const BRUSH_MIN = 0.4, BRUSH_MAX = 3;

export function createHotbar(ctx) {
  const { game } = ctx;
  const S = () => game.state;
  const C = () => game.controller || null;
  let localSel = null; // armed power when no controller exists yet
  let pending = null;  // an aimless power with modes, waiting in the strip for its mode to be chosen
  const needsChoice = (id) => { const p = POWER_BY_ID[id]; return !!(p && p.target === 'none' && VARIANTS[id]); };

  // ── arming ────────────────────────────────────────────────────────────────────────────────────
  function selected() { const c = C(); return c && c.selectedPower !== undefined ? c.selectedPower || null : localSel; }
  function arm(id, toggle = true) {
    const next = toggle && selected() === id ? null : id;
    if (next) {
      const s = powerStatus(game, next);
      if (!s.known) { toast(game, s.reason || 'You do not know this power yet.', 'warn'); return false; }
    }
    if (id && needsChoice(id)) {
      const open = toggle && pending === id ? null : id;
      if (open && selected()) select(null);
      setPending(open);
      return true;
    }
    setPending(null);
    select(next);
    return true;
  }
  function select(next) {
    const c = C();
    if (c && typeof c.selectPower === 'function') { try { c.selectPower(next); } catch (e) { console.error('[hud] selectPower threw', e); } }
    else { if (c) c.selectedPower = next; localSel = next; game.events.emit('ui:powerSelected', { powerId: next }); }
  }
  function setPending(id) {
    if (pending === id) return;
    pending = id;
    if (id) { document.addEventListener('pointerdown', onPendingOutside, true); document.addEventListener('keydown', onPendingKey, true); }
    else { document.removeEventListener('pointerdown', onPendingOutside, true); document.removeEventListener('keydown', onPendingKey, true); }
    tick();
  }
  function onPendingOutside(e) { if (!node.contains(e.target) && !(e.target.closest && e.target.closest('.eoh-pcard'))) setPending(null); }
  function onPendingKey(e) { if (e.key === 'Escape') { e.stopPropagation(); setPending(null); } }
  /** The mode has been chosen: hand the power to the controller, which casts it at once. */
  function castPending() {
    const id = pending;
    if (!id) return;
    setPending(null);
    select(id);
  }
  ctx.armPower = arm;
  ctx.selectedPower = () => selected() || pending;

  // ── hotbar data ───────────────────────────────────────────────────────────────────────────────
  function hotbar() {
    const g = S().god;
    if (!Array.isArray(g.hotbar)) g.hotbar = [];
    while (g.hotbar.length < 10) g.hotbar.push('');
    return g.hotbar;
  }
  function changed() { game.events.emit('ui:hotbarChanged', { hotbar: hotbar().slice() }); tick(); }
  /** Put a power in a slot. If it already sits in another slot the two swap, so a power is never on the bar twice. */
  function assign(slot, id) {
    const hb = hotbar();
    if (slot < 0 || slot > 9 || !POWER_BY_ID[id]) return;
    const prev = hb.indexOf(id);
    if (prev === slot) return;
    if (prev >= 0) hb[prev] = hb[slot] || '';
    hb[slot] = id;
    changed();
  }
  function swap(a, b) { const hb = hotbar(); if (a === b) return; const t = hb[a]; hb[a] = hb[b] || ''; hb[b] = t || ''; changed(); }
  function clearSlot(i) { const hb = hotbar(); if (!hb[i]) return; if (selected() === hb[i]) arm(null, false); if (pending === hb[i]) setPending(null); hb[i] = ''; changed(); }
  ctx.assignSlot = assign;
  ctx.firstFreeSlot = () => hotbar().findIndex((x) => !x);

  // ── slots ─────────────────────────────────────────────────────────────────────────────────────
  const slots = [];
  const bar = el('div.eoh-hotbar', { role: 'toolbar', 'aria-label': 'Powers' });
  for (let i = 0; i < 10; i++) {
    const icoEl = el('span.eoh-slot-ico', { 'aria-hidden': 'true' });
    const pips = el('span.eoh-slot-pips', { 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i'), el('i'));
    const lock = el('span.eoh-slot-lock', { hidden: true, html: icon('ui:lock', 14), 'aria-hidden': 'true' });
    const btn = el('button.eoh-slot', { type: 'button', dataset: { slot: String(i) } },
      el('span.eoh-slot-key', { 'aria-hidden': 'true' }, SLOT_KEYS[i]), icoEl, pips, lock, el('span.eoh-slot-armed', { 'aria-hidden': 'true' }));
    const slot = { i, btn, icoEl, pips, lock, id: null };
    btn.addEventListener('click', () => { if (drag.suppressClick) return; const id = hotbar()[i]; if (id) arm(id); else ctx.hud.open('codex'); });
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); clearSlot(i); });
    btn.addEventListener('pointerdown', (e) => { if (e.button === 0 && hotbar()[i]) beginDrag(e, hotbar()[i], i); });
    ctx.tip(btn, () => {
      const id = hotbar()[i];
      if (!id || !POWER_BY_ID[id]) return tipHtml(`Slot ${SLOT_KEYS[i]}: empty`, '', 'Open the codex and drag a power here.');
      return powerTooltip(game, id, { hint: `Key ${esc(keyOf(game, 'slot' + (i + 1), SLOT_KEYS[i]))} or click to arm · right-click clears · drag to move` });
    });
    slots.push(slot);
    bar.appendChild(btn);
  }

  // ── dragging powers (between slots, and from the codex onto the bar) ──────────────────────────
  const drag = { active: false, moved: false, id: null, from: -1, x0: 0, y0: 0, ghost: null, suppressClick: false };
  function beginDrag(e, id, from) {
    drag.active = true; drag.moved = false; drag.id = id; drag.from = from; drag.x0 = e.clientX; drag.y0 = e.clientY;
    window.addEventListener('pointermove', onDragMove, true);
    window.addEventListener('pointerup', onDragEnd, true);
    window.addEventListener('pointercancel', onDragCancel, true);
  }
  function slotAt(x, y) {
    const t = document.elementFromPoint(x, y);
    const b = t && t.closest ? t.closest('.eoh-slot') : null;
    return b ? Number(b.dataset.slot) : -1;
  }
  function onDragMove(e) {
    if (!drag.active) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 7) return;
      drag.moved = true;
      const p = POWER_BY_ID[drag.id], d = p && DOMAIN_BY_ID[p.domain];
      drag.ghost = el('div.eoh-drag-ghost', { html: icon('power:' + drag.id, 30), style: { '--dc': d ? d.color : '#d8b45a' } });
      ctx.root.appendChild(drag.ghost);
      bar.classList.add('eoh-dropping');
    }
    drag.ghost.style.transform = `translate(${Math.round(e.clientX - 22)}px, ${Math.round(e.clientY - 22)}px)`;
    const over = slotAt(e.clientX, e.clientY);
    for (const s of slots) setClass(s.btn, 'drop', s.i === over);
  }
  function endDrag() {
    window.removeEventListener('pointermove', onDragMove, true);
    window.removeEventListener('pointerup', onDragEnd, true);
    window.removeEventListener('pointercancel', onDragCancel, true);
    if (drag.ghost) { drag.ghost.remove(); drag.ghost = null; }
    bar.classList.remove('eoh-dropping');
    for (const s of slots) setClass(s.btn, 'drop', false);
    drag.active = false;
  }
  function onDragEnd(e) {
    if (!drag.active) return;
    const moved = drag.moved, id = drag.id, from = drag.from;
    endDrag();
    if (!moved) return;
    // the click that follows this pointer-up must not arm the power or reopen anything
    drag.suppressClick = true;
    setTimeout(() => { drag.suppressClick = false; }, 0);
    const to = slotAt(e.clientX, e.clientY);
    if (to < 0) return;
    if (from >= 0) swap(from, to); else assign(to, id);
  }
  function onDragCancel() { endDrag(); }
  ctx.beginPowerDrag = (e, id) => beginDrag(e, id, -1);
  ctx.isDraggingPower = () => drag.suppressClick;

  // ── descend / ascend and the form picker ──────────────────────────────────────────────────────
  const descendBtn = el('button.eoh-slot.eoh-side-btn.eoh-descend', { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false' },
    el('span.eoh-slot-key', { 'aria-hidden': 'true' }), el('span.eoh-slot-ico', { 'aria-hidden': 'true' }), el('span.eoh-side-label'));
  const codexBtn = el('button.eoh-slot.eoh-side-btn.eoh-codex-btn', { type: 'button', 'aria-label': 'Codex of powers', onclick: () => ctx.hud.toggle('codex') },
    el('span.eoh-slot-key', { 'aria-hidden': 'true' }), el('span.eoh-slot-ico', { 'aria-hidden': 'true', html: icon('ui:codex', 28) }), el('span.eoh-side-label', 'Codex'));
  ctx.tip(codexBtn, () => tipHtml('Codex of powers', `Key: ${esc(keyOf(game, 'codex', 'Tab'))}`, 'Every power you know and every one still to come. Drag powers from it onto the bar.'));
  ctx.tip(descendBtn, () => (S().god.form
    ? tipHtml('Ascend', `Key: ${esc(keyOf(game, 'descend', 'F'))}`, 'Leave this body and return to the heavens.')
    : tipHtml('Descend', `Key: ${esc(keyOf(game, 'descend', 'F'))}`, 'Walk, fly or swim the mortal world in the shape of an animal.')));
  const picker = el('div.eoh-formpicker', { hidden: true, role: 'menu', 'aria-label': 'Choose a form' });
  let pickerOpen = false, pickerSig = '';
  const formSig = (g) => g.id + '|' + Object.keys(g.forms || {}).filter((k) => g.forms[k]).join(',');

  function ascend() {
    const c = C();
    try { if (c && typeof c.ascend === 'function') c.ascend(); else game.sim.ascend(); } catch (e) { console.error('[hud] ascend threw', e); }
  }
  function descend(formId) {
    closePicker();
    const c = C();
    try {
      if (c && typeof c.descend === 'function') { c.descend(formId); return; }
      const rig = game.engine && game.engine.cameraRig;
      const f = (rig && rig.focus) || S().civ.center || { x: 0, z: 0 };
      const r = game.sim.descend(formId, num(f.x), num(f.z));
      if (r && r.ok === false) toast(game, r.reason || 'You cannot descend here.', 'warn');
    } catch (e) { console.error('[hud] descend threw', e); }
  }
  function renderPicker() {
    const g = S().god, def = GOD_BY_ID[g.id] || {};
    const list = FORMS.slice().sort((a, b) => {
      const ka = g.forms && g.forms[a.id] ? 0 : 1, kb = g.forms && g.forms[b.id] ? 0 : 1;
      return (a.id === def.sacredForm ? -1 : 0) - (b.id === def.sacredForm ? -1 : 0) || ka - kb || a.level - b.level;
    });
    pickerSig = formSig(g);
    picker.textContent = '';
    picker.appendChild(el('div.eoh-formpicker-title', 'Descend as…'));
    const grid = el('div.eoh-formpicker-grid');
    for (const f of list) {
      const known = !!(g.forms && g.forms[f.id]);
      const b = el('button.eoh-formopt' + (known ? '' : '.locked') + (f.id === def.sacredForm ? '.sacred' : ''), { type: 'button', role: 'menuitem', 'aria-disabled': known ? null : 'true', 'aria-label': known ? `Descend as ${f.name}` : `${f.name}: unlocks at level ${f.level}`,
        onclick: () => { if (known) descend(f.id); else toast(game, `The ${f.name.toLowerCase()} form unlocks at level ${f.level}.`, 'info'); } },
      el('span.eoh-formopt-ico', { html: icon('form:' + f.id, 30) + (known ? '' : `<span class="eoh-lock">${icon('ui:lock', 12)}</span>`) }),
      el('span.eoh-formopt-name', f.name),
      el('span.eoh-formopt-note', f.id === def.sacredForm ? 'Sacred' : known ? f.action.name : `Level ${f.level}`));
      ctx.tip(b, () => tipHtml(esc(f.name), f.id === def.sacredForm ? 'Your sacred form' : known ? 'Known form' : `Unlocks at level ${f.level}`,
        `<b>${esc(f.action.name)}</b>: ${esc(f.action.desc)}<div class="eoh-tt-row"><span>Moves by</span><b>${f.loco === 'fly' ? 'flight' : f.loco === 'swim' ? 'swimming' : f.loco === 'slither' ? 'slithering' : 'foot'}</b></div><div class="eoh-tt-row"><span>Mortals feel</span><b>${f.reaction === 'awe' ? 'awe' : f.reaction === 'fear' ? 'fear' : 'unease or wonder'}</b></div>`));
      grid.appendChild(b);
    }
    picker.appendChild(grid);
  }
  function openPicker() {
    if (S().god.form) { ascend(); return; }
    pickerOpen = true; renderPicker(); picker.hidden = false;
    descendBtn.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onPickerKey, true);
  }
  function closePicker() {
    if (!pickerOpen) return;
    pickerOpen = false; picker.hidden = true;
    descendBtn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onPickerKey, true);
  }
  function onOutside(e) { if (!picker.contains(e.target) && !descendBtn.contains(e.target)) closePicker(); }
  function onPickerKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closePicker(); } }
  descendBtn.addEventListener('click', () => { if (pickerOpen) closePicker(); else openPicker(); });

  // ── context strip ─────────────────────────────────────────────────────────────────────────────
  const stripIcon = el('span.eoh-strip-ico', { 'aria-hidden': 'true' });
  const stripName = el('span.eoh-strip-name');
  const stripHint = el('span.eoh-strip-hint');
  const brushVal = el('span.eoh-brush-val');
  const brushInput = el('input.eoh-range', { type: 'range', min: String(BRUSH_MIN), max: String(BRUSH_MAX), step: '0.05', value: '1', 'aria-label': 'Brush size' });
  const brushKeys = el('span.eoh-keyhint');
  const brush = el('label.eoh-strip-group.eoh-brush', { hidden: true }, ico('ui:brush', 15), el('span.eoh-strip-label', 'Brush'), brushInput, brushVal, brushKeys);
  let brushTouched = 0;
  brushInput.addEventListener('input', () => {
    const c = C(), v = clamp(Number(brushInput.value) || 1, BRUSH_MIN, BRUSH_MAX);
    brushTouched = performance.now();
    if (c) { if (typeof c.setBrushScale === 'function') c.setBrushScale(v); else c.brushScale = v; }
    setText(brushVal, Math.round(v * 100) + '%');
  });
  // a focused slider would keep the game's keys to itself: hand them back once the drag is over
  brushInput.addEventListener('change', () => brushInput.blur());

  /**
   * A radio group bound to a controller property. Options: {id, ids? (other spellings of the same choice), icon?,
   * name, tip, early? (a caution shown with the tip)}. `current`, when given, reads what is in force from the
   * world itself instead of from the controller.
   */
  function choice(label, prop, setter, iconPrefix, after, current) {
    const group = el('div.eoh-strip-group.eoh-choice', { hidden: true, role: 'radiogroup', 'aria-label': label }, el('span.eoh-strip-label', label));
    const state = { group, opts: [], sig: '', prop, current: current || null };
    state.set = (options) => {
      const sig = options.map((o) => o.id + (o.early ? '~' : '')).join(',');
      if (sig === state.sig) return;
      state.sig = sig;
      for (const o of state.opts) o.btn.remove();
      state.opts = options.map((o) => {
        const btn = el('button.eoh-btn.eoh-choice-btn' + (o.early ? '.early' : ''), { type: 'button', role: 'radio', 'aria-checked': 'false', onclick: () => {
          const c = C();
          if (c) { if (typeof c[setter] === 'function') c[setter](o.id); else c[prop] = o.id; }
          state.local = o.id; syncChoice(state);
          if (after) after();
        } }, ico(iconPrefix + ':' + (o.icon || o.id), 16), el('span', o.name));
        ctx.tip(btn, () => tipHtml(esc(o.name), '', esc(o.tip) + (o.early ? `<div class="eoh-tt-note">${esc(o.early)}</div>` : '')));
        group.appendChild(btn);
        return { id: o.id, ids: o.ids || [o.id], btn };
      });
    };
    return state;
  }
  function syncChoice(st) {
    const c = C();
    let cur = st.current ? st.current() : undefined;
    if (cur === undefined) cur = c && c[st.prop] !== undefined && c[st.prop] !== null ? c[st.prop] : st.local;
    let on = st.opts.find((o) => o.ids.includes(cur)) || null;
    if (!on && cur === undefined) on = st.opts[0] || null;
    if (!on && !st.current) on = st.opts[0] || null;
    for (const o of st.opts) { const is = o === on; setClass(o.btn, 'on', is); setAttr(o.btn, 'aria-checked', is ? 'true' : 'false'); }
  }
  const stance = choice('Stance', 'summonStance', 'setSummonStance', 'stance');
  const shape = choice('Shape', 'powerShape', 'setPowerShape', 'shape');
  // Turn of the Seasons shows the season the world is actually held in; the others show the player's last choice
  const variant = choice('Mode', 'powerVariant', 'setPowerVariant', 'variant', castPending, () => (stripFor === 'sig_demeter' ? seasonChoice(S().time.seasonLock) : undefined));
  const cancelBtn = el('button.eoh-btn.eoh-strip-cancel', { type: 'button', 'aria-label': 'Put the power away', onclick: () => { if (pending) setPending(null); else arm(null, false); } }, ico('ui:close', 14));
  ctx.tip(cancelBtn, () => tipHtml('Put the power away', `Key: ${esc(keyOf(game, 'cancel', 'Esc'))} or right-click the world`, ''));
  const strip = el('div.eoh-strip', { hidden: true, role: 'status' },
    stripIcon, el('div.eoh-strip-text', stripName, stripHint), brush, stance.group, shape.group, variant.group, cancelBtn);
  // the wrap keeps a long strip from widening the whole bottom block: it may only slightly outgrow the bar
  const stripWrap = el('div.eoh-strip-wrap', { hidden: true }, strip);

  let stripFor = null;
  const ageName = (i) => (AGES[clamp(i | 0, 0, AGES.length - 1)] || AGES[0]).name;
  function optionsFor(id) {
    const c = C();
    let allowed = null;
    try { allowed = c && typeof c.variantChoices === 'function' ? c.variantChoices(id) : null; } catch { allowed = null; }
    return variantChoices(id, allowed, num(S().civ.age), ageName) || [];
  }
  function tickStrip(armed) {
    const sel = armed || pending;
    const p = sel ? POWER_BY_ID[sel] : null;
    show(strip, !!p);
    show(stripWrap, !!p);
    setClass(strip, 'choose', !!p && !armed);
    if (!p) { stripFor = null; return; }
    if (stripFor !== sel) {
      stripFor = sel;
      const d = DOMAIN_BY_ID[p.domain];
      strip.style.setProperty('--dc', d ? d.color : '#d8b45a');
      stripIcon.innerHTML = icon('power:' + sel, 26);
      setText(stripName, p.name);
      const creature = p.creature && CREATURE_BY_ID[p.creature];
      setText(stripHint, needsChoice(sel) ? 'Choose, and it is done at once.'
        : sel.startsWith('summon_') && creature ? `Click where the ${creature.name.toLowerCase()} should appear.` : usageHint(p));
      setText(brushKeys, `${keyOf(game, 'brushSmaller', '[')} ${keyOf(game, 'brushLarger', ']')}`);
      const summons = takesStance(sel);
      show(brush, p.mode === 'channel');
      show(stance.group, summons);
      if (summons) stance.set(STANCES);
      show(shape.group, !!SHAPES[sel]);
      if (SHAPES[sel]) { shape.sig = ''; shape.set(SHAPES[sel]); }
      show(variant.group, !!VARIANTS[sel]);
      variant.sig = '';
    }
    // the choices follow the world (a later age can work what an earlier one cannot), so they are re-read while the strip is up
    if (VARIANTS[sel]) variant.set(optionsFor(sel));
    const c = C();
    if (p.mode === 'channel' && performance.now() - brushTouched > 400) {
      const v = clamp(num(c && c.brushScale, 1), BRUSH_MIN, BRUSH_MAX);
      const s = v.toFixed(2);
      if (brushInput.value !== s) brushInput.value = s;
      setText(brushVal, Math.round(v * 100) + '%');
    }
    if (!stance.group.hidden) syncChoice(stance);
    if (!shape.group.hidden) syncChoice(shape);
    if (!variant.group.hidden) syncChoice(variant);
  }

  // ── assembling ────────────────────────────────────────────────────────────────────────────────
  const node = el('div.eoh-bottom', stripWrap, el('div.eoh-hotbar-row', el('div.eoh-descend-wrap', picker, descendBtn), bar, codexBtn));

  function tick() {
    const st = S();
    if (!st) return;
    const hb = hotbar(), sel = selected();
    for (const s of slots) {
      const id = hb[s.i] && POWER_BY_ID[hb[s.i]] ? hb[s.i] : '';
      const p = id ? POWER_BY_ID[id] : null;
      if (s.id !== id) {
        s.id = id;
        s.icoEl.innerHTML = p ? icon('power:' + id, 30) : icon('ui:plus', 16);
        setClass(s.btn, 'empty', !p);
        const d = p && DOMAIN_BY_ID[p.domain];
        s.btn.style.setProperty('--dc', d ? d.color : 'rgba(214,180,106,.4)');
      }
      const status = p ? powerStatus(game, id) : null;
      const locked = !!p && !status.known;
      setClass(s.btn, 'locked', locked);
      show(s.lock, locked);
      const armed = !!p && (sel === id || pending === id);
      setClass(s.btn, 'armed', armed);
      setAttr(s.btn, 'aria-pressed', p ? (armed ? 'true' : 'false') : null);
      const rank = status ? clamp(status.rank | 0, 1, 5) : 0;
      if (s.rank !== rank) { s.rank = rank; const kids = s.pips.children; for (let k = 0; k < kids.length; k++) kids[k].className = k < rank ? 'on' : ''; }
      show(s.pips, !!p && !locked);
      setAttr(s.btn, 'aria-label', p ? `${p.name}, slot ${SLOT_KEYS[s.i]}${locked ? ', locked' : ''}${armed ? ', armed' : ''}, mastery rank ${rank}` : `Empty slot ${SLOT_KEYS[s.i]}`);
    }
    // descend / ascend
    const form = st.god.form;
    const mode = form ? 'ascend' : 'descend';
    if (descendBtn.__mode !== mode) {
      descendBtn.__mode = mode;
      descendBtn.children[1].innerHTML = icon('ui:' + mode, 28);
      setText(descendBtn.children[2], form ? 'Ascend' : 'Descend');
      setAttr(descendBtn, 'aria-label', form ? 'Ascend to the heavens' : 'Descend as an animal');
      setClass(descendBtn, 'armed', !!form);
      if (form) closePicker();
    }
    setText(descendBtn.children[0], keyOf(game, 'descend', 'F'));
    setText(codexBtn.children[0], keyOf(game, 'codex', 'Tab'));
    if (pickerOpen && formSig(st.god) !== pickerSig) renderPicker();
    tickStrip(sel);
  }

  ctx.on('ui:powerSelected', (p) => {
    if (!C() || C().selectedPower === undefined) localSel = (p && p.powerId) || null;
    if (p && p.powerId && pending) setPending(null); else tick();
  });
  ctx.on('form:changed', tick);
  ctx.on('god:unlock', tick);

  // A number key on a power that needs its mode chosen opens the chooser instead of letting the controller cast
  // it with whatever mode was used last. (Capture phase: this runs before the game's own key handling.)
  function onSlotKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !S() || game.mode !== 'play' || !ctx.visible()) return;
    const input = game.input;
    if (!input || !input.bindings || (typeof input.isBlocked === 'function' && input.isBlocked(e.target))) return;
    for (let i = 0; i < 10; i++) {
      const codes = input.bindings['slot' + (i + 1)];
      if (!Array.isArray(codes) || !codes.includes(e.code)) continue;
      const id = hotbar()[i];
      if (id && needsChoice(id) && powerStatus(game, id).known) { e.stopImmediatePropagation(); e.preventDefault(); arm(id); }
      return;
    }
  }
  window.addEventListener('keydown', onSlotKey, true);

  return {
    el: node, tick,
    reset() { localSel = null; setPending(null); for (const s of slots) { s.id = null; s.rank = -1; } stripFor = null; closePicker(); tick(); },
    destroy() { endDrag(); closePicker(); setPending(null); window.removeEventListener('keydown', onSlotKey, true); },
  };
}
