import { FILES, DEPS } from './cache-list.js';

const ROOT = new URL('../../../', import.meta.url);
const DIR = 'assets/focus/engine/spd/';
const MAGIC = 0x31435053;

const query = (() => {
  try {
    return new URLSearchParams(globalThis.location?.search || '');
  } catch {
    return new URLSearchParams();
  }
})();
const offList = [...query].filter(([k, v]) => /^t\.spd_\w*cache$/.test(k) && +v === 0).map(([k]) => k);
const web =
  /^https?:/.test(import.meta.url) && typeof fetch === 'function' && typeof DecompressionStream === 'function';

if (offList.length && typeof globalThis.Worker === 'function' && !globalThis.Worker.spdCache) {
  const W = globalThis.Worker;
  globalThis.Worker = class extends W {
    static spdCache = true;
    constructor(url, o) {
      let u = url;
      try {
        u = new URL(url, location.href);
        if (u.protocol.startsWith('http')) for (const k of offList) u.searchParams.set(k, '0');
        else u = url;
      } catch {
        u = url;
      }
      super(u, o);
    }
  };
}

export const recorder = globalThis.spdRecorder || null;
export const cacheOn = (name) =>
  !!recorder ||
  (web &&
    name !== 'sim' &&
    name !== 'look' &&
    !offList.includes('t.spd_cache') &&
    !offList.includes(`t.spd_${name}cache`));

const F64 = new Float64Array(1),
  U32 = new Int32Array(F64.buffer);
function mix(U, n, s) {
  let a = s[0],
    b = s[1],
    c = s[2],
    d = s[3],
    i = 0;
  for (; i + 3 < n; i += 4) {
    a = Math.imul(a ^ U[i], 0x9e3779b1);
    a = (a << 13) | (a >>> 19);
    b = Math.imul(b ^ U[i + 1], 0x85ebca6b);
    b = (b << 11) | (b >>> 21);
    c = Math.imul(c ^ U[i + 2], 0xc2b2ae35);
    c = (c << 7) | (c >>> 25);
    d = Math.imul(d ^ U[i + 3], 0x27d4eb2f);
    d = (d << 17) | (d >>> 15);
  }
  for (; i < n; i++) {
    a = Math.imul(a ^ U[i], 0x9e3779b1);
    a = (a << 13) | (a >>> 19);
  }
  s[0] = (a + d) | 0;
  s[1] = (b + a) | 0;
  s[2] = (c + b) | 0;
  s[3] = (d + c) | 0;
}
export class Hash {
  constructor(tag = '') {
    this.s = new Int32Array([0x243f6a88, 0x85a308d3 | 0, 0x13198a2e, 0x03707344]);
    this.str(tag);
  }
  word(v) {
    const s = this.s;
    v |= 0;
    let a = Math.imul(s[0] ^ v, 0x9e3779b1);
    a = (a << 13) | (a >>> 19);
    let b = Math.imul((s[1] + v) ^ a, 0x85ebca6b);
    b = (b << 11) | (b >>> 21);
    let c = Math.imul(s[2] ^ (v + b), 0xc2b2ae35);
    c = (c << 7) | (c >>> 25);
    let d = Math.imul((s[3] ^ v) + c, 0x27d4eb2f);
    d = (d << 17) | (d >>> 15);
    s[0] = a;
    s[1] = b;
    s[2] = c;
    s[3] = d;
    return this;
  }
  num(v) {
    F64[0] = v;
    return this.word(U32[0]).word(U32[1]);
  }
  str(t) {
    t = String(t);
    this.word(t.length ^ 0x5bd1e995);
    const s = this.s;
    let a = s[0],
      b = s[1];
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul((b + c) | 0, 0x85ebca6b);
      b ^= b >>> 15;
    }
    s[0] = a;
    s[1] = b;
    return this.word(a ^ b);
  }
  bytes(buf, off, len) {
    this.word(len);
    if (off & 3) {
      const c = new Uint8Array(len);
      c.set(new Uint8Array(buf, off, len));
      buf = c.buffer;
      off = 0;
    }
    mix(new Int32Array(buf, off, len >>> 2), len >>> 2, this.s);
    if (len & 3) {
      const B = new Uint8Array(buf, off, len);
      for (let k = len & ~3; k < len; k++) this.word(B[k]);
    }
    return this;
  }
  arr(A) {
    if (A == null) return this.word(-7);
    if (ArrayBuffer.isView(A)) {
      this.word(A.BYTES_PER_ELEMENT || 0);
      return this.bytes(A.buffer, A.byteOffset, A.byteLength);
    }
    return this.any(A);
  }
  any(v, depth = 0) {
    if (v === null) return this.word(101);
    switch (typeof v) {
      case 'number':
        this.word(102);
        return this.num(v);
      case 'string':
        this.word(103);
        return this.str(v);
      case 'boolean':
        return this.word(v ? 104 : 105);
      case 'undefined':
        return this.word(106);
      case 'object':
        break;
      default:
        throw new Error('not plain data');
    }
    if (depth > 24) throw new Error('too deep');
    if (ArrayBuffer.isView(v)) {
      this.word(107);
      return this.arr(v);
    }
    if (Array.isArray(v)) {
      this.word(108).word(v.length);
      for (let i = 0; i < v.length; i++) this.any(v[i], depth + 1);
      return this;
    }
    const pr = Object.getPrototypeOf(v);
    if (pr !== Object.prototype && pr !== null) throw new Error('not plain data');
    const ks = Object.keys(v);
    this.word(109).word(ks.length);
    for (const k of ks) this.str(k).any(v[k], depth + 1);
    return this;
  }
  done() {
    const s = this.s,
      o = new Uint32Array(4);
    for (let k = 0; k < 4; k++) {
      let h = ((s[k] + Math.imul(s[(k + 1) & 3], 0x165667b1)) ^ s[(k + 2) & 3]) | 0;
      h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      o[k] = (h ^ (h >>> 16)) >>> 0;
    }
    return o;
  }
}
export const hex = (k) => Array.from(k, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');

export class Writer {
  constructor(n = 4096) {
    this.b = new Uint8Array(Math.max(64, n));
    this.n = 0;
    this.dv = new DataView(this.b.buffer);
  }
  room(k) {
    if (this.n + k > this.b.length) {
      const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
      b.set(this.b.subarray(0, this.n));
      this.b = b;
      this.dv = new DataView(b.buffer);
    }
  }
  v(x) {
    if (this.n + 5 > this.b.length) this.room(5);
    const b = this.b;
    while (x >= 128) {
      b[this.n++] = (x & 127) | 128;
      x >>>= 7;
    }
    b[this.n++] = x;
  }
  z(d) {
    this.v(((d << 1) ^ (d >> 31)) >>> 0);
  }
  f64(x) {
    this.room(8);
    this.dv.setFloat64(this.n, x, true);
    this.n += 8;
  }
  raw(A) {
    const B = new Uint8Array(A.buffer, A.byteOffset, A.byteLength);
    this.room(B.length);
    this.b.set(B, this.n);
    this.n += B.length;
  }
  done() {
    return this.b.slice(0, this.n);
  }
}
export class Reader {
  constructor(b) {
    this.b = b;
    this.n = 0;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  v() {
    const b = this.b;
    let c = b[this.n++];
    if (c < 128) return c;
    let x = c & 127,
      s = 7;
    do {
      c = b[this.n++];
      x |= (c & 127) << s;
      s += 7;
    } while (c & 128);
    return x >>> 0;
  }
  z() {
    const x = this.v();
    return (x >>> 1) ^ -(x & 1);
  }
  f64() {
    const x = this.dv.getFloat64(this.n, true);
    this.n += 8;
    return x;
  }
  raw(C, n) {
    const len = n * C.BYTES_PER_ELEMENT;
    if (this.n + len > this.b.length) throw new Error('short');
    const o = new C(n);
    new Uint8Array(o.buffer).set(this.b.subarray(this.n, this.n + len));
    this.n += len;
    return o;
  }
  end() {
    if (this.n !== this.b.length) throw new Error('length');
  }
}

const inflate = async (buf) =>
  new Uint8Array(
    await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
  );

const sources = new Map();
const source = (f) => {
  let p = sources.get(f);
  if (!p)
    sources.set(
      f,
      (p = fetch(new URL(f, ROOT)).then((r) => {
        if (!r.ok) throw new Error(f);
        return r.arrayBuffer();
      })),
    );
  return p;
};
export function sourceStamp(list) {
  const h = new Hash('src');
  for (const [f, buf] of list) {
    h.str(f);
    h.bytes(buf, 0, buf.byteLength);
  }
  return hex(h.done());
}

export function parse(B) {
  const U = new Uint32Array(B.buffer, B.byteOffset, 4);
  if (U[0] !== MAGIC) throw new Error('magic');
  const n = U[1],
    hl = U[2],
    head = JSON.parse(new TextDecoder().decode(B.subarray(16, 16 + hl)));
  const t0 = 16 + ((hl + 3) & ~3),
    T = new Uint32Array(B.buffer, B.byteOffset + t0, n * 6),
    base = t0 + n * 24;
  const map = new Map();
  for (let i = 0; i < n; i++) {
    const e = T.subarray(i * 6, i * 6 + 6);
    map.set(hex(e.subarray(0, 4)), B.subarray(base + e[4], base + e[4] + e[5]));
  }
  return { head, map };
}

const listing = new Set(FILES);

const open = new Map();

export function load(file) {
  if (recorder || !web) return Promise.resolve(null);
  let p = open.get(file);
  if (!p)
    open.set(
      file,
      (p = (async () => {
        try {
          if (!listing.has(file)) return null;
          const r = await fetch(new URL(DIR + file + '.bin', ROOT));
          if (!r.ok) return null;
          return parse(await inflate(await r.arrayBuffer())).map;
        } catch (e) {
          return null;
        }
      })()),
    );
  return p;
}
export function unload(file) {
  open.delete(file);
}

export const stats = {};
export function count(name, hit, n = 1) {
  const s = (stats[name] ||= { hit: 0, miss: 0 });
  hit ? (s.hit += n) : (s.miss += n);
}
const CHAN = 'spd-cache-stats';
export function report() {
  if (typeof BroadcastChannel === 'undefined' || typeof document !== 'undefined') return;
  const c = new BroadcastChannel(CHAN);
  c.postMessage(stats);
  c.close();
  for (const k in stats) delete stats[k];
}
let ear = null;
export function listen(on) {
  if (typeof BroadcastChannel === 'undefined') return;
  if (on && !ear) {
    ear = new BroadcastChannel(CHAN);
    ear.onmessage = ({ data }) => {
      for (const k in data) {
        count(k, true, data[k].hit);
        count(k, false, data[k].miss);
      }
    };
  }
  if (!on && ear) {
    ear.close();
    ear = null;
  }
}
export const summary = () =>
  Object.entries(stats)
    .map(([k, s]) => `${k} ${s.hit} hit ${s.miss} miss`)
    .join(', ');

const print = (v) => hex(new Hash('check').any(v).done());

export function through(name, file, map, key, decode, compute, encode) {
  if (recorder) {
    const t = performance.now(),
      out = compute(),
      ms = performance.now() - t;
    try {
      const b = encode(out);
      if (b) {
        if (print(decode(b)) !== print(out)) throw new Error('round trip differs');
        recorder.put(file, hex(key), b, ms);
      }
    } catch (e) {
      console.warn('spd record ' + file + ': ' + e.message);
    }
    return out;
  }
  if (!map) {
    count(name, false);
    return compute();
  }
  const b = map.get(hex(key));
  if (b) {
    try {
      const out = decode(b);
      count(name, true);
      return out;
    } catch (e) {
      /* live */
    }
  }
  count(name, false);
  return compute();
}
