export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a) => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
export const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};

export class Rng {
  constructor(s) {
    this.s = (Math.imul((s * 7919) | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 7;
    for (let i = 0; i < 4; i++) this.n();
  }
  n() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  r(a, b) {
    return a + (b - a) * this.n();
  }
  i(a, b) {
    return Math.floor(this.r(a, b + 1));
  }
  pick(a) {
    return a[Math.floor(this.n() * a.length)];
  }
  g() {
    return (this.n() + this.n() + this.n() - 1.5) * 1.4;
  }
  dir() {
    const z = this.r(-1, 1),
      a = this.r(0, TAU),
      q = Math.sqrt(1 - z * z);
    return [q * Math.cos(a), z, q * Math.sin(a)];
  }
  jit(d, k) {
    return norm(mad(d, this.dir(), k));
  }
}

const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(mix(h3(i, j, k), h3(i + 1, j, k), u), mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v);
  const b = mix(mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v);
  return mix(a, b, w);
}
export const fbm = (x, y, z, o = 3) => {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 7.1;
    y = y * 2.03 + 3.3;
    z = z * 2.03 + 1.7;
  }
  return s / n;
};

export const MAT = { FLESH: 0, AXIS: 1, POLYP: 2, SPONGE: 3, TENT: 4, FEATHER: 5, CRUST: 6, LEATHER: 7 };
export const VB = 32;

export class Mesh {
  constructor(cap = 8192) {
    this.nv = 0;
    this.ni = 0;
    this.alloc(cap);
    this.I = new Uint32Array(cap * 6);
    this.mat = 0;
    this.trans = 0.3;
    this.sway = 0;
    this.ph = 0;
    this.ao = 1;
    this.fuzz = 0.3;
    this.thin = 0;
  }
  alloc(cap) {
    const g = (A, n, old) => {
      const a = new A(cap * n);
      if (old) a.set(old);
      return a;
    };
    this.P = g(Float32Array, 3, this.P);
    this.N = g(Float32Array, 3, this.N);
    this.C = g(Float32Array, 3, this.C);
    this.A = g(Float32Array, 6, this.A);
    this.M = g(Uint8Array, 1, this.M);
    this.Q = g(Uint16Array, 1, this.Q);
    if (this.G) this.G = g(Float32Array, 3, this.G);
    this.cap = cap;
  }
  set(mat, trans, fuzz = 0.3, thin = 0) {
    this.mat = mat;
    this.trans = trans;
    this.fuzz = fuzz;
    this.thin = thin;
    return this;
  }
  v(x, y, z, nx, ny, nz, c, k = 1) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 3,
      a = i * 6;
    this.P[o] = x;
    this.P[o + 1] = y;
    this.P[o + 2] = z;
    this.N[o] = nx;
    this.N[o + 1] = ny;
    this.N[o + 2] = nz;
    this.C[o] = c[0] * k;
    this.C[o + 1] = c[1] * k;
    this.C[o + 2] = c[2] * k;
    const A = this.A;
    A[a] = this.ao;
    A[a + 1] = this.trans;
    A[a + 2] = this.sway;
    A[a + 3] = this.ph;
    A[a + 4] = this.fuzz;
    A[a + 5] = this.thin;
    this.M[i] = this.mat;
    this.Q[i] = this.node || 0;
    return i;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  tube(pts, rad, col, o = {}) {
    const n = pts.length,
      S = o.sides || 6,
      base = this.nv;
    let T = norm(sub(pts[1], pts[0]));
    let U = o.up ? norm(mad(o.up, T, -dot(o.up, T))) : perp(T);
    const flat = o.flat || 1,
      ao0 = this.ao,
      tr0 = this.trans;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      T = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
      U = norm(mad(U, T, -dot(U, T)));
      const W = cross(T, U);
      const c = typeof col === 'function' ? col(t, i) : col,
        p = pts[i],
        r = rad[i];
      if (o.sway) this.sway = mix(o.sway[0], o.sway[1], t);
      if (o.ao) this.ao = mix(o.ao[0], o.ao[1], t);
      if (o.trans) this.trans = mix(o.trans[0], o.trans[1], t);
      for (let s = 0; s < S; s++) {
        const a = (s / S) * TAU,
          ca = Math.cos(a),
          sa = Math.sin(a);
        const rr = o.bump ? r * o.bump(t, a, i) : r;
        const nx = U[0] * ca + W[0] * sa,
          ny = U[1] * ca + W[1] * sa,
          nz = U[2] * ca + W[2] * sa;
        this.v(
          p[0] + (U[0] * ca * flat + W[0] * sa) * rr,
          p[1] + (U[1] * ca * flat + W[1] * sa) * rr,
          p[2] + (U[2] * ca * flat + W[2] * sa) * rr,
          nx,
          ny,
          nz,
          c,
        );
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let s = 0; s < S; s++) {
        const a = base + i * S + s,
          b = base + i * S + ((s + 1) % S);
        this.tri(a, b, b + S);
        this.tri(a, b + S, a + S);
      }
    if (o.cap !== false) {
      const p = pts[n - 1],
        c = typeof col === 'function' ? col(1, n - 1) : col,
        e = this.v(
          p[0] + T[0] * rad[n - 1] * (o.capK ?? 0.8),
          p[1] + T[1] * rad[n - 1] * (o.capK ?? 0.8),
          p[2] + T[2] * rad[n - 1] * (o.capK ?? 0.8),
          T[0],
          T[1],
          T[2],
          c,
        );
      for (let s = 0; s < S; s++) this.tri(base + (n - 1) * S + s, base + (n - 1) * S + ((s + 1) % S), e);
    }
    this.ao = ao0;
    this.trans = tr0;
    return base;
  }
  spike(p, d, l, r, c0, c1 = c0, S = 3, bend = null) {
    const U = perp(d),
      W = cross(d, U),
      b = this.nv;
    for (let s = 0; s < S; s++) {
      const a = (s / S) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        nx = U[0] * ca + W[0] * sa,
        ny = U[1] * ca + W[1] * sa,
        nz = U[2] * ca + W[2] * sa;
      this.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, c0);
    }
    let q = mad(p, d, l);
    if (bend) q = add(q, bend);
    const e = this.v(q[0], q[1], q[2], d[0], d[1], d[2], c1);
    for (let s = 0; s < S; s++) this.tri(b + s, b + ((s + 1) % S), e);
  }
  bud(p, d, l, r, c0, c1 = c0, S = 4) {
    const U = perp(d),
      W = cross(d, U),
      b = this.nv;
    this.v(p[0], p[1], p[2], -d[0], -d[1], -d[2], c0);
    for (let s = 0; s < S; s++) {
      const a = (s / S) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        nx = U[0] * ca + W[0] * sa,
        ny = U[1] * ca + W[1] * sa,
        nz = U[2] * ca + W[2] * sa;
      this.v(
        p[0] + d[0] * l * 0.55 + nx * r,
        p[1] + d[1] * l * 0.55 + ny * r,
        p[2] + d[2] * l * 0.55 + nz * r,
        nx,
        ny,
        nz,
        lerp3(c0, c1, 0.6),
      );
    }
    const e = this.v(p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l, d[0], d[1], d[2], c1);
    for (let s = 0; s < S; s++) {
      const i = b + 1 + s,
        j = b + 1 + ((s + 1) % S);
      this.tri(b, j, i);
      this.tri(i, j, e);
    }
  }
  grid(nu, nv, f, wrap = true, flip = false) {
    const b = this.nv,
      i0 = this.ni,
      W = wrap ? nu : nu + 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i < W; i++) {
        const q = f(i / nu, j / nv);
        if (q.ao !== undefined) this.ao = q.ao;
        if (q.trans !== undefined) this.trans = q.trans;
        if (q.sway !== undefined) this.sway = q.sway;
        this.v(q.p[0], q.p[1], q.p[2], 0, 1, 0, q.c);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = b + j * W + i,
          c = b + j * W + ((i + 1) % W);
        if (flip) {
          this.tri(a, c + W, c);
          this.tri(a, a + W, c + W);
        } else {
          this.tri(a, c, c + W);
          this.tri(a, c + W, a + W);
        }
      }
    this.smooth(b, i0);
    this.ao = 1;
    return b;
  }
  smooth(v0, i0) {
    const P = this.P,
      N = this.N,
      I = this.I;
    N.fill(0, v0 * 3, this.nv * 3);
    for (let t = i0; t < this.ni; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        N[k] += nx;
        N[k + 1] += ny;
        N[k + 2] += nz;
      }
    }
    for (let k = v0 * 3; k < this.nv * 3; k += 3) {
      const l = Math.hypot(N[k], N[k + 1], N[k + 2]);
      if (l > 1e-14) {
        N[k] /= l;
        N[k + 1] /= l;
        N[k + 2] /= l;
      } else N[k + 1] = 1;
    }
  }
  append(o, xf) {
    const b = this.nv;
    while (this.nv + o.nv > this.cap) this.alloc(this.cap * 2);
    for (let i = 0; i < o.nv * 3; i += 3) {
      const p = xf.p(o.P[i], o.P[i + 1], o.P[i + 2]),
        n = xf.n(o.N[i], o.N[i + 1], o.N[i + 2]),
        k = b * 3 + i;
      this.P[k] = p[0];
      this.P[k + 1] = p[1];
      this.P[k + 2] = p[2];
      this.N[k] = n[0];
      this.N[k + 1] = n[1];
      this.N[k + 2] = n[2];
    }
    if (o.G) {
      if (!this.G) this.G = new Float32Array(this.cap * 3);
      for (let i = 0; i < o.nv * 3; i += 3) {
        const n = xf.n(o.G[i], o.G[i + 1], o.G[i + 2]),
          k = b * 3 + i;
        this.G[k] = n[0];
        this.G[k + 1] = n[1];
        this.G[k + 2] = n[2];
      }
    }
    this.C.set(o.C.subarray(0, o.nv * 3), b * 3);
    this.A.set(o.A.subarray(0, o.nv * 6), b * 6);
    this.M.set(o.M.subarray(0, o.nv), b);
    for (let i = 0; i < o.nv; i++) this.Q[b + i] = this.node || 0;
    this.nv += o.nv;
    while (this.ni + o.ni > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    for (let i = 0; i < o.ni; i++) this.I[this.ni++] = o.I[i] + b;
  }
}

export function frame(o, up, fwd, s = 1) {
  const Y = norm(up);
  let X = cross(Y, fwd);
  X = len(X) < 1e-4 ? perp(Y) : norm(X);
  const Z = cross(X, Y);
  const n = (x, y, z) => [
    X[0] * x + Y[0] * y + Z[0] * z,
    X[1] * x + Y[1] * y + Z[1] * z,
    X[2] * x + Y[2] * y + Z[2] * z,
  ];
  return {
    X,
    Y,
    Z,
    n,
    p: (x, y, z) => {
      const q = n(x * s, y * s, z * s);
      return [o[0] + q[0], o[1] + q[1], o[2] + q[2]];
    },
  };
}

export function bake(M, origin, sun, ground, o = {}) {
  const { P, N, C, A, I, nv, ni } = M;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < nv * 3; i += 3)
    for (let a = 0; a < 3; a++) {
      if (P[i + a] < lo[a]) lo[a] = P[i + a];
      if (P[i + a] > hi[a]) hi[a] = P[i + a];
    }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.05),
    G = o.res || 36,
    cs = ext / G;
  const gx = Math.ceil((hi[0] - lo[0]) / cs) + 5,
    gy = Math.ceil((hi[1] - lo[1]) / cs) + 5,
    gz = Math.ceil((hi[2] - lo[2]) / cs) + 5;
  const ox = lo[0] - 2 * cs,
    oy = lo[1] - 2 * cs,
    oz = lo[2] - 2 * cs;
  let D = new Float32Array(gx * gy * gz);
  const at = (x, y, z) => Math.floor((x - ox) / cs) + gx * (Math.floor((y - oy) / cs) + gy * Math.floor((z - oz) / cs));
  const dens = (o.dens ?? 1) / (cs * cs);
  for (let t = 0; t < ni; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const ar =
      0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * dens * (1 - 0.5 * A[I[t] * 6 + 1]);
    const w = ar / 3;
    D[at(P[a], P[a + 1], P[a + 2])] += w;
    D[at(P[b], P[b + 1], P[b + 2])] += w;
    D[at(P[c], P[c + 1], P[c + 2])] += w;
  }
  const blur = (S) => {
    const R = new Float32Array(S.length);
    for (let z = 1; z < gz - 1; z++)
      for (let y = 1; y < gy - 1; y++)
        for (let x = 1; x < gx - 1; x++) {
          const i = x + gx * (y + gy * z),
            s = gx * gy;
          R[i] = (S[i] * 2 + S[i - 1] + S[i + 1] + S[i - gx] + S[i + gx] + S[i - s] + S[i + s]) / 8;
        }
    return R;
  };
  D = blur(D);
  const B = blur(blur(blur(D)));
  const get = (S, x, y, z) => {
    const i = Math.floor((x - ox) / cs),
      j = Math.floor((y - oy) / cs),
      k = Math.floor((z - oz) / cs);
    return i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz ? 0 : S[i + gx * (j + gy * k)];
  };
  const dirs = [];
  for (let i = 0; i < 14; i++) {
    const y = 1 - ((i + 0.5) / 14) * 1.5,
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = i * 2.39996;
    dirs.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  const reach = ext * 0.6,
    steps = 9,
    st = reach / steps;
  const march = (x, y, z, d, n, s0) => {
    let acc = 0;
    const d0 = d[0],
      d1 = d[1],
      d2 = d[2];
    for (let k = 0; k < n; k++) {
      const l = s0 + k * st,
        i = Math.floor((x + d0 * l - ox) / cs),
        j = Math.floor((y + d1 * l - oy) / cs),
        c = Math.floor((z + d2 * l - oz) / cs);
      if (i >= 0 && j >= 0 && c >= 0 && i < gx && j < gy && c < gz) acc += D[i + gx * (j + gy * c)];
    }
    return acc * (st / cs) * 0.22;
  };
  const cache = new Map();
  const buf = new ArrayBuffer(nv * VB),
    F = new Float32Array(buf),
    S8 = new Int8Array(buf),
    U8 = new Uint8Array(buf);
  const s8 = (v) => Math.round(clamp(v, -1, 1) * 127),
    u8 = (v) => Math.round(clamp(v, 0, 1) * 255);
  const kAO = o.ao ?? 0.9,
    kSun = o.sun ?? 0.8,
    amb = o.amb ?? 1;
  for (let i = 0; i < nv; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    const key = at(x, y, z) * 8 + (nx > 0 ? 1 : 0) + (ny > 0 ? 2 : 0) + (nz > 0 ? 4 : 0);
    let q = cache.get(key);
    if (!q) {
      const e = cs * 1.5;
      let mx = get(B, x - e, y, z) - get(B, x + e, y, z),
        my = get(B, x, y - e, z) - get(B, x, y + e, z),
        mz = get(B, x, y, z - e) - get(B, x, y, z + e);
      let ml = Math.hypot(mx, my, mz);
      if (ml < 1e-5) {
        mx = nx;
        my = ny + 0.3;
        mz = nz;
        ml = Math.hypot(mx, my, mz) || 1;
      }
      mx /= ml;
      my /= ml;
      mz /= ml;
      let vis = 0,
        ws = 0;
      for (const d of dirs) {
        const w = Math.max(0.15, 0.5 + 0.5 * (d[0] * nx + d[1] * ny + d[2] * nz)) * (0.6 + 0.4 * d[1]);
        let v = Math.exp(-kAO * march(x, y, z, d, steps, cs));
        if (ground && d[1] < 0.3)
          v *= 0.35 + 0.65 * ss(-0.05, 0.15, y + d[1] * 0.2 - ground(x + d[0] * 0.2, z + d[2] * 0.2));
        vis += v * w;
        ws += w;
      }
      const sv = Math.exp(-kSun * march(x, y, z, sun, steps + 3, cs * 1.5));
      q = [vis / ws, sv, mx, my, mz];
      cache.set(key, q);
    }
    const a = i * 6,
      b = i * 32,
      f = i * 8;
    F[f] = x + origin[0];
    F[f + 1] = y + origin[1];
    F[f + 2] = z + origin[2];
    S8[b + 12] = s8(nx);
    S8[b + 13] = s8(ny);
    S8[b + 14] = s8(nz);
    S8[b + 15] = s8(A[a + 2]);
    U8[b + 16] = u8(Math.sqrt(Math.max(0, C[i * 3])));
    U8[b + 17] = u8(Math.sqrt(Math.max(0, C[i * 3 + 1])));
    U8[b + 18] = u8(Math.sqrt(Math.max(0, C[i * 3 + 2])));
    U8[b + 19] = u8(q[0] * A[a] * amb);
    U8[b + 20] = u8(A[a + 1]);
    U8[b + 21] = u8(q[1]);
    U8[b + 22] = M.M[i] * 32;
    U8[b + 23] = u8(A[a + 4]);
    if (M.G && (M.G[i * 3] || M.G[i * 3 + 1] || M.G[i * 3 + 2])) {
      S8[b + 24] = s8(M.G[i * 3]);
      S8[b + 25] = s8(M.G[i * 3 + 1]);
      S8[b + 26] = s8(M.G[i * 3 + 2]);
    } else {
      S8[b + 24] = s8(q[2]);
      S8[b + 25] = s8(q[3]);
      S8[b + 26] = s8(q[4]);
    }
    S8[b + 27] = s8(A[a + 3] * 2 - 1);
    U8[b + 28] = u8(A[a + 5]);
    U8[b + 29] = M.Q[i] & 255;
    U8[b + 30] = M.Q[i] >> 8;
    U8[b + 31] = u8(o.flex ?? 0.5);
  }
  const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2 + origin[a]);
  return { v: buf, i: I.slice(0, ni), c, r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 };
}
