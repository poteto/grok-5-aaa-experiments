import { H, D2R, rad, N, S3, tileEdge, EDGE } from './spec.js';
import { norm } from './kit.js';
/*                                                                                                                 */
function sheet(k, m, y0, y1, f0, off, step = 0.5, nu = 72) {
  const n0 = Math.max(1, Math.ceil((y1 - y0) / step));
  let ys = Array.from({ length: n0 + 1 }, (_, i) => y0 + ((y1 - y0) * i) / n0);
  for (const [y] of EDGE) if (y > y0 + 1e-3 && y < y1 - 1e-3) ys.push(y);
  ys = [...new Set(ys)].sort((p, q) => p - q);
  let lo = 180;
  for (const y of ys) lo = Math.min(lo, f0(y));
  k.patch(m, nu, ys.length - 1, (u, v, i, j) => {
    const y = ys[j],
      e = f0(y),
      d = Math.min(360 - e, Math.max(e, lo + (360 - 2 * lo) * u)),
      a = d * D2R;
    return [...S3(a, y, off), ...N(a, y), (a - Math.PI) * H.R, y];
  });
}
const LIP = 0.12;
/*                                                     */
function lip(k, e) {
  const ys = [];
  for (let y = H.base; y < H.capLine; y += 0.25) ys.push(y);
  for (const [y] of EDGE) if (y > H.base && y < H.capLine) ys.push(y);
  ys.push(H.capLine);
  ys.sort((a, b) => a - b);
  const sec = [
    [0, 0.004],
    [0.03, 0.016],
    [LIP, 0.026],
  ];
  for (const s of [1, -1])
    k.patch('tileH', 2, ys.length - 1, (u, v, i, j) => {
      const y = ys[j],
        [d, h] = sec[i],
        a = s * (e(y) * D2R + d / rad(y)),
        n = N(a, y),
        t = [-Math.cos(a) * s, 0, Math.sin(a) * s],
        l = [0.5, 0.2, 0][i];
      return [...S3(a, y, h), ...norm([n[0] + t[0] * l, n[1], n[2] + t[2] * l]), a * H.R, y];
    });
  const E = e(H.capLine) * D2R;
  k.patch('tileW', 48, 1, (u, v) => {
    const a = -E + 2 * E * u,
      n = N(a, H.capLine);
    return [...S3(a, H.capLine - 0.03 * (1 - v), v * 0.026), ...norm([n[0], n[1] - 0.8, n[2]]), a * 3, v * 0.03];
  });
}
export function tiles(k) {
  const e = (y) => tileEdge(Math.min(y, H.capLine - 1e-4));
  sheet(k, 'tileH', H.base, H.capLine, (y) => e(y) + LIP / rad(y) / D2R, 0.026, 0.4, 96);
  sheet(k, 'tileH', H.capLine, H.tip - 0.003, () => 0, 0.026, 0.2, 96);
  lip(k, e);
}
