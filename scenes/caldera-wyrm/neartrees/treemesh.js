const TAU = Math.PI * 2;
const BASE_Y = -0.08;
const BUDGET = [16000, 1500, 100];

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

function tubeCost(n, sides, cap) {
  return cap === 'point' ? (n - 2) * sides * 2 + sides : (n - 1) * sides * 2 + (cap === 'snap' ? sides : 0);
}

function tube(m, T, l, sides, maxSeg, thick, minR, cap) {
  const N0 = l.pts.length;
  let idx;
  if (N0 - 1 > maxSeg) {
    idx = [];
    for (let k = 0; k <= maxSeg; k++) idx.push(Math.round((k / maxSeg) * (N0 - 1)));
    if (l.root && maxSeg >= 4) idx[1] = Math.min(idx[1], 2);
  } else idx = l.pts.map((_, i) => i);
  const N = idx.length;
  cap = cap || l.cap;
  if (tubeCost(N, sides, cap) > m.left) return false;
  const comp = sides === 3 ? 1.3 : sides === 4 ? 1.12 : 1.04;
  const P = idx.map((i) => l.pts[i]);
  let d = norm(sub(P[1], P[0]));
  let u = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d));
  const rot = hash(l.id, T.seed) * TAU;
  const pointed = cap === 'point';
  const last = pointed ? N - 1 : N;
  const detail = sides >= 6;
  const flute = detail ? l.flute || 0.08 : 0,
    twist = detail ? l.twist || 0 : 0;
  let prev = -1;
  const ringStart = [];
  for (let k = 0; k < last; k++) {
    d = k === 0 ? d : k === N - 1 ? norm(sub(P[k], P[k - 1])) : norm(sub(P[k + 1], P[k - 1]));
    u = norm(mad(u, d, -dot(u, d)));
    const w = cross(d, u);
    const src = idx[k];
    let R0 = l.rad[src];
    if (l.root && k === 0 && !detail) R0 = l.rad[Math.min(3, N0 - 1)] * 1.1;
    const R = Math.max(R0 * thick, minR) * comp;
    const c = P[k];
    const base = m.nv;
    ringStart.push(base);
    const tt = src / (N0 - 1);
    for (let s = 0; s < sides; s++) {
      const ang = rot + (s / sides) * TAU + twist * tt;
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      let dx = u[0] * ca + w[0] * sa,
        dy = u[1] * ca + w[1] * sa,
        dz = u[2] * ca + w[2] * sa;
      let rr = R,
        ridge = 0.5;
      if (detail) {
        ridge = hash(s, l.id + T.seed * 31);
        rr *= 1 + flute * ((ridge - 0.5) * 2 + (hash(s * 7 + (k >> 1), l.id) - 0.5) * 0.7);
      }
      let x = c[0] + dx * rr,
        y = c[1] + dy * rr,
        z = c[2] + dz * rr;
      if (k === 0 && l.root) {
        x = Math.cos(ang) * rr;
        z = Math.sin(ang) * rr;
        y = BASE_Y;
      }
      let ny = dy;
      if (k === N - 1 && cap === 'snap') {
        const sp = l.splinter || R * 2.5;
        const h = s === 0 ? 1 : (s % 3 === 0 ? 0.7 : 0.1) + hash(s, l.id + 5) * 0.3;
        const o = (h - 0.35) * sp;
        x += d[0] * o;
        y += d[1] * o;
        z += d[2] * o;
        ny += 0.4;
      }
      const ao = T.woodAO(x, y, z, l, tt, s, ridge, dx, dz);
      m.v(x, y, z, dx, ny, dz, ao, 0, l.r);
    }
    if (prev >= 0) {
      const q = P[k - 1],
        cx = (q[0] + c[0]) / 2,
        cy = (q[1] + c[1]) / 2,
        cz = (q[2] + c[2]) / 2;
      for (let s = 0; s < sides; s++) {
        const t = (s + 1) % sides;
        m.t(prev + s, prev + t, base + t, cx, cy, cz);
        m.t(prev + s, base + t, base + s, cx, cy, cz);
      }
    }
    prev = base;
  }
  const e = P[N - 1],
    q = P[N - 2];
  d = norm(sub(e, q));
  if (pointed) {
    const tip = m.v(e[0], e[1], e[2], d[0], d[1], d[2], T.woodAO(e[0], e[1], e[2], l, 1, 0, 0.5, 0, 0), 0, l.r);
    for (let s = 0; s < sides; s++) m.t(prev + s, prev + ((s + 1) % sides), tip, q[0], q[1], q[2]);
  } else if (cap === 'snap') {
    const sp = l.splinter || 0.02;
    const c = mad(e, d, -sp * 0.4);
    const tip = m.v(c[0], c[1], c[2], d[0], d[1], d[2], T.woodAO(e[0], e[1], e[2], l, 1, 0, 0.5, 0, 0) * 0.6, 0, l.r);
    const cc = mad(e, d, -sp - 0.05);
    for (let s = 0; s < sides; s++) m.t(prev + s, prev + ((s + 1) % sides), tip, cc[0], cc[1], cc[2]);
  }
  return true;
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

function spike(m, px, py, pz, dx, dy, dz, L, R, rot, nx, ny, nz, ao0, ao1, rnd) {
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
  const t = m.v(px + dx * L, py + dy * L, pz + dz * L, nx + dx * 0.3, ny + dy * 0.3, nz + dz * 0.3, ao1, 1, rnd);
  const r0 = m.nv;
  for (let i = 0; i < 3; i++) {
    const a = rot + i * 2.0944,
      ca = Math.cos(a),
      sa = Math.sin(a) * 0.7;
    const ox = sx * ca + ux * sa,
      oy = uy * sa,
      oz = sz * ca + uz * sa;
    m.v(px + ox * R, py + oy * R, pz + oz * R, nx + ox * 0.25, ny + oy * 0.25, nz + oz * 0.25, ao0, 1, rnd);
  }
  const cx = px + dx * L * 0.25,
    cy = py + dy * L * 0.25,
    cz = pz + dz * L * 0.25;
  m.t(r0, r0 + 1, t, cx, cy, cz);
  m.t(r0 + 1, r0 + 2, t, cx, cy, cz);
  m.t(r0 + 2, r0, t, cx, cy, cz);
  m.t(r0, r0 + 2, r0 + 1, cx, cy, cz);
}

function fan(m, c, F, S, U, rf, rs, ru, K, jag, droop, seed, nrm, nk, ao, rnd) {
  const cx = c[0],
    cy = c[1],
    cz = c[2],
    n2 = K * 2;
  const top = m.v(
    cx + U[0] * ru,
    cy + U[1] * ru,
    cz + U[2] * ru,
    nrm[0] + U[0] * nk,
    nrm[1] + U[1] * nk,
    nrm[2] + U[2] * nk,
    ao * 1.1,
    1,
    rnd,
  );
  const bot = m.v(
    cx - U[0] * ru * 0.7,
    cy - U[1] * ru * 0.7,
    cz - U[2] * ru * 0.7,
    nrm[0] - U[0] * nk,
    nrm[1] - U[1] * nk,
    nrm[2] - U[2] * nk,
    ao * 0.65,
    1,
    rnd,
  );
  const r0 = m.nv,
    rot = hash(seed, 3) * TAU;
  for (let i = 0; i < n2; i++) {
    const h = hash(seed * 13 + i, 1),
      h2 = hash(seed * 13 + i, 2);
    const a = rot + ((i + (h2 - 0.5) * 0.6) / n2) * TAU;
    const tooth = (i & 1) === 0;
    const k = tooth ? 1 + jag * (h - 0.3) * 0.8 : 1 - jag * (0.6 + 0.5 * h);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const ox = F[0] * ca + S[0] * sa,
      oy = F[1] * ca + S[1] * sa,
      oz = F[2] * ca + S[2] * sa;
    const lift = (tooth ? -droop : droop * 0.3) * ru + (h2 - 0.5) * ru * 0.8 * (0.4 + jag);
    m.v(
      cx + (F[0] * ca * rf + S[0] * sa * rs) * k + U[0] * lift,
      cy + (F[1] * ca * rf + S[1] * sa * rs) * k + U[1] * lift,
      cz + (F[2] * ca * rf + S[2] * sa * rs) * k + U[2] * lift,
      nrm[0] + ox * nk,
      nrm[1] + oy * nk + 0.1,
      nrm[2] + oz * nk,
      ao * (tooth ? 1.05 : 0.85),
      1,
      rnd,
    );
  }
  for (let i = 0; i < n2; i++) {
    const j = r0 + i,
      k = r0 + ((i + 1) % n2);
    m.t(top, j, k, cx, cy, cz);
    m.t(bot, k, j, cx, cy, cz);
  }
}

function cushion(m, c, F, S, U, rf, rs, ru, n, jag, seed, nrm, nk, ao, rnd) {
  const cx = c[0],
    cy = c[1],
    cz = c[2];
  const rot = hash(seed, 3) * TAU;
  const P = (a, b, e, k, la) => {
    const lx = F[0] * a + S[0] * b + U[0] * e,
      ly = F[1] * a + S[1] * b + U[1] * e,
      lz = F[2] * a + S[2] * b + U[2] * e;
    return m.v(
      cx + (F[0] * a * rf + S[0] * b * rs) * k + U[0] * e * ru,
      cy + (F[1] * a * rf + S[1] * b * rs) * k + U[1] * e * ru,
      cz + (F[2] * a * rf + S[2] * b * rs) * k + U[2] * e * ru,
      nrm[0] + lx * nk,
      nrm[1] + ly * nk,
      nrm[2] + lz * nk,
      ao * la,
      1,
      rnd,
    );
  };
  const top = P(0.1, 0, 1, 1, 1.12),
    bot = P(0, 0, -0.75, 1, 0.6);
  const A = m.nv;
  for (let i = 0; i < n; i++) {
    const an = rot + (i / n) * TAU,
      h = hash(seed * 7 + i, 5);
    P(Math.cos(an), Math.sin(an), 0.6 + (h - 0.5) * 0.3, 0.68 + (h - 0.5) * jag, 1.05);
  }
  const B = m.nv;
  for (let i = 0; i < n; i++) {
    const an = rot + ((i + 0.5) / n) * TAU,
      h = hash(seed * 7 + i, 6),
      h2 = hash(seed * 7 + i, 7);
    P(Math.cos(an), Math.sin(an), -0.25 + (h2 - 0.5) * 0.6, 1.05 + (h - 0.4) * jag * 1.6, 0.9);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.t(top, A + i, A + j, cx, cy, cz);
    m.t(A + i, B + i, A + j, cx, cy, cz);
    m.t(A + j, B + i, B + j, cx, cy, cz);
    m.t(bot, B + j, B + i, cx, cy, cz);
  }
}

function foliageWood(T, base) {
  T.woodAO = (x, y, z, l, t, s, ridge) => {
    let o = T.field ? T.field.open(x, y, z) : 1;
    const a = mix(0.3, 1, clamp(o * 1.3, 0, 1));
    return a * base * (0.7 + 0.4 * ridge) * (y < 0.04 ? 0.75 : 1);
  };
}

function foliageMass(T, q, f, s, o) {
  const r = T.r;
  const ff = norm([f[0], f[1] * 0.4 + (o.tilt || 0.08), f[2]]);
  const th = o.thick || 0.45,
    el = o.elong || 1.35;
  const layers = o.layers || 2;
  const rnd = r.r(0.15, 0.85);
  for (let i = 0; i < layers; i++) {
    const k = i === 0 ? 1 : r.r(0.55, 0.8);
    const side = [-ff[2], 0, ff[0]];
    let c = [q[0] + ff[0] * s * 0.2, q[1] + s * th * 0.45, q[2] + ff[2] * s * 0.2];
    if (i > 0)
      c = add(mad(mad(c, side, r.s(s * 0.8)), ff, r.r(-0.7, 0.4) * s), [
        0,
        s * th * (i === 1 ? 1.0 : -0.5 + r() * 1.8) * r.r(0.7, 1.2),
        0,
      ]);
    const g = rotY(ff, r.s(0.5));
    addPad(T, c, [g[0], g[1] + r.s(0.12), g[2]], s * el * k, s * k, s * th * k * (i ? 1.1 : 1), {
      r: clamp(rnd + r.s(0.15), 0, 1),
    });
  }
}

function bough(T, p, d, L, rad, o) {
  const r = T.r;
  const sag = o.sag === undefined ? 0.5 : o.sag,
    lift = o.lift === undefined ? 0.9 : o.lift;
  const pts = grow(r, p, d, L, o.segs || 8, {
    kink: o.kink || 0.3,
    curve: (t) => (t < 0.4 ? -sag : lift),
    home: d,
    homeK: 0.14,
    pull: o.wind,
    pullK: o.windK || 0,
    floor: 0.05,
  });
  const l = makeLimb(T, pts, rad, Math.max(rad * 0.25, 0.0025), o.lvl || 1);
  const pr = o.pad;
  const nsub = o.nsub === undefined ? Math.max(1, Math.round(L / (pr * 1.1))) : o.nsub;
  const start = o.start === undefined ? 0.35 : o.start;
  foliageMass(T, pts[pts.length - 1], tanAt(l, 1), pr * r.r(0.9, 1.15), o);
  for (let i = 0; i < nsub; i++) {
    const t = mix(start, 0.85, (i + r.r(0.2, 0.8)) / nsub);
    const q = along(l, t),
      tg = tanAt(l, t);
    const sg = (i + l.id) % 2 ? 1 : -1;
    const sd = norm(add(rotY(tg, sg * r.r(0.5, 1.2)), [0, r.r(0.0, 0.5), 0]));
    const SL = Math.max(pr * 0.7, L * (1 - t) * r.r(0.5, 0.9) + pr * 0.4);
    const sp = grow(r, q, sd, SL, 3, {
      kink: 0.3,
      curve: (u) => (u < 0.4 ? -0.2 : 0.6),
      pull: o.wind,
      pullK: o.windK || 0,
      floor: 0.04,
    });
    makeLimb(T, sp, Math.max(radAt(l, t) * 0.6, 0.003), 0.002, 2);
    foliageMass(T, sp[3], sd, pr * r.r(0.7, 0.95), {
      ...o,
      layers: Math.max(1, (o.layers || 2) - 1 + (r() < 0.4 ? 1 : 0)),
    });
    if (o.fill && r() < o.fill) foliageMass(T, along(l, Math.min(0.95, t + 0.08)), tg, pr * 0.75, { ...o, layers: 1 });
  }
  return l;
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

function shelf(T, c, f, rx, rz, ry, o = {}) {
  const r = T.r;
  const F = norm([f[0], 0, f[2]]),
    S = [-F[2], 0, F[0]];
  const ps = o.ps || 0.06;
  const n = Math.max(5, Math.round(((rx * rz) / (ps * ps)) * (o.dens || 1.2) * (0.7 + ry * 8)));
  const ph = r() * TAU,
    ph2 = r() * TAU,
    base = r.r(0.2, 0.8);
  const tilt = o.tilt || 0;
  for (let i = 0; i < n; i++) {
    const an = ph + i * 2.4 + r.s(0.3);
    const rad = Math.sqrt((i + 0.3) / n);
    const lobe = 0.95 + 0.18 * Math.sin(an * 3 + ph) + 0.1 * Math.sin(an * 5 + ph2);
    const a = Math.cos(an) * rad * lobe,
      b = Math.sin(an) * rad * lobe;
    const dome = (1 - rad * rad) * ry;
    const e = (dome + ry * 0.3) * r.r(-0.5, 1.0) + a * rx * tilt;
    const q = [c[0] + F[0] * a * rx + S[0] * b * rz, c[1] + e, c[2] + F[2] * a * rx + S[2] * b * rz];
    const fw = a + (o.fwd === undefined ? 0.5 : o.fwd);
    const d = [F[0] * fw + S[0] * b, tilt + (o.rise || 0.1) + r.s(0.15) - rad * (o.droop || 0.1), F[2] * fw + S[2] * b];
    const s = ps * r.r(0.75, 1.25) * (1.1 - rad * 0.25);
    addPad(T, q, d, s * (o.el || 1.3), s, s * (o.th || 0.55), { r: clamp(base + r.s(0.2), 0, 1) });
  }
}

function carry(T, p, c, rx, rz, ry, rad, o = {}) {
  const r = T.r;
  const end = [c[0], c[1] - ry * 0.1, c[2]];
  const dv = sub(end, p),
    L = len(dv);
  const hd = norm([dv[0], 0, dv[2]]),
    sd = [-hd[2], 0, hd[0]];
  if (L > 0.04) {
    const sag = (o.sag === undefined ? 0.14 : o.sag) * L;
    const k1 = r.s(0.14) * L,
      k2 = r.s(0.12) * L,
      k3 = r.s(0.06) * L;
    const cp = [
      p,
      add(mad(lerp3(p, end, 0.3), sd, k1), [0, -sag, 0]),
      add(mad(lerp3(p, end, 0.6), sd, k2), [0, -sag * 0.7 + k3, 0]),
      add(lerp3(p, end, 0.85), [0, -k3 * 0.5, 0]),
      mad(end, hd, rx * 0.5),
    ];
    const pts = spline(cp, 10).map((q, i) => (i ? add(q, [r.s(0.004), r.s(0.004), r.s(0.004)]) : q));
    const l = makeLimb(T, pts, rad, Math.max(rad * 0.25, 0.003), 1, { x: { flute: 0.15 } });
    const nf = o.forks || 2;
    for (let i = 0; i < nf; i++) {
      const t = 0.45 + (0.4 * i) / nf;
      const q = along(l, t);
      const an = (i % 2 ? 1 : -1) * r.r(0.6, 1.6);
      const fd = rotY(hd, an);
      const tgt = [c[0] + fd[0] * rx * 0.6, c[1] + ry * 0.1, c[2] + fd[2] * rz * 0.6];
      const mid = add(lerp3(q, tgt, 0.5), [r.s(0.01), -0.012, r.s(0.01)]);
      makeLimb(T, spline([q, mid, tgt], 4), Math.max(radAt(l, t) * 0.6, 0.0035), 0.002, 2);
    }
  }
  shelf(T, c, L > 0.04 && Math.hypot(dv[0], dv[2]) > 0.03 ? hd : dirA(r() * TAU, 0), rx, rz, ry, o);
}

function pines() {
  const out = [];
  const on = (T, tr, y, dx, dy, dz, rx, rz, ry, o, k = 0.6) => {
    const p = atY(tr, y);
    carry(
      T,
      p,
      [p[0] + dx * 0.92, y + dy, p[2] + dz * 0.92],
      rx * 1.08,
      rz * 1.1,
      ry * 1.35,
      radAt(tr, tAtY(tr, y)) * k,
      o,
    );
  };
  out.push(
    heroPine(11, {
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
      r1: 0.004,
      taper: 1.15,
      build(T, tr, r) {
        on(T, tr, 0.35, 0.19, 0.05, 0.04, 0.12, 0.1, 0.06, { tilt: -0.08 });
        on(T, tr, 0.47, -0.12, 0.07, -0.06, 0.12, 0.11, 0.075);
        on(T, tr, 0.5, 0.05, 0.07, 0.13, 0.11, 0.1, 0.07);
        on(T, tr, 0.55, 0.14, 0.08, -0.05, 0.14, 0.12, 0.085);
        on(T, tr, 0.63, -0.1, 0.08, 0.08, 0.12, 0.11, 0.075);
        on(T, tr, 0.68, 0.0, 0.07, -0.12, 0.11, 0.1, 0.07);
        on(T, tr, 0.74, 0.09, 0.07, 0.05, 0.11, 0.1, 0.07);
        on(T, tr, 0.82, -0.04, 0.06, 0.0, 0.08, 0.08, 0.06, { ps: 0.045 });
        deadLimb(T, atY(tr, 0.3), dirA(3.3, 0.0), 0.17, 0.011);
        deadLimb(T, atY(tr, 0.42), dirA(3.0, 0.2), 0.08, 0.012, { broken: true });
        deadLimb(T, atY(tr, 0.91), dirA(3.0, 0.7), 0.1, 0.006, { forks: 2, curve: 0.4 });
        deadLimb(T, atY(tr, 0.22), dirA(0.6, 0.1), 0.06, 0.009, { broken: true, lvl: 2 });
      },
    }),
  );
  out.push(
    heroPine(23, {
      cp: [
        [0, 0, 0],
        [0.0, 0.12, 0],
        [0.03, 0.27, 0.01],
        [0.09, 0.42, 0],
        [0.12, 0.58, -0.02],
        [0.17, 0.72, 0],
        [0.26, 0.84, 0.02],
        [0.34, 0.9, 0.02],
      ],
      r0: 0.032,
      r1: 0.006,
      taper: 1.0,
      twist: 5,
      gnarl: 0.006,
      style: { up: 0.25, fwd: 0.9, L: 0.024 },
      build(T, tr, r) {
        const W = { fwd: 1.2, el: 1.5, th: 0.48, tilt: -0.05, sag: 0.12 };
        on(T, tr, 0.33, 0.2, 0.03, 0.03, 0.15, 0.1, 0.055, W);
        on(T, tr, 0.43, 0.13, 0.05, -0.12, 0.13, 0.1, 0.06, W);
        on(T, tr, 0.48, 0.21, 0.05, 0.07, 0.17, 0.11, 0.065, W);
        on(T, tr, 0.58, 0.1, 0.06, 0.13, 0.12, 0.1, 0.06, W);
        on(T, tr, 0.62, 0.18, 0.06, -0.06, 0.16, 0.11, 0.07, W);
        on(T, tr, 0.72, 0.12, 0.06, 0.05, 0.15, 0.11, 0.065, W);
        on(T, tr, 0.82, 0.1, 0.06, -0.01, 0.13, 0.09, 0.055, W);
        deadLimb(T, atY(tr, 0.4), dirA(3.1, 0.2), 0.1, 0.012, { broken: true });
        deadLimb(T, atY(tr, 0.58), dirA(3.3, 0.5), 0.14, 0.01, { curve: 0.2 });
        deadLimb(T, atY(tr, 0.7), dirA(2.9, 0.7), 0.08, 0.008, { broken: true });
        deadLimb(T, atY(tr, 0.25), dirA(2.9, 0), 0.08, 0.01, { broken: true });
      },
    }),
  );
  out.push(
    heroPine(37, {
      cp: [
        [0, 0, 0],
        [-0.01, 0.12, 0],
        [0.015, 0.25, 0.01],
        [-0.02, 0.4, 0],
        [-0.08, 0.55, 0.02],
        [-0.09, 0.7, 0],
        [-0.06, 0.86, -0.01],
      ],
      r0: 0.036,
      r1: 0.006,
      taper: 0.8,
      twist: 4,
      gnarl: 0.006,
      build(T, tr, r) {
        const f0 = atY(tr, 0.28);
        const lead = makeLimb(
          T,
          spline(
            [
              f0,
              add(f0, [0.06, 0.08, 0.02]),
              add(f0, [0.13, 0.18, 0.03]),
              add(f0, [0.13, 0.32, 0.0]),
              add(f0, [0.19, 0.44, 0.01]),
            ],
            10,
          ),
          0.021,
          0.005,
          1,
          { x: { leader: true, flute: 0.2, twist: 3 } },
        );
        on(T, tr, 0.42, -0.17, 0.06, 0.03, 0.13, 0.11, 0.07, { tilt: -0.05 });
        on(T, tr, 0.52, -0.06, 0.07, 0.14, 0.12, 0.11, 0.07);
        on(T, tr, 0.58, -0.08, 0.07, -0.13, 0.12, 0.11, 0.075);
        on(T, tr, 0.64, -0.13, 0.08, 0.02, 0.13, 0.12, 0.08);
        on(T, tr, 0.74, 0.07, 0.08, 0.06, 0.12, 0.11, 0.075);
        on(T, tr, 0.8, -0.04, 0.07, -0.03, 0.11, 0.1, 0.07);
        on(T, lead, 0.43, 0.16, 0.05, -0.03, 0.13, 0.11, 0.07, { tilt: -0.08 });
        on(T, lead, 0.52, 0.06, 0.07, 0.13, 0.11, 0.1, 0.07);
        on(T, lead, 0.58, 0.1, 0.07, -0.1, 0.11, 0.1, 0.07);
        on(T, lead, 0.65, 0.05, 0.08, 0.02, 0.13, 0.12, 0.08);
        deadLimb(T, atY(tr, 0.38), dirA(0.9, 1.6), 0.16, 0.012, { broken: true, curve: 0, kink: 0.2 });
        deadLimb(T, atY(tr, 0.35), dirA(3.4, -0.1), 0.18, 0.011);
        deadLimb(T, along(lead, 0.2), dirA(-0.3, -0.2), 0.09, 0.01, { broken: true });
      },
    }),
  );
  const young = (seed, o) =>
    heroPine(seed, {
      cp: o.cp,
      r0: o.r0,
      r1: 0.003,
      taper: 1.0,
      gnarl: 0.003,
      twist: 1.5,
      style: { L: 0.022, R: 0.0075, up: 0.5, fwd: 0.6 },
      build(T, tr, r) {
        let a = r() * TAU;
        const nw = o.whorls;
        for (let w = 0; w < nw; w++) {
          const t = w / (nw - 1);
          const y = mix(o.y0, 0.9, t) + r.s(0.015);
          const nb = t > 0.75 ? 3 : 4;
          const wl = o.width * (Math.pow(1 - t, 0.85) * (t < 0.15 ? 0.75 + t * 1.6 : 1)) + 0.025;
          a += r.r(0.6, 1.4);
          for (let k = 0; k < nb; k++) {
            a += TAU / nb + r.s(0.45);
            if (r() < o.skip) continue;
            const asym = 1 + o.asym * Math.cos(a - o.asymA);
            const L = wl * r.r(0.7, 1.2) * asym;
            const pad = mix(0.058, 0.036, t);
            bough(T, atY(tr, y + r.s(0.012)), dirA(a, mix(0.0, 0.7, t)), L, mix(0.009, 0.004, t), {
              pad,
              thick: 0.46,
              sag: mix(0.6, 0.1, t),
              lift: 0.9,
              fill: 0.8,
              kink: 0.2,
              segs: 5,
              start: 0.25,
              layers: t < 0.7 ? 2 : 1,
              nsub: L > 0.13 ? 2 : L > 0.07 ? 1 : 0,
              tilt: 0.2,
              lvl: t < 0.4 ? 1 : 2,
            });
          }
        }
        for (let w = 1; w < nw; w++) {
          const t = w / (nw - 1),
            s = o.width * (1 - t) * 0.3 + 0.025;
          if (r() < 0.8)
            addPad(T, atY(tr, mix(o.y0, 0.9, t) + 0.02), dirA(r() * TAU, 0.3), s * 1.3, s * 1.1, s * 0.9, {
              keep: t > 0.6,
            });
        }
        const tp = atY(tr, 0.93);
        addPad(T, [tp[0], 0.94, tp[2]], [0.05, 1, 0], 0.055, 0.026, 0.026, {
          keep: true,
          st: { ...T.style, up: 0.8, L: 0.02 },
        });
        addPad(T, [tp[0], 0.89, tp[2]], dirA(1, 0.4), 0.045, 0.045, 0.03, { keep: true });
        for (let i = 0; i < o.dead; i++)
          deadLimb(T, atY(tr, r.r(0.08, o.y0 + 0.04)), dirA(r() * TAU, -0.1), r.r(0.07, 0.13), 0.006, {
            forks: 2,
            lvl: 2,
          });
      },
    });
  out.push(
    young(41, {
      cp: [
        [0, 0, 0],
        [0.005, 0.3, 0],
        [-0.012, 0.6, 0.01],
        [0.01, 0.96, 0],
      ],
      r0: 0.022,
      whorls: 11,
      y0: 0.15,
      width: 0.19,
      skip: 0.12,
      asym: 0.2,
      asymA: 0.5,
      dead: 3,
    }),
  );
  out.push(
    young(59, {
      cp: [
        [0, 0, 0],
        [0, 0.25, 0],
        [0.02, 0.5, 0],
        [0.05, 0.75, 0.01],
        [0.1, 0.96, 0.01],
      ],
      r0: 0.021,
      whorls: 12,
      y0: 0.24,
      width: 0.15,
      skip: 0.22,
      asym: 0.4,
      asymA: 0,
      dead: 5,
    }),
  );
  out.push(
    young(67, {
      cp: [
        [0, 0, 0],
        [-0.004, 0.3, 0.004],
        [0.008, 0.62, 0],
        [0.0, 0.96, -0.005],
      ],
      r0: 0.024,
      whorls: 10,
      y0: 0.2,
      width: 0.19,
      skip: 0.16,
      asym: 0.25,
      asymA: 2.0,
      dead: 4,
    }),
  );
  out.push(
    young(83, {
      cp: [
        [0, 0, 0],
        [0.006, 0.3, 0],
        [0.0, 0.6, -0.01],
        [-0.015, 0.96, 0],
      ],
      r0: 0.024,
      whorls: 10,
      y0: 0.1,
      width: 0.21,
      skip: 0.1,
      asym: 0.25,
      asymA: 4.0,
      dead: 2,
    }),
  );
  return out;
}

function snagLimb(T, p, d, L, rad, lvl, o) {
  const r = T.r;
  const droop = o.droop;
  const broken = o.broken;
  const curve = droop ? (t) => (t < 0.65 ? -0.7 : 0.35) : (t) => (t < 0.35 ? -0.35 : 0.7);
  const pts = grow(r, p, d, L, lvl === 1 ? 8 : lvl === 2 ? 5 : 3, {
    kink: o.kink || 0.26,
    curve,
    home: d,
    homeK: 0.16,
    floor: 0.05,
  });
  const l = makeLimb(T, pts, rad, broken ? rad * 0.55 : Math.max(rad * 0.2, 0.0022), lvl, {
    cap: broken ? 'snap' : 'point',
    r: r.r(o.rlo || 0.3, o.rhi || 1),
    x: { splinter: rad * 2.2, char: o.char },
  });
  if (lvl >= 3) return l;
  const nf = broken ? (r() < 0.4 ? 1 : 0) : lvl === 1 ? Math.round(L * 13) + 1 : L > 0.08 ? 3 : L > 0.05 ? 2 : 1;
  for (let i = 0; i < nf; i++) {
    const t = mix(0.25, 0.85, (i + r.r(0.1, 0.9)) / nf);
    const tg = tanAt(l, t);
    const sg = (i + l.id) % 2 ? 1 : -1;
    const fd = norm(add(rotY(tg, sg * r.r(0.45, 1.1)), [0, droop ? r.r(-0.5, 0.4) : r.r(-0.1, 0.7), 0]));
    const FL = L * mix(0.6, 0.3, t) * r.r(0.7, 1.3);
    snagLimb(T, along(l, t), fd, FL, Math.max(radAt(l, t) * 0.7, 0.003), lvl + 1, {
      ...o,
      droop: r() < (droop ? 0.6 : 0.2),
      broken: r() < 0.15,
    });
  }
  return l;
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

function snag(seed, o) {
  const T = newTree('snag', seed);
  const r = T.r;
  const tr = trunk(T, o.cp, o.r0, o.r1, {
    n: 26,
    gnarl: 0.005,
    flare: 1.8,
    twist: o.twist,
    flute: 0.35,
    burl: 0.08,
    taper: o.taper || 1.1,
    cap: 'snap',
    splinter: o.splinter,
    r: o.tr,
  });
  tr.char = o.char;
  roots(T, 6, o.r0, 0.05);
  splinters(T, tr, o.shards, o.shardLen);
  const top = o.cp[o.cp.length - 1][1];
  let a = o.a0;
  for (let k = 0; k < o.nb; k++) {
    const t = (k + r.r(0, 0.9)) / o.nb;
    const y = mix(o.y0, top - 0.06, t);
    a += 2.4 + r.s(0.7);
    const broken = r() < o.broken;
    const droop = r() < mix(o.droop, 0.15, t);
    let L =
      o.len * mix(1, o.shrink, Math.pow(t, 1.2)) * r.r(0.65, 1.25) * (1 + (o.asym || 0) * Math.cos(a - (o.asymA || 0)));
    if (t < 0.12) L *= 0.7;
    if (broken) L *= r.r(0.3, 0.6);
    const up = droop ? r.r(-0.1, 0.2) : mix(0.05, 0.6, t) + r.s(0.2);
    const rad = Math.min(radAt(tr, tAtY(tr, y)) * 0.6, mix(0.016, 0.01, t)) * r.r(0.8, 1.2);
    snagLimb(T, atY(tr, y), dirA(a, up), L, Math.max(rad, 0.007), 1, {
      droop,
      broken,
      char: o.char * (1.1 - t * 0.5),
      rlo: o.char > 0.5 ? 0 : 0.4,
      rhi: o.char > 0.5 ? 0.5 : 1,
    });
  }
  for (let k = 0; k < 6; k++) {
    const y = r.r(0.12, top - 0.1);
    makeLimb(T, grow(r, atY(tr, y), dirA(r() * TAU, r.s(0.3)), r.r(0.04, 0.08), 2, { kink: 0.2 }), 0.009, 0.006, 2, {
      cap: 'snap',
      x: { splinter: 0.015, char: o.char },
    });
  }
  if (o.extra) o.extra(T, tr, r);
  const ph = r() * 10;
  T.woodAO = (x, y, z, l, t, s, ridge) => {
    const ch = l.char === undefined ? o.char : l.char;
    const streak = 0.5 + 0.5 * Math.sin(s * 1.9 + y * 9 + ph) * Math.cos(y * 5 + s * 0.7);
    let c =
      l.lvl === 0
        ? ch * (1.3 - y * 1.1) + (streak - 0.5) * 0.6
        : ch * (1.15 - t * 0.5 - (l.lvl - 1) * 0.15) + (streak - 0.5) * 0.4;
    if (l.splinterShard) c = 0;
    if (l.rootlet) c = ch + 0.3;
    c = sstep(0.35, 0.65, c);
    const base = l.lvl === 0 ? 0.95 : mix(0.75, 1, t);
    return base * (0.75 + 0.35 * ridge) * mix(1, 0.22, c);
  };
  return T;
}

function snags() {
  return [
    snag(61, {
      cp: [
        [0, 0, 0],
        [0.01, 0.2, 0],
        [-0.015, 0.4, 0.01],
        [0.01, 0.6, -0.01],
        [0.0, 0.78, 0.01],
        [0.03, 0.9, 0],
      ],
      r0: 0.033,
      r1: 0.011,
      twist: 5,
      splinter: 0.06,
      shards: 5,
      shardLen: 0.11,
      tr: 0.8,
      char: 0.5,
      a0: 0.3,
      nb: 20,
      y0: 0.25,
      len: 0.26,
      shrink: 0.45,
      droop: 0.5,
      broken: 0.5,
    }),
    snag(73, {
      cp: [
        [0, 0, 0],
        [0.04, 0.18, 0.01],
        [0.12, 0.36, -0.01],
        [0.16, 0.55, 0.03],
        [0.25, 0.72, 0.02],
        [0.28, 0.86, 0.05],
      ],
      r0: 0.034,
      r1: 0.012,
      twist: 7,
      splinter: 0.06,
      shards: 5,
      shardLen: 0.1,
      tr: 0.6,
      char: 0.62,
      a0: 2.6,
      nb: 18,
      y0: 0.25,
      len: 0.32,
      shrink: 0.5,
      droop: 0.55,
      broken: 0.3,
      asym: 0.25,
      asymA: 3.1,
    }),
    snag(89, {
      cp: [
        [0, 0, 0],
        [-0.01, 0.2, 0.01],
        [0.015, 0.4, 0],
        [-0.01, 0.6, -0.01],
        [-0.03, 0.74, 0],
      ],
      r0: 0.04,
      r1: 0.024,
      taper: 1,
      twist: 4,
      splinter: 0.1,
      shards: 8,
      shardLen: 0.2,
      tr: 0.15,
      char: 0.95,
      a0: 0.1,
      nb: 15,
      y0: 0.22,
      len: 0.34,
      shrink: 0.8,
      droop: 0.5,
      broken: 0.35,
      extra(T, tr, r) {
        snagLimb(T, atY(tr, 0.55), dirA(0.3, 1.1), 0.36, 0.016, 1, {
          droop: false,
          broken: false,
          char: 0.5,
          kink: 0.25,
        });
      },
    }),
  ];
}

function juniper(seed, o) {
  const T = newTree('shrub', seed);
  const r = T.r;
  T.style = { L: 0.065, R: 0.022, up: 0.3, fwd: 0.7, jit: 0.5, ...o.style };
  T.upK = 0.45;
  T.yK = 1.0;
  T.fringe = 0.3;
  const st = makeLimb(
    T,
    [
      [0, BASE_Y, 0],
      [0, 0.08, 0],
      [0.02, 0.3, 0],
    ],
    0.07,
    0.04,
    0,
    { x: { root: true, flute: 0.25, twist: 3 } },
  );
  T.trunk = st;
  let a = r() * TAU;
  const sh = { ps: 0.17, el: 1.3, th: 0.6, dens: 1.0, fwd: 0.8, rise: 0.12 };
  for (let k = 0; k < o.lobes; k++) {
    a += 2.4 + r.s(0.4);
    const f = k / (o.lobes - 1);
    const dist = mix(0.08, o.W, Math.sqrt(f)) * r.r(0.85, 1.15);
    const h = mix(o.H, 0.1, Math.pow(f, 1.0)) * r.r(0.8, 1.15);
    const d = [Math.cos(a), 0, Math.sin(a)];
    const q = [d[0] * dist + (o.wind || 0) * h, h, d[2] * dist];
    const p0 = [d[0] * 0.04, 0.0, d[2] * 0.04];
    makeLimb(T, spline([p0, [q[0] * 0.5 + r.s(0.06), h * 0.6, q[2] * 0.5 + r.s(0.06)], q], 5), 0.035, 0.012, 1);
    const s = o.pad * r.r(0.8, 1.2);
    shelf(T, q, d, s * 1.1, s, s * o.thick, { ...sh, tilt: -0.15 * f });
    if (f > 0.2) shelf(T, [q[0] * 0.85, Math.min(0.12, h * 0.5), q[2] * 0.85], d, s, s, s * 0.5, { ...sh, dens: 0.7 });
  }
  addPad(T, [0, o.H * 0.4, 0], [1, 0, 0], o.W * 0.7, o.W * 0.7, o.H * 0.5);
  for (let k = 0; k < o.dead; k++) {
    const an = r() * TAU,
      d = dirA(an, r.r(0.6, 1.4));
    const pts = grow(r, [0, 0.15, 0], d, r.r(0.7, 0.9), 6, {
      kink: 0.4,
      curve: (t) => (t < 0.5 ? 0.2 : -0.6),
      home: d,
      floor: 0.05,
    });
    const l = makeLimb(T, pts, 0.022, 0.006, 1, { x: { dead: true } });
    for (let i = 0; i < 3; i++) {
      const t = r.r(0.6, 0.92);
      makeLimb(
        T,
        grow(r, along(l, t), norm(add(rotY(tanAt(l, t), r.s(1.1)), [0, 0.4, 0])), r.r(0.12, 0.25), 3, {
          kink: 0.45,
          curve: () => 0.3,
        }),
        0.011,
        0.005,
        2,
        { x: { dead: true } },
      );
    }
  }
  foliageWood(T, 0.9);
  return T;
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
  };
}

const G = 32,
  grid = new Uint8Array(G * G),
  PX = new Float32Array(60000),
  PY = new Float32Array(60000);
function coverage(m, i0, v0, T, stride) {
  const P = m.P,
    I = m.I;
  const ext = Math.max(T.hi[1], T.hi[0] - T.lo[0], T.hi[2] - T.lo[2]) * 1.2,
    sc = G / ext;
  const ox = (T.hi[0] + T.lo[0]) / 2,
    oz = (T.hi[2] + T.lo[2]) / 2;
  let total = 0;
  for (let i = v0; i < m.nv; i++) PY[i] = P[i * 3 + 1] * sc;
  for (let v = 0; v < 2; v++) {
    grid.fill(0);
    const ca = (v ? 0.34 : 0.94) * sc,
      sa = (v ? 0.94 : 0.34) * sc;
    for (let i = v0; i < m.nv; i++) PX[i] = (P[i * 3] - ox) * ca + (P[i * 3 + 2] - oz) * sa + G / 2;
    for (let t = i0; t < m.ni; t += stride) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      const ax = PX[a],
        bx = PX[b],
        cx = PX[c];
      let lo = ax < bx ? ax : bx;
      if (cx < lo) lo = cx;
      let hi = ax > bx ? ax : bx;
      if (cx > hi) hi = cx;
      let x0 = Math.ceil(lo - 0.5),
        x1 = Math.floor(hi - 0.5);
      if (x1 < x0) continue;
      const ay = PY[a],
        by = PY[b],
        cy = PY[c];
      lo = ay < by ? ay : by;
      if (cy < lo) lo = cy;
      hi = ay > by ? ay : by;
      if (cy > hi) hi = cy;
      let y0 = Math.ceil(lo - 0.5),
        y1 = Math.floor(hi - 0.5);
      if (y1 < y0) continue;
      if (x0 < 0) x0 = 0;
      if (y0 < 0) y0 = 0;
      if (x1 >= G) x1 = G - 1;
      if (y1 >= G) y1 = G - 1;
      const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (ar === 0) continue;
      const sg = ar > 0 ? 1 : -1;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const o = y * G + x;
          if (grid[o]) continue;
          const X = x + 0.5,
            Y = y + 0.5;
          if (((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) * sg < 0) continue;
          if (((cx - bx) * (Y - by) - (cy - by) * (X - bx)) * sg < 0) continue;
          if (((ax - cx) * (Y - cy) - (ay - cy) * (X - cx)) * sg < 0) continue;
          grid[o] = 1;
          total++;
        }
    }
  }
  return total;
}

function woodOrder(T) {
  if (!T.order)
    T.order = T.limbs
      .slice()
      .sort((a, b) => a.lvl - b.lvl || (b.leader ? 1 : 0) - (a.leader ? 1 : 0) || b.rad[0] * b.len - a.rad[0] * a.len);
  return T.order;
}

function buildSnag(T, lod) {
  const m = new Mesh(BUDGET[lod]);
  for (const l of woodOrder(T)) {
    if (lod === 0) {
      if (l.lvl === 0) tube(m, T, l, 12, 28, 1, 0.004);
      else if (l.lvl === 1) tube(m, T, l, 5, 8, 1, 0.004);
      else if (l.lvl === 2) tube(m, T, l, 4, 5, 1, 0.0032);
      else tube(m, T, l, 3, 3, 1, 0.0026, 'point');
    } else if (lod === 1) {
      if (l.lvl === 0) tube(m, T, l, 6, 8, 1.05, 0.006);
      else if (l.lvl === 1) tube(m, T, l, 3, 4, 1.15, 0.006, 'point');
      else if (l.lvl === 2) tube(m, T, l, 3, 2, 1.2, 0.005, 'point');
      else tube(m, T, l, 3, 1, 1.3, 0.005, 'point');
    } else {
      if (l.lvl === 0) tube(m, T, l, 4, 3, 1.15, 0.01, 'point');
      else if (l.lvl <= 2 && !l.rootlet) tube(m, T, l, 3, l.len > 0.25 ? 2 : 1, 1.9, 0.016, 'point');
    }
  }
  return m;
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
      });
    }
  }
  return out;
}

const B0 = { pk: 0.6, nk: 0.3, lump: 0.4, aoIn: 0.55, aoOut: 1.15, under: false };
const B1 = { pk: 0.5, nk: 0.2, lump: 0.3, aoIn: 0.75, aoOut: 1.08, under: false, salt: 77 };

function buildTree(T, lod) {
  const m = new Mesh(T.stand && lod === 1 ? 480 : BUDGET[lod]);
  const shrub = T.kind === 'shrub',
    k = shrub ? 3 : 1;
  const order = woodOrder(T);
  const woodCap =
    lod === 0
      ? T.stand
        ? 500
        : shrub
          ? 900
          : T.tiered
            ? 1300
            : 2000
      : lod === 1
        ? T.stand
          ? 30
          : shrub
            ? 30
            : 180
        : T.stand || shrub
          ? 3
          : T.tiered
            ? 9
            : 24;
  const cap = m.max;
  m.max = woodCap;
  for (const l of order) {
    if (lod === 0) {
      if (l.lvl === 0) tube(m, T, l, T.stand ? 6 : 12, T.stand ? 6 : 22, 1, 0.003 * k);
      else if (l.lvl === 1) tube(m, T, l, l.leader ? 8 : 6, l.leader ? 10 : 8, 1, 0.0025 * k);
      else tube(m, T, l, 3, 3, 1, 0.002 * k, 'point');
    } else if (lod === 1) {
      if (l.lvl === 0) tube(m, T, l, shrub || T.stand ? 3 : 5, shrub ? 1 : T.stand ? 2 : 6, 1.05, 0.005 * k, 'point');
      else if (l.lvl === 1 && !shrub && !T.stand) tube(m, T, l, 3, l.leader ? 4 : 2, 1.2, 0.004, 'point');
    } else {
      if (l.lvl === 0) tube(m, T, l, 3, T.stand || shrub ? 1 : T.tiered ? 2 : 3, 1.3, 0.012 * k, 'point');
      else if (l.leader) tube(m, T, l, 3, 2, 1.4, 0.01, 'point');
    }
  }
  m.max = cap;
  const i0 = m.ni,
    v0 = m.nv;
  if (lod === 0) {
    const fringe = T.fringe === undefined ? 0.42 : T.fringe;
    const bud = m.left * (1 - fringe);
    let sides = 5,
      rings = 2;
    if (T.pads.length * burrCost(5, 2, false) > bud) {
      sides = 4;
      rings = 2;
    }
    const cost = burrCost(sides, rings, false);
    const target = Math.floor(bud / cost);
    const sp = (T.sprays = sprays(T, target));
    const core = T.core || (T.kind === 'shrub' ? 0.8 : 0.72);
    for (const p of sp) {
      if (m.left < cost) break;
      burr(m, T, p, sides, rings, 1, core, p.st.L, B0);
    }
    const nf = Math.floor(m.left / 4);
    RS = T.seed * 31 + 7;
    for (let i = 0; i < nf; i++) {
      const p = sp[(i * 7919) % sp.length],
        st = p.st;
      const an = (fr() - 0.5) * 4.6,
        e = fr() * 1.3 - 0.5;
      const a = Math.cos(an),
        b = Math.sin(an),
        rad = 0.55 + fr() * 0.35;
      const x = p.c[0] + (p.F[0] * a * p.rf + p.S[0] * b * p.rs + p.U[0] * e * p.ru) * rad;
      const y = p.c[1] + (p.F[1] * a * p.rf + p.S[1] * b * p.rs + p.U[1] * e * p.ru) * rad;
      const z = p.c[2] + (p.F[2] * a * p.rf + p.S[2] * b * p.rs + p.U[2] * e * p.ru) * rad;
      const lift = st.up - (st.droop || 0) + e * 0.4 + (fr() - 0.5) * st.jit * 2;
      let dx = p.F[0] * (a + st.fwd) + p.S[0] * b + (fr() - 0.5) * st.jit,
        dy = p.F[1] * (a + st.fwd) + lift,
        dz = p.F[2] * (a + st.fwd) + p.S[2] * b + (fr() - 0.5) * st.jit;
      const dl = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= dl;
      dy *= dl;
      dz *= dl;
      const h = fr();
      spike(
        m,
        x,
        y,
        z,
        dx,
        dy,
        dz,
        st.L * (1.0 + 1.2 * h),
        st.R * (0.6 + 0.45 * fr()),
        h * 6,
        p.gn[0] + dx * 0.4,
        p.gn[1] + dy * 0.4,
        p.gn[2] + dz * 0.4,
        p.ao * 0.75,
        p.ao * 1.15,
        p.r + (h - 0.5) * 0.3,
      );
    }
    T.cov = coverage(m, i0, v0, T, 3);
    return m;
  }
  let emit;
  if (lod === 1 && T.stand) {
    const nb = Math.floor(m.left / 12);
    const blobs = clusterPads(T.pads, nb).map((g) => blobOf(T, g));
    const L = T.style.L * 0.6;
    emit = (g) => {
      for (const b of blobs)
        fan(
          m,
          b.c,
          b.F,
          b.S,
          b.U,
          (b.rf + L) * g * 1.15,
          (b.rs + L) * g * 1.15,
          (b.ru + L) * g * 1.3,
          3,
          0.4,
          0.6,
          b.id + 5,
          b.gn,
          0.5,
          b.ao * 0.95,
          b.r,
        );
    };
  } else if (lod === 1) {
    const sides = 4,
      rings = 1,
      cost = burrCost(sides, rings, false);
    const nb = Math.floor(m.left / cost);
    const blobs = T.sprays.length > nb ? clusterPads(T.sprays, nb).map((g) => blobOf(T, g)) : T.sprays;
    const L = T.style.L * 1.5;
    emit = (g) => {
      for (const b of blobs) burr(m, T, b, sides, rings, g, 0.85, L * g, B1);
    };
  } else if (T.stand || T.tiered) {
    emit = tiers(m, T);
  } else {
    const left = m.left;
    const nb = Math.floor(left / (shrub ? 16 : 12));
    const blobs = clusterPads(T.pads, nb).map((g) => blobOf(T, g));
    const per = shrub ? 16 : 12,
      spare = left - blobs.length * per,
      L = T.style.L * 0.5;
    emit = (g) => {
      let sp = spare;
      for (const b of blobs) {
        const K = per / 4 + (sp >= 4 ? 1 : 0);
        if (sp >= 4) sp -= 4;
        if (shrub)
          cushion(
            m,
            b.c,
            b.F,
            b.S,
            b.U,
            (b.rf + L) * g * 1.05,
            (b.rs + L) * g * 1.05,
            (b.ru + L) * g * 1.05,
            K,
            0.35,
            b.id + 3,
            b.gn,
            0.45,
            b.ao * 0.95,
            b.r,
          );
        else
          fan(
            m,
            b.c,
            b.F,
            b.S,
            b.U,
            (b.rf + L) * g * 1.15,
            (b.rs + L) * g * 1.15,
            (b.ru + L) * g * 1.25,
            K,
            0.35,
            0.5,
            b.id + 3,
            b.gn,
            0.45,
            b.ao * 0.95,
            b.r,
          );
      }
    };
  }
  let g = 1;
  for (let it = 0; it < 3; it++) {
    m.ni = i0;
    m.nv = v0;
    emit(g);
    const ratio = T.cov / Math.max(1, coverage(m, i0, v0, T, 3));
    if (Math.abs(ratio - 1) < 0.05 || it === 2) break;
    g = clamp(g * Math.pow(ratio, 0.8), 0.6, 1.8);
  }
  return m;
}

function tiers(m, T) {
  const left = m.left;
  let y0 = 9,
    y1 = -9;
  for (const p of T.pads) {
    y0 = Math.min(y0, p.c[1] - p.ru);
    y1 = Math.max(y1, p.c[1] + Math.max(p.ru, Math.abs(p.F[1]) * p.rf) + p.st.L * 0.4);
  }
  const nt = 6,
    H = (y1 - y0) / nt;
  const Ks = [4, 4, 4, 4, 3, 3];
  let tot = Ks.reduce((a, b) => a + b * 4, 0);
  for (let i = 0; tot + 4 <= left; i = (i + 1) % 4) {
    Ks[i]++;
    tot += 4;
  }
  for (let i = 0; tot > left; i = (i + 1) % 4) {
    Ks[i]--;
    tot -= 4;
  }
  const bands = [];
  const cuts = [0];
  for (let i = 1; i < nt; i++) cuts.push((i + (hash(i, T.seed + 3) - 0.5) * 0.5) / nt);
  cuts.push(1);
  for (let i = 0; i < nt; i++) {
    const a = y0 + cuts[i] * (y1 - y0),
      b = y0 + cuts[i + 1] * (y1 - y0);
    const ax = T.axis((a + b) / 2);
    const K = Ks[i];
    const rot = hash(i, T.seed) * TAU;
    let ao = 0,
      cnt = 0,
      mx = 0,
      mz = 0;
    const inb = T.pads.filter((p) => p.c[1] > a - H * 0.2 && p.c[1] < b + H * 0.1);
    for (const p of inb) {
      ao += p.ao;
      cnt++;
      mx += p.c[0] - ax[0];
      mz += p.c[2] - ax[2];
    }
    const c = [ax[0] + (mx / (cnt || 1)) * 0.8, 0, ax[2] + (mz / (cnt || 1)) * 0.8];
    const rad = [],
      angs = [];
    for (let k = 0; k < K; k++) {
      const an = rot + ((k + (hash(i * 17 + k, T.seed) - 0.5) * 0.5) / K) * TAU;
      angs.push(an);
      let best = 0.015;
      for (const p of inb) {
        const dx = p.c[0] - c[0],
          dz = p.c[2] - c[2];
        const v = dx * Math.cos(an) + dz * Math.sin(an) + p.rf + p.st.L * 0.6;
        if (v > best) best = v;
      }
      rad.push(best);
    }
    bands.push({
      a,
      b,
      c,
      K,
      rad,
      angs,
      ao: cnt ? ao / cnt : 0.6,
      tilt: hash(i, T.seed + 11) * TAU,
      tk: 0.1 + 0.2 * hash(i, T.seed + 12),
    });
  }
  return (g) => {
    bands.forEach((B, i) => {
      const { a, b, c, K, rad, angs } = B;
      const h0 = b - a;
      const ty = i === nt - 1 ? y1 : b + H * (0.3 + 0.5 * hash(i, T.seed + 4));
      const topC = T.axis(ty);
      const ao = Math.min(1, B.ao * 1.05);
      const rnd = 0.15 + 0.3 * hash(i, 9);
      const top = m.v(topC[0], ty, topC[2], 0, 1, 0, ao, 1, rnd);
      const bot = m.v(c[0], a + h0 * 0.45, c[2], 0, -1, 0, ao * 0.5, 1, rnd);
      const r0 = m.nv;
      for (let k = 0; k < K * 2; k++) {
        const tooth = !(k & 1),
          kk = k >> 1,
          kn = (kk + 1) % K;
        const h = hash(i * 31 + k, T.seed),
          h2 = hash(i * 31 + k, T.seed + 1);
        let an = angs[kk];
        if (!tooth) {
          let d = angs[kn] - an;
          if (d < 0) d += TAU;
          an += d * 0.5;
        }
        const R = (tooth ? rad[kk] * (0.85 + 0.3 * h) : (rad[kk] + rad[kn]) * 0.5 * (0.6 + 0.25 * h)) * g;
        const tl = Math.cos(an - B.tilt) * B.tk * h0;
        const y = (tooth ? a + h0 * (0.2 - 0.4 * h2) : a + h0 * (0.25 + 0.3 * h2)) + tl;
        const dx = Math.cos(an),
          dz = Math.sin(an);
        m.v(c[0] + dx * R, y, c[2] + dz * R, dx, 0.45, dz, ao * (tooth ? 1.1 : 0.7), 1, rnd);
      }
      const cy = a + h0 * 0.9;
      for (let k = 0; k < K * 2; k++) {
        const j = r0 + k,
          q = r0 + ((k + 1) % (K * 2));
        m.t(top, j, q, c[0], a + h0 * 0.3, c[2]);
        m.t(bot, q, j, c[0], cy + h0, c[2]);
      }
    });
  };
}

function finish(m, s, sxz) {
  const P = m.P.slice(0, m.nv * 3),
    N = m.N.slice(0, m.nv * 3),
    A = m.A.slice(0, m.nv * 4),
    I = m.I.slice(0, m.ni);
  let top = 0,
    ti = 0;
  for (let i = 1; i < P.length; i += 3)
    if (P[i] > top) {
      top = P[i];
      ti = i;
    }
  top *= s;
  const knee = Math.min(0.7, top * 0.7),
    kk = (1 - knee) / (top - knee);
  for (let i = 0, j = 0; i < P.length; i += 3, j += 4) {
    P[i] *= sxz;
    P[i + 2] *= sxz;
    const y0 = P[i + 1];
    let y = y0 * s;
    if (y0 <= BASE_Y + 1e-5) y = BASE_Y;
    else if (y < 0) y = A[j + 1] ? 0 : Math.max(y, BASE_Y);
    else if (y > knee) y = knee + (y - knee) * kk;
    if (i + 1 === ti) y = 1;
    P[i + 1] = Math.min(y, 1);
    A[j + 3] = clamp(P[i + 1], 0, 1);
  }
  return { positions: P, normals: N, attrs: A, indices: I };
}

function describe() {
  const P = pines();
  P[3].tiered = P[4].tiered = P[5].tiered = P[6].tiered = true;
  return [
    P[5],
    P[3],
    P[4],
    P[6],
    P[0],
    snags()[0],
    juniper(97, { lobes: 11, H: 0.68, W: 0.68, pad: 0.3, thick: 0.9, dead: 2 }),
    juniper(101, {
      lobes: 9,
      H: 0.66,
      W: 0.72,
      pad: 0.27,
      thick: 0.85,
      dead: 4,
      wind: 0.35,
      style: { L: 0.075, R: 0.02 },
    }),
  ];
}

export function treeSet() {
  const out = describe().map((T) => {
    prepare(T);
    BUDGET[0] = T.kind === 'shrub' ? 2500 : 16000;
    const build = (l) => (T.kind === 'snag' ? buildSnag(T, l) : buildTree(T, l));
    const m0 = build(0),
      P = m0.P;
    let top = 0,
      x0 = 9,
      x1 = -9,
      z0 = 9,
      z1 = -9,
      R = 0;
    for (let i = 0; i < m0.nv * 3; i += 3) {
      top = Math.max(top, P[i + 1]);
      x0 = Math.min(x0, P[i]);
      x1 = Math.max(x1, P[i]);
      z0 = Math.min(z0, P[i + 2]);
      z1 = Math.max(z1, P[i + 2]);
      R = Math.max(R, Math.hypot(P[i], P[i + 2]));
    }
    const s = 1 / top;
    const sxz = T.kind === 'shrub' ? 1.8 / ((x1 - x0 + z1 - z0) / 2) : s;
    const axis = [];
    for (let k = 0; k <= 10; k++) {
      const a = T.kind === 'shrub' ? [0, 0, 0] : atY(T.trunk, (k / 10) * top);
      axis.push([a[0] * sxz, a[2] * sxz]);
    }
    return {
      kind: T.kind,
      radius: R * sxz,
      trunk: T.trunk.rad[4 % T.trunk.rad.length] * sxz,
      axis,
      levels: [finish(m0, s, sxz), finish(build(1), s, sxz)],
    };
  });
  SCR = null;
  return out;
}
