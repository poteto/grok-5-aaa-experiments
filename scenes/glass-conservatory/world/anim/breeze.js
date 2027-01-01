import { MW, MK, BLOOP, PSPAN, LLOOP, LROWS } from './table.js';
import { ORGANS } from './organs.js';

let s = 91;
const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function looped(f, z, loop, top, env) {
  const x = new Float64Array(MW);
  for (let n = 2; n <= top; n++) {
    const q = n / loop / f,
      ph = r() * 6.2832,
      a = (0.4 + r()) / Math.sqrt((1 - q * q) ** 2 + (2 * z * q) ** 2) / (0.8 + q * 0.6),
      w = (6.2832 * n) / MW;
    for (let i = 0; i < MW; i++) x[i] += a * Math.sin(w * i + ph);
  }
  const e = env.map((n) => [n, r() * 6.2832, 0.4 + 0.3 * r()]);
  let m = 0;
  for (let i = 0; i < MW; i++) {
    let g = 0.9;
    for (const [n, ph, a] of e) g += a * Math.sin((6.2832 * n * i) / MW + ph);
    x[i] *= Math.max(0.2, g);
    m += (x[i] * x[i]) / MW;
  }
  m = 1 / Math.sqrt(m);
  return x.map((v) => v * m);
}
const pair = (T, row, x, y, loop) => {
  for (const [c, v] of [x, y].entries())
    for (let i = 0; i < MW; i++) {
      const o = (row * MW + i) * 4 + c;
      T[o] = v[i];
      T[o + 2] = ((v[(i + 1) % MW] - v[(i + MW - 1) % MW]) * MW) / (2 * loop);
    }
};

function puff(f, z) {
  const sub = 8,
    dt = PSPAN / (MW * sub),
    w = 6.2832 * f,
    hold = 0.5 + 0.3 * r(),
    p1 = r() * 6,
    p2 = r() * 6,
    p3 = r() * 6;
  let x = 0,
    v = 0,
    y = 0,
    u = 0,
    mx = 0;
  const A = [],
    B = [],
    C = [];
  for (let i = 0; i < MW; i++) {
    for (let j = 0; j < sub; j++) {
      const t = (i * sub + j) * dt;
      const F = sm(0, 0.6, t) * (1 - sm(hold, hold + 1.1, t));
      const rag = 1 + 0.4 * Math.sin(t * 8.3 + p1) + 0.3 * Math.sin(t * 13.7 + p2);
      v += (w * w * (F * rag - x) - 2 * z * w * v) * dt;
      x += v * dt;
      const w2 = w * 1.35,
        G = F * 0.6 * Math.sin(t * 4.3 + p3);
      u += (w2 * w2 * (G - y) - 2 * z * 0.9 * w2 * u) * dt;
      y += u * dt;
    }
    const t = (i + 1) * sub * dt,
      end = 1 - sm(PSPAN - 1.2, PSPAN - 0.05, t);
    A.push(x * end);
    B.push(y * end);
    C.push((i ? sm(0, 0.5, t) : 0) * (1 - sm(hold + 0.2, hold + 2.4, t)));
    mx = Math.max(mx, x);
  }
  return [A.map((q) => q / mx), B.map((q) => q / mx), C];
}

function leaf(f, z) {
  const x = looped(f, z, LLOOP, 34, [1, 2, 3]),
    y = looped(f * 0.55, 0.5, LLOOP, 20, [2, 3]);
  return x.map((v, i) => Math.tanh((v + 0.4 * y[i]) * 0.65) / 0.6);
}

export function breezeRows(T, r0) {
  s = 91;
  for (let k = 0; k < MK; k++) {
    const [, f0, zeta] = ORGANS[k],
      f = Math.min(1.5, Math.max(0.75, f0 * 1.1)),
      z = Math.max(0.16, zeta * 1.6);
    pair(T, r0 + k, looped(f, z, BLOOP, 40, [2, 3, 7]), looped(f * 1.18, z, BLOOP, 40, [2, 3, 7]), BLOOP);
    const [a, b, c] = puff(Math.min(1.8, f0 * 1.25), Math.max(0.26, zeta * 2.4));
    for (let i = 0; i < MW; i++)
      T.set(
        [i ? a[i] : 0, i ? b[i] : 0, i && i < MW - 1 ? ((a[i + 1] - a[i - 1]) * MW) / (2 * PSPAN) : 0, c[i]],
        ((r0 + MK + k) * MW + i) * 4,
      );
  }
  for (let k = 0; k < LROWS; k++) {
    const f = (1.5 + 0.5 * (k >> 2)) * (0.9 + 0.2 * r());
    pair(T, r0 + 2 * MK + k, leaf(f, 0.3), leaf(f * 1.2, 0.35), LLOOP);
  }
  return T;
}
