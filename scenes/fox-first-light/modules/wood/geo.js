import { rng } from '../../engine/math.js';
export { rng };
export const VW = 8,
  FW = 12;
export const K_BARK = 0,
  K_DEAD = 1,
  K_SNOW = 2,
  K_END = 3,
  K_DARK = 4,
  K_PEEL = 5,
  K_FUNGUS = 6;
export const F_TWIG = 0,
  F_GRASS = 1,
  F_SNOW = 2,
  F_PALE = 3,
  F_NEEDLE = 4,
  F_LEAF = 5;
const c8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const un8 = (x, y, z, w) => (c8(x) | (c8(y) << 8) | (c8(z) << 16) | (c8(w) << 24)) >>> 0;
const s8 = (v) => (((v < -1 ? -1 : v > 1 ? 1 : v) * 127 + (v < 0 ? -0.5 : 0.5)) | 0) & 255;
export const sn8 = (x, y, z, w) => (s8(x) | (s8(y) << 8) | (s8(z) << 16) | (s8(w) << 24)) >>> 0;

export class Buf {
  constructor(w, cap = 4096) {
    this.w = w;
    this.n = 0;
    this.f = new Float32Array(cap * w);
    this.u = new Uint32Array(this.f.buffer);
  }
  grow(k) {
    if ((this.n + k) * this.w <= this.f.length) return;
    const f = new Float32Array(Math.max(this.f.length * 2, (this.n + k) * this.w));
    f.set(this.f);
    this.f = f;
    this.u = new Uint32Array(f.buffer);
  }
  view() {
    return this.f.subarray(0, this.n * this.w);
  }
}
export class Mesh {
  constructor(cap = 4096) {
    this.v = new Buf(VW, cap);
    this.i = new Uint32Array(cap * 6);
    this.ni = 0;
  }
  vert(x, y, z, nx, ny, nz, sway, u, v, m0, m1) {
    const B = this.v;
    B.grow(1);
    const o = B.n * VW,
      f = B.f;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    B.u[o + 3] = sn8(nx, ny, nz, sway);
    f[o + 4] = u;
    f[o + 5] = v;
    B.u[o + 6] = m0;
    B.u[o + 7] = m1;
    return B.n++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) {
      const t = new Uint32Array(this.i.length * 2);
      t.set(this.i);
      this.i = t;
    }
    this.i[this.ni++] = a;
    this.i[this.ni++] = b;
    this.i[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

export function fib(B, ax, ay, az, ra, bx, by, bz, rb, cr, cg, cb, ao, mat, sa, sb, gain = 1) {
  B.grow(1);
  const o = B.n++ * FW,
    f = B.f;
  f[o] = ax;
  f[o + 1] = ay;
  f[o + 2] = az;
  f[o + 3] = ra;
  f[o + 4] = bx;
  f[o + 5] = by;
  f[o + 6] = bz;
  f[o + 7] = rb;
  B.u[o + 8] = un8(Math.sqrt(cr), Math.sqrt(cg), Math.sqrt(cb), ao);
  B.u[o + 9] = un8(mat / 8, sa, sb, (gain - 1) / 15);
}
export const nrm = (x, y, z) => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};
export function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? nrm(d[2], 0, -d[0]) : nrm(0, d[2], -d[1]);
  return [a, [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]]];
}

export function spin(d, ang, az) {
  const [a, b] = perp(d),
    s = Math.sin(ang),
    c = Math.cos(ang),
    ca = Math.cos(az) * s,
    sa = Math.sin(az) * s;
  return [d[0] * c + a[0] * ca + b[0] * sa, d[1] * c + a[1] * ca + b[1] * sa, d[2] * c + a[2] * ca + b[2] * sa];
}
