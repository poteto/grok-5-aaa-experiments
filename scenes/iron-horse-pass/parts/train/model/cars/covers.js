import { readSections } from '../../hero/kit.js';
import { META } from '../../hero/freightMeta.js';
import { MAT } from '../mats.js';
import { M, bx, rng, TAU } from './kit.js';
const SEC = await readSections('train-freight-mesh.bin').catch(() => null);
export const haveCovers = !!SEC;
const cache = {};
export function decode(m) {
  if (cache[m.name]) return cache[m.name];
  const L = SEC(m.sec, Uint16Array),
    D = SEC(m.sec + 1, Int16Array),
    A = SEC(m.sec + 2, Uint8Array),
    { nu, nv } = m,
    n = nu * nv;
  const P = new Float32Array(n * 3),
    Q = new Int32Array(n * 3),
    N = new Float32Array(n * 3);
  for (let o = 0; o < n; o++)
    for (let c = 0; c < 3; c++) {
      Q[o * 3 + c] = D[c * n + o] + (o % nu ? Q[(o - 1) * 3 + c] : o ? Q[(o - nu) * 3 + c] : 0);
      P[o * 3 + c] = Q[o * 3 + c] / 2000;
    }
  const U = Array.from(L.subarray(0, nu), (i) => i / (m.gn[0] - 1)),
    V = Array.from(L.subarray(nu), (j) => j / (m.gn[1] - 1));
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = (j * nu + Math.max(0, i - 1)) * 3,
        b = (j * nu + Math.min(nu - 1, i + 1)) * 3,
        c = (Math.max(0, j - 1) * nu + i) * 3,
        d = (Math.min(nv - 1, j + 1) * nu + i) * 3,
        k = (j * nu + i) * 3;
      const ex = P[b] - P[a],
        ey = P[b + 1] - P[a + 1],
        ez = P[b + 2] - P[a + 2],
        fx = P[d] - P[c],
        fy = P[d + 1] - P[c + 1],
        fz = P[d + 2] - P[c + 2];
      const x = fy * ez - fz * ey,
        y = fz * ex - fx * ez,
        z = fx * ey - fy * ex,
        l = Math.hypot(x, y, z) || 1;
      N[k] = x / l;
      N[k + 1] = y / l;
      N[k + 2] = z / l;
    }
  return (cache[m.name] = { P, N, U, V, A, n });
}
const pick = (n, s, keep = []) => {
  const o = [];
  for (let f = 0; f < n - 1; f += s) o.push(Math.round(f));
  if (o.length > 1 && n - 1 - o[o.length - 1] < s / 2) o.pop();
  o.push(n - 1);
  return keep.length ? [...new Set([...o, ...keep])].sort((a, b) => a - b) : o;
};
const rope = (g, c = 1) => {
  g.m(MAT.CLOTH, 5, 3).tint(c * 0.42, c * 0.38, c * 0.34);
  g.a2 = [0, 0];
  g.mat[2] = 0;
  g.col[3] = 255;
};
export function anchor(g, a) {
  if (g.lod > 1) return;
  g.a2 = [0, 0];
  g.mat[2] = 0;
  g.col[3] = 255;
  M.iron(g, 1, [0.8, 0.75, 0.7]);
  if (Math.abs(a[2]) > 1.4) {
    const s = Math.sign(a[2]);
    bx(g, a[0] - 0.04, a[1] - 0.01, s > 0 ? 1.425 : -1.445, a[0] + 0.04, a[1] + 0.05, s > 0 ? 1.445 : -1.425, 0);
    if (!g.lod)
      g.tube(
        Array.from({ length: 10 }, (_, k) => {
          const t = (k / 10) * TAU;
          return [a[0] + Math.cos(t) * 0.035, a[1] + Math.sin(t) * 0.035, a[2] - s * 0.012];
        }),
        0.008,
        4,
        { closed: true },
      );
  } else if (!g.lod) {
    bx(g, a[0] - 0.05, 1.27, a[2] - 0.025, a[0] + 0.05, 1.3, a[2] + 0.025, 0.005);
    bx(g, a[0] - 0.08, 1.3, a[2] - 0.012, a[0] + 0.08, 1.315, a[2] + 0.012, 0);
  }
}
function knot(g, p, r, R) {
  if (g.lod) return;
  const ph = R() * 6;
  g.tube(
    Array.from({ length: 13 }, (_, k) => {
      const t = (k / 12) * TAU * 2.5 + ph;
      return [p[0] + Math.cos(t) * r * 1.7, p[1] + (k / 12 - 0.5) * r * 4, p[2] + Math.sin(t) * r * 1.7];
    }),
    r * 0.85,
    4,
    { caps: false },
  );
}
export function lash(g, p, a, R, r = 0.011) {
  anchor(g, a);
  rope(g);
  const rr = g.lod ? r * 1.5 : r;
  g.tube([p, a], rr, g.lod ? 3 : 5, { minSeg: 3, caps: false });
  if (!g.lod)
    knot(g, [p[0] + (a[0] - p[0]) * 0.15, p[1] + (a[1] - p[1]) * 0.15, p[2] + (a[2] - p[2]) * 0.15], rr * 0.9, R);
}
export function covers(g, car) {
  if (!SEC) return;
  const lod = g.lod;
  META.sheets.forEach((m, id) => {
    if (m.car !== car || !m.nu) return;
    const { P, N, U, V, A, n } = decode(m),
      st = [1, 2, 5][lod];
    const fw = m.free ? m.free[0] - 1 : -1,
      fh = m.free ? m.nv - m.free[1] : 1e9,
      I = pick(m.nu, st, m.free ? [fw] : []),
      J = pick(m.nv, st, m.free ? [fh] : []),
      [rx, ry, rw, rh] = m.rect;
    const emit = (i, j, back, off = 0, push) => {
      const o = j * m.nu + i,
        k = o * 3,
        sl = lod < 2 ? A[o] : 0;
      g.col[0] = A[n + o];
      g.col[1] = A[2 * n + o];
      g.col[2] = A[3 * n + o];
      g.col[3] = sl;
      g.mat[2] = sl > 2 ? 255 : 0;
      g.a2 = [U[i] * m.Lu, V[j] * m.Lv];
      const sg = back ? -1 : 1;
      let p = [P[k] - N[k] * off, P[k + 1] - N[k + 1] * off, P[k + 2] - N[k + 2] * off];
      if (push) p = [p[0] + push[0], p[1] + push[1], p[2] + push[2]];
      return g.v(p, push ? push : [N[k] * sg, N[k + 1] * sg, N[k + 2] * sg], rx + U[i] * rw, ry + V[j] * rh, 0);
    };
    const W = I.length,
      H = J.length;
    g.m(MAT.CLOTH, 7, id);
    let b = g.nv;
    for (const j of J) for (const i of I) emit(i, j, false);
    for (let j = 0; j < H - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        if (I[i] < fw && J[j] >= fh) continue;
        const k = b + j * W + i;
        g.quad(k, k + W, k + W + 1, k + 1);
      }
    if (lod < 2) {
      g.m(MAT.CLOTH, 8, id);
      b = g.nv;
      for (const j of J) for (const i of I) emit(i, j, true, 0.002);
      for (let j = 0; j < H - 1; j++)
        for (let i = 0; i < W - 1; i++) {
          if (I[i] < fw && J[j] >= fh) continue;
          const k = b + j * W + i;
          g.quad(k, k + W, k + W + 1, k + 1);
        }
    }
    if (lod === 0) {
      g.m(MAT.CLOTH, 7, id);
      const rim = (list, inner) => {
        let prev = -1;
        for (let q = 0; q < list.length; q++) {
          const [i, j] = list[q],
            [i2, j2] = inner(i, j),
            o = (j * m.nu + i) * 3,
            o2 = (j2 * m.nu + i2) * 3;
          let d = [P[o] - P[o2], P[o + 1] - P[o2 + 1], P[o + 2] - P[o2 + 2]];
          const l = Math.hypot(...d) || 1;
          d = d.map((v) => (v / l) * 0.001);
          const a = emit(i, j, false, 0.001, d),
            c = emit(i, j, false, 0, d),
            e = emit(i, j, false, 0.0025, d);
          for (const [v, s] of [
            [c, 0.7],
            [e, -0.7],
          ]) {
            const q = [0, 1, 2].map((t) => d[t] * 700 + N[o + t] * s),
              ql = Math.hypot(...q) || 1;
            for (let t = 0; t < 3; t++) g.N[v * 3 + t] = q[t] / ql;
          }
          if (prev >= 0) {
            g.quad(prev + 1, c, a, prev);
            g.quad(prev, a, e, prev + 2);
          }
          prev = a;
        }
      };
      rim(
        I.map((i) => [i, 0]),
        (i, j) => [i, 1],
      );
      rim(
        I.filter((i) => i >= fw).map((i) => [i, m.nv - 1]),
        (i, j) => [i, j - 1],
      );
      rim(
        J.filter((j) => j <= fh).map((j) => [0, j]),
        (i, j) => [1, j],
      );
      rim(
        J.map((j) => [m.nu - 1, j]),
        (i, j) => [i - 1, j],
      );
    }
    g.a2 = [0, 0];
    g.mat[2] = 0;
    g.col = [255, 255, 255, 255];
    if (lod === 2) return;
    const R = rng(id * 19 + 3);
    for (const [o, x, y, z] of m.ties) lash(g, [P[o * 3], P[o * 3 + 1], P[o * 3 + 2]], [x, y, z], R);
    m.ropes.forEach((r) => {
      const cx = (r[0][0] + r[r.length - 1][0]) / 2,
        cz = (r[0][2] + r[r.length - 1][2]) / 2,
        lift = lod ? 0.03 : 0.01;
      const pts = r.map((p, q) => {
        if (q === 0 || q === r.length - 1) return p;
        const d = [p[0] - cx, p[1] - 1.6, p[2] - cz],
          l = Math.hypot(...d) || 1;
        return p.map((v, c) => v + (d[c] / l) * lift);
      });
      anchor(g, r[0]);
      anchor(g, r[r.length - 1]);
      rope(g, 0.95);
      g.tube(pts, lod ? 0.022 : 0.015, lod ? 3 : 6, { minSeg: 3, caps: false });
      if (!lod) {
        {
          const a = pts[0],
            c = pts[1],
            h = a.map(
              (v, t) => v + (c[t] - v) * Math.min(0.5, 0.25 / Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])),
            );
          knot(g, h, 0.012, R);
        }
      }
    });
  });
  g.a2 = [0, 0];
  g.mat[2] = 0;
  g.col = [255, 255, 255, 255];
}
