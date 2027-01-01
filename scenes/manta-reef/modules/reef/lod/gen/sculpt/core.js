export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, v) => {
  let t = (v - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

export function hash(a, b = 0, c = 0) {
  let h =
    Math.imul(a | 0, 0x27d4eb2d) ^
    Math.imul((b | 0) + 0x165667b1, 0x9e3779b1) ^
    Math.imul((c | 0) + 0x85ebca6b, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this.s = hash(seed, 311, 7) || 1;
  }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) {
    return a + (b - a) * this.next();
  }
  int(a, b) {
    return a + Math.floor(this.next() * (b - a + 1));
  }
  sym(a = 1) {
    return (this.next() * 2 - 1) * a;
  }
  chance(p) {
    return this.next() < p;
  }
  logn(m, s) {
    const u = Math.max(1e-6, this.next()),
      v = this.next();
    return m * Math.exp(s * clamp(Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v), -2.2, 2.2));
  }
}

const NT = new Float32Array(32768);
{
  const r = new Rng(99173);
  for (let i = 0; i < 32768; i++) NT[i] = r.next() * 2 - 1;
}
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const i0 = i & 31,
    i1 = (i + 1) & 31,
    j0 = (j & 31) << 5,
    j1 = ((j + 1) & 31) << 5,
    k0 = (k & 31) << 10,
    k1 = ((k + 1) & 31) << 10;
  const a = NT[i0 | j0 | k0],
    b = NT[i1 | j0 | k0],
    c = NT[i0 | j1 | k0],
    d = NT[i1 | j1 | k0];
  const e = NT[i0 | j0 | k1],
    f = NT[i1 | j0 | k1],
    g = NT[i0 | j1 | k1],
    h = NT[i1 | j1 | k1];
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u;
  const m = p + (q - p) * v,
    n = r + (s - r) * v;
  return m + (n - m) * w;
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.62 + noise(x * 2.1 + 7.3, y * 2.1 + 3.1, z * 2.1 + 1.7) * 0.38;

export function frame(ax, ay, az) {
  let l = len3(ax, ay, az);
  if (!(l > 1e-6)) {
    ax = 0;
    ay = 1;
    az = 0;
    l = 1;
  }
  ax /= l;
  ay /= l;
  az /= l;
  let rx = 1,
    ry = 0,
    rz = 0;
  if (Math.abs(ax) > 0.9) {
    rx = 0;
    rz = 1;
  }
  const d = rx * ax + ry * ay + rz * az;
  let ux = rx - ax * d,
    uy = ry - ay * d,
    uz = rz - az * d;
  l = len3(ux, uy, uz);
  ux /= l;
  uy /= l;
  uz /= l;
  return [ux, uy, uz, ax, ay, az, uy * az - uz * ay, uz * ax - ux * az, ux * ay - uy * ax];
}

export function views(v) {
  const buf = v instanceof ArrayBuffer ? v : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
  return {
    buf,
    F: new Float32Array(buf),
    S: new Int8Array(buf),
    U: new Uint8Array(buf),
    H: new Int16Array(buf),
    W: new Uint32Array(buf),
    n: buf.byteLength >> 5,
  };
}

export function pieces(src, I) {
  const { S, F } = src,
    limbs = [],
    solids = [];
  let t = 0;
  const ni = I.length;
  while (t < ni) {
    const t0 = t;
    let a = I[t],
      b = a;
    for (; t < ni; t += 3) {
      const x = I[t],
        y = I[t + 1],
        z = I[t + 2];
      const m0 = x < y ? (x < z ? x : z) : y < z ? y : z,
        m1 = x > y ? (x > z ? x : z) : y > z ? y : z;
      if (t > t0 && (m0 > b || m1 < a)) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    const cnt = b - a + 1,
      nt = (t - t0) / 3;
    let s = 0,
      rings = 0,
      cap = false;
    if (I[t0] === a && I[t0 + 1] === a + 1 && (S[a * 32 + 15] > 0 || cnt <= 200)) {
      const limb = S[a * 32 + 15] > 0;
      if (cnt === 4 && nt === 3 && I[t0 + 2] === a + 3) {
        if (limb) {
          s = 3;
          rings = 1;
          cap = true;
        }
      } else {
        const s0 = I[t0 + 2] - a - 1;
        if (s0 >= 3 && s0 <= 16 && (limb || s0 <= 8)) {
          const rg = Math.floor(cnt / s0),
            ex = cnt - rg * s0;
          if (rg >= 2 && ex <= 1 && nt === (rg - 1) * s0 * 2 + (ex ? s0 : 0)) {
            s = s0;
            rings = rg;
            cap = ex === 1;
          }
        }
      }
    }
    if (!s) {
      solids.push({ t0, t1: t, a, b, nt });
      continue;
    }
    const n = rings + (cap ? 1 : 0),
      P = new Float32Array(n * 4),
      V = new Int32Array(n);
    let len = 0,
      rmax = 0;
    for (let k = 0; k < rings; k++) {
      const q = (a + k * s) * 8;
      let x = 0,
        y = 0,
        z = 0,
        rr = 0;
      for (let i = 0; i < s * 8; i += 8) {
        x += F[q + i];
        y += F[q + i + 1];
        z += F[q + i + 2];
      }
      x /= s;
      y /= s;
      z /= s;
      for (let i = 0; i < s * 8; i += 8) rr += len3(F[q + i] - x, F[q + i + 1] - y, F[q + i + 2] - z);
      rr /= s;
      P[k * 4] = x;
      P[k * 4 + 1] = y;
      P[k * 4 + 2] = z;
      P[k * 4 + 3] = rr;
      V[k] = a + k * s;
      if (rr > rmax) rmax = rr;
      if (k) len += len3(x - P[k * 4 - 4], y - P[k * 4 - 3], z - P[k * 4 - 2]);
    }
    if (cap) {
      const q = b * 8,
        k = rings * 4;
      P[k] = F[q];
      P[k + 1] = F[q + 1];
      P[k + 2] = F[q + 2];
      P[k + 3] = 0;
      V[rings] = b;
      len += len3(P[k] - P[k - 4], P[k + 1] - P[k - 3], P[k + 2] - P[k - 2]);
    }
    limbs.push({ t0, t1: t, a, b, s, rings, cap, n, P, V, len, rmax, limb: S[a * 32 + 15] > 0, nt });
  }
  return { limbs, solids };
}

const rnd = (x) => {
  const f = Math.floor(x);
  return f + (((x - f) * 2) | 0);
};
const s8 = (v) => (v < -1 ? -127 : v > 1 ? 127 : rnd(v * 127));
const u8 = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);

export const NA = 12;
export class Out {
  constructor(src, cap = 8192) {
    this.src = src;
    this.nv = 0;
    this.ni = 0;
    this.cap = 0;
    this.grow(cap);
    this.I = new Uint32Array(cap * 6);
  }
  grow(cap) {
    const g = (T, old, k) => {
      const n = new T(cap * k);
      if (old) n.set(old.subarray(0, this.nv * k));
      return n;
    };
    this.P = g(Float32Array, this.P, 3);
    this.N = g(Float32Array, this.N, 3);
    this.A = g(Float32Array, this.A, NA);
    this.Q = g(Float32Array, this.Q, 3);
    this.X = g(Float32Array, this.X, 4);
    this.T = g(Int32Array, this.T, 1);
    this.cap = cap;
  }
  add(t, x, y, z) {
    if (this.nv === this.cap) this.grow(this.cap * 2);
    const i = this.nv++,
      o = i * 3;
    this.P[o] = x;
    this.P[o + 1] = y;
    this.P[o + 2] = z;
    this.Q[o] = x;
    this.Q[o + 1] = y;
    this.Q[o + 2] = z;
    this.T[i] = t;
    readA(this.src, t, this.A, i * NA);
    const X = this.X,
      q = i * 4;
    X[q] = 1;
    X[q + 1] = 1;
    X[q + 2] = 1;
    X[q + 3] = 0;
    return i;
  }
  raw(t, x, y, z) {
    if (this.nv === this.cap) this.grow(this.cap * 2);
    const i = this.nv++,
      o = i * 3;
    this.P[o] = x;
    this.P[o + 1] = y;
    this.P[o + 2] = z;
    this.Q[o] = x;
    this.Q[o + 1] = y;
    this.Q[o + 2] = z;
    this.T[i] = t;
    return i;
  }
  addMix(a, b, w, x, y, z) {
    const i = this.add(w < 0.5 ? a : b, x, y, z);
    if (a !== b) {
      readA(this.src, a, this.A, i * NA);
      readA(this.src, b, TMP, 0);
      const A = this.A,
        o = i * NA;
      for (let k = 0; k < NA; k++) A[o + k] += (TMP[k] - A[o + k]) * w;
    }
    return i;
  }
  nrm(i, x, y, z) {
    const l = 1 / (len3(x, y, z) || 1),
      o = i * 3;
    this.N[o] = x * l;
    this.N[o + 1] = y * l;
    this.N[o + 2] = z * l;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  normals(v0 = 0, i0 = 0) {
    const { P, N, I } = this;
    N.fill(0, v0 * 3, this.nv * 3);
    for (let t = i0; t < this.ni; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const e1x = P[b] - P[a],
        e1y = P[b + 1] - P[a + 1],
        e1z = P[b + 2] - P[a + 2],
        e2x = P[c] - P[a],
        e2y = P[c + 1] - P[a + 1],
        e2z = P[c + 2] - P[a + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      N[a] += nx;
      N[a + 1] += ny;
      N[a + 2] += nz;
      N[b] += nx;
      N[b + 1] += ny;
      N[b + 2] += nz;
      N[c] += nx;
      N[c + 1] += ny;
      N[c + 2] += nz;
    }
    for (let i = v0 * 3; i < this.nv * 3; i += 3) {
      const l = len3(N[i], N[i + 1], N[i + 2]);
      if (l > 1e-14) {
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      } else N[i + 1] = 1;
    }
  }
  keep(I, t0, t1, map) {
    const { F, S } = this.src;
    for (let t = t0; t < t1; t += 3)
      for (let j = 0; j < 3; j++) {
        const v = I[t + j];
        let m = map[v];
        if (m < 0) {
          m = map[v] = this.add(v, F[v * 8], F[v * 8 + 1], F[v * 8 + 2]);
          this.nrm(m, S[v * 32 + 12], S[v * 32 + 13], S[v * 32 + 14]);
        }
        if (this.ni + 1 > this.I.length) {
          const n = new Uint32Array(this.I.length * 2);
          n.set(this.I);
          this.I = n;
        }
        this.I[this.ni++] = m;
      }
  }
  pack(anchor = true) {
    const n = this.nv,
      buf = new ArrayBuffer(n * 32),
      F = new Float32Array(buf),
      S = new Int8Array(buf),
      U = new Uint8Array(buf),
      H = new Int16Array(buf),
      W = new Uint32Array(buf);
    const x = new Uint8Array(n * 4),
      { P, N, A, X, T } = this,
      sw = this.src.W,
      sh = this.src.H;
    for (let i = 0; i < n; i++) {
      const o = i * 8,
        b = i * 32,
        p = i * 3,
        a = i * NA,
        t = T[i];
      F[o] = P[p];
      F[o + 1] = P[p + 1];
      F[o + 2] = P[p + 2];
      S[b + 12] = s8(N[p]);
      S[b + 13] = s8(N[p + 1]);
      S[b + 14] = s8(N[p + 2]);
      W[o + 4] = sw[t * 8 + 4];
      W[o + 7] = sw[t * 8 + 7];
      S[b + 15] = A[a + 11] > 0 ? Math.max(1, rnd(A[a + 11])) : rnd(A[a + 11]);
      const pk = sh[t * 16 + 9] & 0x7fff;
      if (pk & 63) H[i * 16 + 9] = (pk & ~0xfff) | (clamp(rnd(A[a + 10]), 0, 63) << 6) | clamp(rnd(A[a + 9]), 1, 63);
      U[b + 20] = u8(A[a]);
      U[b + 21] = u8(A[a + 1]);
      U[b + 22] = u8(A[a + 2]);
      U[b + 23] = u8(A[a + 3]);
      let qx = A[a + 4],
        qy = A[a + 5],
        qz = A[a + 6];
      const ql = len3(qx, qy, qz);
      if (ql > 1e-3) {
        const k = 127 / ql;
        S[b + 24] = rnd(qx * k);
        S[b + 25] = rnd(qy * k);
        S[b + 26] = rnd(qz * k);
      } else {
        S[b + 24] = S[b + 12];
        S[b + 25] = S[b + 13];
        S[b + 26] = S[b + 14];
      }
      S[b + 27] = clamp(rnd(A[a + 7]), -127, 127);
      U[b + 31] = u8(A[a + 8]);
      const q = i * 4;
      x[q] = u8(X[q] * 128);
      x[q + 1] = u8(X[q + 1] * 128);
      x[q + 2] = u8(X[q + 2] * 255);
      x[q + 3] = u8(X[q + 3] * 255);
    }
    const r = { v: buf, i: this.I.slice(0, this.ni), x };
    if (anchor) r.anchor = this.Q.slice(0, n * 3);
    return r;
  }
}
const TMP = new Float32Array(NA);
export function readA(src, t, A, o) {
  const b = t * 32,
    { U, S, H } = src;
  A[o] = U[b + 20];
  A[o + 1] = U[b + 21];
  A[o + 2] = U[b + 22];
  A[o + 3] = U[b + 23];
  A[o + 4] = S[b + 24];
  A[o + 5] = S[b + 25];
  A[o + 6] = S[b + 26];
  A[o + 7] = S[b + 27];
  A[o + 8] = U[b + 31];
  const pk = H[t * 16 + 9] & 0x7fff;
  A[o + 9] = pk & 63;
  A[o + 10] = (pk >> 6) & 63;
  A[o + 11] = S[b + 15];
}

export function balance(out, v0 = 0, v1 = out.nv, gain = 1) {
  const X = out.X,
    n = v1 - v0;
  if (n <= 0) return;
  for (let ch = 0; ch < 2; ch++) {
    let m = 0;
    for (let i = v0; i < v1; i++) m += X[i * 4 + ch];
    m /= n;
    if (m <= 1e-4) continue;
    for (let it = 0; it < 2; it++) {
      let m2 = 0;
      for (let i = v0; i < v1; i++) {
        const v = clamp(X[i * 4 + ch] / m, 0.05, 1.95);
        X[i * 4 + ch] = v;
        m2 += v;
      }
      m = m2 / n;
    }
    if (gain !== 1) for (let i = v0; i < v1; i++) X[i * 4 + ch] = clamp(1 + (X[i * 4 + ch] - 1) * gain, 0.05, 1.95);
  }
}
