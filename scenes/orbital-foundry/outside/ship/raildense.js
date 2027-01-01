import * as k from './kit.js';
import * as f from './fine.js';
import { x13hardBar, X13_OFF } from './x13hard-wear.js';
import { tablesFor } from './grips.js';
const { add, sub, mul, madd, norm, cross, lerp, clamp, TAU, PI, X, Y, Z, T, M, RX, RY, RZ } = k;
const {
  V,
  turn,
  grid,
  cut,
  pocketSteps,
  rrect,
  circle,
  fillet,
  slabF,
  slabY,
  slabZ,
  block,
  plane,
  planeY,
  capScrew,
  hexBolt,
  studNut,
  pinHead,
  on,
  sweepP,
  cap,
} = f;
export const RAIL_FINISHES = ['gold', 'goldD', 'ssD', 'machined', 'ti', 'gun', 'dark'];
const HW = 0.0175,
  HD = 0.011;
const NX = [-1, 0, 0],
  NZ = [0, 0, -1];
const GROOVE = 0.0036,
  WEB = 0.0096,
  LIP = 0.0108;
/*                                                         */
function section(K, grow = 0, outer, inner, solid) {
  const w = HW + grow,
    d = HD + grow;
  if (K.q === 2)
    return [
      [w, -d * 0.4],
      [w, d * 0.4],
      [w * 0.74, d],
      [-w * 0.74, d],
      [-w, d * 0.4],
      [-w, -d * 0.4],
      [-w * 0.74, -d],
      [w * 0.74, -d],
    ];
  const g = GROOVE,
    web = WEB,
    lip = LIP;
  const Q = [
    ...(solid
      ? []
      : [
          [w - 0.0016, d * 0.14, 0.0004],
          [w, d * 0.24, 0.0004],
        ]),
    [w, d * 0.5, 0.002],
    [w * 0.84, d, 0.0016],
    ...(solid
      ? []
      : [
          [lip, d, 0.0005],
          [web, d - g, 0.0006],
        ]),
  ];
  const full = [
    ...Q,
    ...Q.slice()
      .reverse()
      .map(([a, b, r]) => [-a, b, r]),
    ...Q.map(([a, b, r]) => [-a, -b, r]),
    ...Q.slice()
      .reverse()
      .map(([a, b, r]) => [a, -b, r]),
  ];
  const S = fillet(full, 0.002, K.L(2, 1)).map(([a, b]) => [
    a,
    b,
    solid
      ? 0
      : Math.abs(a) < lip - 0.0002
        ? Math.abs(b) < d - g * 0.6
          ? 0.5
          : 0.1
        : Math.abs(b) < d * 0.22
          ? 0.55
          : 0,
  ]);
  if (inner)
    S.forEach((p, i) => {
      const q = S[(i + 1) % S.length];
      p.m = Math.abs((p[0] + q[0]) / 2) < web + 0.0002 && Math.abs((p[1] + q[1]) / 2) < d - g * 0.7 ? inner : outer;
    });
  return S;
}
/*                              */
function extrusion(K, m, x0, x1, grow = 0, caps = false, inner, solid) {
  const S = section(K, grow, m, inner, solid);
  sweepP(
    K,
    m,
    S,
    2,
    (i, a, b) => [i ? x1 : x0, b, a],
    (i, na, nb) => [0, nb, na],
    { closed: true, us: [x0, x1], crease: 0.6 },
  );
  if (caps) {
    const P = S.map((p) => [p[0], p[1]]);
    cap(K.g(m), P, (u, v, w) => [w, v, u], x0, NX);
    cap(K.g(m), P, (u, v, w) => [w, v, u], x1, X);
  }
}
/*                                                              */
function pad(K, len = 0.075, wid = 0.12) {
  const hl = len / 2,
    hw = wid / 2,
    c = 0.018,
    nc = 1;
  const O = (a, b, cc, r) =>
    fillet(
      [
        [a, -b + cc],
        [a, b - cc],
        [a - cc, b],
        [-a + cc, b],
        [-a, b - cc],
        [-a, -b + cc],
        [-a + cc, -b],
        [a - cc, -b],
      ],
      r,
      nc,
    );
  slabY(K, 'ssD', O(hl * 1.25, hw * 1.12, c * 1.2, 0.006), -0.007, 0.003, 0.0018, { cavB: 0.4 });
  const A = O(hl, hw, c, 0.005);
  slabY(K, 'machined', A, 0.002, 0.011, 0.002, { cavB: 0.45 });
  for (const q of [-1, 1])
    for (const e of [-1, 1]) {
      const p = [e * (hl - 0.016), 0.011, q * (hw - 0.017)];
      K.at(T(...p), () => {
        const n = K.L(10, 8);
        turn(
          K.g('machined'),
          K.fine
            ? [
                [0.0125, -0.0005, 0.5],
                [0.0112, 0.002, 0.05],
                [0.0098, 0.0006, 0.7],
                [0.006, 0.0006, 0.7],
              ]
            : [
                [0.0125, 0, 0.4],
                [0.0112, 0.0018, 0.1],
                [0.006, 0.0008, 0.6],
              ],
          n,
          { crease: 0.6 },
        );
      });
      hexBolt(K, [p[0], p[1] + 0.0006, p[2]], 0.0054, 'gun', { h: 0.007, wash: null, rot: e * 2 + q });
    }
}
/*                                                                                                         */
function faces(t, fn) {
  for (const q of [1, -1]) {
    const [F, N] = q > 0 ? plane([0, 0, t / 2], X, Y) : plane([0, 0, -t / 2], NX, Y);
    fn(F, N, (P) => (q > 0 ? P : P.map((p) => [-p[0], p[1]])), q);
  }
}
/*                                                               */
function pierced(K, m, O, I, t, bev, steps, opt) {
  const g = K.g(m);
  slabZ(K, m, O, t, bev, 0, { top: false, bot: false, bevB: bev });
  const A = f.inset(O, bev);
  faces(t, (F, N, mir) => {
    f.ring2(g, F, N, mir(A), mir(I));
    cut(g, F, N, null, mir(I), steps, { ...opt, skin: false });
  });
}
/*                                                                                                        */
function post(K, m, top, slim = 1) {
  const nc = K.L(2, 1, 1),
    y0 = 0.01,
    w = 0.0145 * slim,
    ft = 0.032 * slim,
    t = 0.019;
  const knee = Math.min(0.048, top - 0.03);
  const O = fillet(
    [
      [-ft, y0, 0],
      [ft, y0, 0],
      [ft, y0 + 0.011, 0.003],
      [w, knee, 0.02],
      [w * 0.95, top - 0.02, 0.014],
      [0.021, top, 0.002],
      [0.021, top + 0.004, 0],
      [-0.021, top + 0.004, 0],
      [-0.021, top, 0.002],
      [-w * 0.95, top - 0.02, 0.014],
      [-w, knee, 0.02],
      [-ft, y0 + 0.011, 0.003],
    ],
    0.003,
    nc,
  );
  const s0 = 0.034,
    s1 = top - 0.031;
  if (K.mid && s1 - s0 > 0.016)
    pierced(
      K,
      m,
      O,
      rrect(0.013, s1 - s0, 0.0064, nc, 0, (s0 + s1) / 2),
      t,
      0.0018,
      [
        [0.0015, 0.0015, 0.1],
        [0.0015, t / 2, 0.7],
      ],
      { open: true },
    );
  else slabZ(K, m, O, t, 0.0018);
  if (K.mid) slabY(K, m, rrect(ft * 2 + 0.004, t + 0.012, 0.006, 1), y0, y0 + 0.006, 0.002, { cavB: 0.45 });
  for (const q of [-1, 1]) {
    const a = t / 2 - 0.003;
    const G2 = fillet(
      [
        [q * a, y0, 0],
        [q * 0.034, y0, 0],
        [q * 0.034, y0 + 0.008, 0.003],
        [q * (a + 0.012), y0 + 0.02, 0.02],
        [q * (a + 0.004), y0 + 0.034, 0.004],
        [q * a, y0 + 0.036, 0],
      ],
      0.003,
      1,
    );
    slabF(K, 'gold', G2, [0, 0, 0], Z, Y, -0.0045, 0.0045, 0.0015);
  }
  if (K.mid) {
    on(K, [0, top - 0.023, t / 2 - 0.0004], Z, () => pinHead(K, [0, 0, 0], 0.0045, 'ti', 0.003));
    on(K, [0, top - 0.023, -t / 2 + 0.0004], NZ, () => pinHead(K, [0, 0, 0], 0.0045, 'ti', 0.002));
  }
}
/*                                                                      */
function boltBlock(K, m, x0, x1, y0, y1, hw, bx, r = 0.0055) {
  const nc = K.L(2, 1, 1),
    bev = 0.0035,
    cx = (x0 + x1) / 2,
    L = x1 - x0;
  const O = fillet(
    [
      [x1, -hw, 0.004],
      [x1, hw, 0.004],
      [x0, hw, 0.012],
      [x0, -hw, 0.012],
    ],
    0.006,
    nc,
  );
  if (K.q === 2) {
    slabY(K, m, O, y0, y1, bev, { bot: true });
    capScrew(K, [bx, y1 - 0.003, 0], r, 'ti', { h: 0.0036 });
    return;
  }
  slabY(K, m, O, y0, y1, bev, { bot: true, top: false });
  const [F, N] = planeY(y1),
    g = K.g(m),
    dep = 0.007,
    C = circle(r + 0.0026, K.L(12, 8), bx, 0);
  f.ring2(
    g,
    F,
    N,
    f.inset(
      O.map((p) => [p[0], -p[1]]),
      bev,
    ),
    C,
  );
  cut(
    g,
    F,
    N,
    null,
    C,
    [
      [0.001, 0.001, 0.05],
      [0.001, dep, 0.7],
    ],
    { fcav: 0.6, skin: false },
  );
  capScrew(K, [bx, y1 - dep, 0], r, 'ti', { h: dep + 0.0006, rot: bx * 90 });
}
/* 
                                                                                                   
                                                                                                            
 */
function housing(K, m, x0, x1, y0, y1, hw, ch, cuts) {
  const g = K.g(m),
    zt = hw - ch,
    ya = y0 + ch,
    yb = y1 - ch;
  const S = [
    [zt, y0],
    [hw, ya],
    [hw, yb],
    [zt, y1],
    [-zt, y1],
    [-hw, yb],
    [-hw, ya],
    [-zt, y0],
  ];
  const map = (i, a, b) => [i ? x1 : x0, b, a],
    mapN = (i, na, nb) => [0, nb, na];
  for (const i of [7, 0, 2, 4, 6]) sweepP(K, m, [S[i], S[(i + 1) % 8]], 2, map, mapN, { us: [x0, x1] });
  cap(g, S, (u, v, w) => [w, v, u], x0, NX);
  cap(g, S, (u, v, w) => [w, v, u], x1, X);
  const lay = ([F, N], sg, v0, v1, list) => {
    const L = list
      .map((c) => (sg > 0 ? c : { ...c, u0: -c.u1, u1: -c.u0, loop: c.loop.map((p) => [-p[0], p[1]]) }))
      .sort((a, b) => a.u0 - b.u0);
    let u = sg > 0 ? x0 : -x1;
    const end = sg > 0 ? x1 : -x0;
    for (const c of L) {
      if (c.u0 - u > 1e-6) f.face(g, F, N, u, v0, c.u0, v1);
      cut(g, F, N, [c.u0, v0, c.u1, v1], c.loop, c.steps, c.opt);
      u = c.u1;
    }
    if (end - u > 1e-6) f.face(g, F, N, u, v0, end, v1);
  };
  lay(planeY(y1), 1, -zt, zt, cuts.top || []);
  lay(plane([0, 0, hw], X, Y), 1, ya, yb, cuts.side || []);
  lay(plane([0, 0, -hw], NX, Y), -1, ya, yb, cuts.side || []);
}
/*                                                                                                 */
function endFit(K, e) {
  const m = 'goldD',
    y1 = 0.0145,
    y0 = -0.0145,
    hw = 0.0205,
    nc = K.L(2, 1, 1),
    ch = 0.0035;
  const long = e > 0.06,
    px = long ? e - 0.018 : 0.026,
    bx = long ? 0.008 : 0.006,
    x0 = -0.013;
  const O = fillet(
    [
      [-0.011, -0.031, 0.004],
      [0.027, -0.031, 0.004],
      [0.029, -0.022, 0.008],
      [Math.min(e - 0.004, 0.04), y0 + 0.003, 0],
      [-0.012, y0 + 0.003, 0],
    ],
    0.004,
    nc,
  );
  slabZ(K, m, O, 0.032, 0.003);
  const r = long ? 0.0066 : 0.0056,
    rb = r + 0.0028,
    d2 = 0.007,
    n = K.L(12, 8),
    rp = 0.0088,
    dp = 0.004;
  const bore = (u, rr, d) => ({
    u0: u - rr - 0.0015,
    u1: u + rr + 0.0015,
    loop: circle(rr, n, u, 0),
    steps: [
      [0.0012, 0.0012, 0.05],
      [0.0012, d, 0.75],
    ],
    opt: { fcav: 0.7 },
  });
  const slot = (a, b, h) => ({
    u0: a - 0.002,
    u1: b + 0.002,
    loop: rrect(b - a, h, h * 0.45, K.L(2, 1), (a + b) / 2, 0),
    steps: pocketSteps(K, 0.0035, 0.001, 0.0012, 0.6),
    opt: { fcav: 0.45 },
  });
  housing(K, m, x0, e, y0, y1, hw, ch, {
    top: [bore(bx, rb, d2), ...(long ? [slot(bx + rb + 0.01, e - 0.008, 0.016)] : [])],
    side: [bore(px, rp, dp), ...(long ? [slot(x0 + 0.008, px - rp - 0.009, 0.012)] : [])],
  });
  capScrew(K, [bx, y1 - d2, 0], r, 'ti', { h: d2 + 0.0008, rot: 1.1 });
  on(K, [px, 0, hw - dp], Z, () => capScrew(K, [0, 0, 0], 0.006, 'gun', { h: 0.0062, rot: 0.4 }));
  on(K, [px, 0, -hw + dp], NZ, () => studNut(K, [0, 0, 0], 0.0042, 'ti', { nut: 'gun', wash: null, out: 0.0065 }));
  if (K.mid) {
    extrusion(K, 'dark', e - 0.001, e + 0.0018, 0.0008, false, null, true);
    extrusion(K, 'gold', e + 0.0018, e + 0.009, 0.002, true, null, true);
  } else extrusion(K, 'gold', e, e + 0.008, 0.002, true);
  if (e > 0.07) {
    const n = K.L(14, 10, 8),
      sd = K.L(6, 4, 4),
      pr = [];
    for (let i = 0; i <= sd; i++) {
      const a = -PI / 2 + (i / sd) * TAU;
      pr.push([0.012 + Math.cos(a) * 0.0035, Math.sin(a) * 0.0035, 0.25 * Math.max(0, -Math.cos(a))]);
    }
    K.at(M(T(0.062, -0.027, 0), RX(PI / 2)), () => turn(K.g('ti'), pr, n, { crease: 1.4 }));
    if (K.mid) block(K, m, 0.014, 0.006, 0.012, [0.062, y0 - 0.002, 0], 0.003, 0.0012, { top: false });
  }
}
/*                                                                                     */
function standoff(K, h) {
  pad(K, 0.07, 0.11);
  post(K, 'gold', h - 0.004, 0.9);
  const w = HW,
    d = HD,
    t = 0.0045;
  const C = fillet(
    [
      [-w - t, h - 0.001, 0.0012],
      [-w - t, h - d * 0.5, 0.006],
      [-w * 0.75, h - d - 0.008, 0.006],
      [w * 0.75, h - d - 0.008, 0.006],
      [w + t, h - d * 0.5, 0.006],
      [w + t, h - 0.001, 0.0012],
      [w - 0.001, h - 0.001, 0],
      [w - 0.001, h - d * 0.4, 0],
      [w * 0.7, h - d + 0.001, 0],
      [-w * 0.7, h - d + 0.001, 0],
      [-w + 0.001, h - d * 0.4, 0],
      [-w + 0.001, h - 0.001, 0],
    ],
    0.002,
    1,
  );
  slabF(K, 'goldD', C, [0, 0, 0], Z, Y, -0.024, 0.024, 0.0018);
  if (K.mid)
    for (const q of [-1, 1])
      on(K, [0, h - 0.0075, q * (w + t - 0.0006)], [0, 0, q], () =>
        capScrew(K, [0, 0, 0], 0.0038, 'ti', { h: 0.0032 }),
      );
}
function tClamp(K, len) {
  boltBlock(K, 'goldD', len - 0.085, len - 0.015, -0.015, 0.015, 0.022, len - 0.06);
  if (K.mid) extrusion(K, 'dark', len - 0.0868, len - 0.084, 0.0006);
  K.at(M(T(len, 0, 0), RY(PI / 2)), () => {
    const O = rrect(0.046, 0.032, 0.009, K.L(2, 1, 1));
    for (const [a, b] of K.mid
      ? [
          [-0.05, -0.0012],
          [0.0012, 0.05],
        ]
      : [[-0.05, 0.05]])
      slabF(K, 'goldD', O, [b, 0, 0], Z, Y, 0, b - a, 0.002);
    if (K.mid)
      slabF(K, 'dark', rrect(0.042, 0.028, 0.008, 1), [0.002, 0, 0], Z, Y, 0, 0.004, 0, { top: false, bot: false });
    for (const q of [-1, 1]) hexBolt(K, [q * 0.036, 0.016, 0], 0.005, 'gun', { h: 0.006, wash: null, rot: q });
  });
}
/*                                                                                                               */
function wornBar(K, q, xa, xb) {
  const r = q.r,
    T0 = tablesFor({ rails: [{ id: r.run, from: r.from, to: r.to }] });
  const grips = r.held || [...(T0.held[r.run] || []), ...(T0.also[r.run] || []).slice(0, 1)];
  const S = section(K, 0, 'gold', 'goldD'),
    across = (a, b) => a + Math.sign(a) * Math.max(0, HD - 0.002 - Math.abs(b)) * (Math.abs(a) > 0.012 ? 1 : 0);
  for (const g of x13hardBar(xa, xb, grips, Math.round(q.len * 10))) {
    const G = ['gold', 'goldD'].map((m) => K.g(m)),
      n0 = G.map((m) => m.nv);
    sweepP(
      K,
      'gold',
      S,
      2,
      (i, a, b) => [i ? g.b : g.a, b, a],
      (i, na, nb) => [0, nb, na],
      { closed: true, us: [g.u, g.u + (g.b - g.a) * g.k], crease: 0.6 },
    );
    const F = q.frame;
    G.forEach((m, j) => {
      for (let i = n0[j]; i < m.nv; i++) {
        const o = i * k.G.VS,
          v = m.v,
          dx = v[o] - F[12],
          dy = v[o + 1] - F[13],
          dz = v[o + 2] - F[14];
        v[o + 7] = X13_OFF + g.v + across(dx * F[8] + dy * F[9] + dz * F[10], dx * F[4] + dy * F[5] + dz * F[6]);
      }
    });
  }
}
export function denseRail(K, q) {
  const { r, len, x0, x1 } = q;
  K.at(q.frame, () => {
    wornBar(K, q, x0 + 0.02, r.joins ? x1 - 0.03 : x1 - 0.02);
    for (const { x, s, e, px, drop } of q.ends) {
      K.at(M(T(x, 0, 0), RY(s > 0 ? 0 : PI)), () => K.stamp('end' + e, (S) => endFit(S, e)));
      const top = +(drop - 0.012).toFixed(4);
      K.at(M(T(px, -drop, 0), RY(s > 0 ? 0 : PI)), () => {
        K.stamp('pad', (S) => pad(S));
        K.stamp('post' + top, (S) => post(S, 'gold', top));
      });
    }
    if (r.joins) tClamp(K, len);
    for (const { x, drop } of q.mids) {
      const h = +drop.toFixed(4);
      K.at(T(x, -drop, 0), () => K.stamp('so' + h, (S) => standoff(S, h)));
    }
  });
}
