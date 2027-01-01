import { CLEAR } from './clear-data.js';
import { BHZ, CH } from './draw/school-sculpt.js';
import { viewOf } from './world.js';

export function clearMantas(S, q) {
  const sh = S.SHOTS[q.G.shot],
    c = CLEAR.find((e) => Math.abs(e.t0 - sh.t0) < 0.01);
  if (!c || S.clear === false) return;
  const { g, on } = q,
    n = c.off.length,
    O = new Float32Array(g.K * 3);
  const k0 = Math.max(0, Math.floor((sh.t0 - 1) * BHZ)),
    k1 = Math.min(g.K - 1, Math.ceil((sh.t1 + 1) * BHZ));
  for (let k = 0; k < g.K; k++) {
    const t = Math.min(sh.t1 - 0.01, Math.max(sh.t0, k / BHZ)),
      x = Math.min(n - 1.001, Math.max(0, (t - c.t0) * 4)),
      i = x | 0,
      u = x - i;
    const dx = c.off[i][0] + (c.off[i + 1][0] - c.off[i][0]) * u,
      dy = c.off[i][1] + (c.off[i + 1][1] - c.off[i][1]) * u;
    const v = viewOf(S.camera(t)),
      p = g.at(t),
      z = Math.max(2, (p[0] - v.p[0]) * v.f[0] + (p[1] - v.p[1]) * v.f[1] + (p[2] - v.p[2]) * v.f[2]),
      m = 2 * v.ty * z;
    for (let e = 0; e < 3; e++) O[k * 3 + e] = (v.r[e] * dx - v.u[e] * dy) * m;
  }
  for (let i = 0; i < g.n; i++) {
    const lift = new Float32Array(g.K);
    for (let k = k0; k <= k1; k++) {
      const e = (i * g.K + k) * CH,
        x = on.D[e] + O[k * 3],
        y = on.D[e + 1] + O[k * 3 + 1],
        z = on.D[e + 2] + O[k * 3 + 2];
      const was = on.D[e + 1] - S.top(on.D[e], on.D[e + 2]);
      lift[k] = Math.max(0, Math.min(0.6, was) - (y - S.top(x, z)));
    }
    for (let k = 0; k < g.K; k++) {
      let l = 0;
      if (k >= k0 && k <= k1)
        for (let j = -6; j <= 6; j++) {
          const a = k + j;
          if (a >= k0 && a <= k1) l = Math.max(l, lift[a] * (1 - (j / 7) ** 2));
        }
      const e = (i * g.K + k) * CH;
      for (const D of [g.D, on.D]) {
        D[e] += O[k * 3];
        D[e + 1] += O[k * 3 + 1] + l;
        D[e + 2] += O[k * 3 + 2];
      }
    }
  }
  const at = g.at;
  g.at = on.at = (t) => {
    const p = Array.from(at(t)),
      k = Math.min(g.K - 1, Math.max(0, Math.round(t * BHZ)));
    return [p[0] + O[k * 3], p[1] + O[k * 3 + 1], p[2] + O[k * 3 + 2]];
  };
  q.home = g.at((sh.t0 + sh.t1) / 2);
  if (g.n === q.G.n && c.n === g.n) {
    const L = Float32Array.from(g.L);
    for (const i of c.drop) L[i] = 0;
    g.L = on.L = L;
  }
  q.cleared = c.drop.length;
}
