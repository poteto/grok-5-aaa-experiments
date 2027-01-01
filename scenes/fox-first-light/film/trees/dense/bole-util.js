import { TAU, clamp, sat, lerp, sstep, rng, hash2, vnoise, un8, sn8 } from '../util.js';
export { TAU, clamp, sat, lerp, sstep, rng, hash2, vnoise, un8, sn8 };

export const TAG = 176;
export const C_CORE = 0,
  C_PLATE = 1,
  C_CURL = 2,
  C_WOOD = 3,
  C_BARE = 4,
  C_BURL = 5,
  C_STUB = 6,
  C_UPPER = 7,
  C_SNOW = 8,
  C_ROOT = 9;
export const tagWord = (cls, sub, seedByte, r0Byte) =>
  ((TAG + cls * 8 + (sub & 7)) | (seedByte << 8) | (r0Byte << 16)) >>> 0;

export class Noise {
  constructor(seed) {
    const R = rng(seed);
    this.t = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) this.t[i] = R();
    this.p = new Int32Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = (R() * 4096) | 0;
  }
  h(i, j) {
    return this.t[(this.p[i & 511] + Math.imul(j, 1597)) & 4095];
  }
  n(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const a = this.h(i, j),
      b = this.h(i + 1, j),
      c = this.h(i, j + 1),
      d = this.h(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  pn(x, y, P) {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const i0 = ((i % P) + P) % P,
      i1 = (i0 + 1) % P;
    const a = this.h(i0, j),
      b = this.h(i1, j),
      c = this.h(i0, j + 1),
      d = this.h(i1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  pl(x, y, P) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    const i0 = ((i % P) + P) % P,
      i1 = (i0 + 1) % P;
    const a = this.h(i0, j),
      b = this.h(i1, j),
      c = this.h(i0, j + 1),
      d = this.h(i1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
}

export const wrapA = (a) => {
  a %= TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
};

export class Out {
  constructor(cap = 65536) {
    this.n = 0;
    this.f = new Float32Array(cap * 8);
    this.u = new Uint32Array(this.f.buffer);
    this.i = new Uint32Array(cap * 6);
    this.ni = 0;
  }
  grow() {
    const f = new Float32Array(this.f.length * 2);
    new Uint32Array(f.buffer).set(this.u);
    this.f = f;
    this.u = new Uint32Array(f.buffer);
  }
  v(x, y, z, nw, s, t, m0, m1) {
    if (this.n * 8 >= this.f.length) this.grow();
    const o = this.n * 8,
      f = this.f,
      u = this.u;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    u[o + 3] = nw;
    f[o + 4] = s;
    f[o + 5] = t;
    u[o + 6] = m0;
    u[o + 7] = m1;
    return this.n++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) {
      const q = new Uint32Array(this.i.length * 2);
      q.set(this.i);
      this.i = q;
    }
    this.i[this.ni++] = a;
    this.i[this.ni++] = b;
    this.i[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  copy(U, k) {
    if (this.n * 8 >= this.f.length) this.grow();
    const o = this.n * 8;
    for (let q = 0; q < 8; q++) this.u[o + q] = U[k * 8 + q];
    return this.n++;
  }
  normals(v0, i0, sway = 0, ref = null) {
    const n = this.n - v0,
      A = new Float32Array(n * 3),
      f = this.f,
      I = this.i;
    for (let t = i0; t < this.ni; t += 3) {
      const a = I[t] * 8,
        b = I[t + 1] * 8,
        c = I[t + 2] * 8;
      const ux = f[b] - f[a],
        uy = f[b + 1] - f[a + 1],
        uz = f[b + 2] - f[a + 2],
        vx = f[c] - f[a],
        vy = f[c + 1] - f[a + 1],
        vz = f[c + 2] - f[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) {
        const q = (I[t + k] - v0) * 3;
        A[q] += nx;
        A[q + 1] += ny;
        A[q + 2] += nz;
      }
    }
    for (let k = 0; k < n; k++) {
      let x = A[k * 3],
        y = A[k * 3 + 1],
        z = A[k * 3 + 2];
      const l = Math.hypot(x, y, z);
      if (l < 1e-14) {
        x = ref ? ref[0] : 0;
        y = ref ? ref[1] : 1;
        z = ref ? ref[2] : 0;
      } else {
        x /= l;
        y /= l;
        z /= l;
      }
      this.u[(v0 + k) * 8 + 3] = sn8(x, y, z, sway);
    }
  }
  done() {
    return { v: this.f.slice(0, this.n * 8), i: this.i.slice(0, this.ni) };
  }
}

export const TOPV = 40,
  FADE = 0.8;
