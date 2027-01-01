import * as W from './wild-core.js';
import { rng, clamp, lerp, sat, sstep, makeNoise } from './wild-core.js';
import * as P from './storm-plan.js';

export const OPTS = { x0: -7, z0: -11, size: 16, n: 2048, relief: 1.0, cavity: 0.8, rough: 0.6, sky: 1.2 };

function walker(C) {
  const pts = [],
    m = C.length - 1;
  for (let i = 0; i < m; i++)
    for (let k = 0; k < 20; k++) {
      const t = k / 20,
        a = C[Math.max(0, i - 1)],
        b = C[i],
        c = C[i + 1],
        d = C[Math.min(m, i + 2)];
      pts.push(
        [0, 1].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t),
        ),
      );
    }
  pts.push(C[m]);
  const S = [0];
  for (let i = 1; i < pts.length; i++)
    S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = S[S.length - 1];
  return {
    L,
    at(s) {
      s = clamp(s, 0, L - 1e-4);
      let i = 0;
      while (S[i + 1] < s) i++;
      const t = (s - S[i]) / (S[i + 1] - S[i] || 1),
        a = pts[i],
        b = pts[i + 1],
        l = S[i + 1] - S[i] || 1;
      return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l };
    },
  };
}

export function history(M, env) {
  const R = rng(2024),
    N = makeNoise(31);
  const guard = (x, z) => sstep(0.7, 1.3, W.pathDist(x, z));
  const print = (x, z, ang, len, wid, depth, o = {}) => {
    const g = guard(x, z);
    if (g <= 0) return;
    depth *= g;
    const c = Math.cos(ang),
      s = Math.sin(ang),
      drag = o.drag ?? 0.8,
      soft = o.soft ?? 0.35,
      rim = o.rim ?? 0.15,
      ph = R() * 6;
    const ra = len / 2,
      rb = wid / 2,
      ext = Math.max(ra * (1 + drag), rb) * 1.6;
    M.each(x, z, ext, (px, pz, k) => {
      const dx = px - x,
        dz = pz - z;
      let u = (dx * c + dz * s) / ra;
      const v = (-dx * s + dz * c) / rb;
      const back = u < 0;
      if (back) u /= 1 + drag;
      let e = Math.sqrt(u * u + v * v);
      if (e > 1.8) return;
      e *= 1 + 0.08 * Math.sin(Math.atan2(v, u) * 4 + ph);
      const w = 1 - sstep(1 - soft, 1 + soft * 0.3, e);
      const prof = back ? lerp(1, 0.35, sstep(0, 1, -u)) : 1;
      const d = -depth * w * prof;
      const r = depth * rim * Math.exp(-(((e - 1.2) / 0.28) ** 2)) * (back ? 0.4 : 1.3);
      if (w > 0.02) M.h[k] = Math.min(M.h[k], d + (o.base || 0) * w);
      else if (M.h[k] >= -0.002) M.h[k] = Math.max(M.h[k], r);
      M.comp[k] = Math.max(M.comp[k], (o.comp ?? 0.7) * w);
      M.rough[k] = Math.max(M.rough[k], (o.rough ?? 0.5) * (1 - sstep(0.7, 1.6, e)));
    });
  };
  const trough = (Wk, wid, depth, o = {}) => {
    const done = new Map();
    for (let s = 0; s < Wk.L; s += 0.05) {
      const p = Wk.at(s),
        w = wid * (0.85 + 0.3 * N.simplex2(s * 0.8, o.sd || 0)),
        dd = depth * (0.8 + 0.3 * N.simplex2(s * 1.3, 7 + (o.sd || 0)));
      M.each(p.x, p.z, w * 1.8, (px, pz, k) => {
        const e = Math.hypot(px - p.x, pz - p.z) / w;
        if (e > 1.8) return;
        const prev = done.get(k);
        if (prev !== undefined && prev <= e) return;
        done.set(k, e);
      });
    }
    for (const [k, e] of done) {
      const px = M.x0 + ((k % M.n) + 0.5) * M.ts,
        pz = M.z0 + (((k / M.n) | 0) + 0.5) * M.ts,
        g = guard(px, pz);
      if (g <= 0) continue;
      const nz = N.simplex2(px * 3, pz * 3),
        ee = e + 0.15 * nz;
      const w = 1 - sstep(0.2, 1.3, ee),
        r = Math.exp(-(((ee - 1.4) / 0.3) ** 2));
      M.h[k] += (-depth * w * (1 + 0.25 * N.simplex2(px * 2, pz * 2)) + depth * 0.1 * r) * g;
      M.comp[k] = Math.max(M.comp[k], 0.8 * w * g);
      M.rough[k] = Math.max(M.rough[k], 0.3 * (1 - sstep(0.8, 1.6, ee)) * g);
    }
  };
  const hare = (Wk, o = {}) => {
    let s = R() * 0.5,
      drift = 0;
    while (s < Wk.L) {
      const p = Wk.at(s);
      drift = drift * 0.7 + R.gauss() * (o.spread || 0.03);
      const ang = Math.atan2(p.dz, p.dx) + R.gauss() * 0.08,
        c = Math.cos(ang),
        sn = Math.sin(ang);
      const at = (f, l) => [p.x + c * f - sn * (l + drift), p.z + sn * f + c * (l + drift)];
      const d = (o.depth || 0.05) * R.range(0.85, 1.15),
        q = { drag: 0.5, soft: o.soft ?? 0.35, rim: 0.2, base: o.base || 0, rough: o.rough ?? 0.5 };
      const sc = o.sc || 1.15;
      print(...at(0.1, 0.06), ang + 0.18, 0.14 * sc, 0.085 * sc, d, q);
      print(...at(0.08, -0.06), ang - 0.18, 0.14 * sc, 0.085 * sc, d, q);
      print(...at(-0.1, 0.01), ang, 0.07 * sc, 0.05 * sc, d * 0.9, q);
      print(...at(-0.24, -0.01), ang, 0.07 * sc, 0.05 * sc, d * 0.9, q);
      s += (o.step || 0.75) * R.range(0.85, 1.15);
    }
  };
  const deer = walker(P.DEER);
  for (let s = 0, i = 0; s < deer.L; s += R.range(0.45, 0.6), i++) {
    const p = deer.at(s),
      l = (i % 2 ? 1 : -1) * 0.08;
    print(p.x - p.dz * l, p.z + p.dx * l, Math.atan2(p.dz, p.dx) + R.gauss() * 0.1, 0.14, 0.11, 0.05, {
      drag: 1.0,
      soft: 0.8,
      rim: 0.1,
      rough: 0.2,
      comp: 0.4,
    });
  }
  const hw = walker(P.HARE);
  trough(hw, 0.2, 0.035, { sd: 1 });
  for (let i = 0; i < 2; i++)
    hare(hw, { depth: 0.025, base: -0.03, spread: 0.06, step: 0.85, soft: 0.7, rough: 0.3, sc: 1.3 });
  blur(M, 2);
  hare(walker(P.HARE2), { depth: 0.035, step: 0.8, soft: 0.6, sc: 1.3, rough: 0.35 });
  if (P.HARE3) hare(walker(P.HARE3), { depth: 0.04, step: 0.75, soft: 0.6, sc: 1.25, rough: 0.35 });
  const shed = (cx, cz, rad, n) => {
    for (let i = 0; i < n; i++) {
      const x = cx + R.gauss() * rad,
        z = cz + R.gauss() * rad * 0.7;
      if (guard(x, z) < 0.5) continue;
      const s = 0.03 + 0.07 * R() * R(),
        a = R() * 3;
      M.dent(x, z, s * 1.4, s, a, s * 0.6, { rim: 0.2, comp: 0.2, rough: 0.5, wob: 0.25, soft: 0.7 });
      for (let j = R.int(1, 4); j > 0; j--) {
        const lx = x + R.gauss() * s,
          lz = z + R.gauss() * s,
          lr = s * R.range(0.35, 0.7),
          lh = lr * R.range(0.4, 0.7);
        M.each(lx, lz, lr * 1.3, (px, pz, k) => {
          const e = (Math.hypot(px - lx, pz - lz) / lr) * (1 + 0.2 * N.simplex2(px * 15, pz * 15));
          if (e < 1) {
            M.h[k] = Math.max(M.h[k], M.h[k] * 0.3 + lh * (1 - e * e));
            M.rough[k] = Math.max(M.rough[k], 0.4);
          }
        });
      }
    }
  };
  shed(P.HERO.x - 0.8, P.HERO.z + 0.8, 0.4, 8);
  for (const l of P.LOGS) {
    const t = R.range(0.3, 0.8);
    shed(lerp(l.a[0], l.b[0], t), lerp(l.a[1], l.b[1], t) + 0.35, 0.2, 4);
  }
  for (const q of P.SHED || []) shed(...q);
  const stain = (cx, cz, rad, k0) =>
    M.each(cx, cz, rad * 1.5, (px, pz, k) => {
      const e = Math.hypot(px - cx, pz - cz) / rad;
      const v = k0 * (1 - sstep(0.3, 1.3, e + 0.4 * N.simplex2(px * 2.5, pz * 2.5)));
      if (v > M.dirt[k]) M.dirt[k] = v;
    });
  blur(M, 1);
  for (const l of P.LOGS)
    if (l.plate) {
      const dx = l.b[0] - l.a[0],
        dz = l.b[1] - l.a[1],
        L = Math.hypot(dx, dz);
      stain(l.a[0] - (dx / L) * 0.5, l.a[1] - (dz / L) * 0.5, 0.4, 0.3);
    }
}

function blur(M, passes) {
  const n = M.n,
    h = M.h,
    T = new Float32Array(n);
  let j0 = n,
    j1 = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i += 2)
      if (h[j * n + i] !== 0) {
        if (j < j0) j0 = j;
        j1 = j;
        break;
      }
  j0 = Math.max(2, j0 - 4);
  j1 = Math.min(n - 3, j1 + 4);
  for (let p = 0; p < passes; p++) {
    for (let j = j0; j <= j1; j++) {
      const o = j * n;
      for (let i = 2; i < n - 2; i++)
        T[i] = (h[o + i - 2] + h[o + i - 1] * 2 + h[o + i] * 3 + h[o + i + 1] * 2 + h[o + i + 2]) / 9;
      for (let i = 2; i < n - 2; i++) h[o + i] = T[i];
    }
    const C = h.slice((j0 - 2) * n, (j1 + 3) * n);
    for (let j = j0; j <= j1; j++) {
      const o = (j - j0 + 2) * n;
      for (let i = 0; i < n; i++)
        h[j * n + i] = (C[o + i - 2 * n] + C[o + i - n] * 2 + C[o + i] * 3 + C[o + i + n] * 2 + C[o + i + 2 * n]) / 9;
    }
  }
}
