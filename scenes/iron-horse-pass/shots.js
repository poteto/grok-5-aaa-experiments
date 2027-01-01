//
//
//
//
//
//
//
//
//
//
import * as L from './layout.js';
import { SHELF_CAMS } from './vista/shelf.js';
import * as VISTA from './vista/crossing.js';
import { cutFilm } from './vista/cut.js';

//
//
//
const CAMS = {
  'Over the gap': { replace: true, ...VISTA.CROSSING },
  'Opened up': {
    replace: true,
    name: 'Opened up',
    mm: 38,
    exposure: 1,
    aperture: 2.8,
    shutter: 0.016666666666666666,
    move: [0.8, 0.9, 0.3, 0.3],
    float: 0.0008,
    eye: { ref: 'track', at: [-91, 17, 1.5] },
    aim: {
      ref: 'train',
      at: [-6, 0, 2.5],
      follow: 0.8,
      soft: true,
      frame: [
        [0, [0.53, 0.659]],
        [1, [0.63, 0.633]],
      ],
    },
    grade: { contrast: 1.06, warmth: 0.06, lift: 0.1 },
  },
  'Gathering speed': {
    replace: true,
    name: 'Gathering speed',
    exposure: 0.9,
    aperture: 2.8,
    shutter: 0.016666666666666666,
    grade: { lift: 0.1, contrast: 1.05, light: 0.2 },
    focus: { ref: 'train', at: [-4, 1, 2.2] },
    mm: 28,
    move: [1, 1, 0, 0],
    eye: {
      ref: 'world',
      at: [
        [0, [-83.7934, -1.3716, 28.5218]],
        [0.025, [-83.2238, -1.3593, 28.3762]],
        [0.05, [-82.6605, -1.347, 28.2281]],
        [0.075, [-82.101, -1.3349, 28.0779]],
        [0.1, [-81.5449, -1.3228, 27.9263]],
        [0.125, [-80.9915, -1.3107, 27.7729]],
        [0.15, [-80.4408, -1.2987, 27.6177]],
        [0.175, [-79.8931, -1.2867, 27.4602]],
        [0.2, [-79.3485, -1.2748, 27.3002]],
        [0.225, [-78.808, -1.263, 27.1377]],
        [0.25, [-78.2722, -1.2513, 26.9724]],
        [0.275, [-77.7413, -1.2396, 26.8046]],
        [0.3, [-77.2153, -1.2281, 26.6342]],
        [0.325, [-76.6928, -1.2166, 26.4609]],
        [0.35, [-76.1735, -1.2052, 26.2852]],
        [0.375, [-75.656, -1.1939, 26.1068]],
        [0.4, [-75.1401, -1.1825, 25.9263]],
        [0.425, [-74.6249, -1.1712, 25.7439]],
        [0.45, [-74.1098, -1.1599, 25.56]],
        [0.475, [-73.594, -1.1486, 25.375]],
        [0.5, [-73.0752, -1.1373, 25.1891]],
        [0.525, [-72.5522, -1.1258, 25.0027]],
        [0.55, [-72.0233, -1.1143, 24.816]],
        [0.575, [-71.4875, -1.1027, 24.6295]],
        [0.6, [-70.9445, -1.0909, 24.4438]],
        [0.625, [-70.393, -1.079, 24.2592]],
        [0.65, [-69.8321, -1.0669, 24.0762]],
        [0.675, [-69.2602, -1.0546, 23.8949]],
        [0.7, [-68.676, -1.0421, 23.7157]],
        [0.725, [-68.0793, -1.0294, 23.5389]],
        [0.75, [-67.4695, -1.0164, 23.3647]],
        [0.775, [-66.8466, -1.0032, 23.1936]],
        [0.8, [-66.2102, -0.9898, 23.0255]],
        [0.825, [-65.5596, -0.9761, 22.8605]],
        [0.85, [-64.8944, -0.9621, 22.6984]],
        [0.875, [-64.2155, -0.9479, 22.5394]],
        [0.9, [-63.5233, -0.9334, 22.3833]],
        [0.925, [-62.8189, -0.9187, 22.23]],
        [0.95, [-62.1037, -0.9038, 22.0791]],
        [0.975, [-61.3783, -0.8888, 21.93]],
        [1, [-60.6438, -0.8736, 21.7821]],
      ],
    },
    aim: {
      ref: 'world',
      at: [
        [0, [-101.8097, 0.3238, 21.0755]],
        [0.025, [-101.2151, 0.3357, 20.887]],
        [0.05, [-100.616, 0.3478, 20.6986]],
        [0.075, [-100.0137, 0.3599, 20.5112]],
        [0.1, [-99.4081, 0.3722, 20.3243]],
        [0.125, [-98.7985, 0.3845, 20.138]],
        [0.15, [-98.1851, 0.397, 19.9524]],
        [0.175, [-97.5667, 0.4096, 19.7669]],
        [0.2, [-96.9433, 0.4222, 19.5818]],
        [0.225, [-96.3159, 0.4351, 19.3975]],
        [0.25, [-95.6848, 0.448, 19.2138]],
        [0.275, [-95.0497, 0.4609, 19.0308]],
        [0.3, [-94.4113, 0.474, 18.8488]],
        [0.325, [-93.7684, 0.4872, 18.6673]],
        [0.35, [-93.1202, 0.5005, 18.4864]],
        [0.375, [-92.4678, 0.514, 18.3061]],
        [0.4, [-91.8105, 0.5275, 18.1264]],
        [0.425, [-91.149, 0.5411, 17.9475]],
        [0.45, [-90.4842, 0.5548, 17.7698]],
        [0.475, [-89.8155, 0.5686, 17.5928]],
        [0.5, [-89.1422, 0.5825, 17.4166]],
        [0.525, [-88.4637, 0.5965, 17.2412]],
        [0.55, [-87.7805, 0.6106, 17.0663]],
        [0.575, [-87.092, 0.6248, 16.8921]],
        [0.6, [-86.3994, 0.6391, 16.7189]],
        [0.625, [-85.7032, 0.6534, 16.5467]],
        [0.65, [-85.0026, 0.6679, 16.3753]],
        [0.675, [-84.2972, 0.6824, 16.2047]],
        [0.7, [-83.5868, 0.697, 16.035]],
        [0.725, [-82.8719, 0.7118, 15.866]],
        [0.75, [-82.1526, 0.7266, 15.6978]],
        [0.775, [-81.4294, 0.7415, 15.5307]],
        [0.8, [-80.7023, 0.7564, 15.3645]],
        [0.825, [-79.9706, 0.7715, 15.1991]],
        [0.85, [-79.2337, 0.7866, 15.0343]],
        [0.875, [-78.4921, 0.8018, 14.8703]],
        [0.9, [-77.7463, 0.8171, 14.7071]],
        [0.925, [-76.9971, 0.8325, 14.5449]],
        [0.95, [-76.2441, 0.8479, 14.3834]],
        [0.975, [-75.4865, 0.8634, 14.2227]],
        [1, [-74.724, 0.879, 14.0626]],
      ],
      frame: [0.5, 0.64],
    },
  },
  'Under way': {
    replace: true,
    name: 'Under way',
    exposure: 1.05,
    aperture: 5.6,
    shutter: 0.016666666666666666,
    move: [1, 1, 0, 0],
    focus: { ref: 'train', at: [-6, 1, 2] },
    grade: { contrast: 1.1 },
    mm: 28,
    eye: {
      ref: 'world',
      at: [
        [0, [-87.713, 3.025, 47.474]],
        [0.1, [-85.64, 3.132, 47.007]],
        [0.2, [-83.47, 3.257, 46.569]],
        [0.3, [-81.202, 3.405, 46.174]],
        [0.4, [-78.817, 3.576, 45.819]],
        [0.5, [-76.315, 3.762, 45.489]],
        [0.6, [-73.756, 3.951, 45.175]],
        [0.7, [-71.206, 4.131, 44.869]],
        [0.8, [-68.672, 4.291, 44.55]],
        [0.9, [-66.151, 4.43, 44.209]],
        [1, [-63.665, 4.55, 43.855]],
      ],
    },
    aim: {
      ref: 'world',
      at: [
        [0, [-76.377, 0.943, 14.857]],
        [0.1, [-74.239, 0.987, 14.414]],
        [0.2, [-72.067, 1.032, 13.976]],
        [0.3, [-69.864, 1.077, 13.542]],
        [0.4, [-67.633, 1.122, 13.112]],
        [0.5, [-65.372, 1.168, 12.685]],
        [0.6, [-63.085, 1.215, 12.262]],
        [0.7, [-60.774, 1.262, 11.839]],
        [0.8, [-58.443, 1.309, 11.416]],
        [0.9, [-56.093, 1.357, 10.995]],
        [1, [-53.727, 1.405, 10.574]],
      ],
      frame: [
        [0, [0.36, 0.68]],
        [1, [0.38, 0.7]],
      ],
    },
  },
};
Object.assign(CAMS, SHELF_CAMS);
const LOOKS = {};

export const SENSOR_H = 20.25,
  ASPECT = 16 / 9;
export const fovFromMM = (mm) => (2 * Math.atan(SENSOR_H / 2 / mm) * 180) / Math.PI;

const E = L.EVENTS || {},
  TRUSS = (L.SPANS && L.SPANS[0]) || { s0: -10, s1: 18, depth: 3.5 },
  BR = L.TRESTLE || { sStart: -44, sEnd: 26 };

//
//
//
//
//
//
//
//
//
const CUT = [0, 4.5, 7.5, 12.5, 16, 21, 25.5, L.DURATION || 35];
const DEFS = [
  {
    name: 'Opened up',
    mm: 42,
    exposure: 0.95,
    aperture: 4,
    shutter: 1 / 60,
    move: [0.8, 0.9, 0.3, 0.3],
    float: 0.0012,
    eye: { ref: 'track', at: [-77, 25.5, 0.8] },
    aim: { ref: 'train', at: [-6, 0, 2.5], follow: 0.6, soft: true, frame: [0.576, 0.707] },
    grade: { contrast: 1.05, warmth: 0.05 },
  },
  {
    name: 'Slip and bite',
    mm: 26,
    exposure: 2.4,
    aperture: 2.8,
    shutter: 1 / 100,
    move: [0.8, 0.8, 0.3, 0.3],
    float: 0.0015,
    kicks: E.grip_returns ? [[E.grip_returns - 0.05, 0.005, 7, 6]] : [],
    eye: {
      ref: 'drivers',
      at: [
        [0, [3.82, 6.26, 0.3]],
        [1, [3.35, 6.57, 0.3]],
      ],
    },
    aim: { ref: 'drivers', at: [0.5, 1, 1], frame: [0.42, 0.7], soft: true },
    focus: { ref: 'drivers', at: [0.6, 1, 0.8] },
    grade: { lift: 0.2, contrast: 1.08, sat: 0.95 },
  },
  {
    name: 'Gathering speed',
    mm: 30,
    exposure: 0.85,
    aperture: 2.8,
    shutter: 1 / 60,
    move: [0.7, 1, 0.3, 0.2],
    float: 0.0012,
    eye: {
      ref: 'train',
      at: [
        [0, [19, 13, 0.6]],
        [1, [11, 10, 0.6]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-3, 0.5, 2.4],
      frame: [
        [0, [0.55, 0.68]],
        [1, [0.62, 0.67]],
      ],
    },
    focus: { ref: 'train', at: [-3, 1, 2] },
    grade: { lift: 0.1, contrast: 1.05, light: 0.2 },
  },
  {
    name: 'Under way',
    watch: 'flap',
    mm: 37,
    exposure: 0.95,
    aperture: 5.6,
    shutter: 1 / 60,
    move: [0.8, 0.9, 0.3, 0.3],
    float: 0.0012,
    eye: {
      ref: 'car1',
      at: [
        [0, [-19.71, 6.26, 2.2]],
        [1, [-19.33, 6.93, 2.2]],
      ],
    },
    aim: { ref: 'train', at: [-6, 1, 2.5], soft: true, frame: [0.68, 0.64] },
    focus: { ref: 'flap', at: [0, 0, 0] },
    focusScale: 1.4,
    grade: { contrast: 1.12, sat: 0.95 },
  },
  {
    name: 'Onto the timber',
    clear: [
      [-85, 52, -18],
      [-68, 48, -18],
      [-54, 36, -18],
      [-45, 10, -12],
      [-30, 0, -10],
    ],
    mm: 40,
    exposure: 1.0,
    aperture: 11,
    shutter: 1 / 60,
    move: [0.7, 0.7, 0.3, 0.3],
    float: 0.0006,
    eye: {
      ref: 'world',
      at: [
        [0, [-61, 0, 98]],
        [1, [-57, -4, 101]],
      ],
    },
    aim: {
      ref: 'train',
      at: [-8, 0, 2],
      follow: 0.8,
      soft: true,
      frame: [
        [0, [0.64, 0.43]],
        [1, [0.75, 0.38]],
      ],
    },
    focus: { ref: 'train', at: [-8, 1, 2], soft: true },
    grade: { contrast: 1.05, light: 0.1 },
  },
  {
    name: 'Over the gap',
    watch: 'truss',
    clear: [
      [-40, 0, -4],
      [22, 0, -40],
      [22, 0, -80],
      [100, 0, -60],
    ],
    mm: 56,
    exposure: 1.15,
    aperture: 11,
    shutter: 1 / 60,
    move: [0.8, 0.9, 0.3, 0.3],
    float: 0.0006,
    eye: {
      ref: 'world',
      at: [
        [0, [150, 12, 420]],
        [1, [190, 16, 412]],
      ],
    },
    aim: { ref: 'train', at: [-10, 0, 2], follow: 0.6, soft: true, frame: [0.54, 0.28] },
    focus: { ref: 'train', at: [-6, 1, 2] },
    grade: { lift: 0.1, contrast: 1.04 },
  },
  {
    name: 'Under the range',
    watch: 'truss',
    clear: [
      [22, 0, -50],
      [110, 0, -40],
    ],
    mm: 24,
    exposure: 0.95,
    aperture: 8,
    shutter: 1 / 60,
    move: [0.8, 0.1, 0.2, 0.6],
    eye: {
      ref: 'world',
      at: [
        [0, [95, 55, 215]],
        [1, [35, 118, 470]],
      ],
    },
    aim: {
      ref: 'track',
      at: [
        [0, [38, 0, 0]],
        [1, [52, 0, 0]],
      ],
      follow: 0.1,
      soft: true,
      frame: [
        [0, [0.52, 0.65]],
        [1, [0.53, 0.69]],
      ],
    },
    focus: { ref: 'truss', at: [0, 0, -6] },
    grade: { contrast: 1.04, lift: -0.05, sat: 0.98 },
  },
];

//
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const isKeys = (v) => Array.isArray(v) && Array.isArray(v[0]);

//
function makeMove([v0 = 0.6, v1 = 0.6, r0 = 0.3, r1 = 0.3] = []) {
  const N = 256,
    tab = new Float64Array(N + 1);
  let acc = 0;
  const vel = (u) => {
    let v = 1;
    if (u < r0) v = v0 + (1 - v0) * (0.5 - 0.5 * Math.cos((Math.PI * u) / r0));
    if (u > 1 - r1) v = Math.min(v, v1 + (1 - v1) * (0.5 - 0.5 * Math.cos((Math.PI * (1 - u)) / r1)));
    return v;
  };
  for (let i = 0; i < N; i++) {
    acc += vel((i + 0.5) / N);
    tab[i + 1] = acc;
  }
  for (let i = 0; i <= N; i++) tab[i] /= acc;
  return (u) => {
    if (u <= 0) return (u * v0) / (acc / N);
    if (u >= 1) return 1 + ((u - 1) * v1) / (acc / N);
    const x = u * N,
      i = Math.min(N - 1, x | 0);
    return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
  };
}
//
function curve(v) {
  if (v === undefined) return () => undefined;
  if (!isKeys(v)) return () => v;
  const sc = typeof v[0][1] === 'number',
    K = v.map(([u, x]) => [u, sc ? [x] : x]),
    n = K.length,
    D = K[0][1].length;
  if (n === 1) return () => v[0][1];
  const M = K.map((k, i) => {
    const a = K[Math.max(0, i - 1)],
      b = K[Math.min(n - 1, i + 1)];
    return k[1].map((_, j) => (b[1][j] - a[1][j]) / (b[0] - a[0]));
  });
  return (u) => {
    let i = 0;
    while (i < n - 2 && K[i + 1][0] < u) i++;
    const [ua, A] = K[i],
      [ub, B] = K[i + 1],
      h = ub - ua,
      o = new Array(D);
    if (u <= ua || u >= ub) {
      const e = u <= ua ? i : i + 1;
      for (let j = 0; j < D; j++) o[j] = K[e][1][j] + M[e][j] * (u - K[e][0]);
    } else {
      const x = (u - ua) / h,
        x2 = x * x,
        x3 = x2 * x;
      for (let j = 0; j < D; j++)
        o[j] =
          (2 * x3 - 3 * x2 + 1) * A[j] +
          (x3 - 2 * x2 + x) * h * M[i][j] +
          (3 * x2 - 2 * x3) * B[j] +
          (x3 - x2) * h * M[i + 1][j];
    }
    return sc ? o[0] : o;
  };
}

//
const STEP = 0.05,
  T_LO = -4;
const tables = new WeakMap();
let nominalTab = null;
function frontTable(train) {
  const live = train && typeof train.frontS === 'function' && train.vehicles;
  let T = live ? tables.get(train) : nominalTab;
  if (T) return T;
  const f = live ? (t) => train.frontS(t) : L.trainFrontS;
  const lo = live ? Math.max(T_LO, -(train.preroll ?? 0)) : T_LO,
    n = Math.ceil(((L.DURATION || 35) - T_LO + 4) / STEP);
  const raw = new Float64Array(n + 1),
    v0 = f(lo + 1) - f(lo);
  for (let i = 0; i <= n; i++) {
    const t = T_LO + i * STEP;
    raw[i] = t < lo ? f(lo) + (t - lo) * v0 : f(t);
  }
  const smooth = (sig) => {
    const R = Math.ceil((sig * 3) / STEP),
      w = [];
    for (let k = -R; k <= R; k++) w.push(Math.exp(-0.5 * ((k * STEP) / sig) ** 2));
    const g = (i) =>
      i < 0 ? raw[0] + i * (raw[1] - raw[0]) : i > n ? raw[n] + (i - n) * (raw[n] - raw[n - 1]) : raw[i];
    const o = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      let a = 0,
        b = 0;
      for (let k = -R; k <= R; k++) {
        a += w[k + R] * g(i + k);
        b += w[k + R];
      }
      o[i] = a / b;
    }
    return o;
  };
  T = { tight: smooth(live ? 0.15 : 0.4), soft: smooth(0.8), marks: landmarks(live ? train : null) };
  if (live) tables.set(train, T);
  else nominalTab = T;
  return T;
}
const tabAt = (a, t) => {
  const x = clamp((t - T_LO) / STEP, 0, a.length - 1.001),
    i = x | 0;
  return a[i] + (a[i + 1] - a[i]) * (x - i);
};
function landmarks(train) {
  const V = train?.vehicles || [],
    loco = V[0] || {},
    A = train?.anchors || {};
  const dr = (loco.axles || []).filter((a) => a.driven).map((a) => a.station);
  const l0 = loco.length || 14.6,
    l1 = V[1]?.length || (L.CONSIST?.[0]?.length || 24) - l0;
  const drv = dr.length ? -(dr[0] + dr[dr.length - 1]) / 2 : -7.8;
  const flap = Array.isArray(A.flap) || A.flap?.length === 3 ? A.flap : [-9.9, 2.3, 1.42]; //
  return { drivers: drv, car1: -(l0 + l1), flap: [flap[0] - l0 - l1, flap[2], flap[1]] };
}
function anchor(a) {
  const ref = a.ref || 'track',
    at = curve(a.at || [0, 0, 0]);
  if (ref === 'world') return (T, t, u) => at(u); //
  const fixed = { track: 0, bridge: BR.sStart, truss: (TRUSS.s0 + TRUSS.s1) / 2 }[ref];
  const follow = a.follow ?? (fixed === undefined ? 1 : 0),
    tab = a.soft ? 'soft' : 'tight',
    lag = a.lag || 0;
  return (T, t, u, tm) => {
    const p = at(u),
      m = T.marks,
      F = tabAt(T[tab], t - lag),
      Fm = tabAt(T[tab], tm - lag);
    const base = fixed !== undefined ? fixed : ref === 'flap' ? Fm + m.flap[0] : Fm + (m[ref] || 0);
    const s = base + follow * (F - Fm) + p[0],
      o = ref === 'flap' ? m.flap : [0, 0, 0];
    const w = L.trackAt(s, p[1] + o[1], p[2] + o[2]);
    return w;
  };
}
//
function compose(d, x, y, th) {
  const ox = (x - 0.5) * 2 * th * ASPECT,
    oy = (0.5 - y) * 2 * th;
  let yaw = Math.atan2(d[2], d[0]),
    pitch = Math.asin(clamp(d[1], -1, 1));
  const ty = yaw,
    tp = pitch;
  pitch = tp - Math.atan(oy);
  for (let i = 0; i < 4; i++) {
    //
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      fwd = cp - oy * sp,
      upv = sp + oy * cp;
    pitch += tp - Math.atan2(upv, Math.hypot(fwd, ox));
    yaw = ty - Math.atan2(ox, cp - oy * sp);
  }
  pitch = clamp(pitch, -1.4, 1.4);
  return [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)];
}
//
const float = (t, ph) =>
  0.6 * Math.sin(t * 1.3 + ph) + 0.3 * Math.sin(t * 2.9 + ph * 1.7 + 1) + 0.1 * Math.sin(t * 6.1 + ph * 2.3 + 2);
const impulse = (t, t0, f, k) => {
  const x = t - t0;
  if (x <= 0 || x > 8 / k) return 0;
  return Math.exp(-k * x) * (1 - Math.exp(-30 * x)) * Math.sin(f * 6.2832 * x);
};

export function makeShot(S, i) {
  const dur = S.t1 - S.t0,
    tm = (S.t0 + S.t1) / 2,
    fovY = S.fov ?? fovFromMM(S.mm),
    th = Math.tan((fovY * Math.PI) / 360);
  const move = makeMove(S.move),
    eye = anchor(S.eye),
    aim = anchor(S.aim),
    fr = curve(S.aim.frame || [0.5, 0.5]);
  const foc =
    typeof S.focus === 'number' ? null : anchor(S.focus || { ...S.aim, follow: undefined, soft: false, lag: 0 });
  const fk = S.focus && isKeys(S.focus) ? curve(S.focus) : null;
  return (t, train) => {
    const T = frontTable(train),
      u = move(clamp((t - S.t0) / dur, -0.05, 1.05));
    const position = eye(T, t, u, tm),
      a = aim(T, t, u, tm);
    const v = [a[0] - position[0], a[1] - position[1], a[2] - position[2]],
      dist = Math.hypot(...v);
    const [x, y] = fr(u);
    let d = compose(norm(v), x, y, th),
      wobble = 0;
    if (S.float) wobble = 1;
    for (const k of S.kicks || []) if (t > k[0]) wobble = 1;
    if (wobble) {
      let dy = 0,
        dx = 0;
      if (S.float) {
        dx = S.float * th * float(t, i * 1.9);
        dy = S.float * th * float(t, i * 3.1 + 4);
      }
      for (const k of S.kicks || []) dy += k[1] * th * impulse(t, k[0], k[2] || 7, k[3] || 5);
      const r = norm([-d[2], 0, d[0]]);
      d = norm([d[0] + r[0] * dx, d[1] + dy, d[2] + r[2] * dx]);
    }
    const target = [position[0] + d[0] * dist, position[1] + d[1] * dist, position[2] + d[2] * dist];
    let focusDistance =
      foc && !fk
        ? ((q) => dot([q[0] - position[0], q[1] - position[1], q[2] - position[2]], d))(foc(T, t, u, tm))
        : fk
          ? fk(u)
          : S.focus;
    focusDistance = Math.max(1, focusDistance * (S.focusScale || 1));
    const c = {
      position,
      target,
      fovY,
      shot: i,
      exposure: S.exposure,
      focusDistance,
      aperture: S.aperture,
      shutter: S.shutter,
    };
    if (S.grade) c.grade = S.grade;
    return c;
  };
}

export const SHOTS = DEFS.map((s, i) => ({ ...s, t0: CUT[i], t1: CUT[i + 1], fov: fovFromMM(s.mm) }));
export const CUTS = SHOTS.slice(1).map((s) => s.t0);
const RIGS = SHOTS.map(makeShot);
//
for (const [i, S] of SHOTS.entries()) {
  S.lensMM = S.mm;
  S.keys = [];
  const n = Math.ceil((S.t1 - S.t0) / 0.5);
  for (let k = 0; k <= n; k++) {
    const t = S.t0 + ((S.t1 - S.t0) * k) / n,
      c = RIGS[i](t);
    S.keys.push([t, ...c.position, ...c.target]);
  }
}
export const shotIndex = (t) => {
  let i = 0;
  while (i < SHOTS.length - 1 && t >= SHOTS[i].t1) i++;
  return i;
};
let lastTrain;
//
//
const STAGED = DEFS.map((d, i) => {
  const c = CAMS[d.name] || {},
    k = LOOKS[c.name || d.name] || LOOKS[d.name] || {};
  const { replace, ...cf } = c,
    { exposure, grade, reset, ...rest } = k;
  const S = { ...(replace ? cf : { ...d, ...cf }), t0: cf.t0 ?? CUT[i], t1: cf.t1 ?? CUT[i + 1] };
  S.fov = fovFromMM(S.mm);
  S.lensMM = S.mm;
  if (exposure !== undefined) S.exposure = exposure;
  S.grade = reset ? { ...grade } : { ...S.grade, ...grade };
  if (Object.keys(rest).length) S.look = rest;
  return S;
});
const STAGED_RIGS = STAGED.map((S, i) => {
  const r = makeShot(S, i);
  return S.look ? (t, tr) => ({ ...r(t, tr), look: S.look }) : r;
});
//
export function filmCamera(t, train) {
  t = clamp(+t || 0, 0, SHOTS[SHOTS.length - 1].t1);
  return LIVE[filmIndex(t)](t, train || lastTrain);
}
for (const [i, S] of STAGED.entries()) {
  S.keys = [];
  const n = Math.ceil((S.t1 - S.t0) / 0.5);
  for (let k = 0; k <= n; k++) {
    const t = S.t0 + ((S.t1 - S.t0) * k) / n,
      c = STAGED_RIGS[i](t);
    S.keys.push([t, ...c.position, ...c.target]);
  }
}
//
const RECUT = cutFilm(STAGED, STAGED_RIGS, {
  makeShot,
  fovFromMM,
  looks: LOOKS,
  last: () => lastTrain,
  end: SHOTS[SHOTS.length - 1].t1,
});
export const FILM_SHOTS = RECUT.film;
export const FILM_CUTS = FILM_SHOTS.slice(1).map((s) => s.t0);
const LIVE = RECUT.rigs;
export const FILM_VIEWS = RECUT.views({
  shotCamera: (t, tr) => shotCamera(t, tr),
  shotCameraAt: (i, t, tr) => shotCameraAt(i, t, tr),
});
export const filmIndex = (t) => {
  let i = 0;
  while (i < FILM_SHOTS.length - 1 && t >= FILM_SHOTS[i].t1) i++;
  return i;
};
export function shotCamera(t, train) {
  t = clamp(+t || 0, 0, SHOTS[SHOTS.length - 1].t1);
  if (train?.vehicles) {
    lastTrain = train;
    return LIVE[filmIndex(t)](t, train);
  }
  return RIGS[shotIndex(t)](t, train);
}
//
export function shotCameraAt(i, t, train) {
  const R = train?.vehicles ? LIVE : RIGS;
  return R[clamp(i | 0, 0, R.length - 1)](t, train || lastTrain);
}

//
//
//
const riverSeen = (S) => {
  if (!S.river || !L.RIVER) return [];
  const o = L.trackAt(0, 0, 0),
    v = L.trackAt(0, 10, 0);
  let last = -1e9;
  return L.RIVER.filter((r) => {
    const d = ((r[0] - o[0]) * (v[0] - o[0]) + (r[2] - o[2]) * (v[2] - o[2])) / 10;
    if (d < S.river[0] || d > S.river[1] || d - last < 12) return false;
    last = d;
    return true;
  }).map((r) => [r[0], r[1] + 1, r[2]]);
};
const SAMPLES = SHOTS.flatMap((S, i) => {
  const n = Math.ceil((S.t1 - S.t0) / 0.5),
    see = [...(S.clear || []).map((q) => L.trackAt(...q)), ...riverSeen(S)];
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = S.t0 + ((S.t1 - S.t0) * k) / n,
      c = RIGS[i](t),
      d = norm([c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]]),
      rx = norm([-d[2], 0, d[0]]);
    const tg = S.watch === 'flap' ? [] : [L.trackAt(L.trainFrontS(t) - 7, 0, 2.3)];
    if (k % Math.max(1, n >> 1) === 0 || k === n) tg.push(...see);
    return {
      i,
      t,
      p: c.position,
      tg,
      d,
      rx,
      ux: [rx[1] * d[2] - rx[2] * d[1], rx[2] * d[0] - rx[0] * d[2], rx[0] * d[1] - rx[1] * d[0]],
      th: Math.tan((S.fov * Math.PI) / 360),
    };
  });
});
function segDist(p, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    r = [p[0] - a[0], p[1] - a[1], p[2] - a[2]],
    u = clamp(dot(r, d) / (dot(d, d) || 1), 0, 1);
  return Math.hypot(r[0] - d[0] * u, r[1] - d[1] * u, r[2] - d[2] * u);
}
//
export function cameraDistance(p) {
  let b = 1e9;
  for (const s of SAMPLES) b = Math.min(b, Math.hypot(p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]));
  return b;
}
//
const SIGHT = SAMPLES.flatMap((s) =>
  s.tg.map((e) => ({
    shot: s.i,
    a: s.p,
    e,
    lo: [0, 1, 2].map((j) => Math.min(s.p[j], e[j])),
    hi: [0, 1, 2].map((j) => Math.max(s.p[j], e[j])),
  })),
);
//
export const sightCorridors = SIGHT.map(({ shot, a, e }) => ({ shot, a, e }));
export function sightClearance(p, width = 5) {
  let b = 1e9;
  for (const { a, e, lo, hi } of SIGHT) {
    const ox = Math.max(lo[0] - p[0], p[0] - hi[0], lo[1] - p[1], p[1] - hi[1], lo[2] - p[2], p[2] - hi[2]);
    if (ox < b) b = Math.min(b, segDist(p, a, e));
  }
  return b - width;
}
//
export function screenPixels(p, r = 1) {
  let b = 0;
  for (const s of SAMPLES) {
    const v = [p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]],
      z = dot(v, s.d);
    if (z < -r) continue;
    const zz = Math.max(z, 0.5);
    const { rx, ux } = s;
    if (Math.abs(dot(v, rx)) > zz * s.th * ASPECT + r || Math.abs(dot(v, ux)) > zz * s.th + r) continue;
    b = Math.max(b, (r / (zz * s.th)) * 1080);
  }
  return b;
}
