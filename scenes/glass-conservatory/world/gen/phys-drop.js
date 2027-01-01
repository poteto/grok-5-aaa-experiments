import { GRAV, DUR } from './phys-env.js';

const STR = 19;
export class Drops {
  constructor() {
    this.a = new Float32Array(STR * 30000);
    this.n = 0;
    this.imp = [];
    this.max = 1600;
  }
  add(t0, life, x, y, z, vx, vy, vz, r, op = 1, k = 0) {
    if (life <= 0.004 || t0 + life < 0 || t0 > DUR) return;
    if ((this.n + 1) * STR > this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const a = this.a,
      o = this.n++ * STR;
    a[o] = t0;
    a[o + 1] = life;
    a[o + 2] = x;
    a[o + 3] = y;
    a[o + 4] = z;
    a[o + 5] = vx;
    a[o + 6] = vy;
    a[o + 7] = vz;
    a[o + 8] = r;
    a[o + 9] = op;
    a[o + 10] = k;
  }
  lig(t0, life, x, y, z, vx, vy, vz, r, op, shift, onset, srcMotion = null) {
    const n = this.n;
    this.add(t0, life, x, y, z, vx, vy, vz, r, op, -1);
    if (this.n === n) return;
    const a = this.a,
      o = n * STR;
    a[o + 11] = shift;
    a[o + 12] = onset;
    for (let i = 0; i < 6; i++) a[o + 13 + i] = srcMotion ? srcMotion[i] : 0;
  }
  hit(t, x, y, z, strength) {
    if (t > -4 && t <= DUR) this.imp.push([t, x, y, z, strength]);
  }
  finish() {
    const a = this.a,
      nb = (this.nb = DUR * 10 + 1);
    const idx = Array.from({ length: this.n }, (_, i) => i).sort((i, j) => a[i * STR] - a[j * STR]);
    const s = new Float32Array(this.n * STR);
    idx.forEach((i, j) => s.set(a.subarray(i * STR, i * STR + STR), j * STR));
    this.a = s;
    const cnt = new Int32Array(nb + 1);
    const rng = (o, f) => {
      const b0 = Math.max(0, Math.floor(s[o] * 10)),
        b1 = Math.min(nb - 1, Math.floor((s[o] + s[o + 1]) * 10));
      for (let b = b0; b <= b1; b++) f(b);
    };
    for (let i = 0; i < this.n; i++) rng(i * STR, (b) => cnt[b + 1]++);
    let peak = 0;
    for (let b = 0; b < nb; b++) {
      peak = Math.max(peak, cnt[b + 1]);
      cnt[b + 1] += cnt[b];
    }
    const L = new Int32Array(cnt[nb]),
      fill = cnt.slice(0, nb);
    for (let i = 0; i < this.n; i++) {
      const o = i * STR;
      rng(o, (b) => (L[fill[b]++] = o));
    }
    this.cnt = cnt;
    this.list = L;
    this.peak = peak;
    this.imp.sort((p, q) => p[0] - q[0]);
    this.I = new Float32Array(this.imp.length * 5);
    this.imp.forEach((e, i) => this.I.set(e, i * 5));
    this.imp = null;
  }
  get bytes() {
    return this.a.byteLength + this.list.byteLength + this.I.byteLength;
  }
  sample(t, out) {
    const a = this.a,
      b = Math.min(this.nb - 1, Math.max(0, Math.floor(t * 10)));
    let n = 0;
    const e0 = this.cnt[b],
      e1 = this.cnt[b + 1],
      cap = Math.min(this.max, out.length >> 3);
    for (let e = e0; e < e1 && n < cap; e++) {
      const o = this.list[e],
        u = t - a[o],
        life = a[o + 1];
      if (u < 0 || u >= life) continue;
      const k = a[o + 10],
        q = n++ * 8;
      if (k < 0) {
        let p = (u - a[o + 12]) * 12;
        p = p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p);
        const w = Math.max(0, u + a[o + 11] * p),
          m = 1 - p;
        out[q] = a[o + 2] + a[o + 5] * w;
        out[q + 1] = a[o + 3] + a[o + 6] * w - 0.5 * GRAV * w * w;
        out[q + 2] = a[o + 4] + a[o + 7] * w;
        out[q + 3] = a[o + 8] * (1 + 0.12 * p);
        out[q + 7] = a[o + 9] * (1 + 0.4 * p);
        const tx = a[o + 5] - m * (a[o + 13] + a[o + 16] * w),
          ty = a[o + 6] - GRAV * w - m * (a[o + 14] + a[o + 17] * w),
          tz = a[o + 7] - m * (a[o + 15] + a[o + 18] * w);
        out[q + 4] = tx;
        out[q + 5] = ty;
        out[q + 6] = tz;
        continue;
      }
      if (k === 0) {
        out[q] = a[o + 2] + a[o + 5] * u;
        out[q + 1] = a[o + 3] + a[o + 6] * u - 0.5 * GRAV * u * u;
        out[q + 2] = a[o + 4] + a[o + 7] * u;
        out[q + 4] = a[o + 5];
        out[q + 5] = a[o + 6] - GRAV * u;
        out[q + 6] = a[o + 7];
      } else {
        const ex = Math.exp(-k * u),
          f = (1 - ex) / k,
          vt = GRAV / k;
        out[q] = a[o + 2] + a[o + 5] * f;
        out[q + 1] = a[o + 3] + (a[o + 6] + vt) * f - vt * u;
        out[q + 2] = a[o + 4] + a[o + 7] * f;
        out[q + 4] = a[o + 5] * ex;
        out[q + 5] = (a[o + 6] + vt) * ex - vt;
        out[q + 6] = a[o + 7] * ex;
      }
      out[q + 3] = a[o + 8];
      out[q + 7] = a[o + 9] * Math.min(1, 0.35 + u * 25) * Math.min(1, 0.4 + (life - u) * 15);
    }
    return n;
  }
}

export function fallTime(y, vy, y1) {
  const h = y - y1;
  const d = vy * vy + 2 * GRAV * h;
  return d < 0 ? 0 : (vy + Math.sqrt(d)) / GRAV;
}

export function knotShift(tb, f, seed) {
  const ph = tb * f + 0.35 * Math.sin(tb * 5.3 + seed * 2.1) + seed * 0.37;
  return ((ph - Math.floor(ph) - 0.5) / f) * 0.93;
}
