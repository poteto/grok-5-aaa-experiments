import { ARCH as A, W, archPts } from './arch-wing-plan.js';
import {
  PI,
  TAU,
  range,
  clamp,
  mix,
  ss,
  wingRoof,
  groundH,
  frame,
  sweepP,
  rprof,
  bprof,
  mirror,
  fline,
  arc2,
  bez,
  latheS,
  blk,
  bolt,
  prism,
} from './arch-wing-geo.js';
const IRON = [0.045, 0.068, 0.055];
const topY = (x) => wingRoof(x) - 0.2;
const RT = 0.15;
function ribProf(w, h) {
  const a = w / 2;
  return mirror([
    [0, 0],
    [a * 0.55, 0.004, 1],
    [a * 0.85, 0.012, 1],
    [a, 0.024],
    [a, 0.036],
    [a * 0.8, 0.046],
    [0.03, 0.05],
    [0.024, 0.06],
    [0.024, h - 0.05],
    [a * 0.9, h - 0.04],
    [a, h - 0.03],
    [a, h - 0.008],
    [a - 0.008, h],
  ]);
}
const flat = (w, t) => bprof(t / 2, w / 2);
function rosette(m, F, c, r, petals = 8) {
  for (const s of [1, -1])
    latheS(
      m,
      F.p(c[0], c[1]),
      [
        [r, 0.0],
        [r, 0.012],
        [r * 0.82, 0.03],
        [r * 0.55, 0.034],
        [r * 0.42, 0.028],
        [r * 0.34, 0.05],
        [r * 0.18, 0.068],
        [0, 0.072],
      ].map((p) => [p[0], p[1] * Math.min(1.3, r / 0.1 + 0.2)]),
      petals * 3,
      {
        dir: [F.N[0] * s, 0, F.N[2] * s],
        bump: (a, rr, y, j) => (j < 4 ? 1 + 0.13 * Math.cos(a * petals) : 1),
        smooth: true,
      },
    );
}
function wheel(m, F, c, r, k = 8, w = 0.03) {
  fline(m, F, arc2(c[0], c[1], r, 0, TAU, 32).slice(0, 32), 0, rprof(0.024, -w / 2, w / 2, 0.008), { loop: true });
  fline(m, F, arc2(c[0], c[1], r * 0.62, 0, TAU, 28).slice(0, 28), 0, flat(w * 0.55, 0.03), {
    loop: true,
    smooth: true,
  });
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU,
      b = a + TAU / k,
      P = (t, q) => [c[0] + Math.cos(t) * q, c[1] + Math.sin(t) * q];
    fline(m, F, [P(a, r * 0.25), P(a, r)], 0, flat(w * 0.55, 0.026), { smooth: true });
    fline(m, F, bez(P(a, r * 0.62), P((a + b) / 2, r * 1.12), P(b, r * 0.62), 6), 0, flat(w * 0.4, 0.022), {
      smooth: true,
    });
  }
  rosette(m, F, c, r * 0.3, 6);
}
function column(C, x, z, top) {
  const m = C.iron,
    s = C.stone,
    g = Math.max(0.14, groundH(x, z) + 0.06);
  s.use([0.25, 0.238, 0.215], 0.02, { moss: 0.2 });
  blk(s, x - 0.23, -0.3, z - 0.23, x + 0.23, g - 0.08, z + 0.23, 0.015, { skip: 'y' });
  blk(s, x - 0.2, g - 0.1, z - 0.2, x + 0.2, g + 0.16, z + 0.2, 0.015, { skip: 'y' });
  const y0 = g + 0.16,
    c = [x, 0, z];
  m.use(IRON, 0.04, { wear: 0.25, edge: 0.5 });
  blk(m, x - 0.165, y0, z - 0.165, x + 0.165, y0 + 0.05, z + 0.165, 0.008, { skip: 'y' });
  for (const i of [-1, 1])
    for (const j of [-1, 1]) bolt(m, [x + i * 0.135, y0 + 0.05, z + j * 0.135], [0, 1, 0], 0.014);
  const py = Math.max(y0 + 0.55, 1.05);
  m.use(IRON, 0.04, { wear: 0.12, edge: 0.6 });
  latheS(
    m,
    c,
    [
      [0.145, y0 + 0.05],
      [0.152, y0 + 0.07],
      [0.15, y0 + 0.1],
      [0.125, y0 + 0.12],
      [0.118, y0 + 0.15],
      [0.128, y0 + 0.165],
      [0.126, y0 + 0.185],
      [0.105, y0 + 0.2],
      [0.1, y0 + 0.26],
      [0.098, py - 0.12],
      [0.112, py - 0.1],
      [0.118, py - 0.07],
      [0.1, py - 0.05],
      [0.088, py - 0.02],
      [0.086, py],
    ],
    32,
  );
  const R = 0.085,
    yS = top - 0.42;
  m.use(IRON, 0.04, { edge: 0.5 });
  const v0 = m.n;
  latheS(
    m,
    c,
    [
      [R, py],
      [R, py + 0.04],
      [R * 0.985, py + 0.1],
      [R * 0.96, mix(py, yS, 0.5)],
      [R * 0.93, yS - 0.1],
      [R * 0.92, yS - 0.04],
      [R * 0.92, yS],
    ],
    64,
    { smooth: true, bump: (a, r, y, j) => (j > 1 && j < 5 ? 1 - 0.1 * Math.max(0, Math.cos(a * 16)) : 1) },
  );
  m.each(v0, (d, o) => {
    const dx = d[o] - x,
      dz = d[o + 2] - z;
    const a = Math.atan2(-dz, dx),
      f = Math.cos(a * 16);
    d[o + 13] = -f * 0.5;
    d[o + 15] = Math.max(0, f) * 0.4;
    d[o + 11] = 1 - 0.2 * Math.max(0, f);
    d[o + 16] = Math.max(0, -f) * 0.25;
  });
  m.smooth(v0 + 0, m.ni - 6 * 64 * 6);
  m.use(IRON, 0.04, { edge: 0.5 });
  const yc = mix(py, yS, 0.5);
  latheS(
    m,
    c,
    [
      [R * 0.95, yc - 0.07],
      [0.1, yc - 0.05],
      [0.1, yc - 0.03],
      [0.112, yc - 0.015],
      [0.112, yc + 0.015],
      [0.1, yc + 0.03],
      [0.1, yc + 0.05],
      [R * 0.94, yc + 0.07],
    ],
    28,
  );
  latheS(
    m,
    c,
    [
      [0.078, yS],
      [0.1, yS + 0.012],
      [0.106, yS + 0.03],
      [0.1, yS + 0.048],
      [0.08, yS + 0.06],
      [0.08, yS + 0.12],
      [0.09, yS + 0.13],
    ],
    28,
  );
  latheS(
    m,
    c,
    [
      [0.085, yS + 0.12],
      [0.088, yS + 0.17],
      [0.1, yS + 0.23],
      [0.125, yS + 0.28],
      [0.14, yS + 0.31],
      [0.14, yS + 0.34],
    ],
    48,
    { smooth: true, bump: (a, r, y, j) => 1 + 0.08 * Math.abs(Math.cos(a * 6)) * ss(0, 3, j) },
  );
  blk(m, x - 0.14, top - 0.09, z - 0.16, x + 0.14, top - 0.03, z + 0.16, 0.01);
  blk(m, x - 0.135, top - 0.03, z - 0.18, x + 0.135, top + 0.03, z + 0.18, 0.008);
}
const dense = (P) => {
  const o = [];
  for (let i = 0; i < P.length - 1; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) / 0.02));
    for (let k = 0; k < n; k++) o.push([mix(P[i][0], P[i + 1][0], k / n), mix(P[i][1], P[i + 1][1], k / n)]);
  }
  o.push(P[P.length - 1]);
  return o;
};
const hoop = (m, F, c, r, w = 0.034, t = 0.04) => {
  const n = clamp(Math.round(r * 130), 12, 36);
  fline(m, F, arc2(c[0], c[1], r, 0, TAU, n).slice(0, n), 0, flat(w, t), { loop: true, smooth: true });
};
const strut = (m, F, a, b, w = 0.026, t = 0.03) => fline(m, F, [a, b], 0, flat(w, t), { smooth: true });
function cusped(m, F, c, r) {
  hoop(m, F, c, r, 0.038, 0.044);
  if (r < 0.11) return;
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2 + PI / 4,
      o = r * 0.47;
    fline(
      m,
      F,
      arc2(c[0] + Math.cos(a) * o, c[1] + Math.sin(a) * o, r * 0.47, a - 2.3, a + 2.3, 10),
      0,
      flat(0.024, 0.028),
      { smooth: true },
    );
  }
  rosette(m, F, c, r * 0.26, 4);
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2;
    strut(m, F, c, [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r], 0.02, 0.024);
  }
}
function spandrel(m, F, x0, x1, low, high, o = {}) {
  const Lo = dense(low),
    Hi = dense(high);
  const near = (P, x, y) => {
    let b = 1e9,
      q = P[0];
    for (const p of P) {
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
      if (d < b) {
        b = d;
        q = p;
      }
    }
    return [Math.sqrt(b), q];
  };
  const yAt = (P, x) => {
    for (let i = 0; i < P.length - 1; i++)
      if ((P[i][0] - x) * (P[i + 1][0] - x) <= 0)
        return mix(P[i][1], P[i + 1][1], (x - P[i][0]) / (P[i + 1][0] - P[i][0] || 1));
    return P[Math.abs(P[0][0] - x) < Math.abs(P[P.length - 1][0] - x) ? 0 : P.length - 1][1];
  };
  const clr = (x, y) => Math.min(near(Lo, x, y)[0], near(Hi, x, y)[0], x - x0, x1 - x);
  const cand = [];
  for (let x = x0 + 0.05; x < x1 - 0.04; x += 0.025) {
    const a = yAt(Lo, x),
      b = yAt(Hi, x);
    if (b - a < 0.1) continue;
    let best = null;
    for (let k = 1; k < 20; k++) {
      const y = mix(a, b, k / 20),
        r = clr(x, y);
      if (!best || r > best.r) best = { x, y, r };
    }
    cand.push(best);
  }
  cand.sort((p, q) => q.r - p.r);
  const rings = [];
  for (const c of cand) {
    if (c.r < (o.min || 0.075)) break;
    if (rings.some((g) => Math.hypot(g.x - c.x, g.y - c.y) < g.r + c.r + (o.gap ?? 0))) continue;
    rings.push(c);
  }
  rings.forEach((c, i) => {
    const r = c.r - 0.012,
      C = [c.x, c.y];
    if (i === 0 && r > 0.2) wheel(m, F, C, r, 10, 0.045);
    else cusped(m, F, C, r);
    for (const L of [Lo, Hi]) {
      const [d, q] = near(L, c.x, c.y);
      if (d < r + 0.15) strut(m, F, q, [c.x + ((q[0] - c.x) / d) * r, c.y + ((q[1] - c.y) / d) * r], 0.035, 0.034);
    }
    for (const e of [x0 - 0.03, x1 + 0.03]) {
      const d = Math.abs(e - c.x);
      if (d < r + 0.1) strut(m, F, [e, c.y], [c.x + Math.sign(e - c.x) * r, c.y], 0.035, 0.034);
    }
    for (let j = 0; j < i; j++) {
      const g = rings[j],
        d = Math.hypot(g.x - c.x, g.y - c.y);
      if (d - g.r - c.r < 0.12)
        strut(
          m,
          F,
          [mix(c.x, g.x, r / d), mix(c.y, g.y, r / d)],
          [mix(g.x, c.x, (g.r - 0.012) / d), mix(g.y, c.y, (g.r - 0.012) / d)],
          0.03,
          0.03,
        );
    }
  });
  let last = -9;
  for (let x = x0 + 0.12; x < x1 - 0.05; x += 0.02) {
    if (x - last < 0.26) continue;
    const a = yAt(Lo, x),
      b = yAt(Hi, x);
    if (b - a < 0.05) continue;
    if (rings.some((g) => Math.abs(g.x - x) < g.r + 0.04)) continue;
    strut(m, F, [x, a - 0.02], [x, b + 0.02], 0.028, 0.034);
    last = x;
  }
}
function fringe(m, F) {
  const P = archPts(0, 240),
    [c0, c1, ct] = A.clear;
  const i0 = 14,
    step = 16;
  for (let i = i0; i + step < 226; i += step) {
    const a = P[i],
      b = P[i + step],
      c = P[i + step / 2],
      mx = (a[0] + b[0]) / 2,
      my = (a[1] + b[1]) / 2;
    let nx = b[1] - a[1],
      ny = a[0] - b[0];
    const l = Math.hypot(nx, ny);
    nx /= l;
    ny /= l;
    const dep = 0.075,
      tip = [mx + nx * dep, my + ny * dep];
    if (tip[0] > c0 - 0.04 && tip[0] < c1 + 0.04 && tip[1] < ct + 0.08) continue;
    if (Math.abs(c[0] - A.cx) < 0.16) continue;
    const ctl = [c[0] + nx * dep * 2, c[1] + ny * dep * 2];
    fline(m, F, bez(a, [ctl[0], ctl[1]], b, 8), 0, flat(0.022, 0.03), { smooth: true });
    latheS(
      m,
      F.p(c[0] + nx * (dep - 0.005), c[1] + ny * (dep - 0.005)),
      [
        [0.008, 0],
        [0.016, 0.015],
        [0.01, 0.03],
        [0, 0.04],
      ],
      6,
      { dir: [nx, ny, 0] },
    );
  }
}
export function buildArch(C) {
  const m = C.iron,
    z = A.z,
    F = frame([0, 0, z], [1, 0, 0], [0, 0, 1]);
  const xw = A.pw,
    xe = A.pe,
    cap = A.sw - 0.03,
    xs = xw - 0.04;
  const CH = 0.1,
    under = (x) => topY(x) - CH;
  m.use(IRON, 0.03, { edge: 0.4 });
  fline(
    m,
    F,
    range(W.x0, W.x1 - 0.16, 30).map((x) => [x, topY(x)]),
    0,
    mirror([
      [0, -CH],
      [0.06, -CH],
      [0.07, -CH + 0.01],
      [0.07, -CH + 0.03],
      [0.022, -CH + 0.035],
      [0.022, -0.03],
      [0.065, -0.025],
      [0.065, 0],
    ]),
    { cap: true },
  );
  column(C, xw, z, cap);
  {
    const g = groundH(xe - 0.05, z),
      top = A.se - 0.02;
    C.stone.use([0.24, 0.23, 0.21], 0.02, { moss: 0.2 });
    const y0 = Math.max(0.15, g + 0.12);
    blk(C.stone, xe - 0.15, -0.3, z - 0.17, xe + 0.2, y0, z + 0.17, 0.02, { skip: 'yX' });
    m.use(IRON, 0.04, { wear: 0.15, edge: 0.5 });
    blk(m, xe - 0.11, y0, z - 0.12, xe + 0.11, y0 + 0.04, z + 0.12, 0.008, { skip: 'y' });
    latheS(
      m,
      [xe, 0, z],
      [
        [0.1, y0 + 0.04],
        [0.105, y0 + 0.07],
        [0.085, y0 + 0.1],
        [0.07, y0 + 0.14],
        [0.066, Math.max(0.85, y0 + 0.2)],
        [0.078, Math.max(0.87, y0 + 0.22)],
        [0.078, Math.max(0.91, y0 + 0.26)],
        [0.058, Math.max(0.95, y0 + 0.3)],
        [0.055, top - 0.25],
        [0.07, top - 0.24],
        [0.072, top - 0.21],
        [0.058, top - 0.2],
        [0.06, top - 0.16],
        [0.08, top - 0.1],
        [0.1, top - 0.06],
        [0.1, top - 0.04],
      ],
      20,
    );
    blk(m, xe - 0.1, top - 0.05, z - 0.12, xe + 0.12, top + 0.01, z + 0.12, 0.008);
    sweepP(
      m,
      [
        [xe + 0.05, top, z],
        [xe + 0.05, topY(xe + 0.05) - 0.02, z],
      ],
      rprof(0.04, -0.035, 0.035, 0.01),
      [0, 0, 1],
    );
  }
  m.use(IRON, 0.03, { edge: 0.4 });
  fline(m, F, archPts(0, 80), 0, ribProf(0.22, RT), { cap: true });
  blk(m, xw - 0.13, cap + 0.02, z - 0.12, xw + 0.14, cap + 0.09, z + 0.12, 0.01);
  const kx = A.cx,
    ky = A.top,
    kt = Math.max(ky + 0.22, Math.min(ky + 0.32, under(kx + 0.16) - 0.01));
  prism(
    m,
    F,
    [
      [kx - 0.09, ky - 0.04],
      [kx + 0.09, ky - 0.04],
      [kx + 0.16, kt],
      [kx - 0.16, kt],
    ],
    -0.135,
    0.135,
    0.014,
    { two: true },
  );
  fline(
    m,
    F,
    [
      [kx, kt - 0.02],
      [kx, under(kx) + 0.03],
    ],
    0,
    rprof(0.04, -0.04, 0.04, 0.01),
  );
  for (const s of [1, -1])
    latheS(
      m,
      [kx, (ky + kt) / 2, z + s * 0.13],
      [
        [0.085, 0],
        [0.07, 0.03],
        [0.035, 0.025],
        [0, 0.046],
      ],
      16,
      { dir: [0, 0, s], smooth: true },
    );
  sweepP(
    m,
    [
      [xs, cap + 0.05, z],
      [xs, topY(xs) - 0.05, z],
    ],
    rprof(0.055, -0.05, 0.05, 0.012),
    [0, 0, 1],
  );
  blk(m, W.x0 - 0.01, topY(W.x0) - 0.45, z - 0.09, W.x0 + 0.03, topY(W.x0), z + 0.09, 0.006, { skip: 'x' });
  m.use(IRON, 0.03, { edge: 0.3 });
  fringe(m, F);
  const hiL = (a, b) => range(a, b, 12).map((x) => [x, under(x)]);
  const outer2 = archPts(RT, 90);
  spandrel(
    m,
    F,
    xs + 0.06,
    kx - 0.17,
    outer2.filter((p) => p[0] <= kx - 0.1),
    hiL(xs, kx),
  );
  spandrel(
    m,
    F,
    kx + 0.17,
    xe,
    outer2.filter((p) => p[0] >= kx + 0.1),
    hiL(kx, xe + 0.05),
    { gap: 0.02, min: 0.075 },
  );
}
