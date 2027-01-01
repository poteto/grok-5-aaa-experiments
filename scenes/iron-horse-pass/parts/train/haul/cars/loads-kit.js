//
import { K, MOVE, moving, legacy, HM, HV } from '../core/mat.js';
import {
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp,
  lerp3,
  clamp,
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  roundPath,
  sagPath,
  rotV,
  triangulate,
  polyArea,
} from '../../model/geo.js';
import { rng, shade, mixc, extrudeX, extrudeY, sideDecal, endDecal } from '../../model/cars/kit.js';
import { hull2 } from '../../model/parts.js';
import { decalUV } from '../../model/decals.js';

export {
  K,
  MOVE,
  moving,
  legacy,
  HM,
  HV,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp,
  lerp3,
  clamp,
  xfT,
  xfS,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfBasis,
  xfAlongY,
  xfAlongX,
  xfPoint,
  roundPath,
  sagPath,
  rotV,
  triangulate,
  rng,
  shade,
  mixc,
  extrudeX,
  extrudeY,
  sideDecal,
  endDecal,
  hull2,
};
const TAGS = globalThis.LOADS_TAGS;
export const PI = Math.PI,
  TAU = PI * 2;
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const sstep = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

//
export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
//
const LAT = new Float64Array(131072).fill(-1);
const lat = (i, j) => {
  if (i < -64 || i > 959 || j < -32 || j > 95) return hash2(i, j);
  const k = ((j + 32) << 10) | (i + 64);
  let v = LAT[k];
  if (v < 0) v = LAT[k] = hash2(i, j);
  return v;
};
export function noise2(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    h = y - j,
    u = f * f * (3 - 2 * f),
    v = h * h * (3 - 2 * h);
  const a = lat(i, j),
    b = lat(i + 1, j),
    c = lat(i, j + 1),
    d = lat(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y) =>
  noise2(x, y) * 0.55 + noise2(x * 2.1 + 7.3, y * 2.1 + 1.9) * 0.3 + noise2(x * 4.3 + 3.1, y * 4.3 + 9.2) * 0.15;

//
export const C = {
  green: [0.1, 0.36, 0.2],
  green2: [0.14, 0.42, 0.24],
  greenD: [0.06, 0.22, 0.13],
  red: [0.62, 0.11, 0.07],
  red2: [0.7, 0.14, 0.08],
  redD: [0.42, 0.08, 0.06],
  black: [0.13, 0.13, 0.135],
  soot: [0.1, 0.095, 0.09],
  steel: [0.8, 0.8, 0.78],
  steelD: [0.58, 0.58, 0.57],
  brass: [0.92, 0.7, 0.32],
  copper: [0.82, 0.48, 0.33],
  iron: [0.22, 0.2, 0.19],
  chain: [0.27, 0.23, 0.2],
  cream: [0.86, 0.76, 0.52],
  timber: [0.55, 0.45, 0.35],
  timberOld: [0.46, 0.41, 0.36],
  timberGrey: [0.5, 0.48, 0.45],
  fresh: [0.8, 0.63, 0.42],
  rope: [0.66, 0.56, 0.4],
};

let seedN = 17;
/*
 */
export function begin(g, seed, trim) {
  seedN = seed & 255;
  g.culling = true;
  g.wear = 0;
  const need = [80000, 24000, 8000][g.lod] || 0;
  while (g.cap < need) g.grow();
  if (trim) {
    const P = Object.getPrototypeOf(g),
      k = trim.seg || 1,
      bev = trim.bev || 0;
    g.seg = (n, min = 4) => Math.max(Math.min(min, n), Math.round(n * k));
    g.box = (c, s, b = 0.01, o) =>
      !TAGS &&
      (b < bev || b <= 0) &&
      !(o && (o.sub || o.flatWear)) &&
      g.xf[0] === 1 &&
      g.xf[4] === 1 &&
      !g.xf[9] &&
      !g.xf[10] &&
      !g.xf[11]
        ? plainBox(g, c, s, o || NO)
        : P.box.call(g, c, s, b < bev ? 0 : b, o);
    g.extrude = (p, z0, z1, b = 0, o) => P.extrude.call(g, p, z0, z1, b < bev ? 0 : b, o);
  }
}
export function end(g) {
  g.culling = false;
  g.wear = 0;
  delete g.seg;
  delete g.box;
  delete g.extrude;
  legacy(g);
}
const A20 = [0, 0],
  NO = {},
  FACES = ['-x', '+x', '-y', '+y', '-z', '+z'];
/*                                                                             */
function plainBox(g, c, s, o) {
  const skip = o.skip || '',
    grain = o.grain ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2),
    off = o.uvOff || 0,
    p = [0, 0, 0],
    n = [0, 0, 0];
  for (let ax = 0; ax < 3; ax++) {
    const ua = (ax + 1) % 3,
      va = (ax + 2) % 3,
      a0 = ax === 0 ? 1 : 0,
      a1 = ax === 2 ? 1 : 2,
      U = grain === a0 || grain === a1 ? grain : a0,
      W = a0 === U ? a1 : a0;
    for (let f = 0; f < 2; f++) {
      if (skip && skip.includes(FACES[ax * 2 + f])) continue;
      const sg = f ? 1 : -1,
        b = g.nv;
      n[0] = n[1] = n[2] = 0;
      n[ax] = sg;
      p[ax] = c[ax] + (sg * s[ax]) / 2;
      for (let k = 0; k < 4; k++) {
        p[ua] = c[ua] + (k & 1 ? 0.5 : -0.5) * s[ua];
        p[va] = c[va] + (k & 2 ? 0.5 : -0.5) * s[va];
        V(g, p[0], p[1], p[2], n[0], n[1], n[2], p[U] + off, p[W], 0);
      }
      g.quad(b, b + 1, b + 3, b + 2);
    }
  }
  return g;
}
/*                                                        */
export function S(g, kind, col, wear, ao) {
  seedN = (seedN * 73 + 41) & 255;
  const m = g.mat,
    c = g.col;
  m[0] = HM;
  m[1] = kind;
  m[3] = seedN;
  m[2] = wear === undefined ? 0 : Math.max(1, Math.min(255, Math.round(wear * 255)));
  c[0] = sat(col[0]) * 255;
  c[1] = sat(col[1]) * 255;
  c[2] = sat(col[2]) * 255;
  c[3] = sat(ao ?? 1) * 255;
  g.tintAt = g.nv;
  g.a2 = A20;
  g.wear = 0;
  return g;
}
export const tint = (g, c, ao) => {
  const q = g.col;
  q[0] = sat(c[0]) * 255;
  q[1] = sat(c[1]) * 255;
  q[2] = sat(c[2]) * 255;
  if (ao !== undefined) q[3] = sat(ao) * 255;
};
/*                                                                                          */
export function V(g, x, y, z, nx, ny, nz, u, w, wear = g.wear) {
  const m = g.xf;
  if (m[0] !== 1 || m[4] !== 1 || m[8] !== 1 || m[9] || m[10] || m[11] || m[1] || m[2])
    return g.v([x, y, z], [nx, ny, nz], u, w, wear);
  if (g.nv >= g.cap) g.grow();
  const i = g.nv++,
    i3 = i * 3,
    i4 = i * 4,
    i2 = i * 2,
    P = g.P,
    N = g.N,
    C_ = g.C,
    M = g.M,
    c = g.col,
    t = g.mat;
  P[i3] = x;
  P[i3 + 1] = y;
  P[i3 + 2] = z;
  const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
  N[i3] = nx * l;
  N[i3 + 1] = ny * l;
  N[i3 + 2] = nz * l;
  g.UV[i2] = u;
  g.UV[i2 + 1] = w;
  C_[i4] = c[0];
  C_[i4 + 1] = c[1];
  C_[i4 + 2] = c[2];
  C_[i4 + 3] = c[3];
  M[i4] = t[0];
  M[i4 + 1] = t[1];
  M[i4 + 2] = t[2];
  M[i4 + 3] = t[3];
  g.B[i2] = g.bone;
  g.B[i2 + 1] = g.aux;
  g.E[i] = wear;
  g.A2[i2] = g.a2[0];
  g.A2[i2 + 1] = g.a2[1];
  return i;
}
export const L = (g, a, b, c) => (g.lod === 0 ? a : g.lod === 1 ? b : c);

//
export const B = (g, x0, y0, z0, x1, y1, z1, b = 0.01, o) =>
  g.boxMM(
    [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
    [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)],
    b,
    o,
  );
export const at = (g, x, y, z, fn) => {
  g.push(xfT(x, y, z));
  fn();
  g.pop();
};
export const rot = (g, x, y, z, m, fn) => {
  g.push(xfMul(xfT(x, y, z), m));
  fn();
  g.pop();
};
/*                                */
export function latheAt(g, p, axis, prof, segs = 24, o) {
  g.push(xfAlongY(axis, p));
  g.lathe(prof, segs, o);
  g.pop();
}
export function latheZ(g, x, y, z, prof, segs = 24, o) {
  g.push(xfMul(xfT(x, y, z), xfRX(PI / 2)));
  g.lathe(prof, segs, o);
  g.pop();
}
export function latheX(g, x, y, z, prof, segs = 24, o) {
  g.push(xfMul(xfT(x, y, z), xfRZ(-PI / 2)));
  g.lathe(prof, segs, o);
  g.pop();
}
export function latheY(g, x, y, z, prof, segs = 24, o) {
  g.push(xfT(x, y, z));
  g.lathe(prof, segs, o);
  g.pop();
}
/*                                 */
const cp = (r, a, b, e = 0.01) =>
  e > 0
    ? [
        [0, a],
        [r - e, a, 1, 0.5],
        [r, a + e, 1, 1],
        [r, b - e, 1, 1],
        [r - e, b, 1, 0.5],
        [0, b],
      ]
    : [
        [0, a],
        [r, a, 1],
        [r, b, 1],
        [0, b],
      ];
export const cylZ = (g, x, y, r, z0, z1, segs = 20, e = 0.01) =>
  latheZ(g, x, y, 0, cp(r, Math.min(z0, z1), Math.max(z0, z1), g.lod ? 0 : e), segs);
export const cylX = (g, y, z, r, x0, x1, segs = 20, e = 0.01) =>
  latheX(g, 0, y, z, cp(r, Math.min(x0, x1), Math.max(x0, x1), g.lod ? 0 : e), segs);
export const cylY = (g, x, z, r, y0, y1, segs = 20, e = 0.01) => latheY(g, x, 0, z, cp(r, y0, y1, g.lod ? 0 : e), segs);
export const rod = (g, a, b, r, segs = 8, caps = true) => g.rod(a, b, r, segs, { caps, minSeg: 3 });
export function torus(g, p, axis, R, r, segs = 24, ts = 6) {
  const n = Math.max(6, g.seg(segs, 8)),
    pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    pts.push([Math.cos(a) * R, 0, Math.sin(a) * R]);
  }
  g.push(xfAlongY(axis, p));
  g.tube(pts, r, ts, { closed: true, minSeg: 3 });
  g.pop();
}

//
function frame(n) {
  const Y = norm(n);
  const X = norm(cross(Y, Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return [X, Y, cross(X, Y)];
}
export function rivet(g, p, n, r = 0.013) {
  if (g.lod > 0) return;
  const [X, Y, Z] = frame(n),
    b = g.nv,
    k = 4;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      d = add(mul(X, c), mul(Z, s));
    g.v(madd(p, d, r), add(mul(d, 0.85), mul(Y, 0.5)), 0, 0, 0.7);
  }
  const t = g.v(madd(p, Y, r * 0.7), Y, 0, 0, 0.9);
  for (let i = 0; i < k; i++) g.tri(b + i, b + ((i + 1) % k), t);
}
export function rivets(g, a, b, n, pitch = 0.08, r = 0.013) {
  if (g.lod > 0) return;
  const k = Math.max(1, Math.round(len(sub(b, a)) / (pitch * 1.5)));
  for (let i = 0; i <= k; i++) rivet(g, lerp3(a, b, i / k), n, r);
}
/*                                */
export function rivetRing(g, c, axis, R, n, r = 0.013, face = 0, fn = rivet) {
  if (g.lod > 0) return;
  if (fn === rivet) n = Math.ceil(n * 0.6);
  const [X, Y, Z] = frame(axis);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU,
      d = add(mul(X, Math.cos(a)), mul(Z, Math.sin(a)));
    fn(g, madd(c, d, R), face ? mul(Y, face) : d, r);
  }
}
/*                          */
export function bolt(g, p, n, r = 0.02, k = 6) {
  if (g.lod > 0 && r < 0.03) return;
  if (g.lod > 1) return;
  const [X, Y, Z] = frame(n),
    h = r * 0.8,
    top = madd(p, Y, h),
    o = k === 4 ? PI / 4 : 0.3;
  const P = (i) => {
    const a = o + (i / k) * TAU;
    return add(mul(X, Math.cos(a)), mul(Z, Math.sin(a)));
  };
  for (let i = 0; i < k; i++) {
    const d0 = P(i),
      d1 = P(i + 1),
      nn = norm(add(add(d0, d1), mul(Y, 0.4)));
    const a = g.v(madd(p, d0, r), nn, 0, 0, 0.8),
      b = g.v(madd(p, d1, r), nn, 0.02, 0, 0.8),
      c = g.v(madd(top, d1, r), nn, 0.02, 0.02, 1),
      d = g.v(madd(top, d0, r), nn, 0, 0.02, 1);
    g.quad(a, b, c, d);
  }
  const b0 = g.nv;
  for (let i = 0; i < k; i++) g.v(madd(top, P(i), r), Y, 0, 0, 0.8);
  for (let i = 1; i < k - 1; i++) g.tri(b0, b0 + i, b0 + i + 1);
}
export const nutSq = (g, p, n, r) => bolt(g, p, n, r, 4);

//
export function pathLen(P) {
  const A = [0];
  for (let i = 1; i < P.length; i++) A.push(A[i - 1] + len(sub(P[i], P[i - 1])));
  return A;
}
export function sampler(P) {
  const A = pathLen(P),
    T = A[A.length - 1];
  let i = 0;
  const f = (s) => {
    s = clamp(s, 0, T);
    if (A[i] > s) i = 0;
    while (i < A.length - 2 && A[i + 1] < s) i++;
    return lerp3(P[i], P[i + 1], (s - A[i]) / Math.max(1e-6, A[i + 1] - A[i]));
  };
  f.T = T;
  return f;
}
export function resample(P, step) {
  const f = sampler(P),
    n = Math.max(1, Math.round(f.T / step)),
    o = [];
  for (let i = 0; i <= n; i++) o.push(f((i / n) * f.T));
  return o;
}

/*                                                        */
const LK = [0, 1, 2, 3].map((i) => {
    const a = ((i + 0.5) / 4) * TAU;
    return [Math.cos(a) * 1.25, Math.sin(a) * 1.25];
  }),
  LM = [0, 1, 2].map((j) => [Math.cos((j / 3) * TAU + 0.5), Math.sin((j / 3) * TAU + 0.5)]);
function link(g, p, t, s, hl, hw, r) {
  const nx = t[1] * s[2] - t[2] * s[1],
    ny = t[2] * s[0] - t[0] * s[2],
    nz = t[0] * s[1] - t[1] * s[0],
    b = g.nv,
    st = hl - hw;
  for (let i = 0; i < 4; i++) {
    const ca = LK[i][0],
      sa = LK[i][1],
      ox = t[0] * ca + s[0] * sa,
      oy = t[1] * ca + s[1] * sa,
      oz = t[2] * ca + s[2] * sa,
      q = ca > 0 ? st : -st;
    const cx = p[0] + t[0] * q + ox * hw,
      cy = p[1] + t[1] * q + oy * hw,
      cz = p[2] + t[2] * q + oz * hw;
    for (let j = 0; j < 3; j++) {
      const c = LM[j][0],
        d = LM[j][1],
        dx = ox * c + nx * d,
        dy = oy * c + ny * d,
        dz = oz * c + nz * d;
      V(g, cx + dx * r, cy + dy * r, cz + dz * r, dx, dy, dz, i * 0.02, j * 0.01, 0.6);
    }
  }
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const i1 = (i + 1) & 3,
        j1 = (j + 1) % 3;
      g.quad(b + i * 3 + j, b + i1 * 3 + j, b + i1 * 3 + j1, b + i * 3 + j1);
    }
}
let tieCtx = null;
/*                                                     */
export function ties(name, fn, o = {}) {
  if (!TAGS) return fn();
  const p = tieCtx;
  tieCtx = { name, ...o };
  try {
    return fn();
  } finally {
    tieCtx = p;
  }
}
/*                                                                                                                */
export function chain(g, P, size = 0.13, o = {}) {
  if (TAGS && tieCtx) TAGS.push({ kind: 'tie', i0: g.idx.n, i1: g.idx.n, path: P, ...tieCtx });
  const f = sampler(P),
    r = size * 0.105;
  if (g.lod === 2) {
    if (o.far === false) return;
    g.tube(P, Math.max(0.04, size * 0.32), 3, { caps: false, minSeg: 3 });
    return;
  }
  if (g.lod === 1) {
    //
    const pitch = size * 1.5,
      n = Math.max(2, Math.round(f.T / pitch)),
      b = g.nv,
      w = size * (o.wk || 0.42);
    let side = null;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * f.T,
        p = f(s),
        t = norm(sub(f(s + 0.03), f(s - 0.03)));
      side = side
        ? norm(sub(side, mul(t, dot(side, t))))
        : norm(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const up = cross(t, side),
        a = i % 2 ? w : w * 0.45,
        c = i % 2 ? w * 0.45 : w;
      for (let j = 0; j < 4; j++) {
        const d = j & 1 ? up : side,
          k = j & 2 ? -1 : 1,
          e = (j & 1 ? c : a) * k;
        V(g, p[0] + d[0] * e, p[1] + d[1] * e, p[2] + d[2] * e, d[0] * k, d[1] * k, d[2] * k, s, 0, 0.6);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++)
        g.quad(b + i * 4 + j, b + i * 4 + ((j + 1) % 4), b + i * 4 + 4 + ((j + 1) % 4), b + i * 4 + 4 + j);
    return;
  }
  const hl = size / 2 - r,
    hw = size * 0.24,
    pitch = (hl * 2 - r * 2) * 1.1,
    n = Math.max(1, Math.round(f.T / pitch));
  let side = null;
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n) * f.T,
      p = f(s),
      t = norm(sub(f(s + 0.02), f(s - 0.02)));
    side = side
      ? norm(sub(side, mul(t, dot(side, t))))
      : norm(cross(t, o.up || (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])));
    link(g, p, t, i % 2 ? cross(t, side) : side, hl * 1.08, hw, r * 1.1);
  }
}
/*                                                                                                 */
export function turnbuckle(g, a, b, u = 0.4, Lb = 0.42, r = 0.022) {
  const t = norm(sub(b, a)),
    c = lerp3(a, b, u),
    p0 = madd(c, t, -Lb / 2),
    p1 = madd(c, t, Lb / 2);
  if (g.lod === 2) return [c, c];
  S(g, K.IRON, [0.3, 0.25, 0.21]);
  g.push(xfAlongX(t, c));
  const h = Lb * 0.32,
    w = r * 2.1;
  if (g.lod === 1) {
    g.box([0, 0, 0], [h * 2, w * 2, w * 1.3], 0);
    g.rod([-Lb / 2, 0, 0], [Lb / 2, 0, 0], r * 1.2, 4, { caps: false, minSeg: 3 });
  } else {
    for (const s of [-1, 1]) {
      g.box([0, s * w, 0], [h * 2, r * 0.9, r * 1.3], 0.006);
      g.cyl && cylX(g, 0, 0, w * 1.25, s * h - r * 1.3, s * h + r * 1.3, 8, 0.006);
    }
    S(g, K.METAL, [0.4, 0.4, 0.4], 1);
    rod(g, [-Lb / 2, 0, 0], [-h * 0.3, 0, 0], r * 0.75, 6);
    rod(g, [h * 0.3, 0, 0], [Lb / 2, 0, 0], r * 0.75, 6);
    for (const s of [-1, 1]) torus(g, [s * (Lb / 2 + r), 0, 0], [0, 0, 1], r * 1.5, r * 0.6, 8, 4);
  }
  g.pop();
  return [p0, p1];
}
/*                                         */
export function tieDown(g, a, b, o = {}) {
  if (TAGS && tieCtx) {
    const c = tieCtx;
    tieCtx = null;
    TAGS.push({ kind: 'tie', i0: g.idx.n, i1: g.idx.n, path: [a, b], ...c });
    try {
      return tieDown(g, a, b, o);
    } finally {
      tieCtx = c;
    }
  }
  const size = o.size || 0.12;
  if (o.tb === false || g.lod === 2) {
    S(g, K.IRON, C.chain, 0.6);
    chain(g, [a, b], size, o);
  } else {
    const [p0, p1] = turnbuckle(g, a, b, o.u ?? 0.35, o.tbL || 0.4, o.tbR || 0.022);
    S(g, K.IRON, C.chain, 0.6);
    chain(g, [a, p0], size, o);
    chain(g, [p1, b], size, o);
  }
  if (g.lod < 2 && o.eye !== false) {
    S(g, K.IRON, C.iron);
    torus(g, a, Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? [0, 0, 1] : [1, 0, 0], 0.045, 0.014, 10, 4);
  }
}
/*                            */
export function tail(g, top, length, o = {}) {
  if (g.lod === 2 && !o.far) return;
  if (TAGS)
    TAGS.push({
      kind: 'tie',
      name: 'tail@' + top.map((v) => v.toFixed(1)),
      i0: g.idx.n,
      i1: g.idx.n,
      path: [top, [top[0] + (o.dx ?? -0.1), top[1] - length, top[2] + (o.dz ?? 0.02)]],
      skip: o.skip,
    });
  const n = 8,
    P = [],
    dx = o.dx ?? -0.1,
    dz = o.dz ?? 0.02,
    size = o.size || 0.16;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    P.push([top[0] + dx * t * t + Math.sin(t * 5) * 0.012, top[1] - length * t, top[2] + dz * Math.sin(t * 1.6)]);
  }
  moving(
    g,
    MOVE.SWING,
    (p) => ((top[1] - p[1]) / Math.max(0.7, length)) * (o.amp ?? 1),
    () => {
      if (o.rope) {
        S(g, K.ROPE, o.col || C.rope);
        g.tube(P, g.lod ? 0.03 : o.r || 0.022, 6, { minSeg: 3 });
      } else {
        S(g, K.IRON, o.col || C.chain, 0.5);
        chain(g, P, size, { k: 8 });
        S(g, K.IRON, C.iron);
        const e = P[n],
          k = size / 0.11; //
        g.tube(
          [
            [e[0], e[1] + 0.02, e[2]],
            [e[0], e[1] - 0.08 * k, e[2]],
            [e[0] + 0.05 * k, e[1] - 0.12 * k, e[2]],
            [e[0] + 0.09 * k, e[1] - 0.07 * k, e[2]],
          ],
          0.018 * k,
          5,
          { minSeg: 3 },
        );
      }
    },
    o.phase ?? 0.5,
  );
}
/*                                                                                 */
export function moveBy(g, mode, fn, wOf, phase = 0.37) {
  //
  const v0 = g.nv;
  fn();
  const { M, A2 } = g,
    ph = Math.min(0.999, Math.max(0, phase));
  let i = 0;
  for (let k = v0; k < g.nv; k++) {
    if (M[k * 4] !== HM) continue;
    const wc = M[k * 4 + 2] ? 1 + Math.round((M[k * 4 + 2] / 255) * 30) : 0;
    M[k * 4] = HV;
    M[k * 4 + 2] = mode;
    A2[k * 2] = sat(wOf(i++));
    A2[k * 2 + 1] = ph + 2 * wc;
  }
  return v0;
}
/*                                                       */
export function looseSheet(g, mode, nu, nv, f, w, o = {}) {
  const W = nv + 1,
    cnt = (nu + 1) * W;
  return moveBy(
    g,
    mode,
    () => sheet(g, nu, nv, f, { two: true, back: 0.9, ...o }),
    (i) => {
      const k = i % cnt;
      return w(Math.floor(k / W) / nu, (k % W) / nv);
    },
    o.phase ?? 0.4,
  );
}
/*                                                                                        */
export function strap(g, top, length, o = {}) {
  if (g.lod === 2 && !o.far) return;
  const w = o.w || 0.1,
    s = o.side || Math.sign(top[2]) || 1,
    back = o.back ?? 0.35,
    ph = o.phase ?? 0.3;
  S(g, o.kind ?? K.CANVAS, o.col || [0.45, 0.36, 0.26], o.wear ?? 0.5);
  const f = (u, v) => {
    const q = (v - 0.5) * w * (1 - (o.taper || 0) * u),
      tw = Math.sin(u * 5 + ph * 9) * 0.5 * u;
    return [
      top[0] - back * u * u + q * Math.cos(tw) + 0.03 * Math.sin(u * 7 + ph * 5) * u,
      top[1] - length * u * (1 - 0.15 * u * back),
      top[2] + s * (0.03 + 0.05 * u + q * Math.sin(tw) + 0.03 * Math.sin(u * 6 + ph * 7) * u),
    ];
  };
  if (TAGS)
    TAGS.push({
      kind: 'tie',
      name: 'strap@' + top.map((v) => v.toFixed(1)),
      i0: g.idx.n,
      i1: g.idx.n,
      path: [0, 0.25, 0.5, 0.75, 1].map((u) => f(u, 0.5)),
      skip: o.skip,
      tol: 0.04,
    });
  looseSheet(g, o.mode || MOVE.FLUTTER, L(g, 12, 7, 3), L(g, 2, 1, 1), f, (u) => u * (o.amp ?? 1), {
    uv: (u, v) => [u * length, v * w],
    phase: ph,
    nfix: (n) => norm([n[0] * 0.4, n[1] * 0.4, (n[2] < 0 ? -1 : 1) * 1.5]),
  });
}
//
let blkCtx = null;
/*                                                                        */
export function blocks(name, fn, o = {}) {
  if (!TAGS) return fn();
  const p = blkCtx;
  blkCtx = { name, ...o };
  try {
    return fn();
  } finally {
    blkCtx = p;
  }
}
/*                                         */
export function piece(g, fn, at) {
  if (!blkCtx) return fn();
  const c = blkCtx;
  blkCtx = null;
  try {
    return tag(g, 'block', c.name + (at ? '@' + at.map((v) => v.toFixed(2)) : ''), fn, { skip: c.skip, tol: c.tol });
  } finally {
    blkCtx = c;
  }
}
/*                                                */
export function timber(g, R, x0, y0, z0, x1, y1, z1, col = C.timber, o = {}) {
  if (blkCtx) return piece(g, () => timber(g, R, x0, y0, z0, x1, y1, z1, col, o), [x0, y0, z0]);
  const c = shade(col, 0.86 + R() * 0.26),
    ax = Math.abs(x1 - x0),
    ay = Math.abs(y1 - y0),
    az = Math.abs(z1 - z0);
  const grain = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  S(g, o.kind ?? K.WOOD, c, o.wear ?? 0.55);
  B(g, x0, y0, z0, x1, y1, z1, o.b ?? 0.014, { grain, uvOff: R() * 7, skip: o.skip });
  if (g.lod < 2 && o.ends !== false && Math.min(...[ax, ay, az].filter((_, i) => i !== grain)) > 0.08) {
    const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
      hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
    const u = (grain + 1) % 3,
      v = (grain + 2) % 3,
      e = 0.012,
      cu = (lo[u] + hi[u]) / 2 + (R() - 0.5) * 0.1,
      cv = (lo[v] + hi[v]) / 2 + (R() - 0.5) * 0.1;
    if (o.old) S(g, K.ENDGRAIN, shade(c, 1.05), 0.8);
    else S(g, K.ENDGRAIN, shade(mixc(c, [0.72, 0.56, 0.38], 0.3), 0.92));
    for (const s of [-1, 1]) {
      const n = [0, 0, 0];
      n[grain] = s;
      const b = g.nv;
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const p = [0, 0, 0];
        p[grain] = s > 0 ? hi[grain] + 0.002 : lo[grain] - 0.002;
        p[u] = i ? hi[u] - e : lo[u] + e;
        p[v] = j ? hi[v] - e : lo[v] + e;
        g.v(p, n, p[u] - cu, p[v] - cv);
      }
      g.quad(b, b + 1, b + 2, b + 3);
    }
  }
}
/*                                                                                                       */
export function chock(g, R, xToe, xHeel, y, h, z0, z1, col = C.timber) {
  if (blkCtx) return piece(g, () => chock(g, R, xToe, xHeel, y, h, z0, z1, col), [xToe, y, z0]);
  S(g, K.WOOD, shade(col, 0.85 + R() * 0.25), 0.5);
  const d = xHeel - xToe;
  g.extrude(
    [
      [xToe, y],
      [xHeel, y],
      [xHeel, y + h],
      [xHeel - d * 0.18, y + h],
      [xToe, y + h * 0.12],
    ],
    Math.min(z0, z1),
    Math.max(z0, z1),
    0.01,
  );
}
/*                                   */
export function skid(g, R, x0, x1, y, z, w, h, col = C.timber) {
  if (blkCtx) return piece(g, () => skid(g, R, x0, x1, y, z, w, h, col), [x0, y, z]);
  S(g, K.WOOD, shade(col, 0.86 + R() * 0.24), 0.55);
  const k = Math.min(0.16, h * 0.8);
  g.extrude(
    [
      [x0 + k, y],
      [x1 - k, y],
      [x1, y + h * 0.55],
      [x1, y + h],
      [x0, y + h],
      [x0, y + h * 0.55],
    ],
    z - w / 2,
    z + w / 2,
    0.014,
  );
  if (g.lod === 0) {
    S(g, K.IRON, C.iron);
    for (const x of [x0 + 0.3, x1 - 0.3])
      for (const s of [-1, 1]) {
        B(g, x - 0.03, y + 0.01, z + (s * w) / 2, x + 0.03, y + h - 0.01, z + s * (w / 2 + 0.008), 0);
        nutSq(g, [x, y + h / 2, z + s * (w / 2 + 0.008)], [0, 0, s], 0.022);
      }
  }
}

/*                                                  */
export function crate(g, R, x0, y0, z0, x1, y1, z1, col = [0.66, 0.53, 0.38], o = {}) {
  const tone = shade(col, 0.9 + R() * 0.18),
    H = y1 - y0,
    Lx = x1 - x0,
    Lz = z1 - z0;
  if (g.lod === 2) {
    S(g, K.SLATS, tone, 0.3);
    B(g, x0, y0, z0, x1, y1, z1, 0, { grain: 0, skip: '-y' });
    return;
  }
  if (g.lod === 1 && o.plain) {
    S(g, K.SLATS, tone, 0.3);
    B(g, x0, y0, z0, x1, y1, z1, 0, { grain: 0, skip: '-y' });
    return;
  }
  const e = 0.022;
  S(g, K.WOOD, shade(tone, 0.45), 0.4, 0.6);
  B(g, x0 + 0.04, y0, z0 + 0.04, x1 - 0.04, y1 - 0.02, z1 - 0.04, 0, { skip: '-y' });
  const n = Math.max(2, Math.round(H / 0.15)),
    bh = H / n;
  const face = (W, m, brace) => {
    g.push(m);
    if (g.lod === 0 && !o.plain)
      for (let i = 0; i < n; i++) {
        S(g, K.WOOD, shade(tone, 0.88 + R() * 0.2), 0.3);
        const zz = -e + (R() - 0.5) * 0.004,
          u = R() * 5,
          ya = i * bh + 0.004,
          yb = (i + 1) * bh - 0.004;
        g.face(
          [0.01, ya, zz],
          [W - 0.01, ya, zz],
          [W - 0.01, yb, zz],
          [0.01, yb, zz],
          [0, 0, 1],
          [
            [u, ya],
            [u + W, ya],
            [u + W, yb],
            [u, yb],
          ],
        );
      }
    else {
      S(g, K.SLATS, tone, 0.3);
      B(g, 0.01, 0, -0.045, W - 0.01, H, -e, 0, { grain: 0, skip: '-z' });
    }
    const bw = Math.min(0.09, W / 6),
      bt = shade(tone, 0.9);
    S(g, K.WOOD, bt, 0.35);
    B(g, 0, 0, -e, bw, H, 0, 0.005, { grain: 1, skip: '-z' });
    B(g, W - bw, 0, -e, W, H, 0, 0.005, { grain: 1, skip: '-z' });
    B(g, bw, 0, -e, W - bw, bw, 0, 0.005, { grain: 0, skip: '-z' });
    B(g, bw, H - bw, -e, W - bw, H, 0, 0.005, { grain: 0, skip: '-z' });
    if (brace)
      g.beam([bw + 0.02, bw + 0.02, -0.012], [W - bw - 0.02, H - bw - 0.02, -0.012], 0.075, 0.018, 0.004, {
        up: [0, 0, 1],
      });
    if (g.lod === 0 && !o.plain) {
      S(g, K.IRON, C.iron);
      for (const [u, s] of [
        [0, 1],
        [W, -1],
      ])
        for (const [y, v] of [
          [0, 1],
          [H, -1],
        ]) {
          g.face(
            [u, y, 0.004],
            [u + s * 0.12, y, 0.004],
            [u + s * 0.12, y + v * 0.03, 0.004],
            [u, y + v * 0.03, 0.004],
            [0, 0, 1],
          );
          g.face(
            [u, y, 0.004],
            [u + s * 0.03, y, 0.004],
            [u + s * 0.03, y + v * 0.12, 0.004],
            [u, y + v * 0.12, 0.004],
            [0, 0, 1],
          );
        }
    }
    g.pop();
  };
  const br = o.brace ?? true;
  face(Lx, xfT(x0, y0, z1), o.braceZ ?? br);
  face(Lx, xfMul(xfT(x1, y0, z0), xfRY(PI)), o.braceZ ?? br);
  face(Lz, xfMul(xfT(x1, y0, z1), xfRY(PI / 2)), br);
  face(Lz, xfMul(xfT(x0, y0, z0), xfRY(-PI / 2)), br);
  const m = g.lod || o.plain ? 1 : Math.max(2, Math.round(Lz / 0.3));
  for (let i = 0; i < m; i++) {
    S(g, K.WOOD, shade(tone, 0.9 + R() * 0.18), 0.3);
    B(g, x0 + 0.005, y1 - 0.03, z0 + (i * Lz) / m + 0.003, x1 - 0.005, y1, z0 + ((i + 1) * Lz) / m - 0.003, 0.004, {
      grain: 0,
      skip: '-y',
    });
  }
  if (o.straps) {
    S(g, K.IRON, [0.2, 0.19, 0.18]);
    for (const f of [0.25, 0.75]) {
      const x = x0 + Lx * f;
      B(g, x - 0.015, y0, z0 - 0.004, x + 0.015, y1 + 0.004, z1 + 0.004, 0, { skip: '-y-x+x' });
    }
  }
}

/*                                    */
export function keg(g, R, x, y, z, r, h, col = [0.55, 0.42, 0.3]) {
  const rad = (t) => r * (0.84 + 0.16 * Math.sin(PI * t)),
    N = L(g, 8, 4, 2),
    prof = [];
  for (let i = 0; i <= N; i++) prof.push([rad(i / N), (h * i) / N]);
  at(g, x, y, z, () => {
    S(g, K.WOOD, shade(col, 0.85 + R() * 0.25), 0.45);
    g.lathe([...prof, [rad(1) - 0.02, h, 1], [rad(1) - 0.025, h - 0.03, 1], [0, h - 0.03]], 20, { swapUV: true });
    if (g.lod < 2) {
      S(g, K.IRON, C.iron, 0.7);
      for (const t of [0.1, 0.3, 0.7, 0.9])
        g.lathe(
          [
            [rad(t - 0.03) + 0.007, h * (t - 0.03)],
            [rad(t + 0.03) + 0.007, h * (t + 0.03)],
          ],
          20,
        );
    }
  });
}

/*                           */
export function ropeCoil(g, x, y, z, R0, turns = 5, layers = 3, r = 0.022) {
  S(g, K.ROPE, C.rope);
  if (g.lod === 2) {
    latheY(
      g,
      x,
      y,
      z,
      [
        [R0, 0],
        [R0, layers * r * 1.8],
        [R0 * 0.5, layers * r * 1.8],
        [R0 * 0.5, 0],
      ],
      12,
    );
    return;
  }
  if (g.lod === 1) {
    for (let l = 0; l < layers; l++)
      for (let t = 0; t < 2; t++) torus(g, [x, y + r + l * r * 1.8, z], [0, 1, 0], R0 - t * r * 4 - r, r * 2, 16, 4);
    return;
  }
  const P = [],
    per = 14;
  for (let l = 0; l < layers; l++)
    for (let i = 0; i <= turns * per; i++) {
      const u = i / per,
        f = u / turns,
        a = u * TAU + l,
        rr = (l % 2 ? R0 - (turns - 0.5) * r * 2 + u * r * 2 : R0 - u * r * 2) * (1 + 0.03 * Math.sin(a * 2 + l));
      P.push([
        x + Math.cos(a) * rr,
        y + r + (l + f * 0.15) * r * 1.8 + 0.004 * Math.sin(a * 3),
        z + Math.sin(a) * rr * 0.92,
      ]);
    }
  g.tube(P, r * 1.1, 4, { minSeg: 3, caps: false });
}

/*                                                                                  */
export function decal(D, key, c, rt, up, w, h, col, off = 0.006) {
  if (!D) return;
  const r = decalUV(D.atlas, key);
  if (!h) h = w / r.aspect;
  const g = D.g,
    n = norm(cross(rt, up)),
    o = madd(c, n, off);
  g.m(0, 0);
  g.col[0] = col[0] * 255;
  g.col[1] = col[1] * 255;
  g.col[2] = col[2] * 255;
  g.col[3] = 255;
  const P = (a, b) => madd(madd(o, rt, (a * w) / 2), up, (b * h) / 2);
  g.quad(
    g.v(P(-1, -1), n, r.u0, r.v1),
    g.v(P(1, -1), n, r.u1, r.v1),
    g.v(P(1, 1), n, r.u1, r.v0),
    g.v(P(-1, 1), n, r.u0, r.v0),
  );
}

/*                                                                                          */
export function sheet(g, nu, nv, f, o = {}) {
  const P = new Array((nu + 1) * (nv + 1)),
    W = nv + 1;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) P[i * W + j] = f(i / nu, j / nv);
  const sg = o.flip ? -1 : 1,
    base = g.nv,
    col0 = g.col.slice();
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const k = i * W + j,
        a = P[Math.min(nu, i + 1) * W + j],
        b = P[Math.max(0, i - 1) * W + j],
        c = P[i * W + Math.min(nv, j + 1)],
        d = P[i * W + Math.max(0, j - 1)];
      const ux = a[0] - b[0],
        uy = a[1] - b[1],
        uz = a[2] - b[2],
        vx = c[0] - d[0],
        vy = c[1] - d[1],
        vz = c[2] - d[2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-12) {
        nx = 0;
        ny = 1;
        nz = 0;
      } else {
        nx *= sg / l;
        ny *= sg / l;
        nz *= sg / l;
      }
      const u = i / nu,
        v = j / nv;
      if (o.nfix) {
        const n = o.nfix([nx, ny, nz], u, v);
        nx = n[0];
        ny = n[1];
        nz = n[2];
      }
      const uv = o.uv ? o.uv(u, v) : null;
      if (o.col) {
        const q = o.col(u, v);
        tint(g, q, q[3]);
      }
      const p = P[k];
      V(g, p[0], p[1], p[2], nx, ny, nz, uv ? uv[0] : u, uv ? uv[1] : v);
    }
  g.col = col0;
  const i0 = g.idx.n;
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      if (o.skip && o.skip((i + 0.5) / nu, (j + 0.5) / nv)) continue;
      const k = base + i * W + j;
      g.quad(k, k + W, k + W + 1, k + 1);
    }
  if (o.two) {
    const i1 = g.idx.n,
      b2 = g.nv;
    for (let k = 0; k < P.length; k++) {
      const s = (base + k) * 3,
        f_ = o.sameN ? 1 : -1;
      const d = V(
        g,
        g.P[s],
        g.P[s + 1],
        g.P[s + 2],
        g.N[s] * f_,
        g.N[s + 1] * f_,
        g.N[s + 2] * f_,
        g.UV[(base + k) * 2],
        g.UV[(base + k) * 2 + 1],
      );
      if (g.xf[0] !== 1 || g.xf[9] || g.xf[10] || g.xf[11])
        for (let c = 0; c < 3; c++) {
          g.P[d * 3 + c] = g.P[s + c];
          g.N[d * 3 + c] = g.N[s + c] * f_;
        }
      const dk = o.back ?? 0.8;
      for (let c = 0; c < 3; c++) g.C[d * 4 + c] = g.C[s * 4 + c] * dk;
      g.C[d * 4 + 3] = g.C[s * 4 + 3] * 0.85;
    }
    g.idx.need(i1 - i0);
    for (let t = i0; t < i1; t += 3) {
      const I = g.idx.a,
        a = I[t] - base + b2,
        b = I[t + 1] - base + b2,
        c = I[t + 2] - base + b2;
      I[g.idx.n++] = a;
      I[g.idx.n++] = c;
      I[g.idx.n++] = b;
    }
  }
  return { base, P, W };
}

/* 
                                                                                                            
                                                                             
 */
export function weather(g, v0, o = {}) {
  const kinds = o.kinds || [K.PAINT, K.GLOSS, K.PLATE],
    sd = o.seed || 3,
    k = o.k ?? 1,
    y0 = o.y0 ?? 1.6;
  const { P, N, C: Cc, M } = g;
  for (let i = v0; i < g.nv; i++) {
    if (M[i * 4] !== HM || !kinds.includes(M[i * 4 + 1])) continue;
    if (o.skip && o.skip(Cc[i * 4] / 255, Cc[i * 4 + 1] / 255, Cc[i * 4 + 2] / 255)) continue;
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      ny = N[i * 3 + 1];
    let c = [Cc[i * 4] / 255, Cc[i * 4 + 1] / 255, Cc[i * 4 + 2] / 255];
    const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    const a = fbm(x * 0.75 + sd, y * 0.9 + z * 0.6),
      b = fbm(x * 1.3 - z * 0.8 + 11 + sd, y * 0.5 + 4);
    //
    const fade = sstep(0.5, 0.68, a) * 0.4 * k;
    c = mixc(c, [l * 1.12 + 0.04, l * 1.13 + 0.04, l * 1.14 + 0.04], fade);
    //
    const gr = sstep(0.52, 0.7, b) * 0.45 * k;
    c = mixc(c, [0.22, 0.21, 0.205], gr * 0.6);
    const soot = sat(ny) * sstep(2.6, 4.2, y) * (0.25 + 0.3 * a) * k;
    c = mixc(c, [0.13, 0.12, 0.115], soot);
    const dirt = (1 - sstep(y0, y0 + 1.0, y + (b - 0.5) * 0.6)) * 0.45 * k;
    c = mixc(c, [0.21, 0.2, 0.19], dirt);
    for (let q = 0; q < 3; q++) Cc[i * 4 + q] = sat(c[q]) * 255;
  }
}
/*                                                                                             */
export function fine(g, prof, step = 0.3, far = false) {
  if (g.lod === 2 && !far) return prof;
  if (g.lod) step *= g.lod === 2 ? 3 : 1.8;
  const out = [prof[0]];
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1],
      b = prof[i],
      n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    for (let j = 1; j < n; j++) out.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
    out.push(b);
  }
  return out;
}

/*                                                                                                          */
export function repaint(g, v0, fn, kinds, v1 = g.nv) {
  const { P, C: Cc, M } = g;
  for (let i = v0; i < v1; i++) {
    if (kinds && !kinds.includes(M[i * 4 + 1])) continue;
    const c = fn([Cc[i * 4] / 255, Cc[i * 4 + 1] / 255, Cc[i * 4 + 2] / 255], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], i);
    if (c) {
      Cc[i * 4] = sat(c[0]) * 255;
      Cc[i * 4 + 1] = sat(c[1]) * 255;
      Cc[i * 4 + 2] = sat(c[2]) * 255;
    }
  }
}
/*                                                                                                                */
export function gain(g, v0, k) {
  if (k === 1) return;
  const Cc = g.C,
    T = new Uint8Array(256);
  for (let i = 0; i < 256; i++) T[i] = Math.min(255, Math.round(i * k));
  for (let i = v0 * 4, n = g.nv * 4; i < n; i += 4) {
    Cc[i] = T[Cc[i]];
    Cc[i + 1] = T[Cc[i + 1]];
    Cc[i + 2] = T[Cc[i + 2]];
  }
}
/*                                                       */
export const desat = (c, k) => {
  const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return [l + (c[0] - l) * k, l + (c[1] - l) * k, l + (c[2] - l) * k];
};

//

/*                                                                                                               */
export function tag(g, kind, name, fn, o) {
  if (!TAGS) return fn();
  const t = { kind, name, i0: g.idx.n, i1: 0, ...o };
  TAGS.push(t);
  const r = fn();
  t.i1 = g.idx.n;
  return r;
}
/*                                            */
export function line(g, name, path, o) {
  if (TAGS) TAGS.push({ kind: 'tie', name, i0: g.idx.n, i1: g.idx.n, path, ...o });
  return path;
}
export const tagging = !!TAGS;
