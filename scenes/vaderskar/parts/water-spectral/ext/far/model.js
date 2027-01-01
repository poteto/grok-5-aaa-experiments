import { facets, second } from '../../lut.js';

export const RESP_N = 32;

export function bakeResponse() {
  const n = RESP_N,
    out = new Float32Array(n * n * 4),
    sig = 0.12,
    sr = 0.06,
    sigS = Math.hypot(sig, sr),
    f2 = second(sigS);
  const z = [],
    w = [];
  for (let i = 0; i < n; i++) {
    z.push(-3 + (6 * i) / (n - 1));
    w.push(Math.exp(-0.5 * z[i] * z[i]));
  }
  const W = w.reduce((a, b) => a + b);
  for (let y = 0; y < n; y++) {
    const u = y / (n - 1),
      mu = Math.max(0.006, u * u * 0.6),
      vx = Math.sqrt(1 - mu * mu);
    const r = z.map((q) => facets(q * sr, sig, mu, vx, sigS, f2)[0]);
    const m = r.reduce((a, v, i) => a + v * w[i], 0) / W;
    const l = r.map((v) => Math.log(Math.max(v / m, 1e-3)));
    const lm = l.reduce((a, v, i) => a + v * w[i], 0) / W;
    const sd = Math.sqrt(l.reduce((a, v, i) => a + (v - lm) ** 2 * w[i], 0) / W) || 1;
    for (let i = 0; i < n; i++) {
      const k = (y * n + i) * 4;
      out[k] = (l[i] - lm) / sd;
      out[k + 1] = sd;
    }
  }
  return out;
}

export const LEE_N = 256;

export function bakeLee(fld, wind) {
  const n = LEE_N,
    st = fld.N / n,
    cs = fld.ext / n;
  const H = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let s = 0,
        c = 0;
      for (let v = 0; v < st; v++)
        for (let u = 0; u < st; u++) {
          const h = fld.data[((j * st + v) * fld.N + i * st + u) * 4];
          if (h > 0) {
            s += h;
            c++;
          }
        }
      H[j * n + i] = c >= (st * st) / 2 ? Math.min(s / c, 12) + 2 : 0;
    }
  const wa = Math.atan2(wind[1], wind[0]) + Math.PI;
  let A = new Float32Array(n * n);
  const dirs = [-0.35, -0.17, 0, 0.17, 0.35].map((o) => [Math.cos(wa + o), Math.sin(wa + o), Math.cos(o * 2)]);
  const ws = dirs.reduce((a, d) => a + d[2], 0),
    maxR = 140;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (H[j * n + i] > 0) {
        A[j * n + i] = 1;
        continue;
      }
      let acc = 0;
      for (const [dx, dz, w] of dirs) {
        let best = 0;
        for (let r = cs; r < maxR; r += cs) {
          const ii = Math.round(i + (dx * r) / cs),
            jj = Math.round(j + (dz * r) / cs);
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) break;
          const h = H[jj * n + ii];
          if (h > 0) {
            const s = Math.exp(-r / (8 * h + 10));
            if (s > best) best = s;
            if (best > 0.95) break;
          }
        }
        acc += w * best;
      }
      A[j * n + i] = acc / ws;
    }
  for (let it = 0; it < 2; it++)
    for (const s of [1, n]) {
      const B = new Float32Array(n * n);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          let a = 0;
          const q = s === 1 ? i : j;
          for (let k = -2; k <= 2; k++) a += A[j * n + i + (Math.min(n - 1, Math.max(0, q + k)) - q) * s];
          B[j * n + i] = a / 5;
        }
      A = B;
    }
  const out = new Float32Array(n * n * 4);
  for (let k = 0; k < n * n; k++) out[k * 4] = A[k];
  return out;
}
