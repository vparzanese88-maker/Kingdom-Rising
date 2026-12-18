// The settings view: five tabs of controls bound straight to game.settings. Used full-screen (title / pause menu)
// and inside the docked "settings" panel. Owner: ui-core.
import { h } from '../services/dom.js';
import { slider, toggle, segmented, tabs } from './widgets.js';

const pct = (v) => Math.round(v * 100) + '%';
const mult = (v) => '×' + v.toFixed(2).replace(/0$/, '');

/** Build the settings view. → {el, dispose()} */
export function createSettingsView(game, ui, opts = {}) {
  const S = game.settings;
  const set = (key) => (v) => S.set(key, v);
  const sl = (key, label, desc, format, step) => {
    const sc = S.schema[key];
    return slider(label, desc, { min: sc.min, max: sc.max, step: step || 0.05, value: S.get(key), format, onInput: set(key) });
  };
  const tg = (key, label, desc) => toggle(label, desc, { value: S.get(key), onChange: set(key) });
  const section = (title, ...rows) => h('section.eoo-settings-section', title ? h('h3.eoo-section-title', title) : null, rows);
  let stopCapture = null;

  function graphics(el) {
    const overridden = S.isOverridden && S.isOverridden('quality');
    el.append(
      section('Rendering',
        segmented('Quality', overridden ? 'Set by the page address for this session; choosing here takes over.' : 'Auto measures your machine and settles on the best level that stays smooth.',
          { value: S.get('quality'), options: [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']].map(([value, label]) => ({ value, label })), onChange: set('quality') }),
        tg('tiltShift', 'Miniature focus', 'A soft tilt-shift blur at the edges of the god’s-eye view, as if the world were a model on your table.'),
        tg('lockTimeOfDay', 'Hold the light', 'Freeze the visible time of day where it is now. The calendar and the mortals carry on regardless.'),
        tg('showFps', 'Show frame rate', 'A small frames-per-second counter in the corner.')),
      section('Interface',
        sl('uiScale', 'Interface size', 'Scales every panel, button and label.', pct)));
  }

  function audio(el) {
    el.append(
      section('Volume',
        sl('masterVolume', 'Master volume', null, pct),
        sl('musicVolume', 'Music', 'The orchestral score.', pct),
        sl('sfxVolume', 'Effects', 'Thunder, powers, creatures, the works of mortals.', pct),
        sl('ambienceVolume', 'Ambience', 'Wind, sea, rain, birds and the murmur of the city.', pct),
        tg('mute', 'Mute everything', 'Silence all sound without losing your volume settings.')),
      section('Captions',
        tg('captions', 'Sound captions', 'Describe important sounds in a line of text at the foot of the screen.')));
  }

  function controls(el) {
    const input = game.input;
    const list = h('div.eoo-bindings');
    const status = h('div.eoo-bind-status', { role: 'status', 'aria-live': 'polite' });
    function renderBindings() {
      list.textContent = '';
      if (!input || !input.ACTIONS) { list.append(h('p.eoo-dim', 'Controls are not available yet.')); return; }
      let group = '', table = null;
      for (const a of input.ACTIONS) {
        if (a.group !== group) {
          group = a.group;
          list.append(h('h4.eoo-bind-group', group));
          table = h('div.eoo-bind-table', { role: 'group', 'aria-label': group });
          list.append(table);
        }
        const row = h('div.eoo-bind-row', h('span.eoo-bind-label', a.label));
        for (let i = 0; i < 2; i++) {
          const code = input.bindings[a.id][i];
          row.append(h('button.eoo-keycap', { type: 'button', class: code ? '' : 'eoo-empty', 'aria-label': `${a.label}: ${code ? input.keyLabel(code) : 'not set'}. Press Enter to change.`, dataset: { action: a.id, index: i }, onclick: (e) => capture(a, i, e.currentTarget) }, code ? input.keyLabel(code) : '—'));
        }
        table.append(row);
      }
    }
    function capture(action, index, button) {
      if (stopCapture) stopCapture();
      button.classList.add('eoo-listening');
      button.textContent = 'Press a key…';
      status.textContent = `Press a key for “${action.label}”. Esc cancels, Backspace clears.`;
      const done = (message) => {
        ui.captureKeys(null); stopCapture = null;
        renderBindings();
        status.textContent = message || '';
        const again = list.querySelector(`[data-action="${action.id}"][data-index="${index}"]`);
        if (again) again.focus();
      };
      stopCapture = () => done('');
      ui.captureKeys((e) => {
        if (e.repeat) return;
        if (e.code === 'Escape') return done('Unchanged.');
        if (e.code === 'Backspace' || e.code === 'Delete') { input.rebind(action.id, null, index); return done(`Cleared a key for “${action.label}”.`); }
        if (/^(Meta|OS)/.test(e.code) || !e.code) return; // not bindable
        const lost = input.rebind(action.id, e.code, index);
        const names = lost.map((id) => (input.actionById(id) || {}).label).filter(Boolean);
        done(`“${action.label}” is now ${input.keyLabel(e.code)}.` + (names.length ? ` It was taken from: ${names.join(', ')}.` : ''));
      });
    }
    renderBindings();

    // gamepad buttons: one button per action, chosen by pressing it on the pad
    const padList = h('div.eoo-bindings');
    const padStatus = h('div.eoo-bind-status', { role: 'status', 'aria-live': 'polite' });
    function renderPad() {
      padList.textContent = '';
      if (!input || !input.PAD_ACTIONS || !input.rebindPad) { padList.append(h('p.eoo-dim', 'Gamepad buttons cannot be changed in this browser.')); return; }
      const table = h('div.eoo-bind-table', { role: 'group', 'aria-label': 'Gamepad buttons' });
      for (const a of input.PAD_ACTIONS) {
        const label = input.padLabel(a.id);
        const set = label && label !== '—';
        table.append(h('div.eoo-bind-row.eoo-pad-row', h('span.eoo-bind-label', { title: a.label }, a.label),
          h('button.eoo-keycap', { type: 'button', class: set ? '' : 'eoo-empty', 'aria-label': `${a.label}: ${set ? label : 'no button'}. Press Enter, then a pad button, to change.`, dataset: { padAction: a.id }, onclick: (e) => capturePadButton(a, e.currentTarget) }, set ? label : '—')));
      }
      padList.append(table);
    }
    function capturePadButton(action, button) {
      if (stopCapture) stopCapture();
      button.classList.add('eoo-listening');
      button.textContent = 'Press a button…';
      padStatus.textContent = `Press a gamepad button for “${action.label}”. Esc or a wait of ten seconds cancels.`;
      const timer = setTimeout(() => done('Unchanged.'), 10000);
      const done = (message) => {
        clearTimeout(timer);
        ui.capturePad(null); ui.captureKeys(null); stopCapture = null;
        renderPad();
        padStatus.textContent = message || '';
        const again = padList.querySelector(`[data-pad-action="${action.id}"]`);
        if (again) again.focus();
      };
      stopCapture = () => done('');
      ui.captureKeys((e) => { if (!e.repeat && e.code === 'Escape') done('Unchanged.'); });
      ui.capturePad((i) => {
        if (i === 6 || i === 7) { padStatus.textContent = 'The triggers zoom the view and cannot be rebound. Press another button.'; return; }
        const before = input.padBindings ? input.padBindings[i] : null;
        if (before === action.id) return done(`“${action.label}” stays on ${input.padButtonLabel(i)}.`);
        input.rebindPad(i, action.id);
        const taken = before ? (input.PAD_ACTIONS.find((x) => x.id === before) || {}).label : '';
        done(`“${action.label}” is now ${input.padButtonLabel(i)}.` + (taken ? ` “${taken}” no longer has a button.` : ''));
      });
    }
    renderPad();

    el.append(
      section('Camera',
        sl('cameraSpeed', 'Camera speed', 'How fast the view pans and turns.', mult),
        tg('edgePan', 'Pan at screen edges', 'Move the view when the pointer touches the edge of the window.'),
        tg('invertZoom', 'Invert zoom', 'Reverse the direction of the mouse wheel.')),
      section('Mouse',
        h('dl.eoo-mouse-list',
          h('dt', 'Left click'), h('dd', 'Use the armed power, or select what you click'),
          h('dt', 'Right drag'), h('dd', 'Rotate and tilt the view'),
          h('dt', 'Right click'), h('dd', 'Put the power away; order a selected creature'),
          h('dt', 'Middle drag'), h('dd', 'Slide the view'),
          h('dt', 'Wheel'), h('dd', 'Zoom, from the clouds down to the rooftops'))),
      section('Keys',
        h('p.eoo-field-desc', 'Choose a key, then press its replacement. Each action has room for two keys.'),
        status, list,
        h('div.eoo-settings-actions', h('button.eoo-btn', { type: 'button', onclick: async () => {
          if (await ui.confirm({ title: 'Restore the default keys?', text: 'Every key returns to its original binding.', yes: 'Restore defaults' })) { input.resetBindings(); renderBindings(); status.textContent = 'Default keys restored.'; }
        } }, 'Reset keys to defaults'))),
      section('Gamepad',
        h('p.eoo-field-desc', 'Left stick pans (or moves your animal form); right stick turns and tilts; triggers zoom. A casts the armed power at the centre of the view, B cancels, Y descends or ascends, X is the form action, the bumpers step through the hotbar and Start opens the pause menu.'),
        h('p.eoo-field-desc', 'To change a button, choose an action, then press the pad button it should use. The sticks and triggers keep their roles.'),
        padStatus, padList,
        h('div.eoo-settings-actions', h('button.eoo-btn', { type: 'button', onclick: async () => {
          if (await ui.confirm({ title: 'Restore the default pad buttons?', text: 'Every gamepad button returns to its original action.', yes: 'Restore defaults' })) { if (input && input.resetPadBindings) input.resetPadBindings(); renderPad(); padStatus.textContent = 'Default pad buttons restored.'; }
        } }, 'Reset pad buttons to defaults'))));
  }

  function accessibility(el) {
    el.append(
      section('Reading',
        sl('textSize', 'Text size', 'Enlarge text without enlarging the panels around it.', pct),
        tg('highContrast', 'High contrast', 'Solid panels, brighter rules and stronger text.'),
        tg('dyslexicFont', 'Dyslexia-friendly type', 'A plainer typeface with more generous letter and line spacing.'),
        segmented('Colour vision', 'Adjusts the good / bad / warning colours. Icons and words always accompany colour.',
          { value: S.get('colorblind'), options: [['none', 'Standard'], ['protan', 'Protan'], ['deutan', 'Deutan'], ['tritan', 'Tritan']].map(([value, label]) => ({ value, label })), onChange: set('colorblind') })),
      section('Motion and light',
        tg('reduceFlashing', 'Reduce flashing', 'Soften lightning, impacts and other sudden flashes of light.'),
        tg('reduceMotion', 'Reduce motion', 'Remove interface animation and camera shake.')),
      section('Hands',
        tg('holdToChannel', 'Hold to channel', 'On: hold the button to keep shaping land or sweeping a beam. Off: click once to begin and once more to stop.')));
  }

  function gameplay(el) {
    el.append(
      section('Guidance',
        tg('showTips', 'Offer tips', 'Occasional suggestions. They never take control away from you.'),
        tg('autoPauseOmens', 'Pause for omens', 'Stop time while a story moment or omen is awaiting your decision.'),
        tg('askBeforeRuin', 'Ask before a ruinous strike', 'Once a session, ask before a power that would likely destroy your own people. It never stops you.')),
      section('Saving',
        tg('autosave', 'Autosave', 'Keep a rolling autosave every few minutes and when you leave for the title screen.')),
      section('Start over',
        h('div.eoo-settings-actions', h('button.eoo-btn.danger', { type: 'button', onclick: async () => {
          if (await ui.confirm({ title: 'Reset every setting?', text: 'All options, including your key bindings, return to their defaults. Saved worlds are not touched.', yes: 'Reset settings', danger: true })) {
            S.reset();
            view.rebuildAll();
            ui.toast('Settings restored to their defaults.', 'info');
          }
        } }, 'Reset all settings'))));
  }

  const view = tabs([
    { id: 'graphics', label: 'Graphics', render: graphics },
    { id: 'audio', label: 'Audio', render: audio },
    { id: 'controls', label: 'Controls', render: controls },
    { id: 'access', label: 'Accessibility', render: accessibility },
    { id: 'gameplay', label: 'Gameplay', render: gameplay },
  ], opts.tab || 'graphics', 'Settings sections');
  view.rebuildAll = () => { for (const id of ['graphics', 'audio', 'controls', 'access', 'gameplay']) view.rebuild(id); };
  view.el.classList.add('eoo-settings');
  return { el: view.el, select: view.select, dispose() { if (stopCapture) stopCapture(); } };
}
