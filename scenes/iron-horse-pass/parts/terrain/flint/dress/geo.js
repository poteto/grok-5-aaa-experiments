import { norm, cross, perp } from './util.js';
const ENC = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) ENC[i] = Math.round(Math.sqrt(i / 4096) * 255);
const enc = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : ENC[(v * 4096) | 0]);
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const i8 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127);
export class Geo {
  constructor(cap = 1 << 15, { ext = false, bent = false } = {}) {
    this.n = 0;
    this.m = 0;
    this.ext = ext;
    this.hb = bent;
    this.alloc(cap);
    this.idx = new Uint32Array(cap * 3);
    this.sky = 1;
    this.sun = 1;
    this.rough = 0.9;
    this.gain = 1;
    this.L = [-0.65, 0.24, 0.72];
    this.u = 0;
    this.w = 0;
    this.ax = [0, 0, 0, 0];
    this.bn = [0, 1, 0];
    this.bent0 = [0, 1, 0];
    this.cav = -1;
    this.wet = 0;
  }
  alloc(cap) {
    const g = (T, A, k) => {
      const B = new T(cap * k);
      if (A) B.set(A);
      return B;
    };
    this.pos = g(Float32Array, this.pos, 3);
    this.nrm = g(Float32Array, this.nrm, 3);
    this.col = g(Uint8Array, this.col, 4);
    this.lit = g(Uint8Array, this.lit, 4);
    if (this.ext) {
      this.uv = g(Float32Array, this.uv, 2);
      this.aux = g(Uint8Array, this.aux, 4);
    }
    if (this.hb) this.bent = g(Int8Array, this.bent, 4);
    this.cap = cap;
  }
  v(x, y, z, nx, ny, nz, c, k, ao, sh = 1) {
    if (this.n === this.cap) this.alloc(this.cap * 2);
    const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
      i = this.n++,
      o = i * 3,
      q = i * 4,
      g = k * this.gain;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.nrm[o] = nx * l;
    this.nrm[o + 1] = ny * l;
    this.nrm[o + 2] = nz * l;
    this.col[q] = enc(c[0] * g);
    this.col[q + 1] = enc(c[1] * g);
    this.col[q + 2] = enc(c[2] * g);
    this.col[q + 3] = u8(this.rough);
    this.lit[q] = u8(this.sky * ao);
    this.lit[q + 1] = u8(this.cav >= 0 ? this.cav : 0.75 + 0.25 * ao);
    this.lit[q + 2] = u8(this.sun * sh);
    this.lit[q + 3] = u8(this.wet);
    if (this.ext) {
      this.uv[i * 2] = this.u;
      this.uv[i * 2 + 1] = this.w;
      const a = this.ax;
      this.aux[q] = u8(a[0]);
      this.aux[q + 1] = u8(a[1]);
      this.aux[q + 2] = u8(a[2]);
      this.aux[q + 3] = u8(a[3]);
    }
    if (this.hb) {
      const b = this.bn;
      this.bent[q] = i8(b[0]);
      this.bent[q + 1] = i8(b[1]);
      this.bent[q + 2] = i8(b[2]);
    }
    return i;
  }
  t(a, b, c) {
    if (this.m + 3 > this.idx.length) {
      const B = new Uint32Array(this.idx.length * 2);
      B.set(this.idx);
      this.idx = B;
    }
    this.idx[this.m++] = a;
    this.idx[this.m++] = b;
    this.idx[this.m++] = c;
  }
  q(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
  tube(pts, rad, c, sides = 4, ao = 0.7, k = 1) {
    let prev = -1,
      u = perp(sub3(pts[1], pts[0]));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)],
        d = norm(sub3(b, a));
      const w = norm(cross(d, u));
      u = cross(w, d);
      const r = rad[i],
        base = this.n,
        p = pts[i],
        A = typeof ao === 'function' ? ao(i / (pts.length - 1)) : ao;
      for (let s = 0; s < sides; s++) {
        const an = (s / sides) * 6.2832 + 0.4,
          cx = Math.cos(an),
          cy = Math.sin(an),
          nx = u[0] * cx + w[0] * cy,
          ny = u[1] * cx + w[1] * cy,
          nz = u[2] * cx + w[2] * cy;
        this.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny + 0.3, nz, c, k, A);
      }
      if (prev >= 0)
        for (let s = 0; s < sides; s++) {
          const s2 = (s + 1) % sides;
          this.q(prev + s, base + s, base + s2, prev + s2);
        }
      prev = base;
    }
  }
  ribbon(pts, r0, r1, face, c, ao = 0.7, k = 1, n = null) {
    let prev = -1;
    const N = pts.length - 1;
    for (let i = 0; i <= N; i++) {
      const d = norm(sub3(pts[Math.min(N, i + 1)], pts[Math.max(0, i - 1)]));
      let s = cross(d, face);
      s = norm(s);
      const r = r0 + ((r1 - r0) * i) / N,
        p = pts[i],
        nn = n || face;
      if (i === N && r1 <= 0) {
        const e = this.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], c, k, ao);
        this.t(prev, prev + 1, e);
        break;
      }
      const a = this.v(p[0] - s[0] * r, p[1] - s[1] * r, p[2] - s[2] * r, nn[0], nn[1], nn[2], c, k, ao);
      this.v(p[0] + s[0] * r, p[1] + s[1] * r, p[2] + s[2] * r, nn[0], nn[1], nn[2], c, k, ao);
      if (prev >= 0) this.q(prev, prev + 1, a + 1, a);
      prev = a;
    }
  }
  piece(name, extra) {
    const P = {
      name,
      pos: this.pos.slice(0, this.n * 3),
      nrm: this.nrm.slice(0, this.n * 3),
      col: this.col.slice(0, this.n * 4),
      lit: this.lit.slice(0, this.n * 4),
      idx: this.idx.slice(0, this.m),
      shots: [5],
      ...extra,
    };
    if (this.ext) {
      P.uv = this.uv.slice(0, this.n * 2);
      P.aux = this.aux.slice(0, this.n * 4);
    }
    if (this.hb) P.bent = this.bent.slice(0, this.n * 4);
    return P;
  }
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
