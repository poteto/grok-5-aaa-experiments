export const K = 16;
export const G = 5;
export const H = {
  x: 0,
  y: 1,
  z: 2,
  ax: 3,
  ay: 4,
  az: 5,
  ux: 6,
  uy: 7,
  uz: 8,
  vx: 9,
  vy: 10,
  vz: 11,
  sp: 12,
  seed: 13,
  age: 14,
  R: 15,
  dist: 16,
  lx: 17,
  ly: 18,
  lz: 19,
  light: 20,
  expo: 21,
  ao: 22,
  hmax: 23,
  id: 24,
  nx: 25,
  ny: 26,
  nz: 27,
  lift: 28,
  vigor: 29,
  fx: 30,
  life: 32,
  clone: 33,
};
export const O_R = 36,
  O_C = O_R + K,
  O_G = O_C + K,
  O_L = O_G + K * G;
export const O_O = O_L + K,
  OCC = 8;
export const STRIDE = O_O + OCC * 5;

export const TABLE = 2;
export const TAU_INV = 1 / (Math.PI * 2);

export const COS = new Float64Array(K),
  SIN = new Float64Array(K);
for (let k = 0; k < K; k++) {
  COS[k] = Math.cos((k / K) * Math.PI * 2);
  SIN[k] = Math.sin((k / K) * Math.PI * 2);
}

export class Site {
  constructor(D, o) {
    this.D = D;
    this.o = o;
    this.x = D[o + 0];
    this.y = D[o + 1];
    this.z = D[o + 2];
    this.ax = D[o + 3];
    this.ay = D[o + 4];
    this.az = D[o + 5];
    this.ux = D[o + 6];
    this.uy = D[o + 7];
    this.uz = D[o + 8];
    this.vx = D[o + 9];
    this.vy = D[o + 10];
    this.vz = D[o + 11];
    this.sp = D[o + 12];
    this.seed = D[o + 13];
    this.age = D[o + 14];
    this.R = D[o + 15];
    this.dist = D[o + 16];
    this.lx = D[o + 17];
    this.ly = D[o + 18];
    this.lz = D[o + 19];
    this.light = D[o + 20];
    this.expo = D[o + 21];
    this.ao = D[o + 22];
    this.hmax = D[o + 23];
    this.id = D[o + 24];
    this.nx = D[o + 25];
    this.ny = D[o + 26];
    this.nz = D[o + 27];
    this.lift = D[o + 28];
    this.vigor = D[o + 29];
    this.fx = D[o + 30];
    this.life = D[o + 32];
    this.clone = D[o + 33];
    this.rad = D.subarray(o + O_R, o + O_R + K);
    this.con = D.subarray(o + O_C, o + O_C + K);
    this.gnd = D.subarray(o + O_G, o + O_G + K * G);
    this.lit = D.subarray(o + O_L, o + O_L + K);
    this.occ = D.subarray(o + O_O, o + STRIDE);
    let s = 0,
      m = 0,
      cu = 0,
      cv = 0;
    for (let k = 0; k < K; k++) {
      const r = this.rad[k];
      s += r * r;
      if (r > m) m = r;
      cu += COS[k] * r * r * r;
      cv += SIN[k] * r * r * r;
    }
    this.rmean = Math.sqrt(s / K);
    this.rmax = m;
    this.cu = s > 0 ? (cu / s) * (4 / 3) : 0;
    this.cv = s > 0 ? (cv / s) * (4 / 3) : 0;
    this.upU = this.uy;
    this.upH = this.ay;
    this.upV = this.vy;
  }
  ring(A, a) {
    let f = (a / (Math.PI * 2)) * K;
    f -= Math.floor(f / K) * K;
    const i = Math.min(K - 1, f | 0),
      t = f - i;
    const p0 = A[(i + K - 1) & 15],
      p1 = A[i],
      p2 = A[(i + 1) & 15],
      p3 = A[(i + 2) & 15];
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  lin(A, a) {
    let f = (a / (Math.PI * 2)) * K;
    f -= Math.floor(f / K) * K;
    const i = Math.min(K - 1, f | 0),
      t = f - i;
    return A[i] + (A[(i + 1) & 15] - A[i]) * t;
  }
  r(a) {
    return Math.max(0.01, this.ring(this.rad, a));
  }
  contact(a) {
    let f = (a / (Math.PI * 2)) * K;
    f -= Math.floor(f / K) * K;
    const i = Math.min(K - 1, f | 0),
      t = f - i,
      p = this.con[i] !== 0 ? 1 : 0,
      q = this.con[(i + 1) & 15] !== 0 ? 1 : 0;
    return p + (q - p) * t;
  }
  lean(a) {
    return this.lin(this.con, a);
  }
  gAt(k, f) {
    const x = Math.min(G - 1.0001, Math.max(0, f * (G - 1))),
      j = x | 0,
      o = k * G + j,
      A = this.gnd,
      g = A[o];
    return g + (A[o + 1] - g) * (x - j);
  }
  groundAF(a, f) {
    let q = (a / (Math.PI * 2)) * K;
    q -= Math.floor(q / K) * K;
    const i = Math.min(K - 1, q | 0),
      t = q - i;
    const x = Math.min(G - 1.0001, Math.max(0, f * (G - 1))),
      j = x | 0,
      w = x - j,
      A = this.gnd,
      o = i * G + j,
      o1 = ((i + 1) & 15) * G + j;
    const g0 = A[o] + (A[o + 1] - A[o]) * w,
      g1 = A[o1] + (A[o1 + 1] - A[o1]) * w;
    return g0 + (g1 - g0) * t;
  }
  probe(a, d, inset, out) {
    let f = (a / (Math.PI * 2)) * K;
    f -= Math.floor(f / K) * K;
    const i = Math.min(K - 1, f | 0),
      t = f - i,
      i1 = (i + 1) & 15,
      R = this.rad;
    const p0 = R[(i + K - 1) & 15],
      p1 = R[i],
      p2 = R[i1],
      p3 = R[(i + 2) & 15];
    const lim =
      Math.max(0.01, p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))) -
      inset;
    const q = Math.min(1, d / Math.max(lim, 0.01));
    const x = Math.min(G - 1.0001, Math.max(0, q * (G - 1))),
      j = x | 0,
      w = x - j,
      A = this.gnd,
      o = i * G + j,
      o1 = i1 * G + j;
    const g0 = A[o] + (A[o + 1] - A[o]) * w,
      g1 = A[o1] + (A[o1 + 1] - A[o1]) * w;
    const C = this.con,
      c0 = C[i] !== 0 ? 1 : 0,
      c1 = C[i1] !== 0 ? 1 : 0;
    out[0] = lim;
    out[1] = g0 + (g1 - g0) * t;
    out[2] = c0 + (c1 - c0) * t;
  }
  ground(u, v) {
    const a = Math.atan2(v, u);
    return this.groundAF(a, Math.hypot(u, v) / this.r(a));
  }
  wx(u, h, v) {
    return this.x + this.ux * u + this.ax * h + this.vx * v;
  }
  wy(u, h, v) {
    return this.y + this.uy * u + this.ay * h + this.vy * v;
  }
  wz(u, h, v) {
    return this.z + this.uz * u + this.az * h + this.vz * v;
  }
  dx(u, h, v) {
    return this.ux * u + this.ax * h + this.vx * v;
  }
  dy(u, h, v) {
    return this.uy * u + this.ay * h + this.vy * v;
  }
  dz(u, h, v) {
    return this.uz * u + this.az * h + this.vz * v;
  }
}
