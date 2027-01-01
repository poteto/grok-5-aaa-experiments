import { L, mix, ss, noise } from '../layout.js';
import { D } from './arch-geo.js';
import { PI, rr, use, run, surf, arc, arcRun, range, through } from './arch-masonry-geo.js';
import { stone, impostP, keystone } from './arch-masonry-stone.js';
const cx = L.archX,
  R = L.archHW,
  sy = L.archSpring,
  TH = L.partT;
export const HOOD = R + 0.48;
const RING = 0.35,
  BACKW = 0.3,
  SEAT = 0.03;
const round = (w, f, dep, n, wear, rev) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = (((rev ? n - i : i) / n) * PI) / 2;
    o.push([w * (1 - Math.cos(a)), rev ? f + dep * (1 - Math.sin(a)) : f - dep * (1 - Math.sin(a)), wear, 1]);
  }
  return o;
};
const rear = (w, f, k, n = 4) => [
  [w, -TH + 0.03, 0, 0.8, 0],
  [w, f + 0.012, 0.4, 1, 0.3],
  [w - 0.014, f, 0.4, 1],
  [w * 0.6, f, 0, 1],
  ...round(k, f, k, n, 0.6, true),
];
const mould = (j = 0) => {
  const f = -0.045;
  return [
    ...rear(BACKW, -TH - 0.025, 0.06, 3),
    [0, -0.36, 0.1, 1, 1],
    [0, -0.27, 0.1, 1, 1],
    [0, -0.19, 0.2, 1, 1],
    [0, -0.145, 0.3, 1, 0.6],
    ...range(0.12, 1, 8).map((t) => {
      const a = t * PI * 0.6;
      return [0.1 - 0.1 * Math.cos(a), -0.145 + 0.12 * Math.sin(a), 0.7, 1, 0.6];
    }),
    [0.135, f - 0.008, 0, 0.72, 0.3],
    [0.15, f - 0.004, 0, 0.76, 0.3],
    [0.175, f + j, 0.1, 0.92, 1],
    [0.24, f + 0.006 + j, 0, 0.95, 1],
    [0.3, f + j, 0.1, 0.8, 0.8],
    [RING, f + j - 0.004, 0.2, 0.62, 0],
  ];
};
const onArc = (a, r0) => (s) => {
  const t = a + s / r0,
    c = Math.cos(t),
    n = Math.sin(t);
  return [cx + r0 * c, sy + r0 * n, c, n];
};
export function buildArch(F) {
  const NV = 11,
    key = 5,
    kw = 1.25,
    unit = PI / (NV - 1 + kw),
    edges = [0];
  for (let i = 0; i < NV; i++) edges.push(edges[i] + (i === key ? kw : 1) * unit);
  const mortar = () => use('stone', { t: [0.7, 0.68, 0.64], cav: 0.8, vary: 0, ao: 0.7 });
  mortar();
  arcRun(
    F,
    arc(cx, sy, R, 0, PI, 48),
    [
      [BACKW + 0.02, -TH + 0.01],
      [0.06, -TH + 0.01],
      [0.025, -TH + 0.045],
      [0.025, -0.15],
      [0.06, -0.1],
      [0.12, -0.08],
      [0.4, -0.075],
    ],
    [cx, sy],
    { cap: false },
  );
  use('brick', { t: [0.8, 0.78, 0.8], vary: 0 });
  surf(
    F,
    40,
    1,
    (s, t) => [cx + (R + 0.4) * Math.cos(PI * s), sy + (R + 0.4) * Math.sin(PI * s), mix(0, -0.07, t), -0.6, 0.4],
    { out: [cx, sy, -0.03], inward: true },
  );
  for (let i = 0; i < NV; i++) {
    const a0 = edges[i],
      len = (edges[i + 1] - a0) * R,
      j = rr(-0.004, 0.005);
    if (i !== key) {
      const g = rr(0.86, 1.12),
        w = rr(-0.04, 0.04);
      stone({ t: [g * (1 + w), g, g * (1 - w)], vary: 0, edge: 0.8 });
      const P = mould(j),
        r0 = R + 0.008 + rr(0, 0.004);
      through(F, onArc(a0, r0), len, () => P, { n: 7, e: 0.016, gap: 0.0065, rec: 0.04, pillow: 0.006, lump: 0.01 });
    } else {
      stone({ t: [1.06, 1.02, 0.96] });
      const P = [
        ...rear(0.4, -TH - 0.05, 0.05),
        [0, -0.25, 0.1, 1],
        ...round(0.05, 0.06, 0.05, 3, 0.5),
        [0.2, 0.06],
        [0.34, 0.06],
        [0.4, 0.06, 0.2, 1, 0],
        [0.42, -0.1, 0, 0.8, 0],
      ];
      through(F, onArc(a0, R), len, () => P, { n: 5, e: 0.015, pillow: 0.006, rec: 0.05 });
      keystone(F, cx, sy + R - 0.012, D.cornice + 0.07, 0.17, 0.27, 0.15, 0.085, -0.02);
    }
  }
  hood(F, edges);
  for (const s of [-1, 1]) jamb(F, s);
}
function hood(F, edges) {
  const r0 = R + 0.325,
    out = 0.115;
  const P = [
    [0.0, -0.07, 0, 0, 0.55],
    [-0.004, 0.05, 0, 0, 0.65],
    [0.012, 0.065, 0, 0, 0.72],
    [0.018, out - 0.03],
    ...range(0.25, 1, 4).map((t) => [
      0.018 + 0.035 * (1 - Math.cos((t * PI) / 2)),
      out - 0.03 + 0.03 * Math.sin((t * PI) / 2),
    ]),
    [0.095, out],
    [0.105, out - 0.01],
    [0.112, out - 0.03],
    [0.155, out - 0.1],
    [0.165, -0.03, 0, 0, 0.85],
  ];
  const cuts = [0.004, edges[2], edges[4], edges[5] + 0.06, edges[6] - 0.06, edges[7], edges[9], PI - 0.004];
  for (const [i, a] of cuts.entries()) {
    if (i === cuts.length - 1 || i === 3) continue;
    const b = cuts[i + 1],
      g = 0.0025,
      n = Math.ceil((b - a) / 0.045);
    stone({ t: 0.95 * rr(0.95, 1.05), edge: 0.8 });
    arcRun(F, arc(cx, sy, r0, a + g, b - g, n), P, [cx, sy], { crease: 0.7, capAo: 0.75 });
  }
}
function jamb(F, s) {
  const e = cx + s * (R + 0.01),
    yP = 0.52,
    yI = sy - 0.2,
    back = -TH - 0.025;
  use('stone', { t: [0.62, 0.6, 0.57], cav: 0.8, vary: 0, ao: 0.7 });
  arcRun(
    F,
    [
      [e, 0],
      [e, sy + 0.02],
    ],
    [
      [0.23, -TH + 0.004],
      [0.07, -TH + 0.005],
      [0.03, -TH + 0.045],
      [0.03, -0.04],
      [0.07, 0.006],
      [0.19, 0.006],
    ],
    [cx, 1],
    { cap: false },
  );
  const cuts = [yP, 0.98, 1.5, yI],
    widths = [0.44, 0.3, 0.4];
  for (let k = 0; k < 3; k++) {
    const y0 = cuts[k],
      len = cuts[k + 1] - y0,
      w = widths[k],
      wb = k === 1 ? 0.4 : 0.3;
    stone({ t: [1.0, 1.07, 0.95][k] * rr(0.98, 1.02), wear: 0.1, edge: 1 });
    const stop = (y) => ss(0.06, 0.19, y - yP) * ss(0.05, 0.17, yI - y);
    const rad = (y, q) =>
      mix(0.02, 0.055 + 0.04 * Math.exp(-(((y - 1.35) / 0.4) ** 2)) + 0.012 * (noise(y * 6, q + s, 7) - 0.5), stop(y));
    const sec = (t) => {
      const y = y0 + t * len,
        a = Math.min(rad(y, 1), 0.07 + 0.03 * ss(0.1, 0.25, Math.abs(y - 1.65))),
        b = rad(y, 5),
        wr = 0.3 + 8 * Math.max(0, a - 0.04);
      return [
        ...rear(wb, back, b * 1.4, 6),
        [0.006, -0.32, 0.2, 1],
        [0.006, -0.24, 0.3, 1],
        [0.004, -0.16, 0.3, 1],
        ...round(a, SEAT, a * 1.3, 7, wr).map((p) => [...p, 0.5]),
        [0.2, SEAT + 0.002, 0.2, 1, 0.6],
        [w - 0.018, SEAT, 0.5, 1, 0.4],
        [w, SEAT - 0.016, 0.6, 0.95, 0.2],
        [w, -0.02, 0, 0.7, 0],
      ];
    };
    const ts =
      k === 1
        ? range(0, 1, 8)
        : [
            ...new Set([
              ...range(0, 1, 6),
              ...[0.065, 0.09, 0.12, 0.15, 0.19].map((v) => (k === 0 ? v / len : 1 - (v - 0.01) / len)),
            ]),
          ].sort((p, q) => p - q);
    through(F, (q) => [e, y0 + q, s, 0], len, sec, {
      ts,
      e: 0.017,
      gap: k === 0 ? 0.004 : 0.007,
      rec: 0.04,
      pillow: 0.006,
      lump: 0.01,
      crease: 0.5,
    });
  }
  {
    stone({ wear: 0.1, moss: 0.05 });
    const f = SEAT,
      reach = 0.045;
    const P = (c) => {
      const h = Math.max(0.02, 0.1 * c),
        r = 0.04 * Math.max(0.3, c),
        k = reach;
      return [
        [k + 0.01, -0.1],
        [k + 0.01, 0.18],
        [k, 0.19],
        [k, yP - h],
        [k - r * 0.15, yP - h * 0.8],
        [k - r * 0.85, yP - 0.004 - h * 0.1],
        [k - r, yP - 0.002],
        [k - r - 0.004, yP],
        [-0.08, yP],
      ];
    };
    const stop = (l) => [
        [l, 0],
        [l + 0.014, 0.45],
        [l + 0.035, 0.8],
        [l + 0.06, 1],
      ],
      rv = (l) => stop(l).reverse();
    const pts = [
      [0.47, -0.01, 0],
      [0.47, f, 0],
      ...stop(0.05).map(([t, c]) => [0.47 - t, f, c]),
      [0.25, f, 1],
      ...rv(0.05).map(([t, c]) => [t, f, c]),
      [0, f, 0],
      ...stop(0.05).map(([t, c]) => [0, -t, c]),
      [0, -TH / 2, 1],
      ...rv(0.05).map(([t, c]) => [0, -TH + t, c]),
      [0, back, 0],
      ...stop(0.05).map(([t, c]) => [t, back, c]),
      [0.43, back, 1],
      [0.43, -TH + 0.01, 1],
    ];
    run(
      F,
      pts.map((p) => [e + s * p[0], p[1]]),
      P(1),
      [e + s * 0.3, -TH / 2],
      {
        st: (q, i) => {
          q.P = P(pts[i][2]);
        },
        cap: false,
      },
    );
  }
  stone({ wear: 0.05, edge: 0.8 });
  const P = impostP(sy + 0.004, 0.21, 0.065, -0.1);
  const W = [
    [e + s * 0.52, -0.01],
    [e + s * 0.52, SEAT],
    [e, SEAT],
    [e, -0.12],
    [e, -0.35],
    [e, back],
    [e + s * 0.44, back],
    [e + s * 0.44, -TH + 0.01],
  ];
  run(F, W, P, [e + s * 0.3, -TH / 2], { crease: 0.6, cap: false });
}
