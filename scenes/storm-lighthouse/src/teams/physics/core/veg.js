import { fl } from './wind.js';

const kk = [0, 0];

export class VegetationField {
  constructor(wind, o = {}) {
    if (!wind || !wind.m) throw new Error('VegetationField needs a WindField');
    this.wind = wind;
    this.freq = o.freq ?? 1.6;
    this.zeta = o.zeta ?? 0.15;
    this.uRef = o.uRef ?? 22;
    this.gain = o.gain ?? 1.6;
    this.spread = o.spread ?? 0.2;
    this.maxLean = o.maxLean ?? 0.95;
    this.classes = o.classes ?? 4;
    const pts = o.points || new Float32Array(0),
      n = (this.n = pts.length / 3);
    this.roots = Float32Array.from(pts);
    this.len = new Float32Array(n);
    this.cls = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      this.len[i] = typeof o.length === 'object' ? o.length[i] : (o.length ?? 0.35);
      this.cls[i] = (Math.imul(i + 1, 2654435761) >>> 7) % this.classes;
    }
    const U = Math.max(wind.speed, 0.1),
      s0 = Math.exp(-((U / this.uRef) ** 2) * 0.6);
    this.lean0 = 1 - s0;
    this.slope = this.gain * Math.max(0.25 / U, (s0 * (1.2 * U)) / (this.uRef * this.uRef));
    const M = wind.modes;
    this.bank = new Float64Array(this.classes * M * 2);
    for (let c = 0; c < this.classes; c++) {
      const f = this.freq * (1 + this.spread * (this.classes > 1 ? (2 * c) / (this.classes - 1) - 1 : 0)),
        wn = 2 * Math.PI * f;
      for (let i = 0; i < M; i++) {
        const b = wind.m[i * 8 + 2] / wn,
          re = 1 - b * b,
          im = 2 * this.zeta * b,
          A = (wind.m[i * 8 + 3] * this.slope) / (re * re + im * im);
        this.bank[(c * M + i) * 2] = A * re;
        this.bank[(c * M + i) * 2 + 1] = A * im;
      }
    }
    this.out = new Float32Array(n * 2);
    this.tips = new Float32Array(n * 3);
    this.kicks = (o.kicks || []).slice();
    this.looping = o.looping ?? true;
  }
  addKick(k) {
    this.kicks.push(k);
    return this;
  }
  lean(x, z, t, c = 0, out = [0, 0]) {
    const W = this.wind,
      m = W.m,
      B = this.bank,
      M = W.modes,
      s = x * W.dx + z * W.dz,
      q = -x * W.dz + z * W.dx;
    let u = 0,
      v = 0;
    for (let i = 0; i < M; i++) {
      const o = i * 8,
        k = (c * M + i) * 2,
        p = m[o + 2] * t - m[o] * s - m[o + 1] * q + m[o + 4],
        cp = Math.cos(p),
        sp = Math.sin(p);
      u += B[k] * cp + B[k + 1] * sp;
      const p2 = p + m[o + 7];
      v += 0.8 * (B[k] * Math.cos(p2) + B[k + 1] * Math.sin(p2));
    }
    u += this.lean0;
    let X = u * W.dx - v * W.dz,
      Z = u * W.dz + v * W.dx;
    if (this.kicks.length) {
      this.kick(x, z, t, X, Z);
      X = kk[0];
      Z = kk[1];
    }
    const l = Math.sqrt(X * X + Z * Z);
    if (l > 1e-9) {
      const f = (this.maxLean * Math.tanh(l / this.maxLean)) / l;
      X *= f;
      Z *= f;
    }
    out[0] = X;
    out[1] = Z;
    return out;
  }
  kick(x, z, t, X, Z) {
    const W = this.wind;
    for (const K of this.kicks) {
      const tau = this.looping ? (((t - K.t) % W.loop) + W.loop) % W.loop : t - K.t,
        R = K.radius ?? 0.6,
        d = Math.hypot(x - K.x, z - K.z);
      if (d > R * 2 || tau > 8 || tau < 0) continue;
      const wn = 2 * Math.PI * (K.freq ?? this.freq * 0.5),
        zt = K.zeta ?? 0.4,
        wd = wn * Math.sqrt(1 - zt * zt);
      const g = (K.strength ?? 0.8) * Math.exp(-((d / R) ** 2)) * Math.exp(-zt * wn * tau) * Math.sin(wd * tau);
      X += (K.dx ?? W.dx) * g;
      Z += (K.dz ?? W.dz) * g;
    }
    kk[0] = X;
    kk[1] = Z;
  }
  evaluate(t) {
    const W = this.wind,
      m = W.m,
      M = W.modes,
      B = this.bank,
      n = this.n;
    if (!n) return this.out;
    if (!this.K) {
      this.K = new Float32Array(n * M * 4);
      this.T = new Float64Array(M * 2);
      for (let s = 0; s < n; s++) {
        const x = this.roots[s * 3],
          z = this.roots[s * 3 + 2],
          a = x * W.dx + z * W.dz,
          q = -x * W.dz + z * W.dx;
        for (let i = 0; i < M; i++) {
          const o = i * 8,
            g = (this.cls[s] * M + i) * 2,
            k = (s * M + i) * 4,
            ph = -m[o] * a - m[o + 1] * q + m[o + 4];
          for (let j = 0; j < 2; j++) {
            const pp = ph + (j ? m[o + 7] : 0),
              sc = j ? 0.8 : 1,
              c = Math.cos(pp),
              sn = Math.sin(pp);
            this.K[k + j * 2] = sc * (B[g] * c + B[g + 1] * sn);
            this.K[k + j * 2 + 1] = sc * (B[g + 1] * c - B[g] * sn);
          }
        }
      }
    }
    const K = this.K,
      T = this.T,
      L = this.maxLean;
    for (let i = 0; i < M; i++) {
      T[i * 2] = Math.cos(m[i * 8 + 2] * t);
      T[i * 2 + 1] = Math.sin(m[i * 8 + 2] * t);
    }
    for (let s = 0, k = 0; s < n; s++) {
      let u = this.lean0,
        v = 0;
      for (let i = 0; i < M * 2; i += 2, k += 4) {
        u += K[k] * T[i] + K[k + 1] * T[i + 1];
        v += K[k + 2] * T[i] + K[k + 3] * T[i + 1];
      }
      const x = this.roots[s * 3],
        y = this.roots[s * 3 + 1],
        z = this.roots[s * 3 + 2],
        len = this.len[s];
      let X = u * W.dx - v * W.dz,
        Z = u * W.dz + v * W.dx;
      if (this.kicks.length) {
        this.kick(x, z, t, X, Z);
        X = kk[0];
        Z = kk[1];
      }
      const l = Math.sqrt(X * X + Z * Z);
      if (l > 1e-9) {
        const f = (L * Math.tanh(l / L)) / l;
        X *= f;
        Z *= f;
      }
      this.out[s * 2] = X;
      this.out[s * 2 + 1] = Z;
      this.tips[s * 3] = x + X * len;
      this.tips[s * 3 + 1] = y + len * Math.sqrt(Math.max(0, 1 - X * X - Z * Z));
      this.tips[s * 3 + 2] = z + Z * len;
    }
    return this.out;
  }
  fillGrid(t, x0, z0, cell, nx, nz, out = new Float32Array(nx * nz * 2), c = 0) {
    const o = [0, 0];
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        this.lean(x0 + i * cell, z0 + j * cell, t, c, o);
        out[(i + nx * j) * 2] = o[0];
        out[(i + nx * j) * 2 + 1] = o[1];
      }
    return out;
  }
  static scatter(collision, { stride = 0.5, kind = 3, max = 4000, minY = null, bounds = null } = {}) {
    const g = collision.grid,
      P = [],
      b = bounds || [g.x0, g.z0, g.x0 + (g.nx - 1) * g.cell, g.z0 + (g.nz - 1) * g.cell];
    let area = 0;
    for (const k of g.kinds) if (k === kind) area++;
    stride = Math.max(stride, Math.sqrt((area * g.cell * g.cell) / max) * 1.05);
    let s = 1;
    const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let z = b[1]; z < b[3]; z += stride)
      for (let x = b[0]; x < b[2]; x += stride) {
        const px = x + R() * stride,
          pz = z + R() * stride;
        if (collision.kindAt(px, pz) !== kind) continue;
        const h = collision.heightAt(px, pz);
        if (Number.isFinite(h) && (minY == null || h > minY) && P.length < max * 3) P.push(px, h, pz);
      }
    return Float32Array.from(P);
  }
  wgsl() {
    const M = this.wind.modes,
      C = this.classes,
      B = [];
    for (let i = 0; i < C * M; i++) B.push(`vec2f(${fl(this.bank[i * 2])}, ${fl(this.bank[i * 2 + 1])})`);
    return `const PHYS_VEG = array<vec2f, ${C * M}>(${B.join(', ')});
fn physVegLean(xz: vec2f, t: f32, cls: i32) -> vec2f {
  var A = PHYS_WIND_A; var B = PHYS_WIND_B; var G = PHYS_VEG; let sc = physWindSC(xz);
  let row = clamp(cls, 0, ${C - 1}) * ${M}; var f = vec2f(${fl(this.lean0)}, 0.0);
  for (var i = 0; i < ${M}; i++) {
    let ph = A[i].z * t - dot(A[i].xy, sc) + B[i].x; let g = G[row + i];
    f += vec2f(dot(g, vec2f(cos(ph), sin(ph))), 0.8 * dot(g, vec2f(cos(ph + B[i].w), sin(ph + B[i].w))));
  }
  let l = PHYS_WIND_DIR * f.x + vec2f(-PHYS_WIND_DIR.y, PHYS_WIND_DIR.x) * f.y; let n = length(l);
  return l * (${fl(this.maxLean)} * tanh(min(n / ${fl(this.maxLean)}, 9.0)) / max(n, 1e-6));
}
`;
  }
}
