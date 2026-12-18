// Game state, clock, money, milestones and saving.
import { START, MILESTONES, HOURS_PER_SEC } from './data.js';

const KEY = 'sfl-save-1';
const listeners = new Set();
export const S = fresh();

function fresh() {
  return {
    started: false, briefed: false,
    hours: 0,                       // game time since start
    money: START.money, monthly: START.monthly, rep: 10,
    lastPayMonth: 0,
    milestones: {}, sponsors: [], unlocks: {},
    news: [],
    launches: 0, fails: 0, boosterLandings: 0,
    orbit: { mapper: 0, relay: 0 }, // satellites in lunar orbit
    site: null,                     // chosen landing site key
    moon: { cargo: {}, built: [], rovers: 0, landers: [], water: 0, o2: 0, h2: 0, battery: 0, padBuilt: false },
    design: null,
    flight: null,                   // the mission in progress (not saved mid-flight)
  };
}

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function changed() { for (const f of listeners) f(S); }

export function save() {
  const copy = { ...S, flight: null };
  try { localStorage.setItem(KEY, JSON.stringify(copy)); } catch (e) {}
}
export function hasSave() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } }
export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (!d) return false;
    Object.assign(S, fresh(), d, { flight: null });
    S.moon = Object.assign(fresh().moon, d.moon || {});
    return true;
  } catch (e) { return false; }
}
export function reset() { Object.assign(S, fresh()); try { localStorage.removeItem(KEY); } catch (e) {} }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateOf(hours) {
  const d = new Date(Date.UTC(START.year, START.month - 1, START.day));
  d.setUTCMinutes(Math.floor(hours * 60));
  return d;
}
export function dateStr(hours = S.hours, withTime = false) {
  const d = dateOf(hours);
  let s = d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  if (withTime) s += '  ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC';
  return s;
}
export function monthIndex(hours = S.hours) { const d = dateOf(hours); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }

export function money(m) {
  const a = Math.abs(m), sign = m < 0 ? '-' : '';
  if (a >= 1000) return sign + '$' + (a / 1000).toFixed(2) + 'B';
  if (a >= 10) return sign + '$' + a.toFixed(0) + 'M';
  return sign + '$' + a.toFixed(1) + 'M';
}

export function news(text, kind = '') {
  S.news.unshift({ t: S.hours, text, kind });
  if (S.news.length > 40) S.news.length = 40;
  toast(text, kind);
}

let toastEl = null;
export function toast(text, kind = '') {
  if (!toastEl) toastEl = document.getElementById('toasts');
  if (!toastEl) return;
  const d = document.createElement('div');
  d.className = 'toast ' + kind;
  d.textContent = text;
  toastEl.appendChild(d);
  setTimeout(() => d.classList.add('out'), 5200);
  setTimeout(() => d.remove(), 6000);
}

export function spend(m) { S.money -= m; changed(); }
export function earn(m) { S.money += m; changed(); }

export function milestone(key) {
  if (S.milestones[key]) return false;
  const m = MILESTONES[key];
  S.milestones[key] = S.hours;
  S.money += m.bonus; S.monthly += m.monthly; S.rep = Math.min(100, S.rep + m.rep);
  S.sponsors.push({ name: m.sponsor, monthly: m.monthly, for: m.name });
  news('MILESTONE: ' + m.name + '. ' + m.sponsor + ' signs on: ' + money(m.bonus) + ' now and ' + money(m.monthly) + ' a month.', 'good');
  if ((key === 'landing' || key === 'mapper') && !S.unlocks.condor) {
    S.unlocks.condor = true;
    news('New engine: Vector Reusables licenses the Condor methane engine to SFL. Available in the Rocket Builder.', 'good');
  }
  changed(); save();
  return true;
}

// Game clock. Pays the monthly budget on the first of every month.
export function tick(dt) {
  if (!S.started) return;
  S.hours += dt * HOURS_PER_SEC;
  const mi = monthIndex();
  if (!S.lastPayMonth) S.lastPayMonth = mi;
  if (mi > S.lastPayMonth) {
    S.lastPayMonth = mi;
    const pay = S.monthly * (0.8 + S.rep / 250);
    S.money += pay;
    news('Monthly funding received: ' + money(pay) + ' (Congress and ' + S.sponsors.length + ' sponsors).', 'money');
    save();
  }
}
