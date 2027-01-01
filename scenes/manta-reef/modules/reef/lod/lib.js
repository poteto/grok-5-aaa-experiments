import { LAYERS, LIKE, SKIN0, RS } from '../material/coral/relief.js';

export const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export const rnd = (x) => {
  const f = Math.floor(x);
  return f + (((x - f) * 2) | 0);
};
export const s8 = (v) => (v < -1 ? -127 : v > 1 ? 127 : rnd(v * 127));
export const g8 = (v) => (v <= 0 ? 0 : v >= 1.99 ? 255 : (v * 128 + 0.5) | 0);

const ab = (v) =>
  v instanceof ArrayBuffer
    ? v
    : v.byteOffset === 0 && v.byteLength === v.buffer.byteLength
      ? v.buffer
      : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
export const toBuffer = ab;

export function view(v) {
  if (v && v.F && v.W) return v;
  const b = ab(v);
  return {
    buf: b,
    nv: b.byteLength >> 5,
    F: new Float32Array(b),
    S: new Int8Array(b),
    U: new Uint8Array(b),
    H: new Int16Array(b),
    Q: new Uint16Array(b),
    W: new Uint32Array(b),
  };
}

export const setN = (m, k, x, y, z) => {
  const l = Math.hypot(x, y, z) || 1,
    b = k * 32;
  m.S[b + 12] = s8(x / l);
  m.S[b + 13] = s8(y / l);
  m.S[b + 14] = s8(z / l);
};

export function mixVert(dst, k, src, a, b, t = 0.5) {
  const o = k * 8,
    A = a * 8,
    B = b * 8,
    d = k * 32,
    p = a * 32,
    q = b * 32,
    u = 1 - t,
    sF = src.F,
    sS = src.S,
    dS = dst.S;
  const x = sF[A] * u + sF[B] * t,
    y = sF[A + 1] * u + sF[B + 1] * t,
    z = sF[A + 2] * u + sF[B + 2] * t;
  const nx = sS[p + 12] * u + sS[q + 12] * t,
    ny = sS[p + 13] * u + sS[q + 13] * t,
    nz = sS[p + 14] * u + sS[q + 14] * t;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (l > 1e-3) {
    dS[d + 12] = rnd((nx * 127) / l);
    dS[d + 13] = rnd((ny * 127) / l);
    dS[d + 14] = rnd((nz * 127) / l);
  } else {
    const m = (t < 0.5 ? a : b) * 32;
    dS[d + 12] = sS[m + 12];
    dS[d + 13] = sS[m + 13];
    dS[d + 14] = sS[m + 14];
  }
  mixRest(dst, k, src, a, b, t);
  dst.F[o] = x;
  dst.F[o + 1] = y;
  dst.F[o + 2] = z;
  return k;
}

export function mixRest(dst, k, src, a, b, t) {
  const n = t < 0.5 ? a : b,
    d = k * 32,
    p = a * 32,
    q = b * 32,
    u = 1 - t;
  const sS = src.S,
    dS = dst.S,
    sU = src.U,
    dU = dst.U;
  const pa = src.Q[a * 16 + 9],
    pb = src.Q[b * 16 + 9],
    id = src.W[n * 8 + 7];
  dS[d + 15] = rnd(sS[p + 15] * u + sS[q + 15] * t);
  const nx = sS[p + 24] * u + sS[q + 24] * t,
    ny = sS[p + 25] * u + sS[q + 25] * t,
    nz = sS[p + 26] * u + sS[q + 26] * t;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (l > 1e-3) {
    dS[d + 24] = rnd((nx * 127) / l);
    dS[d + 25] = rnd((ny * 127) / l);
    dS[d + 26] = rnd((nz * 127) / l);
  } else {
    dS[d + 24] = sS[n * 32 + 24];
    dS[d + 25] = sS[n * 32 + 25];
    dS[d + 26] = sS[n * 32 + 26];
  }
  dS[d + 27] = rnd(sS[p + 27] * u + sS[q + 27] * t);
  dU[d + 20] = rnd(sU[p + 20] * u + sU[q + 20] * t);
  dU[d + 21] = rnd(sU[p + 21] * u + sU[q + 21] * t);
  dU[d + 22] = rnd(sU[p + 22] * u + sU[q + 22] * t);
  dU[d + 23] = rnd(sU[p + 23] * u + sU[q + 23] * t);
  const youth = rnd(sU[p + 31] * u + sU[q + 31] * t);
  dst.H[k * 16 + 8] = rnd(src.H[a * 16 + 8] * u + src.H[b * 16 + 8] * t);
  let pk = t < 0.5 ? pa : pb;
  if (pa >> 12 === pb >> 12 && pa & 63 && pb & 63)
    pk =
      (pa & 0x7000) |
      (rnd(((pa >> 6) & 63) * u + ((pb >> 6) & 63) * t) << 6) |
      Math.max(1, rnd((pa & 63) * u + (pb & 63) * t));
  dst.Q[k * 16 + 9] = pk;
  dst.W[k * 8 + 7] = id;
  dU[d + 31] = youth;
  return k;
}

export class Out {
  constructor(cap = 4096) {
    this.nv = 0;
    this.ni = 0;
    this.I = new Uint32Array(cap * 6);
    this.alloc(cap);
    this.hasX = false;
    this.hasAnchor = false;
  }
  static from(mesh, extra = 1024) {
    const m = view(mesh.v),
      o = new Out(m.nv + extra);
    o.W.set(m.W.subarray(0, m.nv * 8));
    o.nv = m.nv;
    for (let i = 0; i < m.nv; i++)
      for (let c = 0; c < 3; c++) o.A[i * 3 + c] = mesh.anchor ? mesh.anchor[i * 3 + c] : m.F[i * 8 + c];
    if (mesh.anchor) o.hasAnchor = true;
    if (mesh.x) {
      o.X.set(mesh.x);
      o.hasX = true;
    }
    o.room(mesh.i.length);
    o.I.set(mesh.i);
    o.ni = mesh.i.length;
    return o;
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 32),
      X = new Uint8Array(cap * 4),
      A = new Float32Array(cap * 3);
    new Uint32Array(X.buffer).fill(0x00ff8080);
    if (this.buf) {
      new Uint8Array(b).set(this.U);
      X.set(this.X);
      A.set(this.A);
    }
    this.buf = b;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
    this.H = new Int16Array(b);
    this.Q = new Uint16Array(b);
    this.W = new Uint32Array(b);
    this.cap = cap;
    this.X = X;
    this.A = A;
  }
  room(n) {
    if (this.ni + n > this.I.length) {
      const I = new Uint32Array(Math.max(this.I.length * 2, this.ni + n));
      I.set(this.I.subarray(0, this.ni));
      this.I = I;
    }
  }
  next() {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    return this.nv++;
  }
  copy(src, k) {
    const i = this.next();
    if (!src.W) src = view(src);
    const W = this.W,
      R = src.W,
      o = i * 8,
      s = k * 8;
    W[o] = R[s];
    W[o + 1] = R[s + 1];
    W[o + 2] = R[s + 2];
    W[o + 3] = R[s + 3];
    W[o + 4] = R[s + 4];
    W[o + 5] = R[s + 5];
    W[o + 6] = R[s + 6];
    W[o + 7] = R[s + 7];
    this.A[i * 3] = this.F[i * 8];
    this.A[i * 3 + 1] = this.F[i * 8 + 1];
    this.A[i * 3 + 2] = this.F[i * 8 + 2];
    if (src.X) for (let c = 0; c < 4; c++) this.X[i * 4 + c] = src.X[k * 4 + c];
    return i;
  }
  mix(src, a, b, t) {
    const i = this.next();
    if (!src.W) src = view(src);
    mixVert(this, i, src, a, b, t);
    this.A[i * 3] = this.F[i * 8];
    this.A[i * 3 + 1] = this.F[i * 8 + 1];
    this.A[i * 3 + 2] = this.F[i * 8 + 2];
    return i;
  }
  put(src, k, x, y, z, nx, ny, nz) {
    const i = this.copy(src, k);
    this.F[i * 8] = this.A[i * 3] = x;
    this.F[i * 8 + 1] = this.A[i * 3 + 1] = y;
    this.F[i * 8 + 2] = this.A[i * 3 + 2] = z;
    if (nx !== undefined) setN(this, i, nx, ny, nz);
    return i;
  }
  pos(i, x, y, z) {
    this.F[i * 8] = x;
    this.F[i * 8 + 1] = y;
    this.F[i * 8 + 2] = z;
  }
  nrm(i, x, y, z) {
    setN(this, i, x, y, z);
  }
  anchor(i, x, y, z) {
    this.hasAnchor = true;
    this.A[i * 3] = x;
    this.A[i * 3 + 1] = y;
    this.A[i * 3 + 2] = z;
  }
  light(i, cav, sun, maps = 1, own = 0) {
    this.hasX = true;
    const o = i * 4;
    this.X[o] = g8(cav);
    this.X[o + 1] = g8(sun);
    this.X[o + 2] = q8(maps);
    this.X[o + 3] = q8(own);
  }
  tri(a, b, c) {
    this.room(3);
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  append(mesh) {
    const m = view(mesh.v),
      v0 = this.nv;
    while (v0 + m.nv > this.cap) this.alloc(this.cap * 2);
    this.W.set(m.W.subarray(0, m.nv * 8), v0 * 8);
    for (let i = 0; i < m.nv; i++)
      for (let c = 0; c < 3; c++) this.A[(v0 + i) * 3 + c] = mesh.anchor ? mesh.anchor[i * 3 + c] : m.F[i * 8 + c];
    if (mesh.anchor) this.hasAnchor = true;
    if (mesh.x) {
      this.X.set(mesh.x, v0 * 4);
      this.hasX = true;
    }
    this.room(mesh.i.length);
    for (let e = 0; e < mesh.i.length; e++) this.I[this.ni++] = mesh.i[e] + v0;
    this.nv += m.nv;
    return v0;
  }
  tube(src, k, P, R, sides = 6, attr = null, cap = true) {
    const n = R.length,
      v0 = this.nv,
      rings = cap ? n - 1 : n;
    let tx = P[3] - P[0],
      ty = P[4] - P[1],
      tz = P[5] - P[2],
      l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    let bx = 0,
      by = 0,
      bz = 0;
    if (Math.abs(ty) < 0.9) {
      bx = tz;
      bz = -tx;
    } else bx = 1;
    for (let r = 0; r < n; r++) {
      const a = Math.max(0, r - 1) * 3,
        b = Math.min(n - 1, r + 1) * 3,
        o = r * 3;
      tx = P[b] - P[a];
      ty = P[b + 1] - P[a + 1];
      tz = P[b + 2] - P[a + 2];
      l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      const d = bx * tx + by * ty + bz * tz;
      bx -= tx * d;
      by -= ty * d;
      bz -= tz * d;
      l = Math.hypot(bx, by, bz) || 1;
      bx /= l;
      by /= l;
      bz /= l;
      const cx = ty * bz - tz * by,
        cy = tz * bx - tx * bz,
        cz = tx * by - ty * bx;
      if (r === rings) {
        const i = this.put(src, k, P[o], P[o + 1], P[o + 2], tx, ty, tz);
        if (attr) attr(i, 1, r);
        break;
      }
      const seg = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) || 1;
      const sl = Math.max(-1.5, Math.min(2, (R[a / 3] - R[b / 3]) / seg));
      for (let s = 0; s < sides; s++) {
        const an = (s / sides) * 6.283185307,
          ca = Math.cos(an),
          sa = Math.sin(an);
        const ex = bx * ca + cx * sa,
          ey = by * ca + cy * sa,
          ez = bz * ca + cz * sa;
        const i = this.put(
          src,
          k,
          P[o] + ex * R[r],
          P[o + 1] + ey * R[r],
          P[o + 2] + ez * R[r],
          ex + tx * sl,
          ey + ty * sl,
          ez + tz * sl,
        );
        if (this.S[i * 32 + 15] > 0) this.S[i * 32 + 27] = s8(R[r] / 0.06);
        if (attr) attr(i, r / (n - 1), r);
      }
    }
    for (let r = 0; r < rings - 1; r++)
      for (let s = 0; s < sides; s++) {
        const a = v0 + r * sides + s,
          b = v0 + r * sides + ((s + 1) % sides);
        this.tri(a, b, b + sides);
        this.tri(a, b + sides, a + sides);
      }
    if (cap) {
      const L = v0 + (rings - 1) * sides,
        t = v0 + rings * sides;
      for (let s = 0; s < sides; s++) this.tri(L + s, L + ((s + 1) % sides), t);
    }
    return v0;
  }
  normals(v0 = 0, i0 = 0) {
    computeNormals(this, this.I.subarray(i0, this.ni), v0, this.nv);
    return this;
  }
  pack(extra = {}) {
    const r = { v: this.buf.slice(0, this.nv * 32), i: this.I.slice(0, this.ni), ...extra };
    if (this.hasX && !r.x) r.x = this.X.slice(0, this.nv * 4);
    if (this.hasAnchor && !r.anchor) r.anchor = this.A.slice(0, this.nv * 3);
    return r;
  }
}

export function computeNormals(m, I, v0 = 0, v1 = m.nv) {
  m = view(m);
  const A = new Float32Array((v1 - v0) * 3),
    F = m.F;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) {
      const o = (I[t + k] - v0) * 3;
      if (o < 0 || o >= A.length) continue;
      A[o] += x;
      A[o + 1] += y;
      A[o + 2] += z;
    }
  }
  for (let i = v0; i < v1; i++) {
    const o = (i - v0) * 3;
    if (A[o] || A[o + 1] || A[o + 2]) setN(m, i, A[o], A[o + 1], A[o + 2]);
  }
}

export function positions(m) {
  m = view(m);
  const P = new Float32Array(m.nv * 3);
  for (let i = 0; i < m.nv; i++) {
    P[i * 3] = m.F[i * 8];
    P[i * 3 + 1] = m.F[i * 8 + 1];
    P[i * 3 + 2] = m.F[i * 8 + 2];
  }
  return P;
}

export function limbs(mesh) {
  const m = view(mesh.v),
    F = m.F,
    I = mesh.i,
    out = [];
  let t = 0;
  while (t < I.length) {
    const t0 = t;
    let a = I[t],
      b = a;
    for (; t < I.length; t += 3) {
      const x = I[t],
        y = I[t + 1],
        z = I[t + 2],
        m0 = Math.min(x, y, z),
        m1 = Math.max(x, y, z);
      if (t > t0 && (m0 > b || m1 < a)) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    const cnt = b - a + 1,
      nt = (t - t0) / 3,
      limb = m.S[a * 32 + 15] > 0;
    let s = 0,
      rings = 0,
      cap = false;
    if (I[t0] === a && I[t0 + 1] === a + 1) {
      if (cnt === 4 && nt === 3 && I[t0 + 2] === a + 3) {
        s = 3;
        rings = 1;
        cap = true;
      } else {
        const s0 = I[t0 + 2] - a - 1;
        if (s0 >= 3 && s0 <= 32) {
          const rg = Math.floor(cnt / s0),
            ex = cnt - rg * s0;
          if (rg >= 2 && ex <= 1 && nt === (rg - 1) * s0 * 2 + (ex ? s0 : 0)) {
            s = s0;
            rings = rg;
            cap = ex === 1;
          }
        }
      }
    }
    let tube = null;
    if (s) {
      const n = rings + (cap ? 1 : 0),
        P = new Float32Array(n * 3),
        R = new Float32Array(n);
      let len = 0,
        rmax = 0;
      for (let k = 0; k < rings; k++) {
        const q = (a + k * s) * 8;
        let x = 0,
          y = 0,
          z = 0,
          r = 0;
        for (let i = 0; i < s * 8; i += 8) {
          x += F[q + i];
          y += F[q + i + 1];
          z += F[q + i + 2];
        }
        x /= s;
        y /= s;
        z /= s;
        for (let i = 0; i < s * 8; i += 8) r += Math.hypot(F[q + i] - x, F[q + i + 1] - y, F[q + i + 2] - z);
        P[k * 3] = x;
        P[k * 3 + 1] = y;
        P[k * 3 + 2] = z;
        R[k] = r / s;
        rmax = Math.max(rmax, r / s);
      }
      if (cap) {
        P[rings * 3] = F[b * 8];
        P[rings * 3 + 1] = F[b * 8 + 1];
        P[rings * 3 + 2] = F[b * 8 + 2];
      }
      for (let k = 1; k < n; k++)
        len += Math.hypot(P[k * 3] - P[k * 3 - 3], P[k * 3 + 1] - P[k * 3 - 2], P[k * 3 + 2] - P[k * 3 - 1]);
      tube = { sides: s, rings, cap, P, R, len, rmax };
    }
    out.push({ v0: a, v1: b + 1, i0: t0, i1: t, limb, tube });
  }
  return out;
}

export function subset(mesh, pieces) {
  const m = view(mesh.v),
    o = new Out(1024);
  for (const p of pieces) {
    const v0 = o.nv;
    for (let i = p.v0; i < p.v1; i++) o.copy(m, i);
    for (let e = p.i0; e < p.i1; e += 3)
      o.tri(mesh.i[e] - p.v0 + v0, mesh.i[e + 1] - p.v0 + v0, mesh.i[e + 2] - p.v0 + v0);
  }
  return o.pack();
}

const grids = new WeakMap();
function gridNear(col) {
  let g = grids.get(col.v);
  if (g) return g;
  const m = view(col.v),
    F = m.F,
    nv = m.nv;
  if (!nv) return () => -1;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < nv * 8; i += 8) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const h = Math.max(0.02, Math.max(x1 - x0, y1 - y0, z1 - z0) / 40),
    inv = 1 / h;
  x0 -= 2 * h;
  y0 -= 2 * h;
  z0 -= 2 * h;
  const nx = Math.ceil((x1 - x0) * inv) + 3,
    ny = Math.ceil((y1 - y0) * inv) + 3,
    nz = Math.ceil((z1 - z0) * inv) + 3,
    N = nx * ny * nz,
    sz = nx * ny;
  const G = new Int32Array(N).fill(-1),
    Q = new Int32Array(N);
  let qe = 0;
  for (let i = 0; i < nv; i++) {
    const c =
      (((F[i * 8] - x0) * inv) | 0) + (((F[i * 8 + 1] - y0) * inv) | 0) * nx + (((F[i * 8 + 2] - z0) * inv) | 0) * sz;
    if (G[c] < 0) {
      G[c] = i;
      Q[qe++] = c;
    }
  }
  for (let q = 0; q < qe; q++) {
    const c = Q[q],
      v = G[c],
      i = c % nx,
      j = ((c / nx) | 0) % ny,
      k = (c / sz) | 0;
    if (i > 0 && G[c - 1] < 0) {
      G[c - 1] = v;
      Q[qe++] = c - 1;
    }
    if (i < nx - 1 && G[c + 1] < 0) {
      G[c + 1] = v;
      Q[qe++] = c + 1;
    }
    if (j > 0 && G[c - nx] < 0) {
      G[c - nx] = v;
      Q[qe++] = c - nx;
    }
    if (j < ny - 1 && G[c + nx] < 0) {
      G[c + nx] = v;
      Q[qe++] = c + nx;
    }
    if (k > 0 && G[c - sz] < 0) {
      G[c - sz] = v;
      Q[qe++] = c - sz;
    }
    if (k < nz - 1 && G[c + sz] < 0) {
      G[c + sz] = v;
      Q[qe++] = c + sz;
    }
  }
  g = (x, y, z) => {
    let i = ((x - x0) * inv) | 0,
      j = ((y - y0) * inv) | 0,
      k = ((z - z0) * inv) | 0;
    i = i < 0 ? 0 : i >= nx ? nx - 1 : i;
    j = j < 0 ? 0 : j >= ny ? ny - 1 : j;
    k = k < 0 ? 0 : k >= nz ? nz - 1 : k;
    return G[i + j * nx + k * sz];
  };
  grids.set(col.v, g);
  return g;
}

export function carryLight(col, out, o = {}) {
  const S = view(col.v),
    D = view(out.v),
    near = gridNear(col);
  let raw = o.raw;
  if (raw === undefined) {
    raw = false;
    for (let i = 0; i < D.nv; i += 7) {
      const p = D.Q[i * 16 + 9];
      if (p > 24575 || (p > 0 && p < 24576 && Math.abs(p - 16383) < 3)) {
        raw = true;
        break;
      }
    }
  }
  for (let i = 0; i < D.nv; i++) {
    const k = near(D.F[i * 8], D.F[i * 8 + 1], D.F[i * 8 + 2]);
    if (k < 0) continue;
    const ps = S.Q[k * 16 + 9],
      pd = D.Q[i * 16 + 9],
      b = i * 32,
      c = k * 32;
    let mode = raw ? (pd > 24000 ? 2 : pd > 8000 ? 1 : 0) : pd >> 13;
    if (o.mat) {
      mode = ps >> 13;
      D.U[b + 30] = S.U[c + 30];
      D.H[i * 16 + 8] = S.H[k * 16 + 8];
    }
    D.Q[i * 16 + 9] = (mode << 13) | (ps & 0x1fff);
    D.Q[i * 16 + 14] = col.id;
    if (ps & 4096) {
      D.U[b + 23] = S.U[c + 23];
      if (D.S[b + 15] > 0) {
        if (S.S[c + 15] > 0) {
          D.S[b + 24] = S.S[c + 24];
          D.S[b + 25] = S.S[c + 25];
          D.S[b + 26] = S.S[c + 26];
        } else {
          const x = D.F[i * 8] - col.c[0],
            y = D.F[i * 8 + 1] - col.c[1] + col.rad * 0.7,
            z = D.F[i * 8 + 2] - col.c[2],
            l = Math.hypot(x, y, z) || 1;
          D.S[b + 24] = s8(x / l);
          D.S[b + 25] = s8(y / l);
          D.S[b + 26] = s8(z / l);
        }
      }
    }
    if (o.ao) D.U[b + 20] = S.U[c + 20];
  }
  return out;
}

export function areas(m, I) {
  m = view(m);
  const F = m.F,
    A = new Float32Array(m.nv);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      s = Math.sqrt(nx * nx + ny * ny + nz * nz) / 6;
    A[I[t]] += s;
    A[I[t + 1]] += s;
    A[I[t + 2]] += s;
  }
  return A;
}

export function balance(out, sun = [0, 1, 0], gain = 1) {
  const m = view(out.v),
    X = out.x,
    A = areas(m, out.i),
    U = m.U,
    S = m.S,
    nv = m.nv,
    H0 = new Float64Array(256),
    H1 = new Float64Array(256);
  for (let i = 0; i < nv; i++) {
    const a = U[i * 32 + 20] / 255,
      e = a * a * (0.15 + X[i * 4] / 255) * A[i];
    if (!e) continue;
    H0[X[i * 4]] += e;
    H1[X[i * 4 + 1]] +=
      e * Math.max(0.05, (S[i * 32 + 12] * sun[0] + S[i * 32 + 13] * sun[1] + S[i * 32 + 14] * sun[2]) / 127 + 0.2);
  }
  [H0, H1].forEach((Hh, c) => {
    let s = 0,
      w = 0;
    for (let b = 0; b < 256; b++) {
      s += Hh[b] * b;
      w += Hh[b];
    }
    if (w <= 0 || s <= 0) return;
    let k = (128 * gain * w) / s;
    for (let it = 0; it < 2; it++) {
      let s2 = 0;
      for (let b = 0; b < 256; b++) s2 += Hh[b] * Math.min(255, b * k);
      k *= (128 * gain * w) / Math.max(s2, 1e-9);
    }
    const T = new Uint8Array(256);
    for (let b = 0; b < 256; b++) T[b] = Math.min(255, Math.round(b * k));
    for (let i = c; i < nv * 4; i += 4) X[i] = T[X[i]];
  });
  return out;
}

export function bake(out, sun = [0, 1, 0], o = {}) {
  const m = view(out.v),
    F = m.F,
    S = m.S,
    I = out.i,
    nv = m.nv,
    X = new Uint8Array(nv * 4);
  out.x = X;
  if (!nv) return X;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < nv * 8; i += 8) {
    x0 = Math.min(x0, F[i]);
    y0 = Math.min(y0, F[i + 1]);
    z0 = Math.min(z0, F[i + 2]);
    x1 = Math.max(x1, F[i]);
    y1 = Math.max(y1, F[i + 1]);
    z1 = Math.max(z1, F[i + 2]);
  }
  const ext = Math.max(x1 - x0, y1 - y0, z1 - z0, 0.05),
    h = Math.max(o.cell || 0.008, ext / 110),
    inv = 1 / h;
  x0 -= 2 * h;
  y0 -= 2 * h;
  z0 -= 2 * h;
  const nx = Math.ceil((x1 - x0) * inv) + 3,
    ny = Math.ceil((y1 - y0) * inv) + 3,
    nz = Math.ceil((z1 - z0) * inv) + 3,
    G = new Float32Array(nx * ny * nz),
    sy = nx * nz;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * inv * inv;
    const n = Math.min(8, Math.max(1, Math.ceil(Math.sqrt(ar * 2))));
    const w = ar / (n * n);
    for (let s = 0; s < n * n; s++) {
      let p = ((s % n) + 0.5) / n,
        q = (Math.floor(s / n) + 0.5) / n;
      if (n === 1) p = q = 1 / 3;
      else if (p + q > 1) {
        p = 1 - p;
        q = 1 - q;
      }
      G[
        Math.floor((F[a] + ux * p + vx * q - x0) * inv) +
          Math.floor((F[a + 2] + uz * p + vz * q - z0) * inv) * nx +
          Math.floor((F[a + 1] + uy * p + vy * q - y0) * inv) * sy
      ] += w;
    }
  }
  const at = (x, y, z) => {
    const i = x | 0,
      j = y | 0,
      k = z | 0;
    return x < 0 || y < 0 || z < 0 || i >= nx || j >= ny || k >= nz ? -1 : G[i + k * nx + j * sy];
  };
  const reach = (o.reach || 0.16) * inv,
    steps = [];
  for (let t = 1.5, st = 1; t < reach; t += st, st *= 1.25) steps.push([t, st]);
  const DIRS = [
    [0, 1, 0],
    [0.8, 0.6, 0],
    [-0.8, 0.6, 0],
    [0, 0.6, 0.8],
    [0, 0.6, -0.8],
    [0.7, -0.2, 0.7],
    [-0.7, -0.2, -0.7],
    [0.7, -0.2, -0.7],
    [-0.7, -0.2, 0.7],
    [0, -1, 0],
  ];
  const kc = o.cav ?? 1,
    ks = o.shade ?? 1,
    fl = o.floor ?? 0.25,
    maps = q8(o.maps ?? 1),
    own = q8(o.own ?? 0.5),
    kappa = o.kappa ?? 1.6;
  const cache = new Map();
  for (let i = 0; i < nv; i++) {
    const nX = S[i * 32 + 12] / 127,
      nY = S[i * 32 + 13] / 127,
      nZ = S[i * 32 + 14] / 127;
    const px = (F[i * 8] - x0) * inv + nX * 1.2,
      py = (F[i * 8 + 1] - y0) * inv + nY * 1.2,
      pz = (F[i * 8 + 2] - z0) * inv + nZ * 1.2;
    const key =
      ((px | 0) + (pz | 0) * nx + (py | 0) * sy) * 27 +
      (Math.round(nX) + 1) * 9 +
      (Math.round(nY) + 1) * 3 +
      Math.round(nZ) +
      1;
    let r = cache.get(key);
    if (r === undefined) {
      let vis = 0,
        ws = 0;
      for (let d = -1; d < DIRS.length; d++) {
        const D = d < 0 ? [nX, nY, nZ] : DIRS[d],
          w = d < 0 ? 1.5 : D[0] * nX + D[1] * nY + D[2] * nZ;
        if (w < 0.15) continue;
        let tau = 0;
        for (let s = 0; s < steps.length; s++) {
          const t = steps[s][0] * 0.6,
            g = at(px + D[0] * t, py + D[1] * t, pz + D[2] * t);
          if (g < 0) break;
          tau += g * steps[s][1] * 0.6;
          if (tau > 3) break;
        }
        const ww = w * (1 + 0.5 * D[1]);
        vis += ww * Math.exp(-tau * kappa);
        ws += ww;
      }
      let tau = 0;
      for (let s = 0; s < steps.length; s++) {
        const t = steps[s][0],
          g = at(px + sun[0] * t, py + sun[1] * t, pz + sun[2] * t);
        if (g < 0) break;
        tau += g * steps[s][1];
        if (tau > 3) break;
      }
      r = Math.round((vis / ws) * 255) * 256 + Math.round(Math.exp(-tau * kappa * 1.3) * 255);
      cache.set(key, r);
    }
    const cv = (r >> 8) / 255,
      sv = (r & 255) / 255;
    X[i * 4] = g8(Math.max(fl, 1 - kc * (1 - cv)));
    X[i * 4 + 1] = g8(Math.max(fl, 1 - ks * (1 - sv)));
    X[i * 4 + 2] = maps;
    X[i * 4 + 3] = S[i * 32 + 15] > 0 ? own : 0;
  }
  return X;
}

const fr = (v) => v - Math.floor(v);
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function skinOf(raw, limb) {
  const lay = LIKE[raw];
  if (limb) return lay === 6 || lay === 9 || lay === 0 ? SKIN0 + 2 : SKIN0;
  if (raw === 0 || raw === 13) return SKIN0 + 1;
  return lay === 7 ? SKIN0 + 3 : raw;
}

function tex(R, layer, u, v, lod, c) {
  const L = Math.max(0, Math.min(R.mips.length - 1, Math.round(lod))),
    s = R.size >> L,
    M = R.mips[L],
    base = layer * s * s * 4,
    mk = s - 1;
  const x = u * s - 0.5,
    y = v * s - 0.5,
    xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  const a = (xi & mk) * 4,
    b = ((xi + 1) & mk) * 4,
    r0 = base + (yi & mk) * s * 4 + c,
    r1 = base + ((yi + 1) & mk) * s * 4 + c;
  return ((M[r0 + a] * (1 - fx) + M[r0 + b] * fx) * (1 - fy) + (M[r1 + a] * (1 - fx) + M[r1 + b] * fx) * fy) / 255;
}

export function pattern(col, env, mesh = col) {
  const R = env.relief,
    m = view(mesh.v),
    rec = col.rec,
    ci = col.id;
  const ax = [rec[4], rec[5], rec[6]],
    an = fr(ci * 0.618034) * 6.2832;
  const t0 = norm(cross(ax, [0.31, 0.17, 0.93])),
    b0 = cross(ax, t0),
    t1 = [0, 1, 2].map((i) => t0[i] * Math.cos(an) + b0[i] * Math.sin(an)),
    t2 = cross(ax, t1);
  const off = [fr(ci * 0.7548), fr(ci * 0.5698), fr(ci * 0.3217)],
    grain = env.grain || 1.3;
  const memo = new Map();
  const info = (k) => {
    const raw = Math.min(m.U[k * 32 + 30] & 31, LAYERS.length - 1),
      limb = m.S[k * 32 + 15] > 0,
      u = m.H[k * 16 + 8] / 1000,
      mode = m.Q[k * 16 + 9] >> 13;
    const key = raw + '|' + limb + '|' + u + '|' + mode;
    let r = memo.get(key);
    if (!r) {
      const sk = skinOf(raw, limb),
        L = LAYERS[sk],
        sc = u < 0 ? Math.min(1.4, Math.max(0.3, -u * L[3])) : Math.min(1.4, Math.max(0.75, u * L[3]));
      const s = ((1 / L[1]) * sc) / (limb ? grain : 1);
      r = { raw, lay: LIKE[raw], skin: sk, name: L[0], s, tile: 1 / s, depth: L[2] / s, mode, limb };
      memo.set(key, r);
    }
    return r;
  };
  const at = (k, x, y, z, foot = 0.008, c = 2) => {
    if (!R) return 0.5;
    const f = info(k),
      lod = Math.log2(Math.max(1e-4, foot * f.s * RS));
    if (f.mode === 2) {
      const w = [x - rec[28], y - rec[29], z - rec[30]],
        r = [dot(w, t1), dot(w, ax), dot(w, t2)],
        len = Math.max(Math.hypot(r[0], r[1], r[2]), 1e-3);
      const d = r.map((v) => v / len),
        rho = Math.hypot(d[0], d[2]),
        r2 = rho > 1e-4 ? [d[0] / rho, d[2] / rho] : [1, 0];
      const th = Math.acos(Math.min(1, Math.max(-0.95, d[1]))),
        S = (rec[31] * 0.3 + len * 0.7) * f.s;
      return tex(R, f.skin, r2[0] * th * S + off[0], r2[1] * th * S + off[1], lod, c);
    }
    const w = [x - rec[0], y - rec[1], z - rec[2]],
      r = [dot(w, t1) * f.s + off[0], dot(w, ax) * f.s + off[1], dot(w, t2) * f.s + off[2]];
    const b = k * 32 + (f.limb ? 12 : 24),
      n = [m.S[b] / 127, m.S[b + 1] / 127, m.S[b + 2] / 127];
    let q = [Math.abs(dot(n, t1)), Math.abs(dot(n, ax)), Math.abs(dot(n, t2))].map((v) => v ** (f.limb ? 4 : 8));
    const lo = Math.min(...q),
      k0 = q[0] >= q[1] && q[0] >= q[2] ? 0 : q[1] >= q[2] ? 1 : 2,
      w0 = q[k0] - lo;
    q[k0] = -1;
    const k1 = q[0] >= q[1] && q[0] >= q[2] ? 0 : q[1] >= q[2] ? 1 : 2,
      wb = Math.max(q[k1] - lo, 0) / Math.max(w0 + Math.max(q[k1] - lo, 0), 1e-6);
    const pick = (j) => (j === 0 ? [r[2], r[1]] : j === 1 ? [r[2], r[0]] : [r[0], r[1]]);
    const A = pick(k0),
      h0 = tex(R, f.skin, A[0], A[1], lod, c);
    if (wb <= 0.03) return h0;
    const B = pick(k1);
    return h0 + (tex(R, f.skin, B[0] + 0.37, B[1] + 0.37, lod, c) - h0) * wb;
  };
  return { at, info, depth: (k) => info(k).depth, layer: (k) => info(k).skin, frame: [t1, ax, t2] };
}
