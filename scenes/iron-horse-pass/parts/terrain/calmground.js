//
//
//
//
import * as L from '../../layout.js';
import { boxBlur, downsample, ss } from './range/grid.js';

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

//
export function calmGround(g, gorgeWeight) {
  const n = g.n,
    f = 2,
    m = n / f,
    c = (2 * g.half) / m,
    N = m * m,
    X = (i) => -g.half + (i + 0.5) * c;
  const H = downsample(g.heights, n, f),
    H1 = boxBlur(H, m, 1, 1);
  const at = (x, z) => {
    const fx = Math.min(m - 1.001, Math.max(0, (x + g.half) / c - 0.5)),
      fz = Math.min(m - 1.001, Math.max(0, (z + g.half) / c - 0.5)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * m + i;
    return (H1[k] * (1 - u) + H1[k + 1] * u) * (1 - v) + (H1[k + m] * (1 - u) + H1[k + m + 1] * u) * v;
  };
  //
  const q = 8,
    M = m / q,
    TX = new Float32Array(M * M),
    TZ = new Float32Array(M * M),
    LAT = new Float32Array(M * M),
    SS = new Float32Array(M * M);
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const [s, lat] = L.trackProject(X(i * q + q / 2), X(j * q + q / 2)),
        t = L.trackTangent(s),
        l = Math.hypot(t[0], t[2]) || 1,
        k = j * M + i;
      TX[k] = t[0] / l;
      TZ[k] = t[2] / l;
      LAT[k] = lat;
      SS[k] = s;
    }
  const rock = new Float32Array(N);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const o = (j * f * n + i * f) * 4,
        k = j * m + i;
      rock[k] = Math.max(
        g.maskA[o] / 255,
        g.water[o >> 2] > g.heights[o >> 2] - 0.5 ? 1 : 0,
        g.bay && g.bay[o >> 2] > 0 ? 1 : 0,
      );
    }
  const rockB = boxBlur(rock, m, 4, 2);
  const S = Float32Array.from(H),
    W = new Float32Array(N);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * m + i,
        K = ((j / q) | 0) * M + ((i / q) | 0),
        x = X(i),
        z = X(j),
        lat = Math.abs(LAT[K]);
      let w = ss(2.5, 5, lat) * (1 - ss(110, 170, lat)) * (1 - ss(0.15, 0.5, rockB[k]));
      if (w <= 0) continue;
      if (gorgeWeight) w *= 1 - ss(0.1, 0.5, gorgeWeight(x, z) || 0);
      if (w <= 0) continue;
      //
      const tx = TX[K],
        tz = TZ[K],
        h0 = H1[k];
      const sl = (at(x + tx * 6, z + tz * 6) - at(x - tx * 6, z - tz * 6)) / 12;
      let s = 0,
        ws = 0;
      for (let d = -6; d <= 6; d += 1.5) {
        const h = at(x + tx * d, z + tz * d) - sl * d,
          e = (h - h0) / 0.8,
          wt = (1 - Math.abs(d) / 8) / (1 + e * e);
        s += h * wt;
        ws += wt;
      }
      S[k] = s / ws;
      W[k] = w;
    }
  const S2 = boxBlur(S, m, 1, 1),
    W2 = boxBlur(W, m, 2, 1),
    B = boxBlur(S2, m, 8, 1);
  const geo = g.geo.slice(),
    mask = new Uint8Array(n * n * 4),
    ao = new Float32Array(N);
  for (let k = 0; k < N; k++) ao[k] = g.geo[(((k / m) | 0) * f * n + (k % m) * f) * 4 + 3] / 255;
  const aoB = boxBlur(ao, m, 5, 2);
  for (let j = 1; j < m - 1; j++)
    for (let i = 1; i < m - 1; i++) {
      const k = j * m + i,
        w = W2[k];
      if (w < 0.01) continue;
      const a = (S2[k - 1] - S2[k + 1]) / (2 * c),
        b = (S2[k - m] - S2[k + m]) / (2 * c),
        l = 1 / Math.hypot(a, 1, b);
      const lift = Math.max(0, S2[k] - H[k]) + 0.25;
      const occ = Math.min(1, aoB[k] * (1 - 0.1 * Math.max(0, Math.min(1.5, (B[k] - S2[k]) / 1.5))));
      for (let v = 0; v < f; v++)
        for (let u = 0; u < f; u++) {
          const o = ((j * f + v) * n + i * f + u) * 4;
          geo[o] += (u8(0.5 + 0.5 * a * l) - geo[o]) * w;
          geo[o + 1] += (u8(0.5 + 0.5 * b * l) - geo[o + 1]) * w;
          geo[o + 3] += (u8(occ) - geo[o + 3]) * w;
          mask[o] = u8(w);
          mask[o + 1] = u8(lift / 2);
          mask[o + 2] = u8(occ);
        }
    }
  return { geo, mask };
}
