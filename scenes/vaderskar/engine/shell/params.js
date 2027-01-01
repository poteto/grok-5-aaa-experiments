export class Params {
  constructor(defs = {}, saved = {}) {
    this.defs = {};
    this.values = {};
    this.defaults = {};
    this.listeners = new Set();
    this.version = 0;
    for (const k in defs) this.add(k, defs[k], saved);
  }
  add(k, def, saved = {}) {
    {
      const d = def !== null && typeof def === 'object' && 'value' in def ? { ...def } : { value: def };
      if (typeof d.value === 'number' && !d.options) {
        if (d.min === undefined) d.min = d.value > 0 ? 0 : d.value < 0 ? d.value * 2 : -1;
        if (d.max === undefined) d.max = d.value > 0 ? d.value * 2 : d.value < 0 ? 0 : 1;
      }
      d.type = d.options ? 'choice' : Array.isArray(d.value) ? (d.color ? 'color' : 'vector') : typeof d.value;
      this.defaults[k] = d.value;
      this.defs[k] = d;
      this.values[k] = k in saved ? this.#clean(k, saved[k]) : d.value;
    }
  }
  #clean(k, v) {
    const d = this.defs[k];
    if (d.type === 'choice') return d.options.includes(v) ? v : (this.values[k] ?? d.value);
    if (d.type === 'number') {
      v = +v;
      return Number.isFinite(v) ? v : (this.values[k] ?? d.value);
    }
    if (d.type === 'boolean') return !!v;
    if (d.type === 'color' || d.type === 'vector')
      return Array.isArray(v) && v.length === d.value.length && v.every(Number.isFinite)
        ? v.slice()
        : (this.values[k] ?? d.value);
    return v;
  }
  get(k) {
    return this.values[k];
  }
  set(k, v) {
    if (!(k in this.defs)) return false;
    const n = this.#clean(k, v);
    if (JSON.stringify(n) === JSON.stringify(this.values[k])) return true;
    this.values[k] = n;
    this.version++;
    for (const f of this.listeners) f(k, n, this.defs[k]);
    return true;
  }
  load(o = {}) {
    for (const k in o) this.set(k, o[k]);
  }
  reset(k) {
    if (k) this.set(k, this.defaults[k]);
    else this.load(this.defaults);
  }
  on(f) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  toJSON() {
    return { ...this.values };
  }
}

export function rng(seed = 1, salt = 0) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
