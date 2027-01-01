export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const UP = [0, 1, 0],
  TAU = Math.PI * 2,
  RAD = Math.PI / 180;
export function rot(v, k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}
export const perp = (v, t) => norm(madd(v, t, -dot(v, t)));

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (x, y) => x + (y - x) * f();
  f.s = (k) => (f() + f() + f() - 1.5) * 2 * k;
  f.pick = (L) => L[Math.min(L.length - 1, (f() * L.length) | 0)];
  return f;
}
export const hash1 = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const wave = (x, s = 0) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return mix(hash1(i + s * 57.3), hash1(i + 1 + s * 57.3), u) * 2 - 1;
};

export function curve(c, x) {
  if (typeof c === 'number') return c;
  if (!c || !c.length) return 0;
  if (x <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++)
    if (x <= c[i][0]) {
      const a = c[i - 1],
        b = c[i],
        t = (x - a[0]) / (b[0] - a[0] || 1);
      const p = c[i - 2] || a,
        q = c[i + 1] || b;
      const m0 = ((b[1] - p[1]) / (b[0] - p[0] || 1)) * (b[0] - a[0]),
        m1 = ((q[1] - a[1]) / (q[0] - a[0] || 1)) * (b[0] - a[0]);
      const t2 = t * t,
        t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * m1;
    }
  return c[c.length - 1][1];
}

export function spline(P, n) {
  const D = P[0].length,
    out = [],
    m = P.length - 1;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * m,
      k = Math.min(m - 1, x | 0),
      t = x - k;
    const a = P[Math.max(0, k - 1)],
      b = P[k],
      c = P[k + 1],
      d = P[Math.min(m, k + 2)],
      o = [];
    for (let j = 0; j < D; j++) {
      const A = k === 0 ? 2 * b[j] - c[j] : a[j],
        E = k + 2 > m ? 2 * c[j] - b[j] : d[j];
      o.push(
        0.5 *
          (2 * b[j] +
            (c[j] - A) * t +
            (2 * A - 5 * b[j] + 4 * c[j] - E) * t * t +
            (3 * b[j] - A - 3 * c[j] + E) * t * t * t),
      );
    }
    out.push(o);
  }
  return out;
}
export function resample(P, K) {
  const D = P[0].length,
    acc = [0];
  for (let i = 1; i < P.length; i++) {
    let s = 0;
    for (let j = 0; j < D; j++) s += (P[i][j] - P[i - 1][j]) ** 2;
    acc.push(acc[i - 1] + Math.sqrt(s));
  }
  const L = acc[acc.length - 1] || 1e-6,
    o = [];
  let i = 0;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    const t = clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1));
    o.push(P[i].map((v, j) => v + (P[i + 1][j] - v) * t));
  }
  return { o, L };
}

export class Out {
  constructor(cap = 8192) {
    this.cap = cap;
    this.d = new Float32Array(cap * 20);
    this.I = new Uint32Array(cap * 4);
    this.n = 0;
    this.ni = 0;
    this.st = new Float32Array(12);
    this.area = 0;
  }
  v(x, y, z, nx, ny, nz, u, w, k = 1, ao = -1) {
    if (this.n >= this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * 20);
      d.set(this.d);
      this.d = d;
    }
    const d = this.d,
      o = this.n * 20,
      s = this.st,
      l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = nx * l;
    d[o + 4] = ny * l;
    d[o + 5] = nz * l;
    d[o + 6] = u;
    d[o + 7] = w;
    d[o + 8] = Math.min(1, s[0] * k);
    d[o + 9] = Math.min(1, s[1] * k);
    d[o + 10] = Math.min(1, s[2] * k);
    d[o + 11] = ao < 0 ? s[3] : ao;
    d[o + 12] = s[4];
    d[o + 13] = s[5];
    d[o + 14] = s[6];
    d[o + 15] = s[7];
    d[o + 16] = s[8];
    d[o + 17] = s[9];
    d[o + 18] = s[10];
    d[o + 19] = s[11];
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20,
      ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    this.area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    const I = this.I;
    I[this.ni] = a;
    if (cx * d[A + 3] + cy * d[A + 4] + cz * d[A + 5] < 0) {
      I[this.ni + 1] = c;
      I[this.ni + 2] = b;
    } else {
      I[this.ni + 1] = b;
      I[this.ni + 2] = c;
    }
    this.ni += 3;
  }
  q(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
  col(c, k = 1) {
    this.st[0] = c[0] * k;
    this.st[1] = c[1] * k;
    this.st[2] = c[2] * k;
  }
  build() {
    const n = this.n,
      d = this.d,
      G = {
        position: new Float32Array(n * 3),
        normal: new Float32Array(n * 3),
        uv: new Float32Array(n * 2),
        color: new Float32Array(n * 4),
        wind: new Float32Array(n * 4),
        extra: new Float32Array(n * 4),
        index: this.I.slice(0, this.ni),
      };
    const P = G.position,
      N = G.normal,
      U = G.uv,
      C = G.color,
      Wd = G.wind,
      E = G.extra;
    for (let i = 0, o = 0, a = 0, b = 0, c = 0; i < n; i++, o += 20, a += 3, b += 2, c += 4) {
      P[a] = d[o];
      P[a + 1] = d[o + 1];
      P[a + 2] = d[o + 2];
      N[a] = d[o + 3];
      N[a + 1] = d[o + 4];
      N[a + 2] = d[o + 5];
      U[b] = d[o + 6];
      U[b + 1] = d[o + 7];
      C[c] = d[o + 8];
      C[c + 1] = d[o + 9];
      C[c + 2] = d[o + 10];
      C[c + 3] = d[o + 11];
      Wd[c] = d[o + 12];
      Wd[c + 1] = d[o + 13];
      Wd[c + 2] = d[o + 14];
      Wd[c + 3] = d[o + 15];
      E[c] = d[o + 16];
      E[c + 1] = d[o + 17];
      E[c + 2] = d[o + 18];
      E[c + 3] = d[o + 19];
    }
    return G;
  }
}
