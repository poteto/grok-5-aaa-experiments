//
import { STRIDE } from './kit.js';
import { cross, dot, len, norm, qbasis, qmul, qrot, QI } from './math.js';

export const BOX = 0,
  TAPER = 1,
  ROUND = 2,
  BALL = 3,
  PRISM = 4;

export class Emitter {
  constructor(cap = 4096) {
    this.grow(Math.max(64, cap));
    this.n = 0;
    this.limit = 1e9;
    this.seed = 1;
    this.age = 0.3;
    this.plain = false;
    this.fp = [0, 0, 0];
    this.fq = null;
  }
  grow(cap) {
    const b = new ArrayBuffer(cap * STRIDE * 4),
      u = new Uint32Array(b);
    if (this.u) u.set(this.u.subarray(0, this.n * 16));
    this.u = u;
    this.f = new Float32Array(b);
    this.cap = cap;
  }
  get left() {
    return this.limit - this.n;
  }
  frame(p, q) {
    this.fp = p || [0, 0, 0];
    this.fq = q || null;
    this.iq = q ? [-q[0], -q[1], -q[2], q[3]] : null;
  }
  //
  out(c) {
    const w = this.fq ? qrot(this.fq, c) : c;
    return [w[0] + this.fp[0], w[1] + this.fp[1], w[2] + this.fp[2]];
  }
  into(c) {
    const w = [c[0] - this.fp[0], c[1] - this.fp[1], c[2] - this.fp[2]];
    return this.iq ? qrot(this.iq, w) : w;
  }
  dirIn(c) {
    return this.iq ? qrot(this.iq, c) : c;
  }
  //
  put(kind, c, h, q, mat, o = NONE) {
    if (this.n >= this.limit) return;
    if (this.n >= this.cap) this.grow(this.cap * 2);
    let tx = o.tx ?? 1,
      tz = kind === ROUND ? tx : (o.tz ?? tx);
    if (kind === BOX && (Math.abs(tx - 1) > 1e-4 || Math.abs(tz - 1) > 1e-4)) kind = TAPER;
    if (kind === BOX) tx = tz = 1;
    let wc = c,
      wq = q || QI;
    if (this.fq) {
      wc = qrot(this.fq, c);
      wq = qmul(this.fq, wq);
    }
    const i = this.n++ * 16,
      f = this.f,
      u = this.u;
    const rec = this.plain ? 0 : o.rec || 0;
    f[i] = wc[0] + this.fp[0];
    f[i + 1] = wc[1] + this.fp[1];
    f[i + 2] = wc[2] + this.fp[2];
    u[i + 3] = (kind | (mat << 3) | (rec << 15) | ((o.faces ?? (kind === PRISM ? 51 : 63)) << 20)) >>> 0;
    f[i + 4] = wq[0];
    f[i + 5] = wq[1];
    f[i + 6] = wq[2];
    f[i + 7] = wq[3];
    f[i + 8] = Math.max(h[0], 0.01);
    f[i + 9] = Math.max(h[1], 0.01);
    f[i + 10] = Math.max(h[2], 0.01);
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    u[i + 11] = o.seed ?? this.seed;
    f[i + 12] = tx;
    f[i + 13] = tz;
    u[i + 14] = (Math.round(255 * (o.age ?? this.age)) | (Math.round(255 * (o.heat || 0)) << 8) | (255 << 16)) >>> 0;
    f[i + 15] = rec ? o.pitch || 0 : 0;
  }
  box(c, h, mat, o) {
    this.put(BOX, c, h, o?.q, mat, o);
  }
  cyl(c, rx, hy, rz, mat, o) {
    this.put(ROUND, c, [rx, hy, rz], o?.q, mat, o);
  }
  prism(c, h, cut, mat, o = NONE) {
    this.put(PRISM, c, h, o.q, mat, { ...o, tz: cut });
  }
  ball(c, h, mat, o) {
    this.put(BALL, c, h, o?.q, mat, o);
  }
  //
  bar(a, b, w, d, mat, up, o) {
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      L = len(v);
    if (L < 0.02) return;
    this.put(
      o?.round ? ROUND : BOX,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [w, L / 2 + (o?.ext || 0), d],
      aim(mulv(v, 1 / L), up),
      mat,
      o,
    );
  }
  //
  place(from, to, p, q, s = 1) {
    const f = this.f,
      id = !q || (q[0] === 0 && q[1] === 0 && q[2] === 0);
    for (let k = from; k < to; k++) {
      const i = k * 16;
      let c = [f[i] * s, f[i + 1] * s, f[i + 2] * s];
      if (!id) {
        c = qrot(q, c);
        const r = qmul(q, [f[i + 4], f[i + 5], f[i + 6], f[i + 7]]);
        f[i + 4] = r[0];
        f[i + 5] = r[1];
        f[i + 6] = r[2];
        f[i + 7] = r[3];
      }
      f[i] = c[0] + p[0];
      f[i + 1] = c[1] + p[1];
      f[i + 2] = c[2] + p[2];
      if (s !== 1) {
        f[i + 8] = Math.max(0.01, f[i + 8] * s);
        f[i + 9] = Math.max(0.01, f[i + 9] * s);
        f[i + 10] = Math.max(0.01, f[i + 10] * s);
      }
    }
  }
  data(from = 0, to = this.n) {
    return this.u.slice(from * 16, to * 16);
  }
}
const NONE = {};
const mulv = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

//
export function aim(y, up) {
  up = up || (Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]);
  let x = cross(y, up);
  if (dot(x, x) < 1e-8) x = cross(y, Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]);
  x = norm(x);
  return qbasis(x, y, cross(x, y));
}
