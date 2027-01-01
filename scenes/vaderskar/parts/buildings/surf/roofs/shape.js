import { reseat } from './look.js';

export const LIFT = 0.024;
export const THICK = 0.014;
export const HMIN = -0.03,
  HMAX = 0.13;

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function wave(t, trough, crest, fall, rise) {
  let u,
    k = rise;
  if (t >= trough && t <= crest) u = (t - trough) / (crest - trough);
  else {
    const span = 1 - (crest - trough);
    u = 1 - ((t - crest + 1) % 1) / span;
    k = fall;
  }
  return 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(u, k));
}

export const FORMS = [
  [1, 0.36, 0.81, 1.0, 1.5, 0.034, 0.006, 1.0],
  [1, 0.32, 0.78, 1.0, 1.2, 0.038, 0.012, 1.05],
  [1, 0.4, 0.83, 1.05, 1.7, 0.031, 0.003, 0.9],
  [1, 0.34, 0.79, 0.95, 1.35, 0.04, 0.016, 1.1],
  [2, 0.36, 0.8, 1.0, 1.3, 0.027, 0.006, 1.0],
  [2, 0.32, 0.78, 1.0, 1.1, 0.03, 0.01, 1.05],
  [2, 0.39, 0.82, 1.05, 1.45, 0.025, 0.003, 0.9],
  [2, 0.34, 0.79, 1.0, 1.2, 0.029, 0.008, 1.0],
];
export const formOf = (waves, key) => (waves > 1.5 ? 4 : 0) + (hu(key) % 4);
export function profile(f, form) {
  f -= Math.floor(f);
  const F = FORMS[form];
  return wave(F[0] > 1 ? (f * 2) % 1 : f, F[1], F[2], F[3], F[4]);
}

export function lap(f, form) {
  f -= Math.floor(f);
  const F = FORMS[form],
    c = F[0] > 1 ? 0.88 : F[2] - 0.02;
  return sm(c - 0.12, c + 0.08, f) * THICK * 0.35;
}
export const depthOf = (form, dep) => FORMS[form][5] * (dep / (FORMS[form][0] > 1 ? 0.028 : 0.04)) ** 0.5;

export const rib = (u) => {
  const d = Math.abs(u - Math.round(u));
  return 1 - Math.min(1, Math.max(0, (d - 0.12) / 0.18));
};

export function hu(x) {
  let v = x >>> 0;
  v ^= v >>> 16;
  v = Math.imul(v, 0x7feb352d);
  v ^= v >>> 15;
  v = Math.imul(v, 0x846ca68b);
  v ^= v >>> 16;
  return v >>> 0;
}
export const rnd = (i, j, s, k) =>
  hu(Math.imul(i + 101, 0x9e3779b1) ^ Math.imul(j + 57, 0x85ebca77) ^ Math.imul(s + k * 7919, 0x27d4eb2f)) / 4294967296;
export function vn(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = rnd(i, j, s, 90),
    b = rnd(i + 1, j, s, 90),
    c = rnd(i, j + 1, s, 90),
    d = rnd(i + 1, j + 1, s, 90);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const TS = 16;

export const seedOf = (seed) => Math.floor(seed * 1e6) + 11;

export function seat(P, rough = 0) {
  const [pw, ch, dep0, waves] = P.prof,
    nx = Math.max(1, Math.round(P.w / pw)),
    ny = Math.max(1, Math.round(P.h / ch));
  const s = seedOf(P.seed),
    age = P.age ?? 0.5;
  const form = P.rf && P.rf.form != null ? P.rf.form : formOf(waves, s),
    F = FORMS[form],
    dep = depthOf(form, dep0);
  const T = new Float32Array(nx * ny * TS);
  const k = 0.35 + 0.9 * age + 0.4 * Math.min(rough, 1);
  const slips = new Map();
  const nSlip = age > 0.4 ? Math.floor(rnd(1, 2, s, 50) * 1.4 + ((nx * ny) / 400) * (age - 0.3) * (1 + rough)) : 0;
  for (let q = 0; q < nSlip; q++) {
    const i = 2 + Math.floor(rnd(q, 3, s, 51) * Math.max(1, nx - 4)),
      j = 1 + Math.floor(rnd(q, 4, s, 52) * Math.max(1, ny - 3));
    const d = 0.03 + 0.05 * rnd(q, 5, s, 53);
    slips.set(j * nx + i, d);
    if (rnd(q, 6, s, 54) < 0.4 && j + 1 < ny - 1) slips.set((j + 1) * nx + i, d * 0.6);
  }
  for (let j = 0; j < ny; j++) {
    const rowJ = (rnd(j, 77, s, 1) - 0.5) * 0.012 * k;
    for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * TS,
        r = (c) => rnd(i, j, s, c);
      const x = i * pw,
        y = j * ch;
      const wander = (vn(x * 0.8, y * 0.9, s) - 0.5) * 0.03 * k;
      const heave = (vn(x * 1.1 + 3, y * 1.3, s + 2) - 0.5) * 0.016 * k;
      const slip = slips.get(j * nx + i) || 0;
      const askew = r(12) < 0.1 + 0.12 * age ? 1.8 : 1;
      T[o] = wander + rowJ + (r(2) - 0.5) * 0.008 * k - slip;
      T[o + 1] = heave + (r(3) - 0.5) * 0.005 * k + (slip ? 0.006 : 0);
      T[o + 2] = (r(4) - 0.5) * 0.005 * k;
      T[o + 3] = (r(5) - 0.5) * 0.012 * k * askew + (slip ? (r(6) - 0.5) * 0.03 : 0);
      T[o + 4] = (r(7) - 0.5) * 0.016 * k * askew + (slip ? (r(13) - 0.5) * 0.02 : 0);
      T[o + 5] = ((1 + (r(8) - 0.5) * 0.14 * k) * dep) / dep0;
      const dmg = r(9) < 0.04 + 0.18 * age ? 0.3 + 0.7 * r(10) : 0;
      T[o + 6] = dmg ? Math.floor(r(11) * 100) + Math.min(dmg, 0.99) : 0;
      T[o + 7] = slip ? 1 : 0;
    }
  }
  return reseat({ T, nx, ny, pw, ch, dep, dep0, waves, s, form, butt: F[6], lift: LIFT * F[7] }, P);
}

export function chipAt(c, f) {
  if (c <= 0) return 0;
  const at = Math.floor(c) / 100,
    d = c - Math.floor(c),
    w = 0.1 + 0.25 * d;
  const t = Math.max(0, 1 - Math.abs(f - at) / w);
  return t * t * (3 - 2 * t) * 0.03 * d;
}

export const turned = (f, v, yaw, pw) => f - (yaw / pw) * (0.5 - v) * Math.sin(Math.PI * f) * 1.5;
export const buttY = (S, o, j, f, p) =>
  j * S.ch + S.T[o] - S.butt * (1 - p) + S.T[o + 3] * (f - 0.5) + chipAt(S.T[o + 6], f);
export const tileZ = (S, o, f, v, p) => {
  const T = S.T;
  return p * S.dep0 * T[o + 5] + lap(f, S.form) + S.lift * (1 - v) + T[o + 1] * (1 - 0.6 * v) + T[o + 2] * (f - 0.5);
};
