import * as layout from '../../scene/layout.js';

const { DURATION } = layout;
export const OPEN = layout.mantaPath?.open === true;

export const HZ = 30;
const NCORE = Math.round(DURATION * HZ);
export const DT = DURATION / NCORE;

const PAD = OPEN ? 8 * HZ : 0,
  TAILPAD = OPEN ? 3 * HZ : 0;
export const NL = NCORE + PAD + TAILPAD;
export const LAPS = OPEN ? 1 : 3;
export const tOf = (i) => (i - PAD) * DT;

export const idx = (t) => (OPEN ? Math.min(NL - 1, Math.max(0, t / DT + PAD)) : t / DT);
export const angleOf = (t) => (t / DURATION) * Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const soft = (x, m) => m * Math.tanh(x / m);
export const wrapI = OPEN ? (i) => (i < 0 ? 0 : i >= NL ? NL - 1 : i) : (i) => ((i % NL) + NL) % NL;

export function table(fn) {
  const a = new Float64Array(NL);
  for (let i = 0; i < NL; i++) a[i] = fn(tOf(i), i);
  return a;
}

export function at(a, t) {
  const f = idx(t),
    i = Math.floor(f),
    u = f - i;
  const p0 = a[wrapI(i - 1)],
    p1 = a[wrapI(i)],
    p2 = a[wrapI(i + 1)],
    p3 = a[wrapI(i + 2)];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
}
export function vel(a) {
  return table(
    (_, i) => (a[wrapI(i + 1)] - a[wrapI(i - 1)]) / (OPEN ? Math.max(1, wrapI(i + 1) - wrapI(i - 1)) * DT : 2 * DT),
  );
}
export function shift(a, s) {
  return table((t) => at(a, t + s));
}

export function blur(a, sigma) {
  const R = Math.ceil((2.5 * sigma) / DT),
    w = [];
  let sum = 0;
  for (let k = -R; k <= R; k++) {
    const g = Math.exp(-0.5 * ((k * DT) / sigma) ** 2);
    w.push(g);
    sum += g;
  }
  return table((_, i) => {
    let s = 0;
    for (let k = -R; k <= R; k++) s += w[k + R] * a[wrapI(i + k)];
    return s / sum;
  });
}

export function close(a) {
  if (OPEN) return a;
  const e = a.end - a[0],
    o = Float64Array.from(a);
  for (let i = 0; i < NL; i++) o[i] -= (e * i) / NL;
  return o;
}

export function follow(u, hz, zeta, extra = null) {
  const w = 2 * Math.PI * hz,
    out = new Float64Array(NL),
    sub = 4,
    h = DT / sub;
  let x = u[0],
    v = 0;
  for (let lap = 0; lap < LAPS; lap++) {
    for (let i = 0; i < NL; i++) {
      out[i] = x;
      const e = extra ? extra(i) : 0;
      for (let k = 0; k < sub; k++) {
        const g = u[i] + ((u[wrapI(i + 1)] - u[i]) * k) / sub;
        v += (w * w * (g - x) - 2 * zeta * w * v + e) * h;
        x += v * h;
      }
    }
  }
  out.end = x;
  return close(out);
}

export function frameOf(f, bank) {
  const ll = Math.hypot(f[0], f[2]) || 1,
    lx = f[2] / ll,
    lz = -f[0] / ll;
  const ux = f[1] * lz,
    uy = f[2] * lx - f[0] * lz,
    uz = -f[1] * lx;
  const c = Math.cos(bank),
    s = Math.sin(bank);
  const up = [ux * c - lx * s, uy * c, uz * c - lz * s];
  let l = [up[1] * f[2] - up[2] * f[1], up[2] * f[0] - up[0] * f[2], up[0] * f[1] - up[1] * f[0]];
  const n = Math.hypot(...l);
  l = l.map((x) => x / n);
  return { l, u: [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]], f };
}

export const pitchOf = (phase, flapW) => Math.sin(2 * Math.PI * (phase - 0.1)) * 0.055 * flapW;

export const heaveWave = (p) => 2.5 * Math.cos(2 * Math.PI * (p - 0.02));
