//
import { rng, add, sub, mul, mad, dot, cross, nrm, clamp, sstep, hash1 as h0, UP } from '../kit.js';
import { RAIL_H, RAIL_C, RAIL_LEN, JOINT_PHASE, TIE_TOP, PLATE, RAIL_HALF_MID } from '../dims.js';
import { RAIL_FINE } from '../way.js';
import { CROSS } from '../site.js';

export const M_BED = 0,
  M_RAIL = 1,
  M_TIE = 2,
  M_IRON = 3,
  M_STONE = 4;
export const CH = 10; //
const hash1 = (i) => h0(i) + 0.5;
const noise1 = (x) => {
  const i = Math.floor(x),
    f = x - i;
  return hash1(i) + (hash1(i + 1) - hash1(i)) * f * f * (3 - 2 * f);
};

class Geo {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(p, n, m, ao, c) {
    this.v.push(p[0], p[1], p[2], m, n[0], n[1], n[2], ao, c[0], c[1], c[2], c[3]);
    return this.n++;
  }
  face(P, o, m, ao = 1, c = [0, 0, 0, 0]) {
    let n = nrm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    const mid = mul(P.reduce(add), 1 / P.length);
    if (dot(n, sub(mid, o)) < 0) {
      P = P.slice().reverse();
      n = mul(n, -1);
    }
    const k = P.map((p, j) =>
      this.vert(p, n, m, typeof ao === 'function' ? ao(p) : ao, typeof c === 'function' ? c(p, n) : c),
    );
    for (let j = 1; j + 1 < k.length; j++) this.i.push(k[0], k[j], k[j + 1]);
  }
  prism(O, z0, z1, m, c, ao = 1) {
    const o = [O.reduce((s, p) => s + p[0], 0) / O.length, O.reduce((s, p) => s + p[1], 0) / O.length, (z0 + z1) / 2];
    for (let j = 0; j < O.length; j++) {
      const a = O[j],
        b = O[(j + 1) % O.length];
      this.face(
        [
          [a[0], a[1], z0],
          [b[0], b[1], z0],
          [b[0], b[1], z1],
          [a[0], a[1], z1],
        ],
        o,
        m,
        ao,
        c,
      );
    }
    this.face(
      O.map((p) => [p[0], p[1], z0]),
      o,
      m,
      ao,
      c,
    );
    this.face(
      O.map((p) => [p[0], p[1], z1]),
      o,
      m,
      ao,
      c,
    );
  }
  box(x0, x1, y0, y1, z0, z1, m, c, ao) {
    this.prism(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      z0,
      z1,
      m,
      c,
      ao,
    );
  }
  cyl(o, ax, len, r0, r1, n, m, c, ph = 0) {
    const P = (t, r, k) => {
      const a = ph + (k / n) * 6.2832;
      return add(o, [t, Math.cos(a) * r, Math.sin(a) * r]);
    };
    const mid = P(len / 2, 0, 0);
    for (let k = 0; k < n; k++)
      this.face([P(0, r0, k), P(0, r0, k + 1), P(len, r1, k + 1), P(len, r1, k)], mid, m, 1, c);
    this.face(
      Array.from({ length: n }, (_, k) => P(len, r1, k)),
      mid,
      m,
      1,
      c,
    );
  }
  range(f) {
    const a = this.i.length;
    f();
    return [a, this.i.length - a];
  }
}

//
function tieTpl(G, seed, fine, dmg = 0) {
  const R = rng(seed);
  const wane = [0, 1].map(() => (R() < 0.3 ? R.r(0.12, 0.18) : R.r(0.05, 0.09)));
  const split =
    fine && dmg > 0.35
      ? { z: [-0.15, 0.1, -0.4][Math.round(dmg * 10) - 4] ?? 0.43, w: 0.04 + 0.05 * dmg, len: 0.2 + 0.3 * dmg, d: 0.22 }
      : null;
  const chips = [0, 1].map(() =>
    Array.from({ length: 1 + Math.round(dmg * 3) }, () => ({
      x: R.r(0.6, 0.97),
      w: R.r(0.03, 0.07),
      d: R.r(0.1, 0.16 + 0.12 * dmg),
    })),
  );
  const ends = [0, 1].map(() => ({
    skew: R.s(0.006 + 0.012 * dmg),
    lean: R.r(0, 0.008 + 0.015 * dmg),
    corner: R() < 0.5 ? -1 : 1,
    cut: R() < 0.3 + dmg * 0.6 ? R.r(0.012, 0.02 + 0.035 * dmg) : 0.005,
    round: R.r(0.03, 0.05 + 0.05 * dmg),
  }));
  const ph = R() * 50;
  const xs = fine
    ? [
        -1, -0.99, -0.975, -0.95, -0.9, -0.8, -0.65, -0.45, -0.2, 0.2, 0.45, 0.55, 0.6, 0.65, 0.7, 0.74, 0.78, 0.82,
        0.86, 0.9, 0.93, 0.955, 0.975, 0.99, 1,
      ]
    : [-1, 1];
  const sec = xs.map((x) => {
    const E = ends[x > 0 ? 1 : 0],
      e = 1 - Math.abs(x),
      near = fine ? clamp(1 - e / 0.025) : 0;
    const b = [0, 1].map((j) => {
      let v = wane[j] * (0.5 + 0.5 * noise1(x * 5 + ph + j * 9));
      for (const c of chips[j]) v += c.d * clamp(1.3 - Math.abs(x - c.x) / c.w);
      return clamp(v + near * 0.04, 0.04, 0.42);
    });
    const wz = fine ? 1 + 0.04 * (noise1(x * 3 + ph) - 0.5) - near * near * 0.05 : 1;
    const top = -near * near * E.round;
    let sz = split ? split.z : 0,
      sw = 0.0005,
      sd = 0;
    if (split) {
      const q = (1 - x) / split.len;
      if (q < 1) {
        sw = split.w * (1 - q) + 0.0005;
        sd = split.d * (1 - q * q);
      }
    }
    const X = (z, y) => {
      if (!fine || e > 0.1) return x;
      const k = 1 - e / 0.1,
        cn = clamp(z * E.corner * 1.6 - 0.5);
      return (
        x -
        Math.sign(x) * k * (E.skew * (z + 1) * 0.5 + Math.abs(E.skew) * 0.5 + E.lean * -y + E.cut * cn * (1 + y * 0.7))
      );
    };
    const ring = fine
      ? [
          [-0.75, -wz, 0],
          [-b[0] * 1.1 + top, -wz, 0],
          [-b[0] * 0.32 + top, -wz + b[0] * 0.3, 0],
          [top, -wz + b[0], 0],
          [top, sz - sw, 0],
          [top - sd, sz, sd ? 1 : 0],
          [top, sz + sw, 0],
          [top, wz - b[1], 0],
          [-b[1] * 0.32 + top, wz - b[1] * 0.3, 0],
          [-b[1] * 1.1 + top, wz, 0],
          [-0.75, wz, 0],
        ]
      : [
          [-0.75, -1, 0],
          [-0.1, -1, 0],
          [0, -0.88, 0],
          [0, 0.88, 0],
          [-0.1, 1, 0],
          [-0.75, 1, 0],
        ];
    return ring.map(([y, z, d]) => [X(z, y), Math.max(y, -0.75), z, d]);
  });
  const N = xs.length - 1,
    S = [1.3, 0.18, 0.115],
    sc = (p) => [p[0] * S[0], p[1] * S[1], p[2] * S[2]],
    M = sec[0].length;
  const vt = (p, n) =>
    G.vert(p, [n[0] / S[0], n[1] / S[1], n[2] / S[2]], M_TIE, p[3] > 0.9 ? 0.2 : 1 - 0.5 * clamp(-p[1] * 2), p);
  const fn = (A, B, C) => cross(sub(sc(B), sc(A)), sub(sc(C), sc(A)));
  const Q = [];
  for (let k = 0; k < N; k++) {
    Q.push([]);
    for (let j = 0; j + 1 < M; j++) {
      const A = sec[k][j],
        B = sec[k][j + 1],
        C = sec[k + 1][j + 1],
        D = sec[k + 1][j];
      const n = add(fn(A, B, C), fn(A, C, D));
      Q[k].push(dot(n, n) > 1e-14 ? nrm(n) : [0, 1, 0]);
    }
  }
  const hard = (j) => fine && (j === 4 || j === 5);
  const sn = (k, j, ck, cj) => {
    const n0 = Q[k][j];
    if (!fine || hard(j)) return n0;
    let n = n0;
    for (const [a, b] of [
      [ck - 1, cj - 1],
      [ck, cj - 1],
      [ck - 1, cj],
      [ck, cj],
    ]) {
      if (a < 0 || a >= N || b < 0 || b >= M - 1 || (a === k && b === j) || hard(b)) continue;
      if (dot(Q[a][b], n0) > 0.8) n = add(n, Q[a][b]);
    }
    return nrm(n);
  };
  for (let k = 0; k < N; k++)
    for (let j = 0; j + 1 < M; j++) {
      const q = [
        [k, j],
        [k, j + 1],
        [k + 1, j + 1],
        [k + 1, j],
      ].map(([a, b]) => vt(sec[a][b], sn(k, j, a, b)));
      G.i.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  for (const [r, sg] of [
    [sec[0], -1],
    [sec[N], 1],
  ]) {
    const mx = (r[0][0] + r[M - 1][0]) / 2,
      m = [mx, -0.6, 0, 0];
    const loop = [...r.map((p) => [p[0], p[1], p[2], 0]), [mx, -0.75, 0, 0]];
    const n0 = nrm(mul(fn(r[0], r[M >> 1], r[M - 1]), sg));
    for (let j = 0; j < loop.length; j++) {
      let a = loop[j],
        b = loop[(j + 1) % loop.length];
      if (sg < 0) [a, b] = [b, a];
      const f = fn(m, a, b),
        n = dot(f, f) > 1e-12 ? nrm(add(nrm(f), n0)) : n0;
      G.i.push(vt(m, n0), vt(a, n), vt(b, n));
    }
  }
}

//
function seatTpl(G, fine, v) {
  const pl = [0, 0, 0, 0],
    sp = [1, 0, 0, 0];
  if (!fine) {
    G.box(-0.15, 0.15, -0.06, PLATE, -0.095, 0.095, M_IRON, pl);
    return;
  }
  G.prism(
    [
      [-0.15, -0.07],
      [0.15, -0.07],
      [0.15, 0.003],
      [0.085, PLATE],
      [-0.085, PLATE],
      [-0.15, 0.003],
    ],
    -0.095,
    0.095,
    M_IRON,
    pl,
  );
  G.prism(
    [
      [0.064, PLATE],
      [0.082, PLATE],
      [0.078, PLATE + 0.011],
      [0.066, PLATE + 0.011],
    ],
    -0.095,
    0.095,
    M_IRON,
    pl,
  );
  const spike = (sx, z, lift, lean) => {
    const x = sx * 0.074,
      y = PLATE + lift;
    const T = ([a, b]) => [x - sx * (a + lean * b), y + b];
    G.prism(
      [
        [-0.008, -0.03],
        [0.008, -0.03],
        [0.008, 0.004],
        [-0.008, 0.004],
      ].map(T),
      z - 0.008,
      z + 0.008,
      M_IRON,
      sp,
    );
    G.prism(
      [
        [-0.013, 0.002],
        [0.008, 0.002],
        [0.024, 0.006],
        [0.024, 0.012],
        [0.008, 0.02],
        [-0.004, 0.021],
        [-0.013, 0.014],
      ].map(T),
      z - 0.014,
      z + 0.014,
      M_IRON,
      sp,
    );
  };
  spike(1, 0.05, v === 1 ? 0.022 : 0.004, v === 1 ? 0.2 : 0);
  spike(-1, -0.05, 0.004, 0);
  if (v === 2) spike(1, -0.05, 0.004, 0);
  //
  if (v >= 2)
    G.prism(
      [
        [-0.075, PLATE + 0.012],
        [-0.066, PLATE + 0.012],
        [-0.064, PLATE - 0.002],
        [0.064, PLATE - 0.002],
        [0.066, PLATE + 0.012],
        [0.078, PLATE + 0.01],
        [0.07, PLATE - 0.03],
        [-0.07, PLATE - 0.03],
      ],
      0.125,
      0.15,
      M_IRON,
      [2, 0, 0, 0],
    );
}

//
function jointTpl(G, fine) {
  const bar = [2, 0, 0, 0],
    bolt = [3, 0, 0, 0],
    L = 0.42;
  for (const sd of [-1, 1]) {
    const g = new Geo();
    g.prism(
      [
        [0.008, 0.022],
        [0.058, 0.01],
        [0.058, 0.02],
        [0.026, 0.032],
        [0.024, 0.074],
        [0.03, 0.078],
        [0.03, 0.09],
        [0.01, 0.09],
      ],
      -L,
      L,
      M_IRON,
      bar,
    );
    if (fine)
      [-0.34, -0.21, -0.075, 0.075, 0.21, 0.34].forEach((d, j) => {
        const nut = (j & 1) ^ (sd > 0 ? 1 : 0),
          o = [0.025, 0.055, d];
        if (nut) {
          g.cyl(o, 0, 0.005, 0.024, 0.024, 8, M_IRON, bolt);
          g.cyl(add(o, [0.005, 0, 0]), 0, 0.02, 0.021, 0.02, 4, M_IRON, bolt, j * 0.7);
          g.cyl(add(o, [0.025, 0, 0]), 0, 0.012, 0.012, 0.011, 6, M_IRON, bolt);
        } else g.cyl(o, 0, 0.013, 0.022, 0.014, 8, M_IRON, bolt);
      });
    const b = G.n;
    for (let k = 0; k < g.n; k++) {
      const q = g.v.slice(k * 12, k * 12 + 12);
      G.vert([q[2], q[1], q[0] * sd], [q[6], q[5], q[4] * sd], q[3], q[7], q.slice(8));
    }
    for (let k = 0; k < g.i.length; k += 3)
      sd > 0
        ? G.i.push(b + g.i[k], b + g.i[k + 2], b + g.i[k + 1])
        : G.i.push(b + g.i[k], b + g.i[k + 1], b + g.i[k + 2]);
  }
}

//
const PROP = [
  [1.4, 1.15],
  [1.7, 1.3],
  [2.5, 1.3],
  [2.0, 1.9],
  [1.5, 1.4],
  [2.3, 1.6],
];
function stoneTpl(G, seed, cuts, coal, pr = [1.5, 1.3]) {
  const R = rng(seed),
    e = [1, 1 / pr[0], 1 / pr[1]];
  const sk = coal ? 0 : R.s(0.35),
    V = (i, j, k) => [(i + sk * j) * e[0], j * e[1], (k + sk * i * 0.5) * e[2]];
  let F = [
    [V(1, -1, -1), V(1, 1, -1), V(1, 1, 1), V(1, -1, 1)],
    [V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1)],
    [V(-1, 1, -1), V(-1, 1, 1), V(1, 1, 1), V(1, 1, -1)],
    [V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1), V(-1, -1, 1)],
    [V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1)],
    [V(-1, -1, -1), V(-1, 1, -1), V(1, 1, -1), V(1, -1, -1)],
  ];
  for (let c = 0; c < cuts; c++) {
    const a = (c / cuts) * 6.283 + R.s(0.6),
      n = nrm([Math.cos(a), c % 3 === 2 ? R.r(1.2, 2.5) : R.r(0.2, 1.0), Math.sin(a)]);
    const d = coal
      ? (Math.abs(n[0]) * e[0] + Math.abs(n[1]) * e[1] + Math.abs(n[2]) * e[2]) * R.r(0.65, 0.85)
      : Math.hypot(n[0] * e[0], n[1] * e[1], n[2] * e[2]) * R.r(0.65, 1.0);
    const cap = [],
      out = [];
    for (const f of F) {
      const g = [];
      for (let i = 0; i < f.length; i++) {
        const p = f[i],
          q = f[(i + 1) % f.length],
          dp = dot(p, n) - d,
          dq = dot(q, n) - d;
        if (dp <= 0) g.push(p);
        if (dp <= 0 !== dq <= 0) {
          const x = mad(p, sub(q, p), dp / (dp - dq));
          g.push(x);
          cap.push(x);
        }
      }
      if (g.length > 2) out.push(g);
    }
    if (cap.length > 2) {
      const m = mul(cap.reduce(add), 1 / cap.length),
        u = nrm(sub(cap[0], m)),
        w = cross(n, u);
      const U = cap.filter((p, i) => cap.findIndex((q) => dot(sub(p, q), sub(p, q)) < 1e-10) === i);
      U.sort(
        (p, q) => Math.atan2(dot(sub(p, m), w), dot(sub(p, m), u)) - Math.atan2(dot(sub(q, m), w), dot(sub(q, m), u)),
      );
      out.push(U);
    }
    F = out;
  }
  for (let f of F) {
    let n = nrm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
    if (dot(n, f[0]) < 0) {
      f = f.slice().reverse();
      n = mul(n, -1);
    }
    if (n[1] < -0.9) continue; //
    const fv = coal ? 1 : R.r(0.85, 1),
      k = f.map((p) =>
        G.vert(p, n, M_STONE, fv * (0.6 + 0.4 * clamp((p[1] / e[1]) * 0.6 + 0.45)), [p[0], p[1], p[2], coal ? 1 : 0]),
      );
    for (let j = 1; j + 1 < k.length; j++) G.i.push(k[0], k[j], k[j + 1]);
  }
}

export function templates() {
  const G = new Geo(),
    T = {};
  T.tie = [0, 0.15, 0.3, 0.4, 0.5, 0.6, 0.8, 1].map((d, k) => G.range(() => tieTpl(G, 11 + k * 7, true, d)));
  T.tieLo = G.range(() => tieTpl(G, 3, false));
  T.seat = [0, 1, 2, 3].map((k) => G.range(() => seatTpl(G, true, k)));
  T.seatLo = G.range(() => seatTpl(G, false, 0));
  T.joint = G.range(() => jointTpl(G, true));
  T.jointLo = G.range(() => jointTpl(G, false));
  T.stone = [0, 1, 2, 3, 4, 5].map((k) => G.range(() => stoneTpl(G, 100 + k * 13, 4 + (k % 2), false, PROP[k])));
  T.hero = T.stone;
  T.spill = [0, 1].map((k) => G.range(() => stoneTpl(G, 300 + k * 7, 2, false, PROP[k + 1])));
  T.coal = G.range(() => stoneTpl(G, 77, 3, true));
  return { G, T };
}

//
function railRun(G, site, a, b, lat, side, step, half, kind, gapA, gapB) {
  const full = [...half.slice(0, -1).map(([x, y]) => [-x, y]), ...half.slice().reverse()];
  const strips = [];
  let cur = [];
  for (let i = 0; i + 1 < full.length; i++) {
    const p = full[i],
      q = full[i + 1],
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy),
      nx = -dy / l,
      ny = dx / l,
      last = cur[cur.length - 1];
    if (last && last.nx * nx + last.ny * ny > 0.75) {
      const m = Math.hypot(last.nx + nx, last.ny + ny);
      last.nx = (last.nx + nx) / m;
      last.ny = (last.ny + ny) / m;
    } else {
      if (cur.length) strips.push(cur);
      cur = [{ x: p[0], y: p[1], nx, ny }];
    }
    cur.push({ x: q[0], y: q[1], nx, ny });
  }
  strips.push(cur);
  const n = Math.max(1, Math.ceil((b - a) / step)),
    ss = [];
  for (let i = 0; i <= n; i++) ss.push(a + ((b - a) * i) / n);
  const F = ss.map((s) => site.F(s));
  const W = (f, l, y) => [f.p[0] + f.R[0] * l, f.p[1] - RAIL_H + y, f.p[2] + f.R[2] * l];
  for (const st of strips) {
    const base = G.n,
      w = st.length;
    ss.forEach((s, i) => {
      const f = F[i],
        l = lat(s);
      for (const v of st) {
        const y = v.y,
          h = y / RAIL_H;
        const ao = h < 0.74 ? 0.62 + 0.33 * clamp(Math.abs(v.x) / 0.06) - (h > 0.6 ? 0.2 : 0) : 1;
        G.vert(W(f, l + v.x * side, y), [f.R[0] * v.nx * side, v.ny, f.R[2] * v.nx * side], M_RAIL, ao, [
          s,
          v.x,
          v.y,
          side * kind,
        ]);
      }
    });
    const flip = side < 0;
    for (let i = 0; i + 1 < ss.length; i++)
      for (let j = 0; j + 1 < w; j++) {
        const p = base + i * w + j,
          q = p + w;
        flip ? G.i.push(p, q, q + 1, p, q + 1, p + 1) : G.i.push(p, p + 1, q + 1, p, q + 1, q);
      }
  }
  for (const [on, s, dir] of [
    [gapA, a, -1],
    [gapB, b, 1],
  ])
    if (on) {
      const f = site.F(s),
        l = lat(s),
        o = mad(W(f, l, 0.06), f.H, -dir);
      for (const [y0, y1, w0, w1] of [
        [0, 0.02, 0.0635, 0.02],
        [0.02, 0.092, 0.008, 0.008],
        [0.092, 0.126, 0.0315, 0.026],
      ])
        G.face(
          [
            [-w0, y0],
            [w0, y0],
            [w1, y1],
            [-w1, y1],
          ].map(([x, y]) => W(f, l + x * side, y)),
          o,
          M_RAIL,
          0.35,
          [s, 0.03, (y0 + y1) / 2, side * 3],
        );
    }
}

const jdist = (s, k) => {
  const q = (((s - JOINT_PHASE[k]) % RAIL_LEN) + RAIL_LEN) % RAIL_LEN;
  return Math.min(q, RAIL_LEN - q);
};
//
//
const RUNS = [
    [-160, 3],
    [-124, 2.2],
    [-85.5, 1.3],
    [-71.5, 1.2],
  ],
  ASH = [
    [-140, 5],
    [-104, 3],
    [-92, 3],
    [-63, 3],
  ];
const span = (L, s, e = 1.2) => {
  let v = 0;
  for (const [c, h] of L) v = Math.max(v, 1 - sstep(h - e, h + e, Math.abs(s - c)));
  return v;
};
//
const tieAge = (i) => {
  const s = i * 0.56,
    u = hash1(i * 7 + 101),
    w = hash1(i * 13 + 57),
    jd = Math.min(jdist(s, 0), jdist(s, 1));
  const run = span(RUNS, s, 0.6),
    old = 0.22 + 0.35 * sstep(0.5, 0.85, noise1(s * 0.4 + 50)) + (jd < 0.6 ? 0.2 : 0);
  return u < 0.12 + 0.6 * run ? (w * 2) | 0 : u > 1 - old * (1 - run) ? 6 + ((w * 2) | 0) : 2 + ((w * 4) | 0);
};
const pump = (s, k) => {
  const j = Math.round((s - JOINT_PHASE[k]) / RAIL_LEN);
  return (hash1(j * 5 + k) < 0.6 ? 1 : 0.4) * (1 - sstep(0.4, 1.8, jdist(s, k)));
};
//
export const foul = (s, l) => {
  const k = l > 0 ? 1 : 0,
    a = Math.abs(l),
    wob = (noise1(a * 3 + s * 0.1) - 0.5) * 1.5;
  const f = clamp(
    0.45 * (noise1(s * 0.13 + 21) - 0.3) +
      0.8 * pump(s, k) * (1 - sstep(0.5, 1.6, Math.abs(a - RAIL_C))) +
      0.6 * sstep(0.78, 0.9, noise1(s * 0.45 + 77)),
  );
  const n = span(RUNS, s + wob),
    c = span(ASH, s + wob, 1.8) * (1 - 0.6 * sstep(2.2, 3.2, a));
  return (f + c * (1.35 - f)) * (1 - n) - n;
};
//
const spillAt = (s, l) => {
  const o = l > 0 ? 300 : 700,
    t = noise1(s * 0.55 + o) * 0.6 + noise1(s * 1.7 + o + 90) * 0.4;
  return clamp((t - 0.45) * 4, -1, 1);
};
const toeAt = (s, l, cess) => {
  const a = Math.abs(l);
  if (a < 1.8) return cess;
  const k = spillAt(s, l);
  return cess > 0.97 ? 1 : clamp(cess - 0.14 - (0.08 + k * 0.45) * sstep(2.0, 2.4, a));
};
export const jointsIn = (s0, s1) =>
  [0, 1].map((k) => {
    const r = [];
    for (let s = Math.ceil((s0 - JOINT_PHASE[k]) / RAIL_LEN) * RAIL_LEN + JOINT_PHASE[k]; s < s1; s += RAIL_LEN)
      r.push(s);
    return r;
  });

/*                                                                     */
function bedGrid(T) {
  const ds = 0.4,
    dl = 0.1,
    ns = Math.ceil((T.s1 - T.s0) / ds) + 1,
    nl = 81,
    Y = new Float32Array(ns * nl).fill(NaN),
    C = new Float32Array(ns * nl).fill(1);
  const B = T.bed;
  for (let k = 0; k < B.length; k += 4) {
    const V = B[k],
      a = B[k + 1],
      b = B[k + 2],
      c = B[k + 3];
    const ax = (V[a + 3] - T.s0) / ds,
      ay = V[a + 7] / dl + 40,
      bx = (V[b + 3] - T.s0) / ds,
      by = V[b + 7] / dl + 40,
      cx = (V[c + 3] - T.s0) / ds,
      cy = V[c + 7] / dl + 40;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    for (
      let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.01));
      i <= Math.min(ns - 1, Math.floor(Math.max(ax, bx, cx) + 0.01));
      i++
    )
      for (
        let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.01));
        j <= Math.min(nl - 1, Math.floor(Math.max(ay, by, cy) + 0.01));
        j++
      ) {
        const u = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / det,
          v = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det,
          w = 1 - u - v;
        if (u < -0.02 || v < -0.02 || w < -0.02) continue;
        Y[i * nl + j] = w * V[a + 1] + u * V[b + 1] + v * V[c + 1];
        C[i * nl + j] = w * V[a + 11] + u * V[b + 11] + v * V[c + 11];
      }
  }
  return (s, l) => {
    const x = clamp((s - T.s0) / ds, 0, ns - 1.001),
      y = clamp(l / dl + 40, 0, nl - 1.001),
      i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      o = i * nl + j;
    return [Y[o] * (1 - u) * (1 - v) + Y[o + nl] * u * (1 - v) + Y[o + 1] * (1 - u) * v + Y[o + nl + 1] * u * v, C[o]];
  };
}

//
//
export function lift(l, cess, y, s) {
  if (cess > 0.02) return 0;
  const a = Math.abs(l),
    n = span(RUNS, s),
    want =
      TIE_TOP -
      0.035 -
      0.02 * (1 - n) * sstep(0.95, 1.3, a) -
      0.02 * (1 - sstep(0, 0.5, a)) -
      Math.max(0, a - 1.25 - 0.15 * n) * 0.55 +
      0.025 * (noise1(s * 1.3 + l * 2) - 1) -
      0.025 * pump(s, l > 0 ? 1 : 0);
  return clamp(want - y, -0.03 * sstep(1.1, 1.35, a) * (1 - sstep(1.5, 1.9, a)), 0.12) * (1 - sstep(1.7, 2.2, a));
}

export function build(T, tpl) {
  const { G } = tpl,
    site = T.W.site,
    R = rng(1908);
  const nch = Math.ceil((T.s1 - T.s0) / CH),
    ch = Array.from({ length: nch }, (_, i) => ({
      s: T.s0 + i * CH,
      c: site.P(T.s0 + (i + 0.5) * CH, 0, 0),
      inst: new Map(),
    }));
  const chOf = (s) => ch[clamp(Math.floor((s - T.s0) / CH), 0, nch - 1)];
  const J = jointsIn(T.s0, T.s1);
  const grid = bedGrid(T);
  const bedY = (s, l) => {
    const [y, c] = grid(s, l),
      r = site.rail(s);
    return y + lift(l, c, y - r, s);
  };
  //
  const B = T.bed,
    buckets = ch.map(() => []),
    vmap = new Map();
  for (let k = 0; k < B.length; k += 4) {
    const V = B[k],
      a = B[k + 1],
      b = B[k + 2],
      c = B[k + 3];
    const cs = [V[a + 11], V[b + 11], V[c + 11]];
    if (Math.min(...cs) > 0.97) continue;
    const ci = clamp(Math.floor(((V[a + 3] + V[b + 3] + V[c + 3]) / 3 - T.s0) / CH), 0, nch - 1);
    let m = vmap.get(V);
    if (!m) vmap.set(V, (m = new Map()));
    const out = buckets[ci];
    for (const q of [a, b, c]) {
      let id = m.get(q);
      if (id === undefined) {
        const s = V[q + 3],
          l = V[q + 7],
          r = site.rail(s),
          y = V[q + 1] - r,
          ce = V[q + 11];
        const y2 = y + lift(l, ce, y, s);
        id = G.vert([V[q], r + y2, V[q + 2]], [V[q + 4], V[q + 5], V[q + 6]], M_BED, foul(s, l), [
          s,
          l,
          y2,
          toeAt(s, l, ce),
        ]);
        m.set(q, id);
      }
      out.push(id);
    }
  }
  //
  let prev;
  for (let s = T.s0; s <= T.s1; s += 0.5) {
    const r = site.rail(s),
      far = Math.max(0.9 + 1.4 * spillAt(s * 0.5 + 40, 1) + 1.2 * (noise1(s * 0.12 + 900) - 0.5), 0.3),
      off = T.E.walled?.(s + 1) || s > T.s1 - 1 || s < T.s0 + 1;
    const row = [0, 1, 2, 3, 4].map((j) => {
      const l = 2.5 + j * 0.8,
        [x, , z] = site.P(s, l, 0),
        g = site.gh(x, z),
        ce = off || j > 3 || g < r - 2 ? 1 : clamp(0.42 + (0.46 * j) / far);
      return [
        G.vert(
          [x, g + 0.03, z],
          nrm([site.gh(x - 0.5, z) - g, 0.5, site.gh(x, z - 0.5) - g]),
          M_BED,
          4 + clamp(foul(s, 3), 0, 0.5),
          [s, l, g - r, ce],
        ),
        ce,
      ];
    });
    if (prev)
      for (let j = 0; j < 4; j++) {
        const q = [prev[j], row[j], row[j + 1], prev[j + 1]],
          [a, b, c, d] = q.map((v) => v[0]);
        if (q.some((v) => v[1] < 0.95)) buckets[ch.indexOf(chOf(s - 0.25))].push(a, c, b, a, d, c);
      }
    prev = row;
  }
  //
  const g0 = CROSS.s0 - 12,
    gl = RAIL_C - 0.0318 - 0.25 - 0.0318,
    conv = (s) => {
      const d = s - g0;
      return d < 5 ? 0.05 + (gl - 0.05) * sstep(0, 5, d) : gl;
    };
  const railEnd = CROSS.s0;
  ch.forEach((C, i) => {
    C.bed = G.range(() => {
      for (const q of buckets[i]) G.i.push(q);
    });
    const a = C.s,
      b = i === nch - 1 ? railEnd : a + CH;
    for (const lod of [0, 1])
      C['rail' + lod] = G.range(() => {
        for (let k = 0; k < 2; k++) {
          const side = k ? 1 : -1,
            js = lod ? [] : J[k].filter((x) => x > a + 0.05 && x < b - 0.05),
            cuts = [a, ...js, b];
          for (let j = 0; j + 1 < cuts.length; j++)
            railRun(
              G,
              site,
              cuts[j] + (j ? 0.006 : 0),
              cuts[j + 1] - (j + 2 < cuts.length ? 0.006 : 0),
              () => side * RAIL_C,
              side,
              lod ? 5 : 2,
              lod ? RAIL_HALF_MID : RAIL_FINE,
              1,
              j > 0,
              j + 2 < cuts.length,
            );
          if (b > g0) {
            const ga = Math.max(a, g0);
            railRun(
              G,
              site,
              ga,
              b,
              (s) => side * conv(s),
              side,
              ga < g0 + 5 ? 0.6 : 2.5,
              RAIL_HALF_MID,
              2,
              false,
              false,
            );
          }
        }
      });
  });
  //
  const put = (s, key, o, x, y, z, seed, l, q) => {
    const C = chOf(s);
    let A = C.inst.get(key);
    if (!A) C.inst.set(key, (A = []));
    A.push(
      o[0],
      o[1],
      o[2],
      seed,
      x[0],
      x[1],
      x[2],
      s,
      y[0],
      y[1],
      y[2],
      l,
      z[0],
      z[1],
      z[2],
      o[1] - site.rail(s),
      q[0],
      q[1],
      q[2],
      q[3],
    );
  };
  //
  const ties = [];
  for (const p of T.ties) {
    const f = site.F(p.s);
    let ax = dot(p.ax, f.R) < 0 ? mul(p.ax, -1) : p.ax;
    ax = nrm([ax[0], ax[1] * 0.5, ax[2]]);
    const ay0 = nrm([p.ay[0] * 0.3, 1, p.ay[2] * 0.3]),
      ay = nrm(mad(ay0, ax, -dot(ay0, ax))),
      az = cross(ax, ay);
    const rel = sub(p.c, f.p),
      l = dot(rel, f.R),
      s = p.s + dot(rel, f.H),
      yaw = dot(ax, f.H);
    const top = mad(p.c, ay, p.hy);
    top[1] = Math.max(top[1], f.p[1] + TIE_TOP - 0.004);
    const v = tieAge(Math.round(p.s / 0.56));
    const t = {
      s,
      l,
      yaw,
      hl: p.L / 2 + (v < 2 ? 0.03 : v > 5 ? -0.02 - 0.05 * hash1(Math.round(s * 9)) : 0),
      hw: p.hz,
      top: top[1] - f.p[1],
      v,
    };
    ties.push(t);
    const flipZ = R() < 0.5 && v < 3 ? -1 : 1;
    put(s, 'tie' + v, top, mul(ax, t.hl), mul(ay, p.hy * 2), mul(az, t.hw), p.seed, l, [v, flipZ, t.hl, t.hw]);
    for (const sd of [-1, 1]) {
      const o = [
        f.p[0] + f.R[0] * sd * RAIL_C + f.H[0] * (s - p.s + (sd * RAIL_C - l) * yaw),
        f.p[1] + TIE_TOP,
        f.p[2] + f.R[2] * sd * RAIL_C + f.H[2] * (s - p.s + (sd * RAIL_C - l) * yaw),
      ];
      const r = R(),
        k = r < (v >= 6 ? 0.6 : v >= 4 ? 0.1 : 0.02) ? 1 : r < 0.75 && r > 0.55 ? 2 : r > 0.8 ? 3 : 0;
      put(s, 'seat' + k, o, mul(f.R, sd), UP, mul(f.H, -sd), R(), sd * RAIL_C, [v / 7, 0, 0, 0]);
    }
  }
  J.forEach((A, k) =>
    A.forEach((s) => {
      const f = site.F(s),
        l = (k ? 1 : -1) * RAIL_C;
      put(s, 'joint', site.P(s, l, -RAIL_H), f.T, UP, f.R, R(), l, [0.5, 0, 0, 0]);
    }),
  );
  //
  const tieAt = (s) => {
    let lo = 0,
      hi = ties.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (ties[m].s < s) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const near = [-128, -102],
    [mid0, mid1] = [-102, -62];
  let count = 0;
  const stone = (s, l, r, key, sink = 0.3) => {
    const i0 = tieAt(s);
    let y = bedY(s, l),
      on = 0;
    if (key[1] === 'p') {
      const g = site.g(s, l);
      if (g < site.rail(s) - 2.5) return;
      y = y > g ? y : g;
    }
    if (!(y === y)) return;
    for (let k = Math.max(0, i0 - 1); k <= Math.min(ties.length - 1, i0); k++) {
      const t = ties[k],
        dl = l - t.l,
        du = s - t.s - dl * t.yaw,
        gu = Math.abs(du) - t.hw,
        gl2 = Math.abs(dl) - t.hl;
      if (gu < r * 0.6 && gl2 < r * 0.6) {
        if (gu < 0 && gl2 < 0 && R() < 0.05 && Math.abs(Math.abs(l) - RAIL_C) > 0.2) {
          y = site.rail(s) + t.top;
          on = 1;
          r *= 0.6;
          break;
        }
        if (gl2 > gu) l = t.l + Math.sign(dl) * (t.hl + r * R.r(0.3, 1.2));
        else s = t.s + dl * t.yaw + Math.sign(du || 1) * (t.hw + r * R.r(0.3, 1.3));
        y = bedY(s, l);
      }
    }
    const f = site.F(Math.round(s * 4) / 4),
      d = s - f.s;
    const o = [f.p[0] + f.H[0] * d + f.R[0] * l, y + r * (on ? 0.35 : 0.6 - sink), f.p[2] + f.H[2] * d + f.R[2] * l];
    const a = R() * 6.283,
      x = nrm([Math.cos(a), R.s(0.4), Math.sin(a)]),
      z = nrm(cross(x, nrm([R.s(0.4), 1, R.s(0.4)]))),
      yy = cross(z, x);
    put(s, key, o, mul(x, r), mul(yy, r), mul(z, r), R(), l, [
      r,
      on,
      key[0] === 'h' ? 1 : key[1] === 'p' ? 2 : 0,
      foul(s, l),
    ]);
    count++;
  };
  for (let s0 = T.s0; s0 < T.s1 - 0.5; s0 += 1) {
    const hero = s0 >= near[0] && s0 < near[1],
      mid = s0 >= mid0 && s0 < mid1;
    //
    const n = hero ? 160 : mid ? 120 : 30;
    for (let i = 0; i < n; i++) {
      const s = s0 + R();
      const l = hero
        ? R() < 0.95
          ? 0.95 + 1.2 * R() ** 1.4
          : R.r(-1.2, 0.95)
        : R() < 0.92
          ? R.r(1.4, 3.2)
          : R.r(-2.2, 1.2);
      const al = Math.abs(l),
        reach = 2.5 + 0.5 * spillAt(s, l);
      if (al > reach && R() > 0.8 - (al - reach) * 2) continue;
      const r =
        (0.018 + 0.02 * R() ** 1.5) * (hero ? 1.0 : 1.0) * (R() < 0.05 ? 1.25 : 1) * (1 + 0.2 * sstep(1.7, 2.6, al));
      stone(s, l, r, (hero && i > 50 ? 'hero' : 'stone') + R.i(6));
    }
    const nc = Math.round(clamp(noise1(s0 * 0.21 + 40) - 0.75) * 50);
    const cl = R.r(0.9, 2);
    for (let i = 0; i < nc; i++) stone(s0 + R(), cl + R.s(0.4), R.r(0.012, 0.026), 'coal', 0.1);
  }
  //
  for (let s0 = T.s0; s0 < T.s1 - 1; s0++)
    if (!T.E.walled?.(s0))
      for (let i = (noise1(s0 * 0.7 + 600) * 1.8 - 0.5) * 14; i > 0; i--) {
        const s = s0 + R(),
          l = 2.4 + 2.4 * R() ** 1.3;
        if (R() < 2.3 + 0.4 * spillAt(s * 0.5 + 40, 1) - l / 2)
          stone(s, l, 0.04 + 0.035 * R() ** 2, 'spill' + R.i(2), 0.3);
      }
  return { ch, ties, count };
}
