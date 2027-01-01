//
//
import { clamp, mix, ss, norm, cross, dot, mix3, mul3, add, sub, len3, perp, noise3 } from './util.js';
import { boxSolid, clipSolid, reachSolid, areaSolid } from './stone.js';
import { CROWN } from '../chisel/flint-crown-knobs.js';

//
export function slab(r, skew = 0.5, thick = 1) {
  const th = r.range(0.3, 0.42) * thick,
    wd = r.range(0.6, 0.85);
  let F = boxSolid(1.4, th, wd * 1.4, [1, 0, 1]);
  const jn = (a, t) => norm([Math.cos(a), t, Math.sin(a)]);
  const a1 = r.g() * 0.15,
    a2 = a1 + Math.PI / 2 - Math.abs(skew) * r.range(0.4, 1.0) * (r() < 0.5 ? 1 : -1);
  F = clipSolid(F, jn(a1, r.g() * 0.2), 1, 1);
  F = clipSolid(F, jn(a1 + Math.PI + r.g() * 0.3, r.g() * 0.25), r.range(0.85, 1), 2);
  F = clipSolid(F, jn(a2, r.g() * 0.25), wd, 1);
  F = clipSolid(F, jn(a2 + Math.PI + r.g() * 0.3, r.g() * 0.25), wd * r.range(0.8, 1), 2);
  //
  for (let i = 0, n = 2 + (r() < 0.6); i < n; i++) {
    const n3 = jn(a1 + 0.7 + i * r.range(1.3, 2.2), r.g() * 0.3);
    F = clipSolid(F, n3, reachSolid(F, n3) * r.range(0.78, 0.9), 2);
  }
  //
  for (const s of [1, -1])
    for (let i = 0; i < 2; i++) {
      const a = r() * 6.28,
        k = r.range(0.18, 0.4),
        n3 = norm([Math.cos(a) * k, s, Math.sin(a) * k]);
      F = clipSolid(F, n3, th * r.range(0.92, 1.08), i ? 2 : 0);
    }
  for (let i = 0; i < 4; i++) {
    const f = r.pick(F),
      q = r.pick(f.P),
      n3 = norm([q[0] + r.g() * 0.3, (q[1] / th) * 0.5, q[2] + r.g() * 0.3]);
    F = clipSolid(F, n3, reachSolid(F, n3) - r.range(0.06, 0.14), 2);
  }
  let c = [0, 0, 0],
    k = 0;
  for (const f of F)
    for (const q of f.P) {
      c = add(c, q);
      k++;
    }
  c = mul3(c, 1 / k);
  for (const f of F) {
    f.P = f.P.map((q) => sub(q, c));
    f.a = areaSolid(f);
  }
  return F;
}

export function emitSlab(G, r, S, look, o = {}) {
  const O = CROWN.debris,
    tone = (o.tone ?? 1) * 0.95,
    warm = r.g() * 0.04,
    hgt = Math.max(0.02, S.top - S.ground),
    age = o.age ?? r(),
    seed = r() * 50;
  let C = [0, 0, 0],
    wa = 0;
  for (const f of S.F) {
    const w = f.a / f.P.length;
    for (const q of f.P) C = add(C, q, w);
    wa += f.a;
  }
  if (!(wa > 0)) return;
  C = mul3(C, 1 / wa);
  const drop = hgt * 0.1,
    wear = S.R * r.range(0.08, 0.12);
  //
  const worn = (q) => {
    const d = norm(sub(q, C)),
      w = wear * (0.3 + 1.4 * noise3(q[0] * 3 + seed, q[1] * 3, q[2] * 3));
    return add(q, d, -w);
  };
  const base = mix3(look.body, look.old, 0.3 + 0.4 * age),
    b0 = G.bent0;
  G.rough = 0.9;
  for (const f of S.F) {
    if (f.n[1] < -0.8) continue;
    const P = f.P,
      m = P.length,
      sz = Math.sqrt(f.a);
    let ctr = [0, 0, 0];
    for (const q of P) ctr = add(ctr, q, 1 / m);
    const T = perp(f.n),
      B = cross(f.n, T),
      fu = r() * 10,
      fv = r() * 10;
    const fk = tone * r.range(0.9, 1.1) * (f.tag === 2 ? 1.08 : f.tag === 0 ? 0.94 : 1);
    const col0 = [base[0] * (1 + warm), base[1], base[2] * (1 - warm)];
    G.ax[0] = 1;
    G.ax[1] = 0;
    G.ax[2] = 0.9;
    G.ax[3] = f.tag === 2 ? 0.1 : age * 0.7;
    const vert = (q, n, kk) => {
      const y = q[1] - drop,
        h = (y - S.ground) / hgt,
        occ = ss(-0.05, 0.5, h);
      const bn = norm([b0[0] * 0.6 + n[0] * 0.4, b0[1] * 0.6 + n[1] * 0.4, b0[2] * 0.6 + n[2] * 0.4]);
      G.bn[0] = bn[0];
      G.bn[1] = bn[1];
      G.bn[2] = bn[2];
      const mo =
        (noise3(q[0] * 2.1 + seed, q[1] * 2.1, q[2] * 2.1) - 0.5) * 1.4 +
        (noise3(q[0] * 6 + seed, q[1] * 6, q[2] * 6) - 0.5) * 0.8;
      const dirt = 0.4 * (1 - ss(0, 0.4, h)),
        col = dirt > 0.01 ? mix3(col0, look.soil, clamp(dirt)) : col0;
      G.u = dot(q, T) + fu;
      G.w = dot(q, B) + fv;
      G.cav = mix(0.85, 1, occ);
      return G.v(
        q[0],
        y,
        q[2],
        n[0],
        n[1],
        n[2],
        col,
        fk * kk * (1 + mo * O.mottle) * mix(0.6, 1, occ),
        mix(0.8, 1, occ),
        1,
      );
    };
    //
    const ring = [];
    for (let i = 0; i < m; i++) {
      const a = P[i],
        b = P[(i + 1) % m],
        n = Math.max(1, Math.min(6, Math.ceil(len3(sub(b, a)) / 0.22 - 1e-3)));
      for (let j = 0; j < n; j++) ring.push(mix3(a, b, j / n));
    }
    const N = ring.length,
      flip = dot(cross(sub(P[1], P[0]), sub(P[2], P[0])), f.n) < 0;
    const tri = (a, b, c) => (flip ? G.t(a, c, b) : G.t(a, b, c));
    //
    const ca = r() * 6.28,
      cd = add(mul3(T, Math.cos(ca)), B, Math.sin(ca)),
      co = r.range(-0.2, 0.25) * sz,
      step = sz > 0.3 && r() < 0.7 ? sz * r.range(0.025, 0.05) : 0;
    const rings = [ring.map((q) => vert(worn(q), norm(mix3(f.n, norm(sub(q, C)), 0.6)), 1.06))];
    const K = sz > 0.5 ? 4 : sz > 0.2 ? 2 : 1;
    for (let k = 0; k < K; k++) {
      rings.push(
        ring.map((q) => {
          const d = sub(ctr, q),
            l = len3(d) || 1,
            t0 = Math.min(0.45, (wear * 1.5) / l),
            t = t0 + ((1 - t0) * k) / K;
          let p = add(q, d, t);
          const s = dot(sub(p, ctr), cd) - co,
            inn = ss(0, 0.3, t);
          const dz =
            (-step * ss(-0.03, 0.03, s) + (noise3(p[0] * 3 + seed, p[1] * 3, p[2] * 3) - 0.5) * sz * 0.06) * inn;
          p = add(p, f.n, dz);
          const j = [
            (noise3(p[0] * 4, p[1] * 4 + seed, p[2] * 4) - 0.5) * 0.4,
            (noise3(p[0] * 4 + 9, p[1] * 4, p[2] * 4 + seed) - 0.5) * 0.4,
          ];
          let n = add(add(f.n, T, j[0]), B, j[1]);
          if (step && Math.abs(s) < 0.12 * sz) n = add(n, cd, 0.4);
          if (k === 0) n = mix3(n, norm(sub(q, C)), 0.15);
          return vert(p, norm(n), step && s > 0 ? 1.06 : 1);
        }),
      );
    }
    for (let k = 0; k < rings.length - 1; k++)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N,
          A = rings[k],
          Q = rings[k + 1];
        tri(A[i], A[j], Q[j]);
        tri(A[i], Q[j], Q[i]);
      }
    const last = rings[rings.length - 1],
      s = -co,
      mid = vert(add(ctr, f.n, -step * ss(-0.03, 0.03, s)), f.n, step && s > 0 ? 1.06 : 1);
    for (let i = 0; i < N; i++) tri(last[i], last[(i + 1) % N], mid);
  }
  G.cav = -1;
}
