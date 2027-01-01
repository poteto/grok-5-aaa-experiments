export const TAU = Math.PI * 2,
  UP = [0, 1, 0],
  MM = 0.001;
export const PETAL = 1,
  SOLID = 3;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (n) => (Math.abs(n[1]) < 0.9 ? norm(cross(n, UP)) : norm(cross(n, [1, 0, 0])));
export const flat = (v, n) => {
  const r = mad(v, n, -dot(v, n));
  return len(r) < 1e-6 ? perp(n) : norm(r);
};
export const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
export const bez = (a, b, c, t) => mix3(mix3(a, b, t), mix3(b, c, t), t);

export function rng(seed) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  const r = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r();
  r();
  r.r = (a, b) => a + (b - a) * r();
  r.s = (a = 1) => (r() * 2 - 1) * a;
  r.g = (sd = 1) => (r() + r() + r() + r() - 2) * 1.732 * sd;
  r.i = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}
const hash = (x, y, z) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
export function noise(x, y = 0, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(hash(i, j, k), hash(i + 1, j, k), u),
    b = mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u),
    c = mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u),
    d = mix(hash(i, j, k + 1), hash(i + 1, j + 1, k + 1), u);
  return mix(mix(a, b, v), mix(c, d, v), w);
}

const grow = (A, n) => {
  const B = new A.constructor(Math.max(n, A.length * 2));
  B.set(A);
  return B;
};

export class Mesh {
  constructor(cap = 32768) {
    this.n = 0;
    this.ni = 0;
    this.P = new Float32Array(cap * 3);
    this.N = new Float32Array(cap * 3);
    this.C = new Float32Array(cap * 4);
    this.E = new Float32Array(cap * 4);
    this.S = new Float32Array(cap * 4);
    this.K = new Float32Array(cap);
    this.G = new Int32Array(cap);
    this.grp = 0;
    this.UV = new Float32Array(cap * 2);
    this.I = new Uint32Array(cap * 6);
    this.c = [0.1, 0.1, 0.1];
    this.rough = 0.7;
    this.tr = 0.8;
    this.kind = PETAL;
    this.sheen = 0.1;
    this.cav = 1;
    this.ba = 0;
    this.bb = 0;
    this.w = 1;
    this.soft = 0;
    this.u = 0;
    this.vv = 0;
    this.ao = 1;
  }
  mat(kind, rough, tr, sheen, c) {
    this.kind = kind;
    this.rough = rough;
    this.tr = tr;
    this.sheen = sheen;
    if (c) this.c = c;
    this.cav = 1;
  }
  room(nv, ni) {
    if (this.n + nv > this.K.length) {
      const m = this.n + nv;
      this.P = grow(this.P, m * 3);
      this.N = grow(this.N, m * 3);
      this.C = grow(this.C, m * 4);
      this.E = grow(this.E, m * 4);
      this.S = grow(this.S, m * 4);
      this.K = grow(this.K, m);
      this.G = grow(this.G, m);
      this.UV = grow(this.UV, m * 2);
    }
    if (this.ni + ni > this.I.length) this.I = grow(this.I, this.ni + ni);
  }
  uv(T, u, v) {
    this.u = T.u0 + T.du * u;
    this.vv = T.v0 + T.dv * (1 - v);
  }
  v(p, n, c = this.c) {
    if (this.n >= this.K.length) this.room(1, 0);
    const i = this.n++,
      a = i * 3,
      b = i * 4;
    this.P[a] = p[0];
    this.P[a + 1] = p[1];
    this.P[a + 2] = p[2];
    this.N[a] = n[0];
    this.N[a + 1] = n[1];
    this.N[a + 2] = n[2];
    this.C[b] = c[0];
    this.C[b + 1] = c[1];
    this.C[b + 2] = c[2];
    this.C[b + 3] = this.ao;
    this.K[i] = this.cav;
    this.G[i] = this.grp;
    this.UV[i * 2] = this.u;
    this.UV[i * 2 + 1] = this.vv;
    this.E[b] = this.rough;
    this.E[b + 1] = this.tr;
    this.E[b + 2] = this.kind;
    this.E[b + 3] = this.sheen;
    this.S[b] = this.ba;
    this.S[b + 1] = this.bb;
    this.S[b + 2] = this.w;
    this.S[b + 3] = this.soft;
    return i;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) this.room(0, 3);
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  smooth(v0, i0) {
    const { P, N, I } = this,
      n = this.n - v0,
      A = new Float32Array(n * 3);
    let agree = 0;
    for (let i = i0; i < this.ni; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      agree += x * N[a] + y * N[a + 1] + z * N[a + 2];
      for (let k = 0; k < 3; k++) {
        const q = (I[i + k] - v0) * 3;
        A[q] += x;
        A[q + 1] += y;
        A[q + 2] += z;
      }
    }
    const s = agree < 0 ? -1 : 1;
    if (s < 0)
      for (let i = i0; i < this.ni; i += 3) {
        const t = I[i + 1];
        I[i + 1] = I[i + 2];
        I[i + 2] = t;
      }
    for (let k = 0; k < n; k++) {
      const o = (v0 + k) * 3,
        x = A[k * 3],
        y = A[k * 3 + 1],
        z = A[k * 3 + 2],
        l = Math.hypot(x, y, z);
      if (l < 1e-24) continue;
      N[o] = (x / l) * s;
      N[o + 1] = (y / l) * s;
      N[o + 2] = (z / l) * s;
    }
  }
  take(a, b = a, f = 0) {
    this.c = f ? mix3(a.col, b.col, f) : a.col;
    this.ao = mix(a.ao, b.ao, f);
    this.tr = mix(a.tr, b.tr, f);
    this.rough = a.rough;
    this.kind = a.kind;
    this.sheen = a.sheen;
    this.ba = a.ba;
    this.bb = a.bb;
    this.w = mix(a.w, b.w, f);
    this.soft = mix(a.soft, b.soft, f);
    this.cav = 1;
  }
  copy(plant, pc) {
    const g = plant.geometry,
      S = plant.skin,
      v0 = this.n;
    this.room(pc.n, pc.tris.length * 3);
    this.P.set(g.position.subarray(pc.v0 * 3, (pc.v0 + pc.n) * 3), v0 * 3);
    this.N.set(g.normal.subarray(pc.v0 * 3, (pc.v0 + pc.n) * 3), v0 * 3);
    this.UV.set(g.uv.subarray(pc.v0 * 2, (pc.v0 + pc.n) * 2), v0 * 2);
    this.C.set(g.color.subarray(pc.v0 * 4, (pc.v0 + pc.n) * 4), v0 * 4);
    this.E.set(g.extra.subarray(pc.v0 * 4, (pc.v0 + pc.n) * 4), v0 * 4);
    this.S.set(S.subarray(pc.v0 * 4, (pc.v0 + pc.n) * 4), v0 * 4);
    this.K.fill(-1, v0, v0 + pc.n);
    this.G.fill(this.grp, v0, v0 + pc.n);
    this.n += pc.n;
    for (const t of pc.tris) for (let j = 0; j < 3; j++) this.I[this.ni++] = g.index[t + j] - pc.v0 + v0;
  }
  flip(v0, i0) {
    for (let i = i0; i < this.ni; i += 3) {
      const t = this.I[i + 1];
      this.I[i + 1] = this.I[i + 2];
      this.I[i + 2] = t;
    }
    for (let j = v0 * 3; j < this.n * 3; j++) this.N[j] = -this.N[j];
  }
  get tris() {
    return this.ni / 3;
  }
  free() {
    this.P = this.N = this.C = this.E = this.S = this.K = this.G = this.UV = this.I = null;
  }
  out() {
    const n = this.n;
    return {
      geometry: {
        position: this.P.slice(0, n * 3),
        normal: this.N.slice(0, n * 3),
        uv: this.UV.slice(0, n * 2),
        color: this.C.slice(0, n * 4),
        extra: this.E.slice(0, n * 4),
        index: this.I.slice(0, this.ni),
        pieces: this.G.slice(0, n),
      },
      skin: this.S.slice(0, n * 4),
    };
  }
}

export function grid(M, rows, cols, at) {
  const nv = rows.length - 1,
    nu = cols.length - 1,
    w = nu + 1,
    v0 = M.n,
    i0 = M.ni,
    o = { p: null, n: UP, c: M.c };
  M.room((nv + 1) * w, nv * nu * 6);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      o.c = M.c;
      at(rows[j], cols[i], o, j, i);
      M.v(o.p, o.n, o.c);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      if (i < nu / 2) {
        M.t(a, b, d);
        M.t(a, d, c);
      } else {
        M.t(a, b, c);
        M.t(b, d, c);
      }
    }
  M.smooth(v0, i0);
  return v0;
}
export const steps = (n, f) => Array.from({ length: n + 1 }, (_, i) => (f ? f(i / n) : i / n));

export function tube(M, P, rad, o = {}) {
  const n = P.length - 1,
    seg = o.seg || 6,
    rf = typeof rad === 'function' ? rad : () => rad,
    v0 = M.n,
    i0 = M.ni,
    fl = o.flat || 1;
  let N = null;
  M.room((n + 1) * seg + 2, n * seg * 6 + seg * 6);
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    N = N ? flat(N, T) : o.side ? flat(o.side, T) : perp(T);
    const B = cross(T, N),
      t = o.ts ? o.ts[i] : i / n,
      p = P[i];
    if (o.hook) o.hook(t, i);
    const c0 = o.cf && !o.ca ? o.cf(t, 0) : M.c;
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        r = rf(t, a);
      const d = [N[0] * ca + B[0] * sa, N[1] * ca + B[1] * sa, N[2] * ca + B[2] * sa];
      const e = fl === 1 ? d : [N[0] * ca + B[0] * sa * fl, N[1] * ca + B[1] * sa * fl, N[2] * ca + B[2] * sa * fl];
      if (o.tile) M.uv(o.tile, 0.5 + 0.45 * ca, o.vmap ? o.vmap(t) : t);
      if (o.ha) o.ha(t, a);
      M.v(mad(p, e, r), d, o.ca ? o.cf(t, a) : c0);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = v0 + i * seg + k,
        b = v0 + i * seg + ((k + 1) % seg);
      M.t(a, b, b + seg);
      M.t(a, b + seg, a + seg);
    }
  if (o.cap) {
    const T = norm(sub(P[n], P[n - 1])),
      c = M.v(mad(P[n], T, o.cap === true ? rf(1, 0) * 0.6 : o.cap), T, o.cf ? o.cf(1, 0) : M.c);
    for (let k = 0; k < seg; k++) M.t(v0 + n * seg + k, v0 + n * seg + ((k + 1) % seg), c);
  }
  if (o.cap0) {
    const T = norm(sub(P[0], P[1])),
      c = M.v(mad(P[0], T, rf(0, 0) * 0.5), T, o.cf ? o.cf(0, 0) : M.c);
    for (let k = 0; k < seg; k++) M.t(v0 + ((k + 1) % seg), v0 + k, c);
  }
  M.smooth(v0, i0);
  return v0;
}
