import * as W from './wild-core.js';
import { rng, clamp, lerp, sat, sstep, nrm, spin, makeNoise } from './wild-core.js';
import { growClump } from './brush-grow.js';
import * as P from './storm-plan.js';
const TAU = Math.PI * 2;

export const COLONIES = [
  [-2.7, -4.4, 0.6, 'rasp', 12, 0.7],
  [-2.2, -5.6, 0.4, 'grass', 6, 0.32],
  [1.7, -7.8, 0.6, 'rasp', 14, 0.85],
  [-3.0, -10.6, 0.8, 'willow', 3, 1.1],
  [-0.4, -13.6, 0.7, 'rasp', 12, 0.8],
  [-1.9, -14.2, 1.0, 'birch', 3, 1.5],
  [1.2, -15.0, 0.9, 'willow', 3, 1.5],
  [-0.4, -16.5, 1.2, 'birch', 4, 1.8],
  [2.6, -6.6, 0.4, 'grass', 6, 0.35],
  [3.6, -9.6, 0.6, 'rasp', 12, 0.85],
  [4.4, -15.0, 0.9, 'willow', 3, 1.5],
  [6.4, -8.6, 0.5, 'rasp', 10, 0.8],
  [7.6, -14.5, 1.0, 'birch', 3, 1.8],
  [5.4, -16, 1.2, 'willow', 3, 1.8],
  [1.5, -19.5, 1.4, 'birch', 4, 2.0],
  [-3.5, -17.5, 1.2, 'willow', 3, 1.6],
  [9.5, -15.5, 1.2, 'birch', 3, 2.0],
  [-1.3, -7.4, 0.3, 'weed', 4, 0.55],
  [4.4, -10.4, 0.5, 'weed', 6, 0.8],
];

export function grow(g, env) {
  const H = env.H,
    R = rng(515),
    N = makeNoise(99);
  const D = g.data;
  let k = 0;
  for (let i = 0; i < g.count;) {
    let j = i;
    const id = D[i * 16 + 14];
    let top = -1e9;
    while (j < g.count && D[j * 16 + 14] === id) {
      top = Math.max(top, D[j * 16 + 5]);
      j++;
    }
    const x = D[i * 16],
      z = D[i * 16 + 2];
    let keep = true;
    if (!W.inView(x, z, 1.5, 0.2) && R() < 0.5) keep = false;
    else if (x > -8 && x < 14 && z < -1 && z > -24) {
      if (P.taken(x, z, -0.05) || W.polyDist(x, z, P.HARE) < 0.22) keep = false;
      else if (top - D[i * 16 + 1] > 0.35 && quiet(x, z) > 0.5 && R() < 0.7) keep = false;
      else if (top - D[i * 16 + 1] > 0.35 && P.veils(x, z) && R() < 0.8) keep = false;
    }
    if (keep) {
      if (k !== i) D.copyWithin(k * 16, i * 16, j * 16);
      k += j - i;
    }
    i = j;
  }
  g.count = k;
  const S = env.sink(40000);
  const seg = (a, b, ra, rb, c, kk, vis, mat, sw) =>
    S.put(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, c, kk, vis, mat, sw);
  const room = (x, z) => Math.max(0.1, W.sunLimit(x, z, 0.5) - H(x, z) + 0.3);
  const rasp = (x, z, h, lean, tone) => {
    S.plant();
    const y = H(x, z) - 0.03,
      old = R() < 0.45,
      az = lean + R.gauss() * 1.1;
    const c = old ? [0.17, 0.13, 0.12] : [0.19, 0.115, 0.12],
      kk = tone * R.range(0.85, 1.15);
    const L = h * R.range(0.6, 1.25),
      n = 8,
      st = L / n,
      r0 = 0.0035 + L * 0.002;
    let th = R.range(0.05, 0.5),
      bend = R.range(0.6, 1.8) * (old ? 1.2 : 0.8),
      a = az,
      p = [x, y, z];
    for (let i = 0; i < n; i++) {
      const t = i / n,
        t1 = (i + 1) / n;
      th += (bend / n) * (0.4 + 1.2 * t) + R.gauss() * 0.06;
      a += R.gauss() * 0.08;
      const d = [Math.cos(a) * Math.sin(th), Math.cos(th), Math.sin(a) * Math.sin(th)];
      const q = [p[0] + d[0] * st, p[1] + d[1] * st, p[2] + d[2] * st];
      seg(p, q, r0 * (1 - 0.75 * t), r0 * (1 - 0.75 * t1), c, kk * (0.8 + 0.35 * t), 0.7 + 0.3 * t, 1, 0.01 * t * L);
      if (old && i > 2 && R() < 0.8) {
        const e = spin(d, R.range(0.6, 1.0), i * 2.4 + R()),
          l2 = R.range(0.08, 0.22);
        const m = [q[0] + e[0] * l2 * 0.6, q[1] + e[1] * l2 * 0.6 + 0.02, q[2] + e[2] * l2 * 0.6],
          f = [m[0] + e[0] * l2 * 0.5, m[1] + e[1] * l2 * 0.4 - 0.02, m[2] + e[2] * l2 * 0.5];
        seg(q, m, 0.0018, 0.0013, c, kk, 0.9, 1, 0.012);
        seg(m, f, 0.0013, 0.0008, c, kk, 0.95, 1, 0.015);
        if (R() < 0.3) seg(f, [f[0] + 0.01, f[1] - 0.03, f[2]], 0.005, 0.003, [0.2, 0.13, 0.08], kk, 0.9, 0, 0.015);
      }
      p = q;
    }
  };
  const grass = (x, z, h, lean, tone) => {
    S.plant();
    const y = H(x, z) - 0.02,
      nb = R.int(10, 22),
      base = [0.3, 0.25, 0.185];
    for (let i = 0; i < nb; i++) {
      const u = R(),
        L = h * Math.exp(R.gauss() * 0.3),
        kk = tone * R.range(0.75, 1.2);
      let a = lean + R.gauss() * (u < 0.7 ? 0.8 : 2),
        th = u < 0.6 ? R.range(0.2, 0.6) : u < 0.85 ? R.range(0.02, 0.25) : R.range(0.7, 1.2);
      const bend = u < 0.6 ? R.range(0.9, 1.9) : u < 0.85 ? 0.3 : 0.6,
        n = 5,
        st = L / n;
      let p = [x + R.gauss() * 0.06, y, z + R.gauss() * 0.06];
      for (let s = 0; s < n; s++) {
        const t = s / n;
        th += (bend / n) * (0.5 + t);
        const q = [
          p[0] + Math.cos(a) * Math.sin(th) * st,
          Math.max(y, p[1] + Math.cos(th) * st),
          p[2] + Math.sin(a) * Math.sin(th) * st,
        ];
        const c = [lerp(base[0], 0.34, t), lerp(base[1], 0.31, t), lerp(base[2], 0.26, t)];
        seg(
          p,
          q,
          0.002 * (1 - 0.8 * t),
          0.002 * (1 - 0.8 * (t + 0.2)),
          c,
          kk * (0.7 + 0.4 * t),
          0.6 + 0.4 * t,
          0,
          0.015 * t * L * 2,
        );
        p = q;
      }
    }
    if (R() < 0.3) {
      const a = lean + R.gauss() * 0.5,
        L = h * R.range(1.2, 1.5);
      let p = [x + R.gauss() * 0.05, y, z + R.gauss() * 0.05],
        th = R.range(0.1, 0.35);
      for (let s = 0; s < 5; s++) {
        const q = [
          p[0] + (Math.cos(a) * Math.sin(th) * L) / 5,
          p[1] + (Math.cos(th) * L) / 5,
          p[2] + (Math.sin(a) * Math.sin(th) * L) / 5,
        ];
        seg(p, q, 0.0013, 0.001, base, tone, 0.9, 0, (0.02 * s) / 5);
        p = q;
        th += 0.12;
      }
      for (let s = 0; s < 4; s++) {
        const e = nrm(Math.cos(a) * 0.8 + R.gauss() * 0.3, 0.3 + R.gauss() * 0.3, Math.sin(a) * 0.8 + R.gauss() * 0.3),
          l2 = R.range(0.03, 0.06);
        seg(
          p,
          [p[0] + e[0] * l2, p[1] + e[1] * l2, p[2] + e[2] * l2],
          0.0016,
          0.0008,
          [0.3, 0.26, 0.21],
          tone,
          1,
          0,
          0.03,
        );
      }
    }
  };
  const weed = (x, z, h, lean, tone) => {
    S.plant();
    const y = H(x, z) - 0.02,
      L = h * R.range(0.7, 1.3),
      a = lean + R.gauss() * 0.6,
      c = [0.2, 0.13, 0.09];
    let th = R.range(0.02, 0.25),
      p = [x, y, z];
    for (let s = 0; s < 6; s++) {
      const q = [
        p[0] + (Math.cos(a) * Math.sin(th) * L) / 6,
        p[1] + (Math.cos(th) * L) / 6,
        p[2] + (Math.sin(a) * Math.sin(th) * L) / 6,
      ];
      seg(p, q, 0.0035 - s * 0.0004, 0.0031 - s * 0.0004, c, tone, 0.9, 1, 0.004 * s);
      if (s >= 3)
        for (let m = 0; m < 4; m++) {
          const b = R() * TAU,
            l2 = R.range(0.04, 0.08),
            o = [lerp(p[0], q[0], m / 4), lerp(p[1], q[1], m / 4), lerp(p[2], q[2], m / 4)],
            e = [o[0] + Math.cos(b) * l2 * 0.6, o[1] + l2 * 0.7, o[2] + Math.sin(b) * l2 * 0.6];
          seg(o, e, 0.0014, 0.001, c, tone * 1.2, 1, 1, 0.02);
        }
      p = q;
      th += R.range(0, 0.08);
    }
  };
  const clump = (x, z, sp, h, lean) => {
    const far = z < -14;
    const Gc = growClump(R, {
      sp,
      h,
      budget: Math.round((120 + h * 260) * (far ? 0.55 : 1)),
      seg: (0.07 + h * 0.05) * (far ? 1.6 : 1),
      depth: 3,
      lean,
      stems: sp === 'willow' ? R.int(6, 11) : undefined,
    });
    const y0 = H(x, z);
    for (const b of Gc.out) {
      if (b.lvl === 0) S.plant();
      const Q = b.p;
      for (let i = 0; i < b.n; i++) {
        const a = i * 4,
          c = a + 4,
          t = (i + 0.5) / b.n;
        const col = [lerp(b.c0[0], b.c1[0], t), lerp(b.c0[1], b.c1[1], t), lerp(b.c0[2], b.c1[2], t)];
        const d = Math.hypot(Q[c] / Gc.coreR, (Q[c + 1] - h * 0.5) / (h * 0.6), Q[c + 2] / Gc.coreR);
        S.put(
          x + Q[a],
          y0 + Q[a + 1],
          z + Q[a + 2],
          x + Q[c],
          y0 + Q[c + 1],
          z + Q[c + 2],
          Q[a + 3],
          Q[c + 3],
          col,
          0.9,
          0.72 + 0.28 * sstep(0.2, 1.3, d),
          1,
          0.006 * Math.max(0, Q[a + 1]),
        );
      }
    }
  };
  const colony = ([cx, cz, rad, kind, cnt, h]) => {
    const lean = P.FALL_A + R.gauss() * 0.8,
      tone = R.range(0.85, 1.15);
    for (let i = 0; i < cnt; i++) {
      const x = cx + R.gauss() * rad * 0.6,
        z = cz + R.gauss() * rad * 0.8;
      if (
        P.taken(x, z, kind === 'grass' ? -0.05 : 0.05) ||
        W.pathDist(x, z) < 1.6 ||
        W.polyDist(x, z, P.HARE) < 0.25 ||
        (kind !== 'grass' && P.veils(x, z))
      )
        continue;
      const hh = Math.min(h, room(x, z));
      if (kind === 'rasp') rasp(x, z, hh, lean, tone);
      else if (kind === 'grass') grass(x, z, hh, lean, tone);
      else if (kind === 'weed') weed(x, z, hh, lean, tone);
      else clump(x, z, kind, hh * R.range(0.7, 1.2), lean);
    }
    if (kind !== 'grass')
      for (let i = 0; i < 2; i++) {
        const x = cx + R.gauss() * rad * 0.7,
          z = cz + 0.4 + R.gauss() * rad * 0.5;
        if (!P.taken(x, z, 0)) grass(x, z, 0.28, lean, tone);
      }
  };
  COLONIES.forEach(colony);
  for (const l of P.LOGS) {
    const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]),
      lean = P.FALL_A + R.gauss();
    for (let i = 0; i < L * 1.2; i++) {
      const t = R(),
        o = (R() < 0.5 ? -1 : 1) * (l.r + R.range(0.05, 0.4));
      const x = lerp(l.a[0], l.b[0], t) - ((l.b[1] - l.a[1]) / L) * o,
        z = lerp(l.a[1], l.b[1], t) + ((l.b[0] - l.a[0]) / L) * o;
      if (N.simplex2(x * 0.8, z * 0.8) < 0.15) continue;
      if (R() < 0.4) rasp(x, z, 0.6, lean, 1);
      else grass(x, z, R.range(0.2, 0.32), lean, 1);
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = R.range(0.5, 2.5),
      d = P.HERO.r + R.range(0.15, 0.6);
    grass(P.HERO.x + Math.cos(a) * d, P.HERO.z + Math.sin(a) * d, 0.26, a, 0.95);
  }
  for (const s of P.SNAGS)
    for (let i = 0; i < 2; i++) {
      const a = R() * TAU;
      grass(s.x + Math.cos(a) * 0.25, s.z + Math.sin(a) * 0.25, 0.24, a, 1);
    }
  for (let i = 0; i < 24; i++) {
    const x = R.range(-9, 14),
      z = R.range(-24, -9);
    if (!W.inView(x, z, 1)) continue;
    if (P.gap(x, z) < 0.5 || quiet(x, z) > 0.2 || P.taken(x, z, 0.3)) continue;
    const u = R();
    colony([x, z, 0.8, u < 0.35 ? 'rasp' : u < 0.65 ? 'birch' : 'willow', u < 0.35 ? 10 : 2, R.range(0.8, 1.6)]);
  }
  const litter = (cx, cz, rad, n) => {
    for (let i = 0; i < n; i++) {
      const x = cx + R.gauss() * rad,
        z = cz + R.gauss() * rad;
      if (W.pathDist(x, z) < 1.2) continue;
      S.plant();
      const y = H(x, z) + 0.005,
        a = R() * TAU;
      if (R() < 0.6) {
        const L = R.range(0.08, 0.35),
          r = R.range(0.002, 0.005),
          m = [x + Math.cos(a) * L * 0.5, y + 0.01, z + Math.sin(a) * L * 0.5],
          e = [m[0] + Math.cos(a + 0.4) * L * 0.5, H(m[0], m[2]) + 0.01, m[2] + Math.sin(a + 0.4) * L * 0.5];
        seg([x, y, z], m, r, r * 0.8, [0.12, 0.09, 0.075], 1, 0.9, 1, 0);
        seg(m, e, r * 0.8, r * 0.4, [0.12, 0.09, 0.075], 1, 0.9, 1, 0);
        seg(
          m,
          [m[0] + Math.cos(a - 0.7) * L * 0.4, y + 0.03, m[2] + Math.sin(a - 0.7) * L * 0.4],
          r * 0.6,
          r * 0.3,
          [0.12, 0.09, 0.075],
          1,
          0.9,
          1,
          0,
        );
      } else {
        const L = R.range(0.02, 0.05);
        seg(
          [x, y, z],
          [x + Math.cos(a) * L, y + 0.012, z + Math.sin(a) * L],
          0.005,
          0.004,
          R() < 0.5 ? [0.3, 0.2, 0.12] : [0.14, 0.1, 0.08],
          1,
          0.9,
          1,
          0,
        );
      }
    }
  };
  litter(P.HERO.x - 0.4, P.HERO.z + 0.8, 0.7, 25);
  for (let i = 0; i < 5; i++) {
    const a = R.range(0.5, 2.5),
      d = 0.4 + R() * 0.4;
    grass(P.HERO2.x + Math.cos(a) * d, P.HERO2.z + Math.sin(a) * d, 0.26, a, 0.95);
  }
  for (const l of P.LOGS) litter(lerp(l.a[0], l.b[0], 0.5), lerp(l.a[1], l.b[1], 0.5) + 0.4, 0.8, 10);
  litter(-1.8, -3.5, 0.6, 6);
  for (const s of P.SNAGS.slice(0, 2)) {
    const put = S.put;
    if (s.seed === 30) S.put = () => {};
    for (const [dx, dz, h] of [
      [-0.2, 0.12, 0.3],
      [0.12, 0.22, 0.24],
      [-0.05, 0.26, 0.2],
      [0.24, -0.05, 0.26],
    ])
      grass(s.x + dx, s.z + dz, h, 0.6, 0.95);
    for (let i = 0; i < 6; i++) rasp(s.x - 0.22 - R() * 0.25, s.z - 0.25 + R() * 0.45, R.range(0.45, 0.7), 2.6, 0.95);
    S.put = put;
  }
  return S.into(g);
}

export function quiet(x, z) {
  const v = W.viewAt(6),
    [u, , d] = W.project(v, x, 0.4, z),
    b = d - v.L;
  return (1 - sstep(0.45, 0.8, Math.abs(u - 0.05))) * (1 - sstep(7, 10, b)) * (b > 0 ? 1 : 0);
}
