import {
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  roundPath,
  add,
  sub,
  mul,
  madd,
  norm,
  len,
  cross,
  dot,
  lerp,
  lerp3,
} from '../../model/geo.js';
import { MAT } from '../../model/mats.js';
import { LOCO as L } from '../../model/locoSpec.js';
import { latheX, latheZ, hull2 } from '../../model/parts.js';
import { castSlab, fillet, loft, nut, head, along, TAU } from '../../model/locoKit.js';
import { K, barrelR, shellAt } from '../../hero/locoMap.js';
import { TAG } from '../../model/locoWheel.js';
import { SEED, MK } from './map.js';
export {
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  roundPath,
  add,
  sub,
  mul,
  madd,
  norm,
  len,
  cross,
  dot,
  lerp,
  lerp3,
  latheX,
  latheZ,
  hull2,
  castSlab,
  fillet,
  loft,
  nut,
  head,
  along,
  TAU,
  barrelR,
  L,
  MAT,
};
export const X = (s) => -s;
export const P = (s, y, z) => [-s, y, z];
export const BY = L.boilerY;
const BASE = {
  cast: [MAT.PAINT, 1, K.cast],
  pipe: [MAT.IRON, 0, 0],
  lag: [MAT.PAINT, 0, K.lagged],
  clad: [MAT.JACKET, 0, 0],
  brass: [MAT.BRASS, 1, 0],
  copper: [MAT.COPPER, 0, 0],
  steel: [MAT.STEEL, 1, 0],
  bright: [MAT.STEEL, 1, 0],
  forged: [MAT.STEEL, 3, 0],
  spring: [MAT.IRON, 0, TAG.spring],
  iron: [MAT.IRON, 0, 0],
  graph: [MAT.SMOKEBOX, 2, 0],
  frame: [MAT.PAINT, 1, TAG.kit],
  trim: [MAT.JACKET, 2, K.trim],
  web: [MAT.PAINT, 1, TAG.kit],
  drum: [MAT.JACKET, 0, 0],
};
let seed = 1;
export function M(g, k) {
  const [id, s, t] = BASE[k];
  g.m(id, s);
  g.mat[2] = t;
  seed = (seed * 73 + 41) & 255;
  g.mat[3] = SEED + MK[k] * 4 + (seed >> 6);
  const c = id === MAT.PAINT ? 28 : 255;
  g.col[0] = g.col[1] = g.col[2] = c;
  return g;
}
export const reseed = (n) => {
  seed = n;
};
export function onS(s, y, off = 0) {
  const r = s > L.barrelBack ? 1.02 : barrelR(s);
  const dy = y - BY;
  let a;
  if (dy >= 0) a = Math.acos(Math.min(1, dy / r));
  else a = Math.PI / 2 - dy;
  const q = shellAt(s, a);
  return { p: madd(q.p, q.n, off), n: q.n, a };
}
export const onA = (s, a, off = 0) => {
  const q = shellAt(s, a);
  return madd(q.p, q.n, off);
};
export const nA = (s, a) => shellAt(s, a).n;
export const zS = (s, y) => {
  if (s > L.barrelBack) return onS(s, y).p[2];
  const r = barrelR(s),
    d = y - BY;
  return Math.sqrt(Math.max(r * r - d * d, 0));
};
export const hex = { minSeg: 6, crease: 20 };
export function spline(pts, n = 6) {
  const out = [],
    m = pts.length;
  for (let i = 0; i < m - 1; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[i],
      c = pts[i + 1],
      d = pts[Math.min(m - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3),
        ),
      );
    }
  }
  out.push(pts[m - 1]);
  return out;
}
export function pipe(g, pts, r, bend = 0.12, o = {}) {
  const path = roundPath(
    pts.map((p) => P(...p)),
    bend,
    g.lod ? 2 : 6,
  );
  g.tube(path, r, o.seg || (r > 0.06 ? 16 : r > 0.03 ? 12 : r > 0.015 ? 8 : 6), { caps: !!o.caps });
  return path;
}
export function every(path, step, fn, start = step / 2) {
  let acc = 0,
    next = start;
  for (let i = 0; i < path.length - 1; i++) {
    const d = sub(path[i + 1], path[i]),
      l = len(d);
    if (l < 1e-6) continue;
    while (next <= acc + l) {
      fn(madd(path[i], d, (next - acc) / l), mul(d, 1 / l));
      next += step;
    }
    acc += l;
  }
}
export function collar(g, p, d, r, w = 0.02, t = 0.008) {
  along(g, p, d, () =>
    g.lathe(
      [
        [r - 0.004, -w],
        [r + t, -w + 0.004, 1, 1],
        [r + t, w - 0.004, 1, 1],
        [r - 0.004, w],
      ],
      r > 0.06 ? 16 : 10,
    ),
  );
}
export function flange(g, p, d, r, bolts = 8) {
  const R = r * 1.55 + 0.015,
    t = Math.max(0.014, r * 0.32);
  along(g, p, d, () => {
    g.lathe(
      [
        [r * 0.98, -t * 2.2],
        [r * 1.15, -t, 1],
        [R, -t, 1],
        [R, -0.002, 1, 1],
        [R - 0.006, 0, 1],
        [R, 0.002, 1, 1],
        [R, t, 1],
        [r * 1.15, t, 1],
        [r * 0.98, t * 2.2],
      ],
      16,
    );
    if (!g.lod)
      for (let i = 0; i < bolts; i++) {
        const a = ((i + 0.5) / bolts) * TAU,
          q = (R + r * 1.15) / 2;
        head(g, [Math.cos(a) * q, t, Math.sin(a) * q], [0, 1, 0], Math.max(0.009, r * 0.2), 1.1, 6);
        head(g, [Math.cos(a) * q, -t, Math.sin(a) * q], [0, -1, 0], Math.max(0.009, r * 0.2), 1.1, 6);
      }
  });
}
export function union(g, p, d, r) {
  if (g.lod) return;
  along(g, p, d, () => {
    g.lathe(
      [
        [r, -r * 2],
        [r * 1.3, -r * 1.7, 1],
        [r * 1.3, r * 1.7, 1],
        [r, r * 2],
      ],
      8,
    );
    g.lathe(
      [
        [r * 1.25, -r * 0.9],
        [r * 1.75, -r * 0.75, 1],
        [r * 1.75, r * 0.75, 1],
        [r * 1.25, r * 0.9],
      ],
      6,
      hex,
    );
  });
}
export function bolts(g, n, R, y, r = 0.014, dir = 1) {
  if (g.lod) return;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU;
    head(g, [Math.cos(a) * R, y * dir, Math.sin(a) * R], [0, dir, 0], r, 1.0, 6);
  }
}
export function handwheel(g, p, d, r, k = 'iron') {
  along(g, p, d, () => {
    M(g, 'steel');
    g.cyl(r * 0.13, -r * 0.9, 0.01, 6);
    M(g, k);
    const t = Math.max(0.009, r * 0.13);
    g.lathe(
      [
        [r - t, -t * 0.6],
        [r, -t, 1],
        [r + t * 0.6, 0],
        [r, t, 1],
        [r - t, t * 0.6, 1],
        [r - t * 1.3, 0],
        [r - t, -t * 0.6],
      ],
      20,
      { crease: 80 },
    );
    if (!g.lod)
      for (let i = 0; i < 4; i++) g.with(xfRY((i * Math.PI) / 2 + 0.4), () => g.box([r / 2, 0, 0], [r, t, t * 1.2], 0));
    M(g, 'brass');
    g.cyl(r * 0.25, -t * 1.2, t * 1.6, 6, hex);
  });
}
export const bar = (g, a, b, ra, rb, z0, z1, f = 0.015) =>
  castSlab(
    g,
    hull2(
      [
        [a[0], a[1], ra],
        [b[0], b[1], rb],
      ],
      g.lod ? 8 : 14,
    ),
    z0,
    z1,
    f,
    { steps: 2, crease: 50 },
  );
export const slab = (g, pts, z0, z1, r = 0.04, f = 0.015) =>
  castSlab(g, fillet(pts, r, g.lod ? 1 : 3), z0, z1, f, { steps: 2, crease: 50 });
export function member(g, pts, r, z0, z1, o = {}) {
  const P2 =
    pts.length > 2
      ? roundPath(
          pts.map((p) => [p[0], p[1], 0]),
          o.bend ?? 0.12,
          g.lod ? 2 : 5,
        )
      : pts.map((p) => [p[0], p[1], 0]);
  const S = [P2[0]],
    step = g.lod ? 0.6 : 0.2;
  for (let i = 1; i < P2.length; i++) {
    const a = P2[i - 1],
      b = P2[i],
      n = Math.max(1, Math.ceil(len(sub(b, a)) / step));
    for (let k = 1; k <= n; k++) S.push(lerp3(a, b, k / n));
  }
  const sec = g.lod
    ? [
        [-1, 9, -1, 0, 0, 0.6],
        [-1, 1, -0.8, 0.6, 0.6, 0.9],
        [-0.6, 0, -0.2, 1, 0.4, 1],
        [0.6, 0, 0.2, 1, 0.4, 1],
        [1, 1, 0.8, 0.6, 0.6, 0.9],
        [1, 9, 1, 0, 0, 0.6],
      ]
    : [
        [-1, 9, -1, 0, 0, 0.6],
        [-1, 1.1, -1, 0.1, 0.2, 0.85],
        [-0.93, 0.55, -0.75, 0.65, 1, 1],
        [-0.68, 0.05, -0.3, 1, 0.7, 1],
        [0, 0, 0, 1, 0.1, 1],
        [0.68, 0.05, 0.3, 1, 0.7, 1],
        [0.93, 0.55, 0.75, 0.65, 1, 1],
        [1, 1.1, 1, 0.1, 0.2, 0.85],
        [1, 9, 1, 0, 0, 0.6],
      ];
  const b = g.nv,
    m = sec.length,
    n = S.length,
    ao0 = g.col[3];
  for (let i = 0; i < n; i++) {
    const a = S[Math.max(0, i - 1)],
      c = S[Math.min(n - 1, i + 1)],
      d = norm(sub(c, a)),
      nx = -d[1],
      ny = d[0],
      t = i / (n - 1);
    const w = typeof r === 'number' ? r : r(t),
      ch = Math.min(o.ch ?? 0.03, w * 0.5);
    for (const [u, e, nu, nz, wr, ao] of sec) {
      g.ao(ao);
      g.v([S[i][0] + nx * u * w, S[i][1] + ny * u * w, e > 5 ? z0 : z1 - e * ch], [nx * nu, ny * nu, nz], 0, 0, wr);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < m - 1; k++) {
      const q = b + i * m + k;
      g.quad(q, q + 1, q + m + 1, q + m);
    }
  g.col[3] = ao0;
}
export const boss = (g, x, y, r, z0, z1, n = 20) =>
  g.at(x, y, 0, () =>
    latheZ(
      g,
      [
        [r, z0, 1],
        [r, z1 - 0.01, 1, 1],
        [r - 0.01, z1, 1],
        [0, z1],
      ],
      n,
    ),
  );
export const onShell = (g, s, a, off, fn) => {
  const n = nA(s, a);
  g.with(xfBasis([1, 0, 0], n, cross([1, 0, 0], n), onA(s, a, off)), fn);
};
export function clip(g, s, y, z, r) {
  if (g.lod > 1) return;
  const zs = zS(s, y);
  M(g, 'iron');
  collar(g, P(s, y, z), [1, 0, 0], r, 0.022, 0.01);
  g.boxMM(P(s - 0.022, y - 0.016, Math.min(zs, z) - 0.03), P(s + 0.022, y + 0.016, z), 0.004);
  g.boxMM(P(s - 0.05, y - 0.06, zs - 0.03), P(s + 0.05, y + 0.06, zs + 0.014), 0.005);
  if (!g.lod) for (const e of [-1, 1]) head(g, P(s, y + e * 0.04, zs + 0.014), [0, 0, 1], 0.013, 0.9, 6);
}
export function bandX(g, r, x, w = 0.025, t = 0.012, n = 24) {
  latheX(
    g,
    [
      [r - 0.005, x - w, 1],
      [r + t, x - w + 0.005, 1, 1],
      [r + t, x + w - 0.005, 1, 1],
      [r - 0.005, x + w],
    ],
    n,
  );
}
export function bandY(g, r, y, w = 0.025, t = 0.012, n = 24) {
  g.lathe(
    [
      [r - 0.005, y - w, 1],
      [r + t, y - w + 0.005, 1, 1],
      [r + t, y + w - 0.005, 1, 1],
      [r - 0.005, y + w],
    ],
    n,
  );
}
