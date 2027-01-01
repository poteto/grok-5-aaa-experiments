import {
  clamp,
  mix,
  ss,
  norm,
  cross,
  sub,
  add,
  madd,
  scale,
  dot,
  len,
  mix3,
  anyPerp,
  makeRng,
  noise,
  hash,
  UP,
  TAU,
  GOLD,
  leafMat,
  frames,
  dirAE as dir,
} from './plants-flora.js';
import { costOf } from './plants-cat.js';
import * as PAD from '../focus/foliage/pad/lily.js';

const Q = { x: 0, y: 0, z: 0, u: 0, v: 0, r: 0.1, g: 0.1, b: 0.1, ao: 1, sw: 0, fl: 0 };
function vert(m) {
  const o = Q;
  if (m.n >= m.cap) m.grow();
  const d = m.d,
    i = m.n * 20,
    e = m.ex,
    w = m.wind;
  d[i] = o.x;
  d[i + 1] = o.y;
  d[i + 2] = o.z;
  d[i + 3] = 0;
  d[i + 4] = 1;
  d[i + 5] = 0;
  d[i + 6] = o.u;
  d[i + 7] = o.v;
  d[i + 8] = o.r;
  d[i + 9] = o.g;
  d[i + 10] = o.b;
  d[i + 11] = o.ao;
  d[i + 12] = clamp(o.sw);
  d[i + 13] = w[1];
  d[i + 14] = o.fl * 0.5;
  d[i + 15] = w[3];
  d[i + 16] = e[0];
  d[i + 17] = e[1];
  d[i + 18] = e[2];
  d[i + 19] = e[3];
  return m.n++;
}
const at3 = (p, u, v) => {
  Q.x = p[0];
  Q.y = p[1];
  Q.z = p[2];
  Q.u = u;
  Q.v = v;
};
const setP = (p, A, x, B, y, C = UP, z = 0) => {
  for (let q = 0; q < 3; q++) Q[AX[q]] = p[q] + A[q] * x + B[q] * y + C[q] * z;
};
const AX = ['x', 'y', 'z'];
const setC = (c, k = 1) => {
  Q.r = c[0] * k;
  Q.g = c[1] * k;
  Q.b = c[2] * k;
};
const mixC = (a, b, t, k = 1) => {
  Q.r = (a[0] + (b[0] - a[0]) * t) * k;
  Q.g = (a[1] + (b[1] - a[1]) * t) * k;
  Q.b = (a[2] + (b[2] - a[2]) * t) * k;
};
const toC = (b, t) => {
  Q.r += (b[0] - Q.r) * t;
  Q.g += (b[1] - Q.g) * t;
  Q.b += (b[2] - Q.b) * t;
};
const gv = (r, k = 1) => clamp(r.gauss(), -2.2, 2.2) * k;
function stalk(m, pts, r0, r1, seg, fn, rf) {
  const n = pts.length,
    v0 = m.n;
  let T = norm(sub(pts[1], pts[0])),
    N = anyPerp(T);
  for (let i = 0; i < n; i++) {
    const t = sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]);
    if (len(t) > 1e-9) T = norm(t);
    N = madd(N, T, -dot(N, T));
    N = len(N) < 1e-5 ? anyPerp(T) : norm(N);
    const Bq = cross(T, N),
      u = i / (n - 1),
      r = rf ? rf(u) : mix(r0, r1, u),
      p = pts[i];
    fn(u);
    for (let k = 0; k < seg; k++) {
      const c = Math.cos((k / seg) * TAU),
        s = Math.sin((k / seg) * TAU);
      const nx = N[0] * c + Bq[0] * s,
        ny = N[1] * c + Bq[1] * s,
        nz = N[2] * c + Bq[2] * s;
      Q.x = p[0] + nx * r;
      Q.y = p[1] + ny * r;
      Q.z = p[2] + nz * r;
      Q.u = 0.5 + 0.12 * c;
      Q.v = 0.45 + 0.12 * s;
      const o = vert(m) * 20;
      m.d[o + 3] = nx;
      m.d[o + 4] = ny;
      m.d[o + 5] = nz;
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = v0 + i * seg + k,
        b = v0 + i * seg + ((k + 1) % seg);
      m.quad(a, b, b + seg, a + seg);
    }
}
function bez(a, b, c, d, n) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = 1 - t;
    o.push([0, 1, 2].map((k) => a[k] * s ** 3 + 3 * s * t * (b[k] * s + c[k] * t) + d[k] * t ** 3));
  }
  return o;
}
function ribbon(m, F, nu, w, lift, shade) {
  const nv = F.length - 1,
    v0 = m.n,
    i0 = m.ni,
    row = nu + 1;
  const put = (s, j) => {
    const t = j / nv,
      f = F[j],
      a = Math.abs(s),
      k = w(t),
      x = s * k,
      y = lift ? lift(t, a, k) : 0;
    setP(f.p, f.S, x, f.N, y);
    Q.u = 0.5 + 0.5 * s;
    Q.v = t;
    shade(t, a);
    return vert(m);
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i <= nu; i++) put((i / nu) * 2 - 1, j);
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * row + i;
      m.quad(a, a + 1, a + row + 1, a + row);
    }
  const tp = put(0, nv),
    a = v0 + (nv - 1) * row;
  for (let i = 0; i < nu; i++) m.tri(a + i, a + i + 1, tp);
  m.smooth(v0, i0);
}
function site(S) {
  return {
    I: clamp(S.I),
    L: len(S.L) > 1e-6 ? norm(S.L) : UP,
    off: S.off || UP,
    age: clamp(S.age),
    stress: clamp(S.stress),
    care: clamp(S.care),
    seed: Math.floor(Math.abs(S.seed)) % 1000003,
  };
}
const rngFor = (seed, k) => makeRng((Math.imul(seed, 2654435761) ^ Math.imul(k + 11, 40503)) >>> 0);
const NT = new Float32Array(4096).map((_, i) => hash(i & 63, i >> 6, 77));
function nz(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = i & 63,
    b = (i + 1) & 63,
    c = (j & 63) << 6,
    d = ((j + 1) & 63) << 6,
    p = NT[c + a] + (NT[c + b] - NT[c + a]) * u,
    q = NT[d + a] + (NT[d + b] - NT[d + a]) * u;
  return p + (q - p) * v;
}
const BASE = [0.0235, 0.053, 0.016];
const CULTIVARS = [
  {
    petal: [0.35, 0.33, 0.28],
    blush: [0.35, 0.33, 0.3],
    deep: [0.33, 0.27, 0.17],
    heart: [0.33, 0.22, 0.08],
    mottle: 0,
    young: [0.045, 0.04, 0.022],
    point: 0.85,
  },
  {
    petal: [0.35, 0.24, 0.24],
    blush: [0.35, 0.3, 0.29],
    deep: [0.33, 0.16, 0.18],
    heart: [0.33, 0.2, 0.07],
    mottle: 0.3,
    young: [0.055, 0.036, 0.024],
    point: 0.8,
  },
  {
    petal: [0.35, 0.31, 0.27],
    blush: [0.35, 0.32, 0.3],
    deep: [0.34, 0.23, 0.22],
    heart: [0.32, 0.22, 0.08],
    mottle: 0.15,
    young: [0.05, 0.04, 0.022],
    point: 1,
  },
  {
    petal: [0.35, 0.2, 0.215],
    blush: [0.35, 0.27, 0.27],
    deep: [0.32, 0.15, 0.175],
    heart: [0.32, 0.19, 0.07],
    mottle: 0.35,
    young: [0.056, 0.035, 0.024],
    point: 0.9,
  },
];
function waterField(env, S, W, cx, cz, ext) {
  const avoid = typeof S.avoid === 'function' ? S.avoid : null;
  const valid = (x, z) => env.pool(x, z) < -0.1 && env.ground(x, z) < W - 0.04 && !(avoid && avoid(x, z));
  const N = 56,
    c = (2 * ext) / (N - 1),
    x0 = cx - ext,
    z0 = cz - ext,
    D = new Float32Array(N * N);
  let open = N * N;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const ok = valid(x0 + i * c, z0 + j * c);
      D[j * N + i] = ok ? 1e3 : 0;
      if (!ok) open--;
    }
  if (open < N * N) {
    const a = c,
      b = c * 1.4142;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        let v = D[k];
        if (!v) continue;
        if (i) v = Math.min(v, D[k - 1] + a);
        if (j) {
          v = Math.min(v, D[k - N] + a);
          if (i) v = Math.min(v, D[k - N - 1] + b);
          if (i < N - 1) v = Math.min(v, D[k - N + 1] + b);
        }
        D[k] = v;
      }
    for (let j = N - 1; j >= 0; j--)
      for (let i = N - 1; i >= 0; i--) {
        const k = j * N + i;
        let v = D[k];
        if (!v) continue;
        if (i < N - 1) v = Math.min(v, D[k + 1] + a);
        if (j < N - 1) {
          v = Math.min(v, D[k + N] + a);
          if (i < N - 1) v = Math.min(v, D[k + N + 1] + b);
          if (i) v = Math.min(v, D[k + N - 1] + b);
        }
        D[k] = v;
      }
  }
  const at = (x, z) => {
    if (open === N * N) return 1e3;
    const u = clamp((x - x0) / c, 0, N - 1.001),
      v = clamp((z - z0) / c, 0, N - 1.001),
      i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * N + i;
    return mix(mix(D[k], D[k + 1], fu), mix(D[k + N], D[k + N + 1], fu), fv) - c * 0.5;
  };
  return { at, valid, c };
}
class Deck {
  constructor(cx, cz, ext, W) {
    this.W = W;
    this.N = clamp(Math.ceil((2 * ext) / 0.014), 64, 200);
    this.c = (2 * ext) / this.N;
    this.x0 = cx - ext;
    this.z0 = cz - ext;
    this.H = new Float32Array(this.N * this.N).fill(-1);
  }
  max(x, z, r) {
    const c = this.c,
      N = this.N;
    const i0 = Math.max(0, ((x - r - this.x0) / c) | 0),
      i1 = Math.min(N - 1, ((x + r - this.x0) / c) | 0),
      j0 = Math.max(0, ((z - r - this.z0) / c) | 0),
      j1 = Math.min(N - 1, ((z + r - this.z0) / c) | 0);
    let b = -1;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const h = this.H[j * N + i];
        if (h > b) b = h;
      }
    return b;
  }
  tri(d, a, b, c) {
    const ic = 1 / this.c,
      N = this.N,
      H = this.H,
      ax = (d[a] - this.x0) * ic,
      ay = d[a + 1] - this.W,
      az = (d[a + 2] - this.z0) * ic,
      bx = (d[b] - d[a]) * ic,
      by = d[b + 1] - d[a + 1],
      bz = (d[b + 2] - d[a + 2]) * ic,
      cx = (d[c] - d[a]) * ic,
      cy = d[c + 1] - d[a + 1],
      cz = (d[c + 2] - d[a + 2]) * ic;
    const L = Math.max(Math.abs(bx), Math.abs(bz), Math.abs(cx), Math.abs(cz)),
      n = Math.min(6, 1 + (L | 0)),
      inv = 1 / n;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const u = i * inv,
          v = j * inv,
          gi = (ax + bx * u + cx * v) | 0,
          gj = (az + bz * u + cz * v) | 0;
        if (gi < 0 || gj < 0 || gi >= N || gj >= N) continue;
        const y = ay + by * u + cy * v,
          k = gj * N + gi;
        if (y > H[k]) H[k] = y;
      }
  }
}
const RING = new Float64Array(32).map((_, i) => (i & 1 ? Math.sin : Math.cos)(((i >> 1) / 16) * TAU));

function buildLily(B, S) {
  const env = B.env,
    E = site(S),
    R0 = rngFor(E.seed, 1),
    W = Number.isFinite(env.water) ? env.water : S.y;
  if (!env.pool || !env.ground) return;
  const rad = clamp(S.r, 0.08, 4),
    h = clamp(S.h, 0.02, 3);
  const cap = (Number.isFinite(B.cap) && B.cap > 0 ? B.cap : costOf('lily', h, S.q)) * (S.hero || S.q > 0.7 ? 1.3 : 1);
  const ref = clamp(costOf('lily', h, 0.5), 8000, 14000);
  const cv = CULTIVARS[Math.floor(hash(E.seed, 7, 91) * CULTIVARS.length)];
  const avoid = typeof S.avoid === 'function' ? S.avoid : null;
  const ok = (x, z) => env.pool(x, z) < -0.22 && env.ground(x, z) < W - 0.06 && !(avoid && avoid(x, z));
  let cx = S.x + clamp(E.off[0], -rad, rad),
    cz = S.z + clamp(E.off[1], -rad, rad);
  if (!ok(cx, cz)) {
    let found = false;
    const lim = Math.max(1.2, rad * 1.3);
    for (let d = 0.1; d <= lim && !found; d += 0.12 + d * 0.1) {
      const n = 8 + Math.floor(d / 0.15);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU,
          x = S.x + Math.cos(a) * d,
          z = S.z + Math.sin(a) * d;
        if (ok(x, z)) {
          cx = x + Math.cos(a) * 0.08;
          cz = z + Math.sin(a) * 0.08;
          if (!ok(cx, cz)) {
            cx = x;
            cz = z;
          }
          found = true;
          break;
        }
      }
    }
    if (!found) return;
  }
  const ext = rad * 1.25 + 0.3,
    F = waterField(env, S, W, cx, cz, ext);
  let frac = 0;
  for (let k = 0; k < 40; k++) {
    const a = k * GOLD,
      d = rad * Math.sqrt((k + 0.5) / 40);
    if (F.at(cx + Math.cos(a) * d, cz + Math.sin(a) * d) > 0.05) frac += 1 / 40;
  }
  const sz =
    clamp((rad / 0.75) ** 0.35, 0.35, 1.15) * mix(0.72, 1.08, E.age) * mix(1, 0.8, E.stress) * mix(1.08, 0.96, E.I);
  const area = Math.PI * rad * rad;
  const want = area * Math.max(0.25, frac) * mix(0.5, 0.95, E.age) * mix(0.85, 1.1, E.I) * mix(1.1, 0.8, E.care);
  let meanR = Math.min(0.115 * sz, rad * 0.38);
  let n = Math.round(want / (Math.PI * meanR * meanR * 1.08));
  const nMax = Math.max(
    4,
    Math.round(clamp(Math.round(Math.min(ref / 300, 12 + 24 * rad * rad)), 10, 40) * clamp(frac * 1.15, 0.35, 1)),
  );
  n = clamp(n, rad < 0.2 ? 2 : 3, nMax);
  meanR = Math.min(clamp(Math.sqrt(want / n / Math.PI), meanR * 0.9, meanR * 1.15), rad * 0.4);
  const nc = n < 24 ? 1 : 2,
    a00 = R0() * TAU,
    crowns = [];
  for (let k = 0; k < nc; k++) {
    let best = null,
      bs = -1e9;
    for (let t = 0; t < 14; t++) {
      const a = a00 + k * Math.PI + R0.gauss() * 0.4,
        d = nc === 1 ? rad * 0.1 * R0() : rad * R0.range(0.3, 0.4);
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d;
      let sc = Math.min(F.at(x, z), rad * 0.55);
      for (const c of crowns) sc -= Math.max(0, rad * 0.8 - Math.hypot(c.x - x, c.z - z)) * 2;
      if (sc > bs && F.valid(x, z)) {
        bs = sc;
        best = [x, z];
      }
    }
    if (!best) best = [cx, cz];
    crowns.push({
      x: best[0],
      z: best[1],
      y: Math.max(W - 1.6, env.ground(best[0], best[1]) - 0.03),
      a: R0() * TAU,
      w: [1.5, 1][k],
      st: R0.range(0.1, 0.3),
      ph: R0() * 20,
    });
  }
  const wsum = crowns.reduce((a, c) => a + c.w, 0);
  const lx = E.L[0],
    lz = E.L[2],
    da = R0() * TAU,
    driftX = Math.cos(da) * 0.5 + lx * 0.6,
    driftZ = Math.sin(da) * 0.5 + lz * 0.6;
  const bodies = [];
  let left = n;
  const neglect = clamp(0.55 * (1 - E.care) + 0.9 * E.stress - 0.1);
  crowns.forEach((c, ci) => {
    const cnt = ci === nc - 1 ? left : Math.max(1, Math.round((n * c.w) / wsum));
    left -= cnt;
    const spread = Math.sqrt(cnt * (1 + c.st)) * meanR * mix(0.82, 0.7, E.age) * mix(0.95, 1.15, E.care);
    c.spread = spread;
    for (let i = 0; i < cnt; i++) {
      const f = cnt > 1 ? Math.sqrt((i + R0()) / cnt) : 0.5,
        age = clamp(f * 0.8 + gv(R0, 0.2));
      const pa = clamp(0.06 + age * 0.84 + 0.12 * (E.stress - 0.2));
      const cls = R0(),
        R = meanR * (cls < 0.2 ? R0.range(0.45, 0.68) : cls > 0.82 ? R0.range(1.2, 1.4) : R0.range(0.8, 1.15));
      const a = c.a + i * GOLD + gv(R0, 0.4),
        stray = R0() < 0.1 && f > 0.8 ? 1.55 : 1;
      const lobe =
        (1 + c.st * Math.cos(2 * (a - a00 - 1.2))) * (0.8 + 0.4 * nz(Math.cos(a) + c.ph + 5, Math.sin(a) + 5));
      const reach = spread * f * lobe * stray;
      const pb = mk(c, 'pad', R, pa, a, reach);
      pb.stray = stray > 1;
      bodies.push(pb);
    }
  });
  function mk(c, type, R, age, a, reach) {
    return { c, type, R, cr: R, age, a, reach, x: c.x, z: c.z, vx: 0, vz: 0, seed: Math.floor(R0() * 1e6), hits: [] };
  }
  const pads = bodies.slice();
  const order = pads.map((p, i) => i).sort((a, b) => pads[a].age - pads[b].age);
  if (n >= 4) {
    const q = pads[order[n - 1 - ((R0() * Math.min(3, n - 2)) | 0)]];
    q.type = 'dying';
    q.age = 1;
    q.R = clamp(q.R, meanR * 0.9, meanR * 1.2);
    q.cr = q.R;
    q.reach *= 1.2;
    if (neglect > 0.8 && n > 14) {
      const q2 = pads[order[n - 5]];
      q2.type = 'dying';
      q2.age = 0.95;
    }
  }
  const vig = clamp(0.1 + E.I * 0.7 + E.age * 0.35 - E.stress * 0.5, 0, 1.2);
  const nf = n >= 24 && R0() < (vig - 0.5) * 1.2 ? 2 : 1,
    nb = n < 4 ? 0 : n >= 18 && R0() < vig ? 2 : 1;
  const fsz = clamp(meanR * 0.9 * mix(0.88, 1.08, E.I), 0.03, 0.14);
  for (let i = 0; i < nf + nb; i++) {
    const c = crowns[i % nc],
      bud = i >= nf;
    const b = mk(
      c,
      bud ? 'bud' : 'bloom',
      bud ? fsz * 0.28 : fsz * R0.range(0.92, 1.06) * (i ? 0.88 : 1),
      0.3,
      nc > 1 && !bud ? Math.atan2(c.z - cz, c.x - cx) + gv(R0, 0.8) : c.a + i * 2.6 + R0(),
      c.spread * R0.range(0.2, bud ? 0.7 : 0.5),
    );
    b.open = bud ? 0 : (i === 0 ? R0.range(0.82, 1) : R0.range(0.55, 0.9)) * mix(0.6, 1, ss(0.15, 0.6, E.I));
    b.cr = b.R * 0.45;
    bodies.push(b);
  }
  const give = mix(1, 0.6, E.care) * mix(0.9, 1.2, E.stress);
  for (const b of bodies) {
    let a = b.a,
      rch = b.reach,
      tx = 0,
      tz = 0;
    for (let t = 0; t < 10; t++) {
      tx = b.c.x + Math.cos(a) * rch;
      tz = b.c.z + Math.sin(a) * rch;
      if (F.at(tx, tz) > b.cr && Math.hypot(tx - cx, tz - cz) < rad - b.cr * 0.3) break;
      a += t % 2 ? -1.1 * t : 1.1 * t;
      if (t > 5) rch *= 0.75;
    }
    b.a = a;
    b.reach = rch;
    b.tx = tx + driftX * rch * 0.15;
    b.tz = tz + driftZ * rch * 0.15;
    b.x = mix(b.c.x, tx, 0.6);
    b.z = mix(b.c.z, tz, 0.6);
    b.tether = rch * (1.15 + 0.35 * b.age) + b.R;
    b.im = 1 / (b.R * b.R + 1e-4);
    if (b.type === 'bloom' || b.type === 'bud') b.im *= 0.3;
    const r = rngFor(b.seed, 3);
    b.ride = r() + 0.4 * b.age - (b.type === 'dying' ? 5 : 0);
    b.vx = r.gauss() * 0.05;
    b.vz = r.gauss() * 0.05;
  }
  const NB = bodies.length,
    cpl = new Float32Array(NB * NB);
  const isPad = (b) => b.type === 'pad' || b.type === 'dying';
  for (let i = 0; i < NB; i++)
    for (let j = i + 1; j < NB; j++) {
      const A = bodies[i],
        C = bodies[j];
      let k = 4;
      if (isPad(A) && isPad(C) && (A.stray || C.stray)) k = A.c !== C.c ? 1.45 : 1.1;
      else if (isPad(A) && isPad(C))
        k =
          A.c !== C.c
            ? 1.45
            : A.type === 'dying' || C.type === 'dying'
              ? 0.85
              : mix(
                  0.9,
                  0.58 +
                    0.16 * hash(j, i, E.seed + 5) +
                    0.22 * (A.age + C.age) * 0.5 * ss(0.5, 0.95, Math.max(A.age, C.age)),
                  Math.min(1, give),
                );
      else if (isPad(A) || isPad(C)) k = 0.68;
      cpl[i * NB + j] = k;
    }
  settle(bodies, cpl, F, cx, cz, rad, driftX, driftZ, isPad);
  for (const f of bodies)
    if (f.type === 'bloom') {
      const near = pads
        .filter((p) => p.type === 'pad' && p.c === f.c)
        .map((p) => [Math.hypot(p.x - f.x, p.z - f.z), p])
        .sort((a, b) => a[0] - b[0]);
      for (const [d, p] of near.slice(0, 4)) {
        const want = p.R * 0.95 + f.R * 0.15;
        if (d > want && d < want * 2) {
          const x = mix(f.x, p.x, want / d),
            z = mix(f.z, p.z, want / d);
          if (F.at(x, z) > p.R * 1.2) {
            p.x = x;
            p.z = z;
          }
        }
      }
    }
  for (let i = 0; i < NB; i++)
    for (let j = i + 1; j < NB; j++) {
      const A = bodies[i],
        C = bodies[j],
        d = Math.hypot(C.x - A.x, C.z - A.z),
        ov = A.cr + C.cr - d;
      if (ov > -0.01 && isPad(A) && isPad(C)) {
        const ang = Math.atan2(C.z - A.z, C.x - A.x);
        A.hits.push({ o: C, ov: Math.max(0, ov), ang });
        C.hits.push({ o: A, ov: Math.max(0, ov), ang: ang + Math.PI });
      }
    }
  const fitsAt = (x, z, rr) => {
    for (let k = 0; k < 16; k++) {
      const c = RING[k * 2],
        s = RING[k * 2 + 1];
      if (!F.valid(x + c * rr, z + s * rr) || (k & 1 && rr > 0.08 && !F.valid(x + c * rr * 0.5, z + s * rr * 0.5)))
        return false;
    }
    return true;
  };
  const foot = (b) => (b.type === 'bloom' ? b.R * 1.3 : b.type === 'bud' ? b.R * 2.2 : b.R * 1.2);
  for (const b of bodies) {
    const need = foot(b);
    b.edge = F.at(b.x, b.z) < need + F.c * 1.5 || (!!avoid && F.at(b.x, b.z) < need + 0.15);
    if (!b.edge || (F.valid(b.x, b.z) && fitsAt(b.x, b.z, need))) continue;
    if (isPad(b)) {
      let k = 0;
      for (; k < 4 && !fitsAt(b.x, b.z, foot(b)); k++) {
        b.R *= 0.87;
        b.cr *= 0.87;
      }
      b.dead = k === 4 || !F.valid(b.x, b.z);
      continue;
    }
    b.dead = true;
    for (let k = 1; k < 60; k++) {
      const a = k * GOLD,
        d = 0.04 * Math.sqrt(k),
        x = b.x + Math.cos(a) * d * 1.5,
        z = b.z + Math.sin(a) * d * 1.5;
      if (Math.hypot(x - cx, z - cz) > rad || !F.valid(x, z) || !fitsAt(x, z, need)) continue;
      if (bodies.some((o) => o !== b && !o.dead && Math.hypot(o.x - x, o.z - z) < (o.cr + b.cr) * 0.9)) continue;
      b.x = x;
      b.z = z;
      b.dead = false;
      break;
    }
  }
  {
    const f = bodies.find((b) => b.type === 'bloom');
    if (f.dead) f.R *= 0.8;
    if (f.dead)
      for (const o of pads)
        if (!o.dead && F.valid(o.x, o.z) && fitsAt(o.x, o.z, foot(f))) {
          f.x = o.x;
          f.z = o.z;
          f.c = o.c;
          f.dead = false;
          f.edge = true;
          for (const p of pads) if (Math.hypot(p.x - f.x, p.z - f.z) < (p.cr + f.cr) * 0.7) p.dead = true;
          break;
        }
  }
  const live = bodies.filter((b) => !b.dead);
  if (!live.length) return;
  if (cap < live.length * 80) {
    const keep = Math.max(3, Math.floor(cap / 80));
    let c_ = 0;
    for (let i = live.length - 1; i >= 0; i--) if (isPad(live[i]) && c_++ < live.length - keep) live.splice(i, 1);
  }
  const maxR = Math.max(...live.filter(isPad).map((b) => b.R), 0.01);
  const fls = live.filter((b) => !isPad(b)),
    stack = live.filter(isPad);
  for (const b of stack) {
    b.ride -= (0.8 * Math.hypot(b.x - b.c.x, b.z - b.c.z)) / b.c.spread;
    b.crowd = 0;
    for (const h of b.hits) if (!h.o.dead) b.crowd += h.ov / b.R;
    b.nearF = fls.find((f) => Math.hypot(f.x - b.x, f.z - b.z) < b.R + f.R * 1.2);
    b.pick =
      b.hits.filter((h) => !h.o.dead && h.o.ride > b.ride).length +
      (b.seed % 100) / 100 +
      Math.abs(b.R / meanR - 1.1) * 3 -
      (b.hits.length ? 1 : 0);
  }
  let k = Math.max(1, Math.round(stack.length * mix(0.2, 0.1, E.care)));
  for (const b of stack.sort((a, b) => a.pick - b.pick))
    if (
      k > 0 &&
      b.type === 'pad' &&
      !b.nearF &&
      !b.stray &&
      (b.hits.length > 1 || Math.hypot(b.x - b.c.x, b.z - b.c.z) < b.c.spread * 1.2)
    ) {
      b.curly = 1;
      k--;
    }
  const m = B.leaf;
  for (const c of crowns)
    c.node = B.node(
      -1,
      'stem',
      [
        [c.x, c.y, c.z],
        [c.x, c.y + 0.06, c.z],
      ],
      { r: [0.03, 0.02] },
    );
  B.w(m, 0, 0);
  Q.sw = 0;
  Q.fl = 0;
  Q.ao = 1;
  const isFl = (b) => b.type === 'bloom' || b.type === 'bud';
  const fw = Math.max(3, stack.length * (0.1 + 0.08 / nf));
  const weight = (b) =>
    b.type === 'bloom' ? fw : b.type === 'bud' ? 0.4 : (0.45 + 1.1 * (b.R / maxR) ** 2) * (b.curly ? 1.5 : 1);
  const stemSeg = 3,
    stemN = clamp(Math.round(cap / live.length / 200), 2, 4);
  let wTot = live.reduce((s, b) => s + weight(b), 0);
  let budget = cap * 0.97 - live.length * stemSeg * stemN * 2;
  live.sort((a, b) => isFl(a) - isFl(b) || a.ride - b.ride);
  const deck = new Deck(cx, cz, ext, W);
  const placed = [];
  PAD.record(live, W, cv, E, F, meanR);
  for (const b of live) {
    const w = weight(b),
      share = Math.max(24, (budget * w) / wTot);
    wTot -= w;
    const r = rngFor(b.seed, 17);
    B.bind(b.c.node);
    B.organ();
    b.yaw = Math.atan2(b.z - b.c.z, b.x - b.c.x) + gv(r, 0.9);
    {
      let sa = 0,
        sb = 0;
      for (const h of b.hits)
        if (!h.o.dead) {
          const k = h.o.ride > b.ride ? -2 : 1;
          sa += k * Math.cos(h.ang);
          sb += k * Math.sin(h.ang);
        }
      if (b.curly && (sa || sb)) b.yaw = Math.atan2(sb, sa) + gv(r, 0.3);
    }
    b.under = placed.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < o.R * 1.15 + b.R * 1.15);
    const topStem = b.under.length ? Math.max(0, deck.max(b.x, b.z, 0.01)) : 0;
    if ((isFl(b) && b.type === 'bloom') || !b.under.length || topStem < 0.002)
      petiole(m, b, W, env, F, r, stemN, stemSeg, W - 0.002 + (isFl(b) ? 0 : 0.003));
    if (isFl(b))
      b.lift =
        Math.min(0.03, Math.max(0, deck.max(b.x, b.z, b.R * 0.35) - 0.004)) + b.R * (b.type === 'bloom' ? 0.02 : 0.12);
    const t1 = m.tris,
      w0 = m.n;
    if (isFl(b)) {
      (b.type === 'bloom' ? bloom : bud)(B, m, b, W, cv, E, r, share);
      if (b.edge) contain(m, w0, b.x, b.z, F.valid);
    } else {
      const fx = Math.cos(b.yaw),
        fz = Math.sin(b.yaw),
        y = W + 0.004;
      b.node = B.node(
        b.c.node,
        'leaf',
        [
          [b.x, y, b.z],
          [b.x + fx * b.R * 0.5, y, b.z + fz * b.R * 0.5],
          [b.x + fx * b.R * 0.95, y, b.z + fz * b.R * 0.95],
        ],
        { up: [0, 1, 0], w: [b.cr * 0.9, b.cr, b.cr * 0.3] },
      );
      B.organ();
      B.w(m, 0, 0);
      Q.sw = 0;
      Q.fl = 0;
      const i0 = m.ni;
      lamina(m, b, W, cv, E, r, share, deck, neglect);
      if (b.edge) contain(m, w0, b.x, b.z, F.valid);
      if (b.hits.length || b.nearF) {
        const ab = b.hits.filter((h) => !h.o.dead && h.o.ride > b.ride).map((h) => h.o);
        if (b.nearF) ab.push(b.nearF);
        if (ab.length)
          for (let i = w0; i < m.n; i++) {
            const o = i * 20;
            let k_ = 1;
            for (const a of ab) {
              const dx = m.d[o] - a.x,
                dz = m.d[o + 2] - a.z,
                q = (dx * dx + dz * dz) / (a.R * a.R);
              if (q < 1.6) k_ = Math.min(k_, 0.8 + 0.2 * ss(0.8, 1.6, q));
            }
            m.d[o + 8] *= k_;
            m.d[o + 9] *= k_;
            m.d[o + 10] *= k_;
            m.d[o + 11] = Math.max(0.85, m.d[o + 11] * (0.7 + 0.3 * k_));
          }
      }
      if (b.nearF || b.hits.some((hh) => hh.o.ride > b.ride && !hh.o.dead)) {
        for (let t = i0; t < b.i1; t += b.i1 - i0 > 600 ? 6 : 3)
          deck.tri(m.d, m.idx[t] * 20, m.idx[t + 1] * 20, m.idx[t + 2] * 20);
        placed.push(b);
      }
      if (b.type === 'pad' && b.R > maxR * 0.72 && b.flat)
        B.anchor('pad', [b.x + fx * b.R * 0.2, W + b.cy + 0.002, b.z + fz * b.R * 0.2], [0, 1, 0], b.R * 0.8, 0);
    }
    budget -= m.tris - t1;
  }
}
function settle(bodies, cpl, F, cx, cz, rad, driftX, driftZ, isPad) {
  const n = bodies.length,
    X = new Float64Array(n),
    Z = new Float64Array(n),
    VX = new Float64Array(n),
    VZ = new Float64Array(n),
    RC = new Float64Array(n),
    IM = new Float64Array(n),
    K = new Float64Array(n),
    P = new Uint8Array(n),
    PH = new Float64Array(n);
  bodies.forEach((b, i) => {
    X[i] = b.x;
    Z[i] = b.z;
    VX[i] = b.vx;
    VZ[i] = b.vz;
    RC[i] = b.cr;
    IM[i] = b.im;
    K[i] = 0.05 * (1.2 - b.age * 0.5) + 0.01;
    P[i] = isPad(b) ? 1 : 0;
    PH[i] = (b.seed % 1000) * 0.37;
  });
  const steps = 50,
    gc = F.c,
    gapC = 0.05;
  for (let s = 0; s < steps; s++) {
    const e = Math.max(0, 1 - s / (steps * 0.7)),
      ramp = 0.4 + 0.6 * ss(0, 0.45, s / steps);
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      VX[i] = (VX[i] + (b.tx - X[i]) * K[i] + driftX * 0.001 + Math.sin(s * 0.31 + PH[i]) * 0.008 * e) * 0.7;
      X[i] += VX[i];
      VZ[i] = (VZ[i] + (b.tz - Z[i]) * K[i] + driftZ * 0.001 + Math.cos(s * 0.23 + PH[i] * 1.7) * 0.008 * e) * 0.7;
      Z[i] += VZ[i];
    }
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < n; i++) {
        let ax = X[i],
          az = Z[i];
        const ri = RC[i],
          row = i * n;
        for (let j = i + 1; j < n; j++) {
          const want = (ri + RC[j]) * cpl[row + j] * ramp,
            lim = want + gapC;
          let dx = X[j] - ax;
          if (dx > lim || dx < -lim) continue;
          let dz = Z[j] - az;
          if (dz > lim || dz < -lim) continue;
          let d = Math.sqrt(dx * dx + dz * dz);
          if (d > lim) continue;
          let push;
          if (d < want) push = (want - d) * 0.6;
          else if (it || !(P[i] && P[j])) continue;
          else push = -Math.min(d - want, 0.003) * (cpl[row + j] < 1 ? 1 : 0);
          if (d < 1e-6) {
            dx = 1;
            dz = 0;
            d = 1;
          }
          const wa = IM[i] / (IM[i] + IM[j]),
            kx = (dx / d) * push,
            kz = (dz / d) * push;
          ax -= kx * wa;
          az -= kz * wa;
          X[j] += kx * (1 - wa);
          Z[j] += kz * (1 - wa);
        }
        X[i] = ax;
        Z[i] = az;
      }
      for (let i = 0; i < n; i++) {
        const b = bodies[i],
          c = b.c;
        let dx = X[i] - c.x,
          dz = Z[i] - c.z,
          d = Math.sqrt(dx * dx + dz * dz);
        if (d > b.tether) {
          X[i] = c.x + (dx / d) * b.tether;
          Z[i] = c.z + (dz / d) * b.tether;
        }
        dx = X[i] - cx;
        dz = Z[i] - cz;
        d = Math.sqrt(dx * dx + dz * dz);
        const lim = Math.max(0.02, rad * 0.95 - RC[i]);
        if (d > lim) {
          X[i] = cx + (dx / d) * lim;
          Z[i] = cz + (dz / d) * lim;
        }
        if (it === 0) continue;
        const cl = F.at(X[i], Z[i]),
          need = RC[i] * 1.22;
        if (cl < need) {
          const gx = F.at(X[i] + gc, Z[i]) - F.at(X[i] - gc, Z[i]),
            gz = F.at(X[i], Z[i] + gc) - F.at(X[i], Z[i] - gc),
            g = Math.sqrt(gx * gx + gz * gz);
          if (g > 1e-6) {
            const mv = Math.min(need - cl, 0.05);
            X[i] += (gx / g) * mv;
            Z[i] += (gz / g) * mv;
          }
        }
      }
    }
  }
  bodies.forEach((b, i) => {
    b.x = X[i];
    b.z = Z[i];
  });
}
function contain(m, v0, x, z, valid) {
  for (let tries = 0; tries < 24; tries++) {
    let out = false;
    for (let i = v0; i < m.n; i++) {
      const o = i * 20;
      if (!valid(m.d[o], m.d[o + 2])) {
        out = true;
        break;
      }
    }
    if (!out) return;
    for (let i = v0; i < m.n; i++) {
      const o = i * 20;
      m.d[o] = x + (m.d[o] - x) * 0.9;
      m.d[o + 2] = z + (m.d[o + 2] - z) * 0.9;
    }
  }
}
function petiole(m, b, W, env, F, r, n, seg, y1) {
  const c = b.c,
    dx = b.x - c.x,
    dz = b.z - c.z,
    d = Math.hypot(dx, dz) || 1e-3,
    ux = dx / d,
    uz = dz / d,
    depth = Math.min(1.6, y1 - c.y);
  const a = [c.x + ux * 0.02, c.y, c.z + uz * 0.02],
    e = [b.x, y1, b.z];
  const slack = clamp(1 - d / b.tether, 0, 1) * 0.8 + 0.1,
    side = gv(r) * 0.06 * (d + depth);
  const p1 = [a[0] + dx * 0.5 - uz * side, a[1] + depth * 0.3, a[2] + dz * 0.5 + ux * side];
  const back = 0.12 + 0.3 * slack;
  const p2 = [
    e[0] - dx * back * 0.6 + uz * side * 0.6,
    e[1] - depth * (0.45 - 0.2 * Math.min(1, slack)),
    e[2] - dz * back * 0.6 - ux * side * 0.6,
  ];
  const pts = bez(a, p1, p2, e, n);
  if (pts.some((p) => !F.valid(p[0], p[2])))
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        s = mix3(a, e, t);
      pts[i] = [s[0], pts[i][1], s[2]];
    }
  for (let i = 1; i < n; i++) {
    const g = env.ground(pts[i][0], pts[i][2]) + 0.01;
    if (pts[i][1] < g) pts[i][1] = Math.min(g, y1 - 0.01);
  }
  const rr = clamp(b.R * 0.04, 0.003, 0.007) * (b.type === 'bloom' ? 1.45 : 1);
  leafMat(m, BASE, 3, 0, b.age, r(), 0.3, 0.9);
  const c0 = [0.05, 0.04, 0.028],
    c1 = mix3([0.06, 0.05, 0.03], [0.075, 0.04, 0.03], r());
  Q.ao = 0.9;
  Q.sw = 0;
  Q.fl = 0;
  stalk(m, pts, rr * 1.2, rr, seg, (t) => mixC(c0, c1, t));
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TIERS = [
  [
    [2, 1],
    [4, 2],
    [8, 14],
  ],
  [
    [2, 1],
    [4, 2],
    [8, 11],
  ],
  [
    [2, 1],
    [4, 2],
    [8, 9],
  ],
  [
    [2, 1],
    [4, 2],
    [8, 7],
  ],
  [
    [2, 1],
    [4, 10],
  ],
  [
    [2, 1],
    [4, 8],
  ],
  [
    [1, 1],
    [2, 1],
    [4, 7],
  ],
  [
    [1, 1],
    [2, 1],
    [4, 6],
  ],
  [
    [1, 1],
    [2, 2],
    [4, 4],
  ],
  [
    [1, 1],
    [2, 3],
    [4, 2],
  ],
  [
    [1, 1],
    [2, 3],
    [4, 1],
  ],
  [
    [1, 1],
    [2, 4],
  ],
  [
    [1, 1],
    [2, 3],
  ],
  [
    [1, 1],
    [2, 2],
  ],
  [
    [1, 1],
    [2, 1],
  ],
];
function tierCost(T, V, rim) {
  let prev = 0,
    c = 0,
    n = 0;
  for (const [p, k] of T) {
    const cols = V * p;
    c += (prev ? 3 * prev : cols) + (k - 1) * 2 * cols;
    prev = cols;
    n += k;
  }
  return c + (rim ? 2 * (prev + 2 * n) : 0);
}
function plan(budget, V, rim, minRings) {
  for (const T of TIERS) {
    const n = T.reduce((s, l) => s + l[1], 0);
    if (n < minRings && n < 6 && T[T.length - 1][0] > 2) continue;
    if (tierCost(T, V, rim) <= budget) return { V, T, rim, n };
  }
  for (let rg = 2; rg >= 1; rg--) {
    const cols = Math.floor(budget / (1 + 2 * (rg - 1)));
    if (cols >= (rg > 1 ? 24 : 8)) return { V: Math.min(cols, 40), T: [[1, rg]], rim: false, n: rg };
  }
  return { V: clamp(budget | 0, 6, 12), T: [[1, 1]], rim: false, n: 1 };
}
const PANELS = {
  1: [[0, 0, 0, 0]],
  2: [
    [0, 0, 1, 0],
    [0.5, 0.5, 0, 0],
  ],
  4: [
    [0, 0, 1, 0],
    [0.12, 0.18, 0, 0],
    [0.3, 0.5, 0, 1],
    [0.82, 0.8, 0, 0],
  ],
  8: [
    [0, 0, 1, 0],
    [0.07, 0.09, 0, 0],
    [0.16, 0.3, 0, 1],
    [0.32, 0.4, 0, 0],
    [0.5, 0.5, 0, 0],
    [0.68, 0.6, 0, 0],
    [0.84, 0.7, 0, 1],
    [0.93, 0.91, 0, 0],
  ],
};
const GM = 24,
  GK = 6,
  GR = GK + 1,
  GN = GM * GR;
const Y0 = new Float32Array(GN),
  DV = new Float32Array(GN),
  TMP = new Float32Array(GN),
  FLR = new Float32Array(GN);
function Hp(u, t) {
  const fi = u * (GM - 1),
    fj = t * GK;
  let i = fi | 0,
    j = fj | 0;
  if (i > GM - 2) i = GM - 2;
  if (j > GK - 1) j = GK - 1;
  const a = fi - i,
    c = fj - j,
    k = i * GR + j,
    l = k + GR;
  const p = Y0[k] + (Y0[k + 1] - Y0[k]) * c,
    q = Y0[l] + (Y0[l + 1] - Y0[l]) * c;
  return p + (q - p) * a;
}
function solvePlate(R, span) {
  const dr = (R / GK) * 0.1;
  for (let it = 0; it < 13; it++) {
    const prop = it < 7;
    for (let i = 0; i < GM; i++)
      for (let j = 1; j <= GK; j++) {
        const k = i * GR + j,
          a1 = DV[k - 1],
          a2 = j < GK ? DV[k + 1] : DV[k],
          b1 = i ? DV[k - GR] : DV[k],
          b2 = i < GM - 1 ? DV[k + GR] : DV[k],
          avg = (a1 + a2 + b1 + b2) * 0.25;
        let v;
        if (prop) {
          v = Math.max(
            avg,
            (a1 > a2 ? a1 : a2) - dr,
            (b1 > b2 ? b1 : b2) - ((((R * Math.max(j, 2)) / GK) * span) / GM) * 0.12,
          );
          v = v > FLR[k] ? v : FLR[k];
        } else {
          v = DV[k] + (avg - DV[k]) * 0.8;
          if (v < FLR[k] - 0.001) v = FLR[k] - 0.001;
        }
        TMP[k] = v;
      }
    let c0 = FLR[0];
    for (let i = 0; i < GM; i++) {
      const k = i * GR;
      for (let j = 1; j <= GK; j++) DV[k + j] = TMP[k + j];
      if (DV[k + 1] - dr > c0) c0 = DV[k + 1] - dr;
    }
    for (let i = 0; i < GM; i++) DV[i * GR] = c0;
  }
}

function lamina(m, b, W, cv, E, r, budget, deck, neglect) {
  const R = b.R,
    age = b.age,
    dying = b.type === 'dying',
    sd = r() * 50,
    rnd = r();
  const fx = Math.cos(b.yaw),
    fz = Math.sin(b.yaw);
  const young = ss(0.3, 0.06, age),
    old = ss(0.55, 0.95, age);
  const gap = dying ? r.range(0.08, 0.2) : (0.015 + 0.18 * r() ** 2) * (1.1 - young * 0.6),
    off = r.range(0.04, 0.12),
    oval = r.range(0.02, 0.09),
    asym = gv(r, 0.03);
  const lobeL = r.range(0, 0.1),
    lobeR = r.range(0, 0.1),
    pointy = r.range(0.2, 1);
  const span = TAU - gap,
    th0 = -span / 2;
  const bites = [],
    nBite = dying ? 2 : r() < 0.08 + 0.4 * neglect * old ? 1 + ((r() * 2) | 0) : 0;
  for (let i = 0; i < nBite; i++) bites.push([r.range(-2.6, 2.6), r.range(0.16, 0.3), r.range(0.04, 0.1)]);
  const OT = 64,
    OL = new Float32Array(OT + 2);
  for (let i = 0; i <= OT + 1; i++) {
    const th = th0 + (span * Math.min(i, OT)) / OT,
      c = Math.cos(th),
      s = Math.sin(th);
    let e = off * c + Math.sqrt(1 - off * off * s * s);
    e *= 1 + oval * (c * c - s * s) + asym * s + 0.09 * (nz(c * 1.5 + sd + 9, s * 1.5 + 9) - 0.5);
    const ed = span / 2 - Math.abs(th);
    e +=
      0.04 * pointy * ss(0.6, 0, ed) +
      (th < 0 ? lobeL : lobeR) * ss(1.4, 0, ed) -
      0.05 * (1 - pointy) * ss(0.25, 0, ed);
    for (const bt of bites) {
      const q = (th - bt[0]) / bt[1];
      if (q > -1 && q < 1) e -= bt[2] * (1 - q * q) ** 1.5;
    }
    if (dying) e -= 0.04 * nz(c * 1.2 + sd + 9, s * 1.2 + 40);
    OL[i] = (e * R) / (1 + off * 0.5);
  }
  const tab = (T, u) => {
    const f = u * OT,
      i = f | 0;
    return T[i] + (T[i + 1] - T[i]) * (f - i);
  };
  let curl = null,
    lip = 0;
  const over = [];
  for (const hh of b.hits) if (!hh.o.dead && b.ride <= hh.o.ride && hh.ov > 0.005) over.push(wrap(hh.ang - b.yaw));
  if (b.nearF) over.push(wrap(Math.atan2(b.nearF.z - b.z, b.nearF.x - b.x) - b.yaw));
  const tiltA = r() * TAU,
    u1 = r(),
    th1 = r.range(-1.8, 1.8),
    u2 = r(),
    u3 = r();
  let best = null,
    bs = 9,
    low = b.hits.find((h) => h.ov > 0.02 && h.o.ride < b.ride && !h.o.dead);
  const aim = low && (b.curly || u1 < 0.6) ? clamp(wrap(low.ang - b.yaw), -1.8, 1.8) : th1;
  for (let k = 0; k <= 12; k++) {
    const th = b.curly ? -0.4 + k * 0.066 : -1.8 + k * 0.3;
    let sc = Math.abs(th - aim) * 0.3;
    for (const o of over) sc += Math.max(0, 1.5 - Math.abs(wrap(th - o))) * 4;
    if (sc < bs) {
      bs = sc;
      best = th;
    }
  }
  if (!dying && bs < 2) {
    if (b.curly)
      curl =
        u2 < 0.5
          ? {
              th: best,
              a: 2.7 - 0.7 * u2,
              d: 0.4 + 0.2 * u3,
              h: 0.022 + 0.016 * hash(b.seed, 3, 3),
              big: true,
              over: true,
            }
          : { th: best, a: 1.15 + 1.6 * (u2 - 0.5), d: 0.6, h: 0.045 + 0.02 * u3, big: true };
    else if (b.under.length > 1 && bs < 3 && !b.nearF && b.seed % 2 === 0) lip = 0;
    else if (u3 < 0.25 && !over.length) lip = Math.min(R * 0.08, r.range(0.005, 0.012)) * (1 + young * 0.5);
    else if (u1 < 0.7 + 0.2 * old + 0.2 * b.crowd - 0.2 * E.care)
      curl = { th: best, a: 0.6 + 0.6 * u2, d: 0.35 + 0.2 * u3, h: 0.014 + 0.008 * Math.min(1, b.crowd) };
  }
  let ccx = 0,
    ccz = 0,
    cd = 0,
    ck = 0,
    ca = 0,
    sna = 0,
    csa = 0,
    yb = 0;
  const shell = !!curl && curl.big && budget > 150,
    skin = mix3([0.1, 0.03, 0.028], [0.075, 0.036, 0.026], u3);
  const buoy = 0.003 + 0.0015 * r(),
    cup = R * mix(0.008, 0.05, young) * r.range(0.5, 1.5);
  const pk = Math.min(0.005, R * r.range(0.02, 0.04)) * (1 + 0.3 * old + 0.2 * E.stress),
    pf = r.range(1, 1.6) / R;
  const heap = b.under.length > 1 && bs < 3 && !curl?.big && !b.nearF && b.seed % 2 === 0,
    tilt = dying
      ? Math.min(0.014, R * r.range(0.07, 0.1))
      : heap
        ? Math.min(0.022, R * r.range(0.1, 0.18))
        : Math.min(0.006, R * r.range(0, 0.03));
  const tA = dying ? clamp(wrap(tiltA), -1.8, 1.8) : heap ? best : tiltA,
    tcx = Math.cos(tA),
    tcz = Math.sin(tA),
    clear = 0.0045,
    reachF = Math.max(deck.c * 0.8, R * 0.11);
  let touched = false;
  const hasU = b.under.length > 0;
  for (let i = 0; i < GM; i++) {
    const u = i / (GM - 1),
      th = th0 + span * u,
      c = Math.cos(th),
      s = Math.sin(th),
      e = tab(OL, u),
      tl = (c * tcx + s * tcz) * tilt;
    const dip = lip ? -lip * (0.5 + nz(c * 0.9 + sd + 20, s * 0.9 + 11)) : 0.001 + 0.0025 * nz(c + sd + 20, s + 7.5);
    for (let j = 0; j <= GK; j++) {
      const t = j / GK,
        k = i * GR + j,
        la = c * t * e,
        lb = s * t * e;
      const pu = j ? (nz(la * pf + sd + 20, lb * pf + 20) - 0.5) * 2.4 * pk * t : 0;
      let y;
      if (dying) y = 0.003 + tl * t - tilt * 0.3 + pu;
      else if (heap) y = Math.max(0.0014, buoy + pu + (tl + tilt * 0.5) * t * (tl > 0 ? 1 : 0.6));
      else {
        y = buoy + cup * t * t + pu + tl * t - dip * t ** 3;
        if (y < 0.0014) y = 0.0014;
      }
      Y0[k] = y;
      DV[k] = 0;
      FLR[k] = 0;
      if (hasU) {
        const f = deck.max(b.x + fx * la - fz * lb, b.z + fz * la + fx * lb, reachF);
        if (f > -0.5) {
          touched = true;
          DV[k] = FLR[k] = Math.max(0, (f > 0.03 ? 0.03 + (f - 0.03) * 0.5 : f) + clear - y);
        }
      }
    }
  }
  if (touched) {
    solvePlate(R, span);
    let sm = 0;
    for (let k = 0; k < GN; k++) sm += FLR[k];
    const heave = Math.min(0.003, (sm / GN) * 0.6);
    for (let k = 0; k < GN; k++) Y0[k] += Math.max(DV[k], heave);
  }
  if (curl && budget > 100) {
    ccx = Math.cos(curl.th);
    ccz = Math.sin(curl.th);
    const e = tab(OL, (curl.th - th0) / span);
    ca = curl.a;
    sna = Math.sin(ca);
    csa = Math.cos(ca);
    const ix = Math.round(((curl.th - th0) / span) * (GM - 1)) * GR,
      base = Math.max(Y0[ix + 3], Y0[ix + GK]),
      H_ = Math.max(0.008, Math.min(curl.h, R * (curl.big ? 0.6 : 0.3), 0.07 - base));
    yb = Y0[ix + 4];
    const kk = curl.big ? 0.45 : 1,
      rise = (kk / ca) * (1 - Math.cos(ca)) + (1 - kk) * sna;
    if (curl.over) {
      cd = e * (1 - curl.d);
      ck = Math.min(H_ / 2, (e * curl.d) / ca / 1.6);
    } else {
      const fl = Math.min(e * curl.d, curl.big ? 0.1 : 0.07, H_ / rise);
      cd = e - fl;
      ck = (fl * kk) / ca;
    }
  } else curl = null;
  b.cy = Math.max(0.002, Y0[2 + (GM >> 1) * GR]);
  b.flat = (!touched || DV[0] < 0.01) && !(curl && curl.big) && !heap;
  const P = plan(budget, R < 0.08 ? 10 : 12, budget > 160, curl || touched || dying ? 5 : 0);
  const { V, T: lv, n: nRows } = P,
    top = lv[lv.length - 1][0],
    cols = V * top;
  const pa = new Float32Array(V),
    fv = new Float32Array(V),
    rowT = new Float32Array(nRows),
    rowP = new Uint8Array(nRows);
  for (let i = 0; i < V; i++) {
    pa[i] = 0.75 + 0.5 * r();
    fv[i] = r.range(0.4, 0.55);
  }
  const curve = r.range(0.08, 0.16) / span;
  {
    let k = 0;
    for (const [p, cnt] of lv)
      for (let i = 0; i < cnt; i++, k++) {
        const q = (k + 1) / nRows;
        rowP[k] = p;
        rowT[k] = nRows > 2 ? 1 - (1 - q) ** (curl || touched ? 1.45 : 1.25) : q;
      }
  }
  if (nRows === 2) rowT[0] = 0.6;
  const v = r.range(0.72, 1.22) * mix(0.94, 1.04, E.I) * (touched ? 1.06 : 0.88 + 0.1 * (1 - Math.min(1, b.crowd))),
    hue = gv(r, 0.1);
  const aged = [
    BASE[0] * v * (0.92 + hue * 0.9 + 0.03 * E.I + 0.16 * old),
    BASE[1] * v,
    BASE[2] * v * (1 - hue * 1.4 - 0.1 * old),
  ];
  const G = mix3(aged, scale(cv.young, v), young * r.range(0.25, 0.6));
  const VC = [G[0] * 1.3 + 0.003, G[1] * 1.25, G[2] * 1.25],
    RC = mix3([0.042, 0.034, 0.022], [0.06, 0.03, 0.022], Math.max(cv.mottle, young * 0.7)),
    MC = [0.055, 0.024, 0.022];
  const HC = [0.042, 0.05, 0.021],
    YC = [0.072, 0.052, 0.024],
    BC = [0.048, 0.03, 0.018];
  const mott = cv.mottle * r.range(0.5, 1.1),
    rot = r(),
    decay = dying
      ? E.care > 0.75
        ? 0.55
        : 0.8
      : rot < 0.12 + 0.5 * E.stress
        ? clamp((age - 0.7) * 2 * neglect + (E.stress - 0.4) * age, 0, 0.45)
        : 0;
  const rimK = clamp(0.1 + 0.5 * old + 0.25 * young + 0.2 * cv.mottle, 0, 0.7) * r.range(0.4, 1.2),
    iR = 1 / R,
    nF = clamp(0.8 + nRows * 0.3, 1.5, 3.2);
  leafMat(m, G, 3, decay * 0.9, age, rnd, 0.35 + 0.2 * young, 1);
  const veinH = top >= 2 ? clamp(R * 0.008, 0.0005, 0.0014) * (dying ? 0.6 : 1) : 0;
  const colour = (la, lb, t, vw, pnl) => {
    const x = la * iR + sd + 10,
      z = lb * iR + 10,
      n1 = nz(x * nF, z * nF),
      n2 = nz(x * nF * 2.6, z * nF * 2.6);
    setC(G, 0.8 + 0.32 * n1 + 0.1 * n2);
    Q.r *= 0.92 + 0.16 * n2;
    if (mott > 0.05) {
      const q = nz(x * nF * 1.5 + 17, z * nF * 1.5 + 31) * 0.7 + n2 * 0.3;
      toC(MC, ss(0.62 - mott * 0.12, 0.72 - mott * 0.1, q) * mott * ss(0.15, 0.4, t));
    }
    if (vw > 0) toC(VC, vw);
    if (t > 0.85) toC(RC, Math.min(1, ss(0.85, 1, t) * rimK));
    if (decay > 0.02) {
      const side = -(la * tcx + lb * tcz) * iR;
      const q =
        decay * 0.75 +
        (dying ? 0.28 * side : -0.3) +
        0.9 * (n1 - 0.5) +
        0.35 * (n2 - 0.5) +
        0.35 * t * t +
        (pa[pnl] - 1) * 0.15 -
        vw * 0.3;
      toC(HC, ss(0.1, 0.5, q) * 0.8);
      toC(YC, ss(0.45, 0.85, q) * 0.8);
      toC(BC, ss(0.8, 1.25, q));
    }
  };
  const v0 = m.n,
    i0 = m.ni;
  Q.x = b.x;
  Q.y = W + Y0[0];
  Q.z = b.z;
  Q.u = Q.v = 0.5;
  Q.ao = 0.95;
  Q.fl = 0;
  colour(0, 0, 0, 0.5, 0);
  vert(m);
  const thick = clamp(R * 0.016, 0.0012, 0.0025);
  if (shell && curl) {
    m.n--;
    const NH = clamp(Math.round(Math.sqrt(budget / 18)), 3, 11),
      NU = 2 * NH + 1,
      NF = clamp(NH, 3, 8),
      NM = 4,
      NR = (NH * 1.5) | 0,
      W1 = NU + 1,
      bend = ck * ca;
    const outline = [],
      lifted = new Uint8Array(W1 * (NR + NM + NF + 1)),
      rows = [],
      L_ = [],
      R_ = [];
    let lo = 0,
      hi = 0;
    const mid = 0;
    for (let i = 0; i <= OT; i++) {
      const th = th0 + (span * i) / OT,
        la = Math.cos(th) * OL[i],
        lb = Math.sin(th) * OL[i],
        x = la * ccx + lb * ccz;
      outline.push([x, lb * ccx - la * ccz]);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    const arcK = (gv(r, 0.2) / R) * 0.8 + 0.1 / R,
      rip = r() * 6,
      H2 = [
        [[0, 0], ...outline.slice(0, OT / 2 + 1), [0, 0]],
        [[0, 0], ...outline.slice(OT / 2), [0, 0]],
        [...outline, outline[0]],
      ],
      lims = H2.map((h) => [Math.min(...h.map((p) => p[0])) + R * 0.02, Math.max(...h.map((p) => p[0])) - R * 0.01]);
    const cut = (h, x, k) => {
      x = clamp(x, lims[k][0], lims[k][1]);
      let a0 = 1e9,
        a1 = -1e9;
      for (let i = 0; i < h.length - 1; i++) {
        const p = h[i],
          q = h[i + 1];
        if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) {
          const w = mix(p[1], q[1], (x - p[0]) / (q[0] - p[0]));
          a0 = Math.min(a0, w);
          a1 = Math.max(a1, w);
        }
      }
      if (a1 < a0) a0 = a1 = mid;
      return [x, a0, a1];
    };
    lo += R * 0.02;
    hi -= R * 0.01;
    for (let j = 0; j < NR; j++) rows.push(mix(lo, cd, 1 - (1 - j / NR) ** 1.4));
    if (cd > 0) rows[rows.findIndex((x) => x >= -0.01)] = 0;
    for (let j = 0; j < NM; j++) rows.push(cd + (Math.min(bend, hi - cd) * j) / NM);
    for (let j = 0; j <= NF; j++) rows.push(mix(Math.min(cd + bend, hi), hi, (j / NF) ** 0.85));
    rows.forEach((x0, j) => {
      let sp2;
      if (x0 >= 0) {
        const [x, a0, a1] = cut(H2[2], x0, 2),
          a_ = clamp((x * -ccz) / ccx, a0, a1);
        sp2 = [
          [x, a0, a_],
          [x, a_, a1],
        ];
      } else sp2 = [cut(H2[0], x0, 0), cut(H2[1], x0, 1)];
      for (let i = 0; i <= NU; i++) {
        const [xq, a0, a1] = sp2[i > NH ? 1 : 0],
          w = mix(a0, a1, (i > NH ? i - NH - 1 : i) / NH),
          c1 = cd + arcK * w * w,
          x =
            xq <= 0
              ? xq
              : xq <= cd
                ? (xq / cd) * c1
                : c1 + ((xq - cd) / (lims[2][1] - cd)) * Math.max(0, lims[2][1] - c1),
          dd = j < NR ? -1 : x - c1,
          ph = Math.min(ca, Math.max(0, dd) / ck),
          on = Math.max(0, dd - bend),
          X = c1 + ck * Math.sin(ph) + on * csa,
          up = ck * (1 - Math.cos(ph)) + on * sna,
          fla = x * ccx - w * ccz,
          flb = x * ccz + w * ccx,
          th = clamp(
            i > NH
              ? Math.max(-span / 2, Math.atan2(flb, fla) < -2.5 ? span / 2 : Math.atan2(flb, fla))
              : Math.atan2(flb, fla) > 2.5
                ? -span / 2
                : Math.atan2(flb, fla),
            -span / 2,
            span / 2,
          ),
          u = (th - th0) / span,
          t = Math.min(1, Math.hypot(fla, flb) / tab(OL, u));
        let y =
          dd > 0 ? mix(Hp(u, t), yb, 0.8 * ss(0, bend, dd)) + up * (1 + 0.15 * Math.sin((w / R) * 3 + rip)) : Hp(u, t);
        lifted[j * W1 + i] = j >= NR ? 1 : 0;
        if (y > 0.06) y = 0.06 + 0.015 * Math.tanh((y - 0.06) / 0.015);
        const X1 = dd > 0 ? X : x,
          la = X1 * ccx - w * ccz,
          lb = X1 * ccz + w * ccx;
        Q.x = b.x + fx * la - fz * lb;
        Q.z = b.z + fz * la + fx * lb;
        Q.y = W + y;
        Q.u = 0.5 + 0.5 * t * Math.sin(th);
        Q.v = 0.5 + 0.5 * t * Math.cos(th);
        Q.fl = dd > 0 ? 0.02 : 0;
        colour(fla, flb, t, t < 0.2 ? 0.5 - t * 2.5 : 0, 0);
        Q.ao = 0.9 + 0.1 * t;
        const c4 = vert(m);
        if (j && i && i !== NH + 1) m.quad(c4 - W1 - 1, c4 - W1, c4, c4 - 1);
      }
      L_.unshift(v0 + j * W1);
      R_.push(v0 + j * W1 + NU);
    });
    for (let i = 1; i <= NH; i++) L_.push(v0 + i);
    for (let j = 1; rows[j] < 0; j++) L_.push(v0 + j * W1 + NH);
    for (let j = rows.findIndex((x) => x >= 0) - 1; j >= 0; j--) L_.push(v0 + j * W1 + NH + 1);
    for (let i = NH + 2; i < NU; i++) L_.push(v0 + i);
    L_.push(...R_);
    for (let i = NU - 1; i >= 0; i--) L_.push(v0 + (rows.length - 1) * W1 + i);
    b.i1 = m.ni;
    m.smooth(v0, i0);
    for (let j = 0; j < rows.length; j++)
      if (rows[j] >= 0) {
        const p = (v0 + j * W1 + NH) * 20 + 3,
          n_ = norm([0, 1, 2].map((k) => m.d[p + k] + m.d[p + 20 + k]));
        for (let k = 0; k < 3; k++) m.d[p + k] = m.d[p + 20 + k] = n_[k];
      }
    rimWall(m, L_, thick);
    underSkin(m, v0, i0, b.i1, thick * 0.8, lifted, skin);
    return;
  }
  let prev = -1,
    prevN = 0;
  const first = [],
    last = [];
  for (let ri = 0; ri < nRows; ri++) {
    const per = rowP[ri],
      pan = PANELS[per],
      n = V * per,
      base = m.n,
      t = rowT[ri];
    const fade = ss(0.12, 0.5, t) * ss(1.0, 0.8, t),
      g1 = ss(1.05, 0.65, t) * ss(0, 0.1, t),
      tt = t * t,
      ev = ss(0.85, 1, t) * 0.6;
    for (let i = 0; i <= n; i++) {
      const end = i === n,
        pnl = end ? V - 1 : (i / per) | 0,
        si = i - pnl * per,
        mir = per === 4 && pnl & 1 && si > 0 && !end,
        S_ = pan[end ? 0 : mir ? 4 - si : si];
      const fk = clamp((t - fv[pnl]) / 0.4),
        f_ = fk * fk * (3 - 2 * fk),
        f2 = ss(0, 0.4, fk) * ss(1, 0.9, t);
      let pos = S_[0] + (S_[1] - S_[0]) * f_;
      if (mir) pos = 1 - pos;
      pos += (si / per - pos) * ev;
      const w1 = S_[2],
        w2 = S_[3];
      let u = (pnl + pos) / V;
      u -= curve * Math.sin(th0 + span * u) * tt * Math.min(1, Math.min(u, 1 - u) * 5);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const th = th0 + span * u,
        c = Math.cos(th),
        s = Math.sin(th);
      const e = tab(OL, u);
      const pil = (1 - w1) * (1 - 0.8 * w2 * f2);
      const dh = veinH * fade * pil * pa[pnl];
      const rr = t * e,
        fla = c * rr,
        flb = s * rr;
      let la = fla,
        lb = flb,
        y = Hp(u, t) + dh;
      if (curl) {
        const dd = la * ccx + lb * ccz - cd;
        if (dd > 0) {
          const ph = Math.min(ca, dd / ck),
            on = Math.max(0, dd - ca * ck),
            sh = ck * Math.sin(ph) + on * csa - dd;
          la += ccx * sh;
          lb += ccz * sh;
          y += ck * (1 - Math.cos(ph)) + on * sna;
        }
      }
      if (y > 0.06) y = 0.06 + 0.015 * Math.tanh((y - 0.06) / 0.015);
      Q.x = b.x + fx * la - fz * lb;
      Q.z = b.z + fz * la + fx * lb;
      Q.y = W + y;
      Q.u = 0.5 + 0.5 * t * s;
      Q.v = 0.5 + 0.5 * t * c;
      Q.fl = y > 0.015 ? 0.03 * Math.min(1, (y - 0.015) / 0.03) : 0;
      const vw = top >= 2 ? Math.max(w1 * g1 * 0.5, w2 * f2 * 0.35) : 0;
      colour(fla, flb, t, t < 0.16 ? Math.max(vw, 0.5 - t * 3) : vw, pnl);
      Q.ao = 0.88 + 0.12 * ss(0, 0.8, t + 0.5 - Math.min(0.5, b.crowd * 0.4));
      vert(m);
    }
    first.push(base);
    last.push(base + n);
    if (prev < 0) for (let i = 0; i < n; i++) m.tri(v0, base + i + 1, base + i);
    else if (prevN === n) for (let i = 0; i < n; i++) m.quad(prev + i, prev + i + 1, base + i + 1, base + i);
    else
      for (let i = 0; i < prevN; i++) {
        const a = prev + i,
          f = base + i * 2;
        m.tri(a, a + 1, f + 1);
        m.tri(a, f + 1, f);
        m.tri(a + 1, f + 2, f + 1);
      }
    prev = base;
    prevN = n;
  }
  b.i1 = m.ni;
  m.smooth(v0, i0);
  if (P.rim) {
    const chain = [v0];
    for (let i = 0; i < nRows - 1; i++) chain.push(first[i]);
    for (let i = 0; i <= cols; i++) chain.push(prev + i);
    for (let i = nRows - 2; i >= 0; i--) chain.push(last[i]);
    chain.push(v0);
    rimWall(m, chain, thick);
  }
}

function underSkin(m, v0, i0, i1, th, lifted, col) {
  while (m.n + i1 - i0 >= m.cap) m.grow();
  const d = m.d,
    map = new Int32Array(m.n - v0).fill(-1);
  const g = (i) => {
    let o = map[i - v0];
    if (o >= 0) return o;
    o = map[i - v0] = m.n++;
    const a = i * 20,
      t = o * 20,
      k = 0.85 + 0.3 * nz(d[a + 6] * 9, d[a + 7] * 9);
    d.copyWithin(t, a, a + 20);
    const rb = 0.9 + 0.2 * Math.abs(Math.sin(Math.atan2(d[a + 6] - 0.5, d[a + 7] - 0.5) * 6));
    for (let c = 0; c < 3; c++) {
      d[t + c] -= d[a + 3 + c] * th;
      d[t + 3 + c] = -d[a + 3 + c];
      d[t + 8 + c] = col[c] * k * rb;
    }
    d[t + 6] = 0.5 + (d[a + 6] - 0.5) * 0.8;
    d[t + 7] = 0.5 + (d[a + 7] - 0.5) * 0.8;
    d[t + 16] = 3.7;
    return o;
  };
  for (let t = i0; t < i1; t += 3) {
    const a = m.idx[t],
      b = m.idx[t + 1],
      c = m.idx[t + 2];
    if (lifted[a - v0] + lifted[b - v0] + lifted[c - v0] > 1) {
      const A = g(a),
        Bq = g(b),
        C = g(c);
      m.tri(A, C, Bq);
    }
  }
}
function rimWall(m, chain, th) {
  const n = chain.length,
    base = m.n;
  while (m.n + n * 2 >= m.cap) m.grow();
  const d = m.d;
  for (let i = 0; i < n; i++) {
    const s = chain[i] * 20,
      p = chain[Math.max(0, i - 1)] * 20,
      q = chain[Math.min(n - 1, i + 1)] * 20;
    const tx = d[q] - d[p],
      ty = d[q + 1] - d[p + 1],
      tz = d[q + 2] - d[p + 2],
      nx = d[s + 3],
      ny = d[s + 4],
      nw = d[s + 5];
    let ox = ny * tz - nw * ty,
      oy = nw * tx - nx * tz,
      oz = nx * ty - ny * tx;
    const l = Math.hypot(ox, oy, oz) || 1;
    ox /= l;
    oy /= l;
    oz /= l;
    for (let k = 0; k < 2; k++) {
      const o = (base + i * 2 + k) * 20;
      for (let c = 0; c < 20; c++) d[o + c] = d[s + c];
      const dn = k ? th : 0,
        out = k ? th * 0.2 : 0;
      d[o] = d[s] - nx * dn + ox * out;
      d[o + 1] = d[s + 1] - ny * dn + oy * out;
      d[o + 2] = d[s + 2] - nw * dn + oz * out;
      const w = k ? 0.1 : 0.7,
        mx = ox + nx * w,
        my = oy + ny * w,
        mz = oz + nw * w,
        ml = Math.hypot(mx, my, mz) || 1;
      d[o + 3] = mx / ml;
      d[o + 4] = my / ml;
      d[o + 5] = mz / ml;
      const dk = k ? 0.7 : 0.9;
      d[o + 8] = mix(d[s + 8], 0.05, 0.35) * dk;
      d[o + 9] = mix(d[s + 9], 0.024, 0.25) * dk;
      d[o + 10] = d[s + 10] * dk;
    }
    if (i) {
      const a = base + i * 2 - 2;
      m.quad(a, a + 2, a + 3, a + 1);
    }
  }
  m.n += n * 2;
}

function frameUp(b, r, E, k) {
  const a = r() * TAU,
    t = [E.L[0] * 0.35 + Math.cos(a) * 0.6, 0, E.L[2] * 0.35 + Math.sin(a) * 0.6],
    U = norm([t[0] * k, 1, t[2] * k]);
  const X = norm(cross(U, [0.3, 0, 1])),
    Z = cross(X, U);
  return {
    U,
    X,
    Z,
    dir: (az, el) => {
      const c = Math.cos(el),
        ca = Math.cos(az) * c,
        sa = Math.sin(az) * c,
        e = Math.sin(el);
      return [X[0] * ca + Z[0] * sa + U[0] * e, X[1] * ca + Z[1] * sa + U[1] * e, X[2] * ca + Z[2] * sa + U[2] * e];
    },
  };
}

function bloom(B, m, b, W, cv, E, r, budget) {
  const R = b.R,
    F0 = frameUp(b, r, E, 0.18),
    c = [b.x, W + b.lift, b.z],
    op = ss(0.3, 1, b.open);
  B.node(b.c.node, 'bloom', [c, madd(c, F0.U, R * 0.6)], { r: [R, R * 0.6] });
  B.w(m, 0, 0);
  const total = clamp(Math.round(budget / 55), 12, 44),
    per = (budget * 0.84) / total,
    nu = per > 28 ? 4 : 2,
    nv = clamp(Math.floor((per / nu + 1) / 2), 3, 10);
  const at = (az, d, h) => madd(madd(c, F0.dir(az, 0), d), F0.U, h * R);
  const rc = R * 0.17,
    hc = [cv.heart[0] * 0.7, cv.heart[0] * 0.36, cv.heart[2] * 0.7],
    dome = r.range(-0.1, 0.15);
  leafMat(m, hc, 4, 0, 0.3, r(), 0.3);
  Q.sw = 0;
  Q.fl = 0;
  Q.ao = 0.88;
  stalk(
    m,
    [at(0, 0, -0.3), at(0, 0, 0), at(0, 0, 0.14), at(0, 0, 0.22), at(0, 0, 0.25)],
    0,
    0,
    budget > 800 ? 8 : 5,
    (t) => {
      mixC([0.07, 0.08, 0.035], hc, ss(0.3, 0.7, t));
    },
    (t) => (t < 0.1 ? 0.006 : t < 0.3 ? rc * 0.9 : t < 0.6 ? rc * 1.3 : t < 0.8 ? rc * 0.8 : 0.003),
  );
  const a0 = r() * TAU,
    perW = total >= 32 ? 10 : total >= 20 ? 8 : 6,
    sepal = mix3([0.09, 0.1, 0.05], cv.deep, 0.6);
  for (let i = 0; i < total; i++) {
    const sep = i < 3,
      j_ = i - 3,
      w_ = (j_ / perW) | 0,
      lev = sep ? 0 : (w_ + ((j_ % perW) / perW) * 0.6) / ((total - 3) / perW);
    const az = a0 + (sep ? (i * TAU) / 3 : (((j_ % perW) + w_ * 0.5) / perW) * TAU + w_ * 0.21) + gv(r, 0.09);
    const e0 = mix(mix(0.3, 1.0, lev ** 0.8) + dome, 1.2, (1 - op) * 0.8) + gv(r, 0.06) - (sep ? 0.08 : 0);
    const e1 = mix(mix(0.35, 1.7, lev ** 1.3) + dome, 2.0, (1 - op) * 0.7) + gv(r, 0.1);
    const L = R * mix(1.02, 0.66, lev ** 1.3) * r.range(0.92, 1.07) * (sep ? 0.85 : 1),
      Wd = Math.max(L, R * 0.8) * mix(0.28, 0.26, lev) * r.range(0.9, 1.1) * clamp(1.45 - total / 70, 0.95, 1.3);
    const swing = gv(r, 0.12),
      pts = [];
    let p = at(az, rc * mix(0.9, 1.35, lev), sep ? -0.02 : lev * 0.06);
    for (let j = 0; j <= nv; j++) {
      const t = j / nv,
        dl = (L * (1 - 0.5 * t) * 1.32) / nv;
      pts.push(p);
      p = madd(p, F0.dir(az + swing * t, mix(e0, e1, t ** mix(1, 1.8, lev))), dl);
    }
    const Fr = frames(pts, F0.dir(az, e0 + 1.57), gv(r, 0.12), gv(r, 0.25));
    const cupK = r.range(0.35, 0.6),
      val = r.range(0.92, 1.03) * mix(1, 0.93, lev),
      deep = mix3(cv.petal, cv.deep, clamp(0.5 + lev * 0.7 + gv(r, 0.15))),
      tipc = mix3(cv.blush, cv.deep, lev * 0.45);
    leafMat(m, deep, 4, 0, 0.3, r(), sep ? 0.4 : 0.7);
    ribbon(
      m,
      Fr,
      nu,
      (t) => Wd * Math.max(0.3 * (1 - t), Math.sin(Math.PI * (0.08 + 0.9 * t ** 1.15)) ** (cv.point * 0.85)) + 0.0004,
      (t, a, w) => Math.max(w, Wd * 0.6 * (1 - t)) * cupK * a * a * (1 - 0.3 * t),
      (t, a) => {
        if (sep) mixC(sepal, cv.petal, 0.5 * (1 - a) * t);
        else {
          mixC(cv.heart, deep, 0.7 + 0.3 * ss(0, 0.2, t), val * (0.72 + 0.28 * ss(0.05, 0.55, t)));
          toC(tipc, ss(0.3, 1.15, t + a * 0.35));
        }
        Q.ao = 0.86 + 0.14 * ss(0, 0.6, t);
        Q.sw = 0;
        Q.fl = 0.02 * t;
      },
    );
  }
  const ns = clamp(Math.floor((budget * 0.1) / 3), 0, 70),
    col = cv.heart;
  leafMat(m, col, 4, 0, 0.3, r(), 0.5);
  Q.fl = 0;
  Q.ao = 0.95;
  for (let i = 0; i < ns; i++) {
    const f = i / ns,
      az = i * GOLD,
      o = at(az, rc * mix(1.1, 0.6, f), 0.18),
      L = R * mix(0.33, 0.24, f) * r.range(0.85, 1.1);
    const el = mix(0.7, 1.2, f),
      tg = F0.dir(az + 1.5708, 0),
      wd = Math.max(0.0015, R * (ns > 40 ? 0.028 : 0.045));
    const p1 = madd(o, F0.dir(az, el), L * 0.55),
      p2 = madd(p1, F0.dir(az, el + r.range(0.6, 1.2)), L * 0.5),
      v = m.n,
      i0 = m.ni;
    for (let j = 0; j < 2; j++)
      for (const sg of [-1, 1]) {
        at3(madd(j ? p1 : o, tg, sg * wd), 0.5 + sg * 0.4, j / 2);
        setC(col, 0.7 + 0.25 * j);
        vert(m);
      }
    at3(p2, 0.5, 1);
    setC(col, 1.05);
    vert(m);
    m.quad(v, v + 1, v + 3, v + 2);
    m.tri(v + 2, v + 3, v + 4);
    m.smooth(v, i0);
  }
  B.anchor('bloom', at(0, 0, 0.3), F0.U, R * 0.8, 0);
}
function bud(B, m, b, W, cv, E, r, budget) {
  const L = b.R * 2.6,
    F0 = frameUp(b, r, E, 0.7),
    c = [b.x, W + b.lift - b.R * 0.2, b.z];
  B.node(b.c.node, 'bloom', [c, madd(c, F0.U, L)], { r: [L * 0.3, L * 0.1] });
  B.w(m, 0, 0);
  const n = clamp(Math.round(Math.sqrt(budget / 4)), 2, 7),
    seg = budget > 200 ? 12 : 4;
  leafMat(m, [0.06, 0.07, 0.03], 0, 0, 0.3, r(), 0.4, 1);
  Q.sw = 0;
  Q.fl = 0;
  Q.ao = 0.95;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(madd(c, F0.U, mix(-0.15, 1, i / n) * L));
  const prof = (t) => L * 0.3 * Math.max(0.02, Math.sin(Math.PI * (0.08 + 0.92 * t) ** 0.8)) ** 0.9;
  const v0 = m.n;
  stalk(m, pts, 0, 0, seg, (t) => mixC([0.07, 0.06, 0.03], [0.055, 0.08, 0.03], t), prof);
  for (let i = v0; i < m.n; i++) {
    const j = i - v0,
      seam = seg === 12 ? j % 3 === 0 : (j & 1) === 0,
      ring = (j / seg) | 0,
      t = ring / n,
      o = i * 20,
      cc = pts[ring];
    const q = 1 + (seg === 12 ? (seam ? -0.1 : 0.06) : 0) * ss(0.1, 0.5, t);
    for (let a = 0; a < 3; a++) m.d[o + a] = cc[a] + (m.d[o + a] - cc[a]) * q;
    if (seam && t > 0.35) for (let a = 0; a < 3; a++) m.d[o + 8 + a] = mix(m.d[o + 8 + a], cv.deep[a], 0.45);
  }
}
const SPK = [0.12, 0.1, 0.04],
  SHEATH = [0.065, 0.04, 0.025],
  DEAD = [0.085, 0.07, 0.04];

function context(B, S) {
  const env = B.env,
    E = site(S);
  const g0 = env.ground(S.x, S.z),
    W = Number.isFinite(env.water) && env.water > g0 - 1.5 && env.water < g0 + 1.2 ? env.water : g0 - 50;
  const hIn = clamp(S.h, 0.08, 4),
    cap =
      (Number.isFinite(B.cap) && B.cap > 0 ? B.cap : costOf('marginal', hIn, S.q)) * (S.hero || S.q > 0.7 ? 1.2 : 1);
  const ref = costOf('marginal', hIn, 0.5);
  const base = Math.max(g0, W);
  const f0 = Math.min(env.free(S.x, base + 0.05, S.z), env.free(S.x, base + hIn * 0.4, S.z));
  const relax = f0 < 0.02 ? f0 - 0.25 - hIn * 0.3 : 0;
  const solid = env.solid && f0 < 0.02;
  const free = relax
    ? (x, y, z) => Math.min(env.free(x, y, z) - relax, solid ? env.solid(x, y, z) : 9)
    : (x, y, z) => env.free(x, y, z);
  let gx = env.pool ? env.pool(S.x + 0.2, S.z) - env.pool(S.x - 0.2, S.z) : 0,
    gz = env.pool ? env.pool(S.x, S.z + 0.2) - env.pool(S.x, S.z - 0.2) : 0;
  let gl = Math.hypot(gx, gz);
  const near = env.pool && Math.abs(env.pool(S.x, S.z)) < 2 && gl > 1e-4;
  gx = near ? -gx / gl : 0;
  gz = near ? -gz / gl : 0;
  const C = { B, S, E, env, m: B.leaf, W, g0, base, cap, ref, hIn, free, wx: gx, wz: gz, rad: clamp(S.r, 0.04, 3) };
  C.H = hIn * mix(1.05, 0.82, E.stress);
  C.neglect = clamp(0.5 * (1 - E.care) + 0.8 * E.stress - 0.05);
  C.lx = E.L[0] * 0.8 + clamp(E.off[0] / hIn, -1, 1) * 1.2 + gx * 0.35;
  C.lz = E.L[2] * 0.8 + clamp(E.off[1] / hIn, -1, 1) * 1.2 + gz * 0.35;
  C.sway = (y) => clamp((y - base) / Math.max(0.3, hIn), 0, 1.3) ** 1.5 * clamp(0.35 + hIn * 0.35, 0.3, 0.8);
  C.clear = (pts, pad = 0.01) => {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      if (
        p[1] < env.ground(p[0], p[2]) + pad * 0.3 &&
        (p[1] - g0 > 0.06 || Math.hypot(p[0] - pts[0][0], p[2] - pts[0][2]) > 0.06)
      )
        return false;
      if (p[1] > base + 0.03 && free(p[0], p[1], p[2]) < pad) return false;
    }
    return true;
  };
  return C;
}
function arc(C, p, az, L, n, o) {
  const { env, W } = C,
    pts = [p.slice()];
  let el = o.el,
    a = az;
  let x = p[0],
    y = p[1],
    z = p[2],
    floating = false;
  const ca = Math.cos(az),
    sa = Math.sin(az),
    trop = (C.lx * ca + C.lz * sa) * (o.trop ?? 0.3);
  if (p[1] < W - 0.02 && L > (W - p[1]) * 1.2) {
    const d = W - p[1];
    L -= d;
    x += ca * d * 0.1;
    z += sa * d * 0.1;
    y = W;
    pts.push([x, y, z]);
    n--;
  }
  const ds = L / n;
  const wob = o.wob || 0,
    ph = o.ph || 0;
  for (let i = 1; i <= n; i++) {
    const t = (i - 0.5) / n;
    if (floating) {
      a += (o.turn || 0) / n + ((wob * Math.sin(t * 5 + ph)) / n) * 2;
      const nx = x + Math.cos(a) * ds,
        nz = z + Math.sin(a) * ds;
      const g = env.ground(nx, nz);
      x = nx;
      z = nz;
      y = Math.max(W + 0.003, g + 0.006);
      pts.push([x, y, z]);
      continue;
    }
    {
      const stiff = 1.5 + 1.3 * t;
      el -= ((o.droop || 0) * (0.35 + 0.65 * Math.abs(Math.cos(el)) + 0.25) * stiff * 0.5 + trop) / n;
    }
    const e = el;
    a += (o.turn || 0) / n + (wob ? ((wob * Math.sin(t * 4 + ph)) / n) * 3 : 0);
    x += Math.cos(e) * Math.cos(a) * ds;
    y += Math.sin(e) * ds;
    z += Math.cos(e) * Math.sin(a) * ds;
    if (e < 0 && t > 0.2) {
      const g = env.ground(x, z),
        fl = Math.max(g, W) + 0.004;
      if (y < fl) {
        y = fl;
        floating = true;
        if (o.noFloat) return null;
        const q = pts[pts.length - 1];
        if (i > 2 && q[1] - fl < ds * 0.8) {
          q[0] = mix(q[0], pts[pts.length - 2][0], -0.25);
          q[2] = mix(q[2], pts[pts.length - 2][2], -0.25);
          q[1] = fl + (q[1] - fl) * 0.55;
        }
      }
    }
    pts.push([x, y, z]);
  }
  pts.floating = floating;
  return pts;
}
function fit(C, p, az, L, n, o, pad = 0.01) {
  for (let k = 0; k < 7; k++) {
    const a = az + [0, 0.6, -0.6, 1.3, -1.3, 2.2, 0][k],
      l = L * (k > 4 ? 0.7 : 1),
      oo = k > 4 ? { ...o, el: Math.max(o.el, 1.4) } : o;
    const pts = arc(C, p, a, l, n, oo);
    if (pts && C.clear(pts, pad)) {
      pts.az = a;
      return pts;
    }
  }
  return null;
}
function root(C, x, z, sink = 0.03) {
  return [x, C.env.ground(x, z) - sink, z];
}
const lengthFor = (C, p, L) => L + Math.max(0, C.W - p[1]);
function leafCol(C, col, age, r, amt = 0.12) {
  const v = 1 + (r() - 0.5) * 2 * amt,
    o = Math.max(0, age - 0.55),
    y = Math.max(0, 0.3 - age),
    hh = (r() - 0.5) * amt,
    I = C.E.I - 0.5;
  return [
    col[0] * v * C.tn[0] * (1 + 0.25 * o + 0.5 * y + hh + 0.08 * I + 0.06 * C.E.stress),
    col[1] * v * C.tn[1] * (1 + 0.05 * o + 0.45 * y),
    col[2] * v * C.tn[2] * (1 - 0.12 * o - 0.05 * I),
  ];
}
function shadeLeaf(C, col, f, fl, baseC = null) {
  return (t, a) => {
    const fr = f[(t * (f.length - 1) + 0.5) | 0],
      y = fr.p[1] - C.base;
    setC(col, mix(0.62, 1.05, ss(0, 0.35, t)) * (1 - 0.05 * a));
    if (baseC) toC(baseC, ss(0.12, 0, t) * 0.8);
    Q.ao = mix(0.86, 1, ss(0, 0.5, t));
    Q.sw = C.sway(fr.p[1]);
    Q.fl = fl * t * (y > 0.01 ? 1 : 0);
  };
}
const upIn = (az) => [-Math.cos(az) * 0.8, 0.6, -Math.sin(az) * 0.8];
function sedge(C, r, budget) {
  const { B, m, E, S } = C,
    H = C.H,
    rad = C.rad,
    col0 = C.col.sedge;
  const det = budget / C.ref;
  let N = Math.round(clamp(40 + 90 * H * (0.5 + 0.8 * E.age) * C.V.dens, 16, 160));
  N = Math.round(N * clamp(0.6 + 0.4 * det, 0.75, 1.3));
  N = Math.max(4, Math.min(N, Math.floor(budget / 22)));
  const ns = Math.min(
    Math.floor(budget / 600),
    Math.round(clamp((E.age * 4 + E.I * 2) * (H > 0.3 ? 1 : 0) * (1 - E.stress * 0.6) * C.V.bloom, 0, 6)),
  );
  const each = Math.max(7, (budget - ns * 60) / N),
    nu = each > 30 ? 2 : 1,
    nv = clamp(Math.floor((each / nu + 1) / 2), 3, 12);
  const tufts = clamp(Math.round(3 + H * 5), 3, 8),
    T = [],
    a0 = r() * TAU;
  const crown = Math.min(rad * 0.5, (0.03 + H * 0.09) * mix(0.6, 1.2, E.age) * C.V.spread);
  const rid = C.rootNode;
  for (let k = 0; k < tufts; k++) {
    const az = a0 + k * GOLD;
    const mid = arc(C, root(C, S.x, S.z), az, lengthFor(C, root(C, S.x, S.z), H * 1.05), 4, { el: 1.35, droop: 1.6 });
    const irr = (1.3 - E.care * 0.6) * C.V.irr;
    T.push({
      c: C.spot(r, 0.45),
      az,
      k: clamp(1 + gv(r, 0.1) * irr, 0.75, 1.15),
      d: clamp(1 + gv(r, 0.2) * irr, 0.6, 1.45),
      id: B.node(rid, 'frond', mid, { up: [0, 1, 0], w: mid.map(() => rad * 0.25), fill: 0.4 }),
    });
  }
  const spreadA = clamp(clamp(rad / (H * 0.35), 0.5, 2) * mix(0.8, 1.1, E.age) * C.V.spread, 0.45, 2.2);
  for (let i = 0; i < N; i++) {
    const r = rngFor(E.seed * 31 + i, 21),
      tf = T[i % tufts],
      age = r() ** 0.9,
      dead = (r() < 0.1 * C.neglect + 0.02 * E.age && age > 0.5) || (i === 0 && C.neglect > 0.3);
    const a2 = dead ? 1 : age;
    const az = tf.az + gv(r, (0.45 * 5) / tufts + 0.35) * (0.7 + C.neglect * 0.6);
    const cr = crown * (0.3 + 0.7 * a2) * r.range(0.6, 1.1),
      p = root(C, tf.c[0] + Math.cos(az) * cr, tf.c[1] + Math.sin(az) * cr);
    const L = H * tf.k * (C.sub ? 1.1 : 1.2) * (1.12 - r() * 0.47 * clamp(C.V.irr, 0.6, 1.4)) * (dead ? 0.9 : 1);
    const el = mix(1.45, 1.2 - 0.2 * (spreadA - 1), a2) + gv(r, 0.07);
    const droop =
      (mix(0.8, 1.9, a2) * tf.d * r.range(0.7, 1.3) + E.stress * 0.5 + (0.7 - E.I) * 0.6 - E.care * 0.2) *
      Math.sqrt(clamp(spreadA, 0.6, 1.6)) *
      C.V.flop *
      (dead ? 1.5 : 1);
    const pts = fit(C, p, az, lengthFor(C, p, L), nv, {
      el,
      droop: Math.min(droop, C.sub ? 1.6 : 1.9),
      wob: 0.2,
      ph: r() * 6,
      turn: gv(r, 0.35),
      trop: 0.4,
    });
    if (!pts || pts.floating) continue;
    B.bind(tf.id);
    B.organ();
    B.w(m, 0, 0);
    const F = frames(pts, upIn(pts.az), gv(r, 0.35), gv(r, 0.8));
    const col = dead ? mix3(DEAD, col0, r.range(0.15, 0.45)) : leafCol(C, col0, a2 * 0.85, r);
    const dmg = dead ? 0.98 : r() < 0.15 + 0.4 * C.neglect ? r.range(0.2, 0.45) : 0.0;
    leafMat(m, col, 0, dmg, a2 * 0.9, r(), dead ? 0.3 : 0.75);
    const w =
      (0.005 + 0.008 * Math.sqrt(H)) *
      C.V.wide *
      r.range(0.7, 1.25) *
      clamp(1.5 - det * 0.4, 0.9, 1.3) *
      (dead ? 0.8 : 1);
    ribbon(
      m,
      F,
      nu,
      (t) => w * (0.8 + 0.2 * ss(0, 0.2, t)) * (1 - t ** 3) + 0.0003,
      (t, a, k) => k * 0.4 * a,
      shadeLeaf(C, col, F, dead ? 0.05 : 0.5, dead ? mix3(col, col0, 0.7) : [0.06, 0.045, 0.025]),
    );
  }
  for (let i = 0; i < ns; i++) {
    const az = r() * TAU,
      p = root(C, S.x, S.z),
      pts = fit(C, p, az, lengthFor(C, p, H * r.range(0.9, 1.15)), 6, { el: 1.42, droop: r.range(1.0, 1.8) });
    if (!pts) continue;
    B.node(rid, 'bloom', pts, { r: [0.003, 0.006] });
    B.organ();
    B.w(m, 0, 0);
    const col = leafCol(C, col0, 0.6, r);
    leafMat(m, col, 0, 0, 0.6, r(), 0.4);
    stalk(m, pts, 0.0025, 0.0015, 3, (t) => {
      setC(col, 0.9);
      Q.sw = C.sway(pts[Math.round(t * 6)][1]);
      Q.fl = 0;
      Q.ao = 0.95;
    });
    leafMat(m, SPK, 0, 0.1, 0.7, r(), 0.4);
    for (let k = 0; k < 3; k++) {
      const q = pts[6 - k];
      bead(
        m,
        q,
        dir(az + (k - 1) * 0.6, -1.1 + gv(r, 0.2)),
        0.03 + H * 0.05,
        0.005 + H * 0.005,
        [0.08, 0.09, 0.03],
        SPK,
        C.sway(q[1]) + 0.02,
      );
    }
  }
}
function leafProbe(e, daz, el, sag, L) {
  const o = [],
    d = dir(daz, 0),
    s = [-d[2], 0, d[0]];
  let q = e,
    a = el;
  for (let j = 0; j < 4; j++) {
    const w = L * 0.24 * (1 - j * 0.25);
    if (j) o.push(q);
    o.push(madd(q, s, w), madd(q, s, -w));
    q = madd(q, dir(daz, a), L / 4);
    a -= sag / 4;
  }
  o.push(q);
  return o;
}
function clash(A, Bq, tol) {
  const a0 = A[0],
    b0 = Bq[0];
  if (Math.abs(a0[0] - b0[0]) > 0.9 || Math.abs(a0[2] - b0[2]) > 0.9 || Math.abs(a0[1] - b0[1]) > 0.9) return false;
  for (const a of A)
    for (const b of Bq) {
      const dx = a[0] - b[0],
        dy = a[1] - b[1],
        dz = a[2] - b[2];
      if (dx * dx + dy * dy + dz * dz < tol * tol) return true;
    }
  return false;
}

const KINDS = {
  pickerel: {
    len: 0.95,
    w: 0.27,
    lobe: 0.23,
    at: 0.18,
    stem: [0.9, 0.3],
    el: [1.1, 0.45],
    n: 1,
    col: [0.029, 0.07, 0.03],
  },
  arrow: {
    len: 1.1,
    w: 0.2,
    lobe: 0.36,
    at: 0.1,
    stem: [0.92, 0.35],
    el: [1.2, 0.7],
    n: 1.1,
    col: [0.034, 0.076, 0.03],
  },
  thalia: {
    len: 1.35,
    w: 0.2,
    lobe: 0,
    at: 0.4,
    stem: [0.8, 0.38],
    el: [1.3, 0.85],
    n: 1.05,
    col: [0.03, 0.068, 0.04],
  },
};
function pickerel(C, r, budget, kind = 'pickerel') {
  const { B, m, E, S, V } = C,
    K = KINDS[kind],
    H = C.H;
  const N = clamp(Math.round((10 + 12 * H * (0.55 + 0.7 * E.age)) * V.dens * K.n), 5, 20),
    lim = Math.max(3, Math.floor(budget / 85));
  const a0 = r() * TAU,
    taken = C.taken,
    out = clamp(C.rad / (H * 0.35), 0.6, 1.8) * V.spread,
    lightAz = Math.atan2(E.L[2], E.L[0]);
  const plan = [];
  for (let i = 0; i < N; i++) {
    const age = (i / (N - 1)) * 0.7 + r() * 0.3,
      dead = age > 0.6 && r() < C.neglect * 0.12,
      L0 =
        clamp((0.1 + H * 0.2) * K.len, 0.07, 0.32 * K.len) *
        V.size *
        r.range(0.75, 1.15) *
        mix(0.8, 1.05, ss(0, 0.5, age)) *
        mix(1.1, 0.92, E.I);
    const d0 = C.spot(r, 0.5);
    for (let k = 0; k < 9; k++) {
      const L = L0 * (k > 5 ? 0.85 : 1),
        az = a0 + i * GOLD + gv(r, 0.4) + k * 0.9,
        p = root(C, d0[0] + Math.cos(az) * 0.02, d0[1] + Math.sin(az) * 0.02);
      const sh = H * mix(K.stem[0], K.stem[1], age) * r.range(0.75, 1.15);
      const pts = arc(C, p, az, lengthFor(C, p, sh), 6, {
        el: mix(1.5, 1.2 - 0.15 * (out - 1), age),
        droop: mix(0.3, 1.0, age) * out + (dead ? 1.3 : 0) + 0.2 * (1 - E.I),
        trop: 0.35,
        noFloat: true,
        wob: 0.25,
        ph: i * 1.3,
      });
      if (!pts || !C.clear(pts, 0.02)) continue;
      const e = pts[6];
      if (C.free(e[0], e[1], e[2]) < L * (k > 5 ? 0.2 : 0.45)) continue;
      const turnL = wrap(lightAz + Math.PI - az) * Math.min(1, Math.hypot(E.L[0], E.L[2]) * 2) * 0.35;
      const el = dead
          ? r.range(-1.1, -0.5)
          : Math.min(
              1.45,
              mix(K.el[0], K.el[1], age) + gv(r, 0.18) - E.stress * 0.3 + (E.I - 0.6) * 0.3 + (1 - V.flop) * 0.5,
            ),
        daz = az + clamp(turnL, -0.8, 0.8) + gv(r, 0.4),
        sag = mix(0.7, 1.3, age) * r.range(0.7, 1.3) * V.flop;
      const pr = leafProbe(e, daz, el, sag, L),
        tol = (L * (k < 6 ? 0.3 : 0.18)) / K.len ** 0.7,
        tip = pr[pr.length - 1];
      if (C.free(tip[0], tip[1], tip[2]) < 0.01 || tip[1] < Math.max(C.W, C.env.ground(tip[0], tip[2])) + 0.02)
        continue;
      if (k < 8 && taken.some((o) => clash(pr, o, tol) || clash([pts[4], pts[5]], o, tol * 0.6))) continue;
      plan.push({ L, pts, e, el, daz, sag, age, dead, seed: (r() * 1e6) | 0 });
      taken.push(pr, [pts[4], pts[5]]);
      break;
    }
  }
  const use =
    plan.length > lim
      ? plan.filter((_, i) => Math.floor((i * lim) / plan.length) !== Math.floor(((i - 1) * lim) / plan.length))
      : plan;
  const each = budget / Math.max(1, use.length),
    ct0 = B.tris;
  use.forEach(({ L, pts, e, el, daz, sag, age, dead, seed }, i) => {
    const r = rngFor(seed, 2),
      own = use.length < 10 || !(i & 1),
      id = own ? B.node(C.rootNode, 'stem', pts, { r: [0.007, 0.005] }) : C.last;
    C.last = id;
    B.bind(id);
    B.organ();
    B.w(m, 0, 0);
    const col = dead ? mix3(DEAD, K.col, 0.3) : leafCol(C, K.col, age * 0.8, r, 0.1),
      sc = mix3(col, [0.06, 0.085, 0.04], 0.4),
      rr = 0.0035 + L * 0.014;
    leafMat(m, sc, 0, 0, 0.4, r(), 0.4);
    const sw = C.sway(e[1]),
      share = Math.min(each * 1.5, (budget - (B.tris - ct0)) / (use.length - i)),
      seg = share > 250 ? 5 : 3,
      S6 = share > 100 ? pts : [pts[0], pts[2], pts[4], pts[6]];
    stalk(
      m,
      S6,
      0,
      0,
      seg,
      (t) => {
        mixC([0.045, 0.04, 0.025], sc, ss(0, 0.3, t));
        Q.sw = C.sway(S6[Math.round(t * (S6.length - 1))][1]);
        Q.fl = 0;
        Q.ao = 0.92;
      },
      (t) => rr * mix(1.1, 0.75, t) * (1 + 0.5 * ss(0.3, 0, t)),
    );
    const lb = Math.max(16, share - seg * 2 * (S6.length - 1)),
      nu = clamp(Math.round(lb / 90) * 2, lb > 36 ? 4 : 2, 10),
      nv = clamp(Math.floor((lb / nu + 1) / 2), 3, 20);
    const sp = [];
    let q = e.slice(),
      a = el;
    for (let j = 0; j <= nv; j++) {
      sp.push(q);
      q = madd(q, dir(daz, a), L / nv);
      a -= sag / nv;
    }
    const F = frames(sp, dir(daz, el + 1.5708), gv(r, 0.3), gv(r, 0.4));
    if (own) B.node(id, 'leaf', [sp[0], sp[nv >> 1], sp[nv]], { up: F[nv >> 1].N, w: [L * K.w, L * K.w, 0.01] });
    leafMat(m, col, K.lobe ? 1 : 2, dead ? 0.98 : r() < 0.1 + 0.35 * C.neglect * age ? 0.35 : 0, age * 0.85, r(), 0.7);
    heart(m, F, L, r, nu, nv, col, sw, age, K, V);
  });
}
function kidney(m, F, L, r, budget, col, sw, age, V) {
  const nr = budget > 200 ? 3 : budget > 60 ? 2 : 1,
    na = clamp(Math.round(budget / (2 * nr - 1)), 7, 32),
    f = F[0],
    f2 = F[F.length - 1];
  const R = L * 0.6,
    off = 0.35 * V.lobe * r.range(0.9, 1.1),
    gapA = r.range(0.3, 0.8),
    cup = mix(0.22, 0.06, age) * r.range(0.8, 1.2),
    wv = 0.035 * V.irr,
    ph = r() * 6,
    wk = r.range(1.05, 1.15) * V.wide,
    bendDown = -(f2.p[0] - f.p[0]) * f.N[0] - (f2.p[1] - f.p[1]) * f.N[1] - (f2.p[2] - f.p[2]) * f.N[2];
  const v0 = m.n,
    i0 = m.ni;
  const P = (x, y, h) => {
    Q.x = f.p[0] + f.S[0] * x + f.T[0] * y + f.N[0] * h;
    Q.y = f.p[1] + f.S[1] * x + f.T[1] * y + f.N[1] * h;
    Q.z = f.p[2] + f.S[2] * x + f.T[2] * y + f.N[2] * h;
    Q.u = 0.5 + clamp((0.4 * x) / R, -0.5, 0.5);
    Q.v = clamp(0.25 + (0.45 * y) / R);
  };
  P(0, 0, 0);
  setC(col, 1.25);
  Q.ao = 0.92;
  Q.sw = sw;
  Q.fl = 0;
  vert(m);
  for (let k = 1; k <= nr; k++) {
    const t = nr > 1 ? (k / nr) ** 0.9 : 1;
    for (let i = 0; i <= na; i++) {
      const th = -Math.PI + gapA / 2 + ((TAU - gapA) * i) / na,
        c = Math.cos(th),
        s = Math.sin(th),
        ed = Math.min(i, na - i) / na;
      const e = R * (off * c + Math.sqrt(1 - off * off * s * s)) * (1 - 0.25 * ss(0.08, 0, ed)),
        x = s * e * t * wk,
        y = c * e * t,
        vn = na > 12 && i % 3 === 0 ? 1 : 0;
      P(x, y, R * (cup * t * t + wv * t * t * Math.sin(th * 2 + ph)) - bendDown * Math.max(0, y / L) ** 2);
      setC(col, 0.9 + 0.2 * nz(s * t * 3 + ph + 5, c * t * 3 + 5) + vn * 0.12 * (1 - t * 0.5));
      Q.ao = 0.94 + 0.06 * t;
      Q.sw = sw + 0.06 * t;
      Q.fl = 0.35 * t;
      vert(m);
    }
  }
  const w = na + 1;
  for (let i = 0; i < na; i++) {
    m.tri(v0, v0 + 2 + i, v0 + 1 + i);
    for (let k = 1; k < nr; k++) {
      const a = v0 + 1 + (k - 1) * w + i;
      m.quad(a, a + 1, a + w + 1, a + w);
    }
  }
  m.smooth(v0, i0);
}
function heart(m, F, L, r, nu, nv, col, sw, age, K, V) {
  const wid = L * K.w * r.range(0.88, 1.12) * V.wide,
    lobe = L * K.lobe * r.range(0.8, 1.2) * V.lobe,
    b0 = K.at,
    asym = gv(r, 0.08),
    cupK = mix(0.5, 0.2, age) * r.range(0.7, 1.2),
    ph = r() * 6,
    sag = mix(0.15, 0.5, age),
    f1 = r.range(0.7, 1.3);
  const wAt = (t) =>
    wid *
    (t < b0
      ? (lobe ? 0.6 : 0.15) + (lobe ? 0.4 : 0.85) * Math.sqrt(1 - (1 - t / b0) ** 2)
      : (1 - ((t - b0) / (1 - b0)) ** 1.5) ** (K.lobe > 0.3 ? 0.8 : 1));
  const v0 = m.n,
    i0 = m.ni;
  for (let j = 0; j < nv; j++) {
    const t = (j / nv) ** 1.1,
      fi = t * nv,
      a_ = Math.min(nv - 1, fi | 0),
      fr = fi - a_,
      f = F[a_],
      g = F[a_ + 1],
      w = wAt(t);
    const px = mix(f.p[0], g.p[0], fr),
      py = mix(f.p[1], g.p[1], fr),
      pz = mix(f.p[2], g.p[2], fr);
    for (let i = 0; i <= nu; i++) {
      const s = (i / nu) * 2 - 1,
        a = Math.abs(s),
        x = s * w * (1 + asym * Math.sign(s));
      const back =
          lobe *
          (K.lobe > 0.3
            ? a * a * (1 - t) ** 4 + 0.5 * Math.sin(Math.PI * a) * (1 - t) ** 3
            : (Math.sin(Math.PI * a) * 0.9 + 0.35 * a) * (1 - t) ** 3),
        xx = K.lobe > 0.3 ? x + s * back * 0.35 : x;
      const y =
        w *
          (cupK * a * a * (1 - 0.5 * t) - sag * a ** 3 * t + 0.12 * a * a * Math.sin(t * 7 + ph + s)) *
          (s > 0 ? f1 : 2 - f1) -
        back * 0.35 * age;
      Q.x = px + f.S[0] * xx + f.N[0] * y - f.T[0] * back;
      Q.y = py + f.S[1] * xx + f.N[1] * y - f.T[1] * back;
      Q.z = pz + f.S[2] * xx + f.N[2] * y - f.T[2] * back;
      Q.u = 0.5 + 0.5 * s;
      Q.v = t;
      setC(col, 0.9 + 0.2 * noise(s * 2 + ph, t * 4) - 0.08 * (1 - ss(0, 0.2, t)));
      Q.ao = mix(0.92, 1, t);
      Q.sw = sw + 0.08 * t;
      Q.fl = 0.35 * t + 0.1 * a;
      vert(m);
    }
  }
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * (nu + 1) + i;
      m.quad(a, a + 1, a + nu + 2, a + nu + 1);
    }
  const f = F[nv];
  Q.x = f.p[0];
  Q.y = f.p[1];
  Q.z = f.p[2];
  Q.u = 0.5;
  Q.v = 1;
  setC(col);
  const tp = vert(m);
  for (let i = 0; i < nu; i++) m.tri(tp - nu - 1 + i, tp - nu + i, tp);
  m.smooth(v0, i0);
}
function pennywort(C, r, budget, scaleK = 1, off = [0, 0], tall = 0) {
  const { B, m, E, S, env, W } = C,
    H = (tall || clamp(C.H * 0.5, 0.06, 0.3) * scaleK ** 0.5) * C.V.stature,
    rad = clamp(C.rad * 1.3, 0.1, 0.5) * scaleK * C.V.spread;
  const LR = clamp(0.02 + H * 0.06, 0.016, 0.04) * mix(1.2, 0.92, E.I) * mix(0.85, 1.1, E.age) * C.V.size;
  let N = Math.round(clamp(((rad * rad) / (LR * LR)) * mix(1.0, 1.6, E.age), 8, 140));
  N = Math.max(4, Math.min(Math.max(N, Math.ceil(budget / 150)), Math.floor(budget / 26)));
  const each = budget / N,
    nr = each > 150 ? 3 : each > 60 ? 2 : 1,
    na = clamp(Math.round((each - (each > 50 ? 12 : 6) - 4) / (2 * nr - 1)), 6, 24);
  const cx = S.x + off[0],
    cz = S.z + off[1],
    runs = clamp(Math.round(N / 9), 3, 8),
    have = [],
    a0 = r() * TAU;
  let made = 0;
  for (let k = 0; k < runs; k++) {
    const per = Math.max(1, Math.floor(N / runs) + (k < N % runs ? 1 : 0));
    let az = a0 + (k / runs) * TAU + gv(r, 0.3),
      x = cx,
      z = cz;
    const rp = [root(C, x, z, 0.01)],
      steps = 4,
      dl = (rad * r.range(0.45, 1.15) * (1 + 0.3 * Math.cos(az - C.V.dir))) / steps;
    for (let j = 0; j < steps; j++) {
      az += gv(r, 0.4);
      const nx = x + Math.cos(az) * dl,
        nz = z + Math.sin(az) * dl,
        y = Math.max(env.ground(nx, nz) + 0.004, W - 0.004);
      if (C.free(nx, y + 0.05, nz) < 0.02 || (j && Math.abs(y - rp[rp.length - 1][1]) > 0.1)) break;
      x = nx;
      z = nz;
      rp.push([x, y, z]);
    }
    if (rp.length < 2)
      rp.push([x + Math.cos(az) * 0.01, Math.max(env.ground(x, z), W) + 0.003, z + Math.sin(az) * 0.01]);
    B.node(C.rootNode, 'frond', rp, { up: [0, 1, 0], w: rp.map(() => LR * 1.5), fill: 0.5 });
    B.organ();
    B.w(m, 0, 0);
    const rcol = [0.07, 0.07, 0.03];
    leafMat(m, rcol, 0, 0, 0.5, r(), 0.3);
    if (rp[rp.length - 1][1] > W)
      stalk(m, rp, 0.0025, 0.0018, 3, () => {
        setC(rcol);
        Q.sw = 0;
        Q.fl = 0;
        Q.ao = 0.9;
      });
    for (let j = 0; j < per; j++) {
      const f = (j + r()) / per,
        fi = f * (rp.length - 1),
        ii = Math.min(rp.length - 2, fi | 0),
        p = mix3(rp[ii], rp[ii + 1], fi - ii);
      p[1] = Math.max(p[1], Math.max(env.ground(p[0], p[2]), W) - 0.01);
      let e = null,
        da = 0;
      const L = LR * r.range(0.6, 1.3) * mix(1.1, 0.75, f),
        wet = env.ground(p[0], p[2]) < W - 0.01,
        fl = wet && f > 0.4 && r() < 0.2 + f * 0.4;
      for (let t = 0; t < 5; t++) {
        da = az + (j % 2 ? 1 : -1) * r.range(0.3, 2.2);
        const hh = fl ? 0 : H * mix(1.1, 0.45, f) * r.range(0.6, 1.05) * (1 + t * 0.08),
          oo = fl ? L * (1.5 + t) : (0.15 + 0.6 * r()) * Math.min(hh, 0.12) + L * 0.6;
        const qx = p[0] + Math.cos(da) * oo + C.lx * hh * 0.3,
          qz = p[2] + Math.sin(da) * oo + C.lz * hh * 0.3,
          g = Math.max(env.ground(qx, qz), W),
          q = [qx, fl ? g + 0.003 + (made % 7) * 0.0006 : Math.max(p[1] + hh, g + 0.03), qz];
        if (C.free(q[0], q[1] + 0.03, q[2]) < L) continue;
        if (
          t < 4 &&
          have.some((o) => Math.abs(o[1] - q[1]) < L * 0.7 && Math.hypot(o[0] - q[0], o[2] - q[2]) < L * 1.6)
        )
          continue;
        if (fl && t === 4 && have.some((o) => Math.abs(o[1] - q[1]) < 0.01 && Math.hypot(o[0] - q[0], o[2] - q[2]) < L))
          continue;
        e = q;
        break;
      }
      if (!e) continue;
      have.push(e);
      made++;
      const age = clamp(0.85 - f * 0.8 + gv(r, 0.15)),
        dead = r() < 0.1 * C.neglect,
        col = dead ? mix3(DEAD, C.col.penny, 0.3) : leafCol(C, C.col.penny, age * 0.85, r, 0.14);
      B.organ();
      B.w(m, 0, 0);
      const sw = fl ? 0 : C.sway(C.base + (e[1] - C.base) * 1.5);
      if (!fl) {
        leafMat(m, col, 0, 0, 0.4, r(), 0.4);
        const top = [e[0], e[1] + 0.0005, e[2]],
          pts = each > 50 ? [p, [mix(p[0], e[0], 0.3), mix(p[1], e[1], 0.6), mix(p[2], e[2], 0.3)], top] : [p, top];
        stalk(m, pts, 0.002, 0.0016, 3, (t) => {
          mixC(rcol, scale(col, 1.1), t);
          Q.sw = sw * t;
          Q.fl = 0;
          Q.ao = 0.92;
        });
      }
      leafMat(m, col, 1, dead ? 0.98 : 0, age * 0.8, r(), 0.8);
      disc(
        m,
        e,
        L,
        fl
          ? UP
          : norm([
              Math.cos(da) * 0.35 + E.L[0] * 0.4 + gv(r, 0.15),
              1,
              Math.sin(da) * 0.35 + E.L[2] * 0.4 + gv(r, 0.15),
            ]),
        na,
        nr,
        r,
        col,
        sw,
        fl,
      );
    }
  }
}
function disc(m, c, R, N, na, nr, r, col, sw, fl) {
  const X = norm(cross(N, [0.3, 0, 1])),
    Y = cross(N, X);
  const v0 = m.n,
    i0 = m.ni,
    cup = fl ? 0.02 : r.range(-0.05, 0.3),
    ph = r() * 6,
    wv = fl ? 0.03 : r.range(0.04, 0.09),
    rot = r() * TAU;
  const P = (a, b, h) => {
    Q.x = c[0] + X[0] * a + Y[0] * b + N[0] * h;
    Q.y = c[1] + X[1] * a + Y[1] * b + N[1] * h;
    Q.z = c[2] + X[2] * a + Y[2] * b + N[2] * h;
    Q.u = 0.5 + (0.4 * a) / R;
    Q.v = 0.3 + (0.25 * b) / R;
  };
  P(0, 0, 0);
  setC([col[0] * 1.5 + 0.01, col[1] * 1.3, col[2] * 1.3]);
  Q.sw = sw;
  Q.fl = 0;
  Q.ao = 0.92;
  vert(m);
  for (let k = 1; k <= nr; k++) {
    const t = nr === 2 && k === 1 ? 0.55 : k / nr;
    for (let i = 0; i < na; i++) {
      const a = rot + (i / na) * TAU,
        sc =
          1 +
          (na > 16 ? 0.05 * Math.cos((i / na) * TAU * 7) : i % 2 ? -0.05 : 0.03) * t * t +
          0.05 * Math.sin(a * 2 + ph),
        rr = R * t * sc;
      P(
        Math.cos(a) * rr,
        Math.sin(a) * rr,
        R * (cup * t * t + 0.08 * t - 0.06 * t * t + wv * t * t * Math.sin(a * 3 + ph)),
      );
      setC(col, (i % 2 ? 1.0 : 1.08) * (0.97 + 0.08 * t));
      Q.fl = fl ? 0 : 0.4 * t;
      Q.ao = 1;
      vert(m);
    }
  }
  for (let i = 0; i < na; i++) {
    const j = (i + 1) % na;
    m.tri(v0, v0 + 1 + i, v0 + 1 + j);
    for (let k = 1; k < nr; k++) {
      const o = v0 + 1 + (k - 1) * na;
      m.quad(o + i, o + na + i, o + na + j, o + j);
    }
  }
  m.smooth(v0, i0);
}
function bead(m, o, d, l, w, c0, c1, sw) {
  const s = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP)),
    u = cross(d, s),
    b0 = m.n,
    i0 = m.ni,
    c = madd(o, d, l * 0.45);
  Q.sw = sw;
  Q.fl = 0;
  Q.ao = 0.95;
  Q.u = 0.3;
  Q.v = 0.4;
  const P = (q, cc) => {
    Q.x = q[0];
    Q.y = q[1];
    Q.z = q[2];
    setC(cc);
    vert(m);
  };
  P(o, c0);
  P(madd(c, s, w), c1);
  P(madd(madd(c, s, -w * 0.5), u, w * 0.87), c1);
  P(madd(madd(c, s, -w * 0.5), u, -w * 0.87), c1);
  P(madd(o, d, l), c1);
  for (let k = 0; k < 3; k++) {
    const a = b0 + 1 + k,
      b = b0 + 1 + ((k + 1) % 3);
    m.tri(b0, b, a);
    m.tri(b0 + 4, a, b);
  }
  m.smooth(b0, i0);
}
function rush(C, r, budget) {
  const { B, m, E, S } = C,
    H = C.H,
    V = C.V,
    cr0 = clamp(C.rad * 0.45 * V.spread, 0.04, 0.28) * mix(0.7, 1.15, E.age),
    a0 = r() * TAU;
  const N = clamp(Math.min(Math.floor(budget / 36), Math.round((30 + 50 * H * (0.6 + 0.6 * E.age)) * V.dens)), 6, 140),
    each = budget / N,
    seg = 3,
    nv = clamp(Math.floor(each / 6), 3, 9);
  const T = [],
    groups = clamp(Math.round(N / 12), 3, 7);
  for (let k = 0; k < groups; k++) {
    const az = a0 + k * GOLD,
      d = cr0 * Math.sqrt((k + 0.3) / groups),
      c0 = C.spot(r, 0.6),
      x = c0[0] + Math.cos(az) * d,
      z = c0[1] + Math.sin(az) * d,
      p = root(C, x, z);
    T.push({
      x,
      z,
      az,
      k: clamp(0.95 + gv(r, 0.1) * V.irr, 0.65, 1.1),
      lean: r.range(0.06, 0.22) * (0.8 + C.neglect * 0.7) * V.flop,
      id: B.node(
        C.rootNode,
        'stem',
        [p, [x + Math.cos(az) * H * 0.12, C.base + H * 0.9, z + Math.sin(az) * H * 0.12]],
        { r: [0.03, 0.05] },
      ),
    });
  }
  const heads = E.age > 0.25,
    st0 = B.tris;
  for (let i = 0; i < N; i++) {
    const q = rngFor(E.seed * 13 + i, 41),
      tf = T[i % groups],
      [dx, dz] = q.inDisc(),
      sp = cr0 * 0.6,
      px = tf.x + dx * sp,
      pz = tf.z + dz * sp,
      p = root(C, px, pz);
    const out = Math.min(1.4, Math.hypot(px - S.x, pz - S.z) / cr0),
      az = Math.atan2(pz - S.z, px - S.x) + gv(q, 0.4),
      age = q(),
      dead = q() < 0.08 * C.neglect + 0.01;
    const L = H * tf.k * (1.12 - 0.5 * clamp(V.irr, 0.5, 1.4) * (1 - q() ** 0.6)) * (1 - 0.12 * out);
    const lean = 0.02 + tf.lean * (0.3 + out) + q() * 0.08,
      bust = q() < 0.04 + 0.1 * C.neglect;
    const ct = Math.min(each * 1.4, (budget - (B.tris - st0)) / (N - i)),
      hd = heads && !dead && !bust && q() < (0.3 + 0.3 * E.age) * V.bloom;
    const n = clamp(Math.floor((ct - (hd ? 6 : 0)) / (2 * seg)), 3, Math.max(3, nv));
    const pts = fit(C, p, az, lengthFor(C, p, L), n, {
      el: 1.5708 - lean,
      droop: (bust ? 1.2 : (0.4 + 0.6 * age * (0.5 + 0.5 * q())) * V.flop ** 1.5) + E.stress * 0.2,
      trop: 0.3,
      wob: 0.1,
      ph: i,
    });
    if (!pts) continue;
    B.bind(tf.id);
    B.organ();
    B.w(m, 0, 0);
    const col = dead ? mix3(DEAD, [0.08, 0.07, 0.04], 0.5) : leafCol(C, C.col.rush, age * 0.8, q),
      tipc = [0.09, 0.07, 0.035];
    leafMat(m, col, 0, dead ? 0.98 : 0, age * 0.8, q(), 0.5);
    const w = (0.0035 + H * 0.004) * V.wide * q.range(0.8, 1.25) * clamp(60 / N, 1, 1.4) ** 0.5,
      brownTip = q() < 0.3 + C.neglect ? 1 : 0;
    stalk(
      m,
      pts,
      0,
      0,
      seg,
      (t) => {
        const y = pts[Math.round(t * n)][1];
        setC(col, mix(0.65, 1.1, ss(0, 0.4, t)));
        if (t < 0.2) toC(SHEATH, 0.7 * (1 - t * 5));
        if (brownTip) toC(tipc, ss(0.8, 1, t) * 0.8);
        Q.sw = C.sway(y) * 0.8;
        Q.fl = 0.15 * t;
        Q.ao = mix(0.88, 1, t);
      },
      (t) => w * (1.15 - 0.95 * t ** 2),
    );
    if (hd && ct > n * 6 + 6) {
      const A = mix3(pts[n - 1], pts[n], 1 - 0.8 * Math.min(1, n / 5)),
        da = az + gv(q, 1),
        l = 0.015 + H * 0.025;
      leafMat(m, SPK, 0, 0.3, 0.8, q(), 0.4);
      for (let k = 0; k < (ct > n * 6 + 20 ? 3 : 1); k++)
        bead(
          m,
          A,
          norm(dir(da + (k - 1) * 0.6, q.range(-0.3, 0.6))),
          l * q.range(0.8, 1.3),
          l * 0.3,
          [0.07, 0.06, 0.03],
          mix3(SPK, [0.1, 0.06, 0.03], q()),
          C.sway(A[1]) * 0.8,
        );
    }
  }
}
function flag(C, r, budget) {
  const { B, m, E, S, V } = C,
    H = C.H,
    cr0 = clamp(C.rad * 0.5 * V.spread, 0.05, 0.35),
    a0 = C.wx || C.wz ? Math.atan2(C.wz, C.wx) + 1.57 + gv(r, 0.4) : r() * TAU;
  const nf = clamp(Math.min(Math.floor(budget / 90), Math.round((4 + 5 * H) * V.dens * (0.6 + 0.6 * E.age))), 2, 11),
    st0 = B.tris;
  const col0 = mix3(C.col.rush, [0.04, 0.07, 0.036], 0.5);
  for (let f = 0; f < nf; f++) {
    const az0 = f * GOLD + a0,
      d = cr0 * Math.sqrt(f / nf),
      c0 = f ? C.spot(r, 0.7) : [S.x, S.z],
      x = c0[0] + Math.cos(az0) * d,
      z = c0[1] + Math.sin(az0) * d,
      p0 = root(C, x, z),
      face = a0 + gv(r, 1.0 * V.irr),
      fh = H * (f ? 1.05 - r() * 0.35 * V.irr : 1.05);
    if (f && Math.abs(p0[1] - C.g0 + 0.03) > 0.25) continue;
    B.node(C.rootNode, 'frond', [p0, [x, C.base + fh, z]], {
      up: [-Math.sin(face), 0.2, Math.cos(face)],
      w: [0.04, fh * 0.25],
      fill: 0.5,
    });
    const left = budget - (B.tris - st0),
      fb = left / (nf - f),
      nl = clamp(Math.round(fb / 32), 3, 11),
      each = fb / nl,
      nu = each > 50 ? 2 : 1,
      nv = clamp(Math.floor((each / nu + 1) / 2), 4, 12);
    for (let i = 0; i < nl; i++) {
      const o = 1 - i / nl,
        sg = i % 2 ? 1 : -1,
        az = face + (sg < 0 ? Math.PI : 0) + gv(r, 0.18),
        dead = o > 0.7 && r() < 0.15 * C.neglect;
      const p = root(C, x + Math.cos(az) * 0.025 * o, z + Math.sin(az) * 0.025 * o);
      const pts = fit(C, p, az, lengthFor(C, p, fh * 1.12 * mix(1, 0.7, o) * r.range(0.9, 1.08)), nv, {
        el: 1.56 - (0.05 + o * 0.3) * V.spread,
        droop: (0.5 + 0.8 * o) * V.flop * r.range(0.8, 1.2) + E.stress * 0.3 + (dead ? 0.6 : 0),
        trop: 0.3,
        wob: 0.08,
        ph: f,
      });
      if (!pts) continue;
      B.organ();
      B.w(m, 0, 0);
      const F = frames(pts, [-Math.sin(face), 0.15, Math.cos(face)], gv(r, 0.4), gv(r, 0.9)),
        col = dead ? mix3(DEAD, col0, 0.35) : leafCol(C, col0, o * 0.8, r);
      leafMat(m, col, 0, dead ? 0.98 : r() < C.neglect * o ? 0.3 : 0, o * 0.8, r(), 0.65);
      const w = (0.006 + H * 0.011) * V.wide * r.range(0.85, 1.15);
      ribbon(
        m,
        F,
        nu,
        (t) => w * (0.7 + 0.3 * ss(0, 0.3, t)) * (1 - ss(0.5, 1.05, t)) + 0.0003,
        (t, a, k) => k * 0.2 * a,
        shadeLeaf(C, col, F, 0.3, SHEATH),
      );
    }
  }
}
function rosette(C, r, budget) {
  const { B, m, E, S } = C,
    V = C.V,
    H = clamp(C.H * 0.55 * C.V.stature, 0.1, 0.5),
    rad = clamp(Math.max(C.rad * 1.1, H * 0.9), 0.1, 0.6);
  const nR = clamp(Math.round(budget / 900), 1, rad > 0.4 ? 3 : 2),
    a0 = r() * TAU,
    centers = [[S.x, S.z, 1]];
  for (let k = 1; k < nR; k++) {
    const az = (C.wx || C.wz ? Math.atan2(C.wz, C.wx) + 1.4 * (k % 2 ? 1 : -1) : a0 + k * 2.6) + gv(r, 0.4),
      d = rad * 0.55,
      x = S.x + Math.cos(az) * d,
      z = S.z + Math.sin(az) * d;
    if (Math.abs(C.env.ground(x, z) - C.g0) < 0.2 && C.free(x, C.base + 0.1, z) > 0.05)
      centers.push([x, z, r.range(0.65, 0.85)]);
  }
  const taken = C.taken,
    plan = [],
    per = clamp(Math.round((12 + 8 * E.age) * V.dens * [0, 1.3, 0.85, 0.65][centers.length]), 6, 24);
  centers.forEach(([cx, cz, k0], ci) => {
    const br = r() * TAU,
      flw =
        E.age > 0.3 && E.stress < 0.7
          ? Math.min(
              Math.floor(budget / (350 * centers.length)),
              Math.round(((0.5 + 2.5 * E.I * E.age) * V.bloom) / Math.sqrt(centers.length)),
            )
          : 0;
    centers[ci].flw = [];
    for (let f = 0; f < flw; f++) {
      const az = br + f * 2.4 + 0.5,
        p = root(C, cx, cz),
        pts = fit(C, p, az, lengthFor(C, p, H * k0 * r.range(0.95, 1.2)), 3, {
          el: 1.45,
          droop: 0.35,
          trop: 0.3,
          noFloat: true,
        });
      if (pts) {
        centers[ci].flw.push(pts);
        taken.push([pts[3], mix3(pts[3], pts[2], 0.6)]);
      }
    }
    for (let i = 0; i < per; i++) {
      const age = i / (per - 1),
        L0 =
          clamp(H * 0.42, 0.06, 0.17) *
          0.9 *
          V.size *
          k0 ** 0.7 *
          r.range(0.8, 1.15) *
          mix(1.1, 0.92, E.I) *
          mix(0.8, 1.05, age),
        dead = age > 0.7 && r() < C.neglect * 0.15;
      for (let k = 0; k < 8; k++) {
        const L = L0 * (k > 5 ? 0.85 : 1),
          az = br + i * GOLD + gv(r, 0.3) + k * 0.7,
          p = root(C, cx + Math.cos(az) * rad * 0.15, cz + Math.sin(az) * rad * 0.15);
        const pts = arc(C, p, az, lengthFor(C, p, H * k0 * mix(0.95, 0.75, age) * r.range(0.75, 1.2)), 4, {
          el: mix(1.4, 1.05, age),
          droop: mix(0.5, 1.2, age) * V.spread + (dead ? 0.6 : 0),
          trop: 0.3,
          noFloat: true,
        });
        if (!pts || !C.clear(pts, 0.015)) continue;
        const e = pts[4];
        if (C.free(e[0], e[1] + 0.03, e[2]) < L * (k > 5 ? 0.2 : 0.5)) continue;
        const el = dead ? -0.4 : mix(0.9, 0.15, age) + (1 - V.flop) * 0.5 + gv(r, 0.18),
          daz = az + gv(r, 0.4),
          sag = mix(0.3, 0.9, age) * r.range(0.7, 1.2) * V.flop;
        const pr = leafProbe(e, daz, el, sag, L),
          tip = pr[pr.length - 1];
        if (tip[1] < Math.max(C.W, C.env.ground(tip[0], tip[2])) + 0.015 || C.free(tip[0], tip[1], tip[2]) < 0.01)
          continue;
        if (k < 7 && taken.some((o) => clash(pr, o, L * (k < 5 ? 0.32 : 0.22)))) continue;
        taken.push(pr);
        plan.push({ ci, L, pts, e, el, daz, sag, age, dead, seed: (r() * 1e6) | 0 });
        break;
      }
    }
  });
  plan.sort((a, b) => (a.seed % 997) - (b.seed % 997));
  const n = Math.min(plan.length, Math.max(3, Math.floor(budget / 60)));
  const ids = centers.map(([x, z, k]) =>
    B.node(C.rootNode, 'stem', [root(C, x, z), [x, C.base + H * k * 0.6, z]], { r: [0.03, 0.02] }),
  );
  const nF = centers.reduce((s, c) => s + c.flw.length, 0),
    fB = nF * clamp((budget * 0.18) / (nF || 1), 60, 200),
    lB = budget - fB;
  for (let i = 0; i < n; i++) {
    const { ci, L, pts, e, el, daz, sag, age, dead, seed } = plan[i],
      q = rngFor(seed, 4);
    const share = Math.min((lB / n) * 1.4, (lB - (B.tris - C.t0)) / (n - i)),
      col = dead ? mix3(DEAD, C.col.broad, 0.3) : leafCol(C, C.col.broad, age * 0.8, q, 0.1),
      sc = mix3(col, [0.07, 0.08, 0.035], 0.5);
    const S4 = share > 120 ? pts : [pts[0], pts[2], pts[4]],
      rr = 0.003 + L * 0.022,
      sw = C.sway(C.base + (e[1] - C.base) * 1.2);
    B.bind(ids[ci]);
    B.organ();
    B.w(m, 0, 0);
    leafMat(m, sc, 0, 0, 0.4, q(), 0.4);
    stalk(m, S4, rr * 1.2, rr * 0.8, 3, (t) => {
      mixC([0.08, 0.06, 0.035], sc, ss(0, 0.4, t));
      Q.sw = sw * t;
      Q.fl = 0;
      Q.ao = 0.92;
    });
    const lb = Math.max(12, share - (S4.length - 1) * 6),
      nv = 4;
    const sp = [];
    let pp = e.slice(),
      a = el;
    for (let j = 0; j <= nv; j++) {
      sp.push(pp);
      pp = madd(pp, dir(daz, a), L / nv);
      a -= sag / nv;
    }
    const F = frames(sp, dir(daz, el + 1.5708), gv(q, 0.25), gv(q, 0.3));
    if (i < 8) B.node(ids[ci], 'leaf', [sp[0], sp[nv >> 1], sp[nv]], { up: F[nv >> 1].N, w: [L * 0.4, L * 0.4, 0.01] });
    const rnd = q();
    leafMat(m, col, 0, dead ? 0.98 : q() < 0.08 + 0.3 * C.neglect * age ? 0.3 : 0, age * 0.8, rnd, 0.55);
    kidney(m, F, L, q, lb, col, sw, age, V);
  }
  for (let ci = 0; ci < centers.length; ci++)
    for (const pts of centers[ci].flw) {
      const e = pts[3],
        sw = C.sway(C.base + (e[1] - C.base) * 1.2),
        sc = mix3(C.col.broad, [0.07, 0.08, 0.035], 0.5);
      B.bind(ids[ci]);
      B.organ();
      B.w(m, 0, 0);
      leafMat(m, sc, 0, 0, 0.3, r(), 0.4);
      stalk(m, pts, 0.004, 0.003, 3, (t) => {
        setC(sc);
        Q.sw = sw * t;
        Q.fl = 0;
        Q.ao = 0.92;
      });
      const each = fB / nF - 18,
        A = norm(add(sub(e, pts[2]), [E.L[0] * 0.05, 0.1, E.L[2] * 0.05]));
      cupFlower(m, e, A, clamp(H * 0.08, 0.015, 0.03), V.flower, each, r, sw);
    }
}
function cupFlower(m, c, A, R, col, budget, r, sw) {
  const X = norm(cross(A, [0.3, 0, 1])),
    Z = cross(A, X),
    nv = budget > 60 ? 3 : 2,
    n = 5;
  for (let i = 0; i < n; i++) {
    const az = (i / n) * TAU + gv(r, 0.1),
      D = add(scale(X, Math.cos(az)), scale(Z, Math.sin(az))),
      pts = [c],
      el = 0.5 + gv(r, 0.15);
    for (let j = 1; j <= nv; j++)
      pts.push(
        madd(pts[j - 1], norm(add(scale(D, Math.cos(el + j * 0.15)), scale(A, Math.sin(el + j * 0.15)))), R / nv),
      );
    leafMat(m, col, 4, 0, 0.3, r(), 0.6);
    ribbon(
      m,
      frames(pts, A),
      2,
      (t) => R * (0.25 + 0.35 * Math.sin(Math.PI * t * 0.8)),
      (t, a, w) => w * 0.4 * a,
      (t) => {
        setC(col, 0.7 + 0.3 * t);
        Q.sw = sw;
        Q.fl = 0;
        Q.ao = 1;
      },
    );
  }
  leafMat(m, [0.2, 0.13, 0.02], 4, 0, 0.3, r(), 0.3);
  bead(m, c, A, R * 0.5, R * 0.35, [0.25, 0.15, 0.02], [0.15, 0.13, 0.02], sw);
}
const HABITS = [
  [0.8, 0.85, 1.06],
  [0.9, 1.15, 1],
  [1, 0.95, 0.97],
  [1.2, 0.9, 1.03],
  [1.35, 1.25, 0.95],
];
const GROW = {
  sedge,
  rush,
  flag,
  rosette,
  pickerel,
  arrow: (C, r, b) => pickerel(C, r, b, 'arrow'),
  thalia: (C, r, b) => pickerel(C, r, b, 'thalia'),
  pennywort: (C, r, b) => pennywort(C, r, b, 1, [0, 0], clamp(C.H * 0.85, 0.06, 0.3)),
};
const FORMS = Object.keys(GROW);
function habit(C, seed) {
  const vr = rngFor(seed, 61),
    tv = vr.range(0.85, 1.12),
    th_ = vr.range(-1, 1);
  C.tn = [tv * (0.95 + 0.13 * th_), tv, tv * (1.06 - 0.22 * th_)];
  const dens = vr.range(0.75, 1.25),
    wide = vr.range(0.78, 1.3) / Math.sqrt(dens),
    la = vr() * TAU,
    lk = vr.range(0.05, 0.35),
    HABIT = vr.pick(HABITS);
  C.V = {
    dens,
    wide: clamp(wide, 0.72, 1.35),
    size: clamp(vr.range(0.85, 1.15) / Math.sqrt(dens), 0.8, 1.25),
    flop: HABIT[0] * vr.range(0.9, 1.1),
    spread: HABIT[1] * vr.range(0.9, 1.1),
    irr: vr.range(0.8, 1.45),
    bloom: vr() < 0.3 ? 0.2 : vr.range(0.6, 1.3),
    lobe: vr.range(0.75, 1.25),
    stature: mix(1.12, 0.85, ss(0.6, 1.4, HABIT[0])) * vr.range(0.93, 1.05),
    dir: la,
    flower: vr() < 0.5 ? [0.32, 0.3, 0.25] : [0.32, 0.23, 0.06],
  };
  C.H *= HABIT[2] * 1.05;
  C.lx += Math.cos(la) * lk;
  C.lz += Math.sin(la) * lk;
  C.spot = (r, k) => {
    const u = (r() * 2 - 1) * C.rad * k * 1.3,
      w = (r() * 2 - 1) * C.rad * k * 0.6,
      x = C.S.x + C.ax * u + C.ax_ * w,
      z = C.S.z + C.az * u - C.az_ * w;
    return Math.abs(C.env.ground(x, z) - C.g0) < 0.2 && !(C.env.path?.(x, z) < 0.1) ? [x, z] : [C.S.x, C.S.z];
  };
  C.t0 = C.B.tris;
  C.rootNode = C.B.node(
    -1,
    'stem',
    [
      [C.S.x, C.g0 - 0.03, C.S.z],
      [C.S.x, C.base + 0.04, C.S.z],
    ],
    { r: [0.04, 0.03] },
  );
  return C;
}

function buildEdge(B, S) {
  const C = context(B, S),
    E = C.E,
    r = rngFor(E.seed, 5),
    rr = rngFor(E.seed, 9),
    h = C.hIn,
    tall = ss(0.3, 0.9, h);
  const wts = {
    sedge: 0.9,
    rush: 0.3 + 0.4 * tall,
    flag: 0.4 + 0.6 * tall,
    rosette: 1.4 - 1.25 * tall,
    pickerel: 0.6 + 0.6 * tall,
    arrow: 0.6 + 0.4 * tall,
    thalia: 0.1 + 1.3 * tall,
    pennywort: Math.max(0, 0.8 - tall),
  };
  let pick =
      ((E.seed * 0.6180339887 +
        0.31 * hash(E.seed >> 3, 5, 1) +
        0.5 * hash((S.x * 1.1 + 99) | 0, (S.z * 1.1 + 99) | 0, 7)) %
        1) *
      FORMS.reduce((a, f) => a + wts[f], 0),
    fi = 0;
  while (fi < FORMS.length - 1 && (pick -= wts[FORMS[fi]]) > 0) fi++;
  const forced = FORMS.includes(S.form),
    form = forced ? S.form : FORMS[fi];
  const along = C.wx || C.wz ? Math.atan2(C.wz, C.wx) + 1.5708 : r() * TAU;
  C.ax = C.az_ = Math.cos(along);
  C.az = C.ax_ = Math.sin(along);
  C.col = {
    sedge: [0.031, 0.074, 0.034],
    penny: [0.04, 0.094, 0.03],
    rush: [0.027, 0.066, 0.037],
    broad: [0.027, 0.068, 0.027],
  };
  C.taken = [];
  const sh_ = (r() - 0.5) * 0.7;
  C.lx += C.ax * sh_;
  C.lz += C.az * sh_;
  const t0 = B.tris,
    left = () => C.cap - (B.tris - t0),
    H0 = C.H,
    lx0 = C.lx,
    lz0 = C.lz;
  const grassy = form === 'sedge' || form === 'rush' || form === 'flag';
  const comps = [];
  if (!forced && C.cap > 500) {
    const nC = C.cap > 1200 ? 2 : 1,
      sg = r() < 0.5 ? 1 : -1;
    const pool = grassy
      ? ['rosette', 'pickerel', 'arrow', 'sedge', 'pennywort']
      : ['sedge', 'rush', 'rosette', 'flag', 'arrow'];
    for (let k = 0; k < nC; k++)
      for (let t = 0; t < 4; t++) {
        const a = along + ((k % 2 ? -sg : sg) < 0 ? Math.PI : 0) + gv(r, 0.5) + (k === 2 ? 0.6 : 0),
          d = (C.rad + 0.03) * r.range(0.55, 0.95),
          x = S.x + Math.cos(a) * d,
          z = S.z + Math.sin(a) * d,
          g = C.env.ground(x, z),
          yb = Math.max(g, C.W);
        if (Math.abs(g - C.g0) > 0.2 || C.env.path?.(x, z) < 0.15 || g < C.W - 0.45 || C.free(x, yb + 0.2, z) < 0.08)
          continue;
        let f = k === 0 && KINDS[form] ? r.pick(['sedge', 'flag', 'sedge']) : r.pick(pool);
        if ((f === form || comps.some((c) => c.f === f)) && t < 3) continue;
        comps.push({
          ...C,
          S: { ...S, x, z },
          E: { ...E, seed: E.seed + 101 * (k + 1) },
          g0: g,
          base: yb,
          H: H0 * r.range(0.5, 0.85),
          rad: C.rad * 0.5,
          sub: 1,
          lx: lx0 + Math.cos(a) * 0.2,
          lz: lz0 + Math.sin(a) * 0.2,
          f,
        });
        break;
      }
  }
  habit(C, E.seed);
  GROW[form](C, r, C.cap * [0.97, 0.7, 0.6][comps.length]);
  comps.forEach((c, k) => {
    habit(c, c.E.seed);
    GROW[c.f](c, rngFor(c.E.seed, 5), (left() / (comps.length - k)) * 0.97);
  });
  if (left() > Math.max(200, C.cap * 0.2))
    pennywort(C, rr, left() * 0.97, 0.9, [C.wx * C.rad * 0.4, C.wz * C.rad * 0.4]);
  if (B.tris - t0 < C.cap * 0.15) {
    const f0_ = C.free(S.x, C.base + 0.1, S.z),
      g = C.free;
    C.free = (x, y, z) => g(x, y, z) - Math.min(0, f0_) + 0.3;
    rush(C, rr, clamp(C.cap * 0.5, 150, 800));
  }
}
export const CATALOG = {
  lily: { kind: 'broad', stiff: 0.95, build: PAD.lilies(buildLily) },
  marginal: { kind: 'grass', stiff: 0.25, build: buildEdge },
};
