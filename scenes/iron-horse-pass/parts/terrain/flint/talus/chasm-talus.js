//
//
import { clamp, mix, ss, norm, cross, dot, mix3, add, sub, n2 } from './util.js';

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

export function wornBlock(G, r, S, look, o = {}) {
  const tone = mix(0.95, o.tone ?? r.range(0.8, 1.2), 0.7),
    warm = r.g() * 0.03,
    hgt = Math.max(0.02, S.top - S.ground),
    age = o.age ?? r();
  const uo = r() * 10,
    vo = r() * 10,
    L = G.L,
    b = G.bent0,
    seed = r() * 50;
  let c0 = mix3(look.fresh, look.body, clamp(0.55 + age * 0.5));
  c0 = [c0[0] * (1 + warm), c0[1], c0[2] * (1 - warm)];
  let c = [0, 0, 0],
    wa = 0,
    R = 0;
  for (const f of S.F) {
    let a = f.a;
    if (a === undefined) {
      let s = [0, 0, 0];
      for (let i = 1; i < f.P.length - 1; i++) s = add(s, cross(sub(f.P[i], f.P[0]), sub(f.P[i + 1], f.P[0])));
      a = Math.hypot(s[0], s[1], s[2]) / 2;
    }
    const w = a / f.P.length;
    for (const q of f.P) c = add(c, q, w);
    wa += a;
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
    for (const q of f.P) R = Math.max(R, Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]));
  }
  if (pl.length < 4) return;
  const K = 6,
    { V, F } = ball(R > 1.6 ? 2 : R > 0.45 ? 1 : 0);
  const P = V.map((v) => {
    let s = 0;
    for (const p of pl) {
      const e = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / p[3];
      if (e > 0) s += Math.pow(e * dmin, K);
    }
    const rad =
      Math.min(R, (dmin / Math.pow(s, 1 / K)) * 1.08) *
      (1 + 0.08 * n2(v[0] * 1.7 + seed + v[1], v[2] * 1.7 - v[1] * 0.7));
    return [c[0] + v[0] * rad, c[1] + v[1] * rad, c[2] + v[2] * rad];
  });
  const N = V.map(() => [0, 0, 0]);
  for (const [a, bb, d] of F) {
    const n = cross(sub(P[bb], P[a]), sub(P[d], P[a]));
    for (const i of [a, bb, d]) {
      N[i][0] += n[0];
      N[i][1] += n[1];
      N[i][2] += n[2];
    }
  }
  G.rough = 0.9;
  G.ax[0] = 0;
  G.ax[1] = 0;
  G.ax[2] = 1;
  const base = G.n;
  for (let i = 0; i < V.length; i++) {
    const q = P[i],
      n = norm(N[i]),
      occ = ss(0, 0.6, (q[1] - S.ground) / hgt);
    const up = clamp(n[1] * 0.5 + 0.5),
      side = n[0] * L[0] + n[2] * L[2];
    const k = tone * mix(0.68, 1.05, ss(0.35, 0.95, up)) * (1 + 0.14 * side);
    if (G.hb) {
      G.bn[0] = b[0] * 0.4 + n[0] * 0.6;
      G.bn[1] = b[1] * 0.4 + n[1] * 0.6;
      G.bn[2] = b[2] * 0.4 + n[2] * 0.6;
    }
    G.ax[3] = age * mix(0.15, 0.6, ss(0.3, 0.8, n[1]));
    G.u = q[0] + q[1] * 0.6 + uo;
    G.w = q[2] + q[1] * 0.7 + vo;
    G.cav = mix(0.75, 1, occ);
    G.v(q[0], q[1], q[2], n[0], n[1], n[2], c0, k * mix(0.5, 1, occ), mix(0.85, 1, occ), 1);
  }
  for (const [a, bb, d] of F) {
    if (V[a][1] < -0.7 && V[bb][1] < -0.7 && V[d][1] < -0.7) continue;
    G.t(base + a, base + bb, base + d);
  }
  G.cav = -1;
}

//
export function wornCobble(G, rnd, x, y, z, r, gx, gz, col, k) {
  const yaw = rnd() * 6.283,
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    sq = 0.6 + 0.35 * rnd(),
    ht = r * (0.3 + 0.35 * rnd());
  G.ax[0] = 0;
  G.ax[1] = 0;
  G.ax[2] = 0;
  G.ax[3] = 0;
  G.cav = 0.95;
  const b = G.bent0,
    v = G.n,
    kk = mix(0.95, k, 0.6) * 0.72;
  G.bn[0] = b[0] * 0.5;
  G.bn[1] = 1;
  G.bn[2] = b[2] * 0.5;
  G.v(x, y + ht, z, 0, 1, 0, col, kk * 1.15, 1);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566,
      f = 0.85 + 0.3 * rnd(),
      ex = Math.cos(a) * r * f,
      ez = -Math.sin(a) * r * f * sq,
      X = ex * cy - ez * sy,
      Z = ex * sy + ez * cy;
    G.bn[0] = b[0] * 0.4 + (X / r) * 0.6;
    G.bn[1] = b[1] * 0.4 + 0.4;
    G.bn[2] = b[2] * 0.4 + (Z / r) * 0.6;
    G.v(
      x + X * 1.1,
      y + gx * X + gz * Z - r * 0.3,
      z + Z * 1.1,
      X / r,
      0.6,
      Z / r,
      col,
      kk * (0.6 + (0.15 * (X * G.L[0] + Z * G.L[2])) / r),
      0.85,
    );
  }
  for (let i = 0; i < 5; i++) G.t(v, v + 1 + i, v + 1 + ((i + 1) % 5));
  G.cav = -1;
}
