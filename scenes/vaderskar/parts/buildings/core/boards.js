import { wrap as xWrap, stage as xStage, hasAround as xHas } from './hooks.js';

import { clamp, lerp } from './geo.js';

const hu = (x) => {
  let v = x >>> 0;
  v = (v ^ (v >>> 16)) >>> 0;
  v = Math.imul(v, 0x7feb352d) >>> 0;
  v = (v ^ (v >>> 15)) >>> 0;
  v = Math.imul(v, 0x846ca68b) >>> 0;
  return (v ^ (v >>> 16)) >>> 0;
};
export const bh = (k, c, s) =>
  (hu((Math.imul(k + 1024, 0x9e3779b1) ^ (Math.imul(c, 0x85ebca77) + Math.imul(s, 0x27d4eb2f))) >>> 0) >>> 8) /
  16777216;

export function boardLayout(pitch, bw, dep, nb, amt, s) {
  const J = [];
  for (let k = 0; k <= nb; k++) {
    const h = (c) => bh(k, c, s);
    const inner = k > 0 && k < nb;
    const a = (h(0) - 0.5) * 0.2,
      b = (h(1) - 0.5) * 0.03,
      c = h(2),
      e = h(3) - 0.5,
      f = h(4) - 0.5,
      g = h(5) - 0.5,
      q = h(6);
    const yy = (y) => clamp(y, 0, 3.5) - 1.2;
    J.push({
      inner,
      x: (y) =>
        k * pitch + (inner ? amt * pitch * (a + b * yy(y) + 0.022 * Math.sin(y * (1.3 + 1.4 * c) + c * 40)) : 0),
      hw: (y) => bw * 0.5 * (1 + amt * (e * 0.24 + f * 0.06 * yy(y))),
      d: (y) => dep * (1 + amt * (g * 0.4 + 0.2 * Math.sin(y * (1.4 + 1.2 * q) + q * 50))),
      h,
    });
  }
  return J;
}

function strip(g, xa, xb, y0, y1, top, zf, prof, step, cx) {
  const K = prof.length;
  const tops = prof.map((p) => Math.min(y1, top(lerp(xa(y0 + 1), xb(y0 + 1), p[0]))));
  const tmax = Math.max(...tops);
  if (tmax <= y0 + 0.005) return null;
  const n = Math.max(1, Math.ceil((tmax - y0) / step));
  const base = g.nv,
    L = [],
    R = [];
  for (let j = 0; j <= n; j++) {
    for (let k = 0; k < K; k++) {
      const p = prof[k],
        y = lerp(y0, Math.max(tops[k], y0), j / n),
        x = lerp(xa(y), xb(y), p[0]),
        z = zf(p[0], y) + p[1];
      g.vert(x, y, z, 0, 0, 1, y, x - cx);
      if (k === 0) L.push([x, y, z]);
      if (k === K - 1) R.push([x, y, z]);
    }
  }
  for (let j = 0; j < n; j++)
    for (let k = 0; k < K - 1; k++) {
      const a = base + j * K + k;
      g.quadI(a, a + 1, a + K + 1, a + K);
    }
  return { L, R };
}
function side(g, E, sg, back) {
  const base = g.nv;
  for (const [x, y, z] of E) {
    g.vert(x, y, back, sg, 0, 0, y, 0);
    g.vert(x, y, z, sg, 0, 0, y, z - back);
  }
  for (let j = 0; j < E.length - 1; j++) {
    const a = base + j * 2;
    if (sg > 0) g.quadI(a + 1, a, a + 2, a + 3);
    else g.quadI(a, a + 1, a + 3, a + 2);
  }
}

function buildBoards0(g, o) {
  const { w, H, nb, pitch, bw, dep, style, amt, seed, holes, top, cut, face } = o;
  const J = boardLayout(pitch, bw, dep, nb, amt, seed);
  const step = 0.75,
    ao0 = g.ao,
    foot = o.foot ?? 0.012;
  const fix = (v) => () => v;
  const pieces = (xa, xb, y0, fn) => {
    let lo = 1e9,
      hi = -1e9;
    for (let i = 0; i <= 6; i++) {
      const y = (H * i) / 6;
      lo = Math.min(lo, xa(y));
      hi = Math.max(hi, xb(y));
    }
    for (const r of cut([lo, y0, hi, H + 0.01], holes)) {
      const A = r[0] > lo ? (y) => Math.max(r[0], xa(y)) : xa,
        B = r[2] < hi ? (y) => Math.min(r[2], xb(y)) : xb;
      if (B(r[1]) - A(r[1]) < 0.004 && B(r[3]) - A(r[3]) < 0.004) continue;
      fn(A, (y) => Math.max(B(y), A(y)), r);
    }
  };
  const flat = [
    [0, 0],
    [1, 0],
  ];
  for (let k = 0; k < nb; k++) {
    const a = J[k],
      b = J[k + 1],
      r1 = bh(k, 10, seed),
      r2 = bh(k, 11, seed),
      r3 = bh(k, 12, seed);
    const cx = (k + 0.5) * pitch,
      y0 = (o.footAt ? o.footAt(cx) : 0) - foot * r3 * amt + (o.ragged2 ? o.ragged2 * (bh(k, 16, seed) - 0.4) : 0);
    g.x1 = r1;
    g.aux = 0;
    if (style === 'board') {
      g.ext = (pitch - bw) / 2;
      const xa = k ? (y) => a.x(y) + a.hw(y) : fix(0),
        xb = k < nb - 1 ? (y) => b.x(y) - b.hw(y) : fix(w);
      const tw = (r2 - 0.5) * 0.008 * amt,
        ph = r1 * 30;
      const zf = (f, y) => dep + (r1 - 0.5) * 0.006 + tw * (f - 0.5) + 0.004 * amt * Math.sin(y * 1.7 + ph);
      pieces(xa, xb, y0, (A, B, r) => {
        const E = strip(g, A, B, r[1], r[3], top, zf, flat, step, cx);
        if (!E) return;
        g.ao = 0.5;
        g.aux = 0.25;
        side(g, E.L, -1, -0.004);
        side(g, E.R, 1, -0.004);
        g.ao = ao0;
        g.aux = 0;
      });
    } else {
      g.ext = pitch / 2;
      const xa = k ? (y) => a.x(y) - 0.004 : fix(0),
        xb = k < nb - 1 ? (y) => b.x(y) + 0.004 : fix(w);
      const z = (r2 - 0.5) * 0.004;
      pieces(xa, xb, y0, (A, B, r) => strip(g, A, B, r[1], r[3], top, () => z, flat, step, cx));
    }
  }
  if (style !== 'board')
    for (let k = 1; k < nb; k++) {
      const j = J[k],
        tw = (j.h(7) - 0.5) * 0.008 * amt,
        y0 =
          (o.footAt ? o.footAt(k * pitch) : 0) +
          (o.battenFoot ?? 0) +
          (j.h(8) - 0.5) * 0.016 * amt +
          (o.ragged2 ? o.ragged2 * (j.h(17) - 0.2) : 0);
      g.x1 = j.h(9);
      g.ext = bw / 2;
      g.aux = 1;
      const zf = (f, y) => j.d(y) + tw * (f - 0.5);
      pieces(
        (y) => j.x(y) - j.hw(y),
        (y) => j.x(y) + j.hw(y),
        y0,
        (A, B, r) => {
          const E = strip(g, A, B, r[1], r[3], top, zf, flat, step, k * pitch);
          if (!E) return;
          g.ao = 0.8;
          g.aux = 0.75;
          side(g, E.L, -1, -0.004);
          side(g, E.R, 1, -0.004);
          g.ao = 0.6;
          g.aux = 0.75;
          const p = E.L[0],
            q = E.R[0];
          face(g, [[p[0], p[1], -0.004], [q[0], q[1], -0.004], q, p], [0, -1, 0]);
          g.ao = ao0;
          g.aux = 1;
        },
      );
    }
  g.aux = 0;
  g.ext = 0;
}

function doorPlanks0(g, a, b, y0, y1, z, n, R, back, k = 1) {
  const ws = Array.from({ length: n }, () => 0.8 + 0.4 * R()),
    tot = ws.reduce((s, v) => s + v, 0);
  let x = a;
  const ao0 = g.ao;
  for (let i = 0; i < n; i++) {
    const w = ((b - a) * ws[i]) / tot,
      gap = 0.003 + 0.006 * R(),
      x0 = x + gap / 2,
      x1 = x + w - gap / 2,
      cx = (x0 + x1) / 2;
    x += w;
    g.x1 = R();
    g.ext = (x1 - x0) / 2;
    g.aux = k;
    const dz = (R() - 0.5) * 0.01,
      tw = (R() - 0.5) * 0.012,
      lean = (R() - 0.5) * 0.008,
      ph = R() * 20,
      cup = (R() - 0.3) * 0.006;
    const yb = y0 + R() * 0.008,
      rows = 5,
      K = 5;
    const fs = [0, 0.08, 0.5, 0.92, 1];
    const base = g.nv,
      L = [],
      Rr = [];
    for (let j = 0; j <= rows; j++) {
      const s = j / rows,
        y = lerp(yb, y1, s),
        sh = lean * (s - 0.5),
        wob = 0.002 * Math.sin(y * 5 + ph);
      for (let k = 0; k < K; k++) {
        const f = fs[k],
          xx = lerp(x0, x1, f) + sh + (k < 2 ? wob : -wob * 0.7);
        const e = k === 0 || k === K - 1 ? -0.006 : 0;
        const zz = z + dz + tw * (f - 0.5) + cup * Math.sin(f * Math.PI) + e + 0.003 * Math.sin(y * 2.3 + ph);
        const nx = (k === 0 ? -0.8 : k === K - 1 ? 0.8 : -cup * 40 * Math.cos(f * Math.PI)) - tw / w;
        g.vert(xx, y, zz, nx, 0, 1, y - y0, xx - cx);
        if (k === 0) L.push([xx, y, zz]);
        if (k === K - 1) Rr.push([xx, y, zz]);
      }
    }
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < K - 1; k++) {
        const q = base + j * K + k;
        g.quadI(q, q + 1, q + K + 1, q + K);
      }
    g.ao = 0.5;
    side(g, L, -1, z - 0.04);
    side(g, Rr, 1, z - 0.04);
    g.ao = ao0;
    const q = g.nv;
    g.vert(L[rows][0], y1, L[rows][2], 0, 1, 0, 0, 0);
    g.vert(Rr[rows][0], y1, Rr[rows][2], 0, 1, 0, w, 0);
    g.vert(Rr[rows][0], y1, z - 0.04, 0, 1, 0, w, 0.04);
    g.vert(L[rows][0], y1, z - 0.04, 0, 1, 0, 0, 0.04);
    g.quadI(q, q + 1, q + 2, q + 3);
    if (back) {
      const c = g.nv;
      g.vert(x0, yb, z - 0.04, 0, 0, -1, 0, x0 - cx);
      g.vert(x0, y1, z - 0.04, 0, 0, -1, y1 - y0, x0 - cx);
      g.vert(x1, y1, z - 0.04, 0, 0, -1, y1 - y0, x1 - cx);
      g.vert(x1, yb, z - 0.04, 0, 0, -1, 0, x1 - cx);
      g.quadI(c, c + 1, c + 2, c + 3);
    }
  }
  g.ext = 0;
  g.aux = 0;
}

function rubble0(g, hx, hy, hz, R) {
  const nx = Math.max(2, Math.min(5, Math.round(hx / 0.1))),
    ny = hy > 0.14 ? 3 : 2;
  const m = Math.min(hx, hy),
    amp = m * 0.28,
    bev = m * (0.12 + 0.12 * R());
  const tx = (R() - 0.5) * 0.16,
    ty = (R() - 0.5) * 0.16,
    skew = (R() - 0.5) * 0.25 * m;
  const chip = [0, 1, 2, 3].map(() => (R() < 0.5 ? 0.1 : 0.45) * m * R() * 1.6);
  const ca = R() * 3.14,
    cx = Math.cos(ca),
    cy = Math.sin(ca),
    co = (R() - 0.5) * m,
    ck = (R() - 0.3) * 0.35;
  const c0 = g.col;
  const G = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1,
        v = (j / ny) * 2 - 1,
        edge = i === 0 || j === 0 || i === nx || j === ny;
      let x = u * (hx - bev),
        y = v * (hy - bev);
      if ((i === 0 || i === nx) && (j === 0 || j === ny)) {
        const k = chip[(i ? 1 : 0) + (j ? 2 : 0)];
        x -= Math.sign(u) * k;
        y -= Math.sign(v) * k * 0.8;
      }
      if (!edge) {
        x += (((R() - 0.5) * hx) / nx) * 0.8;
        y += (((R() - 0.5) * hy) / ny) * 0.8;
      }
      x += v * skew;
      const d = x * cx + y * cy - co;
      const z =
        hz + x * tx + y * ty + (d > 0 ? -d * ck : 0) + (R() - 0.5) * amp * (edge ? 0.6 : 1) - (edge ? amp * 0.25 : 0);
      G.push([x, y, z]);
    }
  const W = nx + 1,
    at = (i, j) => G[j * W + i];
  const tri = (a, b, c, ao) => {
    g.ao = ao;
    g.triF(a, b, c);
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = at(i, j),
        b = at(i + 1, j),
        c = at(i + 1, j + 1),
        d = at(i, j + 1);
      const t = 0.94 + 0.12 * R();
      g.col = [c0[0] * t, c0[1] * t, c0[2] * t];
      if (R() < 0.5) {
        tri(a, b, c, 1);
        tri(a, c, d, 1);
      } else {
        tri(a, b, d, 1);
        tri(b, c, d, 1);
      }
    }
  g.col = c0;
  const rim = [];
  for (let i = 0; i < nx; i++) rim.push(at(i, 0));
  for (let j = 0; j < ny; j++) rim.push(at(nx, j));
  for (let i = nx; i > 0; i--) rim.push(at(i, ny));
  for (let j = ny; j > 0; j--) rim.push(at(0, j));
  const out = (p) => {
    const sx = hx / (hx - bev),
      sy = hy / (hy - bev);
    return [p[0] * sx, p[1] * sy, p[2] - bev];
  };
  const O = rim.map(out);
  for (let k = 0; k < rim.length; k++) {
    const k2 = (k + 1) % rim.length,
      a = rim[k],
      b = rim[k2],
      A = O[k],
      B = O[k2];
    g.ao = 0.85;
    g.quad(A, B, b, a);
    g.ao = 0.5;
    g.quad([A[0], A[1], -hz], [B[0], B[1], -hz], B, A);
  }
  g.ao = 1;
}

export const buildBoards = xWrap('buildBoards', buildBoards0);
export const doorPlanks = xWrap('doorPlanks', doorPlanks0);
export const rubble = xWrap('rubble', rubble0);
