const TA = {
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
  ...(globalThis.Float16Array ? { Float16Array: globalThis.Float16Array } : {}),
};

let ROOT = null;
const MARK = '\u0001vk/';
export const setRoot = (r) => {
  ROOT = r;
};
const norm = (s) => (ROOT && s.length > ROOT.length && s.startsWith(ROOT) ? MARK + s.slice(ROOT.length) : s);
const denorm = (s) => (ROOT && s.charCodeAt(0) === 1 && s.startsWith(MARK) ? ROOT + s.slice(MARK.length) : s);
const tname = (v) => Object.prototype.toString.call(v).slice(8, -1);

export class Unsupported extends Error {}

function walk(root, put, ext) {
  const seen = new Map();
  let nid = 0;
  const ref = (v, make) => {
    if (seen.has(v)) return { r: seen.get(v) };
    const id = nid++;
    seen.set(v, id);
    const o = make();
    o.i = id;
    return o;
  };
  const buf = (b) => ref(b, () => ({ b: put(new Uint8Array(b), b) }));
  const go = (v) => {
    const t = typeof v;
    if (t === 'string') return norm(v);
    if (v === null || t === 'boolean') return v;
    if (t === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { n: Object.is(v, -0) ? '-0' : String(v) };
    if (t === 'undefined') return { u: 1 };
    if (t !== 'object') throw new Unsupported(t);
    const x = ext?.(v);
    if (x !== undefined) return { x };
    if (v instanceof ArrayBuffer) return buf(v);
    if (ArrayBuffer.isView(v)) {
      const n = tname(v);
      if (!TA[n] || !(v.buffer instanceof ArrayBuffer)) throw new Unsupported(n);
      return ref(v, () => ({ t: n, of: buf(v.buffer), o: v.byteOffset, l: v.length }));
    }
    if (Array.isArray(v))
      return ref(v, () => {
        const a = [];
        for (let i = 0; i < v.length; i++) a.push(go(v[i]));
        return { a };
      });
    if (v instanceof Map) return ref(v, () => ({ m: [...v].map(([k, w]) => [go(k), go(w)]) }));
    if (v instanceof Set) return ref(v, () => ({ s: [...v].map(go) }));
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) throw new Unsupported(tname(v));
    return ref(v, () => {
      const o = [];
      for (const k of Object.keys(v)) o.push(k, go(v[k]));
      return { o };
    });
  };
  return go(root);
}

export function hashValue(v, ext) {
  let a = 0x811c9dc5 | 0,
    b = 0x2545f491 | 0;
  const f = new Float64Array(1),
    w2 = new Int32Array(f.buffer);
  const mix = (w) => {
    a = Math.imul(a ^ w, 16777619);
    b = Math.imul((b + w) | 0, 0x5bd1e995);
    b ^= b >>> 15;
  };
  const str = (s) => {
    mix(s.length);
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  };
  const bytes = (buf, o, l) => {
    mix(l);
    let i = 0;
    if ((o & 3) === 0) {
      const w = new Int32Array(buf, o, l >> 2);
      for (let k = 0; k < w.length; k++) mix(w[k]);
      i = w.length * 4;
    }
    if (i < l) {
      const u = new Uint8Array(buf, o, l);
      for (; i < l; i++) mix(u[i]);
    }
  };
  const go = (v, d) => {
    if (d > 64) throw new Unsupported('deep');
    switch (typeof v) {
      case 'number':
        f[0] = v;
        mix(w2[0]);
        mix(w2[1]);
        return;
      case 'string':
        mix(11);
        str(norm(v));
        return;
      case 'boolean':
        mix(v ? 13 : 17);
        return;
      case 'undefined':
        mix(19);
        return;
      case 'object':
        break;
      default:
        throw new Unsupported(typeof v);
    }
    if (v === null) {
      mix(23);
      return;
    }
    if (Array.isArray(v)) {
      mix(29);
      mix(v.length);
      for (let i = 0; i < v.length; i++) go(v[i], d + 1);
      return;
    }
    const x = ext?.(v);
    if (x !== undefined) {
      mix(31);
      str(String(x));
      return;
    }
    if (v instanceof ArrayBuffer) {
      mix(37);
      bytes(v, 0, v.byteLength);
      return;
    }
    if (ArrayBuffer.isView(v)) {
      str(tname(v));
      bytes(v.buffer, v.byteOffset, v.byteLength);
      return;
    }
    if (v instanceof Map) {
      mix(41);
      for (const [k, w] of v) {
        go(k, d + 1);
        go(w, d + 1);
      }
      return;
    }
    if (v instanceof Set) {
      mix(43);
      for (const w of v) go(w, d + 1);
      return;
    }
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) throw new Unsupported(tname(v));
    mix(47);
    for (const k of Object.keys(v)) {
      str(k);
      go(v[k], d + 1);
    }
  };
  go(v, 0);
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const hashBytes = (u) => {
  let a = 0x811c9dc5 | 0,
    b = 7;
  for (let i = 0; i < u.length; i++) {
    a = Math.imul(a ^ u[i], 16777619);
    b = (Math.imul(b, 31) + u[i]) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

export function planes(u, w, s) {
  const n = Math.floor(u.length / w),
    o = new Uint8Array(u.length);
  const get =
    w === 4
      ? (i) => (u[i * 4] | (u[i * 4 + 1] << 8) | (u[i * 4 + 2] << 16) | (u[i * 4 + 3] << 24)) >>> 0
      : w === 2
        ? (i) => u[i * 2] | (u[i * 2 + 1] << 8)
        : (i) => u[i];
  for (let i = 0; i < n; i++) {
    const v = s && i >= s ? (get(i) - get(i - s)) >>> 0 : get(i);
    for (let p = 0; p < w; p++) o[p * n + i] = v >>> (p * 8);
  }
  o.set(u.subarray(n * w), n * w);
  return o;
}
function unplanes(u, w, s) {
  const n = Math.floor(u.length / w),
    o = new Uint8Array(u.length);
  const A = w === 4 ? new Uint32Array(o.buffer, 0, n) : w === 2 ? new Uint16Array(o.buffer, 0, n) : o;
  for (let i = 0; i < n; i++) {
    let v = u[i];
    for (let p = 1; p < w; p++) v |= u[p * n + i] << (p * 8);
    A[i] = s && i >= s ? v + A[i - s] : v;
  }
  o.set(u.subarray(n * w), n * w);
  return o;
}

export function encode(v, { ext, choose } = {}) {
  const parts = [];
  let off = 0;
  const sk = walk(
    v,
    (u) => {
      const [w, s] = choose && u.length >= 64 ? choose(u) : [0, 0];
      const e = w ? planes(u, w, s) : u;
      parts.push(e);
      const r = [off, u.length, w, s];
      off += u.length;
      return r;
    },
    ext,
  );
  const h = new TextEncoder().encode(JSON.stringify(sk)),
    out = new Uint8Array(4 + h.length + off);
  new DataView(out.buffer).setUint32(0, h.length, true);
  out.set(h, 4);
  let p = 4 + h.length;
  for (const e of parts) {
    out.set(e, p);
    p += e.length;
  }
  return out;
}
export function decode(u, ext) {
  const hl = new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true),
    sk = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))),
    D = u.subarray(4 + hl),
    ids = [];
  const go = (v) => {
    if (typeof v === 'string') return denorm(v);
    if (v === null || typeof v !== 'object') return v;
    if ('r' in v) return ids[v.r];
    if ('n' in v) return Number(v.n);
    if ('u' in v) return undefined;
    if ('x' in v) return ext(v.x);
    if ('b' in v) {
      const [o, l, w, s] = v.b,
        e = D.subarray(o, o + l);
      return (ids[v.i] = (w ? unplanes(e, w, s) : e.slice()).buffer);
    }
    if ('t' in v) return (ids[v.i] = new TA[v.t](go(v.of), v.o, v.l));
    if ('a' in v) {
      const a = (ids[v.i] = []);
      for (const x of v.a) a.push(go(x));
      return a;
    }
    if ('m' in v) {
      const m = (ids[v.i] = new Map());
      for (const [k, x] of v.m) m.set(go(k), go(x));
      return m;
    }
    if ('s' in v) {
      const m = (ids[v.i] = new Set());
      for (const x of v.s) m.add(go(x));
      return m;
    }
    const o = (ids[v.i] = {});
    for (let i = 0; i < v.o.length; i += 2) {
      if (v.o[i] === '__proto__')
        Object.defineProperty(o, '__proto__', {
          value: go(v.o[i + 1]),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      else o[v.o[i]] = go(v.o[i + 1]);
    }
    return o;
  };
  return go(sk);
}
export function sizeOf(v, seen = new Set()) {
  if (typeof v === 'string') return v.length;
  if (!v || typeof v !== 'object') return 4;
  if (seen.has(v)) return 0;
  seen.add(v);
  if (v instanceof ArrayBuffer) return v.byteLength;
  if (ArrayBuffer.isView(v)) return sizeOf(v.buffer, seen);
  let s = 8;
  const it = v instanceof Map ? v.values() : v instanceof Set ? v : Object.values(v);
  for (const x of it) s += sizeOf(x, seen);
  return s;
}

export function pack(meta, parts) {
  const idx = {};
  let off = 0;
  for (const k in parts) {
    idx[k] = [off, parts[k].length];
    off += parts[k].length;
  }
  const h = new TextEncoder().encode(JSON.stringify({ meta, parts: idx })),
    out = new Uint8Array(4 + h.length + off);
  new DataView(out.buffer).setUint32(0, h.length, true);
  out.set(h, 4);
  let p = 4 + h.length;
  for (const k in parts) {
    out.set(parts[k], p);
    p += parts[k].length;
  }
  return out;
}
export function unpack(u) {
  const hl = new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))),
    D = u.subarray(4 + hl);
  const o = { meta: H.meta };
  for (const k in H.parts) o[k] = D.subarray(H.parts[k][0], H.parts[k][0] + H.parts[k][1]);
  return o;
}

export function mathProbe() {
  const f = new Float64Array(64);
  for (let i = 0; i < 64; i++) {
    const x = 0.1 + i * 0.731;
    f[i] =
      Math.sin(x) +
      Math.cos(x * 1.3) +
      Math.exp(x * 0.1) +
      Math.log(x) +
      Math.pow(x, 1.7) +
      Math.atan2(x, 3 - x) +
      Math.tanh(x * 0.2) +
      Math.hypot(x, x * 0.3);
  }
  return hashBytes(new Uint8Array(f.buffer));
}

export function faithful(v, seen = new Set()) {
  if (!v || typeof v !== 'object' || seen.has(v)) return true;
  seen.add(v);
  if (v instanceof ArrayBuffer) return true;
  if (ArrayBuffer.isView(v)) return Object.getPrototypeOf(v) === globalThis[tname(v)]?.prototype;
  if (Array.isArray(v)) {
    if (Object.getPrototypeOf(v) !== Array.prototype) return false;
    if (v.length < 4096) {
      const K = Object.keys(v);
      if (K.length && !(+K[K.length - 1] < v.length)) return false;
    }
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (x && typeof x === 'object' && !faithful(x, seen)) return false;
    }
    return true;
  }
  if (v instanceof Map) {
    for (const [k, x] of v) if (!faithful(k, seen) || !faithful(x, seen)) return false;
    return true;
  }
  if (v instanceof Set) {
    for (const x of v) if (!faithful(x, seen)) return false;
    return true;
  }
  for (const k of Object.keys(v)) {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (d.get || !faithful(d.value, seen)) return false;
  }
  return true;
}
