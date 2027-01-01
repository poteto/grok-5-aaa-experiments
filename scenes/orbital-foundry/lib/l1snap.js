import { snapPart } from './l1z.js';
//
//
import { KEEP } from './l1keep.js';
const G = globalThis;
export const REC = G.__l1rec || null;
export const OPT = G.__l1opt || {};
const T = {
  Uint8Array,
  Int8Array,
  Uint16Array,
  Int16Array,
  Uint32Array,
  Int32Array,
  Float32Array,
  Float64Array,
  Uint8ClampedArray,
};
const stats = (G.__l1 = { hits: 0, misses: 0, miss: [], fillMs: 0, fills: 0, samples: 0, byName: {} });
export { stats };

export function pack(obj) {
  const parts = [];
  let off = 0;
  const ids = new Map();
  let nid = 0;
  const enc = (v) => {
    if (v === undefined) return { $u: 1 };
    if (typeof v === 'number')
      return !Number.isFinite(v) || Object.is(v, -0) ? { $f: Object.is(v, -0) ? '-0' : String(v) } : v;
    if (v === null || typeof v !== 'object') return v;
    if (ids.has(v)) return { $r: ids.get(v) };
    const id = nid++;
    ids.set(v, id);
    if (ArrayBuffer.isView(v)) {
      const e = { $i: id, $t: v.constructor.name, o: off, n: v.length },
        b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength),
        s = v.BYTES_PER_ELEMENT;
      let w = b;
      if (s > 1 && v.length > 16) {
        e.z = 1;
        w = new Uint8Array(b.length);
        const n = v.length;
        for (let k = 0; k < s; k++) for (let i = 0, j = k, q = k * n; i < n; i++, j += s) w[q + i] = b[j];
      }
      parts.push([off, w]);
      off += Math.ceil(v.byteLength / 8) * 8;
      return e;
    }
    if (v instanceof Map) return { $i: id, $m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (v instanceof Set) return { $i: id, $s: [...v].map(enc) };
    if (Array.isArray(v)) {
      const a = new Array(v.length);
      for (let i = 0; i < v.length; i++) a[i] = enc(v[i]);
      return { $i: id, $a: a };
    }
    const o = { $i: id };
    if (Object.getPrototypeOf(v) === null) o.$n = 1;
    for (const k of Object.keys(v)) o[k] = enc(v[k]);
    return o;
  };
  const head = new TextEncoder().encode(JSON.stringify(enc(obj)));
  const hl = Math.ceil((head.length + 4) / 8) * 8;
  const out = new Uint8Array(hl + off);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  for (const [o, b] of parts) out.set(b, hl + o);
  return out;
}
export function unpack(buf) {
  const hl0 = new DataView(buf).getUint32(0, true),
    hl = Math.ceil((hl0 + 4) / 8) * 8,
    ids = [];
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (v.$r !== undefined) return ids[v.$r];
    if (v.$u) return undefined;
    if (v.$f) return Number(v.$f);
    const id = v.$i;
    if (v.$t) {
      const C = T[v.$t];
      if (!v.z) return (ids[id] = new C(buf, hl + v.o, v.n));
      const s = C.BYTES_PER_ELEMENT,
        n = v.n,
        a = new C(n),
        o = new Uint8Array(a.buffer),
        w = new Uint8Array(buf, hl + v.o, n * s);
      for (let k = 0; k < s; k++) for (let i = 0, j = k, q = k * n; i < n; i++, j += s) o[j] = w[q + i];
      return (ids[id] = a);
    }
    if (v.$a) {
      const a = (ids[id] = v.$a);
      for (let i = 0; i < a.length; i++) if (a[i] !== null && typeof a[i] === 'object') a[i] = dec(a[i]);
      return a;
    }
    if (v.$m) {
      const m = (ids[id] = new Map());
      for (const e of v.$m) m.set(dec(e[0]), dec(e[1]));
      return m;
    }
    if (v.$s) {
      const m = (ids[id] = new Set());
      for (const e of v.$s) m.add(dec(e));
      return m;
    }
    let o = v;
    if (v.$n) {
      o = Object.create(null);
      for (const k in v) if (k !== '$n') o[k] = v[k];
    }
    ids[id] = o;
    delete o.$i;
    for (const k in o) {
      const x = o[k];
      if (x !== null && typeof x === 'object') o[k] = dec(x);
    }
    return o;
  };
  return dec(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl0))));
}
let store = {};
const OFF = !!OPT.off;
const part = (f) =>
  snapPart(f).then(
    (o) => {
      Object.assign(store, o);
    },
    (e) => {
      console.warn('snap: ' + e.message);
    },
  );
const OFFLINE = REC || OFF || typeof document === 'undefined';
export const ready = OFFLINE
  ? Promise.resolve()
  : part('snap/l1.bin').then(() => {
      stats.fetchMs = Math.round(performance.now());
    });
export const readyLate = OFFLINE
  ? Promise.resolve()
  : part('snap/l1b.bin').then(() => {
      stats.lateMs = Math.round(performance.now());
    });
if (REC) {
  REC.store = {};
  REC.gen = {};
  REC.packOf = pack;
  REC.gstat = {};
}
const missed = (k) => {
  stats.misses++;
  const n = k.split('|')[0];
  stats.byName[n] = (stats.byName[n] || 0) + 1;
  if (stats.miss.length < 20) stats.miss.push(k);
};
export const get = (k) => {
  if (REC || OFF) return undefined;
  const v = store[k];
  if (v === undefined) missed(k);
  else stats.hits++;
  return v;
};
export const put = (k, v) => {
  REC.store[k] = v;
  return v;
};
const seq = new Map();
export const trace = { on: null };
export const nth = (k) => {
  const i = seq.get(k) || 0;
  seq.set(k, i + 1);
  if (trace.on) trace.on.push(k);
  if (G.__l1all) G.__l1all.push(k + '#' + i);
  return k + '#' + i;
};
export const skip = (l) => {
  for (const k of l) {
    const i = seq.get(k) || 0;
    seq.set(k, i + 1);
    delete store[k + '#' + i];
  }
};
export const hash = (s) => {
  let h = 2166136261,
    g = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h = Math.imul(h ^ c, 16777619);
    g = (Math.imul(g, 33) + c) | 0;
  }
  return (h >>> 0).toString(36) + '.' + (g >>> 0).toString(36) + ':' + s.length;
};

function clone(v, seen = new Map(), depth = 0) {
  if (v === null || v === undefined) return v;
  const t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return v;
  if (t !== 'object' || depth > 40) throw new Error('opaque ' + t);
  if (seen.has(v)) return seen.get(v);
  let o;
  if (ArrayBuffer.isView(v)) {
    if (!T[v.constructor.name]) throw new Error('opaque');
    o = v.slice();
    seen.set(v, o);
    return o;
  }
  if (Array.isArray(v)) {
    if (Object.keys(v).length > v.length) throw new Error('array props');
    o = new Array(v.length);
    seen.set(v, o);
    for (let i = 0; i < v.length; i++) o[i] = clone(v[i], seen, depth + 1);
    return o;
  }
  if (v instanceof Map) {
    o = new Map();
    seen.set(v, o);
    for (const [k, x] of v) o.set(clone(k, seen, depth + 1), clone(x, seen, depth + 1));
    return o;
  }
  if (v instanceof Set) {
    o = new Set();
    seen.set(v, o);
    for (const x of v) o.add(clone(x, seen, depth + 1));
    return o;
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) throw new Error('class ' + p?.constructor?.name);
  if (Object.getOwnPropertySymbols(v).length || Object.getOwnPropertyNames(v).length !== Object.keys(v).length)
    throw new Error('opaque');
  o = p ? {} : Object.create(null);
  seen.set(v, o);
  for (const k in v) {
    if (k[0] === '$') throw new Error('key');
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (d.get) throw new Error('getter ' + k);
    try {
      o[k] = clone(v[k], seen, depth + 1);
    } catch (e) {
      if (!e.at) {
        e.at = 1;
        e.message += ' at ' + k;
      }
      throw e;
    }
  }
  return o;
}
export function sig(v, d = 0) {
  if (v === null || v === undefined) return '_';
  const t = typeof v;
  if (t === 'number') return String(Math.round(v * 1e5) / 1e5);
  if (t === 'string') return v.length > 40 ? hash(v) : v;
  if (t === 'boolean') return v ? 'T' : 'F';
  if (t === 'function') return 'f';
  if (ArrayBuffer.isView(v)) {
    const n = v.length,
      s = Math.max(1, n >> 4);
    let a = 0;
    for (let i = 0; i < n; i += s) a += v[i] * (1 + (i % 7));
    return n + ':' + a.toPrecision(7);
  }
  if (d > 2) return 'o';
  if (Array.isArray(v)) {
    if (v.length > 8)
      return (
        v.length + '[' + sig(v[0], d + 1) + ',' + sig(v[v.length >> 1], d + 1) + ',' + sig(v[v.length - 1], d + 1) + ']'
      );
    return '[' + v.map((x) => sig(x, d + 1)).join(',') + ']';
  }
  let s = '{';
  let i = 0;
  for (const k in v) {
    if (i++ > 12) break;
    s += k + '=' + sig(v[k], d + 1) + ';';
  }
  return s;
}
const KEPT = new Set(KEEP);
const on = (n) => !OFF && !OPT.nogen && (REC ? true : KEPT.has(n) && !(OPT.skip || []).includes(n));
export const active = on;
const keyof = (name, k) => nth(name + '|' + hash(String(k)));
let overhead = 0;
function keep(name, k, r, ms) {
  const t = performance.now();
  const st = (REC.gstat[name] ||= { n: 0, ms: 0, bad: 0, badMs: 0 });
  st.n++;
  st.ms += ms;
  try {
    if (r && r.then) throw new Error('promise');
    const g = clone(r);
    (REC.gen[name] ||= {})[k] = { g };
  } catch (e) {
    st.bad++;
    st.badMs += ms;
    st.why = String(e?.message || e);
  }
  overhead += performance.now() - t;
}
function take(k) {
  const e = store[k];
  if (e) {
    stats.hits++;
    delete store[k];
    return e;
  }
  missed(k);
  return null;
}
export function once(name, key, fn) {
  if (!on(name)) return fn();
  const k = keyof(name, key);
  if (REC) {
    const t0 = performance.now(),
      o0 = overhead;
    const r = fn();
    keep(name, k, r, performance.now() - t0 - (overhead - o0));
    return r;
  }
  const e = take(k);
  return e ? e.g : fn();
}
const auto = (a) => a.map((x) => sig(x)).join('|');
export function cached(name, fn, key) {
  if (!on(name)) return fn;
  return function (...a) {
    let k;
    try {
      k = key ? key(...a) : auto(a);
    } catch {
      return fn.apply(this, a);
    }
    return once(name, k, () => fn.apply(this, a));
  };
}
export const gen = () => store.gen || null;
export const peek = (k) => {
  if (REC || OFF) return undefined;
  const v = store[k];
  if (v !== undefined) stats.hits++;
  return v;
};
export const peekG = (name, key) => {
  if (REC || !on(name)) return null;
  const e = store[name + '|' + hash(String(key)) + '#0'];
  if (e) {
    stats.hits++;
    return e.g;
  }
  missed(name + '|');
  return null;
};
export const putG = (name, key, r, ms) => keep(name, name + '|' + hash(String(key)) + '#0', r, ms);
