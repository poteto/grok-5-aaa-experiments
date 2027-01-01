import { TAU, sub, cross, norm, flat, perp } from '../../focus/foliage/j7/atelier-flowers/lib.js';

export class Out {
  constructor(cap = 65536) {
    this.d = new Float32Array(cap * 20);
    this.I = new Uint32Array(cap * 6);
    this.pc = new Int32Array(cap);
    this.cav = new Float32Array(cap);
    this.cv = 0;
    this.n = 0;
    this.ni = 0;
    this.w = [0, 0, 0, 0];
    this.e = [0, 0, 0, 0];
    this.piece = 0;
  }
  room(nv, ni) {
    if ((this.n + nv) * 20 > this.d.length) {
      const m = Math.max(this.d.length / 10, this.n + nv),
        D = new Float32Array(m * 20),
        P = new Int32Array(m);
      D.set(this.d);
      P.set(this.pc);
      this.d = D;
      this.pc = P;
      const V = new Float32Array(m);
      V.set(this.cav);
      this.cav = V;
    }
    if (this.ni + ni > this.I.length) {
      const I = new Uint32Array(Math.max(this.I.length * 2, this.ni + ni));
      I.set(this.I);
      this.I = I;
    }
  }
  v(x, y, z, nx, ny, nz, u, v, r, g, b, a) {
    if (this.n + 1 > this.pc.length) this.room(1, 0);
    const d = this.d,
      o = this.n * 20,
      w = this.w,
      e = this.e;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = nx;
    d[o + 4] = ny;
    d[o + 5] = nz;
    d[o + 6] = u;
    d[o + 7] = v;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = a;
    d[o + 12] = w[0];
    d[o + 13] = w[1];
    d[o + 14] = w[2];
    d[o + 15] = w[3];
    d[o + 16] = e[0];
    d[o + 17] = e[1];
    d[o + 18] = e[2];
    d[o + 19] = e[3];
    this.pc[this.n] = this.piece;
    this.cav[this.n] = this.cv;
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.I.length) this.room(0, 3);
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  smooth(v0, i0) {
    const d = this.d,
      I = this.I,
      n = this.n - v0,
      A = new Float32Array(n * 3);
    let agree = 0;
    for (let i = i0; i < this.ni; i += 3) {
      const a = I[i] * 20,
        b = I[i + 1] * 20,
        c = I[i + 2] * 20;
      const ux = d[b] - d[a],
        uy = d[b + 1] - d[a + 1],
        uz = d[b + 2] - d[a + 2],
        vx = d[c] - d[a],
        vy = d[c + 1] - d[a + 1],
        vz = d[c + 2] - d[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      agree += x * d[a + 3] + y * d[a + 4] + z * d[a + 5];
      let q = (I[i] - v0) * 3;
      A[q] += x;
      A[q + 1] += y;
      A[q + 2] += z;
      q = (I[i + 1] - v0) * 3;
      A[q] += x;
      A[q + 1] += y;
      A[q + 2] += z;
      q = (I[i + 2] - v0) * 3;
      A[q] += x;
      A[q + 1] += y;
      A[q + 2] += z;
    }
    const s = agree < 0 ? -1 : 1;
    if (s < 0)
      for (let i = i0; i < this.ni; i += 3) {
        const t = I[i + 1];
        I[i + 1] = I[i + 2];
        I[i + 2] = t;
      }
    for (let k = 0; k < n; k++) {
      const o = (v0 + k) * 20 + 3,
        x = A[k * 3],
        y = A[k * 3 + 1],
        z = A[k * 3 + 2],
        l = Math.sqrt(x * x + y * y + z * z);
      if (l < 1e-16) continue;
      d[o] = (x * s) / l;
      d[o + 1] = (y * s) / l;
      d[o + 2] = (z * s) / l;
    }
  }
}

const O = new Float64Array(12);
export function sheet(B, T, U, at, cut = -1) {
  const nv = T.length - 1,
    cols = cut > 0 ? [...U.slice(0, cut + 1), ...U.slice(cut)] : U,
    w = cols.length,
    v0 = B.n,
    i0 = B.ni;
  B.room((nv + 1) * w, nv * w * 6);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < w; i++) {
      if (cut > 0 && i === cut + 1) {
        const o = B.n * 20;
        B.d.copyWithin(o, o - 20, o);
        B.cav[B.n] = B.cv;
        B.pc[B.n++] = B.piece;
        continue;
      }
      at(T[j], cols[i], O, j, cut > 0 && i > cut ? i - 1 : i);
      B.v(O[0], O[1], O[2], O[3], O[4], O[5], O[6], O[7], O[8], O[9], O[10], O[11]);
    }
  const mid = cut > 0 ? cut : (w - 1) / 2;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < w - 1; i++) {
      if (i === cut) continue;
      const a = v0 + j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      if (i < mid) {
        B.t(a, b, d);
        B.t(a, d, c);
      } else {
        B.t(a, b, c);
        B.t(b, d, c);
      }
    }
  B.smooth(v0, i0);
  return v0;
}

export function tube(B, P, rad, seg, col, lobe) {
  const n = P.length - 1,
    v0 = B.n;
  let N = null;
  B.room((n + 1) * seg, n * seg * 6);
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    N = N ? flat(N, T) : perp(T);
    const Bn = cross(T, N),
      t = i / n,
      r = typeof rad === 'function' ? rad(t) : rad,
      p = P[i],
      c = col(t);
    for (let k = 0; k < seg; k++) {
      const an = (k / seg) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an),
        q = lobe ? r * lobe(t, an) : r;
      const dx = N[0] * ca + Bn[0] * sa,
        dy = N[1] * ca + Bn[1] * sa,
        dz = N[2] * ca + Bn[2] * sa;
      B.v(p[0] + dx * q, p[1] + dy * q, p[2] + dz * q, dx, dy, dz, 0.5 + 0.2 * ca, t, c[0], c[1], c[2], c[3]);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < seg; k++) {
      const a = v0 + i * seg + k,
        b = v0 + i * seg + ((k + 1) % seg);
      B.t(a, b, b + seg);
      B.t(a, b + seg, a + seg);
    }
  if (lobe) B.smooth(v0, B.ni - n * seg * 6);
  return v0;
}
