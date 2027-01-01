const TAU = Math.PI * 2;
const BASE_Y = -0.08;
function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  const f = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  f.s = (k = 1) => (f() * 2 - 1) * k;
  return f;
}
function hash(i, s) {
  let h = Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(s + 7, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
function norm(a) {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const dirA = (a, up) => norm([Math.cos(a), up, Math.sin(a)]);
function rotY(d, a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
}

let SCR = null;
class Mesh {
  constructor(maxT) {
    if (!SCR)
      SCR = {
        P: new Float32Array(40000 * 3),
        N: new Float32Array(40000 * 3),
        A: new Float32Array(40000 * 4),
        I: new Uint32Array(16000 * 3 + 600),
      };
    this.P = SCR.P;
    this.N = SCR.N;
    this.A = SCR.A;
    this.I = SCR.I;
    this.nv = 0;
    this.ni = 0;
    this.max = maxT;
  }
  get tris() {
    return this.ni / 3;
  }
  get left() {
    return this.max - this.ni / 3;
  }
  v(x, y, z, nx, ny, nz, ao, fol, r) {
    const i = this.nv++,
      a = i * 3,
      b = i * 4;
    const P = this.P,
      N = this.N,
      A = this.A;
    P[a] = x;
    P[a + 1] = y;
    P[a + 2] = z;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    N[a] = nx / l;
    N[a + 1] = ny / l;
    N[a + 2] = nz / l;
    A[b] = ao < 0 ? 0 : ao > 1 ? 1 : ao;
    A[b + 1] = fol;
    A[b + 2] = r < 0 ? 0 : r > 1 ? 1 : r;
    A[b + 3] = 0;
    return i;
  }
  t(a, b, c, cx, cy, cz) {
    const P = this.P,
      A = a * 3,
      B = b * 3,
      C = c * 3;
    const ax = P[A],
      ay = P[A + 1],
      az = P[A + 2];
    const ux = P[B] - ax,
      uy = P[B + 1] - ay,
      uz = P[B + 2] - az;
    const vx = P[C] - ax,
      vy = P[C + 1] - ay,
      vz = P[C + 2] - az;
    const d =
      (uy * vz - uz * vy) * (ax + (ux + vx) / 3 - cx) +
      (uz * vx - ux * vz) * (ay + (uy + vy) / 3 - cy) +
      (ux * vy - uy * vx) * (az + (uz + vz) / 3 - cz);
    const I = this.I,
      n = this.ni;
    I[n] = a;
    if (d < 0) {
      I[n + 1] = c;
      I[n + 2] = b;
    } else {
      I[n + 1] = b;
      I[n + 2] = c;
    }
    this.ni = n + 3;
    return d < 0;
  }
  raw(a, b, c) {
    const I = this.I,
      n = this.ni;
    I[n] = a;
    I[n + 1] = b;
    I[n + 2] = c;
    this.ni = n + 3;
  }
}

function makeLimb(T, pts, r0, r1, lvl, o = {}) {
  const n = pts.length - 1;
  let L = 0;
  for (let i = 0; i < n; i++) L += len(sub(pts[i + 1], pts[i]));
  const tp = o.taper || 1;
  const l = {
    pts,
    rad: pts.map((_, k) => mix(r0, r1, Math.pow(k / n, tp))),
    lvl,
    r: o.r !== undefined ? o.r : T.r(),
    cap: o.cap || 'point',
    len: L,
    id: T.limbs.length,
    ...o.x,
  };
  T.limbs.push(l);
  return l;
}
function along(l, t) {
  const n = l.pts.length - 1,
    q = clamp(t, 0, 1) * n,
    i = Math.min(n - 1, Math.floor(q)),
    u = q - i;
  return lerp3(l.pts[i], l.pts[i + 1], u);
}
function tanAt(l, t) {
  const n = l.pts.length - 1,
    i = Math.min(n - 1, Math.floor(clamp(t, 0, 1) * n));
  return norm(sub(l.pts[i + 1], l.pts[i]));
}
function radAt(l, t) {
  const n = l.pts.length - 1,
    q = clamp(t, 0, 1) * n,
    i = Math.min(n - 1, Math.floor(q));
  return mix(l.rad[i], l.rad[i + 1], q - i);
}

function grow(r, p, d, L, segs, o = {}) {
  const pts = [p];
  let dir = norm(d),
    q = p;
  const kink = o.kink || 0.2,
    step = L / segs;
  let wob = [0, 0, 0];
  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs;
    const c = o.curve ? o.curve(t) / segs : 0;
    wob = [wob[0] * 0.5 + r.s(kink), wob[1] * 0.4 + r.s(kink * 0.7), wob[2] * 0.5 + r.s(kink)];
    let nd = [dir[0] + wob[0], dir[1] + c + wob[1], dir[2] + wob[2]];
    if (o.pull) nd = mad(nd, o.pull, o.pullK || 0.1);
    if (o.home) nd = mad(nd, o.home, o.homeK || 0.15);
    nd[1] = clamp(nd[1], o.minUp === undefined ? -1.2 : o.minUp, o.maxUp === undefined ? 1.6 : o.maxUp);
    dir = norm(nd);
    q = mad(q, dir, step * r.r(0.85, 1.15));
    if (o.floor !== undefined && q[1] < o.floor) {
      q = [q[0], o.floor, q[2]];
      dir = norm([dir[0], Math.max(dir[1], 0.1), dir[2]]);
    }
    pts.push(q);
  }
  return pts;
}

function spline(cp, n) {
  const out = [];
  const m = cp.length - 1;
  for (let k = 0; k <= n; k++) {
    const q = (k / n) * m,
      i = Math.min(m - 1, Math.floor(q)),
      u = q - i;
    const p0 = cp[Math.max(0, i - 1)],
      p1 = cp[i],
      p2 = cp[i + 1],
      p3 = cp[Math.min(m, i + 2)];
    const f = (j) =>
      0.5 *
      (2 * p1[j] +
        (-p0[j] + p2[j]) * u +
        (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u * u +
        (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u * u * u);
    out.push([f(0), f(1), f(2)]);
  }
  return out;
}
function atY(l, y) {
  const P = l.pts;
  for (let i = 0; i < P.length - 1; i++)
    if (P[i + 1][1] >= y) return lerp3(P[i], P[i + 1], clamp((y - P[i][1]) / (P[i + 1][1] - P[i][1] || 1), 0, 1));
  return P[P.length - 1];
}
function tAtY(l, y) {
  const P = l.pts;
  for (let i = 0; i < P.length - 1; i++)
    if (P[i + 1][1] >= y) return (i + clamp((y - P[i][1]) / (P[i + 1][1] - P[i][1] || 1), 0, 1)) / (P.length - 1);
  return 1;
}

function trunk(T, cp, r0, r1, o = {}) {
  const r = T.r;
  const n = o.n || 20;
  let pts = spline(cp, n);
  const g = o.gnarl || 0;
  let gx = 0,
    gz = 0;
  pts = pts.map((p, i) => {
    if (i === 0) return [0, 0, 0];
    gx = gx * 0.6 + r.s(g);
    gz = gz * 0.6 + r.s(g);
    return [p[0] + gx, p[1], p[2] + gz];
  });
  pts.unshift([0, BASE_Y, 0]);
  pts.splice(2, 0, lerp3(pts[1], pts[2], 0.5));
  const l = makeLimb(T, pts, r0, r1, 0, { cap: o.cap || 'point', taper: o.taper || 1, r: o.r });
  const flare = o.flare || 1.5;
  l.rad = l.rad.map((v, i) => {
    const y = pts[i][1];
    let k = 1 + (flare - 1) * Math.exp(-Math.max(y, 0) / 0.035);
    if (o.burl) k *= 1 + o.burl * Math.sin(y * 23 + T.seed) * r.r(0.5, 1.2);
    return v * k;
  });
  l.root = true;
  l.twist = o.twist || 0;
  l.flute = o.flute || 0.12;
  l.splinter = o.splinter || 0.05;
  T.trunk = l;
  return l;
}

function roots(T, n, r0, reach) {
  const r = T.r;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + r.s(0.4),
      d = [Math.cos(a), 0, Math.sin(a)];
    const e = reach * r.r(0.7, 1.3);
    const pts = [
      [d[0] * r0 * 0.4, 0.07, d[2] * r0 * 0.4],
      [d[0] * r0 * 1.05, 0.025, d[2] * r0 * 1.05],
      [d[0] * (r0 + e * 0.5), 0.004, d[2] * (r0 + e * 0.5)],
      [d[0] * (r0 + e), -0.03, d[2] * (r0 + e)],
    ];
    makeLimb(T, pts, r0 * 0.62, r0 * 0.2, 2, { x: { rootlet: true } });
  }
}

class Field {
  constructor(lo, hi, n) {
    this.lo = lo;
    this.n = n;
    this.ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    this.cs = this.ext / n;
    this.inv = n / this.ext;
    this.D = new Float32Array(n * n * n);
    this.O = null;
  }
  splat(x, y, z, rad, w) {
    const n = this.n,
      inv = this.inv,
      lo = this.lo;
    const fx = (x - lo[0]) * inv - 0.5,
      fy = (y - lo[1]) * inv - 0.5,
      fz = (z - lo[2]) * inv - 0.5;
    const R = Math.max(rad * inv, 0.8),
      R2 = R * R;
    const x0 = Math.max(0, Math.floor(fx - R)),
      x1 = Math.min(n - 1, Math.ceil(fx + R));
    const y0 = Math.max(0, Math.floor(fy - R)),
      y1 = Math.min(n - 1, Math.ceil(fy + R));
    const z0 = Math.max(0, Math.floor(fz - R)),
      z1 = Math.min(n - 1, Math.ceil(fz + R));
    for (let k = z0; k <= z1; k++)
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          const d2 = (i - fx) * (i - fx) + (j - fy) * (j - fy) + (k - fz) * (k - fz);
          if (d2 < R2) this.D[(k * n + j) * n + i] += w * (1 - d2 / R2);
        }
  }
  at(x, y, z) {
    const n = this.n,
      i = Math.floor((x - this.lo[0]) * this.inv),
      j = Math.floor((y - this.lo[1]) * this.inv),
      k = Math.floor((z - this.lo[2]) * this.inv);
    if (i < 0 || j < 0 || k < 0 || i >= n || j >= n || k >= n) return 0;
    return this.D[(k * n + j) * n + i];
  }
  bake(dens, reach) {
    const n = this.n,
      D = this.D,
      nn = n * n,
      O = new Float32Array(n * nn).fill(-1),
      G = new Float32Array(n * nn * 3);
    const dirs = [
      [0, 1, 0, 1.5],
      [1, 1, 0, 1],
      [-1, 1, 0, 1],
      [0, 1, 1, 1],
      [0, 1, -1, 1],
      [1, 0, 1, 0.8],
      [-1, 0, 1, 0.8],
      [1, 0, -1, 0.8],
      [-1, 0, -1, 0.8],
      [0, -1, 0, 0.35],
    ];
    let wsum = 0;
    for (const d of dirs) wsum += d[3];
    const M = new Uint8Array(n * nn);
    for (let o = 0; o < D.length; o++) {
      if (D[o] <= 0) continue;
      const i = o % n,
        j = ((o / n) | 0) % n,
        k = (o / nn) | 0;
      M[o] = 1;
      if (i > 0) M[o - 1] = 1;
      if (i < n - 1) M[o + 1] = 1;
      if (j > 0) M[o - n] = 1;
      if (j < n - 1) M[o + n] = 1;
      if (k > 0) M[o - nn] = 1;
      if (k < n - 1) M[o + nn] = 1;
    }
    for (let k = 0; k < n; k++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const o = k * nn + j * n + i;
          if (!M[o]) continue;
          let acc = 0,
            gx = 0,
            gy = 0,
            gz = 0;
          for (let q = 0; q < dirs.length; q++) {
            const d = dirs[q],
              dx = d[0],
              dy = d[1],
              dz = d[2],
              st = dx + dy * n + dz * nn;
            let s = D[o] * 0.35,
              x = i,
              y = j,
              z = k,
              p = o;
            for (let e = 0; e < reach; e++) {
              x += dx;
              y += dy;
              z += dz;
              p += st;
              if (x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= n) break;
              s += D[p];
            }
            const tr = Math.exp(-s * dens);
            acc += tr * d[3];
            gx += dx * tr;
            gy += dy * tr;
            gz += dz * tr;
          }
          O[o] = acc / wsum;
          G[o * 3] = gx;
          G[o * 3 + 1] = gy;
          G[o * 3 + 2] = gz;
        }
    this.O = O;
    this.G = G;
  }
  open(x, y, z, out) {
    const n = this.n,
      inv = this.inv,
      O = this.O,
      G = this.G;
    const fx = (x - this.lo[0]) * inv - 0.5,
      fy = (y - this.lo[1]) * inv - 0.5,
      fz = (z - this.lo[2]) * inv - 0.5;
    const i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    const u = fx - i,
      v = fy - j,
      w = fz - k;
    let acc = 0,
      ws = 0,
      gx = 0,
      gy = 0,
      gz = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        e = c >> 2;
      const X = i + a,
        Y = j + b,
        Z = k + e;
      if (X < 0 || Y < 0 || Z < 0 || X >= n || Y >= n || Z >= n) continue;
      const o = (Z * n + Y) * n + X,
        val = O[o];
      if (val < 0) continue;
      const wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w) + 1e-4;
      acc += val * wt;
      ws += wt;
      if (out) {
        gx += G[o * 3] * wt;
        gy += G[o * 3 + 1] * wt;
        gz += G[o * 3 + 2] * wt;
      }
    }
    if (out) {
      out[0] = gx;
      out[1] = gy;
      out[2] = gz;
    }
    return ws > 0 ? acc / ws : 1;
  }
}

function newTree(kind, seed) {
  return { kind, seed, r: rng(seed), limbs: [], pads: [], aoK: 1, aoMin: 0.1 };
}

function addPad(T, c, f, rf, rs, ru, o = {}) {
  const F = norm(f);
  let S = cross([0, 1, 0], F);
  S = len(S) < 1e-3 ? [1, 0, 0] : norm(S);
  const U = cross(F, S);
  const pad = {
    c,
    F,
    S,
    U,
    rf,
    rs,
    ru,
    r: o.r !== undefined ? o.r : T.r(),
    id: T.pads.length,
    keep: o.keep,
    w: rf * rs + (rf + rs) * ru * 0.7,
    st: o.st || T.style,
  };
  T.pads.push(pad);
  return pad;
}

function prepare(T) {
  if (!T.pads.length) return;
  const lo = [9, 9, 9],
    hi = [-9, -9, -9];
  let cx = 0,
    cy = 0,
    cz = 0,
    W = 0;
  for (const p of T.pads) {
    const L = p.st.L;
    for (let i = 0; i < 3; i++) {
      const e = Math.abs(p.F[i]) * p.rf + Math.abs(p.S[i]) * p.rs + Math.abs(p.U[i]) * p.ru + L * 0.6;
      lo[i] = Math.min(lo[i], p.c[i] - e);
      hi[i] = Math.max(hi[i], p.c[i] + e);
    }
    cx += p.c[0] * p.w;
    cy += p.c[1] * p.w;
    cz += p.c[2] * p.w;
    W += p.w;
  }
  T.W = W;
  T.cc = [cx / W, cy / W, cz / W];
  T.lo = lo;
  T.hi = hi;
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const F = new Field(
    [lo[0] - ext * 0.05, lo[1] - ext * 0.05, lo[2] - ext * 0.05],
    [lo[0] + ext * 1.05, lo[1] + ext * 1.05, lo[2] + ext * 1.05],
    20,
  );
  for (const p of T.pads) {
    const rad = Math.max((p.rf + p.rs) * 0.55, F.cs * 1.1);
    F.splat(p.c[0], p.c[1], p.c[2], rad, 1.0 * Math.min(1.5, p.w / (rad * rad)));
  }
  F.bake(T.dens || 0.9, 6);
  T.field = F;
  const ex = (hi[0] - lo[0]) / 2,
    ey = (hi[1] - lo[1]) / 2,
    ez = (hi[2] - lo[2]) / 2;
  T.cext = [ex, ey, ez];
  const g = [0, 0, 0],
    samples = [];
  for (const p of T.pads) {
    p.o = F.open(p.c[0], p.c[1] + p.ru, p.c[2], g);
    p.ob = F.open(p.c[0], p.c[1] - p.ru, p.c[2]);
    samples.push(p.o, p.ob);
    p.gn = crownDir(T, p.c[0], p.c[1], p.c[2], g);
  }
  samples.sort((a, b) => a - b);
  const a0 = samples[Math.floor(samples.length * 0.03)] * 0.8,
    a1 = samples[Math.floor(samples.length * 0.97)] * 1.05;
  const lut = new Float32Array(65);
  for (let i = 0; i <= 64; i++)
    lut[i] = mix(T.aoMin, 1, Math.pow(clamp((i / 64 - a0) / (a1 - a0 + 1e-6), 0, 1), T.aoG || 1)) * T.aoK;
  T.aoMap = (o) => lut[o <= 0 ? 0 : o >= 1 ? 64 : (o * 64) | 0];
  for (const p of T.pads) {
    p.ao = T.aoMap(p.o);
    p.aob = T.aoMap(p.ob);
  }
}
function crownDir(T, x, y, z, g) {
  const e = T.cext;
  let gx = (x - T.cc[0]) / e[0],
    gy = (y - T.cc[1]) / e[1],
    gz = (z - T.cc[2]) / e[2];
  if (T.axis) {
    const a = T.axis(y);
    gx = (x - a[0]) / e[0];
    gz = (z - a[2]) / e[2];
    gy *= 0.6;
  }
  const gn = norm([gx, gy * (T.yK || 0.7) + (T.upK === undefined ? 0.3 : T.upK), gz]);
  const on = norm(g);
  return norm([gn[0] + on[0] * 0.6, gn[1] + on[1] * 0.6, gn[2] + on[2] * 0.6]);
}

let RS = 1;
const fr = () => {
  RS = (Math.imul(RS, 1664525) + 1013904223) >>> 0;
  return RS / 4294967296;
};

const BV = new Float32Array(3 * 128),
  BN = new Float32Array(3 * 128),
  BA = new Float32Array(128);
function burrCost(sides, rings, under) {
  return sides * 2 * rings * 3 - (under ? 0 : sides * 2);
}
function burr(m, T, p, sides, rings, g, core, L, o) {
  const st = p.st,
    c = p.c,
    F = p.F,
    S = p.S,
    U = p.U,
    gn = p.gn;
  RS = (p.id * 7919 + T.seed * 104729 + (o.salt || 0)) >>> 0;
  fr();
  const rf = p.rf * core * g,
    rs = p.rs * core * g,
    ru = p.ru * core * g;
  const pk = o.pk,
    nk = o.nk;
  const rot = fr() * TAU;
  const v0 = m.nv;
  let nv = 0;
  const vert = (a, b, e) => {
    const j = 1 + (fr() - 0.5) * o.lump;
    const ee = e < 0 ? e * 0.6 : e;
    const x = F[0] * a * rf + S[0] * b * rs + U[0] * ee * ru,
      y = F[1] * a * rf + S[1] * b * rs + U[1] * ee * ru,
      z = F[2] * a * rf + S[2] * b * rs + U[2] * ee * ru;
    const lx = F[0] * a + S[0] * b + U[0] * e,
      ly = F[1] * a + S[1] * b + U[1] * e,
      lz = F[2] * a + S[2] * b + U[2] * e;
    const q = nv * 3;
    BV[q] = c[0] + x * j;
    BV[q + 1] = c[1] + y * j;
    BV[q + 2] = c[2] + z * j;
    BN[q] = lx;
    BN[q + 1] = ly;
    BN[q + 2] = lz;
    const ao = mix(p.aob, p.ao, clamp(e * 0.7 + 0.5, 0, 1)) * o.aoIn;
    BA[nv] = ao;
    m.v(BV[q], BV[q + 1], BV[q + 2], gn[0] + lx * pk, gn[1] + ly * pk, gn[2] + lz * pk, ao, 1, p.r);
    return nv++;
  };
  const top = vert(0.1, 0, 1),
    bot = vert(0, 0, -1);
  for (let k = 0; k < rings; k++) {
    const lat = rings === 1 ? 0.05 : mix(0.7, -0.25, k / (rings - 1));
    const cl = Math.cos(lat),
      sl = Math.sin(lat);
    for (let s = 0; s < sides; s++) {
      const an = rot + ((s + (k & 1) * 0.5) / sides) * TAU;
      vert(Math.cos(an) * cl, Math.sin(an) * cl, sl);
    }
  }
  const fwd = st.fwd,
    up = st.up,
    jit = st.jit,
    droop = st.droop || 0;
  const face = (i, j, k, spiky) => {
    const A = i * 3,
      B = j * 3,
      C = k * 3;
    const mx = (BV[A] + BV[B] + BV[C]) / 3,
      my = (BV[A + 1] + BV[B + 1] + BV[C + 1]) / 3,
      mz = (BV[A + 2] + BV[B + 2] + BV[C + 2]) / 3;
    const ux = BV[B] - BV[A],
      uy = BV[B + 1] - BV[A + 1],
      uz = BV[B + 2] - BV[A + 2];
    const vx = BV[C] - BV[A],
      vy = BV[C + 1] - BV[A + 1],
      vz = BV[C + 2] - BV[A + 2];
    let fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx;
    let I = i,
      J = j,
      K = k;
    if (fx * (mx - c[0]) + fy * (my - c[1]) + fz * (mz - c[2]) < 0) {
      J = k;
      K = j;
      fx = -fx;
      fy = -fy;
      fz = -fz;
    }
    if (!spiky) {
      m.raw(v0 + I, v0 + J, v0 + K);
      return;
    }
    let lx = BN[A] + BN[B] + BN[C],
      ly = BN[A + 1] + BN[B + 1] + BN[C + 1],
      lz = BN[A + 2] + BN[B + 2] + BN[C + 2];
    const ll = 1 / (Math.sqrt(lx * lx + ly * ly + lz * lz) || 1);
    lx *= ll;
    ly *= ll;
    lz *= ll;
    const h = fr(),
      h2 = fr(),
      h3 = fr();
    const lift = up - droop * (1 - Math.abs(ly));
    let dx = lx + F[0] * fwd + (h - 0.5) * jit * 2,
      dy = ly * 0.6 + lift + (h2 - 0.5) * jit * 2,
      dz = lz + F[2] * fwd + (h3 - 0.5) * jit * 2;
    dy += F[1] * fwd;
    let dl = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
    dx *= dl;
    dy *= dl;
    dz *= dl;
    const fl = 1 / (Math.sqrt(fx * fx + fy * fy + fz * fz) || 1);
    fx *= fl;
    fy *= fl;
    fz *= fl;
    const dd = dx * fx + dy * fy + dz * fz;
    if (dd < 0.35) {
      const q = 0.35 - dd;
      dx += fx * q;
      dy += fy * q;
      dz += fz * q;
      dl = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= dl;
      dy *= dl;
      dz *= dl;
    }
    const len_ = L * (0.5 + 1.1 * fr()) * (0.8 + 0.5 * Math.max(0, lx * F[0] + lz * F[2]));
    const ao = ((BA[i] + BA[j] + BA[k]) / 3 / o.aoIn) * (o.aoOut * (0.85 + 0.3 * h));
    const t = m.v(
      mx + dx * len_,
      my + dy * len_,
      mz + dz * len_,
      gn[0] + lx * pk + dx * nk,
      gn[1] + ly * pk + dy * nk,
      gn[2] + lz * pk + dz * nk,
      ao,
      1,
      p.r + (h2 - 0.5) * 0.25,
    );
    m.raw(v0 + I, v0 + J, t);
    m.raw(v0 + J, v0 + K, t);
    m.raw(v0 + K, v0 + I, t);
  };
  const R = (k, s) => 2 + k * sides + (s % sides);
  for (let s = 0; s < sides; s++) {
    face(top, R(0, s), R(0, s + 1), true);
    face(bot, R(rings - 1, s + 1), R(rings - 1, s), o.under);
    for (let k = 0; k < rings - 1; k++) {
      if (k & 1) {
        face(R(k, s), R(k + 1, s + 1), R(k, s + 1), true);
        face(R(k, s), R(k + 1, s), R(k + 1, s + 1), true);
      } else {
        face(R(k, s), R(k + 1, s), R(k, s + 1), true);
        face(R(k, s + 1), R(k + 1, s), R(k + 1, s + 1), true);
      }
    }
  }
}

function foliageWood(T, base) {
  T.woodAO = (x, y, z, l, t, s, ridge) => {
    let o = T.field ? T.field.open(x, y, z) : 1;
    const a = mix(0.3, 1, clamp(o * 1.3, 0, 1));
    return a * base * (0.7 + 0.4 * ridge) * (y < 0.04 ? 0.75 : 1);
  };
}

function deadLimb(T, p, d, L, rad, o = {}) {
  const r = T.r;
  const pts = grow(r, p, d, L, 6, {
    kink: o.kink || 0.35,
    curve: (t) => (o.curve === undefined ? (t < 0.6 ? -0.7 : 0.4) : o.curve),
    home: d,
    homeK: 0.1,
    floor: 0.03,
  });
  const broken = o.broken;
  const l = makeLimb(T, pts, rad, broken ? rad * 0.65 : Math.max(rad * 0.25, 0.0022), o.lvl || 1, {
    cap: broken ? 'snap' : 'point',
    x: { splinter: rad * 2.5, dead: true },
  });
  if (!broken)
    for (let i = 0; i < (o.forks === undefined ? 3 : o.forks); i++) {
      const t = r.r(0.3, 0.85),
        tg = tanAt(l, t);
      const fd = norm(add(rotY(tg, (i % 2 ? 1 : -1) * r.r(0.5, 1.1)), [0, r.r(-0.4, 0.6), 0]));
      makeLimb(
        T,
        grow(r, along(l, t), fd, L * r.r(0.25, 0.5), 3, { kink: 0.4, curve: () => 0.2 }),
        Math.max(radAt(l, t) * 0.65, 0.0028),
        0.002,
        2,
        { x: { dead: true } },
      );
    }
  return l;
}

function heroPine(seed, o) {
  const T = newTree('pine', seed);
  const r = T.r;
  T.style = { L: 0.021, R: 0.0065, up: 0.38, fwd: 0.6, jit: 0.5, ...o.style };
  T.hero = true;
  const tr = trunk(T, o.cp, o.r0, o.r1 || 0.004, {
    n: 22,
    gnarl: o.gnarl || 0.005,
    flare: 2.0,
    twist: o.twist || 3,
    flute: 0.28,
    burl: 0.07,
    taper: o.taper || 0.9,
    cap: o.cap,
    splinter: 0.05,
  });
  roots(T, 6, o.r0, 0.07);
  T.axis = (y) => atY(tr, y);
  o.build(T, tr, r);
  foliageWood(T, 0.8);
  return T;
}

function splinters(T, l, n, len0) {
  const r = T.r;
  const e = l.pts[l.pts.length - 1],
    d = tanAt(l, 1),
    R = l.rad[l.rad.length - 1];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.s(0.5);
    const off = [Math.cos(a) * R * 0.6, 0, Math.sin(a) * R * 0.6];
    const L = len0 * (i === 0 ? 1 : r.r(0.25, 0.75));
    const b = add(mad(e, d, -R), off);
    const dd = norm(add(d, [off[0] * 6 + r.s(0.08), 0, off[2] * 6 + r.s(0.08)]));
    makeLimb(
      T,
      [b, mad(b, dd, L * 0.5), add(mad(b, dd, L + R), [r.s(0.006), 0, r.s(0.006)])],
      R * r.r(0.35, 0.55),
      0.001,
      i < 2 ? 1 : 2,
      { r: 0.9, x: { splinterShard: true } },
    );
  }
}

function clusterPads(pads, k) {
  const N = pads.length;
  if (N <= k) return pads.map((p) => [p]);
  const X = new Float32Array(N * 3),
    C = new Float32Array(k * 3),
    dist = new Float32Array(N).fill(1e9),
    asg = new Int32Array(N);
  let first = 0;
  for (let i = 0; i < N; i++) {
    const c = pads[i].c;
    X[i * 3] = c[0];
    X[i * 3 + 1] = c[1] * 1.3;
    X[i * 3 + 2] = c[2];
    if (c[1] > pads[first].c[1]) first = i;
  }
  let b = first;
  for (let j = 0; j < k; j++) {
    const cx = X[b * 3],
      cy = X[b * 3 + 1],
      cz = X[b * 3 + 2];
    C[j * 3] = cx;
    C[j * 3 + 1] = cy;
    C[j * 3 + 2] = cz;
    let bd = -1;
    for (let i = 0; i < N; i++) {
      const x = X[i * 3] - cx,
        y = X[i * 3 + 1] - cy,
        z = X[i * 3 + 2] - cz,
        d = x * x + y * y + z * z;
      if (d < dist[i]) {
        dist[i] = d;
        asg[i] = j;
      }
      if (dist[i] > bd) {
        bd = dist[i];
        b = i;
      }
    }
  }
  const S = new Float32Array(k * 4);
  for (let it = 0; it < (k > 60 ? 1 : 3); it++) {
    S.fill(0);
    for (let i = 0; i < N; i++) {
      const px = X[i * 3],
        py = X[i * 3 + 1],
        pz = X[i * 3 + 2];
      if (it > 0) {
        let bd = 1e9,
          bj = 0;
        for (let j = 0; j < k; j++) {
          const x = px - C[j * 3],
            y = py - C[j * 3 + 1],
            z = pz - C[j * 3 + 2],
            d = x * x + y * y + z * z;
          if (d < bd) {
            bd = d;
            bj = j;
          }
        }
        asg[i] = bj;
      }
      const o = asg[i] * 4;
      S[o] += px;
      S[o + 1] += py;
      S[o + 2] += pz;
      S[o + 3]++;
    }
    for (let j = 0; j < k; j++) {
      const n = S[j * 4 + 3];
      if (n) {
        C[j * 3] = S[j * 4] / n;
        C[j * 3 + 1] = S[j * 4 + 1] / n;
        C[j * 3 + 2] = S[j * 4 + 2] / n;
      }
    }
  }
  const g = Array.from({ length: k }, () => []);
  for (let i = 0; i < N; i++) g[asg[i]].push(pads[i]);
  return g.filter((q) => q.length);
}

function blobOf(T, pads) {
  if (pads.length === 1) return pads[0];
  let c = [0, 0, 0],
    n = [0, 0, 0],
    ao = 0,
    aob = 0,
    W = 0;
  for (const p of pads) {
    c = mad(c, p.c, p.w);
    n = mad(n, p.gn, p.w);
    ao += p.ao * p.w;
    aob += p.aob * p.w;
    W += p.w;
  }
  c = mul(c, 1 / W);
  let xx = 0,
    xz = 0,
    zz = 0,
    yy = 0,
    xy = 0,
    zy = 0;
  for (const p of pads) {
    const q = sub(p.c, c),
      w = p.w / W;
    const h = (p.rf * p.rf + p.rs * p.rs) / 2 / 3,
      v = (p.ru * p.ru + (p.F[1] * p.rf) ** 2) / 3;
    xx += w * (q[0] * q[0] + h);
    xz += w * q[0] * q[2];
    zz += w * (q[2] * q[2] + h);
    yy += w * (q[1] * q[1] + v);
    xy += w * q[0] * q[1];
    zy += w * q[2] * q[1];
  }
  const ang = 0.5 * Math.atan2(2 * xz, xx - zz);
  let F = [Math.cos(ang), 0, Math.sin(ang)];
  const S = [-F[2], 0, F[0]];
  const vf = xx * F[0] * F[0] + 2 * xz * F[0] * F[2] + zz * F[2] * F[2];
  const vs = xx * S[0] * S[0] + 2 * xz * S[0] * S[2] + zz * S[2] * S[2];
  const slope = clamp((xy * F[0] + zy * F[2]) / (vf + 1e-9), -0.7, 0.7);
  const vy = Math.max(yy - slope * slope * vf, yy * 0.3);
  F = norm([F[0], slope, F[2]]);
  const U = norm(cross(S, F));
  return {
    c,
    F,
    S,
    U,
    rf: Math.sqrt(vf) * 1.65,
    rs: Math.sqrt(Math.max(vs, 1e-8)) * 1.65,
    ru: Math.sqrt(vy) * 1.65,
    gn: norm(n),
    ao: ao / W,
    aob: aob / W,
    r: pads[0].r,
    id: pads[0].id,
    w: W,
    st: pads[0].st,
    b: pads[0].b,
  };
}
function woodOrder(T) {
  if (!T.order)
    T.order = T.limbs
      .slice()
      .sort((a, b) => a.lvl - b.lvl || (b.leader ? 1 : 0) - (a.leader ? 1 : 0) || b.rad[0] * b.len - a.rad[0] * a.len);
  return T.order;
}

function sprays(T, target) {
  const out = [];
  let acc = 0.5;
  const r = rng(T.seed + 1000);
  let pads = T.pads,
    W = T.W;
  if (pads.length > target) {
    pads = clusterPads(pads, target).map((g) => blobOf(T, g));
    return pads;
  }
  for (const p of pads) {
    acc += (p.w / W) * (target - pads.length);
    const n = 1 + Math.floor(acc);
    acc -= n - 1;
    if (n === 1) {
      out.push(p);
      continue;
    }
    const k = (1 / Math.sqrt(n)) * 1.25;
    const ph = r() * TAU;
    for (let i = 0; i < n; i++) {
      const an = ph + i * 2.4,
        rad = Math.sqrt((i + 0.5) / n) * (1 - k * 0.55);
      const a = Math.cos(an) * rad,
        b = Math.sin(an) * rad,
        e = (r() - 0.4) * 0.9 * (1 - rad * 0.5);
      const c = [0, 1, 2].map((j) => p.c[j] + p.F[j] * a * p.rf + p.S[j] * b * p.rs + p.U[j] * e * p.ru);
      let F = norm([
        p.F[0] * (a + 0.6) + p.S[0] * b,
        p.F[1] * (a + 0.6) + p.S[1] * b + (r() - 0.4) * 0.3,
        p.F[2] * (a + 0.6) + p.S[2] * b,
      ]);
      let S = norm(cross([0, 1, 0], F));
      const U = cross(F, S);
      const o = T.aoMap(T.field.open(c[0], c[1] + p.ru * 0.5, c[2]));
      const lx = c[0] - p.c[0],
        ly = c[1] - p.c[1],
        lz = c[2] - p.c[2],
        ll = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      out.push({
        c,
        F,
        S,
        U,
        rf: p.rf * k,
        rs: p.rs * k,
        ru: p.ru * Math.min(1, k * 1.3),
        gn: norm([p.gn[0] + (lx / ll) * 0.35, p.gn[1] + (ly / ll) * 0.35, p.gn[2] + (lz / ll) * 0.35]),
        ao: o,
        aob: o * 0.7,
        r: clamp(p.r + (r() - 0.5) * 0.3, 0, 1),
        id: out.length + 500,
        w: p.w / n,
        st: p.st,
        b: p.b,
      });
    }
  }
  return out;
}

const B0 = { pk: 0.6, nk: 0.3, lump: 0.4, aoIn: 0.55, aoOut: 1.15, under: false };

let XS = null,
  YS = null,
  CUR = [0, 0, 0, 0],
  CURY = [0, 1, 0, 0];
class DMesh extends Mesh {
  constructor(maxT) {
    super(maxT);
    if (!XS) {
      SCR = {
        P: new Float32Array(120000 * 3),
        N: new Float32Array(120000 * 3),
        A: new Float32Array(120000 * 4),
        I: new Uint32Array(120000 * 3),
      };
      XS = new Float32Array(120000 * 4);
      YS = new Float32Array(120000 * 4);
    }
    this.P = SCR.P;
    this.N = SCR.N;
    this.A = SCR.A;
    this.I = SCR.I;
    this.X = XS;
    this.Y = YS;
    this.extra = [];
    this.only = [];
  }
  v(x, y, z, nx, ny, nz, ao, fol, r) {
    const i = super.v(x, y, z, nx, ny, nz, ao, fol, r),
      o = i * 4;
    XS[o] = CUR[0];
    XS[o + 1] = CUR[1];
    XS[o + 2] = CUR[2];
    XS[o + 3] = CUR[3];
    YS[o] = CURY[0];
    YS[o + 1] = CURY[1];
    YS[o + 2] = CURY[2];
    YS[o + 3] = CURY[3];
    return i;
  }
}
const angd = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function cluster(T, q, f, s, tone, tilt = 0.2) {
  const r = T.r,
    ff = norm([f[0], f[1] * 0.4 + tilt, f[2]]);
  const c = [q[0] + ff[0] * s * 0.1, q[1] + s * 0.25, q[2] + ff[2] * s * 0.1];
  return addPad(T, c, ff, s * 1.45, s * 0.95, s * 0.42, { r: clamp(tone + r.s(0.15), 0, 1) });
}

function openBough(T, p, d, L, rad, t, o) {
  const r = T.r,
    sag = mix(0.6, 0.1, t) * r.r(0.7, 1.3),
    lift = r.r(0.6, 1.1);
  const pts = grow(r, p, d, L, 6, {
    kink: 0.2,
    curve: (u) => (u < 0.45 ? -sag : lift),
    home: d,
    homeK: 0.14,
    floor: 0.05,
  });
  const l = makeLimb(T, pts, rad, Math.max(rad * 0.25, 0.0022), t < 0.6 ? 1 : 2);
  const s = o.s,
    tone = r.r(0.15, 0.85);
  cluster(T, pts[6], tanAt(l, 1), s * r.r(0.95, 1.2), tone);
  const n = L > 0.15 ? 3 : L > 0.09 ? 2 : L > 0.055 ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const u = mix(o.start, 0.85, (i + r.r(0.2, 0.8)) / n),
      q = along(l, u),
      tg = tanAt(l, u),
      sg = (i + l.id) % 2 ? 1 : -1;
    const sd = norm(add(rotY(tg, sg * r.r(0.6, 1.2)), [0, r.r(0.05, 0.5), 0]));
    const SL = Math.max(s * 0.9, L * (1 - u) * r.r(0.6, 1.0) + s * 0.5);
    const sp = grow(r, q, sd, SL, 3, { kink: 0.25, curve: (v) => (v < 0.4 ? -0.2 : 0.8), floor: 0.04 });
    makeLimb(T, sp, Math.max(radAt(l, u) * 0.6, 0.003), 0.002, 2);
    cluster(T, sp[3], sd, s * r.r(0.75, 1.0), tone);
    if (SL > 0.07 && r() < 0.6) {
      const d2 = norm(add(rotY(sd, -sg * r.r(0.6, 1.1)), [0, 0.3, 0])),
        e = mad(sp[1], d2, s * 1.3);
      makeLimb(T, [sp[1], lerp3(sp[1], e, 0.5), e], 0.0026, 0.0018, 3);
      cluster(T, e, d2, s * 0.7, tone);
    }
  }
  if (L > 0.07 && r() < o.fill) {
    const u = r.r(0.55, 0.75);
    cluster(T, add(along(l, u), [0, s * 0.35, 0]), tanAt(l, u), s * 0.85, tone);
  }
  if (t < 0.55 && L > 0.1 && !T.S.cheap)
    for (let i = 0; i < 3; i++) {
      const u = r.r(0.4, 0.85),
        td = norm(add(rotY(tanAt(l, u), r.s(1.2)), [0, r.r(-1.0, -0.4), 0]));
      const tw = grow(r, along(l, u), td, r.r(0.035, 0.07), 3, { kink: 0.45, curve: () => -0.2, floor: 0.03 });
      makeLimb(T, tw, 0.0026, 0.0012, 3, { x: { dead: true, twig: true } });
      const fd = norm(add(rotY(td, r.s(1)), [0, -0.2, 0]));
      makeLimb(T, [tw[1], mad(tw[1], fd, 0.015), mad(tw[1], fd, 0.03)], 0.0018, 0.001, 3, {
        x: { dead: true, twig: true },
      });
    }
  return l;
}

function detailed(sp, S) {
  const R = rng(S.seed);
  if (sp === 5) return detailSnag(S, R);
  const habits = [
    {
      cp: [
        [0, 0, 0],
        [-0.004, 0.3, 0.004],
        [0.01, 0.62, 0],
        [0.0, 0.96, -0.005],
      ],
      r0: 0.024,
      whorls: 10,
      y0: 0.21,
      width: 0.2,
      skip: 0.12,
      asym: 0.25,
      dead: 3,
      age: 0.6,
    },
    {
      cp: [
        [0, 0, 0],
        [0.005, 0.3, 0],
        [-0.012, 0.6, 0.01],
        [0.01, 0.96, 0],
      ],
      r0: 0.022,
      whorls: 10,
      y0: 0.17,
      width: 0.2,
      skip: 0.12,
      asym: 0.25,
      dead: 3,
      age: 0.5,
    },
    {
      cp: [
        [0, 0, 0],
        [0, 0.25, 0],
        [0.02, 0.5, 0],
        [0.05, 0.75, 0.01],
        [0.1, 0.96, 0.01],
      ],
      r0: 0.021,
      whorls: 10,
      y0: 0.25,
      width: 0.17,
      skip: 0.16,
      asym: 0.35,
      dead: 4,
      age: 0.6,
      lean: true,
    },
    {
      cp: [
        [0, 0, 0],
        [0.006, 0.3, 0],
        [0.0, 0.6, -0.01],
        [-0.015, 0.96, 0],
      ],
      r0: 0.024,
      whorls: 10,
      y0: 0.13,
      width: 0.22,
      skip: 0.1,
      asym: 0.25,
      dead: 2,
      age: 0.35,
    },
    {
      cp: [
        [0, 0, 0],
        [0.005, 0.12, 0],
        [-0.012, 0.27, 0.008],
        [0.01, 0.42, -0.005],
        [0.045, 0.58, 0.005],
        [0.035, 0.72, 0.02],
        [0.06, 0.86, 0.01],
        [0.05, 0.98, 0.0],
      ],
      r0: 0.03,
      y0: 0.33,
      age: 1,
      old: true,
    },
  ];
  const o = habits[sp] || habits[0];
  const turn = o.lean ? S.openA : R() * TAU;
  const cp = o.cp.map((p) => {
    const q = rotY(p, turn);
    return [q[0] + R.s(0.004), q[1], q[2] + R.s(0.004)];
  });
  return heroPine(S.seed, {
    cp,
    r0: o.r0,
    r1: o.old ? 0.006 : 0.003,
    taper: o.old ? 1.15 : 1.0,
    gnarl: o.old ? 0.005 : 0.004,
    twist: o.old ? 3 : 1.5,
    cap: o.old ? 'snap' : 'point',
    style: { L: 0.024, R: 0.0075, up: 0.5, fwd: 0.8 },
    build(T, tr, r) {
      T.S = S;
      T.age = o.age;
      T.y0 = o.y0;
      T.boughs = [];
      T.old = !!o.old;
      T.dens = 1.1;
      const hot = S.heatA !== null;
      const heatAt = (a, t) => (!hot ? 0 : clamp(0.55 - t * 1.1 + 0.3 * Math.cos(a - S.heatA) + R.s(0.15), 0, 1));
      const tag = (l, n0, a, t, info) => {
        const b = { l, a, t, heat: heatAt(a, t), tone: R.r(0.2, 0.8), ...info };
        for (let i = n0; i < T.pads.length; i++) T.pads[i].b = b;
        T.boughs.push(b);
        return b;
      };
      if (o.old) {
        const on = (y, dx, dy, dz, k = 1, flag) => {
          const d = rotY([dx, 0, dz], S.openA + 0.4),
            a = Math.atan2(d[2], d[0]),
            c = 1 - 0.3 * S.crowd(a, y);
          const p = atY(tr, y),
            n0 = T.pads.length,
            L = Math.max(0.13, Math.hypot(dx, dz) * 1.15) * c;
          const l = openBough(
            T,
            p,
            dirA(a, Math.min(0.6, dy / Math.hypot(dx, dz))),
            L,
            radAt(tr, tAtY(tr, y)) * 0.5,
            (y - 0.33) / 0.9,
            { s: 0.048 * k, start: 0.45, fill: 0.7 },
          );
          const tone = r.r(0.2, 0.8);
          for (let i = 0; i < 4; i++) {
            const u = r.r(0.55, 0.95),
              q = along(l, u),
              sd = norm(add(rotY(tanAt(l, u), r.s(1.4)), [0, 0.7, 0])),
              e = mad(q, sd, r.r(0.05, 0.1));
            makeLimb(T, [q, lerp3(q, e, 0.5), e], 0.004, 0.002, 2);
            cluster(T, e, sd, 0.042 * k, tone);
          }
          tag(l, n0, a, (y - 0.33) / 0.6, { flag });
        };
        on(0.35, 0.19, 0.05, 0.04, 1.1, S.flag);
        on(0.45, -0.14, 0.07, -0.06, 1.1);
        on(0.52, 0.15, 0.08, -0.08, 1.15);
        on(0.6, -0.12, 0.08, 0.1, 1.05);
        on(0.67, 0.02, 0.07, -0.14, 1.0);
        on(0.73, 0.11, 0.07, 0.07, 1.0);
        on(0.8, -0.08, 0.07, -0.02, 0.9);
        on(0.86, 0.05, 0.06, 0.04, 0.8);
        on(0.56, 0.04, 0.06, 0.14, 0.9);
        const d = rotY([0.05, 0, 0.13], S.openA + 0.4);
        stub(T, tr, 0.5, Math.atan2(d[2], d[0]), 0.07, 0.01, 0.3, true);
        deadLimb(T, atY(tr, 0.3), dirA(S.openA + 3.3, 0.0), 0.17, 0.009);
        deadLimb(T, atY(tr, 0.91), dirA(S.openA + 3.0, 0.7), 0.1, 0.005, { forks: 2, curve: 0.4 });
        tr.splinter = 0.04;
      } else {
        const wild = hot ? 0.5 : 1;
        const gapT = r.r(0.25, 0.55),
          gapA = S.faceA + (r() < 0.5 ? 1 : -1) * r.r(1.2, 1.9);
        const flagT = r.r(0.1, 0.4),
          flagA = gapA + Math.PI + r.s(0.8);
        let gapped = false,
          flagged = false,
          a = r() * TAU,
          year = r();
        const nw = o.whorls,
          ys = [0];
        for (let w = 1; w < nw; w++) ys.push(ys[w - 1] + (1 + r.s(0.3 * wild)) * (1 - (0.35 * w) / nw));
        for (let w = 0; w < nw; w++) {
          const t = ys[w] / ys[nw - 1];
          year = clamp(year * 0.5 + r() * 0.5, 0, 1);
          const y = mix(o.y0, 0.9, t);
          const nb = t > 0.75 ? 3 : r() < (t > 0.4 ? 0.35 : 0.2) * wild ? 3 : 4;
          const wl =
            o.width *
              (hot ? 0.85 : 1) *
              (Math.pow(1 - t, 0.85) * (t < 0.15 ? 0.75 + t * 1.6 : 1)) *
              (1 + (year - 0.5) * 0.25 * wild) +
            0.025;
          a += r.r(0.6, 1.4);
          for (let k = 0; k < nb; k++) {
            a += TAU / nb + r.s(0.5);
            const yy = y + r.s(0.016),
              side = Math.cos(a - S.openA),
              cr = S.crowd(a, yy);
            const L = wl * (0.97 + r.s(0.27 * wild)) * (1 + o.asym * (hot ? 0.6 : 1) * side) * (1 - 0.3 * cr);
            if (S.gap && Math.abs(t - gapT) < 0.06 && angd(a, gapA) < 0.75) {
              if (!gapped) {
                stub(T, tr, yy, a, 0.05, 0.005, 0.15, true);
                gapped = true;
              } else if (r() < 0.6) stub(T, tr, yy, a, 0.025, 0.004, 0.1);
              continue;
            }
            if (r() < o.skip + 0.25 * cr + 0.06 * Math.max(0, -side)) {
              if (t < 0.6 && r() < 0.6) {
                if (r() < 0.4) stub(T, tr, yy, a, r.r(0.02, 0.04), 0.004, 0);
                else deadLimb(T, atY(tr, yy), dirA(a, -0.05), L * 0.75, 0.0045, { forks: 3, lvl: 2 });
              }
              continue;
            }
            const flag = S.flag && !flagged && Math.abs(t - flagT) < 0.12 && angd(a, flagA) < 1.2;
            if (flag) flagged = true;
            const n0 = T.pads.length;
            const l = openBough(
              T,
              atY(tr, yy),
              dirA(a, mix(0.0, 0.7, t) + r.s(0.12 * wild)),
              L,
              mix(0.0095, 0.004, t),
              t,
              {
                s: mix(0.047, 0.032, t) * r.r(0.9, 1.1) * (hot ? 0.92 : 1),
                start: mix(0.4, 0.3, t),
                fill: mix(0.55, 0.8, t),
              },
            );
            const b = tag(l, n0, a, t, { flag });
            if (b.heat > 0.75) for (let i = T.pads.length - 1; i > n0; i--) if (r() < 0.4) T.pads.splice(i, 1);
          }
        }
        for (let w = 1; w < nw; w++) {
          const t = w / (nw - 1),
            s = o.width * (1 - t) * 0.2 + 0.025;
          if (t > 0.6 && r() < 0.8) {
            const n0 = T.pads.length,
              b = r() * TAU;
            addPad(T, atY(tr, mix(o.y0, 0.9, t) + 0.02), dirA(b, 0.3), s * 1.2, s, s * 0.8, { keep: true });
            tag(null, n0, b, t, { core: true });
          }
        }
        const tp = atY(tr, 0.93),
          n0 = T.pads.length;
        addPad(T, [tp[0], 0.94, tp[2]], [0.05, 1, 0], 0.055, 0.026, 0.026, {
          keep: true,
          st: { ...T.style, up: 0.8, L: 0.02 },
        });
        addPad(T, [tp[0], 0.89, tp[2]], dirA(1, 0.4), 0.045, 0.045, 0.03, { keep: true });
        tag(null, n0, 0, 1, { core: true, top: true });
        for (let i = 0; i < o.dead; i++)
          deadLimb(
            T,
            atY(tr, r.r(Math.max(0.08, o.y0 - 0.1), o.y0 + 0.04)),
            dirA(r() * TAU, -0.1),
            r.r(0.07, 0.13),
            0.0045,
            { forks: 3, lvl: 2 },
          );
      }
      for (let y = o.y0 - 0.03; y > 0.06; y -= r.r(0.035, 0.06)) {
        const f = y / o.y0,
          n = 1 + Math.floor(r() * 2.5);
        for (let i = 0; i < n; i++)
          if (r() < 0.3 + 0.6 * f)
            stub(
              T,
              tr,
              y + r.s(0.005),
              r() * TAU,
              mix(0.008, 0.035, f * f) * r.r(0.6, 1.4),
              (o.old ? 0.005 : 0.0034) * r.r(0.8, 1.2),
              r.r(-0.3, 0.25),
              f > 0.7 && r() < 0.3,
            );
      }
    },
  });
}

function stub(T, tr, y, a, L, rad, up, fresh) {
  const r = T.r,
    p = atY(tr, y),
    tr0 = radAt(tr, tAtY(tr, y)),
    d = dirA(a, up);
  const pts = [
    p,
    mad(p, d, tr0 * 0.95),
    mad(p, d, tr0 + rad * 1.5),
    mad(mad(p, d, tr0 + L), [r.s(1), r.s(1), r.s(1)], L * 0.1),
  ];
  const l = makeLimb(T, pts, rad, rad * 0.75, 1, {
    cap: 'snap',
    x: { splinter: rad * (fresh ? 3 : 1.5), dead: true, stub: true, fresh },
  });
  l.rad = [rad * 1.4, rad * 1.4, rad, rad * (fresh ? 0.8 : 0.65)];
  return l;
}

function shards(T, l, n, len0, r) {
  const e = l.pts[l.pts.length - 1],
    d = tanAt(l, 1),
    R = l.rad[l.rad.length - 1];
  const u = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)),
    w = cross(d, u);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.s(0.6),
      off = add(mul(u, Math.cos(a) * R * 0.55), mul(w, Math.sin(a) * R * 0.55));
    const L = len0 * (i === 0 ? 1 : r.r(0.3, 0.7)),
      b = add(mad(e, d, -R * 1.5), off),
      dd = norm(mad(d, off, 1.5 / (R * 10)));
    makeLimb(T, [b, mad(b, dd, L * 0.5), mad(b, dd, L + R)], R * r.r(0.3, 0.45), 0.0006, 2, {
      r: 0.9,
      x: { splinterShard: true },
    });
  }
}

function greyLimb(T, p, d, L, rad, lvl, o) {
  const r = T.r;
  const curve = o.broken ? () => 0.05 : o.droop ? (t) => (t < 0.65 ? -0.4 : 0.2) : (t) => (t < 0.35 ? -0.15 : 0.35);
  const pts = grow(r, p, d, L, lvl === 1 ? 8 : lvl === 2 ? 5 : 3, {
    kink: 0.32,
    curve,
    home: d,
    homeK: 0.2,
    floor: 0.05,
  });
  const l = makeLimb(T, pts, rad, o.broken ? rad * 0.6 : 0.0012, lvl, {
    cap: o.broken ? 'snap' : 'point',
    taper: 0.8,
    r: r.r(0.3, 1),
    x: { splinter: rad * 3 },
  });
  if (lvl === 1) l.rad = l.rad.map((v, i) => v * (1 + r.s(0.12)));
  if (o.broken && lvl <= 2) shards(T, l, lvl === 1 ? 3 : 1, Math.min(0.03, rad * 5), r);
  if (lvl >= 3) return l;
  const nf = o.broken ? (r() < 0.5 ? 1 : 0) : lvl === 1 ? Math.round(L * 16) + 1 : L > 0.07 ? 3 : L > 0.04 ? 2 : 1;
  for (let i = 0; i < nf; i++) {
    const t = mix(0.25, 0.85, (i + r.r(0.1, 0.9)) / nf),
      tg = tanAt(l, t),
      sg = (i + l.id) % 2 ? 1 : -1;
    const fd = norm(add(rotY(tg, sg * r.r(0.45, 1.1)), [0, o.droop ? r.r(-0.5, 0.4) : r.r(-0.1, 0.7), 0]));
    greyLimb(T, along(l, t), fd, L * mix(0.6, 0.3, t) * r.r(0.7, 1.3), Math.max(radAt(l, t) * 0.65, 0.0022), lvl + 1, {
      droop: r() < (o.droop ? 0.6 : 0.2),
      broken: r() < 0.2,
    });
  }
  return l;
}

function detailSnag(S, R) {
  const burnt = S.heatA !== null,
    T = newTree('snag', S.seed),
    r = T.r;
  T.S = S;
  T.age = 1;
  T.boughs = [];
  const cp = [
    [0, 0, 0],
    [0.01, 0.2, 0],
    [-0.015, 0.4, 0.01],
    [0.01, 0.6, -0.01],
    [0.0, 0.76, 0.01],
    [0.025, 0.86, 0],
  ].map((p) => rotY(p, S.yaw));
  const tr = trunk(T, cp, 0.026, 0.008, {
    n: 26,
    gnarl: 0.004,
    flare: 1.7,
    twist: 5,
    flute: 0.4,
    burl: 0.1,
    taper: 1.0,
    cap: 'snap',
    splinter: 0.08,
    r: 0.8,
  });
  roots(T, 5, 0.025, 0.05);
  splinters(T, tr, 8, 0.15);
  for (const l of T.limbs) if (l.splinterShard) l.rad = l.rad.map((v, i) => v * (i ? 0.7 : 0.85));
  let a = R() * TAU;
  const nb = 20;
  for (let k = 0; k < nb; k++) {
    const t = (k + r.r(0, 0.9)) / nb,
      y = mix(0.24, 0.8, t);
    a += 2.4 + r.s(0.7);
    const broken = r() < (burnt ? 0.5 : 0.4),
      droop = r() < mix(0.5, 0.15, t);
    let L = 0.25 * mix(1, 0.45, Math.pow(t, 1.2)) * r.r(0.65, 1.25);
    if (t < 0.12) L *= 0.7;
    if (broken) L *= r.r(0.4, 0.75);
    const up = droop ? r.r(-0.1, 0.2) : mix(0.1, 0.7, t) + r.s(0.2);
    const rad = Math.min(radAt(tr, tAtY(tr, y)) * 0.5, mix(0.0105, 0.0065, t)) * r.r(0.8, 1.2);
    greyLimb(T, atY(tr, y), dirA(a, up), L, rad, 1, { droop, broken });
  }
  for (let k = 0; k < 7; k++) {
    const l = stub(T, tr, r.r(0.12, 0.75), r() * TAU, r.r(0.015, 0.05), r.r(0.003, 0.0045), r.r(-0.2, 0.5), false);
    l.splinter = 0.012;
  }
  return T;
}

function skinOf(T) {
  const S = T.S,
    R = rng(S.seed + 5),
    ph = R() * 9,
    snag_ = T.kind === 'snag',
    hot = S.heatA !== null;
  const scarA = hot ? S.heatA : S.faceA + R.s(0.7),
    scarH = hot ? 0.18 : S.scar ? R.r(0.08, 0.12) : 0,
    stripA = S.faceA + R.s(0.8);
  const wob = (a, y) =>
    Math.sin(a * 3 + y * 12 + ph) * 0.5 + Math.sin(a * 5 - y * 19 + ph * 3) * 0.3 + Math.sin(y * 40 + a * 2) * 0.2;
  const charH = snag_ ? (hot ? 0.7 : 0.2) : hot ? 0.25 : 0;
  return (x, y, z, n, l, t) => {
    const a = Math.atan2(n[2], n[0]),
      face = 0.5 + 0.5 * Math.cos(a - scarA);
    let bare = 0,
      ch = 0,
      lich = 0;
    if (snag_) {
      bare = l.root
        ? sstep(0.1, 0.5, y + 0.12 * Math.cos(a - S.sunA) + 0.4 * wob(a, y * 0.7))
        : l.rootlet
          ? 0.3
          : l.lvl === 1 && !l.stub
            ? 0.45 + 0.6 * t + 0.4 * (l.r - 0.5) + 0.2 * wob(a, t * 3 + l.r)
            : 1;
      const reach = charH * (0.6 + 0.7 * face) * (1 + 0.35 * wob(a, y * 0.5));
      ch =
        l.root || l.rootlet ? sstep(reach + 0.08, reach - 0.1, y) : sstep(reach + 0.1, reach - 0.15, y) * (1 - 0.4 * t);
      if (l.splinterShard) {
        bare = 1;
        ch *= 0.4;
      }
    } else if (l.root) {
      if (scarH) {
        const w = (hot ? 0.9 : 0.55) * (1 - y / scarH) + 0.12 * wob(a, y * 3);
        bare = y < scarH ? sstep(w + 0.2, w - 0.2, angd(a, scarA)) : 0;
        if (hot) ch = bare;
      }
      if (T.old)
        bare = Math.max(bare, sstep(0.6, 0.3, angd(a, stripA + y * 2.2) + 0.15 * wob(a, y)) * sstep(0.05, 0.15, y));
      if (charH) {
        const reach = charH * (0.25 + 1.0 * face * face) * (1 + 0.3 * wob(a, y));
        ch = Math.max(ch, sstep(reach + 0.03, reach - 0.08, y));
      }
      lich = sstep(0.0, 0.9, -Math.cos(a - S.sunA)) * sstep(0.06, 0.12, y) * sstep(0.5, 0.3, y) * T.age;
    } else {
      if (l.dead) bare = l.fresh ? 1 : l.twig ? 0.1 : 0.3 + 0.6 * l.r * (0.5 + 0.5 * t);
      if (charH)
        ch =
          sstep(charH * 1.8, charH * 0.8, y) *
          sstep(-0.2, 0.8, Math.cos(Math.atan2(z, x) - S.heatA)) *
          (l.dead ? 1 : 0.6);
      lich = (l.dead ? 0.9 : 0.3) * sstep(0.2, 0.8, n[1]) * T.age * (1 - t * 0.5);
    }
    if (hot) lich = 0;
    return [clamp(bare, 0, 1), clamp(ch, 0, 1), clamp(lich, 0, 1)];
  };
}

function dtube(m, T, l, sides, maxSeg, skin) {
  const H = T.S.h,
    N0 = l.pts.length;
  let idx = l.pts.map((_, i) => i);
  if (N0 - 1 > maxSeg) {
    idx = [];
    for (let k = 0; k <= maxSeg; k++) idx.push(Math.round((k / maxSeg) * (N0 - 1)));
    if (l.root) idx[1] = Math.min(idx[1], 2);
  }
  const N = idx.length,
    P = idx.map((i) => l.pts[i]),
    pointed = l.cap === 'point',
    last = pointed ? N - 1 : N;
  const comp = sides === 3 ? 1.3 : sides === 4 ? 1.12 : 1.03,
    minR = l.splinterShard
      ? 0.0006
      : T.kind === 'snag'
        ? l.lvl === 1
          ? 0.0026
          : l.lvl === 2
            ? 0.0022
            : 0.0018
        : l.lvl === 3
          ? 0.0014
          : 0.002;
  let d = norm(sub(P[1], P[0])),
    u = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));
  const rot = hash(l.id, T.seed) * TAU,
    r0m = l.rad[Math.min(4, N0 - 1)] * H;
  const around = l.root ? Math.max(1, Math.round((TAU * r0m) / 1.2)) * 1.2 : TAU * Math.max(r0m, 0.03) * 1.3 * 1.6;
  const uo = hash(l.id, 3) * 5,
    twist = l.root ? (T.kind === 'snag' ? 0.25 : T.old ? 0.15 : 0.04) : 0;
  const detail = sides >= 6,
    flute = detail ? (l.flute || 0.08) * (l.root && T.kind !== 'snag' ? 0.7 : 1) : 0;
  let prev = -1,
    acc = hash(l.id, 4) * 5;
  const put = (p, n, uu, vv, t, rr, kind = 0) => {
    const s = skin(p[0], p[1], p[2], n, l, t);
    CUR = [uu, vv, kind === 5 ? 1 : s[0], s[1]];
    CURY = [d[0], d[1], d[2], Math.min(s[2], 0.99) + Math.round(rr * H * 500)];
    return m.v(
      p[0],
      p[1],
      p[2],
      n[0],
      n[1],
      n[2],
      T.woodAO2(p[0], p[1], p[2]) * (kind === 5 ? 0.8 : 1),
      0,
      l.fresh ? 1 : l.r * 0.9,
    );
  };
  for (let k = 0; k < last; k++) {
    if (k) acc += len(sub(P[k], P[k - 1])) * H;
    d = k === 0 ? d : k === N - 1 ? norm(sub(P[k], P[k - 1])) : norm(sub(P[k + 1], P[k - 1]));
    u = norm(mad(u, d, -dot(u, d)));
    const w = cross(d, u),
      src = idx[k],
      tt = src / (N0 - 1);
    const R = Math.max(l.rad[src], minR) * comp,
      base = m.nv;
    for (let s = 0; s <= sides; s++) {
      const q = s % sides,
        ang = rot + (s / sides) * TAU,
        ca = Math.cos(ang),
        sa = Math.sin(ang);
      const n = [u[0] * ca + w[0] * sa, u[1] * ca + w[1] * sa, u[2] * ca + w[2] * sa];
      let rr = R;
      if (detail)
        rr *= 1 + flute * ((hash(q, l.id + T.seed * 31) - 0.5) * 2 + (hash(q * 7 + (k >> 1), l.id) - 0.5) * 0.7);
      let p = mad(P[k], n, rr);
      if (k === N - 1 && !pointed) {
        const h = q === 0 ? 1 : (q % 3 === 0 ? 0.7 : 0.1) + hash(q, l.id + 5) * 0.3;
        p = mad(p, d, (h - 0.35) * (l.splinter || R * 2.5));
      }
      put(p, n, uo + (s / sides) * around + twist * acc, acc, tt, R);
    }
    if (prev >= 0) {
      const c = lerp3(P[k - 1], P[k], 0.5);
      for (let s = 0; s < sides; s++) {
        m.t(prev + s, prev + s + 1, base + s + 1, c[0], c[1], c[2]);
        m.t(prev + s, base + s + 1, base + s, c[0], c[1], c[2]);
      }
    }
    prev = base;
  }
  const e = P[N - 1],
    q = P[N - 2];
  d = norm(sub(e, q));
  if (pointed) {
    const tip = put(e, d, uo + around / 2, acc + len(sub(e, q)) * H, 1, minR);
    for (let s = 0; s < sides; s++) m.t(prev + s, prev + s + 1, tip, q[0], q[1], q[2]);
  } else {
    const sp = l.splinter || 0.02,
      c = mad(e, d, -sp * 0.4),
      cc = mad(e, d, -sp - 0.05),
      tip = put(c, d, uo, acc, 1, minR, 5);
    for (let s = 0; s < sides; s++) m.t(prev + s, prev + s + 1, tip, cc[0], cc[1], cc[2]);
  }
}

function sunThrough(T, x, y, z) {
  const F = T.field;
  if (!F) return 1;
  const s = T.S.sun;
  let acc = 0;
  for (let k = 1; k <= 14; k++) {
    const t = k * F.cs * 0.8;
    acc += F.at(x + s[0] * t, y + s[1] * t, z + s[2] * t);
  }
  return Math.exp(-acc * 0.45);
}

function needle(m, px, py, pz, dx, dy, dz, L, R, nx, ny, nz, ao0, ao1, rnd, rot) {
  let sx = -dz,
    sz = dx;
  const sl = Math.sqrt(sx * sx + sz * sz);
  if (sl < 1e-3) {
    sx = 1;
    sz = 0;
  } else {
    sx /= sl;
    sz /= sl;
  }
  const ux = dy * sz,
    uy = dz * sx - dx * sz,
    uz = -dy * sx;
  const ca = Math.cos(rot) * R,
    sa = Math.sin(rot) * R;
  const ox = sx * ca + ux * sa,
    oy = uy * sa,
    oz = sz * ca + uz * sa;
  CUR[0] = 1;
  CURY = ZERO;
  const t = m.v(px + dx * L, py + dy * L, pz + dz * L, nx + dx * 0.35, ny + dy * 0.35, nz + dz * 0.35, ao1, 1, rnd);
  CUR[0] = 0;
  CURY = [ox, oy, oz, 0];
  m.v(px + ox, py + oy, pz + oz, nx, ny, nz, ao0, 1, rnd);
  CURY = [-ox, -oy, -oz, 0];
  m.v(px - ox, py - oy, pz - oz, nx, ny, nz, ao0, 1, rnd);
  CURY = ZERO;
  m.raw(t, t + 1, t + 2);
}
const ZERO = [0, 0, 0, 0];

function tuft(m, p, ax, L, n, ao, rnd, brown, sun, K, droop, old, split) {
  if (m.rec) m.rec.tufts.push({ p, ax, L, n, ao, rnd, brown, sun, old });
  const u = norm(cross(Math.abs(ax[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], ax)),
    w = cross(ax, u),
    ph = fr() * TAU;
  const shoot = L * 0.6,
    W = L * (K > 12 ? 0.09 : 0.15);
  CUR = [0, brown, fr(), sun];
  let ring = 0,
    node = -1;
  for (let i = 0; i < K; i++) {
    const t = (i + fr() * 0.8) / K,
      a = ph + i * 2.4,
      op = mix(0.9, 0.2, t) * (0.75 + 0.5 * fr());
    const so = Math.sin(op),
      ca = Math.cos(a) * so,
      sa = Math.sin(a) * so,
      c = Math.cos(op);
    const nd = Math.min(2, (t * 3) | 0),
      dead = old && nd === 0;
    CUR[1] = dead ? 1 : brown;
    const q = shoot * (nd / 2) * 0.9,
      bx = p[0] + ax[0] * q,
      by = p[1] + ax[1] * q,
      bz = p[2] + ax[2] * q;
    if (nd !== node) {
      node = nd;
      ring = m.nv;
      CUR[0] = nd * 0.15;
      const rr = W * 1.15,
        a0 = ao * mix(0.5, 0.8, nd / 2);
      for (let j = 0; j < 3; j++) {
        const e = ph + nd + j * 2.0944,
          ce = Math.cos(e) * rr,
          se = Math.sin(e) * rr,
          ox = u[0] * ce + w[0] * se,
          oy = u[1] * ce + w[1] * se,
          oz = u[2] * ce + w[2] * se;
        CURY = [ox, oy, oz, 0];
        m.v(bx + ox, by + oy, bz + oz, n[0], n[1], n[2], a0, 1, rnd);
      }
      CURY = ZERO;
    }
    let dx = ax[0] * c + u[0] * ca + w[0] * sa,
      dy = ax[1] * c + u[1] * ca + w[1] * sa - (dead ? 0.6 + fr() * 0.8 : droop),
      dz = ax[2] * c + u[2] * ca + w[2] * sa;
    const il = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= il;
    dy *= il;
    dz *= il;
    const h = fr(),
      l = L * (0.65 + 0.7 * h * h + (i % 5 === 0 ? 0.25 : 0)) * mix(1.05, 0.85, t);
    if (dead && i & 1) continue;
    CUR[0] = 1;
    const tip = m.v(
      bx + dx * l,
      by + dy * l,
      bz + dz * l,
      n[0] + dx * 0.6,
      n[1] + dy * 0.6,
      n[2] + dz * 0.6,
      ao * (1.1 + 0.3 * fr()),
      1,
      rnd + (t - 0.5) * 0.2 + (fr() - 0.5) * 0.15,
    );
    if (split && i % 5 >= 2) m.extra.push(tip, ring + (i % 3), ring + ((i + 1) % 3));
    else m.raw(tip, ring + (i % 3), ring + ((i + 1) % 3));
  }
}

function coneAt(m, p, d, L, age, ao, sun, cheap) {
  if (m.rec) m.rec.cones.push({ p, d, L, age, ao, sun });
  const r = L * 0.36,
    sides = cheap ? 4 : 6,
    u = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)),
    w = cross(d, u),
    c = mad(p, d, L * 0.45);
  CURY = [d[0], d[1], d[2], 0];
  const V = (q, n, a, b) => {
    CUR = [a, b, age, sun];
    return m.v(q[0], q[1], q[2], n[0], n[1], n[2], ao, 4, age);
  };
  const top = V(p, mul(d, -1), 0.5, 0);
  let prev = -1;
  (cheap
    ? [
        [0.3, 1],
        [0.7, 0.7],
      ]
    : [
        [0.15, 0.75],
        [0.4, 1],
        [0.7, 0.75],
      ]
  ).forEach(([t, k], j) => {
    const base = m.nv,
      q = mad(p, d, L * t);
    for (let s = 0; s <= sides; s++) {
      const a = ((s + (j & 1) * 0.5) / sides) * TAU,
        n = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
      V(mad(q, n, r * k), mad(n, d, (t - 0.4) * 1.5), s / sides, t);
    }
    for (let s = 0; s < sides; s++) {
      if (prev < 0) m.t(top, base + s, base + s + 1, ...c);
      else {
        m.t(prev + s, prev + s + 1, base + s + 1, ...c);
        m.t(prev + s, base + s + 1, base + s, ...c);
      }
    }
    prev = base;
  });
  const tip = V(mad(p, d, L), d, 0.5, 1);
  for (let s = 0; s < sides; s++) m.t(prev + s, prev + s + 1, tip, ...c);
}

export function detailTree(sp, S) {
  const T = detailed(sp, S),
    cheap = S.cheap,
    H = S.h;
  prepare(T);
  const m = new DMesh(100000),
    skin = skinOf(T),
    R = rng(S.seed + 99);
  if (S.rec) Object.assign(S.rec, { T, skin, sunThrough, sprays: [], tufts: [], cones: [] });
  m.rec = S.rec;
  const snag_ = T.kind === 'snag';
  T.woodAO2 = (x, y, z) =>
    (T.field ? mix(0.3, 1, clamp(T.field.open(x, y, z) * 1.3, 0, 1)) * (y > T.y0 ? 0.6 : 0.75) : 0.85) *
    (y < 0.04 ? 0.75 : 1);
  for (const l of woodOrder(T)) {
    if (l.lvl === 0) dtube(m, T, l, cheap ? 10 : 16, 30, skin);
    else if (l.stub) dtube(m, T, l, l.rad[0] > 0.008 ? 6 : 4, 4, skin);
    else if (l.lvl === 1) dtube(m, T, l, cheap ? 4 : 6, 8, skin);
    else if (l.lvl === 2) dtube(m, T, l, cheap ? 3 : l.rootlet || l.dead ? 5 : 4, l.dead && !cheap ? 6 : 4, skin);
    else if (!cheap || snag_) dtube(m, T, l, 3, 3, skin);
  }
  const woodTris = m.tris;
  let nTuft = 0,
    nCone = 0;
  if (!snag_) {
    CURY = ZERO;
    const budget = cheap ? 11000 : 28000,
      K = cheap ? 8 : 22,
      share = cheap ? 0.42 : 0.28;
    const sp_ = sprays(T, Math.floor((budget * share) / burrCost(4, 2, false)));
    const brownOf = (p, b) => {
      if (!b) return 0;
      if (b.flag) return hash(p.id, 9) < (T.old ? 0.4 : 0.6) ? 1 : 0;
      if (b.heat > 0.3) return clamp(b.heat + (p.r - 0.5) * 0.5, 0, 1);
      return 0;
    };
    for (const p of sp_) {
      p.br = brownOf(p, p.b);
      p.sun = sunThrough(T, p.c[0], p.c[1], p.c[2]);
    }
    if (S.rec) S.rec.sprays = sp_;
    for (const p of sp_) {
      if (p.br > 0.7) continue;
      CUR = [0.4, p.br, p.r, -1 - p.sun];
      burr(m, T, p, 4, 2, 1, cheap ? 0.7 : 0.64, p.st.L * 1.2, { ...B0, aoIn: 0.55, aoOut: 1.15 });
    }
    RS = S.seed * 31 + 7;
    fr();
    const L0 = Math.max(0.029, 0.28 / H);
    const nS = Math.floor((budget * 0.12) / 2),
      s0 = m.ni;
    for (let i = 0; i < nS; i++) {
      const p = sp_[(i * 7919) % sp_.length],
        st = p.st;
      if (p.br > 0.6) continue;
      const an = (fr() - 0.5) * 4.6,
        e = fr() * 1.3 - 0.5,
        a = Math.cos(an),
        b = Math.sin(an),
        rad = 0.55 + fr() * 0.35;
      const x = p.c[0] + (p.F[0] * a * p.rf + p.S[0] * b * p.rs + p.U[0] * e * p.ru) * rad,
        y = p.c[1] + (p.F[1] * a * p.rf + p.S[1] * b * p.rs + p.U[1] * e * p.ru) * rad,
        z = p.c[2] + (p.F[2] * a * p.rf + p.S[2] * b * p.rs + p.U[2] * e * p.ru) * rad;
      const d = norm([
        p.F[0] * (a + st.fwd) + p.S[0] * b + (fr() - 0.5) * st.jit,
        p.F[1] * (a + st.fwd) + st.up + e * 0.4 + (fr() - 0.5) * st.jit * 2,
        p.F[2] * (a + st.fwd) + p.S[2] * b + (fr() - 0.5) * st.jit,
      ]);
      const h = fr(),
        L = st.L * (1.0 + 1.2 * h),
        W = st.R * (0.6 + 0.45 * fr());
      CUR = [0, p.br, fr(), p.sun];
      for (let k = 0; k < 2; k++) {
        const n0 = m.nv;
        needle(
          m,
          x,
          y,
          z,
          d[0],
          d[1],
          d[2],
          L,
          W,
          p.gn[0] + d[0] * 0.4,
          p.gn[1] + d[1] * 0.4,
          p.gn[2] + d[2] * 0.4,
          p.ao * 0.75,
          p.ao * 1.15,
          p.r + (h - 0.5) * 0.3,
          h * 6 + k * 1.57,
        );
        for (let j = 1; j < 3; j++) {
          YS[(n0 + j) * 4] = YS[(n0 + j) * 4 + 1] = YS[(n0 + j) * 4 + 2] = 0;
        }
      }
    }
    if (!cheap) {
      for (let i = s0; i < m.ni; i++) m.only.push(m.I[i]);
      m.ni = s0;
    }
    const nT = Math.floor((budget * (0.83 - share)) / K);
    const per = nT / sp_.length;
    let accT = 0.5;
    for (const p of sp_)
      for (accT += per; accT >= 1; accT--) {
        const b = p.b,
          i = (p.k = (p.k || 0) + 1),
          u = Math.min(1, (i - 0.5) / per);
        const an = ((i * 2.4 + p.r * 6 + (fr() - 0.5) * 0.5) % 4.6) - 2.3,
          e = mix(0.9, -0.45, u) + (fr() - 0.5) * 0.2,
          a = Math.cos(an),
          s = Math.sin(an),
          rr = 0.6 + fr() * 0.35;
        const q = [0, 1, 2].map((j) => p.c[j] + (p.F[j] * a * p.rf + p.S[j] * s * p.rs + p.U[j] * e * p.ru) * rr);
        let br = p.br;
        const bt = b ? b.t : 0.5,
          inner = a < -0.2 || e < -0.15;
        if (br < 0.3 && !b?.top && inner && fr() < 0.14 * (1.2 - bt)) br = 0.75 + 0.25 * fr();
        const dead = br > 0.6,
          old = !dead && fr() < 0.16 * (1.3 - bt);
        const lift = dead ? -0.1 + fr() * 0.5 : p.st.up + e * 0.45 + (fr() - 0.5) * 0.7;
        const ax = norm([
          p.F[0] * (a + 0.9) + p.S[0] * s + (fr() - 0.5) * 0.5,
          p.F[1] * (a + 0.9) + lift,
          p.F[2] * (a + 0.9) + p.S[2] * s + (fr() - 0.5) * 0.5,
        ]);
        const ao = mix(p.aob, p.ao, clamp(e * 0.8 + 0.55, 0, 1)) * (0.8 + 0.3 * fr());
        const tone = clamp(mix(p.r, b ? b.tone : 0.5, 0.5) + (fr() - 0.5) * 0.25, 0, 1);
        tuft(
          m,
          mad(q, ax, -L0 * 0.35),
          ax,
          L0 * (0.8 + 0.5 * fr()) * (cheap ? 1.15 : 1),
          [p.gn[0] + ax[0] * 0.4, p.gn[1] + ax[1] * 0.4, p.gn[2] + ax[2] * 0.4],
          ao,
          tone,
          br,
          p.sun,
          dead ? Math.max(6, K - 8) : K,
          dead ? 0.8 : 0,
          old,
          !cheap,
        );
        nTuft++;
      }
    for (const b of T.boughs) {
      if (!b.l || b.flag) continue;
      const n = Math.floor(b.l.len * (cheap ? 4 : 7) * (1.3 - b.t) * R.r(0.2, 1.5));
      for (let i = 0; i < n; i++) {
        const t = R.r(0.35, 0.75),
          q = along(b.l, t),
          ao = T.aoMap(T.field.open(q[0], q[1], q[2])),
          tn = R();
        CUR = [0, 1, R(), sunThrough(T, q[0], q[1], q[2])];
        const ax = T.axis(q[1]),
          out = norm([q[0] - ax[0], 0.3, q[2] - ax[2]]);
        for (let k = 0; k < 9; k++) {
          const d = norm([R.s(0.7), -1, R.s(0.7)]);
          needle(
            m,
            q[0] + R.s(0.01),
            q[1],
            q[2] + R.s(0.01),
            d[0],
            d[1],
            d[2],
            L0 * R.r(0.4, 0.8),
            L0 * 0.05,
            out[0],
            out[1],
            out[2],
            ao * 0.8,
            ao,
            tn,
            k,
          );
        }
      }
      const pc = S.crop * 1.4 * sstep(0.25, 0.7, b.t) * (0.4 + 0.8 * Math.max(0, Math.cos(b.a - S.sunA)));
      if (R() < pc) {
        const n2 = 1 + Math.floor(R() * 3),
          age = R(),
          t = R.r(0.8, 0.92),
          q = along(b.l, t),
          tg = tanAt(b.l, t),
          ao = Math.max(0.45, T.aoMap(T.field.open(q[0], q[1], q[2]))),
          sun = sunThrough(T, q[0], q[1], q[2]);
        for (let k = 0; k < n2; k++) {
          const d = norm(add(mul(rotY(tg, (k - (n2 - 1) / 2) * 1.4), 0.8), [0, -1, 0]));
          coneAt(m, mad(q, d, 0.01), d, R.r(0.14, 0.19) / H, age, ao, sun, cheap);
          nCone++;
        }
        CURY = ZERO;
      }
    }
  }
  const memo = new Map();
  const nv = m.nv,
    P = m.P.slice(0, nv * 3),
    N = m.N.slice(0, nv * 3),
    A = m.A.slice(0, nv * 4),
    X = XS.slice(0, nv * 4),
    Y = YS.slice(0, nv * 4);
  let top = 0,
    rad_ = 0;
  for (let i = 0; i < nv; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    top = Math.max(top, y);
    rad_ = Math.max(rad_, Math.hypot(x, z));
    A[i * 4 + 3] = clamp(y, 0, 1);
    if (A[i * 4 + 1] === 0) {
      const key = ((x * 30) | 0) * 10000 + ((y * 30) | 0) * 100 + ((z * 30) | 0);
      let s = memo.get(key);
      if (s === undefined) {
        s = sunThrough(T, x + N[i * 3] * 0.02, y, z + N[i * 3 + 2] * 0.02);
        memo.set(key, s);
      }
      A[i * 4 + 3] = s;
    }
  }
  const axis = [];
  for (let k = 0; k <= 10; k++) {
    const a = atY(T.trunk, k / 10);
    axis.push([a[0], a[2]]);
  }
  const I = new Uint32Array(m.ni + m.only.length + m.extra.length);
  I.set(m.I.subarray(0, m.ni));
  I.set(m.only, m.ni);
  I.set(m.extra, m.ni + m.only.length);
  return {
    axis,
    P,
    N,
    A,
    X,
    Y,
    I,
    far: m.ni + m.only.length,
    shared: m.ni,
    nv,
    top,
    radius: rad_,
    woodTris,
    nTuft,
    nCone,
  };
}
export function release() {
  SCR = null;
  XS = null;
  YS = null;
}
