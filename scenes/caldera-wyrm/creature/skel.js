import { BONES, BI } from './rig.js';
import { add, sub, mul, norm, len, dot, cross, mad, reject, clamp, qrot, qmul, qBetween, QI } from './m.js';

export const NB = BONES.length;
export const LEN = BONES.map((b) => len(sub(b.tail, b.head)));
export const DIR = BONES.map((b) => norm(sub(b.tail, b.head)));

export const NX = NB * 20;
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const m3 = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
];

export function axial(d, a, r) {
  const k = a - r;
  return [
    r + k * d[0] * d[0],
    k * d[0] * d[1],
    k * d[0] * d[2],
    k * d[1] * d[0],
    r + k * d[1] * d[1],
    k * d[1] * d[2],
    k * d[2] * d[0],
    k * d[2] * d[1],
    r + k * d[2] * d[2],
  ];
}

export function pre(X, i, p) {
  if (X.length < NX) return p;
  const s = NB * 8 + i * 12;
  return [
    X[s] * p[0] + X[s + 1] * p[1] + X[s + 2] * p[2] + X[s + 3],
    X[s + 4] * p[0] + X[s + 5] * p[1] + X[s + 6] * p[2] + X[s + 7],
    X[s + 8] * p[0] + X[s + 9] * p[1] + X[s + 10] * p[2] + X[s + 11],
  ];
}
export function writeScale(out, o, i, M) {
  if (M === I3) {
    out[o] = 1;
    out[o + 1] = 0;
    out[o + 2] = 0;
    out[o + 3] = 0;
    out[o + 4] = 0;
    out[o + 5] = 1;
    out[o + 6] = 0;
    out[o + 7] = 0;
    out[o + 8] = 0;
    out[o + 9] = 0;
    out[o + 10] = 1;
    out[o + 11] = 0;
    return;
  }
  const h = BONES[i].head,
    h0 = h[0],
    h1 = h[1],
    h2 = h[2];
  const m0 = M[0],
    m1 = M[1],
    m2 = M[2],
    m3 = M[3],
    m4 = M[4],
    m5 = M[5],
    m6 = M[6],
    m7 = M[7],
    m8 = M[8];
  out[o] = m0;
  out[o + 1] = m1;
  out[o + 2] = m2;
  out[o + 3] = h0 - (m0 * h0 + m1 * h1 + m2 * h2);
  out[o + 4] = m3;
  out[o + 5] = m4;
  out[o + 6] = m5;
  out[o + 7] = h1 - (m3 * h0 + m4 * h1 + m5 * h2);
  out[o + 8] = m6;
  out[o + 9] = m7;
  out[o + 10] = m8;
  out[o + 11] = h2 - (m6 * h0 + m7 * h1 + m8 * h2);
}
export class Pose {
  constructor() {
    this.R = BONES.map(() => QI);
    this.H = BONES.map((b) => b.head.slice());
    this.S = BONES.map(() => I3);
  }
  set(i, R, H) {
    this.R[i] = R;
    this.H[i] = H;
  }
  reset() {
    for (let i = 0; i < NB; i++) this.S[i] = I3;
  }
  stretch(i, a, r) {
    this.S[i] = axial(DIR[i], a, r ?? Math.pow(a, -0.5));
  }
  scale3(i, x, y, z) {
    this.S[i] = [x, 0, 0, 0, y, 0, 0, 0, z];
  }
  xf(i, p) {
    const b = BONES[i].head,
      M = this.S[i],
      q = this.R[i],
      h = this.H[i];
    let x = p[0] - b[0],
      y = p[1] - b[1],
      z = p[2] - b[2];
    if (M !== I3) {
      const a = M[0] * x + M[1] * y + M[2] * z,
        c = M[3] * x + M[4] * y + M[5] * z,
        d = M[6] * x + M[7] * y + M[8] * z;
      x = a;
      y = c;
      z = d;
    }
    const qx = q[0],
      qy = q[1],
      qz = q[2],
      qw = q[3];
    const tx = 2 * (qy * z - qz * y),
      ty = 2 * (qz * x - qx * z),
      tz = 2 * (qx * y - qy * x);
    return [
      x + qw * tx + qy * tz - qz * ty + h[0],
      y + qw * ty + qz * tx - qx * tz + h[1],
      z + qw * tz + qx * ty - qy * tx + h[2],
    ];
  }
  dir(i, d) {
    return qrot(this.R[i], d);
  }
  tailOf(i) {
    return this.xf(i, BONES[i].tail);
  }
  attach(i) {
    const b = BONES[i];
    return this.xf(b.parent, b.head);
  }
  fk(i, local, R0) {
    const b = BONES[i];
    this.H[i] = this.xf(b.parent, b.head);
    this.R[i] = qmul(R0 || this.R[b.parent], local);
  }
  aim(i, d, H) {
    const b = BONES[i],
      Rp = this.R[b.parent];
    this.H[i] = H || this.xf(b.parent, b.head);
    this.R[i] = qmul(qBetween(qrot(Rp, DIR[i]), norm(d)), Rp);
  }
  copyFrom(o) {
    for (let i = 0; i < NB; i++) {
      this.R[i] = o.R[i];
      this.H[i] = o.H[i];
    }
    return this;
  }
}

export function ik2(a, target, l1, l2, pole) {
  let d = sub(target, a);
  const dl = len(d);
  const n = norm(d, [0, -1, 0]);
  const L = clamp(dl, Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.995);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let m = reject(pole, n);
  if (len(m) < 1e-4) m = reject([0, 0, 1], n);
  m = norm(m);
  return [mad(mad(a, n, x), m, h), mad(a, n, L)];
}
export { BI };
