// Form controls for the settings views: slider, switch, segmented choice. All keyboard-operable and labelled. Owner: ui-core.
import { h } from '../services/dom.js';

let uid = 0;
const nextId = (p) => `eoo-${p}-${++uid}`;

/** A labelled row: label + description on the left, the control on the right. */
export function field(label, desc, control, id) {
  return h('div.eoo-field',
    h('div.eoo-field-text', h('label.eoo-field-label', { for: id || null, id: id ? id + '-label' : null }, label), desc ? h('div.eoo-field-desc', { id: id ? id + '-desc' : null }, desc) : null),
    h('div.eoo-field-control', control));
}

/** Range slider. opts: {min, max, step, value, format(v) → text, onInput(v)} */
export function slider(label, desc, opts) {
  const id = nextId('slider');
  const out = h('output.eoo-slider-value', { for: id }, opts.format(opts.value));
  const input = h('input.eoo-slider', { id, type: 'range', min: opts.min, max: opts.max, step: opts.step, value: opts.value, 'aria-describedby': desc ? id + '-desc' : null });
  const paint = () => {
    const v = Number(input.value);
    out.textContent = opts.format(v);
    input.setAttribute('aria-valuetext', opts.format(v));
    input.style.setProperty('--fill', ((v - opts.min) / (opts.max - opts.min)) * 100 + '%');
  };
  input.addEventListener('input', () => { paint(); opts.onInput(Number(input.value)); });
  paint();
  const row = field(label, desc, [input, out], id);
  row.setValue = (v) => { input.value = v; paint(); };
  return row;
}

/** On/off switch (a real checkbox underneath). opts: {value, onChange(bool)} */
export function toggle(label, desc, opts) {
  const id = nextId('switch');
  const state = h('span.eoo-switch-state', { 'aria-hidden': 'true' }, opts.value ? 'On' : 'Off');
  const input = h('input.eoo-switch-input', { id, type: 'checkbox', role: 'switch', 'aria-describedby': desc ? id + '-desc' : null });
  input.checked = !!opts.value;
  input.addEventListener('change', () => { state.textContent = input.checked ? 'On' : 'Off'; opts.onChange(input.checked); });
  const row = field(label, desc, h('span.eoo-switch', input, h('span.eoo-switch-track', { 'aria-hidden': 'true' }, h('span.eoo-switch-knob')), state), id);
  row.setValue = (v) => { input.checked = !!v; state.textContent = v ? 'On' : 'Off'; };
  return row;
}

/** One-of-several choice shown as a row of buttons. opts: {value, options: [{value, label}], onChange(value)} */
export function segmented(label, desc, opts) {
  const id = nextId('seg');
  const group = h('div.eoo-segmented', { role: 'radiogroup', 'aria-labelledby': id + '-label', 'aria-describedby': desc ? id + '-desc' : null });
  let value = opts.value;
  const buttons = opts.options.map((o) => {
    const b = h('button.eoo-seg', { type: 'button', role: 'radio', onclick: () => { if (value !== o.value) { value = o.value; paint(); opts.onChange(o.value); } } }, o.label);
    group.appendChild(b);
    return { o, b };
  });
  function paint() { for (const { o, b } of buttons) { const on = o.value === value; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.classList.toggle('eoo-selected', on); } }
  paint();
  const row = field(label, desc, group, id);
  row.setValue = (v) => { value = v; paint(); };
  return row;
}

/** Tabs. tabs: [{id, label, render(panelEl)}]. Returns {el, select(id)}; a tab's content is built when first shown. */
export function tabs(list, initial, ariaLabel) {
  const base = nextId('tabs');
  const bar = h('div.eoo-tabs', { role: 'tablist', 'aria-label': ariaLabel || 'Sections' });
  const panels = h('div.eoo-tabpanels');
  const built = new Set();
  let current = null;
  const entries = list.map((t) => {
    const tab = h('button.eoo-tab', { type: 'button', role: 'tab', id: `${base}-tab-${t.id}`, 'aria-controls': `${base}-panel-${t.id}`, onclick: () => select(t.id) }, t.label);
    const panel = h('div.eoo-tabpanel', { role: 'tabpanel', id: `${base}-panel-${t.id}`, 'aria-labelledby': `${base}-tab-${t.id}`, hidden: true });
    bar.appendChild(tab); panels.appendChild(panel);
    return { t, tab, panel };
  });
  function select(id) {
    const e = entries.find((x) => x.t.id === id) || entries[0];
    if (!e) return;
    current = e.t.id;
    for (const x of entries) {
      const on = x === e;
      x.tab.setAttribute('aria-selected', on ? 'true' : 'false');
      x.tab.classList.toggle('eoo-selected', on);
      x.panel.hidden = !on;
    }
    if (!built.has(e.t.id)) { built.add(e.t.id); e.t.render(e.panel); }
  }
  select(initial || (list[0] && list[0].id));
  return { el: h('div.eoo-tabbed', bar, panels), select, current: () => current, rebuild(id) { const e = entries.find((x) => x.t.id === id); if (e) { e.panel.textContent = ''; built.delete(id); if (current === id) select(id); } } };
}
