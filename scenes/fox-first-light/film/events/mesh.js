import { add, sub, mul, ma, dot, len, nrm, cross, perp, cl } from './util.js';

export const VS = 20;
export const K = { BARK: 0, TWIG: 1, SNOW: 2, GRASS: 3, SEED: 4, BUD: 5, PEEL: 6 };

export class Mesh {
  constructor(cap = 20000) {
    this.V = new Float32Array(cap * 20);
    this.I = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.t = [0, 1, 0];
    this.x = 0;
  }
  v(p, n, b0, b1, w, u, vv, size, kind, c0, c1, c2) {
    if ((this.nv + 1) * 20 > this.V.length) {
      const N = new Float32Array(this.V.length * 2);
      N.set(this.V);
      this.V = N;
    }
    const V = this.V,
      o = this.nv * 20;
    V[o] = p[0];
    V[o + 1] = p[1];
    V[o + 2] = p[2];
    V[o + 3] = b0;
    V[o + 4] = n[0];
    V[o + 5] = n[1];
    V[o + 6] = n[2];
    V[o + 7] = b1;
    V[o + 8] = u;
    V[o + 9] = vv;
    V[o + 10] = size;
    V[o + 11] = kind;
    V[o + 12] = c0;
    V[o + 13] = c1;
    V[o + 14] = c2;
    V[o + 15] = w;
    const t = this.t;
    V[o + 16] = t[0];
    V[o + 17] = t[1];
    V[o + 18] = t[2];
    V[o + 19] = this.x;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const N = new Uint32Array(this.I.length * 2);
      N.set(this.I);
      this.I = N;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  pos(i) {
    return [this.V[i * 20], this.V[i * 20 + 1], this.V[i * 20 + 2]];
  }
  renorm(v0, i0) {
    const V = this.V,
      I = this.I;
    for (let i = v0; i < this.nv; i++) {
      V[i * 20 + 4] = V[i * 20 + 5] = V[i * 20 + 6] = 0;
    }
    for (let t = i0; t < this.ni; t += 3) {
      const a = I[t] * 20,
        b = I[t + 1] * 20,
        c = I[t + 2] * 20;
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        wx = V[c] - V[a],
        wy = V[c + 1] - V[a + 1],
        wz = V[c + 2] - V[a + 2];
      const nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx;
      for (const o of [a, b, c]) {
        V[o + 4] += nx;
        V[o + 5] += ny;
        V[o + 6] += nz;
      }
    }
    for (let i = v0; i < this.nv; i++) {
      const o = i * 20 + 4,
        l = Math.hypot(V[o], V[o + 1], V[o + 2]) || 1;
      V[o] /= l;
      V[o + 1] /= l;
      V[o + 2] /= l;
    }
  }
  done() {
    return { V: this.V.slice(0, this.nv * 20), I: this.I.slice(0, this.ni), nv: this.nv, ni: this.ni };
  }
}

export function tube(M, rings, sides, kind, o = {}) {
  const n = rings.length;
  if (n < 2) return;
  let T = nrm(sub(rings[1].p, rings[0].p)),
    X = o.x || perp(T);
  X = nrm(ma(X, T, -dot(X, T)));
  const thin = kind === K.TWIG || kind === K.SEED || kind === K.GRASS;
  const base = M.nv,
    S = thin ? sides : sides + 1;
  for (let i = 0; i < n; i++) {
    const R = rings[i];
    T = nrm(sub(rings[Math.min(n - 1, i + 1)].p, rings[Math.max(0, i - 1)].p));
    X = nrm(ma(X, T, -dot(X, T)));
    const Y = cross(T, X);
    M.t = T;
    M.x = R.e ?? 1;
    for (let k = 0; k < S; k++) {
      const a = (k / sides) * Math.PI * 2 + (o.rot || 0),
        d = add(mul(X, Math.cos(a)), mul(Y, Math.sin(a)));
      const r = R.r * (o.disp ? o.disp(i, a, R) : 1);
      if (thin) M.v(R.p, d, R.b0, R.b1 ?? R.b0, R.w || 0, R.s, k / sides, r, kind, R.c[0], R.c[1], R.c[2]);
      else M.v(ma(R.p, d, r), d, R.b0, R.b1 ?? R.b0, R.w || 0, k / sides, R.s, R.r, kind, R.c[0], R.c[1], R.c[2]);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * S + k,
        b = base + i * S + (thin ? (k + 1) % sides : k + 1);
      M.quad(a, b, b + S, a + S);
    }
  if (o.cap) {
    const R = rings[n - 1],
      c = M.v(ma(R.p, T, R.r * 0.5), T, R.b0, R.b1 ?? R.b0, R.w || 0, 0.5, R.s, R.r, kind, R.c[0], R.c[1], R.c[2]);
    for (let k = 0; k < sides; k++) M.tri(base + (n - 1) * S + k, base + (n - 1) * S + k + 1, c);
  }
}

export function blade(M, rings, side, kind = K.GRASS) {
  const n = rings.length,
    base = M.nv;
  for (let i = 0; i < n; i++) {
    const R = rings[i],
      T = nrm(sub(rings[Math.min(n - 1, i + 1)].p, rings[Math.max(0, i - 1)].p));
    let X = R.x || side;
    X = nrm(ma(X, T, -dot(X, T)));
    M.t = T;
    M.x = R.e ?? 1;
    M.v(R.p, mul(X, -1), R.b0, R.b1 ?? R.b0, R.w || 0, R.s, -1, R.r, kind, R.c[0], R.c[1], R.c[2]);
    M.v(R.p, X, R.b0, R.b1 ?? R.b0, R.w || 0, R.s, 1, R.r, kind, R.c[0], R.c[1], R.c[2]);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = base + i * 2;
    M.quad(a, a + 1, a + 3, a + 2);
  }
}
