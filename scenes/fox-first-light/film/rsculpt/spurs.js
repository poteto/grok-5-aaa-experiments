import { FAR } from '../core/grids.js';
import { eroded } from '../core/layout.js';
import { makeNoise } from '../../engine/noise.js';

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const D2R = Math.PI / 180;
const P = (b, R) => [Math.sin(b * D2R) * R, -Math.cos(b * D2R) * R];

const SRC = [-1549, -4018];

const PEAKS = [];

const SPURS = [
  [-68, 950, 125, -40, 1200, 0, 260],
  [-4, 1300, 140, -31, 1550, 0, 280],
  [-62, 1650, 220, -27, 1950, 30, 340],
  [4, 2050, 260, -26, 2300, 50, 360],
  [-52, 2250, 310, -22, 2500, 100, 340],
];

export function reshape(S, E) {
  const T = S.tile,
    F = S.far,
    n = T.n,
    st = E.S / n,
    H0 = T.h.slice(),
    M0 = E.M.slice(),
    TM0 = T.m.slice();
  const N = makeNoise(7717);
  const at = (A, s, c, x, z) => {
    let fx = (x - E.x0) / st - 0.5,
      fz = (z - E.z0) / st - 0.5;
    fx = Math.max(0, Math.min(n - 1.001, fx));
    fz = Math.max(0, Math.min(n - 1.001, fz));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * s + c,
      r = n * s;
    return (A[k] * (1 - u) + A[k + s] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + s] * u) * v;
  };
  const top = at(H0, 1, 0, SRC[0], SRC[1]);
  const pk = PEAKS.map(([b, R, h, sc, rot, mir, sx]) => {
    const [x, z] = P(b, R),
      a = rot * D2R;
    return { x, z, h, sc, c: Math.cos(a), s: Math.sin(a), mir, sx, g: h / top };
  });
  const sp = SPURS.map(([b0, R0, h0, b1, R1, h1, w]) => ({ a: P(b0, R0), b: P(b1, R1), h0, h1, w }));
  const ridged = (x, z, f) => {
    let s = 0,
      a = 0.5,
      w = 1;
    for (let o = 0; o < 4; o++) {
      let v = 1 - Math.abs(N.simplex2(x * f + o * 7.1, z * f - o * 3.3));
      v *= v * w;
      w = Math.min(1, v * 1.8);
      s += v * a;
      a *= 0.5;
      f *= 2.1;
    }
    return s;
  };
  const rockAt = (x, z, tp) =>
    ss(0.0, 0.25, N.simplex2(x / 260 + 40, z / 260) + 0.35 * N.simplex2(x / 80, z / 80)) * ss(0.42, 0.7, tp);
  const woodAt = (x, z, h) =>
    ss(
      -0.6,
      -0.1,
      N.simplex2(x / 340, z / 340) + 0.45 * N.simplex2(x / 120, z / 120) + 0.25 * N.simplex2(x / 45, z / 90),
    ) *
    (1 - ss(420, 600, h));
  const wRange = (x, z) => {
    const R = Math.hypot(x, z),
      b = Math.atan2(x, -z) / D2R;
    const edge = Math.min(x - E.x0, z - E.z0, E.x0 + E.S - x, E.z0 + E.S - z);
    return (1 - ss(-41, -31.5, b)) * ss(-85, -72, b) * ss(1700, 2300, R) * ss(50, 500, edge);
  };
  const out = { h: 0, w: 0, sx: 0, sz: 0, spur: 0, top: 0 };
  const evalAt = (x, z, h0) => {
    out.h = h0;
    out.w = 0;
    out.spur = 0;
    out.top = 0;
    const R = Math.hypot(x, z);
    if (R < 500 || z > -200) return out;
    const b = Math.atan2(x, -z) / D2R;
    if (b < -90 || b > 15) return out;
    let h = h0;
    const w = 0;
    if (w > 0) {
      const wx = x + 120 * N.simplex2(x / 900, z / 900),
        wz = z + 120 * N.simplex2(x / 900 + 9, z / 900);
      let best = -1e9,
        bx = 0,
        bz = 0;
      for (const p of pk) {
        const dx = wx - p.x,
          dz = wz - p.z,
          d = Math.hypot(dx, dz) / p.sc;
        if (d > 2600) continue;
        const u = ((dx * p.c + dz * p.s) / p.sc / p.sx) * p.mir,
          v = (-dx * p.s + dz * p.c) / p.sc;
        const sx = SRC[0] + u,
          sz = SRC[1] + v;
        const ang = Math.atan2(dz, dx),
          lobe = 1 + 0.22 * Math.cos(3 * ang + p.c * 5) + 0.1 * Math.cos(5 * ang + p.s * 3);
        const q = d / (1500 * lobe),
          env = p.h * 1.08 * Math.pow(Math.max(0, 1 - q), 1.25) - 60;
        const src = at(H0, 1, 0, sx, sz) * p.g;
        const lim = env * 1.1 + (src - p.h * 0.7) * 0.8;
        const hh = Math.min(src, lim);
        if (hh > best) {
          best = hh;
          bx = sx;
          bz = sz;
        }
      }
      const floor = 60 + 120 * ss(2000, 4000, R);
      const nh = Math.max(best, Math.min(h0, floor + 150) * 0.8 + 40 * ridged(x, z, 1 / 500));
      h = h0 + (nh - h0) * w;
      out.w = w * ss(floor + 100, floor + 300, best);
      out.sx = bx;
      out.sz = bz;
    }
    if (R < 2800 && R > 700) {
      const keep = b > -33 ? 1 - ss(2500, 2720, R) : 1;
      const cut = ss(800, 1100, R) * (1 - ss(1900, 2500, R)) * (1 - ss(-30, -20, b)) * ss(-80, -65, b);
      h = h - Math.max(0, h + 20) * 0.55 * cut;
      for (const q of sp) {
        const ex = q.b[0] - q.a[0],
          ez = q.b[1] - q.a[1],
          L2 = ex * ex + ez * ez;
        const t = Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[1]) * ez) / L2));
        const wob = 70 * N.simplex2(x / 450 + 3, z / 450) + 25 * N.simplex2(x / 140, z / 140);
        const d = Math.max(0, Math.hypot(x - q.a[0] - ex * t, z - q.a[1] - ez * t) + wob) / q.w;
        if (d > 1.6) continue;
        const crest = q.h0 + (q.h1 - q.h0) * Math.pow(t, 1.1) + 0.3 * (q.h0 - q.h1) * (ridged(x, z, 1 / 500) - 0.35);
        const prof = Math.max(0, 1 - d / 1.6);
        const hh =
          -80 + (crest + 80) * Math.pow(prof, 1.15) * (1.25 - 0.25 * prof) + 25 * prof * (ridged(x, z, 1 / 300) - 0.3);
        if (hh > h) {
          const add = (hh - h) * keep;
          h += add;
          out.spur = Math.max(out.spur, ss(0, 40, add));
          if (add > 10) out.top = Math.max(out.top, prof);
        }
      }
    }
    out.h = h;
    return out;
  };
  const W = new Float32Array(n * n),
    SP = new Float32Array(n * n),
    TP = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = E.x0 + (i + 0.5) * st,
        z = E.z0 + (j + 0.5) * st,
        o = evalAt(x, z, H0[k]);
      T.h[k] = o.h;
      W[k] = o.w;
      SP[k] = o.spur;
      TP[k] = o.top;
      if (k > 8 && o.w > 0)
        for (let c = 0; c < 4; c++) E.M[k * 4 + c] = M0[k * 4 + c] + (at(M0, 4, c, o.sx, o.sz) - M0[k * 4 + c]) * o.w;
    }
  for (let j = 8; j < n - 8; j++)
    for (let i = 8; i < n - 8; i++) {
      const k = j * n + i,
        s = SP[k],
        w = W[k];
      const px = E.x0 + (i + 0.5) * st,
        pz = E.z0 + (j + 0.5) * st;
      if (s > 0) {
        const H = T.h,
          cv = (H[k] * 4 - H[k - 6] - H[k + 6] - H[k - 6 * n] - H[k + 6 * n]) / (6 * st);
        const sl = Math.hypot(H[k + 2] - H[k - 2], H[k + 2 * n] - H[k - 2 * n]) / (4 * st);
        const rkv = rockAt(px, pz, TP[k]);
        E.M[k * 4] = M0[k * 4] + (255 * rkv - M0[k * 4]) * s;
        E.M[k * 4 + 2] = M0[k * 4 + 2] + (Math.max(0, Math.min(255, 128 + cv * 300)) - M0[k * 4 + 2]) * s;
        E.M[k * 4 + 1] = M0[k * 4 + 1] + (Math.max(0, Math.min(255, -cv * 500)) - M0[k * 4 + 1]) * s;
      }
      if ((i & 3) === 0 && (j & 3) === 0 && (s > 0 || w > 0)) {
        const x = E.x0 + (i + 0.5) * st,
          z = E.z0 + (j + 0.5) * st;
        const g = woodAt(x, z, T.h[k]);
        const m = Math.max(s, w);
        T.m[k * 4 + 2] = TM0[k * 4 + 2] + (g - TM0[k * 4 + 2]) * m;
        T.m[k * 4 + 1] = TM0[k * 4 + 1] * (1 - m);
      }
    }
  E.M[14] = 45;
  for (let j = 0; j < FAR.n; j++)
    for (let i = 0; i < FAR.w; i++) {
      const k = j * FAR.w + i,
        x = FAR.x(i, j),
        z = FAR.z(i, j),
        o = evalAt(x, z, F.h[k]);
      if (o.h === F.h[k] && !o.w) continue;
      F.h[k] = o.h;
      const ti = Math.max(0, Math.min(n - 1, ((x - E.x0) / st) | 0)),
        tj = Math.max(0, Math.min(n - 1, ((z - E.z0) / st) | 0)),
        tk = tj * n + ti;
      const m = Math.max(o.w, o.spur);
      if (o.spur > 0.3 && !E.inside(x, z)) {
        F.m[k * 4] = rockAt(x, z, o.top);
        F.m[k * 4 + 1] = 0;
        F.m[k * 4 + 2] = woodAt(x, z, o.h);
      }
      if (m > 0 && E.inside(x, z)) {
        const ck = (tj & ~3) * n + (ti & ~3);
        F.m[k * 4] += (E.M[tk * 4] / 255 - F.m[k * 4]) * m;
        F.m[k * 4 + 1] += (T.m[ck * 4 + 1] - F.m[k * 4 + 1]) * m;
        F.m[k * 4 + 2] += (T.m[ck * 4 + 2] - F.m[k * 4 + 2]) * m;
      }
    }
  return (x, z, h) => {
    const R = Math.hypot(x, z);
    if (R < 750 || R > 2800) return null;
    const o = evalAt(x, z, -200);
    if (o.spur < 0.3 || o.h < h - 25 + 30 * N.simplex2(x / 90, z / 90)) return null;
    return woodAt(x, z, h) * (1 - rockAt(x, z, o.top));
  };
}
let done = false;
export const SPUR = { wood: null };
export async function ground(g, ctx) {
  if (ctx.options?.bsculpt === false || done) return;
  const S = await ctx.film._sampling;
  if (!S?.tile || !eroded) return;
  SPUR.wood = reshape(S, eroded);
  done = true;
}
