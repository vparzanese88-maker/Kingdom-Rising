// Tiny synchronous event bus shared by the simulation, renderers, UI and audio.
export class EventBus {
  constructor() { this._m = new Map(); }
  /** Subscribe. Returns an unsubscribe function. */
  on(type, fn) {
    let a = this._m.get(type);
    if (!a) { a = []; this._m.set(type, a); }
    a.push(fn);
    return () => this.off(type, fn);
  }
  once(type, fn) {
    const off = this.on(type, (p) => { off(); fn(p); });
    return off;
  }
  off(type, fn) {
    const a = this._m.get(type);
    if (!a) return;
    const i = a.indexOf(fn);
    if (i >= 0) a.splice(i, 1);
  }
  emit(type, payload) {
    const a = this._m.get(type);
    if (a && a.length) {
      // copy so handlers may unsubscribe while we iterate
      const c = a.slice();
      for (let i = 0; i < c.length; i++) {
        try { c[i](payload); } catch (e) { console.error(`[events] handler for "${type}" threw`, e); }
      }
    }
    const w = this._m.get('*');
    if (w && w.length) for (const f of w.slice()) { try { f(type, payload); } catch (e) { console.error(e); } }
  }
}
