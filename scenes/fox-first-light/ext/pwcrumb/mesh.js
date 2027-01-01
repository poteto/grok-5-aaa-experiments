import { rng, ss, clamp, mix, vnoise } from './util.js';

export const SHAPES = 12;

function ico(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ];
  let I = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2,
    3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  const nz = (v) => {
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  V = V.map(nz);
  for (let s = 0; s < sub; s++) {
    const m = new Map(),
      J = [];
    const mid = (a, b) => {
      const k = Math.min(a, b) * 99999 + Math.max(a, b);
      if (!m.has(k)) {
        m.set(k, V.length);
        V.push(nz(V[a].map((x, i) => x + V[b][i])));
      }
      return m.get(k);
    };
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [I[i], I[i + 1], I[i + 2]],
        d = mid(a, b),
        e = mid(b, c),
        f = mid(c, a);
      J.push(a, d, f, d, b, e, f, e, c, d, e, f);
    }
    I = J;
  }
  return { V, I };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return mix(b, a, h) - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);

function shapeFn(s) {
  const R = rng(211 + s * 29);
  const ax = R.r(1.1, 1.55),
    az = R.r(0.7, 0.95),
    top = R.r(0.62, 0.85);
  const ph = [R() * 6.28, R() * 6.28, R() * 6.28],
    am = [R.r(0.08, 0.18), R.r(0.08, 0.16), R.r(0.05, 0.1)];
  const outline = (a) =>
    1 + am[0] * Math.cos(a + ph[0]) + am[1] * Math.cos(2 * a + ph[1]) + am[2] * Math.cos(3 * a + ph[2]);
  const L = [[R.r(-0.2, 0.2), R.r(-0.15, 0.15), R.r(0.62, 0.78), 1]];
  const nl = 3 + (s % 3);
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * 6.283 + R.r(-0.5, 0.5),
      o = R.r(0.35, 0.55);
    L.push([Math.cos(a) * o, Math.sin(a) * o, R.r(0.4, 0.55), R.r(0.6, 1.0)]);
  }
  const ca = R() * 6.28,
    cut = [Math.cos(ca), Math.sin(ca), R.r(0.1, 0.35), R.r(1.3, 2.0)];
  const tilt = [R.r(-0.25, 0.25), R.r(-0.25, 0.25)];
  const hgt = (x, z) => {
    let h = 0.6 * Math.sqrt(Math.max(0, 1 - (x * x + z * z)));
    for (const [cx, cz, r, k] of L) {
      const q = 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
      if (q > -0.3) h = smax(h, k * Math.pow(Math.max(q, 0) + 0.02, 0.4) - (q < 0 ? -q : 0), 0.14);
    }
    h *= 1 + tilt[0] * x + tilt[1] * z;
    const rr = Math.hypot(x, z);
    return Math.max(h, 0) * Math.sqrt(Math.max(0, 1 - rr ** 4));
  };
  return (d) => {
    const u = Math.acos(clamp(d[1], -1, 1)) / Math.PI,
      a = Math.atan2(d[2], d[0]);
    const o = outline(a);
    const body = 0.7;
    let rr, y, h;
    if (u <= body) {
      const t = u / body;
      rr = 0.96 * (0.25 * t + 0.75 * Math.sin(t * 1.5708));
      h = hgt(Math.cos(a) * rr, Math.sin(a) * rr);
      y = h * top - 0.02;
    } else {
      const t = (u - body) / (1 - body),
        h0 = hgt(Math.cos(a) * 0.96, Math.sin(a) * 0.96);
      rr = 0.96 + 0.3 * Math.sin(Math.min(t / 0.6, 1) * 1.5708) - 1.2 * ss(0.6, 1, t);
      y = h0 * top - 0.02 - 0.4 * Math.min(t / 0.6, 1) ** 1.2 - 0.3 * ss(0.6, 1, t);
      h = h0 * (1 - Math.min(t / 0.3, 1));
    }
    return [Math.cos(a) * rr * o * ax, y, Math.sin(a) * rr * o * az, clamp(y / top, 0, 1)];
  };
}

export function buildMeshes() {
  const fns = Array.from({ length: SHAPES }, (_, s) => shapeFn(s));
  const levels = [1, 2].map(ico),
    total = levels.reduce((a, l) => a + l.V.length, 0) * SHAPES * 8;
  const out = new Float32Array(total);
  let o = 0;
  const info = [];
  for (const { V, I } of levels) {
    info.push({ nv: V.length, off: o / 4, I });
    for (const fn of fns) {
      const P = V.map(fn),
        N = V.map(() => [0, 0, 0]);
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [P[I[i]], P[I[i + 1]], P[I[i + 2]]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) N[I[i + k]][q] += n[q];
      }
      P.forEach((p, i) => {
        const n = nrm(N[i]);
        out.set([p[0], p[1], p[2], p[3], n[0], n[1], n[2], 0], o);
        o += 8;
      });
    }
  }
  return { data: out, info };
}
export const MESH_ROWS = (42 + 162) * SHAPES * 2;

export const GRID = [
  [12, 4],
  [24, 9],
];
export const GSHAPES = 16;
export const gverts = ([s, r]) => 1 + s * r;
export const GRID_ROWS = GRID.reduce((a, g) => a + gverts(g), 0) * GSHAPES * 2;

function heap(s) {
  const R = rng(977 + s * 41),
    kind = s % 4;
  const ax = [1.1, 1.35, 1.2, 1.0][kind] * R.r(0.92, 1.12),
    az = [0.9, 0.78, 0.88, 0.95][kind] * R.r(0.92, 1.08);
  const top = [0.64, 0.57, 0.53, 0.64][kind] * R.r(0.9, 1.1);
  const a0 = R() * 6.283,
    o0 = R.r(0.1, 0.3);
  const L = [[Math.cos(a0) * o0, Math.sin(a0) * o0, R.r(0.68, 0.8), 1]];
  const nl = [2, 2, 4, 3][kind];
  for (let i = 0; i < nl; i++) {
    const a = a0 + ((i + 1) / (nl + 1)) * 6.283 + R.r(-0.6, 0.6),
      o = R.r(0.35, 0.58);
    L.push([Math.cos(a) * o, Math.sin(a) * o, R.r(0.42, 0.62), R.r(0.55, 0.88)]);
  }
  const ph = [R() * 6.28, R() * 6.28, R() * 6.28, R() * 6.28];
  const outline = (a) =>
    1 +
    0.1 * Math.cos(a + ph[0]) +
    0.1 * Math.cos(2 * a + ph[1]) +
    0.08 * Math.cos(3 * a + ph[2]) +
    0.04 * Math.cos(5 * a + ph[3]);
  const tilt = [R.r(-0.3, 0.3), R.r(-0.3, 0.3)];
  const H = (x, z) => {
    const rr = Math.hypot(x, z);
    let h = 0.68 * Math.pow(Math.max(0, 1 - rr * rr), 0.7);
    for (const [cx, cz, r, k] of L) {
      const q = ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
      h = smax(h, k * (1 - q * 0.75) - 0.12 * q * q, 0.35);
    }
    h *= 1 + tilt[0] * x + tilt[1] * z;
    h += 0.06 * (vnoise(x * 2.6 + s * 7.1, z * 2.6, 5) - 0.5);
    return Math.max(h, 0) * Math.pow(Math.max(0, 1 - rr ** 3), 0.75);
  };
  let mx = 0;
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) mx = Math.max(mx, H(i / 10, j / 10));
  return (t, a) => {
    const o = outline(a),
      ca = Math.cos(a),
      sa = Math.sin(a);
    const b = Math.min(t / 0.85, 1);
    const rr = t < 0.85 ? 0.98 * (0.6 * Math.sin(b * 1.5708) + 0.4 * b) : 0.98 + (0.2 * (t - 0.85)) / 0.15;
    const q = Math.min(rr, 0.98),
      h = Math.min(H(ca * q, sa * q) / mx, 1.05);
    const y = h * top - 0.04 - (t > 0.85 ? (0.5 * (t - 0.85)) / 0.15 : 0);
    return [ca * rr * o * ax, y, sa * rr * o * az, clamp(y / top, 0, 1), 0];
  };
}

export function buildGrid() {
  const fns = Array.from({ length: GSHAPES }, (_, s) => heap(s));
  const out = new Float32Array(GRID_ROWS * 4),
    info = [];
  let o = 0;
  for (const g of GRID) {
    const [ns, nr] = g,
      nv = gverts(g),
      I = [],
      UV = [[0, 0]];
    for (let j = 1; j <= nr; j++)
      for (let i = 0; i < ns; i++) UV.push([j === nr ? 1 : (j / (nr - 1)) * 0.85, ((i + (j % 2) * 0.5) / ns) * 6.2832]);
    const id = (j, i) => (j === 0 ? 0 : 1 + (j - 1) * ns + (i % ns));
    for (let i = 0; i < ns; i++) I.push(0, id(1, i + 1), id(1, i));
    for (let j = 1; j < nr; j++)
      for (let i = 0; i < ns; i++) {
        const a = id(j, i),
          b = id(j, i + 1),
          c = id(j + 1, i),
          d = id(j + 1, i + 1);
        I.push(a, b, c, b, d, c);
      }
    info.push({ nv, off: o / 4, I });
    for (const fn of fns) {
      const P = UV.map(([t, a]) => fn(t, a)),
        N = P.map(() => [0, 0, 0]);
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [P[I[i]], P[I[i + 1]], P[I[i + 2]]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) N[I[i + k]][q] += n[q];
      }
      P.forEach((p, i) => {
        const n = nrm(N[i]);
        out.set([p[0], p[1], p[2], p[3], n[0], n[1], n[2], p[4]], o);
        o += 8;
      });
    }
  }
  return { data: out, info };
}
