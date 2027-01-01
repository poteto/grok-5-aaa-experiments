import { mm, I0, free } from './record.js';

export const LAYOUT = [
  ['P', 3],
  ['N', 3],
  ['U', 2],
  ['V', 2],
  ['C', 4],
  ['W', 4],
];

export class Store {
  constructor(cap = 4096) {
    this.cap = cap;
    this.n = 0;
    this.m = 0;
    for (const [k, s] of LAYOUT) this[k] = new Float32Array(cap * s);
    this.I = new Uint32Array(cap * 6);
  }
  grow(need = 0) {
    let c = this.cap * 2;
    while (c < need) c *= 2;
    this.cap = c;
    for (const [k, s] of LAYOUT) {
      const o = new Float32Array(c * s);
      o.set(this[k]);
      this[k] = o;
    }
  }
  free() {
    free(this);
  }
  tri(a, b, c) {
    if (this.m + 3 > this.I.length) {
      const o = new Uint32Array(this.I.length * 2);
      o.set(this.I);
      this.I = o;
    }
    this.I[this.m++] = a;
    this.I[this.m++] = b;
    this.I[this.m++] = c;
  }
  copy(s, n0, n1) {
    const n = n1 - n0;
    if (this.n + n > this.cap) this.grow(this.n + n);
    for (const [k, w] of LAYOUT) this[k].set(s[k].subarray(n0 * w, n1 * w), this.n * w);
    this.n += n;
    return this.n - n;
  }
  view() {
    const n = this.n;
    return {
      positions: this.P.subarray(0, n * 3),
      normals: this.N.subarray(0, n * 3),
      uvs: this.U.subarray(0, n * 2),
      uvs2: this.V.subarray(0, n * 2),
      colors: this.C.subarray(0, n * 4),
      tangents: this.W.subarray(0, n * 4),
      indices: this.I.subarray(0, this.m),
    };
  }
  data() {
    const n = this.n;
    return {
      positions: this.P.slice(0, n * 3),
      normals: this.N.slice(0, n * 3),
      uvs: this.U.slice(0, n * 2),
      uvs2: this.V.slice(0, n * 2),
      colors: this.C.slice(0, n * 4),
      tangents: this.W.slice(0, n * 4),
      indices: this.I.slice(0, this.m),
    };
  }
}

export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const hash = (x, y = 0, z = 0) => {
  let h =
    Math.imul((x * 4096) | 0, 374761393) ^ Math.imul((y * 4096) | 0, 668265263) ^ Math.imul((z * 4096) | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = sstep(0, 1, x - i),
    v = sstep(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export function noise3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    u = sstep(0, 1, x - i),
    v = sstep(0, 1, y - j),
    w = sstep(0, 1, z - k);
  const l = (d) =>
    mix(mix(hash(i, j, k + d), hash(i + 1, j, k + d), u), mix(hash(i, j + 1, k + d), hash(i + 1, j + 1, k + d), u), v);
  return mix(l(0), l(1), w);
}
export function rng(seed = 1) {
  let s = (Math.floor(seed * 7919) * 2654435761) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f.r = (a = 0, b = 1) => a + (b - a) * f();
  return f;
}
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const xp = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z + m[3],
  m[4] * x + m[5] * y + m[6] * z + m[7],
  m[8] * x + m[9] * y + m[10] * z + m[11],
];
export const xd = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z,
  m[4] * x + m[5] * y + m[6] * z,
  m[8] * x + m[9] * y + m[10] * z,
];
export const scaleOf = (m) => Math.hypot(m[0], m[4], m[8]);
export function inv(m) {
  const [a, b, c, d, e, f, g, h, i, j, k, l] = m,
    A = f * k - g * j,
    B = g * i - e * k,
    C = e * j - f * i,
    s = 1 / (a * A + b * B + c * C || 1);
  const r = [
    A * s,
    (c * j - b * k) * s,
    (b * g - c * f) * s,
    0,
    B * s,
    (a * k - c * i) * s,
    (c * e - a * g) * s,
    0,
    C * s,
    (b * i - a * j) * s,
    (a * f - b * e) * s,
    0,
  ];
  for (let q = 0; q < 3; q++) r[q * 4 + 3] = -(r[q * 4] * d + r[q * 4 + 1] * h + r[q * 4 + 2] * l);
  return r;
}
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const RX = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
};
export const RY = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
};
export const RZ = (d) => {
  const c = Math.cos(d * D2R),
    s = Math.sin(d * D2R);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
};
export const SC = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
export { mm, I0 };

export class Out {
  constructor(b = new Store()) {
    this.b = b;
    this.M = I0;
    this.s = null;
    this.level = 0;
    this.tol = 0.1;
    this.err = 0;
    this.uvf = null;
    this.raw = false;
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0, e = 0, ao = 1, k = 1) {
    const b = this.b,
      s = this.s,
      M = this.M;
    if (b.n >= b.cap) b.grow();
    const i = b.n++,
      i3 = i * 3,
      i2 = i * 2,
      i4 = i * 4;
    const Y = M[4] * x + M[5] * y + M[6] * z + M[7];
    b.P[i3] = M[0] * x + M[1] * y + M[2] * z + M[3];
    b.P[i3 + 1] = Y;
    b.P[i3 + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
    const A = M[0] * nx + M[1] * ny + M[2] * nz,
      B = M[4] * nx + M[5] * ny + M[6] * nz,
      C = M[8] * nx + M[9] * ny + M[10] * nz,
      l = 1 / (Math.sqrt(A * A + B * B + C * C) || 1);
    b.N[i3] = A * l;
    b.N[i3 + 1] = B * l;
    b.N[i3 + 2] = C * l;
    if (this.uvf) {
      const t = this.uvf(x, y, z);
      u = t[0];
      w = t[1];
    }
    if (s.id === 10 || this.raw) {
      b.U[i2] = u;
      b.U[i2 + 1] = w;
    } else {
      b.U[i2] = u + s.uo;
      b.U[i2 + 1] = w + s.vo;
    }
    b.V[i2] = s.id;
    b.V[i2 + 1] = s.seed;
    let o = s.ao * ao;
    if (s.ground !== null && s.ground !== undefined) {
      const h = (Y - s.ground) / s.gr;
      if (h < 1) o *= 0.45 + 0.55 * Math.sqrt(Math.max(h, 0));
    }
    b.C[i4] = s.c[0] * k;
    b.C[i4 + 1] = s.c[1] * k;
    b.C[i4 + 2] = s.c[2] * k;
    b.C[i4 + 3] = o;
    b.W[i4] = s.wear * e;
    b.W[i4 + 1] = s.cav + (1 - ao);
    b.W[i4 + 2] = s.pol;
    b.W[i4 + 3] = s.x;
    return i;
  }
  t(a, b, c) {
    if (a === b || b === c || a === c) return;
    const B = this.b,
      P = B.P,
      N = B.N,
      i = a * 3,
      j = b * 3,
      k = c * 3;
    const ux = P[j] - P[i],
      uy = P[j + 1] - P[i + 1],
      uz = P[j + 2] - P[i + 2],
      vx = P[k] - P[i],
      vy = P[k + 1] - P[i + 1],
      vz = P[k + 2] - P[i + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-16) return;
    if (cx * (N[i] + N[j] + N[k]) + cy * (N[i + 1] + N[j + 1] + N[k + 1]) + cz * (N[i + 2] + N[j + 2] + N[k + 2]) < 0)
      B.tri(a, c, b);
    else B.tri(a, b, c);
  }
  quad(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
  strip(A, B, closed = false) {
    if (!A || !B) return;
    const n = A.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      this.quad(A[i], A[j], B[j], B[i]);
    }
  }
  at(m, f) {
    const keep = this.M;
    this.M = mm(keep, m);
    try {
      return f();
    } finally {
      this.M = keep;
    }
  }
  with(o, f) {
    const keep = this.s;
    this.s = { ...keep, ...o };
    try {
      return f();
    } finally {
      this.s = keep;
    }
  }
  uv(f, g) {
    const keep = this.uvf;
    this.uvf = f;
    try {
      return g();
    } finally {
      this.uvf = keep;
    }
  }
  seg(r, lo = 8, hi = 128, mult = 4) {
    const R = Math.max(r * this.scale, 1e-3),
      e = Math.min(this.tol, R * 0.5);
    return clamp(Math.ceil(Math.PI / Math.acos(clamp(1 - e / R, -1, 0.99999)) / mult) * mult, lo, hi);
  }
  steps(L, k = 8, lo = 1, hi = 64) {
    return clamp(Math.ceil((L * this.scale) / (this.tol * k)), lo, hi);
  }
  dev(d) {
    const w = d * this.scale;
    if (w > this.err) this.err = w;
  }
  loss(d) {
    const w = d * this.scale;
    if (w > this.stepErr) this.stepErr = w;
  }
  get scale() {
    return scaleOf(this.M);
  }
  world(x, y, z) {
    return xp(this.M, x, y, z);
  }
  renorm(n0, m0, n1 = this.b.n, m1 = this.b.m) {
    const { P, N, I } = this.b;
    N.fill(0, n0 * 3, n1 * 3);
    for (let t = m0; t < m1; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const q of [a, b, c])
        if (q >= n0 * 3 && q < n1 * 3) {
          N[q] += x;
          N[q + 1] += y;
          N[q + 2] += z;
        }
    }
    for (let q = n0 * 3; q < n1 * 3; q += 3) {
      const l = Math.hypot(N[q], N[q + 1], N[q + 2]) || 1;
      N[q] /= l;
      N[q + 1] /= l;
      N[q + 2] /= l;
    }
  }
}
