//
//
import { clamp, mix, ss, norm, cross, dot, mix3, add, sub, noise3 } from './util.js';

import { CROWN } from '../chisel/flint-crown-knobs.js';

const BALLS = {};
function ball(lv) {
  if (BALLS[lv]) return BALLS[lv];
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(norm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let l = 0; l < lv; l++) {
    const M = new Map(),
      mid = (a, b) => {
        const k = a < b ? a * 65536 + b : b * 65536 + a;
        let m = M.get(k);
        if (m === undefined) {
          m = V.length;
          V.push(norm(add(V[a], V[b])));
          M.set(k, m);
        }
        return m;
      };
    F = F.flatMap(([a, b, c]) => {
      const x = mid(a, b),
        y = mid(b, c),
        z = mid(c, a);
      return [
        [a, x, z],
        [b, y, x],
        [c, z, y],
        [x, y, z],
      ];
    });
  }
  for (const f of F)
    if (dot(cross(sub(V[f[1]], V[f[0]]), sub(V[f[2]], V[f[0]])), V[f[0]]) < 0) [f[1], f[2]] = [f[2], f[1]];
  return (BALLS[lv] = { V, F });
}

export function wornStone(G, r, S, look, o = {}) {
  const tone = Math.min(o.cap || 1.05, (o.tone ?? r.range(0.8, 1.1)) * 0.95),
    warm = r.g() * 0.04,
    hgt = Math.max(0.02, S.top - S.ground);
  const soil = Math.max(0.35, o.soil || 0),
    age = 0.5 + 0.5 * (o.age ?? r());
  const uo = r() * 10,
    vo = r() * 10,
    seed = r() * 50;
  //
  let c = [0, 0, 0],
    wa = 0;
  for (const f of S.F) {
    const w = f.a / f.P.length;
    for (const q of f.P) c = add(c, q, w);
    wa += f.a;
  }
  if (!(wa > 0)) return;
  c = [c[0] / wa, c[1] / wa, c[2] / wa];
  const pl = [];
  let dmin = 1e9;
  for (const f of S.F) {
    const d = dot(f.n, sub(f.P[0], c));
    if (d > 1e-4) {
      pl.push([f.n[0], f.n[1], f.n[2], d]);
      if (d < dmin) dmin = d;
    }
  }
  if (pl.length < 4) return;
  const K = CROWN.debris.sharp,
    sink = o.under ? 0 : hgt * 0.12;
  const { V, F } = ball(S.R > 0.2 ? 2 : S.R > 0.06 ? 1 : 0);
  const P = V.map((v) => {
    let s = 0;
    for (const p of pl) {
      const e = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / p[3];
      if (e > 0) s += Math.pow(e * dmin, K);
    }
    let rad = (dmin / Math.pow(s, 1 / K)) * 1.06;
    rad *= 1 + (noise3(v[0] * 1.6 + seed, v[1] * 1.6, v[2] * 1.6) - 0.5) * 0.16;
    return [c[0] + v[0] * rad, c[1] + v[1] * rad - sink, c[2] + v[2] * rad];
  });
  const N = V.map(() => [0, 0, 0]);
  for (const [a, b, d] of F) {
    const n = cross(sub(P[b], P[a]), sub(P[d], P[a]));
    for (const i of [a, b, d]) {
      N[i][0] += n[0];
      N[i][1] += n[1];
      N[i][2] += n[2];
    }
  }
  let col0 = mix3(look.body, look.old, 0.3 + 0.4 * age);
  col0 = [col0[0] * (1 + warm), col0[1], col0[2] * (1 - warm)];
  G.rough = 0.9;
  G.ax[0] = 1;
  G.ax[1] = 0;
  G.ax[2] = 0.8;
  G.ax[3] = age * 0.6;
  const base = G.n,
    b = G.bent0;
  for (let i = 0; i < V.length; i++) {
    const q = P[i],
      n = norm(N[i]),
      h = (q[1] - S.ground) / hgt,
      occ = ss(-0.05, 0.5, h);
    const bn = norm([b[0] * 0.65 + n[0] * 0.35, b[1] * 0.65 + n[1] * 0.35, b[2] * 0.65 + n[2] * 0.35]);
    G.bn[0] = bn[0];
    G.bn[1] = bn[1];
    G.bn[2] = bn[2];
    const dirt = soil * (1 - ss(0.0, 0.45, h)),
      col = dirt > 0.01 ? mix3(col0, look.soil, clamp(dirt)) : col0;
    G.u = q[0] + q[1] * 0.6 + uo;
    G.w = q[2] + q[1] * 0.7 + vo;
    G.cav = mix(0.85, 1, occ);
    G.v(q[0], q[1], q[2], n[0], n[1], n[2], col, tone * mix(0.6, 1, occ), mix(0.8, 1, occ), 1);
  }
  for (const [a, b2, d] of F) {
    if (!o.under && V[a][1] < -0.6 && V[b2][1] < -0.6 && V[d][1] < -0.6) continue;
    G.t(base + a, base + b2, base + d);
  }
  G.cav = -1;
}
