import { Mesh, X, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp } from './kit.js';
import { clamp, mix, ss, hash, noise, L } from '../layout.js';
import { triangulate, area2 } from './arch-geo.js';

export const PI = Math.PI,
  TAU = PI * 2;
export const MINW = 0.018;
export const PAINT = {
  base: [0.25, 0.28, 0.245],
  accent: [0.15, 0.14, 0.09],
  fresh: [0.23, 0.28, 0.245],
  oxide: [0.098, 0.06, 0.044],
  grey: [0.24, 0.26, 0.25],
  old: [0.24, 0.27, 0.24],
  dark: [0.03, 0.034, 0.032],
  rust: [0.1, 0.05, 0.026],
};

export class Iron extends Mesh {
  constructor(cap = 4096, base = PAINT.base) {
    super(cap);
    this.base = base;
    this.col = base.slice();
    this.wear = 0.3;
    this.joint = 0;
    this.wet = 0;
    this.rnd = 0.5;
    this.count = 1;
    this.salt = 11;
    this.accent = true;
  }
  paint(c = this.base, vary = 0.08, wear = 0.3, joint = 0, wet = 0) {
    const i = this.count++,
      s = this.salt,
      k = 1 + (hash(i, 1, s) - 0.5) * 2 * vary,
      h = (hash(i, 2, s) - 0.5) * 0.08;
    this.col = [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h)];
    this.wear = wear;
    this.joint = joint;
    this.wet = wet;
    this.rnd = hash(i, 3, s);
    this.ao = 1;
    this.ex = [wear * 0.1, joint, wet, this.rnd];
    this.wind = [0, 0, 0, 0];
    return this;
  }
  V(p, n, u, v, cv = 0, cav = 0) {
    if (this.n >= this.cap) this.grow();
    const d = this.d,
      o = this.n * 20,
      c = this.col;
    d[o] = p[0];
    d[o + 1] = p[1];
    d[o + 2] = p[2];
    d[o + 3] = n[0];
    d[o + 4] = n[1];
    d[o + 5] = n[2];
    d[o + 6] = u;
    d[o + 7] = v;
    const g = 1 + 0.06 * cv - 0.12 * cav;
    d[o + 8] = c[0] * g;
    d[o + 9] = c[1] * g;
    d[o + 10] = c[2] * g;
    d[o + 11] = this.ao * (1 - 0.3 * cav);
    d[o + 12] = 0;
    d[o + 13] = cv;
    d[o + 14] = 0;
    d[o + 15] = cav;
    d[o + 16] = Math.min(1, this.wear * (0.12 + 1.1 * Math.max(0, cv)));
    d[o + 17] = Math.min(1, this.joint * (0.4 + cav) + cav * cav * 0.25);
    d[o + 18] = this.wet;
    d[o + 19] = this.rnd;
    return this.n++;
  }
  F3(a, b, c) {
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[C] - d[A],
      vy = d[C + 1] - d[A + 1],
      vz = d[C + 2] - d[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;
    if (
      nx * (d[A + 3] + d[B + 3] + d[C + 3]) +
        ny * (d[A + 4] + d[B + 4] + d[C + 4]) +
        nz * (d[A + 5] + d[B + 5] + d[C + 5]) >=
      0
    )
      this.tri(a, b, c);
    else this.tri(a, c, b);
  }
  F4(a, b, c, e) {
    const d = this.d,
      A = a * 20,
      B = b * 20,
      C = c * 20,
      E = e * 20;
    const ux = d[C] - d[A],
      uy = d[C + 1] - d[A + 1],
      uz = d[C + 2] - d[A + 2],
      vx = d[E] - d[B],
      vy = d[E + 1] - d[B + 1],
      vz = d[E + 2] - d[B + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;
    if (nx * (d[A + 3] + d[C + 3]) + ny * (d[A + 4] + d[C + 4]) + nz * (d[A + 5] + d[C + 5]) >= 0) {
      this.tri(a, b, c);
      this.tri(a, c, e);
    } else {
      this.tri(a, c, b);
      this.tri(a, e, c);
    }
  }
  put(P, xf, keepAccent = true) {
    while (this.n + P.n > this.cap) this.grow();
    while (this.ni + P.ni + 6 > this.idx.length) {
      const i = new Uint32Array(this.idx.length * 2);
      i.set(this.idx);
      this.idx = i;
    }
    const d = this.d,
      s = P.d,
      base = this.n,
      B = P.base,
      c = this.col;
    const kr = c[0] / B[0],
      kg = c[1] / B[1],
      kb = c[2] / B[2],
      kw = this.wear / 0.3,
      flip = det(xf) < 0;
    for (let i = 0, o = base * 20, q = 0; i < P.n; i++, o += 20, q += 20) {
      const x = s[q],
        y = s[q + 1],
        z = s[q + 2],
        a = s[q + 3],
        b = s[q + 4],
        e = s[q + 5];
      d[o] = xf[0] * x + xf[1] * y + xf[2] * z + xf[3];
      d[o + 1] = xf[4] * x + xf[5] * y + xf[6] * z + xf[7];
      d[o + 2] = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
      const n0 = xf[0] * a + xf[1] * b + xf[2] * e,
        n1 = xf[4] * a + xf[5] * b + xf[6] * e,
        n2 = xf[8] * a + xf[9] * b + xf[10] * e,
        l = 1 / (Math.sqrt(n0 * n0 + n1 * n1 + n2 * n2) || 1);
      d[o + 3] = n0 * l;
      d[o + 4] = n1 * l;
      d[o + 5] = n2 * l;
      d[o + 6] = s[q + 6];
      d[o + 7] = s[q + 7] + this.rnd * 7;
      if (keepAccent && this.accent && s[q + 19] > 1.5) {
        const k = this.accent === true ? 1 : this.accent;
        d[o + 8] = s[q + 8] * k;
        d[o + 9] = s[q + 9] * k;
        d[o + 10] = s[q + 10] * k;
      } else if (s[q + 19] > 1.5) {
        const A = PAINT.accent;
        d[o + 8] = (s[q + 8] / A[0]) * c[0];
        d[o + 9] = (s[q + 9] / A[1]) * c[1];
        d[o + 10] = (s[q + 10] / A[2]) * c[2];
      } else {
        d[o + 8] = s[q + 8] * kr;
        d[o + 9] = s[q + 9] * kg;
        d[o + 10] = s[q + 10] * kb;
      }
      d[o + 11] = s[q + 11] * this.ao;
      d[o + 12] = 0;
      d[o + 13] = s[q + 13];
      d[o + 14] = 0;
      d[o + 15] = s[q + 15];
      d[o + 16] = Math.min(1, s[q + 16] * kw);
      d[o + 17] = Math.min(1, s[q + 17] + this.joint * (0.4 + s[q + 15]));
      d[o + 18] = Math.max(this.wet, s[q + 18]);
      d[o + 19] = this.rnd;
    }
    const I = this.idx,
      J = P.idx;
    let t = this.ni;
    for (let i = 0; i < P.ni; i += 3) {
      I[t++] = base + J[i];
      I[t++] = base + J[i + (flip ? 2 : 1)];
      I[t++] = base + J[i + (flip ? 1 : 2)];
    }
    this.ni = t;
    this.n += P.n;
    return this;
  }
  mark() {
    const s = this.col,
      r = this.rnd;
    this.col = PAINT.accent;
    this.rnd = 2;
    return () => {
      this.col = s;
      this.rnd = r;
    };
  }
}
export const det = (m) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);

export const onXY = (x, y, z, sx = 1, sy = sx, sz = 1) => [sx, 0, 0, x, 0, sy, 0, y, 0, 0, sz, z];
export const onZY = (x, y, z, sx = 1, sy = Math.abs(sx), sz = 1) => [0, 0, -sz, x, 0, sy, 0, y, sx, 0, 0, z];
export const onF = (F, u, y, d, sx = 1, sy = Math.abs(sx), sz = 1) =>
  X.basis(scale(F.A, sx), [0, sy, 0], scale(F.N, sz), F.p(u, y, d));
export const rotIn = (xf, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return X.mul(xf, [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
};

export function section(poly, crease = 0.55, o = {}) {
  const P = area2(poly) < 0 ? poly.slice().reverse() : poly,
    K = P.length,
    E = [],
    N = [];
  for (let k = 0; k < K; k++) {
    const a = P[k],
      b = P[(k + 1) % K],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      l = Math.hypot(ex, ey) || 1e-9;
    E.push(l);
    N.push([ey / l, -ex / l]);
  }
  const sec = [];
  let acc = 0,
    brk = false;
  for (let k = 0; k <= K; k++) {
    const i = k % K,
      h = (k - 1 + K) % K,
      n0 = N[h],
      n1 = N[i],
      p = P[i];
    const cr = n0[0] * n1[1] - n0[1] * n1[0],
      dt = n0[0] * n1[0] + n0[1] * n1[1];
    const ang = Math.atan2(cr, dt),
      cv = clamp(ang / 1.4, -1, 1) * (o.cvk ?? 1) * 0.9;
    const cav = p[2] ?? (cv < 0 ? Math.min(0.8, -cv * 0.9) : 0);
    let nx = n0[0] + n1[0],
      ny = n0[1] + n1[1];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    if (dt < crease) {
      if (k > 0) sec.push([p[0], p[1], n0[0], n0[1], cv, cav, acc, false]);
      if (k < K) sec.push([p[0], p[1], n1[0], n1[1], cv, cav, acc, true]);
    } else sec.push([p[0], p[1], nx, ny, cv, cav, acc, k === 0 || brk]);
    if (o.skip && k < K && o.skip(p, P[(i + 1) % K], n1)) sec[sec.length - 1][8] = true;
    acc += E[i] || 0;
  }
  sec.poly = P;
  return sec;
}
export const rectS = (hw, u0, u1, sc = 0, soft = true) =>
  section(
    [
      [sc + hw, u0],
      [sc + hw, u1],
      [sc - hw, u1],
      [sc - hw, u0],
    ],
    soft ? -0.2 : 0.5,
  );

export const boxS = (w, h, uc = 0) => rectS(w / 2, uc - h / 2, uc + h / 2, 0, false);
export function circS(r, n = 6, sc = 0, uc = 0, ry = r) {
  const s = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU,
      c = Math.cos(a),
      d = Math.sin(a);
    s.push([sc + c * r, uc + d * ry, c, d, 0.25, 0, a * r, k === 0]);
  }
  s.loop = true;
  return s;
}

export function mirrorP(H) {
  const o = H.slice();
  for (let i = H.length - 1; i >= 0; i--) if (Math.abs(H[i][0]) > 1e-9) o.push([-H[i][0], ...H[i].slice(1)]);
  return o;
}

export function iSec(w, h, t, f = 0.02, web = 0.01, noTop = false) {
  const a = w / 2,
    b = t - h;
  return section(
    mirrorP([
      [a, b],
      [a, b + f],
      [web + 0.01, b + f + 0.004, 0.5],
      [web, b + f + 0.018, 0.6],
      [web, t - f - 0.018, 0.6],
      [web + 0.01, t - f - 0.004, 0.5],
      [a, t - f],
      [a, t],
    ]),
    0.3,
    noTop ? { skip: (p, q) => p[1] === t && q[1] === t } : {},
  );
}
export function bulbT(w, h, t, f = 0.014) {
  const b = t - h;
  return section(
    mirrorP([
      [0, b],
      [0.014, b + 0.008],
      [0.016, b + 0.02],
      [0.007, b + 0.034, 0.4],
      [0.007, t - f, 0.6],
      [w / 2, t - f],
      [w / 2, t],
    ]),
    0.2,
  );
}
export const swapS = (S, ks = 1, ku = 1) => {
  const o = S.map((q) => [q[1] * ks, q[0] * ku, q[3] * ks, q[2] * ku, ...q.slice(4)]);
  o.loop = S.loop;
  return o;
};

export function stations(a, b, step = 0) {
  const l = len(sub(b, a)),
    n = step > 0 ? Math.max(1, Math.round(l / step)) : 1,
    o = [];
  for (let i = 0; i <= n; i++) o.push(mix3(a, b, i / n));
  return o;
}

export function sweepS(m, pts, sec, S, o = {}) {
  const n = pts.length,
    K = sec.length,
    base = m.n,
    closed = !!o.loop;
  let acc = 0;
  const T = (i) =>
    o.T
      ? o.T[i]
      : norm(
          sub(pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]),
        );
  const fr = [];
  for (let i = 0; i < n; i++) {
    const t = T(i),
      U = o.U ? o.U[i] : norm(cross(S, t)),
      SS = cross(t, U),
      p = pts[i];
    if (i) acc += len(sub(p, pts[i - 1]));
    let mit = 1;
    if (o.miter && i > 0 && i < n - 1) mit = 1 / Math.max(0.5, dot(norm(sub(p, pts[i - 1])), t));
    const kd = o.depth ? o.depth(i, i / (n - 1)) : 1,
      ks = o.width ? o.width(i, i / (n - 1)) : 1;
    fr.push([t, U, SS]);
    for (let k = 0; k < K; k++) {
      const q = sec[k],
        s = q[0] * ks,
        u = q[1] * kd * mit;
      m.V(
        [p[0] + SS[0] * s + U[0] * u, p[1] + SS[1] * s + U[1] * u, p[2] + SS[2] * s + U[2] * u],
        [SS[0] * q[2] + U[0] * q[3], SS[1] * q[2] + U[1] * q[3], SS[2] * q[2] + U[2] * q[3]],
        q[6],
        acc,
        q[4],
        q[5],
      );
    }
  }
  const rows = closed ? n : n - 1;
  for (let k = 0; k < K; k++) {
    const k2 = (k + 1) % K;
    if (sec[k][8] || (sec[k2][7] && !(sec.loop && k2 === 0))) continue;
    for (let i = 0; i < rows; i++) {
      const a = base + i * K,
        b = base + ((i + 1) % n) * K;
      m.F4(a + k, b + k, b + k2, a + k2);
    }
  }
  if (o.cap && !closed)
    for (const [i, sg] of [
      [0, -1],
      [n - 1, 1],
    ]) {
      const [t, U, SS] = fr[i],
        N = scale(t, sg),
        p = pts[i];
      const P = sec.poly || sec.map((q) => [q[0], q[1]]),
        c0 = m.n;
      for (const q of P) m.V(madd(madd(p, SS, q[0]), U, q[1]), N, q[0], q[1], 0.2, 0.2);
      sec.tri = sec.tri || triangulate(P);
      for (let k = 0; k < sec.tri.length; k += 3) m.F3(c0 + sec.tri[k], c0 + sec.tri[k + 1], c0 + sec.tri[k + 2]);
    }
}
export const beamS = (m, a, b, sec, S, o = {}) =>
  sweepS(m, stations(a, b, o.step), sec, S || anyPerp(norm(sub(b, a))), o);
export const rodS = (m, a, b, r, n = 6, o = {}) =>
  sweepS(m, stations(a, b, o.step), circS(r, n), anyPerp(norm(sub(b, a))), o);

export function cube(m, c, sz, xf = null, o = {}) {
  const h = [sz[0] / 2, sz[1] / 2, sz[2] / 2];
  const W = (p) => (xf ? X.apply(xf, p) : [p[0] + c[0], p[1] + c[1], p[2] + c[2]]),
    R = (n) => (xf ? X.applyDir(xf, n) : n);
  if (xf) {
    const t = X.mul(xf, X.translate(c[0], c[1], c[2]));
    xf = t;
  }
  const soft = o.soft ?? false;
  if (soft) {
    const b = m.n;
    for (let i = 0; i < 8; i++) {
      const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1];
      m.V(W([s[0] * h[0], s[1] * h[1], s[2] * h[2]]), norm(R(s)), s[0] * h[0] + s[2] * h[2], s[1] * h[1], 0.6, 0);
    }
    for (const [f, tag] of [
      [[0, 1, 3, 2], '-z'],
      [[4, 5, 7, 6], '+z'],
      [[0, 1, 5, 4], '-y'],
      [[2, 3, 7, 6], '+y'],
      [[0, 2, 6, 4], '-x'],
      [[1, 3, 7, 5], '+x'],
    ])
      if (!(o.skip || '').includes(tag)) m.F4(b + f[0], b + f[1], b + f[2], b + f[3]);
    return;
  }
  for (let k = 0; k < 3; k++)
    for (const g of [-1, 1]) {
      if (o.skip && o.skip.includes((g > 0 ? '+' : '-') + 'xyz'[k])) continue;
      const u = (k + 1) % 3,
        v = (k + 2) % 3,
        n = [0, 0, 0];
      n[k] = g;
      const N = R(n);
      const ids = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const p = [0, 0, 0];
        p[k] = g * h[k];
        p[u] = a * h[u];
        p[v] = b * h[v];
        return m.V(W(p), N, p[u], p[v], 0.35, 0);
      });
      m.F4(...ids);
    }
}

export function spin(m, xf, prof, n = 12, o = {}) {
  const K = prof.length,
    A = [],
    N = [];
  let acc = 0;
  for (let i = 0; i < K - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1e-9;
    N.push([dy / l, -dr / l, l]);
  }
  const W = (p) => [
    xf[0] * p[0] + xf[1] * p[1] + xf[2] * p[2] + xf[3],
    xf[4] * p[0] + xf[5] * p[1] + xf[6] * p[2] + xf[7],
    xf[8] * p[0] + xf[9] * p[1] + xf[10] * p[2] + xf[11],
  ];
  const R = (p) =>
    norm([
      xf[0] * p[0] + xf[1] * p[1] + xf[2] * p[2],
      xf[4] * p[0] + xf[5] * p[1] + xf[6] * p[2],
      xf[8] * p[0] + xf[9] * p[1] + xf[10] * p[2],
    ]);
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    full = a1 - a0 > 6.28,
    cnt = full ? n : n + 1,
    crease = o.crease ?? 0.6;
  const ring = (i, nn, cv) => {
    const [r, y] = prof[i],
      cav = prof[i][2] ?? (cv < 0 ? -cv * 0.7 : 0),
      b = m.n,
      c = r < 1e-6 ? 1 : cnt;
    for (let k = 0; k < c; k++) {
      const a = a0 + ((a1 - a0) * k) / n,
        ca = Math.cos(a),
        sa = Math.sin(a),
        md = o.mod ? o.mod(a, i, y) : 1,
        rr = r * md;
      m.V(
        W([ca * rr, y, sa * rr]),
        c === 1 ? R([0, nn[1] >= 0 ? 1 : -1, 0]) : R([ca * nn[0], nn[1], sa * nn[0]]),
        a * Math.max(r, 0.02),
        acc,
        md < 0.99 ? -0.4 : cv,
        md < 0.99 ? Math.max(cav, 0.45) : cav,
      );
    }
    return { b, c };
  };
  const join = (p, q) => {
    for (let k = 0; k < n; k++) {
      const k2 = full ? (k + 1) % n : k + 1;
      if (p.c === 1 && q.c === 1) continue;
      if (p.c === 1) m.F3(p.b, q.b + k, q.b + k2);
      else if (q.c === 1) m.F3(p.b + k, q.b, p.b + k2);
      else m.F4(p.b + k, p.b + k2, q.b + k2, q.b + k);
    }
  };
  let prev = ring(0, N[0], 0);
  for (let i = 1; i < K; i++) {
    const n0 = N[i - 1],
      n1 = N[i];
    acc += n0[2];
    if (!n1) {
      join(prev, ring(i, n0, 0));
      break;
    }
    const cv = clamp(-Math.atan2(n0[0] * n1[1] - n0[1] * n1[0], n0[0] * n1[0] + n0[1] * n1[1]) / 1.3, -1, 1) * -1;
    const dt = n0[0] * n1[0] + n0[1] * n1[1];
    if (dt < crease) {
      join(prev, ring(i, n0, cv));
      prev = ring(i, n1, cv);
    } else {
      const l = Math.hypot(n0[0] + n1[0], n0[1] + n1[1]) || 1,
        r2 = ring(i, [(n0[0] + n1[0]) / l, (n0[1] + n1[1]) / l], cv);
      join(prev, r2);
      prev = r2;
    }
  }
}

export const spinAt = (m, c, prof, n, o) => spin(m, X.translate(c[0], c[1], c[2]), prof, n, o);
export const spinAx = (m, c, dir, prof, n, o) => spin(m, X.alignY(norm(dir), c), prof, n, o);
export function nut(m, c, dir, r = 0.013) {
  spinAx(
    m,
    c,
    dir,
    [
      [r, -0.002],
      [r * 0.85, r * 0.75],
      [0, r * 0.9],
    ],
    6,
    { crease: -0.5 },
  );
}
export function pipeS(m, pts, r, n = 8, cap = false) {
  let S = anyPerp(norm(sub(pts[1], pts[0])));
  const U = [],
    T = [];
  for (let i = 0; i < pts.length; i++) {
    const t = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
    S = norm(madd(S, t, -dot(S, t)));
    T.push(t);
    U.push(cross(S, t));
  }
  sweepS(m, pts, circS(r, n), null, { U, T, cap });
}

export const arc = (cx, cy, r, a0, a1, n = Math.max(4, Math.ceil((Math.abs(a1 - a0) * Math.max(r, 0.05)) / 0.05))) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = mix(a0, a1, i / n);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
export const ell = (cx, cy, rx, ry, a0, a1, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = mix(a0, a1, i / n);
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
export function bez(a, b, c, d, n = 12) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = 1 - t,
      w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    o.push([0, 1].map((k) => a[k] * w[0] + b[k] * w[1] + c[k] * w[2] + d[k] * w[3]));
  }
  return o;
}
export const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const l2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export function plen(P) {
  let s = 0;
  for (let i = 1; i < P.length; i++) s += d2(P[i], P[i - 1]);
  return s;
}
export function resamp(P, n) {
  const tot = plen(P),
    o = [P[0]];
  let i = 1,
    acc = 0,
    seg = d2(P[0], P[1]);
  for (let k = 1; k < n; k++) {
    const s = (tot * k) / n;
    while (acc + seg < s && i < P.length - 1) {
      acc += seg;
      i++;
      seg = d2(P[i - 1], P[i]);
    }
    o.push(l2(P[i - 1], P[i], seg ? clamp((s - acc) / seg, 0, 1) : 0));
  }
  o.push(P[P.length - 1]);
  return o;
}

export function spline(P, per = 5) {
  const o = [],
    g = (i) => P[clamp(i, 0, P.length - 1)];
  for (let i = 0; i < P.length - 1; i++)
    for (let k = 0; k < per; k++) {
      const t = k / per,
        a = g(i - 1),
        b = g(i),
        c = g(i + 1),
        d = g(i + 2);
      o.push(
        [0, 1].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t),
        ),
      );
    }
  o.push(P[P.length - 1]);
  return o;
}

export const LOD = { k: 1, thin: false, fine: 0 };
export function lod(k, fn, thin = false, fine = 0) {
  const o = { ...LOD };
  LOD.k = k;
  LOD.thin = thin;
  LOD.fine = fine;
  try {
    return fn();
  } finally {
    Object.assign(LOD, o);
  }
}
const SEC3 = [
  [1, -0.6, 0.9, -0.4],
  [0, 1.1, 0, 1],
  [-1, -0.6, -0.9, -0.4],
];
const SEC4 = [
  [1, 0.8, 0.55, 0.835],
  [-1, 0.8, -0.55, 0.835],
  [-1, -0.8, -0.55, -0.835],
  [1, -0.8, 0.55, -0.835],
];
const SEC6 = [
  [1, 0, 1, 0],
  [0.55, 1, 0.35, 0.94],
  [-0.55, 1, -0.35, 0.94],
  [-1, 0, -1, 0],
  [-0.55, -1, -0.35, -0.94],
  [0.55, -1, 0.35, -0.94],
];
const SEC8 = [
  [1, 0.5, 0.95, 0.3],
  [0.6, 1, 0.3, 0.95],
  [-0.6, 1, -0.3, 0.95],
  [-1, 0.5, -0.95, 0.3],
  [-1, -0.5, -0.95, -0.3],
  [-0.6, -1, -0.3, -0.95],
  [0.6, -1, 0.3, -0.95],
  [1, -0.5, 0.95, -0.3],
];

const SECFLAT = (() => {
  const c = [0.68, 0.6],
    out = [];
  const F = [
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 0],
    ],
    corner = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
  const pt = (q, f) => (f[0] ? [q[0], q[1] * c[1]] : [q[0] * c[0], q[1]]),
    N = (a, b, k) => {
      const x = a[0] * (1 - k) + b[0] * k,
        y = a[1] * (1 - k) + b[1] * k,
        l = Math.hypot(x, y);
      return [x / l, y / l];
    };
  for (let i = 0; i < 4; i++) {
    const f = F[i],
      g = F[(i + 1) % 4],
      q0 = corner[i],
      q1 = corner[(i + 1) % 4];
    out.push(
      [...pt(q0, f), ...f],
      [...pt(q1, f), ...f],
      [...pt(q1, f), ...N(f, g, 0.3)],
      [...pt(q1, g), ...N(f, g, 0.7)],
    );
  }
  return out;
})();

const SECSQ = [
  [1, 1, 0.1, 0.995],
  [-1, 1, -0.1, 0.995],
  [-1, 1, -0.995, 0.1],
  [-1, -1, -0.995, -0.1],
  [-1, -1, -0.1, -0.995],
  [1, -1, 0.1, -0.995],
  [1, -1, 0.995, -0.1],
  [1, 1, 0.995, 0.1],
];
export function cb(m, P, w, t, o = {}) {
  const w0 = typeof w === 'function' ? w(0, 0) : w,
    tv = typeof t === 'function' ? t(0, 0) : t;
  let sec = o.k === 8 ? SEC8 : o.k === 6 || (o.k === undefined && tv >= 0.036 && w0 >= 0.04) ? SEC6 : SEC4;
  if (LOD.thin && sec !== SEC6) sec = SEC3;
  const flat =
    !LOD.thin && (o.flat ?? (sec === SEC6 || (sec === SEC4 && (o.wide >= 0.032 || (!!LOD.fine && w0 >= 0.026)))));
  const hero = o.wide !== undefined && !o.plain && (o.wide >= 0.04 || LOD.fine);
  if (flat) sec = hero ? SECFLAT : SECSQ;
  if (LOD.k < 0.9 && P.length > 6) P = resamp(P, Math.max(4, Math.round((P.length - 1) * LOD.k)));
  const K = sec.length;
  const closed = !!o.loop;
  if (closed && d2(P[0], P[P.length - 1]) < 1e-6) P = P.slice(0, -1);
  const n = P.length,
    wf = typeof w === 'function' ? w : () => w,
    tf = typeof t === 'function' ? t : () => t,
    z = o.z || 0,
    b = m.n,
    cvk = flat ? 0.34 : K === 4 ? 0.45 : 0.4;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)],
      c = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let tx = c[0] - a[0],
      ty = c[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    if (i) acc += d2(P[i], P[i - 1]);
    const u = i / (closed ? n : n - 1),
      hw = Math.max(MINW, wf(u, i)) / 2,
      ht = (Math.max(0.015, tf(u, i)) / 2) * (flat ? 0.85 : 1),
      off = o.off ? o.off(u, i) : 0;
    for (let k = 0; k < K; k++) {
      const q = sec[k],
        s = q[0] * hw + off;
      m.V(
        [P[i][0] - ty * s, P[i][1] + tx * s, z + q[1] * ht],
        [-ty * q[2], tx * q[2], q[3]],
        k * 0.008,
        acc,
        cvk,
        o.cav || 0,
      );
    }
  }
  const rows = closed ? n : n - 1;
  for (let i = 0; i < rows; i++) {
    const a = b + i * K,
      c = b + ((i + 1) % n) * K;
    for (let k = 0; k < K; k++) {
      if (flat && k % 2) continue;
      const k2 = (k + 1) % K;
      m.F4(a + k, c + k, c + k2, a + k2);
    }
  }
  if (o.cap && !closed)
    for (const [i, j] of [
      [0, 1],
      [n - 1, n - 2],
    ]) {
      let tx = P[i][0] - P[j][0],
        ty = P[i][1] - P[j][1];
      const l = Math.hypot(tx, ty) || 1,
        c0 = m.n,
        st = flat ? (hero ? 4 : 2) : 1,
        Q = K / st;
      for (let k = 0; k < K; k += st) {
        const q = (b + i * K + k) * 20;
        m.V([m.d[q], m.d[q + 1], m.d[q + 2]], [tx / l, ty / l, 0], 0, k * 0.01, 0.3, 0);
      }
      for (let k = 1; k < Q - 1; k++) m.F3(c0, c0 + k, c0 + k + 1);
    }
}
export const segsFor = (r, q = 1) => clamp(Math.round(8 + r * 55 * q), 8, 32);
export function ring(m, cx, cy, r, w, t, n, o) {
  cb(m, arc(cx, cy, r, 0, TAU, n || segsFor(r)), w, t, { loop: true, ...o });
}

export function leaf(m, a, ang, L_, W, t, o = {}) {
  const n = (o.n || 5) + (LOD.fine ? 3 : 0),
    curl = o.curl || 0,
    z = o.z || 0,
    lobes = o.lobes || 0,
    b = m.n;
  let x = a[0],
    y = a[1];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      th = ang + curl * u,
      c = Math.cos(th),
      s = Math.sin(th);
    let wd = Math.pow(Math.sin(PI * Math.min(0.999, 0.12 + u * 0.88)), 0.8);
    if (u > 0.999) wd = 0.08;
    if (lobes && i % 2 === 0 && i > 0 && i < n) wd *= 0.68;
    const hw = Math.max(0.004, (W * wd) / 2),
      ht = Math.max(0.0075, (t / 2) * (0.55 + 0.45 * wd));
    m.V([x - s * hw, y + c * hw, z], [-s * 0.92, c * 0.92, 0], 0, u * L_, 0.4, 0);
    m.V([x, y, z + ht], [c * 0.15, s * 0.15, 0.99], W / 2, u * L_, 0.6, 0);
    m.V([x + s * hw, y - c * hw, z], [s * 0.92, -c * 0.92, 0], W, u * L_, 0.4, 0);
    m.V([x, y, z - ht], [c * 0.15, s * 0.15, -0.99], W / 2, u * L_, 0.5, 0);
    const st = L_ / n,
      tm = th + curl / n / 2;
    x += Math.cos(tm) * st;
    y += Math.sin(tm) * st;
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++) {
      const p = b + i * 4,
        k2 = (k + 1) % 4;
      m.F4(p + k, p + 4 + k, p + 4 + k2, p + k2);
    }
  return [x, y];
}

export function boss(m, x, y, r, t, n = 8, z = 0) {
  const xf = [1, 0, 0, x, 0, 0, -1, y, 0, 1, 0, z];
  spin(
    m,
    xf,
    r < 0.04
      ? [
          [0, -t],
          [r, 0],
          [0, t],
        ]
      : [
          [0, -t],
          [r, -t * 0.3],
          [r, t * 0.3],
          [0, t],
        ],
    LOD.fine ? Math.max(n, 12) : Math.min(n, r < 0.04 ? 6 : 10),
    { crease: -1 },
  );
}

export function rosette(m, x, y, r, t, petals = 6, one = false) {
  const xf = [1, 0, 0, x, 0, 0, -1, y, 0, 1, 0, 0],
    n = petals * (r > 0.12 || LOD.fine ? 4 : 2),
    md = (a, i) => (i === 0 || i > (one ? 2 : 3) ? 1 : 1 - 0.32 * Math.pow(0.5 + 0.5 * Math.cos(a * petals), 2));
  if (one)
    spin(
      m,
      xf,
      [
        [r, -t * 0.3],
        [r, t * 0.3],
        [r * 0.5, t * 0.8, 0.3],
        [0, t * 1.2],
      ],
      n,
      { mod: md },
    );
  else
    spin(
      m,
      xf,
      [
        [0, -t * 1.2],
        [r * 0.5, -t * 0.7, 0.35],
        [r, 0],
        [r * 0.48, t * 0.7, 0.4],
        [r * 0.3, t * 1.15],
        [0, t * 1.35],
      ],
      n,
      { mod: md },
    );
}

export function plate(m, poly, t, o = {}) {
  const P = area2(poly) < 0 ? poly.slice().reverse() : poly,
    n = P.length,
    h = t / 2,
    z = o.z || 0,
    bev = o.bev ?? Math.min(0.006, h * 0.6);
  const bis = P.map((p, i) => {
    const a = P[(i + n - 1) % n],
      c = P[(i + 1) % n];
    const e1 = d2(a, p) || 1,
      e2 = d2(p, c) || 1;
    let nx = (p[1] - a[1]) / e1 + (c[1] - p[1]) / e2,
      ny = -(p[0] - a[0]) / e1 - (c[0] - p[0]) / e2;
    const l = Math.hypot(nx, ny) || 1;
    return [nx / l, ny / l];
  });
  const tri = triangulate(P);
  const F = [],
    B = [];
  for (let i = 0; i < n; i++) {
    const p = P[i],
      q = bis[i],
      px = p[0] - q[0] * bev,
      py = p[1] - q[1] * bev;
    F.push(m.V([px, py, z + h], norm([q[0] * 0.6, q[1] * 0.6, 1]), px, py, 0.4, 0));
    B.push(m.V([px, py, z - h], norm([q[0] * 0.6, q[1] * 0.6, -1]), px, py, 0.4, 0));
  }
  for (let k = 0; k < tri.length; k += 3) {
    m.F3(F[tri[k]], F[tri[k + 1]], F[tri[k + 2]]);
    m.F3(B[tri[k]], B[tri[k + 1]], B[tri[k + 2]]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.F4(F[i], B[i], B[j], F[j]);
  }
}

export function spiral(cx, cy, r, a0, turns = 1.1, dir = 1, shrink = 0.68, per = 13) {
  const n = Math.max(6, Math.round(per * (0.8 + LOD.fine) * turns)),
    o = [],
    e = 0.3;
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      a = a0 + dir * u * turns * TAU,
      f = u < e ? (u * u) / (2 * e) : u - e / 2,
      rr = r * (1 - (shrink * f) / (1 - e / 2));
    o.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return o;
}

export function volute(A, B, dA, dB, o = {}) {
  const D = d2(A, B),
    ang = Math.atan2(B[1] - A[1], B[0] - A[0]);
  let ta, tb;
  if (dA === dB) {
    const th = Math.acos(clamp((A[2] - B[2]) / D, -1, 1));
    ta = tb = ang - dA * th;
  } else {
    const th = Math.acos(clamp((A[2] + B[2]) / D, -1, 1));
    ta = ang - dA * th;
    tb = ta + PI;
  }
  const ease = !LOD.thin && dA !== dB && A[2] > 0 && B[2] > 0 ? 0.32 : 0;
  ta -= dA * ease;
  tb += dB * ease;
  const turnsA = (o.ta ?? 1.05) - ease / TAU,
    turnsB = (o.tb ?? 1.05) - ease / TAU,
    per = o.per ?? 13;
  const pa = dA && A[2] > 0 ? spiral(A[0], A[1], A[2], ta, turnsA, -dA, o.sh ?? 0.62, per).reverse() : [[A[0], A[1]]];
  const pb = dB && B[2] > 0 ? spiral(B[0], B[1], B[2], tb, turnsB, dB, o.sh ?? 0.62, per) : [[B[0], B[1]]];
  const p0 = pa[pa.length - 1],
    p1 = pb[0],
    L_ = d2(p0, p1);
  const bow = o.bow ?? (dA === dB ? 0.06 : 0);
  let mid = [];
  if (dA === dB && bow) {
    const c = l2(p0, p1, 0.5),
      k = bow * L_;
    mid = bez(
      p0,
      [mix(p0[0], c[0], 0.6) + Math.cos(ta) * k, mix(p0[1], c[1], 0.6) + Math.sin(ta) * k],
      [mix(p1[0], c[0], 0.6) + Math.cos(ta) * k, mix(p1[1], c[1], 0.6) + Math.sin(ta) * k],
      p1,
      4,
    ).slice(1, -1);
  } else if (ease) {
    const ha = ta + (dA * PI) / 2,
      hb = tb + (dB * PI) / 2,
      k = L_ * 0.33;
    mid = bez(
      p0,
      [p0[0] + Math.cos(ha) * k, p0[1] + Math.sin(ha) * k],
      [p1[0] - Math.cos(hb) * k, p1[1] - Math.sin(hb) * k],
      p1,
      clamp(Math.round((2 + L_ * 14) * (1 + LOD.fine)), 3, 16),
    ).slice(1, -1);
  } else if (LOD.fine || L_ > 0.3) mid = [l2(p0, p1, 0.5)];
  return [...pa, ...mid, ...pb];
}
export function scroll(m, A, B, dA, dB, w, t, o = {}) {
  const P = volute(A, B, dA, dB, o);
  cb(m, P, (u) => w * mix(1, 0.62, Math.abs(2 * u - 1) ** 1.5), LOD.thin ? t : Math.min(t, w * 0.85), {
    cap: o.cap,
    k: o.k,
    z: o.z,
    wide: w,
    plain: o.plain,
  });
  if (o.eyes)
    for (const e of [P[0], P[P.length - 1]]) boss(m, e[0], e[1], w * 0.75, t * 0.75, LOD.fine ? 12 : 6, o.z || 0);
  return P;
}

export function tendril(m, p0, h, B, dB, w, t, o = {}) {
  const a0 = Math.atan2(p0[1] - B[1], p0[0] - B[0]),
    D = d2(p0, B),
    ta = a0 + dB * Math.acos(clamp(B[2] / D, -1, 1));
  const sp = spiral(B[0], B[1], B[2], ta, o.turns ?? 1.1, dB, o.sh ?? 0.62, o.per ?? 13),
    p1 = sp[0],
    L_ = d2(p0, p1) * (o.reach ?? 0.4);
  const t1 = [-Math.sin(ta) * dB, Math.cos(ta) * dB];
  const P = [
    ...bez(
      p0,
      [p0[0] + Math.cos(h) * L_, p0[1] + Math.sin(h) * L_],
      [p1[0] - t1[0] * L_, p1[1] - t1[1] * L_],
      p1,
      (o.n || 6) + (LOD.fine ? 6 : 0),
    ).slice(0, -1),
    ...sp,
  ];
  cb(
    m,
    P,
    (u) => w * mix(1, 0.6, u * u * (o.leafy ? 0.5 : 1)) * (o.leafy ? 1 + 0.35 * Math.sin(PI * u) : 1),
    LOD.thin ? t : Math.min(t, w * 0.85),
    { k: o.k, z: o.z, cap: o.cap, wide: w },
  );
  if (o.eye) {
    const e = P[P.length - 1];
    boss(m, e[0], e[1], w * 0.75, t * 0.75, LOD.fine ? 12 : 6, o.z || 0);
  }
  return P;
}

const CELL = 0.1;
export function finish(m, v0, v1, leaks) {
  const d = m.d;
  const occ = new Map(),
    key = (x, y, z) =>
      ((Math.floor(x / CELL) + 400) * 1024 + Math.floor(y / CELL) + 50) * 1024 + Math.floor(z / CELL) + 512;
  for (let i = v0; i < v1; i++) {
    const o = i * 20,
      k = key(d[o], d[o + 1], d[o + 2]);
    occ.set(k, (occ.get(k) || 0) + 1);
  }
  for (let i = v0; i < v1; i++) {
    const o = i * 20,
      x = d[o],
      y = d[o + 1],
      z = d[o + 2],
      nx = d[o + 3],
      ny = d[o + 4],
      cv = d[o + 13],
      cav = d[o + 15],
      r = d[o + 19];
    const wing = z < L.z0 - L.partT / 2;
    const n1 = noise(x * 0.6 + z * 0.45, y * 0.6, 90),
      n2 = noise(x * 3.1 + z * 2.7 + r * 40, y * 3.3, 91);
    const ahead = occ.get(key(x + nx * 0.11, y + ny * 0.11, z + d[o + 5] * 0.11)) || 0,
      self = occ.get(key(x, y, z)) || 0;
    const crowd = ss(60, 260, self + ahead * 1.5);
    const k = 0.9 + 0.2 * n1,
      top = ss(4, 9.5, y) * 0.1;
    d[o + 8] *= k * (1 + top);
    d[o + 9] *= k;
    d[o + 10] *= k * (1 + top * 0.6);
    const hand = ss(0.7, 1.0, y) * ss(1.85, 1.5, y),
      foot = ss(wing ? 1.05 : 1.15, 0.75, y);
    let w = d[o + 16] * (0.45 + 1.0 * n2) + hand * 0.22 * (0.4 + Math.max(0, cv)) + foot * 0.25 * n2;
    let moss = d[o + 17] * (wing ? 1.3 : 0.7) + foot * 0.3 * ss(0.3, 0.7, n1) * (wing ? 1.6 : 0.8);
    moss += (wing ? 0.12 : 0.03) * (cav + crowd * 0.5) * ss(2, 6, y);
    let wet = d[o + 18];
    for (const L_ of leaks) {
      const dx = x - L_.p[0],
        dz = z - L_.p[2],
        dy = y - L_.p[1],
        q = L_.r;
      if (dx > q * 1.6 || dx < -q * 1.6 || dz > q * 1.6 || dz < -q * 1.6) continue;
      const f = ss(q * 1.6, q * 0.3, Math.sqrt(dx * dx + dy * dy + dz * dz)) * L_.strength;
      wet = Math.max(wet, f);
      moss = Math.max(moss, f * 0.6);
      w += f * 0.35;
    }
    d[o + 11] = clamp(d[o + 11] * (1 - 0.18 * crowd), 0.45, 1);
    d[o + 12] = 0;
    d[o + 14] = 0;
    d[o + 13] = clamp(cv, -1, 1);
    d[o + 15] = clamp(cav + crowd * 0.3, 0, 1);
    d[o + 16] = clamp(w, 0, 1);
    d[o + 17] = clamp(moss * (0.5 + n2), 0, 1);
    d[o + 18] = clamp(wet, 0, 1);
  }
}

export function emit(src, dst, legacyBase) {
  if (!dst.base) {
    dst.add(src);
    return;
  }
  const v0 = dst.n,
    keep = new Float32Array(src.n * 7);
  dst.add(src);
  const d = dst.d;
  for (let i = 0; i < src.n; i++) {
    const o = (v0 + i) * 20,
      q = i * 7;
    for (let k = 0; k < 4; k++) keep[q + k] = d[o + 8 + k];
    for (let k = 0; k < 3; k++) keep[q + 4 + k] = d[o + 16 + k];
    for (let k = 0; k < 3; k++) d[o + 8 + k] /= legacyBase[k];
    d[o + 16] *= 0.6;
    d[o + 18] = 0;
  }
  const prev = dst.build.bind(dst),
    n = src.n;
  dst.build = () => {
    const g = prev();
    if (g.color.length < (v0 + n) * 4) return g;
    for (let i = 0; i < n; i++) {
      const o = (v0 + i) * 4,
        q = i * 7;
      for (let k = 0; k < 4; k++) g.color[o + k] = keep[q + k];
      for (let k = 0; k < 3; k++) g.extra[o + k] = keep[q + 4 + k];
    }
    return g;
  };
}
