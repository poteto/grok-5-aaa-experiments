import { V } from '../core.js';
import { NODE, NABD, NLEG, NANT, NPROB } from './skeleton.js';
import { heroBody } from './hero.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix } = V;
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function parseMesh(buf) {
  const [nv, nt] = new Uint32Array(buf, 0, 2);
  return { v: new Float32Array(buf, 8, nv * 3), i: new Uint32Array(buf, 8 + nv * 12, nt * 3) };
}
function wingOf(M, W) {
  const [v0, nv] = W.verts,
    [t0, nt] = W.tris,
    v = M.v.slice(v0 * 3, (v0 + nv) * 3),
    I = new Uint32Array(nt * 3);
  for (let k = 0; k < nt * 3; k++) I[k] = M.i[t0 * 3 + k] - v0;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3,
      b = I[k + 1] * 3,
      c = I[k + 2] * 3;
    if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) < 0) {
      const t = I[k + 1];
      I[k + 1] = I[k + 2];
      I[k + 2] = t;
    }
  }
  return { v, I };
}

function relax({ v, I }) {
  const nv = v.length / 3,
    E = new Set(),
    nx = new Int32Array(nv).fill(-1),
    pv = new Int32Array(nv).fill(-1);
  for (let k = 0; k < I.length; k += 3) for (let j = 0; j < 3; j++) E.add(I[k + j] * nv + I[k + ((j + 1) % 3)]);
  for (const e of E) {
    const a = Math.floor(e / nv),
      b = e % nv;
    if (!E.has(b * nv + a)) {
      nx[a] = b;
      pv[b] = a;
    }
  }
  for (const f of [0.5, -0.53, 0.5, -0.53]) {
    const o = v.slice();
    for (let i = 0; i < nv; i++) {
      if (nx[i] < 0 || pv[i] < 0) continue;
      for (let c = 0; c < 2; c++) v[i * 3 + c] += f * ((o[nx[i] * 3 + c] + o[pv[i] * 3 + c]) / 2 - o[i * 3 + c]);
    }
  }
  return { v, I };
}

function coarsen({ v, I }, cell) {
  const map = new Map(),
    out = [],
    remap = new Uint32Array(v.length / 3);
  for (let k = 0; k < v.length / 3; k++) {
    const key = Math.floor(v[k * 3] / cell) * 4096 + Math.floor(v[k * 3 + 1] / cell);
    let c = map.get(key);
    if (c === undefined) {
      c = out.length / 3;
      map.set(key, c);
      out.push(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    } else if (v[k * 3 + 2] < out[c * 3 + 2]) {
      out[c * 3] = v[k * 3];
      out[c * 3 + 1] = v[k * 3 + 1];
      out[c * 3 + 2] = v[k * 3 + 2];
    }
    remap[k] = c;
  }
  const J = [];
  for (let k = 0; k < I.length; k += 3) {
    const a = remap[I[k]],
      b = remap[I[k + 1]],
      c = remap[I[k + 2]];
    if (a !== b && b !== c && a !== c) J.push(a, b, c);
  }
  return { v: new Float32Array(out), I: new Uint32Array(J) };
}

function mask({ v, I }, rot, piv) {
  const N = 96,
    x0 = -0.2,
    y0 = -1.3,
    s = N / 2.2,
    m = new Float32Array(N * N),
    c = Math.cos(rot),
    sn = Math.sin(rot);
  const P = (k) => {
    const x = v[k * 3] - piv[0],
      y = v[k * 3 + 1] - piv[1];
    return [(piv[0] + x * c - y * sn - x0) * s, (piv[1] + x * sn + y * c - y0) * s];
  };
  for (let k = 0; k < I.length; k += 3) {
    const [a, b, d] = [P(I[k]), P(I[k + 1]), P(I[k + 2])],
      det = (b[1] - d[1]) * (a[0] - d[0]) + (d[0] - b[0]) * (a[1] - d[1]);
    if (Math.abs(det) < 1e-9) continue;
    for (
      let j = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1])));
      j <= Math.min(N - 1, Math.ceil(Math.max(a[1], b[1], d[1])));
      j++
    )
      for (
        let i = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0])));
        i <= Math.min(N - 1, Math.ceil(Math.max(a[0], b[0], d[0])));
        i++
      ) {
        const w0 = ((b[1] - d[1]) * (i - d[0]) + (d[0] - b[0]) * (j - d[1])) / det,
          w1 = ((d[1] - a[1]) * (i - d[0]) + (a[0] - d[0]) * (j - d[1])) / det;
        if (w0 >= -0.01 && w1 >= -0.01 && w0 + w1 <= 1.01) m[j * N + i] = 1;
      }
  }
  return (x, y) => {
    let t = 0;
    const i = Math.round((x - x0) * s),
      j = Math.round((y - y0) * s);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const ii = i + a,
          jj = j + b;
        if (ii >= 0 && jj >= 0 && ii < N && jj < N) t += m[jj * N + ii];
      }
    return t / 9;
  };
}

export function profile(S, x) {
  const { g, front, neck, waist, tail, L } = S;
  let K;
  if (!S._K) {
    const th = (t) => neck + (waist - neck) * t,
      ab = (t) => waist + (tail - waist) * t,
      hd = (t) => front + (neck - front) * t,
      A = L.abd;
    S._K = [
      [hd(0.08), 0.05, 0.06, -0.12],
      [hd(0.22), 0.4, 0.3, -0.1],
      [hd(0.5), 0.58, 0.42, -0.06],
      [hd(0.8), 0.52, 0.42, -0.04],
      [th(0), 0.4, 0.38, 0],
      [th(0.1), 0.95, 0.85, 0.05],
      [th(0.28), 1.25, 1.05, 0.12],
      [th(0.48), 1.3, 1.08, 0.12],
      [th(0.7), 1.15, 0.98, 0.1],
      [th(0.88), 0.88, 0.78, 0.05],
      [th(1), 0.58, 0.52, 0.0],
      [ab(0.12), 0.8 * A, 0.72 * A, -0.04],
      [ab(0.32), 0.94 * A, 0.84 * A, -0.12],
      [ab(0.55), 0.88 * A, 0.78 * A, -0.18],
      [ab(0.78), 0.66 * A, 0.58 * A, -0.22],
      [ab(0.9), 0.46 * A, 0.42 * A, -0.24],
      [ab(0.97), 0.26 * A, 0.24 * A, -0.25],
      [ab(1), 0.06, 0.06, -0.25],
    ];
    if (L.fit) {
      const H = S.hg / g;
      S._K = S._K
        .slice(0, 4)
        .map(([x, a, b, c]) => [x, a * H, b * H, c * H])
        .concat([
          [th(0), 0.6, 0.55, 0],
          [th(0.1), 1.0, 0.88, 0.05],
          [th(0.28), 1.3, 1.05, 0.15],
          [th(0.48), 1.35, 1.08, 0.15],
          [th(0.7), 1.2, 0.98, 0.12],
          [th(0.88), 0.9, 0.74, 0.06],
          [th(1), 0.62, 0.54, 0],
          [ab(0.1), 0.8, 0.72, -0.04],
          [ab(0.25), 0.9, 0.8, -0.1],
          [ab(0.45), 0.84, 0.74, -0.16],
          [ab(0.65), 0.7, 0.62, -0.2],
          [ab(0.82), 0.52, 0.47, -0.23],
          [ab(0.94), 0.32, 0.29, -0.25],
          [ab(1), 0.06, 0.06, -0.25],
        ]);
    }
  }
  K = S._K;
  let i = 1;
  while (i < K.length - 1 && K[i][0] > x) i++;
  const a = K[i - 1],
    b = K[i],
    u = cl((x - a[0]) / (b[0] - a[0])),
    w = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
  return [1, 2, 3].map((k) => (a[k] + (b[k] - a[k]) * w) * g);
}

export const MARKS = [
  [0.18, 1.7, 0.11, 0.17],
  [0.47, 1.5, 0.1, 0.14],
  [0.4, 2.2, 0.12, 0.17],
  [0.76, 1.95, 0.12, 0.16],
  [0.12, 2.3, 0.08, 0.14],
];
function markAt(S, x, an) {
  const t = (S.neck - x) / (S.neck - S.waist),
    a = Math.acos(cl(Math.cos(an), -1, 1));
  let m = 0;
  for (const [mt, ma, l, w] of MARKS) {
    const dt = (t - mt) / l,
      da = (a - ma + dt * 0.12) / w;
    m = Math.max(m, 1 - Math.hypot(dt, da));
  }
  return m;
}

const clump = (x, an) => 0.5 + 0.25 * Math.sin(x * 70 + an * 5 + 1.3) + 0.25 * Math.sin(an * 11 - x * 45);
export const NSEG = 8;

const PLATE = [
  [0, 0.89, 0.7],
  [0.1, 0.95, 0.45],
  [0.3, 1.0, 0.22],
  [0.55, 1.03, 0.1],
  [0.8, 1.05, 0],
  [0.93, 1.05, -0.45],
  [0.985, 1.0, -1.2],
];
const plateAt = (f) => {
  let i = 1;
  while (i < PLATE.length - 1 && PLATE[i][0] < f) i++;
  const a = PLATE[i - 1],
    b = PLATE[i],
    u = cl((f - a[0]) / (b[0] - a[0]));
  return a[1] + (b[1] - a[1]) * u;
};

export function buildMesh(S, wing, M, hi) {
  const D = [],
    I = [];
  let n = 0;
  const vert = (p, nr, uv, c, w, e) => {
    D.push(
      p[0],
      p[1],
      p[2],
      nr[0],
      nr[1],
      nr[2],
      uv[0],
      uv[1],
      c[0],
      c[1],
      c[2],
      c[3] ?? 1,
      w[0],
      w[1],
      w[2],
      w[3],
      e[0],
      e[1],
      e[2],
      e[3],
    );
    return n++;
  };
  const tri = (a, b, c) => I.push(a, b, c);
  const grid = (G, wrap) => {
    for (let i = 0; i < G.length - 1; i++) {
      const m = G[i].length;
      for (let j = 0; j < m - (wrap ? 0 : 1); j++) {
        const k = (j + 1) % m;
        I.push(G[i][j], G[i + 1][j], G[i + 1][k], G[i][j], G[i + 1][k], G[i][k]);
      }
    }
  };
  let seed = 1234 + S.id.length * 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const B = wing.body,
    g = S.g,
    hg = S.hg,
    fit = !!S.L.fit,
    hero = !!S.rig,
    RED = [0.4, 0.075, 0.022];
  const W = [wingOf(M, wing.fore), wingOf(M, wing.hind)].map((w) => (hi && S.id === 'morpho' ? relax(w) : w)),
    spec = [wing.fore, wing.hind];
  const rot = [-S.L.sweep, (hero ? 0 : S.L.sweep * 0.12) + (S.L.tuck || 0)];
  const masks = [0, 1].map((k) => [mask(W[k], 0, spec[k].pivot), mask(W[k], rot[k], spec[k].pivot)]);
  W.forEach((w0, k) => {
    const w = hi ? w0 : coarsen(w0, 0.09),
      { box, rect, pivot } = spec[k],
      c = Math.cos(rot[k]),
      s = Math.sin(rot[k]);
    for (const side of [1, -1]) {
      const base = n,
        dm = wing.damage;
      const mv =
        hi === true && dm?.moves && dm.side === side && dm.part === (k ? 'hind' : 'fore')
          ? new Map(dm.moves.map((m) => [m[0] - spec[k].verts[0], m]))
          : null;
      for (let i = 0; i < w.v.length / 3; i++) {
        const q = mv?.get(i),
          x = q ? q[1] : w.v[i * 3],
          y = q ? q[2] : w.v[i * 3 + 1],
          e = w.v[i * 3 + 2];
        const u = rect[0] + ((rect[2] - rect[0]) * (x - box[0])) / (box[2] - box[0]),
          v = rect[1] + ((rect[3] - rect[1]) * (box[3] - y)) / (box[3] - box[1]);
        const dx = x - pivot[0],
          dy = y - pivot[1];
        const o0 = masks[1 - k][0](x, y),
          o1 = masks[1 - k][1](pivot[0] + dx * c - dy * s, pivot[1] + dx * s + dy * c);
        if (hero) {
          const R = S.rig,
            pull = k ? Math.max(0, R.inner - 0.012) * ss(0, -0.12, y) * (1 - ss(0, 0.3, x - R.inner)) : 0;
          vert([y, 0, side * x], [x - pull, y, 0], [u, v], [o0, o1, e, 1], [0, 0, 0, 0], [k, side, x, y]);
          continue;
        }
        vert([y, 0, side * x], [0, 1, 0], [u, v], [o0, o1, e, 1], [0, 0, 0, 0], [k, side, x, y]);
      }
      for (let i = 0; i < w.I.length; i += 3)
        side > 0
          ? tri(base + w.I[i], base + w.I[i + 1], base + w.I[i + 2])
          : tri(base + w.I[i], base + w.I[i + 2], base + w.I[i + 1]);
    }
  });
  const wingIdx = I.length;
  const pack = () => {
    const f = new Float32Array(D),
      get = (o, k) => {
        const a = new Float32Array(n * k);
        for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) a[i * k + j] = f[i * 20 + o + j];
        return a;
      };
    return {
      geometry: {
        position: get(0, 3),
        normal: get(3, 3),
        uv: get(6, 2),
        color: get(8, 4),
        wind: get(12, 4),
        extra: get(16, 4),
        index: new Uint32Array(I),
      },
      tris: I.length / 3,
      wingTris: wingIdx / 3,
    };
  };
  const segL = (S.waist - S.tail) / (NABD - 1);
  const skin = (x) => {
    if (x > S.neck + g * 0.3) return [NODE.head, NODE.head, 1, 0];
    if (x > S.neck - g * 0.3) return [NODE.head, NODE.thorax, ss(S.neck - g * 0.3, S.neck + g * 0.3, x), 0];
    if (x > S.waist + segL * 0.5) return [0, 0, 1, 0];
    if (x > S.waist) return [0, NODE.abd, (x - S.waist) / (segL * 0.5), 0];
    const f = Math.min(NABD - 1.001, (S.waist - x) / segL),
      i = Math.floor(f);
    return [NODE.abd + i, NODE.abd + i + 1, 1 - (f - i), 0];
  };
  const abL = S.waist - S.tail,
    segF = (x) => (((S.waist - x) / abL) * NSEG) % 1;
  const fold = (c) => 1 - 0.1 * Math.exp(-(((c + 0.35) / 0.16) ** 2));
  const surf = (x, an, m = 1) => {
    const [ry, rz, cy] = profile(S, x),
      c = Math.cos(an),
      s = Math.sin(an);
    if (hi && x < S.waist) m *= fold(c);
    return { p: [x, cy + ry * m * c * (c < 0 ? 0.92 : 1), rz * m * s], n: [0, c, s] };
  };
  const HW = [NODE.head, NODE.head, 1, 0],
    TW = [0, 0, 1, 0];
  const xs = [];
  if (!hero) {
    const nT = hi ? 26 : 8;
    for (let i = 0; i < nT; i++) xs.push([S.front + ((S.waist - S.front) * i) / nT, 1, 0, 1]);
    for (let k = 0; k < NSEG; k++) {
      if (!hi) {
        xs.push([S.waist - (abL * k) / NSEG, 1, 0, 1]);
        continue;
      }
      const depth = [0.4, 0.75, 1, 0.85, 1.05, 0.9, 0.8, 0.55][k] * (fit ? 0.75 : 1);
      for (const [f, m, tilt] of PLATE)
        xs.push([
          S.waist - (abL * (k + f)) / NSEG,
          1 + (m - 1) * depth,
          tilt * depth,
          1 - (1 - ss(-0.1, 0.45, f)) * 0.45 * depth,
        ]);
    }
    xs.push([S.tail, 1, -1, 1]);
    const NC = hi ? 28 : 8;
    grid(
      xs.map(([x, m, tilt, ao]) => {
        const e = 0.004,
          d = (profile(S, x - e)[0] - profile(S, x + e)[0]) / (2 * e),
          row = [],
          w = skin(x);
        for (let j = 0; j <= NC; j++) {
          const an = (j / NC) * 6.2832,
            q = surf(x, an, hi && fit && x < S.neck && x > S.waist ? m * (0.96 + 0.08 * clump(x, an)) : m);
          row.push(
            vert(q.p, norm([d + tilt, q.n[1], q.n[2]]), [(S.front - x) / S.BL, j / NC], [1, 1, 1, ao], w, [
              2,
              q.n[1],
              q.n[2],
              0,
            ]),
          );
        }
        return row;
      }),
    );
  }
  const ell = (c, r, col, part, w, R, Sg, ext = 3.1416) => {
    const G = [];
    for (let i = 0; i <= R; i++) {
      const row = [],
        ph = (i / R) * ext;
      for (let j = 0; j <= Sg; j++) {
        const an = (j / Sg) * 6.2832,
          d = [Math.sin(ph) * Math.cos(an), Math.sin(ph) * Math.sin(an), Math.sign(c[2] || 1) * Math.cos(ph)];
        row.push(
          vert(
            [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]],
            norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]),
            [i / R, j / Sg],
            col,
            w,
            [part, ...d],
          ),
        );
      }
      G.push(row);
    }
    grid(G);
  };
  const rtube = (pts, rad, col, part, w, sides = 6) =>
    grid(
      pts.map((c, i) => {
        const d = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])),
          t1 = norm(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0])),
          t2 = cross(d, t1);
        return Array.from({ length: sides }, (_, j) => {
          const a = (j / sides) * 6.2832,
            o = add(mul(t1, Math.cos(a)), mul(t2, Math.sin(a)));
          return vert(mad(c, o, rad[i]), o, [i / (pts.length - 1), j / sides], col, w, [part, o[1], o[2], 0]);
        });
      }),
      true,
    );
  const ctube = (n0, count, rings, col, part, sides, rest) =>
    grid(
      rings.map(([f, r, z = 0, sx = 0, sy = 0, k = 1]) => {
        const i = Math.min(count - 2, Math.floor(f)),
          t = f - i,
          u = f / (count - 1),
          c = col(u, f);
        return Array.from({ length: sides }, (_, j) => {
          const a = (j / sides) * 6.2832 + 0.4;
          return vert(
            [Math.cos(a) * k + sx, Math.sin(a) * k + sy, z],
            [Math.cos(a), Math.sin(a), 0],
            [u, j / sides],
            c,
            [n0 + i, n0 + i + 1, 1 - t, Math.max(r, 1e-5)],
            [part, u, rest, 0],
          );
        });
      }),
      true,
    );
  const hair = (root, nrm, dir, L, wd, w, part = 7, col = [1, 1, 1, 1]) => {
    const tg = norm(cross(dir, Math.abs(dot(dir, nrm)) < 0.95 ? nrm : [1, 0, 0])),
      v = rnd();
    const h = (o, t) => vert(root, nrm, [t, v], col, w, [part, ...o]);
    const mid = add(mul(dir, L * 0.5), mul(nrm, L * 0.16)),
      tip = mad(mul(dir, L), nrm, -L * 0.02);
    const a = h(mul(tg, wd), 0),
      b = h(mul(tg, -wd), 0),
      c = h(mad(mid, tg, wd * 0.7), 0.5),
      d = h(mad(mid, tg, -wd * 0.7), 0.5),
      e = h(tip, 1);
    I.push(a, b, c, b, d, c, c, d, e);
  };
  if (hero) {
    heroBody(S, B, hi, { vert, tri, grid, ell, rtube, ctube, rnd });
    return pack();
  }
  const hc = S.headC,
    er = hg * 0.55;
  const palpC = fit ? mix(RED, B.thorax, 0.72) : mix(B.belly, B.thorax, 0.6);
  const faceC = fit ? mix(B.thorax, B.belly, 0.3) : mul(mix(B.thorax, B.mark, 0.5), 0.8);
  const H_ = (x, y, z) => [hc[0] + hg * x, hc[1] + hg * y, hg * z];
  for (const s of [1, -1]) {
    const g = hg,
      ec = H_(0.04, 0.03, s * 0.42),
      eR = [er * 0.86, er * 1.04, er * 0.76];
    ell(ec, eR, B.eye, 3, HW, hi ? 14 : 3, hi ? 24 : 6, 2.0);
    const K = [
      [0.0, -0.5, 0.14],
      [0.28, -0.48, 0.16],
      [0.46, -0.32, 0.17],
      [0.55, -0.1, 0.17],
      [0.59, 0.08, 0.18],
      [0.62, 0.2, 0.2],
    ].map(([x, y, z]) => H_(x, y, s * z));
    const KR = [0.1, 0.13, 0.13, 0.1, 0.06, 0.02];
    const along = (u) => {
      const f = cl(u) * (K.length - 1.001),
        i = Math.floor(f),
        t = f - i,
        a = K[Math.max(0, i - 1)],
        b = K[i],
        c = K[i + 1],
        d = K[Math.min(K.length - 1, i + 2)];
      return {
        p: [0, 1, 2].map(
          (k) =>
            0.5 *
            (2 * b[k] +
              (c[k] - a[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t),
        ),
        r: g * (KR[i] + (KR[i + 1] - KR[i]) * t) * (1 - 0.18 * Math.exp(-(((u - 0.78) / 0.04) ** 2))),
      };
    };
    if (hi) {
      const Q = Array.from({ length: 13 }, (_, i) => along(i / 12));
      rtube(
        Q.map((q) => q.p),
        Q.map((q) => q.r * 0.85),
        mul(palpC, 0.6),
        8,
        HW,
        8,
      );
      for (let i = 0; i < 260; i++) {
        const u = 0.1 + 0.85 * rnd(),
          q = along(u),
          tg = norm(sub(along(u + 0.04).p, q.p)),
          o = norm([rnd() - 0.25, rnd() - 0.65, s * (rnd() - 0.2)]);
        const L = g * (0.08 + 0.1 * rnd()) * (1.2 - 0.7 * u);
        hair(mad(q.p, o, q.r * 0.7), o, norm(add(mul(o, 0.8), mul(tg, 0.7))), L, g * (0.014 + 0.01 * rnd()), HW, 10, [
          ...mul(palpC, 0.7 + 0.6 * rnd()),
          0,
        ]);
      }
      const ab = [S.antBase[0], S.antBase[1], s * S.antBase[2]];
      rtube(
        [
          add(ab, [-g * 0.04, -g * 0.14, 0]),
          add(ab, [-g * 0.01, -g * 0.04, 0]),
          add(ab, [0.0, 0.0, 0]),
          add(ab, [g * 0.01, g * 0.03, 0]),
        ],
        [g * 0.11, g * 0.1, g * 0.08, g * 0.04],
        mul(B.leg, 0.6),
        8,
        HW,
        8,
      );
      for (let i = 0; i < 220; i++) {
        const a = rnd() * 6.2832,
          ph = 1.35 + 0.4 * rnd(),
          d = [Math.sin(ph) * Math.cos(a), Math.sin(ph) * Math.sin(a), s * Math.cos(ph)];
        const root = [ec[0] + d[0] * eR[0] * 0.97, ec[1] + d[1] * eR[1] * 0.97, ec[2] + d[2] * eR[2] * 0.97],
          o = norm([d[0], d[1], s * 0.5]);
        hair(
          root,
          o,
          norm(add(o, [(rnd() - 0.6) * 0.6, (rnd() - 0.5) * 0.5, 0])),
          g * (0.1 + 0.1 * rnd()),
          g * 0.016,
          HW,
          10,
          [...mul(faceC, 0.7 + 0.5 * rnd()), 0],
        );
      }
    } else
      rtube(
        [K[0], K[2], K[5]],
        [0.15, 0.15, 0.03].map((k) => k * g),
        palpC,
        8,
        HW,
        3,
      );
  }
  if (hi)
    for (let i = 0; i < 420; i++) {
      const y = (rnd() - 0.45) * 1.0,
        z = (rnd() - 0.5) * 0.5,
        x = 0.52 - 0.45 * y * y - 0.6 * z * z,
        o = norm([1, y * 1.2, z * 1.5]);
      hair(
        H_(x - 0.06, y, z),
        o,
        norm(add(o, [(rnd() - 0.5) * 0.5, 0.25 + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5])),
        hg * (0.12 + 0.14 * rnd()),
        hg * 0.017,
        HW,
        10,
        [...mul(faceC, 0.7 + 0.6 * rnd()), 0],
      );
    }
  const antC = mix(B.leg, [0.02, 0.017, 0.015], 0.85),
    tipC = S.id === 'julia' ? [0.16, 0.06, 0.025] : [0.035, 0.028, 0.022];
  for (let s = 0; s < 2; s++) {
    const r0 = fit ? 0.0014 : 0.0017,
      rings = [],
      last = NANT - 1;
    const prof = (t) =>
      fit
        ? r0 * (1.25 - 0.25 * Math.min(1, t * 8)) + 0.0028 * S.L.club * ss(0.7, 0.96, t) * (1 - ss(0.97, 1, t) * 0.5)
        : r0 * (1.3 - 0.3 * Math.min(1, t * 8)) +
          0.0028 * S.L.club * ss(0.89, 0.94, t) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.965) / 0.037) ** 2));
    const st =
      hi && fit
        ? [0, 0.06, 0.15, 0.3, 0.45, 0.6, 0.7, 0.78, 0.86, 0.92, 0.96, 0.985, 1]
        : hi
          ? [0, 0.06, 0.15, 0.3, 0.45, 0.6, 0.75, 0.86, 0.89, 0.905, 0.92, 0.94, 0.965, 0.98, 0.992, 1]
          : [0, 0.4, 0.88, 0.95, 1];
    for (const t of st) rings.push([t * last, t === 1 ? 0.0008 : prof(t)]);
    ctube(NODE.ant + s * NANT, NANT, rings, (t) => mix(antC, tipC, ss(0.9, 0.95, t)), 4, hi ? 6 : 3, 0);
  }
  const legC = mul(B.leg, 0.75);
  for (const G of S.legs) {
    const r = G.r,
      n0 = NODE.leg + G.i * NLEG;
    if (G.brush) {
      if (hi) {
        const h = [G.hip[0], -g * 0.85, G.side * g * 0.3],
          pts = [
            h,
            add(h, [g * 0.35, -g * 0.3, G.side * g * 0.05]),
            add(h, [g * 0.05, -g * 0.42, 0]),
            add(h, [-g * 0.25, -g * 0.38, 0]),
          ];
        rtube(pts, [r * 1.6, r * 1.8, r * 1.5, r * 0.5], mul(mix(legC, B.thorax, 0.6), 0.6), 8, TW, 6);
      }
      continue;
    }
    if (hi && fit)
      rtube(
        [
          add(G.hip, [0, g * 0.8, -G.side * g * 0.4]),
          add(G.hip, [0, g * 0.35, -G.side * g * 0.18]),
          G.hip,
          add(G.hip, [0, -g * 0.06, G.side * g * 0.03]),
        ],
        [r * 3, r * 2.6, r * 2.0, r * 1.2],
        mix(legC, B.thorax, 0.5),
        8,
        TW,
        6,
      );
    else if (hi)
      rtube(
        [add(G.hip, [0, g * 0.3, -G.side * g * 0.15]), G.hip, add(G.hip, [0, -g * 0.08, G.side * g * 0.05])],
        [r * 2.4, r * 2.0, r * 1.0],
        mix(legC, B.belly, 0.3),
        8,
        TW,
        6,
      );
    if (hi) {
      const kn = (f) => Math.min(Math.abs(f - 2), Math.abs(f - 4)) < 0.08 || (f > 4 && f % 1 > 0.85);
      const jc = (u, f) =>
        kn(f)
          ? mul(legC, 1.6)
          : mul(f < 2 ? mix(legC, fit ? B.thorax : B.belly, fit ? 0.3 : 0.12) : legC, f < 4 ? 1 : 0.85);
      const R2 = [
        [0, 1.7],
        [0.15, 2.2],
        [0.6, 2.3],
        [1.2, 2.0],
        [1.7, 1.5],
        [1.9, 1.35],
        [1.96, 1.9],
        [2, 2.05],
        [2.05, 1.8],
        [2.15, 1.15],
        [3, 1.05],
        [3.85, 1.1],
        [3.95, 1.55],
        [4, 1.6],
        [4.05, 1.2],
      ].map(([f, q]) => [f, r * q]);
      for (let k = 4; k < 9; k++) {
        const q = 1 - (k - 4) * 0.08;
        R2.push([k + 0.12, r * 0.8 * q], [k + 0.8, r * 0.85 * q], [k + 0.93, r * 1.3 * q], [k + 1, r * 0.7 * q]);
      }
      ctube(n0, NLEG, R2, jc, 5, 6, 0);
      for (const c of [1, -1])
        ctube(
          n0,
          NLEG,
          [
            [9, r * 0.45, 0, c * 0.8],
            [10, r * 0.32, 0, c * 2.4],
            [11, r * 0.08, 0, c * 8],
          ],
          () => [0.03, 0.022, 0.016],
          9,
          4,
          0,
        );
      if (!fit)
        for (const c of [1, -1])
          ctube(
            n0,
            NLEG,
            [
              [3.9, r * 0.4, 0, c * 1.5, -1.5],
              [3.9, r * 0.4, 9, c * 4, -6, 0.1],
            ],
            () => mul(legC, 0.6),
            9,
            3,
            0,
          );
      continue;
    }
    ctube(
      n0,
      NLEG,
      [
        [0, r * 2.4],
        [2, r * 1.4],
        [4, r * 1.1],
        [9, r * 0.7],
      ],
      () => legC,
      5,
      3,
      0,
    );
  }
  const pr = [];
  const stepP = hi ? 1 : 4;
  for (let i = 0; i < NPROB; i += stepP) pr.push([i, 0.0025 * (1 - (0.6 * i) / (NPROB - 1))]);
  if (!hi) pr.push([NPROB - 1, 0.001]);
  ctube(NODE.prob, NPROB, pr, (t) => mix([0.04, 0.028, 0.02], [0.025, 0.018, 0.014], t), 6, hi ? 5 : 3, 0);
  if (hi) {
    const count = Math.round(6500 * S.L.fur),
      ah = fit ? 0.8 : 1,
      tuft = fit;
    const tint = (x, an) => {
      if (fit && x < S.neck && x > S.waist && markAt(S, x, an) > rnd() * 0.5)
        return [...mul(RED, 0.5 + 0.4 * rnd()), 0];
    };
    for (let i = 0; i < count; i++) {
      const q = rnd();
      let x,
        L,
        lift,
        back = -1;
      if (q < 0.1) {
        x = S.front + (S.neck - S.front) * (0.05 + 0.95 * rnd());
        L = 0.3;
        lift = 0.8;
        back = 0.1;
      } else if (q < 0.72) {
        const t = rnd();
        x = S.neck + (S.waist - S.neck) * t;
        L = 0.38 + 0.3 * t;
        lift = 0.4 - 0.2 * t;
        back = -0.8 - 0.5 * t;
      } else {
        const t = Math.pow(rnd(), 1.3) * 0.97;
        x = S.waist + (S.tail - S.waist) * t;
        L = (0.34 - 0.16 * t) * ah;
        lift = 0.27;
      }
      const an = rnd() * 6.2832;
      if (q >= 0.72) {
        L *= (0.3 - 0.14 * ((S.waist - x) / abL)) / (0.34 - 0.16 * ((S.waist - x) / abL));
        lift = 0.2;
        const k = Math.min(NSEG - 1, Math.floor(((S.waist - x) / abL) * NSEG)),
          f = 0.35 + 0.6 * rnd();
        x = S.waist - (abL * (k + f)) / NSEG;
        const sf = surf(x, an, plateAt(f) * 0.97),
          lf = lift * (0.5 + rnd());
        hair(
          sf.p,
          sf.n,
          norm([-1, sf.n[1] * lf + (rnd() - 0.5) * 0.2, sf.n[2] * lf + (rnd() - 0.5) * 0.2]),
          Math.min(g * L * S.L.fur, (abL / NSEG) * 0.9) * (0.6 + 0.7 * rnd()),
          g * (0.018 + 0.014 * rnd()),
          skin(x),
          7,
        );
        continue;
      }
      const sf = surf(x, an, 0.9);
      if (q < 0.1 && Math.abs(sf.n[2]) > 0.55) continue;
      const cl_ = Math.sin(x * 260 + an * 5) * 0.18 + Math.sin(an * 9 - x * 140) * 0.12;
      const cp = tuft ? clump(x, an) : 0.5,
        lf = lift * (0.6 + 0.8 * rnd()) * (fit && q >= 0.1 && q < 0.72 ? 1.1 + 0.5 * cp : 1);
      const dir = norm([
        back + (rnd() - 0.5) * 0.4,
        sf.n[1] * lf - sf.n[2] * cl_ + (rnd() - 0.5) * 0.25,
        sf.n[2] * lf + sf.n[1] * cl_ + (rnd() - 0.5) * 0.25,
      ]);
      hair(
        sf.p,
        sf.n,
        dir,
        g * L * S.L.fur * (0.55 + 0.8 * rnd()) * (0.8 + 0.4 * cp),
        g * (0.016 + 0.014 * rnd()) * (fit ? 1.3 : 1),
        skin(x),
        7,
        tint(x, an),
      );
    }
    for (let i = 0; i < 900; i++) {
      const x = S.neck + (S.tail - S.neck) * (0.05 + 0.85 * rnd() * (fit ? 1 : 0.6)),
        an = rnd() * 6.2832,
        sf = surf(x, an, 0.9);
      const ab = x < S.waist,
        lf = (ab ? 0.35 : 0.55) * (0.5 + rnd());
      hair(
        sf.p,
        sf.n,
        norm([-1, sf.n[1] * lf + (rnd() - 0.5) * 0.4, sf.n[2] * lf + (rnd() - 0.5) * 0.4]),
        g * (ab ? (0.2 + 0.18 * rnd()) * ah : 0.45 + 0.3 * rnd()) * S.L.fur,
        g * 0.016,
        skin(x),
        7,
        tint(x, an),
      );
    }
    for (let i = 0; i < 1100; i++) {
      const t = rnd() * 0.22,
        x = S.neck + (S.waist - S.neck) * t,
        an = rnd() * 6.2832,
        sf = surf(x, an, 0.92);
      const nr = norm([0.8 - t * 3, sf.n[1], sf.n[2]]);
      hair(
        sf.p,
        nr,
        norm(add(nr, [-0.5 + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5])),
        g * (0.25 + 0.25 * rnd()) * S.L.fur,
        g * 0.02,
        TW,
        7,
        tint(x, an),
      );
    }
    for (let i = 0; i < (tuft ? 260 : 90); i++) {
      const s = i & 1 ? 1 : -1,
        x = S.waist + (S.neck - S.waist) * (0.1 + rnd() * 0.5),
        sf = surf(x, s * (0.7 + rnd() * 0.6), 0.85);
      hair(
        sf.p,
        sf.n,
        norm([-1, (rnd() - 0.2) * 0.2, s * (0.15 + 0.25 * rnd())]),
        g * (0.3 + 0.3 * rnd()) * S.L.fur * (tuft ? 1.3 : 1),
        g * 0.014 * (tuft ? 1.4 : 1),
        TW,
      );
    }
  }
  return pack();
}
