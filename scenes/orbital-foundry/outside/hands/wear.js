//
//
//
import { makeShape, ALL } from './rig.js';
import { clamp, sstep, gauss } from './math.js';
import { over, thOf, vOfZ } from './cuff.js';

//
const HOLDS = [
  {
    c: [
      54, 49.875, 52.25, 0.5, 55.5, -24, -6, 54.8, 65.8, 57, 0, -4, 70.5, 62.05, 43.6, 0, -1.5, 71.7, 64, 44.6, 0, 2,
      69.2, 67.75, 47, 0, 0.3, 0.22, 0.12, 0.008, 0.2,
    ],
    o: [-0.0003, -0.0344, 0.0702],
    R: [
      [0.9781, 0, 0.2079],
      [-0.0217, 0.9945, 0.1022],
      [-0.2068, -0.1045, 0.9728],
    ],
    shape: { kind: 'oval', size: [0.035, 0.022], length: 0.6 },
  },
  {
    c: [
      25.5, 62, 66.875, 31, 35, 2, -5, 62, 77.95, 49.4, 0, -3, 75.3, 70.3, 46, 0, -0.5, 74.3, 74.05, 47, 0, 3, 63.5,
      80.5, 52, 0, 0.35, 0.12, 0.08, 0.003, 0.1,
    ],
    o: [0.0007, -0.0337, 0.081],
    R: [
      [0.9903, 0, 0.1392],
      [0.0476, 0.9397, -0.3387],
      [-0.1308, 0.342, 0.9305],
    ],
    shape: { size: [0.026, 0.009], round: 0.0045, length: 0.16 },
  },
  {
    c: [
      44.5, 62, 62.5, 12, 34, -21, -0.25, 22, 50.05, 36, 0, -4.25, 52, 52.2, 41, 0, -1.75, 54.5, 52.05, 39.6, 0, 1.75,
      47.3, 52.05, 38.6, 0, 0, 0.08, 0.05, 0.003, 0.08,
    ],
    o: [0, -0.0408, 0.083],
    R: [
      [0.9744, 0, 0.225],
      [0, 1, 0],
      [-0.225, 0, 0.9744],
    ],
    shape: { size: [0.048, 0.034], round: 0.014, length: 0.16 },
  },
].map((h) => ({ ...h, c: Float64Array.from(h.c), S: makeShape({ ...h.shape, length: 0.4 }), w: 1 }));
HOLDS[1].w = 0.85;
HOLDS[2].w = 0.8;

/* 
                                                                                                       
 */
export function wearMask(g, skin) {
  const n = g.n,
    M = new Float32Array(n);
  for (const H of HOLDS) {
    const P = skin(H.c),
      [X, Y, Z] = H.R,
      o = H.o;
    for (let i = 0; i < g.nHand; i++) {
      const x = P[i * 3] - o[0],
        y = P[i * 3 + 1] - o[1],
        z = P[i * 3 + 2] - o[2];
      const d = H.S.sdf(x * X[0] + y * X[1] + z * X[2], x * Y[0] + y * Y[1] + z * Y[2], x * Z[0] + y * Z[1] + z * Z[2]);
      const v = H.w * sstep(0.011, -0.001, d);
      if (v > M[i]) M[i] = v;
    }
  }
  const seen = new Uint8Array(n);
  for (const p of g.parts)
    for (let j = p.start; j < p.start + p.count; j++) {
      const i = g.idx[j];
      if (seen[i]) continue;
      seen[i] = 1;
      const u = g.UV[i * 2],
        s = g.UV[i * 2 + 1];
      let e = 0;
      if (p.region < 5) {
        const d = ALL[p.region],
          C = p.extra[3],
          w = u > C / 2 ? u - C : u,
          q = Math.abs(w) / (C / 2),
          back = sstep(0.45, 0.15, q);
        //
        const lead = [1, 1, 0.8, 0.6, 0.5][p.region];
        e = lead * sstep(d.len - 0.03, d.len - 0.006, s) * 0.8 + 0.45 * lead * back * gauss(s - d.J[1], 0.009);
        //
        if (p.region === 1 && w > 0) e = Math.max(e, 0.5 * gauss(q - 0.5, 0.15) * sstep(0.02, 0.05, s));
      } else if (p.region === 8) {
        for (let k = 1; k < 5; k++)
          e = Math.max(e, 0.4 * gauss(Math.hypot(u - ALL[k].base[0], s - ALL[k].base[2] - 0.004), 0.012));
        e = Math.max(e, 0.35 * sstep(-0.05, -0.068, u) * sstep(0.03, 0.05, s)); //
      } else if (p.region === 9) {
        e = 0.5 * gauss(Math.hypot(u + 0.028, s - 0.045), 0.016); //
      } else if (p.region === 10) {
        const a = (u / p.extra[1]) * 2 * Math.PI,
          t = s / p.extra[0];
        //
        e =
          0.45 * sstep(0.022, 0.004, s - vOfZ(over(thOf(a)))) +
          0.4 * Math.max(gauss(Math.abs(a) - 3.14, 0.7), gauss(a - 1.6, 0.6)) * sstep(0.1, 0.4, t);
      } else if (p.region === 11) e = 0.25;
      else if (p.region === 18) e = 0.3;
      M[i] = Math.max(M[i], clamp(e));
    }
  //
  const acc = new Float32Array(n),
    cnt = new Float32Array(n),
    I = g.weldIdx,
    W = g.weld;
  for (let i = 0; i < n; i++) if (W[i] !== i) M[W[i]] = Math.max(M[W[i]], M[i]);
  for (let it = 0; it < 3; it++) {
    acc.fill(0);
    cnt.fill(0);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[t + k],
          b = I[t + ((k + 1) % 3)];
        acc[a] += M[b];
        cnt[a]++;
      }
    for (let i = 0; i < n; i++) if (cnt[i]) M[i] = 0.5 * M[i] + (0.5 * acc[i]) / cnt[i];
  }
  for (let i = 0; i < n; i++) M[i] = M[W[i]];
  return M;
}
