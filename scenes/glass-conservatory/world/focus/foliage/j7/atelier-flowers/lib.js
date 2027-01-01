export const TAU = Math.PI * 2,
  GOLD = 2.399963,
  D2R = Math.PI / 180,
  UP = [0, 1, 0];
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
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
export const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
export const dirAE = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];

export const flat = (v, n) => {
  const d = dot(v, n),
    r = [v[0] - n[0] * d, v[1] - n[1] * d, v[2] - n[2] * d];
  return len(r) < 1e-5 ? perp(n) : norm(r);
};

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
  r.g = (sd = 1) => (r() + r() + r() + r() - 2) * 1.732 * sd;
  r.i = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.pick = (L) => L[Math.floor(r() * L.length) % L.length];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}

export function along(P, t) {
  const n = P.length - 1,
    f = clamp(t) * n,
    i = Math.min(n - 1, f | 0);
  return mix3(P[i], P[i + 1], f - i);
}
export function tanAt(P, t) {
  const n = P.length - 1,
    f = clamp(t) * n;
  return norm(sub(along(P, (f + 0.6) / n), along(P, (f - 0.6) / n)));
}
export function bez(a, b, c, n = 5) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    o.push(mix3(mix3(a, b, t), mix3(b, c, t), t));
  }
  return o;
}

export class Buf {
  constructor(cap = 4096) {
    this.d = new Float32Array(cap * 20);
    this.I = new Uint32Array(cap * 6);
    this.n = 0;
    this.ni = 0;
    this.col = [0.03, 0.06, 0.025];
    this.ao = 0.9;
    this.w = [0, 0, 0, 0.5];
    this.e = [3, 0.4, 0.5, 0.2];
    this.marks = [];
  }
  room(nv, ni) {
    if ((this.n + nv) * 20 > this.d.length) {
      const D = new Float32Array(Math.max(this.d.length * 2, (this.n + nv) * 20));
      D.set(this.d);
      this.d = D;
    }
    if (this.ni + ni > this.I.length) {
      const I = new Uint32Array(Math.max(this.I.length * 2, this.ni + ni));
      I.set(this.I);
      this.I = I;
    }
  }
  v(x, y, z, nx, ny, nz, u, v, r, g, b, ao, sw, fl) {
    if ((this.n + 1) * 20 > this.d.length) this.room(1, 0);
    const d = this.d,
      o = this.n * 20,
      w = this.w,
      e = this.e;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = nx;
    d[o + 4] = ny;
    d[o + 5] = nz;
    d[o + 6] = u;
    d[o + 7] = v;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = ao;
    d[o + 12] = Math.round(sw * 48) / 48;
    d[o + 13] = w[1];
    d[o + 14] = Math.round(fl * 16) / 16;
    d[o + 15] = w[3];
    d[o + 16] = e[0];
    d[o + 17] = e[1];
    d[o + 18] = e[2];
    d[o + 19] = e[3];
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) this.room(0, 3);
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  smooth(v0, i0, keep = 0) {
    const d = this.d,
      I = this.I,
      n = this.n - v0,
      A = new Float32Array(n * 3);
    let agree = 0;
    for (let i = i0; i < this.ni; i += 3) {
      const a = I[i] * 20,
        b = I[i + 1] * 20,
        c = I[i + 2] * 20;
      const ux = d[b] - d[a],
        uy = d[b + 1] - d[a + 1],
        uz = d[b + 2] - d[a + 2],
        vx = d[c] - d[a],
        vy = d[c + 1] - d[a + 1],
        vz = d[c + 2] - d[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      agree += x * d[a + 3] + y * d[a + 4] + z * d[a + 5];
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
      const o = (v0 + k) * 20 + 3;
      let x = A[k * 3] * s,
        y = A[k * 3 + 1] * s,
        z = A[k * 3 + 2] * s,
        l = Math.hypot(x, y, z);
      if (l < 1e-14) continue;
      x /= l;
      y /= l;
      z /= l;
      if (keep) {
        x += (d[o] - x) * keep;
        y += (d[o + 1] - y) * keep;
        z += (d[o + 2] - z) * keep;
        l = Math.hypot(x, y, z) || 1;
        x /= l;
        y /= l;
        z /= l;
      }
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z;
    }
  }
  build() {
    const n = this.n,
      d = this.d,
      g = {
        position: new Float32Array(n * 3),
        normal: new Float32Array(n * 3),
        uv: new Float32Array(n * 2),
        color: new Float32Array(n * 4),
        wind: new Float32Array(n * 4),
        extra: new Float32Array(n * 4),
        index: this.I.slice(0, this.ni),
      };
    for (let i = 0; i < n; i++) {
      const o = i * 20;
      for (let k = 0; k < 3; k++) {
        g.position[i * 3 + k] = d[o + k];
        g.normal[i * 3 + k] = d[o + 3 + k];
      }
      g.uv[i * 2] = d[o + 6];
      g.uv[i * 2 + 1] = d[o + 7];
      for (let k = 0; k < 4; k++) {
        g.color[i * 4 + k] = clamp(d[o + 8 + k]);
        g.wind[i * 4 + k] = d[o + 12 + k];
        g.extra[i * 4 + k] = d[o + 16 + k];
      }
    }
    return g;
  }
}

export function tube(B, P, rad, seg = 5, o = {}) {
  const n = P.length - 1;
  if (n < 1) return;
  const rf = typeof rad === 'function' ? rad : () => rad,
    c0 = o.c0 || B.col,
    c1 = o.c1 || c0,
    w0 = o.w0 ?? B.w[0],
    w1 = o.w1 ?? w0,
    a0 = o.a0 ?? B.ao,
    a1 = o.a1 ?? a0;
  const v0 = B.n,
    fl = o.flat || 1;
  let N = null;
  B.room((n + 1) * seg, n * seg * 6);
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    N = N ? flat(N, T) : o.side ? flat(o.side, T) : perp(T);
    const Bn = cross(T, N),
      t = i / n,
      r = rf(t),
      p = P[i],
      c = o.cf ? o.cf(t) : mix3(c0, c1, t),
      sw = mix(w0, w1, t),
      ao = mix(a0, a1, t);
    for (let k = 0; k < seg; k++) {
      const an = (k / seg) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const dx = N[0] * ca + Bn[0] * sa,
        dy = N[1] * ca + Bn[1] * sa,
        dz = N[2] * ca + Bn[2] * sa;
      const ex = N[0] * ca + Bn[0] * sa * fl,
        ey = N[1] * ca + Bn[1] * sa * fl,
        ez = N[2] * ca + Bn[2] * sa * fl;
      B.v(
        p[0] + ex * r,
        p[1] + ey * r,
        p[2] + ez * r,
        dx,
        dy,
        dz,
        0.5 + 0.2 * ca,
        t,
        c[0],
        c[1],
        c[2],
        ao,
        sw,
        o.fl || 0,
      );
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = v0 + i * seg + k,
        b = v0 + i * seg + ((k + 1) % seg);
      B.t(a, b, b + seg);
      B.t(a, b + seg, a + seg);
    }
}

export function spindle(B, p, dir, L, R, o = {}) {
  const n = o.n || 5,
    P = [],
    bend = o.bend || [0, 0, 0];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    P.push(mad(mad(p, dir, L * t), bend, L * t * t));
  }
  const k = o.k || 0.8,
    prof = o.prof || ((t) => Math.sin(Math.PI * (0.06 + 0.94 * t) ** k) ** 0.75);
  tube(B, P, (t) => Math.max(R * 0.03, R * prof(t)), o.seg || 5, o);
}
