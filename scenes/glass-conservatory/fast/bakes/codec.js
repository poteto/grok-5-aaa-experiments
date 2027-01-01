export const MAGIC = 0x314b4247;

export class Reader {
  constructor(b) {
    this.b = b;
    this.p = 1;
    this.range = 0xffffffff;
    this.code = 0;
    for (let i = 0; i < 4; i++) this.code = ((this.code << 8) | this.b[this.p++]) >>> 0;
    this.enc = false;
  }
  bit(P, i) {
    const p = P[i],
      bound = (this.range >>> 12) * p;
    let v;
    if (this.code < bound) {
      this.range = bound;
      P[i] = p + ((4096 - p) >> 5);
      v = 0;
    } else {
      this.code -= bound;
      this.range -= bound;
      P[i] = p - (p >> 5);
      v = 1;
    }
    while (this.range < 16777216) {
      this.range = this.range * 256;
      this.code = this.code * 256 + (this.b[this.p++] || 0);
    }
    return v;
  }
  raw() {
    this.range = this.range >>> 1;
    let v = 0;
    if (this.code >= this.range) {
      this.code -= this.range;
      v = 1;
    }
    while (this.range < 16777216) {
      this.range = this.range * 256;
      this.code = this.code * 256 + (this.b[this.p++] || 0);
    }
    return v;
  }
}
export const probs = (n) => new Uint16Array(n).fill(2048);

function sym(C, P, o, r) {
  const a = r < 0 ? -r : r;
  if (!C.bit(P, o, a ? 1 : 0)) return 0;
  const neg = C.bit(P, o + 1, r < 0 ? 1 : 0);
  const v = a - 1,
    nb0 = v > 0 ? 32 - Math.clz32(v) : 0;
  let nb = 0;
  while (nb < 24 && C.bit(P, o + 2 + nb, nb < nb0 ? 1 : 0)) nb++;
  let w = 0;
  if (nb) {
    w = 1;
    if (nb > 1) {
      const t = C.bit(P, o + 28 + nb, (v >> (nb - 2)) & 1);
      w = 2 | t;
      let i = nb - 3;
      if (i >= 0) {
        w = (w << 1) | C.bit(P, o + 56 + nb * 2 + t, (v >> i) & 1);
        i--;
      }
      for (; i >= 0; i--) w = (w << 1) | C.raw((v >> i) & 1);
    }
  }
  return neg ? -(w + 1) : w + 1;
}
const SW = 112,
  NC = 20;
const CTX = Uint8Array.from({ length: 4096 }, (_, e) => Math.min(NC - 1, Math.floor(Math.log2(1 + e / 2) * 2.5)));

export function mask(C, D, m) {
  const [nx, ny, nz] = D,
    sxy = nx * ny,
    N = sxy * nz,
    P = probs(1024),
    enc = C.enc;
  if (!m) m = new Uint8Array(N);
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        let c = 0;
        if (x) c |= m[i - 1];
        if (y) {
          c |= m[i - nx] << 1;
          if (x) c |= m[i - nx - 1] << 3;
          if (x < nx - 1) c |= m[i - nx + 1] << 4;
          if (y > 1) c |= m[i - 2 * nx] << 8;
        }
        if (z) {
          c |= m[i - sxy] << 2;
          if (x < nx - 1) c |= m[i - sxy + 1] << 5;
          if (y < ny - 1) c |= m[i - sxy + nx] << 6;
          if (x) c |= m[i - sxy - 1] << 9;
        }
        if (x > 1) c |= m[i - 2] << 7;
        m[i] = C.bit(P, c, enc ? m[i] : 0);
      }
  return m;
}

export function plane(C, D, q, m = null, ref = null, k = 64) {
  const [nx, ny, nz] = D,
    sxy = nx * ny,
    N = sxy * nz,
    P = probs(SW * NC),
    enc = C.enc;
  if (!q) q = new Int32Array(N);
  const v = ref ? new Int32Array(N) : q,
    act = new Int32Array(N);
  let last = 0;
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        if (m && !m[i]) continue;
        let s = 0,
          n = 0,
          e = 0,
          lo = 1 << 30,
          hi = -(1 << 30),
          t;
        if (x && (!m || m[i - 1])) {
          t = v[i - 1];
          s += t;
          n++;
          e += act[i - 1];
          lo = hi = t;
        }
        if (y && (!m || m[i - nx])) {
          t = v[i - nx];
          s += t;
          n++;
          e += act[i - nx];
          if (t < lo) lo = t;
          if (t > hi) hi = t;
        }
        if (z && (!m || m[i - sxy])) {
          t = v[i - sxy];
          s += t;
          n++;
          e += act[i - sxy];
          if (t < lo) lo = t;
          if (t > hi) hi = t;
        }
        if (!n && m) {
          if (y && x < nx - 1 && m[i - nx + 1]) {
            s += v[i - nx + 1];
            n++;
            e += act[i - nx + 1];
          }
          if (z && x < nx - 1 && m[i - sxy + 1]) {
            s += v[i - sxy + 1];
            n++;
            e += act[i - sxy + 1];
          }
          if (z && y < ny - 1 && m[i - sxy + nx]) {
            s += v[i - sxy + nx];
            n++;
            e += act[i - sxy + nx];
          }
          if (y && x && m[i - nx - 1]) {
            s += v[i - nx - 1];
            n++;
            e += act[i - nx - 1];
          }
          lo = hi = 0;
        }
        let p, c;
        if (n) {
          p = Math.round(s / n);
          const a = ((e / n) * 4 + (hi - lo)) | 0;
          c = CTX[a > 4095 ? 4095 : a];
        } else {
          p = last;
          c = NC - 1;
        }
        const base = ref ? Math.round((ref[i] * k) / 64) : 0;
        const r = sym(C, P, c * SW, enc ? q[i] - base - p : 0);
        v[i] = p + r;
        if (ref) q[i] = v[i] + base;
        act[i] = r < 0 ? -r : r;
        last = v[i];
      }
  return q;
}

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
export function toHalf(x) {
  F32[0] = x;
  const b = U32[0],
    s = (b >>> 16) & 0x8000,
    e = ((b >>> 23) & 255) - 112;
  let m = b & 0x7fffff;
  if (e >= 31) return s | 0x7bff;
  if (e <= 0) {
    if (e < -10) return s;
    m |= 0x800000;
    const sh = 14 - e;
    return s | ((m + (1 << (sh - 1))) >>> sh);
  }
  const h = ((e << 10) | (m >>> 13)) + ((m >>> 12) & 1);
  return s | (h > 0x7bff ? 0x7bff : h);
}
let LUT = null;
const lut = () =>
  (LUT ||= Float32Array.from({ length: 65536 }, (_, h) => {
    const e = (h >> 10) & 31,
      m = h & 1023,
      s = h & 32768 ? -1 : 1;
    return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
  }));
const unord = (o) => (o < 0 ? 0x8000 | -o : o);

export function curve(t) {
  if (t.f === 'log') return (q) => 2 ** (q / t.s + t.o) - t.e;
  if (t.f === 'sq')
    return (q) => {
      const u = q / t.s;
      return u < 0 ? -u * u : u * u;
    };
  if (t.f === 'exp') return (q) => 2 ** (q / t.s);
  return (q) => q * t.s + (t.o || 0);
}

const count = (D) => D[0] * D[1] * D[2];

export function planes(C, D, list, m, src) {
  const out = [];
  list.forEach((t, i) =>
    out.push(
      t.c !== undefined ? null : plane(C, D, src ? src[i] : null, m, t.r !== undefined ? out[t.r] : null, t.k ?? 64),
    ),
  );
  return out;
}

function rgb(V, i, e, out, o, g = 1) {
  const y = V[0][i],
    r = (y + e) * V[1][i] - e,
    b = (y + e) * V[2][i] - e,
    gg = (y - 0.2126 * r - 0.0722 * b) / 0.7152;
  out[o] = toHalf(Math.max(r, 0) * g);
  out[o + 1] = toHalf(Math.max(gg, 0) * g);
  out[o + 2] = toHalf(Math.max(b, 0) * g);
}
function colorPlanes(D, list, Q, m) {
  const N = count(D);
  return list.map((t, i) => {
    if (t.c !== undefined) return new Float32Array(N).fill(t.c);
    const o = new Float32Array(N),
      f = curve(t),
      q = Q[i];
    for (let j = 0; j < N; j++) if (!m || m[j]) o[j] = f(q[j]);
    return o;
  });
}

export const slabAt = (D, i, s) => {
  const nx = D[0],
    ny = D[1],
    x = i % nx,
    y = ((i / nx) | 0) % ny,
    z = (i / (nx * ny)) | 0;
  return ((z * ny * 2 + y + (s >= 3 ? ny : 0)) * nx * 3 + x + (s % 3) * nx) * 4;
};

export const PCH = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 1],
  [1, 2],
  [2, 0],
  [2, 1],
  [2, 2],
  [3, 0],
  [3, 1],
  [3, 2],
  [0, 3],
  [4, 1],
  [4, 2],
  [4, 3],
];

function probes(C, H) {
  const D = H.d,
    N = count(D),
    out = new Uint16Array(N * 24),
    Q = planes(C, D, H.p, null);
  if (H.x) {
    for (let c = 0; c < 16; c++) {
      const [s, k] = PCH[c],
        q = Q[c];
      for (let i = 0; i < N; i++) out[slabAt(D, i, s) + k] = unord(q[i]);
    }
  } else {
    const V = colorPlanes(D, H.p, Q, null),
      e = H.e,
      T = lut(),
      g = H.g;
    for (let i = 0; i < N; i++) {
      const a = slabAt(D, i, 0);
      rgb(V, i, e, out, a);
      const r = T[out[a]],
        gg = T[out[a + 1]],
        b = T[out[a + 2]];
      for (let d = 0; d < 3; d++) {
        const o = slabAt(D, i, d + 1),
          j = 3 + d * 3,
          l = V[j][i],
          dr = V[j + 1][i],
          db = V[j + 2][i];
        const dg = -(0.2126 * r * dr + 0.0722 * b * db) / Math.max(0.7152 * gg, 1e-6);
        out[o] = toHalf(r * (l + dr));
        out[o + 1] = toHalf(gg * (l + dg));
        out[o + 2] = toHalf(b * (l + db));
      }
      const v = V[12][i],
        o = slabAt(D, i, 4);
      out[a + 3] = toHalf(Math.min(1, Math.max(0, v)));
      for (let k = 0; k < 3; k++) out[o + 1 + k] = toHalf(V[13 + k][i] * (v + g));
    }
  }
  for (let i = 0; i < N; i++) out[slabAt(D, i, 4)] = out[slabAt(D, i, 0) + 3];
  return out;
}

function cache(C, H) {
  const D = H.d,
    N = count(D),
    out = new Uint16Array(N * 4),
    m = mask(C, D),
    Q = planes(C, D, H.p, m);
  if (H.x) {
    for (let c = 0; c < 4; c++) {
      const q = Q[c];
      for (let i = 0; i < N; i++) if (m[i]) out[i * 4 + c] = unord(q[i]);
    }
    return out;
  }
  const V = colorPlanes(D, H.p, Q, m);
  for (let i = 0; i < N; i++)
    if (m[i]) {
      const a = Math.min(1, Math.max(0, V[3][i]));
      rgb(V, i, H.e, out, i * 4, a);
      out[i * 4 + 3] = toHalf(a);
    }
  return out;
}

function bounce(C, H) {
  const D = H.d,
    N = count(D),
    out = new Uint16Array(N * 4),
    m = mask(C, D),
    w = plane(C, D, null, m),
    Q = planes(C, D, H.p, m);
  const pal = H.pal;
  for (let i = 0; i < N; i++) if (m[i]) out[i * 4 + 3] = pal[w[i]];
  for (let c = 0; c < 3; c++) {
    const q = Q[c],
      f = curve(H.p[c]);
    for (let i = 0; i < N; i++) if (m[i]) out[i * 4 + c] = H.x ? unord(q[i]) : toHalf(f(q[i]));
  }
  return out;
}

function image(C, H) {
  const D = H.d,
    N = count(D),
    out = new Uint16Array(N * 4),
    m = H.m ? mask(C, D) : null,
    Q = planes(C, D, H.p, m);
  if (H.e !== undefined) {
    const V = colorPlanes(D, H.p, Q, m);
    for (let i = 0; i < N; i++)
      if (!m || m[i]) {
        rgb(V, i, H.e, out, i * 4);
        out[i * 4 + 3] = toHalf(V[3][i]);
      }
    return out;
  }
  H.p.forEach((t, c) => {
    if (t.c !== undefined) {
      const h = toHalf(t.c);
      if (h) for (let i = 0; i < N; i++) out[i * 4 + c] = h;
      return;
    }
    const q = Q[c],
      f = curve(t);
    for (let i = 0; i < N; i++) if (!m || m[i]) out[i * 4 + c] = t.f === 'h' ? unord(q[i]) : toHalf(f(q[i]));
  });
  return out;
}

function bytes(C, H) {
  const D = H.d,
    N = count(D),
    out = new Uint8Array(N * 4),
    m = mask(C, D),
    Q = planes(C, D, H.p, m);
  H.p.forEach((t, c) => {
    const q = Q[c],
      s = t.s || 1,
      o = t.o || 0;
    for (let i = 0; i < N; i++)
      if (m[i]) {
        const v = Math.round(q[i] * s + o);
        out[i * 4 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
  });
  return out;
}

function words(C, H) {
  return H.l.map(() => {
    const q = plane(C, [H.len, 1, 1]),
      o = new Uint32Array(H.len);
    for (let i = 0; i < H.len; i++) o[i] = H.pal[q[i]];
    return o;
  });
}

function fields(C, H) {
  const D = H.d,
    N = count(D),
    w = H.w,
    out = new Float32Array(N * w),
    m = H.m ? mask(C, D) : null,
    Q = planes(C, D, H.p, m);
  H.p.forEach((t, i) => {
    const q = Q[i],
      f = curve(t),
      c = H.at[i];
    for (let j = 0; j < N; j++) if (!m || m[j]) out[j * w + c] = f(q[j]);
  });
  return out;
}

export function trackCode(C, n, k, len, Q) {
  const P = probs(SW * 8),
    enc = C.enc;
  for (let i = 0; i < n; i++) {
    len[i] = (i ? len[i - 1] : 1) + sym(C, P, 0, enc ? len[i] - (i ? len[i - 1] : 1) : 0);
    const e = Math.min(k, len[i] + 1);
    for (let c = 0; c < 3; c++) {
      const q = Q[c];
      for (let j = 0; j < e; j++) {
        const a = j ? q[(j - 1) * n + i] : 0,
          p = j > 1 ? 2 * a - q[(j - 2) * n + i] : j ? a : i ? q[i - 1] : 0;
        q[j * n + i] = p + sym(C, P, SW * (1 + Math.min(j, 2)), enc ? q[j * n + i] - p : 0);
      }
    }
  }
}
function tracks(C, H) {
  const { l: n, k, s } = H,
    len = new Int32Array(n),
    Q = [0, 1, 2].map(() => new Int32Array(n * k)),
    out = new Float32Array(n * k * 4);
  trackCode(C, n, k, len, Q);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < k; j++) {
      const o = (i * k + j) * 4,
        a = Math.min(j, len[i]) * n + i;
      for (let c = 0; c < 3; c++) out[o + c] = Q[c][a] * s;
      out[o + 3] = j < len[i] ? 1 : 0;
    }
  return out;
}

const KINDS = { probes, cache, bounce, image, bytes, words, fields, tracks };

export function sum(b, h = 2166136261) {
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
  return h >>> 0;
}

export function unpack(buf) {
  const u = new Uint32Array(buf, 0, 2);
  if (u[0] !== MAGIC) throw new Error('bad file');
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, u[1])));
  let at = 8 + u[1];
  const out = { meta: H.meta, tune: H.tune };
  if (H.sum !== undefined && H.sum !== sum(new Uint8Array(buf, at))) throw new Error('bad checksum');
  for (const [name, S] of Object.entries(H.s)) {
    out[name] = KINDS[S.t](new Reader(new Uint8Array(buf, at, S.n)), S);
    at += S.n;
  }
  if (at !== buf.byteLength) throw new Error('bad length');
  return out;
}
