import {
  Geo,
  xd,
  xp,
  TAU,
  PI,
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  dist,
  norm,
  lerp,
  lerp3,
  clamp,
  X,
  Y,
  Z,
  perp,
  T,
  S,
  RX,
  RY,
  RZ,
  M,
  basis,
  frameX,
  frameY,
  frameZ,
  rng,
  rrect,
  rect,
  circle,
  fillet,
} from './geo.js';
import { MATS } from './mats.js';
import * as C from './structure-cull.js';
import { rec, keep } from './l2-frame-rec.js';
export const tally = {};
export const release = C.release;
let R = C.counted(rng(913));
export const live = (g) => g.hi && !globalThis.__cfg?.bay?.noDetail;
export function reseed() {
  R = C.counted(rng(913));
  for (const k in tally) delete tally[k];
}

export function swap(g, name, old, fn) {
  if (!live(g)) return old();
  const nv = g.nv,
    ni = g.ni;
  keep(old);
  const lost = (g.ni - ni) / 3;
  g.nv = nv;
  g.ni = ni;
  detail(g, name, fn);
  tally[name] -= lost;
}

const SEG = Geo.prototype.seg,
  COARSE = (n) => (n < 10 ? n : Math.max(8, Math.round(n * 0.7)));
export function smooth(g, k, fn) {
  if (!live(g)) return fn();
  const prev = g.seg;
  g.seg = (n) => (n < 8 ? n : Math.min(Math.max(n, 72), Math.round(n * k)));
  try {
    return fn();
  } finally {
    g.seg = prev;
  }
}
export function plain(g, fn) {
  const prev = g.seg;
  if (prev === SEG) return keep(fn);
  g.seg = SEG;
  try {
    return keep(fn);
  } finally {
    g.seg = prev;
  }
}

export function detail(g, name, fn) {
  if (!live(g)) return;
  const keep = g.r,
    n0 = g.ni,
    prev = g.seg;
  g.r = R;
  g.seg = COARSE;
  C.enter(g, name);
  try {
    fn();
  } finally {
    C.leave();
    g.seg = prev;
    g.r = keep;
    g.ao = 1;
    g.aux = 0;
  }
  tally[name] = (tally[name] || 0) + (g.ni - n0) / 3;
}

let VIEWS = [];
export function setViews(cams) {
  C.arm((cams || []).filter(Boolean));
  VIEWS = (cams || []).filter(Boolean).map((C) => {
    const f = norm(sub(C.target, C.position)),
      rt = norm(cross(f, C.up || Y)),
      up = cross(rt, f);
    return { p: C.position, f, rt, up, k: Math.tan(((C.fov || 45) * D2R) / 2) };
  });
}

export function faces(g, p = [0, 0, 0], far = 12) {
  if (!VIEWS.length) return true;
  const w = xp(g.m, p),
    n = norm(xd(g.m, Z));
  for (const V of VIEWS) {
    const x = w[0] - V.p[0],
      y = w[1] - V.p[1],
      z = w[2] - V.p[2],
      d = x * V.f[0] + y * V.f[1] + z * V.f[2];
    if (d <= 0 || d >= far) continue;
    const l = Math.sqrt(x * x + y * y + z * z);
    if (
      l < far &&
      n[0] * x + n[1] * y + n[2] * z < -0.05 * l &&
      Math.abs(x * V.rt[0] + y * V.rt[1] + z * V.rt[2]) < d * V.k * 1.78 + 0.3 &&
      Math.abs(x * V.up[0] + y * V.up[1] + z * V.up[2]) < d * V.k + 0.3
    )
      return true;
  }
  return false;
}
function inside(w, lo, far, m, i0 = 0, i1 = VIEWS.length) {
  if (!VIEWS.length) return true;
  for (let i = i0; i < i1; i++) {
    const V = VIEWS[i];
    const x = w[0] - V.p[0],
      y = w[1] - V.p[1],
      z = w[2] - V.p[2],
      d = x * V.f[0] + y * V.f[1] + z * V.f[2];
    if (
      d > lo &&
      d < far &&
      Math.abs(x * V.rt[0] + y * V.rt[1] + z * V.rt[2]) < d * V.k * 1.78 + m &&
      Math.abs(x * V.up[0] + y * V.up[1] + z * V.up[2]) < d * V.k + m
    )
      return true;
  }
  return false;
}
export const near = (g, p, far = 7) => inside(xp(g.m, p), 0, far, 0.4);
export const seen = (p, m = 0.6) => inside(p, -m, Infinity, m);

const UNIT = [];
const unit = (n) =>
  UNIT[n] ||
  (UNIT[n] = Float64Array.from({ length: (n + 1) * 2 }, (_, i) => {
    const a = ((i >> 1) / n) * TAU;
    return i & 1 ? Math.sin(a) : Math.cos(a);
  }));
export function disc(g, x, y, z, r, n, rot = 0) {
  return C.piece(g, 26, x, y, z, r, () => disc_(g, x, y, z, r, n, rot), [x, y, z, r, n, rot]);
}
function disc_(g, x, y, z, r, n, rot = 0) {
  const c = g.v(x, y, z, 0, 0, 1, r, r, 1, 0, 0),
    U = unit(n),
    cr = rot ? Math.cos(rot) : 1,
    sr = rot ? Math.sin(rot) : 0;
  for (let i = 0; i < n; i++) {
    const p = U[i * 2],
      q = U[i * 2 + 1],
      u = (p * cr - q * sr) * r,
      v = (p * sr + q * cr) * r;
    g.v(x + u, y + v, z, 0, 0, 1, r + u, r + v, 1, 0, 0);
  }
  for (let i = 0; i < n; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}
export function frustum(g, x, y, r0, z0, r1, z1, n, rot = 0, smooth = true) {
  return C.piece(g, 27, x, y, z0, r0 + z1, () => frustum_(g, x, y, r0, z0, r1, z1, n, rot, smooth), [
    x,
    y,
    r0,
    z0,
    r1,
    z1,
    n,
    rot,
    smooth,
  ]);
}
function frustum_(g, x, y, r0, z0, r1, z1, n, rot = 0, smooth = true) {
  const sl = (r0 - r1) / Math.max(z1 - z0, 1e-6);
  if (smooth) {
    const b = g.nv,
      U = unit(n),
      cr = rot ? Math.cos(rot) : 1,
      sr = rot ? Math.sin(rot) : 0,
      du = (TAU * r0) / n;
    for (let i = 0; i <= n; i++) {
      const c = U[i * 2] * cr - U[i * 2 + 1] * sr,
        s = U[i * 2] * sr + U[i * 2 + 1] * cr;
      g.v(x + c * r0, y + s * r0, z0, c, s, sl, i * du, 0, -s, c, 0);
      g.v(x + c * r1, y + s * r1, z1, c, s, sl, i * du, z1 - z0, -s, c, 0);
    }
    for (let i = 0; i < n; i++) {
      const q = b + i * 2;
      g.quad(q, q + 2, q + 3, q + 1);
    }
  } else
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU,
        e = a + TAU / n,
        m = (a + e) / 2,
        nx = Math.cos(m),
        ny = Math.sin(m);
      const ca = Math.cos(a),
        sa = Math.sin(a),
        ce = Math.cos(e),
        se = Math.sin(e),
        b = g.nv;
      g.v(x + ca * r0, y + sa * r0, z0, nx, ny, sl, 0, 0, -ny, nx, 0);
      g.v(x + ce * r0, y + se * r0, z0, nx, ny, sl, r0, 0, -ny, nx, 0);
      g.v(x + ce * r1, y + se * r1, z1, nx, ny, sl, r0, z1 - z0, -ny, nx, 0);
      g.v(x + ca * r1, y + sa * r1, z1, nx, ny, sl, 0, z1 - z0, -ny, nx, 0);
      g.quad(b, b + 1, b + 2, b + 3);
    }
}

export function bolt(g, x, y, z, r = 0.008, mat = 'mach') {
  return C.piece(g, 21, x, y, z, r, () => bolt_(g, x, y, z, r, mat), [x, y, z, r, mat]);
}
function bolt_(g, x, y, z, r = 0.008, mat = 'mach') {
  const rot = R() * 1.05;
  g.use('steelD', 0, 0);
  g.ao = 0.7;
  disc(g, x, y, z + 0.0008, r * 1.5, 8);
  g.use(mat, 0, 0);
  frustum(g, x, y, r, z, r * 0.85, z + r * 0.85, 6, rot, false);
  disc(g, x, y, z + r * 0.85, r * 0.85, 6, rot);
}

export function rivet(g, x, y, z, r = 0.006, mat = 'alu') {
  return C.piece(g, 22, x, y, z, r, () => rivet_(g, x, y, z, r, mat), [x, y, z, r, mat]);
}
function rivet_(g, x, y, z, r = 0.006, mat = 'alu') {
  g.use(mat, 0, 0);
  frustum(g, x, y, r, z, r * 0.6, z + r * 0.45, 6);
  disc(g, x, y, z + r * 0.45, r * 0.6, 6);
}

export function screw(g, x, y, z, r = 0.007, mat = 'mach') {
  return C.piece(g, 23, x, y, z, r, () => screw_(g, x, y, z, r, mat), [x, y, z, r, mat]);
}
function screw_(g, x, y, z, r = 0.007, mat = 'mach') {
  g.use('machD', 0, 0);
  disc(g, x, y, z + 0.0006, r * 1.25, 8);
  g.use(mat, 0, 0);
  frustum(g, x, y, r, z, r, z + r * 0.5, 8);
  disc(g, x, y, z + r * 0.5, r, 8);
  g.use('dark', 0, 0);
  disc(g, x, y, z + r * 0.5 + 0.0005, r * 0.5, 6);
}

export function flush(g, x, y, z, r = 0.007, mat = 'mach') {
  return C.piece(g, 24, x, y, z, r, () => flush_(g, x, y, z, r, mat), [x, y, z, r, mat]);
}
function flush_(g, x, y, z, r = 0.007, mat = 'mach') {
  g.use('machD', 0, 0);
  disc(g, x, y, z + 0.0004, r * 1.15, 8);
  g.use(mat, 0, 0);
  disc(g, x, y, z + 0.0008, r, 8);
  g.use('dark', 0, 0);
  disc(g, x, y, z + 0.0012, r * 0.45, 6);
}

export function stud(g, x, y, z, r = 0.008, mat = 'mach') {
  return C.piece(g, 25, x, y, z, r, () => stud_(g, x, y, z, r, mat), [x, y, z, r, mat]);
}
function stud_(g, x, y, z, r = 0.008, mat = 'mach') {
  g.use('steelD', 0, 0);
  g.ao = 0.6;
  disc(g, x, y, z + 0.0008, r * 1.35, 6);
  g.use(mat, 0, 0);
  frustum(g, x, y, r, z, r * 0.8, z + r * 0.8, 6, 0, true);
  disc(g, x, y, z + r * 0.8, r * 0.8, 6);
}
export function bolts4(g, w, h, z, r, fn = bolt, cx = 0, cy = 0) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) fn(g, cx + (a * w) / 2, cy + (b * h) / 2, z, r);
}
export function row(g, x0, y0, x1, y1, z, pitch, r, fn = bolt) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / pitch));
  for (let i = 0; i <= n; i++) fn(g, lerp(x0, x1, i / n), lerp(y0, y1, i / n), z, r);
}
export function circleOf(g, R0, n, z, r, fn = bolt, a0 = 0) {
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU;
    fn(g, Math.cos(a) * R0, Math.sin(a) * R0, z, r);
  }
}

export const on = (p, n, t) => {
  const z = norm(n);
  let x = madd(t || perp(z), z, -dot(t || perp(z), z));
  x = len(x) < 1e-4 ? perp(z) : norm(x);
  return basis(x, cross(z, x), z, p);
};

export function flat(g, mat, pts, z, ao = 1) {
  const n0 = g.nv;
  g.ngon(mat, pts, (c) => [c[0], c[1], z], Z, X);
  if (ao < 1 && g.nv > n0) for (let i = g.nv - pts.length; i < g.nv; i++) g.f[i * 16 + 13] = ao;
}

export function band(g, mat, A, za, B, zb, ao = 1) {
  return C.piece(g, 28, A[0][0], A[0][1], za, zb - za + A.length, () => band_(g, mat, A, za, B, zb, ao), [
    mat,
    A,
    za,
    B,
    zb,
    ao,
  ]);
}
function band_(g, mat, A, za, B, zb, ao = 1) {
  g.use(mat, 0, 0);
  g.ao = ao;
  const n = A.length,
    b = g.nv,
    ez = zb - za;
  for (let i = 0; i <= n; i++) {
    const k = i % n,
      a = A[k],
      c = B[k],
      p = A[(k + n - 1) % n],
      q = A[(k + 1) % n];
    let tx = q[0] - p[0],
      ty = q[1] - p[1];
    const tl = Math.sqrt(tx * tx + ty * ty) || 1;
    tx /= tl;
    ty /= tl;
    const ex = c[0] - a[0],
      ey = c[1] - a[1],
      nx = ty * ez,
      ny = -tx * ez,
      nz = tx * ey - ty * ex;
    g.v(a[0], a[1], za, nx, ny, nz, i * 0.01, 0, tx, ty, 0);
    g.v(c[0], c[1], zb, nx, ny, nz, i * 0.01, 0.01, tx, ty, 0);
  }
  for (let i = 0; i < n; i++) {
    const q = b + i * 2;
    g.quad(q, q + 2, q + 3, q + 1);
  }
}

export function pocket(g, x, y, z, w, h, o = {}) {
  return C.piece(g, 29, x, y, z, w + h, () => pocket_(g, x, y, z, w, h, o), [x, y, z, w, h, o]);
}
function pocket_(g, x, y, z, w, h, o = {}) {
  if (!faces(g, [x, y, z])) return;
  const rad = o.rad ?? Math.min(w, h) * 0.3,
    lip = o.lip ?? 0.008,
    d = o.d ?? 0.006,
    n = o.n ?? 3;
  const O = rrect(w + 2 * lip, h + 2 * lip, rad + lip, n, x, y),
    O2 = rrect(w + lip, h + lip, rad + lip / 2, n, x, y),
    I = rrect(w, h, rad, n, x, y),
    I2 = rrect(w - lip, h - lip, Math.max(0.002, rad - lip / 2), n, x, y);
  band(g, o.mat || 'mach', O, z, I, z + d);
  band(g, o.wall || o.mat || 'mach', I, z + d, I2, z + 0.0008, 0.75);
  flat(g, o.floor || 'darkG', I2, z + 0.0008, 0.7);
}

export function hole(g, x, y, z, r, mat = 'steel', n = 16) {
  return C.piece(g, 30, x, y, z, r, () => hole_(g, x, y, z, r, mat, n), [x, y, z, r, mat, n]);
}
function hole_(g, x, y, z, r, mat = 'steel', n = 16) {
  if (!faces(g, [x, y, z])) return;
  n = Math.min(n, 14);
  const A = circle(r * 1.22, n, x, y),
    B = circle(r * 1.08, n, x, y),
    C = circle(r, n, x, y);
  band(g, mat, A, z, B, z + r * 0.12);
  band(g, mat, B, z + r * 0.12, C, z + 0.001, 0.7);
  g.use('dark', 0, 0);
  g.ao = 0.6;
  disc(g, x, y, z + 0.001, r, n);
}

export function pad(g, mat, x, y, z, w, h, t = 0.008, rad = 0.01) {
  block(g, mat, x, y, z - 0.001, w, h, t, Math.min(0.004, t * 0.5, rad));
}

export function gusset(g, mat, a, b, t = 0.01) {
  return C.piece(g, 31, 0, 0, 0, a + b, () => gusset_(g, mat, a, b, t), [mat, a, b, t]);
}
function gusset_(g, mat, a, b, t = 0.01) {
  const k = Math.min(a, b) * 0.18,
    pts = [
      [0, 0],
      [a, 0],
      [a, k],
    ];
  for (let i = 1; i < 6; i++) {
    const s = i / 6,
      q = 1 - s;
    pts.push([q * q * a + 2 * q * s * a * 0.42 + s * s * k, q * q * k + 2 * q * s * b * 0.42 + s * s * b]);
  }
  pts.push([k, b], [0, b]);
  g.plate(mat, pts, -t / 2, t / 2, Math.min(0.002, t / 4));
  const r = Math.min(a, b) * 0.16;
  if (r > 0.012) {
    hole(g, a * 0.3, b * 0.3, t / 2, r, mat, 12);
    g.at(M(T(a * 0.3, b * 0.3, -t / 2), RY(PI)), () => hole(g, 0, 0, 0, r, mat, 12));
  }
}

export function drawLatch(g, x, y, z, s = 1, rot = 0, mat = 'mach') {
  return C.piece(g, 32, x, y, z, s, () => drawLatch_(g, x, y, z, s, rot, mat), [x, y, z, s, rot, mat]);
}
function drawLatch_(g, x, y, z, s = 1, rot = 0, mat = 'mach') {
  g.at(M(T(x, y, z), RZ(rot), S(s)), () => {
    pad(g, 'machD', 0, -0.03, 0, 0.045, 0.07, 0.006, 0.006);
    pad(g, 'machD', 0, 0.055, 0, 0.04, 0.025, 0.008, 0.005);
    for (const k of [-1, 1]) g.box(mat, 0.006, 0.05, 0.018, k * 0.016, -0.03, 0.014, 0.0015);
    g.at(M(T(0, -0.035, 0.022), RX(-0.12)), () => g.plate(mat, rrect(0.026, 0.085, 0.008, 2), -0.004, 0.004, 0.002));
    g.c('chrome', 'x', 0.005, 0.044, 0, -0.012, 0.02, 8, { ch: 0 });
    g.tube(
      'chrome',
      fillet(
        [
          [-0.012, -0.02, 0.024],
          [-0.012, 0.058, 0.014],
          [0.012, 0.058, 0.014],
          [0.012, -0.02, 0.024],
        ],
        0.008,
        3,
      ),
      0.003,
      6,
    );
    for (const k of [-1, 1]) rivet(g, k * 0.012, 0.055, 0.008, 0.004);
  });
}

export function hinge(g, x, y, z, L = 0.1, mat = 'mach', rot = 0) {
  return C.piece(g, 33, x, y, z, L, () => hinge_(g, x, y, z, L, mat, rot), [x, y, z, L, mat, rot]);
}
function hinge_(g, x, y, z, L = 0.1, mat = 'mach', rot = 0) {
  g.at(M(T(x, y, z), RZ(rot)), () => {
    const w = L * 0.35,
      r = L * 0.08;
    for (const k of [-1, 1]) {
      g.box(mat, w, L, 0.005, k * (w / 2 + r * 0.6), 0, 0.0025, 0.001);
      for (const j of [-1, 1]) screw(g, k * (w * 0.6 + r * 0.6), j * L * 0.28, 0.005, L * 0.045);
    }
    for (let i = 0; i < 5; i++)
      g.c(i % 2 ? 'anod' : mat, 'y', r, L / 5 - 0.002, 0, -L / 2 + ((i + 0.5) * L) / 5, r, 10, { ch: 0.001 });
    for (const j of [-1, 1]) g.c('chrome', 'y', r * 0.6, 0.006, 0, j * (L / 2 + 0.003), r, 8, { ch: 0 });
  });
}

export function knurl(g, mat, r, y0, y1, n = 24, depth = 0.06) {
  return C.piece(g, 34, 0, y0, 0, r, () => knurl_(g, mat, r, y0, y1, n, depth), [mat, r, y0, y1, n, depth]);
}
function knurl_(g, mat, r, y0, y1, n = 24, depth = 0.06) {
  g.use(mat, 0, 0);
  const P = (i) => {
    const a = (i / (n * 2)) * TAU,
      q = i % 2 ? r * (1 - depth) : r;
    return [Math.cos(a) * q, Math.sin(a) * q];
  };
  for (let i = 0; i < n * 2; i++) {
    const a = P(i),
      b = P(i + 1),
      N = norm([b[1] - a[1], 0, -(b[0] - a[0])]);
    const V = (p, y) => g.v(p[0], y, p[1], N[0], 0, N[2], i * 0.005, y - y0, 0, 1, 0);
    g.quad(V(a, y0), V(a, y1), V(b, y1), V(b, y0));
  }
  g.lathe(
    mat,
    [
      [r * 0.8, y1],
      [r, y1],
    ].reverse(),
    n,
    { noEdge: true },
  );
  g.lathe(
    mat,
    [
      [r * 0.8, y0],
      [r, y0],
    ],
    n,
    { noEdge: true },
  );
}

export function collar(g, mat, a, b, t, r, l, seg = 20) {
  return C.piece(g, 35, a[0], a[1], a[2], t + r, () => collar_(g, mat, a, b, t, r, l, seg), [mat, a, b, t, r, l, seg]);
}
function collar_(g, mat, a, b, t, r, l, seg = 20) {
  const d = norm(sub(b, a)),
    p = madd(lerp3(a, b, t), d, -l / 2);
  g.at(frameY(d, p), () => g.cyl(mat, r, 0, l, seg, { ch: Math.min(0.004, l * 0.2) }));
}

export function rodEnd(g, a, b, r, o = {}) {
  return C.piece(g, 36, a[0], a[1], a[2], r + b[0], () => rodEnd_(g, a, b, r, o), [a, b, r, o]);
}
function rodEnd_(g, a, b, r, o = {}) {
  const d = norm(sub(b, a)),
    L = o.l || r * 4;
  g.at(frameY(d, a, o.hint), () => {
    g.cyl('mach', r * 0.75, 0, L, 14, { ch: 0 });
    g.cyl(o.nut || 'machD', r * 1.35, L * 0.55, L * 0.85, 6, { exact: true, ch: 0.002 });
    g.cyl(o.mat || 'mach', r * 1.12, L, L + r * 2.2, 18, { r1: r * 1.02 });
    if (o.clevis !== false) {
      for (const k of [-1, 1])
        g.at(M(T(0, 0, k * r * 1.05), T(0, 0, 0)), () =>
          g.plate(
            o.mat || 'mach',
            [
              [-r * 1.3, -r * 1.6],
              [r * 1.3, -r * 1.6],
              [r * 1.3, r * 0.4],
              [r * 0.7, r * 1.2],
              [-r * 0.7, r * 1.2],
              [-r * 1.3, r * 0.4],
            ],
            -r * 0.25,
            r * 0.25,
            r * 0.08,
          ),
        );
      g.c('chrome', 'z', r * 0.5, r * 3.2, 0, 0, 0, 12);
      g.c('machD', 'z', r * 0.8, r * 0.4, 0, 0, r * 1.6, 6, { exact: true });
    }
  });
}

export function pivot(g, p, n, r, w, mat = 'machD') {
  return C.piece(g, 37, p[0], p[1], p[2], r, () => pivot_(g, p, n, r, w, mat), [p, n, r, w, mat]);
}
function pivot_(g, p, n, r, w, mat = 'machD') {
  g.at(frameY(n, p), () => {
    g.cyl(mat, r, -w / 2, w / 2, 32, { ch: r * 0.08 });
    for (const s of [-1, 1])
      g.at(M(T(0, (s * w) / 2, 0), RX((-s * PI) / 2)), () => {
        if (!faces(g)) return;
        g.at(RX(PI / 2), () => {
          const q = r * 0.6,
            h = r * 0.14;
          g.lathe(
            'anod',
            [
              [q, 0],
              [q, h * 0.5],
              [q * 0.95, h * 0.9],
              [q * 0.86, h],
              [q * 0.76, h * 0.8],
              [q * 0.68, h * 0.4],
              [q * 0.45, h * 0.35],
              [0, h * 0.35],
            ],
            32,
            { crease: 0.9, ao: (i) => (i >= 5 ? 0.75 : 1) },
          );
          g.cyl('chrome', r * 0.22, h * 0.3, r * 0.25, 6, { exact: true });
        });
        circleOf(g, r * 0.78, 8, 0, r * 0.07, screw);
      });
  });
}

export function eye(g, x, y, z, s = 1, rot = 0) {
  return C.piece(g, 38, x, y, z, s, () => eye_(g, x, y, z, s, rot), [x, y, z, s, rot]);
}
function eye_(g, x, y, z, s = 1, rot = 0) {
  g.at(M(T(x, y, z), RZ(rot), S(s)), () => {
    pad(g, 'anod', 0, 0, 0, 0.07, 0.03, 0.006, 0.012);
    for (const k of [-1, 1]) bolt(g, k * 0.024, 0, 0.006, 0.005);
    g.at(T(0, 0, 0.006), () => g.torus('chrome', 0.014, 0.004, 14, 6, 0, PI));
  });
}

export function connector(g, x, y, z, r = 0.016) {
  return C.piece(g, 39, x, y, z, r, () => connector_(g, x, y, z, r), [x, y, z, r]);
}
function connector_(g, x, y, z, r = 0.016) {
  pad(g, 'anod', x, y, z, r * 2.8, r * 2.8, 0.004, 0.004);
  g.at(M(T(x, y, z + 0.004), RX(PI / 2)), () => {
    g.cyl('mach', r, 0, r * 0.8, 16, { ch: 0 });
    knurl(g, 'machD', r * 1.2, r * 0.8, r * 1.9, 14, 0.1);
    g.cyl('mach', r * 0.85, r * 1.9, r * 2.8, 14, { r1: r * 0.6 });
  });
}

export function thread(g, mat, a, b, r, pitch) {
  return rec(g, 'thread', [mat, a, b, r, pitch], () => thread_(g, mat, a, b, r, pitch), true);
}
function thread_(g, mat, a, b, r, pitch) {
  const L = dist(a, b),
    turns = L / pitch,
    n = Math.ceil(turns * 6),
    path = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      q = t * turns * TAU;
    path.push([Math.cos(q) * r, t * L, Math.sin(q) * r]);
  }
  g.at(frameY(sub(b, a), a), () => g.tube(mat, path, pitch * 0.3, 3, { caps: false, noEdge: true }));
}

export const round = (w, h, r, cx = 0, cy = 0) => rrect(w, h, r, 10, cx, cy);

export function recess(g, mat, x, y, z, w, h, d, o = {}) {
  return C.piece(g, 40, x, y, z, w + h, () => recess_(g, mat, x, y, z, w, h, d, o), [mat, x, y, z, w, h, d, o]);
}
function recess_(g, mat, x, y, z, w, h, d, o = {}) {
  const rad = o.rad ?? Math.min(w, h) * 0.25,
    n = o.n ?? 3,
    c = Math.min(o.c ?? 0.004, d * 0.6);
  const A = rrect(w + 2 * c, h + 2 * c, rad + c, n, x, y),
    B = rrect(w, h, rad, n, x, y);
  band(g, o.edge || mat, A, z + d, B, z + d - c);
  band(g, mat, B, z + d - c, B, z + 0.0008, 0.7);
  flat(g, o.floor || mat, B, z + 0.0008, o.ao ?? 0.6);
  return A;
}

export function pocketed(g, mat, x, y, z, w, h, nx, ny, d = 0.01, o = {}) {
  return C.piece(g, 41, x, y, z, w + h, () => pocketed_(g, mat, x, y, z, w, h, nx, ny, d, o), [
    mat,
    x,
    y,
    z,
    w,
    h,
    nx,
    ny,
    d,
    o,
  ]);
}
function pocketed_(g, mat, x, y, z, w, h, nx, ny, d = 0.01, o = {}) {
  if (!faces(g, [x, y, z])) return;
  const web = o.web ?? 0.014,
    cw = w / nx,
    chh = h / ny,
    c = Math.min(0.005, d * 0.5);
  const pw = cw - web,
    ph = chh - web,
    rad = Math.min(o.rad ?? 0.02, pw / 2.2, ph / 2.2),
    n = 2,
    k = 4 * (n + 1);
  const O = rect(w, h).map((p) => [p[0] + x, p[1] + y]);
  band(g, mat, O, z, O, z + d);
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const cx = x - w / 2 + (i + 0.5) * cw,
        cy = y - h / 2 + (j + 0.5) * chh;
      const A = rrect(pw, ph, rad, n, cx, cy),
        B = rrect(pw - 2 * c, ph - 2 * c, Math.max(0.002, rad - c), n, cx, cy);
      const Q = [
          [1, -1],
          [1, 1],
          [-1, 1],
          [-1, -1],
        ],
        C = [];
      Q.forEach(([sx, sy]) => {
        const ex = cx + (sx * cw) / 2,
          ey = cy + (sy * chh) / 2,
          hz = sx * sy < 0;
        const p0 = hz ? [cx + ((sx * pw) / 2) * 0.6, ey] : [ex, cy + ((sy * ph) / 2) * 0.6],
          p2 = hz ? [ex, cy + ((sy * ph) / 2) * 0.6] : [cx + ((sx * pw) / 2) * 0.6, ey];
        C.push(p0, [ex, ey], p2);
      });
      band(g, mat, C, z + d, A, z + d);
      band(g, o.edge || mat, A, z + d, B, z + d - c);
      band(g, mat, B, z + d - c, B, z + 0.001, 0.65);
      flat(g, o.floor || mat, B, z + 0.001, o.ao ?? 0.55);
    }
}

export function foot(g, p, n, w = 0.1, mat = 'anod', t) {
  return C.piece(g, 42, p[0], p[1], p[2], w, () => foot_(g, p, n, w, mat, t), [p, n, w, mat, t]);
}
function foot_(g, p, n, w = 0.1, mat = 'anod', t) {
  g.at(on(p, n, t), () => {
    pad(g, mat, 0, 0, -0.004, w, w, 0.012, w * 0.15);
    bolts4(g, w * 0.7, w * 0.7, 0.008, w * 0.07);
  });
}

export function nodePlate(g, mat, p, along, side, L = 0.12, W = 0.1, off = 0.025) {
  const n = norm(cross(along, side));
  for (const k of [-1, 1])
    g.at(on(madd(p, n, k * off), mul(n, k), along), () => {
      if (!faces(g)) return;
      g.plate(
        mat,
        [
          [-L * 0.3, -W / 2],
          [L * 0.7, -W * 0.3],
          [L * 0.8, 0],
          [L * 0.7, W * 0.3],
          [-L * 0.3, W / 2],
        ],
        -0.003,
        0.005,
        0.002,
      );
      bolt(g, L * 0.55, 0, 0.005, 0.007);
      bolt(g, L * 0.25, 0, 0.005, 0.007);
      for (const s of [-1, 1]) bolt(g, -L * 0.15, s * W * 0.3, 0.005, 0.007);
    });
}

export function clampBlock(g, p, d, up, s = 0.05, l = 0.05, mat = 'anod') {
  return C.piece(g, 43, p[0], p[1], p[2], s, () => clampBlock_(g, p, d, up, s, l, mat), [p, d, up, s, l, mat]);
}
function clampBlock_(g, p, d, up, s = 0.05, l = 0.05, mat = 'anod') {
  g.at(frameX(d, up, p), () => {
    g.box(mat, l, s + 0.014, s + 0.014, 0, 0, 0, 0.004);
    g.box('dark', l + 0.001, 0.003, s + 0.015, 0, 0, 0, 0);
    for (const k of [-1, 1])
      g.at(on([0, 0, k * (s / 2 + 0.007)], [0, 0, k], X), () => {
        for (const j of [-1, 1]) screw(g, 0, j * s * 0.3, 0, 0.0055);
      });
  });
}

export function block(g, mat, x, y, z, w, h, d, c = 0.003) {
  return C.piece(g, 44, x, y, z, w + h, () => block_(g, mat, x, y, z, w, h, d, c), [mat, x, y, z, w, h, d, c]);
}
function block_(g, mat, x, y, z, w, h, d, c = 0.003) {
  const A = rect(w, h, c).map((p) => [p[0] + x, p[1] + y]),
    B = rect(w - 2 * c, h - 2 * c, c * 0.6).map((p) => [p[0] + x, p[1] + y]);
  band(g, mat, A, z, A, z + d - c);
  band(g, mat, A, z + d - c, B, z + d);
  flat(g, mat, B, z + d);
}

export function strapPlate(g, mat, p, n, along, l, w, nb = 2) {
  return C.piece(g, 45, p[0], p[1], p[2], l, () => strapPlate_(g, mat, p, n, along, l, w, nb), [
    mat,
    p,
    n,
    along,
    l,
    w,
    nb,
  ]);
}
function strapPlate_(g, mat, p, n, along, l, w, nb = 2) {
  g.at(on(p, n, along), () => {
    block(g, mat, 0, 0, -0.001, l, w, 0.007, 0.002);
    row(
      g,
      -l / 2 + 0.015,
      0,
      l / 2 - 0.015,
      0,
      0.006,
      (l - 0.03) / Math.max(1, nb - 1),
      Math.min(0.007, w * 0.2),
      screw,
    );
  });
}

export const hm = (n, base) => (MATS.get(n) ? n : base);

export function firstOnly(p, m = 0.3) {
  const n = VIEWS.length >> 1;
  return n > 0 && inside(p, 0, Infinity, m, 0, n) && !inside(p, 0, Infinity, m, n);
}
