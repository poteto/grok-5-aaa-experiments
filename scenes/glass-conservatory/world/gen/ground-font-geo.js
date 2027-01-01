import { Mesh, X, makeRng } from './kit.js';
import { clamp, mix, ss } from '../layout.js';
export { clamp, mix, ss };
export const PI = Math.PI,
  TAU = PI * 2;
const NT = new Float32Array(32 * 32 * 32),
  NP = new Int32Array(512);
{
  const r = makeRng(4711);
  for (let i = 0; i < NT.length; i++) NT[i] = r();
  for (let i = 0; i < 512; i++) NP[i] = (r() * 4096) | 0;
}
export function nz3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = (i & 1023) * 31,
    b = (j & 1023) * 407,
    c = (k & 1023) * 2903;
  const h00 = NP[(b + c) & 511] + a,
    h10 = NP[(b + 407 + c) & 511] + a,
    h01 = NP[(b + c + 2903) & 511] + a,
    h11 = NP[(b + 407 + c + 2903) & 511] + a;
  const T = NT;
  const p = T[h00 & 32767],
    q = T[h10 & 32767],
    s = T[h01 & 32767],
    t = T[h11 & 32767];
  const A = p + (T[(h00 + 31) & 32767] - p) * u,
    B = q + (T[(h10 + 31) & 32767] - q) * u,
    C = s + (T[(h01 + 31) & 32767] - s) * u,
    D = t + (T[(h11 + 31) & 32767] - t) * u;
  const E = A + (B - A) * v,
    F = C + (D - C) * v;
  return E + (F - E) * w;
}
export const fb3 = (x, y, z) =>
  nz3(x, y, z) * 0.55 +
  nz3(x * 2.1 + 5.3, y * 2.1 + 1.7, z * 2.1 + 3.1) * 0.3 +
  nz3(x * 4.3 + 9.1, y * 4.3 + 7.7, z * 4.3) * 0.15;
export const sg3 = (x, y, z) => (fb3(x, y, z) - 0.5) * 3;
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export function curve(P, n, closed = false) {
  const out = [],
    N = P.length,
    D = P[0].length,
    segs = closed ? N : N - 1;
  const g = (i) =>
    closed
      ? P[((i % N) + N) % N]
      : i < 0
        ? P[0].map((v, k) => 2 * v - P[1][k])
        : i >= N
          ? P[N - 1].map((v, k) => 2 * v - P[N - 2][k])
          : P[i];
  const M = closed ? n : n - 1;
  for (let s = 0; s < (closed ? n : n); s++) {
    const ft = (s / M) * segs,
      i = Math.min(segs - 1, Math.floor(ft)),
      t = ft - i,
      t2 = t * t,
      t3 = t2 * t;
    const a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2),
      o = new Array(D);
    for (let k = 0; k < D; k++)
      o[k] =
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
    out.push(o);
  }
  return out;
}
export class Geo {
  constructor(seed = 1, cap = 180000) {
    this.m = new Mesh(cap);
    this.rng = makeRng(seed);
    this.xf = null;
    this.mir = false;
    this.piece = 0.5;
    this.kind = 0;
    this.cav = 0;
    this.wear = 0;
    this.crust = 0;
    this.lock = 0;
    this.grime = 0;
    this.water = 0;
    this.o = new Float64Array(12);
    this.counts = {};
    this.group = '';
    this.g0 = 0;
  }
  rand(a = 0, b = 1) {
    return a + (b - a) * this.rng();
  }
  stone() {
    this.piece = this.rng();
    return this;
  }
  mark(g) {
    if (this.group) this.counts[this.group] = (this.counts[this.group] || 0) + (this.m.ni - this.g0) / 3;
    this.group = g;
    this.g0 = this.m.ni;
  }
  at(xf, fn) {
    const p = this.xf,
      pm = this.mir;
    const M = p ? X.mul(p, xf) : xf;
    this.xf = M;
    const det =
      M[0] * (M[5] * M[10] - M[6] * M[9]) - M[1] * (M[4] * M[10] - M[6] * M[8]) + M[2] * (M[4] * M[9] - M[5] * M[8]);
    this.mir = det < 0;
    const r = fn();
    this.xf = p;
    this.mir = pm;
    return r;
  }
  world(p) {
    return this.xf ? X.apply(this.xf, p) : p;
  }
  vert(x, y, z, u, v, cav, wear, crust, water, grime) {
    const m = this.m;
    if (m.n >= m.cap) m.grow();
    const d = m.d,
      o = m.n * 20,
      M = this.xf;
    if (M) {
      d[o] = M[0] * x + M[1] * y + M[2] * z + M[3];
      d[o + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
      d[o + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
    } else {
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z;
    }
    d[o + 3] = d[o + 4] = d[o + 5] = 0;
    d[o + 6] = u + this.piece * 31.7;
    d[o + 7] = v + this.piece * 17.3;
    d[o + 8] = cav;
    d[o + 9] = wear;
    d[o + 10] = this.kind;
    d[o + 11] = 1;
    d[o + 12] = 0;
    d[o + 13] = crust;
    d[o + 14] = 0;
    d[o + 15] = 0;
    d[o + 16] = this.lock;
    d[o + 17] = grime;
    d[o + 18] = water;
    d[o + 19] = this.piece;
    return m.n++;
  }
  tri(a, b, c, flip) {
    if (flip !== this.mir) this.m.tri(a, c, b);
    else this.m.tri(a, b, c);
  }
  surf(nu, nv, fn, opt = {}) {
    const m = this.m,
      b = m.n,
      i0 = m.ni,
      o = this.o,
      W = nu + 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        o[3] = i / nu;
        o[4] = j / nv;
        o[5] = this.cav;
        o[6] = this.wear;
        o[7] = this.crust;
        o[8] = this.water;
        o[9] = this.grime;
        fn(i, j, o);
        this.vert(o[0], o[1], o[2], o[3], o[4], o[5], o[6], o[7], o[8], o[9]);
      }
    const d = m.d;
    if (opt.keep) {
    } else this.autoUV(b, nu, nv);
    let flip = !!opt.flip;
    if (opt.out) {
      let s = 0;
      const si = Math.max(1, Math.floor(nu / 9)),
        sj = Math.max(1, Math.floor(nv / 12));
      let H = Array.isArray(opt.out) ? opt.out : null;
      for (let j = Math.min(nv - 1, sj >> 1); j < nv; j += sj)
        for (let i = Math.min(nu - 1, si >> 1); i < nu; i += si) {
          const a = (b + j * W + i) * 20,
            c = a + 20,
            e = a + W * 20,
            f = e + 20;
          const ux = d[f] - d[a],
            uy = d[f + 1] - d[a + 1],
            uz = d[f + 2] - d[a + 2],
            vx = d[e] - d[c],
            vy = d[e + 1] - d[c + 1],
            vz = d[e + 2] - d[c + 2];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          const h = H || opt.out(i, j);
          let hx = h[0],
            hy = h[1],
            hz = h[2];
          const M = this.xf;
          if (M) {
            hx = M[0] * h[0] + M[1] * h[1] + M[2] * h[2];
            hy = M[4] * h[0] + M[5] * h[1] + M[6] * h[2];
            hz = M[8] * h[0] + M[9] * h[1] + M[10] * h[2];
          }
          s += nx * hx + ny * hy + nz * hz;
        }
      flip = s < 0 !== this.mir;
    }
    const skip = opt.skip;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (skip && skip(i, j)) continue;
        const a = b + j * W + i,
          c = a + W;
        if ((i + j) & 1) {
          this.tri(a, a + 1, c + 1, flip);
          this.tri(a, c + 1, c, flip);
        } else {
          this.tri(a, a + 1, c, flip);
          this.tri(a + 1, c + 1, c, flip);
        }
      }
    return { b, i0, i1: m.ni, W, nu, nv, id: (i, j) => b + j * W + i };
  }
  autoUV(b, nu, nv) {
    const d = this.m.d,
      W = nu + 1,
      uo = this.piece * 31.7,
      vo = this.piece * 17.3;
    for (let j = 0; j <= nv; j++) {
      let L = 0,
        p = (b + j * W) * 20;
      d[p + 6] = uo;
      for (let i = 1; i <= nu; i++) {
        const q = p + 20;
        L += Math.hypot(d[q] - d[p], d[q + 1] - d[p + 1], d[q + 2] - d[p + 2]);
        d[q + 6] = uo + L;
        p = q;
      }
    }
    for (let i = 0; i <= nu; i++) {
      let L = 0,
        p = (b + i) * 20;
      d[p + 7] = vo;
      for (let j = 1; j <= nv; j++) {
        const q = p + W * 20;
        L += Math.hypot(d[q] - d[p], d[q + 1] - d[p + 1], d[q + 2] - d[p + 2]);
        d[q + 7] = vo + L;
        p = q;
      }
    }
  }
  poly(pts, out) {
    const c = pts.reduce((a, p) => V.add(a, p), [0, 0, 0]).map((v) => v / pts.length);
    let n = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) n = V.add(n, V.cross(V.sub(pts[i], c), V.sub(pts[(i + 1) % pts.length], c)));
    n = V.norm(n);
    const flip = V.dot(n, out) < 0;
    const t1 = V.norm(V.cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      t2 = V.cross(n, t1);
    const put = (p) =>
      this.vert(p[0], p[1], p[2], V.dot(p, t1), V.dot(p, t2), this.cav, this.wear, this.crust, this.water, this.grime);
    const ci = put(c),
      ids = pts.map(put);
    for (let i = 0; i < ids.length; i++) this.tri(ci, ids[i], ids[(i + 1) % ids.length], flip);
  }
  pos(i) {
    const d = this.m.d,
      o = i * 20;
    return [d[o], d[o + 1], d[o + 2]];
  }
}
export class Prof {
  constructor(d = 0, h = 0, step = 0.03) {
    this.p = [[d, h]];
    this.step = step;
    this.hard = new Set();
  }
  get last() {
    return this.p[this.p.length - 1];
  }
  to(d, h, n) {
    const [a, b] = this.last,
      L = Math.hypot(d - a, h - b);
    if (L < 1e-6) return this;
    n = n || Math.max(1, Math.round(L / this.step));
    for (let i = 1; i <= n; i++) this.p.push([mix(a, d, i / n), mix(b, h, i / n)]);
    return this;
  }
  by(dd, dh, n) {
    const [a, b] = this.last;
    return this.to(a + dd, b + dh, n);
  }
  up(dh, n) {
    return this.by(0, dh, n);
  }
  arc(cd, ch, rd, rh, a0, a1, n = 4) {
    for (let i = 0; i <= n; i++) {
      const a = mix(a0, a1, i / n),
        q = [cd + rd * Math.cos(a), ch + rh * Math.sin(a)],
        l = this.last;
      if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1e-5) this.p.push(q);
    }
    return this;
  }
  fn(n, f) {
    const [a, b] = this.last;
    for (let i = 1; i <= n; i++) {
      const q = f(i / n);
      this.p.push([a + q[0], b + q[1]]);
    }
    return this;
  }
  bead(H, D = H / 2, n = 4) {
    return this.fn(n, (t) => [D * Math.sin(t * PI), H * (0.5 - 0.5 * Math.cos(t * PI))]);
  }
  ovolo(D, H, n = 3) {
    return this.fn(n, (t) => [D * Math.sin((t * PI) / 2), H * (1 - Math.cos((t * PI) / 2))]);
  }
  recta(D, H, n = 5) {
    return this.fn(n, (t) => [D * (0.5 - 0.5 * Math.cos(t * PI)), H * (t + 0.0)]);
  }
  scotia(D, H, n = 4) {
    return this.fn(n, (t) => [-D * Math.sin(t * PI), H * (0.5 - 0.5 * Math.cos(t * PI))]);
  }
}
export function soften(P, r = 0.004, ang = 0.6, closed = false) {
  const out = [],
    n = P.length;
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(P[i]);
      continue;
    }
    const a = P[(i - 1 + n) % n],
      b = P[i],
      c = P[(i + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]),
      l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l1 < 1e-7 || l2 < 1e-7) {
      out.push(b);
      continue;
    }
    const u = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1],
      v = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2];
    const cr = u[0] * v[1] - u[1] * v[0],
      dt = u[0] * v[0] + u[1] * v[1];
    if (cr > 0.05 && dt < Math.cos(ang) && Math.min(l1, l2) > r * 1.5) {
      const k = Math.min(r, l1 * 0.4, l2 * 0.4);
      if (r > 0.008)
        out.push(
          [b[0] - u[0] * k, b[1] - u[1] * k],
          [b[0] + (v[0] - u[0]) * k * 0.3, b[1] + (v[1] - u[1]) * k * 0.3],
          [b[0] + v[0] * k, b[1] + v[1] * k],
        );
      else out.push([b[0] - u[0] * k * 0.7, b[1] - u[1] * k * 0.7], [b[0] + v[0] * k * 0.7, b[1] + v[1] * k * 0.7]);
    } else out.push(b);
  }
  return out;
}
export function profNormals(P, closed = false) {
  const n = P.length,
    S = [];
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[(i + 1) % n],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    S.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]);
  }
  return P.map((p, i) => {
    const A = i > 0 || closed ? S[(i - 1 + n) % n] : S[0],
      B = i < n - 1 || closed ? S[i] : S[n - 2];
    const x = A[0] + B[0],
      y = A[1] + B[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  });
}
const hollows = (P) =>
  P.map((p, i) => {
    const f = (s) => {
        let j = i;
        while (P[j + s] && Math.hypot(P[j][0] - p[0], P[j][1] - p[1]) < 0.025) j += s;
        return P[j];
      },
      a = f(-1),
      b = f(1),
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return ss(0.0025, 0.012, ((p[0] - a[0]) * (a[1] - b[1]) + (p[1] - a[1]) * (b[0] - a[0])) / l) * 0.7;
  });
export class Plan {
  constructor(pts, closed = true, r = 0.012) {
    const N = pts.length,
      raw = [],
      segs = closed ? N : N - 1;
    for (let s = 0; s < segs; s++) {
      const a = pts[s],
        b = pts[(s + 1) % N],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        L = Math.hypot(dx, dz),
        bow = a[2] || 0,
        n = bow
          ? Math.max(
              3,
              Math.ceil(L / 0.07),
              Math.ceil(Math.abs(bow) / 0.01) > 12 ? 12 : Math.ceil(Math.abs(bow) / 0.012),
            )
          : 1;
      for (let i = 0; i < n; i++) {
        const t = i / n,
          k = bow * 4 * t * (1 - t);
        raw.push({ x: a[0] + dx * t - (dz / L) * k, z: a[1] + dz * t + (dx / L) * k, c: i === 0, s, f: a[3] });
      }
    }
    if (!closed) raw.push({ x: pts[N - 1][0], z: pts[N - 1][1], c: true, s: segs - 1, f: pts[N - 1][3] });
    let q = [];
    const R = raw.length;
    for (let i = 0; i < R; i++) {
      const p = raw[i];
      if (!p.c || r <= 0 || (!closed && (i === 0 || i === R - 1))) {
        q.push(p);
        continue;
      }
      const a = raw[(i - 1 + R) % R],
        b = raw[(i + 1) % R],
        l1 = Math.hypot(p.x - a.x, p.z - a.z),
        l2 = Math.hypot(b.x - p.x, b.z - p.z);
      const u = [(p.x - a.x) / l1, (p.z - a.z) / l1],
        v = [(b.x - p.x) / l2, (b.z - p.z) / l2],
        k = Math.min(r, l1 * 0.35, l2 * 0.35);
      if (u[0] * v[0] + u[1] * v[1] > 0.97) {
        q.push(p);
        continue;
      }
      q.push(
        { x: p.x - u[0] * k, z: p.z - u[1] * k, s: a.s },
        { x: p.x + (v[0] - u[0]) * k * 0.3, z: p.z + (v[1] - u[1]) * k * 0.3, s: p.s, c: true },
        { x: p.x + v[0] * k, z: p.z + v[1] * k, s: p.s },
      );
    }
    if (closed) q.push({ ...q[0] });
    let L = 0;
    const M = q.length;
    this.closed = closed;
    const sn = (i) => {
      const a = q[i],
        b = q[i + 1],
        l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [-(b.z - a.z) / l, (b.x - a.x) / l];
    };
    for (let i = 0; i < M; i++) {
      if (i) L += Math.hypot(q[i].x - q[i - 1].x, q[i].z - q[i - 1].z);
      q[i].u = L;
      const A = i > 0 ? sn(i - 1) : closed ? sn(M - 2) : sn(0),
        B = i < M - 1 ? sn(i) : closed ? sn(0) : sn(M - 2);
      let nx = A[0] + B[0],
        nz = A[1] + B[1];
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      const k = 1 / Math.max(0.55, nx * A[0] + nz * A[1]);
      q[i].nx = nx * k;
      q[i].nz = nz * k;
    }
    this.q = q;
    this.L = L;
  }
  at(u) {
    const q = this.q;
    if (this.closed) u = ((u % this.L) + this.L) % this.L;
    else u = clamp(u, 0, this.L);
    let lo = 0,
      hi = q.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (q[m].u <= u) lo = m;
      else hi = m;
    }
    const a = q[lo],
      b = q[hi],
      t = (u - a.u) / (b.u - a.u || 1);
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), nx: mix(a.nx, b.nx, t), nz: mix(a.nz, b.nz, t), u };
  }
  span(u0, u1, step = 0.05, edges = []) {
    const us = [u0];
    for (const e of edges) if (2 * e < u1 - u0) us.push(u0 + e, u1 - e);
    for (let w = 0; w <= (this.closed ? 2 : 0); w++)
      for (const p of this.q) {
        const u = p.u + w * this.L;
        if (u > u0 + 0.004 && u < u1 - 0.004) us.push(u);
      }
    us.push(u1);
    us.sort((a, b) => a - b);
    const out = [this.at(u0)];
    out[0].u = u0;
    for (let i = 1; i < us.length; i++) {
      const a = us[i - 1],
        b = us[i];
      if (b - a < 0.0025 && i < us.length - 1) continue;
      const st = typeof step === 'function' ? step(this.at((a + b) / 2)) : step,
        n = Math.max(1, Math.ceil((b - a) / st - 0.2));
      for (let k = 1; k <= n; k++) {
        const u = mix(a, b, k / n),
          p = this.at(u);
        p.u = u;
        out.push(p);
      }
    }
    return out;
  }
  ends(n, phase = 0, jit = 0.2, rng) {
    const L = this.L / n,
      c = [];
    for (let i = 0; i <= n; i++) c.push((i + phase) * L + (i ? (rng() - 0.5) * jit * L : 0));
    c[n] = c[0] + this.L;
    return c;
  }
}
export function mirrorHalf(H) {
  const out = H.map((p) => [p[0], p[1], p[2] || 0]);
  for (let i = H.length - 1; i >= 1; i--) {
    out[out.length - 1][2] = H[i - 1][2] || 0;
    if (i > 1) out.push([-H[i - 1][0], H[i - 1][1], 0]);
  }
  return out;
}
export function run(g, S, P, o = {}) {
  const K = hollows(P),
    N = o.N || profNormals(P),
    off = o.off || 0,
    dy = o.dy || 0,
    res = [0, 0];
  let C = S;
  if (o.joint) {
    const j = o.joint;
    C = [
      { ...S[0], in: j },
      { ...S[0], ch: 0.6 },
      ...S.slice(1, -1),
      { ...S[S.length - 1], ch: 0.6 },
      { ...S[S.length - 1], in: j },
    ];
  }
  const u0 = S[0].u,
    u1 = S[S.length - 1].u;
  return g.surf(
    C.length - 1,
    P.length - 1,
    (i, j, q) => {
      const c = C[i];
      res[0] = P[j][0] + off;
      res[1] = P[j][1] + dy;
      q[5] = Math.max(q[5], K[j]);
      if (o.tilt) res[0] += o.tilt * ((c.u - u0) / (u1 - u0) - 0.5);
      if (o.mod) o.mod(c, P[j], i - (o.joint ? 1 : 0), j, res, q, N[j]);
      let d = res[0];
      if (c.in) {
        d -= c.in;
        q[5] = Math.max(q[5], 0.8);
      } else if (c.ch) {
        d -= o.joint * 0.12;
        q[5] = Math.max(q[5], 0.25);
      }
      q[0] = c.x + c.nx * d;
      q[1] = res[1];
      q[2] = c.z + c.nz * d;
    },
    { flip: !!o.flip, skip: o.skip && ((i, j) => o.skip(C[i], P[j])) },
  );
}
export function course(g, plan, P, n, o = {}) {
  const cuts = o.cuts || plan.ends(n, o.phase ?? g.rand(0, 1), o.jit ?? 0.3, g.rng),
    gap = o.gap ?? 0.004,
    jt = o.jitter ?? 0.004;
  P = o.raw ? P : soften(P, o.soft ?? 0.005);
  const N = profNormals(P);
  for (let k = 0; k < cuts.length - 1; k++) {
    const a = cuts[k] + gap / 2,
      b = cuts[k + 1] - gap / 2;
    g.stone();
    const S = plan.span(a, b, o.step ?? 0.06, [0.01]);
    run(g, S, P, {
      N,
      off: g.rand(-jt, jt) + (o.off || 0),
      dy: g.rand(-jt, jt) * 0.5 + (o.dy || 0),
      tilt: g.rand(-jt, jt) * 1.5,
      joint: o.joint ?? 0.025,
      mod: o.mod,
      skip: o.skip,
    });
  }
  if (o.back) {
    const c = g.cav,
      l = g.lock;
    g.cav = 0.9;
    g.lock = 1;
    run(
      g,
      plan.span(0, plan.L, 0.2),
      P.filter((_, i) => i % 4 === 0 || i === P.length - 1).map((p, i, A) => [
        p[0] - 0.025,
        p[1] - (i > A.length / 2 ? 0.012 : -0.006),
      ]),
    );
    g.cav = c;
    g.lock = l;
  }
  return cuts;
}
export function triangulate(P) {
  let area = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sg = area > 0 ? 1 : -1,
    idx = P.map((_, i) => i),
    out = [];
  const cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg;
  let guard = 0;
  while (idx.length > 3 && guard++ < 20000) {
    let cut = false;
    for (let k = 0; k < idx.length && idx.length > 3; k++) {
      const n = idx.length,
        ia = idx[(k - 1 + n) % n],
        ib = idx[k],
        ic = idx[(k + 1) % n],
        a = P[ia],
        b = P[ib],
        c = P[ic];
      if (cr(a, b, c) <= 1e-10) continue;
      let ok = true;
      for (const m of idx) {
        if (m === ia || m === ib || m === ic) continue;
        const p = P[m];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          ok = false;
          break;
        }
      }
      if (ok) {
        out.push(ia, ib, ic);
        idx.splice(k, 1);
        cut = true;
        k--;
      }
    }
    if (!cut) break;
  }
  for (let k = 1; k < idx.length - 1; k++) out.push(idx[0], idx[k], idx[k + 1]);
  return { out, sg };
}
export function cap(g, plan, y, d = 0, dir = 1, step = 0.12, extra = []) {
  const S = plan.span(0, plan.L, step),
    P = S.map((c) => [c.x + c.nx * d, c.z + c.nz * d]);
  if (plan.closed) P.pop();
  P.push(...extra);
  let Q = P.filter((p, i) => {
    const q = P[(i + 1) % P.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.004;
  });
  Q = Q.filter((p, i) => {
    const a = Q[(i - 1 + Q.length) % Q.length],
      b = Q[(i + 1) % Q.length];
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 2e-5;
  });
  const { out, sg } = triangulate(Q),
    ids = Q.map((p) => g.vert(p[0], y, p[1], p[0], p[1], g.cav, g.wear, g.crust, g.water, g.grime));
  const flip = sg > 0 === dir > 0;
  for (let i = 0; i < out.length; i += 3) g.tri(ids[out[i]], ids[out[i + 1]], ids[out[i + 2]], flip);
}
export function turn(g, P, seg, o = {}) {
  if (!o.raw) P = soften(P, o.soft ?? 0.004);
  const N = profNormals(P),
    a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    res = [0, 0],
    K = hollows(P),
    cx = o.x || 0,
    cz = o.z || 0,
    cy = o.y || 0,
    sx = o.sx || 1,
    sz = o.sz || 1;
  return g.surf(
    seg,
    P.length - 1,
    (i, j, q) => {
      const a = mix(a0, a1, i / seg);
      res[0] = P[j][0];
      res[1] = P[j][1];
      if (!o.raw) q[5] = Math.max(q[5], K[j]);
      if (o.mod) o.mod(a, i, j, res, q, N[j]);
      q[0] = cx + Math.sin(a) * res[0] * sx;
      q[1] = cy + res[1];
      q[2] = cz + Math.cos(a) * res[0] * sz;
    },
    { flip: a1 < a0 !== !!o.flip, skip: o.skip },
  );
}
export function frames(S, side = [0, 0, 1], closed = false) {
  const n = S.length;
  let L = 0;
  const F = [];
  for (let i = 0; i < n; i++) {
    const a = S[closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
      b = S[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const T = V.norm(V.sub(b, a));
    let R = typeof side === 'function' ? side(i, i / (n - 1)) : side;
    R = V.norm(V.mad(R, T, -V.dot(R, T)));
    const B = V.cross(T, R);
    if (i) L += V.len(V.sub(S[i], S[i - 1]));
    F.push({ p: S[i], T, A: R, B, t: i / (n - 1), L });
  }
  if (closed) F.push({ ...F[0], t: 1, L: L + V.len(V.sub(S[0], S[n - 1])) });
  return F;
}
export function loft(g, F, sect, o = {}) {
  const secs = F.map((f, i) => sect(f, i)),
    m = secs[0].length,
    closed = o.closed ?? true;
  const mid = secs[secs.length >> 1];
  let area = 0;
  for (let k = 0; k < m; k++) {
    const a = mid[k],
      b = mid[(k + 1) % m];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const nu = closed ? m : m - 1,
    ccw = area > 0;
  const flip = (closed && !ccw) !== !!o.flip;
  const pt = (i, k) => {
    const f = F[i],
      s = secs[i][k % m];
    const sc = s.length > 3 ? s[3] : 0;
    return [
      f.p[0] + f.A[0] * s[0] + f.B[0] * s[1] + f.T[0] * sc,
      f.p[1] + f.A[1] * s[0] + f.B[1] * s[1] + f.T[1] * sc,
      f.p[2] + f.A[2] * s[0] + f.B[2] * s[1] + f.T[2] * sc,
    ];
  };
  const r = g.surf(
    nu,
    F.length - 1,
    (k, i, q) => {
      const f = F[i],
        s = secs[i][k % m],
        sc = s[3] || 0;
      q[0] = f.p[0] + f.A[0] * s[0] + f.B[0] * s[1] + f.T[0] * sc;
      q[1] = f.p[1] + f.A[1] * s[0] + f.B[1] * s[1] + f.T[1] * sc;
      q[2] = f.p[2] + f.A[2] * s[0] + f.B[2] * s[1] + f.T[2] * sc;
      if (s[2]) q[5] = Math.max(q[5], s[2]);
      if (o.attr) o.attr(f, k, q);
    },
    { flip },
  );
  if (o.cap0)
    g.poly(
      secs[0].map((_, k) => pt(0, k)),
      V.mul(F[0].T, -1),
    );
  if (o.cap1)
    g.poly(
      secs[F.length - 1].map((_, k) => pt(F.length - 1, k)),
      F[F.length - 1].T,
    );
  return r;
}
export const ring = (n, ra, rb = ra, ph = 0) => {
  const s = [];
  for (let k = 0; k < n; k++) {
    const a = ph + (k / n) * TAU;
    s.push([Math.cos(a) * ra, Math.sin(a) * rb]);
  }
  return s;
};
export function rod(g, S, r, n = 8, o = {}) {
  const F = frames(S, o.side || (Math.abs(V.norm(V.sub(S[S.length - 1], S[0]))[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]));
  return loft(
    g,
    F,
    (f, i) => {
      const R = typeof r === 'function' ? r(f.t, i) : r;
      const s = ring(n, R, R * (o.flat || 1));
      if (o.mod)
        for (let k = 0; k < n; k++) {
          const w = o.mod(f.t, (k / n) * TAU, i);
          s[k][0] *= w;
          s[k][1] *= w;
        }
      return s;
    },
    o,
  );
}
export function lump(g, c, r, nu = 10, nv = 6, o = {}) {
  const M = o.xf;
  return g.surf(nu, nv, (i, j, q) => {
    const a = ((i % nu) / nu) * TAU,
      b = (j / nv - 0.5) * PI,
      x = Math.sin(a) * Math.cos(b),
      y = Math.sin(b),
      z = Math.cos(a) * Math.cos(b);
    const k = o.mod ? o.mod(x, y, z, q) : 1;
    let p = [x * r[0] * k, y * r[1] * k, z * r[2] * k];
    if (M) p = X.applyDir(M, p);
    q[0] = c[0] + p[0];
    q[1] = c[1] + p[1];
    q[2] = c[2] + p[2];
  });
}
export function block(g, x0, x1, y0, y1, z0, z1, bev = 0.006, o = {}) {
  const st = o.step || 0.08;
  const ax = (a, b) => {
    const L = b - a,
      n = Math.max(1, Math.round(L / st)),
      out = [a, a + bev];
    for (let i = 1; i < n; i++) out.push(a + (L * i) / n);
    out.push(b - bev, b);
    return out;
  };
  const X_ = ax(x0, x1),
    Y_ = ax(y0, y1),
    Z_ = ax(z0, z1),
    f = o.faces || 'xXyYzZ';
  const put = (A, B, fixed, fi, ia, ib, dir) =>
    g.surf(
      A.length - 1,
      B.length - 1,
      (i, j, q) => {
        const p = [0, 0, 0];
        p[ia] = A[i];
        p[ib] = B[j];
        p[fi] = fixed;
        const lo = [x0, y0, z0],
          hi = [x1, y1, z1];
        let n = [0, 0, 0],
          c = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          c[k] = clamp(p[k], lo[k] + bev, hi[k] - bev);
          n[k] = p[k] - c[k];
        }
        const l = Math.hypot(...n) || 1;
        for (let k = 0; k < 3; k++) q[k] = c[k] + (n[k] / l) * bev;
        if (o.mod) o.mod(q);
      },
      { out: dir },
    );
  if (f.includes('x')) put(Z_, Y_, x0, 0, 2, 1, [-1, 0, 0]);
  if (f.includes('X')) put(Z_, Y_, x1, 0, 2, 1, [1, 0, 0]);
  if (f.includes('y')) put(X_, Z_, y0, 1, 0, 2, [0, -1, 0]);
  if (f.includes('Y')) put(X_, Z_, y1, 1, 0, 2, [0, 1, 0]);
  if (f.includes('z')) put(X_, Y_, z0, 2, 0, 1, [0, 0, -1]);
  if (f.includes('Z')) put(X_, Y_, z1, 2, 0, 1, [0, 0, 1]);
}
export const facing = (o, nx, nz) => {
  const l = Math.hypot(nx, nz);
  nx /= l;
  nz /= l;
  return X.basis([nz, 0, -nx], [0, 1, 0], [nx, 0, nz], o);
};
