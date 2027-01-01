import { qrot, sub, QI } from './util.js';

export class Bake {
  constructor(t0, t1, hz = 30) {
    this.t0 = t0;
    this.hz = hz;
    this.N = Math.ceil((t1 - t0) * hz) + 1;
    this.bones = [];
  }
  bone(rest = [0, 0, 0]) {
    const b = { i: this.bones.length, rest, tr: new Float32Array(this.N * 8), last: -1 };
    this.bones.push(b);
    return b;
  }
  key(b, f, p, q = QI, s = 1) {
    const r = qrot(q, b.rest),
      o = f * 8,
      T = b.tr;
    T[o] = p[0] - r[0] * s;
    T[o + 1] = p[1] - r[1] * s;
    T[o + 2] = p[2] - r[2] * s;
    T[o + 3] = s;
    let sg = 1;
    if (f > 0 && T[o - 4] * q[0] + T[o - 3] * q[1] + T[o - 2] * q[2] + T[o - 1] * q[3] < 0) sg = -1;
    T[o + 4] = q[0] * sg;
    T[o + 5] = q[1] * sg;
    T[o + 6] = q[2] * sg;
    T[o + 7] = q[3] * sg;
    if (b.last < f - 1)
      for (let k = b.last + 1; k < f; k++)
        T.copyWithin(k * 8, b.last < 0 ? o : b.last * 8, (b.last < 0 ? o : b.last * 8) + 8);
    b.last = f;
  }
  frame(t) {
    return Math.round((t - this.t0) * this.hz);
  }
  finish() {
    const nb = this.bones.length,
      D = new Float32Array(nb * this.N * 8);
    for (const b of this.bones) {
      if (b.last < 0) this.key(b, 0, b.rest);
      for (let k = b.last + 1; k < this.N; k++) b.tr.copyWithin(k * 8, b.last * 8, b.last * 8 + 8);
      for (let f = 0; f < this.N; f++) D.set(b.tr.subarray(f * 8, f * 8 + 8), (f * nb + b.i) * 8);
      b.tr = null;
    }
    return { t0: this.t0, hz: this.hz, N: this.N, nb, D };
  }
}

export function sampleBones(B, t, out) {
  const x = Math.min(B.N - 1, Math.max(0, (t - B.t0) * B.hz)),
    i = Math.min(B.N - 2, Math.floor(x)),
    u = x - i,
    S = B.nb * 8,
    a = i * S,
    b = a + S,
    D = B.D;
  for (let k = 0; k < S; k += 8) {
    for (let e = 0; e < 8; e++) out[k + e] = D[a + k + e] + (D[b + k + e] - D[a + k + e]) * u;
    const l = 1 / (Math.hypot(out[k + 4], out[k + 5], out[k + 6], out[k + 7]) || 1);
    out[k + 4] *= l;
    out[k + 5] *= l;
    out[k + 6] *= l;
    out[k + 7] *= l;
  }
  return out;
}
