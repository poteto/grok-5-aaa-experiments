import { Clip } from './timeline.js';

const MAGIC = [0x46, 0x43, 0x4c, 0x50],
  VERSION = 1;
const TYPES = [
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
  BigInt64Array,
  BigUint64Array,
];
const enc = new TextEncoder(),
  dec = new TextDecoder();
const f64 = new Float64Array(1),
  f64b = new Uint8Array(f64.buffer);

class Out {
  constructor() {
    this.b = new Uint8Array(1 << 16);
    this.n = 0;
    this.str = new Map();
  }
  need(k) {
    if (this.n + k > this.b.length) {
      const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
      b.set(this.b.subarray(0, this.n));
      this.b = b;
    }
  }
  u8(v) {
    this.need(1);
    this.b[this.n++] = v;
  }
  uv(v) {
    this.need(10);
    while (v >= 128) {
      this.b[this.n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    this.b[this.n++] = v;
  }
  sv(v) {
    this.uv(v < 0 ? -2 * v - 1 : 2 * v);
  }
  d(v) {
    f64[0] = v;
    this.bytes(f64b);
  }
  bytes(a) {
    this.need(a.length);
    this.b.set(a, this.n);
    this.n += a.length;
  }
  s(v) {
    const i = this.str.get(v);
    if (i !== undefined) return this.uv(i + 1);
    this.str.set(v, this.str.size);
    const b = enc.encode(v);
    this.uv(0);
    this.uv(b.length);
    this.bytes(b);
  }
  done() {
    return this.b.slice(0, this.n);
  }
}
class In {
  constructor(b) {
    this.b = b;
    this.n = 0;
    this.str = [];
  }
  u8() {
    if (this.n >= this.b.length) throw new Error('decodeClip: truncated');
    return this.b[this.n++];
  }
  uv() {
    let v = 0,
      m = 1,
      c;
    do {
      c = this.u8();
      v += (c & 127) * m;
      m *= 128;
      if (m > 2 ** 63) throw new Error('decodeClip: bad varint');
    } while (c & 128);
    return v;
  }
  len() {
    const v = this.uv();
    if (v > 1 << 28) throw new Error('decodeClip: bad length');
    return v;
  }
  sv() {
    const v = this.uv();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  d() {
    if (this.n + 8 > this.b.length) throw new Error('decodeClip: truncated');
    f64b.set(this.b.subarray(this.n, this.n + 8));
    this.n += 8;
    return f64[0];
  }
  bytes(k) {
    if (this.n + k > this.b.length) throw new Error('decodeClip: truncated');
    this.n += k;
    return this.b.subarray(this.n - k, this.n);
  }
  s() {
    const i = this.uv();
    if (i) return this.str[i - 1];
    const v = dec.decode(this.bytes(this.len()));
    this.str.push(v);
    return v;
  }
}

function shuffle(o, a) {
  const e = a.BYTES_PER_ELEMENT,
    b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
    n = a.length;
  if (e === 1) return o.bytes(b);
  o.need(b.length);
  let p = o.n;
  for (let k = 0; k < e; k++) for (let i = 0; i < n; i++) o.b[p++] = b[i * e + k];
  o.n = p;
}
function unshuffle(r, a) {
  const e = a.BYTES_PER_ELEMENT,
    b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
    s = r.bytes(a.byteLength),
    n = a.length;
  if (e === 1) return b.set(s);
  let p = 0;
  for (let k = 0; k < e; k++) for (let i = 0; i < n; i++) b[i * e + k] = s[p++];
}

const MAXQ = 2 ** 40;
function writeInts(o, q, n) {
  let c1 = 0,
    c2 = 0;
  const cost = (v) => {
    v = Math.abs(v);
    return v < 64 ? 1 : v < 8192 ? 2 : v < 1048576 ? 3 : 5;
  };
  for (let i = 1; i < n; i++) {
    c1 += cost(q[i] - q[i - 1]);
    c2 += cost(i > 1 ? q[i] - 2 * q[i - 1] + q[i - 2] : 0);
  }
  const ord = c2 < c1 * 0.95 ? 2 : 1;
  o.u8(ord);
  o.sv(q[0]);
  const dl = (i) => (ord === 1 ? q[i] - q[i - 1] : i === 1 ? q[1] - q[0] : q[i] - 2 * q[i - 1] + q[i - 2]);
  for (let i = 1; i < n;) {
    const v = dl(i++);
    if (v === 0) {
      let k = 1;
      while (i < n && dl(i) === 0) {
        k++;
        i++;
      }
      o.uv(0);
      o.uv(k);
    } else o.sv(v);
  }
}
function readInts(r, ord, n) {
  const q = new Float64Array(n);
  q[0] = r.sv();
  let run = 0;
  for (let i = 1; i < n; i++) {
    let v = 0;
    if (run) run--;
    else {
      v = r.sv();
      if (v === 0) run = r.len() - 1;
    }
    q[i] = ord === 1 || i === 1 ? q[i - 1] + v : 2 * q[i - 1] - q[i - 2] + v;
  }
  return q;
}
function quantizable(get, n, step) {
  if (!(step > 0)) return false;
  for (let i = 0; i < n; i++) {
    const v = get(i) / step;
    if (!(Math.abs(v) < MAXQ)) return false;
  }
  return true;
}
function writeTable(o, d, w, tol) {
  o.uv(w);
  o.uv(d.length);
  if (!w || !d.length || d.length % w) {
    shuffle(o, d);
    return;
  }
  const n = d.length / w,
    q = new Float64Array(n);
  for (let k = 0; k < w; k++) {
    let same = true;
    for (let i = 1; i < n && same; i++) if (!Object.is(d[i * w + k], d[k])) same = false;
    if (same) {
      o.u8(0);
      o.d(d[k]);
      continue;
    }
    const t = tol(k);
    let step = 1.9 * t;
    if (step > 0) {
      let ints = true;
      for (let i = 0; i < n && ints; i++) ints = Number.isInteger(d[i * w + k]);
      if (ints) step = 1;
    }
    let amax = 0;
    for (let i = 0; i < n; i++) amax = Math.max(amax, Math.abs(d[i * w + k]));
    if (!quantizable((i) => d[i * w + k], n, step) || (t > 0 && amax * 6e-8 > 0.05 * t)) {
      o.u8(3);
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = d[i * w + k];
      shuffle(o, c);
      continue;
    }
    for (let i = 0; i < n; i++) q[i] = Math.round(d[i * w + k] / step);
    o.u8(1);
    o.d(step);
    writeInts(o, q, n);
  }
}
function readTable(r) {
  const w = r.len(),
    L = r.len();
  if (w > r.b.length) throw new Error('decodeClip: bad length');
  const d = new Float32Array(L);
  if (!w || !L || L % w) {
    unshuffle(r, d);
    return d;
  }
  const n = L / w;
  for (let k = 0; k < w; k++) {
    const m = r.u8();
    if (m === 0) {
      const v = r.d();
      for (let i = 0; i < n; i++) d[i * w + k] = v;
    } else if (m === 3) {
      const c = new Float32Array(n);
      unshuffle(r, c);
      for (let i = 0; i < n; i++) d[i * w + k] = c[i];
    } else {
      const step = r.d(),
        q = readInts(r, r.u8(), n);
      for (let i = 0; i < n; i++) d[i * w + k] = q[i] * step;
    }
  }
  return d;
}

const TAG = {
  undef: 0,
  null: 1,
  f: 2,
  t: 3,
  int: 4,
  num: 5,
  str: 6,
  arr: 7,
  obj: 8,
  typed: 9,
  map: 10,
  set: 11,
  buf: 12,
  table: 13,
};
function writeVal(o, v, depth = 0, lay = null) {
  if (depth > 200) throw new Error('encodeClip: value nested too deeply or cyclic');
  switch (typeof v) {
    case 'undefined':
      return o.u8(TAG.undef);
    case 'boolean':
      return o.u8(v ? TAG.t : TAG.f);
    case 'number':
      if (Number.isSafeInteger(v) && !Object.is(v, -0)) {
        o.u8(TAG.int);
        return o.sv(v);
      }
      o.u8(TAG.num);
      return o.d(v);
    case 'string':
      o.u8(TAG.str);
      return o.s(v);
    case 'object':
      break;
    default:
      throw new Error('encodeClip: cannot store a ' + typeof v);
  }
  if (v === null) return o.u8(TAG.null);
  if (Array.isArray(v)) {
    o.u8(TAG.arr);
    o.uv(v.length);
    for (let i = 0; i < v.length; i++) writeVal(o, v[i], depth + 1);
    return;
  }
  if (ArrayBuffer.isView(v)) {
    const t = TYPES.indexOf(v.constructor);
    if (t < 0) throw new Error('encodeClip: unsupported view');
    if (lay && v instanceof Float32Array && lay.w > 0) {
      o.u8(TAG.table);
      return writeTable(o, v, lay.w, lay.tol);
    }
    o.u8(TAG.typed);
    o.u8(t);
    o.uv(v.length);
    return shuffle(o, v);
  }
  if (v instanceof ArrayBuffer) {
    o.u8(TAG.buf);
    o.uv(v.byteLength);
    return o.bytes(new Uint8Array(v));
  }
  if (v instanceof Map) {
    o.u8(TAG.map);
    o.uv(v.size);
    for (const [k, x] of v) {
      writeVal(o, k, depth + 1);
      writeVal(o, x, depth + 1);
    }
    return;
  }
  if (v instanceof Set) {
    o.u8(TAG.set);
    o.uv(v.size);
    for (const x of v) writeVal(o, x, depth + 1);
    return;
  }
  const keys = Object.keys(v).filter((k) => typeof v[k] !== 'function');
  o.u8(TAG.obj);
  o.uv(keys.length);
  for (const k of keys) {
    o.s(k);
    writeVal(o, v[k], depth + 1, lay && lay.child ? lay.child[k] : null);
  }
}
function readVal(r, depth = 0) {
  if (depth > 200) throw new Error('decodeClip: too deep');
  const t = r.u8();
  switch (t) {
    case TAG.undef:
      return undefined;
    case TAG.null:
      return null;
    case TAG.f:
      return false;
    case TAG.t:
      return true;
    case TAG.int:
      return r.sv();
    case TAG.num:
      return r.d();
    case TAG.str:
      return r.s();
    case TAG.arr: {
      const n = r.len();
      if (n > r.b.length) throw new Error('decodeClip: bad length');
      const a = new Array(n);
      for (let i = 0; i < n; i++) a[i] = readVal(r, depth + 1);
      return a;
    }
    case TAG.obj: {
      const n = r.len(),
        o = {};
      for (let i = 0; i < n; i++) {
        const k = r.s(),
          v = readVal(r, depth + 1);
        if (k === '__proto__')
          Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
        else o[k] = v;
      }
      return o;
    }
    case TAG.typed: {
      const C = TYPES[r.u8()];
      if (!C) throw new Error('decodeClip: bad type');
      const n = r.len();
      if (n * C.BYTES_PER_ELEMENT > r.b.length) throw new Error('decodeClip: bad length');
      const a = new C(n);
      unshuffle(r, a);
      return a;
    }
    case TAG.table:
      return readTable(r);
    case TAG.buf:
      return r.bytes(r.len()).slice().buffer;
    case TAG.map: {
      const n = r.len(),
        m = new Map();
      for (let i = 0; i < n; i++) m.set(readVal(r, depth + 1), readVal(r, depth + 1));
      return m;
    }
    case TAG.set: {
      const n = r.len(),
        s = new Set();
      for (let i = 0; i < n; i++) s.add(readVal(r, depth + 1));
      return s;
    }
  }
  throw new Error('decodeClip: bad tag ' + t);
}

function autoTol(d) {
  let lo = Infinity,
    hi = -Infinity;
  for (const v of d)
    if (Number.isFinite(v)) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  const span = hi - lo;
  if (!(span > 0)) return 1e-4;
  return Math.min(1e-4, span * 1e-3);
}
function tolFor(name, c, opt) {
  if (opt === 0) return () => 0;
  let t = c.tol ?? c.opts?.tol ?? c.meta?.tol;
  if (t === undefined)
    t = typeof opt === 'function' ? opt(name, c) : opt && typeof opt === 'object' ? (opt[name] ?? opt['*']) : opt;
  if (t === undefined) t = autoTol(c.data);
  return typeof t === 'number' ? () => t : (k) => t[k] ?? 0;
}

function probeLayout(D) {
  if (!D || !D.cOff || !D.bodies) return null;
  const nb = D.bodies.length;
  let m = 0;
  for (let b = 0; b < nb; b++) m = Math.max(m, D.body[b * 22] || 0);
  const F = Math.max(1e-4, m * 9.81 * 2e-4);
  const bt = [
    0,
    5e-5,
    5e-5,
    5e-5,
    5e-5,
    5e-5,
    5e-5,
    F / 10,
    F / 10,
    F / 10,
    F,
    F,
    F,
    F,
    F,
    F,
    1e-3,
    1e-3,
    1e-3,
    F / 5,
    F / 5,
    F / 5,
  ];
  const ct = [1e-4, 1e-4, 1e-4, 2e-3, 2e-3, 2e-3, F * 5, F * 5, F * 5, 1e-6, 5, 1e-4, 5e-5, 2e-4, 2e-3, F * 5];
  return {
    child: {
      body: { w: 22 * nb, tol: (k) => bt[k % 22] },
      cVal: { w: 16, tol: (k) => ct[k] },
      col: { w: 8 * D.colliders.length, tol: () => 2e-4 },
      ground: { child: { h: { w: 1, tol: () => 2e-4 } } },
    },
  };
}

function writeGround(o, H, tol) {
  if (!H) return o.u8(0);
  const { keys, start, kt, kz, kl, ...head } = H;
  o.u8(1);
  writeVal(o, head);
  o.uv(keys.length);
  o.d(Math.max(0, tol) * 1.9);
  const step = Math.max(0, tol) * 1.9,
    pz = new Map(),
    pl = new Map();
  let last = 0;
  for (const K of keys) {
    const { t, idx, zp, loose, ...rest } = K;
    o.d(t);
    o.uv(idx.length);
    if (Object.keys(rest).length) writeVal(o, rest);
    else o.u8(TAG.undef);
    for (let q = 0; q < idx.length; q++) {
      o.sv(idx[q] - last);
      last = idx[q];
    }
    for (const [a, P] of [
      [zp, pz],
      [loose, pl],
    ]) {
      if (step > 0 && quantizable((q) => a[q], a.length, step)) {
        o.u8(1);
        for (let q = 0; q < a.length; q++) {
          const v = Math.round(a[q] / step);
          o.sv(v - (P.get(idx[q]) || 0));
          P.set(idx[q], v);
        }
      } else {
        o.u8(0);
        shuffle(o, a instanceof Float32Array ? a : Float32Array.from(a));
      }
    }
  }
}
function readGround(r) {
  if (!r.u8()) return null;
  const H = readVal(r),
    n = r.len(),
    step = r.d(),
    pz = new Map(),
    pl = new Map();
  H.keys = [];
  let last = 0;
  for (let i = 0; i < n; i++) {
    const t = r.d(),
      m = r.len(),
      rest = readVal(r, 0) || {},
      idx = new Int32Array(m),
      zp = new Float32Array(m),
      loose = new Float32Array(m);
    for (let q = 0; q < m; q++) idx[q] = last += r.sv();
    for (const [a, P] of [
      [zp, pz],
      [loose, pl],
    ]) {
      if (r.u8())
        for (let q = 0; q < m; q++) {
          const v = (P.get(idx[q]) || 0) + r.sv();
          P.set(idx[q], v);
          a[q] = v * step;
        }
      else unshuffle(r, a);
    }
    H.keys.push({ t, idx, zp, loose, ...rest });
  }
  return H;
}

export function encodeClip(clip, opts = {}) {
  const o = new Out();
  o.bytes(Uint8Array.from([...MAGIC, VERSION]));
  const exact = opts.tolerance === 0;
  const { channels, events, ground, probe, meta, extra, ...head } = clip;
  writeVal(o, head);
  const names = Object.keys(channels || {});
  o.uv(names.length);
  for (const name of names) {
    const { data, ...c } = channels[name];
    o.s(name);
    writeVal(o, c);
    writeTable(
      o,
      data instanceof Float32Array ? data : Float32Array.from(data),
      c.width,
      tolFor(name, channels[name], opts.tolerance),
    );
  }
  writeVal(o, events || []);
  writeVal(o, probe ?? []);
  writeVal(o, meta || {});
  writeGround(o, ground, opts.groundTolerance ?? (exact ? 0 : 0.00025));
  const lay = { child: {} };
  if ((opts.probeLossy ?? !exact) && extra?.probe) lay.child.probe = probeLayout(extra.probe);
  for (const s in opts.extraLayout || {}) {
    const ch = {};
    for (const f in opts.extraLayout[s]) {
      const L = opts.extraLayout[s][f];
      ch[f] = { w: L.width || 1, tol: typeof L.tol === 'number' ? () => L.tol : (k) => L.tol[k] };
    }
    lay.child[s] = { child: ch };
  }
  writeVal(o, extra || {}, 0, lay);
  return o.done();
}

const u8of = (b) =>
  b instanceof Uint8Array
    ? b
    : ArrayBuffer.isView(b)
      ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
      : new Uint8Array(b);
const isGzip = (b) => b[0] === 0x1f && b[1] === 0x8b;
export function decodeClip(bytes) {
  const b = u8of(bytes);
  if (isGzip(b)) throw new Error('decodeClip: gzipped bytes need `await unpackClip(bytes)`');
  if (MAGIC.some((m, i) => b[i] !== m)) throw new Error('decodeClip: not a clip');
  if (b[4] !== VERSION) throw new Error('decodeClip: unsupported version ' + b[4]);
  const r = new In(b);
  r.n = 5;
  const clip = Object.assign(new Clip(), readVal(r));
  const n = r.len();
  clip.channels = {};
  for (let i = 0; i < n; i++) {
    const name = r.s(),
      c = readVal(r);
    clip.channels[name] = { ...c, data: readTable(r) };
  }
  clip.events = readVal(r);
  clip.probe = readVal(r);
  clip.meta = readVal(r);
  clip.ground = readGround(r);
  clip.extra = readVal(r);
  return clip;
}

async function through(b, stream) {
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(stream)).arrayBuffer());
}

export async function packClip(clip, opts = {}) {
  const b = encodeClip(clip, opts);
  return opts.gzip === false || typeof CompressionStream === 'undefined'
    ? b
    : through(b, new CompressionStream('gzip'));
}
export async function unpackClip(bytes) {
  const b = u8of(bytes);
  return decodeClip(isGzip(b) ? await through(b, new DecompressionStream('gzip')) : b);
}

export function rawSize(v) {
  if (ArrayBuffer.isView(v)) return v.byteLength;
  if (Array.isArray(v)) return v.reduce((s, x) => s + rawSize(x), 0);
  if (v && typeof v === 'object')
    return Object.keys(v).reduce(
      (s, k) => s + (v.keys && ['start', 'kt', 'kz', 'kl'].includes(k) ? 0 : rawSize(v[k])),
      0,
    );
  return typeof v === 'number' ? 8 : typeof v === 'string' ? v.length : 0;
}
