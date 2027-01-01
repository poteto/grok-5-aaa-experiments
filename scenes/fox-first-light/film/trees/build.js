import {
  rng,
  nrm,
  nv,
  add,
  sub,
  dot,
  cross,
  len,
  mixv,
  perp,
  clamp,
  sat,
  lerp,
  sstep,
  TAU,
  un8,
  sn8,
  Buf,
  vnoise,
  hash2,
} from './util.js';
import { grow, LIBRARY } from './grow.js';
import { SPRAYS as SPRAYS0 } from './sprays.js';
import { TILES, TFILL, rework, hasCrown } from './crown.js';
import { buildTwigCrown } from './crownbuild.js';
const SPRAYS = [...SPRAYS0, ...TILES];

export const VW = 8,
  SW = 12;
export const K_BIRCH = 0,
  K_DEAD = 1,
  K_SNOW = 2,
  K_END = 3,
  K_SPRUCE = 4,
  K_PINE = 5;

const FILL0 = [
  0.109, 0.085, 0.099, 0.081, 0.117, 0.135, 0.117, 0.094, 0.02, 0.144, 0.401, 0.371, 0.453, 0.455, 0.34, 0.302,
];
export const FILL = [...FILL0, ...TFILL];

export const LOOK = {
  twig: [0.095, 0.078, 0.068],
  twig2: [0.135, 0.11, 0.095],
  limb: [0.1, 0.085, 0.078],
  white: [0.52, 0.51, 0.5],
  dead: [0.15, 0.135, 0.125],
  needle: [0.036, 0.054, 0.038],
  needle2: [0.05, 0.07, 0.046],
  sbark: [0.12, 0.09, 0.075],
  pine: [0.042, 0.058, 0.04],
  pine2: [0.058, 0.076, 0.05],
  pbark: [0.28, 0.16, 0.1],
  pbark0: [0.13, 0.105, 0.09],
  tau: 0.55,
};

class Mesh {
  constructor() {
    this.v = new Buf(VW, 8192);
    this.i = [];
  }
  vert(x, y, z, n, u, v, m0, m1) {
    const B = this.v,
      o = B.next();
    B.f[o] = x;
    B.f[o + 1] = y;
    B.f[o + 2] = z;
    B.u[o + 3] = n;
    B.f[o + 4] = u;
    B.f[o + 5] = v;
    B.u[o + 6] = m0;
    B.u[o + 7] = m1;
    return B.n - 1;
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
}

function lightField(T, sunEl) {
  const conifer = T.kind !== 'birch';
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    y1 = T.h + 0.5;
  const ext = (p, m) => {
    x0 = Math.min(x0, p[0] - m);
    x1 = Math.max(x1, p[0] + m);
    z0 = Math.min(z0, p[2] - m);
    z1 = Math.max(z1, p[2] + m);
  };
  for (const l of T.limbs) for (const p of l.p) ext(p, 0.3);
  for (const s of T.sprays) {
    ext(s.a, s.L * 0.4);
    ext(s.b, s.L * 0.4);
  }
  const cs = Math.max(0.25, Math.max(x1 - x0, z1 - z0, y1 / 2) / 20);
  const nx = Math.ceil((x1 - x0) / cs) + 1,
    ny = Math.ceil(y1 / cs) + 1,
    nz = Math.ceil((z1 - z0) / cs) + 1;
  const D = new Float32Array(nx * ny * nz),
    inv = 1 / (cs * cs * cs);
  const splat = (x, y, z, a) => {
    const fx = (x - x0) / cs,
      fy = y / cs,
      fz = (z - z0) / cs;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return;
    const u = fx - i,
      v = fy - j,
      w = fz - k,
      o = (j * nz + k) * nx + i,
      sy = nx * nz;
    a *= inv;
    D[o] += a * (1 - u) * (1 - v) * (1 - w);
    D[o + 1] += a * u * (1 - v) * (1 - w);
    D[o + nx] += a * (1 - u) * (1 - v) * w;
    D[o + nx + 1] += a * u * (1 - v) * w;
    D[o + sy] += a * (1 - u) * v * (1 - w);
    D[o + sy + 1] += a * u * v * (1 - w);
    D[o + sy + nx] += a * (1 - u) * v * w;
    D[o + sy + nx + 1] += a * u * v * w;
  };
  const K = conifer ? 0.9 : 1.9;
  for (const s of T.sprays) {
    const S = SPRAYS[s.tpl],
      A = s.L * s.L * 2 * S.hw * (s.wid || 1) * FILL[s.tpl] * (s.gain || 1) * K;
    for (let q = 0; q < 4; q++) {
      const p = mixv(s.a, s.b, 0.2 + q * 0.22);
      splat(p[0], p[1], p[2], A / 4);
    }
  }
  for (const l of T.limbs)
    for (let i = 1; i < l.p.length; i++) {
      const a = l.p[i - 1],
        b = l.p[i],
        L = len(sub(b, a)),
        n = Math.ceil(L / cs);
      for (let q = 0; q < n; q++) {
        const p = mixv(a, b, (q + 0.5) / n);
        splat(p[0], p[1], p[2], (L / n) * l.r[i] * 2 * 1.5);
      }
    }
  const at = (x, y, z) => {
    const i = Math.round((x - x0) / cs),
      j = Math.round(y / cs),
      k = Math.round((z - z0) / cs);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : D[(j * nz + k) * nx + i];
  };
  const march = (p, d) => {
    let t = 0;
    const st = cs;
    for (let s = 0.7; s < 40; s += 1) {
      const v = at(p[0] + d[0] * s * st, p[1] + d[1] * s * st, p[2] + d[2] * s * st);
      if (v < 0) break;
      t += v * st;
    }
    return t;
  };
  const N = nx * ny * nz,
    V = new Float32Array(N * 5);
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl);
  const dirs = [0, 1, 2].map((k) => [ce * Math.cos((k * TAU) / 3), se, ce * Math.sin((k * TAU) / 3)]);
  const sky = [
    [0, 1, 0],
    [0.7, 0.7, 0],
    [-0.7, 0.7, 0],
    [0, 0.7, 0.7],
    [0, 0.7, -0.7],
  ];
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const p = [x0 + i * cs, j * cs, z0 + k * cs],
          o = ((j * nz + k) * nx + i) * 5;
        for (let c = 0; c < 3; c++) V[o + c] = Math.exp(-march(p, dirs[c]));
        let a = 0;
        for (const d of sky) a += Math.exp(-march(p, d) * 0.8);
        V[o + 4] = a / 5;
      }
  const out = [0, 0, 0, 0, 0];
  return {
    sample(p) {
      const fx = clamp((p[0] - x0) / cs, 0, nx - 1.001),
        fy = clamp(p[1] / cs, 0, ny - 1.001),
        fz = clamp((p[2] - z0) / cs, 0, nz - 1.001);
      const i = fx | 0,
        j = fy | 0,
        k = fz | 0,
        u = fx - i,
        v = fy - j,
        w = fz - k;
      out.fill(0);
      for (let c = 0; c < 8; c++) {
        const a = c & 1,
          b = (c >> 1) & 1,
          e = c >> 2,
          wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w),
          o = (((j + b) * nz + k + e) * nx + i + a) * 5;
        for (let q = 0; q < 5; q++) out[q] += V[o + q] * wt;
      }
      return out;
    },
  };
}

function catmull(P, i, t) {
  const a = P[Math.max(0, i - 1)],
    b = P[i],
    c = P[i + 1],
    d = P[Math.min(P.length - 1, i + 2)];
  const f = (k) =>
    0.5 *
    (2 * b[k] +
      (c[k] - a[k]) * t +
      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  return [f(0), f(1), f(2)];
}

function whiteOf(T, r) {
  return T.kind !== 'birch' ? 0 : sstep(0.008, 0.024, r);
}

function tube(M, T, l, LF, o) {
  const R = rng(Math.floor(l.seed * 1e6) + 3);
  const sides = o.sides,
    P = l.p,
    n = P.length;
  const S = [];
  let acc = 0;
  const cum = [0];
  for (let i = 1; i < n; i++) {
    acc += len(sub(P[i], P[i - 1]));
    cum.push(acc);
  }
  const end = o.end ?? n - 1;
  for (let i = 0; i < end; i += o.stride || 1) {
    const j = Math.min(end, i + (o.stride || 1)),
      segL = cum[j] - cum[i];
    let k = 1;
    if (o.fine && P[i][1] < o.fineTop) k = Math.max(1, Math.ceil(segL / (P[j][1] < -0.1 ? 0.3 : o.fine)));
    else if (o.smooth) k = Math.max(1, Math.ceil(segL / o.smooth));
    for (let q = 0; q < k; q++) {
      const t = q / k;
      S.push({ p: k > 1 && j === i + 1 ? catmull(P, i, t) : P[i], r: lerp(l.r[i], l.r[j], t), s: cum[i] + segL * t });
    }
  }
  S.push({ p: P[end], r: l.r[end], s: cum[end] });
  const kind = o.kind,
    stem = !!l.stem,
    r0 = l.r0 || l.r[0];
  const seed = l.seed;
  const lobes = 3 + Math.floor(R() * 3),
    ph = R() * TAU,
    ph2 = R() * TAU,
    ph3 = R() * TAU;
  const flare = stem ? (T.kind !== 'birch' ? 0.4 : 0.35 + 0.25 * R()) * sstep(0.03, 0.12, r0) : 0;
  const roots = [];
  if (stem && o.fine)
    for (let k = 0; k < lobes + 1; k++)
      roots.push([(k / (lobes + 1)) * TAU + R.r(-0.4, 0.4), R.r(0.5, 1.2), R.r(0.25, 0.45)]);
  const ev = o.fine ? l.ev || [] : [];
  const crust = stem ? l.crust || 0 : 0;
  let d0 = nv(sub(S[1].p, S[0].p));
  let A = stem ? [1, 0, 0] : perp(d0)[0];
  const first = M.v.n,
    W = sides + 1;
  const jag = [];
  for (let k = 0; k < sides; k++) jag.push(R());
  const total = cum[n - 1];
  const collar = o.collar || 0;
  for (let q = 0; q < S.length; q++) {
    const { p, r, s } = S[q];
    const a = S[Math.max(0, q - 1)].p,
      b = S[Math.min(S.length - 1, q + 1)].p;
    const d = nv(sub(b, a));
    A = nv(add(A, d, -dot(A, d)));
    const B = cross(d, A);
    const lf = LF.sample(p),
      ao = stem ? lerp(0.75, 1, sstep(-0.1, 0.6, p[1])) * lerp(0.6, 1, lf[4]) : lerp(0.55, 1, lf[4]);
    const y = Math.max(0, p[1]);
    const white =
      kind === K_BIRCH || kind === K_DEAD ? (stem || l.leader ? whiteOf(T, r) : sstep(0.016, 0.04, r) * 0.8) : 0;
    const sway = stem ? 0.15 * sat(y / T.H) ** 2 : Math.min(1, (l.w0 || 0) + (0.3 * s) / Math.max(total, 0.5));
    let rr = r;
    if (collar) rr *= 1 + 0.55 * Math.exp(-Math.max(0, s - collar * 0.8) / (r * 2.2 + 0.01));
    const fineW = o.fine ? 1 - sstep(o.fineTop - 1.2, o.fineTop, p[1]) : 0;
    const cr =
      crust > 50
        ? 1
        : kind === K_PINE
          ? stem
            ? sat(1.6 - (y / crust) * 1.3)
            : 0
          : crust > 0
            ? sat(1.2 - y / (crust * 1.4))
            : 0;
    const m1 = un8(kind / 8, seed, Math.min(1, r0 / 0.5), fineW);
    for (let k = 0; k <= sides; k++) {
      const th = ((k % sides) / sides) * TAU,
        c = Math.cos(th),
        sn = Math.sin(th);
      let nx, ny, nz;
      if (stem) {
        nx = c;
        ny = 0;
        nz = sn;
      } else {
        nx = A[0] * c + B[0] * sn;
        ny = A[1] * c + B[1] * sn;
        nz = A[2] * c + B[2] * sn;
      }
      let m = 1,
        mark = 0;
      if (stem) {
        const fl = Math.exp(-y / (0.25 + r0 * 1.5));
        m += flare * fl * (0.6 + 0.4 * Math.sin(th * lobes + ph));
        m += 0.045 * Math.sin(2 * th + ph2 + y * 0.3) + 0.03 * Math.sin(3 * th + ph3 - y * 0.5);
        if (fineW > 0) {
          let e = 0;
          for (const rt of roots) {
            let da = Math.abs(th - rt[0]) % TAU;
            if (da > Math.PI) da = TAU - da;
            e += rt[1] * Math.exp(-(da * da) / (rt[2] * rt[2])) * Math.exp(-y / (0.18 + r0 * 1.2));
          }
          m += e * 0.55 * fineW * sstep(0.04, 0.12, r0);
          m += fineW * 0.05 * (vnoise(c * 1.5 + y * 1.3 + ph, sn * 1.5 - y * 0.7, 5) - 0.5) * 2;
          for (const E of ev) {
            const dy = (y - E.y) / E.h;
            if (dy > 3 || dy < -3) continue;
            let da = (th - E.th) % TAU;
            if (da > Math.PI) da -= TAU;
            if (da < -Math.PI) da += TAU;
            const dx = (da * r) / E.w;
            if (dx > 3 || dx < -3) continue;
            const g = Math.exp(-(dx * dx + dy * dy));
            if (E.burl) {
              m += E.rise * Math.pow(g, 0.7) * (0.8 + 0.4 * vnoise(th * 9, y * 14, 9)) * fineW;
              mark = Math.max(mark, E.dark * sstep(0.15, 0.6, g));
            } else {
              m += E.rise * g * fineW - E.rise * 0.5 * Math.exp(-(dx * dx + dy * dy) * 6) * fineW;
              const ch = Math.exp(-((dy + 0.6 + Math.abs(dx) * 0.9) ** 2) * 3) * Math.exp(-dx * dx * 0.5);
              mark = Math.max(mark, E.dark * Math.max(sstep(0.3, 0.8, g), ch * 0.8));
            }
          }
        }
      } else if (o.fine) m += 0.06 * Math.sin(3 * th + ph + s * 2);
      let px = p[0] + nx * rr * m,
        py = p[1] + ny * rr * m,
        pz = p[2] + nz * rr * m;
      if (l.broken && q === S.length - 1) {
        const e = (jag[k % sides] - 0.3) * r * (stem ? 2.5 : 1.5);
        px += d[0] * e;
        py += d[1] * e;
        pz += d[2] * e;
      }
      M.vert(px, py, pz, sn8(nx, ny, nz, sway), k / sides, s, un8(ao, white, cr, mark), m1);
    }
    if (q) {
      const b0 = first + (q - 1) * W,
        b1 = b0 + W;
      for (let k = 0; k < sides; k++) M.quad(b0 + k, b1 + k, b1 + k + 1, b0 + k + 1);
    }
  }
  if (stem || o.fine) {
    const F = M.v.f,
      U = M.v.u;
    for (let q = 1; q < S.length - 1; q++)
      for (let k = 0; k <= sides; k++) {
        const kk = k % sides,
          row = first + q * W;
        const a = (row + ((kk + sides - 1) % sides)) * VW,
          b = (row + ((kk + 1) % sides)) * VW,
          c = (row - W + kk) * VW,
          e = (row + W + kk) * VW;
        const ux = F[b] - F[a],
          uy = F[b + 1] - F[a + 1],
          uz = F[b + 2] - F[a + 2],
          vx = F[e] - F[c],
          vy = F[e + 1] - F[c + 1],
          vz = F[e + 2] - F[c + 2];
        let nn = nrm(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        const o2 = (row + k) * VW,
          w = U[o2 + 3],
          ox = ((w << 24) >> 24) / 127,
          oy = ((w << 16) >> 24) / 127,
          oz = ((w << 8) >> 24) / 127;
        if (nn[0] * ox + nn[1] * oy + nn[2] * oz < 0) nn = [-nn[0], -nn[1], -nn[2]];
        U[o2 + 3] = sn8(nn[0], nn[1], nn[2], (w >> 24) / 127);
      }
  }
  if (l.broken && end === n - 1) {
    const { p, r } = S[S.length - 1],
      d = nv(sub(p, S[S.length - 2].p)),
      row = first + (S.length - 1) * W;
    const m0 = un8(0.7, 0, 0, 0),
      m1 = un8(K_END / 8, seed, 0.2, 0);
    const c = M.vert(
      p[0] - d[0] * r * 0.5,
      p[1] - d[1] * r * 0.5,
      p[2] - d[2] * r * 0.5,
      sn8(d[0], d[1], d[2], 0),
      0.5,
      0.5,
      m0,
      m1,
    );
    const b0 = M.v.n;
    for (let k = 0; k <= sides; k++) {
      const o2 = (row + k) * VW,
        F = M.v.f;
      const th = (k / sides) * TAU;
      M.vert(
        F[o2],
        F[o2 + 1],
        F[o2 + 2],
        sn8(d[0], d[1], d[2], 0),
        0.5 + 0.5 * Math.cos(th),
        0.5 + 0.5 * Math.sin(th),
        m0,
        m1,
      );
      if (k) M.i.push(c, b0 + k - 1, b0 + k);
    }
  }
}

function strand(B, a, ra, b, rb, col, ao, tpl, sway, rank, gain, lf, side, mode) {
  const o = B.next(),
    f = B.f,
    u = B.u;
  f[o] = a[0];
  f[o + 1] = a[1];
  f[o + 2] = a[2];
  f[o + 3] = ra;
  f[o + 4] = b[0];
  f[o + 5] = b[1];
  f[o + 6] = b[2];
  f[o + 7] = rb;
  u[o + 8] = un8(Math.sqrt(col[0]), Math.sqrt(col[1]), Math.sqrt(col[2]), ao);
  u[o + 9] = ((tpl & 255) | ((sat(sway) * 255) << 8) | ((sat(rank) * 255) << 16) | ((sat(gain / 4) * 255) << 24)) >>> 0;
  u[o + 10] = un8(lf[0], lf[1], lf[2], lf[3]);
  u[o + 11] = sn8(side[0], side[1], side[2], (mode / 127) * 1.0);
}

function limbCol(T, l, r, tone) {
  if (T.kind === 'spruce') return LOOK.sbark;
  if (T.kind === 'pine') return l.dead ? LOOK.dead : LOOK.pbark.map((v) => v * 0.7);
  if (l.dead || T.spec.dead)
    return mixv(
      LOOK.dead.map((v) => v * (0.8 + 0.4 * tone)),
      [0.42, 0.4, 0.38],
      whiteOf(T, r) * 0.8,
    );
  const base = r < 0.006 ? mixv(LOOK.twig, LOOK.limb, tone * 0.7) : mixv(LOOK.limb, LOOK.twig2, tone * 0.5);
  return mixv(base, LOOK.white, l.stem || l.leader ? sstep(0.006, 0.02, r) * 0.9 : sstep(0.02, 0.05, r) * 0.3);
}

export const LODS = [
  { stem: 72, fine: 0.022, fineTop: 4.2, lead: 14, limb: 8, rmin: 0.012, stride: 1 },
  { stem: 12, fine: 0, lead: 7, limb: 5, rmin: 0.03, stride: 1 },
  { stem: 6, fine: 0, lead: 4, limb: 3, rmin: 0.06, stride: 2 },
];

export const crownable = (i) => hasCrown(LIBRARY[i]);
export function buildTree(idx, sunEl = 0.13, specOverride, crown = false) {
  const spec = specOverride || LIBRARY[idx];
  const T = grow(spec),
    R = rng(spec.seed + 7);
  if (crown) rework(T, spec);
  const conifer = T.kind !== 'birch';
  const sil = Math.max(1, 2 * T.cr * Math.max(1, T.h - T.clo) * 0.7);
  const sarea = (s) => s.L * s.L * 2 * SPRAYS[s.tpl].hw * (s.wid || 1) * FILL[s.tpl];
  let area = 0;
  for (const s of T.sprays) area += sarea(s);
  if (crown) {
    area = 0;
    for (const s of T.sprays) area += sarea(s) * s.gain;
  } else if (!conifer && !spec.dead && area > 0) {
    const cell = Math.max(0.6, T.cr * 0.45),
      grid = new Map(),
      keyOf = (s) => {
        const m = mixv(s.a, s.b, 0.5);
        return [Math.floor(m[0] / cell), Math.floor(m[1] / cell), Math.floor(m[2] / cell)];
      };
    const K3 = (a, b, c) => (a + 64) * 16384 + (b + 64) * 128 + (c + 64);
    for (const s of T.sprays) {
      s.k = keyOf(s);
      const k = K3(...s.k);
      grid.set(k, (grid.get(k) || 0) + sarea(s));
    }
    let mean = 0;
    for (const s of T.sprays) {
      let v = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++)
            v += (grid.get(K3(s.k[0] + a, s.k[1] + b, s.k[2] + c)) || 0) * (a | b | c ? 0.5 : 1);
      s.loc = v;
      mean += v;
    }
    mean /= T.sprays.length;
    area = 0;
    for (const s of T.sprays) {
      const cl = s.clump ?? 0.5;
      s.eq = s.dead
        ? 1
        : clamp(Math.pow(mean / Math.max(s.loc, 1e-6), 0.2), 0.7, 1.3) * (T.h < 7 ? 1 : lerp(0.5, 1.5, cl));
      area += sarea(s) * s.eq;
    }
    let g = ((spec.tau ?? LOOK.tau) * sil) / area;
    if (g < 0.9) {
      const sc = clamp(Math.sqrt(g / 0.9), 0.85, 1);
      for (const s of T.sprays)
        if (!s.dead) {
          s.L *= sc;
          s.b = mixv(s.a, s.b, sc);
        }
      g /= sc * sc;
      if (g < 0.85) {
        const k = g / 0.85;
        let kept = 0,
          all = 0;
        T.sprays = T.sprays.filter((s) => {
          if (s.dead) return true;
          const w = sarea(s) * s.eq;
          all += w;
          if (R() < k * s.eq * s.eq) {
            kept += w;
            return true;
          }
          return false;
        });
        g *= all / Math.max(kept, 1e-6);
      }
    }
    g = clamp(g, 0.8, 1.4);
    area = 0;
    for (const s of T.sprays) {
      if (!s.dead) s.gain = clamp(g * lerp(1, s.eq, 0.6), 0.5, 1.5);
      area += sarea(s) * (s.gain || 1);
    }
  }
  const LF = lightField(T, sunEl);
  if (crown) return buildCrown(idx, spec, T, R, LF, K_BIRCH, area, sil);
  const kind = T.kind === 'pine' ? K_PINE : conifer ? K_SPRUCE : spec.dead ? K_DEAD : K_BIRCH;
  const parentR = new Map();
  for (const l of T.limbs) for (const k of l.kids) parentR.set(k.c, l.r[k.i]);
  const solidAt = (l, lod) =>
    (lod < 2 && (l.stem || l.leader)) ||
    (T.kind !== 'spruce' && l.r[0] >= LODS[lod].rmin && lod < 2) ||
    (l.stub && lod < 2);
  const meshes = LODS.map((Lo, lod) => {
    const M = new Mesh();
    if (lod === 2) {
      for (const l of T.limbs)
        if ((l.stem || l.leader) && l.r[0] > 0.025)
          tube(M, T, l, LF, { sides: l.stem ? 7 : 5, kind, stride: 2, collar: l.stem ? 0 : parentR.get(l) || 0.1 });
      return { v: M.v.out(), i: new Uint32Array(M.i) };
    }
    for (const l of T.limbs) {
      if (!solidAt(l, lod)) continue;
      const r0 = l.r[0];
      let end = l.p.length - 1;
      if (!l.stem && !l.leader && !l.broken) {
        while (end > 1 && l.r[end] < 0.008) end--;
      }
      l.cut = end;
      if (l.stem) {
        const small = l.r0 < 0.04;
        const sides =
          lod === 0
            ? small
              ? 10
              : Math.round(clamp(l.r0 * 400, 28, 72))
            : Math.max(5, small ? Lo.stem >> 1 : Lo.stem);
        tube(M, T, l, LF, {
          sides,
          kind,
          fine: lod === 0 && !small ? clamp(l.r0 * 0.22, 0.025, 0.04) : 0,
          fineTop: conifer ? 3 : Lo.fineTop,
          stride: Lo.stride,
          smooth: lod === 0 ? 0.4 : 0,
        });
      } else if (l.leader)
        tube(M, T, l, LF, {
          sides: Lo.lead,
          kind,
          stride: Lo.stride,
          collar: parentR.get(l) || 0.1,
          smooth: lod === 0 ? 0.35 : 0,
          fine: lod === 0 ? 0.08 : 0,
          fineTop: 6,
        });
      else
        tube(M, T, l, LF, {
          sides: lod === 0 ? (r0 > 0.04 ? 9 : r0 > 0.02 ? 6 : 4) : r0 > 0.04 ? 5 : 4,
          kind: l.dead && !conifer ? K_DEAD : kind,
          end,
          collar: parentR.get(l) || 0.05,
        });
    }
    return { v: M.v.out(), i: new Uint32Array(M.i) };
  });
  const core = [[], [], []],
    fine = [];
  for (const l of T.limbs) {
    if (l.stem || l.leader) continue;
    const tone = R(),
      n = l.p.length;
    const segs = [];
    for (let i = 0; i < n - 1; i++) segs.push(i);
    const imp = l.r[0];
    const rank = R();
    for (const i of segs) {
      const a = l.p[i],
        b = l.p[i + 1],
        ra = l.r[i],
        rb = Math.max(0.001, l.r[i + 1]);
      const lf = Array.from(LF.sample(mixv(a, b, 0.5)));
      const rec = {
        a,
        b,
        ra,
        rb,
        col: limbCol(T, l, ra, tone),
        lf,
        tpl: 0,
        sway: Math.min(1, (l.w0 || 0) + (0.3 * i) / n),
        rank,
        gain: 1,
        side: [0, 0, 0],
        mode: 0,
      };
      const inMesh = (k) => solidAt(l, k) && i < (l.cut ?? n - 1);
      if (T.kind === 'spruce' && !l.dead) {
        if (i < 1) for (let k = 0; k < 2; k++) core[k].push(rec);
        continue;
      }
      const skel = !conifer && (l.lvl === 1 || (l.lvl === 2 && imp > 0.01));
      if (solidAt(l, 0) || imp > 0.016 || skel) {
        const j2 = Math.min(n - 1, i + 2),
          long = { ...rec, b: l.p[j2], rb: Math.max(0.002, l.r[j2]) };
        if (!inMesh(0)) {
          if (imp > 0.016 || solidAt(l, 0)) core[0].push(rec);
          else if (i % 2 === 0) core[0].push(long);
        }
        if (!inMesh(1)) {
          if (conifer) core[1].push(rec);
          else if (i % 2 === 0 && (skel || imp > 0.02)) core[1].push(long);
        }
        if ((l.lvl <= 1 && imp > (T.h < 7 ? 0.003 : 0.01)) || (!conifer && l.lvl === 2 && imp > 0.016 && i < 4)) {
          if (i % 2) continue;
          const j = Math.min(n - 1, i + 2);
          core[2].push({ ...rec, b: l.p[j], rb: Math.max(0.006, l.r[j]), only2: 1 });
        } else {
          if (i % 2) continue;
          const j = Math.min(n - 1, i + 2);
          fine.push({ ...rec, b: l.p[j], rb: Math.max(0.003, l.r[j]), only2: 1 });
        }
      } else {
        if (!conifer && !l.dead && l.lvl >= 2) {
          if (i % 2) continue;
          const j = Math.min(n - 1, i + 2);
          rec.b = l.p[j];
          rec.rb = Math.max(0.001, l.r[j]);
        }
        fine.push(rec);
      }
    }
  }
  const tint = R();
  for (const s of T.sprays) {
    const S = SPRAYS[s.tpl],
      mid = mixv(s.a, s.b, 0.55),
      lf = Array.from(LF.sample(mid));
    const d = nv(sub(s.b, s.a)),
      L = len(sub(s.b, s.a));
    let col,
      side = [0, 0, 0],
      mode = s.flip ? 1 : 0,
      a = s.a,
      b = s.b;
    const hw = L * S.hw * (s.wid || 1);
    if (conifer) {
      col = T.kind === 'pine' ? mixv(LOOK.pine, LOOK.pine2, s.tone) : mixv(LOOK.needle, LOOK.needle2, s.tone);
      let hz = cross(d, [0, 1, 0]);
      hz = len(hz) < 0.1 ? [1, 0, 0] : nv(hz);
      if (s.flat) {
        side = nv(add(hz, [0, R.g() * 0.25, 0]));
        mode = 2 + (s.flip ? 1 : 0);
      } else if (s.comb) {
        side = nv(cross(hz, d));
        if (side[1] < 0) side = side.map((v) => -v);
        mode = 4;
        a = add(a, side, -hw * 0.55);
        b = add(b, side, -hw * 0.55);
      }
    } else if (s.dead) col = LOOK.dead.map((v) => v * (0.8 + 0.4 * s.tone));
    else col = mixv(LOOK.twig, LOOK.twig2, sat(s.tone * 0.4 + (s.clump ?? 0.5) * 0.4 + tint * 0.2));
    fine.push({
      a,
      b,
      ra: hw,
      rb: hw,
      col,
      lf,
      tpl: s.tpl + 1,
      sway: s.w,
      rank: s.clump === undefined ? R() : (1 - s.clump) * 0.55 + R() * 0.45,
      gain: s.gain || 1,
      side,
      mode,
    });
  }
  const mid = fine.filter((f) => f.only2),
    near = fine.filter((f) => !f.only2);
  for (const L of [mid, near]) {
    L.sort((p, q) => p.rank - q.rank);
    L.forEach((f, i) => (f.rank = i / L.length));
  }
  const B = new Buf(SW, 4096);
  const emit = (r) =>
    strand(B, r.a, r.ra, r.b, r.rb, r.col, r.lf[4], r.tpl, r.sway, r.rank, r.gain, r.lf, r.side, r.mode);
  const ranges = [];
  for (let k = 0; k < 3; k++) {
    const s0 = B.n;
    for (const r of core[k]) {
      r.rank = 0;
      emit(r);
    }
    ranges.push([s0, B.n - s0]);
  }
  const b0 = B.n;
  for (const l of T.limbs)
    if (l.stem || l.leader)
      for (let i = 1, i0 = 0; i < l.p.length; i++) {
        if (i < l.p.length - 1 && l.p[i][1] - l.p[i0][1] < 1.1) continue;
        const a = l.p[i0],
          b = l.p[i],
          ra0 = l.r[i0];
        i0 = i;
        if (b[1] < 0) continue;
        const lf = Array.from(LF.sample(b));
        let col = limbCol(T, l, l.r[i], 0.5);
        if (T.kind === 'pine') col = mixv(LOOK.pbark, LOOK.pbark0, sat(1.6 - (b[1] / l.crust) * 1.3));
        if (!conifer && l.crust) col = mixv(col, [0.09, 0.085, 0.08], sat(1.2 - b[1] / (l.crust * 1.4)));
        lf[3] = 1;
        emit({
          a: [a[0], Math.max(a[1], 0), a[2]],
          b,
          ra: ra0,
          rb: l.r[i],
          col,
          lf,
          tpl: 0,
          sway: 0,
          rank: 0,
          gain: 1,
          side: [0, 0, 0],
          mode: 0,
        });
      }
  const bn = B.n - b0;
  ranges[2][1] += bn;
  const m0 = B.n;
  for (const r of mid) emit(r);
  const f0 = B.n;
  for (const r of near) emit(r);
  let bx0 = 1e9,
    bx1 = -1e9,
    bz0 = 1e9,
    bz1 = -1e9;
  for (let i = 0; i < B.n; i++) {
    const o = i * SW,
      f = B.f,
      m = f[o + 3];
    for (const q of [0, 4]) {
      bx0 = Math.min(bx0, f[o + q] - m);
      bx1 = Math.max(bx1, f[o + q] + m);
      bz0 = Math.min(bz0, f[o + q + 2] - m);
      bz1 = Math.max(bz1, f[o + q + 2] + m);
    }
  }
  return {
    idx,
    name: spec.name,
    cls: spec.cls,
    kind: T.kind,
    edge: !!spec.edge,
    h: T.h,
    r: spec.d / 2,
    cr: T.cr,
    rr: T.rr,
    cx: T.cx,
    cz: T.cz,
    clo: T.clo,
    stems: spec.stems || 1,
    meshes,
    strands: B.out(),
    core: ranges,
    bole: bn,
    fine: [f0, B.n - f0],
    mid: [m0, f0 - m0],
    bake: [ranges[2][0], B.n - ranges[2][0]],
    box: [bx0, bx1, bz0, bz1],
    opacity: 1 - Math.exp(-area / sil),
  };
}

export const STANDS = [
  {
    name: 'standB1',
    kind: 'birch',
    n: 9,
    R: 9,
    mix: ['mature1', 'mature5', 'mature2', 'pole1', 'pole2', 'clump2', 'downy', 'mature6'],
  },
  {
    name: 'standB2',
    kind: 'birch',
    n: 8,
    R: 8.5,
    mix: ['mature3', 'veteran1', 'pole2', 'mature6', 'clump1', 'mature5', 'pole1'],
  },
  { name: 'standB3', kind: 'birch', n: 5, R: 6, mix: ['mature5', 'pole1', 'clump2', 'downy', 'pole2'] },
  {
    name: 'standB4',
    kind: 'birch',
    n: 9,
    R: 9,
    mix: ['veteran2', 'mature1', 'pole3', 'clump3', 'mature4', 'pole1', 'lean1'],
  },
  { name: 'standC1', kind: 'pine', n: 9, R: 8, mix: ['fir3', 'fir1', 'pine3', 'fir4', 'fir2', 'pine1'] },
  { name: 'standC2', kind: 'pine', n: 8, R: 7, mix: ['fir1', 'fir3', 'fir2', 'fir4', 'pine4'] },
  { name: 'standC3', kind: 'pine', n: 7, R: 8, mix: ['pine2', 'fir4', 'pine4', 'fir1', 'pine1'] },
  {
    name: 'standM1',
    kind: 'pine',
    n: 9,
    R: 9,
    mix: ['fir3', 'mature1', 'fir2', 'pole2', 'fir4', 'mature6', 'mature5'],
  },
  { name: 'standS1', kind: 'spruce', n: 9, R: 8, mix: ['spruce3', 'spruce2', 'fir1', 'fir4', 'spruce1'] },
  {
    name: 'wideB1',
    kind: 'birch',
    wide: 1,
    n: 24,
    R: 20,
    mix: ['mature1', 'mature5', 'mature3', 'pole2', 'clump2', 'downy', 'mature6'],
  },
  {
    name: 'wideB2',
    kind: 'birch',
    wide: 1,
    n: 22,
    R: 19,
    mix: ['mature3', 'mature4', 'pole1', 'clump1', 'mature5', 'veteran2'],
  },
  { name: 'wideC1', kind: 'pine', wide: 1, n: 24, R: 18, mix: ['fir1', 'fir3', 'fir2', 'pine3', 'fir4', 'fir1'] },
  {
    name: 'wideM1',
    kind: 'pine',
    wide: 1,
    n: 24,
    R: 20,
    mix: ['fir3', 'mature1', 'mature3', 'fir4', 'pine3', 'pole2', 'fir2'],
  },
];
export function buildStands(lib) {
  return STANDS.map((S, si) => {
    const R = rng(900 + si * 31),
      src = S.mix.map((n) => lib.find((t) => t.name === n)).filter(Boolean);
    const parts = [];
    let total = 0;
    const nk = S.wide ? 4 : S.n > 6 ? 3 : 2,
      knots = [],
      a0 = R() * TAU;
    for (let k = 0; k < nk; k++) {
      const a = a0 + (k / nk) * TAU + R.r(-0.4, 0.4),
        d = S.R * R.r(0.4, 0.7);
      knots.push([Math.cos(a) * d, Math.sin(a) * d, k === 0 ? 1.2 : R.r(0.75, 1.05)]);
    }
    const tallest = src.slice().sort((p, q) => q.h - p.h);
    for (let k = 0; k < S.n; k++) {
      const K = knots[k % nk],
        lead = k < nk;
      const t = lead ? tallest[(k + si) % Math.min(3, src.length)] : src[(k + si) % src.length];
      const a = R() * TAU,
        d = lead ? 0 : S.R * (S.wide ? 0.32 : 0.42) * Math.sqrt(R.r(0.2, 1));
      const keep = (t.kind === 'birch' ? 0.5 : 0.45) * (S.wide ? 0.45 : 1);
      const x = K[0] + Math.cos(a) * d,
        z = K[1] + Math.sin(a) * d;
      const s = clamp((lead ? R.r(1.0, 1.15) : R.r(0.6, 1.05)) * K[2], 0.55, 1.3);
      parts.push({
        t,
        x,
        z,
        y: -R.r(0, 1.5) - Math.hypot(x, z) * 0.15,
        s,
        rot: R() * TAU,
        keep,
        w: (t.kind === 'birch' ? 1 : 0.9) * R.r(0.85, 1.15),
      });
      total += t.bake[1];
    }
    const B = new Buf(SW, total);
    let top = 0,
      lo = 1e9;
    for (const P of parts) top = Math.max(top, P.t.h * P.s + P.y);
    for (const P of parts) {
      const t = P.t,
        F = t.strands,
        U = new Uint32Array(F.buffer, F.byteOffset, F.length),
        c = Math.cos(P.rot),
        s = Math.sin(P.rot);
      const tone = R.r(0.65, 1.3),
        shade = 1 - 0.4 * (1 - Math.min(1, Math.hypot(P.x, P.z) / S.R));
      lo = Math.min(lo, t.clo * P.s + P.y);
      const q = Math.round((P.rot / TAU) * 3) % 3;
      for (let i = t.bake[0]; i < t.bake[0] + t.bake[1]; i++) {
        const o = i * SW,
          w9 = U[o + 9],
          tpl = w9 & 255,
          bole = U[o + 10] >>> 24 === 255;
        const core = i < t.core[2][0] + t.core[2][1];
        if (!bole && R() > (tpl ? P.keep : core ? (S.wide ? 0.5 : 1) : S.wide ? 0.1 : 0.4)) continue;
        if (bole && S.wide && R() < 0.3) continue;
        const b = B.next();
        for (const e of [0, 4]) {
          const x = F[o + e] * P.s,
            y = F[o + e + 1] * P.s,
            z = F[o + e + 2] * P.s;
          B.f[b + e] = P.x + (c * x - s * z) * P.w;
          B.f[b + e + 1] = P.y + y;
          B.f[b + e + 2] = P.z + (s * x + c * z) * P.w;
          B.f[b + e + 3] = F[o + e + 3] * P.s * (tpl ? (S.wide ? 1.4 : 1.1) : bole ? (S.wide ? 2.2 : 1.6) : 1.5);
        }
        const w8 = U[o + 8],
          ch = (w, k) => ((w >>> (k * 8)) & 255) / 255;
        const g = bole ? 1 : Math.sqrt(tone),
          hr = sat(B.f[b + 1] / top);
        B.u[b + 8] = un8(ch(w8, 0) * g, ch(w8, 1) * g, ch(w8, 2) * g, ch(w8, 3) * shade * lerp(0.7, 1.1, hr));
        const gain = Math.min(255, Math.round((w9 >>> 24) * (tpl ? (S.wide ? 0.75 : 1.05) / P.keep : 1)));
        B.u[b + 9] = ((w9 & 0xffffff) | (gain << 24)) >>> 0;
        const w10 = U[o + 10],
          v = [ch(w10, 0), ch(w10, 1), ch(w10, 2)];
        const sv = (k) => {
          const a = (k / 3) * TAU,
            side = (P.x * Math.cos(a) + P.z * Math.sin(a)) / S.R;
          return (0.3 + 0.7 * v[(k - q + 3) % 3]) * clamp(0.7 + 0.55 * side + 1.0 * (hr - 0.55), 0.12, 1);
        };
        B.u[b + 10] = un8(sv(0), sv(1), sv(2), bole ? 254 / 255 : 0);
        let w11 = U[o + 11];
        if (w11 >>> 24 >= 2) {
          const sx = ((w11 << 24) >> 24) / 127,
            sy = ((w11 << 16) >> 24) / 127,
            sz = ((w11 << 8) >> 24) / 127;
          w11 = sn8(c * sx - s * sz, sy, s * sx + c * sz, (w11 >>> 24) / 127);
        }
        B.u[b + 11] = w11;
      }
    }
    const strands = B.out();
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < B.n; i++) {
      const o = i * SW,
        m = strands[o + 3];
      for (const e of [0, 4]) {
        x0 = Math.min(x0, strands[o + e] - m);
        x1 = Math.max(x1, strands[o + e] + m);
        z0 = Math.min(z0, strands[o + e + 2] - m);
        z1 = Math.max(z1, strands[o + e + 2] + m);
      }
    }
    const e = { v: new Float32Array(0), i: new Uint32Array(0) };
    return {
      idx: lib.length + si,
      name: S.name,
      cls: 'stand',
      kind: S.kind,
      stand: S.R,
      wide: !!S.wide,
      edge: false,
      h: top,
      r: 1,
      cr: S.R + 2,
      rr: S.R + 3,
      cx: 0,
      cz: 0,
      clo: Math.max(0, lo),
      stems: S.n,
      meshes: [e, e, e],
      strands,
      core: [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      bole: 0,
      fine: [0, 0],
      mid: [0, 0],
      bake: [0, B.n],
      box: [x0, x1, z0, z1],
      opacity: S.kind === 'birch' ? 0.7 : 0.92,
    };
  });
}

function buildCrown(idx, spec, T, R, LF, kind, area, sil) {
  const parentR = new Map();
  for (const l of T.limbs) for (const k of l.kids) parentR.set(k.c, l.r[k.i]);
  const young = spec.d < 0.07;
  const solidAt = (l, lod) => lod < 2 && (l.stem || l.leader || l.stub || (lod === 0 && l.dep === 1 && l.r[0] >= 0.03));
  const meshes = LODS.map((Lo, lod) => {
    const M = new Mesh();
    if (lod === 2) {
      for (const l of T.limbs)
        if ((l.stem || l.leader) && l.r[0] > 0.025)
          tube(M, T, l, LF, { sides: l.stem ? 7 : 5, kind, stride: 2, collar: l.stem ? 0 : parentR.get(l) || 0.1 });
      return { v: M.v.out(), i: new Uint32Array(M.i) };
    }
    for (const l of T.limbs) {
      if (!solidAt(l, lod)) continue;
      const r0 = l.r[0];
      if (l.stem) {
        const small = l.r0 < 0.04;
        const sides =
          lod === 0
            ? small
              ? 10
              : Math.round(clamp(l.r0 * 400, 28, 72))
            : Math.max(5, small ? Lo.stem >> 1 : Lo.stem);
        tube(M, T, l, LF, {
          sides,
          kind,
          fine: lod === 0 && !small ? clamp(l.r0 * 0.22, 0.025, 0.04) : 0,
          fineTop: Lo.fineTop,
          stride: Lo.stride,
          smooth: lod === 0 ? 0.4 : 0,
        });
      } else if (l.leader)
        tube(M, T, l, LF, {
          sides: Lo.lead,
          kind,
          stride: Lo.stride,
          collar: parentR.get(l) || 0.1,
          smooth: lod === 0 ? 0.35 : 0,
          fine: lod === 0 ? 0.08 : 0,
          fineTop: 6,
        });
      else {
        let end = l.p.length - 1;
        if (!l.broken) while (end > 1 && l.r[end] < 0.02) end--;
        l.cut = end;
        tube(M, T, l, LF, {
          sides: r0 > 0.05 ? 6 : 5,
          kind: l.dead ? K_DEAD : kind,
          end,
          collar: parentR.get(l) || 0.05,
        });
      }
    }
    return { v: M.v.out(), i: new Uint32Array(M.i) };
  });
  const core = [[], [], []],
    fine = [];
  const span = Math.max(1, T.h - T.clo);
  for (const l of T.limbs) {
    if (l.stem || l.leader) continue;
    const n = l.p.length,
      tone = R(),
      dep = l.dep || 1;
    const step = (k, st, list, rmin, from = 0) => {
      for (let i = from; i < n - 1; i += st) {
        const j = Math.min(n - 1, i + st),
          a = l.p[i],
          b = l.p[j];
        const lf = Array.from(LF.sample(mixv(a, b, 0.5)));
        lf[3] = Math.min(0.98, 0.25 + ((0.7 * (i + 0.5)) / n) * (dep === 1 ? 1 : 0.6) + (dep > 1 ? 0.4 : 0));
        const ra = Math.max(rmin, l.r[i]),
          rb = Math.max(rmin, l.r[j]);
        const col = l.dead ? LOOK.dead : mixv(LOOK.limb, LOOK.twig, tone);
        list.push({
          a,
          b,
          ra,
          rb,
          col,
          lf,
          tpl: 0,
          sway: Math.min(1, (l.w0 || 0) + (0.3 * i) / n),
          rank: l.G ? (1 - l.G.clump) * 0.7 + 0.3 * tone : tone,
          gain: 1,
          side: [
            (dep === 1 ? 1 : dep === 2 ? 0.35 : 0.1) * lerp(1, 0.45, i / n) * (young ? 0.4 : 1),
            l.G ? l.G.clump : 0.5,
            sat((b[1] - T.clo) / span),
          ],
          mode: 0,
        });
      }
    };
    const main = dep === 1 || (dep === 2 && l.r[0] > (young ? 0.005 : 0.016));
    step(0, dep === 1 ? 1 : dep === 2 ? 2 : 3, core[0], 0.002, solidAt(l, 0) ? l.cut : 0);
    if (main) step(1, dep === 1 && n < 5 ? 1 : 2, core[1], 0.003, solidAt(l, 1) ? l.cut : 0);
    else if (dep === 2) step(1, 4, core[1], 0.003);
    if (dep === 1 || (dep === 2 && l.r[0] > 0.022)) step(2, 3, core[2], 0.006);
    else {
      const tmp = [];
      step(2, 3, tmp, 0.004);
      for (const q of tmp) {
        q.only2 = 1;
        fine.push(q);
      }
    }
  }
  for (const s of T.sprays) {
    const S = SPRAYS[s.tpl],
      mid = mixv(s.a, s.b, 0.55),
      lf = Array.from(LF.sample(mid));
    const L = len(sub(s.b, s.a)),
      hw = L * S.hw;
    lf[3] = Math.min(0.98, s.sh);
    const col = mixv(LOOK.twig, LOOK.twig2, s.tone);
    fine.push({
      a: s.a,
      b: s.b,
      ra: hw,
      rb: hw,
      col,
      lf,
      tpl: s.tpl + 1,
      sway: s.w,
      rank: (1 - s.clump) * 0.6 + R() * 0.4,
      gain: s.gain,
      side: [0, s.clump, sat((mid[1] - T.clo) / span)],
      mode: s.flip ? 1 : 0,
    });
  }
  for (const w of T.whips || []) {
    const lf = Array.from(LF.sample(w.m));
    lf[3] = Math.min(0.98, w.sh);
    const rk = (1 - w.clump) * 0.5 + R() * 0.3,
      side = [-1, w.clump, sat((w.m[1] - T.clo) / span)];
    fine.push({
      a: w.a,
      b: w.m,
      ra: 0.007,
      rb: 0.005,
      col: LOOK.twig2,
      lf,
      tpl: 0,
      sway: w.w,
      rank: rk,
      gain: 1,
      side,
      mode: 0,
    });
    fine.push({
      a: w.m,
      b: w.b,
      ra: 0.005,
      rb: 0.003,
      col: LOOK.twig2,
      lf,
      tpl: 0,
      sway: w.w,
      rank: rk,
      gain: 1,
      side,
      mode: 0,
    });
  }
  const mid = fine.filter((f) => f.only2),
    near = fine.filter((f) => !f.only2);
  for (const L of [mid, near]) {
    L.sort((p, q) => p.rank - q.rank);
    L.forEach((f, i) => (f.rank = i / L.length));
  }
  const B = new Buf(SW, 4096);
  const emit = (r) =>
    strand(B, r.a, r.ra, r.b, r.rb, r.col, r.lf[4], r.tpl, r.sway, r.rank, r.gain, r.lf, r.side, r.mode);
  const ranges = [];
  for (let k = 0; k < 3; k++) {
    const s0 = B.n;
    for (const r of core[k]) {
      r.rank = 0;
      emit(r);
    }
    ranges.push([s0, B.n - s0]);
  }
  const b0 = B.n;
  for (const l of T.limbs)
    if (l.stem || l.leader)
      for (let i = 1, i0 = 0; i < l.p.length; i++) {
        if (i < l.p.length - 1 && l.p[i][1] - l.p[i0][1] < 1.1) continue;
        const a = l.p[i0],
          b = l.p[i],
          ra0 = l.r[i0];
        i0 = i;
        if (b[1] < 0) continue;
        const lf = Array.from(LF.sample(b));
        let col = limbCol(T, l, l.r[i], 0.5);
        if (l.crust) col = mixv(col, [0.09, 0.085, 0.08], sat(1.2 - b[1] / (l.crust * 1.4)));
        lf[3] = 1;
        emit({
          a: [a[0], Math.max(a[1], 0), a[2]],
          b,
          ra: ra0,
          rb: l.r[i],
          col,
          lf,
          tpl: 0,
          sway: 0,
          rank: 0,
          gain: 1,
          side: [1, 0.5, sat((b[1] - T.clo) / span)],
          mode: 0,
        });
      }
  const bn = B.n - b0;
  ranges[2][1] += bn;
  const m0 = B.n;
  for (const r of mid) emit(r);
  const f0 = B.n;
  for (const r of near) emit(r);
  let bx0 = 1e9,
    bx1 = -1e9,
    bz0 = 1e9,
    bz1 = -1e9;
  for (let i = 0; i < B.n; i++) {
    const o = i * SW,
      f = B.f,
      m = f[o + 3];
    for (const q of [0, 4]) {
      bx0 = Math.min(bx0, f[o + q] - m);
      bx1 = Math.max(bx1, f[o + q] + m);
      bz0 = Math.min(bz0, f[o + q + 2] - m);
      bz1 = Math.max(bz1, f[o + q + 2] + m);
    }
  }
  return {
    idx,
    name: spec.name,
    cls: spec.cls,
    kind: T.kind,
    edge: !!spec.edge,
    h: T.h,
    r: spec.d / 2,
    cr: T.cr,
    rr: T.rr,
    cx: T.cx,
    cz: T.cz,
    clo: T.clo,
    stems: spec.stems || 1,
    meshes,
    strands: B.out(),
    core: ranges,
    bole: bn,
    fine: [f0, B.n - f0],
    mid: [m0, f0 - m0],
    bake: [ranges[2][0], B.n - ranges[2][0]],
    box: [bx0, bx1, bz0, bz1],
    opacity: 1 - Math.exp(-area / sil),
    crown: 1,
  };
}

export function twigCrown(idx, sunEl = 0.13, extra) {
  const spec = LIBRARY[idx];
  if (!spec || !hasCrown(spec)) return null;
  const T = grow(spec);
  rework(T, spec);
  return buildTwigCrown(T, spec, lightField(T, sunEl), LOOK, sunEl, extra);
}

export function denseInput(idx, sunEl = 0.13, crown = false) {
  const spec = LIBRARY[idx],
    T = grow(spec);
  if (crown) rework(T, spec);
  const LF = lightField(T, sunEl),
    conifer = T.kind !== 'birch';
  const kind = T.kind === 'pine' ? K_PINE : conifer ? K_SPRUCE : spec.dead ? K_DEAD : K_BIRCH;
  const parentR = new Map();
  for (const l of T.limbs) for (const k of l.kids) parentR.set(k.c, l.r[k.i]);
  const Lo = LODS[0],
    limbs = [];
  for (const l of T.limbs) {
    const r0 = l.r[0];
    let o = null;
    if (
      crown
        ? !(l.stem || l.leader || l.stub || (l.dep === 1 && r0 >= 0.03))
        : !(l.stem || l.leader || (T.kind !== 'spruce' && r0 >= Lo.rmin) || l.stub)
    )
      continue;
    if (l.stem) {
      const small = l.r0 < 0.04;
      o = {
        sides: small ? 10 : Math.round(clamp(l.r0 * 400, 28, 72)),
        kind,
        fine: !small ? clamp(l.r0 * 0.22, 0.025, 0.04) : 0,
        fineTop: conifer ? 3 : Lo.fineTop,
        stride: 1,
        smooth: 0.4,
      };
    } else if (l.leader)
      o = { sides: Lo.lead, kind, stride: 1, collar: parentR.get(l) || 0.1, smooth: 0.35, fine: 0.08, fineTop: 6 };
    else {
      let end = l.p.length - 1;
      if (!l.broken) while (end > 1 && l.r[end] < (crown ? 0.02 : 0.008)) end--;
      o = {
        sides: crown ? (r0 > 0.05 ? 6 : 5) : r0 > 0.04 ? 9 : r0 > 0.02 ? 6 : 4,
        kind: l.dead && !conifer ? K_DEAD : kind,
        end,
        collar: parentR.get(l) || 0.05,
      };
    }
    limbs.push({ l, o });
  }
  const mesh = (optsFor = (l, o) => o, M = new Mesh()) => {
    const ranges = [];
    for (const { l, o } of limbs) {
      const q = optsFor(l, { ...o });
      if (!q) continue;
      const v0 = M.v.n,
        i0 = M.i.length;
      tube(M, T, l, LF, q);
      ranges.push({ l, o: q, v0, v1: M.v.n, i0, i1: M.i.length });
    }
    return { v: M.v.out(), i: new Uint32Array(M.i), ranges };
  };
  return {
    spec,
    T,
    LF,
    kind,
    limbs,
    mesh,
    Mesh,
    tube,
    catmull,
    get base() {
      return (this._b ||= mesh());
    },
  };
}
