export const VB = 32;

export const LAYOUT = {
  arrayStride: VB,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
    { shaderLocation: 2, offset: 16, format: 'snorm16x2' },
    { shaderLocation: 3, offset: 20, format: 'unorm8x4' },
    { shaderLocation: 4, offset: 24, format: 'snorm8x4' },
    { shaderLocation: 5, offset: 28, format: 'uint32' },
  ],
};

export const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export const s8 = (v) => {
  if (v < -1) return -127;
  if (v > 1) return 127;
  const x = v * 127,
    f = Math.floor(x + 0.5);
  return f - x > 0.5 ? f - 1 : f;
};

export class Mesh {
  constructor(cap = 4096) {
    this.alloc(cap);
    this.I = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.col = 0;
    this.mat = 0;
    this.fade = 0;
    this.canopy = 0;
    this.ou = 0;
    this.ov = 0;
    this.uvs = 1;
    this.extra = 0;
    this.soft = 0;
    this.bare = false;
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * VB);
    if (this.buf) new Uint8Array(b).set(new Uint8Array(this.buf));
    this.buf = b;
    this.cap = cap;
    this.F = new Float32Array(b);
    this.S = new Int8Array(b);
    this.U = new Uint8Array(b);
    this.H = new Int16Array(b);
    this.W = new Uint32Array(b);
  }
  v(x, y, z, nx, ny, nz, u, w, ao, tip, dead, tone, tx = 0, ty = 0, tz = 0, tw = 1) {
    if (this.nv === this.cap) this.alloc(this.cap * 2);
    const i = this.nv++,
      o = i * 8,
      F = this.F;
    F[o] = x;
    F[o + 1] = y;
    F[o + 2] = z;
    if (this.bare) return i;
    const W = this.W,
      n = (s8(nx) & 255) | ((s8(ny) & 255) << 8) | ((s8(nz) & 255) << 16);
    W[o + 3] = n | (s8(this.canopy) << 24);
    W[o + 4] = ((this.uvs * 1000) & 0xffff) | ((this.extra * 32767) << 16);
    W[o + 5] = q8(ao) | (q8(tip) << 8) | (q8(dead) << 16) | (q8(tone) << 24);
    W[o + 6] = n | (s8(this.soft) << 24);
    W[o + 7] = (this.col | (this.mat << 16) | (this.fade << 24)) >>> 0;
    return i;
  }
  reserve(nv, ni) {
    while (this.nv + nv > this.cap) this.alloc(this.cap * 2);
    while (this.ni + ni > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
  }
  tri(a, b, c) {
    if (this.bare) return;
    if (this.ni + 3 > this.I.length) {
      const n = new Uint32Array(this.I.length * 2);
      n.set(this.I);
      this.I = n;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  finish(v0, i0, keepN = false, seam = null) {
    const n = this.nv - v0;
    if (n <= 0 || this.bare || keepN) return;
    if (!Mesh.acc || Mesh.acc.length < n * 3) Mesh.acc = new Float32Array(Math.max(4096, n * 2) * 3);
    const A = Mesh.acc;
    A.fill(0, 0, n * 3);
    const F = this.F,
      I = this.I;
    for (let t = i0, e = this.ni; t < e; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      const pa = a * 8,
        pb = b * 8,
        pc = c * 8;
      const e1x = F[pb] - F[pa],
        e1y = F[pb + 1] - F[pa + 1],
        e1z = F[pb + 2] - F[pa + 2];
      const e2x = F[pc] - F[pa],
        e2y = F[pc + 1] - F[pa + 1],
        e2z = F[pc + 2] - F[pa + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      const oa = (a - v0) * 3,
        ob = (b - v0) * 3,
        oc = (c - v0) * 3;
      A[oa] += nx;
      A[oa + 1] += ny;
      A[oa + 2] += nz;
      A[ob] += nx;
      A[ob + 1] += ny;
      A[ob + 2] += nz;
      A[oc] += nx;
      A[oc + 1] += ny;
      A[oc + 2] += nz;
    }
    if (seam)
      for (let k = 0; k < seam.length; k += 2) {
        const p = (seam[k] - v0) * 3,
          q = (seam[k + 1] - v0) * 3;
        for (let j = 0; j < 3; j++) {
          const s = A[p + j] + A[q + j];
          A[p + j] = s;
          A[q + j] = s;
        }
      }
    const W = this.W;
    for (let i = 0, o = 0, w = v0 * 8; i < n; i++, o += 3, w += 8) {
      let nx = A[o],
        ny = A[o + 1],
        nz = A[o + 2];
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l > 1e-12) {
        nx /= l;
        ny /= l;
        nz /= l;
      } else {
        nx = 0;
        ny = 1;
        nz = 0;
      }
      const q = (s8(nx) & 255) | ((s8(ny) & 255) << 8) | ((s8(nz) & 255) << 16);
      W[w + 3] = (W[w + 3] & 0xff000000) | q;
      W[w + 6] = (W[w + 6] & 0xff000000) | q;
    }
  }
  setQ(i, x, y, z) {
    const b = i * 32 + 24;
    this.S[b] = s8(x);
    this.S[b + 1] = s8(y);
    this.S[b + 2] = s8(z);
  }
  setN(i, x, y, z) {
    const b = i * 32 + 12;
    this.S[b] = s8(x);
    this.S[b + 1] = s8(y);
    this.S[b + 2] = s8(z);
  }
  pack() {
    return { v: this.buf.slice(0, this.nv * VB), i: this.I.slice(0, this.ni) };
  }
}
