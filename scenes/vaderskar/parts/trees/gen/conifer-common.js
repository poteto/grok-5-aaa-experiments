import {
  rng,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  lerp3,
  perp,
  rot,
  cone,
  ortho,
  mix,
  sat,
  ss,
  clamp,
  LEAF,
  INST,
  qrot,
} from './util.js';

export class Shade {
  constructor(cell = 0.5) {
    this.c = cell;
    this.m = new Map();
  }
  key(i, j, k) {
    return ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  }
  add(p, w = 1) {
    const c = this.c,
      k = this.key(Math.floor(p[0] / c), Math.floor(p[1] / c), Math.floor(p[2] / c));
    this.m.set(k, (this.m.get(k) || 0) + w);
  }
  get(p) {
    const c = this.c;
    return this.m.get(this.key(Math.floor(p[0] / c), Math.floor(p[1] / c), Math.floor(p[2] / c))) || 0;
  }
  light(p, reach = 6) {
    const c = this.c,
      i = Math.floor(p[0] / c),
      j = Math.floor(p[1] / c),
      k = Math.floor(p[2] / c);
    let s = 0;
    for (let d = 1; d <= reach; d++) {
      const f = 1 / (1 + d * 0.5);
      s += (this.m.get(this.key(i, j + d, k)) || 0) * f * 1.5;
      const o = Math.ceil(d * 0.7);
      s +=
        ((this.m.get(this.key(i + o, j + d, k)) || 0) +
          (this.m.get(this.key(i - o, j + d, k)) || 0) +
          (this.m.get(this.key(i, j + d, k + o)) || 0) +
          (this.m.get(this.key(i, j + d, k - o)) || 0)) *
        f *
        0.5;
    }
    return Math.exp(-s * 0.35);
  }
}

export function moduleArea(mod, shapes) {
  let a = 0;
  const L = mod.leaves;
  for (let i = 0; i < L.length; i += LEAF)
    a += Math.hypot(L[i + 3], L[i + 4], L[i + 5]) * L[i + 9] * (shapes[L[i + 10]].fill ?? 0.7);
  return a;
}

export function pipeRadii(tb, { tip = 0.006, k = 0.012, exp = 2.3, minR = null, flare = 0.5 } = {}) {
  const B = tb.branches,
    n = B.length;
  const load = B.map((b) => new Float32Array(b.pts.length / 4));
  const nearest = (b, x, y, z) => {
    let bi = 0,
      bd = 1e9;
    const f = b.pts;
    for (let i = 0; i < f.length; i += 4) {
      const d = (f[i] - x) ** 2 + (f[i + 1] - y) ** 2 + (f[i + 2] - z) ** 2;
      if (d < bd) {
        bd = d;
        bi = i / 4;
      }
    }
    return bi;
  };
  for (let i = 0; i < tb.I.length; i += INST) {
    const bi = tb.I[i + 9];
    load[bi][nearest(B[bi], tb.I[i], tb.I[i + 1], tb.I[i + 2])] += tb.I[i + 7] ** 2;
  }
  const R = new Array(n);
  for (let bi = n - 1; bi >= 0; bi--) {
    const b = B[bi],
      f = b.pts,
      m = f.length / 4;
    let acc = b.extraLoad || 0;
    const r = new Float32Array(m);
    for (let i = m - 1; i >= 0; i--) {
      acc += load[bi][i];
      let rr = Math.pow(Math.pow(tip, exp) + acc * Math.pow(k, exp), 1 / exp);
      if (b.minR) rr = Math.max(rr, b.minR * (1 - (0.85 * i) / (m - 1)) + tip * 0.5);
      r[i] = rr;
    }
    R[bi] = r;
    if (b.parent >= 0) {
      const pi = nearest(B[b.parent], f[0], f[1], f[2]);
      load[b.parent][pi] += acc + (b.ghost || 0);
    }
  }
  for (let bi = 0; bi < n; bi++) {
    const b = B[bi],
      f = b.pts,
      m = f.length / 4;
    let cap = 1e9;
    if (b.parent >= 0) {
      const pi = nearest(B[b.parent], f[0], f[1], f[2]);
      cap = B[b.parent].pts[pi * 4 + 3] * (b.order === 0 ? 1 : 0.8);
    }
    for (let i = 0; i < m; i++) {
      let r = Math.min(R[bi][i], cap);
      if (b.rscale) r *= b.rscale;
      if (b.parent < 0) {
        const y = f[i * 4 + 1];
        r *= 1 + flare * Math.exp(-Math.max(y, 0) / 0.35);
      }
      f[i * 4 + 3] = r;
    }
    delete b.extraLoad;
    delete b.minR;
    delete b.ghost;
    delete b.rscale;
  }
}
