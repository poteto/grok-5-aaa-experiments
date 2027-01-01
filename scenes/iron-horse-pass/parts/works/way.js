import { MAT, SHAPE, CL, rng, nrm, cross, sub, add, mul, mad, dot, clamp, UP } from './kit.js';
import { RAIL_H, RAIL_C, RAIL_LEN, JOINT_PHASE, TIE_TOP, PLATE } from './dims.js';
import { seen, CROSS } from './site.js';
import { timberLib } from './timber.js';
export const WAY = { PLATE: 300, SPIKE: 301, BAR: 302, STONE: 303, NSTONE: 3 };
export const RAIL_FINE = [
  [63.5, 0],
  [63.5, 6],
  [62, 7.8],
  [40, 13],
  [20, 18],
  [13, 20.5],
  [9.5, 24],
  [8, 29],
  [7.2, 55],
  [7.2, 80],
  [8.5, 86],
  [12, 90],
  [20, 92],
  [29, 94],
  [31.5, 96.5],
  [31.8, 100],
  [31.6, 112],
  [30.8, 117.5],
  [28.5, 121.8],
  [24.5, 124.8],
  [18, 126.3],
  [9, 126.9],
  [0, 127],
].map(([x, y]) => [x / 1000, y / 1000]);
class Tm {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(p, n, sb = 0, e = 0) {
    this.v.push(p[0], p[1], p[2], 0, n[0], n[1], n[2], 0, 2, sb, e, 0, 0, 0, 0, 0);
    return this.n++;
  }
  face(P, c, sb = 0, e = 0) {
    let n = nrm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    const m = mul(P.reduce(add), 1 / P.length);
    if (dot(n, sub(m, c)) < 0) {
      P = P.slice().reverse();
      n = mul(n, -1);
    }
    const k = P.map((p) => this.vert(p, n, sb, e));
    for (let i = 1; i + 1 < k.length; i++) this.i.push(k[0], k[i], k[i + 1]);
  }
  prism(O, z0, z1, sb = 0) {
    const c = [O.reduce((s, p) => s + p[0], 0) / O.length, O.reduce((s, p) => s + p[1], 0) / O.length, (z0 + z1) / 2];
    for (let i = 0; i < O.length; i++) {
      const a = O[i],
        b = O[(i + 1) % O.length];
      this.face(
        [
          [a[0], a[1], z0],
          [b[0], b[1], z0],
          [b[0], b[1], z1],
          [a[0], a[1], z1],
        ],
        c,
        sb,
      );
    }
    this.face(
      O.map((p) => [p[0], p[1], z0]),
      c,
      sb,
    );
    this.face(
      O.map((p) => [p[0], p[1], z1]),
      c,
      sb,
    );
    return this;
  }
}
const boxT = (t, x0, x1, y0, y1, z0, z1, sb) =>
  t.prism(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    z0,
    z1,
    sb,
  );
function plate(fine) {
  const t = new Tm();
  if (!fine) return boxT(t, 0, 1, -1, 0, -1, 1);
  t.prism(
    [
      [0, -1],
      [1, -1],
      [1, -0.5],
      [0.8, 0],
      [0.2, 0],
      [0, -0.5],
    ],
    -1,
    1,
  );
  for (const x of [0.235, 0.715])
    t.prism(
      [
        [x, -0.2],
        [x + 0.05, -0.2],
        [x + 0.045, 0.8],
        [x + 0.005, 0.8],
      ],
      -1,
      1,
    );
  return t;
}
function spike(fine) {
  const t = new Tm();
  if (!fine)
    return t.prism(
      [
        [-0.3, -0.6],
        [0.6, -0.6],
        [0.8, 0.2],
        [0.5, 1.3],
        [0.1, 1.3],
      ],
      -0.8,
      0.8,
    );
  boxT(t, -0.6, 0.3, -0.45, 0.45, -0.45, 0.45);
  t.prism(
    [
      [0.2, -0.75],
      [0.65, -0.7],
      [0.9, -0.2],
      [0.85, 0.5],
      [0.45, 1.5],
      [0.15, 1.5],
      [0.2, 0.5],
    ],
    -0.85,
    0.85,
  );
  return t;
}
function bar() {
  const t = new Tm();
  const ex = (O, sb) => {
    const c = [0.5, O.reduce((s, p) => s + p[1], 0) / O.length, O.reduce((s, p) => s + p[0], 0) / O.length];
    for (let i = 0; i < O.length; i++) {
      const a = O[i],
        b = O[(i + 1) % O.length];
      t.face(
        [
          [0, a[1], a[0]],
          [1, a[1], a[0]],
          [1, b[1], b[0]],
          [0, b[1], b[0]],
        ],
        c,
        sb,
      );
    }
    for (const x of [0, 1])
      t.face(
        O.map((p) => [x, p[1], p[0]]),
        c,
        sb,
      );
  };
  ex([
    [-1, -0.5],
    [-0.45, -0.6],
    [-0.4, 0.6],
    [-0.5, 1],
    [-1, 0.9],
  ]);
  ex([
    [-1, -0.45],
    [-0.45, -0.35],
    [1, -0.75],
    [1, -1],
    [-1, -0.65],
  ]);
  ex([
    [-0.5, 0.55],
    [-0.25, 0.65],
    [-0.25, 0.95],
    [-0.5, 1],
  ]);
  return t;
}
function stone(seed, n) {
  const R = rng(seed),
    t = new Tm();
  const top = [0.5 + R.s(0.12), R.r(0.75, 1), R.s(0.25)],
    tilt = [R.s(0.5), R.s(0.4)];
  const ring = [],
    cap = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + R.s(0.3)) / n) * 6.283,
      r = R.r(0.8, 1.15),
      k = R.r(0.4, 0.7);
    ring.push([0.5 + 0.5 * r * Math.cos(a), R.r(-0.2, 0.35), r * Math.sin(a)]);
    const cx = Math.cos(a + 0.3) * k,
      cz = Math.sin(a + 0.3) * k;
    cap.push([top[0] + 0.5 * cx, top[1] + tilt[0] * cx + tilt[1] * cz - R.r(0, 0.15), top[2] + cz]);
  }
  const c = [0.5, -0.3, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      lo = (p) => [0.5 + (p[0] - 0.5) * 0.85, -1, p[2] * 0.85];
    t.face([ring[i], ring[j], cap[j], cap[i]], c);
    t.face([lo(ring[i]), lo(ring[j]), ring[j], ring[i]], c);
  }
  t.face(cap, c);
  return t;
}
export function wayTemplates(out) {
  const pf = plate(false),
    sf = spike(false),
    b = bar();
  out[WAY.PLATE] = [plate(true), pf, pf];
  out[WAY.SPIKE] = [spike(true), sf, sf];
  out[WAY.BAR] = [b, b, b];
  for (let i = 0; i < WAY.NSTONE; i++) {
    const s = stone(70 + i * 9, 5);
    out[WAY.STONE + i] = [s, s, s];
  }
}
export function dressWay(W, track) {
  const px = seen(),
    lib = timberLib(),
    ties = lib?.kinds.tie,
    R = rng(606);
  const near = new Map();
  const isNear = (s) => {
    const k = Math.floor(s / 4);
    let v = near.get(k);
    if (v === undefined) {
      v = px(W.site.P(k * 4 + 2, 0.8, 0), 1) > 150;
      near.set(k, v);
    }
    return v;
  };
  const drop = new Set();
  const keepR = W.R;
  W.R = R;
  const n0 = W.parts.length;
  for (let i = 0; i < n0; i++) {
    const p = W.parts[i];
    if (p.shape === SHAPE.PEBBLE) {
      if (isNear(p.s)) p.wtpl = WAY.STONE + (Math.floor(p.seed * 997) % WAY.NSTONE);
      continue;
    }
    if (!p.track) continue;
    if (p.mat === MAT.WOOD && p.shape === SHAPE.TIE) {
      if (ties && p.s > -125 && p.s < -95 && isNear(p.s)) {
        p.wtpl = ties[Math.floor(p.seed * 7919) % ties.length];
        p.still = 1;
        p.htie = 1;
      }
      continue;
    }
    if (p.mat !== MAT.IRON || !isNear(p.s)) continue;
    const f = W.site.F(p.s);
    if (p.shape === SHAPE.TIE && p.L > 0.2) {
      p.wtpl = WAY.PLATE;
      p.o = mad(mad(p.c, p.ax, -0.15), UP, PLATE / 2 + 0.002);
      p.L = 0.3;
      p.hy = 0.014;
      p.c = mad(p.o, p.ax, 0.15);
      p.keep = [0.07, 0.8];
      p.way = 1;
    } else if (p.shape === SHAPE.SPIKE) {
      const lat = dot(sub(p.o, f.p), f.R),
        to = mul(f.R, Math.abs(lat) > RAIL_C ? -Math.sign(lat) : Math.sign(lat));
      const up = nrm(mad(UP, to, R.s(0.08))),
        lift = R() < 0.12 ? R.r(0.006, 0.016) : 0;
      p.wtpl = WAY.SPIKE;
      p.ax = up;
      p.ay = nrm(mad(to, up, -dot(to, up)));
      p.az = cross(p.ax, p.ay);
      p.o = mad(p.o, UP, lift - 0.004);
      p.L = 0.026;
      p.hy = p.hz = 0.016;
      p.c = mad(p.o, up, 0.013);
      p.keep = [0.06, 0.8];
      p.way = 1;
    }
  }
  for (const p of W.parts) if (p.joint && isNear(p.s)) drop.add(p);
  const js = new Set([...drop].map((p) => p.s));
  track.joints.forEach((J, k) => {
    for (const s of J) {
      if (!isNear(s) || (s > CROSS.s0 - 1 && s < CROSS.s1 + 1)) continue;
      if (!js.has(s)) continue;
      const side = k ? 1 : -1,
        f = W.site.F(s),
        L = 0.86;
      for (const io of [-1, 1]) {
        const out = mul(f.R, io),
          c = [
            f.p[0] + f.R[0] * (side * RAIL_C + io * 0.037),
            f.p[1] - RAIL_H + 0.054,
            f.p[2] + f.R[2] * (side * RAIL_C + io * 0.037),
          ];
        let ax = f.T;
        if (dot(cross(ax, UP), out) < 0) ax = mul(ax, -1);
        const o = { s, track: true, way: 1, shadow: false };
        W.part(SHAPE.BOX, MAT.IRON, mad(c, ax, -L / 2), ax, UP, L, 0.036, 0.03, {
          ...o,
          wtpl: WAY.BAR,
          cl: CL.DETAIL,
          keep: [0.1, 0.8],
          small: 1,
        });
        [-0.34, -0.2, -0.07, 0.07, 0.2, 0.34].forEach((d, j) => {
          const nut = (j % 2) ^ (io > 0 ? 1 : 0);
          W.part(
            SHAPE.NUT,
            MAT.IRON,
            mad(mad(mad(c, ax, d), out, -0.012), UP, 0.006),
            out,
            nrm(mad(UP, ax, R.s(0.6))),
            nut ? 0.034 : 0.018,
            nut ? 0.022 : 0.024,
            nut ? 0.022 : 0.024,
            { ...o, cl: CL.TINY, keep: [0.07, 0.8] },
          );
        });
      }
    }
  });
  W.parts = W.parts.filter((p) => !drop.has(p));
  W.R = keepR;
}
