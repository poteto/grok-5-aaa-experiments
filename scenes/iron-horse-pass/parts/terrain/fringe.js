//
//
import { boxBlur, ss } from './range/grid.js';

//
export function fringeMap(g, gi, hide, T) {
  const n = g.n,
    f = gi === 0 ? 2 : 1,
    m = n / f,
    cell = (2 * g.half) / n,
    cm = cell * f;
  const A = g.maskA,
    src = new Float32Array(m * m),
    X = (i) => -g.half + (i + 0.5) * cm;
  const same = gi === 0 && hide && hide.n === n && hide.half === g.half;
  const raised = gi === 0 && T && T.surfaceAt && g.baseH;
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * f * n + i * f;
      if (g.maskC[k * 4] === 0) continue;
      let v = ss(0.5, 0.9, A[k * 4] / 255);
      if (same && hide.mask[k] === 1) v = 1;
      else if (raised && v < 1) {
        //
        const x = X(i),
          z = X(j),
          up = T.surfaceAt(x, z) - g.baseH[k];
        if (up > 0.05) {
          const cv = T.coverAt(x, z);
          v = Math.max(v, ss(0.15, 0.6, (cv.rock || 0) + (cv.scree || 0)));
        }
      }
      if (g.water[k] > g.heights[k] - 1) v *= 0.3;
      src[j * m + i] = v;
    }
  const reach = gi === 0 ? 3 : 6,
    r = Math.max(1, Math.round(reach / cm));
  const near = boxBlur(src, m, r, 2),
    wide = boxBlur(src, m, r * 2, 2);
  //
  const F = new Float32Array(m * m);
  for (let k = 0; k < m * m; k++) F[k] = Math.min(1, 1.2 * near[k] + 0.6 * wide[k]);
  const out = g.maskC.slice();
  for (let j = 0; j < n; j++) {
    const y = Math.min(m - 1.001, Math.max(0, (j + 0.5) / f - 0.5)),
      b = y | 0,
      v = y - b;
    for (let i = 0; i < n; i++) {
      const x = Math.min(m - 1.001, Math.max(0, (i + 0.5) / f - 0.5)),
        a = x | 0,
        u = x - a,
        q = b * m + a,
        o = (j * n + i) * 4;
      const val = (F[q] * (1 - u) + F[q + 1] * u) * (1 - v) + (F[q + m] * (1 - u) + F[q + m + 1] * u) * v;
      out[o + 2] = (255 * val * (1 - Math.min(1, out[o + 1] / 160)) + 0.5) | 0;
    }
  }
  return out;
}
