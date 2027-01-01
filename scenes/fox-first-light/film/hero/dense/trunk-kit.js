export const TAU = Math.PI * 2,
  PI = Math.PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const angd = (a, b) => {
  const d = a - b;
  return d - TAU * Math.round(d / TAU);
};
export const MARK = 512;

export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x51ed270b, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.i = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.g = () => (f() + f() + f() + f() - 2) * 1.732;
  f.sg = () => (f() < 0.5 ? -1 : 1);
  return f;
}
export function hash(x, y, z = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const NT = 64,
  NM = 63,
  TAB = new Float32Array(NT * NT * 4);
{
  const R = rng(77);
  for (let i = 0; i < TAB.length; i++) TAB[i] = R() * 2 - 1;
}
export function vn(x, y, s = 0) {
  const fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const o = ((s * 977) | 0) & 4095,
    i0 = (fx + o) & NM,
    i1 = (i0 + 1) & NM,
    j0 = ((fy + (o >> 3)) & 255) * NT,
    j1 = ((fy + (o >> 3) + 1) & 255) * NT;
  const a = TAB[j0 + i0],
    b = TAB[j0 + i1],
    c = TAB[j1 + i0],
    d = TAB[j1 + i1];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

export function cn(th, s, k, l, seed = 0) {
  const x = (th / TAU) * k,
    y = s * l,
    fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const i0 = ((fx % k) + k) % k,
    i1 = (i0 + 1) % k,
    o = ((seed * 131) | 0) & 1023,
    j0 = ((fy + o) & 255) * NT,
    j1 = ((fy + o + 1) & 255) * NT,
    q = (o >> 2) & NM;
  const a = TAB[j0 + ((i0 + q) & NM)],
    b = TAB[j0 + ((i1 + q) & NM)],
    c = TAB[j1 + ((i0 + q) & NM)],
    d = TAB[j1 + ((i1 + q) & NM)];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

const F = [
  ['P', 3, Float32Array],
  ['N', 3, Float32Array],
  ['C', 3, Float32Array],
  ['Bc', 3, Float32Array],
  ['R', 1, Float32Array],
  ['AO', 1, Float32Array],
  ['M', 1, Uint8Array],
  ['UV', 2, Float32Array],
  ['X', 4, Float32Array],
  ['W', 1, Float32Array],
  ['K', 1, Float32Array],
  ['GB', 8, Float32Array],
  ['G', 2, Float32Array],
  ['N0', 3, Float32Array],
  ['LT', 1, Float32Array],
  ['TN', 1, Float32Array],
  ['OC', 1, Float32Array],
  ['LD', 1, Float32Array],
];
export class Store {
  constructor(cap = 100000) {
    this.cap = cap;
    this.n = 0;
    this.ni = 0;
    for (const [k, w, T] of F) this[k] = new T(cap * w);
    this.I = new Uint32Array(cap * 6);
  }
  grow(k) {
    if (this.n + k <= this.cap) return;
    const c = Math.max(this.cap * 2, this.n + k);
    for (const [n, w, T] of F) {
      const b = new T(c * w);
      b.set(this[n]);
      this[n] = b;
    }
    this.cap = c;
  }
  add() {
    if (this.n >= this.cap) this.grow(1);
    const i = this.n++;
    this.LT[i] = 0;
    this.TN[i] = 0;
    this.OC[i] = 1;
    this.LD[i] = 1;
    this.AO[i] = 1;
    this.K[i] = 0;
    this.R[i] = 0.6;
    this.W[i] = 0;
    this.M[i] = 0;
    this.X.fill(0, i * 4, i * 4 + 4);
    this.GB.fill(0, i * 8, i * 8 + 8);
    return i;
  }
  copy(a) {
    const i = this.add();
    for (const [k, w] of F) for (let c = 0; c < w; c++) this[k][i * w + c] = this[k][a * w + c];
    return i;
  }
  pos(i, x, y, z) {
    this.P[i * 3] = x;
    this.P[i * 3 + 1] = y;
    this.P[i * 3 + 2] = z;
    return i;
  }
  col(i, r, g, b) {
    const o = i * 3;
    this.C[o] = this.Bc[o] = r;
    this.C[o + 1] = this.Bc[o + 1] = g;
    this.C[o + 2] = this.Bc[o + 2] = b;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const t = new Uint32Array(this.I.length * 2);
      t.set(this.I);
      this.I = t;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  smooth(v0, i0, v1 = this.n, i1 = this.ni) {
    const P = this.P,
      N = this.N,
      I = this.I;
    N.fill(0, v0 * 3, v1 * 3);
    for (let i = i0; i < i1; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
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
    for (let i = v0 * 3; i < v1 * 3; i += 3) {
      const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]);
      if (l > 1e-14) {
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      } else {
        N[i] = this.N0[i];
        N[i + 1] = this.N0[i + 1];
        N[i + 2] = this.N0[i + 2];
      }
    }
  }
  face(v0, i0, sign = 1) {
    let s = 0;
    for (let i = v0 * 3; i < this.n * 3; i++) s += this.N[i] * this.N0[i];
    if (s * sign < 0) {
      for (let i = v0 * 3; i < this.n * 3; i++) this.N[i] = -this.N[i];
      for (let i = i0; i < this.ni; i += 3) {
        const t = this.I[i + 1];
        this.I[i + 1] = this.I[i + 2];
        this.I[i + 2] = t;
      }
    }
  }
  patch(nu, nv, fn, skip) {
    const v0 = this.n,
      i0 = this.ni,
      W = nu + 1;
    this.grow(W * (nv + 1));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) fn(i / nu, j / nv, i, j);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (skip && skip(i, j)) continue;
        const a = v0 + j * W + i;
        this.quad(a, a + 1, a + W + 1, a + W);
      }
    this.smooth(v0, i0);
    return { v0, i0 };
  }
}

const NA = 20;
export const NC = 21;
export class Surf {
  constructor(g, ax) {
    const R = ax.rings,
      P = g.positions,
      n = R.length;
    this.ax = ax;
    this.C = ax.C;
    this.n = n;
    this.S = Float32Array.from(R, (r) => r.s);
    this.sides = Int32Array.from(R, (r) => r.sides);
    this.off = new Int32Array(n + 1);
    for (let j = 0; j < n; j++) this.off[j + 1] = this.off[j] + R[j].sides;
    const D = (this.D = new Float32Array(this.off[n] * NC)),
      Q = g.grown;
    for (let j = 0; j < n; j++) {
      const r = R[j],
        f = r.f;
      for (let k = 0; k < r.sides; k++) {
        const v = r.v + k,
          o = (this.off[j] + k) * NC;
        D[o] = Math.hypot(P[v * 3] - f.p[0], P[v * 3 + 1] - f.p[1], P[v * 3 + 2] - f.p[2]);
        for (let c = 0; c < 3; c++) {
          D[o + 1 + c] = g.albedo[v * 3 + c];
          D[o + 4 + c] = g.base[v * 3 + c];
        }
        D[o + 7] = g.roughness[v];
        D[o + 8] = g.ao[v];
        for (let c = 0; c < 4; c++) D[o + 9 + c] = g.aux[v * 4 + c];
        D[o + 13] = g.sway[v];
        for (let c = 0; c < 7; c++) D[o + 14 + c] = Q.B[v * 8 + c];
      }
    }
    const a = R[0],
      b = R[n - 1],
      ds = b.s - a.s || 1;
    this.u0 = g.uvs[a.v * 2];
    this.reps = ax.reps;
    this.v0 = g.uvs[a.v * 2 + 1] - (a.s / ds) * (g.uvs[b.v * 2 + 1] - g.uvs[a.v * 2 + 1]);
    this.kv = (g.uvs[b.v * 2 + 1] - g.uvs[a.v * 2 + 1]) / ds;
    const ku = Q.G[a.v * 2] / (this.u0 || 1);
    this.gu0 = Q.G[a.v * 2];
    this.greps = Q.G[(a.v + a.sides) * 2] - this.gu0;
    this.gkv = (Q.G[b.v * 2 + 1] - Q.G[a.v * 2 + 1]) / ds;
    this.gv0 = Q.G[a.v * 2 + 1] - a.s * this.gkv;
    void ku;
  }
  find(s) {
    let lo = 0,
      hi = this.n - 1;
    const S = this.S;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (S[m] <= s) lo = m;
      else hi = m;
    }
    return lo;
  }
  ring(j, t, c, cub) {
    const n = this.sides[j],
      o = this.off[j],
      D = this.D;
    let x = (t - Math.floor(t)) * n;
    const k = Math.min(n - 1, x | 0),
      u = x - k;
    const b = D[(o + k) * NC + c],
      cc = D[(o + ((k + 1) % n)) * NC + c];
    if (!cub) return b + (cc - b) * u;
    const a = D[(o + ((k + n - 1) % n)) * NC + c],
      d = D[(o + ((k + 2) % n)) * NC + c];
    return b + 0.5 * u * (cc - a + u * (2 * a - 5 * b + 4 * cc - d + u * (3 * (b - cc) + d - a)));
  }
  rad(s, t, j = this.find(s)) {
    const S = this.S,
      u = sat((s - S[j]) / (S[j + 1] - S[j] || 1)),
      b = this.ring(j, t, 0, 1),
      c = this.ring(j + 1, t, 0, 1);
    const a = this.ring(Math.max(0, j - 1), t, 0, 1),
      d = this.ring(Math.min(this.n - 1, j + 2), t, 0, 1);
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  }
  attrs(s, t, out, j = this.find(s)) {
    const u = sat((s - this.S[j]) / (this.S[j + 1] - this.S[j] || 1));
    for (let c = 1; c < NC; c++) {
      const a = this.ring(j, t, c, 0);
      out[c] = a + (this.ring(j + 1, t, c, 0) - a) * u;
    }
    return out;
  }
}
