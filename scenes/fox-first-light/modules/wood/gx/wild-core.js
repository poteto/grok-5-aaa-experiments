import {
  rng,
  fib,
  un8,
  sn8,
  nrm,
  perp,
  spin,
  Mesh,
  Buf,
  FW,
  VW,
  K_BARK,
  K_DEAD,
  K_SNOW,
  K_END,
  K_DARK,
  K_FUNGUS,
  F_TWIG,
  F_GRASS,
  F_SNOW,
  F_PALE,
  F_NEEDLE,
} from '../geo.js';
import { makeNoise } from '../../../engine/noise.js';
export {
  rng,
  fib,
  un8,
  sn8,
  nrm,
  perp,
  spin,
  makeNoise,
  K_BARK,
  K_DEAD,
  K_SNOW,
  K_END,
  K_DARK,
  K_FUNGUS,
  F_TWIG,
  F_GRASS,
  F_SNOW,
  F_PALE,
  F_NEEDLE,
};
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t,
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smin = (a, b, k) => {
  const h = sat(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
export const smax = (a, b, k) => -smin(-a, -b, k);
export const N = makeNoise(4242);

export const SUN = [-0.5687, 0.1305, -0.8121];
const HL = Math.hypot(SUN[0], SUN[2]);
export const SUN_XZ = [SUN[0] / HL, SUN[2] / HL],
  SUN_RISE = SUN[1] / HL;

export const PATH = [
  [-4.6, -0.9],
  [-3.3, -0.54],
  [-2.5, -0.33],
  [-1.4, -0.05],
  [-0.85, 0.05],
  [-0.2, 0.17],
  [-0.6, 0.08],
  [0.15, -0.23],
  [1.6, -0.31],
  [3.05, -0.43],
  [4.2, -0.9],
  [5.5, -1.6],
  [7, -2.5],
];
export const IMPACT = [-0.1, 0.16];
export function segDist(x, z, a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
export function polyDist(x, z, P) {
  let m = 1e9;
  for (let i = 0; i < P.length - 1; i++) {
    const d = segDist(x, z, P[i], P[i + 1]);
    if (d < m) m = d;
  }
  return m;
}

export const pathDist = (x, z) => polyDist(x, z, PATH);

export const offLane = (x, z, a = 0.9, b = 2.2) => sstep(a, b, pathDist(x, z));

export function sunLimit(x, z, margin = 0.9) {
  let lim = 1e9;
  for (let i = 0; i <= 12; i++) {
    const fx = -2.6 + i * 0.5,
      fz = i < 5 ? -0.33 + i * 0.1 : 0.1 - (i - 5) * 0.08;
    const dx = x - fx,
      dz = z - fz,
      a = dx * SUN_XZ[0] + dz * SUN_XZ[1],
      c = Math.abs(-dx * SUN_XZ[1] + dz * SUN_XZ[0]);
    if (a < 0) continue;
    const l = 0.1 + a * SUN_RISE + Math.max(0, c - margin) * 1.5;
    if (l < lim) lim = l;
  }
  return lim;
}

const RAW = [
  [
    0, -3.698, 0.424, 12.917, -1.711, 0.539, -0.173, 8.788, -2.518, 0.339, -0.327, -3.118, 0.039, -0.927, -1.918, 0.639,
    0.273,
  ],
  [
    0.5, -3.698, 0.424, 12.917, -1.497, 0.534, -0.09, 8.788, -2.184, 0.309, -0.233, -2.784, 0.009, -0.833, -1.584,
    0.609, 0.367,
  ],
  [
    1, -3.698, 0.424, 12.917, -1.295, 0.527, -0.045, 8.788, -1.883, 0.286, -0.173, -2.483, -0.014, -0.773, -1.283,
    0.586, 0.427,
  ],
  [
    1.5, -3.698, 0.424, 12.917, -1.121, 0.522, 0.004, 8.788, -1.637, 0.274, -0.106, -2.237, -0.026, -0.706, -1.037,
    0.574, 0.494,
  ],
  [
    2, -3.698, 0.424, 12.917, -0.977, 0.517, 0.064, 8.788, -1.422, 0.264, -0.052, -2.022, -0.036, -0.652, -0.822, 0.564,
    0.548,
  ],
  [
    2.5, -3.698, 0.424, 12.917, -0.841, 0.513, 0.055, 8.788, -1.238, 0.251, -0.024, -1.838, -0.049, -0.624, -0.638,
    0.551, 0.576,
  ],
  [
    3, -3.698, 0.424, 12.917, -0.737, 0.51, 0.093, 8.788, -1.084, 0.239, 0.018, -1.684, -0.061, -0.582, -0.484, 0.539,
    0.618,
  ],
  [
    3.5, -3.698, 0.424, 12.917, -0.651, 0.509, 0.102, 8.788, -0.958, 0.238, 0.038, -1.558, -0.062, -0.562, -0.358,
    0.538, 0.638,
  ],
  [
    4, -3.698, 0.424, 12.917, -0.601, 0.51, 0.123, 8.788, -0.874, 0.222, 0.046, -1.474, -0.078, -0.554, -0.274, 0.522,
    0.646,
  ],
  [
    4.5, -0.962, 0.424, 13.195, -0.752, 0.341, 0.103, 5.28, -0.844, 0.242, 0.049, -1.444, -0.058, -0.551, -0.244, 0.542,
    0.649,
  ],
  [
    5, -0.962, 0.424, 13.195, -0.753, 0.341, 0.162, 5.28, -0.861, 0.234, 0.055, -1.461, -0.066, -0.545, -0.261, 0.534,
    0.655,
  ],
  [
    5.5, -0.962, 0.424, 13.195, -0.752, 0.34, 0.092, 5.28, -0.84, 0.229, 0.037, -1.44, -0.071, -0.563, -0.24, 0.529,
    0.637,
  ],
  [
    6, -0.962, 0.424, 13.195, -0.753, 0.341, 0.131, 5.28, -0.827, 0.232, 0.069, -1.427, -0.068, -0.531, -0.227, 0.532,
    0.669,
  ],
  [
    6.5, -0.962, 0.424, 13.195, -0.753, 0.341, 0.131, 5.28, -0.847, 0.215, 0.053, -1.447, -0.085, -0.547, -0.247, 0.515,
    0.653,
  ],
  [
    7, -0.962, 0.424, 13.195, -0.752, 0.34, 0.077, 5.28, -0.874, 0.128, 0.049, -1.474, -0.172, -0.551, -0.274, 0.428,
    0.649,
  ],
  [7.5, -0.962, 0.424, 13.195, -0.692, 0.406, 0.109, 5.28, -0.64, 0.499, 0.08, -1.24, 0.199, -0.52, -0.04, 0.799, 0.68],
  [
    7.75, -0.962, 0.424, 13.195, -0.577, 0.415, 0.149, 5.28, -0.401, 0.646, 0.12, -1.001, 0.346, -0.48, 0.199, 0.946,
    0.72,
  ],
  [
    8, -0.962, 0.424, 13.195, -0.482, 0.354, 0.162, 5.28, -0.185, 0.149, 0.176, -0.785, -0.151, -0.424, 0.415, 0.449,
    0.776,
  ],
  [
    8.5, -0.962, 0.424, 13.195, -0.458, 0.315, 0.142, 5.28, -0.237, 0.024, 0.169, -0.837, -0.276, -0.431, 0.363, 0.324,
    0.769,
  ],
  [
    9, -0.962, 0.424, 13.195, -0.458, 0.315, 0.149, 5.28, -0.344, 0.073, 0.153, -0.944, -0.349, -0.447, 0.256, 0.373,
    0.753,
  ],
  [
    9.5, -0.962, 0.424, 13.195, -0.461, 0.316, 0.211, 5.28, -0.572, 0.171, 0.11, -1.172, -0.129, -0.49, 0.028, 0.471,
    0.71,
  ],
  [
    10, -0.962, 0.424, 13.195, -0.46, 0.316, 0.204, 5.28, -0.603, 0.214, 0.083, -1.203, -0.086, -0.517, -0.003, 0.514,
    0.683,
  ],
  [10.5, -0.962, 0.424, 13.195, -0.461, 0.316, 0.23, 5.28, -0.6, 0.18, 0.086, -1.2, -0.12, -0.514, 0, 0.48, 0.686],
  [
    11, -0.962, 0.424, 13.195, -0.461, 0.316, 0.207, 5.28, -0.582, 0.18, 0.067, -1.182, -0.12, -0.533, 0.018, 0.48,
    0.667,
  ],
  [
    11.5, -0.962, 0.424, 13.195, -0.462, 0.316, 0.232, 5.28, -0.636, 0.214, 0.096, -1.236, -0.086, -0.504, -0.036,
    0.514, 0.696,
  ],
  [
    12, -2.786, 0.424, 13.036, 0.373, 0.421, 0.276, 8.4, -0.587, 0.213, 0.083, -1.187, -0.087, -0.517, 0.013, 0.513,
    0.683,
  ],
  [
    12.5, -2.786, 0.424, 13.036, 0.533, 0.42, 0.044, 8.4, -0.436, 0.213, -0.006, -1.036, -0.087, -0.606, 0.164, 0.513,
    0.594,
  ],
  [
    13, -2.786, 0.424, 13.036, 0.779, 0.419, -0.208, 8.4, 0.147, 0.168, -0.235, -0.453, -0.132, -0.835, 0.747, 0.468,
    0.365,
  ],
  [
    13.5, -2.786, 0.424, 13.036, 1.063, 0.417, -0.332, 8.4, 0.881, 0.147, -0.293, 0.281, -0.153, -0.893, 1.481, 0.447,
    0.307,
  ],
  [
    14, -2.786, 0.424, 13.036, 1.38, 0.413, -0.441, 8.4, 1.622, 0.129, -0.314, 1.022, -0.171, -0.914, 2.222, 0.429,
    0.286,
  ],
  [14.5, -2.786, 0.424, 13.036, 1.731, 0.408, -0.636, 8.4, 2.36, 0.1, -0.365, 1.76, -0.2, -0.965, 2.96, 0.4, 0.235],
  [15, -2.786, 0.424, 13.036, 2.058, 0.404, -0.792, 8.4, 3.049, 0.029, -0.43, 2.449, -0.271, -1.03, 3.649, 0.329, 0.17],
];
export const VIEWS = RAW.map((r) => {
  const p = r.slice(1, 4),
    tg = r.slice(4, 7),
    f = nrm(tg[0] - p[0], tg[1] - p[1], tg[2] - p[2]),
    rt = nrm(-f[2], 0, f[0]);
  const up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
  const th = Math.tan((r[7] * Math.PI) / 360),
    tw = (th * 16) / 9,
    hl = Math.hypot(f[0], f[2]);
  return {
    t: r[0],
    shot: r[0] < 4.5 ? 0 : r[0] < 12 ? 1 : 2,
    p,
    f,
    rt,
    up,
    th,
    tw,
    fx: f[0] / hl,
    fz: f[2] / hl,
    L: Math.hypot(tg[0] - p[0], tg[2] - p[2]),
    com: r.slice(8, 11),
    min: r.slice(11, 14),
    max: r.slice(14, 17),
  };
});
export const viewAt = (t) => VIEWS.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));

export function place(t, u, beyond) {
  const v = viewAt(t),
    d = v.L + beyond,
    s = u * v.tw * d;
  return [v.p[0] + v.fx * d - v.fz * s, v.p[2] + v.fz * d + v.fx * s];
}

export function project(v, x, y, z) {
  if (typeof v === 'number') v = viewAt(v);
  const dx = x - v.p[0],
    dy = y - v.p[1],
    dz = z - v.p[2],
    d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
  return [
    (dx * v.rt[0] + dy * v.rt[1] + dz * v.rt[2]) / (d * v.tw),
    (dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) / (d * v.th),
    d,
  ];
}

export const frameTop = (t, d) => {
  const v = viewAt(t);
  return v.p[1] + d * (v.f[1] + v.th);
};

export function inView(x, z, r = 0, margin = 0.1) {
  for (let i = 0; i < VIEWS.length; i += 2) {
    const v = VIEWS[i],
      dx = x - v.p[0],
      dz = z - v.p[2],
      d = dx * v.fx + dz * v.fz;
    if (d < -r) continue;
    if (Math.abs(-dx * v.fz + dz * v.fx) < d * v.tw * (1 + margin) + r) return true;
  }
  return false;
}

export function clearTop(x, z, r = 0, lift = 0.06) {
  let top = 1e9;
  for (const v of VIEWS) {
    const dx = x - v.p[0],
      dz = z - v.p[2],
      d = dx * v.fx + dz * v.fz;
    if (d < 0.3) continue;
    const cx = v.com[0] - v.p[0],
      cz = v.com[2] - v.p[2],
      dc = cx * v.fx + cz * v.fz;
    if (d > dc + 0.3) continue;
    const s = (-dx * v.fz + dz * v.fx) / d,
      sc = (-cx * v.fz + cz * v.fx) / dc,
      w = 0.62 / dc + r / d;
    if (Math.abs(s - sc) > w) continue;
    const y0 = v.min[1] + lift,
      y = v.p[1] + ((y0 - v.p[1]) * d) / dc;
    if (y < top) top = y;
  }
  return top;
}

export function behindFox(x, z, r = 0, reach = 12) {
  let m = 0;
  for (const v of VIEWS) {
    const dx = x - v.p[0],
      dz = z - v.p[2],
      d = dx * v.fx + dz * v.fz,
      cx = v.com[0] - v.p[0],
      cz = v.com[2] - v.p[2],
      dc = cx * v.fx + cz * v.fz;
    if (d < dc || d > dc + reach) continue;
    const off = Math.abs((-dx * v.fz + dz * v.fx) / d - (-cx * v.fz + cz * v.fx) / dc) * dc - (r * dc) / d;
    m = Math.max(m, (1 - sstep(0.4, 0.9, off)) * (1 - sstep(reach * 0.6, reach, d - dc)));
  }
  return m;
}

export const ROCK = 0,
  EARTH = 1,
  SNOW = 2,
  ICE = 3,
  MOSS = 4,
  WOOD = 5,
  STRAW = 6,
  TINT = 7;

export function prop(C, spec) {
  C.push({ type: 'wild', cls: 'wild', seed: 9000 + C.length * 13, h: 1, r: 0.5, solid: true, ...spec });
  return C.length - 1;
}

export function put(api, a, x, z, o = {}) {
  return api.make(x, z, a, o.s ?? 1, {
    tx: 0,
    tz: 0,
    rot: o.rot ?? 0,
    fixed: 1,
    keepLight: 1,
    wild: 1,
    crust: 0,
    mark: 0.5,
    girth: 1,
    snow: 1,
    tint: 0.5,
    ...o,
  });
}

export function remove(L, C, fn) {
  const gone = new Set();
  let k = 0;
  for (const it of L.items) {
    if (fn(it, C[it.a])) {
      if (it.log) gone.add(it.x + ',' + it.z);
    } else L.items[k++] = it;
  }
  L.items.length = k;
  if (gone.size) {
    k = 0;
    for (const l of L.logs) if (!gone.has(l.x + ',' + l.z)) L.logs[k++] = l;
    L.logs.length = k;
  }
}

export const STATE = { H: null, props: [], L: null };

export class Builder {
  constructor(M, Fb, T, lod, F, Gr) {
    this.M = M;
    this.Fb = Fb;
    this.T = T;
    this.lod = lod;
    this.F = F;
    this.Gr = Gr;
    this.R = rng(T.spec.seed);
    this.N = makeNoise(T.spec.seed);
    this.limbs = [];
    this.H = STATE.H || (() => 0);
    this.sd = this.R();
  }
  get n() {
    return this.M.v.n;
  }
  vert(x, y, z, nx, ny, nz, mat = ROCK, ao = 1, snow = 0, aux = 0.5, sway = 0) {
    return this.M.vert(
      x,
      y,
      z,
      nx,
      ny,
      nz,
      sway,
      snow,
      aux,
      un8(7 / 8, ao, this.cr ?? 0.5, this.cg ?? 0.5),
      un8(this.sd, this.cb ?? 0.5, mat / 16, 0),
    );
  }
  tint(r, g, b) {
    this.cr = Math.sqrt(r);
    this.cg = Math.sqrt(g);
    this.cb = Math.sqrt(b);
    return this;
  }
  seed(s) {
    this.sd = s;
    return this;
  }
  tri(a, b, c) {
    this.M.tri(a, b, c);
  }
  quad(a, b, c, d) {
    this.M.quad(a, b, c, d);
  }
  grid(nu, nv, fn, mat = ROCK, o = {}) {
    const W = nu + 1,
      P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv, i, j));
    const g = (i, j) => P[clamp(j, 0, nv) * W + (o.wrap ? (i + nu) % nu : clamp(i, 0, nu))],
      b = this.M.v.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = P[j * W + i],
          a = g(i - 1, j),
          c = g(i + 1, j),
          d = g(i, j - 1),
          e = g(i, j + 1);
        const ux = c[0] - a[0],
          uy = c[1] - a[1],
          uz = c[2] - a[2],
          vx = e[0] - d[0],
          vy = e[1] - d[1],
          vz = e[2] - d[2];
        let n = nrm(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        if (o.flip) n = [-n[0], -n[1], -n[2]];
        if (o.up && n[1] < 0) n = [-n[0], -n[1], -n[2]];
        this.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[6] ?? mat, p[3] ?? 1, p[4] ?? 0, p[5] ?? 0.5, o.sway || 0);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (o.skip && o.skip(i, j)) continue;
        const k = b + j * W + i;
        this.M.quad(k, k + 1, k + W + 1, k + W);
      }
    return b;
  }
  tube(pts, sides = 8, mat = WOOD, o = {}) {
    let prev = -1,
      A = null;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)],
        c = pts[Math.min(n - 1, i + 1)],
        p = pts[i],
        d = nrm(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      if (!A) A = perp(d)[0];
      const dt = A[0] * d[0] + A[1] * d[1] + A[2] * d[2];
      A = nrm(A[0] - d[0] * dt, A[1] - d[1] * dt, A[2] - d[2] * dt);
      const B = [d[1] * A[2] - d[2] * A[1], d[2] * A[0] - d[0] * A[2], d[0] * A[1] - d[1] * A[0]],
        base = this.M.v.n,
        t = i / (n - 1);
      for (let k = 0; k < sides; k++) {
        const th = (k / sides) * 6.2832,
          cs = Math.cos(th),
          sn = Math.sin(th),
          nx = A[0] * cs + B[0] * sn,
          ny = A[1] * cs + B[1] * sn,
          nz = A[2] * cs + B[2] * sn;
        const r = p[3] * (o.bump ? o.bump(t, th) : 1),
          sn0 = typeof o.snow === 'function' ? o.snow(t, ny) : (o.snow || 0) * sstep(0.3, 0.8, ny);
        this.vert(
          p[0] + nx * r,
          p[1] + ny * r,
          p[2] + nz * r,
          nx,
          ny,
          nz,
          mat,
          typeof o.ao === 'function' ? o.ao(t) : (o.ao ?? 0.9),
          sn0,
          o.aux ?? 0.5,
          o.sway ? o.sway * t : 0,
        );
      }
      if (prev >= 0)
        for (let k = 0; k < sides; k++) {
          const k1 = (k + 1) % sides;
          this.M.quad(prev + k, prev + k1, base + k1, base + k);
        }
      prev = base;
    }
  }
  limb(pts, o = {}) {
    const kind = o.kind ?? K_DEAD,
      l = this.Gr.limb(pts.length, o.lvl ?? 0, kind);
    for (const p of pts) this.Gr.push(l, p[0], p[1], p[2], p[3], o.sway || 0);
    l.stem = o.stem ?? true;
    l.r0 = pts[0][3];
    l.ao = new Float32Array(l.n).fill(o.ao ?? 0.85);
    l.keep = -1;
    l.col = this.R();
    l.seed = this.R();
    if (kind === K_DEAD) l.dead = 1;
    if (o.log) l.log = 1;
    if (o.broken) l.broken = 1;
    if (o.brk) l.brk = true;
    if (o.bare ?? true) l.bare = 1;
    if (o.bark) l.bark = 1;
    Object.assign(l, o.extra || {});
    this.limbs.push(l);
    return l;
  }
  branch(p, d, len, r, o = {}) {
    const T = { limbs: this.limbs };
    const l = this.Gr.crownLimb(
      T,
      this.R,
      {
        sm: 1,
        n: o.n ?? 8,
        droop: o.droop ?? 0.4,
        twigs: o.twigs ?? 1,
        dens: o.dens ?? 1,
        tip: 0.0008,
        dead: o.dead ?? 1,
        kind: o.kind ?? K_DEAD,
        up: o.up ?? 0.5,
        kink: o.kink ?? 0.18,
        ang2: o.ang2 ?? 45,
        low: 1,
      },
      1,
      p,
      nrm(...d),
      len,
      r,
      o.sway || 0,
      o.depth ?? 2,
      this.limbs.length + (o.budget ?? 200),
    );
    l.keep = -1;
    for (const q of this.limbs) {
      if (!q.ao) {
        q.ao = new Float32Array(q.n).fill(o.ao ?? 0.85);
        q.low = 1;
        if (!o.sway) q.w.fill(0);
      }
    }
    return l;
  }
  fiber(ax, ay, az, bx, by, bz, ra, rb, col, ao = 0.9, mat = F_TWIG, sa = 0, sb = 0, gain = 1) {
    fib(this.Fb, ax, ay, az, ra, bx, by, bz, rb, col[0], col[1], col[2], ao, mat, sa, sb, gain);
  }
  smooth(v0, i0) {
    const V = this.M.v.f,
      U = this.M.v.u,
      I = this.M.i,
      n = this.M.v.n - v0,
      A = new Float32Array(n * 3);
    for (let k = i0; k < this.M.ni; k += 3) {
      const a = I[k] * 8,
        b = I[k + 1] * 8,
        c = I[k + 2] * 8,
        ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        wx = V[c] - V[a],
        wy = V[c + 1] - V[a + 1],
        wz = V[c + 2] - V[a + 2];
      const nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx;
      for (let q = 0; q < 3; q++) {
        const o = (I[k + q] - v0) * 3;
        if (o < 0) continue;
        A[o] += nx;
        A[o + 1] += ny;
        A[o + 2] += nz;
      }
    }
    for (let i = 0; i < n; i++) {
      const m = nrm(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
      U[(v0 + i) * 8 + 3] = (sn8(m[0], m[1], m[2], 0) & 0xffffff) | (U[(v0 + i) * 8 + 3] & 0xff000000);
    }
  }
  sdf(f, lo, hi, cell, attr = () => [ROCK, 1, 0, 0.5]) {
    const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1,
      ny = Math.ceil((hi[1] - lo[1]) / cell) + 1,
      nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
    const D = new Float32Array(nx * ny * nz),
      idx = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) D[idx(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    const C = new Int32Array(nx * ny * nz).fill(-1),
      O = [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [1, 1, 0],
        [0, 0, 1],
        [1, 0, 1],
        [0, 1, 1],
        [1, 1, 1],
      ];
    const E = [
        [0, 1],
        [2, 3],
        [4, 5],
        [6, 7],
        [0, 2],
        [1, 3],
        [4, 6],
        [5, 7],
        [0, 4],
        [1, 5],
        [2, 6],
        [3, 7],
      ],
      c8 = new Float32Array(8),
      e = cell * 0.5;
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let m = 0;
          for (let q = 0; q < 8; q++) {
            c8[q] = D[idx(i + O[q][0], j + O[q][1], k + O[q][2])];
            if (c8[q] < 0) m++;
          }
          if (m === 0 || m === 8) continue;
          let sx = 0,
            sy = 0,
            sz = 0,
            cnt = 0;
          for (const [a, b] of E) {
            if (c8[a] < 0 === c8[b] < 0) continue;
            const t = c8[a] / (c8[a] - c8[b]);
            sx += lerp(O[a][0], O[b][0], t);
            sy += lerp(O[a][1], O[b][1], t);
            sz += lerp(O[a][2], O[b][2], t);
            cnt++;
          }
          const x = lo[0] + (i + sx / cnt) * cell,
            y = lo[1] + (j + sy / cnt) * cell,
            z = lo[2] + (k + sz / cnt) * cell;
          const n = nrm(
              f(x + e, y, z) - f(x - e, y, z),
              f(x, y + e, z) - f(x, y - e, z),
              f(x, y, z + e) - f(x, y, z - e),
            ),
            at = attr(x, y, z, n[0], n[1], n[2]);
          if (!at) continue;
          C[idx(i, j, k)] = this.vert(x, y, z, n[0], n[1], n[2], at[0], at[1], at[2], at[3]);
        }
    const Q = (a, b, c, d, s) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (s) this.M.quad(a, b, c, d);
      else this.M.quad(a, d, c, b);
    };
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const s = D[idx(i, j, k)] < 0;
          if (s !== D[idx(i + 1, j, k)] < 0)
            Q(C[idx(i, j - 1, k - 1)], C[idx(i, j, k - 1)], C[idx(i, j, k)], C[idx(i, j - 1, k)], s);
          if (s !== D[idx(i, j + 1, k)] < 0)
            Q(C[idx(i - 1, j, k - 1)], C[idx(i - 1, j, k)], C[idx(i, j, k)], C[idx(i, j, k - 1)], s);
          if (s !== D[idx(i, j, k + 1)] < 0)
            Q(C[idx(i - 1, j - 1, k)], C[idx(i, j - 1, k)], C[idx(i, j, k)], C[idx(i - 1, j, k)], s);
        }
  }
  flush() {
    if (!this.limbs.length) return;
    const T = {
      limbs: this.limbs,
      stems: [],
      spec: {
        seed: this.T.spec.seed,
        d: 0.2,
        snow: this.T.spec.logSnow ?? 1,
        col: this.T.spec.col,
        col2: this.T.spec.col2,
      },
      log: false,
    };
    this.Gr.meshTree(this.M, this.Fb, T, this.lod, this.F);
    this.limbs = [];
  }
}

export function addHeight(g, fn, step = 0.25) {
  const { A, n, ts, h0 } = g,
    st = Math.max(1, Math.round(step / ts)),
    m = Math.ceil(n / st) + 1,
    G = new Float32Array(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) G[j * m + i] = fn((i * st + 0.5) * ts - h0, (j * st + 0.5) * ts - h0);
  for (let j = 0; j < n; j++) {
    const gj = (j / st) | 0,
      v = (j % st) / st;
    for (let i = 0; i < n; i++) {
      const q = gj * m + ((i / st) | 0),
        u = (i % st) / st;
      A[j * n + i] += (G[q] * (1 - u) + G[q + 1] * u) * (1 - v) + (G[q + m] * (1 - u) + G[q + m + 1] * u) * v;
    }
  }
  const F = g.hf?.far;
  if (F) {
    const fn2 = 1024,
      fs = 1024,
      L = 256,
      w = L + 1,
      Q = new Float32Array(w * w);
    for (let j = 0; j <= L; j++)
      for (let i = 0; i <= L; i++) Q[j * w + i] = fn(-fs / 2 + (i / L) * fs, -fs / 2 + (j / L) * fs);
    for (let j = 0; j < fn2; j++) {
      const fz = ((j + 0.5) / fn2) * L,
        b = fz | 0,
        v = fz - b;
      for (let i = 0; i < fn2; i++) {
        const fx = ((i + 0.5) / fn2) * L,
          a = fx | 0,
          u = fx - a,
          q = b * w + a;
        F[j * fn2 + i] += (Q[q] * (1 - u) + Q[q + 1] * u) * (1 - v) + (Q[q + w] * (1 - u) + Q[q + w + 1] * u) * v;
      }
    }
  }
}

export function occlude(g, x, z, R, k) {
  if (!g.aux) return;
  g.each(x, z, R, (px, pz, o) => {
    const d = Math.hypot(px - x, pz - z) / R;
    if (d >= 1) return;
    const v = 255 * (1 - k * (1 - d * d) ** 1.5);
    if (v < g.aux[o * 4 + 3]) g.aux[o * 4 + 3] = v;
  });
}

export function historyMap(o = {}) {
  const x0 = o.x0 ?? -8,
    z0 = o.z0 ?? -10,
    size = o.size ?? 16,
    n = o.n ?? 2048,
    ts = size / n;
  const M = {
    x0,
    z0,
    size,
    n,
    ts,
    h: new Float32Array(n * n),
    comp: new Float32Array(n * n),
    rough: new Float32Array(n * n),
    dirt: new Float32Array(n * n),
  };
  M.each = (x, z, R, fn) => {
    const i0 = Math.max(0, ((x - R - x0) / ts) | 0),
      i1 = Math.min(n - 1, ((x + R - x0) / ts) | 0),
      j0 = Math.max(0, ((z - R - z0) / ts) | 0),
      j1 = Math.min(n - 1, ((z + R - z0) / ts) | 0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn(x0 + (i + 0.5) * ts, z0 + (j + 0.5) * ts, j * n + i);
  };
  M.dent = (x, z, ra, rb, ang, depth, q = {}) => {
    const c = Math.cos(ang),
      s = Math.sin(ang),
      rim = q.rim ?? 0.12,
      R = Math.max(ra, rb) * 1.8,
      ph = x * 7.1 + z * 3.3,
      wob = q.wob ?? 0.15,
      soft = q.soft ?? 0.5;
    M.each(x, z, R, (px, pz, k) => {
      const dx = px - x,
        dz = pz - z,
        u = (dx * c + dz * s) / ra,
        v = (-dx * s + dz * c) / rb;
      let e = Math.sqrt(u * u + v * v);
      if (e > 1.9) return;
      if (wob) {
        const a = Math.atan2(v, u);
        e *= 1 + wob * (Math.sin(a * 3 + ph) * 0.6 + Math.sin(a * 5 - ph * 2) * 0.4);
      }
      const w = 1 - sstep(1 - soft, 1 + soft * 0.4, e),
        r = Math.exp(-(((e - 1.15) / 0.3) ** 2)) * rim;
      const d = -depth * w + depth * r;
      if (d < 0) M.h[k] = Math.min(M.h[k], d + Math.max(0, M.h[k]) * (1 - w));
      else M.h[k] = Math.max(M.h[k], M.h[k] < 0 ? M.h[k] : d);
      const cc = (q.comp ?? 0.6) * w;
      if (cc > M.comp[k]) M.comp[k] = cc;
      const rr = (q.rough ?? 0.5) * (1 - sstep(0.8, 1.7, e));
      if (rr > M.rough[k]) M.rough[k] = rr;
    });
  };
  return M;
}
