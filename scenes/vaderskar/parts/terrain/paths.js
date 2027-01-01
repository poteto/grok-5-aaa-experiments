import { sat, clamp, mix, ss, vnoise } from './util.js';

export const VERGE = 0.3;

const FIX = [
  {
    w: 1.0,
    verge: 6.5,
    wear: [
      [0, 0.5],
      [50, 0.9],
      [80, 0.4],
    ],
    slabs: [
      [50, 0.6],
      [80, 0.15],
    ],
    end: 19,
  },
  null,
  { w: 0.8, verge: 3.5, wear: [[0, 0.3]], move: { 7: [21.4, -54.8], 8: [25.6, -55.8] } },
  {
    w: 0.8,
    verge: 4.5,
    wear: [
      [0, 0.2],
      [60, 0.5],
      [85, 0.2],
    ],
  },
  { w: 0, verge: 2.5, wear: [[0, 0]], mown: 1 },
  {
    w: 0.9,
    verge: 3,
    wear: [[0, 0.8]],
    pts: [
      [97.8, -32.0],
      [98.6, -37.4],
      [99.9, -42.3],
      [101.0, -45.5],
      [102.1, -49.3],
      [103.2, -53.1],
      [102.9, -56.9],
      [101.6, -60.7],
      [100.8, -63.9],
      [101.3, -67.1],
      [101.3, -70.9],
      [100.8, -74.1],
      [101.6, -77.4],
      [102.6, -80.1],
    ],
  },
  {
    w: 0.7,
    verge: 2,
    wear: [[0, 0.8]],
    pts: [
      [117.1, -14.9],
      [119.4, -14.8],
      [122.6, -15.0],
      [125.9, -14.5],
      [129.1, -13.7],
      [132.3, -13.1],
      [134.2, -13.7],
      [135.6, -15.6],
      [136.9, -17.2],
    ],
  },
  { w: 0.6, verge: 2, wear: [[0, 0.15]], end: 9, tail: [107.3, 22.2], faint: 1 },
  null,
  { w: 0, verge: 2, wear: [[0, 0]], mown: 1, start: [[-96.0, 80.8], 4] },
  null,
];

const along = (T, s, d = 0) => {
  if (!T) return d;
  let v = s < T[0][0] ? d : T[0][1];
  for (let i = 0; i < T.length; i++) if (T[i][0] > 0) v = mix(v, T[i][1], ss(T[i][0] - 5, T[i][0] + 5, s));
  return v;
};

export function makePaths(L) {
  const src = (L.paths || []).filter((p) => p && (p.pts || p.points));
  if (!src.length) return null;
  const p0 = (src[0].pts || src[0].points)[0];
  const known = src.length === FIX.length && Math.hypot(p0[0] + 18.3, p0[1] + 61.7) < 2;
  const list = [];
  src.forEach((P, i) => {
    const F = known ? FIX[i] : { w: clamp((P.w || 1.2) * 0.55, 0.6, 1.0), verge: (P.w || 1.2) * 2.5, wear: [[0, 0.6]] };
    if (!F) return;
    let pts = (F.pts || P.pts || P.points).map((p) => [p[0], p[1]]);
    if (F.move) for (const k in F.move) if (pts[k]) pts[k] = F.move[k];
    if (F.start) pts = [F.start[0], ...pts.slice(F.start[1])];
    if (F.end) pts = pts.slice(0, F.end + 1);
    if (F.tail) pts.push(F.tail);
    const acc = [0];
    for (let k = 1; k < pts.length; k++)
      acc.push(acc[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const len = acc[acc.length - 1],
      Q = [];
    let k = 0;
    for (let s = 0; s <= len + 0.99; s += 1) {
      const t = Math.min(s, len);
      while (k < pts.length - 2 && acc[k + 1] < t) k++;
      const l = Math.max(acc[k + 1] - acc[k], 1e-3),
        f = (t - acc[k]) / l,
        ex = (pts[k + 1][0] - pts[k][0]) / l,
        ez = (pts[k + 1][1] - pts[k][1]) / l;
      const o = (vnoise(t / 9, i * 7.3, 51) - 0.5) * 0.8 + (vnoise(t / 3, i * 3.1, 52) - 0.5) * 0.2;
      Q.push([pts[k][0] + ex * l * f - ez * clamp(o, -0.3, 0.3), pts[k][1] + ez * l * f + ex * clamp(o, -0.3, 0.3), t]);
    }
    list.push({ ...F, i, Q, len });
  });
  const v4 = L.views && L.views.v4;
  return function raster(x0, z0, size, n) {
    const cell = size / n,
      N2 = n * n,
      D = new Float32Array(N2).fill(1e9),
      S = new Float32Array(N2),
      I = new Int16Array(N2).fill(-1);
    let any = false;
    list.forEach((P, pi) => {
      const R = P.verge * 0.75 + 1.5;
      for (let q = 0; q + 1 < P.Q.length; q++) {
        const [ax, az, s0] = P.Q[q],
          [bx, bz, s1] = P.Q[q + 1],
          ex = bx - ax,
          ez = bz - az,
          il = 1 / Math.max(ex * ex + ez * ez, 1e-6);
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - x0) / cell)),
          i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + R - x0) / cell));
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - R - z0) / cell)),
          j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + R - z0) / cell));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const px = x0 + (i + 0.5) * cell - ax,
              pz = z0 + (j + 0.5) * cell - az,
              t = sat((px * ex + pz * ez) * il);
            const dx = px - ex * t,
              dz = pz - ez * t,
              k = j * n + i,
              lim = Math.min(R, D[k]) * 1.001 + 1e-6;
            if (dx * dx + dz * dz > lim * lim) continue;
            const d = Math.hypot(dx, dz);
            if (d < R && d < D[k]) {
              D[k] = d;
              S[k] = mix(s0, s1, t);
              I[k] = pi;
              any = true;
            }
          }
      }
    });
    if (!any) return { none: true };
    const val = new Float32Array(N2),
      verge = new Float32Array(N2),
      slab = new Float32Array(N2);
    const soft = Math.max(0.15, cell * 0.7);
    for (let k = 0; k < N2; k++) {
      if (I[k] < 0) continue;
      const P = list[I[k]],
        s = S[k],
        d = D[k],
        x = x0 + ((k % n) + 0.5) * cell,
        z = z0 + (((k / n) | 0) + 0.5) * cell,
        sd = P.i * 11.7;
      const fadeL = Math.min(8, P.len * 0.25),
        fade = ss(0, fadeL, s) * ss(P.len, P.len - fadeL, s);
      let keep = 1;
      if (v4) keep = ss(6, 10, Math.hypot(x - v4.position[0] - 3, z - v4.position[2] + 2.5));
      const nz1 = vnoise(x / 1.3, z / 1.3, 61) - 0.5,
        nz2 = vnoise(x / 0.45, z / 0.45, 62) - 0.5;
      const vw = P.verge * 0.5 * (0.7 + 0.6 * vnoise(s / 11, sd, 53));
      const vg = (1 - ss(vw * 0.35, vw * 1.15, d + nz1 * vw * 0.6)) * fade * keep;
      verge[k] = P.mown ? vg * 0.6 : P.faint ? vg * 0.5 : vg;
      let tr = 0;
      if (P.w > 0) {
        const wear = along(P.wear, s);
        const g = vnoise(s / 4.5, sd, 54) * 0.65 + vnoise(s / 1.6, sd, 55) * 0.35;
        const on = ss(-0.08, 0.08, (g - 0.5) * 1.6 + (wear - 0.5) * 1.1);
        const hw = P.w * 0.5 * (0.7 + 0.6 * vnoise(s / 3.5, sd, 56)) * (0.55 + 0.45 * on);
        tr = (1 - ss(hw - soft, hw + soft, d + nz1 * 0.25 + nz2 * 0.15)) * on * fade * keep;
        const sl = along(P.slabs, s);
        if (sl > 0)
          slab[k] =
            (1 - ss(hw, hw * 2.2, d + nz1 * 0.6)) *
            ss(0.0, 0.15, (vnoise(s / 3, sd, 57) - 0.5) * 1.5 + (sl - 0.5)) *
            fade *
            keep;
      }
      val[k] = tr > 0.01 ? VERGE + (1 - VERGE) * tr : verge[k] * VERGE * 0.98;
    }
    return { val, verge, slab };
  };
}
