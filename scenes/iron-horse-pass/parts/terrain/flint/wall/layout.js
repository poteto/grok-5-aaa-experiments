//
//
//
import { makeGrid, sample, wx, wz, toU, toD } from './frame.js';
import { clamp, sat, mix, sstep, smin, smax, pl, rng, hash, vnoise, blur } from './util.js';
import { gn } from './noise.js';
import { edgeAt } from './bound.js';
import { trainCap } from '../p4/plan.js';
import { FIT, seamD, seamY, SEAM } from './fit.js';

export const capAt = (u, d) => trainCap(wx(u, d), wz(u, d));
//
export const newW = (u) => sstep(-4, 8, u);

//
const CREST_Y = [
  [-10, -52],
  [0, -50],
  [6, -45],
  [12, -40],
  [18, -38],
  [23, -34],
  [27, -30],
  [31, -26],
  [35, -21],
];
const CREST_D = [
  [-10, -36],
  [0, -31],
  [6, -28],
  [12, -27],
  [20, -28],
  [26, -29],
  [30, -28],
  [35, -24],
];
const EAST_Y = [
  [86, -26],
  [90, -32],
  [95, -40],
  [100, -46],
];
const EAST_D = [
  [86, -20],
  [92, -20],
  [96, -14],
  [100, -10],
];
export const crestY = (u) => {
  const s = seamY(u) + 3;
  return u < FIT.u0 ? mix(pl(CREST_Y, u), s, FIT.w(u)) : u > FIT.u1 ? mix(pl(EAST_Y, u), s, FIT.w(u)) : s;
};
export const crestD = (u) =>
  u < FIT.u0
    ? mix(pl(CREST_D, u), FIT.face(u) - 2, FIT.w(u))
    : u > FIT.u1
      ? mix(pl(EAST_D, u), FIT.face(u) - 2, FIT.w(u))
      : FIT.face(u) - 2;

//
export const LEAN = -0.3;
//
export const CLEFT = {
  line: [
    [-110, 43.5],
    [-96, 42.5],
    [-86, 41.5],
    [-82, 40],
    [-70, 39],
    [-66, 38],
    [-54, 36],
    [-50, 35],
    [-38, 34],
    [-28, 34],
    [0, 34],
  ],
  hw: 3.6,
  dep: 7,
};
export const cleftU = (y) => pl(CLEFT.line, y);
const ARRIS = [
  [-110, 82],
  [-90, 81],
  [-76, 79.5],
  [-74, 78.8],
  [-58, 77],
  [-56, 76.3],
  [-42, 74.3],
  [-40, 73.6],
  [-22, 71],
  [0, 70],
];
export const arrisU = (y) => pl(ARRIS, y);

//
const GAIN = [0.26, 0.44];
//
const STEPS = [
  [46, 90, -31, 0.28, 1.4],
  [52, 90, -42, 0.3, 2.2],
  [24, 48, -50, 0.3, 2.2],
  [44, 64, -62, 0.28, -1.2],
  [22, 52, -72, 0.28, 2.8],
  [40, 90, -82, 0.25, 3],
];

//
const PLANES = [
  [20, 46, -20, -50, -0.4, 0.08, 0],
  [46, 90, -20, -40, 0.4, 0.06, 0.02],
  [40, 60, -38, -64, 1.28, 0.1, -0.03],
  [60, 90, -42, -70, 0.72, 0.1, 0.03],
  [20, 42, -52, -80, -0.4, 0.12, 0],
  [42, 90, -66, -100, 1.0, 0.06, -0.04],
];
//
const BACK = [
  [-10, -36],
  [4, -28],
  [12, -18],
  [22, -20],
  [32, -21],
  [45, -16],
  [60, -8],
  [72, -8],
  [80, -18],
  [86, -20],
  [92, -17],
  [100, -16],
];
//
const TOE = [
  [-10, 24],
  [5, 20],
  [15, 16],
  [25, 15],
  [35, 14],
  [45, 15],
  [55, 17],
  [65, 20],
  [75, 21],
  [81, 15],
  [86, 9],
  [92, 5],
  [100, -6],
];

//
//
//
export const BODIES = [
  { n: 'main', skew: LEAN, age: 0.82, calm: 0.676, warm: 0.15, tone: 0 },
  //
  {
    n: 'pier',
    y: -60,
    plan: [
      [-2, -22],
      [6, -12],
      [12, -5],
      [15, -4],
      [18, -6],
    ],
    top: [
      [-2, -55],
      [6, -47],
      [12, -42],
      [15, -43],
      [18, -50],
    ],
    lean: 0.32,
    skew: -0.25,
    side: [0.9, 1.0],
    bench: 1.05,
    age: 0.8,
    calm: 0.5,
    warm: 0.1,
    steps: [[-4, 20, -72, 0.3, 2.5]],
  },
  //
  {
    n: 'bay',
    y: -60,
    plan: [
      [14, -5],
      [22, -8],
      [30, -11],
      [40, -14.5],
    ],
    top: [
      [14, -46],
      [22, -41],
      [28, -37],
      [34, -34],
      [40, -34],
    ],
    lean: 0.32,
    skew: -0.25,
    side: [1, 1.1],
    bench: 1.0,
    age: 0.75,
    calm: 0.5,
    warm: -0.2,
    tone: -0.06,
    steps: [[10, 40, -70, 0.3, 2.0]],
  },
  //
  {
    n: 'sh0',
    y: -55,
    plan: [
      [84, -8],
      [88, -5],
      [91, -5],
      [94, -9],
    ],
    top: [
      [84, -54],
      [88, -49],
      [91, -50],
      [94, -57],
    ],
    lean: 0.3,
    skew: -0.12,
    side: [1.2, 1.1],
    bench: 1.2,
    age: 0.7,
    calm: 0.45,
    warm: 0.2,
  },
  {
    n: 'sh1',
    y: -70,
    plan: [
      [84, 4],
      [88, 7.5],
      [91, 7],
      [95, 0],
    ],
    top: [
      [84, -66],
      [87, -61],
      [91, -62],
      [95, -70],
    ],
    lean: 0.28,
    skew: -0.12,
    side: [1.2, 1.1],
    bench: 1.2,
    age: 0.65,
    calm: 0.45,
    warm: 0.3,
    steps: [[80, 96, -78, 0.3, 2.2]],
  },
];

//
export const MASSES = [
  [62, -92, 14, 7, -0.3, 1.5, 0.4, -0.3, 1.0, 0.85, 1, 1.0, -0.3],
  [89, -70, 5, 8, -0.15, 1.5, 0.4, -0.35, 1.2, 0.6, 0.6, 0.6, -0.3],
  [88, -84, 5, 8, -0.2, 1.8, 0.35, -0.35, 1.4, 0.6, 0.8, 0.5, -0.3],
  [8, -60, 6, 11, -0.25, 1.6, 0.2, -0.3, 1.4, 0.8, 0.6, 0.3, -0.3],
  [22, -78, 8, 10, -0.25, 1.5, -0.3, -0.4, 1.4, 0.75, 0.8, 0.2, -0.3],
];
//
//
export const SLABS = [
  [49, -40, 11, 16, -0.3, 1.44, 0.0, 0.03, 0.6, 0.9, 0.5, 1.2, -0.3],
  [69, -40, 12, 15, -0.25, 1.58, 0.08, -0.03, 0.5, 0.82, 0.6, 1.6, -0.3],
  [65, -65, 15, 12, -0.32, 1.98, 0.06, 0.03, 0.6, 0.88, 0.5, 1.5, -0.35],
  [64, -87, 15, 8, -0.32, 1.7, 0.04, -0.03, 0.5, 0.88, 1, 1.3, -0.3],
];
//
export const CLEFTS = [
  [80, -38, 20, 0.15, 1.4, 3.2],
  [50, -74, 16, 0.25, 1.2, 3],
  [88, -60, 18, 0.2, 1.3, 3.5],
  [16, -48, 22, 0.25, 1.4, 3.5],
  [24, -62, 16, 0.25, 1.2, 3],
];
//
const RUNS = [
  [56, -27, 11, 0.3, 1.0, 0.9],
  [60.5, -40, 9, 0.28, -0.8, 0.7],
  [62, -51, 13, 0.32, 1.2, 1.1],
  [67, -67, 10, 0.3, 0.8, 0.8],
  [66, -36, 10, 0.3, 0.7, 0.8],
  [70, -50, 9, 0.32, 0.9, 1.0],
  [42, -44, 11, 0.3, 0.9, 0.9],
  [47, -58, 10, 0.3, -0.7, 0.7],
  [52, -70, 12, 0.3, 1.0, 1.0],
];
//
const ZONES = [
  [40, -30, 50, -90, 4.5, 0.9],
  [45, -26, 49, -40, 2.5, 0.6],
  [76, -30, 85, -84, 3.5, 0.8],
  [50, -65, 70, -71, 3, 0.8],
  [83, -36, 96, -76, 7, 0.6],
  [24, -92, 84, -96, 5, 0.6],
  [14, -46, 32, -84, 8, 0.5],
  [34, -52, 46, -56, 2.5, 0.6],
  [60, -44, 72, -48, 2.5, 0.6],
];
let Z4 = ZONES;
export function zone(u, y) {
  let m = 0;
  for (const [a, b, c, d, hw, s] of Z4) {
    const ex = c - a,
      ey = d - b,
      t = sat(((u - a) * ex + (y - b) * ey) / (ex * ex + ey * ey)),
      q = Math.hypot(u - a - ex * t, y - b - ey * t) / hw;
    if (q < 1.5) m = Math.max(m, s * sstep(1.5, 0.5, q));
  }
  return m;
}
export const SEEPS = [
  [58, -25, 1.0, 50, 2.0],
  [47, -36, 0.8, 28, 1.4],
  [44, -76, 1.0, 22, 1.8],
  [85, -62, 1.0, 30, 1.6],
  [22, -42, 1.1, 45, 2],
];
//
export const PERCH = [
  [44.5, -66, 4, 2.4, [14, 11, 9]],
  [87, -64, 3.5, 1.5, [14, 11, 9]],
];
export const GROVES = [
  ...PERCH.map((p) => [p[0], p[1], p[2] + 1, 0]),
  [44, -80, 5, 1],
  [63, -66, 4, 0],
  [89, -80, 5, 1],
  [12, -48, 6, 2],
  [24, -72, 5, 1],
  [68, -87, 5, 1],
];
//
export const bare = (u, y, d) => u > 30 && (u < 80 ? y > -84 : u < 92 && y > -58) && y < -24 && d > -26 && d < 40;

//
export const faceW = (u, y) => sstep(-2, 4, u - cleftU(y)) * sstep(6, 0, u - arrisU(y));

//
function jogs(seed, lo, hi, a, b, soft) {
  const r = rng(seed),
    K = [];
  let x = lo,
    v = 0;
  while (x < hi) {
    const L = a + (b - a) * r() * r();
    v = clamp(v * 0.4 + r.g() * 0.9, -1, 1);
    const t = r.g() * 0.3;
    K.push([x, v], [x + Math.max(0.1, L - Math.min(soft, L * 0.6)), v + t]);
    x += L;
  }
  const st = 0.25,
    T = new Float32Array(Math.ceil((hi - lo) / st) + 2);
  let q = 0;
  for (let i = 0; i < T.length; i++) {
    const xx = lo + i * st;
    while (q < K.length - 2 && K[q + 1][0] < xx) q++;
    const A = K[q],
      B = K[q + 1] || A;
    T[i] = A[1] + (B[1] - A[1]) * sat((xx - A[0]) / (B[0] - A[0] || 1));
  }
  return (x) => T[clamp(((x - lo) / st) | 0, 0, T.length - 1)];
}
const tab = (K, lo, hi) => {
  const T = new Float32Array(Math.ceil((hi - lo) * 4) + 2);
  for (let i = 0; i < T.length; i++) T[i] = pl(K, lo + i / 4);
  return (x) => T[clamp(((x - lo) * 4) | 0, 0, T.length - 1)];
};

//
export function buildForm(site) {
  const Q = makeGrid(-6, 104, -106, -12, 0.34),
    { w, h, n, cell } = Q;
  const D = new Float32Array(n),
    ID = new Int16Array(n).fill(-1),
    CL = new Float32Array(n),
    BN = new Float32Array(n),
    AGE = new Float32Array(n).fill(0.8);
  const B = BODIES.map((b, i) => {
    if (!b.plan) return null;
    const u0 = b.plan[0][0],
      u1 = b.plan[b.plan.length - 1][0];
    return {
      ...b,
      i,
      u0,
      u1,
      P: tab(b.plan, u0, u1),
      T: tab(b.top, u0 - 10, u1 + 10),
      Bt: b.bot && tab(b.bot, u0 - 10, u1 + 10),
      jt: jogs(100 + i * 7, u0 - 20, u1 + 20, 2, 9, 0.5),
      jl: jogs(200 + i * 7, -120, 20, 6, 22, 2),
      jr: jogs(300 + i * 7, -120, 20, 6, 22, 2),
      ja: jogs(400 + i * 7, -120, 20, 8, 24, 3),
    };
  });
  const f1 = () => new Float32Array(w),
    cD = f1(),
    cT = f1(),
    bk = f1(),
    lim = f1(),
    lo = f1(),
    toe = f1(),
    fd = f1(),
    fb = f1(),
    fy = f1(),
    sy = f1(),
    uw = f1(),
    lm = f1();
  for (let i = 0; i < w; i++) {
    const u = Q.U(i);
    cD[i] = crestD(u);
    cT[i] = crestY(u);
    bk[i] = pl(BACK, u);
    toe[i] = pl(TOE, u);
    fd[i] = FIT.face(u);
    fb[i] = FIT.broad(u);
    fy[i] = FIT.foot(u);
    sy[i] = seamY(u);
    uw[i] = FIT.w(u);
    lm[i] = FIT.limit(u, sy[i]);
    let best = 0,
      s0 = null;
    for (let e = -50; e <= 70; e += 0.5) {
      const ins = e < 70 && edgeAt(u, e) > 3.5;
      if (ins && s0 === null) s0 = e;
      if (!ins && s0 !== null) {
        if (e - s0 > best) {
          best = e - s0;
          lo[i] = s0;
          lim[i] = e;
        }
        s0 = null;
      }
    }
    if (!best) {
      lo[i] = -12;
      lim[i] = -6;
    }
  }
  const limS = blur(lim, w, 1, 6, 2),
    loS = blur(lo, w, 1, 6, 2);
  const cj = jogs(77, -120, 20, 5, 14, 1.5),
    cwj = jogs(78, -120, 20, 8, 20, 4),
    tj = jogs(79, -20, 140, 6, 18, 2),
    mj = jogs(80, -20, 140, 2, 9, 0.5),
    aj = jogs(81, -120, 20, 7, 20, 1.5);
  //
  const h0 = Math.max(cleftU(-22), SEAM.u0),
    h1 = Math.min(arrisU(-22), 67),
    d0 = seamD(h0) - (h0 - cleftU(-22)) * 0.4,
    d1 = seamD(h1) + 1,
    head = (t) => mix(d0, d1, t / 100);
  const gainAt = (tc, drop) => {
    const g = mix(GAIN[0], GAIN[1], tc);
    return g * Math.min(drop, 30) + (0.1 + g * 0.6) * Math.max(0, drop - 30);
  };
  //
  const FE = FIT.feats.map(([u, st, hol], i) => [
    u,
    seamY(u),
    [22, 18, 15][i],
    0.25,
    clamp(st, -1.5, 1.5) * 0.8,
    clamp(hol, 1.2, 2.0),
  ]);
  Z4 = ZONES.concat(FE.map(([u, y, l, dr], i) => [u, y, u + dr * l, y - l, 2.3, i ? 0.55 : 0.7]));
  const stepAt = (S, x, y, J, o) => {
    let v = 0;
    for (const [s0, s1, y0, dip, out] of S) {
      const e = sstep(s0 - 2, s0 + 5, x) * sstep(s1 + 2, s1 - 5, x);
      if (e <= 0) continue;
      const ys = y0 - dip * (x - s0) + J(x + y0) * 1.0,
        hh = 0.25 + Math.abs(out) * 0.45;
      v += out * e * sstep(ys + hh, ys - hh, y);
      if (e > 0.3 && Math.abs(y - ys) < 1) o[0] = 1;
    }
    return v;
  };
  const o1 = [0];
  for (let j = 0; j < h; j++) {
    const y = Q.Y(j),
      cu = cleftU(y) + cj(y) * 0.7,
      au = arrisU(y) + aj(y) * 0.5,
      chw = CLEFT.hw * (1 + 0.25 * cwj(y)) * mix(0.6, 1.1, sstep(-88, -40, y));
    const drop = Math.max(0, -21 - y),
      cfl = d0 + gainAt(0, drop) + Math.max(0, -62 - y) * 0.2;
    //
    const cdep = CLEFT.dep * mix(0.3, 1, sstep(-24, -40, y)) * mix(0.5, 1, sstep(-95, -60, y));
    //
    const cap = FIT.limit(au, y) + 2.0 * sstep(2, 12, drop),
      capW = sstep(42, 22, drop);
    for (let i = 0; i < w; i++) {
      const u = Q.U(i),
        k = j * w + i,
        top = cT[i],
        below = top - y;
      const wx_ = gn(u / 17 + 3, y / 21),
        wy_ = gn(u / 19 + 40, y / 16 + 9);
      let d = bk[i] + (-50 - y) * 0.3 + 1.5 * wx_;
      const q = (y + u * 0.28 + 3 * wy_) / 17,
        fq = q - Math.floor(q);
      d += 2.0 * (fq < 0.75 ? 0.5 - fq / 0.75 : -0.5 + (fq - 0.75) / 0.25);
      let who = -1,
        bn = 0,
        age = 0.8;
      //
      {
        const t = (u - cu) / (au - cu),
          tc = sat(t),
          x = u - LEAN * (y + 30);
        const gain = gainAt(tc, drop);
        o1[0] = 0;
        let v =
          head(tc * 100) +
          gain +
          stepAt(STEPS, x, y, mj, o1) * sstep(4, 12, drop) +
          0.16 * Math.max(0, u - au + 12) * sstep(4, 22, drop);
        for (const [x0, x1, y0, y1, po, pt, pl_] of PLANES) {
          const yy = y + (x - x0) * 0.28 + mj(x + y0) * 0.8,
            xx = x + aj(y + x0) * 0.8;
          const e =
            sstep(x0 - 0.5, x0 + 0.5, xx) *
            sstep(x1 + 0.5, x1 - 0.5, xx) *
            sstep(y0 + 0.6, y0 - 0.6, yy) *
            sstep(y1 - 0.6, y1 + 0.6, yy);
          if (e > 0)
            v += e * (po + pt * clamp(x - (x0 + x1) / 2, -14, 14) + pl_ * (y - (y0 + y1) / 2)) * sstep(3, 10, drop);
        }
        for (const [ru, ry, rl, rd, rs, rg] of RUNS) {
          const s = ry - y;
          if (s < 0 || s > rl) continue;
          const e = sstep(0, 2.5, s) * sstep(rl, rl - 3, s),
            dx = u - (ru + rd * s + 0.4 * vnoise(s / 3, ru));
          if (dx > -8 && dx < 8) {
            v += rs * e * (dx > 0 ? 1 - dx / 8 : 0) * sstep(0, 0.6, dx) - rg * e * sat(1 - Math.abs(dx) / 0.7);
          }
        }
        const oe = u - au,
          ow = cu - u;
        if (capW > 0 && oe > -24)
          v = mix(
            v,
            smin(v, cap + 0.4 * Math.min(0, oe) + 0.4 * (v - head(tc * 100) - gain), 1),
            capW * sstep(-24, -14, oe),
          );
        if (oe > 0) v -= oe < 0.8 ? oe * 0.7 : 0.56 + (oe - 0.8) * 1.5;
        if (ow > 0) v -= ow * 1.1;
        if (v > d) {
          who = oe > 7 ? -1 : 0;
          age = 0.72;
          bn = o1[0];
          d = smax(d, v, 0.5);
        }
      }
      for (let a = 1; a < B.length; a++) {
        const b = B[a],
          dy = y - b.y;
        const x = u - b.skew * clamp(y - (b.sy ?? b.y), -60, 45) + wx_ * 1.2 + b.ja(y) * 0.7;
        const l = b.u0 + b.jl(y) * 1.8,
          r = b.u1 + b.jr(y) * 1.8;
        const ow = Math.max(0, l - x),
          oe = Math.max(0, x - r);
        if (ow > 16 || oe > 16) continue;
        let v = b.P(x) - b.lean * dy - ow * b.side[0] - oe * b.side[1];
        o1[0] = 0;
        if (b.steps) v += stepAt(b.steps, x, y, b.jt, o1);
        const yt = b.T(x) + b.jt(x) * 1.6 + wy_ * 0.6;
        let bb = o1[0];
        if (y > yt) {
          const o = y - yt;
          v -= o * b.bench + Math.max(0, o - 6) * 1.2;
          bb = 1;
        }
        if (b.Bt) {
          const yb = b.Bt(x) + b.jt(x + 7) * 1.5;
          if (y < yb) v -= (yb - y) * 2;
        }
        if (v > d) {
          who = a;
          age = b.age;
          bn = bb;
          d = smax(d, v, 0.4);
        }
      }
      //
      if (y < -60) {
        const tq = (y + 98 + u * 0.3 + tj(u) * 3) / 11,
          tf = tq - Math.floor(tq),
          t =
            toe[i] -
            ((Math.floor(tq) + sstep(0.5, 1, tf) * 0.5 + tf * 0.5) * 11 - u * 0.3 - tj(u) * 3) * 0.75 +
            1.5 * wx_;
        d = smax(d, t - 20 * sstep(-72, -60, y), 2.5);
      }
      //
      const cx = (u - cu) / chw,
        ax = Math.abs(cx);
      if (ax < 3.5) {
        const fl = cfl - cdep + Math.max(0, -84 - y) * 0.6;
        const wb = 0.25 * (cx < 0 ? cwj(y * 2) : cj(y * 1.7 + 30));
        const bx = Math.max(0, ax - 0.2 + wb * sstep(0.2, 0.6, ax));
        const cut = fl + bx * chw * (cx < 0 ? 1.15 : 1.7);
        if (cut < d) {
          CL[k] = sat((d - cut) / 5);
          d = smin(d, cut, 0.6);
        }
      }
      //
      for (const [pu, py, pw, po] of PERCH) {
        const ex = Math.abs(u - pu) / pw,
          ey = py - y;
        if (ex < 1.6 && ey > -2 && ey < 14)
          d += po * sstep(1.6, 0.7, ex + 0.2 * mj(y)) * sstep(-2, 1.5, ey) * sstep(14, 3, ey);
      }
      //
      const m = uw[i];
      if (m > 0) {
        const o = sy[i] - y,
          ob = fy[i] - y,
          f = mix(fd[i], fb[i], sstep(-1, 4, ob));
        const reach = 8 + 4 * wy_ + 3 * tj(u * 1.3 + 9);
        let g = mix(f + Math.max(0, ob) * mix(0.25, 0.5, sstep(62, 74, u)), d, sstep(0, reach, ob + 1));
        if (ob < 0) g = mix(fd[i], Math.min(fd[i], FIT.at(u, y)), sstep(0, 2, -ob)) - 0.3 - Math.min(2.5, -ob * 0.6);
        const c =
          lm[i] + SEAM.out * clamp(o, 0, 20) + Math.max(0, o - 20) * 1.5 + 2.2 * sstep(66, 73, u) * sstep(2, 12, o);
        g = smin(g, Math.max(c, f), 1.5);
        d = mix(d, g, m);
        CL[k] *= mix(1, sstep(0, 6, ob), m);
      }
      if (m < 1) {
        const o = Math.max(0, below),
          g = mix(cD[i], d, sstep(0, 12, o));
        d = mix(Math.min(g, cD[i] + 1 + o * 1.2), d, m);
      }
      for (const [fu, fy0, fl, dr, st, hol] of FE) {
        const s = fy0 - y;
        if (s < 0 || s > fl) continue;
        const dx = u - (fu + dr * s + 0.6 * vnoise(s / 5, fu));
        if (dx < -10 || dx > 10) continue;
        const e = sstep(0, 6, s) * sstep(fl, fl * 0.55, s) * (0.7 + 0.3 * sstep(-0.5, 0.5, vnoise(s / 6, fu + 3)));
        const cut = hol * e * sat(1 - Math.abs(dx) / (1.2 + hol * 0.7));
        d += st * e * (dx > 0 ? 1 - dx / 10 : 0) * sstep(0, 1, dx) - cut;
        CL[k] = Math.max(CL[k], sat(cut / 3.5));
      }
      d = clamp(d, loS[i], limS[i]);
      D[k] = d;
      ID[k] = who;
      BN[k] = bn;
      AGE[k] = age;
    }
  }
  //
  {
    const sx = 1.35 * cell,
      sw = 1.7 * cell,
      su = 1.25 * cell,
      sd = 2.0 * cell;
    for (let it = 0; it < 2; it++) {
      for (let j = 0; j < h; j++) {
        const b = j * w;
        for (let i = 1; i < w; i++) if (D[b + i] < D[b + i - 1] - sx) D[b + i] = D[b + i - 1] - sx;
        for (let i = w - 2; i >= 0; i--) if (D[b + i] < D[b + i + 1] - sw) D[b + i] = D[b + i + 1] - sw;
      }
      for (let i = 0; i < w; i++) {
        for (let j = 1; j < h; j++) {
          const k = j * w + i;
          if (D[k] < D[k - w] - su) D[k] = D[k - w] - su;
        }
        for (let j = h - 2; j >= 0; j--) {
          const k = j * w + i;
          if (D[k] < D[k + w] - sd) D[k] = D[k + w] - sd;
        }
      }
    }
  }
  for (let i = 0; i < w; i++) {
    const u = Q.U(i);
    for (let j = 0; j < h; j++) {
      const k = j * w + i,
        y = Q.Y(j);
      if (y < -32) continue;
      let d = D[k];
      for (let e = 0; e < 60 && y > capAt(u, d) - 1.0; e++) d -= 0.5;
      D[k] = Math.max(d, loS[i]);
    }
  }
  return {
    Q,
    D,
    ID,
    CL,
    BN,
    AGE,
    at: (A, u, y) => sample(Q, A, u, y),
    id: (u, y) =>
      ID[clamp(Math.round((y - Q.y0) / cell), 0, h - 1) * w + clamp(Math.round((u - Q.u0) / cell), 0, w - 1)],
  };
}

//
export const seamW = (u, y) => (y < -40 ? 0 : FIT.w(u) * sstep(6, 0, FIT.foot(u) - y));

//
export function hold(G, A, jt, jb, slack = 0) {
  for (let i = 0; i < G.w; i++) {
    const u = G.U(i),
      m = FIT.w(u);
    if (m <= 0) continue;
    const fy = FIT.foot(u),
      f = FIT.face(u);
    for (let j = Math.max(jb[i], Math.floor((-48 - G.y0) / G.cell)); j <= jt[i]; j++) {
      const k = j * G.w + i,
        y = G.Y(j),
        ob = fy - y;
      let c = Math.max(FIT.limit(u, y) + 1 + 2 * sstep(66, 73, u) * sstep(2, 12, seamY(u) - y), f + 1) + slack;
      if (ob < 3)
        c = Math.min(
          c,
          (ob < 0
            ? mix(f, Math.min(f, FIT.at(u, y)), sstep(0, 2, -ob)) - 0.1 - Math.min(2, -ob * 0.5)
            : f + 0.4 + ob * 0.8) + slack,
        );
      if (A[k] > c) A[k] = mix(A[k], c + (A[k] - c) * 0.2, m);
    }
  }
}

//
export function perchTrees(G, D) {
  const out = [],
    r = rng(4242);
  for (const [pu, py, pw, , hs] of PERCH)
    hs.forEach((th, i) => {
      const u = pu + [0, 2.6, -1.8][i % 3] * Math.min(1, pw / 4),
        y = py - 1.2 - 0.8 * i,
        d = Math.max(sample(G, D, u, y), sample(G, D, u, y - 1.5)) + 0.8;
      out.push({
        x: wx(u, d),
        y,
        z: wz(u, d),
        h: th,
        bush: false,
        sp: ['fir', 'spruce', 'pine'][i % 3],
        q: r(),
        perch: 1,
      });
    });
  return out;
}

//
export function applyLayout(F, S, site) {
  const L = buildForm(site),
    { G, D } = F,
    { w, h, cell } = G;
  F.L4 = L;
  const topS = S.topS,
    botS = S.botS,
    fy4 = (S.fy4 = new Float32Array(w));
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      m = newW(u);
    fy4[i] = botS[i];
    if (m <= 0) continue;
    const ty = Math.min(
      crestY(u) + (0.5 * vnoise(u / 3, 5.5) + 0.8 * vnoise(u / 9, 1.5) - 0.3) * (1 - FIT.w(u)),
      capAt(u, crestD(u) + 1) - 0.5,
    );
    topS[i] = mix(topS[i], ty, m);
    S.lipY[i] = mix(S.lipY[i], ty, m);
    S.rise[i] *= 1 - m;
    S.cut[i] *= 1 - m;
    S.bare[i] *= 1 - m;
    F.notch[i] *= 1 - m;
    //
    let fy = -98;
    for (let y = -98; y < -84; y += 1) {
      const d = L.at(L.D, u, y),
        g = site.H(u, d + 6);
      fy = y;
      if (g < y - 1 || g > y + 8) break;
    }
    fy4[i] = Math.max(G.y0 + 3, fy - 1.5);
  }
  const fs = blur(fy4, w, 1, 6 / cell, 2);
  for (let i = 0; i < w; i++) {
    const m = newW(G.U(i));
    if (m > 0) botS[i] = Math.max(G.y0 + 3, Math.min(topS[i] - 15, mix(botS[i], fs[i], m)));
  }
  for (let i = 0; i < w; i++) {
    const u = G.U(i),
      m = newW(u);
    if (m <= 0) continue;
    S.jt[i] = clamp(Math.floor((topS[i] - G.y0) / cell), 10, h - 10);
    S.jb[i] = clamp(Math.ceil((botS[i] - G.y0) / cell), 8, h - 20);
    for (let j = 0; j < h; j++) {
      const k = j * w + i,
        y = clamp(G.Y(j), botS[i], topS[i]);
      D[k] = mix(D[k], L.at(L.D, u, y), m);
      F.cw[k] *= 1 - m;
      F.cleft[k] = mix(F.cleft[k], L.at(L.CL, u, y), m);
      F.bench[k] = mix(F.bench[k], L.at(L.BN, u, y), m);
      if (F.cutM) F.cutM[k] *= 1 - m;
    }
  }
  const C = F.C,
    keep = (a) => a.filter((s) => (s.u ?? s[0]) < 4);
  C.scars = keep(C.scars);
  C.falls = keep(C.falls);
  C.talus = keep(C.talus);
  C.groves = keep(C.groves).concat(GROVES);
  C.broken = keep(C.broken);
  C.seeps = keep(C.seeps);
  C.talus.push([cleftU(-95) + 2, 13, 10, 17, 0.45], [62, 12, 8, 15, 0.4], [78, 10, 8, 13, 0.4]);
  C.falls.push({ u: 62, y: -66, hw: 5, ht: 14, age: 0.4 });
  F.GU = F.GU.filter((g) => g.u < 0).concat([{ u: cleftU(-25), hw: 6, dep: 16, ln: 0, notch: 0, cy: -25, p4: 1 }]);
  const g0 = F.gullyU;
  F.gullyU = (g, y) => (g.p4 ? cleftU(y) : g0(g, y));
  const SV = F.SV;
  F.SV = {
    cy: (u) => mix(SV.cy(u), crestY(u), newW(u)),
    cd: (u) => mix(SV.cd(u), crestD(u), newW(u)),
    fy: (u) => mix(SV.fy(u), F.bot(u), newW(u)),
  };
  return L;
}

//
export function floorOf(site) {
  const u0 = -10,
    nu = 116,
    d0 = -40,
    nd = 110,
    A = new Float32Array(nu * nd);
  for (let i = 0; i < nu; i++) {
    const u = u0 + i;
    let run = 1e9;
    //
    for (let j = nd - 1; j >= 0; j--) {
      const g = site.H(u, d0 + j);
      run = Math.min(g, run + 0.12);
      A[i * nd + j] = Math.max(run, -101 + Math.max(0, 30 - (d0 + j)) * 0.1);
    }
  }
  const S = blur(A, nd, nu, 3, 2);
  return (u, d) => {
    const g = site.H(u, d),
      m = newW(u);
    if (m <= 0) return g;
    const fi = clamp(u - u0, 0, nu - 1.001),
      fj = clamp(d - d0, 0, nd - 1.001),
      i = fi | 0,
      j = fj | 0,
      a = fi - i,
      b = fj - j,
      k = i * nd + j;
    const f = (S[k] * (1 - b) + S[k + 1] * b) * (1 - a) + (S[k + nd] * (1 - b) + S[k + nd + 1] * b) * a;
    return mix(g, Math.min(g, f), m);
  };
}

//
export function finish(pieces, cover, heightAt) {
  let held = 0;
  for (const P of pieces) {
    const p = P.pos;
    for (let i = 0; i < p.length; i += 3) {
      const c = trainCap(p[i], p[i + 2]);
      if (p[i + 1] > c) {
        p[i + 1] = c;
        held++;
      }
    }
  }
  if (!cover) return { held };
  const { nx, nz, top, low } = cover,
    X = (i) => cover.x0 + (i + 0.5) * cover.cell,
    Z = (j) => cover.z0 + (j + 0.5) * cover.cell;
  //
  for (let it = 0; it < 2; it++)
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (top[k] === top[k]) continue;
        let c = 0,
          t = -1e9,
          l = 1e9,
          cl = 0;
        for (const q of [k - 1, k + 1, k - nx, k + nx])
          if (top[q] === top[q]) {
            c++;
            t = Math.max(t, top[q]);
            l = Math.min(l, low[q]);
            cl = Math.max(cl, cover.claim[q]);
          }
        if (c >= 3 && newW(toU(X(i), Z(j))) > 0) {
          top[k] = t;
          low[k] = l;
          cover.claim[k] = cl;
        }
      }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = X(i),
        z = Z(j),
        u = toU(x, z),
        d = toD(x, z),
        c = trainCap(x, z);
      if (top[k] === top[k]) {
        if (top[k] > c) top[k] = c;
        if (low[k] > top[k]) low[k] = top[k];
        if (newW(u) > 0.5 && d > crestD(u) + 1 && (top[k] > -45 || bare(u, top[k], d))) cover.claim[k] = 255;
        continue;
      }
      if (u > 26 && u < 84 && d > crestD(u) + 2 && d < 40) {
        const g = heightAt(x, z),
          want = Math.min(c - 1, seamY(u) - 8 - (d - crestD(u)) * 1.5);
        if (g > want) {
          top[k] = low[k] = Math.max(want, g - 58);
          cover.claim[k] = 255;
        }
      }
    }
  return { held };
}
