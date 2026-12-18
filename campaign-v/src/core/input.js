// INPUT — action-based keyboard, mouse and gamepad input with rebindable keys. Owner: ui-core.
//
//   const input = createInput(game)
//   input.update()                 once per frame (first system in the frame): latches edge-triggered state
//   input.isDown(action)           action held right now (keyboard or gamepad)
//   input.wasPressed(action)       action went down since the previous frame
//   input.axis(name)               −1 … 1: 'panX' (right = +1) · 'panZ' (forward = +1) · 'rotate' (right = +1) · 'tilt' · 'zoom' (in = +1)
//                                  'moveX' 'moveZ' (animal form; same keys and stick as pan)
//   input.mouse                    {x, y, dx, dy, wheel, wheelMod, buttons, pressed, released, clicked, inside, downX, downY, dragged}
//                                  x,y client px · dx,dy movement this frame · wheel: summed deltaY (px) this frame
//                                  wheelMod: modifiers held while the wheel turned this frame (1 Alt · 2 Ctrl · 4 Shift)
//                                  buttons: bitmask of buttons HELD that went down on the canvas (1 left · 2 right · 4 middle)
//                                  pressed / released: bitmasks for this frame · clicked: bitmask of buttons released this frame
//                                  without having been dragged more than a few pixels
//   input.bindings                 {action: [code, code?]} — KeyboardEvent.code values; persisted in settings.keybindings
//   input.rebind(action, code, index = 0)   set (or clear with code = null) one binding; returns actions that lost that key
//   input.resetBindings()          back to defaults
//   input.conflicts(action, code)  actions (same context) already using that key
//   input.keyLabel(code) / input.bindingLabel(action)   human-readable key names ("W", "Space", "Left Ctrl" …)
//   input.ACTIONS                  [{id, label, group, context}] for the controls screen
//   input.padBindings              {buttonIndex: action} (standard mapping) — persisted in settings.padBindings
//   input.rebindPad(button, action|null) · input.resetPadBindings() · input.PAD_ACTIONS · input.padButtonLabel(i) · input.padLabel(action)
//   input.device                   'mouse' | 'gamepad' — whichever was used last
//   input.isBlocked()              true while typing in a field or while a modal / full-screen menu is open
//
// Key events are ignored while the player types in a field or a modal/menu is open, and browser defaults are
// prevented for bound keys (Tab, F5, Space …) only while a run is in play.
// Gamepad (standard mapping): left stick pan / move · right stick rotate & tilt · LT/RT zoom · A cast, or select what
// the reticle is on · B cancel / back · X order the selected creature (in a body: form action) · Y descend/ascend ·
// bumpers cycle the hotbar · Start pause · Back power codex · d-pad faster/slower/brush · right stick click: god's-eye
// view (in a body: cast the armed power). The pad aims with a reticle at the centre of the view.
// While a building is being placed (Divine Plans), A places it, X toggles "raise by divine will", d-pad left/right turn
// it and B puts it away; the Divine Plans and Council panels can be bound to any free button in the options.

const A = (id, label, group, context, keys) => ({ id, label, group, context, keys });

/** Every action the game understands. context: 'divine' (god camera), 'form' (animal body) or 'any'. */
export const ACTIONS = [
  A('panForward', 'Pan forward / Move forward', 'Camera & movement', 'any', ['KeyW', 'ArrowUp']),
  A('panBack', 'Pan back / Move back', 'Camera & movement', 'any', ['KeyS', 'ArrowDown']),
  A('panLeft', 'Pan left / Move left', 'Camera & movement', 'any', ['KeyA', 'ArrowLeft']),
  A('panRight', 'Pan right / Move right', 'Camera & movement', 'any', ['KeyD', 'ArrowRight']),
  A('rotateLeft', 'Rotate camera left', 'Camera & movement', 'divine', ['KeyQ']),
  A('rotateRight', 'Rotate camera right', 'Camera & movement', 'divine', ['KeyE']),
  A('zoomIn', 'Zoom in', 'Camera & movement', 'any', ['PageUp']),
  A('zoomOut', 'Zoom out', 'Camera & movement', 'any', ['PageDown']),
  A('godseye', 'God’s-eye view', 'Camera & movement', 'divine', ['KeyV']),

  A('slot1', 'Power slot 1', 'Powers', 'any', ['Digit1', 'Numpad1']),
  A('slot2', 'Power slot 2', 'Powers', 'any', ['Digit2', 'Numpad2']),
  A('slot3', 'Power slot 3', 'Powers', 'any', ['Digit3', 'Numpad3']),
  A('slot4', 'Power slot 4', 'Powers', 'any', ['Digit4', 'Numpad4']),
  A('slot5', 'Power slot 5', 'Powers', 'any', ['Digit5', 'Numpad5']),
  A('slot6', 'Power slot 6', 'Powers', 'any', ['Digit6', 'Numpad6']),
  A('slot7', 'Power slot 7', 'Powers', 'any', ['Digit7', 'Numpad7']),
  A('slot8', 'Power slot 8', 'Powers', 'any', ['Digit8', 'Numpad8']),
  A('slot9', 'Power slot 9', 'Powers', 'any', ['Digit9', 'Numpad9']),
  A('slot10', 'Power slot 10', 'Powers', 'any', ['Digit0', 'Numpad0']),
  A('codex', 'Power codex', 'Powers', 'any', ['Tab']),
  A('brushSmaller', 'Smaller brush', 'Powers', 'any', ['BracketLeft']),
  A('brushLarger', 'Larger brush', 'Powers', 'any', ['BracketRight']),
  A('cancel', 'Cancel power / close / pause menu', 'Powers', 'any', ['Escape']),

  A('descend', 'Descend as an animal / Ascend', 'Animal form', 'any', ['KeyF']),
  A('sprint', 'Sprint', 'Animal form', 'form', ['ShiftLeft', 'ShiftRight']),
  A('formUp', 'Climb / flap / jump', 'Animal form', 'form', ['Space']),
  A('formDown', 'Dive / move down', 'Animal form', 'form', ['ControlLeft', 'KeyX']),
  A('formAction', 'Form action', 'Animal form', 'form', ['KeyE']),

  A('panelGod', 'God panel', 'Panels', 'any', ['KeyG']),
  A('panelCiv', 'Civilization panel', 'Panels', 'any', ['KeyC']),
  A('panelChronicle', 'Chronicle', 'Panels', 'any', ['KeyJ']),
  A('panelMap', 'Map', 'Panels', 'any', ['KeyM']),
  A('panelPrayers', 'Prayers', 'Panels', 'any', ['KeyP']),
  A('toggleHud', 'Hide / show the HUD', 'Panels', 'any', ['KeyH']),

  A('buildPalette', 'Divine Plans (build)', 'Building & council', 'divine', ['KeyB']),
  A('panelCouncil', 'Council', 'Building & council', 'any', ['KeyK']),
  A('rotatePlacement', 'Turn the building being placed', 'Building & council', 'divine', ['KeyR']),
  A('placeRaise', 'Hold: raise by divine will instead of ordaining', 'Building & council', 'divine', ['ShiftLeft', 'ShiftRight']),

  A('pause', 'Pause / resume time', 'Time & saving', 'divine', ['Space']),
  A('slower', 'Slower', 'Time & saving', 'any', ['Comma', 'Minus']),
  A('faster', 'Faster', 'Time & saving', 'any', ['Period', 'Equal']),
  A('quickSave', 'Quick save', 'Time & saving', 'any', ['F5']),
  A('quickLoad', 'Quick load', 'Time & saving', 'any', ['F9']),
];
const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

// Gamepad buttons (standard mapping) → actions. Rebindable: input.rebindPad(button, action), persisted in settings.padBindings.
// padCast, padOrder, hotbarPrev and hotbarNext exist only on the pad.
export const PAD_DEFAULTS = { 0: 'padCast', 1: 'cancel', 2: 'padOrder', 3: 'descend', 4: 'hotbarPrev', 5: 'hotbarNext', 8: 'codex', 9: 'pause', 10: 'sprint', 11: 'godseye', 12: 'faster', 13: 'slower', 14: 'brushSmaller', 15: 'brushLarger' };
/** What a pad button may be bound to, with the label shown to the player. */
export const PAD_ACTIONS = [
  { id: 'padCast', label: 'Cast / select (in a body: climb, flap, jump)' },
  { id: 'cancel', label: 'Cancel / back (in a body: dive)' },
  { id: 'padOrder', label: 'Order the selected creature (in a body: form action)' },
  { id: 'descend', label: 'Descend as an animal / Ascend' },
  { id: 'hotbarPrev', label: 'Previous power' }, { id: 'hotbarNext', label: 'Next power' },
  { id: 'codex', label: 'Power codex' }, { id: 'pause', label: 'Pause / resume time' },
  { id: 'sprint', label: 'Sprint' }, { id: 'godseye', label: 'God’s-eye view (in a body: cast the armed power)' },
  { id: 'faster', label: 'Faster' }, { id: 'slower', label: 'Slower' },
  { id: 'brushSmaller', label: 'Smaller brush' }, { id: 'brushLarger', label: 'Larger brush' },
  { id: 'quickSave', label: 'Quick save' }, { id: 'quickLoad', label: 'Quick load' }, { id: 'toggleHud', label: 'Hide / show the HUD' },
  { id: 'panelGod', label: 'God panel' }, { id: 'panelCiv', label: 'Civilization panel' }, { id: 'panelMap', label: 'Map' }, { id: 'panelPrayers', label: 'Prayers' }, { id: 'panelChronicle', label: 'Chronicle' },
  { id: 'buildPalette', label: 'Divine Plans (build)' }, { id: 'panelCouncil', label: 'Council' },
];
const PAD_ACTION_IDS = new Set(PAD_ACTIONS.map((a) => a.id));
// A pad button stands for different things with and without a body; the controller reads the extra meanings
// through these aliases (isDown / wasPressed answer for them too).
const PAD_ALIASES = { padCast: ['formUp'], cancel: ['formDown'], padOrder: ['formAction'], godseye: ['padFormCast'] };
const PAD_BUTTON_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
export function padButtonLabel(i) { return PAD_BUTTON_NAMES[i] || ('Button ' + i); }
const PAD_FREE_BUTTONS = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15];   // 6 and 7 are the analogue zoom triggers

const KEY_NAMES = {
  Space: 'Space', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End',
  PageUp: 'Page Up', PageDown: 'Page Down', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt',
  Comma: ',', Period: '.', Minus: '−', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: '\'', Backquote: '`', Slash: '/', Backslash: '\\',
  CapsLock: 'Caps Lock', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadEnter: 'Num Enter', NumpadDecimal: 'Num .',
};
export function keyLabel(code) {
  if (!code) return '—';
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

const dead = (v, zone = 0.18) => (Math.abs(v) < zone ? 0 : (v - Math.sign(v) * zone) / (1 - zone));

export function createInput(game) {
  const canvas = game.canvas;
  const settings = game.settings;

  // ── bindings ──────────────────────────────────────────────────────────────────────────────────
  const bindings = {};
  function loadBindings() {
    const saved = (settings && settings.get && settings.get('keybindings')) || {};
    for (const a of ACTIONS) {
      const s = saved[a.id];
      bindings[a.id] = Array.isArray(s) ? s.filter((c) => typeof c === 'string' && c).slice(0, 2) : a.keys.slice();
    }
    rebuildIndex();
  }
  /** code → [actionId] lookup, rebuilt whenever bindings change. */
  let byCode = new Map();
  function rebuildIndex() {
    byCode = new Map();
    for (const id of Object.keys(bindings)) for (const code of bindings[id]) {
      let list = byCode.get(code);
      if (!list) { list = []; byCode.set(code, list); }
      list.push(id);
    }
  }
  let selfWrite = false;
  function persistBindings() {
    // store only what differs from the defaults, so new default keys reach old profiles
    const out = {};
    for (const a of ACTIONS) {
      const cur = bindings[a.id];
      if (cur.length !== a.keys.length || cur.some((c, i) => c !== a.keys[i])) out[a.id] = cur.slice();
    }
    selfWrite = true;
    try { if (settings && settings.set) settings.set('keybindings', out); } finally { selfWrite = false; }
  }
  const sameContext = (a, b) => a.context === 'any' || b.context === 'any' || a.context === b.context;
  function conflicts(action, code) {
    const me = ACTION_BY_ID[action];
    if (!me || !code) return [];
    return (byCode.get(code) || []).filter((id) => id !== action && sameContext(me, ACTION_BY_ID[id]));
  }
  function rebind(action, code, index = 0) {
    if (!ACTION_BY_ID[action]) return [];
    const lost = [];
    if (code) {
      // a key drives one action per context: take it away from whoever had it
      for (const id of conflicts(action, code)) { bindings[id] = bindings[id].filter((c) => c !== code); lost.push(id); }
      const cur = bindings[action].filter((c) => c !== code);
      cur[Math.min(index, cur.length)] = code;
      bindings[action] = cur.filter(Boolean).slice(0, 2);
    } else {
      bindings[action] = bindings[action].filter((c, i) => i !== index);
    }
    rebuildIndex();
    persistBindings();
    return lost;
  }
  function resetBindings() {
    for (const a of ACTIONS) bindings[a.id] = a.keys.slice();
    rebuildIndex();
    persistBindings();
  }
  loadBindings();

  // ── gamepad bindings ──────────────────────────────────────────────────────────────────────────
  const padBindings = {};
  function loadPadBindings() {
    const saved = (settings && settings.get && settings.get('padBindings')) || {};
    for (const k of Object.keys(padBindings)) delete padBindings[k];
    for (const i of PAD_FREE_BUTTONS) {
      const s = saved[i];
      if (s === '' || s === null) continue;                                   // deliberately unbound
      const id = typeof s === 'string' && PAD_ACTION_IDS.has(s) ? s : PAD_DEFAULTS[i];
      if (id) padBindings[i] = id;
    }
  }
  function persistPadBindings() {
    const out = {};
    for (const i of PAD_FREE_BUTTONS) { const cur = padBindings[i] || ''; if (cur !== (PAD_DEFAULTS[i] || '')) out[i] = cur; }
    selfWrite = true;
    try { if (settings && settings.set) settings.set('padBindings', out); } finally { selfWrite = false; }
  }
  /** Bind a pad button (standard-mapping index) to an action, or clear it with null. Returns the buttons that lost that action. */
  function rebindPad(button, action) {
    const i = Number(button);
    if (!PAD_FREE_BUTTONS.includes(i)) return [];
    const lost = [];
    if (action && PAD_ACTION_IDS.has(action)) {
      for (const k of Object.keys(padBindings)) if (padBindings[k] === action && Number(k) !== i) { delete padBindings[k]; lost.push(Number(k)); }
      padBindings[i] = action;
    } else delete padBindings[i];
    persistPadBindings();
    return lost;
  }
  function resetPadBindings() {
    for (const k of Object.keys(padBindings)) delete padBindings[k];
    for (const i of PAD_FREE_BUTTONS) if (PAD_DEFAULTS[i]) padBindings[i] = PAD_DEFAULTS[i];
    persistPadBindings();
  }
  loadPadBindings();

  // ── keyboard state ────────────────────────────────────────────────────────────────────────────
  const downCodes = new Set();       // physical keys held
  const pendingPressed = new Set();  // actions pressed since the last update()
  const framePressed = new Set();    // actions pressed "this frame"

  function isTyping(target) {
    const el = target || document.activeElement;
    if (!el || !el.tagName) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
  }
  function isBlocked(target) {
    if (isTyping(target)) return true;
    const ui = game.ui;
    return !!(ui && ui.isModalOpen && ui.isModalOpen());
  }

  const INTERACTIVE_ROLES = /^(button|tab|checkbox|switch|radio|menuitem|option|link|slider)$/;
  function isInteractive(el) {
    const tag = el.tagName;
    return tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY' || INTERACTIVE_ROLES.test(el.getAttribute('role') || '');
  }
  function onKeyDown(e) {
    if (isBlocked(e.target)) return;
    // Keyboard users: while focus sits inside the interface, Tab walks its controls and Space / Enter press the focused one.
    const ae = document.activeElement;
    if (ae && ae !== document.body && game.uiRoot && game.uiRoot.contains(ae)) {
      if (e.code === 'Tab') return;
      if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') && isInteractive(ae)) return;
    }
    const actions = byCode.get(e.code);
    // A browser chord (Ctrl+F, Alt+Tab, Cmd+P …) is never a game command; the Ctrl key itself may be bound, though.
    const isCtrl = e.code === 'ControlLeft' || e.code === 'ControlRight';
    const chord = e.metaKey || e.altKey || (e.ctrlKey && !isCtrl);
    if (game.mode === 'play' && actions && !chord) e.preventDefault(); // Tab, F5, Space … only while in play
    if (e.repeat) return;
    downCodes.add(e.code);
    input.device = 'mouse';
    if (!actions || chord) return;
    for (const id of actions) pendingPressed.add(id);
  }
  function onKeyUp(e) { downCodes.delete(e.code); }
  function clearKeys() { downCodes.clear(); mouse.buttons = 0; heldButtons = 0; }

  // ── mouse / pointer state ─────────────────────────────────────────────────────────────────────
  const mouse = { x: 0, y: 0, dx: 0, dy: 0, wheel: 0, wheelMod: 0, buttons: 0, pressed: 0, released: 0, clicked: 0, inside: false, downX: 0, downY: 0, dragged: false };
  let heldButtons = 0, accDx = 0, accDy = 0, accWheel = 0, accWheelMod = 0, accPressed = 0, accReleased = 0, accClicked = 0;
  let dragDist = 0;
  const bit = (button) => (button === 0 ? 1 : button === 2 ? 2 : button === 1 ? 4 : 0);
  const DRAG_PX = 5;

  function onPointerDown(e) {
    const b = bit(e.button);
    if (!b) return;
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur && isTyping()) document.activeElement.blur();
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
    if (!heldButtons) { mouse.downX = e.clientX; mouse.downY = e.clientY; dragDist = 0; }
    heldButtons |= b; accPressed |= b;
    input.device = 'mouse';
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    if (e.button === 1) e.preventDefault(); // no autoscroll cursor
  }
  function onPointerMove(e) {
    const dx = e.clientX - mouse.x, dy = e.clientY - mouse.y;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true;
    accDx += dx; accDy += dy;
    if (heldButtons) dragDist += Math.abs(dx) + Math.abs(dy);
    if (dx || dy) input.device = 'mouse';
  }
  function onPointerUp(e) {
    const b = bit(e.button);
    if (!b || !(heldButtons & b)) return;
    heldButtons &= ~b; accReleased |= b;
    if (dragDist <= DRAG_PX) accClicked |= b;
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  }
  function onWheel(e) {
    if (isBlocked()) return;
    // normalise lines / pages to pixels
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    accWheel += e.deltaY * k;
    accWheelMod |= (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.shiftKey ? 4 : 0);
    e.preventDefault();
  }

  // ── gamepad ───────────────────────────────────────────────────────────────────────────────────
  const pad = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, connected: false };
  const padDown = new Set();
  let padPrev = 0; // bitmask of buttons held last frame
  function pollGamepad() {
    let gp = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : null;
      if (pads) for (let i = 0; i < pads.length; i++) { if (pads[i] && pads[i].connected && pads[i].buttons.length >= 10) { gp = pads[i]; break; } }
    } catch { gp = null; }
    padDown.clear();
    if (!gp) { pad.connected = false; pad.lx = pad.ly = pad.rx = pad.ry = pad.lt = pad.rt = 0; padPrev = 0; return; }
    pad.connected = true;
    pad.lx = dead(gp.axes[0] || 0); pad.ly = dead(gp.axes[1] || 0);
    pad.rx = dead(gp.axes[2] || 0); pad.ry = dead(gp.axes[3] || 0);
    pad.lt = gp.buttons[6] ? gp.buttons[6].value || 0 : 0;
    pad.rt = gp.buttons[7] ? gp.buttons[7].value || 0 : 0;
    let mask = 0;
    for (let i = 0; i < gp.buttons.length && i < 16; i++) if (gp.buttons[i] && gp.buttons[i].pressed) mask |= 1 << i;
    const blocked = isBlocked();
    for (const k of Object.keys(padBindings)) {
      const i = Number(k), id = padBindings[i];
      if (!(mask & (1 << i)) || blocked) continue;
      const fresh = !(padPrev & (1 << i));
      padDown.add(id);
      if (fresh) framePressed.add(id);
      if (PAD_ALIASES[id]) for (const alias of PAD_ALIASES[id]) { padDown.add(alias); if (fresh) framePressed.add(alias); }
    }
    if (mask || pad.lx || pad.ly || pad.rx || pad.ry || pad.lt > 0.1 || pad.rt > 0.1) input.device = 'gamepad';
    padPrev = mask;
  }

  // ── public queries ────────────────────────────────────────────────────────────────────────────
  function isDown(action) {
    if (padDown.has(action)) return true;
    const codes = bindings[action];
    if (!codes) return false;
    for (let i = 0; i < codes.length; i++) if (downCodes.has(codes[i])) return true;
    return false;
  }
  function wasPressed(action) { return framePressed.has(action); }
  const key = (pos, neg) => (isDown(pos) ? 1 : 0) - (isDown(neg) ? 1 : 0);
  const clamp1 = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);
  function axis(name) {
    switch (name) {
      case 'panX': case 'moveX': return clamp1(key('panRight', 'panLeft') + pad.lx);
      case 'panZ': case 'moveZ': return clamp1(key('panForward', 'panBack') - pad.ly);   // forward = +1
      case 'rotate': return clamp1(key('rotateRight', 'rotateLeft') + pad.rx);
      case 'tilt': return clamp1(-pad.ry);
      case 'zoom': return clamp1(key('zoomIn', 'zoomOut') + pad.rt - pad.lt);              // in = +1
      default: return 0;
    }
  }

  function update() {
    framePressed.clear();
    if (isBlocked()) { pendingPressed.clear(); downCodes.clear(); } // nothing sticks while a menu or a text field has the keyboard
    else if (pendingPressed.size) { for (const id of pendingPressed) framePressed.add(id); pendingPressed.clear(); }
    mouse.dx = accDx; mouse.dy = accDy; mouse.wheel = accWheel; mouse.wheelMod = accWheelMod;
    mouse.pressed = accPressed; mouse.released = accReleased; mouse.clicked = accClicked;
    mouse.buttons = heldButtons; mouse.dragged = dragDist > DRAG_PX;
    accDx = accDy = accWheel = accWheelMod = 0; accPressed = accReleased = accClicked = 0;
    pollGamepad();
  }

  const input = {
    ACTIONS, bindings, mouse, pad, device: 'mouse',
    isDown, wasPressed, axis, update,
    rebind, resetBindings, conflicts, keyLabel, isBlocked,
    PAD_ACTIONS, padBindings, rebindPad, resetPadBindings, padButtonLabel,
    /** "A", "RB" … for the pad button bound to an action ('—' if none). */
    padLabel(action) { for (const k of Object.keys(padBindings)) if (padBindings[k] === action) return padButtonLabel(Number(k)); return '—'; },
    bindingLabel(action) { const c = bindings[action]; return c && c.length ? c.map(keyLabel).join(' / ') : '—'; },
    actionById(id) { return ACTION_BY_ID[id] || null; },
    /** Detach every listener (tests / hot reload). */
    dispose() {
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', clearKeys);
      if (canvas) { canvas.removeEventListener('pointerdown', onPointerDown); canvas.removeEventListener('wheel', onWheel); canvas.removeEventListener('contextmenu', onContext); }
      window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp); window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('mouseleave', onLeave);
    },
  };
  function onContext(e) { e.preventDefault(); }
  function onLeave() { mouse.inside = false; }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  if (canvas) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContext);
  }
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('mouseleave', onLeave);
  // someone else replaced the stored bindings (settings reset, imported profile): pick them up
  if (game.events) game.events.on('settings:changed', (p) => { if (!p || selfWrite) return; if (p.key === 'keybindings') loadBindings(); else if (p.key === 'padBindings') loadPadBindings(); });
  return input;
}
