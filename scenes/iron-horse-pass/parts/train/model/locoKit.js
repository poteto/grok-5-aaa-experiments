import { MAT } from './mats.js';
import { xfT, xfAlongY, offsetPoly, polyArea, triangulate, roundPath, sub, norm, len, add, mul, lerp3 } from './geo.js';
import { latheZ, latheX } from './parts.js';
import { K } from '../hero/locoMap.js';
export const TAU = Math.PI * 2;
export const P = (s, y, z) => [-s, y, z];
export const set = (g, id, sub = 0, k = 0, c = 1) => {
  g.m(id, sub);
  Array.isArray(c) ? g.tint(c) : g.tint(c, c, c);
  g.mat[2] = k;
  return g;
};
export const paint = (g, k = K.cast, c = 0.1) => set(g, MAT.PAINT, 1, k, c);
export const iron = (g, k = 0, sub = 0) => set(g, MAT.IRON, sub, k);
export const steel = (g, sub = 1, k = 0) => set(g, MAT.STEEL, sub, k);
export const brass = (g, sub = 1, k = 0) => set(g, MAT.BRASS, sub, k);
export const copper = (g, k = 0) => set(g, MAT.COPPER, 0, k);
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
export function castSlab(g, poly, z0, z1, f, o = {}) {
  let Q = poly.slice();
  if (polyArea(Q) < 0) Q.reverse();
  Q = Q.filter((p, i) => {
    const q = Q[(i + 1) % Q.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5;
  });
  const n = Q.length,
    steps = g.lod === 0 ? o.steps || 3 : g.lod === 1 ? 1 : 0;
  if (!steps) return g.extrude(Q, z0, z1, 0, { crease: 40 });
  f = Math.min(f, (z1 - z0) * (o.back ? 0.45 : 0.9));
  const en = Q.map((a, i) => {
    const b = Q[(i + 1) % n],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy);
    return [dy / l, -dx / l];
  });
  const vn = Q.map((_, i) => {
    const a = en[(i + n - 1) % n],
      b = en[i],
      x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  });
  const crease = Math.cos(((o.crease ?? 40) * Math.PI) / 180);
  const rings = [];
  if (o.back)
    for (let k = steps; k >= 0; k--) {
      const a = ((k / steps) * Math.PI) / 2;
      rings.push([f * (1 - Math.cos(a)), z0 + f * (1 - Math.sin(a)), Math.cos(a), -Math.sin(a)]);
    }
  else rings.push([0, z0, 1, 0]);
  for (let k = 0; k <= steps; k++) {
    const a = ((k / steps) * Math.PI) / 2;
    rings.push([f * (1 - Math.cos(a)), z1 - f * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]);
  }
  const R = rings.map((r) => (r[0] > 1e-6 ? offsetPoly(Q, -r[0]) : Q));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const sm = (k, e) => {
      const a = en[(k + n - 1) % n],
        b = en[k];
      return a[0] * b[0] + a[1] * b[1] > crease ? vn[k] : e;
    };
    const na = sm(i, en[i]),
      nb = sm(j, en[i]),
      base = g.nv;
    rings.forEach((r, k) => {
      const w = Math.abs(r[3]) > 0.1 && Math.abs(r[3]) < 0.99 ? 1 : steps === 1 && k === rings.length - 1 ? 0.5 : 0;
      for (const [q, nn] of [
        [R[k][i], na],
        [R[k][j], nb],
      ])
        g.v([q[0], q[1], r[1]], [nn[0] * r[2], nn[1] * r[2], r[3]], q[0], q[1], w);
    });
    for (let k = 0; k < rings.length - 1; k++) {
      const b = base + k * 2;
      g.quad(b, b + 1, b + 3, b + 2);
    }
  }
  for (const [k, sg] of [
    [rings.length - 1, 1],
    [0, -1],
  ]) {
    if (sg < 0 && o.capBack === false) continue;
    const T = triangulate(R[k]),
      base = g.nv;
    for (const q of R[k]) g.v([q[0], q[1], rings[k][1]], [0, 0, sg], q[0], q[1], 0);
    for (let t = 0; t < T.length; t += 3) g.tri(base + T[t], base + T[t + 1], base + T[t + 2]);
  }
  return g;
}
export function fillet(pts, r, n = 3) {
  const out = [],
    m = pts.length;
  for (let i = 0; i < m; i++) {
    const a = pts[(i + m - 1) % m],
      b = pts[i],
      c = pts[(i + 1) % m],
      rr = Array.isArray(r) ? r[i] : (b[2] ?? r);
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const t = Math.min(rr, la * 0.48, lc * 0.48);
    if (t < 1e-5) {
      out.push([b[0], b[1]]);
      continue;
    }
    const p = [b[0] + ((a[0] - b[0]) / la) * t, b[1] + ((a[1] - b[1]) / la) * t],
      q = [b[0] + ((c[0] - b[0]) / lc) * t, b[1] + ((c[1] - b[1]) / lc) * t];
    for (let k = 0; k <= n; k++) {
      const u = k / n,
        v = 1 - u;
      out.push([v * v * p[0] + 2 * u * v * b[0] + u * u * q[0], v * v * p[1] + 2 * u * v * b[1] + u * u * q[1]]);
    }
  }
  return out;
}
export function loft(g, secs, o = {}) {
  const n = secs.length,
    m = secs[0].length,
    closed = o.closed !== false,
    strips = closed ? m : m - 1;
  const cen = secs.map((S) =>
    mul(
      S.reduce((a, p) => add(a, p), [0, 0, 0]),
      1 / m,
    ),
  );
  const fn = [];
  for (let i = 0; i < n - 1; i++) {
    fn.push([]);
    for (let k = 0; k < strips; k++) {
      const k1 = (k + 1) % m,
        a = secs[i][k],
        b = secs[i][k1],
        c = secs[i + 1][k1],
        d = secs[i + 1][k];
      const u = sub(c, a),
        v = sub(d, b);
      let q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      fn[i].push(norm(q));
    }
  }
  let sgn = 0;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < strips; k++) {
      const d = sub(lerp3(secs[i][k], secs[i][(k + 1) % m], 0.5), cen[i]),
        q = fn[i][k];
      sgn += d[0] * q[0] + d[1] * q[1] + d[2] * q[2];
    }
  if (sgn < 0 !== !!o.flip) for (const r of fn) for (let k = 0; k < strips; k++) r[k] = mul(r[k], -1);
  const F = (i, k) => fn[Math.max(0, Math.min(n - 2, i))][k];
  const hard = o.hard || (() => false);
  for (let k = 0; k < strips; k++) {
    if (o.cls) o.cls(k);
    const k1 = (k + 1) % m,
      base = g.nv;
    for (let i = 0; i < n; i++)
      for (const [e, kk] of [
        [0, k],
        [1, k1],
      ]) {
        let q = add(F(i - 1, k), F(i, k));
        const nb = e ? k + 1 : k - 1,
          nk = closed ? (nb + strips) % strips : nb;
        if (!hard(kk) && nk >= 0 && nk < strips) q = add(q, add(F(i - 1, nk), F(i, nk)));
        g.v(secs[i][kk], norm(q), i / (n - 1), kk / m, o.wear ? o.wear(k) : g.wear);
      }
    for (let i = 0; i < n - 1; i++) {
      const b = base + i * 2;
      g.quad(b, b + 1, b + 3, b + 2);
    }
  }
}
export function nut(g, p, n, r = 0.02, o = {}) {
  if (g.lod > (o.maxLod ?? 0)) return;
  g.push(xfAlongY(n, p));
  const h = r * (o.h ?? 0.9);
  if (o.washer !== false && !g.lod)
    g.lathe(
      [
        [r * 1.35, -0.002, 1],
        [r * 1.35, r * 0.2, 1],
        [r * 0.9, r * 0.2],
      ],
      8,
      { minSeg: 6 },
    );
  g.lathe(
    [
      [r, 0],
      [r, h, 1, 1],
      [r * 0.78, h * 1.18, 1, 1],
      [0, h * 1.18],
    ],
    6,
    { minSeg: 6, crease: 20 },
  );
  if (o.stud && !g.lod)
    g.lathe(
      [
        [r * 0.5, h],
        [r * 0.5, h + r * 0.6, 1],
        [0, h + r * 0.7],
      ],
      6,
      { minSeg: 5 },
    );
  g.pop();
}
export function head(g, p, n, r, h = 0.6, seg = 6) {
  g.push(xfAlongY(n, p));
  const base = g.nv;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    g.v([c * r, -r * 0.1, s * r], [c, 0.45, s]);
  }
  const top = g.v([0, r * h * 1.25, 0], [0, 1, 0]);
  for (let i = 0; i < seg; i++) g.tri(base + i, base + ((i + 1) % seg), top);
  g.pop();
}
export const along = (g, p, d, fn) => {
  g.push(xfAlongY(d, p));
  fn();
  g.pop();
};
export function flange(g, p, d, r, bolts = 6) {
  if (g.lod > 1) return;
  along(g, p, d, () => {
    const R = r * 1.7 + 0.012,
      t = Math.max(0.012, r * 0.35);
    g.lathe(
      [
        [r, -t * 1.6],
        [R, -t, 1],
        [R, t, 1],
        [r, t * 1.6],
      ],
      12,
    );
    if (!g.lod)
      for (let i = 0; i < bolts; i++) {
        const a = (i / bolts) * TAU;
        head(
          g,
          [(Math.cos(a) * (R + r)) / 2, t, (Math.sin(a) * (R + r)) / 2],
          [0, 1, 0],
          Math.max(0.008, r * 0.25),
          1,
          5,
        );
      }
  });
}
export function union(g, p, d, r) {
  if (g.lod) return;
  along(g, p, d, () => {
    g.lathe(
      [
        [r, -r * 1.8],
        [r * 1.25, -r * 1.6, 1],
        [r * 1.25, r * 1.6, 1],
        [r, r * 1.8],
      ],
      8,
    );
    g.lathe(
      [
        [r * 1.2, -r * 0.8],
        [r * 1.65, -r * 0.7, 1],
        [r * 1.65, r * 0.7, 1],
        [r * 1.2, r * 0.8],
      ],
      6,
      { minSeg: 6, crease: 20 },
    );
  });
}
export function run(g, pts, r, o = {}) {
  g.tube(roundPath(pts, o.bend ?? Math.max(0.06, r * 4), g.lod ? 2 : 4), r, o.seg || (r > 0.04 ? 12 : 8), {
    caps: !!o.caps,
  });
  if (o.fit !== false && !g.lod) {
    const m = g.mat.slice(),
      c = g.col.slice();
    for (let i = 0; i < pts.length - 1; i++) {
      const d = sub(pts[i + 1], pts[i]),
        l = len(d);
      if (l < 0.7) continue;
      const k = Math.max(1, Math.round(l / (o.every || 1.6)));
      for (let j = 0; j < k; j++) {
        const q = lerp3(pts[i], pts[i + 1], (j + 0.37 + (0.2 * ((i * 7 + j) % 3)) / 3) / k);
        r > 0.035 ? flange(g, q, d, r) : union(g, q, d, r);
      }
    }
    g.mat = m;
    g.col = c;
  }
}
export function lagged(g, pts, r, o = {}) {
  set(g, MAT.PAINT, 0, K.lagged, 0.3);
  run(g, pts, r, { ...o, fit: false, seg: 12 });
  if (g.lod > 1) return;
  iron(g, K.clamp);
  for (let i = 0; i < pts.length - 1; i++) {
    const d = sub(pts[i + 1], pts[i]),
      l = len(d),
      k = Math.floor((l - 0.2) / 0.45);
    for (let j = 0; j <= k && l > 0.3; j++)
      along(g, lerp3(pts[i], pts[i + 1], (0.1 + (l - 0.2) * (k ? j / k : 0.5)) / l), d, () =>
        g.lathe(
          [
            [r, -0.014],
            [r + 0.006, -0.012, 1],
            [r + 0.006, 0.012, 1],
            [r, 0.014],
          ],
          12,
        ),
      );
  }
}
export function oilCup(g, p, r = 0.03) {
  if (g.lod > 1) return;
  g.at(...p, () => {
    brass(g, 1);
    g.lathe(
      [
        [r * 0.5, -0.01],
        [r * 0.5, r * 0.5, 1],
        [r, r * 0.8, 1],
        [r, r * 1.9, 1],
        [r * 1.15, r * 2.0, 1],
        [r * 1.15, r * 2.3, 1],
        [r * 0.4, r * 2.6],
        [0, r * 2.7],
      ],
      12,
    );
  });
}
export { latheZ, latheX, xfT };
