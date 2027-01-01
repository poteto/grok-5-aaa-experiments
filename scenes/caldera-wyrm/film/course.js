import { track, ss, clamp } from './path.js';

const G = 9.81;
export const TD = 12.5,
  TO = 21.3;

const VIN = [
  [0, 12],
  [0.8, 15.5],
  [1.8, 20.5],
  [3.0, 26],
  [4.4, 32],
  [5.8, 35],
  [7.5, 32],
  [9.5, 30],
  [20, 30],
];

const HIN = [
  [0, 7.0],
  [0.8, 14],
  [1.8, 21],
  [3.0, 28],
  [4.4, 35],
  [5.8, 38],
  [7.5, 43],
  [9.5, 52],
  [13, 62],
  [20, 72],
];

const KIN = [
  [0, 0],
  [1.0, 0.02],
  [2.2, 0.07],
  [3.6, 0.11],
  [5.0, 0.12],
  [6.4, 0.06],
  [7.8, -0.1],
  [9.2, -0.13],
  [10.6, -0.04],
  [12, 0.06],
  [16, 0],
  [20, 0],
];

const VOUT = [
  [0, 11],
  [0.8, 13],
  [2.0, 17],
  [3.5, 22],
  [5.5, 27],
  [8, 31],
  [11, 33],
  [14, 34],
];
const HOUT = [
  [0, 5.7],
  [0.5, 8.8],
  [1.2, 9.6],
  [1.9, 11.8],
  [2.6, 12.8],
  [3.4, 15.2],
  [4.2, 17],
  [6, 22],
  [8, 28],
  [10, 33],
  [14, 42],
];
const KOUT = [
  [0, 0],
  [1.5, -0.02],
  [2.8, -0.14],
  [4.0, -0.19],
  [5.5, -0.15],
  [7, -0.07],
  [9, -0.02],
  [14, 0],
];

const seq = (t, L, out) => {
  for (const [T, amp, kind, dn = 0.52] of L) {
    if (kind !== 3) out.push({ t0: t, T, amp, kind, dn });
    t += T;
  }
  return t;
};
const IN = [
  [1.7, 1.0, 0],
  [1.7, 1.0, 0],
  [1.65, 1.0, 0],
  [1.6, 1.0, 0],
  [1.6, 1.05, 0],
  [1.55, 1.05, 0],
  [1.5, 1.05, 0],
  [1.55, 1.0, 0],
  [1.5, 1.0, 0],
  [1.5, 1.0, 0],
  [1.45, 1.05, 0, 0.48],
  [1.4, 1.1, 1, 0.42],
  [1.35, 1.1, 1, 0.4],
];
export const STROKES = [];
seq(TD - 0.42 - IN.reduce((s, q) => s + q[0], 0), IN, STROKES);
seq(
  TO - 0.12,
  [
    [1.35, 1.1, 2, 0.4],
    [1.42, 1.08, 2, 0.4],
    [1.48, 1.05, 2, 0.42],
    [1.52, 1.08, 2, 0.45],
    [1.58, 1.0, 2, 0.48],
    [1.55, 1.05, 2, 0.5],
    [1.6, 1.0, 0],
    [1.65, 1.0, 0],
    [1.7, 1.0, 0],
    [1.7, 1.0, 0],
  ],
  STROKES,
);
export const DIVE = [-100, -99, -98, -97];

export function buildCourse(perch, heading, ground) {
  const hz = 120,
    t0 = -6,
    t1 = 36,
    dt = 1 / hz,
    N = (t1 - t0) * hz + 1,
    T = (i) => t0 + i * dt,
    idx = (t) => Math.round((t - t0) * hz);
  const A = () => new Float64Array(N),
    X = A(),
    Y = A(),
    Z = A(),
    H = A(),
    S = A(),
    K = A(),
    B = A();
  const iA = idx(TD),
    iB = idx(TO);
  for (let i = iA; i <= iB; i++) {
    X[i] = perch[0];
    Y[i] = perch[1] + 4.2;
    Z[i] = perch[2];
    H[i] = heading;
  }
  const run = (from, dir, ref, V, Hh, Kr) => {
    const v = track(V),
      h = track(Hh),
      k = track(Kr);
    let x = perch[0],
      z = perch[2],
      a = heading;
    for (let i = from; i >= 0 && i < N; i += dir) {
      const r = Math.abs(T(i) - ref),
        vm = v(r),
        km = k(r);
      if (i !== from) {
        const rm = Math.abs(T(i) - (dir * dt) / 2 - ref),
          s = v(rm),
          w = k(rm);
        a += (dir * w * dt) / 2;
        x += dir * Math.cos(a) * s * dt;
        z += dir * Math.sin(a) * s * dt;
        a += (dir * w * dt) / 2;
      }
      X[i] = x;
      Z[i] = z;
      H[i] = a;
      Y[i] = perch[1] + h(r);
      S[i] = vm;
      K[i] = km / Math.max(vm, 1);
      B[i] = clamp(Math.atan((vm * km) / G), -1.0, 1.0);
    }
  };
  run(iA, -1, TD, VIN, HIN, KIN);
  run(iB, 1, TO, VOUT, HOUT, KOUT);
  if (ground) {
    const st = 12,
      n = Math.floor((N - 1) / st) + 1,
      need = new Float64Array(n),
      away = (t) => (t < TD ? TD - t : Math.max(0, t - TO));
    for (let j = 0; j < n; j++) {
      const i = j * st,
        fr = away(T(i));
      if (fr < 1) continue;
      let g = ground(X[i], Z[i]);
      for (let q = 0; q < 6; q++) g = Math.max(g, ground(X[i] + 10 * Math.cos(q), Z[i] + 10 * Math.sin(q)));
      need[j] = Math.max(0, g + (T(i) < TD ? 11 : 6) * ss(2, 4.5, fr) - Y[i]);
    }
    for (let j = 1; j < n; j++) need[j] = Math.max(need[j], need[j - 1] - 1.0);
    for (let j = n - 2; j >= 0; j--) need[j] = Math.max(need[j], need[j + 1] - 1.0);
    const sm = need.map((_, j) => {
      let s = 0;
      for (let q = -8; q <= 8; q++) s += need[clamp(j + q, 0, n - 1)];
      return (s / 17) * ss(1, 2.5, away(T(j * st)));
    });
    for (let i = 0; i < N; i++) {
      const q = Math.min(n - 1.001, i / st),
        j = q | 0;
      Y[i] += sm[j] + (sm[j + 1] - sm[j]) * (q - j);
    }
  }
  for (let i = iA; i < iA + 60; i++) {
    const u = (i - iA) / 60;
    Y[i] = perch[1] + 5.6 - 1.4 * ss(0, 1, u);
  }
  for (let i = iB - 30; i < iB; i++) {
    const u = (i - iB + 30) / 30;
    Y[i] = perch[1] + 4.2 + 1.4 * u * u;
  }
  const f = (t) => clamp((t - t0) * hz, 1, N - 2.001),
    lin = (arr, t) => {
      const q = f(t),
        i = q | 0;
      return arr[i] + (arr[i + 1] - arr[i]) * (q - i);
    };
  return {
    position: (t) => [lin(X, t), lin(Y, t), lin(Z, t)],
    velocity: (t) => {
      const s = lin(S, t),
        a = lin(H, t),
        e = 0.02;
      return [Math.cos(a) * s, (lin(Y, t + e) - lin(Y, t - e)) / (2 * e), Math.sin(a) * s];
    },
    yaw: (t) => lin(H, t),
    speed: (t) => lin(S, t),
    bank: (t) => lin(B, t),
    curvature: (t) => lin(K, t),
  };
}
