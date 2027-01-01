import { X, makeRng } from './kit.js';
import {
  PI,
  TAU,
  clamp,
  mix,
  ss,
  V,
  curve,
  Prof,
  soften,
  profNormals,
  Plan,
  mirrorHalf,
  run,
  course,
  cap,
  turn,
  frames,
  loft,
  ring,
  rod,
  lump,
  block,
  facing,
} from './ground-font-geo.js';
import {
  strap,
  sScroll,
  spiral,
  even,
  eye,
  web,
  leaf,
  rosette,
  turn0,
  dentil,
  swag,
  drop,
  scallop,
  urn,
} from './ground-font-carve.js';
export const D = { AW: 0.32, ZN: 0.44, DEP: 0.27, YS: 1.88, YP: 1.02, YE: 2.3, YW: 1.3 };
const lod =
  (a = 0.06, b = 0.14) =>
  (c) =>
    c.z < 0.0 && c.nz < 0.3 ? b : c.x > 0.6 && c.nz < 0.3 ? a * 1.6 : a;
export function corniceProf(y, k = 1, h = 1) {
  const p = new Prof(0, y, 0.2).by(0.008 * k, 0.004 * h, 1).bead(0.018 * h, 0.009 * k, 3);
  p.by(0.004 * k, 0.002, 1)
    .by(0.02 * k, 0.022 * h, 2)
    .up(0.03 * h, 1);
  const dent = p.last[1] - 0.03 * h;
  p.by(0.03 * k, 0.004 * h, 1)
    .by(0.008 * k, 0.008 * h, 1)
    .up(0.026 * h, 1)
    .by(0.006 * k, 0.003, 1)
    .fn(5, (t) => [0.034 * k * t, 0.036 * h * (t - 0.12 * Math.sin(t * TAU))])
    .up(0.014 * h, 1)
    .by(-0.012 * k, 0.008 * h, 1);
  const out = p.p;
  out.dent = [dent, 0.032 * k];
  return out;
}
function ashlar(g, plan, y0, y1, rows, len, o = {}) {
  const u0 = o.u0 ?? 0,
    u1 = o.u1 ?? plan.L;
  for (let r = 0; r < rows; r++) {
    const a = mix(y0, y1, r / rows),
      b = mix(y0, y1, (r + 1) / rows),
      bev = o.rust || 0.012,
      gap = 0.005;
    const H = b - a,
      P = [
        [-bev * 0.8, a + gap / 2],
        [-bev * 0.15, a + gap / 2 + bev * 0.5],
        [0, a + bev * 1.6],
      ];
    const m = Math.max(1, Math.round(H / (o.vstep || 0.12)));
    for (let j = 1; j < m; j++) P.push([o.bulge || 0, mix(a + bev * 1.6, b - bev * 1.6, j / m)]);
    P.push([0, b - bev * 1.6], [-bev * 0.15, b - gap / 2 - bev * 0.5], [-bev * 0.8, b - gap / 2]);
    const PP = softenish(P, a, b, gap);
    const n = Math.max(1, Math.round((u1 - u0) / len)),
      cuts = [];
    if (plan.closed && o.u0 === undefined) cuts.push(...plan.ends(n, (r % 2) * 0.5 + 0.25, 0.25, g.rng));
    else {
      cuts.push(u0);
      for (let i = 1; i <= n; i++) {
        const u = u0 + ((i - (r % 2 ? 0.5 : 0)) / n) * (u1 - u0) + (g.rand(-0.06, 0.06) * (u1 - u0)) / n;
        if (u > u0 + 0.08 && u < u1 - 0.08) cuts.push(u);
      }
      cuts.push(u1);
    }
    course(g, plan, PP, n, {
      cuts,
      raw: true,
      step: o.step || lod(),
      jitter: o.jitter ?? 0.005,
      joint: 0.03,
      off: o.off || 0,
      mod: o.mod,
      skip: o.skip,
      gap,
    });
  }
  const c = g.cav,
    k = g.lock;
  g.cav = 1;
  g.lock = 1;
  run(g, plan.span(u0, u1, 0.25), [
    [-0.022, y0],
    [-0.022, y1],
  ]);
  g.cav = c;
  g.lock = k;
}
const softenish = (P, a, b, gap) => [[P[0][0] - 0.02, a], ...P, [P[P.length - 1][0] - 0.02, b]];
export function panel(g, w, h, o = {}) {
  const f = o.f || 0.03,
    pr = o.pr || 0.018;
  const loop = (inset) => {
    const pts = [],
      hw = w / 2 - inset,
      hh = h / 2 - inset,
      c = Math.min(o.chamfer ?? 0, hw * 0.5);
    const C = c
      ? [
          [-hw + c, -hh],
          [hw - c, -hh],
          [hw, -hh + c],
          [hw, hh - c],
          [hw - c, hh],
          [-hw + c, hh],
          [-hw, hh - c],
          [-hw, -hh + c],
        ]
      : [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh],
        ];
    const seg = C.map((a, i) =>
      Math.max(1, Math.round(Math.hypot(C[(i + 1) % C.length][0] - a[0], C[(i + 1) % C.length][1] - a[1]) / 0.12)),
    );
    loop.seg = loop.seg || seg;
    for (let i = 0; i < C.length; i++) {
      const a = C[i],
        b = C[(i + 1) % C.length],
        nn = loop.seg[i];
      for (let k = 0; k < nn; k++) pts.push([mix(a[0], b[0], k / nn), mix(a[1], b[1], k / nn)]);
    }
    pts.push(pts[0]);
    return pts;
  };
  const sec = [
    [-0.004, -0.01],
    [0, pr * 0.5],
    [0.006, pr],
    [f * 0.6, pr],
    [f * 0.75, pr * 0.5],
    [f, pr * 0.3],
    [f + 0.006, 0.004],
  ];
  const Ls = sec.map((s) => loop(s[0]));
  g.surf(
    Ls[0].length - 1,
    sec.length - 1,
    (i, j, q) => {
      q[0] = Ls[j][i][0];
      q[1] = Ls[j][i][1];
      q[2] = sec[j][1];
      q[5] = j === 0 || j > 4 ? 0.9 : 0;
      q[6] = j === 2 ? 0.4 : 0;
    },
    { out: [0, 0, 1] },
  );
  const iw = w - 2 * f - 0.04,
    ih = h - 2 * f - 0.04;
  if (o.field !== false && iw > 0.03 && ih > 0.03)
    block(g, -iw / 2, iw / 2, -ih / 2, ih / 2, -0.02, 0.01, 0.009, { faces: 'xXyYZ', step: 0.07 });
}
export function faceFrame(a, b, y) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    L = Math.hypot(dx, dz);
  return { xf: facing([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], -dz / L, dx / L), L };
}
export function sideFrame(a, b, y, sd) {
  return sd > 0 ? faceFrame(a, b, y) : faceFrame([-b[0], b[1]], [-a[0], a[1]], y);
}
const POD = [
  [0, 0.47],
  [0.8, 0.47],
  [0.925, 0.345],
  [0.925, -0.06, 0.012],
  [0.7, -0.24, -0.03],
  [0.5, -0.4, 0.05],
  [0, -0.6],
];
export const podPlan = new Plan(mirrorHalf(POD), true, 0.015);
function sunk(g, w, h, m0, k, map, su = 0.06, opt = {}, mv = m0) {
  const S = SUNK,
    E = S[S.length - 1][0] * k;
  const ax = (L, st, m = m0) => {
    const o = [[0, -1], ...S.map((s, i) => [m + s[0] * k, i])],
      n = Math.max(1, Math.round((L - 2 * (m + E)) / st));
    for (let i = 1; i < n; i++) o.push([mix(m + E, L - m - E, i / n), S.length - 1]);
    return [...o, ...S.map((s, i) => [L - m - s[0] * k, i]).reverse(), [L, -1]];
  };
  const U = ax(w, su),
    W = ax(h, 0.1, mv || m0);
  return g.surf(
    U.length - 1,
    W.length - 1,
    (i, j, q) => {
      const s = S[Math.min(U[i][1], W[j][1])];
      map(q, U[i][0], W[j][0], s ? s[1] * k : 0);
      q[5] = s ? s[2] : 0;
    },
    opt,
  );
}
const SUNK = [
  [0, 0, 0],
  [0.006, 0, 0],
  [0.008, -0.008, 0.3],
  [0.014, -0.012, 0.4],
  [0.024, -0.016, 0.1],
  [0.027, -0.03, 0.8],
  [0.036, -0.036, 0.9],
  [0.05, -0.036, 0.6],
  [0.052, -0.03, 0.2],
  [0.07, -0.012, 0],
  [0.078, -0.01, 0],
];
export const face = (g, a, b, y0, y1, m, k = 1) => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    tx = (b[0] - a[0]) / L,
    tz = (b[1] - a[1]) / L;
  g.stone();
  sunk(g, L, y1 - y0, m, k, (q, u, v, d) => {
    q[0] = a[0] + tx * u - tz * d;
    q[1] = y0 + v;
    q[2] = a[1] + tz * u + tx * d;
  });
};
export const baseProf = (y) => [
  [0.055, -0.6],
  [0.055, y - 0.008],
  [0.05, y],
  [0.034, y + 0.006],
  ...new Prof(0.034, y + 0.012)
    .bead(0.045, 0.022, 5)
    .by(-0.014, 0.004, 1)
    .up(0.01, 1)
    .fn(4, (t) => [0.02 * (Math.cos((t * PI) / 2) - 1), 0.04 * Math.sin((t * PI) / 2)])
    .up(0.01, 1).p,
];
export function podium(g) {
  g.mark('podium');
  g.stone();
  g.kind = 8;
  run(g, podPlan.span(0, podPlan.L, 0.1), baseProf(0.1));
  const y0 = 0.22,
    y1 = 0.9;
  for (const sd of [1, -1])
    for (const [a, b, m, k] of [
      [[0.24, 0.47], POD[1], 0.07, 1.3],
      [POD[2], POD[3], 0.05, 1.1],
    ]) {
      const M = (p) => [-p[0], p[1]];
      if (sd > 0) face(g, a, b, y0, y1, m, k);
      else face(g, M(b), M(a), y0, y1, m, k);
    }
  run(g, podPlan.span(0.8, 0.975, 0.1), [
    [-0.001, y0],
    [-0.001, y1],
  ]);
  run(g, podPlan.span(podPlan.L - 0.975, podPlan.L - 0.8, 0.1), [
    [-0.001, y0],
    [-0.001, y1],
  ]);
  g.kind = 0;
  g.surf(4, 3, (i, j, q) => {
    q[0] = mix(-0.27, 0.27, i / 4);
    q[1] = mix(y0, 0.76, j / 3);
    q[2] = 0.468;
  });
  ashlar(g, podPlan, y0 - 0.015, y1 + 0.03, 3, 0.5, { u0: 1.37, u1: podPlan.L - 1.37, rust: 0.008 });
  const cp = [
    [-0.005, 0.895],
    [0.012, 0.9],
    [0.02, 0.912],
    [0.016, 0.922],
    [0.03, 0.935],
    [0.044, 0.952],
    [0.05, 0.958],
    [0.05, 0.995],
    [0.044, D.YP],
    [-0.03, D.YP + 0.002],
  ];
  const cx0 = 0.76,
    cc = new Plan([[cx0, 0.47], ...mirrorHalf(POD).slice(1), [-cx0, 0.47]], false, 0.012);
  const cuts = [0];
  for (let i = 1; i < 7; i++) cuts.push((cc.L * i) / 7 + g.rand(-0.1, 0.1));
  cuts.push(cc.L);
  course(g, cc, cp, 7, { cuts, step: lod(0.06, 0.14), back: true });
  for (const s of [1, -1]) g.poly([...cp.map((p) => [s * cx0, p[1], 0.47 + p[0]]), [s * cx0, 0.895, 0.44]], [-s, 0, 0]);
  g.cav = 0.5;
  g.poly(
    [
      [-0.78, 0.9, 0.468],
      [0.78, 0.9, 0.468],
      [0.78, 0.95, 0.468],
      [-0.78, 0.95, 0.468],
    ],
    [0, 0, 1],
  );
  g.cav = 0;
  const { edge, fillet } = APSE,
    e = 0.02,
    L = [[-cx0 + 0.01, edge - e]],
    cxf = D.AW + fillet;
  for (let i = 0; i <= 4; i++) {
    const a = ((i / 4) * PI) / 2;
    L.push([-(cxf - Math.sin(a) * (fillet - e)), edge - fillet + Math.cos(a) * (fillet - e)]);
  }
  for (let i = 0; i <= 12; i++) {
    const a = mix(-PI / 2, PI / 2, i / 12);
    L.push([Math.sin(a) * (D.AW + e), APSE.zc - Math.cos(a) * (APSE.rz + e)]);
  }
  for (let i = 4; i >= 0; i--) {
    const a = ((i / 4) * PI) / 2;
    L.push([cxf - Math.sin(a) * (fillet - e), edge - fillet + Math.cos(a) * (fillet - e)]);
  }
  L.push([cx0 - 0.01, edge - e]);
  g.stone();
  cap(g, cc, D.YP - 0.004, -0.01, 1, 0.12, L);
}
const JA = [0.405, D.ZN],
  PA = [0.425, D.ZN - 0.07],
  CANG = 0.72,
  CN = [Math.sin(CANG), Math.cos(CANG)],
  T2 = [Math.cos(CANG), -Math.sin(CANG)];
const PB = [PA[0] + T2[0] * 0.19, PA[1] + T2[1] * 0.19],
  PC = [PB[0], 0.04],
  PD = [0.45, -0.16],
  PE = [0, -0.44];
const CMID = [(PA[0] + PB[0]) / 2, (PA[1] + PB[1]) / 2];
export const CPOS = [CMID[0] + CN[0] * 0.045, CMID[1] + CN[1] * 0.045];
function openPlan(H, r) {
  const out = H.map((p) => [p[0], p[1], p[2] || 0]);
  for (let i = H.length - 1; i >= 1; i--) {
    out[out.length - 1][2] = H[i - 1][2] || 0;
    out.push([-H[i - 1][0], H[i - 1][1], 0]);
  }
  return new Plan(out, false, r);
}
const CORE = [[D.AW, D.ZN], JA, PA, PB, [...PC, -0.02], [...PD, 0.1], PE];
export const corePlan = openPlan(CORE, 0.008);
const onC = (t, n) => [CMID[0] + T2[0] * t + CN[0] * n, CMID[1] + T2[1] * t + CN[1] * n];
export const entPlan = new Plan(
  mirrorHalf([
    [0, D.ZN, 0.02],
    JA,
    onC(-0.08, 0.02),
    onC(-0.08, 0.125),
    onC(0.08, 0.125),
    onC(0.08, 0.03),
    [PB[0], PB[1] - 0.01],
    [...PC, -0.02],
    [...PD, 0.1],
    PE,
  ]),
  true,
  0.01,
);
const AW8 = 0.09,
  abacus = new Plan(
    [
      [-AW8 * 0.9, -0.07],
      [-AW8, AW8 * 0.75],
      [-AW8 * 0.85, AW8 * 0.92, -0.012],
      [AW8 * 0.85, AW8 * 0.92],
      [AW8, AW8 * 0.75],
      [AW8 * 0.9, -0.07],
    ],
    false,
    0,
  );
function column(g, sd) {
  g.at(facing([sd * CPOS[0], 0, CPOS[1]], sd * CN[0], CN[1]), () => {
    g.stone();
    const base = new Plan(
        [
          [-0.088, -0.08],
          [-0.088, 0.085],
          [0.088, 0.085],
          [0.088, -0.08],
        ],
        false,
        0.006,
      ),
      BS = base.span(0, base.L, 0.09);
    run(
      g,
      BS,
      soften(
        [
          [0.018, D.YP - 0.02],
          [0.018, D.YP + 0.06],
          [0.012, D.YP + 0.07],
          [0.004, D.YP + 0.078],
          [0, D.YP + 0.09],
        ],
        0.004,
      ),
    );
    g.stone();
    run(g, BS, [
      [0, 1.1],
      [0, 1.17],
      [0, 1.24],
    ]);
    g.at(X.translate(0, 1.175, 0.085), () => panel(g, 0.13, 0.1, { f: 0.018, pr: 0.01 }));
    g.stone();
    run(
      g,
      BS,
      soften(
        new Prof(0, 1.235, 0.2)
          .by(0.008, 0.004, 1)
          .bead(0.014, 0.007, 3)
          .ovolo(0.012, 0.02, 2)
          .up(0.025, 1)
          .by(-0.006, 0.006, 1).p,
        0.003,
      ),
    );
    cap(g, base, 1.3045, 0.015);
    const y0 = 1.305,
      y1 = D.YE;
    g.stone();
    block(g, -0.092, 0.092, y0 - 0.004, y0 + 0.04, -0.08, 0.09, 0.005, { faces: 'xXYZ' });
    const yb = y0 + 0.04,
      arc = { a0: -2.3, a1: 2.3 };
    turn(
      g,
      new Prof(0.092, yb, 0.2)
        .bead(0.036, 0.008, 4)
        .by(-0.012, 0.004, 1)
        .scotia(0.01, 0.026, 3)
        .by(-0.004, 0.003, 1)
        .bead(0.024, 0.008, 3)
        .by(-0.012, 0.006, 1)
        .up(0.012, 1).p,
      24,
      arc,
    );
    const s0 = yb + 0.112,
      s1 = y1 - 0.15,
      R0 = 0.064,
      fl = 10,
      per = 6;
    const seg = 8 * per;
    const drums = [s0, mix(s0, s1, g.rand(0.34, 0.42)), mix(s0, s1, g.rand(0.68, 0.76)), s1];
    for (let k = 0; k < 3; k++) {
      g.stone();
      const a = drums[k] + 0.0015,
        b = drums[k + 1] - 0.0015,
        dx = g.rand(-0.0025, 0.0025),
        rows = [];
      const rr = (y) => {
        const t = (y - s0) / (s1 - s0);
        return R0 * (1 + 0.03 * Math.sin(t * 2.4) - 0.13 * t * t);
      };
      rows.push([rr(a) - 0.006, a]);
      const n = Math.ceil((b - a) / 0.07);
      for (let j = 0; j <= n; j++) {
        const y = mix(a + 0.006, b - 0.006, j / n);
        rows.push([rr(y), y]);
      }
      rows.push([rr(b) - 0.006, b]);
      if (k === 0) {
        rows.splice(2, 0, [rr(a + 0.03), a + 0.03]);
      }
      if (k === 2) rows.splice(rows.length - 2, 0, [rr(b - 0.035), b - 0.035]);
      rows.sort((p, q) => p[1] - q[1]);
      const span = (8 / fl) * TAU;
      turn(g, rows, seg, {
        raw: true,
        a0: -span / 2,
        a1: span / 2,
        x: dx,
        mod: (an, i, j, res, q) => {
          const y = res[1],
            ph = (i % per) / per,
            f = Math.sqrt(Math.sin(clamp(ph / 0.83, 0, 1) * PI)),
            end = Math.min(ss(s0 + 0.025, s0 + 0.06, y), ss(s1 - 0.03, s1 - 0.065, y));
          const cable = ss(s0 + 0.3, s0 + 0.27, y);
          const dep = 0.015 * f * end * (1 - 0.4 * cable);
          res[0] -= dep;
          q[5] = 0.9 * f * end * (1 - 0.4 * cable) + (j === 0 || j === rows.length - 1 ? 0.6 : 0);
        },
      });
    }
    g.stone();
    g.kind = 6;
    const rc = 0.057;
    turn(
      g,
      [
        [rc - 0.004, s1 - 0.006],
        [rc + 0.009, s1 + 0.004],
        [rc + 0.011, s1 + 0.012],
        [rc + 0.002, s1 + 0.02],
        [rc, s1 + 0.03],
        [rc + 0.003, s1 + 0.06],
      ],
      20,
      {
        ...arc,
        raw: true,
        mod: (a, i, j, r, q) => {
          q[5] = j > 3 ? 0.5 : 0;
        },
      },
    );
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.6,
        sp = [];
      for (let i = 0; i < 7; i++) {
        const t = i / 6,
          r = rc + 0.003 + 0.012 * t + 0.02 * t ** 4;
        sp.push([
          Math.sin(a) * r,
          s1 + 0.02 + 0.058 * Math.min(1, t * 1.15) - Math.max(0, t - 0.87) * 0.08,
          Math.cos(a) * r,
        ]);
      }
      leaf(g, sp, [Math.cos(a), 0, -Math.sin(a)], 0.024, { nu: 4, lobes: 2, open: true, cup: -0.15, th: 0.006 });
    }
    turn(
      g,
      [
        [rc, s1 + 0.07],
        [rc + 0.012, s1 + 0.078],
        [rc + 0.022, s1 + 0.09],
        [rc + 0.026, s1 + 0.102],
        [rc + 0.02, s1 + 0.112],
        [rc - 0.01, s1 + 0.115],
      ],
      36,
      {
        ...arc,
        raw: true,
        mod: (a, i, j, r, q) => {
          if (j > 0 && j < 5) {
            const e = Math.sin(((i % 4) / 4) * PI);
            r[0] += 0.007 * e;
            q[5] = 0.6 * (1 - e);
          }
        },
      },
    );
    for (const s of [1, -1])
      g.at(X.chain(X.translate(s * 0.03, s1 + 0.1, 0.02), X.scale(s, 1, 1), X.rotY(0.6)), () => {
        const sp = [
          [0.0, 0.018],
          [0.03, 0.024],
          [0.06, 0.022],
          ...spiral([0.075, -0.002], 0.024, 0.008, PI / 2 + 0.2, -1.4, 14),
        ];
        strap(
          g,
          sp,
          (t) => mix(0.011, 0.005, t),
          (t) => mix(0.03, 0.022, t),
        );
        turn0(g, () => lump(g, [0, 0, 0], [0.01, 0.03, 0.01], 6, 4), [0.075, -0.002, 0]);
      });
    run(g, abacus.span(0, abacus.L, 0.1), [
      [-0.04, y1 - 0.03],
      [-0.012, y1 - 0.028],
      [-0.006, y1 - 0.022],
      [-0.004, y1 - 0.012],
      [0.002, y1 - 0.006],
      [0.002, y1 + 0.005],
    ]);
    g.at(X.translate(0, y1 - 0.03, 0.08), () => rosette(g, 0.02, 0.022, 5));
    g.kind = 0;
  });
}
const REV = 0.05;
export const APSE = { zc: D.ZN - REV, rx: D.AW, rz: D.DEP - REV, y0: 0.9, edge: 0.495, fillet: 0.065 };
export const apseZ = (x) => APSE.zc - APSE.rz * Math.sqrt(Math.max(0, 1 - (x / APSE.rx) ** 2));
function apse(g) {
  g.mark('apse');
  g.kind = 2;
  g.stone();
  const { zc, rx, rz, y0 } = APSE;
  const pt = (a, k = 1) => [Math.sin(a) * rx * k, zc - Math.cos(a) * rz * k];
  const wallTop = D.YS - 0.07,
    bay = 0.5;
  const on = (q, a, d, y) => {
    q[0] = Math.sin(a) * (rx - d);
    q[2] = zc - Math.cos(a) * (rz - d);
    q[1] = y;
  };
  const yC = 1.13;
  g.kind = 8;
  for (const s of [1, -1])
    sunk(
      g,
      0.29,
      wallTop - yC,
      0.04,
      1,
      (q, u, v, d) => on(q, s * mix(bay, PI / 2, u / 0.29), d, yC + v),
      0.025,
      { flip: s < 0 },
      0.06,
    );
  g.kind = 2;
  g.surf(40, 72, (i, j, q) => {
    on(q, mix(-bay, bay, i / 40), 0, j <= 66 ? mix(y0, 1.56, j / 66) : mix(1.56, wallTop, (j - 66) / 6));
    if (q[1] < 0.96) q[8] = 0.8;
  });
  for (const s of [1, -1])
    g.surf(12, 6, (i, j, q) => {
      on(q, mix(s < 0 ? -PI / 2 : bay, s < 0 ? -bay : PI / 2, i / 12), 0, mix(y0, yC, j / 6));
      if (q[1] < 0.96) q[8] = 0.8;
    });
  g.stone();
  for (const s of [1, -1]) {
    const dm = [
      [-0.005, yC - 0.05],
      [0.012, yC - 0.045],
      [0.02, yC - 0.03],
      [0.02, yC - 0.012],
      [0.01, yC - 0.004],
      [-0.01, yC],
    ];
    g.surf(
      16,
      dm.length - 1,
      (i, j, q) => on(q, s * mix(bay, PI / 2, i / 16), dm[j][0] - (i === 0 ? 0.03 : 0), dm[j][1]),
      { flip: s < 0 },
    );
  }
  for (const s of [1, -1])
    g.surf(
      2,
      10,
      (i, j, q) => {
        q[0] = s * rx;
        q[1] = mix(y0, D.YS, j / 10);
        q[2] = mix(zc, D.ZN + 0.003, i / 2);
        if (q[1] < 0.96) q[8] = 0.8;
      },
      { out: [-s, 0, 0] },
    );
  g.stone();
  const imp = soften(
    [
      [0, wallTop - 0.004],
      [0.012, wallTop],
      [0.012, wallTop + 0.02],
      [0.024, wallTop + 0.035],
      [0.03, wallTop + 0.04],
      [0.03, D.YS - 0.006],
      [0.024, D.YS],
      [-0.01, D.YS],
    ],
    0.003,
  );
  g.surf(
    48,
    imp.length - 1,
    (i, j, q) => {
      const a = mix(-PI / 2, PI / 2, i / 48),
        p = pt(a);
      q[0] = p[0] - Math.sin(a) * imp[j][0];
      q[2] = p[1] + Math.cos(a) * imp[j][0];
      q[1] = imp[j][1];
    },
    {
      out: (i, j) => {
        const a = mix(-PI / 2, PI / 2, i / 48),
          N = profNormals(imp)[j];
        return [-Math.sin(a) * N[0], N[1], Math.cos(a) * N[0]];
      },
    },
  );
  g.stone();
  const ribs = 11,
    pr = 8,
    nu = ribs * pr,
    nv = 18;
  g.surf(
    nu,
    nv,
    (i, j, q) => {
      const u = i / nu,
        phi = u * PI,
        t = mix(0.08, 1, j / nv),
        th = (t * PI) / 2;
      const cx = -Math.cos(phi),
        cy = Math.sin(phi);
      let X0 = Math.sin(th) * cx,
        Y0 = Math.sin(th) * cy,
        Z0 = -Math.cos(th);
      const ph = (i % pr) / pr,
        fl = Math.pow(Math.sin(ph * PI), 0.7);
      const grow = ss(0.1, 0.35, t) * (1 - ss(0.9, 1.0, t)) * ss(0, 0.06, Math.min(u, 1 - u));
      const push = (fl - 0.35) * 0.13 * grow * (0.4 + 0.6 * t);
      const endc = ss(0.7, 0.95, t);
      const k = 1 + push * (1 - endc * (1 - fl) * 0.5);
      X0 *= k;
      Y0 *= k;
      Z0 *= k;
      q[0] = X0 * rx;
      q[1] = D.YS + Y0 * rx;
      q[2] = zc + Z0 * rz;
      q[5] = ss(0.2, 0.8, fl) * grow + 0.1;
    },
    {
      out: (i, j) => {
        const phi = (i / nu) * PI,
          th = ((j / nv) * PI) / 2;
        return [Math.sin(th) * Math.cos(phi), -Math.sin(th) * Math.sin(phi), Math.cos(th)];
      },
    },
  );
  for (let r = 1; r < ribs; r++) {
    const phi = (r / ribs) * PI,
      sp = [];
    for (let k = 0; k <= 12; k++) {
      const t = mix(0.2, 0.93, k / 12),
        th = (t * PI) / 2,
        kk = 1 - 0.35 * 0.13 * (0.4 + 0.6 * t) * ss(0.1, 0.35, t) * (1 - ss(0.9, 1, t));
      sp.push([
        -Math.cos(phi) * Math.sin(th) * kk * rx,
        D.YS + Math.sin(phi) * Math.sin(th) * kk * rx,
        zc - Math.cos(th) * kk * rz,
      ]);
    }
    rod(g, sp, (t) => 0.003 + 0.007 * Math.sin(Math.min(1, t * 1.05) * PI * 0.6) * (t > 0.9 ? 0.5 : 1), 5, {
      side: [Math.sin(phi), Math.cos(phi), 0],
    });
  }
  g.at(X.translate(0, D.YS, zc - rz), () => lump(g, [0, 0, 0], [0.06, 0.05, 0.04], 10, 6));
  g.surf(
    40,
    2,
    (i, j, q) => {
      const a = (i / 40) * PI;
      q[0] = -Math.cos(a) * rx;
      q[1] = D.YS + Math.sin(a) * rx;
      q[2] = mix(zc, D.ZN + 0.005, j / 2);
    },
    { out: (i) => [Math.cos((i / 40) * PI), -Math.sin((i / 40) * PI), 0] },
  );
  g.kind = 0;
}
const AVS = 0.87,
  AV = [
    [0, -0.01, 0.3],
    [0, 0.008, 0],
    [0.004, 0.016, 0],
    [0.011, 0.019, 0],
    [0.017, 0.013, 0.7],
    [0.02, 0.016, 0.3],
    [0.04, 0.018, 0.7],
    [0.043, 0.03, 0],
    [0.064, 0.032, 0.7],
    [0.067, 0.044, 0],
    [0.08, 0.046, 0.6],
    [0.087, 0.052, 0.2],
    [0.092, 0.062, 0],
    [0.096, 0.068, 0],
    [0.104, 0.068, 0],
    [0.108, 0.064, 0],
    [0.108, -0.01, 0.75],
  ].map(([d, h, c]) => [d * AVS, h > 0 ? h * 1.1 : h, c]);
const AVW = AV[AV.length - 1][0];
function sweepAV(g, n, at) {
  const T = [0, ...Array.from({ length: n + 1 }, (_, i) => 0.015 + (0.97 * i) / n), 1];
  g.stone();
  g.surf(
    T.length - 1,
    AV.length - 1,
    (i, j, q) => {
      const [d, h, c] = AV[j],
        e = i === 0 || i === T.length - 1,
        p = at(T[i], d);
      q[0] = p[0];
      q[1] = p[1];
      q[2] = D.ZN + h - (e && h > 0 ? 0.003 : 0);
      q[5] = e ? 0.5 : c;
      q[6] = c ? 0 : 0.3;
    },
    { out: [0, 0, 1] },
  );
}
function front(g) {
  g.mark('front');
  const { AW, ZN, YS, YE } = D,
    y = YS - 0.07;
  for (const s of [1, -1]) {
    g.stone();
    block(
      g,
      Math.min(s * 0.39, s * 0.56),
      Math.max(s * 0.39, s * 0.56),
      D.YP - 0.01,
      D.YP + 0.062,
      ZN - 0.12,
      ZN - 0.015,
      0.006,
      { faces: 'xXYZ', step: 0.06 },
    );
    block(
      g,
      Math.min(s * 0.39, s * 0.56),
      Math.max(s * 0.39, s * 0.56),
      D.YP + 0.05,
      1.28,
      ZN - 0.12,
      ZN - 0.03,
      0.006,
      { faces: 'xXYZ', step: 0.08 },
    );
    const cuts = [D.YP - 0.01, 1.3, 1.56, y];
    g.kind = 9;
    for (let k = 0; k < 3; k++) sweepAV(g, 8, (t, d) => [s * (AW + d), mix(cuts[k], cuts[k + 1], t)]);
    g.poly(
      [
        [s * (AW + AVW), D.YP - 0.01, ZN - 0.08],
        [s * (AW + AVW), YS, ZN - 0.08],
        [s * (AW + AVW), YS, ZN],
        [s * (AW + AVW), D.YP - 0.01, ZN],
      ],
      [s, 0, 0],
    );
    g.kind = 0;
    g.stone();
    const hI = [[AW, ZN - REV], [AW, ZN + 0.046], [AW + AVW + 0.006, ZN + 0.046], [AW + AVW + 0.006, ZN - 0.01], PA];
    const I = new Plan(s > 0 ? hI : hI.map((p) => [-p[0], p[1]]).reverse(), false, 0.005);
    const P = soften(
      [
        [0, y - 0.004],
        [0.012, y],
        [0.012, y + 0.02],
        [0.024, y + 0.035],
        [0.03, y + 0.04],
        [0.03, YS - 0.006],
        [0.024, YS],
        [-0.08, YS],
      ],
      0.003,
    );
    run(g, I.span(0, I.L, 0.03), [[-0.05, y - 0.004], ...P]);
    g.stone();
    g.surf(
      24,
      8,
      (i, j, q) => {
        const a = ((i / 24) * PI) / 2,
          r0 = AW + 0.01,
          ax = Math.cos(a) * r0,
          ay = YS + Math.sin(a) * r0;
        const cx = Math.cos(a),
          cy = Math.sin(a),
          m = Math.min(JA[0] / Math.max(cx, 1e-4), (YE - YS) / Math.max(cy, 1e-4));
        const t = j / 8;
        q[0] = s * mix(ax, cx * m, t);
        q[1] = mix(ay, YS + cy * m, t);
        q[2] = ZN;
      },
      { out: [0, 0, 1] },
    );
    g.at(X.translate(s * 0.345, YE - 0.07, ZN), () => rosette(g, 0.04, 0.028, 8));
  }
  const NV = 9;
  g.kind = 9;
  for (let v = 0; v < NV; v++)
    if (v !== 4)
      sweepAV(g, 8, (t, d) => {
        const a = ((v + t) / NV) * PI,
          r = AW + d;
        return [Math.cos(a) * r, YS + Math.sin(a) * r];
      });
  g.kind = 0;
  g.stone();
  g.at(X.translate(0, YS + AW - 0.035, 0), () => console3(g, ZN, 0.19, 0.1, 0.12));
}
const WING = [
  [0.52, 0.25],
  [0.8, 0.3, -0.015],
  [0.925, 0.22],
  [0.925, -0.02],
  [0.74, -0.16, -0.02],
  [0.5, -0.14],
];
function wing(g, sd) {
  const pts = sd > 0 ? WING : WING.map((p, i) => [-p[0], p[1], i ? WING[i - 1][2] || 0 : 0]).reverse();
  const plan = new Plan(pts, false, 0.012);
  const y0 = D.YP,
    y1 = D.YW - 0.0875;
  g.stone();
  run(
    g,
    plan.span(0, plan.L, 0.06),
    soften(new Prof(0.03, y0 - 0.01, 0.2).up(0.06, 1).by(-0.008, 0.008, 1).recta(-0.022, 0.035, 3).p, 0.004),
  );
  g.stone();
  const rows = [];
  for (let j = 0; j <= 6; j++) rows.push([0, mix(y0 + 0.09, y1 + 0.005, j / 6)]);
  run(g, plan.span(0, plan.L, 0.05), rows);
  for (const [i, w] of [
    [0, 0.14],
    [1, 0.11],
    [2, 0.18],
  ]) {
    const F = sideFrame(WING[i], WING[i + 1], (y0 + y1) / 2 + 0.045, sd);
    const shift = i === 0 ? sd * 0.04 : 0,
      back = i === 0 ? -0.015 : 0;
    g.stone();
    g.at(X.mul(F.xf, X.translate(shift, 0, back)), () => {
      panel(g, w, 0.09, { f: 0.016, pr: 0.012 });
    });
  }
  g.stone();
  run(g, plan.span(0, plan.L, 0.05), soften(corniceProf(y1, 0.55, 0.5).concat([[0.02, wingTop]]), 0.004));
  cap(g, plan, wingTop - 0.001, 0.03, 1, 0.1, [[sd * 0.5, 0.08]]);
}
export const wingTop = D.YW;
function greatVolute(g, sd) {
  const yt = wingTop - 0.004;
  g.at(X.chain(X.scale(sd, 1, 1), X.translate(0.54, yt, 0.13), X.rotY(-0.08)), () => {
    g.stone();
    block(g, -0.02, 0.29, -0.01, 0.055, -0.115, 0.115, 0.01, { faces: 'XYzZ' });
    const cA = [0.225, 0.205],
      rA = 0.11,
      cB = [0.1, 0.86],
      rB = 0.07;
    const S = sScroll(g, cA, rA, 1, cB, rB, 1, [], {
      a0: -0.35,
      a1: 3.3,
      pull: 0.62,
      dep: 0.1,
      eyeDep: 1.15,
      n: 120,
      swell: 0.6,
      thick: 0.6,
      turns: 1.55,
      turnsB: 1.35,
      rich: true,
      inner: 0.3,
      petals: 6,
    });
    const br = S.bridge(),
      E = even(
        [
          [cA[0] - 0.02, 0.04],
          cA,
          [cA[0] + 0.08, cA[1] + 0.03],
          ...br.filter((_, i) => i > 8),
          cB,
          [cB[0] - 0.01, 1.02],
        ],
        30,
      ),
      Q = E.map((p, i) => [-0.08, mix(0.04, 1.02, i / 29)]);
    g.stone();
    web(g, E, Q, 0.072, 8, {
      mod: (u, t, q) => {
        const k = ss(0.3, 0.4, t) * ss(0.85, 0.75, t);
        q[5] = 0.8 * k;
        return -0.018 * k + 0.008 * ss(0.15, 0.25, t);
      },
    });
    g.kind = 6;
    for (const f of [1, -1]) {
      if (f < 0 && sd > 0) continue;
      g.at(X.translate(0.12, 0.43, f * 0.058), () =>
        f < 0 ? g.at(X.rotY(PI), () => rosette(g, 0.04, 0.025, 7)) : rosette(g, 0.045, 0.03, 7),
      );
    }
    g.kind = 0;
  });
}
function coreWalls(g) {
  g.mark('core');
  const u0 = JA[0] - D.AW - 0.004,
    u1 = corePlan.L - u0;
  g.stone();
  run(
    g,
    corePlan.span(u0 + 0.2, u1 - 0.2, lod()),
    soften(new Prof(0.03, D.YP - 0.01, 0.2).up(0.06, 1).by(-0.008, 0.008, 1).recta(-0.022, 0.035, 3).p, 0.004),
  );
  ashlar(g, corePlan, D.YP + 0.09, D.YS - 0.07, 4, 0.42, { u0, u1, rust: 0.006 });
  ashlar(g, corePlan, D.YS, D.YE, 2, 0.42, { u0, u1, rust: 0.006, step: lod(0.04, 0.14) });
  const y = D.YS - 0.07;
  g.stone();
  run(
    g,
    corePlan.span(u0, u1, lod()),
    soften(
      [
        [-0.02, y - 0.004],
        [0, y - 0.004],
        [0.012, y],
        [0.012, y + 0.02],
        [0.024, y + 0.035],
        [0.03, y + 0.04],
        [0.03, D.YS - 0.006],
        [0.024, D.YS],
        [-0.01, D.YS],
      ],
      0.003,
    ),
  );
  const mid = corePlan.L / 2;
  for (const off of [-0.62, -0.36, 0.36, 0.62]) {
    const S = corePlan.span(mid + off - 0.06, mid + off + 0.06, 0.06);
    g.stone();
    run(
      g,
      S,
      [
        [0.035, 1.11],
        [0.035, 1.16],
        [0.022, 1.18],
        [0.022, 1.5],
        [0.022, 1.81],
      ],
      { joint: 0.03 },
    );
    run(
      g,
      S,
      [
        [0.022, D.YS],
        [0.022, 2.25],
        [0.034, 2.27],
        [0.034, D.YE + 0.005],
      ],
      { joint: 0.03 },
    );
    run(
      g,
      corePlan.span(mid + off - 0.07, mid + off + 0.07, 0.07),
      [
        [0.02, y - 0.004],
        [0.05, y + 0.04],
        [0.05, D.YS],
        [0.0, D.YS + 0.004],
      ],
      { joint: 0.03 },
    );
  }
  {
    const on = (u, h, d) => {
      const c = corePlan.at(mid + u);
      return [c.x + c.nx * d, h, c.z + c.nz * d];
    };
    const path = [],
      hw = 0.22,
      ya = 1.2,
      yb = 1.5;
    for (let i = 0; i <= 2; i++) path.push([-hw, mix(ya, yb, i / 2)]);
    for (let i = 1; i < 14; i++) {
      const a = PI - (i / 14) * PI;
      path.push([Math.cos(a) * hw, yb + Math.sin(a) * hw]);
    }
    for (let i = 0; i <= 2; i++) path.push([hw, mix(yb, ya, i / 2)]);
    for (let i = 1; i <= 4; i++) path.push([mix(hw, -hw, i / 4), ya]);
    const sec = [
      [0.03, -0.01],
      [0.03, 0.03],
      [0.015, 0.04],
      [-0.015, 0.03],
      [-0.025, 0.0],
    ];
    g.stone();
    g.surf(
      path.length - 1,
      sec.length - 1,
      (i, j, q) => {
        const N = path.length - 1,
          a = path[(i - 1 + N) % N],
          b = path[(i + 1) % N],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]),
          ox = -(b[1] - a[1]) / l,
          oy = (b[0] - a[0]) / l;
        const p = on(path[i][0] + ox * sec[j][0], path[i][1] + oy * sec[j][0], sec[j][1]);
        q[0] = p[0];
        q[1] = p[1];
        q[2] = p[2];
        q[5] = j === 4 ? 0.5 : 0;
      },
      {
        out: (i) => {
          const c = corePlan.at(mid + path[i][0]);
          return [c.nx, 0, c.nz];
        },
      },
    );
    g.stone();
    g.surf(
      12,
      6,
      (i, j, q) => {
        const u = mix(-hw, hw, i / 12),
          p = on(u, mix(ya, yb + Math.sqrt(Math.max(0, hw * hw - u * u)), j / 6), 0.008);
        q[0] = p[0];
        q[1] = p[1];
        q[2] = p[2];
        q[5] = 0.3;
      },
      {
        out: (i) => {
          const c = corePlan.at(mid + mix(-hw, hw, i / 12));
          return [c.nx, 0, c.nz];
        },
      },
    );
    const c = corePlan.at(mid);
    g.kind = 6;
    g.at(facing([c.x, yb + 0.02, c.z], c.nx, c.nz), () => scallop(g, 0.16, { ribs: 9, per: 4, nv: 6, bulge: 0.045 }));
    g.kind = 0;
  }
  g.kind = 6;
  for (const half of [-1, 1]) {
    const at = (t) => corePlan.at(corePlan.L / 2 + half * (0.02 + 0.34 * t));
    g.stone();
    swag(
      g,
      (t) => {
        const c = at(t);
        return [c.x + c.nx * 0.04, 2.2 - 0.16 * 4 * t * (1 - t), c.z + c.nz * 0.04];
      },
      (t) => {
        const c = at(t);
        return V.norm([c.nx, 0, c.nz]);
      },
      0.048,
      { n: 16, density: 0.8 },
    );
    const c = at(1);
    g.at(facing([c.x + c.nx * 0.01, 2.21, c.z + c.nz * 0.01], c.nx, c.nz), () => {
      rosette(g, 0.04, 0.08, 6);
      drop(g, [0, -0.02, 0.045], 0.2, 0.024);
    });
  }
  {
    const c = corePlan.at(corePlan.L / 2);
    g.at(facing([c.x + c.nx * 0.01, 2.21, c.z + c.nz * 0.01], c.nx, c.nz), () => {
      rosette(g, 0.045, 0.07, 8);
      drop(g, [0, -0.03, 0.03], 0.22, 0.026);
    });
  }
  g.kind = 0;
}
function entablature(g) {
  g.mark('entablature');
  const y = D.YE;
  const arch = [
    [-0.03, y],
    [-0.002, y],
    [0.006, y + 0.004],
    [0.008, y + 0.025],
    [0.016, y + 0.028],
    [0.018, y + 0.055],
    [0.028, y + 0.065],
    [0.03, y + 0.075],
    [0.012, y + 0.078],
    [0.022, y + 0.092],
    [0.026, y + 0.108],
    [0.022, y + 0.124],
    [0.012, y + 0.138],
  ];
  course(g, entPlan, arch, 7, { step: lod(0.09, 0.2) });
  const cp = corniceProf(y + 0.136, 1.0, 0.75);
  const top = cp[cp.length - 1];
  course(g, entPlan, [[0.012, y + 0.136], ...cp.slice(1), [top[0] - 0.05, top[1] + 0.004]], 7, {
    step: lod(0.07, 0.16),
  });
  g.stone();
  cap(g, entPlan, top[1] - 0.002, top[0] - 0.03);
  cap(g, entPlan, y + 0.004, -0.02, -1);
  g.cav = 0.8;
  g.lock = 1;
  const bk = [arch[2], arch[6], arch[12], ...cp.filter((_, i) => i % 3 == 0), [top[0] - 0.02, top[1] - 0.012]].map(
    (p) => [p[0] - 0.014, p[1] - 0.004],
  );
  run(g, entPlan.span(0, entPlan.L, 0.12), bk);
  g.cav = 0;
  g.lock = 0;
  g.mark('dentils');
  const [dy, dd] = cp.dent,
    pitch = 0.034,
    N = Math.floor(entPlan.L / pitch);
  for (let i = 0; i < N; i++) {
    const c = entPlan.at(((i + 0.5) * entPlan.L) / N);
    if (c.nz < -0.3 && c.z < 0.2 && i % 2) continue;
    const r = g.rand();
    if (r < 0.04) continue;
    g.stone();
    g.at(facing([c.x + c.nx * dd, dy + 0.0, c.z + c.nz * dd], c.nx, c.nz), () =>
      dentil(g, 0.02, 0.03 * 0.75 + 0.004, 0.026, r < 0.1 ? g.rand(0.4, 1) : 0),
    );
  }
  return top[1];
}
function rake(g, path, z0, z1, k, o = {}) {
  const F = frames(
    path.map((p) => [p[0], p[1], 0]),
    [0, 0, 1],
  );
  const f = F[F.length >> 1],
    sg = V.dot(f.B, [f.p[0] - o.c[0], f.p[1] - o.c[1], 0]) > 0 ? 1 : -1;
  const prof = [
    [0, 0],
    [0.012, 0.005],
    [0.016, 0.03],
    [0.035, 0.042],
    [0.04, 0.07],
    [0.06, 0.08],
    [0.075, 0.1],
    [0.075, 0.115],
    [0.06, 0.125],
  ];
  const sec = [
    ...prof.map((p) => [z1 + p[0] * k, p[1] * k * sg]),
    ...prof
      .slice()
      .reverse()
      .map((p) => [z0 - p[0] * k * 0.6, p[1] * k * sg]),
  ];
  return loft(g, F, () => sec, { cap0: true, cap1: true });
}
function crown(g, y) {
  g.mark('crown');
  const AZ = -0.04,
    ell = (rx, rz, zc = AZ, n = 40) =>
      new Plan(
        Array.from({ length: n }, (_, i) => {
          const a = (i / n) * TAU;
          return [Math.sin(a) * rx, zc + Math.cos(a) * rz];
        }),
        true,
        0,
      );
  const d1 = ell(0.4, 0.33),
    yA = y + 0.17;
  g.stone();
  run(
    g,
    d1.span(0, d1.L, 0.06),
    soften(
      [
        [0.035, y - 0.01],
        [0.035, y + 0.025],
        [0.012, y + 0.04],
        [0, y + 0.05],
        [0, yA - 0.05],
        [0.012, yA - 0.045],
        [0.015, yA - 0.035],
        [0.03, yA - 0.022],
        [0.032, yA - 0.005],
        [0.025, yA],
      ],
      0.004,
    ),
  );
  const P = [];
  for (let j = 0; j <= 10; j++) {
    const t = (j / 10) * 1.25;
    P.push([Math.cos(t) * 0.37, yA - 0.002 + Math.sin(t) * 0.17]);
  }
  turn(
    g,
    [
      [0.39, yA],
      [0.36, yA],
    ],
    40,
    { raw: true, z: AZ, sx: 1.1, sz: 0.92 },
  );
  g.stone();
  const RIBS = 10,
    PR = 6;
  turn(g, P, RIBS * PR, {
    raw: true,
    z: AZ,
    sx: 1.06,
    sz: 0.9,
    mod: (a, i, j, r, q) => {
      const k = Math.abs((i % PR) - PR / 2) / (PR / 2);
      q[5] = 0.3 * ss(0.6, 0.9, k);
      r[0] += 0.01 * (1 - k * k);
    },
  });
  for (let r = 0; r < RIBS; r++) {
    const a = (r / RIBS) * TAU,
      sp = P.map((p) => [Math.sin(a) * p[0] * 1.06 * 1.02, p[1], AZ + Math.cos(a) * p[0] * 0.9 * 1.02]);
    loft(g, frames(sp, [Math.cos(a), 0, -Math.sin(a)]), (f) => {
      const w = mix(0.022, 0.012, f.t),
        h = 0.016;
      return [
        [-w, -0.01],
        [-w, h * 0.5],
        [-w * 0.6, h],
        [w * 0.6, h],
        [w, h * 0.5],
        [w, -0.01],
        [0, -0.012, 0.3],
      ];
    });
  }
  const yU = yA + Math.sin(1.25) * 0.17 - 0.01;
  g.stone();
  turn(
    g,
    [
      [0.15, yU - 0.04],
      [0.16, yU + 0.01],
      [0.155, yU + 0.025],
      [0.12, yU + 0.035],
      [0.1, yU + 0.04],
      [0, yU + 0.04],
    ],
    28,
    { z: AZ },
  );
  g.stone();
  g.kind = 6;
  g.at(X.translate(0, yU + 0.038, AZ), () =>
    urn(g, (3.29 - yU - 0.038) / 1.01, { handles: true, scales: true, seg: 48, gad: 12, fat: 1.12 }),
  );
  g.kind = 0;
  for (const a of [1.95, -1.95])
    g.at(X.chain(X.translate(Math.sin(a) * 0.36, yA, AZ + Math.cos(a) * 0.3), X.rotY(a - PI / 2)), () => {
      g.stone();
      sScroll(
        g,
        [0.02, 0.05],
        0.04,
        1,
        [-0.15, 0.15],
        0.025,
        -1,
        [
          [0.065, 0.1],
          [-0.06, 0.115],
        ],
        { dep: 0.03, n: 40, turns: 1.3, inner: 0.35 },
      );
      const Pp = even(
        [
          [0.02, 0.0],
          [0.03, 0.08],
          [-0.06, 0.11],
          [-0.15, 0.14],
        ],
        8,
      );
      web(
        g,
        Pp,
        Pp.map((p) => [-0.25, p[1] - 0.03]),
        0.018,
        1,
      );
    });
  const z0 = 0.16,
    z1 = 0.34,
    half = 0.47,
    rise = 0.25,
    R = (half * half + rise * rise) / (2 * rise),
    cy = y + rise - R,
    span = Math.asin(half / R),
    brk = 0.27;
  const arcP = (a0, a1, r, n) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = mix(a0, a1, i / n);
      return [Math.sin(a) * r, cy + Math.cos(a) * r];
    });
  const K = 0.8;
  for (const s of [1, -1]) {
    const NV = 3;
    for (let v = 0; v < NV; v++) {
      g.stone();
      const b0 = s * (mix(span, brk, v / NV) - 0.003),
        b1 = s * (mix(span, brk, (v + 1) / NV) + 0.003);
      rake(g, arcP(b0, b1, R - 0.005 + g.rand(-0.002, 0.003), 5), z0, z1 + g.rand(-0.002, 0.004), K, { c: [0, cy] });
    }
    const tym = arcP(s * span * 0.99, s * brk, R + 0.01, 10);
    g.surf(
      10,
      1,
      (i, j, q) => {
        q[0] = tym[i][0] * 1.05;
        q[1] = cy + (tym[i][1] - cy) * 1.05;
        q[2] = j ? z1 : z0;
        q[5] = 0.8;
      },
      { out: [0, 1, 0] },
    );
    g.stone();
    for (const [z, o] of [
      [z1 - 0.05, 1],
      [z0 + 0.02, -1],
    ])
      g.surf(
        10,
        3,
        (i, j, q) => {
          q[0] = tym[i][0];
          q[1] = mix(y - 0.01, tym[i][1], j / 3);
          q[2] = z;
          q[5] = j === 3 ? 0.5 : 0;
        },
        { out: [0, 0, o] },
      );
    const E = tym[10];
    g.poly(
      [
        [E[0], y, z0 + 0.02],
        [E[0], y, z1 - 0.05],
        [E[0], E[1], z1 - 0.05],
        [E[0], E[1], z0 + 0.02],
      ],
      [-s, 0, 0],
    );
    g.stone();
    block(
      g,
      Math.min(s * (half - 0.1), s * (half + 0.02)),
      Math.max(s * (half - 0.1), s * (half + 0.02)),
      y - 0.01,
      y + 0.03,
      z0 - 0.03,
      z1 + 0.05,
      0.006,
      { faces: 'xXYzZ' },
    );
    g.at(X.scale(s, 1, 1), () => {
      const top = [Math.sin(brk) * (R + 0.05), cy + Math.cos(brk) * (R + 0.05)],
        r0 = 0.05,
        a0 = PI / 2 - brk,
        C = [top[0] - Math.cos(a0) * r0, top[1] - Math.sin(a0) * r0];
      const pre = arcP(brk + 0.03, brk, R + 0.05, 2),
        sp = [...pre.slice(0, 2), ...spiral(C, r0, 0.018, a0, 1.4, 28)];
      g.stone();
      strap(
        g,
        sp,
        (t) => mix(0.03, 0.009, t),
        () => 0.1,
        { z: () => (z0 + z1) / 2 + 0.01, cap0: true },
      );
      g.at(X.translate(0, 0, (z0 + z1) / 2 + 0.01), () => eye(g, C, 0.024, 0.104));
    });
    g.kind = 6;
    g.stone();
    g.at(X.translate(s * 0.27, y + 0.085, z1 - 0.05), () => rosette(g, 0.042, 0.03, 8));
    g.kind = 0;
  }
  g.stone();
  block(g, -0.1, 0.1, y - 0.01, y + 0.2, 0.05, 0.3, 0.012, { faces: 'xXYZ' });
  g.kind = 6;
  g.stone();
  g.at(X.translate(0, y + 0.19, 0.3), () => cartouche(g, 0.1, 0.14, 0.06));
  g.kind = 0;
}
export function console3(g, zf, H, Dp, W) {
  const sil = curve(
    [
      [-0.3, 0.0],
      [0.25, -0.02],
      [0.5, 0.08],
      [0.52, 0.25],
      [0.45, 0.4],
      [0.6, 0.58],
      [0.85, 0.68],
      [1.0, 0.8],
      [0.95, 0.95],
      [0.7, 1.02],
      [-0.3, 1.04],
    ],
    22,
  );
  const wid = (v) => (W / 2) * mix(0.62, 1, clamp(v, 0, 1));
  g.surf(
    10,
    sil.length - 1,
    (i, j, q) => {
      const [f, v] = sil[j],
        u = i / 5 - 1,
        w = wid(v),
        gr = Math.pow(Math.abs(Math.sin((u + 1) * PI * 1.5)), 2) * ss(0.1, 0.3, v) * ss(0.95, 0.8, v);
      q[0] = u * w;
      q[1] = v * H;
      q[2] = zf + f * Dp - gr * 0.012 * (H / 0.15) - (Math.abs(u) > 0.99 ? 0.004 : 0);
      q[5] = 0.4 * gr;
    },
    {
      out: (i, j) => {
        const a = sil[j],
          b = sil[j + 1];
        return [0, -(b[0] - a[0]) * Dp, (b[1] - a[1]) * H];
      },
    },
  );
  for (const s of [1, -1]) {
    g.poly(
      sil.map(([f, v]) => [s * wid(v), v * H, zf + f * Dp - 0.004]),
      [s, 0, 0],
    );
    for (const [f, v, r] of [
      [0.68, 0.83, 0.15],
      [0.33, 0.16, 0.1],
    ])
      g.at(X.chain(X.translate(s * wid(v), v * H, zf + f * Dp), X.rotY((s * PI) / 2)), () =>
        rosette(g, r * H, H * 0.06, 6),
      );
  }
}
export function cartouche(g, rx, ry, h) {
  g.surf(
    32,
    8,
    (i, j, q) => {
      const a = (i / 32) * TAU,
        t = j / 8;
      const w = 1 + 0.1 * Math.sin(a);
      q[0] = Math.cos(a) * rx * t * w;
      q[1] = Math.sin(a) * ry * t;
      q[2] = h * Math.sqrt(1 - t * t * 0.9);
      q[5] = t > 0.9 ? 0.4 : 0;
    },
    { out: [0, 0, 1] },
  );
  const S = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU,
      w = 1 + 0.1 * Math.sin(a),
      b = 1 + 0.06 * Math.cos(a * 4 + PI);
    S.push([Math.cos(a) * rx * w * b * 1.05, Math.sin(a) * ry * b * 1.04, h * 0.3]);
  }
  loft(
    g,
    frames(S, (i) => V.norm([S[i][0] / rx / rx, S[i][1] / ry / ry, 0]), true),
    (f) => ring(8, rx * 0.14, h * 0.5),
  );
  g.surf(
    48,
    1,
    (i, j, q) => {
      const p = S[i % 48];
      q[0] = p[0] * 1.03;
      q[1] = p[1] * 1.03;
      q[2] = j ? -0.08 : p[2];
    },
    { out: (i) => [S[i][0], S[i][1], 0] },
  );
  for (const s of [1, -1]) {
    for (const v of [1, -1]) {
      const c = [s * rx * 1.12, v * ry * 0.72];
      strap(
        g,
        [
          [s * rx * 0.98, v * ry * 0.1],
          [s * rx * 1.3, v * ry * 0.4],
          ...spiral(c, rx * 0.26, rx * 0.08, (s > 0 ? 0 : PI) - s * v * 0.6, s * v * 1.3, 16),
        ],
        (t) => rx * mix(0.11, 0.05, t),
        () => h * 0.35,
        { z: () => h * 0.2, cap0: true },
      );
    }
  }
  g.at(X.translate(0, ry * 0.95, h * 0.1), () => scallop(g, rx * 0.75, { ribs: 7, per: 4, nv: 6 }));
}
export function body(g) {
  const keep = (n, f) => {
    const r = g.rng;
    for (let i = 0; i < n; i++) r();
    g.rng = makeRng(n);
    f(g);
    g.rng = r;
  };
  keep(208, podium);
  coreWalls(g);
  keep(4, apse);
  keep(35, front);
  g.mark('columns');
  column(g, 1);
  column(g, -1);
  g.mark('wings');
  wing(g, 1);
  wing(g, -1);
  g.mark('volutes');
  greatVolute(g, 1);
  greatVolute(g, -1);
  const y = entablature(g);
  crown(g, y);
  return y;
}
