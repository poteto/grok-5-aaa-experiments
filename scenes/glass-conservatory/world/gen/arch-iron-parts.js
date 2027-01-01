import { X, sub, scale, madd, dot, cross, norm, mix3 } from './kit.js';
import { clamp, hash, noise } from '../layout.js';
import * as G from './arch-iron-geo.js';
const {
  PI,
  TAU,
  PAINT,
  section,
  mirrorP,
  rectS,
  boxS,
  circS,
  swapS,
  iSec,
  bulbT,
  sweepS,
  beamS,
  rodS,
  cube,
  spin,
  spinAt,
  spinAx,
  nut,
  pipeS,
  cb,
  ring,
  arc,
  boss,
} = G;
import { proto } from './arch-iron-cast.js';

export const ZS = [0, 0, 1];

export const TBAR = section(
  [
    [0.009, -0.042],
    [0.019, -0.008],
    [0, 0.014],
    [-0.019, -0.008],
    [-0.009, -0.042],
  ],
  -0.2,
);
export const TCHEAP = section(
  [
    [0.009, -0.038],
    [0.019, -0.004],
    [0, 0.012],
    [-0.019, -0.004],
    [-0.009, -0.038],
  ],
  -0.1,
);

export const TB_IN = swapS(TBAR, -1),
  TC_IN = swapS(TCHEAP, -1);
export const fsec = (w, d, off = 0, soft = false) => rectS(d / 2, -w / 2, w / 2, off, soft);

export const vbar = (m, F, u, y0, y1, sec = TB_IN, d = 0, step = 0, cap = false) => {
  if (y1 - y0 > 0.02) beamS(m, F.p(u, y0, d), F.p(u, y1, d), sec, F.N, { step, cap });
};
export const hbar = (m, F, u0, u1, y, sec, d = 0, step = 0, cap = false) => {
  if (u1 - u0 > 0.02) beamS(m, F.p(u0, y, d), F.p(u1, y, d), sec, F.N, { step, cap });
};
export function roofPath(Cv, a, b, z, maxL = 1.3, maxA = 0.085, off = 0) {
  return Cv.stations(Math.min(a, b), Math.max(a, b), maxL, maxA).map((s) => Cv.p3(s, z, off));
}
export function along(m, Cv, s, z0, z1, sec, o = {}) {
  const q = Cv.at(s),
    T = [0, 0, 1],
    U = [q[2], q[3], 0],
    pts = G.stations([q[0], q[1], z0], [q[0], q[1], z1], o.step ?? 3);
  sweepS(m, pts, sec, null, { ...o, T: pts.map(() => T), U: pts.map(() => U) });
}

export function extZ(m, sec, z0, z1, step = 3, cap = true, x = 0, y = 0) {
  const pts = G.stations([x, y, Math.min(z0, z1)], [x, y, Math.max(z0, z1)], step);
  sweepS(m, pts, sec, null, { cap, T: pts.map(() => ZS), U: pts.map(() => [0, 1, 0]) });
}

export function roofXF(Cv, s, z, off = 0) {
  const q = Cv.at(s),
    U = [q[2], q[3], 0];
  return X.basis(ZS, U, cross(ZS, U), Cv.p3(s, z, off));
}

export const dirty = (id, p, q, w = 0) =>
  0.65 * noise(q * 0.9, w * 0.6, 31) + 0.35 * hash(id, 11, 77) > 0.97 - p * 1.05 ? 2 : 0;

export function roofPanes(G_, Cv, za, zb, sLow, sHigh, target, kindAt, lo = 3) {
  const Lh = Math.abs(sHigh - sLow),
    dir = Math.sign(sHigh - sLow),
    n = Math.max(1, Math.round(Lh / target)),
    ph = Lh / n,
    ins = 0.006;
  for (let i = 0; i < n; i++) {
    const a = sLow + dir * i * ph,
      rows = [],
      q0 = Cv.at(a),
      q1 = Cv.at(a + dir * ph);
    const ang = Math.acos(clamp(q0[2] * q1[2] + q0[3] * q1[3], -1, 1)),
      k = clamp(Math.ceil(ang / 0.06), lo, 8);
    for (let j = 0; j <= k; j++) {
      const v = (ph * j) / k,
        q = Cv.at(a + dir * v);
      rows.push({ a: [q[0], q[1], za + ins], b: [q[0], q[1], zb - ins], n: [-q[2], -q[3], 0], v });
    }
    G_.pane(rows, zb - za - 2 * ins, kindAt(i, n));
  }
}

export function vPanes(G_, F, u0, u1, y0, y1a, y1b, target, pd = 0.05, d = 0, kind = -1) {
  const mean = (y1a + y1b) / 2 - y0;
  if (mean < 0.03) return;
  const n = Math.max(1, Math.round(mean / target)),
    ph = mean / n;
  for (let i = 0; i < n; i++) {
    const a = y0 + i * ph,
      last = i === n - 1 || a + ph > Math.min(y1a, y1b) - 0.2;
    G_.flat(
      F,
      u0 + 0.006,
      u1 - 0.006,
      a,
      last ? Math.max(a, y1a) : a + ph,
      last ? Math.max(a, y1b) : a + ph,
      d,
      kind >= 0 ? kind : dirty(G_.i, (i === 0 ? 0.06 + pd : 0.04) + pd, u0 + F.O[0] * 3 + F.O[2] * 5, a),
    );
    if (last) break;
  }
}

export function gutter(m, x, y, z0, z1, k = 1) {
  m.paint(m.base, 0.05, 0.45, 0.5, 0.6);
  const o = [
    [0, 0],
    [0.16, 0],
    [0.175, 0.04],
    [0.21, 0.085],
    [0.25, 0.13],
    [0.27, 0.16],
    [0.27, 0.185],
    [0.245, 0.185],
    [0.15, 0.04, 0.7],
    [0.02, 0.04, 0.7],
    [0.02, 0.2],
    [0, 0.2],
  ].map((p) => [p[0] * k, p[1] * k, p[2]]);
  extZ(m, section(o, 0.6), z0, z1, 1.5, true, x, y);
  const J = section(
    [
      [0, -0.012],
      [0.17, -0.012],
      [0.19, 0.04],
      [0.26, 0.125],
      [0.282, 0.16],
      [0.282, 0.19],
      [0.27, 0.19],
      [0.26, 0.16],
      [0.16, 0],
      [0, 0],
    ].map((p) => [p[0] * k, p[1] * k]),
    0.4,
  );
  for (let z = Math.min(z0, z1) + 1.1; z < Math.max(z0, z1) - 0.4; z += 1.83) {
    m.paint(m.base, 0.08, 0.6, 0.7, 0.4);
    extZ(m, J, z - 0.03, z + 0.03, 0, true, x, y);
  }
}
export function downpipe(m, x, top, z, xa, xb, base = 0.8, ornate = true) {
  m.paint(m.base, 0.06, 0.4, 0.3, 0.15);
  const r = 0.045;
  const hx = x;
  const hy = top - 0.26;
  spinAt(
    m,
    [hx, hy, z],
    [
      [0, 0],
      [r, 0],
      [0.06, 0.04],
      [0.1, 0.14],
      [0.105, 0.2],
      [0.118, 0.21],
      [0.118, 0.25],
      [0.09, 0.25],
      [0.05, 0.2],
    ],
    12,
    ornate ? { mod: (a, i) => (i === 3 ? 1 + 0.06 * Math.cos(a * 6) : 1) } : {},
  );
  m.wet = 0.1;
  const pts = [
    [x, hy + 0.02, z],
    [x, hy - 0.06, z],
    [xa + 0.04, hy - 0.22, z],
    [xa + 0.04, base + 0.35, z],
    [xb, base + 0.1, z],
    [xb + 0.02, base, z],
    [xb + 0.02, 0.06, z],
    [xb + 0.06, -0.01, z],
    [xb + 0.13, -0.04, z],
  ];
  pipeS(m, pts, r, 10, true);
  for (let y = hy - 0.5; y > base + 0.5; y -= 1.1) {
    spinAt(
      m,
      [xa + 0.04, y, z],
      [
        [r, 0],
        [r + 0.013, 0.01],
        [r + 0.013, 0.06],
        [r, 0.07],
      ],
      10,
    );
    cube(m, [xa - 0.01, y + 0.035, z], [0.08, 0.04, 0.2]);
  }
  return [xb + 0.13, -0.04, z];
}

export const clevis = (k = 1) =>
  proto('clevis' + k, (q) => {
    q.joint = 0.3;
    q.wear = 0.5;
    for (const s of [-1, 1])
      G.plate(q, [...arc(0, 0, 0.045 * k, PI / 2, PI * 1.5, 6), [0.1 * k, -0.026 * k], [0.1 * k, 0.026 * k]], 0.014, {
        z: s * 0.03 * k,
      });
    spinAx(
      q,
      [0.08 * k, 0, 0],
      [1, 0, 0],
      [
        [0, 0],
        [0.036 * k, 0],
        [0.034 * k, 0.05 * k],
        [0.02 * k, 0.1 * k],
      ],
      8,
    );
    spinAx(
      q,
      [0, 0, 0],
      [0, 0, 1],
      [
        [0, -0.05 * k],
        [0.028 * k, -0.05 * k],
        [0.028 * k, -0.036 * k],
        [0.016 * k, -0.036 * k],
        [0.016 * k, 0.036 * k],
        [0.028 * k, 0.036 * k],
        [0.028 * k, 0.05 * k],
        [0, 0.05 * k],
      ],
      8,
    );
    G.plate(q, [...arc(0, 0, 0.05 * k, -PI / 2, PI / 2, 6), [-0.16 * k, 0.08 * k], [-0.16 * k, -0.08 * k]], 0.04 * k);
  });
export const turnbuckle = (k = 1) =>
  proto('tb' + k, (q) => {
    q.wear = 0.5;
    const h = 0.24 * k;
    for (const s of [-1, 1]) {
      cb(
        q,
        G.bez([-h, s * 0.025 * k], [-h * 0.6, s * 0.06 * k], [h * 0.6, s * 0.06 * k], [h, s * 0.025 * k], 8),
        0.022 * k,
        0.024 * k,
        { k: 6 },
      );
      spinAx(
        q,
        [s * (h - 0.03 * k), 0, 0],
        [s, 0, 0],
        [
          [0, 0],
          [0.034 * k, 0],
          [0.036 * k, 0.06 * k],
          [0.028 * k, 0.08 * k],
          [0, 0.08 * k],
        ],
        8,
      );
      spinAx(
        q,
        [s * (h + 0.07 * k), 0, 0],
        [s, 0, 0],
        [
          [0, 0],
          [0.03 * k, 0],
          [0.03 * k, 0.025 * k],
          [0, 0.025 * k],
        ],
        6,
      );
    }
  });
export function tieRod(m, a, b, o = {}) {
  const T = norm(sub(b, a)),
    k = o.k ?? 1,
    r = o.r ?? 0.016;
  let N = norm(cross(T, o.up || [0, 1, 0]));
  if (o.N) N = norm(madd(o.N, T, -dot(o.N, T)));
  const V = cross(N, T);
  rodS(m, madd(a, T, 0.12 * k), madd(madd(b, T, -0.12 * k), T, 0), r, 6, { step: 4 });
  m.put(clevis(k), X.basis(T, V, N, a));
  m.put(clevis(k), X.basis(scale(T, -1), V, scale(N, -1), b));
  m.put(turnbuckle(k), X.basis(T, V, N, mix3(a, b, o.at ?? 0.5)));
}

export const gear = (R, teeth, t = 0.03, spokes = 0) =>
  proto(`gear${R},${teeth},${t}`, (q) => {
    q.wear = 0.55;
    const ri = R * (spokes ? 0.72 : 0.0),
      depth = Math.max(0.01, ((TAU * R) / teeth) * 0.4),
      out = [];
    for (let i = 0; i < teeth; i++)
      for (const [f, d] of [
        [0, depth],
        [0.3, 0],
        [0.6, 0],
        [0.9, depth],
      ]) {
        const a = ((i + f) / teeth) * TAU;
        out.push([Math.cos(a) * (R - d), Math.sin(a) * (R - d), a]);
      }
    const n = out.length,
      inn = spokes ? ri : R * 0.2,
      h = t / 2;
    const F = [],
      B = [],
      E = [],
      base = q.n;
    for (const [x, y, a] of out) {
      const c = Math.cos(a),
        s = Math.sin(a);
      F.push([q.V([x, y, h], [0, 0, 1], x, y, 0.4), q.V([c * inn, s * inn, h], [0, 0, 1], c * inn, s * inn, 0.1)]);
      B.push([q.V([x, y, -h], [0, 0, -1], x, y, 0.4), q.V([c * inn, s * inn, -h], [0, 0, -1], c * inn, s * inn, 0.1)]);
      E.push([q.V([x, y, h], [c, s, 0], 0, a * R, 0.6), q.V([x, y, -h], [c, s, 0], t, a * R, 0.6)]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      q.F4(F[i][0], F[j][0], F[j][1], F[i][1]);
      q.F4(B[i][0], B[j][0], B[j][1], B[i][1]);
      q.F4(E[i][0], E[j][0], E[j][1], E[i][1]);
    }
    if (spokes) {
      ring(q, 0, 0, ri, 0.02, t, 20);
      for (let s = 0; s < spokes; s++) {
        const a = (s / spokes) * TAU;
        cb(
          q,
          G.bez(
            [0, 0],
            [R * 0.4 * Math.cos(a), R * 0.4 * Math.sin(a)],
            [R * 0.5 * Math.cos(a + 0.4), R * 0.5 * Math.sin(a + 0.4)],
            [ri * Math.cos(a + 0.3), ri * Math.sin(a + 0.3)],
            5,
          ),
          0.026,
          t * 0.8,
        );
      }
    }
    spinAx(
      q,
      [0, 0, 0],
      [0, 0, 1],
      [
        [0, -h * 1.8],
        [0.03, -h * 1.8],
        [0.03, h * 1.8],
        [0, h * 1.8],
      ],
      8,
    );
  });

export function rack(m, P, pitch = 0.035, w = 0.03, t = 0.02, side = 1) {
  cb(m, P, w, t, { cap: true, k: 4 });
  const n = Math.floor(G.plen(P) / pitch),
    Q = G.resamp(P, n);
  for (let i = 1; i < n; i++) {
    const a = Q[i - 1],
      b = Q[i + 1],
      l = G.d2(a, b),
      nx = (-(b[1] - a[1]) / l) * side,
      ny = ((b[0] - a[0]) / l) * side,
      c = Q[i],
      o = w / 2 + 0.004;
    cb(
      m,
      [
        [c[0] + nx * (o - 0.01), c[1] + ny * (o - 0.01)],
        [c[0] + nx * (o + 0.01), c[1] + ny * (o + 0.01)],
      ],
      0.018,
      t,
    );
  }
}
export const handwheel = (r = 0.16) =>
  proto('hw' + r, (q) => {
    q.wear = 1.0;
    ring(q, 0, 0, r, 0.026, 0.026, 28, { k: 6 });
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      cb(
        q,
        G.bez(
          [0, 0],
          [r * 0.5 * Math.cos(a - 0.3), r * 0.5 * Math.sin(a - 0.3)],
          [r * 0.6 * Math.cos(a + 0.3), r * 0.6 * Math.sin(a + 0.3)],
          [r * Math.cos(a), r * Math.sin(a)],
          6,
        ),
        0.02,
        0.018,
      );
    }
    boss(q, 0, 0, 0.035, 0.03, 10);
    spinAx(
      q,
      [r, 0, 0],
      [0, 0, 1],
      [
        [0.012, 0],
        [0.012, 0.03],
        [0.017, 0.06],
        [0.015, 0.11],
        [0, 0.12],
      ],
      8,
    );
  });
