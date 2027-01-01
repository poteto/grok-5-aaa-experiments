//
export const NAME = 'terrain-brisk-land.bin';

export function hasher() {
  let a = 0x811c9dc5 | 0,
    b = 0x9747b28c | 0;
  const H = {
    w(v) {
      a = Math.imul(a ^ v, 16777619);
      b = Math.imul((b + v) | 0, 0x5bd1e995);
      b ^= b >>> 15;
      return H;
    },
    arr(A) {
      if (!A) return H.w(-1);
      H.w(A.byteLength);
      const n = A.byteLength >> 2,
        U =
          A.byteOffset & 3
            ? new Uint32Array(new Uint8Array(A.buffer, A.byteOffset, n * 4).slice().buffer)
            : new Uint32Array(A.buffer, A.byteOffset, n);
      for (let i = 0; i < n; i++) {
        const v = U[i];
        a = Math.imul(a ^ v, 16777619);
        b = Math.imul((b + v) | 0, 0x5bd1e995);
        b ^= b >>> 15;
      }
      const u = new Uint8Array(A.buffer, A.byteOffset, A.byteLength);
      for (let i = n * 4; i < u.length; i++) H.w(u[i]);
      return H;
    },
    str(s) {
      const n = s.length;
      H.w(n);
      let i = 0;
      for (; i + 1 < n; i += 2) {
        const v = s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16);
        a = Math.imul(a ^ v, 16777619);
        b = Math.imul((b + v) | 0, 0x5bd1e995);
        b ^= b >>> 15;
      }
      if (i < n) H.w(s.charCodeAt(i));
      return H;
    },
    any(v, p = '') {
      if (ArrayBuffer.isView(v)) return H.str(v.constructor.name).arr(v);
      if (v && typeof v === 'object') {
        H.w(Array.isArray(v) ? 1 : 2);
        for (const k of Object.keys(v)) {
          if (k === 'timing' || k === 'ms') continue;
          H.str(k).any(v[k], k);
        }
        return H;
      }
      return H.str(typeof v + (Object.is(v, -0) ? '-0' : String(v)));
    },
    done: () => (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'),
  };
  return H;
}

//
export function mathProbe() {
  const o = new Float64Array(256 * 16);
  let q = 0;
  for (let i = 0; i < 256; i++) {
    const x = 0.137 + i * 0.3731,
      y = 3.1 - i * 0.0473,
      z = (i % 17) / 8.5 - 0.97;
    for (const v of [
      Math.exp(y),
      Math.sin(x),
      Math.cos(x),
      Math.tan(x),
      Math.pow(x, 1.37),
      x ** 0.73,
      Math.tanh(y),
      Math.log(x),
      Math.log2(x),
      Math.log10(x),
      Math.atan2(y, x - 40),
      Math.hypot(x, y),
      Math.atan(y),
      Math.asin(z),
      Math.acos(z),
      Math.cbrt(y * 7),
    ])
      o[q++] = v;
  }
  return o;
}
export function keyOf(src, texts, baked) {
  const H = hasher().str('brisk-land-6').arr(mathProbe());
  for (const f of src) H.str(f).str(texts[f]);
  if (baked) H.any(baked);
  else H.w(0);
  return H.done();
}

const TYPES = {
  Float32Array,
  Float64Array,
  Int32Array,
  Uint32Array,
  Int16Array,
  Uint16Array,
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
};

//
const ord = (u) => (u & 0x80000000 ? ~u : u | 0x80000000);
const unord = (o) => (o & 0x80000000 ? o & 0x7fffffff : ~o);
export function enc32(A, w, ref) {
  const n = A.length,
    U = new Uint32Array(A.buffer, A.byteOffset, n),
    R = ref && new Uint32Array(ref.buffer, ref.byteOffset, n),
    out = new Uint8Array(n * 4);
  let O = new Int32Array(n);
  for (let i = 0; i < n; i++) O[i] = R ? (ord(U[i]) - ord(R[i])) | 0 : ord(U[i]);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    let p;
    p = i >= w ? (x ? (O[i - 1] + O[i - w] - O[i - w - 1]) | 0 : O[i - w]) : x ? O[i - 1] : 0;
    const d = (O[i] - p) | 0,
      z = (d << 1) ^ (d >> 31);
    out[i] = z;
    out[n + i] = z >>> 8;
    out[2 * n + i] = z >>> 16;
    out[3 * n + i] = z >>> 24;
  }
  return out;
}
export function dec32(u, n, w, ref) {
  const O = new Int32Array(n),
    U = new Uint32Array(n),
    R = ref && new Uint32Array(ref.buffer, ref.byteOffset, n);
  for (let i = 0, x = 0; i < n; i++, x = x + 1 === w ? 0 : x + 1) {
    const z = u[i] | (u[n + i] << 8) | (u[2 * n + i] << 16) | (u[3 * n + i] << 24);
    let p;
    p = i >= w ? (x ? (O[i - 1] + O[i - w] - O[i - w - 1]) | 0 : O[i - w]) : x ? O[i - 1] : 0;
    O[i] = (((z >>> 1) ^ -(z & 1)) + p) | 0;
    U[i] = unord(R ? (O[i] + ord(R[i])) | 0 : O[i]);
  }
  return U.buffer;
}

//
export function packTree(root) {
  const blobs = [],
    tab = [];
  let off = 0;
  const seen = new Map();
  const enc = (v, hint) => {
    if (ArrayBuffer.isView(v)) {
      if (seen.has(v)) return { $a: seen.get(v) };
      const n = v.length,
        s = Math.round(Math.sqrt(n)),
        w = hint || (s * s === n && s > 1 ? s : n || 1);
      let b,
        c = 0;
      if (v.BYTES_PER_ELEMENT === 4 && n > 64) {
        b = enc32(v, w);
        c = 1;
      } else b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice();
      seen.set(v, tab.length);
      tab.push([v.constructor.name, n, off, b.length, c, w]);
      blobs.push(b);
      off += b.length;
      return { $a: tab.length - 1 };
    }
    if (typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)))
      return { $n: Object.is(v, -0) ? '-0' : String(v) };
    if (v === undefined) return { $u: 1 };
    if (Array.isArray(v)) return v.map((x) => enc(x));
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v)) o[k] = enc(v[k], v.$r && k === 'd' ? v.w[2] - v.w[0] : 0);
      return { $o: o };
    }
    return v;
  };
  const tree = enc(root),
    head = new TextEncoder().encode(JSON.stringify({ tree, tab })),
    hl = (head.length + 3) & ~3;
  const out = new Uint8Array(8 + hl + off),
    dv = new DataView(out.buffer);
  dv.setUint32(0, 0x42524b31, true);
  dv.setUint32(4, head.length, true);
  out.set(head, 8);
  let p = 8 + hl;
  for (const b of blobs) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
export function unpackTree(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x42524b31) throw new Error('bad container');
  const len = dv.getUint32(4, true),
    { tree, tab } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))),
    base = 8 + ((len + 3) & ~3),
    got = [];
  const arr = (i) => {
    if (got[i]) return got[i];
    const [t, n, off, l, c, w] = tab[i],
      T = TYPES[t];
    if (base + off + l > buf.byteLength) throw new Error('short');
    return (got[i] = c
      ? new T(dec32(new Uint8Array(buf, base + off, l), n, w))
      : new T(buf.slice(base + off, base + off + l)));
  };
  const dec = (v) => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dec);
    if ('$a' in v) return arr(v.$a);
    if ('$n' in v) return Number(v.$n);
    if ('$u' in v) return undefined;
    const o = {};
    for (const k in v.$o) o[k] = dec(v.$o[k]);
    return o;
  };
  return dec(tree);
}
export async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf;
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

//
export function expand(v) {
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  if (v.$r) {
    const T = TYPES[v.t],
      o = new T(v.n);
    if (v.fill) o.fill(v.fill);
    if (v.d) {
      const s = v.s,
        [x0, y0, x1, y1] = v.w,
        w = x1 - x0;
      for (let y = y0; y < y1; y++) o.set(v.d.subarray((y - y0) * w, (y - y0 + 1) * w), y * s + x0);
    }
    return o;
  }
  if (Array.isArray(v)) return v.map(expand);
  const o = {};
  for (const k in v) o[k] = expand(v[k]);
  return o;
}

//
const u32 = (A) => new Uint32Array(A.buffer, A.byteOffset, A.length);
export function diff32(A, B) {
  const a = u32(A),
    b = u32(B),
    o = new Int32Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = (ord(a[i]) - ord(b[i])) | 0;
  return o;
}
export function undiff32(A, d) {
  const a = u32(A);
  for (let i = 0; i < a.length; i++) if (d[i]) a[i] = unord((ord(a[i]) + d[i]) | 0);
  return A;
}

//
export function skipCells(S, n) {
  const N = n * n,
    mask = new Uint8Array(N),
    b = S.bits;
  for (let k = 0; k < N; k++) mask[k] = (b[k >> 3] >> (k & 7)) & 1;
  return mask;
}
export function standIn(S, n, k) {
  const st = S.st,
    m = S.m,
    L = S.lat,
    x = k % n,
    y = (k / n) | 0,
    i = (x / st) | 0,
    j = (y / st) | 0,
    u = (x - i * st) / st,
    v = (y - j * st) / st,
    q = j * m + i;
  return Math.fround((L[q] * (1 - u) + L[q + 1] * u) * (1 - v) + (L[q + m] * (1 - u) + L[q + m + 1] * u) * v);
}

//
//
export function splice(texts, mods, url, make, rt) {
  const out = {};
  for (const [mod, P, use] of mods) {
    const s = texts[mod];
    if (s == null) throw new Error('no source ' + mod);
    let o = use ? `import { bk as __bk } from ${JSON.stringify(rt)};\n` : '';
    for (const p of P)
      o += typeof p === 'string' ? p : p.i ? JSON.stringify(out[p.i] || url(p.i)) : s.slice(p[0], p[1]);
    out[mod] = make(mod, o);
  }
  return out;
}
