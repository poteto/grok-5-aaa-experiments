export const TAU = Math.PI * 2,
  PI = Math.PI;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
};
export const angd = (a, b) => {
  const d = a - b;
  return d - TAU * Math.round(d / TAU);
};

export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ 0x2545f491) >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f();
  f();
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.gauss = () => (f() + f() + f() + f() - 2) * 1.732;
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  return f;
}
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function ihash(x, y, z = 0) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const norm = (a) => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const UP = [0, 1, 0],
  DOWN = [0, -1, 0];
export function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? norm([d[2], 0, -d[0]]) : norm(cross(d, [0, 0, 1]));
  return [a, cross(d, a)];
}
export function spin(d, ang, az) {
  const [a, b] = perp(d),
    s = Math.sin(ang),
    c = Math.cos(ang),
    ca = Math.cos(az) * s,
    sa = Math.sin(az) * s;
  return [d[0] * c + a[0] * ca + b[0] * sa, d[1] * c + a[1] * ca + b[1] * sa, d[2] * c + a[2] * ca + b[2] * sa];
}

export function turn(d, e, a) {
  const c = dot(d, e);
  let q = [e[0] - d[0] * c, e[1] - d[1] * c, e[2] - d[2] * c];
  const l = len(q);
  if (l < 1e-6) return d;
  const m = Math.min(a, Math.acos(clamp(c, -1, 1))),
    cs = Math.cos(m),
    sn = Math.sin(m) / l;
  return norm([d[0] * cs + q[0] * sn, d[1] * cs + q[1] * sn, d[2] * cs + q[2] * sn]);
}
export const dirAE = (az, el) => [Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)];

const PERM = new Uint8Array(512),
  G3 = new Float32Array(256 * 3);
{
  const R = rng(1234),
    p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const z = R() * 2 - 1,
      a = R() * TAU,
      r = Math.sqrt(1 - z * z);
    G3[i * 3] = r * Math.cos(a);
    G3[i * 3 + 1] = r * Math.sin(a);
    G3[i * 3 + 2] = z;
  }
}

export function noise3(x, y, z) {
  const fx = Math.floor(x),
    fy = Math.floor(y),
    fz = Math.floor(z);
  const X = fx & 255,
    Y = fy & 255,
    Z = fz & 255;
  x -= fx;
  y -= fy;
  z -= fz;
  const u = x * x * (3 - 2 * x),
    v = y * y * (3 - 2 * y),
    w = z * z * (3 - 2 * z);
  const A = PERM[X] + Y,
    AA = PERM[A] + Z,
    AB = PERM[A + 1] + Z,
    B = PERM[X + 1] + Y,
    BA = PERM[B] + Z,
    BB = PERM[B + 1] + Z;
  let g = PERM[AA] * 3;
  const n000 = G3[g] * x + G3[g + 1] * y + G3[g + 2] * z;
  g = PERM[BA] * 3;
  const n100 = G3[g] * (x - 1) + G3[g + 1] * y + G3[g + 2] * z;
  g = PERM[AB] * 3;
  const n010 = G3[g] * x + G3[g + 1] * (y - 1) + G3[g + 2] * z;
  g = PERM[BB] * 3;
  const n110 = G3[g] * (x - 1) + G3[g + 1] * (y - 1) + G3[g + 2] * z;
  g = PERM[AA + 1] * 3;
  const n001 = G3[g] * x + G3[g + 1] * y + G3[g + 2] * (z - 1);
  g = PERM[BA + 1] * 3;
  const n101 = G3[g] * (x - 1) + G3[g + 1] * y + G3[g + 2] * (z - 1);
  g = PERM[AB + 1] * 3;
  const n011 = G3[g] * x + G3[g + 1] * (y - 1) + G3[g + 2] * (z - 1);
  g = PERM[BB + 1] * 3;
  const n111 = G3[g] * (x - 1) + G3[g + 1] * (y - 1) + G3[g + 2] * (z - 1);
  const a = n000 + (n100 - n000) * u,
    b = n010 + (n110 - n010) * u,
    c = n001 + (n101 - n001) * u,
    d = n011 + (n111 - n011) * u;
  const e = a + (b - a) * v,
    f = c + (d - c) * v;
  return (e + (f - e) * w) * 1.6;
}
export function noise2(x, y, s = 0) {
  return noise3(x, y, s + 0.37);
}
export function fbm3(x, y, z, o = 3) {
  let s = 0,
    a = 0.5;
  for (let i = 0; i < o; i++) {
    s += a * noise3(x, y, z);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 5.3;
    z = z * 2.03 + 11.7;
    a *= 0.5;
  }
  return s;
}

export function tnoise(x, y, px, py, seed) {
  const fx = Math.floor(x),
    fy = Math.floor(y);
  let u = x - fx,
    v = y - fy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const x0 = ((fx % px) + px) % px,
    y0 = ((fy % py) + py) % py,
    x1 = (x0 + 1) % px,
    y1 = (y0 + 1) % py;
  const a = ihash(x0, y0, seed),
    b = ihash(x1, y0, seed),
    c = ihash(x0, y1, seed),
    d = ihash(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function tfbm(u, v, fx, fy, oct, seed) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * tnoise(u * fx, v * fy, fx, fy, seed + i * 31);
    n += a;
    a *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return s / n;
}

export const MAT = { BARK: 0, WOOD: 1, SNOW: 2, FUNGUS: 3, TWIG: 4, PEEL: 5, GROUND: 6 };

export class Mesh {
  constructor(cap = 65536) {
    this.n = 0;
    this.ni = 0;
    this.cap = cap;
    this.P = new Float32Array(cap * 3);
    this.N = new Float32Array(cap * 3);
    this.C = new Float32Array(cap * 3);
    this.UV = new Float32Array(cap * 2);
    this.R = new Float32Array(cap);
    this.AO = new Float32Array(cap);
    this.M = new Uint8Array(cap);
    this.X = new Float32Array(cap * 4);
    this.W = new Float32Array(cap);
    this.B = new Float32Array(cap * 3);
    this.K = new Float32Array(cap);
    this.I = new Uint32Array(cap * 6);
  }
  grow(k) {
    if (this.n + k <= this.cap) return;
    const c = Math.max(this.cap * 2, this.n + k);
    const re = (a, w) => {
      const b = new a.constructor(c * w);
      b.set(a);
      return b;
    };
    this.P = re(this.P, 3);
    this.N = re(this.N, 3);
    this.C = re(this.C, 3);
    this.UV = re(this.UV, 2);
    this.R = re(this.R, 1);
    this.AO = re(this.AO, 1);
    this.M = re(this.M, 1);
    this.X = re(this.X, 4);
    this.W = re(this.W, 1);
    this.B = re(this.B, 3);
    this.K = re(this.K, 1);
    this.cap = c;
  }
  v(x, y, z, r, g, b, rough, ao, mat, u = 0, v = 0, x0 = 0, x1 = 0, x2 = 0, x3 = 0) {
    if (this.n >= this.cap) this.grow(1);
    const i = this.n++,
      i3 = i * 3,
      i4 = i * 4;
    this.P[i3] = x;
    this.P[i3 + 1] = y;
    this.P[i3 + 2] = z;
    this.C[i3] = r;
    this.C[i3 + 1] = g;
    this.C[i3 + 2] = b;
    this.B[i3] = r;
    this.B[i3 + 1] = g;
    this.B[i3 + 2] = b;
    this.W[i] = 0;
    this.K[i] = 1;
    this.UV[i * 2] = u;
    this.UV[i * 2 + 1] = v;
    this.R[i] = rough;
    this.AO[i] = ao;
    this.M[i] = mat;
    this.X[i4] = x0;
    this.X[i4 + 1] = x1;
    this.X[i4 + 2] = x2;
    this.X[i4 + 3] = x3;
    return i;
  }
  setN(i, x, y, z) {
    this.N[i * 3] = x;
    this.N[i * 3 + 1] = y;
    this.N[i * 3 + 2] = z;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const t = new Uint32Array(this.I.length * 2);
      t.set(this.I);
      this.I = t;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  smooth(v0, i0, v1 = this.n, i1 = this.ni) {
    const P = this.P,
      N = this.N,
      I = this.I;
    N.fill(0, v0 * 3, v1 * 3);
    for (let i = i0; i < i1; i += 3) {
      const a = I[i] * 3,
        b = I[i + 1] * 3,
        c = I[i + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      N[a] += nx;
      N[a + 1] += ny;
      N[a + 2] += nz;
      N[b] += nx;
      N[b + 1] += ny;
      N[b + 2] += nz;
      N[c] += nx;
      N[c + 1] += ny;
      N[c + 2] += nz;
    }
    for (let i = v0 * 3; i < v1 * 3; i += 3) {
      const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]);
      if (l > 1e-20) {
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      } else N[i + 1] = 1;
    }
  }
  append(o) {
    this.grow(o.n);
    const v0 = this.n,
      i0 = this.ni;
    this.P.set(o.P.subarray(0, o.n * 3), v0 * 3);
    this.N.set(o.N.subarray(0, o.n * 3), v0 * 3);
    this.C.set(o.C.subarray(0, o.n * 3), v0 * 3);
    this.UV.set(o.UV.subarray(0, o.n * 2), v0 * 2);
    this.R.set(o.R.subarray(0, o.n), v0);
    this.AO.set(o.AO.subarray(0, o.n), v0);
    this.M.set(o.M.subarray(0, o.n), v0);
    this.X.set(o.X.subarray(0, o.n * 4), v0 * 4);
    this.W.set(o.W.subarray(0, o.n), v0);
    this.B.set(o.B.subarray(0, o.n * 3), v0 * 3);
    this.K.set(o.K.subarray(0, o.n), v0);
    this.n += o.n;
    if (this.ni + o.ni > this.I.length) {
      const t = new Uint32Array(Math.max(this.I.length * 2, this.ni + o.ni));
      t.set(this.I.subarray(0, this.ni));
      this.I = t;
    }
    for (let i = 0; i < o.ni; i++) this.I[i0 + i] = o.I[i] + v0;
    this.ni += o.ni;
    return { v0, nv: o.n, i0, ni: o.ni };
  }
}

export function grid(M, nu, nv, fn, o = {}) {
  const v0 = M.n,
    i0 = M.ni,
    W = nu + 1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) fn(i / nu, j / nv, i, j);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (o.skip && o.skip(i, j)) continue;
      const a = v0 + j * W + i;
      if (o.flip) M.quad(a, a + W, a + W + 1, a + 1);
      else M.quad(a, a + 1, a + W + 1, a + W);
    }
  M.smooth(v0, i0);
  if (o.wrap)
    for (let j = 0; j <= nv; j++) {
      const a = (v0 + j * W) * 3,
        b = a + nu * 3;
      for (let k = 0; k < 3; k++) M.N[a + k] = M.N[b + k] = (M.N[a + k] + M.N[b + k]) * 0.5;
    }
  if (o.out) {
    let s = 0;
    for (let i = v0; i < M.n; i++) s += M.N[i * 3] * o.out[0] + M.N[i * 3 + 1] * o.out[1] + M.N[i * 3 + 2] * o.out[2];
    if (s < 0) {
      for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
      for (let i = i0; i < M.ni; i += 3) {
        const t = M.I[i + 1];
        M.I[i + 1] = M.I[i + 2];
        M.I[i + 2] = t;
      }
    }
  }
  return v0;
}
