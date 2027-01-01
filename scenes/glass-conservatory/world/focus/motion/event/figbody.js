import { Fruit } from './body.js';

export function softFig(S, density, n = 360) {
  const prof = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 120,
      y = S.axis(t)[1],
      r = Math.max(0, S.rad(t));
    prof.push([r, y, Math.atan2(y, r)]);
  }
  prof[0][2] = -Math.PI / 2;
  prof[120] = [0, S.axis(1)[1], Math.PI / 2];
  const shape = (d) => {
    const el = Math.asin(Math.max(-1, Math.min(1, d[1]))),
      h = Math.hypot(d[0], d[2]);
    let i = 0;
    while (i < 119 && prof[i + 1][2] < el) i++;
    const A = prof[i],
      B = prof[i + 1],
      ex = B[0] - A[0],
      ey = B[1] - A[1],
      den = h * ey - d[1] * ex;
    const s = Math.abs(den) > 1e-12 ? (A[0] * ey - A[1] * ex) / den : Math.hypot(A[0], A[1]);
    const y = d[1] * s,
      k = S.sect ? S.sect(Math.atan2(d[2], d[0]), (y - S.y0) / (S.y1 - S.y0)) : 1;
    return [d[0] * s * k, y, d[2] * s * k * S.sq];
  };
  const F = new Fruit(shape, density, { n });
  const put = (p, r) => F.balls.push([[p[0] - F.com[0], p[1] - F.com[1], p[2] - F.com[2]], r]);
  put([0, 0, 0], 0.95 * S.R);
  put([0, 0.6 * S.R, 0], 0.68 * S.R);
  put([0, 1.15 * S.R, 0], 0.36 * S.R);
  return F;
}
export const m9 = (M) => [M[0], M[1], M[2], M[4], M[5], M[6], M[8], M[9], M[10]];
