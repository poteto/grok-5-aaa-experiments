export const VF = 16;

export class GeoBuilder {
  constructor(cap = 1024) {
    this.v = new Float32Array(cap * VF);
    this.i = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
  }
  _growV() {
    const n = new Float32Array(this.v.length * 2);
    n.set(this.v);
    this.v = n;
  }
  _growI() {
    const n = new Uint32Array(this.i.length * 2);
    n.set(this.i);
    this.i = n;
  }
  vert(px, py, pz, nx, ny, nz, u = 0, v = 0, r = 1, g = 1, b = 1, a = 1, e0 = 0, e1 = 0, e2 = 0, e3 = 0) {
    if ((this.nv + 1) * VF > this.v.length) this._growV();
    const o = this.nv * VF,
      V = this.v;
    V[o] = px;
    V[o + 1] = py;
    V[o + 2] = pz;
    V[o + 3] = nx;
    V[o + 4] = ny;
    V[o + 5] = nz;
    V[o + 6] = u;
    V[o + 7] = v;
    V[o + 8] = r;
    V[o + 9] = g;
    V[o + 10] = b;
    V[o + 11] = a;
    V[o + 12] = e0;
    V[o + 13] = e1;
    V[o + 14] = e2;
    V[o + 15] = e3;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) this._growI();
    this.i[this.ni++] = a;
    this.i[this.ni++] = b;
    this.i[this.ni++] = c;
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  computeNormals() {
    const V = this.v,
      I = this.i;
    for (let k = 0; k < this.nv; k++) {
      V[k * VF + 3] = V[k * VF + 4] = V[k * VF + 5] = 0;
    }
    for (let t = 0; t < this.ni; t += 3) {
      const a = I[t] * VF,
        b = I[t + 1] * VF,
        c = I[t + 2] * VF;
      const e1x = V[b] - V[a],
        e1y = V[b + 1] - V[a + 1],
        e1z = V[b + 2] - V[a + 2];
      const e2x = V[c] - V[a],
        e2y = V[c + 1] - V[a + 1],
        e2z = V[c + 2] - V[a + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      V[a + 3] += nx;
      V[a + 4] += ny;
      V[a + 5] += nz;
      V[b + 3] += nx;
      V[b + 4] += ny;
      V[b + 5] += nz;
      V[c + 3] += nx;
      V[c + 4] += ny;
      V[c + 5] += nz;
    }
    for (let k = 0; k < this.nv; k++) {
      const o = k * VF + 3;
      const l = Math.hypot(V[o], V[o + 1], V[o + 2]) || 1;
      V[o] /= l;
      V[o + 1] /= l;
      V[o + 2] /= l;
    }
    return this;
  }
  build() {
    return {
      vertices: this.v.slice(0, this.nv * VF),
      indices: this.i.slice(0, this.ni),
      vertexCount: this.nv,
      indexCount: this.ni,
    };
  }
}
