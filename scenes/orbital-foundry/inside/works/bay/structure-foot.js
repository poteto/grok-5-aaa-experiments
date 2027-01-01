import { TAU, norm, rrect, inset, ccw, triangulate } from './geo.js';
import * as K from './structure-kit.js';
import * as C from './structure-cull.js';
import { rec } from './l2-frame-rec.js';
const W = 0.62,
  H = 0.44,
  RC = 0.08,
  CY = -0.05,
  BEV = 0.006,
  DEPTH = 0.008;

function layout(sp) {
  const cols = [];
  const mx = (sp + 0.1 + 0.265) / 2,
    mw = Math.min(0.024, 0.265 - sp - 0.1);
  const cw = Math.min(0.1, 2 * (sp - 0.075) - 0.02);
  for (const s of [-1, 1])
    if (mw > 0.014) cols.push({ x: s * mx, w: mw, h: 0.07, r: mw / 2 - 0.001, zs: [-0.06, 0.04, 0.14], slot: true });
  if (cw > 0.05) cols.push({ x: 0, w: cw, h: 0.09, r: 0.016, zs: [-0.07, 0.05, 0.16] });
  return cols.sort((a, b) => a.x - b.x);
}

export function footPlate(g, mat, sp) {
  const out = ccw(rrect(W, H, RC, 10, 0, CY)),
    top = inset(out, BEV),
    ni = g.ni,
    nv = g.nv;
  g.plate(mat, out, -0.035, 0, BEV);
  const tag = g.u[nv * 16 + 15],
    ew = g.f[nv * 16 + 8],
    eh = g.f[nv * 16 + 9],
    cut = triangulate(top).length;
  g.idx.copyWithin(ni, ni + cut, g.ni);
  g.ni -= cut;
  const u0 = Math.min(...top.map((p) => p[0])),
    v0 = Math.min(...top.map((p) => p[1]));
  const face = (ao = 1) => {
    g.use(mat, ew, eh, 0);
    g.tag = tag;
    g.ao = ao;
  };
  const V = (p, z, n = [0, 0, 1]) => g.v(p[0], p[1], z, n[0], n[1], n[2], p[0] - u0, p[1] - v0, 1, 0, 0);
  const fill = (pts, z) => {
    const b = g.nv;
    pts.forEach((p) => V(p, z));
    const t = triangulate(pts);
    for (let i = 0; i < t.length; i += 3) g.tri(b + t[i], b + t[i + 1], b + t[i + 2]);
  };
  const quad = (a, b, c, d, z = 0) => g.quad(V(a, z), V(b, z), V(c, z), V(d, z));
  const box = (x0, y0, x1, y1) => {
    if (x1 - x0 > 1e-5 && y1 - y0 > 1e-5) quad([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  };
  const strip = (A, za, B, zb, aoa = 1, aob = aoa) => {
    const n = A.length,
      b = g.nv;
    for (let i = 0; i <= n; i++) {
      const k = i % n,
        p = A[(k + n - 1) % n],
        q = A[(k + 1) % n],
        a = A[k],
        c = B[k];
      const N =
        za === zb
          ? [0, 0, 1]
          : norm([
              (q[1] - p[1]) * (zb - za),
              -(q[0] - p[0]) * (zb - za),
              (q[0] - p[0]) * (c[1] - a[1]) - (q[1] - p[1]) * (c[0] - a[0]),
            ]);
      g.ao = aoa;
      V(a, za, N);
      g.ao = aob;
      V(c, zb, N);
    }
    for (let i = 0; i < n; i++) {
      const q = b + i * 2;
      g.quad(q, q + 2, q + 3, q + 1);
    }
  };
  const G0 = rrect(0.598, 0.418, 0.069, 10, 0, CY),
    G1 = rrect(0.594, 0.414, 0.067, 10, 0, CY),
    G2 = rrect(0.59, 0.41, 0.065, 10, 0, CY);
  face();
  strip(top, 0, G0, 0);
  strip(G0, 0, G1, -0.0025, 0.8, 0.4);
  strip(G1, -0.0025, G2, 0, 0.4, 0.8);
  g.ao = 1;
  const x0 = -0.295,
    x1 = 0.295,
    y0 = CY - 0.205,
    y1 = CY + 0.205,
    r = 0.065;
  for (let c = 0; c < 4; c++) {
    const arc = G2.slice(c * 11, c * 11 + 11),
      cx = c < 2 ? x1 - r : x0 + r,
      cy = c === 0 || c === 3 ? y0 + r : y1 - r;
    const o = V([cx, cy], 0),
      b = g.nv;
    arc.forEach((p) => V(p, 0));
    for (let i = 0; i < 10; i++) g.tri(o, b + i, b + i + 1);
  }
  box(x0 + r, y0, x1 - r, y0 + r);
  box(x0 + r, y1 - r, x1 - r, y1);
  const iy0 = y0 + r,
    iy1 = y1 - r,
    n = 5;
  let at = x0;
  for (const C of layout(sp)) {
    const cx0 = Math.max(at, C.x - C.w / 2 - 0.004),
      cx1 = Math.min(x1, C.x + C.w / 2 + 0.004);
    box(at, iy0, cx0, iy1);
    at = cx1;
    let cy = iy0;
    for (const z of [...C.zs].sort((a, b) => b - a)) {
      const y = -z,
        ch = 0.002,
        hw = C.w / 2 + ch,
        hh = C.h / 2 + ch;
      box(cx0, cy, cx1, y - hh - 0.002);
      cy = y + hh + 0.002;
      const A = rrect(C.w + 2 * ch, C.h + 2 * ch, C.r + ch, n, C.x, y),
        B = rrect(C.w, C.h, C.r, n, C.x, y);
      const K4 = [
        [cx1, y - hh - 0.002],
        [cx1, cy],
        [cx0, cy],
        [cx0, y - hh - 0.002],
      ];
      for (let c = 0; c < 4; c++) {
        const arc = A.slice(c * (n + 1), (c + 1) * (n + 1)),
          o = V(K4[c], 0),
          b = g.nv;
        arc.forEach((p) => V(p, 0));
        for (let i = 0; i < n; i++) g.tri(o, b + i + 1, b + i);
        const d = (c + 1) % 4;
        quad(K4[c], K4[d], A[d * (n + 1)], arc[n]);
      }
      strip(A, 0, B, -ch);
      strip(B, -ch, B, -DEPTH, 0.8, 0.4);
      g.ao = 0.65;
      fill(B, -DEPTH);
      g.ao = 1;
    }
    box(cx0, cy, cx1, iy1);
  }
  box(at, iy0, x1, iy1);
  g.ao = 1;
}

export function footScrews(g, sp) {
  const F = (x, y, z = 0, r = 0.0075) => rec(g, 'fscrew', [x, y, z, r], () => F_(x, y, z, r), true);
  const F_ = (x, y, z, r) => {
    g.use('dark', 0, 0);
    K.disc(g, x, y, z + 0.0004, r * 1.35, 12);
    g.use('mach', 0, 0);
    K.frustum(g, x, y, r, z, r * 0.88, z + 0.003, 12);
    K.disc(g, x, y, z + 0.003, r * 0.88, 12);
    g.use('dark', 0, 0);
    K.disc(g, x, y, z + 0.0034, r * 0.5, 6);
  };
  for (const s of [-1, 1]) {
    for (const z of [-0.08, 0.0, 0.08, 0.17]) F(s * 0.279, -z, 0, 0.0065);
    F(s * 0.2, 0.14, 0, 0.0065);
    F(s * 0.13, -0.238, 0, 0.0065);
    F(s * 0.2, -0.238, 0, 0.0065);
  }
  for (const C of layout(sp))
    for (const z of C.zs) {
      if (C.slot)
        for (const k of [-1, 1]) {
          g.use('dark', 0, 0);
          K.disc(g, C.x, -z + k * 0.018, -DEPTH + 0.0005, 0.0055, 10);
        }
      else F(C.x, -z, -DEPTH, 0.007);
    }
}

export function straightKnurl(g, mat, r, y0, y1, pitch = 0.005, ri = r * 0.8) {
  return C.piece(g, 52, 0, y0, 0, r, () => straightKnurl_(g, mat, r, y0, y1, pitch, ri), [mat, r, y0, y1, pitch, ri]);
}
function straightKnurl_(g, mat, r, y0, y1, pitch = 0.005, ri = r * 0.8) {
  const n = Math.max(12, Math.round((TAU * r) / pitch)),
    d = Math.min(pitch * 0.32, r * 0.08),
    c = Math.min((y1 - y0) * 0.2, d * 2.2 + 0.001);
  g.use(mat, 0, 0);
  const P = (i) => {
    const a = (i / (n * 2)) * TAU,
      q = i % 2 ? r - d : r;
    return [Math.cos(a) * q, Math.sin(a) * q];
  };
  for (let i = 0; i < n * 2; i++) {
    const a = P(i),
      b = P(i + 1),
      N = norm([b[1] - a[1], 0, -(b[0] - a[0])]);
    const v = (p, y, k) => {
      g.ao = k % 2 ? 0.7 : 1;
      return g.v(p[0], y, p[1], N[0], 0, N[2], (i * pitch) / 2, y - y0, 0, 1, 0);
    };
    g.quad(v(a, y0 + c, i), v(a, y1 - c, i), v(b, y1 - c, i + 1), v(b, y0 + c, i + 1));
  }
  g.ao = 1;
  const seg = Math.min(48, Math.max(16, n >> 1)),
    e = r - d;
  g.lathe(
    mat,
    [
      [ri, y0],
      [e - c * 0.6, y0],
      [e + d * 0.6, y0 + c],
      [e, y0 + c],
    ],
    seg,
    { noEdge: true, exact: true },
  );
  g.lathe(
    mat,
    [
      [e, y1 - c],
      [e + d * 0.6, y1 - c],
      [e - c * 0.6, y1],
      [ri, y1],
    ],
    seg,
    { noEdge: true, exact: true },
  );
}

export function weldRing(g, r, y, w = 0.012, mat = 'ti') {
  return C.piece(g, 51, 0, y, 0, r, () => weldRing_(g, r, y, w, mat), [r, y, w, mat]);
}
function weldRing_(g, r, y, w = 0.012, mat = 'ti') {
  const n = Math.max(12, Math.round((TAU * r) / (w * 0.7))),
    h = w * 0.22,
    m = n * 2;
  g.grid(
    mat,
    m,
    3,
    (i, j) => {
      const a = (i / m) * TAU,
        s = (j / 3) * 2 - 1,
        ph = (i % 2) * 0.5 + 0.25;
      const rip = 0.55 + 0.45 * Math.sin((ph + s * s * 0.45) * TAU),
        q = r - 0.0005 + h * (1 - s * s) * (0.6 + 0.6 * rip);
      return [Math.cos(a) * q, y + (s * w) / 2, Math.sin(a) * q, (i / m) * TAU * r, (j / 3) * w, 0.75 + 0.25 * rip];
    },
    { flip: true, wrap: true },
  );
}
