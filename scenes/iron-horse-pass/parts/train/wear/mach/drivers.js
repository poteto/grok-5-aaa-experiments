import { Geo, xfT, xfS, xfRZ, xfMul } from '../../model/geo.js';
import { MAT } from '../../model/mats.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { LB } from '../../model/locoRig.js';
import { WHEEL, TAG, driverSpec } from '../../model/locoWheel.js';
import { RAIL_C, latheZ } from '../../model/parts.js';
import { castSlab } from '../../model/locoKit.js';
import { BW, BRIN as rIn } from './map.js';
const TAU = Math.PI * 2;
const WT = { bev: 102, wall: 103 };
const heavySpec = (idx, side) => {
  const D = driverSpec(idx, side);
  return { ...D, hub: D.hub + 0.005, boss: D.boss + 0.01, span: D.main ? 2.6 : 2.4, depth: D.main ? 0.34 : 0.32 };
};
const RIN = L.R - WHEEL.tyre - WHEEL.rim;
function weightIn(D, u) {
  const r0 = RIN - D.depth,
    rh = RIN - 0.045,
    a = D.span / 2,
    hx = rh * Math.cos(a),
    c = (rh * rh - r0 * r0) / (2 * (hx - r0)),
    R = r0 - c;
  const b = c * Math.cos(u * a),
    r = b + Math.sqrt(b * b - c * c + R * R),
    e = Math.max(0, (Math.abs(u) - 0.86) / 0.14);
  return r + (RIN + 0.012 - r) * (1 - Math.sqrt(Math.max(0, 1 - e * e)));
}
function weight(g, D) {
  const ac = Math.PI + D.off,
    half = D.span / 2,
    n = g.lod ? 14 : 44,
    rw = rIn + 0.05,
    zW = BW.wz,
    z0 = BW.back;
  const f = 0.04,
    fz = 0.04;
  const ca = Math.cos(ac),
    sa = Math.sin(ac),
    W = (x, y) => [x * ca - y * sa, x * sa + y * ca];
  const st = [],
    P2 = (u) => {
      const a = u * half,
        r = weightIn(D, u);
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * 2 - 1,
      u = Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.4),
      a = u * half,
      [x, y] = P2(u);
    const p = P2(Math.max(-0.999, u - 0.01)),
      q = P2(Math.min(0.999, u + 0.01));
    let nx = -(q[1] - p[1]),
      ny = q[0] - p[0];
    const l = Math.hypot(nx, ny);
    nx /= l;
    ny /= l;
    if (nx * x + ny * y > 0) {
      nx = -nx;
      ny = -ny;
    }
    const ox = Math.cos(a) * rw,
      oy = Math.sin(a) * rw;
    const len = Math.hypot(ox - x, oy - y),
      dx = (ox - x) / len,
      dy = (oy - y) / len,
      c = Math.max(0.5, -(dx * nx + dy * ny));
    const at = (d) => {
      const t = Math.min(len * 0.7, d / c);
      return [x + dx * t, y + dy * t];
    };
    st.push({ x, y, nx, ny, ox, oy, a, at });
  }
  const V = (p, z, nx, ny, nz, w, ao) => {
    g.ao(ao);
    const q = W(p[0], p[1]),
      m = W(nx, ny);
    return g.v([q[0], q[1], z], [m[0], m[1], nz], 0, 0, w);
  };
  const band = (tag, f0, f1) => {
    g.mat[2] = tag;
    const b = g.nv;
    for (const s of st) {
      f0(s);
      f1(s);
    }
    for (let i = 0; i < n; i++) {
      const k = b + i * 2;
      g.quad(k, k + 2, k + 3, k + 1);
    }
  };
  const E = (s) => [s.x, s.y],
    O = (s) => [s.ox, s.oy];
  band(
    WT.wall,
    (s) => V(E(s), z0, s.nx, s.ny, 0.1, 0, 0.35),
    (s) => V(E(s), zW - fz, s.nx, s.ny, 0.15, 0, 0.85),
  );
  const m1 = (s) => s.at(f * 0.35),
    m2 = (s) => s.at(f);
  band(
    WT.bev,
    (s) => V(E(s), zW - fz, s.nx * 0.95, s.ny * 0.95, 0.3, 1, 0.9),
    (s) => V(m1(s), zW - fz * 0.3, s.nx * 0.7, s.ny * 0.7, 0.7, 1, 1),
  );
  band(
    WT.bev,
    (s) => V(m1(s), zW - fz * 0.3, s.nx * 0.7, s.ny * 0.7, 0.7, 1, 1),
    (s) => V(m2(s), zW - 0.006, s.nx * 0.25, s.ny * 0.25, 1, 1, 1),
  );
  const mid = (s) => [(m2(s)[0] + s.ox) / 2, (m2(s)[1] + s.oy) / 2];
  band(
    TAG.weight,
    (s) => V(m2(s), zW - 0.006, s.nx * 0.22, s.ny * 0.22, 1, 0, 1),
    (s) => V(mid(s), zW, 0, 0, 1, 0, 1),
  );
  band(
    TAG.weight,
    (s) => V(mid(s), zW, 0, 0, 1, 0, 1),
    (s) => V(O(s), zW - 0.006, Math.cos(s.a) * 0.18, Math.sin(s.a) * 0.18, 1, 0, 0.85),
  );
  band(
    TAG.weight,
    (s) => V(E(s), z0, 0, 0, -1, 0, 0.4),
    (s) => V(O(s), z0, 0, 0, -1, 0, 0.4),
  );
  band(
    WT.wall,
    (s) => V(O(s), BW.face - 0.01, Math.cos(s.a), Math.sin(s.a), 0.3, 0, 0.8),
    (s) => V(O(s), zW, Math.cos(s.a), Math.sin(s.a), 0.3, 0, 0.9),
  );
  g.mat[2] = WT.wall;
  for (const [s, sg] of [
    [st[0], -1],
    [st[n], 1],
  ]) {
    const nx = -Math.sin(s.a) * sg,
      ny = Math.cos(s.a) * sg;
    const a = V(E(s), z0, nx, ny, 0, 0, 0.4),
      b = V(O(s), z0, nx, ny, 0, 0, 0.4),
      c = V(O(s), zW, nx, ny, 0, 0, 0.9),
      d = V(E(s), zW - fz, nx, ny, 0, 0, 0.9);
    g.quad(a, b, c, d);
  }
  g.mat[2] = WT.wall;
  g.ao(0.7);
  if (!g.lod)
    for (const u of [-0.4, 0, 0.4]) {
      const a = ac + u * half,
        r = (rIn + weightIn(D, u)) / 2 + 0.02;
      g.push(xfT(Math.cos(a) * r, Math.sin(a) * r, 0));
      latheZ(
        g,
        [
          [0.035, zW - 0.004, 1],
          [0.032, zW + 0.003, 1],
          [0, zW + 0.003],
        ],
        16,
      );
      g.pop();
    }
  g.mat[2] = TAG.weight;
  g.ao(1);
}
function spoke(g, a, r0, r1, w0, w1, fil) {
  const ca = Math.cos(a),
    sa = Math.sin(a),
    len = r1 - r0,
    zb = BW.back + 0.005;
  const us = g.lod ? [0, 0.15, 0.85, 1] : [0, 0.05, 0.12, 0.22, 0.35, 0.65, 0.78, 0.88, 0.95, 1];
  const fl = (d) => {
    const k = Math.max(0, 1 - d / fil);
    return fil * (1 - Math.sqrt(Math.max(0, 1 - k * k)));
  };
  const sec = g.lod
    ? [
        [-0.8, 1, -1, 0, 0.3, 0],
        [-1, 0.25, -1, 0.3, 0.7, 0],
        [-0.5, 0, -0.3, 1, 1, 0.5],
        [0.5, 0, 0.3, 1, 1, 0.5],
        [1, 0.25, 1, 0.3, 0.7, 0],
        [0.8, 1, 1, 0, 0.3, 0],
      ]
    : [
        [-0.7, 1, -0.95, -0.3, 0.2, 0],
        [-0.92, 0.55, -1, 0, 0.3, 0],
        [-1, 0.28, -0.97, 0.25, 0.45, 0.1],
        [-0.88, 0.1, -0.7, 0.7, 0.85, 1],
        [-0.55, 0.01, -0.3, 1, 1, 0.5],
        [0, 0, 0, 1, 1, 0],
        [0.55, 0.01, 0.3, 1, 1, 0.5],
        [0.88, 0.1, 0.7, 0.7, 0.85, 1],
        [1, 0.28, 0.97, 0.25, 0.45, 0.1],
        [0.92, 0.55, 1, 0, 0.3, 0],
        [0.7, 1, 0.95, -0.3, 0.2, 0],
      ];
  const b = g.nv,
    m = sec.length;
  for (const u of us) {
    const r = r0 + len * u,
      e = fl(Math.max(0, r - r0 - 0.02)) + fl(Math.max(0, r1 - r - 0.02));
    const hw = Math.min(r * 0.2, (w0 + (w1 - w0) * u) / 2 + e * 0.6),
      zf = BW.spokeF + 0.02 - 0.025 * u + e * 0.35;
    const end = 0.6 + 0.4 * Math.min(1, Math.min(u, 1 - u) * 4);
    for (const [t, d, nt, nz, ao, w] of sec) {
      g.ao(ao * end);
      const tt = t * hw,
        z = zf + (zb - zf) * d;
      g.v([ca * r - sa * tt, sa * r + ca * tt, z], [-sa * nt, ca * nt, nz], 0, 0, w);
    }
  }
  for (let i = 0; i < us.length - 1; i++)
    for (let k = 0; k < m - 1; k++) {
      const q = b + i * m + k;
      g.quad(q, q + 1, q + m + 1, q + m);
    }
}
function centre(g, idx, side) {
  const D = heavySpec(idx, side),
    ac = Math.PI + D.off,
    half = D.span / 2,
    rOut = L.R - WHEEL.tyre;
  g.m(MAT.PAINT, 3, idx * 7 + (side > 0 ? 1 : 2)).tint(0.1, 0.1, 0.1);
  g.mat[2] = TAG.rim;
  g.ao(0.85);
  const zf = BW.face,
    zb = BW.back;
  latheZ(
    g,
    [
      [rOut, zb],
      [rIn + 0.015, zb, 1],
      [rIn, zb + 0.015],
      [rIn, zf - 0.045],
      [rIn + 0.008, zf - 0.02],
      [rIn + 0.026, zf],
      [rOut - 0.012, zf, 1],
      [rOut - 0.004, zf - 0.012, 1],
      [rOut, zf - 0.012],
    ],
    72,
    { rRef: rOut, crease: 60 },
  );
  weight(g, D);
  g.mat[2] = TAG.spoke;
  for (let i = 0; i < BW.spokes; i++) {
    const a = ((i + 0.5) / BW.spokes) * TAU,
      u = Math.atan2(Math.sin(a - ac), Math.cos(a - ac)) / half;
    let r1 = rIn + 0.02;
    if (Math.abs(u) < 1) r1 = Math.min(r1, weightIn(D, u) + 0.05);
    const r0 = D.hub - 0.03,
      len = r1 - r0;
    if (len < 0.04) continue;
    const full = rIn + 0.02 - r0,
      w0 = BW.w0,
      w1 = BW.w1;
    spoke(g, a, r0, r1, w0, w0 + ((w1 - w0) * len) / full, Math.min(0.06, len * 0.3));
  }
  g.mat[2] = TAG.hub;
  g.ao(0.95);
  const cr = L.crank,
    outline = [],
    M = g.lod ? 18 : 48;
  const sdf = (x, y) => {
    const a = Math.hypot(x, y) - D.hub,
      b = Math.hypot(x - cr, y) - D.boss,
      kk = 0.18,
      h = Math.max(kk - Math.abs(a - b), 0) / kk;
    return Math.min(a, b) - (h * h * kk) / 4;
  };
  for (let i = 0; i < M; i++) {
    const th = (i / M) * TAU,
      cx = cr * 0.45,
      dx = Math.cos(th),
      dy = Math.sin(th);
    let lo = 0,
      hi = 0.7;
    for (let j = 0; j < 18; j++) {
      const mid = (lo + hi) / 2;
      if (sdf(cx + dx * mid, dy * mid) < 0) lo = mid;
      else hi = mid;
    }
    outline.push([cx + dx * lo, dy * lo]);
  }
  castSlab(g, outline, zb, BW.hubW, 0.035, { crease: 50 });
  g.push(xfT(cr, 0, 0));
  latheZ(
    g,
    [
      [D.boss * 0.8, BW.hubW - 0.002, 1],
      [D.boss * 0.76, BW.hubW + 0.012, 1],
      [D.pin, BW.hubW + 0.012],
    ],
    24,
  );
  g.pop();
  g.mat[2] = 0;
  g.ao(1);
}
const OLD = new Set([TAG.spoke, TAG.weight, TAG.rim, TAG.hub, WT.bev, WT.wall]);
export function drivers(g) {
  const { M, B } = g,
    I = g.idx.a;
  let n = 0;
  for (let t = 0; t < g.idx.n; t += 3) {
    const i = I[t],
      b = B[i * 2];
    if (b >= 1 && b <= 4 && M[i * 4] === 2 && OLD.has(M[i * 4 + 2])) continue;
    I[n] = i;
    I[n + 1] = I[t + 1];
    I[n + 2] = I[t + 2];
    n += 3;
  }
  g.idx.n = n;
  const f = new Geo(g.lod);
  for (let i = 0; i < 4; i++) {
    f.setBone(LB.drivers[i]);
    for (const side of [1, -1])
      f.with(side > 0 ? xfT(0, 0, RAIL_C) : xfMul(xfT(0, 0, -RAIL_C), xfMul(xfS(1, 1, -1), xfRZ(Math.PI / 2))), () =>
        centre(f, i, side),
      );
  }
  g.append(f);
}
