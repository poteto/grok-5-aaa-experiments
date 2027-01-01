import * as k from './kit.js';
import * as S_ from './surf.js';
import { Fine, ccw, fillet, rrect, cut, slabZ, turn } from './fine.js';
import * as X13 from './x13rooms-tag.js';
import * as MORE from './x13rooms-more.js';
import { watch as x13droomsWatch } from './x13drooms-form.js';
const { G, mul, madd, norm, cross, dist, lerp, lerp3, clamp, smooth, TAU, PI, X, Y, Z, T, M, RY, RX, basis } = k;
/*                                                                                                    */
export const formStrength = () => {
  const v = +(globalThis.__cfg?.formStrength ?? globalThis.__dense?.strength ?? 1);
  return Number.isFinite(v) ? clamp(v, 0.5, 2) : 1;
};
/*                                                                                             */
export class Deep extends Fine {
  constructor(seed, q = 0, e = 0.012, str = 1) {
    super(seed, q);
    this.e = e * [1, 2.2, 5][q];
    this.lod = q === 2 ? 1 : 0;
    this.far = q === 2;
    this.str = str;
  }
  /*                                                                                         */
  f(g = 1) {
    return Math.max(0.3, 1 + (this.str - 1) * g);
  }
  g(m) {
    const g = k.Kit.prototype.g.call(this, m);
    g.wear = 0;
    g.ao = 1;
    return g;
  }
  /*                         */
  d(l, s = 1, lo = 1) {
    return Math.max(lo, Math.round(l / (this.e * s)));
  }
  /*                                           */
  s(r, lo = 6) {
    return clamp(Math.round((TAU * r) / (this.e * 0.9)), this.far ? 5 : lo, this.L(28, 14, 8));
  }
  /*                                                                                            */
  old(fn, keep = false) {
    const l = this.lod;
    if (this.q === 1 && !keep) this.lod = 1;
    fn();
    this.lod = l;
  }
}

const hs = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function vn(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hs(i, j, s),
    b = hs(i + 1, j, s),
    c = hs(i, j + 1, s),
    d = hs(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/*                                                                         */
export function surf(g, nu, nv, fn, out = () => Y, wrap = false, skip = null) {
  const W = nu + 1,
    Q = new Float32Array(W * (nv + 1) * 5);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = fn(i, j),
        o = (j * W + i) * 5;
      Q[o] = p[0];
      Q[o + 1] = p[1];
      Q[o + 2] = p[2];
      Q[o + 3] = p[3] ?? 0;
      Q[o + 4] = p[4] ?? 0;
    }
  const b = g.nv,
    at = (i, j) => (j * W + i) * 5;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const o = at(i, j);
      let a = at(Math.max(0, i - 1), j),
        c = at(Math.min(nu, i + 1), j);
      if (wrap && (i === 0 || i === nu)) {
        a = at(nu - 1, j);
        c = at(1, j);
      }
      const d = at(i, Math.max(0, j - 1)),
        e = at(i, Math.min(nv, j + 1));
      const ux = Q[c] - Q[a],
        uy = Q[c + 1] - Q[a + 1],
        uz = Q[c + 2] - Q[a + 2],
        vx = Q[e] - Q[d],
        vy = Q[e + 1] - Q[d + 1],
        vz = Q[e + 2] - Q[d + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz),
        h = out(Q[o], Q[o + 1], Q[o + 2], i, j);
      if (l < 1e-14) {
        nx = h[0];
        ny = h[1];
        nz = h[2];
      } else {
        const s = (nx * h[0] + ny * h[1] + nz * h[2] < 0 ? -1 : 1) / l;
        nx *= s;
        ny *= s;
        nz *= s;
      }
      g.vert(Q[o], Q[o + 1], Q[o + 2], nx, ny, nz, Q[o + 3], Q[o + 4], 1, 0, 0);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (skip && skip(i, j)) continue;
      const a = b + j * W + i;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
}
X13.useSurf(surf);
/*                            */
export function flatY(K, m, x0, z0, x1, z1, y = 0) {
  if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
  k.quadN(K.g(m), [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], Y);
}
const FY = (y) => [(u, v, w) => [u, y + w, -v], (u, v, w) => [u, w, -v]];
/*                            */
export function blk(K, m, sx, sy, sz, c, r = 0.006) {
  r = Math.min(r, sx * 0.45, sy * 0.45, sz * 0.45);
  if (K.far || r < 0.002) k.box(K.g(m), sx, sy, sz, c);
  else if (r < 0.006 || K.q === 1) k.cbox(K.g(m), sx, sy, sz, r, c);
  else k.rbox(K.g(m), sx, sy, sz, r, r > 0.015 ? 3 : 2, c);
}
/*                                        */
export const bx = (K, m, x0, y0, z0, x1, y1, z1, r) =>
  blk(K, m, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r);
/* 
                                                                                                                  
                                                                                        
 */
export function runX(K, m, sec, x0, x1, z = 0, { hf = null, caps = true, y = 0, crease = 0.6 } = {}) {
  const g = K.g(m),
    L = x1 - x0,
    n = hf ? K.d(L, 3, 4) : 1,
    cc = Math.cos(crease);
  const en = [];
  for (let i = 0; i < sec.length - 1; i++) {
    const dx = sec[i + 1][0] - sec[i][0],
      dy = sec[i + 1][1] - sec[i][1],
      l = Math.hypot(dx, dy) || 1;
    en.push([-dy / l, dx / l]);
  }
  const bl = (a, b) => (b && a[0] * b[0] + a[1] * b[1] > cc ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a);
  const P = (i, s) => {
    const t = i / n,
      f = hf ? hf(t) : 1;
    return [x0 + L * t, y + s[1] * f, z + s[0]];
  };
  let acc = 0,
    hiB = -1e9;
  for (const s of sec) hiB = Math.max(hiB, s[1]);
  for (let e = 0; e < en.length; e++) {
    const A = sec[e],
      B = sec[e + 1],
      l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (l < 1e-7) continue;
    const na = bl(en[e], en[e - 1]),
      nb = bl(en[e], en[e + 1]),
      b = g.nv;
    const capU =
        en[e][1] > 0.99 &&
        A[1] > hiB - 1e-6 &&
        l > 0.02 &&
        l < 0.3 &&
        hiB > 0.025 &&
        Math.abs(x0) < 4.5 &&
        Math.abs(x1) < 4.5
          ? X13.stripU(l / 2)
          : 0,
      capM = (A[0] + B[0]) / 2;
    for (let i = 0; i <= n; i++) {
      const pa = P(i, A),
        pb = P(i, B);
      let sx = 0;
      if (hf) {
        const t = i / n,
          d = 0.5 / n,
          f0 = hf(Math.max(0, t - d)),
          f1 = hf(Math.min(1, t + d));
        sx = (-(f1 - f0) / (2 * d * L)) * Math.max(A[1], B[1]);
      }
      if (capU) {
        g.vert(...pa, sx * na[1], na[1], na[0], capU + pa[0], A[0] - capM, 1, 0, 0);
        g.vert(...pb, sx * nb[1], nb[1], nb[0], capU + pb[0], B[0] - capM, 1, 0, 0);
        continue;
      }
      g.vert(...pa, sx * na[1], na[1], na[0], pa[0], acc, 1, 0, 0);
      g.vert(...pb, sx * nb[1], nb[1], nb[0], pb[0], acc + l, 1, 0, 0);
    }
    for (let i = 0; i < n; i++) g.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    acc += l;
  }
  if (caps)
    for (const [i, s] of [
      [0, -1],
      [n, 1],
    ]) {
      let Q = sec.map((q) => [q[0], q[1]]);
      if (Math.hypot(Q[0][0] - Q[Q.length - 1][0], Q[0][1] - Q[Q.length - 1][1]) < 1e-6) Q.pop();
      Q = ccw(Q);
      const t = G.triangulate(Q),
        b = g.nv;
      for (const q of Q) {
        const p = P(i, q);
        g.vert(...p, s, 0, 0, q[0], q[1], 0, 1, 0);
      }
      for (let i2 = 0; i2 < t.length; i2 += 3) g.tri(b + t[i2], b + t[i2 + 1], b + t[i2 + 2]);
    }
}
/*                                                                      */
export const along = (K, a, b, fn) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  K.at(M(T(a[0], 0, a[1]), RY(Math.atan2(-dz, dx))), () => fn(Math.hypot(dx, dz)));
};
/*                                                         */
export function iSec(K, h, w, t = Math.max(0.008, w * 0.22), foot = w * 1.1) {
  const c = Math.max(0.008, Math.min(0.018, h * 0.14)),
    r = Math.min(0.005, c * 0.4),
    f = foot / 2,
    q = w / 2,
    s = t / 2;
  if (K.far)
    return [
      [-s * 1.6, 0],
      [-q, h * 0.85],
      [-q, h],
      [q, h],
      [q, h * 0.85],
      [s * 1.6, 0],
    ];
  if (K.q === 1)
    return [
      [-f, 0],
      [-f, c],
      [-s, c],
      [-s, h - c],
      [-q, h - c],
      [-q, h],
      [q, h],
      [q, h - c],
      [s, h - c],
      [s, c],
      [f, c],
      [f, 0],
    ];
  return [
    [-f, 0],
    [-f, c * 0.7],
    [-f + r, c],
    [-s - r * 1.5, c],
    [-s, c + r * 1.5],
    [-s, h - c - r * 1.5],
    [-s - r * 1.5, h - c],
    [-q + r, h - c],
    [-q, h - c + r],
    [-q, h - r],
    [-q + r, h],
    [q - r, h],
    [q, h - r],
    [q, h - c + r],
    [q - r, h - c],
    [s + r * 1.5, h - c],
    [s, h - c - r * 1.5],
    [s, c + r * 1.5],
    [s + r * 1.5, c],
    [f - r, c],
    [f, c * 0.7],
    [f, 0],
  ];
}
/*                              */
export function hatSec(K, h, w) {
  const q = w / 2,
    f = q * 1.5,
    t = q * 0.62,
    c = Math.min(0.008, h * 0.2);
  if (K.far)
    return [
      [-q, 0],
      [-t, h],
      [t, h],
      [q, 0],
    ];
  return [
    [-f, 0],
    [-f, c],
    [-q, c],
    [-t - c * 0.3, h - c],
    [-t + c, h],
    [t - c, h],
    [t + c * 0.3, h - c],
    [q, c],
    [f, c],
    [f, 0],
  ];
}
/* 
                                                                                                              
                                                                      
 */
export function rib(
  K,
  m,
  x0,
  x1,
  z,
  h,
  w,
  { y = 0, holes = 0, dark = 'pntD', stiff = [], t = Math.max(0.01, w * 0.2), cap = m } = {},
) {
  if (K.xd?.w('rib', rib, arguments)) return;
  const c = Math.max(0.01, Math.min(0.02, h * 0.14)),
    f = w * 1.15;
  const H =
    typeof holes === 'number'
      ? Array.from({ length: holes }, (_, i) => [lerp(x0, x1, (i + 0.5) / holes), ((x1 - x0) / holes) * 0.55])
      : holes;
  if (K.far || !H.length) runX(K, m, iSec(K, h, w, t, f), x0, x1, z, { y });
  else {
    const r = K.fine ? 0.004 : 0,
      q = w / 2,
      F = f / 2;
    runX(
      K,
      m,
      r
        ? [
            [-F, 0],
            [-F, c - r],
            [-F + r, c],
            [F - r, c],
            [F, c - r],
            [F, 0],
          ]
        : [
            [-F, 0],
            [-F, c],
            [F, c],
            [F, 0],
          ],
      x0,
      x1,
      z,
      { y },
    );
    runX(
      K,
      cap,
      r
        ? [
            [-q + r, h - c],
            [-q, h - c + r],
            [-q, h - r],
            [-q + r, h],
            [q - r, h],
            [q, h - r],
            [q, h - c + r],
            [q - r, h - c],
            [-q + r, h - c],
          ]
        : [
            [-q, h - c],
            [-q, h],
            [q, h],
            [q, h - c],
            [-q, h - c],
          ],
      x0,
      x1,
      z,
      { y },
    );
    const v0 = y + c,
      v1 = y + h - c,
      hh = (v1 - v0) * 0.56,
      vm = (v0 + v1) / 2,
      g = K.g(m);
    const S = H.slice().sort((a, b) => a[0] - b[0]);
    for (const s of [1, -1]) {
      const Fp = (u, v, ww) => [u * s, v, z + s * (t / 2 + ww)],
        Np = (u, v, ww) => [u * s, v, ww * s];
      const L = S.map(([x, l]) => [x * s, l]).sort((a, b) => a[0] - b[0]),
        a0 = Math.min(x0 * s, x1 * s),
        a1 = Math.max(x0 * s, x1 * s);
      L.forEach(([x, l], i) => {
        const u0 = i ? (L[i - 1][0] + x) / 2 : a0,
          u1 = i < L.length - 1 ? (x + L[i + 1][0]) / 2 : a1,
          ll = Math.min(l, 2 * Math.min(x - u0, u1 - x) - 0.02);
        cut(
          g,
          Fp,
          Np,
          [u0, v0, u1, v1],
          rrect(ll, hh, hh * 0.48, K.L(4, 2), x, vm),
          s > 0
            ? [
                [0.004, 0.004],
                [0.004, t],
              ]
            : [[0.001, 0.001]],
          { open: true },
        );
      });
    }
    for (const [x, s] of [
      [x0, -1],
      [x1, 1],
    ])
      k.quadN(g, [x, v0, z - t / 2], [x, v0, z + t / 2], [x, v1, z + t / 2], [x, v1, z - t / 2], [s, 0, 0]);
  }
  if (!K.far)
    for (const x of stiff)
      for (const s of [-1, 1])
        bx(K, m, x - 0.007, y + c * 0.8, z + s * t * 0.4, x + 0.007, y + h - c * 0.8, z + s * (w / 2 - 0.004), 0.003);
}
/* 
                                                                                                                    
 */
export function well(
  K,
  m,
  rect,
  depth,
  { y = 0, rim = 0.03, r = 0.05, floor = m, shape = null, lip = 0.008, fr = 0.015, skin = true } = {},
) {
  const [x0, z0, x1, z1] = rect,
    [F, N] = FY(y),
    w = x1 - x0 - 2 * rim,
    d = z1 - z0 - 2 * rim,
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  const n = K.L(5, 3, 1);
  const loop = shape
    ? shape.map((p) => [p[0], -p[1]])
    : rrect(w, d, Math.min(r, w / 2 - 0.001, d / 2 - 0.001), n, cx, -cz);
  const steps = K.far
    ? [[lip, depth]]
    : K.q === 1
      ? [
          [lip, lip],
          [lip, depth - fr * 0.5],
          [lip + fr, depth],
        ]
      : [
          [lip * 0.3, lip * 0.1],
          [lip * 0.8, lip * 0.5],
          [lip, lip * 1.2],
          [lip, depth - fr],
          [lip + fr * 0.3, depth - fr * 0.3],
          [lip + fr, depth],
        ];
  cut(K.g(m), F, N, [x0, -z1, x1, -z0], loop, steps, { floor: K.g(floor), skin });
  return {
    x0: x0 + rim + lip,
    x1: x1 - rim - lip,
    z0: z0 + rim + lip,
    z1: z1 - rim - lip,
    y: y - depth,
    cx,
    cz,
    w: w - 2 * lip,
    d: d - 2 * lip,
  };
}
/*                                                                                                                     */
export function plateWith(K, m, x0, z0, x1, z1, y0, y1, cells, { depth = (y1 - y0) * 0.7, bev = 0.006, ...o } = {}) {
  const g = K.g(m),
    b = K.far ? 0 : bev,
    Q = (a, c, d, e, n) => k.quadN(g, a, c, d, e, n);
  const O = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ],
    I = [
      [x0 + b, z0 + b],
      [x1 - b, z0 + b],
      [x1 - b, z1 - b],
      [x0 + b, z1 - b],
    ],
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      n = norm([(O[i][0] + O[j][0]) / 2 - cx, 0, (O[i][1] + O[j][1]) / 2 - cz]);
    Q([O[i][0], y0, O[i][1]], [O[j][0], y0, O[j][1]], [O[j][0], y1 - b, O[j][1]], [O[i][0], y1 - b, O[i][1]], n);
    if (b)
      Q(
        [O[i][0], y1 - b, O[i][1]],
        [O[j][0], y1 - b, O[j][1]],
        [I[j][0], y1, I[j][1]],
        [I[i][0], y1, I[i][1]],
        [n[0], 1, n[2]],
      );
  }
  const fx = (u) => lerp(x0 + b, x1 - b, u),
    fz = (v) => lerp(z0 + b, z1 - b, v);
  return cells.map(([u0, v0, u1, v1, c = {}]) => {
    const R = [fx(u0), fz(v0), fx(u1), fz(v1)];
    if (c === null) {
      flatY(K, m, ...R, y1);
      return null;
    }
    return well(K, m, R, c.depth ?? depth, { rim: 0.015, r: 0.025, lip: 0.005, fr: 0.008, ...o, ...c, y: y1 });
  });
}
/*                                                                                                              */
export function gusset(K, m, x, y, z, l, h, s = 1, t = 0.014, hole = true) {
  const P = [
    [0, 0],
    [l, 0],
    [l, h * 0.12],
    [l * 0.14, h],
    [0, h],
  ].map(([u, v]) => [x + s * u, y + v]);
  if (K.far) {
    slabZ(
      K,
      m,
      [
        [x, y],
        [x + s * l, y],
        [x, y + h],
      ],
      t,
      0,
      z,
    );
    return;
  }
  slabZ(K, m, fillet(P, Math.min(l, h) * 0.08, K.L(3, 1)), t, 0.003, z);
  if (hole && Math.min(l, h) > 0.08)
    for (const e of [-1, 1])
      K.at(M(T(x + s * l * 0.3, y + h * 0.3, z + (e * t) / 2), RX((e * PI) / 2)), () => {
        const r = Math.min(l, h) * 0.16,
          n = K.s(r, 8);
        turn(
          K.g(m),
          [
            [r * 1.35, 0],
            [r * 1.2, 0.005],
            [r, 0.005],
            [r * 0.95, 0.001],
          ],
          n,
        );
        turn(
          K.g('pntD'),
          [
            [r, 0.0012],
            [0, 0.0012],
          ],
          n,
        );
      });
}
export function bolt(K, c, r = 0.009, m = 'millT') {
  if (!K.far)
    K.at(T(...c), () => {
      turn(
        K.g('mill'),
        [
          [r * 1.5, 0],
          [r * 1.5, r * 0.25],
          [r, r * 0.25],
        ],
        K.L(10, 6),
      );
      turn(
        K.g(m),
        [
          [r * 1.1, r * 0.2],
          [r * 1.1, r],
          [r * 0.85, r * 1.2],
          [0, r * 1.2],
        ],
        6,
        { crease: 0.3 },
      );
    });
}
export function screw(K, c, r = 0.007, m = 'millT') {
  if (K.fine)
    K.at(T(...c), () =>
      turn(
        K.g(m),
        [
          [r, 0],
          [r, r],
          [r * 0.5, r * 1.1],
          [0, r * 0.6],
        ],
        8,
        { crease: 0.6 },
      ),
    );
}

/*                                           */
export function path(pts, st, raw = false) {
  const P = raw ? pts : k.spline(pts, 12),
    S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i], P[i - 1]));
  const L = S[S.length - 1],
    n = Math.max(2, Math.round(L / st)),
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < P.length - 2 && S[j + 1] < s) j++;
    out.push(lerp3(P[j], P[j + 1], clamp((s - S[j]) / (S[j + 1] - S[j] || 1), 0, 1)));
  }
  return { P: out, L, n, F: k.G.pathFrames(out, Y) };
}
/*                                                          */
export function hose(K, m, W, r, sides, { squash = 1 } = {}) {
  const rf = typeof r === 'function' ? r : () => r,
    { P, F, L, n } = W;
  surf(
    K.g(m),
    sides,
    n,
    (i, j) => {
      const a = (i / sides) * TAU,
        s = (j / n) * L,
        rr = rf(s, a, j),
        c = Math.cos(a) * rr * squash,
        d = Math.sin(a) * rr,
        N = F.N[j],
        B = F.B[j],
        p = P[j];
      return [p[0] + N[0] * c + B[0] * d, p[1] + N[1] * c + B[1] * d, p[2] + N[2] * c + B[2] * d, a * rr, s];
    },
    (x, y, z, i, j) => [x - P[j][0], y - P[j][1], z - P[j][2]],
    true,
  );
}
const atS = (W, s) => Math.max(0, Math.min(W.n, Math.round((s / W.L) * W.n)));
/*                                                                                                                 */
export function saddle(K, p, d, hw, hh, y0 = 0, { m = 'millS', band = 'webK', w = 0.04 } = {}) {
  if (K.xd?.w('saddle', saddle, arguments)) return;
  const dd = norm([d[0], 0, d[2]]);
  K.at(k.frameX(dd, Y, [p[0], 0, p[2]]), () => {
    const top = p[1] - hh * 0.7,
      e = hw + 0.006;
    if (K.far) {
      k.box(K.g(m), w, top - y0, hw * 1.6, [0, (top + y0) / 2, 0]);
      k.box(K.g(band), w * 0.8, hh * 2.1, hw * 2.1, [0, p[1], 0]);
      return;
    }
    bx(K, m, -w * 0.8, y0, -e - 0.03, w * 0.8, y0 + 0.012, e + 0.03, 0.004);
    if (top - y0 > 0.03) {
      for (const s of [-1, 1])
        K.at(M(T(s * w * 0.4, 0, 0), RY(PI / 2)), () =>
          slabZ(
            K,
            m,
            [
              [-e - 0.01, y0 + 0.01],
              [e + 0.01, y0 + 0.01],
              [hw * 0.8, top + hh * 0.3],
              [-hw * 0.8, top + hh * 0.3],
            ],
            0.008,
            0.002,
          ),
        );
    }
    bx(K, m, -w / 2, top - 0.012, -e, w / 2, top + hh * 0.25, e, 0.003);
    const R = hh + 0.005,
      pts = [[0, top, -e]];
    for (let i = 0; i <= 10; i++) {
      const a = PI - (i / 10) * PI;
      pts.push([0, p[1] + Math.sin(a) * R, Math.cos(a) * e]);
    }
    pts.push([0, top, e]);
    k.sweep(K.g(band), pts, X, w * 0.8, 0.007, { ch: 0.3 });
    if (K.fine) {
      bx(K, 'mill', -w * 0.5, p[1] + R, -0.012, w * 0.5, p[1] + R + 0.01, 0.012, 0.003);
      for (const s of [-1, 1]) screw(K, [0, y0 + 0.012, s * (e + 0.017)], 0.006);
    }
  });
}
/* 
                                                                                                             
                                                        
 */
export function umbilical(
  K,
  pts,
  { r = 0.04, clips = [], tracer = 'pntR', m = 'fabW', seed = 1, y0 = 0, ends = true, band = 'webK', more = null } = {},
) {
  r *= K.f(0.8);
  const W = path(pts, K.e * 1.1),
    C = clips.map((t) => t * W.L),
    R = k.rng(seed * 31 + 7);
  const folds = [];
  for (const c of C)
    for (let i = 0; i < 3; i++)
      folds.push([c + (R() < 0.5 ? -1 : 1) * (0.04 + R() * 0.12), R() * TAU, 0.08 + R() * 0.1]);
  for (let i = 0; i < W.L * 3; i++) folds.push([R() * W.L, R() * TAU, 0.06 + R() * 0.08]);
  const rad = (s, a) => {
    let dc = 9;
    for (const c of C) dc = Math.min(dc, Math.abs(s - c));
    let f = 0.86 + 0.2 * smooth(0.0, 0.16, dc);
    if (K.fine)
      for (const [c, ph, am] of folds) {
        const q = (s - c - Math.sin(a + ph) * r * 0.5) / (r * 0.45);
        if (q > -3 && q < 3) f -= am * K.f(1) * Math.max(0, 1 - Math.abs(q) / 1.6) * (0.55 + 0.45 * Math.cos(a - ph));
      }
    return r * f;
  };
  {
    const g = K.b.get(X13.key(K, m)),
      v0 = g ? g.nv : 0;
    hose(K, m, W, rad, K.s(r, 8));
    X13.shift(K.b.get(X13.key(K, m)), v0, 1200);
  }
  if (tracer && !K.far)
    for (const a of [-0.4, 0.4]) {
      const P = W.P.map((p, j) => {
        const rr = rad((j / W.n) * W.L, a) * 0.97;
        return madd(madd(p, W.F.N[j], Math.cos(a) * rr), W.F.B[j], Math.sin(a) * rr);
      });
      k.tube(
        K.g(tracer),
        P.filter((_, j) => j % 2 === 0 || j === W.n),
        r * 0.12,
        4,
      );
    }
  for (const c of C) {
    const j = atS(W, c);
    saddle(K, W.P[j], W.F.T[j], r * 0.86, r * 0.86, typeof y0 === 'function' ? y0(W.P[j]) : y0, { band, w: r * 1.1 });
  }
  if (ends)
    for (const [j, s] of [
      [0, 1],
      [W.n, -1],
    ])
      K.at(k.frameY(mul(W.F.T[j], s), W.P[j]), () => {
        const n = K.s(r * 1.4, 10);
        turn(
          K.g('millT'),
          [
            [0, -0.01],
            [r * 1.3, -0.01],
            [r * 1.3, r * 0.6],
            [r * 1.5, r * 0.75],
            [r * 1.5, r * 1.7],
            [r * 1.2, r * 2],
            [r * 1.05, r * 3],
            [r * 0.9, r * 3.1],
          ],
          n,
          { crease: 0.5 },
        );
        turn(
          K.g('millK'),
          [
            [r * 1.53, r * 1.05],
            [r * 1.53, r * 1.4],
          ],
          n,
        );
      });
  if (more) MORE.umbilical(K, W, r, y0, more);
  return W;
}
/* 
                                                                                                             
                                               
 */
export function harness(
  K,
  pts,
  {
    n = 9,
    r = 0.011,
    wide = 1.8,
    cols = ['cableW', 'cable', 'cableW', 'cableO', 'cableW', 'cableB', 'cable'],
    clamps = [],
    ties = 0.16,
    seed = 1,
    y0 = 0,
    sag = 0.02,
    loose = 0.35,
    tie = 'webC',
    band = 'mill',
    spread = 0,
    lift = 0.4,
    gain = 0.7,
    stray = 2.6,
    loops = [],
    more = null,
  } = {},
) {
  r *= K.f(gain);
  sag *= K.f(1.2);
  loose *= K.f(1.2);
  const W0 = path(pts, K.e * 1.8),
    C = clamps.map((t) => t * W0.L),
    R = k.rng(seed * 13 + 5);
  const stops = [0, ...C, W0.L];
  const span = (s) => {
    for (let i = 0; i < stops.length - 1; i++)
      if (s <= stops[i + 1]) {
        const l = stops[i + 1] - stops[i] || 1;
        return [Math.sin(((s - stops[i]) / l) * PI), l];
      }
    return [0, 1];
  };
  const P = W0.P.map((p, j) => {
    const [b, l] = span((j / W0.n) * W0.L);
    return [p[0], p[1] + b * sag * lift * Math.min(1.5, l / 0.4), p[2] + b * sag * Math.min(1.5, l / 0.4)];
  });
  const W = { ...W0, P, F: G.pathFrames(P, Y) };
  const area = n * r * r * 1.25,
    hh = Math.sqrt(area / wide),
    hw = hh * wide;
  if (K.far) {
    hose(K, cols[0], W, hw, 6, { squash: 1 / wide });
    for (const c of C) {
      const j = atS(W, c);
      saddle(K, P[j], W.F.T[j], hw, hh, typeof y0 === 'function' ? y0(P[j]) : y0, { band, w: 0.025 });
    }
    return W;
  }
  const cnt = K.fine ? n : Math.ceil(n * 0.6),
    grow = K.fine ? 1 : 1.25;
  const T_ = [];
  for (let s = ties * 0.6; s < W.L - 0.05; s += ties * (0.7 + R() * 0.7))
    if (!C.some((c) => Math.abs(c - s) < 0.06)) T_.push(s);
  const pinch = (s) => {
    let d = 9;
    for (const c of C) d = Math.min(d, Math.abs(s - c));
    if (more?.hold) for (const c of more.hold) d = Math.min(d, Math.abs(s - c * W0.L));
    for (const c of T_) d = Math.min(d, Math.abs(s - c) * 1.6);
    return smooth(0, ties * 0.6, d);
  };
  const pn = P.map((_, j) => pinch((j / W.n) * W.L));
  K.xd?.b();
  for (let i = 0; i < cnt; i++) {
    const a = i * 2.39996 + seed,
      q = Math.sqrt((i + 0.5) / cnt),
      ri = r * (i % 4 === 0 ? 1.45 : 0.7 + R() * 0.5) * grow;
    const ph = R() * 9,
      fr = 3 + R() * 5,
      am = loose * (0.4 + R()) * (i === 3 ? stray : 1),
      ou = Math.cos(a) * q,
      ov = Math.sin(a) * q;
    const Q = P.map((p, j) => {
      const s = (j / W.n) * W.L,
        e = 1 + am * pn[j] * (0.6 + 0.4 * Math.sin(s * fr + ph)) + spread * smooth(W.L - 0.25, W.L, s);
      const tw = Math.sin(s * 2.1 + seed) * 0.35,
        cu = ou * Math.cos(tw) - ov * Math.sin(tw),
        cv = ou * Math.sin(tw) + ov * Math.cos(tw);
      return madd(madd(p, W.F.N[j], cu * (hh - ri * 0.6) * e), W.F.B[j], cv * (hw - ri * 0.6) * e);
    });
    {
      const g = K.g(cols[i % cols.length]),
        v0 = g.nv;
      k.tube(g, Q, ri, K.fine ? (ri > 0.012 ? 10 : 7) : 5);
      X13.shift(g, v0, 1000 + 10 * (i % 16), (seed % 7) * 0.37);
    }
    K.xd?.cab.push({ Q, ri, i, m: cols[i % cols.length] });
  }
  if (tie)
    for (const s of T_) {
      const j = atS(W, s);
      K.at(basis(W.F.T[j], W.F.N[j], W.F.B[j], P[j]), () =>
        surf(
          K.g(tie),
          10,
          1,
          (i, jj) => {
            const a = (i / 10) * TAU;
            return [
              (jj - 0.5) * 0.012,
              Math.cos(a) * (hh + r * 0.5),
              Math.sin(a) * (hw + r * 0.5),
              i * 0.01,
              jj * 0.012,
            ];
          },
          (x, y, z) => [0, y, z],
          true,
        ),
      );
    }
  K.xd?.e('harness', { W, C, r, hh, hw, seed, tie, more, loops });
  for (const t of loops)
    K.xd?.w('clamp', X13.clamp, [K, W, t, hh + r * 0.6, hw + r * 0.6]) ||
      X13.clamp(K, W, t, hh + r * 0.6, hw + r * 0.6);
  if (more && !K.xd?.h(W, hw, hh, y0, more, () => MORE.harness(K, W, hw, hh, y0, more)))
    MORE.harness(K, W, hw, hh, y0, more);
  for (const c of C) {
    const j = atS(W, c);
    saddle(K, P[j], W.F.T[j], hw + r * 0.3, hh + r * 0.3, typeof y0 === 'function' ? y0(P[j]) : y0, {
      band,
      w: Math.max(0.022, hh * 1.2),
    });
  }
  return W;
}
/*                                            */
export function duct(K, pts, r, { m = 'ductR', pitch = 0.045, depth = 0.16 } = {}) {
  depth *= K.f(1);
  const W = path(pts, K.L(pitch / 4, pitch / 2, pitch * 3));
  hose(
    K,
    m,
    W,
    K.far
      ? r
      : (s, a) => {
          const ph = (s / pitch + a / TAU) % 1,
            c = Math.pow(Math.abs(Math.sin(ph * PI)), 0.7);
          return r * (1 - depth * c) * (1 + 0.03 * Math.sin(s * 5));
        },
    K.L(20, 12, 8),
  );
  for (const [j, s] of [
    [0, 1],
    [W.n, -1],
  ])
    K.at(k.frameY(mul(W.F.T[j], s), W.P[j]), () =>
      turn(
        K.g('mill'),
        [
          [r * 1.1, 0],
          [r * 1.12, 0.01],
          [r * 1.12, 0.05],
          [r * 1.02, 0.06],
          [r * 0.9, 0.06],
        ],
        K.s(r, 10),
      ),
    );
  return W;
}

/* 
                                                                                                                   
                                                                                                           
 */
export function blanket(K, m, x0, z0, x1, z1, t, o_ = {}) {
  const {
    y = 0,
    seams = [0.42],
    cross: cr = [],
    seed = 1,
    edge = 'fabC',
    pins = true,
    axis = null,
    wr = 1,
    straps = [],
    web = 'webC',
    res = 1,
  } = o_;
  t *= K.f(o_.gain ?? 0.8);
  const w = x1 - x0,
    d = z1 - z0,
    R = k.rng(seed * 7 + 11),
    ax = axis ?? (w >= d ? 'x' : 'z');
  const A = [0, ...seams, 1],
    B = [0, ...cr, 1],
    amp = [];
  for (let i = 0; i < 40; i++) amp.push(0.7 + R() * 0.5);
  const creases = [];
  for (let i = 0; i < 3 + Math.round(w * d * 8); i++) {
    const cu = R() < 0.5 ? 0 : 1,
      cv = R(),
      a = (cu ? PI : 0) + (R() - 0.5) * 2.2;
    creases.push({
      u: cu * w,
      v: cv * d,
      dx: Math.cos(a),
      dz: Math.sin(a),
      l: (0.25 + R() * 0.45) * Math.max(w, d) * 0.8,
      wd: 0.012 + R() * 0.02 + t * 0.15,
      am: (R() < 0.6 ? -1 : 0.7) * (0.12 + R() * 0.16),
    });
  }
  const cell = (S, u) => {
    let i = 0;
    while (i < S.length - 2 && u > S[i + 1]) i++;
    return [i, (u - S[i]) / (S[i + 1] - S[i]), S[i + 1] - S[i]];
  };
  const dome = (f, l) => {
    const e = Math.min(f, 1 - f) * l,
      q = clamp(e / Math.min(l * 0.5, t * 2.2 + 0.03), 0, 1);
    return Math.sqrt(1 - (1 - q) * (1 - q)) * (0.82 + 0.18 * Math.sin(f * PI));
  };
  const H = (u, v) => {
    const [a, b, la, lb] = ax === 'x' ? [u, v, w, d] : [v, u, d, w];
    const [i, fa, sa] = cell(A, a),
      [j, fb, sb] = cell(B, b);
    let h = dome(fa, sa * la) * dome(fb, sb * lb);
    const ed = Math.min(u, 1 - u) * w,
      ee = Math.min(v, 1 - v) * d,
      outer = smooth(0, Math.min(0.06, t * 0.8 + 0.015), Math.min(ed, ee));
    h = (0.2 + 0.8 * h) * amp[(i * 5 + j) % 40] * (0.15 + 0.85 * outer);
    h *= 0.85 + 0.3 * vn(u * w * 4 + seed, v * d * 4, seed);
    if (!K.far)
      for (const c of creases) {
        const px = u * w - c.u,
          pz = v * d - c.v,
          s = px * c.dx + pz * c.dz;
        if (s < 0 || s > c.l) continue;
        const o = (-px * c.dz + pz * c.dx + Math.sin(s * 9 + c.l * 20) * 0.01) / (c.wd * (1 + s / c.l));
        if (o > 3 || o < -3) continue;
        const cv = Math.max(0, 1 - Math.abs(o) / (o > 0 ? 1.2 : 2.2)),
          tp = 1 - s / c.l;
        h += c.am * 1.6 * wr * K.f(0.8) * cv * cv * Math.sqrt(tp) * outer;
      }
    for (const s of straps) h *= 1 - 0.45 * Math.exp(-((((s - a) * la) / 0.04) ** 2));
    return y + Math.max(0.004, t * h);
  };
  const nu = K.d(w, res, 3),
    nv = K.d(d, res, 3);
  surf(K.g(m), nu, nv, (i, j) => {
    const u = i / nu,
      v = j / nv;
    return [x0 + u * w, H(u, v), z0 + v * d, u * w + seed + 1000, v * d];
  });
  const at = (u, v) => [x0 + u * w, H(u, v), z0 + v * d];
  if (edge && !K.far) {
    const bw = Math.min(0.03, Math.min(w, d) * 0.08),
      g = K.g(edge),
      lift = 0.004;
    for (const [horiz, side] of [
      [1, 0],
      [1, 1],
      [0, 0],
      [0, 1],
    ]) {
      const n = horiz ? nu : nv;
      surf(g, n, 2, (i, j) => {
        const f = i / n,
          o = ((j / 2) * bw) / (horiz ? d : w),
          q = side ? 1 - o : o,
          p = horiz ? at(f, q) : at(q, f);
        return [p[0], j === 0 ? y : p[1] + lift, p[2], f * (horiz ? w : d), (j * bw) / 2];
      });
    }
  }
  for (const s of straps) {
    const n = K.d(ax === 'x' ? d : w, 2, 4),
      sw = 0.04;
    surf(K.g(web), 2, n, (i, j) => {
      const f = j / n,
        o = ((i - 1) * sw) / 2;
      const p = ax === 'x' ? at(s + o / w, f) : at(f, s + o / d);
      return [p[0], p[1] + 0.006, p[2], (i * sw) / 2, f * (ax === 'x' ? d : w)];
    });
  }
  if (pins && !K.far)
    for (const a of seams)
      for (const b of [0.08, 0.92]) {
        const p = ax === 'x' ? at(a, b) : at(b, a);
        K.at(T(p[0], p[1] - 0.004, p[2]), () => {
          turn(
            K.g('fabC'),
            [
              [0.022, -0.01],
              [0.02, 0.006],
              [0.01, 0.008],
            ],
            10,
          );
          turn(
            K.g('millT'),
            [
              [0.009, 0.006],
              [0.008, 0.013],
              [0, 0.014],
            ],
            8,
          );
        });
      }
  return (x, z) => H(clamp((x - x0) / w, 0, 1), clamp((z - z0) / d, 0, 1));
}
/* 
                                                                                                                
                                                                                                       
 */
export function soft(
  K,
  m,
  c,
  w,
  d,
  h,
  {
    straps = [-0.27, 0.27],
    across = [],
    web = 'webC',
    seed = 1,
    bite = 0.2,
    round = 0.3,
    lean = 0,
    pipe = web,
    sw = 0.045,
    res = 1.1,
    quilt = false,
  } = {},
) {
  const R = k.rng(seed * 19 + 1),
    ph = R() * 9,
    y0 = c[1] || 0;
  bite = Math.min(0.36, bite * K.f(1.0));
  const hw = w / 2,
    hd = d / 2,
    rr = Math.min(hw, hd, h) * (0.35 + round);
  const SX = [-0.5, ...straps, 0.5],
    SZ = [-0.5, ...across, 0.5],
    amp = Array.from({ length: 16 }, () => 0.75 + R() * 0.5);
  const cellOf = (S, u) => {
    let i = 0;
    while (i < S.length - 2 && u > S[i + 1]) i++;
    return [i, clamp((u - S[i]) / (S[i + 1] - S[i]), 0, 1)];
  };
  const sq = (L, u, l) => {
    let q = 0;
    for (const s of L) {
      const e = (Math.abs(u - s) * l) / (sw * 0.5);
      q = Math.max(q, e < 1 ? 1 : Math.exp(-(((e - 1) / 1.6) ** 2)));
    }
    return q;
  };
  const cr = [];
  for (const s of straps)
    for (let i = 0; i < 4; i++) {
      const sg = i % 2 ? 1 : -1,
        a = (R() - 0.5) * 1.6;
      cr.push({
        x: s * w + sg * sw * 0.5,
        z: (R() - 0.5) * d * 0.8,
        dx: sg * Math.cos(a),
        dz: Math.sin(a),
        l: 0.07 + R() * 0.13,
        am: 0.04 + R() * 0.05,
      });
    }
  for (const s of across)
    for (let i = 0; i < 3; i++) {
      const sg = i % 2 ? 1 : -1,
        a = (R() - 0.5) * 1.6;
      cr.push({
        x: (R() - 0.5) * w * 0.8,
        z: s * d + sg * sw * 0.5,
        dx: Math.sin(a),
        dz: sg * Math.cos(a),
        l: 0.07 + R() * 0.12,
        am: 0.04 + R() * 0.05,
      });
    }
  const inset = (x, z) => {
    const qx = Math.abs(x) - (hw - rr),
      qz = Math.abs(z) - (hd - rr);
    return rr - (Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0));
  };
  const fill = (x, z) => {
    const u = x / w,
      v = z / d,
      [i, fu] = cellOf(SX, u),
      [j, fv] = cellOf(SZ, v);
    const b =
      (straps.length ? Math.sin(fu * PI) ** 0.7 : 0.6) *
      (across.length ? Math.sin(fv * PI) ** 0.7 : 0.75 + 0.25 * Math.sin(fv * PI));
    return (
      (b * amp[(i * 4 + j) % 16] * 0.55 - Math.max(sq(straps, u, w), sq(across, v, d))) * bite * h +
      (vn(x * 4 + ph, z * 4, seed) - 0.5) * 0.1 * h
    );
  };
  const top = (x, z, fine = true) => {
    const e = inset(x, z),
      q = clamp(e / rr, 0, 1),
      sh = Math.sqrt(1 - (1 - q) ** 2);
    let y = h * 0.62 + h * 0.38 * sh + fill(x, z) * (0.4 + 0.6 * sh);
    if (fine && !K.far)
      for (const f of cr) {
        const px = x - f.x,
          pz = z - f.z,
          s = px * f.dx + pz * f.dz;
        if (s < 0 || s > f.l) continue;
        const o = -px * f.dz + pz * f.dx,
          wd = (o > 0 ? 0.012 : 0.03) + 0.004,
          v = 1 - Math.abs(o) / wd;
        if (v <= 0) continue;
        y -= f.am * 1.5 * K.f(0.8) * h * v * v * (1 - s / f.l) * sh;
      }
    return y;
  };
  const nu = K.d(w, res, 6),
    nv = K.d(d, res, 6),
    rimN = K.L(5, 3, 1);
  const map = (i, j) => {
    const fi = clamp((i - rimN) / nu, 0, 1) * 2 - 1,
      fj = clamp((j - rimN) / nv, 0, 1) * 2 - 1;
    const oi = Math.max(0, Math.abs(i - rimN - nu / 2) - nu / 2) / rimN,
      oj = Math.max(0, Math.abs(j - rimN - nv / 2) - nv / 2) / rimN,
      o = Math.max(oi, oj);
    let x = fi * hw,
      z = fj * hd;
    const qx = Math.abs(x) - (hw - rr),
      qz = Math.abs(z) - (hd - rr);
    if (qx > 0 && qz > 0) {
      const a = qx / rr,
        b = qz / rr;
      x = Math.sign(x) * (hw - rr + rr * a * Math.sqrt(1 - (b * b) / 2));
      z = Math.sign(z) * (hd - rr + rr * b * Math.sqrt(1 - (a * a) / 2));
    }
    let y = top(x, z);
    if (o > 0) {
      const nx = Math.abs(fi) > 0.999 || qx > 0 ? Math.sign(x) * Math.max(qx, 0.001) : 0,
        nz = Math.abs(fj) > 0.999 || qz > 0 ? Math.sign(z) * Math.max(qz, 0.001) : 0,
        l = Math.hypot(nx, nz) || 1;
      const belly = Math.sin(o * PI) * (0.012 + fill(x, z) * 0.5) - o * o * 0.01;
      x += (nx / l) * belly;
      z += (nz / l) * belly;
      y *= 1 - o;
    }
    return [c[0] + x + lean * y, y0 + y, c[2] + z];
  };
  surf(
    K.g(m),
    nu + 2 * rimN,
    nv + 2 * rimN,
    (i, j) => {
      const p = map(i, j);
      return [...p, i * K.e * res + (quilt ? 1000 : 0), j * K.e * res];
    },
    (x, y, z) => [x - c[0], (y - y0) * 1.5 + 0.02, z - c[2]],
  );
  const n = K.L(24, 12, 6);
  const over = (fixed, alongZ) => {
    const half = alongZ ? hd : hw,
      P = [],
      at = (o, y, lift = 0.006) => {
        const x = alongZ ? fixed : o,
          z = alongZ ? o : fixed;
        return [c[0] + x + lean * y, y0 + y + lift, c[2] + z];
      };
    const T_ = (o) => (alongZ ? top(fixed, o, false) : top(o, fixed, false));
    P.push(at(-half - 0.012, 0, 0), at(-half - 0.022, T_(-half) * 0.5, 0));
    for (let i = 0; i <= n; i++) {
      const o = lerp(-half, half, i / n);
      P.push(at(o * 1.02, T_(o)));
    }
    P.push(at(half + 0.022, T_(half) * 0.5, 0), at(half + 0.012, 0, 0));
    return P;
  };
  for (const s of straps) {
    const P = over(s * w, true);
    k.sweep(K.g(web), P, X, sw, 0.008, { ch: K.far ? 0 : 0.3, caps: false });
    if (!K.far) {
      const p = P[Math.round(P.length * 0.62)];
      blk(K, 'mill', sw + 0.016, 0.016, 0.05, [p[0], p[1] + 0.008, p[2]], 0.004);
      blk(K, 'millK', sw * 0.8, 0.01, 0.03, [p[0], p[1] + 0.018, p[2]], 0.003);
    }
  }
  for (const s of across)
    k.sweep(
      K.g(web),
      over(s * d, false).map((p) => [p[0], p[1] + 0.006, p[2]]),
      Z,
      sw,
      0.008,
      { ch: K.far ? 0 : 0.3, caps: false },
    );
  if (pipe && !K.far) {
    const P = [],
      r2 = rimN + 1,
      I1 = nu + rimN - 1,
      J1 = nv + rimN - 1,
      st = K.fine ? 2 : 1;
    for (let i = r2; i < I1; i += st) P.push(map(i, r2));
    for (let j = r2; j < J1; j += st) P.push(map(I1, j));
    for (let i = I1; i > r2; i -= st) P.push(map(i, J1));
    for (let j = J1; j > r2; j -= st) P.push(map(r2, j));
    k.tube(K.g(pipe), P, 0.007, 5, { closed: true });
  }
  return (x, z) => y0 + top(x - c[0], z - c[2], false);
}

const finOf = (name) => k.FIN[String(name).replace(/^ss-/, '').split('#')[0]];
/*                                                                                                 */
function split(model, maxE) {
  const S = model.mesh,
    P = Array.from(S.positions),
    N = Array.from(S.normals),
    U = Array.from(S.uvs),
    E = Array.from(S.edges),
    A = Array.from(S.ao),
    I = Array.from(S.partIds);
  const out = [],
    m2 = maxE * maxE,
    memo = new Map();
  const d2 = (a, b) =>
    (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
  const mid = (a, b) => {
    const key = a < b ? a * 4194304 + b : b * 4194304 + a;
    let v = memo.get(key);
    if (v !== undefined) return v;
    v = E.length;
    for (let c = 0; c < 3; c++) {
      P.push((P[a * 3 + c] + P[b * 3 + c]) / 2);
      N.push((N[a * 3 + c] + N[b * 3 + c]) / 2);
    }
    U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2);
    E.push(E[a]);
    A.push(A[a]);
    I.push(I[a]);
    memo.set(key, v);
    return v;
  };
  const st = [];
  for (const p of model.parts) {
    const f = finOf(p.name),
      start = out.length,
      skip = !f || f.k === S_.GLOW || f.k === S_.SCREEN || f.k === S_.DIAL;
    for (let i = p.start; i < p.start + p.count; i += 3) {
      if (skip) {
        out.push(S.indices[i], S.indices[i + 1], S.indices[i + 2]);
        continue;
      }
      st.push(S.indices[i], S.indices[i + 1], S.indices[i + 2]);
      while (st.length) {
        const c = st.pop(),
          b = st.pop(),
          a = st.pop(),
          ab = d2(a, b),
          bc = d2(b, c),
          ca = d2(c, a),
          mx = Math.max(ab, bc, ca);
        if (mx <= m2) {
          out.push(a, b, c);
          continue;
        }
        const ux = P[b * 3] - P[a * 3],
          uy = P[b * 3 + 1] - P[a * 3 + 1],
          uz = P[b * 3 + 2] - P[a * 3 + 2],
          vx = P[c * 3] - P[a * 3],
          vy = P[c * 3 + 1] - P[a * 3 + 1],
          vz = P[c * 3 + 2] - P[a * 3 + 2];
        const ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        if (ar < mx * 0.12 && mx < m2 * 9) {
          out.push(a, b, c);
          continue;
        }
        if (mx === ab) {
          const m = mid(a, b);
          st.push(a, m, c, m, b, c);
        } else if (mx === bc) {
          const m = mid(b, c);
          st.push(a, b, m, a, m, c);
        } else {
          const m = mid(c, a);
          st.push(a, b, m, m, b, c);
        }
      }
    }
    p.start = start;
    p.count = out.length - start;
  }
  model.mesh = {
    positions: Float32Array.from(P),
    normals: Float32Array.from(N),
    uvs: Float32Array.from(U),
    edges: Float32Array.from(E),
    ao: Float32Array.from(A),
    partIds: Uint32Array.from(I),
    indices: Uint32Array.from(out),
  };
  model.triangles = out.length / 3;
  return model;
}
/* 
                                                                                                              
                                                                  
 */
export class Bake {
  constructor(lo, hi, cs, o = {}) {
    Object.assign(
      this,
      { reach: 0.3, sunReach: 0.25, floor: 0.25, key: null, keyK: 0.5, sun: null, gain: 1.25, lift: 1 },
      o,
    );
    this.lo = lo.map((v) => v - cs * 2);
    this.cs = cs;
    [this.nx, this.ny, this.nz] = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / cs) + 4);
    this.occ = new Uint8Array(this.nx * this.ny * this.nz);
    this.memo = new Map();
    const D = [];
    const n = 26;
    for (let i = 0; i < n; i++) {
      const z = 1 - (2 * (i + 0.5)) / n,
        r = Math.sqrt(1 - z * z),
        a = i * 2.39996;
      D.push(r * Math.cos(a), z, r * Math.sin(a));
    }
    this.D = D;
    if (this.sun) {
      const L = this.sun,
        u = G.perp(L),
        w2 = cross(L, u);
      this.J = [
        [0, 0],
        [0.05, 0.02],
        [-0.04, 0.04],
        [0, -0.05],
      ].map(([a, b]) => norm(madd(madd(L, u, a), w2, b)));
    }
  }
  fill(mesh) {
    const { positions: P, indices: I } = mesh,
      [ox, oy, oz] = this.lo,
      q = 1 / this.cs,
      { nx, ny, nz, occ } = this;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = (P[a] - ox) * q,
        ay = (P[a + 1] - oy) * q,
        az = (P[a + 2] - oz) * q;
      const ux = (P[b] - P[a]) * q,
        uy = (P[b + 1] - P[a + 1]) * q,
        uz = (P[b + 2] - P[a + 2]) * q,
        vx = (P[c] - P[a]) * q,
        vy = (P[c + 1] - P[a + 1]) * q,
        vz = (P[c + 2] - P[a + 2]) * q;
      if (
        (ax < 0 && ax + ux < 0 && ax + vx < 0) ||
        (ax > nx && ax + ux > nx && ax + vx > nx) ||
        (ay < 0 && ay + uy < 0 && ay + vy < 0) ||
        (ay > ny && ay + uy > ny && ay + vy > ny) ||
        (az < 0 && az + uz < 0 && az + vz < 0) ||
        (az > nz && az + uz > nz && az + vz > nz)
      )
        continue;
      const n = Math.min(
        400,
        Math.ceil(
          Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) * 1.4,
        ) || 1,
      );
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const x = (ax + (ux * i + vx * j) / n) | 0,
            y = (ay + (uy * i + vy * j) / n) | 0,
            z = (az + (uz * i + vz * j) / n) | 0;
          if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) occ[(z * ny + y) * nx + x] = 1;
        }
    }
  }
  /*                                             */
  march(x, y, z, dx, dy, dz, R) {
    const { nx, ny, nz, occ } = this;
    for (let m = 1; m < R; m += 0.9 + m * 0.12) {
      const a = (x + dx * m) | 0,
        b = (y + dy * m) | 0,
        c = (z + dz * m) | 0;
      if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) return -1;
      if (occ[(c * ny + b) * nx + a]) return m;
    }
    return -1;
  }
  at(px, py, pz, nx_, ny_, nz_) {
    const cs = this.cs,
      x = (px - this.lo[0]) / cs + nx_ * 1.6,
      y = (py - this.lo[1]) / cs + ny_ * 1.6,
      z = (pz - this.lo[2]) / cs + nz_ * 1.6;
    const cell = ((z | 0) * this.ny + (y | 0)) * this.nx + (x | 0),
      key = cell * 27 + (Math.round(nx_ * 1.2) + 1) * 9 + (Math.round(ny_ * 1.2) + 1) * 3 + Math.round(nz_ * 1.2) + 1;
    let v = this.memo.get(key);
    if (v) return v;
    const D = this.D,
      R = this.reach / cs;
    let s = 0,
      w = 0;
    for (let d = 0; d < D.length; d += 3) {
      const ct = D[d] * nx_ + D[d + 1] * ny_ + D[d + 2] * nz_;
      if (ct < 0.25) continue;
      w += ct;
      const h = this.march(x, y, z, D[d], D[d + 1], D[d + 2], R);
      s += ct * (h < 0 ? 1 : (h / R) ** 1.3 * 0.8);
    }
    let ao = w ? s / w : 1;
    ao = clamp(1 - (1 - ao) * this.gain, 0, 1);
    if (this.key) {
      let vis = 0;
      const K = this.key(px, py, pz),
        RK = R * 1.6;
      for (const t of K) {
        const dx = t[0] - px,
          dy = t[1] - py,
          dz = t[2] - pz,
          l = Math.hypot(dx, dy, dz) || 1;
        const ct = (dx * nx_ + dy * ny_ + dz * nz_) / l;
        if (ct < 0.05) {
          vis += 0.35;
          continue;
        }
        const h = this.march(x, y, z, dx / l, dy / l, dz / l, Math.min(RK, l / cs));
        vis += h < 0 ? 1 : (0.5 * h) / RK;
      }
      ao *= 1 - this.keyK * (1 - vis / K.length);
    }
    let sh = 0;
    if (this.sun) {
      const L = this.sun,
        ct = L[0] * nx_ + L[1] * ny_ + L[2] * nz_,
        RS = this.sunReach / cs;
      if (ct > 0.02) {
        for (const d of this.J) {
          const h = this.march(x, y, z, d[0], d[1], d[2], RS);
          if (h >= 0) sh += 0.25 * (1 - smooth(0.6, 1, h / RS));
        }
      }
    }
    v = [this.floor + (1 - this.floor) * ao, sh];
    this.memo.set(key, v);
    return v;
  }
  apply(model, broad, ease = 1) {
    const { positions: P, normals: N, ao, edges, partIds } = model.mesh;
    const kind = model.parts.map((p) => finOf(p.name)?.k);
    for (let i = 0; i < ao.length; i++) {
      const kd = kind[partIds[i]],
        x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2];
      if (kd === S_.GLOW || kd === S_.SCREEN) {
        ao[i] = 1;
        continue;
      }
      const [a, s] = this.at(x, y, z, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      const b = broad ? broad(x, y, z) : 1;
      ao[i] = lerp(b, Math.min(1, a * this.lift) * b, ease);
      if (kd !== S_.DIAL) edges[i] = LIT0 + s * LITS * ease;
    }
  }
}
export const LIT0 = 200,
  LITS = 8;
/*                                                     */
export function place(model, F) {
  const { positions: P, normals: N } = model.mesh,
    mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2],
      a = N[i],
      b = N[i + 1],
      c = N[i + 2];
    for (let r = 0; r < 3; r++) {
      const v = F[r] * x + F[4 + r] * y + F[8 + r] * z + F[12 + r];
      P[i + r] = v;
      N[i + r] = F[r] * a + F[4 + r] * b + F[8 + r] * c;
      if (v < mn[r]) mn[r] = v;
      if (v > mx[r]) mx[r] = v;
    }
  }
  model.bounds = { min: mn, max: mx };
  for (const p of model.parts) p.bounds = { min: mn, max: mx };
  return model;
}
/*                                                                                            */
export function buildLevels(
  gen,
  { F, fill, remap, e = 0.012, bake, around, broad, levels = [0, 1, 2], name = 'deep', str = formStrength() },
) {
  const t0 = performance.now();
  let xd = null;
  const make = (q) => {
    const K = new Deep(23, q, e, str);
    K.fill = fill;
    K.remap = remap;
    const xw = q ? null : x13droomsWatch(K, name);
    gen(K);
    if (xw) xd = xw();
    const m = K.build(name + q);
    return split(m, e * [6, 10, 30][q]);
  };
  const src = make(0);
  const g = 1 + (str - 1) * 0.8;
  const B = new Bake(bake.lo, bake.hi, bake.cs, {
    ...bake,
    gain: (bake.gain ?? 1.25) * g,
    keyK: Math.min(0.85, (bake.keyK ?? 0.5) * g),
  });
  B.fill(src.mesh);
  if (around) B.fill(around);
  const out = levels.map((q) => {
    const m = q ? make(q) : src;
    B.apply(m, broad, [1, 1, 0.6][q]);
    return place(m, F);
  });
  B.occ = B.memo = null;
  if (xd && out[0]) out[0].mesh.x13drooms = xd;
  out.ms = performance.now() - t0;
  return out;
}
/*                                                      */
export function wallWith(K, m, R, holes, y = 0) {
  const xs = [...new Set([R[0], R[2], ...holes.flatMap((h) => [h[0], h[2]])])]
    .filter((v) => v >= R[0] && v <= R[2])
    .sort((a, b) => a - b);
  const zs = [...new Set([R[1], R[3], ...holes.flatMap((h) => [h[1], h[3]])])]
    .filter((v) => v >= R[1] && v <= R[3])
    .sort((a, b) => a - b);
  for (let j = 0; j < zs.length - 1; j++) {
    let s = null;
    const zc = (zs[j] + zs[j + 1]) / 2;
    for (let i = 0; i <= xs.length - 1; i++) {
      const xc = i < xs.length - 1 ? (xs[i] + xs[i + 1]) / 2 : 0,
        open = i < xs.length - 1 && !holes.some((h) => xc > h[0] && xc < h[2] && zc > h[1] && zc < h[3]);
      if (open && s === null) s = xs[i];
      if (!open && s !== null) {
        flatY(K, m, s, zs[j], xs[i], zs[j + 1], y);
        s = null;
      }
    }
  }
}
/*                                                                   */
export const down = (K, x, fn) => K.at(M(T(x, 0, 0), RY(-PI / 2)), fn);
/*                                                                                                  */
export function housing(K, m, w, h, d, { lift = 0.05, bezel = 0.03, trim = m, hood = 0, feet = true, fins = 0 } = {}) {
  const hw = w / 2,
    hd = d / 2;
  bezel *= K.f(1.4);
  hood *= K.f(1);
  bx(K, 'pntD', -hw + 0.05, -lift - 0.1, -hd + 0.05, hw - 0.05, 0.01, hd - 0.05, 0.004);
  blk(K, m, w, h, d, [0, h / 2, 0], 0.014);
  if (bezel) {
    const t = 0.018;
    for (const s of [-1, 1]) {
      bx(K, trim, -hw - 0.006, h - 0.03, s * (hd - t + 0.004), hw + 0.006, h + bezel, s * (hd + 0.006), 0.006);
      bx(K, trim, s * (hw - t + 0.004), h - 0.03, -hd, s * (hw + 0.006), h + bezel, hd, 0.006);
    }
  }
  if (hood) {
    K.at(RY(PI / 2), () => {
      for (const s of [-1, 1])
        slabZ(
          K,
          trim,
          fillet(
            [
              [hd - 0.1, h - 0.02],
              [hd + 0.008, h - 0.02],
              [hd + 0.008, h + hood],
              [hd - 0.03, h + hood],
            ],
            0.012,
            K.L(3, 2, 1),
          ),
          0.012,
          0.003,
          s * (hw + 0.004),
        );
    });
    bx(K, trim, -hw - 0.01, h - 0.02, -hd - 0.012, hw + 0.01, h + hood, -hd + 0.004, 0.006);
  }
  if (feet)
    for (const s of [-1, 1])
      for (const e of [-0.3, 0.3]) {
        gusset(K, 'millS', s * (hw - 0.004), -lift, e * d, 0.07, lift + h * 0.55, s, 0.016, false);
        bx(K, 'millS', s * (hw - 0.01), -lift, e * d - 0.035, s * (hw + 0.085), -lift + 0.012, e * d + 0.035, 0.003);
        bolt(K, [s * (hw + 0.06), -lift + 0.012, e * d + 0.022], 0.008);
      }
  if (fins && !K.far)
    for (let i = 0; i < fins; i++) {
      const x = lerp(-hw * 0.7, hw * 0.7, i / (fins - 1));
      bx(K, m, x - 0.006, 0.01, hd - 0.005, x + 0.006, h - 0.035, hd + 0.025, 0.003);
    }
}
