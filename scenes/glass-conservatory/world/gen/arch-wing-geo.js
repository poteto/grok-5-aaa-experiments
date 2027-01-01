import { Mesh, MATS, X, add, sub, scale, madd, dot, cross, len, norm, mix3, anyPerp, makeRng, tube } from './kit.js';
import {
  L,
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  wingRoof,
  groundH,
  pathSD,
  pathInfo,
  moisture,
  traffic,
} from '../layout.js';
export {
  Mesh,
  MATS,
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  anyPerp,
  makeRng,
  tube,
  L,
  clamp,
  mix,
  ss,
  hash,
  noise,
  fbm,
  wingRoof,
  groundH,
  pathSD,
  pathInfo,
  moisture,
  traffic,
};
for (const [k, v] of Object.entries({
  brass: [0.55, 0.4, 0.18],
  rope: [0.25, 0.19, 0.12],
  paint: [0.55, 0.5, 0.4],
  scale: [0.38, 0.36, 0.31],
}))
  MATS[k] ??= v;
export const PI = Math.PI,
  TAU = PI * 2;
export const range = (a, b, n) => {
  const o = [];
  for (let i = 0; i <= n; i++) o.push(mix(a, b, i / n));
  return o;
};
export function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) * 2.3283064e-10;
}
export function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = h3(i, j, k),
    b = h3(i + 1, j, k),
    c = h3(i, j + 1, k),
    d = h3(i + 1, j + 1, k),
    e = h3(i, j, k + 1),
    f = h3(i + 1, j, k + 1),
    g = h3(i, j + 1, k + 1),
    h = h3(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u,
    A = p + (q - p) * v,
    B = r + (s - r) * v;
  return A + (B - A) * w;
}
export function f3(x, y, z, o = 3) {
  let a = 0.5,
    t = 0,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * n3(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.07 + 17.3;
    y = y * 2.07 + 5.1;
    z = z * 2.07 + 9.7;
  }
  return (t / n - 0.5) * 2.6;
}
export const c3 = (c, k, r = 1, g = 1, b = 1) => [c[0] * k * r, c[1] * k * g, c[2] * k * b];
export const cmix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export class WMesh extends Mesh {
  constructor(mat, base, cap = 8192) {
    super(cap);
    this.mat = mat;
    this.base = base || MATS[mat];
    this.col = [...this.base];
    this.wind = [0, 0, 0, 0];
    this.ex = [0, 0, 0, 0];
    this.id = 0;
    this.salt = mat.length * 31 + Math.round(this.base[1] * 1000);
    this.edge = 0.45;
    this.pc = [...this.base];
    this.pwear = 0;
    this.pmoss = 0;
    this.pwet = 0;
    this.pao = 1;
    this.pcav = 0;
  }
  use(base = this.base, vary = 0.07, o = {}) {
    const i = ++this.id,
      s = this.salt,
      calm = this.calm || 1,
      k = 1 + (hash(i, 1, s) - 0.5) * 2 * vary * calm,
      h = (hash(i, 2, s) - 0.5) * (o.hue ?? 0.06) * calm;
    this.pc = [base[0] * k * (1 + h), base[1] * k, base[2] * k * (1 - h)];
    this.pwear = o.wear || 0;
    this.pmoss = o.moss || 0;
    this.pwet = o.wet || 0;
    this.pao = o.ao ?? 1;
    this.pcav = o.cav || 0;
    this.edge = (o.edge ?? 0.45) * (this.calm ? 0.6 : 1);
    this.ex[3] = this.calm ? 0.3 + 0.4 * hash(i, 3, s) : hash(i, 3, s);
    this.st(0);
    return this;
  }
  st(e = 0, ao = 1, moss = 0) {
    const pos = e > 0 ? e : 0,
      neg = e < 0 ? -e : 0,
      k = 1 + (pos * 0.06 - neg * 0.08) * (this.calm || 1);
    const c = this.col,
      p = this.pc;
    c[0] = p[0] * k;
    c[1] = p[1] * k;
    c[2] = p[2] * k;
    this.ao = this.pao * ao * (1 - neg * 0.15);
    this.wind[1] = e;
    this.wind[3] = clamp(this.pcav + neg * 0.5 + (1 - ao) * 1.2, 0, 1);
    this.ex[0] = clamp(this.pwear + pos * this.edge, 0, 1);
    this.ex[1] = clamp(this.pmoss + moss + neg * 0.15, 0, 1);
    this.ex[2] = this.pwet;
    return this;
  }
  sh(r, g, b, ao, cur, cav, wear, moss, wet) {
    const c = this.col;
    c[0] = r;
    c[1] = g;
    c[2] = b;
    this.ao = ao;
    this.wind[1] = cur;
    this.wind[3] = cav;
    this.ex[0] = wear;
    this.ex[1] = moss;
    this.ex[2] = wet;
  }
  at(xf, fn) {
    const p = this.xf;
    this.xf = p ? X.mul(p, xf) : xf;
    fn(this);
    this.xf = p;
    return this;
  }
  each(v0, fn, v1 = this.n) {
    for (let i = v0; i < v1; i++) fn(this.d, i * 20);
  }
}
export function triO(m, a, b, c) {
  const d = m.d,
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
  if (nx * nx + ny * ny + nz * nz < 1e-18) return;
  const s =
    nx * (d[A + 3] + d[B + 3] + d[C + 3]) +
    ny * (d[A + 4] + d[B + 4] + d[C + 4]) +
    nz * (d[A + 5] + d[B + 5] + d[C + 5]);
  if (s < 0) m.tri(a, c, b);
  else m.tri(a, b, c);
}
export const quadO = (m, a, b, c, d) => {
  triO(m, a, b, c);
  triO(m, a, c, d);
};
export function wuv(p, n) {
  const ax = Math.abs(n[0]),
    ay = Math.abs(n[1]),
    az = Math.abs(n[2]);
  return ay > ax && ay > az ? [p[0], p[2]] : ax > az ? [p[2], p[1]] : [p[0], p[1]];
}
export function poly(m, P, hint, e = 0, ao = 1) {
  let n = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = len(n);
  if (l < 1e-12) return;
  n = scale(n, 1 / l);
  let Q = P;
  if (dot(n, hint) < 0) {
    n = scale(n, -1);
    Q = P.slice().reverse();
  }
  m.st(e, ao);
  const ids = Q.map((p) => {
    const uv = wuv(p, n);
    return m.vp(p, n, uv[0], uv[1]);
  });
  for (let i = 1; i < ids.length - 1; i++) m.tri(ids[0], ids[i], ids[i + 1]);
}
export function curvature(m, v0, i0, gain = 4) {
  const n = m.n - v0,
    acc = new Float32Array(n),
    cnt = new Float32Array(n),
    d = m.d,
    I = m.idx;
  const E = (a, b) => {
    const A = a * 20,
      B = b * 20,
      dx = d[B] - d[A],
      dy = d[B + 1] - d[A + 1],
      dz = d[B + 2] - d[A + 2],
      l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-6) return;
    const c = -(dx * d[A + 3] + dy * d[A + 4] + dz * d[A + 5]) / l;
    acc[a - v0] += c;
    cnt[a - v0]++;
    const e = (dx * d[B + 3] + dy * d[B + 4] + dz * d[B + 5]) / l;
    acc[b - v0] += e;
    cnt[b - v0]++;
  };
  for (let t = i0; t < m.ni; t += 3) {
    E(I[t], I[t + 1]);
    E(I[t + 1], I[t + 2]);
    E(I[t + 2], I[t]);
  }
  for (let i = 0; i < n; i++) d[(v0 + i) * 20 + 13] = clamp((cnt[i] ? acc[i] / cnt[i] : 0) * gain, -1, 1);
}
export function area2(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
export function triangulate(P) {
  const idx = P.map((_, i) => i),
    out = [],
    sg = area2(P) < 0 ? -1 : 1;
  let guard = 0;
  const cr = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sg;
  while (idx.length > 3 && guard++ < 1500) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const N = idx.length,
        ia = idx[(i + N - 1) % N],
        ib = idx[i],
        ic = idx[(i + 1) % N],
        a = P[ia],
        b = P[ib],
        c = P[ic];
      const c0 = cr(a, b, c);
      if (Math.abs(c0) < 1e-11) {
        idx.splice(i, 1);
        cut = true;
        break;
      }
      if (c0 < 0) continue;
      let inside = false;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        const p = P[j];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
export function rprof(hw, u0, u1, c = 0, sc = 0) {
  if (c <= 0)
    return [
      [sc + hw, u0],
      [sc + hw, u1],
      [sc - hw, u1],
      [sc - hw, u0],
    ];
  return [
    [sc + hw, u0 + c],
    [sc + hw, u1 - c],
    [sc + hw - c, u1],
    [sc - hw + c, u1],
    [sc - hw, u1 - c],
    [sc - hw, u0 + c],
    [sc - hw + c, u0],
    [sc + hw - c, u0],
  ];
}
export const bprof = (hw, hh) => [
  [hw, -hh * 0.6],
  [hw, hh * 0.6],
  [0, hh],
  [-hw, hh * 0.6],
  [-hw, -hh * 0.6],
  [0, -hh],
];
export function mirror(H) {
  const o = H.slice();
  for (let i = H.length - 1; i >= 0; i--) if (Math.abs(H[i][0]) > 1e-9) o.push([-H[i][0], H[i][1], H[i][2]]);
  return o;
}
export function sweepP(m, pts, prof, S, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  const P = area2(prof) < 0 ? prof.slice().reverse() : prof,
    K = P.length,
    loop = !!o.loop,
    segs = loop ? n : n - 1;
  const F = [],
    Ls = [];
  let acc = 0;
  for (let i = 0; i <= segs; i++) {
    const ii = i % n;
    const a = pts[loop ? (ii - 1 + n) % n : Math.max(0, ii - 1)],
      b = pts[loop ? (ii + 1) % n : Math.min(n - 1, ii + 1)];
    const T = norm(sub(b, a)),
      U = norm(cross(S, T)),
      SS = cross(T, U);
    let mit = 1;
    if (o.miter && (loop || (i > 0 && i < n - 1))) mit = 1 / Math.max(0.5, dot(norm(sub(pts[ii], a)), T));
    if (i) acc += len(sub(pts[ii], pts[i - 1]));
    Ls.push(acc);
    const ks = 1,
      ku = 1;
    F.push({ T, U, S: SS, ks, ku: ku * mit, p: pts[ii] });
  }
  const EN = [],
    EL = [];
  for (let k = 0; k < K; k++) {
    const a = P[k],
      b = P[(k + 1) % K],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      l = Math.hypot(ex, ey) || 1e-9;
    EN.push([ey / l, -ex / l]);
    EL.push(l);
  }
  const turn = [],
    sm = [];
  for (let k = 0; k < K; k++) {
    const a = EN[(k + K - 1) % K],
      b = EN[k];
    turn.push(clamp((a[0] * b[1] - a[1] * b[0]) * 1.4, -1, 1));
    sm.push(o.smooth || P[k][2] || a[0] * b[0] + a[1] * b[1] > (o.crease ?? 0.62));
  }
  const at = (f, q) => [
    f.p[0] + f.S[0] * q[0] * f.ks + f.U[0] * q[1] * f.ku,
    f.p[1] + f.S[1] * q[0] * f.ks + f.U[1] * q[1] * f.ku,
    f.p[2] + f.S[2] * q[0] * f.ks + f.U[2] * q[1] * f.ku,
  ];
  const gain = o.gain ?? 1;
  const row = (k, nn, uu) => {
    const base = m.n;
    m.st(turn[k] * gain, 1 - Math.max(0, -turn[k]) * 0.2);
    if (o.shade) o.shade(m, k, P[k]);
    for (let i = 0; i <= segs; i++) {
      const f = F[i],
        q = P[k],
        s = q[0] * f.ks,
        u = q[1] * f.ku;
      m.v(
        f.p[0] + f.S[0] * s + f.U[0] * u,
        f.p[1] + f.S[1] * s + f.U[1] * u,
        f.p[2] + f.S[2] * s + f.U[2] * u,
        f.S[0] * nn[0] + f.U[0] * nn[1],
        f.S[1] * nn[0] + f.U[1] * nn[1],
        f.S[2] * nn[0] + f.U[2] * nn[1],
        uu,
        Ls[i],
      );
    }
    return base;
  };
  const avg = (k) => {
    const a = EN[(k + K - 1) % K],
      b = EN[k],
      x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  let prev = -1,
    first = -1,
    u = 0;
  for (let k = 0; k < K; k++) {
    const k2 = (k + 1) % K;
    if (EL[k] < 1e-7 || (o.skip && o.skip(EN[k], P[k], P[k2]))) {
      prev = -1;
      u += EL[k];
      continue;
    }
    const A = prev >= 0 ? prev : row(k, sm[k] ? avg(k) : EN[k], u);
    if (k === 0) first = A;
    const B = k2 === 0 && o.smooth && first >= 0 ? first : row(k2, sm[k2] ? avg(k2) : EN[k], u + EL[k]);
    for (let i = 0; i < segs; i++) m.quad(A + i, A + i + 1, B + i + 1, B + i);
    prev = sm[k2] ? B : -1;
    u += EL[k];
  }
  if (o.cap && !loop) {
    const tri = triangulate(P);
    for (const [i, s] of [
      [0, -1],
      [n - 1, 1],
    ]) {
      if ((o.cap === 'a' && s > 0) || (o.cap === 'b' && s < 0)) continue;
      const f = F[i],
        N = scale(f.T, s),
        base = m.n;
      m.st(0.1, 0.95);
      for (const q of P) m.vp(at(f, q), N, q[0], q[1]);
      for (let t = 0; t < tri.length; t += 3)
        s > 0
          ? m.tri(base + tri[t], base + tri[t + 2], base + tri[t + 1])
          : m.tri(base + tri[t], base + tri[t + 1], base + tri[t + 2]);
    }
  }
}
export const seg = (a, b, step = 0) => {
  const n = step > 0 ? Math.max(1, Math.round(len(sub(b, a)) / step)) : 1;
  return range(0, 1, n).map((t) => mix3(a, b, t));
};
const perp = (T) => norm(cross(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
export function bar(m, a, b, w, h, S, o = {}) {
  const c = o.c ?? Math.min(w, h) * 0.18;
  sweepP(m, seg(a, b, o.step || 0), rprof(w / 2, -h / 2, h / 2, c), S || perp(norm(sub(b, a))), o);
}
export function rod(m, pts, r, n = 8, o = {}) {
  if (pts.length < 2) return;
  m.st(o.e ?? 0.15);
  tube(m, pts, r, n, o);
}
export function latheS(m, c, prof, n = 16, o = {}) {
  const K = prof.length,
    EN = [],
    Ls = [0];
  for (let j = 0; j < K - 1; j++) {
    const dr = prof[j + 1][0] - prof[j][0],
      dy = prof[j + 1][1] - prof[j][1],
      l = Math.hypot(dr, dy) || 1e-9;
    EN.push([dy / l, -dr / l]);
    Ls.push(Ls[j] + l);
  }
  const prevX = m.xf,
    xf = o.dir ? X.alignY(o.dir, c) : X.translate(c[0], c[1], c[2]);
  m.xf = prevX ? X.mul(prevX, xf) : xf;
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? TAU,
    T = [],
    SM = [];
  for (let j = 0; j < K; j++) {
    if (j === 0 || j === K - 1) {
      T.push(0);
      SM.push(true);
      continue;
    }
    const a = EN[j - 1],
      b = EN[j];
    T.push(clamp((a[0] * b[1] - a[1] * b[0]) * 1.3, -1, 1));
    SM.push(o.smooth || a[0] * b[0] + a[1] * b[1] > (o.crease ?? 0.7));
  }
  const row = (j, nn) => {
    const base = m.n,
      [r, y] = prof[j];
    m.st(T[j], 1 - Math.max(0, -T[j]) * 0.2);
    if (o.shade) o.shade(m, j, r, y);
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n,
        cs = Math.cos(a),
        sn = -Math.sin(a),
        q = o.bump ? r * o.bump(a, r, y, j) : r;
      m.v(cs * q, y, sn * q, cs * nn[0], nn[1], sn * nn[0], a * Math.max(r, 0.03), Ls[j]);
    }
    return base;
  };
  const avg = (j) => {
    if (j === 0) return EN[0];
    if (j === K - 1) return EN[K - 2];
    const a = EN[j - 1],
      b = EN[j],
      x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  let prev = -1;
  for (let j = 0; j < K - 1; j++) {
    if (Ls[j + 1] - Ls[j] < 1e-7) {
      prev = -1;
      continue;
    }
    const A = prev >= 0 ? prev : row(j, SM[j] ? avg(j) : EN[j]),
      B = row(j + 1, SM[j + 1] ? avg(j + 1) : EN[j]);
    for (let k = 0; k < n; k++) {
      if (prof[j][0] > 1e-6) m.tri(A + k, A + k + 1, B + k + 1);
      if (prof[j + 1][0] > 1e-6) m.tri(A + k, B + k + 1, B + k);
    }
    prev = SM[j + 1] ? B : -1;
  }
  m.xf = prevX;
}
export const bolt = (m, c, dir, r = 0.012) =>
  latheS(
    m,
    c,
    [
      [r, -0.002],
      [r, r * 0.6],
      [r * 0.6, r * 0.9],
      [0, r * 0.95],
    ],
    6,
    { dir, crease: 1.1 },
  );
export function blk(m, x0, y0, z0, x1, y1, z1, bev = 0.008, o = {}) {
  if (x0 > x1) [x0, x1] = [x1, x0];
  if (y0 > y1) [y0, y1] = [y1, y0];
  if (z0 > z1) [z0, z1] = [z1, z0];
  const lo = [x0, y0, z0],
    hi = [x1, y1, z1],
    sz = [x1 - x0, y1 - y0, z1 - z0];
  bev = Math.max(0, Math.min(bev, Math.min(...sz) * 0.3));
  const sk = o.skip || '';
  const hid = (k, s) => sk.includes(s > 0 ? 'XYZ'[k] : 'xyz'[k]);
  const g = o.grain ?? (sz[0] >= sz[1] && sz[0] >= sz[2] ? 0 : sz[1] >= sz[2] ? 1 : 2);
  const P = [0, 0, 0];
  const V = (p, n, fa) => {
    const va = g !== fa ? g : (fa + 1) % 3,
      ua = 3 - va - fa;
    return m.v(p[0], p[1], p[2], n[0], n[1], n[2], p[ua], p[va]);
  };
  const C = (s, full) =>
    [0, 1, 2].map((i) => {
      const b = hid(i, s[i]) ? 0 : bev;
      return i === full ? (s[i] > 0 ? hi[i] : lo[i]) : s[i] > 0 ? hi[i] - b : lo[i] + b;
    });
  const sw = o.soft ?? 0.55;
  for (let k = 0; k < 3; k++)
    for (const s of [-1, 1]) {
      if (hid(k, s)) continue;
      const a = (k + 1) % 3,
        b = (k + 2) % 3,
        N = [0, 0, 0];
      N[k] = s;
      const q = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => {
        const S3 = [0, 0, 0];
        S3[k] = s;
        S3[a] = i;
        S3[b] = j;
        return S3;
      });
      m.st(o.face || 0, s < 0 && k === 1 ? 0.85 : 1);
      const ids = q.map((S3) => V(C(S3, k), N, k));
      if (s > 0) m.quad(...ids);
      else m.quad(ids[0], ids[3], ids[2], ids[1]);
      if (bev <= 0) continue;
      for (let e = 0; e < 4; e++) {
        const A = q[e],
          B = q[(e + 1) % 4],
          ax = A[a] === B[a] ? a : b,
          sg = A[ax];
        if (hid(ax, sg)) continue;
        const M = [0, 0, 0];
        M[ax] = sg;
        const mid = norm(add(N, M));
        if (ax < k) continue;
        m.st(0.8);
        const n1 = norm(mix3(mid, N, sw)),
          n2 = norm(mix3(mid, M, sw));
        quadO(m, V(C(A, k), n1, k), V(C(B, k), n1, k), V(C(B, ax), n2, k), V(C(A, ax), n2, k));
      }
    }
  if (bev > 0)
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        for (const k of [-1, 1]) {
          const S3 = [i, j, k];
          if (hid(0, i) || hid(1, j) || hid(2, k)) continue;
          m.st(0.9);
          const N = norm(S3);
          triO(m, V(C(S3, 0), N, 1), V(C(S3, 1), N, 1), V(C(S3, 2), N, 1));
        }
}
export function frame(O, A, N) {
  const s = dot(cross(A, [0, 1, 0]), N) > 0 ? 1 : -1,
    Z = scale(N, s);
  return {
    O,
    A,
    N,
    s,
    p: (u, y, d = 0) => [O[0] + A[0] * u + N[0] * d, (O[1] || 0) + y, O[2] + A[2] * u + N[2] * d],
    v: (u, y, d = 0) => [A[0] * u + N[0] * d, y, A[2] * u + N[2] * d],
    xf: X.basis(A, [0, 1, 0], Z, O),
  };
}
export function fblk(m, F, u0, u1, y0, y1, d0, d1, bev = 0.008, o = {}) {
  const opt = { ...o, skip: (o.open ? '' : F.s > 0 ? 'z' : 'Z') + (o.skip || '') };
  m.at(F.xf, () => blk(m, u0, y0, d0 * F.s, u1, y1, d1 * F.s, bev, opt));
}
const fnv = (f) => (typeof f === 'function' ? f : () => f);
export function wall(m, F, u0, u1, yb, yt, d = 0, o = {}) {
  yb = fnv(yb);
  yt = fnv(yt);
  const st = o.step || 0.4,
    us = o.us || range(u0, u1, Math.max(1, Math.ceil((u1 - u0) / st - 1e-6)));
  let hm = 0;
  for (const u of us) hm = Math.max(hm, yt(u) - yb(u));
  if (hm < 1e-5) return;
  const nv = o.nv || Math.max(1, Math.ceil(hm / st - 1e-6)),
    b = m.n,
    N = F.N,
    s = F.s;
  for (const u of us) {
    const y0 = yb(u),
      y1 = Math.max(y0, yt(u));
    for (let j = 0; j <= nv; j++) {
      const y = mix(y0, y1, j / nv);
      m.st(0, o.ao ? o.ao(u, y) : 1);
      if (o.shade) o.shade(m, u, y);
      m.vp(F.p(u, y, d), N, u, y);
    }
  }
  const W = nv + 1;
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < nv; j++) {
      const a = b + i * W + j;
      if (s > 0) m.quad(a, a + W, a + W + 1, a + 1);
      else m.quad(a, a + 1, a + W + 1, a + W);
    }
}
export const arc2 = (cu, cy, r, a0, a1, n, ry = r) =>
  range(a0, a1, n).map((a) => [cu + r * Math.cos(a), cy + ry * Math.sin(a)]);
export const bez = (a, b, c, n = 10) =>
  range(0, 1, n).map((t) => [0, 1].map((k) => (1 - t) * (1 - t) * a[k] + 2 * (1 - t) * t * b[k] + t * t * c[k]));
export function prism(m, F, P, d0, d1, bev = 0.01, o = {}) {
  if (area2(P) < 0) P = P.slice().reverse();
  const n = P.length;
  const EN = P.map((a, i) => {
    const b = P[(i + 1) % n],
      x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1;
    return [y / l, -x / l];
  });
  const VN = P.map((_, i) => {
    const a = EN[(i + n - 1) % n],
      b = EN[i],
      x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l, 1 / Math.max(0.5, (x * a[0] + y * a[1]) / l)];
  });
  const I = P.map((p, i) => [p[0] - VN[i][0] * bev * VN[i][2], p[1] - VN[i][1] * bev * VN[i][2]]);
  const tri = triangulate(I);
  const cap = (d, s) => {
    const N = scale(F.N, s),
      b = m.n;
    m.st(o.face || 0);
    for (const q of I) m.vp(F.p(q[0], q[1], d), N, q[0], q[1]);
    for (let t = 0; t < tri.length; t += 3)
      s * F.s > 0
        ? m.tri(b + tri[t], b + tri[t + 1], b + tri[t + 2])
        : m.tri(b + tri[t], b + tri[t + 2], b + tri[t + 1]);
  };
  cap(d1, 1);
  if (o.two) cap(d0, -1);
  const e0 = o.two ? d0 + bev : d0,
    e1 = d1 - bev;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      N = F.v(EN[i][0], EN[i][1]),
      sm = EN[i][0] * VN[i][0] + EN[i][1] * VN[i][1] > 0.93;
    const ni = sm ? F.v(VN[i][0], VN[i][1]) : N,
      nj = EN[i][0] * VN[j][0] + EN[i][1] * VN[j][1] > 0.93 ? F.v(VN[j][0], VN[j][1]) : N;
    const L1 = Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
    m.st(-0.1, o.two ? 0.95 : 0.8);
    const a = m.vp(F.p(P[i][0], P[i][1], e0), ni, 0, e0),
      b = m.vp(F.p(P[j][0], P[j][1], e0), nj, L1, e0);
    m.st(0.1, 0.97);
    const c = m.vp(F.p(P[j][0], P[j][1], e1), nj, L1, e1),
      d = m.vp(F.p(P[i][0], P[i][1], e1), ni, 0, e1);
    quadO(m, a, b, c, d);
    if (bev > 0)
      for (const [ea, eb, s] of o.two
        ? [
            [e1, d1, 1],
            [e0, d0, -1],
          ]
        : [[e1, d1, 1]]) {
        const M = norm(add(N, scale(F.N, s)));
        m.st(0.8);
        quadO(
          m,
          m.vp(F.p(P[i][0], P[i][1], ea), M, P[i][0], P[i][1]),
          m.vp(F.p(P[j][0], P[j][1], ea), M, P[j][0], P[j][1]),
          m.vp(F.p(I[j][0], I[j][1], eb), M, I[j][0], I[j][1]),
          m.vp(F.p(I[i][0], I[i][1], eb), M, I[i][0], I[i][1]),
        );
      }
  }
}
export function mould(m, F, u0, u1, prof, o = {}) {
  const back = o.back ?? -0.02,
    P = o.closed ? prof : [[back, prof[0][1]], ...prof, [back, prof[prof.length - 1][1]]];
  const [a, b] = F.s > 0 ? [u0, u1] : [u1, u0];
  sweepP(m, seg(F.p(a, 0), F.p(b, 0), o.step || 0), P, F.N, {
    cap: o.cap ?? true,
    skip: o.closed ? null : (nn, p, q) => Math.abs(p[0] - back) < 1e-9 && Math.abs(q[0] - back) < 1e-9,
  });
}
export function fline(m, F, line, d, prof, o = {}) {
  sweepP(
    m,
    line.map((q) => F.p(q[0], q[1], d)),
    prof,
    F.N,
    o,
  );
}
export function fmould(m, F, line, prof, o = {}) {
  const sg = F.s;
  const back = o.back ?? -0.02;
  const P = o.closed ? prof : [[prof[0][0], back], ...prof, [prof[prof.length - 1][0], back]];
  sweepP(
    m,
    line.map((q) => F.p(q[0], q[1], 0)),
    P.map((p) => [p[1], p[0] * sg, p[2]]),
    F.N,
    {
      cap: true,
      ...o,
      skip: o.closed ? null : (nn, p, q) => Math.abs(p[0] - back) < 1e-9 && Math.abs(q[0] - back) < 1e-9,
    },
  );
}
export function cut(rng, u0, u1, mean, vary = 0.25) {
  const n = Math.max(1, Math.round((u1 - u0) / mean)),
    w = range(0, 1, n)
      .slice(1)
      .map(() => 1 - vary + 2 * vary * rng()),
    t = w.reduce((a, b) => a + b, 0);
  let u = u0;
  return w.map((k) => {
    const a = u;
    u += (k / t) * (u1 - u0);
    return [a, u];
  });
}
export class Glazing {
  constructor() {
    this.m = new Mesh(1024);
    this.i = 0;
  }
  pane(F, P, d, kind = 0) {
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const p of P) {
      u0 = Math.min(u0, p[0]);
      u1 = Math.max(u1, p[0]);
      v0 = Math.min(v0, p[1]);
      v1 = Math.max(v1, p[1]);
    }
    const i = ++this.i,
      m = this.m,
      r = hash(i, 7, 13);
    m.col = MATS.glass;
    m.ex = [u1 - u0, v1 - v0, r, kind];
    m.ao = 1;
    const N = norm(madd(madd(F.N, F.A, (hash(i, 1, 9) - 0.5) * 0.03), [0, 1, 0], (hash(i, 2, 9) - 0.5) * 0.03));
    if (area2(P) < 0) P = P.slice().reverse();
    const tri = P.length <= 4 ? (P.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) : triangulate(P),
      b = m.n;
    for (const p of P) m.vp(F.p(p[0], p[1], d), N, p[0] - u0, p[1] - v0);
    for (let t = 0; t < tri.length; t += 3)
      F.s > 0 ? m.tri(b + tri[t], b + tri[t + 1], b + tri[t + 2]) : m.tri(b + tri[t], b + tri[t + 2], b + tri[t + 1]);
  }
}
export function refineY(m, max, below) {
  const mid = new Map(),
    out = [];
  const M = (a, b) => {
    const k = a < b ? a * 1e6 + b : b * 1e6 + a;
    let i = mid.get(k);
    if (i !== undefined) return i;
    if (m.n >= m.cap) m.grow();
    i = m.n++;
    const d = m.d;
    for (let c = 0; c < 20; c++) d[i * 20 + c] = (d[a * 20 + c] + d[b * 20 + c]) / 2;
    const o = i * 20 + 3,
      l = Math.hypot(d[o], d[o + 1], d[o + 2]) || 1;
    d[o] /= l;
    d[o + 1] /= l;
    d[o + 2] /= l;
    mid.set(k, i);
    return i;
  };
  const S = [];
  for (let t = 0; t < m.ni; t += 3) S.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]);
  while (S.length) {
    const c = S.pop(),
      b = S.pop(),
      a = S.pop(),
      d = m.d,
      T = [a, b, c];
    let best = -1,
      L = max;
    for (let e = 0; e < 3; e++) {
      const p = d[T[e] * 20 + 1],
        q = d[T[(e + 1) % 3] * 20 + 1],
        l = Math.abs(p - q);
      if (l > L && Math.min(p, q) < below) {
        L = l;
        best = e;
      }
    }
    if (best < 0) {
      out.push(a, b, c);
      continue;
    }
    const u = T[best],
      v = T[(best + 1) % 3],
      w = T[(best + 2) % 3],
      h = M(u, v);
    S.push(u, h, w, h, v, w);
  }
  m.ni = 0;
  for (let t = 0; t < out.length; t += 3) m.tri(out[t], out[t + 1], out[t + 2]);
}
export function rloft(m, F, u0, u1, y0, y1, rings, o = {}) {
  if (u0 > u1) [u0, u1] = [u1, u0];
  const r0 = o.r ?? 0.01,
    nc = o.nc ?? 1,
    pc = m.pc.slice(),
    back = o.back ? -1 : 1,
    base = m.n,
    ids = [];
  const ring = (ins, d, k, e, ao, nrm) => {
    const a = u0 + ins,
      b = u1 - ins,
      c = y0 + ins,
      t = y1 - ins,
      r = Math.max(0.004, Math.min(r0 - ins * 0.5, (b - a) / 2.2, (t - c) / 2.2)),
      out = [];
    m.st(e, ao);
    const cc = [pc[0] * k, pc[1] * k, pc[2] * k];
    m.col[0] = cc[0];
    m.col[1] = cc[1];
    m.col[2] = cc[2];
    [
      [b - r, c + r, -1],
      [b - r, t - r, 0],
      [a + r, t - r, 1],
      [a + r, c + r, 2],
    ].forEach(([x, y, q]) => {
      for (let i = 0; i <= nc; i++) {
        const an = ((q + (nc ? i / nc : 0.5)) * PI) / 2,
          cu = Math.cos(an),
          cv = Math.sin(an),
          kk = nc ? 1 : 1.414,
          pu = x + cu * r * kk,
          pv = y + cv * r * kk;
        const N = norm(F.v(cu * nrm[0], cv * nrm[0], nrm[1] * back));
        out.push(m.vp(F.p(pu, pv, d * back), N, o.grain === 0 ? pv : pu, o.grain === 0 ? pu : pv));
      }
    });
    return out;
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i],
      B = rings[i + 1],
      di = B[0] - A[0],
      dd = B[1] - A[1],
      l = Math.hypot(di, dd) || 1,
      nrm = [dd / l, di / l];
    const ka = A[2] ?? 1,
      kb = B[2] ?? 1,
      ra = ring(A[0], A[1], ka, A[3] ?? 0.2, 0.6 + 0.4 * ka, nrm),
      rb = ring(B[0], B[1], kb, B[3] ?? 0.2, 0.6 + 0.4 * kb, nrm),
      n = ra.length;
    for (let k = 0; k < n; k++) quadO(m, ra[k], ra[(k + 1) % n], rb[(k + 1) % n], rb[k]);
  }
  if (o.cap !== false) {
    const L1 = rings[rings.length - 1],
      k = L1[2] ?? 1,
      r = ring(L1[0], L1[1], k, 0, 0.6 + 0.4 * k, [0, 1]);
    for (let i = 1; i < r.length - 1; i++) triO(m, r[0], r[i], r[i + 1]);
  }
  return base;
}
