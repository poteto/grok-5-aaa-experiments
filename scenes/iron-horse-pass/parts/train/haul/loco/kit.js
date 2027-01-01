//
import { MAT } from '../../model/mats.js';
import {
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  roundPath,
  sagPath,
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
  clamp,
} from '../../model/geo.js';
import { latheX, latheZ, hull2 } from '../../model/parts.js';
import { castSlab, fillet, loft, nut, head, along, rng, TAU } from '../../model/locoKit.js';
import { Q } from './map.js';
export {
  MAT,
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  roundPath,
  sagPath,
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
  clamp,
  latheX,
  latheZ,
  hull2,
  castSlab,
  fillet,
  loft,
  nut,
  head,
  along,
  rng,
  TAU,
  Q,
};

const BASE = {
  steel: [MAT.STEEL, 1],
  rung: [MAT.STEEL, 1],
  tool: [MAT.STEEL, 3],
  burnt: [MAT.STEEL, 3],
  brass: [MAT.BRASS, 1],
  lube: [MAT.BRASS, 1],
  copper: [MAT.COPPER, 0],
  coal: [MAT.COAL, 0],
  bed: [MAT.COAL, 0],
  rubber: [MAT.RUBBER, 0],
  soot: [MAT.SOOT, 0],
  galv: [MAT.GALV, 0],
  iron: [MAT.IRON, 0],
  graph: [MAT.SMOKEBOX, 0],
  red: [MAT.PAINT, 2],
};
const TINT = { wood: 90, handle: 150, flag: 200, gold: 180, red: 90, water: 10 };
let seed = 3;
/*                                                        */
export function M(g, k, c, s) {
  const [id, sb] = BASE[k] || [MAT.PLATE, 0];
  g.mat[0] = id;
  g.mat[1] = sb;
  g.mat[2] = Q[k];
  seed = (seed * 73 + 41) & 255;
  g.mat[3] = s ?? seed;
  const d = id === MAT.PLATE || id === MAT.PAINT ? (TINT[k] ?? 28) / 255 : 1;
  const t = c === undefined ? [d, d, d] : Array.isArray(c) ? c : [c, c, c];
  g.col[0] = t[0] * 255;
  g.col[1] = t[1] * 255;
  g.col[2] = t[2] * 255;
  return g;
}
export const reseed = (n) => {
  seed = n;
};
export const X = (s) => -s;
export const P = (s, y, z) => [-s, y, z];
export const hex = { minSeg: 6, crease: 20 };
/*                            */
export const B = (g, a, b, y0, y1, z0, z1, bev = 0.008, o) =>
  g.boxMM([-b, y0, Math.min(z0, z1)], [-a, y1, Math.max(z0, z1)], bev, o);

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
/*                                                                             */
export function surf(g, nu, nv, f, out, o = {}) {
  const p = f(0.5, 0.5),
    n = cross(sub(f(0.51, 0.5), f(0.49, 0.5)), sub(f(0.5, 0.51), f(0.5, 0.49)));
  const d = typeof out === 'function' ? out(p) : out,
    base = g.nv;
  g.grid(nu, nv, f, { flip: dot(n, d) < 0, uv: o.uv || ((u, v, q) => [q[0] + q[2], q[1]]), wear: o.wear });
  if (o.ao)
    for (let j = 0, i = base; j <= nv; j++)
      for (let k = 0; k <= nu; k++, i++)
        g.C[i * 4 + 3] = clamp(o.ao(k / nu, j / nv, [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]), 0, 1) * 255;
  return base;
}
/*                  */
export function both(g, a, b, c, d, n) {
  g.face(a, b, c, d, n);
  g.face(a, b, c, d, mul(n, -1));
}

export function collar(g, p, d, r, w = 0.02, t = 0.008, n = 12) {
  along(g, p, d, () =>
    g.lathe(
      [
        [r - 0.004, -w],
        [r + t, -w + 0.004, 1, 1],
        [r + t, w - 0.004, 1, 1],
        [r - 0.004, w],
      ],
      n,
    ),
  );
}
export function flange(g, p, d, r, bolts = 6) {
  if (g.lod > 1) return;
  const R = r * 1.6 + 0.012,
    t = Math.max(0.012, r * 0.32);
  along(g, p, d, () => {
    g.lathe(
      [
        [r, -t * 1.8],
        [R, -t, 1],
        [R, t, 1, 1],
        [r, t * 1.8],
      ],
      14,
    );
    if (!g.lod)
      for (let i = 0; i < bolts; i++) {
        const a = ((i + 0.5) / bolts) * TAU,
          q = (R + r) / 2;
        head(g, [Math.cos(a) * q, t, Math.sin(a) * q], [0, 1, 0], Math.max(0.009, r * 0.22), 1, 5);
      }
  });
}
export function union(g, p, d, r) {
  if (g.lod) return;
  along(g, p, d, () => {
    g.lathe(
      [
        [r, -r * 1.8],
        [r * 1.3, -r * 1.6, 1],
        [r * 1.3, r * 1.6, 1],
        [r, r * 1.8],
      ],
      8,
    );
    g.lathe(
      [
        [r * 1.2, -r * 0.8],
        [r * 1.7, -r * 0.7, 1],
        [r * 1.7, r * 0.7, 1],
        [r * 1.2, r * 0.8],
      ],
      6,
      hex,
    );
  });
}
export function wheel(g, p, d, r, k = 'iron', stem = 0.08) {
  along(g, p, d, () => {
    M(g, 'steel');
    g.cyl(Math.max(0.01, r * 0.1), -stem, 0.01, 6);
    M(g, k);
    const t = Math.max(0.01, r * 0.11);
    g.lathe(
      [
        [r - t, -t * 0.6],
        [r, -t, 1],
        [r + t * 0.7, 0],
        [r, t, 1],
        [r - t, t * 0.6],
        [r - t * 1.2, 0],
        [r - t, -t * 0.6],
      ],
      r > 0.15 ? 24 : 16,
      { crease: 80 },
    );
    const n = r > 0.15 ? 5 : 4;
    for (let i = 0; i < n; i++) g.with(xfRY((i / n) * TAU + 0.3), () => g.box([r / 2, 0, 0], [r, t, t * 1.3], 0));
    g.cyl(r * 0.22, -t * 1.3, t * 1.5, 8);
  });
}
export function globe(g, p, d, r, wd, k = 'red') {
  M(g, 'brass');
  along(g, p, d, () =>
    g.lathe(
      [
        [r * 0.6, -r * 1.6],
        [r * 0.95, -r * 1.5, 1],
        [r * 0.95, -r, 1],
        [r * 0.7, -r * 0.9],
        [r * 1.15, 0],
        [r * 0.7, r * 0.9],
        [r * 0.95, r, 1],
        [r * 0.95, r * 1.5, 1],
        [r * 0.6, r * 1.6],
      ],
      12,
      { crease: 70 },
    ),
  );
  along(g, p, wd, () => {
    g.cyl(r * 0.6, 0, r * 1.6, 8);
    g.cyl(r * 0.8, r * 1.4, r * 1.9, 6, hex);
  });
  wheel(g, madd(p, wd, r * 3.2), wd, r * 1.9, k, r * 1.5);
}
/*                                */
export function hose(g, pts, r, o = {}) {
  const path = spline(pts, g.lod ? 3 : 8);
  let L = 0;
  for (let i = 1; i < path.length; i++) L += len(sub(path[i], path[i - 1]));
  M(g, 'rubber');
  if (g.lod || o.plain) {
    g.tube(path, r, 8, { caps: false });
  } else {
    const n = Math.max(8, Math.round(L / 0.018)),
      out = [];
    let acc = 0,
      i = 0;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * L;
      while (i < path.length - 2 && acc + len(sub(path[i + 1], path[i])) < t) acc += len(sub(path[++i], path[i - 1]));
      out.push(lerp3(path[i], path[i + 1], clamp((t - acc) / (len(sub(path[i + 1], path[i])) || 1), 0, 1)));
    }
    g.tube(out, (t) => r * (1 + 0.07 * Math.sin(((t * L) / 0.054) * TAU)), 10, { caps: false });
  }
  if (g.lod < 2 && o.ends !== false)
    for (const [a, b] of [
      [path[0], path[1]],
      [path[path.length - 1], path[path.length - 2]],
    ]) {
      M(g, o.end || 'brass');
      collar(g, madd(a, norm(sub(b, a)), r), sub(b, a), r, r * 0.9, r * 0.25);
    }
  return path;
}
