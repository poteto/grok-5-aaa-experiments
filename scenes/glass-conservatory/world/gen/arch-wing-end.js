import { W, DOOR as D } from './arch-wing-plan.js';
import { dressed } from './arch-wing-floor.js';
import {
  PI,
  TAU,
  L,
  range,
  clamp,
  mix,
  ss,
  fbm,
  refineY,
  cmix,
  wingRoof,
  makeRng,
  frame,
  c3,
  wall,
  fblk,
  prism,
  mould,
  fmould,
  fline,
  arc2,
  bez,
  latheS,
  poly,
  cut,
  rprof,
  bprof,
  rloft,
  sweepP,
} from './arch-wing-geo.js';
const STONE = [0.385, 0.357, 0.306];
const BRICK = [0.125, 0.06, 0.044];
const CREAM = [0.48, 0.442, 0.36];
const BRASS = [0.55, 0.4, 0.18];
const T = 0.6;
const FOOT = -0.4;
const S0 = 0.2;
const FZ = -0.32;
export function buildEnd(C) {
  const { stone: S, brick: B, paint: P, glass: GL } = C,
    rng = makeRng(4411),
    pv0 = P.n;
  const calm = S.calm;
  S.calm = 0.3;
  const st = (k = 1, o = {}) => {
    S.use(c3(STONE, k), 0.03, { edge: 0.15, hue: 0.01, wear: 0.55, ...o });
    S.ex[3] = 0.42;
  };
  const F = frame([0, 0, D.face], [1, 0, 0], [0, 0, 1]),
    O = frame([0, 0, D.face - T], [1, 0, 0], [0, 0, -1]);
  const cx = D.cx,
    R = D.hw,
    RY = D.rise,
    sy = D.spring,
    AW = 0.18,
    RO = 0.15;
  const xa = W.x0 - 0.05,
    xb = W.x1 + 0.22,
    top = (x) => wingRoof(clamp(x, W.x0, W.x1)) + 0.02;
  const E = (off, t0 = PI, t1 = 0, n = 64) => arc2(cx, sy, R + off, t0, t1, n, RY + off);
  const a = cx - R,
    b = cx + R;
  let oc = null;
  for (let x = W.x0 + 0.7; x < cx; x += 0.05)
    for (let y = sy + 1.2; y < top(x) - 0.6; y += 0.05) {
      let r = Math.min(
        x - W.x0 - 0.2,
        (top(x) - y) * 0.95 - 0.32,
        Math.hypot(x - cx, y - (sy + RY + D.band + 0.1)),
        Math.hypot(x - (cx - R - AW - D.pier / 2), y - sy - 0.5),
      );
      if (((x - cx) / (R + D.band)) ** 2 + ((y - sy) / (RY + D.band)) ** 2 < 1) continue;
      for (const q of E(D.band + 0.06, PI, PI / 2, 24)) r = Math.min(r, Math.hypot(q[0] - x, q[1] - y));
      if (r > 0.55 && (!oc || r > oc.room)) oc = { x, y, room: r };
    }
  if (oc) oc.r = Math.min(0.4, oc.room - 0.2);
  const lims = [];
  const w0 = cx - R - RO * 0.8,
    w1 = cx + R + RO * 0.8,
    head = (x) => sy + (RY + RO * 0.8) * Math.sqrt(Math.max(0, 1 - ((x - cx) / (R + RO * 0.8)) ** 2));
  const us = E(RO * 0.8, PI, 0, 32).map((q) => q[0]);
  const aoW = (x, y) =>
    1 -
    0.25 * ss(0.5, 0, top(x) - y) -
    0.22 * ss(0.6, 0, Math.min(x - W.x0, W.x1 - x)) -
    0.2 * ss(0.5, 0, y) -
    0.3 * ss(0.45, 0, Math.abs(x - cx) - D.out) * ss(sy + 0.6, sy, y);
  const pieces = [
    [xa, w0, () => FOOT, null],
    [w0, w1, head, us],
    [w1, xb, () => FOOT, null],
  ];
  for (const [p, q, yb, U] of pieces) {
    if (!oc || oc.x + oc.r <= p || oc.x - oc.r >= q) {
      lims.push([p, q, yb, top, U]);
      continue;
    }
    const hr = oc.r + 0.05,
      h0 = Math.max(p, oc.x - hr),
      h1 = Math.min(q, oc.x + hr),
      c = (x) => Math.sqrt(Math.max(0, hr * hr - (x - oc.x) ** 2)),
      H = arc2(oc.x, 0, hr, PI, 0, 32)
        .map((v) => v[0])
        .filter((v) => v >= h0 - 1e-6 && v <= h1 + 1e-6);
    if (H[0] > h0 + 1e-4) H.unshift(h0);
    if (H[H.length - 1] < h1 - 1e-4) H.push(h1);
    const sub = (m0, m1) => U && [m0, ...U.filter((v) => v > m0 + 0.01 && v < m1 - 0.01), m1];
    if (h0 - p > 0.01) lims.push([p, h0, yb, top, sub(p, h0)]);
    if (q - h1 > 0.01) lims.push([h1, q, yb, top, sub(h1, q)]);
    lims.push([h0, h1, yb, (x) => oc.y - c(x), H], [h0, h1, (x) => oc.y + c(x), top, H]);
  }
  for (const [Fr, s] of [
    [F, 0.3],
    [O, 1.2],
  ]) {
    B.use(BRICK, 0);
    for (const [p, q, y0, y1, U] of lims)
      wall(B, Fr, p, q, y0, y1, 0, { step: s, ao: aoW, ...(U ? { us: U, nv: Fr === F ? 6 : 1 } : {}) });
  }
  B.use(BRICK, 0);
  poly(B, [F.p(xb, FOOT, 0), F.p(xb, FOOT, -T), F.p(xb, top(xb), -T), F.p(xb, top(xb), 0)], [1, 0, 0]);
  st(0.8);
  fmould(
    S,
    F,
    range(xa, xb + 0.04, 16).map((x) => [x, top(x)]),
    [
      [-0.12, 0.0],
      [-0.12, -T - 0.05],
      [0.0, -T - 0.05],
      [0.05, -T + 0.05],
      [0.03, 0.0],
    ],
    { closed: true },
  );
  const plinth = [
    [0.06, FOOT],
    [0.06, 0.42],
    [0.07, 0.43, 1],
    [0.068, 0.45, 1],
    [0.05, 0.465],
    [0.02, 0.5, 1],
    [0.0, 0.53],
  ];
  for (const [u0, u1] of [
    [W.x0, cx - D.out],
    [cx + D.out, W.x1],
  ])
    if (u1 - u0 > 0.1)
      for (const [p, q] of cut(rng, u0, u1, 0.9)) {
        st(0.84);
        mould(S, F, p + 0.003, q - 0.003, plinth, { step: 0.45 });
      }
  const line = [
    [a, 0.0],
    ...[0.5, 1.0, 1.5].map((y) => [a, y]),
    ...E(0, PI, 0, 72),
    ...[1.5, 1.0, 0.5].map((y) => [b, y]),
    [b, 0.0],
  ];
  const RV = [
    [0, -T],
    [0, FZ + 0.06, 0, 0.8],
    [0, -0.2],
    [0.012, -0.195, 1],
    [0.045, -0.19, 0, 0.8],
    [0.06, -0.17, 1],
    [0.06, -0.08],
    [0.07, -0.07, 1, 0.98],
    [0.1, -0.065, 0, 0.8],
    [0.112, -0.05, 1],
    [0.13, -0.02, 1],
    [0.135, 0.02],
    [0.135, 0.1],
    [0.142, 0.115, 0, 0.85],
    [0.142, 0.13, 1],
    [0.15, 0.15, 1],
    [0.17, 0.163, 1, 1.04],
    [0.19, 0.16, 1],
    [0.2, 0.145, 0, 0.88],
  ];
  const shadeP = () => (m, k, q) => {
    const t = (q[3] ?? 1) * mix(0.55, 1, ss(FZ + 0.05, 0.16, q[0])) * (1 - Math.max(0, -m.wind[1]) * 0.2);
    m.ao = clamp(t * 1.02, 0, 1);
    const g = 0.4 + 0.6 * t;
    for (let i = 0; i < 3; i++) m.col[i] = m.pc[i] * g;
    m.wind[1] *= 0.3;
    m.wind[3] = clamp((1 - t) * 1.6, 0, 1);
  };
  const run = (m, L2, prof, o = {}, sh = shadeP()) => {
    const f = prof[0],
      l = prof[prof.length - 1],
      inside = f[1] < -0.02,
      bk = inside ? f[1] : -0.02;
    const P2 = [...(inside ? [] : [[f[0], bk]]), ...prof, [l[0], bk]];
    sweepP(
      m,
      L2.map((q) => F.p(q[0], q[1], 0)),
      P2.map((p) => [p[1], p[0], p[2], p[3]]),
      F.N,
      {
        crease: 0.86,
        gain: 0.6,
        shade: sh,
        skip: (n, p, q) => (p[0] === bk && q[0] === bk) || (p[1] === q[1] && (p[0] === bk || q[0] === bk)),
        ...o,
      },
    );
  };
  st(1);
  run(S, line, RV);
  for (const s of [-1, 1]) {
    st(0.8);
    fblk(S, O, cx + s * R, cx + s * (R + 0.22), 0, sy, -0.01, 0.03, 0.01);
  }
  fmould(
    S,
    O,
    E(0, PI, 0, 40),
    [
      [0, 0.03],
      [0.26, 0.03],
    ],
    { back: -0.01 },
  );
  const AV = [
    [0.195, 0.1, 0, 0.85],
    [0.2, 0.16],
    [0.206, 0.17, 1],
    [0.215, 0.174],
    [0.265, 0.176, 0, 0.92],
    [0.272, 0.188, 0, 0.85],
    [0.278, 0.198, 1],
    [0.29, 0.203],
    [0.335, S0 + 0.005],
    [0.345, S0 - 0.01, 1],
  ];
  const JAMB = [
    [0.2, 0.13, 0, 0.8],
    [0.2, 0.16],
    [0.21, 0.175, 1],
    [0.23, 0.178],
    [0.29, 0.178, 0, 0.88],
  ];
  for (const s of [-1, 1]) {
    const u = cx + s * R;
    run(
      S,
      s < 0
        ? [
            [u, 0.45],
            [u, sy],
          ]
        : [
            [u, sy],
            [u, 0.45],
          ],
      JAMB,
    );
  }
  const NV = 15;
  for (let i = 0; i < NV; i++) {
    if (i === NV >> 1) continue;
    const g = 0.0025,
      t0 = PI - (i / NV) * PI - g,
      t1 = PI - ((i + 1) / NV) * PI + g;
    st(i % 2 ? 0.985 : 1.01);
    const ang = range(t0, t1, 6);
    run(
      S,
      ang.map((t) => [cx + R * Math.cos(t), sy + RY * Math.sin(t)]),
      AV,
      { cap: true, crease: 0.8 },
    );
  }
  st(0.62);
  run(S, E(0.2), [
    [0.01, 0.13],
    [0.14, 0.15],
  ]);
  st(1.02);
  run(
    S,
    E(0.33),
    [
      [0, 0.19, 0, 0.75],
      [0, 0.215],
      [0.01, 0.225, 1, 0.95],
      [0.022, 0.226, 1],
      [0.03, 0.24, 1, 1],
      [0.04, 0.258, 1, 1.02],
      [0.055, 0.275, 1],
      [0.072, 0.282, 1],
      [0.085, 0.282],
      [0.092, 0.272, 1],
      [0.095, 0.2, 0, 0.9],
    ],
    { cap: true },
  );
  {
    const ky0 = sy + RY - 0.05,
      ky1 = Math.max(ky0 + 0.3, Math.min(sy + RY + D.band + 0.12, top(cx + 0.2) - 0.22));
    st(1.03);
    prism(
      S,
      F,
      [
        [cx - 0.12, ky0],
        [cx + 0.12, ky0],
        [cx + 0.2, ky1],
        [cx - 0.2, ky1],
      ],
      FZ + 0.1,
      0.26,
      0.015,
    );
    mould(
      S,
      F,
      cx - 0.1,
      cx + 0.1,
      [
        [0.26, ky0 + 0.04],
        [0.29, ky0 + 0.06, 1],
        [0.3, ky0 + 0.1, 1],
        [0.29, ky0 + 0.14, 1],
        [0.282, (ky0 + ky1) / 2, 1],
        [0.295, ky1 - 0.15, 1],
        [0.32, ky1 - 0.1, 1],
        [0.322, ky1 - 0.06, 1],
        [0.3, ky1 - 0.03, 1],
        [0.26, ky1 - 0.02],
      ],
      { back: 0.22 },
    );
    mould(S, F, cx - 0.23, cx + 0.23, [
      [0.3, ky1 - 0.01],
      [0.33, ky1 + 0.01],
      [0.33, ky1 + 0.05],
      [0.3, ky1 + 0.065],
    ]);
  }
  const banded = (u0, u1, d, prof) => {
    const P2 = [[-0.12, prof[0][1]], ...prof, [-0.12, prof[prof.length - 1][1]]];
    sweepP(
      S,
      [F.p(u0, 0, -0.05), F.p(u0, 0, d), F.p(u1, 0, d), F.p(u1, 0, -0.05)],
      P2.map((p) => [-p[1], p[0], p[2]]),
      [0, -1, 0],
      { miter: true, crease: 0.86, gain: 0.5, skip: (n, p, q) => p[1] < -0.1 && q[1] < -0.1 },
    );
  };
  for (const s of [-1, 1]) {
    const U = (p, q) => [cx + s * p, cx + s * q];
    const p0 = R + 0.27,
      p1 = D.out,
      [u0, u1] = U(p0, p1).sort((m, n) => m - n),
      uc = (u0 + u1) / 2,
      PD = 0.2;
    const [q0, q1] = [u0 - 0.04, u1 + 0.04];
    st(0.93);
    fblk(S, F, u0 - 0.005, u1 + 0.005, 0.5, sy - 0.2, -0.01, PD, 0.012);
    fblk(S, F, ...U(R + 0.16, p0 + 0.05), 0, sy - 0.05, FZ, 0.12, 0, { skip: 'y' });
    st(0.9);
    fblk(S, F, q0, q1, 0.1, 0.5, 0, 0.32, 0.008, { skip: 'y', soft: 0.2 });
    fblk(S, F, ...U(R - 0.005, p0), 0.1, 0.46, FZ + 0.07, 0.205, 0.008, { skip: 'y', soft: 0.2 });
    C.pave.use([0.17, 0.162, 0.145], 0.02, { wear: 0.9, moss: 0.1, ao: 0.95, edge: 0.1 });
    C.pave.ex[3] = 0.5;
    fblk(C.pave, F, q0 - 0.012, q1 + 0.012, -0.1, 0.13, 0, 0.332, 0.01, { skip: 'y', soft: 0.2 });
    fblk(C.pave, F, ...U(R - 0.005, p0), -0.1, 0.13, FZ + 0.07, 0.217, 0.01, { skip: 'y', soft: 0.2 });
    st(1);
    banded(u0, u1, 0.28, [
      [0.036, 0.49],
      [0.04, 0.515],
      [0.03, 0.535],
      [0.012, 0.555],
      [0.01, 0.62],
    ]);
    poly(
      S,
      [F.p(u0 - 0.01, 0.62, 0.1), F.p(u1 + 0.01, 0.62, 0.1), F.p(u1 + 0.01, 0.62, 0.29), F.p(u0 - 0.01, 0.62, 0.29)],
      [0, 1, 0],
    );
    const [r0, r1] = U(R - 0.005, p0 + 0.01).sort((m, n) => m - n);
    mould(
      S,
      F,
      r0,
      r1,
      [
        [0.2, 0.45],
        [0.205, 0.48],
        [0.19, 0.5],
        [0.17, 0.53],
        [0.165, 0.55],
      ],
      { back: FZ + 0.07 },
    );
    const y0 = 0.6,
      y1 = sy - 0.3,
      cr = 0.135,
      C0 = F.p(uc, 0, 0.18);
    const shL = (m, j, r, y) => {
      m.wind[1] *= 0.4;
    };
    const ao = [-PI - 0.75, 0.75];
    latheS(
      S,
      C0,
      [
        [0.155, y0 + 0.02],
        [0.16, y0 + 0.045],
        [0.155, y0 + 0.07],
        [0.145, y0 + 0.085],
        [0.135, y0 + 0.1],
        [0.135, y0 + 0.12],
        [0.15, y0 + 0.135],
        [0.148, y0 + 0.155],
        [cr, y0 + 0.17],
      ],
      32,
      { a0: ao[0], a1: ao[1], crease: 0.3, shade: shL },
    );
    const sh0 = y0 + 0.17,
      sh1 = y1 - 0.02;
    latheS(
      S,
      C0,
      [
        [cr, sh0],
        [cr, sh0 + 0.04],
        [cr, sh0 + 0.08],
        [cr * 0.99, mix(sh0, sh1, 0.35)],
        [cr * 0.94, mix(sh0, sh1, 0.75)],
        [cr * 0.91, sh1 - 0.08],
        [cr * 0.9, sh1 - 0.04],
        [cr * 0.9, sh1],
      ],
      72,
      {
        a0: ao[0],
        a1: ao[1],
        smooth: true,
        bump: (an, r, y, j) => {
          if (j < 2 || j > 5) return 1;
          const f = Math.abs((((((an / TAU) * 18) % 1) + 1) % 1) - 0.5) * 2;
          return 1 - 0.07 * Math.sqrt(Math.max(0, 1 - (f / 0.8) ** 2));
        },
      },
    );
    const nk = cr * 0.9;
    latheS(
      S,
      C0,
      [
        [nk, sh1],
        [nk + 0.02, sh1 + 0.015],
        [nk + 0.02, sh1 + 0.035],
        [nk, sh1 + 0.05],
        [nk, sh1 + 0.13],
        [nk + 0.008, sh1 + 0.15],
        [nk + 0.025, sh1 + 0.18],
        [nk + 0.045, sh1 + 0.205],
        [nk + 0.05, sh1 + 0.22],
      ],
      32,
      { a0: ao[0], a1: ao[1], smooth: true },
    );
    banded(u0, u1, PD, [
      [0, y1 + 0.12],
      [0.02, y1 + 0.14, 1],
      [0.045, y1 + 0.18, 1],
      [0.055, y1 + 0.2],
    ]);
    banded(u0, u1, PD, [
      [0.0, y1],
      [0.025, y1 + 0.01, 1],
      [0.025, y1 + 0.035, 1],
      [0, y1 + 0.045],
    ]);
    st(1.02);
    const [i0, i1] = U(R - 0.04, p1 + 0.07).sort((m, n) => m - n);
    banded(i0, i1, 0.29, [
      [0.03, y1 + 0.2],
      [0.05, y1 + 0.215, 1],
      [0.065, y1 + 0.225],
      [0.065, y1 + 0.28],
      [0.06, y1 + 0.29, 1],
      [0.05, sy],
    ]);
    fblk(S, F, i0, i1, y1 + 0.2, sy, FZ + 0.07, 0.2, 0.008, { skip: 'y' });
    const both = Math.min(top(cx + p1), top(cx - p1)) - 0.25 - sy,
      fu = uc + s * 0.03;
    fblk(S, F, u0 + 0.03, u1 - 0.03, sy, sy + 0.16, -0.01, 0.3, 0.012);
    fblk(S, F, u0 + 0.03, u1 - 0.03, sy + 0.16, sy + 0.21, -0.01, 0.33, 0.012);
    if (both > 0.45) {
      const k = Math.min(1.15, (both - 0.21) / 0.42),
        kr = Math.min(1.1, k + 0.2);
      const ball = range(-1.2, PI / 2, 12).map((t, i) => [
        i === 12 ? 0 : 0.135 * Math.cos(t),
        0.25 + 0.135 * Math.sin(t),
      ]);
      latheS(
        S,
        F.p(fu, sy + 0.21, 0.17),
        [[0.12, 0], [0.12, 0.035], [0.11, 0.045], [0.07, 0.065], [0.052, 0.09], [0.05, 0.12], ...ball].map((p) => [
          p[0] * kr,
          p[1] * k,
        ]),
        32,
      );
    }
    st(0.94);
    for (let y = 0.56, i = 0; y + 0.22 < sy - 0.14; y += 0.25, i++)
      fblk(S, F, ...U(p1 - 0.02, p1 + (i % 2 ? 0.1 : 0.24)), y, y + 0.238, 0, 0.05, 0.015);
    const [e0, e1] = s < 0 ? [W.x0, u0 - 0.06] : [u1 + 0.06, W.x1];
    let lm = e1;
    while (lm > e0 && top(lm) - 0.25 < sy) lm -= 0.05;
    if (lm - e0 > 0.3)
      for (const [p, q] of cut(rng, e0, lm, 0.9)) {
        st(0.95);
        mould(
          S,
          F,
          p + 0.002,
          q - 0.002,
          [
            [0.04, sy - 0.24],
            [0.04, sy - 0.13],
            [0.05, sy - 0.11, 1],
            [0.075, sy - 0.08, 1],
            [0.1, sy - 0.065],
            [0.11, sy - 0.06],
            [0.11, sy - 0.005],
            [0.1, sy],
            [0, sy + 0.04],
          ],
          { step: 0.45 },
        );
      }
  }
  st(0.95, { wear: 0.6 });
  const tz0 = D.face - T - 0.06,
    tz1 = D.face + 0.32,
    dw = 0.72;
  dressed(
    S,
    [
      [cx - R - 0.01, tz0],
      [cx + R + 0.01, tz0],
      [cx + R + 0.01, tz1],
      [cx - R - 0.01, tz1],
    ],
    (u, v, x) => 0.045 - 0.024 * Math.exp(-(((x - cx) / 0.5) ** 2)),
    (u, v, x, z, e) => S.st(e === 1 ? 0.5 : 0.05, e === 2 ? 0.8 : 1),
    0.015,
    5,
    0.5,
    1,
  );
  st(0.85);
  fblk(S, O, a - 0.3, b + 0.3, FOOT, L.outsideY + 0.08, -0.05, 0.4, 0.015, { skip: 'y' });
  if (oc) oculus(C, F, O, oc, st);
  S.calm = calm;
  const FW = 0.1,
    ty = sy - 0.1;
  const paint = (k = 1) => P.use(c3(CREAM, k), 0.025, { edge: 0.3, hue: 0.02 });
  paint();
  for (const s of [-1, 1]) {
    member(P, F, cx + s * (R + 0.01), cx + s * (R - FW), 0.02, ty + 0.01, FZ - 0.07, FZ + 0.07, 1);
  }
  member(P, F, a, b, ty, sy + 0.02, FZ - 0.08, FZ + 0.08, 0);
  mould(
    P,
    F,
    a,
    b,
    [
      [FZ + 0.08, sy - 0.04],
      [FZ + 0.1, sy - 0.03, 1],
      [FZ + 0.12, sy - 0.01, 1],
      [FZ + 0.135, sy + 0.005],
      [FZ + 0.135, sy + 0.035],
      [FZ + 0.05, sy + 0.05],
    ],
    { back: FZ - 0.08 },
  );
  fblk(P, F, a, b, sy - 0.015, sy + 0.035, FZ - 0.1, FZ, 0.01, { open: true, grain: 0, skip: 'Z' });
  fline(P, F, E(-0.045, PI, 0, 64), FZ + 0.01, rprof(0.06, -0.05, 0.05, 0.014), { crease: 0.6 });
  const fy = sy + 0.03,
    hub = 0.36,
    hr = hub * 0.9,
    rx = R - 0.08,
    ry = RY - 0.1,
    NF = 9,
    barW = bprof(0.034, 0.02);
  const fp = (t, k) => [cx + Math.cos(t) * mix(hub, rx, k), fy + Math.sin(t) * mix(hr, ry, k)];
  const fr = (k, t0 = 0, t1 = PI, n = 36) => range(t0, t1, n).map((t) => fp(t, k));
  fline(P, F, fr(0, 0, PI, 28), FZ, rprof(0.04, -0.025, 0.025, 0.01));
  P.use(c3(CREAM, 0.86), 0.02);
  prism(P, F, [[cx + hub, sy + 0.02], ...fr(0, 0, PI, 20), [cx - hub, sy + 0.02]], FZ - 0.02, FZ + 0.012, 0, {
    two: true,
  });
  paint();
  for (let k = 1; k < 7; k++) {
    const t = (k / 7) * PI;
    fline(
      P,
      F,
      [
        [cx + Math.cos(t) * 0.08, fy + Math.sin(t) * 0.08],
        [cx + Math.cos(t) * (hub - 0.04), fy + Math.sin(t) * (hr - 0.04)],
      ],
      FZ + 0.015,
      bprof(0.018, 0.013),
    );
  }
  fline(P, F, fr(0.5), FZ, barW);
  for (let i = 0; i < NF; i++) {
    const t0 = (i / NF) * PI,
      t1 = ((i + 1) / NF) * PI,
      tm = (t0 + t1) / 2;
    if (i) fline(P, F, [fp(t0, 0), fp(t0, 1.02)], FZ, barW);
    fline(
      P,
      F,
      bez(fp(t0, 0.62), fp(t0, 1.0), fp(tm, 1.0), 6).concat(bez(fp(tm, 1.0), fp(t1, 1.0), fp(t1, 0.62), 6).slice(1)),
      FZ,
      bprof(0.024, 0.013),
    );
    fline(P, F, [fp(tm, 0.5), fp(tm, 1.02)], FZ, bprof(0.024, 0.013));
    GL.pane(F, [fp(t0, 0), ...fr(0.5, t0, t1, 3), fp(t1, 0)], FZ - 0.005);
    GL.pane(F, [fp(t0, 0.5), ...fr(1.03, t0, t1, 3), fp(t1, 0.5)], FZ - 0.005);
  }
  const side = R - FW - dw;
  for (const s of [-1, 1]) {
    const U = (p, q) => [cx + s * p, cx + s * q];
    paint();
    const q0 = dw + 0.09,
      q1 = dw + side;
    member(P, F, ...U(dw, q0), 0.04, ty + 0.01, FZ - 0.06, FZ + 0.065, 1);
    const [m0, m1] = U(q0, q1).sort((m, n) => m - n);
    fline(
      P,
      F,
      [
        [cx + s * (dw + 0.045), 0.1],
        [cx + s * (dw + 0.045), ty - 0.04],
      ],
      FZ + 0.065,
      bprof(0.016, 0.014),
      { cap: true },
    );
    leaf(C, frame(F.p(m0, 0.047, FZ), [1, 0, 0], [0, 0, 1]), m1 - m0, ty - 0.05, true);
  }
  const lw = dw - 0.004,
    lh = ty - 0.05;
  leaf(C, frame(F.p(cx - dw + 0.002, 0.047, FZ), [1, 0, 0], [0, 0, 1]), lw, lh);
  leaf(C, frame(F.p(cx + dw - 0.002, 0.047, FZ), [-1, 0, 0], [0, 0, 1]), lw, lh);
  paint(1.03);
  fline(
    P,
    F,
    [
      [cx, 0.06],
      [cx, ty - 0.01],
    ],
    FZ + 0.035,
    [
      [-0.01, -0.02],
      [0.01, -0.02],
      [0.022, -0.008, 1],
      [0.022, 0.008, 1],
      [0.01, 0.02],
      [-0.01, 0.02],
    ],
    { cap: true },
  );
  refineY(P, 0.36, 1.4);
  P.each(pv0, (d, o) => {
    const x = d[o] - cx,
      y = d[o + 1],
      ny = d[o + 4],
      nz = d[o + 5],
      nx = d[o + 3],
      n = fbm(x * 2.2, y * 1.6, 57, 3);
    const low = ss(0.75, 0.05, y + (n - 0.5) * 0.4),
      hand = Math.exp(-(x * x) / 0.04 - (y - 1.07) ** 2 / 0.06);
    const model =
      nz < -0.5 ? 1 : 1 + (ny > 0 ? 0.12 : 0.42) * ny + 0.1 * nx - 0.16 * (1 - Math.abs(nz)) * (1 - Math.abs(ny));
    const hem =
      1 -
      0.3 *
        ss(R - 0.12, R + 0.02, Math.hypot(x, y > sy ? ((y - sy) * R) / RY : 0)) *
        (Math.abs(x) < R + 0.2 && y < sy + RY + 0.2 ? 1 : 0);
    const g = clamp(low * 0.4 + hand * 0.16, 0, 0.6),
      k = (0.95 + 0.1 * n) * model * hem;
    const c = cmix([d[o + 8] * k, d[o + 9] * k, d[o + 10] * k], [0.2, 0.175, 0.13], g);
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 16] = clamp(d[o + 16] + 0.05 + 0.3 * low + 0.4 * hand, 0, 1);
    d[o + 17] = Math.max(d[o + 17] * 0.5, 0.3 * ss(0.3, 0, y + (n - 0.5) * 0.25));
  });
}
function member(P, F, u0, u1, y0, y1, d0, d1, g, bv = 0.01) {
  fblk(P, F, u0, u1, y0, y1, d0, d1, bv, { open: true, grain: g });
}
function leaf(C, F, w, h, fixed = false) {
  const P = C.paint,
    t = fixed ? 0.03 : 0.034,
    st = fixed ? 0.065 : 0.115,
    st1 = fixed ? 0.065 : 0.105,
    mid = 0.6,
    bt = 0.17;
  const paint = (k = 1) => P.use(c3(CREAM, k), 0.025, { edge: 0.3, hue: 0.02 });
  const B = (u0, u1, y0, y1, d, g, bv = 0.009) => member(P, F, u0, u1, y0, y1, -d, d, g, bv);
  paint();
  const u0 = st,
    u1 = w - st1,
    g0 = mid + 0.05,
    g1 = h - 0.1;
  B(0, st, 0, h, t, 1);
  B(u1, w, 0, h, t, 1);
  B(u0 - 0.005, u1 + 0.005, 0, bt, t - 0.003, 0);
  B(u0 - 0.005, u1 + 0.005, mid - 0.05, g0, t - 0.003, 0);
  B(u0 - 0.005, u1 + 0.005, g1, h, t - 0.003, 0);
  const pw2 = 0.045,
    pan = [
      [-0.01, t + 0.004, 1],
      [0.008, t + 0.018, 1.08],
      [0.022, t + 0.012, 1],
      [0.034, -0.004, 0.68, -0.5],
      [pw2, -0.004, 0.66, -0.5],
      [pw2 + Math.min(0.055, (u1 - u0) * 0.14), t - 0.004, 0.95, 0.4],
    ];
  for (const back of [false, true]) {
    rloft(P, F, u0, u1, bt, mid - 0.05, pan, { back, nc: 1 });
    rloft(
      P,
      F,
      u0,
      u1,
      g0,
      g1,
      [
        [-0.005, t - 0.004, 1],
        [0.008, t - 0.006, 1.05],
        [0.02, 0.012, 0.82],
        [0.022, 0.004, 0.75],
      ],
      { back, cap: false },
    );
  }
  const nc = fixed ? 1 : 2,
    nr = 4,
    glz = [
      [-0.005, -0.018],
      [0.014, -0.018],
      [0.022, -0.007],
      [0.034, -0.006],
      [0.037, 0],
      [0.034, 0.006],
      [0.022, 0.007],
      [0.014, 0.018],
      [-0.005, 0.018],
      [-0.025, 0.01],
      [-0.025, -0.01],
    ];
  for (let i = 1; i < nc; i++) {
    const u = mix(u0, u1, i / nc);
    fline(
      P,
      F,
      [
        [u, g0],
        [u, g1],
      ],
      0,
      glz,
    );
  }
  for (let j = 1; j < nr; j++) {
    const y = mix(g0, g1, j / nr);
    fline(
      P,
      F,
      [
        [u0, y],
        [u1, y],
      ],
      -0.003,
      glz,
    );
  }
  mould(
    P,
    F,
    u0 - 0.02,
    u1 + 0.02,
    [
      [t, g0 - 0.07],
      [t + 0.018, g0 - 0.06],
      [t + 0.024, g0 - 0.045, 1],
      [t + 0.02, g0 - 0.03],
      [t - 0.005, g0 - 0.012],
    ],
    { back: 0 },
  );
  for (let i = 0; i < nc; i++)
    for (let j = 0; j < nr; j++) {
      const p0 = mix(u0, u1, i / nc),
        p1 = mix(u0, u1, (i + 1) / nc),
        y0 = mix(g0, g1, j / nr),
        y1 = mix(g0, g1, (j + 1) / nr);
      C.glass.pane(
        F,
        [
          [p0, y0],
          [p1, y0],
          [p1, y1],
          [p0, y1],
        ],
        -0.008,
        j === 0 && !fixed ? 2 : 0,
      );
    }
  if (fixed) return;
  const G = C.brass,
    kh = 1.0;
  G.use(BRASS, 0.05, { wear: 0.3 });
  {
    const s = 1,
      n = [0, 0, s];
    fblk(
      G,
      F,
      w - 0.08,
      w - 0.026,
      kh - 0.1,
      kh + 0.12,
      Math.min(t * s, (t + 0.006) * s),
      Math.max(t * s, (t + 0.006) * s),
      0.003,
      { open: true },
    );
    latheS(
      G,
      F.p(w - 0.053, kh + 0.02, s * (t + 0.005)),
      [
        [0.022, 0],
        [0.011, 0.012],
        [0.011, 0.03],
        [0.03, 0.045],
        [0.032, 0.058],
        [0.02, 0.07],
        [0, 0.074],
      ],
      14,
      { dir: n },
    );
  }
}
function oculus(C, F, O, { x, y, r }, st) {
  const S = C.stone,
    P = C.paint,
    c = F.p(x, y, 0),
    n = 96,
    z = -0.2;
  st(1);
  const pr = [
    [r + 0.17, -0.02],
    [r + 0.17, 0.05],
    ...arc2(r + 0.135, 0.06, 0.035, 0.2, 2.6, 7),
    [r + 0.09, 0.066],
    ...arc2(r + 0.05, 0.024, 0.04, 1.5, 3, 5),
    [r + 0.01, -0.02],
    [r + 0.008, -0.1],
    [r - 0.005, z],
    [r - 0.005, -T],
  ];
  latheS(S, c, pr, n, {
    dir: F.N,
    smooth: true,
    shade: (m, j, rr, d) => {
      const k = mix(0.66, 1, ss(z, 0.06, d)) * (j === 9 ? 0.88 : 1);
      m.ao = k;
      for (let i = 0; i < 3; i++) m.col[i] = m.pc[i] * (0.55 + 0.45 * k);
      m.wind[1] *= 0.3;
    },
  });
  latheS(
    S,
    O.p(x, y, 0),
    [
      [r + 0.12, -0.02],
      [r + 0.12, 0.03],
      [r - 0.005, 0.03],
      [r - 0.005, 0],
    ],
    48,
    { dir: O.N },
  );
  P.use(CREAM, 0.02, { edge: 0.3 });
  const ring = (rr) => arc2(x, y, rr, 0, TAU, 64).slice(0, 64);
  fline(P, F, ring(r - 0.03), z, rprof(0.045, -0.035, 0.035, 0.01), { loop: true });
  fline(P, F, ring(r * 0.36), z, bprof(0.028, 0.018), { loop: true });
  latheS(
    P,
    F.p(x, y, z),
    [
      [r * 0.36, 0],
      [r * 0.3, 0.01],
      [r * 0.14, 0.012],
      [r * 0.08, 0.035],
      [0, 0.04],
    ],
    48,
    { dir: F.N },
  );
  latheS(
    P,
    O.p(x, y, -T - z),
    [
      [r * 0.36, 0],
      [0, 0.01],
    ],
    24,
    { dir: O.N },
  );
  const N = 8;
  for (let i = 0; i < N; i++) {
    const t0 = ((i + 0.5) / N) * TAU,
      t1 = t0 + TAU / N;
    fline(
      P,
      F,
      [
        [x + Math.cos(t0) * r * 0.36, y + Math.sin(t0) * r * 0.36],
        [x + Math.cos(t0) * (r - 0.04), y + Math.sin(t0) * (r - 0.04)],
      ],
      z,
      bprof(0.026, 0.016),
    );
    C.glass.pane(F, [...arc2(x, y, r - 0.04, t0, t1, 4), ...arc2(x, y, r * 0.36, t1, t0, 2)], z - 0.005);
  }
}
