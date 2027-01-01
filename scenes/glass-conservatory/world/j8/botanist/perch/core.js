export const TAU = Math.PI * 2,
  UP = [0, 1, 0];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const nrm = (a) => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const fract = (x) => x - Math.floor(x);
export function rot(v, k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}
export const perp = (v, t) => {
  const q = mad(v, t, -dot(v, t));
  return len(q) < 1e-5 ? nrm(cross(t, Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0])) : nrm(q);
};
export const P3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
export const P4 = (A, v) => [A[v * 4], A[v * 4 + 1], A[v * 4 + 2], A[v * 4 + 3]];

export function rng(seed) {
  let a = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f.r = (x, y) => x + (y - x) * f();
  f.s = (k = 1) => (f() + f() - 1) * k * 1.5;
  return f;
}
export function hash(x, y = 0, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function wave(r) {
  const k = new Float32Array(64);
  for (let i = 0; i < 64; i++) k[i] = r() * 2 - 1;
  return (x) => {
    x += 640;
    const i = Math.floor(x),
      t = x - i,
      u = t * t * (3 - 2 * t);
    return k[i & 63] + (k[(i + 1) & 63] - k[i & 63]) * u;
  };
}

export function tab(xs, ys) {
  const n = xs.length,
    m = ys.map((_, i) => {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1);
      return (ys[b] - ys[a]) / (xs[b] - xs[a]);
    });
  const f = (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i],
      t = (x - xs[i]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
  const L = new Float32Array(129);
  for (let i = 0; i <= 128; i++) L[i] = f(i / 128);
  return (x) => {
    const q = clamp(x) * 128,
      i = q < 127 ? q | 0 : 127;
    return L[i] + (L[i + 1] - L[i]) * (q - i);
  };
}

export function resample(S, K) {
  const acc = [0];
  for (let i = 1; i < S.length; i++) acc.push(acc[i - 1] + len(sub(S[i], S[i - 1])));
  const L = acc[acc.length - 1] || 1e-6,
    o = [];
  let i = 0;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (i < acc.length - 2 && acc[i + 1] < s) i++;
    o.push(mix3(S[i], S[i + 1], clamp((s - acc[i]) / (acc[i + 1] - acc[i] || 1))));
  }
  return { o, L };
}
export function smooth(S, n = 3) {
  const o = [],
    m = S.length - 1;
  for (let i = 0; i < m; i++) {
    const a = S[Math.max(0, i - 1)],
      b = S[i],
      c = S[i + 1],
      d = S[Math.min(m, i + 2)];
    for (let j = 0; j < n; j++) {
      const t = j / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3),
        ),
      );
    }
  }
  o.push(S[m]);
  return o;
}
export const plen = (S) => {
  let L = 0;
  for (let i = 1; i < S.length; i++) L += len(sub(S[i], S[i - 1]));
  return L;
};

export const VS = 21;
export class Out {
  constructor(cap = 16384) {
    this.cap = cap;
    this.d = new Float32Array(cap * VS);
    this.I = new Uint32Array(cap * 6);
    this.n = 0;
    this.ni = 0;
    this.st = new Float64Array(13);
    this.area = 0;
    this.leaf = true;
    this.flip = false;
    this.fr = new Float32Array(12);
    this.uvs = new Float64Array(8);
  }
  col(c, k = 1) {
    const s = this.st;
    s[0] = c[0] * k;
    s[1] = c[1] * k;
    s[2] = c[2] * k;
  }
  ex(a, b, c, d) {
    const s = this.st;
    s[8] = a;
    s[9] = b;
    s[10] = c;
    s[11] = d;
  }
  wind(w) {
    const s = this.st;
    s[4] = w[0];
    s[5] = w[1];
    s[6] = w[2];
    s[7] = w[3];
  }
  v(x, y, z, nx, ny, nz, u, w, k = 1, dg = 0) {
    if (this.n >= this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * VS);
      d.set(this.d);
      this.d = d;
    }
    const d = this.d,
      o = this.n * VS,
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
    d[o + 8] = s[0] * k;
    d[o + 9] = s[1] * k;
    d[o + 10] = s[2] * k;
    d[o + 11] = s[3] + dg;
    d[o + 12] = s[4];
    d[o + 13] = s[5];
    d[o + 14] = s[6];
    d[o + 15] = s[7];
    d[o + 16] = s[8];
    d[o + 17] = s[9];
    d[o + 18] = s[10];
    d[o + 19] = s[11];
    d[o + 20] = s[12];
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
    const d = this.d,
      A = a * VS,
      B = b * VS,
      C = c * VS;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    if (this.leaf) this.area += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    const I = this.I;
    I[this.ni] = a;
    if (
      cx * (d[A + 3] + d[B + 3] + d[C + 3]) +
        cy * (d[A + 4] + d[B + 4] + d[C + 4]) +
        cz * (d[A + 5] + d[B + 5] + d[C + 5]) <
      0
    ) {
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
  room(nv, ni) {
    while (this.n + nv > this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * VS);
      d.set(this.d);
      this.d = d;
    }
    while (this.ni + ni > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
  }
  get tris() {
    return this.ni / 3;
  }
  renorm(v0, t0, hint, keep = 0) {
    const d = this.d,
      I = this.I,
      n = this.n - v0,
      A = new Float32Array(n * 3);
    let s = 0;
    for (let t = t0; t < this.ni; t += 3) {
      const a = I[t] * VS,
        b = I[t + 1] * VS,
        c = I[t + 2] * VS;
      const ux = d[b] - d[a],
        uy = d[b + 1] - d[a + 1],
        uz = d[b + 2] - d[a + 2],
        vx = d[c] - d[a],
        vy = d[c + 1] - d[a + 1],
        vz = d[c + 2] - d[a + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) {
        const o = (I[t + k] - v0) * 3;
        A[o] += x;
        A[o + 1] += y;
        A[o + 2] += z;
      }
    }
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * VS,
        x = A[i * 3],
        y = A[i * 3 + 1],
        z = A[i * 3 + 2],
        l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-16) continue;
      let nx = x / l,
        ny = y / l,
        nz = z / l;
      if (keep) {
        nx = nx * (1 - keep) + d[o + 3] * keep;
        ny = ny * (1 - keep) + d[o + 4] * keep;
        nz = nz * (1 - keep) + d[o + 5] * keep;
        const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= m;
        ny /= m;
        nz /= m;
      }
      d[o + 3] = nx;
      d[o + 4] = ny;
      d[o + 5] = nz;
    }
  }
  turn(v0, t0) {
    const d = this.d,
      I = this.I;
    for (let i = v0; i < this.n; i++) {
      const o = i * VS;
      d[o + 3] = -d[o + 3];
      d[o + 4] = -d[o + 4];
      d[o + 5] = -d[o + 5];
    }
    for (let t = t0; t < this.ni; t += 3) {
      const b = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = b;
    }
  }
  copy(g, t0, t1, map) {
    const I = g.index,
      P = g.position,
      N = g.normal,
      U = g.uv,
      C = g.color,
      W = g.wind,
      E = g.extra,
      G = g.gain;
    for (let t = t0; t < t1; t++) {
      const v = I[t];
      let m = map[v];
      if (m < 0) {
        if (this.n >= this.cap) {
          this.cap *= 2;
          const d = new Float32Array(this.cap * VS);
          d.set(this.d);
          this.d = d;
        }
        const d = this.d,
          o = this.n * VS;
        m = map[v] = this.n++;
        d[o] = P[v * 3];
        d[o + 1] = P[v * 3 + 1];
        d[o + 2] = P[v * 3 + 2];
        d[o + 3] = N[v * 3];
        d[o + 4] = N[v * 3 + 1];
        d[o + 5] = N[v * 3 + 2];
        d[o + 6] = U[v * 2];
        d[o + 7] = U[v * 2 + 1];
        d[o + 8] = C[v * 4];
        d[o + 9] = C[v * 4 + 1];
        d[o + 10] = C[v * 4 + 2];
        d[o + 11] = G ? G[v] : 0;
        const q = v * 4;
        d[o + 12] = W[q];
        d[o + 13] = W[q + 1];
        d[o + 14] = W[q + 2];
        d[o + 15] = W[q + 3];
        d[o + 16] = E[q];
        d[o + 17] = E[q + 1];
        d[o + 18] = E[q + 2];
        d[o + 19] = E[q + 3];
        d[o + 20] = v;
      }
      if (this.ni >= this.I.length) {
        const J = new Uint32Array(this.I.length * 2);
        J.set(this.I);
        this.I = J;
      }
      this.I[this.ni++] = m;
    }
  }
  build(src) {
    const n = this.n,
      d = this.d,
      G = {
        position: new Float32Array(n * 3),
        normal: new Float32Array(n * 3),
        uv: new Float32Array(n * 2),
        color: new Float32Array(n * 4),
        wind: new Float32Array(n * 4),
        extra: new Float32Array(n * 4),
        gain: new Float32Array(n),
        src: new Uint32Array(n),
        index: this.I.slice(0, this.ni),
      };
    const P = G.position,
      N = G.normal,
      U = G.uv,
      C = G.color,
      W = G.wind,
      E = G.extra,
      GA = G.gain,
      SR = G.src,
      SC = src?.color,
      B = src?.bind ? (G.bind = new Float32Array(n * 3)) : null;
    for (let i = 0, o = 0, a = 0, b = 0, c = 0; i < n; i++, o += VS, a += 3, b += 2, c += 4) {
      P[a] = d[o];
      P[a + 1] = d[o + 1];
      P[a + 2] = d[o + 2];
      N[a] = d[o + 3];
      N[a + 1] = d[o + 4];
      N[a + 2] = d[o + 5];
      U[b] = d[o + 6];
      U[b + 1] = d[o + 7];
      const s = d[o + 20] | 0;
      SR[i] = s;
      const gn = d[o + 11];
      C[c] = d[o + 8];
      C[c + 1] = d[o + 9];
      C[c + 2] = d[o + 10];
      C[c + 3] = SC ? SC[s * 4 + 3] : 0.9;
      GA[i] = gn < -2.4 ? -2.4 : gn > 2.4 ? 2.4 : gn;
      W[c] = d[o + 12];
      W[c + 1] = d[o + 13];
      W[c + 2] = d[o + 14];
      W[c + 3] = d[o + 15];
      E[c] = d[o + 16];
      E[c + 1] = d[o + 17];
      E[c + 2] = d[o + 18];
      E[c + 3] = d[o + 19];
      if (B) {
        B[a] = src.bind[s * 3];
        B[a + 1] = src.bind[s * 3 + 1];
        B[a + 2] = src.bind[s * 3 + 2];
      }
    }
    return G;
  }
}
