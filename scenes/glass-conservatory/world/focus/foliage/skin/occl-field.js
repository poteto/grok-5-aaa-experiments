export function directions(n = 24) {
  const D = new Float32Array(n * 4),
    ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n,
      r = Math.sqrt(1 - y * y),
      a = i * ga;
    D[i * 4] = Math.cos(a) * r;
    D[i * 4 + 1] = y;
    D[i * 4 + 2] = Math.sin(a) * r;
    D[i * 4 + 3] = y > 0 ? 0.4 + 1.0 * y : 0.4 + 0.3 * y;
  }
  return D;
}

export class Field {
  constructor(lo, hi, cell, reach = 0.45, maxBricks = 40000) {
    const ext = [0, 1, 2].map((k) => Math.max(0.1, hi[k] - lo[k]));
    this.reach = reach;
    const vol = (ext[0] + 2 * reach) * (ext[1] + 2 * reach) * (ext[2] + 2 * reach);
    this.cell = Math.max(cell, Math.cbrt(vol / 8e6) / 2);
    const pad = reach + 10 * this.cell,
      bs = 8 * this.cell;
    this.o = [lo[0] - pad, lo[1] - pad, lo[2] - pad];
    [this.bx, this.by, this.bz] = ext.map((e) => Math.ceil((e + 2 * pad) / bs));
    this.nx = this.bx * 8;
    this.ny = this.by * 8;
    this.nz = this.bz * 8;
    this.inv = 1 / this.cell;
    this.T = new Int32Array(this.bx * this.by * this.bz);
    this.F = new Float32Array(512 * 4096);
    this.nb = 1;
    this.maxBricks = maxBricks;
    this.C = new Float32Array((this.nx * this.ny * this.nz) / 8);
  }
  brick(b) {
    let t = this.T[b];
    if (t) return t;
    if (this.nb >= this.maxBricks) return 0;
    if ((this.nb + 1) * 512 > this.F.length) {
      const N = new Float32Array(this.F.length * 2);
      N.set(this.F);
      this.F = N;
    }
    return (this.T[b] = this.nb++);
  }
  splat(S, M, o, k) {
    const inv = this.inv,
      nx = this.nx,
      ny = this.ny,
      nz = this.nz,
      ox = this.o[0],
      oy = this.o[1],
      oz = this.o[2],
      bx = this.bx,
      bxy = bx * this.by,
      cx = nx >> 1,
      cy = ny >> 1,
      C = this.C,
      T = this.T;
    const kk = k * inv * inv;
    let a = 1,
      b = 0,
      c = 0,
      d = 0,
      e = 0,
      f = 1,
      g = 0,
      h = 0,
      p = 0,
      q = 0,
      r = 1,
      s = 0;
    if (M) {
      a = M[o];
      b = M[o + 1];
      c = M[o + 2];
      d = M[o + 3];
      e = M[o + 4];
      f = M[o + 5];
      g = M[o + 6];
      h = M[o + 7];
      p = M[o + 8];
      q = M[o + 9];
      r = M[o + 10];
      s = M[o + 11];
    }
    d -= ox;
    h -= oy;
    s -= oz;
    for (let i = 0; i < S.length; i += 4) {
      const X = S[i],
        Y = S[i + 1],
        Z = S[i + 2];
      const x = (a * X + b * Y + c * Z + d) * inv,
        y = (e * X + f * Y + g * Z + h) * inv,
        z = (p * X + q * Y + r * Z + s) * inv;
      if (!(x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz)) continue;
      const ix = x | 0,
        iy = y | 0,
        iz = z | 0,
        v = S[i + 3] * kk,
        bi = (ix >> 3) + (iy >> 3) * bx + (iz >> 3) * bxy;
      const t = T[bi] || this.brick(bi);
      if (t) this.F[(t << 9) | (ix & 7) | ((iy & 7) << 3) | ((iz & 7) << 6)] += v;
      C[(ix >> 1) + ((iy >> 1) + (iz >> 1) * cy) * cx] += v * 0.25;
    }
  }
  finish(D) {
    const R = this.reach / this.cell,
      fine = [],
      coarse = [];
    const fall = (t) => 1 - 0.7 * Math.min(1, t / R) ** 2;
    let t = 1.4,
      st = 1.1;
    while (t < 5 && t < R) {
      fine.push([t, st * fall(t)]);
      t += st;
      st *= 1.2;
    }
    st = Math.max(st, 2.2);
    while (t < R + 0.5) {
      coarse.push([t, st * fall(t)]);
      t += st;
      st *= 1.25;
    }
    this.nd = D.length / 4;
    this.D = D;
    this.nf = fine.length;
    this.nc = coarse.length;
    this.tf = new Float32Array(this.nd * this.nf * 4);
    this.tc = new Float32Array(this.nd * this.nc * 4);
    for (let d = 0; d < this.nd; d++) {
      fine.forEach(([tt, w], i) =>
        this.tf.set([D[d * 4] * tt, D[d * 4 + 1] * tt, D[d * 4 + 2] * tt, w], (d * this.nf + i) * 4),
      );
      coarse.forEach(([tt, w], i) =>
        this.tc.set([(D[d * 4] * tt) / 2, (D[d * 4 + 1] * tt) / 2, (D[d * 4 + 2] * tt) / 2, w], (d * this.nc + i) * 4),
      );
    }
    this.vw = new Float32Array(this.nd);
    for (let d = 0; d < this.nd; d++) this.vw[d] = 1 - 0.5 * Math.abs(D[d * 4 + 1]);
    this.E = new Float32Array(1025);
    for (let i = 0; i <= 1024; i++) this.E[i] = Math.exp(-i / 128);
    this.out = new Float64Array(2);
  }
  probe(x, y, z, ax, ay, az) {
    const F = this.F,
      C = this.C,
      T = this.T,
      D = this.D,
      tf = this.tf,
      tc = this.tc,
      nf = this.nf * 4,
      nc = this.nc * 4,
      E = this.E,
      nd = this.nd,
      inv = this.inv,
      vw = this.vw;
    const bx = this.bx,
      bxy = bx * this.by,
      cx = this.nx >> 1,
      cxy = cx * (this.ny >> 1);
    const fx = (x - this.o[0]) * inv,
      fy = (y - this.o[1]) * inv,
      fz = (z - this.o[2]) * inv,
      hx = fx * 0.5,
      hy = fy * 0.5,
      hz = fz * 0.5;
    let L = 0,
      W = 0,
      V = 0,
      VW = 0;
    for (let d = 0; d < nd; d++) {
      let tau = 0;
      for (let i = d * nf, e = i + nf; i < e; i += 4) {
        const ix = (fx + tf[i]) | 0,
          iy = (fy + tf[i + 1]) | 0,
          iz = (fz + tf[i + 2]) | 0,
          t = T[(ix >> 3) + (iy >> 3) * bx + (iz >> 3) * bxy];
        if (t !== 0) tau += F[(t << 9) | (ix & 7) | ((iy & 7) << 3) | ((iz & 7) << 6)] * tf[i + 3];
      }
      if (tau < 5)
        for (let i = d * nc, e = i + nc; i < e; i += 4)
          tau += C[((hx + tc[i]) | 0) + ((hy + tc[i + 1]) | 0) * cx + ((hz + tc[i + 2]) | 0) * cxy] * tc[i + 3];
      const v = E[tau > 8 ? 1024 : (tau * 128) | 0],
        q = d * 4;
      const c = Math.abs(D[q] * ax + D[q + 1] * ay + D[q + 2] * az),
        w = (c + 0.12) * D[q + 3],
        w2 = (c + 0.2) * vw[d];
      L += w * v;
      W += w;
      V += w2 * v;
      VW += w2;
    }
    this.out[0] = L / W;
    this.out[1] = V / VW;
    return this.out;
  }
}
