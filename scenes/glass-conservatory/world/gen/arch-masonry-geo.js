import { quadAuto, triangulate, area2, damp } from './arch-geo.js';
import { MATS, Mesh } from './kit.js';
import { clamp, mix, ss, hash, noise } from '../layout.js';
export const PI = Math.PI;
export const BL = 0.2275,
  BH = 0.075;
const f32 = Math.fround,
  fract = (x) => x - Math.floor(x);
function h11(p) {
  let x = fract(f32(p * f32(0.1031)));
  x = f32(x * f32(x + f32(33.33)));
  x = f32(x * f32(x + x));
  return fract(x);
}
export const rowOff = (r) => 0.5 * r + h11(r) * 0.06;
export const cellOf = (r, u) => Math.floor(u / BL + rowOff(r));
export const cellU = (r, i) => (i - rowOff(r)) * BL;
export const rowOf = (y) => Math.floor(y / BH + 1e-6);
export function cells(r, u0, u1, fn) {
  for (let i = cellOf(r, u0); cellU(r, i) < u1; i++) {
    const a = cellU(r, i);
    fn(a, a + BL, i);
  }
}
let seed = 1;
export const rnd = () => hash(seed++, 17, 404);
export const rr = (a, b) => a + (b - a) * rnd();
let S = { m: null, col: [1, 1, 1], wear: 0, moss: 0, wet: 0, ao: 1, cav: 0, id: 0 };
export let K = null;
export function begin(C) {
  seed = 1;
  K = { C, brick: C.brick, stone: C.stone, iron: C.iron, metal: C.metal, ranges: [] };
  K.free = new Mesh(8192);
  K.offGrid = C.clay ? 'clay' : 'stone';
}
export function tag(name) {
  K.ranges.push([name, count()]);
}
const count = () => ['brick', 'stone', 'iron', 'metal', 'free'].reduce((a, k) => a + (K[k] ? K[k].tris : 0), 0);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
export function use(kind, o = {}) {
  const m = K[kind];
  m.count++;
  const v = 1 + (rnd() - 0.5) * 2 * (o.vary ?? 0.08),
    h = (rnd() - 0.5) * 2 * (o.hue ?? 0.03);
  let t = o.t ?? [1, 1, 1];
  if (typeof t === 'number') t = [t, t, t];
  S = {
    m,
    kind,
    col: [t[0] * v * (1 + h), t[1] * v, t[2] * v * (1 - h)],
    wear: o.wear ?? 0,
    moss: o.moss ?? 0,
    wet: o.wet ?? 0,
    ao: o.ao ?? 1,
    cav: o.cav ?? 0,
    id: rnd(),
    edge: o.edge ?? 0.6,
  };
  m.ex = [0, 0, 0, S.id];
  return S;
}
export const fired = (t, o = {}) => use('free', { t, vary: 0.06, hue: 0.02, edge: 0.4, ...o });
function V(F, u, y, d, nu, ny, nd, cv = 0, cav = 0, w = 0, ao = 1, col = null) {
  const m = S.m;
  if (m.n >= m.cap) m.grow();
  const A = F.A,
    N = F.N,
    O = F.O,
    q = m.n * 20,
    D = m.d;
  D[q] = O[0] + A[0] * u + N[0] * d;
  D[q + 1] = y;
  D[q + 2] = O[2] + A[2] * u + N[2] * d;
  D[q + 3] = A[0] * nu + N[0] * nd;
  D[q + 4] = ny;
  D[q + 5] = A[2] * nu + N[2] * nd;
  const au = Math.abs(nu),
    ay = Math.abs(ny),
    ad = Math.abs(nd);
  if (ay > ad && ay > au) {
    D[q + 6] = u;
    D[q + 7] = d;
  } else if (au > ad) {
    D[q + 6] = d;
    D[q + 7] = y;
  } else {
    D[q + 6] = u;
    D[q + 7] = y;
  }
  const c = col || S.col;
  D[q + 8] = c[0];
  D[q + 9] = c[1];
  D[q + 10] = c[2];
  D[q + 11] = S.ao * ao;
  D[q + 12] = 0;
  D[q + 13] = clamp(cv, -1, 1);
  D[q + 14] = 0;
  D[q + 15] = clamp(S.cav + cav, 0, 1);
  const e = S.wear + w * S.edge;
  D[q + 16] = S.kind === 'brick' ? e / 0.3 : e;
  D[q + 17] = S.moss + (cav > 0.3 ? cav * 0.35 : 0);
  D[q + 18] = S.wet;
  D[q + 19] = S.id;
  return m.n++;
}
export function Q(a, b, c, d) {
  quadAuto(S.m, a, b, c, d);
}
export function T3(a, b, c) {
  const m = S.m,
    D = m.d,
    A = a * 20,
    B = b * 20,
    C = c * 20;
  const ux = D[B] - D[A],
    uy = D[B + 1] - D[A + 1],
    uz = D[B + 2] - D[A + 2],
    vx = D[C] - D[A],
    vy = D[C + 1] - D[A + 1],
    vz = D[C + 2] - D[A + 2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  if (nx * nx + ny * ny + nz * nz < 1e-16) return;
  if (
    nx * (D[A + 3] + D[B + 3] + D[C + 3]) +
      ny * (D[A + 4] + D[B + 4] + D[C + 4]) +
      nz * (D[A + 5] + D[B + 5] + D[C + 5]) >=
    0
  )
    m.tri(a, b, c);
  else m.tri(a, c, b);
}
export function fq(F, a, b, c, d, hint, o = {}) {
  let ux = c[0] - a[0],
    uy = c[1] - a[1],
    uz = c[2] - a[2],
    vx = d[0] - b[0],
    vy = d[1] - b[1],
    vz = d[2] - b[2];
  let nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return;
  nx /= l;
  ny /= l;
  nz /= l;
  if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const id = [a, b, c, d].map((p) => V(F, p[0], p[1], p[2], nx, ny, nz, o.cv ?? 0));
  Q(...id);
}
export function flat(F, u0, u1, y0, y1, d, o = {}) {
  fq(F, [u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d], [0, 0, o.back ? -1 : 1], o);
}
export function bx(F, u0, u1, y0, y1, d0, d1, o = {}) {
  if (u0 > u1) [u0, u1] = [u1, u0];
  const s = o.sides ?? 31;
  if (s & 1) flat(F, u0, u1, y0, y1, d1, o);
  if (s & 2) fq(F, [u0, y0, d0], [u0, y1, d0], [u0, y1, d1], [u0, y0, d1], [-1, 0, 0], o);
  if (s & 4) fq(F, [u1, y0, d0], [u1, y1, d0], [u1, y1, d1], [u1, y0, d1], [1, 0, 0], o);
  if (s & 8) fq(F, [u0, y1, d0], [u1, y1, d0], [u1, y1, d1], [u0, y1, d1], [0, 1, 0], o);
  if (s & 16) fq(F, [u0, y0, d0], [u1, y0, d0], [u1, y0, d1], [u0, y0, d1], [0, -1, 0], o);
  if (o.back) flat(F, u0, u1, y0, y1, d0, { ...o, back: true });
}
export const R4 = (u0, u1, y0, y1) => [
  [Math.min(u0, u1), y0],
  [Math.max(u0, u1), y0],
  [Math.max(u0, u1), y1],
  [Math.min(u0, u1), y1],
];
export function block(F, P0, d0, d1, o = {}) {
  const P = area2(P0) < 0 ? P0.slice().reverse() : P0,
    b = o.b ?? 0.012,
    n = P.length;
  const M = [],
    EN = [];
  for (let i = 0; i < n; i++) {
    const a = P[i],
      c = P[(i + 1) % n],
      ex = c[0] - a[0],
      ey = c[1] - a[1],
      l = Math.hypot(ex, ey) || 1;
    EN.push([ey / l, -ex / l]);
  }
  for (let i = 0; i < n; i++) {
    const a = EN[(i + n - 1) % n],
      c = EN[i];
    let mx = a[0] + c[0],
      my = a[1] + c[1];
    const l = Math.hypot(mx, my) || 1;
    mx /= l;
    my /= l;
    M.push([mx, my, 1 / Math.max(0.5, mx * a[0] + my * a[1]), a[0] * c[0] + a[1] * c[1]]);
  }
  const rings = [
    [0, d0, 0, -0.6, 0.6, 0, 0.72],
    [0, d1 - b, 0.15, 0.5, 0, 0.7, 1],
    [b, d1, 0.85, 0.6, 0, 0.8, 1],
  ];
  for (const r of o.rings || []) rings.push([b + r[0], d1 + r[1], r[3], r[2], r[4], r[2] > 0 ? 0.5 : 0, r[5]]);
  const bias = S.kind === 'brick' ? 0.35 : 0;
  const at = (i, r) => {
    const s = rings[r][0] * M[i][2];
    return [P[i][0] - M[i][0] * s, P[i][1] - M[i][1] * s, rings[r][1]];
  };
  const G = rings.map((R, r) => {
    const k = Math.sin((R[2] * PI) / 2),
      j = Math.cos((R[2] * PI) / 2),
      nd = k + bias * (1 - k),
      l = Math.hypot(j, nd);
    return P.map((_, i) => V(F, ...at(i, r), (M[i][0] * j) / l, (M[i][1] * j) / l, nd / l, R[3], R[4], R[5], R[6]));
  });
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (o.skip && r === 0 && o.skip(EN[i])) continue;
      Q(G[r][i], G[r][j], G[r + 1][j], G[r + 1][i]);
    }
  const L1 = rings.length - 1,
    lr = rings[L1];
  const F2 = P.map((_, i) => V(F, ...at(i, L1), 0, 0, 1, 0, lr[4], 0, lr[6]));
  const tri = o.concave ? triangulate(P.map((_, i) => at(i, L1))) : null;
  if (tri) for (let t = 0; t < tri.length; t += 3) T3(F2[tri[t]], F2[tri[t + 1]], F2[tri[t + 2]]);
  else for (let i = 1; i < n - 1; i++) T3(F2[0], F2[i], F2[i + 1]);
}
export function brickU(F, u0, u1, y0, y1, d0, d1, g = 0.006, b = 0.006) {
  const C4 = [
      [u0 + g, y0 + g, -1, -1],
      [u1 - g, y0 + g, 1, -1],
      [u1 - g, y1 - g, 1, 1],
      [u0 + g, y1 - g, -1, 1],
    ],
    l = Math.hypot(1, 1, 1.15);
  const ring = (k, d) =>
    C4.map((c) =>
      V(
        F,
        c[0] - c[2] * k,
        c[1] - c[3] * k,
        d,
        c[2] / l,
        c[3] / l,
        1.15 / l,
        0.4,
        d === d0 ? 0.6 : 0.1,
        0.6,
        d === d0 ? 0.7 : 0.92,
      ),
    );
  const B = ring(0, d0),
    O = ring(0, d1 - b),
    I = C4.map((c) => V(F, c[0] - c[2] * b, c[1] - c[3] * b, d1, 0, 0, 1, 0.3, 0, 0.5));
  Q(...I);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) & 3;
    Q(O[i], O[j], I[j], I[i]);
    if (i !== 2) Q(B[i], B[j], O[j], O[i]);
  }
}
export class Prof {
  constructor(a, b) {
    this.p = [[a, b]];
  }
  get e() {
    return this.p[this.p.length - 1];
  }
  to(a, b) {
    this.p.push([a, b]);
    return this;
  }
  arc(da, db, n = 4, bulge = 1) {
    const [a, b] = this.e;
    for (let i = 1; i <= n; i++) {
      const t = ((i / n) * PI) / 2,
        s = Math.sin(t),
        c = 1 - Math.cos(t);
      this.p.push(bulge > 0 ? [a + da * s, b + db * c] : [a + da * c, b + db * s]);
    }
    return this;
  }
  ogee(da, db, n = 6, flip = 1) {
    const [a, b] = this.e;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      let s = t < 0.5 ? 0.5 * Math.sin(t * PI) : 0.5 + 0.5 * (1 - Math.cos((t - 0.5) * PI));
      if (flip < 0) s = t < 0.5 ? 0.5 * (1 - Math.cos(t * PI)) : 0.5 + 0.5 * Math.sin((t - 0.5) * PI);
      this.p.push([a + da * s, b + db * t, 1]);
    }
    return this;
  }
}
export const prof = (a, b) => new Prof(a, b);
export function sweepP(F, st, P, o = {}) {
  const K2 = P.length,
    n = st.length;
  if (n < 2) return;
  const EN = [],
    EL = [],
    acc = [0];
  for (let k = 0; k < K2 - 1; k++) {
    const ex = P[k + 1][0] - P[k][0],
      ey = P[k + 1][1] - P[k][1],
      l = Math.hypot(ex, ey);
    EL.push(l);
    acc.push(acc[k] + l);
    EN.push(l > 1e-7 ? [ey / l, -ex / l] : null);
  }
  const ls = [0];
  for (let i = 1; i < n; i++)
    ls.push(
      ls[i - 1] + Math.hypot(st[i].o[0] - st[0 + i - 1].o[0], st[i].o[1] - st[i - 1].o[1], st[i].o[2] - st[i - 1].o[2]),
    );
  const pos = (i, k) => {
    const s = st[i],
      p = s.P ? s.P[k] : P[k];
    let x = p[0],
      y = p[1];
    if (o.disp) {
      const q = o.disp(ls[i], k, p, i);
      x += q[0];
      y += q[1];
    }
    return [s.o[0] + s.A[0] * x + s.B[0] * y, s.o[1] + s.A[1] * x + s.B[1] * y, s.o[2] + s.A[2] * x + s.B[2] * y];
  };
  const turn = (k) => {
    const a = EN[k - 1],
      b = EN[k];
    if (!a || !b) return 0;
    return clamp(-(a[0] * b[1] - a[1] * b[0]) * -1.3, -1, 1);
  };
  const crease = o.crease ?? 0.75;
  const emit = (k, nn) => {
    const cv = turn(k),
      row = [],
      cav = nn[1] < -0.3 ? 0.25 : cv < 0 ? -cv * 0.5 : 0,
      ao = (nn[1] < -0.3 ? 0.85 : 1) * (cv < 0 ? 0.88 : 1) * (P[k][4] ?? 1);
    for (let i = 0; i < n; i++) {
      const s = st[i],
        p = pos(i, k),
        NA = s.NA || s.A;
      let nx = NA[0] * nn[0] + s.B[0] * nn[1],
        ny = NA[1] * nn[0] + s.B[1] * nn[1],
        nz = NA[2] * nn[0] + s.B[2] * nn[1];
      const l = Math.hypot(nx, ny, nz) || 1;
      const id = V(
        F,
        p[0],
        p[1],
        p[2],
        nx / l,
        ny / l,
        nz / l,
        cv,
        cav + (s.cav || 0),
        cv > 0.2 ? Math.min(1, cv * 1.4) : 0,
        ao * (s.ao ?? 1),
      );
      const D = S.m.d;
      D[id * 20 + 6] = ls[i];
      D[id * 20 + 7] = acc[k];
      row.push(id);
    }
    return row;
  };
  let prev = null;
  for (let k = 0; k < K2 - 1; k++) {
    if (!EN[k]) {
      prev = null;
      continue;
    }
    const sm = (j) => EN[j - 1] && EN[j] && EN[j - 1][0] * EN[j][0] + EN[j - 1][1] * EN[j][1] > crease;
    const av = (j) => {
      const x = EN[j - 1][0] + EN[j][0],
        y = EN[j - 1][1] + EN[j][1],
        l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const A = prev || emit(k, sm(k) ? av(k) : EN[k]),
      B = emit(k + 1, sm(k + 1) ? av(k + 1) : EN[k]);
    for (let i = 0; i < n - 1; i++) Q(A[i], A[i + 1], B[i + 1], B[i]);
    prev = sm(k + 1) ? B : null;
  }
  const cap = (i, sg) => {
    const a = st[Math.max(0, i - 1)].o,
      b = st[Math.min(n - 1, i + 1)].o;
    let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let l = Math.hypot(...t) || 1;
    t = t.map((v) => (v / l) * sg);
    const Q2 = [],
      src = [];
    for (let k = 0; k < K2; k++) {
      const p = st[i].P ? st[i].P[k] : P[k];
      if (Q2.length && Math.hypot(p[0] - Q2.at(-1)[0], p[1] - Q2.at(-1)[1]) < 1e-6) continue;
      Q2.push(p);
      src.push(k);
    }
    const ids = src.map((k) => {
      const p = pos(i, k);
      return V(F, p[0], p[1], p[2], t[0], t[1], t[2], 0, o.capCav ?? 0.4, 0, o.capAo ?? 0.8);
    });
    const tr = triangulate(Q2);
    for (let j = 0; j < tr.length; j += 3) T3(ids[tr[j]], ids[tr[j + 1]], ids[tr[j + 2]]);
  };
  if (o.cap !== false) {
    cap(0, -1);
    cap(n - 1, 1);
  }
}
export function run(F, path, P, inside, o = {}) {
  let pts = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      n = o.step ? Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / o.step)) : 1;
    for (let k = 1; k <= n; k++) pts.push([mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)]);
  }
  const e0 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]];
  let sg = e0[1] * (inside[0] - pts[0][0]) - e0[0] * (inside[1] - pts[0][1]) > 0 ? -1 : 1;
  const en = (i) => {
    const x = pts[i + 1][0] - pts[i][0],
      y = pts[i + 1][1] - pts[i][1],
      l = Math.hypot(x, y) || 1;
    return [(sg * y) / l, (-sg * x) / l];
  };
  const st = pts.map((p, i) => {
    const a = en(Math.max(0, i - 1)),
      b = en(Math.min(pts.length - 2, i));
    let x = a[0] + b[0],
      y = a[1] + b[1];
    const l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    const m = 1 / Math.max(0.5, x * a[0] + y * a[1]);
    const s = { o: [p[0], 0, p[1]], A: [x * m, 0, y * m], NA: [x, 0, y], B: [0, 1, 0] };
    if (o.st) o.st(s, i, pts.length);
    return s;
  });
  sweepP(F, st, P, o);
}
export function str(F, u0, u1, P, o = {}) {
  run(
    F,
    [
      [u0, 0],
      [u1, 0],
    ],
    P,
    [u0, -1],
    o,
  );
}
export function arcRun(F, path, P, inside, o = {}) {
  const n = path.length,
    e0 = [path[1][0] - path[0][0], path[1][1] - path[0][1]],
    sg = e0[1] * (inside[0] - path[0][0]) - e0[0] * (inside[1] - path[0][1]) > 0 ? -1 : 1;
  const en = (i) => {
    const x = path[i + 1][0] - path[i][0],
      y = path[i + 1][1] - path[i][1],
      l = Math.hypot(x, y) || 1;
    return [(sg * y) / l, (-sg * x) / l];
  };
  const flip = (q) => q.map((p) => [-p[0], p[1], p[2], p[3], p[4]]),
    Qp = flip(P);
  const st = path.map((p, i) => {
    const a = en(Math.max(0, i - 1)),
      b = en(Math.min(n - 2, i));
    let x = a[0] + b[0],
      y = a[1] + b[1];
    const l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    const m = 1 / Math.max(0.5, x * a[0] + y * a[1]);
    const s = { o: [p[0], p[1], 0], A: [-x * m, -y * m, 0], NA: [-x, -y, 0], B: [0, 0, 1] };
    if (o.st) {
      o.st(s, i, n);
      if (s.P) s.P = flip(s.P);
    }
    return s;
  });
  sweepP(F, st, Qp, o);
}
export function surf(F, nu, nv, fn, o = {}) {
  const W = nu + 1,
    Pp = new Float64Array(W * (nv + 1) * 3),
    X = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = fn(i / nu, j / nv, i, j),
        k = (j * W + i) * 3;
      Pp[k] = q[0];
      Pp[k + 1] = q[1];
      Pp[k + 2] = q[2];
      X.push(q);
    }
  const hint = o.hint || [0, 0, 1],
    b = S.m.n;
  const at = (i, j) => (clamp(j, 0, nv) * W + clamp(i, 0, nu)) * 3;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const a = at(i - 1, j),
        c = at(i + 1, j),
        e = at(i, j - 1),
        f = at(i, j + 1),
        p = at(i, j);
      const ux = Pp[c] - Pp[a],
        uy = Pp[c + 1] - Pp[a + 1],
        uz = Pp[c + 2] - Pp[a + 2],
        vx = Pp[f] - Pp[e],
        vy = Pp[f + 1] - Pp[e + 1],
        vz = Pp[f + 2] - Pp[e + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-12) {
        [nx, ny, nz] = hint;
        l = 1;
      }
      nx /= l;
      ny /= l;
      nz /= l;
      const H = o.out ? [Pp[p] - o.out[0], Pp[p + 1] - o.out[1], 0] : hint;
      if ((nx * H[0] + ny * H[1] + nz * H[2]) * (o.inward ? -1 : 1) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const cv = X[j * W + i][3];
      const cav = X[j * W + i][4] ?? Math.max(0, -cv) * 0.8;
      V(
        F,
        Pp[p],
        Pp[p + 1],
        Pp[p + 2],
        nx,
        ny,
        nz,
        cv,
        cav,
        X[j * W + i][5] ?? Math.max(0, cv),
        1 - 0.3 * cav,
        X[j * W + i][6],
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * W + i;
      Q(a, a + 1, a + W + 1, a + W);
    }
}
export function through(F, path, len, sec, o = {}) {
  const e = o.e ?? 0.018,
    gap = o.gap ?? 0.007,
    rec = o.rec ?? 0.03,
    n = o.n ?? Math.max(2, Math.ceil(len / 0.1)),
    l0 = gap,
    l1 = len - gap;
  const S0 = [
    [l0, rec + e, 0],
    [l0, e, 0.15],
    [l0 + e * 0.3, e * 0.3, 0.7],
  ];
  const inner = o.ts || range(0, 1, n);
  const cols = [
    ...S0,
    ...inner.map((t) => [mix(l0 + e, l1 - e, t), 0, 1]),
    ...S0.map((c) => [len - c[0], c[1], c[2]]).reverse(),
  ];
  const rows = cols.length,
    ref = sec(0.5),
    m = ref.length,
    G = new Float64Array(rows * m * 3),
    A = [],
    crease = new Set();
  const base = S.col,
    ph = rnd() * 40;
  const ds = ref.map((c) => c[1]),
    core = [Math.min(...ds) + 0.12, Math.max(...ds) - 0.12, 0.2];
  cols.forEach(([s, ins], i) => {
    const t = clamp((s - l0) / (l1 - l0), 0, 1),
      P = sec(t),
      [u, y, nu, ny] = path(s);
    for (let k = 0; k < m; k++) {
      const a = P[Math.max(0, k - 1)],
        b = P[Math.min(m - 1, k + 1)],
        c = P[k];
      let tx = b[0] - a[0],
        ty = b[1] - a[1];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      const ox = -ty,
        oy = tx,
        f = clamp((s - l0 - e) / (l1 - l0 - 2 * e), 0, 1);
      const push =
        (o.pillow ?? 0) * Math.sin(PI * f) * (c[4] ?? 1) +
        (o.lump ?? 0.004) * (c[4] ?? 1) * (noise(s * 5 + ph, (c[0] + c[1]) * 5, 3) - 0.5);
      const cu = clamp(c[0], 0.12, core[2]) - c[0],
        cd = clamp(c[1], core[0], core[1]) - c[1],
        cl = Math.hypot(cu, cd) || 1,
        kk = Math.min(ins, cl * 0.8) / cl;
      const r = c[0] + ox * push + cu * kk,
        d = c[1] + oy * push + cd * kk,
        q = (i * m + k) * 3;
      G[q] = u + nu * r;
      G[q + 1] = y + ny * r;
      G[q + 2] = d;
      A.push([c[2] || 0, c[3] ?? 1, 0, nu * ox, ny * ox, oy]);
      if (i === 0 && k > 0 && k < m - 1) {
        const R0 = ref[k - 1],
          R1 = ref[k],
          R2 = ref[k + 1],
          x0 = R1[0] - R0[0],
          y0 = R1[1] - R0[1],
          x1 = R2[0] - R1[0],
          y1 = R2[1] - R1[1];
        if ((x0 * x1 + y0 * y1) / (Math.hypot(x0, y0) * Math.hypot(x1, y1) || 1) < (o.crease ?? 0.55)) crease.add(k);
      }
    }
  });
  const ids = [];
  let sg = 1;
  const nrm = (i, k, side) => {
    const g = (a, b) => (clamp(a, 0, rows - 1) * m + clamp(b, 0, m - 1)) * 3;
    const ka = side > 0 ? k : k - 1,
      kb = side < 0 ? k : k + 1,
      p = g(i - 1, k),
      q = g(i + 1, k),
      a = g(i, ka),
      b = g(i, kb);
    const ux = G[q] - G[p],
      uy = G[q + 1] - G[p + 1],
      uz = G[q + 2] - G[p + 2],
      vx = G[b] - G[a],
      vy = G[b + 1] - G[a + 1],
      vz = G[b + 2] - G[a + 2];
    let x = uy * vz - uz * vy,
      yy = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    const l = Math.hypot(x, yy, z) || 1;
    x /= l;
    yy /= l;
    z /= l;
    return [x * sg, yy * sg, z * sg];
  };
  {
    let vote = 0;
    const i = rows >> 1;
    for (let k = 0; k < m; k++) {
      const q = nrm(i, k, 0),
        h = A[i * m + k];
      vote += q[0] * h[3] + q[1] * h[4] + q[2] * h[5];
    }
    if (vote < 0) sg = -1;
  }
  const put = (i, k, side) => {
    const q = (i * m + k) * 3,
      [w, sh] = A[i * m + k],
      end = cols[i][2],
      shd = sh * mix(0.55, 1, end),
      col = [base[0] * shd, base[1] * shd, base[2] * shd];
    return V(
      F,
      G[q],
      G[q + 1],
      G[q + 2],
      ...nrm(i, k, side),
      end === 0 ? -0.8 : end < 1 ? 0.8 : (w - 0.2) * 1.1 - (sh < 0.9 ? 0.6 : 0),
      Math.max(1 - end, (1 - sh) * 2.5),
      end === 0 ? 0 : w + (end < 1 ? 0.3 : 0),
      0.6 + 0.4 * Math.min(end, sh),
      col,
    );
  };
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < m; k++) {
      const c = crease.has(k);
      const a = put(i, k, c ? -1 : 0);
      ids.push(a, c ? put(i, k, 1) : a);
    }
  const hand = sg * Math.sign(F.N[0] * -F.A[2] + F.N[2] * F.A[0]);
  for (let i = 0; i < rows - 1; i++)
    for (let k = 0; k < m - 1; k++) {
      const a = ids[(i * m + k) * 2 + 1],
        b = ids[((i + 1) * m + k) * 2 + 1],
        c = ids[((i + 1) * m + k + 1) * 2],
        d = ids[(i * m + k + 1) * 2];
      if (hand > 0) S.m.quad(a, b, c, d);
      else S.m.quad(a, d, c, b);
    }
}
export function revolve(F, cu, cy, P, n = 16, o = {}) {
  const st = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * PI,
      c = Math.cos(a),
      s = Math.sin(a);
    st.push({ o: [cu, cy, 0], A: [c, s, 0], B: [0, 0, 1] });
  }
  sweepP(F, st, P, { cap: false, crease: o.crease ?? 0.6 });
}
export function latheV(F, cu, cd, P, n) {
  const st = range(-PI / 2, PI / 2, n).map((a) => ({ o: [cu, 0, cd], A: [Math.sin(a), 0, Math.cos(a)], B: [0, 1, 0] }));
  sweepP(F, st, P, { cap: false });
}
function shadeV(F, u, y, d, sg, o) {
  const s = o.shade ? o.shade(u, y) : null;
  if (!s) return V(F, u, y, d, 0, 0, sg);
  const id = V(F, u, y, d, 0, 0, sg, -(s[3] || 0), s[1], 0, s[0], s[2] ? s[2].map((k, i) => k * S.col[i]) : null);
  if (s[4]) S.m.d[id * 20 + 18] = Math.max(S.wet, s[4]);
  return id;
}
export function face(F, u0, u1, y0, y1, d, holes = [], o = {}) {
  const step = o.step ?? 0.5,
    vs = o.vstep ?? step,
    sg = o.back ? -1 : 1;
  const ys = [
    ...new Set([
      ...range(y0, y1, Math.max(1, Math.ceil((y1 - y0) / vs - 1e-6))),
      ...holes.flatMap((h) => [h[2], h[3]]),
    ]),
  ].sort((p, q) => p - q);
  const cache = new Map();
  const g = (u, y) => {
    const k = Math.round(u * 1e4) + ':' + Math.round(y * 1e4);
    let id = cache.get(k);
    if (id === undefined) {
      id = shadeV(F, u, y, d, sg, o);
      cache.set(k, id);
    }
    return id;
  };
  const grid = range(u0, u1, Math.max(1, Math.ceil((u1 - u0) / step - 1e-6)));
  for (let j = 0; j < ys.length - 1; j++) {
    const ya = ys[j],
      yb = ys[j + 1],
      cy = (ya + yb) / 2;
    if (yb - ya < 1e-4) continue;
    let a = u0;
    const emit = (q) => {
      if (q - a < 1e-4) return;
      let x = a;
      for (const gx of [...grid.filter((v) => v > a + 0.02 && v < q - 0.02), q]) {
        Q(g(x, ya), g(gx, ya), g(gx, yb), g(x, yb));
        x = gx;
      }
    };
    for (const h of holes)
      if (cy > h[2] && cy < h[3]) {
        emit(h[0]);
        a = h[1];
      }
    emit(u1);
  }
}
export function strip(F, us, yb, yt, d, o = {}) {
  yb =
    typeof yb === 'function'
      ? yb
      : (
          (k) => () =>
            k
        )(yb);
  yt =
    typeof yt === 'function'
      ? yt
      : (
          (k) => () =>
            k
        )(yt);
  let hm = 0;
  for (const u of us) hm = Math.max(hm, yt(u) - yb(u));
  if (hm < 1e-5) return;
  const nv = o.nv || Math.max(1, Math.ceil(hm / (o.vstep || 0.5))),
    W = nv + 1,
    b = S.m.n;
  for (const u of us) {
    const a = yb(u),
      c = Math.max(a, yt(u));
    for (let j = 0; j <= nv; j++) shadeV(F, u, mix(a, c, j / nv), d, 1, o);
  }
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < nv; j++) {
      const a = b + i * W + j;
      Q(a, a + W, a + W + 1, a + 1);
    }
}
export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
export const arc = (cu, cy, r, a0, a1, n) => range(a0, a1, n).map((a) => [cu + r * Math.cos(a), cy + r * Math.sin(a)]);
export function lengths(a, b, mean) {
  const n = Math.max(1, Math.round((b - a) / mean));
  const W = Array.from({ length: n }, () => rr(0.8, 1.2)),
    t = W.reduce((p, q) => p + q);
  const o = [];
  let u = a;
  for (const k of W) {
    const v = u + (k / t) * (b - a);
    o.push([u, v]);
    u = v;
  }
  return o;
}
export function finish() {
  const src = K.free,
    D = src.d;
  if (src.n) {
    if (K.offGrid === 'clay') {
      for (let i = 0; i < src.n; i++) {
        const o = i * 20,
          [wet, moss, h, ins, n1] = damp(D[o] + D[o + 3] * 0.2, D[o + 1], D[o + 2] + D[o + 5] * 0.2);
        const w = clamp(wet + D[o + 18], 0, 1),
          k = (1 - 0.22 * w) * (1 - 0.25 * ss(0.5, -0.1, h));
        D[o + 8] *= k;
        D[o + 9] *= k;
        D[o + 10] *= k;
        D[o + 11] *= mix(0.6, 1, ss(-0.05, 0.7, h));
        D[o + 16] = clamp(D[o + 16] * 0.6, 0, 1);
        D[o + 17] = clamp(moss * 0.8 + D[o + 17] * (0.4 + n1), 0, 1);
        D[o + 18] = w;
      }
      K.C.clay.add(src);
    } else {
      for (let i = 0; i < src.n; i++) {
        const o = i * 20,
          c = [D[o + 8] * 1.38, D[o + 9] * 1.38, D[o + 10] * 1.38],
          l = lum(c);
        for (let k = 0; k < 3; k++) D[o + 8 + k] = Math.max(0.004, (c[k] - 0.35 * l) / 0.65) / MATS.stone[k];
      }
      K.stone.add(src);
    }
  }
  for (const k of ['brick', 'stone', 'iron', 'metal']) {
    const m = K[k];
    if (!m) continue;
    m.wind = [0, 0, 0, 0];
    m.col = [1, 1, 1];
    m.ao = 1;
    m.ex = [0, 0, 0, 0];
  }
  K = null;
}
