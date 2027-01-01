import '../../join-share/files.js';
// Binary container for recorded load-time data: a JSON head followed by typed arrays. Shared by the page, workers and node.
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

export function hash(s) {
  let a = 0x811c9dc5,
    b = 5381,
    c = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const x = s.charCodeAt(i);
    a = Math.imul(a ^ x, 16777619);
    b = (Math.imul(b, 33) + x) | 0;
    c = Math.imul(c ^ x, 0x5bd1e995);
    c ^= c >>> 15;
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + (c >>> 0).toString(36) + '.' + s.length;
}
export function hashWords(u, o = 0, n = u.length - o) {
  let h = 0x811c9dc5;
  for (let i = o, e = o + n; i < e; i++) {
    h = Math.imul(h ^ u[i], 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
export function hashArray(v) {
  const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
  return (h >>> 0).toString(36) + ':' + b.length;
}

export function pack(obj) {
  const parts = [];
  let off = 0;
  const ids = new Map();
  const enc = (v) => {
    if (v === undefined) return { $u: 1 };
    if (typeof v === 'number')
      return !Number.isFinite(v) || Object.is(v, -0) ? { $f: Object.is(v, -0) ? '-0' : String(v) } : v;
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'function') throw new Error('function');
      return v;
    }
    if (ids.has(v)) return { $r: ids.get(v) };
    const id = ids.size;
    ids.set(v, id);
    if (ArrayBuffer.isView(v)) {
      if (!T[v.constructor.name]) throw new Error('view ' + v.constructor.name);
      const e = { $t: v.constructor.name, o: off, n: v.length },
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
    if (v instanceof Map) return { $m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
    if (v instanceof Set) return { $s: [...v].map(enc) };
    if (Array.isArray(v)) {
      if (Object.keys(v).some((k) => !(+k < v.length))) throw new Error('array props');
      const a = new Array(v.length);
      for (let i = 0; i < v.length; i++) a[i] = enc(v[i]);
      return a;
    }
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null) throw new Error('class ' + p?.constructor?.name);
    const o = {};
    for (const k of Object.keys(v)) {
      if (k[0] === '$') throw new Error('key ' + k);
      o[k] = enc(v[k]);
    }
    return o;
  };
  const head = new TextEncoder().encode(JSON.stringify(enc(obj))),
    hl = Math.ceil((head.length + 4) / 8) * 8;
  const out = new Uint8Array(hl + off);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  for (const [o, b] of parts) out.set(b, hl + o);
  return out;
}

export function unpack(buf) {
  const h0 = new DataView(buf).getUint32(0, true),
    hl = Math.ceil((h0 + 4) / 8) * 8;
  const ids = [];
  const dec = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) {
      ids.push(v);
      for (let i = 0; i < v.length; i++) if (v[i] !== null && typeof v[i] === 'object') v[i] = dec(v[i]);
      return v;
    }
    if (v.$u) return undefined;
    if (v.$f) return Number(v.$f);
    if (v.$r !== undefined) return ids[v.$r];
    if (v.$t) {
      const C = T[v.$t],
        s = C.BYTES_PER_ELEMENT,
        n = v.n,
        a = new C(n),
        o = new Uint8Array(a.buffer),
        w = new Uint8Array(buf, hl + v.o, n * s);
      if (!v.z) o.set(w);
      else for (let k = 0; k < s; k++) for (let i = 0, j = k, q = k * n; i < n; i++, j += s) o[j] = w[q + i];
      ids.push(a);
      return a;
    }
    if (v.$m) {
      const m = new Map();
      ids.push(m);
      for (const e of v.$m) m.set(dec(e[0]), dec(e[1]));
      return m;
    }
    if (v.$s) {
      const m = new Set();
      ids.push(m);
      for (const e of v.$s) m.add(dec(e));
      return m;
    }
    ids.push(v);
    for (const k in v) {
      const x = v[k];
      if (x !== null && typeof x === 'object') v[k] = dec(x);
    }
    return v;
  };
  return dec(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, h0))));
}

export async function fetchPack(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b);
  if (u[0] === 0x1f && u[1] === 0x8b)
    b = await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const __o = unpack(b);
  globalThis.__mf?.(b, u);
  return __o;
}

// Same arithmetic as the bake in lib/chars_carry.js.
export function quantize(P, src, rest, mid, inv, out, o) {
  const m0 = mid[0],
    m1 = mid[1],
    m2 = mid[2],
    i0 = inv[0],
    i1 = inv[1],
    i2 = inv[2];
  for (let c = 0, n = src.length; c < n; c++, o += 2) {
    const a = src[c],
      r = c * 3;
    const x = Math.round((P[a] - rest[r] - m0) * i0) & 0xffff,
      y = Math.round((P[a + 1] - rest[r + 1] - m1) * i1) & 0xffff,
      z = Math.round((P[a + 2] - rest[r + 2] - m2) * i2) & 0xffff;
    out[o] = (x | (y << 16)) >>> 0;
    out[o + 1] = z;
  }
}

// Lossless packing of baked frames: second-order prediction over time, zigzag, split bytes.
export function encodeFrames(u32, np) {
  const a = new Int16Array(u32.buffer, u32.byteOffset, u32.length * 2),
    w = np * 4,
    N = a.length,
    o = new Uint8Array(N * 2);
  for (let k = 0; k < N; k++) {
    const p = k >= 2 * w ? 2 * a[k - w] - a[k - 2 * w] : k >= w ? a[k - w] : 0;
    let e = ((a[k] - p) << 16) >> 16;
    e = ((e << 1) ^ (e >> 15)) & 0xffff;
    o[k] = e & 255;
    o[N + k] = e >> 8;
  }
  return o;
}
export function decodeFrames(o, np, out) {
  const a = new Int16Array(out.buffer, out.byteOffset, out.length * 2),
    w = np * 4,
    N = a.length;
  for (let k = 0; k < N; k++) {
    const e = o[k] | (o[N + k] << 8),
      d = (e >>> 1) ^ -(e & 1);
    a[k] = (k >= 2 * w ? 2 * a[k - w] - a[k - 2 * w] : k >= w ? a[k - w] : 0) + d;
  }
  return out;
}

// Compact form for stored meshes: equal arrays once, each array as zigzag deltas against the element `st` before.
export function compact(obj, size) {
  const seen = new Map(),
    ids = new Map();
  const walk = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (ids.has(v)) return ids.get(v);
    if (ArrayBuffer.isView(v)) {
      const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength),
        k = v.constructor.name + hashArray(v) + hashWords(new Uint32Array(b.slice(0, b.length & ~3).buffer));
      if (seen.has(k)) return { __same: seen.get(k) };
      let o = v;
      if (v.length > 64 && v.BYTES_PER_ELEMENT === 4) {
        const u = new Uint32Array(b.slice().buffer);
        let best = null,
          bs = Infinity;
        for (const st of [1, 2, 3, 4]) {
          const e = new Uint32Array(u.length);
          for (let i = 0; i < u.length; i++) {
            const d = (u[i] - (i >= st ? u[i - st] : 0)) | 0;
            e[i] = ((d << 1) ^ (d >> 31)) >>> 0;
          }
          const z = size(e);
          if (z < bs) {
            bs = z;
            best = { __d: v.constructor.name, st, e };
          }
        }
        if (bs < size(v) * 0.97) o = best;
      }
      seen.set(k, o);
      ids.set(v, o);
      return o;
    }
    if (Array.isArray(v)) {
      const a = [];
      ids.set(v, a);
      for (const x of v) a.push(walk(x));
      return a;
    }
    if (v instanceof Map || v instanceof Set) return v;
    const o = {};
    ids.set(v, o);
    for (const k of Object.keys(v)) o[k] = walk(v[k]);
    return o;
  };
  return walk(obj);
}
export function expand(v, ids = new Map()) {
  if (v === null || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (ids.has(v)) return ids.get(v);
  if (v.__same) {
    const o = expand(v.__same, ids).slice();
    ids.set(v, o);
    return o;
  }
  if (v.__d) {
    const u = v.e,
      st = v.st;
    for (let i = 0; i < u.length; i++) {
      const e = u[i];
      u[i] = (((e >>> 1) ^ -(e & 1)) + (i >= st ? u[i - st] : 0)) >>> 0;
    }
    const o = new T[v.__d](u.buffer);
    ids.set(v, o);
    return o;
  }
  ids.set(v, v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = expand(v[i], ids);
    return v;
  }
  if (v instanceof Map || v instanceof Set) return v;
  for (const k in v) v[k] = expand(v[k], ids);
  return v;
}
