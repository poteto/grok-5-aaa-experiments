export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const hash = (i, j = 0, k = 0) => {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function vn(x, y, k = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, k),
    b = hash(i + 1, j, k),
    c = hash(i, j + 1, k),
    d = hash(i + 1, j + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const sn = (x, y, k = 0, o = 3) => {
  let a = 0.5,
    t = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    t += a * vn(x, y, k + i * 17);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 7.1;
    y = y * 2.03 + 3.7;
  }
  return (t / n - 0.5) * 2.8;
};
export function rng(seed) {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 10; i++) f();
  f.r = (a, b) => a + (b - a) * f();
  f.g = () => (f() + f() + f() + f() - 2) * 1.7;
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}

export function cell(x, y, k, out) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let d1 = 9,
    d2 = 9,
    id = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const cx = i + a + 0.15 + 0.7 * hash(i + a, j + b, k),
        cy = j + b + 0.15 + 0.7 * hash(i + a, j + b, k + 1),
        d = Math.hypot(cx - x, cy - y);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash(i + a, j + b, k + 2);
      } else if (d < d2) d2 = d;
    }
  out[0] = d1;
  out[1] = (d2 - d1) * 0.5;
  out[2] = id;
  return out;
}

export const ST = 15;
export class Kit {
  constructor(levels = 4) {
    this.d = [];
    this.n = 0;
    this.L = Array.from({ length: levels }, () => []);
    this.err = new Array(levels).fill(0);
    this.cur = 0;
  }
  v(x, y, z, nx, ny, nz, u, v, r, g, b, a0 = 0, a1 = 0, a2 = 0, a3 = 0) {
    this.d.push(x, y, z, nx, ny, nz, u, v, r, g, b, a0, a1, a2, a3);
    return this.n++;
  }
  tri(a, b, c, L = this.cur) {
    const d = this.d,
      A = a * ST,
      B = b * ST,
      C = c * ST;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const s =
      (uy * vz - uz * vy) * (d[A + 3] + d[B + 3] + d[C + 3]) +
      (uz * vx - ux * vz) * (d[A + 4] + d[B + 4] + d[C + 4]) +
      (ux * vy - uy * vx) * (d[A + 5] + d[B + 5] + d[C + 5]);
    if (s < 0) this.L[L].push(a, c, b);
    else this.L[L].push(a, b, c);
  }
  quad(a, b, c, d, L = this.cur) {
    this.tri(a, b, c, L);
    this.tri(a, c, d, L);
  }
  done() {
    this.d = Float32Array.from(this.d);
    this.L = this.L.map((l) => Uint32Array.from(l));
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const i of this.L[0])
      for (let k = 0; k < 3; k++) {
        const v = this.d[i * ST + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    this.lo = lo;
    this.hi = hi;
    return this;
  }
}

export function normals(P, I, n) {
  const N = new Float32Array(n * 3);
  for (let t = 0; t < I.length; t += 3) {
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
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
    if (l < 1e-20) {
      N[i + 1] = 1;
      continue;
    }
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

export function sweep(K, pts, seg, rad, shade, o = {}) {
  const n = pts.length,
    base = K.n,
    out = [1, 1, 1, 0, 0, 0, 0];
  let S = null,
    L = 0;
  const rings = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    nm = (a) => {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    };
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let tot = 0;
  for (let i = 1; i < n; i++) tot += Math.hypot(...sub(pts[i], pts[i - 1]));
  for (let i = 0; i < n; i++) {
    const T = nm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (!S) S = nm(cr(T, Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    else {
      const q = dt(S, T);
      S = nm([S[0] - T[0] * q, S[1] - T[1] * q, S[2] - T[2] * q]);
    }
    const U = cr(T, S);
    if (i) L += Math.hypot(...sub(pts[i], pts[i - 1]));
    const t = L / (tot || 1),
      ring = [];
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * 6.283185,
        c = Math.cos(a),
        s = Math.sin(a),
        r = rad(t, a);
      const d = [S[0] * c + U[0] * s, S[1] * c + U[1] * s, S[2] * c + U[2] * s];
      let j = 0;
      if (o.jag) {
        if (i === 0 && o.jag0) j = -o.jag(a, 0);
        if (i === n - 1 && o.jag1) j = o.jag(a, 1);
      }
      const p = [pts[i][0] + d[0] * r + T[0] * j, pts[i][1] + d[1] * r + T[1] * j, pts[i][2] + d[2] * r + T[2] * j];
      shade(t, a, out, d);
      K.v(p[0], p[1], p[2], d[0], d[1], d[2], (k / seg) * 6.283 * r, L, ...out);
      ring.push(p);
    }
    rings.push({ ring, T, t });
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = base + i * (seg + 1) + k;
      K.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  const cap = (i, sg, inset) => {
    const { ring, T, t } = rings[i],
      N = T.map((v) => v * sg),
      c = pts[i];
    (o.capShade || shade)(t, 0, out, N);
    const m = K.v(c[0] - N[0] * inset, c[1] - N[1] * inset, c[2] - N[2] * inset, N[0], N[1], N[2], 0, 0, ...out),
      b = K.n;
    for (let k = 0; k <= seg; k++) {
      const p = ring[k];
      K.v(p[0], p[1], p[2], N[0], N[1], N[2], k / seg, 0.01, ...out);
    }
    for (let k = 0; k < seg; k++) K.tri(m, b + k, b + k + 1);
  };
  if (o.cap0) cap(0, -1, o.inset || 0);
  if (o.cap1) cap(n - 1, 1, o.inset || 0);
}
