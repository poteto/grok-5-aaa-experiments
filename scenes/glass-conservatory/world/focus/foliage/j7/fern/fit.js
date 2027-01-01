import { sub, cross, len, norm, resample, perp } from './frond.js';

export function glance(g, F, X, D, gain) {
  const P = g.position,
    C = g.color,
    E = g.extra;
  const S = F.spine.map(X).filter((p, i, a) => i === 0 || len(sub(p, a[i - 1])) > 1e-5);
  if (S.length < 2) return null;
  const { o, L } = resample(S, 16),
    nv = F.hi - F.b0 + 1,
    step = Math.max(1, (nv / 240) | 0),
    sc = len(D([1, 0, 0]));
  const tm = norm(sub(o[13], o[6])),
    up0 = norm(D(F.n)),
    side = perp(cross(up0, tm), tm);
  let gm = 0,
    n = 0,
    first = 1;
  const cm = [0, 0, 0],
    xs = [];
  for (let v = F.b0; v <= F.hi; v += step) {
    const q = X([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]);
    let b = 1e9,
      bk = 0;
    for (let k = 0; k <= 16; k++) {
      const a = o[k],
        d = (q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2 + (q[2] - a[2]) ** 2;
      if (d < b) {
        b = d;
        bk = k;
      }
    }
    first = Math.min(first, bk / 16);
    xs.push(Math.sqrt(b));
    gm += gain(v);
    for (let k = 0; k < 3; k++) cm[k] += C[v * 4 + k];
    n++;
  }
  xs.sort((a, b) => a - b);
  return {
    S,
    o,
    L,
    side,
    up: cross(tm, side),
    first,
    Lmax: xs[Math.floor(n * 0.98)] * 1.08,
    area: F.area * sc * sc,
    gm: gm / n,
    cm: cm.map((c) => c / n),
  };
}
