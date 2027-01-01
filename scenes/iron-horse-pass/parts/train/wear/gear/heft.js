import { Geo, xfT, xfS, xfRZ, xfMul } from '../../model/geo.js';
import { MAT } from '../../model/mats.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { LB, SB, gear } from '../../model/locoRig.js';
import { WHEEL, TAG } from '../../model/locoWheel.js';
import { RAIL_C, latheZ, hull2 } from '../../model/parts.js';
import { castSlab, loft, nut, oilCup, steel } from '../../model/locoKit.js';
import { K } from '../../hero/locoMap.js';
import { HEFT, WT, weightIn, ROD, heavySpec } from './map.js';
const TAU = Math.PI * 2;
const rIn = L.R - WHEEL.tyre - WHEEL.rim;
function slab(g, Q, z0, z1, f, o = {}) {
  let A = 0;
  for (let i = 0; i < Q.length; i++) {
    const p = Q[i],
      q = Q[(i + 1) % Q.length];
    A += p[0] * q[1] - q[0] * p[1];
  }
  if (A < 0) Q = Q.slice().reverse();
  const n = Q.length,
    en = Q.map((a, i) => {
      const b = Q[(i + 1) % n],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      return [dy / l, -dx / l];
    });
  const vn = Q.map((_, i) => {
    const a = en[(i + n - 1) % n],
      b = en[i],
      x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  });
  for (const k of [0, n - 1]) vn[k] = [0, Math.sign(Q[k][1])];
  const inset = Q.map((p, i) => {
    const a = en[i === n - 1 ? i - 1 : i],
      c = Math.max(0.6, vn[i][0] * a[0] + vn[i][1] * a[1]);
    return [p[0] - (vn[i][0] * f) / c, p[1] - (vn[i][1] * f) / c];
  });
  const fz = o.fz ?? f,
    back = o.back ? f : 0;
  const strip = (P0, za, P1, zb, w0, w1, wear, tag) => {
    const t0 = g.mat[2];
    if (tag !== undefined) g.mat[2] = tag;
    const b = g.nv;
    for (let i = 0; i <= n; i++) {
      const k = i % n,
        m = vn[k];
      g.v([P0[k][0], P0[k][1], za], [m[0] * w0[0], m[1] * w0[0], w0[1]], 0, 0, wear);
      g.v([P1[k][0], P1[k][1], zb], [m[0] * w1[0], m[1] * w1[0], w1[1]], 1, 0, wear);
    }
    for (let i = 0; i < n - 1; i++) {
      const k = b + i * 2;
      g.quad(k, k + 2, k + 3, k + 1);
    }
    g.mat[2] = t0;
  };
  const sm = o.soft ?? 0.25;
  if (back) strip(inset, z0, Q, z0 + fz, [0.7 - sm, -0.7 - sm], [0.7 + sm, -0.7 + sm], 1, o.tag);
  strip(Q, z0 + (back ? fz : 0), Q, z1 - fz, [1, 0], [1, 0], 0, o.wall);
  strip(Q, z1 - fz, inset, z1, [0.7 + sm, 0.7 - sm], [0.7 - sm, 0.7 + sm], 1, o.tag);
  return inset;
}
function weight(g, D) {
  const ac = Math.PI + D.off,
    half = D.span / 2,
    n = g.lod ? 14 : 40,
    rw = rIn + 0.03,
    zW = WHEEL.face + 0.026,
    z0 = WHEEL.back - 0.004;
  const f = 0.03,
    fz = 0.026;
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
      u = Math.sign(s) * (1 - (1 - Math.abs(s)) ** 1.5),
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
    const ao = a,
      ox = Math.cos(ao) * rw,
      oy = Math.sin(ao) * rw;
    const len = Math.hypot(ox - x, oy - y),
      dx = (ox - x) / len,
      dy = (oy - y) / len;
    const d = Math.min(len * 0.6, f / Math.max(0.5, -(dx * nx + dy * ny)));
    st.push({ x, y, nx, ny, ox, oy, a: ao, ix: x + dx * d, iy: y + dy * d });
  }
  const V = (x, y, z, nx, ny, nz, w, ao) => {
    g.ao(ao);
    const p = W(x, y),
      q = W(nx, ny);
    return g.v([p[0], p[1], z], [q[0], q[1], nz], 0, 0, w);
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
  band(
    WT.wall,
    (s) => V(s.x, s.y, z0, s.nx, s.ny, 0.2, 0, 0.5),
    (s) => V(s.x, s.y, zW - fz, s.nx, s.ny, 0.2, 0, 0.9),
  );
  band(
    WT.bev,
    (s) => V(s.x, s.y, zW - fz, s.nx * 0.7, s.ny * 0.7, 0.7, 1, 0.95),
    (s) => V(s.ix, s.iy, zW, s.nx * 0.45, s.ny * 0.45, 0.9, 1, 1),
  );
  band(
    TAG.weight,
    (s) => V(s.ix, s.iy, zW, 0, 0, 1, 0, 1),
    (s) => V(s.ox, s.oy, zW, 0, 0, 1, 0, 1),
  );
  band(
    TAG.weight,
    (s) => V(s.x, s.y, z0, 0, 0, -1, 0, 0.5),
    (s) => V(s.ox, s.oy, z0, 0, 0, -1, 0, 0.5),
  );
  band(
    WT.wall,
    (s) => V(s.ox, s.oy, WHEEL.face - 0.01, Math.cos(s.a), Math.sin(s.a), 0.3, 0, 0.8),
    (s) => V(s.ox, s.oy, zW, Math.cos(s.a), Math.sin(s.a), 0.3, 0, 0.9),
  );
  g.mat[2] = WT.wall;
  for (const [s, sg] of [
    [st[0], -1],
    [st[n], 1],
  ]) {
    const nx = -Math.sin(s.a) * sg,
      ny = Math.cos(s.a) * sg;
    const a = V(s.x, s.y, z0, nx, ny, 0, 0, 0.5),
      b = V(s.ox, s.oy, z0, nx, ny, 0, 0, 0.5),
      c = V(s.ox, s.oy, zW, nx, ny, 0, 0, 0.9),
      d = V(s.ix, s.iy, zW, nx, ny, 0, 0, 0.9),
      e = V(s.x, s.y, zW - fz, nx, ny, 0, 0, 0.9);
    g.quad(a, b, c, d);
    g.tri(a, d, e);
  }
  g.mat[2] = TAG.weight;
  g.ao(1);
  if (!g.lod)
    for (const u of [-0.45, 0, 0.45]) {
      const a = ac + u * half,
        r = (rIn + weightIn(D, u)) / 2 + 0.03;
      g.push(xfT(Math.cos(a) * r, Math.sin(a) * r, 0));
      latheZ(
        g,
        [
          [0.036, zW - 0.002, 1],
          [0.032, zW + 0.004, 1],
          [0, zW + 0.004],
        ],
        14,
      );
      g.pop();
    }
}
function widen(g, i0, n) {
  const P = g.P,
    N = g.N;
  let x = 0,
    y = 0;
  for (let i = i0; i < i0 + n; i++) {
    x += P[i * 3];
    y += P[i * 3 + 1];
  }
  const a = Math.atan2(y, x),
    ca = Math.cos(a),
    sa = Math.sin(a);
  for (let i = i0; i < i0 + n; i++) {
    const o = i * 3,
      r = P[o] * ca + P[o + 1] * sa,
      t = (-P[o] * sa + P[o + 1] * ca) * HEFT.spoke;
    P[o] = ca * r - sa * t;
    P[o + 1] = sa * r + ca * t;
    const nr = N[o] * ca + N[o + 1] * sa,
      nt = (-N[o] * sa + N[o + 1] * ca) / HEFT.spoke,
      l = Math.hypot(nr, nt, N[o + 2]) || 1;
    N[o] = (ca * nr - sa * nt) / l;
    N[o + 1] = (sa * nr + ca * nt) / l;
    N[o + 2] /= l;
  }
}
function centre(g, idx, side) {
  const D = heavySpec(idx, side);
  g.m(MAT.PAINT, 3, idx * 7 + (side > 0 ? 1 : 2)).tint(0.1, 0.1, 0.1);
  weight(g, D);
  g.mat[2] = 0;
  g.ao(1);
}
function shank(g, x0, x1, h0, h1, w, fl, dep, e0m, e1m) {
  const Lx = x1 - x0,
    c = 0.014,
    e0 = e0m / Lx,
    e1 = 1 - e1m / Lx,
    rr = ((h0 + h1) / 2 - fl) / Lx;
  const ts = g.lod
    ? [0, e0, e0 + rr, e1 - rr, e1, 1]
    : [
        0,
        e0,
        e0 + rr * 0.15,
        e0 + rr * 0.4,
        e0 + rr * 0.7,
        e0 + rr,
        0.5,
        e1 - rr,
        e1 - rr * 0.7,
        e1 - rr * 0.4,
        e1 - rr * 0.15,
        e1,
        1,
      ];
  const open = (t) => {
    const d = Math.min(t - e0, e1 - t) / rr;
    return d <= 0 ? 0 : d >= 1 ? 1 : Math.sqrt(1 - (1 - d) ** 2);
  };
  const secs = ts.map((t) => {
    const x = x0 + Lx * t,
      h = h0 + (h1 - h0) * t,
      q = open(t),
      yi = Math.max(0.004, (h - fl) * (0.2 + 0.8 * q)),
      d = dep * Math.min(1, q * 1.6) + 0.0004,
      b = 0.008 * q + 0.0003;
    const half = [
      [w - c, -h],
      [w, -h + c],
      [w, -yi - b],
      [w - b, -yi],
      [w - d, -yi + 0.004 * q],
      [w - d, yi - 0.004 * q],
      [w - b, yi],
      [w, yi + b],
      [w, h - c],
      [w - c, h],
    ];
    return [
      ...half,
      ...half
        .slice()
        .reverse()
        .map((p) => [-p[0], p[1]]),
    ].map((p) => [x, p[1], p[0]]);
  });
  const kind = [K.edge, 0, K.edge, K.web, K.web, K.web, K.edge, 0, K.edge];
  const kk = (k) => (k < 9 ? kind[k] : k === 9 || k === 19 ? 0 : kind[18 - k]);
  g.m(MAT.STEEL, 0);
  loft(g, secs, {
    cls: (k) => {
      const q = kk(k);
      g.mat[1] = q === K.web ? 5 : 0;
      g.mat[2] = q;
      g.ao(q === K.web ? 0.72 : q ? 0.88 : 0.95);
    },
    wear: (k) => (kk(k) === K.edge ? 1 : 0),
    hard: () => true,
  });
  g.mat[1] = 0;
  g.mat[2] = 0;
  g.ao(0.9);
}
function eyeOutline(R, h, fr, ext, n) {
  const cy = h + fr,
    cx = Math.sqrt((R + fr) ** 2 - cy * cy),
    a0 = Math.atan2(cy, cx),
    top = [];
  const m = Math.max(2, n >> 2);
  top.push([cx + ext, h]);
  for (let i = 0; i <= m; i++) {
    const a = -Math.PI / 2 - ((Math.PI / 2 - a0) * i) / m;
    top.push([cx + Math.cos(a) * fr, cy + Math.sin(a) * fr]);
  }
  for (let i = 1; i <= n; i++) {
    const a = a0 + ((Math.PI - a0) * i) / n;
    top.push([Math.cos(a) * R, Math.sin(a) * R]);
  }
  return [
    ...top,
    ...top
      .slice(0, -1)
      .reverse()
      .map((p) => [p[0], -p[1]]),
  ];
}
function eye(g, x, R, ri, h, w, dir, o = {}) {
  g.push(xfMul(xfT(x, 0, 0), xfS(dir, 1, 1)));
  const Q = eyeOutline(R, h, o.fr ?? 0.12, o.ext ?? 0.06, g.lod ? 6 : 14),
    f = 0.015;
  steel(g, 3);
  g.ao(0.95);
  const I = slab(g, Q, -w, w, f, { back: true, tag: K.edge, soft: 0.2 });
  for (const s of [1, -1]) {
    const c = g.v([R * 0.2, 0, s * w], [0, 0, s], 0, 0, 0),
      b = g.nv;
    for (const p of I) g.v([p[0], p[1], s * w], [0, 0, s], 0, 0, 0);
    for (let i = 0; i < I.length; i++) g.tri(c, b + i, b + ((i + 1) % I.length));
  }
  const rb = ri + (R - ri) * 0.55,
    k = o.k ?? 0.01;
  for (const s of [1, -1])
    g.with(xfS(1, 1, s), () => {
      steel(g, 3, K.machined);
      g.ao(1);
      latheZ(
        g,
        [
          [rb + 0.008, w - 0.002, 1],
          [rb, w + k, 1, 1],
          [ri, w + k],
        ],
        32,
      );
      g.m(MAT.BRASS, 1);
      latheZ(
        g,
        [
          [ri + 0.014, w + k + 0.001],
          [ri * 0.85, w + k + 0.002],
        ],
        28,
      );
    });
  if (o.cup) oilCup(g, [0, R - 0.012, 0], o.cup);
  else if (!g.lod) {
    steel(g, 1, K.key);
    g.ao(0.7);
    g.at(0, R - 0.008, 0, () =>
      g.lathe(
        [
          [0.034, -0.005],
          [0.034, 0.03, 1, 1],
          [0.026, 0.038, 1],
          [0, 0.038],
        ],
        6,
        { minSeg: 6, crease: 20 },
      ),
    );
  }
  g.mat[2] = 0;
  g.ao(0.9);
  g.pop();
}
function coupling(g, k) {
  const len = L.pitch,
    C = ROD.cpl,
    R0 = k === 2 ? C.Rb : C.R,
    R1 = k === 1 ? C.Rb : C.R,
    ri0 = k === 2 ? 0.095 : 0.078,
    ri1 = k === 1 ? 0.095 : 0.078;
  const w = 0.044,
    h = C.h,
    kn = k !== 2 ? 0.4 : 0;
  shank(g, kn || R0, len - R1, h, h, w, C.fl, 0.027, kn ? 0.17 : C.e - R0, C.e - R1);
  eye(g, 0, R0, ri0, h + 0.001, w + 0.002, 1, { cup: kn ? 0.03 : 0 });
  eye(g, len, R1, ri1, h + 0.001, w + 0.002, -1);
  if (kn) {
    steel(g, 3);
    g.ao(0.9);
    const fork = hull2(
      [
        [R0 * 0.5, 0, R0 * 0.78],
        [kn, 0, h + 0.022],
      ],
      g.lod ? 8 : 16,
    );
    for (const s of [1, -1]) g.with(xfS(1, 1, s), () => castSlab(g, fork, 0.012, w + 0.01, 0.014, { steps: 1 }));
    g.extrude(fork, -0.014, 0.014, 0);
    steel(g, 1, K.key);
    g.ao(0.75);
    for (const s of [1, -1])
      g.with(xfMul(xfT(kn, 0, 0), xfS(1, 1, s)), () => {
        latheZ(
          g,
          [
            [0.075, w + 0.008, 1],
            [0.075, w + 0.018, 1, 1],
            [0.05, w + 0.02],
          ],
          20,
        );
        latheZ(
          g,
          [
            [0.05, w + 0.018, 1],
            [0.05, w + 0.042, 1, 1],
            [0.04, w + 0.05, 1],
            [0, w + 0.05],
          ],
          6,
          { crease: 20, minSeg: 6 },
        );
      });
  }
  g.mat[2] = 0;
}
function main(g, len) {
  const M = ROD.main,
    w = 0.052;
  shank(g, M.x0, len - 0.08, M.h0, M.h1, w, M.fl, 0.032, M.e0 - M.x0, M.e1 - 0.08);
  eye(g, 0, M.R, 0.1, M.h0 + 0.001, w + 0.003, 1, { fr: 0.2, ext: 0.14, k: 0.012, cup: 0.036 });
  steel(g, 1, K.key);
  g.ao(0.8);
  for (const s of [1, -1]) for (const y of [-0.1, 0.1]) nut(g, [0.25, y, s * (w + 0.003)], [0, 0, s], 0.024);
  g.mat[2] = 0;
}
export function heft(g) {
  const G = gear().g,
    P = g.P,
    N = g.N,
    M = g.M,
    b0 = LB.side(0),
    drop = new Uint8Array(g.nv),
    a2 = {};
  for (let i = 0; i < g.nv; i++) {
    const b = g.B[i * 2];
    if (b < 1 || b > 34) continue;
    const o = i * 3,
      m = M[i * 4],
      sub = M[i * 4 + 1],
      tg = M[i * 4 + 2];
    if (b <= 4) {
      if (m !== 2) continue;
      if (tg === TAG.weight) drop[i] = 1;
      else if (tg === TAG.spoke) {
        let e = i;
        while (e < g.nv && M[e * 4] === 2 && M[e * 4 + 2] === TAG.spoke) e++;
        const n = (e - i) / WHEEL.spokes;
        if (Number.isInteger(n)) for (let s = 0; s < WHEEL.spokes; s++) widen(g, i + s * n, n);
        i = e - 1;
      }
      continue;
    }
    if (b < b0) continue;
    const k = (b - b0) % 14;
    if (k <= 3) {
      if (m === 3) a2[b] = g.A2[i * 2];
      if (k < 3 || P[o] < G.L - 0.2) drop[i] = 1;
      continue;
    }
    if (m !== 3) continue;
    if (sub === 5 && k !== SB.xhead && Math.abs(N[o + 2]) > 0.8) {
      N[o] = 0;
      N[o + 1] = 0;
      N[o + 2] = Math.sign(N[o + 2]);
    }
    if ((k === SB.ecc || k === SB.union) && (sub === 4 || sub === 5)) P[o + 1] *= HEFT.link;
    else if (k === SB.lever && (sub === 4 || sub === 5) && P[o + 1] < -G.a - 0.05) P[o] *= HEFT.link;
  }
  const I = g.idx.a;
  let n = 0;
  for (let t = 0; t < g.idx.n; t += 3) {
    if (drop[I[t]]) continue;
    I[n] = I[t];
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
  for (const s of [0, 1]) {
    const on = (k, z, fn) => {
      const b = LB.side(s) + k,
        v0 = f.nv;
      f.setBone(b);
      f.mat[3] = 40;
      f.ao(0.9);
      f.with(xfT(0, 0, s ? -z : z), fn);
      for (let i = v0; i < f.nv; i++) if (f.M[i * 4] === 3) f.A2[i * 2] = a2[b] || 0;
    };
    for (let k = 0; k < 3; k++) on(k, L.zCpl, () => coupling(f, k));
    on(SB.main, L.zMain, () => main(f, G.L));
  }
  g.append(f);
}
