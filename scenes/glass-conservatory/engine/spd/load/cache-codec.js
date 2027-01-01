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
];
const T_UNDEF = 0,
  T_NULL = 1,
  T_FALSE = 2,
  T_TRUE = 3,
  T_INT = 4,
  T_F64 = 5,
  T_F32 = 6,
  T_STR = 7,
  T_ARR = 9,
  T_OBJ = 10,
  T_REF = 11,
  T_TYPED = 12,
  T_MAP = 13,
  T_SET = 14,
  T_NUMS = 15,
  T_BUF = 16,
  T_SHAPE = 17,
  T_VIEW = 18;
const STRIDE = {
  position: 3,
  normal: 3,
  uv: 2,
  color: 4,
  wind: 4,
  extra: 4,
  instances: 16,
  skin: 2,
  bind: 3,
  index: 1,
};

class W {
  constructor(n = 1 << 16) {
    this.b = new Uint8Array(n);
    this.n = 0;
    this.dv = new DataView(this.b.buffer);
  }
  room(k) {
    if (this.n + k > this.b.length) {
      let c = this.b.length * 2;
      while (c < this.n + k) c *= 2;
      const b = new Uint8Array(c);
      b.set(this.b.subarray(0, this.n));
      this.b = b;
      this.dv = new DataView(b.buffer);
    }
  }
  u8(x) {
    if (this.n >= this.b.length) this.room(1);
    this.b[this.n++] = x;
  }
  v(x) {
    this.room(5);
    while (x >= 128) {
      this.b[this.n++] = (x & 127) | 128;
      x >>>= 7;
    }
    this.b[this.n++] = x;
  }
  f64(x) {
    this.room(8);
    this.dv.setFloat64(this.n, x, true);
    this.n += 8;
  }
  f32(x) {
    this.room(4);
    this.dv.setFloat32(this.n, x, true);
    this.n += 4;
  }
  raw(B) {
    this.room(B.length);
    this.b.set(B, this.n);
    this.n += B.length;
  }
  done() {
    return this.b.subarray(0, this.n);
  }
}
class R {
  constructor(b) {
    this.b = b;
    this.n = 0;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8() {
    if (this.n >= this.b.length) throw new Error('short');
    return this.b[this.n++];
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
  f64() {
    const x = this.dv.getFloat64(this.n, true);
    this.n += 8;
    return x;
  }
  f32() {
    const x = this.dv.getFloat32(this.n, true);
    this.n += 4;
    return x;
  }
}

const isInt = (x) => (x | 0) === x && x >= -0x40000000 && x < 0x40000000 && (x !== 0 || 1 / x > 0);
const isF32 = (x) => Math.fround(x) === x;

function packWords(U, stride, float, out, o) {
  const n = U.length,
    prev = new Int32Array(stride);
  let c = 0;
  for (let i = 0; i < n; i++) {
    let v = U[i];
    if (float) v = v < 0 ? v ^ 0x7fffffff : v;
    const d = (v - prev[c]) | 0;
    prev[c] = v;
    if (++c === stride) c = 0;
    const z = (d << 1) ^ (d >> 31);
    out[o + i] = z >>> 24;
    out[o + n + i] = z >>> 16;
    out[o + 2 * n + i] = z >>> 8;
    out[o + 3 * n + i] = z;
  }
}
function unpackWords(B, o, U, stride, float) {
  const n = U.length,
    prev = new Int32Array(stride),
    o1 = o + n,
    o2 = o + 2 * n,
    o3 = o + 3 * n;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const z = (B[o + i] << 24) | (B[o1 + i] << 16) | (B[o2 + i] << 8) | B[o3 + i];
    const v = (prev[c] + ((z >>> 1) ^ -(z & 1))) | 0;
    prev[c] = v;
    if (++c === stride) c = 0;
    U[i] = float && v < 0 ? v ^ 0x7fffffff : v;
  }
}

function packPlanar(U, stride, float, order, out, o) {
  const n = U.length,
    rows = n / stride;
  let k = o;
  for (let c = 0; c < stride; c++) {
    let p = 0,
      q = 0;
    for (let r = 0, i = c; r < rows; r++, i += stride, k++) {
      let v = U[i];
      if (float) v = v < 0 ? v ^ 0x7fffffff : v;
      const d = (v - (order === 2 ? (p + p - q) | 0 : p)) | 0;
      q = p;
      p = v;
      const z = (d << 1) ^ (d >> 31);
      out[k] = z >>> 24;
      out[k + n] = z >>> 16;
      out[k + 2 * n] = z >>> 8;
      out[k + 3 * n] = z;
    }
  }
}
function unpackPlanar(B, o, U, stride, float, order) {
  const n = U.length,
    rows = n / stride,
    o1 = n,
    o2 = 2 * n,
    o3 = 3 * n;
  let k = o;
  for (let c = 0; c < stride; c++) {
    let p = 0,
      q = 0;
    for (let r = 0, i = c; r < rows; r++, i += stride, k++) {
      const z = (B[k] << 24) | (B[k + o1] << 16) | (B[k + o2] << 8) | B[k + o3];
      const v = ((order === 2 ? (p + p - q) | 0 : p) + ((z >>> 1) ^ -(z & 1))) | 0;
      q = p;
      p = v;
      U[i] = float && v < 0 ? v ^ 0x7fffffff : v;
    }
  }
}

function bufferUses(root) {
  const uses = new Map(),
    seen = new Set(),
    todo = [root],
    use = (b) => uses.set(b, (uses.get(b) || 0) + 1);
  while (todo.length) {
    const x = todo.pop();
    if (x === null || typeof x !== 'object' || seen.has(x)) continue;
    seen.add(x);
    if (ArrayBuffer.isView(x)) use(x.buffer);
    else if (x instanceof ArrayBuffer) use(x);
    else if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) if (typeof x[i] === 'object') todo.push(x[i]);
    } else if (x instanceof Map) for (const [k, e] of x) todo.push(k, e);
    else if (x instanceof Set) for (const e of x) todo.push(e);
    else for (const k of Object.keys(x)) todo.push(x[k]);
  }
  return uses;
}

export function encode(root, strides = null) {
  const w = new W(),
    blob = new W(1 << 20),
    ids = new Map(),
    strs = new Map(),
    shapes = new Map(),
    te = new TextEncoder(),
    td = new TextDecoder('utf-8', { ignoreBOM: true }),
    uses = bufferUses(root);
  const str = (s) => {
    const i = strs.get(s);
    if (i !== undefined) {
      w.v(i + 1);
      return;
    }
    strs.set(s, strs.size);
    const b = te.encode(s);
    if (td.decode(b) !== s) throw new Error('unsupported string');
    w.v(0);
    w.v(b.length);
    w.raw(b);
  };
  const typed = (A, hint) => {
    const t = TYPES.indexOf(A.constructor);
    if (t < 0 || !(A.buffer instanceof ArrayBuffer)) throw new Error('unsupported typed array');
    if (A.byteOffset || A.byteLength !== A.buffer.byteLength || uses.get(A.buffer) > 1) {
      w.u8(T_VIEW);
      w.u8(t);
      w.v(A.byteOffset);
      w.v(A.length);
      val(A.buffer);
      return;
    }
    w.u8(T_TYPED);
    w.u8(t);
    w.v(A.length);
    if (A.BYTES_PER_ELEMENT === 4 && A.length >= 16) {
      let st = strides?.get(A) || STRIDE[hint] || 1,
        mode = 1;
      if (Array.isArray(st)) [st, mode] = st;
      if (A.length % st) st = 1;
      w.v(st * 4 + mode);
      blob.room(A.byteLength);
      const U = new Int32Array(A.buffer);
      if (mode) packPlanar(U, st, t === 7, mode, blob.b, blob.n);
      else packWords(U, st, t === 7, blob.b, blob.n);
      blob.n += A.byteLength;
    } else {
      w.v(0);
      blob.raw(new Uint8Array(A.buffer, A.byteOffset, A.byteLength));
    }
  };
  const val = (x, hint) => {
    switch (typeof x) {
      case 'undefined':
        return w.u8(T_UNDEF);
      case 'boolean':
        return w.u8(x ? T_TRUE : T_FALSE);
      case 'number':
        if (isInt(x)) {
          w.u8(T_INT);
          return w.v(((x << 1) ^ (x >> 31)) >>> 0);
        }
        if (isF32(x)) {
          w.u8(T_F32);
          return w.f32(x);
        }
        w.u8(T_F64);
        return w.f64(x);
      case 'string':
        w.u8(T_STR);
        return str(x);
      case 'object':
        break;
      default:
        throw new Error('unsupported ' + typeof x);
    }
    if (x === null) return w.u8(T_NULL);
    const id = ids.get(x);
    if (id !== undefined) {
      w.u8(T_REF);
      return w.v(id);
    }
    ids.set(x, ids.size);
    if (ArrayBuffer.isView(x)) return typed(x, hint);
    if (Array.isArray(x)) {
      const n = x.length;
      for (let i = 0; i < n; i++) if (!(i in x)) throw new Error('sparse array');
      if (n > 8) {
        let all = true,
          f = true;
        for (let i = 0; i < n; i++) {
          const e = x[i];
          if (typeof e !== 'number') {
            all = false;
            break;
          }
          if (f && !isF32(e)) f = false;
        }
        if (all) {
          w.u8(T_NUMS);
          w.u8(f ? 1 : 0);
          w.v(n);
          const A = f ? Float32Array.from(x) : Float64Array.from(x);
          blob.raw(new Uint8Array(A.buffer));
          return;
        }
      }
      w.u8(T_ARR);
      w.v(n);
      for (let i = 0; i < n; i++) val(x[i], hint);
      return;
    }
    if (x instanceof Map) {
      w.u8(T_MAP);
      w.v(x.size);
      for (const [k, e] of x) {
        val(k);
        val(e);
      }
      return;
    }
    if (x instanceof Set) {
      w.u8(T_SET);
      w.v(x.size);
      for (const e of x) val(e);
      return;
    }
    if (x instanceof ArrayBuffer) {
      w.u8(T_BUF);
      w.v(x.byteLength);
      blob.raw(new Uint8Array(x));
      return;
    }
    const pr = Object.getPrototypeOf(x);
    if (pr !== Object.prototype) throw new Error('unsupported object');
    const ks = Object.keys(x),
      sig = JSON.stringify(ks);
    if (ks.includes('__proto__')) throw new Error('unsupported key');
    let s = shapes.get(sig);
    if (s === undefined) {
      shapes.set(sig, (s = shapes.size));
      w.u8(T_SHAPE);
      w.v(ks.length);
      for (const k of ks) str(k);
    } else {
      w.u8(T_OBJ);
      w.v(s);
    }
    for (const k of ks) val(x[k], k);
  };
  val(root, '');
  const head = w.done(),
    body = blob.done(),
    out = new Uint8Array(4 + head.length + body.length);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  out.set(body, 4 + head.length);
  return out;
}

export function decode(B) {
  const hl = new DataView(B.buffer, B.byteOffset, 4).getUint32(0, true);
  const r = new R(B.subarray(4, 4 + hl)),
    blob = B.subarray(4 + hl),
    ids = [],
    strs = [],
    shapes = [],
    td = new TextDecoder('utf-8', { ignoreBOM: true });
  let o = 0;
  const take = (n) => {
    if (o + n > blob.length) throw new Error('short');
    const s = blob.subarray(o, o + n);
    o += n;
    return s;
  };
  const str = () => {
    const i = r.v();
    if (i) return strs[i - 1];
    const n = r.v(),
      s = td.decode(r.b.subarray(r.n, r.n + n));
    r.n += n;
    strs.push(s);
    return s;
  };
  const copy = (C, n) => {
    const A = new C(n);
    new Uint8Array(A.buffer).set(take(A.byteLength));
    return A;
  };
  const val = () => {
    switch (r.u8()) {
      case T_UNDEF:
        return undefined;
      case T_NULL:
        return null;
      case T_FALSE:
        return false;
      case T_TRUE:
        return true;
      case T_INT: {
        const x = r.v();
        return (x >>> 1) ^ -(x & 1);
      }
      case T_F64:
        return r.f64();
      case T_F32:
        return r.f32();
      case T_STR:
        return str();
      case T_REF: {
        const i = r.v();
        if (!(i < ids.length)) throw new Error('ref');
        return ids[i];
      }
      case T_TYPED: {
        const C = TYPES[r.u8()],
          n = r.v(),
          sm = r.v(),
          st = sm >>> 2,
          mode = sm & 3;
        let A;
        if (!C || n * C.BYTES_PER_ELEMENT > blob.length - o) throw new Error('short');
        if (st) {
          A = new C(n);
          if (o + n * 4 > blob.length || n % st) throw new Error('short');
          if (mode) unpackPlanar(blob, o, new Int32Array(A.buffer), st, C === Float32Array, mode);
          else unpackWords(blob, o, new Int32Array(A.buffer), st, C === Float32Array);
          o += n * 4;
        } else A = copy(C, n);
        ids.push(A);
        return A;
      }
      case T_VIEW: {
        const C = TYPES[r.u8()],
          off = r.v(),
          n = r.v(),
          at = ids.length;
        ids.push(null);
        return (ids[at] = new C(val(), off, n));
      }
      case T_NUMS: {
        const f = r.u8(),
          n = r.v(),
          A = Array.from(copy(f ? Float32Array : Float64Array, n));
        ids.push(A);
        return A;
      }
      case T_ARR: {
        const n = r.v(),
          A = new Array(n);
        ids.push(A);
        for (let i = 0; i < n; i++) A[i] = val();
        return A;
      }
      case T_MAP: {
        const n = r.v(),
          M = new Map();
        ids.push(M);
        for (let i = 0; i < n; i++) {
          const k = val();
          M.set(k, val());
        }
        return M;
      }
      case T_SET: {
        const n = r.v(),
          S = new Set();
        ids.push(S);
        for (let i = 0; i < n; i++) S.add(val());
        return S;
      }
      case T_BUF: {
        const A = copy(Uint8Array, r.v()).buffer;
        ids.push(A);
        return A;
      }
      case T_SHAPE: {
        const n = r.v(),
          ks = [];
        for (let i = 0; i < n; i++) ks.push(str());
        shapes.push(ks);
        return obj(ks);
      }
      case T_OBJ: {
        const ks = shapes[r.v()];
        if (!ks) throw new Error('shape');
        return obj(ks);
      }
    }
    throw new Error('bad tag');
  };
  const obj = (ks) => {
    const x = {};
    ids.push(x);
    for (let i = 0; i < ks.length; i++) x[ks[i]] = val();
    return x;
  };
  const out = val();
  if (r.n !== hl || o !== blob.length) throw new Error('length');
  return out;
}

export function same(a, b, seen = new Map()) {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b);
  if (seen.has(a)) return seen.get(a) === b;
  seen.set(a, b);
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const bytes = (x, y) => {
    const p = new Uint8Array(x),
      q = new Uint8Array(y);
    if (p.length !== q.length) return false;
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
    return true;
  };
  if (ArrayBuffer.isView(a))
    return a.length === b.length && a.byteOffset === b.byteOffset && same(a.buffer, b.buffer, seen);
  if (a instanceof ArrayBuffer) return bytes(a, b);
  if (a instanceof Map || a instanceof Set) return a.size === b.size && same([...a], [...b], seen);
  if (Array.isArray(a) && a.length !== b.length) return false;
  const ka = Object.keys(a),
    kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i] || !same(a[ka[i]], b[ka[i]], seen)) return false;
  return true;
}
