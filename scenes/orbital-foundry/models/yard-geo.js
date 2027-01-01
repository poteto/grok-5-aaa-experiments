//
//
//

export const VS = 16;
export const TAU = Math.PI * 2;

//
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const neg = (a) => [-a[0], -a[1], -a[2]];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];

export function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? Y : X;
  return norm(cross(a, d));
}

//
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const Tv = (p) => T(p[0], p[1], p[2]);
export const S = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
export const RX = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
};
export const RY = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
export const RZ = (a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
export function M(...ms) {
  let r = ms[0];
  for (let k = 1; k < ms.length; k++) r = mmul(r, ms[k]);
  return r;
}
export function mmul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4],
      b1 = b[c * 4 + 1],
      b2 = b[c * 4 + 2],
      b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
  }
  return o;
}
//
export const basis = (x, y, z, o = [0, 0, 0]) => [
  x[0],
  x[1],
  x[2],
  0,
  y[0],
  y[1],
  y[2],
  0,
  z[0],
  z[1],
  z[2],
  0,
  o[0],
  o[1],
  o[2],
  1,
];
export const xfP = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const xfD = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];

//
export function frameX(dir, up = Y, o = [0, 0, 0]) {
  const x = norm(dir);
  let z = cross(x, up);
  if (len(z) < 1e-5) z = cross(x, Math.abs(x[2]) < 0.9 ? Z : X);
  z = norm(z);
  const y = cross(z, x);
  return basis(x, y, z, o);
}
//
export function frameY(dir, o = [0, 0, 0], hint = X) {
  const y = norm(dir);
  let x = sub(hint, mul(y, dot(hint, y)));
  if (len(x) < 1e-5) x = perp(y);
  x = norm(x);
  const z = cross(x, y);
  return basis(x, y, z, o);
}
//
export function frameZ(dir, up = Y, o = [0, 0, 0]) {
  const z = norm(dir);
  let x = cross(up, z);
  if (len(x) < 1e-5) x = cross(Math.abs(z[2]) < 0.9 ? Z : X, z);
  x = norm(x);
  const y = cross(z, x);
  return basis(x, y, z, o);
}
export function rotAxis(ax, a) {
  const [x, y, z] = norm(ax),
    c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c;
  return [
    t * x * x + c,
    t * x * y + s * z,
    t * x * z - s * y,
    0,
    t * x * y - s * z,
    t * y * y + c,
    t * y * z + s * x,
    0,
    t * x * z + s * y,
    t * y * z - s * x,
    t * z * z + c,
    0,
    0,
    0,
    0,
    1,
  ];
}
function det3(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}
function normalMat(m) {
  const a = [m[0], m[1], m[2]],
    b = [m[4], m[5], m[6]],
    c = [m[8], m[9], m[10]];
  const r0 = cross(b, c),
    r1 = cross(c, a),
    r2 = cross(a, b);
  const s = det3(m) < 0 ? -1 : 1;
  return [r0[0] * s, r0[1] * s, r0[2] * s, r1[0] * s, r1[1] * s, r1[2] * s, r2[0] * s, r2[1] * s, r2[2] * s];
}

//
export const sharedXf = () => ({ m: null, nm: null, flipW: false, stack: [], geos: [] });

export class Geo {
  constructor(cap = 256) {
    this.v = new Float32Array(cap * VS);
    this.i = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.m = null;
    this.nm = null;
    this.flipW = false;
    this.stack = [];
    this.ao = 1;
    this.wear = 0;
    this.rand = 0;
    this.flags = 0;
    this.uvOff = [0, 0];
  }
  get triCount() {
    return this.ni / 3;
  }
  _growV(n) {
    if ((this.nv + n) * VS <= this.v.length) return;
    let c = this.v.length * 2;
    while (c < (this.nv + n) * VS) c *= 2;
    const nv = new Float32Array(c);
    nv.set(this.v.subarray(0, this.nv * VS));
    this.v = nv;
  }
  _growI(n) {
    if (this.ni + n <= this.i.length) return;
    let c = this.i.length * 2;
    while (c < this.ni + n) c *= 2;
    const ni = new Uint32Array(c);
    ni.set(this.i.subarray(0, this.ni));
    this.i = ni;
  }
  //
  //
  push(m) {
    const xf = this.xf;
    if (xf) {
      xf.stack.push([xf.m, xf.nm, xf.flipW]);
      xf.m = xf.m ? mmul(xf.m, m) : m;
      xf.nm = normalMat(xf.m);
      xf.flipW = det3(xf.m) < 0;
      for (const g of xf.geos) {
        g.m = xf.m;
        g.nm = xf.nm;
        g.flipW = xf.flipW;
      }
      return this;
    }
    this.stack.push([this.m, this.nm, this.flipW]);
    this.m = this.m ? mmul(this.m, m) : m;
    this.nm = normalMat(this.m);
    this.flipW = det3(this.m) < 0;
    return this;
  }
  pop() {
    const xf = this.xf;
    if (xf) {
      const s = xf.stack.pop();
      xf.m = s[0];
      xf.nm = s[1];
      xf.flipW = s[2];
      for (const g of xf.geos) {
        g.m = xf.m;
        g.nm = xf.nm;
        g.flipW = xf.flipW;
      }
      return this;
    }
    const s = this.stack.pop();
    this.m = s[0];
    this.nm = s[1];
    this.flipW = s[2];
    return this;
  }
  joinXf(xf) {
    this.xf = xf;
    xf.geos.push(this);
    this.m = xf.m;
    this.nm = xf.nm;
    this.flipW = xf.flipW;
    return this;
  }
  with(m, fn) {
    this.push(m);
    fn(this);
    this.pop();
    return this;
  }
  vert(px, py, pz, nx, ny, nz, u, v, tx, ty, tz, tw = 1, wear = -1, ao = -1) {
    this._growV(1);
    const o = this.nv * VS,
      a = this.v;
    if (this.m) {
      const m = this.m,
        n = this.nm;
      const X = m[0] * px + m[4] * py + m[8] * pz + m[12],
        Y = m[1] * px + m[5] * py + m[9] * pz + m[13],
        Z = m[2] * px + m[6] * py + m[10] * pz + m[14];
      px = X;
      py = Y;
      pz = Z;
      let NX = n[0] * nx + n[3] * ny + n[6] * nz,
        NY = n[1] * nx + n[4] * ny + n[7] * nz,
        NZ = n[2] * nx + n[5] * ny + n[8] * nz;
      const l = Math.hypot(NX, NY, NZ) || 1;
      nx = NX / l;
      ny = NY / l;
      nz = NZ / l;
      let TX = m[0] * tx + m[4] * ty + m[8] * tz,
        TY = m[1] * tx + m[5] * ty + m[9] * tz,
        TZ = m[2] * tx + m[6] * ty + m[10] * tz;
      const tl = Math.hypot(TX, TY, TZ) || 1;
      tx = TX / tl;
      ty = TY / tl;
      tz = TZ / tl;
      if (this.flipW) tw = -tw;
    }
    a[o] = px;
    a[o + 1] = py;
    a[o + 2] = pz;
    a[o + 3] = nx;
    a[o + 4] = ny;
    a[o + 5] = nz;
    a[o + 6] = u + this.uvOff[0];
    a[o + 7] = v + this.uvOff[1];
    a[o + 8] = tx;
    a[o + 9] = ty;
    a[o + 10] = tz;
    a[o + 11] = tw;
    a[o + 12] = ao < 0 ? this.ao : ao * this.ao;
    a[o + 13] = wear < 0 ? this.wear : Math.max(wear, this.wear);
    a[o + 14] = this.rand;
    a[o + 15] = this.flags;
    return this.nv++;
  }
  //
  tri(a, b, c) {
    const v = this.v,
      A = a * VS,
      B = b * VS,
      C = c * VS;
    const e1x = v[B] - v[A],
      e1y = v[B + 1] - v[A + 1],
      e1z = v[B + 2] - v[A + 2];
    const e2x = v[C] - v[A],
      e2y = v[C + 1] - v[A + 1],
      e2z = v[C + 2] - v[A + 2];
    const gx = e1y * e2z - e1z * e2y,
      gy = e1z * e2x - e1x * e2z,
      gz = e1x * e2y - e1y * e2x;
    if (gx * gx + gy * gy + gz * gz < 1e-16) return;
    const d =
      gx * (v[A + 3] + v[B + 3] + v[C + 3]) +
      gy * (v[A + 4] + v[B + 4] + v[C + 4]) +
      gz * (v[A + 5] + v[B + 5] + v[C + 5]);
    this._growI(3);
    if (d < 0) {
      this.i[this.ni++] = a;
      this.i[this.ni++] = c;
      this.i[this.ni++] = b;
    } else {
      this.i[this.ni++] = a;
      this.i[this.ni++] = b;
      this.i[this.ni++] = c;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  //
  append(g, m) {
    if (!g.nv) return this;
    this._growV(g.nv);
    this._growI(g.ni);
    const base = this.nv;
    const M_ = m ? (this.m ? mmul(this.m, m) : m) : this.m;
    const src = g.v,
      dst = this.v;
    if (!M_) {
      dst.set(src.subarray(0, g.nv * VS), base * VS);
    } else {
      const n = normalMat(M_),
        fl = det3(M_) < 0,
        sc = matScale(M_);
      for (let k = 0; k < g.nv; k++) {
        const s = k * VS,
          o = (base + k) * VS;
        const px = src[s],
          py = src[s + 1],
          pz = src[s + 2];
        dst[o] = M_[0] * px + M_[4] * py + M_[8] * pz + M_[12];
        dst[o + 1] = M_[1] * px + M_[5] * py + M_[9] * pz + M_[13];
        dst[o + 2] = M_[2] * px + M_[6] * py + M_[10] * pz + M_[14];
        const nx = src[s + 3],
          ny = src[s + 4],
          nz = src[s + 5];
        const NX = n[0] * nx + n[3] * ny + n[6] * nz,
          NY = n[1] * nx + n[4] * ny + n[7] * nz,
          NZ = n[2] * nx + n[5] * ny + n[8] * nz;
        const l = Math.hypot(NX, NY, NZ) || 1;
        dst[o + 3] = NX / l;
        dst[o + 4] = NY / l;
        dst[o + 5] = NZ / l;
        dst[o + 6] = src[s + 6];
        dst[o + 7] = src[s + 7];
        const tx = src[s + 8],
          ty = src[s + 9],
          tz = src[s + 10];
        const TX = M_[0] * tx + M_[4] * ty + M_[8] * tz,
          TY = M_[1] * tx + M_[5] * ty + M_[9] * tz,
          TZ = M_[2] * tx + M_[6] * ty + M_[10] * tz;
        const tl = Math.hypot(TX, TY, TZ) || 1;
        dst[o + 8] = TX / tl;
        dst[o + 9] = TY / tl;
        dst[o + 10] = TZ / tl;
        dst[o + 11] = fl ? -src[s + 11] : src[s + 11];
        dst[o + 12] = src[s + 12];
        dst[o + 13] = src[s + 13];
        dst[o + 14] = src[s + 14];
        dst[o + 15] = src[s + 15] * sc;
      }
    }
    const fl = M_ ? det3(M_) < 0 : false;
    for (let k = 0; k < g.ni; k += 3) {
      this.i[this.ni++] = g.i[k] + base;
      if (fl) {
        this.i[this.ni++] = g.i[k + 2] + base;
        this.i[this.ni++] = g.i[k + 1] + base;
      } else {
        this.i[this.ni++] = g.i[k + 1] + base;
        this.i[this.ni++] = g.i[k + 2] + base;
      }
    }
    this.nv += g.nv;
    return this;
  }
  build() {
    const vertices = this.v.slice(0, this.nv * VS);
    repairTangents(vertices, this.i.subarray(0, this.ni));
    let indices;
    if (this.nv > 65535) indices = this.i.slice(0, this.ni);
    else {
      indices = new Uint16Array(this.ni);
      for (let k = 0; k < this.ni; k++) indices[k] = this.i[k];
    }
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < this.nv; k++)
      for (let a = 0; a < 3; a++) {
        const x = vertices[k * VS + a];
        if (x < min[a]) min[a] = x;
        if (x > max[a]) max[a] = x;
      }
    if (!this.nv) {
      min.fill(0);
      max.fill(0);
    }
    return { vertices, indices, indexCount: this.ni, bounds: { min, max } };
  }
}

//
//
export function repairTangents(v, idx) {
  const n = v.length / VS;
  const tan = new Float32Array(n * 3),
    bit = new Float32Array(n * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * VS,
      b = idx[i + 1] * VS,
      c = idx[i + 2] * VS;
    const e1x = v[b] - v[a],
      e1y = v[b + 1] - v[a + 1],
      e1z = v[b + 2] - v[a + 2];
    const e2x = v[c] - v[a],
      e2y = v[c + 1] - v[a + 1],
      e2z = v[c + 2] - v[a + 2];
    const du1 = v[b + 6] - v[a + 6],
      dv1 = v[b + 7] - v[a + 7],
      du2 = v[c + 6] - v[a + 6],
      dv2 = v[c + 7] - v[a + 7];
    const r = du1 * dv2 - du2 * dv1;
    if (Math.abs(r) < 1e-10) continue;
    const f = 1 / r;
    const tx = (e1x * dv2 - e2x * dv1) * f,
      ty = (e1y * dv2 - e2y * dv1) * f,
      tz = (e1z * dv2 - e2z * dv1) * f;
    const bx = (e2x * du1 - e1x * du2) * f,
      by = (e2y * du1 - e1y * du2) * f,
      bz = (e2z * du1 - e1z * du2) * f;
    for (let k = 0; k < 3; k++) {
      const j = idx[i + k] * 3;
      tan[j] += tx;
      tan[j + 1] += ty;
      tan[j + 2] += tz;
      bit[j] += bx;
      bit[j + 1] += by;
      bit[j + 2] += bz;
    }
  }
  for (let k = 0; k < n; k++) {
    const o = k * VS,
      j = k * 3;
    const nx = v[o + 3],
      ny = v[o + 4],
      nz = v[o + 5];
    let tx = tan[j],
      ty = tan[j + 1],
      tz = tan[j + 2];
    const d = nx * tx + ny * ty + nz * tz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    const l = Math.hypot(tx, ty, tz);
    if (l < 1e-6) continue;
    tx /= l;
    ty /= l;
    tz /= l;
    const cx = ny * tz - nz * ty,
      cy = nz * tx - nx * tz,
      cz = nx * ty - ny * tx;
    v[o + 8] = tx;
    v[o + 9] = ty;
    v[o + 10] = tz;
    v[o + 11] = cx * bit[j] + cy * bit[j + 1] + cz * bit[j + 2] < 0 ? -1 : 1;
  }
}

//
//
export function poly(g, pts, n, uvAxes) {
  const t = uvAxes ? uvAxes[0] : perp(n);
  const b = uvAxes ? uvAxes[1] : cross(n, t);
  const tw = dot(cross(n, t), b) < 0 ? -1 : 1;
  const base = g.nv;
  for (const p of pts) g.vert(p[0], p[1], p[2], n[0], n[1], n[2], dot(p, t), dot(p, b), t[0], t[1], t[2], tw);
  for (let k = 1; k < pts.length - 1; k++) g.tri(base, base + k, base + k + 1);
}

//
export function quadN(g, a, b, c, d, hint, wear = -1) {
  let n = norm(cross(sub(c, a), sub(d, b)));
  if (hint && dot(n, hint) < 0) n = neg(n);
  const t = norm(sub(b, a));
  const bt = cross(n, t);
  const base = g.nv;
  for (const p of [a, b, c, d])
    g.vert(p[0], p[1], p[2], n[0], n[1], n[2], dot(p, t), dot(p, bt), t[0], t[1], t[2], 1, wear);
  g.quad(base, base + 1, base + 2, base + 3);
}

//
//
const matScale = (m) =>
  (Math.hypot(m[0], m[1], m[2]) + Math.hypot(m[4], m[5], m[6]) + Math.hypot(m[8], m[9], m[10])) / 3;
export function sized(g, w, fn) {
  const prev = g.flags;
  const sc = g.m ? matScale(g.m) : 1;
  g.flags = Math.max(Math.abs(w) * sc, 0.01);
  const r = fn();
  g.flags = prev;
  return r;
}
const midDim = (a, b, c) => {
  a = Math.abs(a);
  b = Math.abs(b);
  c = Math.abs(c);
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
};

//
export function box(g, sx, sy, sz, c = [0, 0, 0], skip = 0) {
  return sized(g, midDim(sx, sy, sz), () => box_(g, sx, sy, sz, c, skip));
}
function box_(g, sx, sy, sz, c = [0, 0, 0], skip = 0) {
  const hx = sx / 2,
    hy = sy / 2,
    hz = sz / 2;
  const F = [
    [1, [1, 0, 0], [0, 0, -1], [0, 1, 0], hx, hz, hy],
    [2, [-1, 0, 0], [0, 0, 1], [0, 1, 0], hx, hz, hy],
    [4, [0, 1, 0], [1, 0, 0], [0, 0, -1], hy, hx, hz],
    [8, [0, -1, 0], [1, 0, 0], [0, 0, 1], hy, hx, hz],
    [16, [0, 0, 1], [1, 0, 0], [0, 1, 0], hz, hx, hy],
    [32, [0, 0, -1], [-1, 0, 0], [0, 1, 0], hz, hx, hy],
  ];
  for (const [bit, n, u, v, hn, hu, hv] of F) {
    if (skip & bit) continue;
    const base = g.nv;
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const px = c[0] + n[0] * hn + u[0] * hu * a + v[0] * hv * b;
      const py = c[1] + n[1] * hn + u[1] * hu * a + v[1] * hv * b;
      const pz = c[2] + n[2] * hn + u[2] * hu * a + v[2] * hv * b;
      g.vert(px, py, pz, n[0], n[1], n[2], hu * a, hv * b, u[0], u[1], u[2], 1);
    }
    g.quad(base, base + 1, base + 2, base + 3);
  }
  return g;
}

//
//
export function cbox(g, sx, sy, sz, ch = 0.03, c = [0, 0, 0]) {
  return sized(g, midDim(sx, sy, sz), () => cbox_(g, sx, sy, sz, ch, c));
}
function cbox_(g, sx, sy, sz, ch = 0.03, c = [0, 0, 0]) {
  if (ch <= 0) return box(g, sx, sy, sz, c);
  const h = [sx / 2, sy / 2, sz / 2];
  const k = Math.min(ch, h[0] * 0.45, h[1] * 0.45, h[2] * 0.45);
  const i = [h[0] - k, h[1] - k, h[2] - k];
  const P = (x, y, z) => [x + c[0], y + c[1], z + c[2]];
  //
  for (let ax = 0; ax < 3; ax++)
    for (const s of [-1, 1]) {
      const n = [0, 0, 0];
      n[ax] = s;
      const ua = (ax + 1) % 3,
        va = (ax + 2) % 3;
      //
      let U = ua,
        V = va;
      if (ax === 1) {
        U = 0;
        V = 2;
      } else if (ax === 0) {
        U = 2;
        V = 1;
      } else {
        U = 0;
        V = 1;
      }
      const u = [0, 0, 0];
      u[U] = 1;
      const base = g.nv;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const p = [0, 0, 0];
        p[ax] = s * h[ax];
        p[U] = a * i[U];
        p[V] = b * i[V];
        const q = P(p[0], p[1], p[2]);
        g.vert(q[0], q[1], q[2], n[0], n[1], n[2], p[U], p[V], u[0], u[1], u[2], 1);
      }
      g.quad(base, base + 1, base + 2, base + 3);
    }
  //
  const r2 = Math.SQRT1_2;
  for (let ax = 0; ax < 3; ax++) {
    const A = (ax + 1) % 3,
      B = (ax + 2) % 3;
    for (const sa of [-1, 1])
      for (const sb of [-1, 1]) {
        const n = [0, 0, 0];
        n[A] = sa * r2;
        n[B] = sb * r2;
        const t = [0, 0, 0];
        t[ax] = 1;
        const base = g.nv;
        const mk = (e, side) => {
          const p = [0, 0, 0];
          p[ax] = e * i[ax];
          if (side === 0) {
            p[A] = sa * h[A];
            p[B] = sb * i[B];
          } else {
            p[A] = sa * i[A];
            p[B] = sb * h[B];
          }
          const q = P(p[0], p[1], p[2]);
          g.vert(q[0], q[1], q[2], n[0], n[1], n[2], p[ax], side * k * 1.414, t[0], t[1], t[2], 1, 0.8);
        };
        mk(-1, 0);
        mk(1, 0);
        mk(1, 1);
        mk(-1, 1);
        g.quad(base, base + 1, base + 2, base + 3);
      }
  }
  //
  const r3 = 1 / Math.sqrt(3);
  for (const sx_ of [-1, 1])
    for (const sy_ of [-1, 1])
      for (const sz_ of [-1, 1]) {
        const n = [sx_ * r3, sy_ * r3, sz_ * r3];
        const a = P(sx_ * h[0], sy_ * i[1], sz_ * i[2]),
          b = P(sx_ * i[0], sy_ * h[1], sz_ * i[2]),
          cc = P(sx_ * i[0], sy_ * i[1], sz_ * h[2]);
        const base = g.nv;
        g.vert(a[0], a[1], a[2], n[0], n[1], n[2], 0, 0, 1, 0, 0, 1, 0.8);
        g.vert(b[0], b[1], b[2], n[0], n[1], n[2], k, 0, 1, 0, 0, 1, 0.8);
        g.vert(cc[0], cc[1], cc[2], n[0], n[1], n[2], 0, k, 1, 0, 0, 1, 0.8);
        g.tri(base, base + 1, base + 2);
      }
  return g;
}

//
export function rbox(g, sx, sy, sz, bev = 0.05, segs = 2, c = [0, 0, 0]) {
  return sized(g, midDim(sx, sy, sz), () => rbox_(g, sx, sy, sz, bev, segs, c));
}
function rbox_(g, sx, sy, sz, bev = 0.05, segs = 2, c = [0, 0, 0]) {
  const h = [sx / 2, sy / 2, sz / 2];
  const b = Math.min(bev, h[0] * 0.49, h[1] * 0.49, h[2] * 0.49);
  const faces = [
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, -1],
      [-1, 0, 0],
      [0, 1, 0],
    ],
  ];
  const axisOf = (v) => (v[0] !== 0 ? 0 : v[1] !== 0 ? 1 : 2);
  const ticks = (hh) => {
    const arr = [];
    for (let s = segs; s >= 1; s--) arr.push([-(hh - b) - b * Math.tan(((s / segs) * Math.PI) / 4), s / segs]);
    arr.push([-(hh - b), 0]);
    arr.push([hh - b, 0]);
    for (let s = 1; s <= segs; s++) arr.push([hh - b + b * Math.tan(((s / segs) * Math.PI) / 4), s / segs]);
    return arr;
  };
  for (const [n, u, v] of faces) {
    const hn = h[axisOf(n)],
      hu = h[axisOf(u)],
      hv = h[axisOf(v)];
    const tu = ticks(hu),
      tv = ticks(hv);
    const iu = hu - b,
      iv = hv - b,
      inn = hn - b;
    const base = g.nv;
    for (let r = 0; r < tv.length; r++)
      for (let q = 0; q < tu.length; q++) {
        const pu = tu[q][0],
          pv = tv[r][0];
        const cu = clamp(pu, -iu, iu),
          cv = clamp(pv, -iv, iv);
        let du = pu - cu,
          dv = pv - cv,
          dn = hn - inn;
        const dl = Math.hypot(du, dv, dn) || 1;
        du /= dl;
        dv /= dl;
        dn /= dl;
        const lu = cu + du * b,
          lv = cv + dv * b,
          ln = inn + dn * b;
        const p = [0, 1, 2].map((k) => c[k] + u[k] * lu + v[k] * lv + n[k] * ln);
        const nn = [0, 1, 2].map((k) => u[k] * du + v[k] * dv + n[k] * dn);
        g.vert(p[0], p[1], p[2], nn[0], nn[1], nn[2], pu, pv, u[0], u[1], u[2], 1, Math.max(tu[q][1], tv[r][1]) * 0.7);
      }
    const W = tu.length;
    for (let r = 0; r < tv.length - 1; r++)
      for (let q = 0; q < W - 1; q++) {
        const a = base + r * W + q;
        g.quad(a, a + 1, a + W + 1, a + W);
      }
  }
  return g;
}

//
//
//
function latheWidth(p) {
  let r = 0,
    l = 0;
  for (let i = 0; i < p.length; i++) {
    r = Math.max(r, p[i][0]);
    if (i) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  }
  return Math.min(2 * r, l);
}
export function lathe(g, profile, segs = 24, opts = {}) {
  return sized(g, latheWidth(profile), () => lathe_(g, profile, segs, opts));
}
function lathe_(g, profile, segs = 24, opts = {}) {
  const { crease = 0.6, a0 = 0, a1 = TAU, inward = false, vOff = 0, vScale = 1, uScale = 1 } = opts;
  const n = profile.length;
  if (n < 2) return g;
  const segN = [];
  for (let i = 0; i < n - 1; i++) {
    const dr = profile[i + 1][0] - profile[i][0],
      dy = profile[i + 1][1] - profile[i][1];
    const l = Math.hypot(dr, dy) || 1;
    segN.push([dy / l, -dr / l]);
  }
  const vAcc = [0];
  for (let i = 1; i < n; i++)
    vAcc.push(vAcc[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  let rRef = opts.rRef ?? 0;
  if (!rRef) for (const p of profile) rRef = Math.max(rRef, p[0]);
  const sm = (a, b) => a && b && Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)) < crease;
  const sgn = inward ? -1 : 1;
  const cs = [],
    sn = [];
  for (let s = 0; s <= segs; s++) {
    const th = a0 + ((a1 - a0) * s) / segs;
    cs.push(Math.cos(th));
    sn.push(Math.sin(th));
  }
  for (let i = 0; i < n - 1; i++) {
    const nA = segN[i],
      nP = segN[i - 1],
      nN = segN[i + 1];
    const pa = profile[i],
      pb = profile[i + 1];
    if (pa[0] < 1e-6 && pb[0] < 1e-6) continue;
    if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) < 1e-7) continue;
    let na = nA,
      nb = nA,
      wa = 0,
      wb = 0;
    if (sm(nP, nA)) {
      const x = nP[0] + nA[0],
        y = nP[1] + nA[1],
        l = Math.hypot(x, y);
      na = [x / l, y / l];
    } else if (nP) wa = 0.6;
    if (sm(nN, nA)) {
      const x = nN[0] + nA[0],
        y = nN[1] + nA[1],
        l = Math.hypot(x, y);
      nb = [x / l, y / l];
    } else if (nN) wb = 0.6;
    if (pa[2] !== undefined) wa = pa[2];
    const base = g.nv;
    for (let s = 0; s <= segs; s++) {
      const c = cs[s],
        si = sn[s];
      const u = (a0 + ((a1 - a0) * s) / segs) * rRef * uScale;
      g.vert(
        pa[0] * c,
        pa[1],
        pa[0] * si,
        na[0] * c * sgn,
        na[1] * sgn,
        na[0] * si * sgn,
        u,
        vAcc[i] * vScale + vOff,
        -si,
        0,
        c,
        sgn,
        wa,
      );
      g.vert(
        pb[0] * c,
        pb[1],
        pb[0] * si,
        nb[0] * c * sgn,
        nb[1] * sgn,
        nb[0] * si * sgn,
        u,
        vAcc[i + 1] * vScale + vOff,
        -si,
        0,
        c,
        sgn,
        wb,
      );
    }
    for (let s = 0; s < segs; s++) {
      const a = base + s * 2;
      g.quad(a, a + 1, a + 3, a + 2);
    }
  }
  return g;
}

//
export function cyl(g, r, y0, y1, segs = 16, o = {}) {
  const { ch = 0, caps = true, r1 = r, capTop = caps, capBot = caps } = o;
  if (ch > 0) {
    const c = Math.min(ch, r * 0.4, r1 * 0.4, (y1 - y0) * 0.3);
    const prof = [];
    if (capBot) prof.push([0, y0]);
    prof.push([r - c, y0], [r, y0 + c], [r1, y1 - c], [r1 - c, y1]);
    if (capTop) prof.push([0, y1]);
    return lathe(g, prof, segs, { crease: 0.5 });
  }
  const prof = [];
  if (capBot) prof.push([0, y0]);
  prof.push([r, y0], [r1, y1]);
  if (capTop) prof.push([0, y1]);
  return lathe(g, prof, segs, { crease: 0.5 });
}

export function sphere(g, r, segs = 24, rings = 12, c = [0, 0, 0], sy = 1) {
  const prof = [];
  for (let i = 0; i <= rings; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / rings;
    prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy]);
  }
  prof[0][0] = 0;
  prof[rings][0] = 0;
  return g.with(T(c[0], c[1], c[2]), () => lathe(g, prof, segs, { crease: 1.2 }));
}

//
export function torus(g, R, r, segs = 48, sides = 10, a0 = 0, a1 = TAU) {
  const prof = [];
  for (let k = 0; k <= sides; k++) {
    const a = -Math.PI / 2 + (TAU * k) / sides;
    prof.push([R + r * Math.cos(a), r * Math.sin(a)]);
  }
  //
  return lathe(g, prof, segs, { crease: 1.2, a0, a1, rRef: R });
}

//
//
export function pathFrames(path, up, closed = false) {
  const n = path.length,
    T_ = [],
    N_ = [],
    B_ = [];
  for (let i = 0; i < n; i++) {
    let a, b;
    if (closed) {
      a = path[(i - 1 + n) % n];
      b = path[(i + 1) % n];
    } else {
      a = path[Math.max(0, i - 1)];
      b = path[Math.min(n - 1, i + 1)];
    }
    T_.push(norm(sub(b, a)));
  }
  let N = up ? sub(up, mul(T_[0], dot(up, T_[0]))) : perp(T_[0]);
  if (len(N) < 1e-5) N = perp(T_[0]);
  N = norm(N);
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const t0 = T_[i - 1],
        t1 = T_[i];
      const ax = cross(t0, t1),
        s = len(ax);
      if (s > 1e-7) {
        const ang = Math.atan2(s, dot(t0, t1));
        N = xfD(rotAxis(mul(ax, 1 / s), ang), N);
      }
      N = norm(sub(N, mul(t1, dot(N, t1))));
    }
    N_.push(N);
    B_.push(cross(T_[i], N));
  }
  return { T: T_, N: N_, B: B_ };
}

//
export function tube(g, path, r, sides = 8, o = {}) {
  return sized(g, 2 * (typeof r === 'function' ? r(0.5, 0) : r), () => tube_(g, path, r, sides, o));
}
function tube_(g, path, r, sides = 8, o = {}) {
  const { caps = false, closed = false, up = null, twist = 0 } = o;
  const n = path.length;
  if (n < 2) return g;
  const F = pathFrames(path, up, closed);
  const rf = typeof r === 'function' ? r : () => r;
  const rows = closed ? n + 1 : n;
  const base = g.nv;
  let acc = 0;
  const r0 = rf(0, 0);
  for (let i = 0; i < rows; i++) {
    const ii = i % n;
    if (i > 0) acc += dist(path[(i - 1) % n], path[ii]);
    const rr = rf(i / (rows - 1), acc);
    const N = F.N[ii],
      B = F.B[ii],
      p = path[ii];
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * TAU + twist;
      const c = Math.cos(a),
        s = Math.sin(a);
      const nx = N[0] * c + B[0] * s,
        ny = N[1] * c + B[1] * s,
        nz = N[2] * c + B[2] * s;
      g.vert(
        p[0] + nx * rr,
        p[1] + ny * rr,
        p[2] + nz * rr,
        nx,
        ny,
        nz,
        (k / sides) * TAU * r0,
        acc,
        -N[0] * s + B[0] * c,
        -N[1] * s + B[1] * c,
        -N[2] * s + B[2] * c,
        1,
      );
    }
  }
  const W = sides + 1;
  for (let i = 0; i < rows - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * W + k;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
  if (caps && !closed) {
    for (const e of [0, 1]) {
      const ii = e ? n - 1 : 0;
      const t = e ? F.T[ii] : neg(F.T[ii]);
      const rr = rf(e, e ? acc : 0);
      const pts = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU + twist,
          c = Math.cos(a),
          s = Math.sin(a);
        pts.push(add(path[ii], add(mul(F.N[ii], c * rr), mul(F.B[ii], s * rr))));
      }
      poly(g, pts, t);
    }
  }
  return g;
}

//
export function rod(g, a, b, r, sides = 8, caps = false) {
  return tube(g, [a, b], r, sides, { caps });
}

//
//
function extrudeWidth(p, a, b) {
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (const q of p) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    y0 = Math.min(y0, q[1]);
    y1 = Math.max(y1, q[1]);
  }
  return midDim(x1 - x0, y1 - y0, dist(a, b));
}
export function extrude(g, prof, a, b, o = {}) {
  return sized(g, extrudeWidth(prof, a, b), () => extrude_(g, prof, a, b, o));
}
function extrude_(g, prof, a, b, o = {}) {
  const { up = Y, caps = true, smoothAng = 0.5, scaleB = 1 } = o;
  const d = sub(b, a),
    L = len(d);
  if (L < 1e-6) return g;
  const t = mul(d, 1 / L);
  let x = cross(up, t);
  if (len(x) < 1e-5) x = cross(Math.abs(t[2]) < 0.9 ? Z : X, t);
  x = norm(x);
  const y = cross(t, x);
  //
  let area = 0;
  for (let k = 0; k < prof.length; k++) {
    const p = prof[k],
      q = prof[(k + 1) % prof.length];
    area += p[0] * q[1] - q[0] * p[1];
  }
  const P = area < 0 ? prof.slice().reverse() : prof;
  const np = P.length;
  const en = [];
  for (let k = 0; k < np; k++) {
    const p = P[k],
      q = P[(k + 1) % np];
    const ex = q[0] - p[0],
      ey = q[1] - p[1],
      l = Math.hypot(ex, ey) || 1;
    en.push([ey / l, -ex / l]);
  }
  const W = (p, s, along) => [
    a[0] + t[0] * along + (x[0] * p[0] + y[0] * p[1]) * s,
    a[1] + t[1] * along + (x[1] * p[0] + y[1] * p[1]) * s,
    a[2] + t[2] * along + (x[2] * p[0] + y[2] * p[1]) * s,
  ];
  const WN = (n2) => [x[0] * n2[0] + y[0] * n2[1], x[1] * n2[0] + y[1] * n2[1], x[2] * n2[0] + y[2] * n2[1]];
  let acc = 0;
  for (let k = 0; k < np; k++) {
    const p = P[k],
      q = P[(k + 1) % np];
    const el = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (el < 1e-7) continue;
    const n0 = en[k],
      nPrev = en[(k - 1 + np) % np],
      nNext = en[(k + 1) % np];
    let na = n0,
      nb = n0;
    if (dot([nPrev[0], nPrev[1], 0], [n0[0], n0[1], 0]) > Math.cos(smoothAng)) {
      const s = [nPrev[0] + n0[0], nPrev[1] + n0[1]],
        l = Math.hypot(s[0], s[1]);
      na = [s[0] / l, s[1] / l];
    }
    if (dot([nNext[0], nNext[1], 0], [n0[0], n0[1], 0]) > Math.cos(smoothAng)) {
      const s = [nNext[0] + n0[0], nNext[1] + n0[1]],
        l = Math.hypot(s[0], s[1]);
      nb = [s[0] / l, s[1] / l];
    }
    const A = WN(na),
      B = WN(nb);
    const base = g.nv;
    const p0 = W(p, 1, 0),
      p1 = W(q, 1, 0),
      p2 = W(q, scaleB, L),
      p3 = W(p, scaleB, L);
    //
    const ew = el < 0.12 && np === 8 ? 0.6 : 0; //
    const eu = norm(sub(p1, p0));
    g.vert(p0[0], p0[1], p0[2], A[0], A[1], A[2], acc, 0, eu[0], eu[1], eu[2], 1, ew);
    g.vert(p1[0], p1[1], p1[2], B[0], B[1], B[2], acc + el, 0, eu[0], eu[1], eu[2], 1, ew);
    g.vert(p2[0], p2[1], p2[2], B[0], B[1], B[2], acc + el, L, eu[0], eu[1], eu[2], 1, ew);
    g.vert(p3[0], p3[1], p3[2], A[0], A[1], A[2], acc, L, eu[0], eu[1], eu[2], 1, ew);
    g.quad(base, base + 1, base + 2, base + 3);
    acc += el;
  }
  if (caps) {
    const tris = triangulate(P);
    for (const e of [0, 1]) {
      const n = e ? t : neg(t);
      const base = g.nv;
      for (const p of P) {
        const w = W(p, e ? scaleB : 1, e ? L : 0);
        g.vert(w[0], w[1], w[2], n[0], n[1], n[2], p[0], p[1], x[0], x[1], x[2]);
      }
      for (let k = 0; k < tris.length; k += 3) g.tri(base + tris[k], base + tris[k + 1], base + tris[k + 2]);
    }
  }
  return g;
}

//
export function triangulate(P) {
  const n = P.length,
    idx = [...Array(n).keys()],
    out = [];
  if (n < 3) return out;
  let guard = 0;
  while (idx.length > 3 && guard++ < 1000) {
    let clipped = false;
    for (let k = 0; k < idx.length; k++) {
      const i0 = idx[(k - 1 + idx.length) % idx.length],
        i1 = idx[k],
        i2 = idx[(k + 1) % idx.length];
      const a = P[i0],
        b = P[i1],
        c = P[i2];
      const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cr <= 1e-12) continue;
      let inside = false;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        if (ptInTri(P[j], a, b, c)) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push(i0, i1, i2);
      idx.splice(k, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
function ptInTri(p, a, b, c) {
  const d1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const d2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0]);
  const d3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
  return d1 > 0 && d2 > 0 && d3 > 0;
}

//
export const profRect = (w, h, ch = 0) => {
  const x = w / 2,
    y = h / 2;
  if (ch <= 0)
    return [
      [-x, -y],
      [x, -y],
      [x, y],
      [-x, y],
    ];
  const c = Math.min(ch, x * 0.45, y * 0.45);
  return [
    [-x + c, -y],
    [x - c, -y],
    [x, -y + c],
    [x, y - c],
    [x - c, y],
    [-x + c, y],
    [-x, y - c],
    [-x, -y + c],
  ];
};
export const profI = (w, h, tf, tw) => {
  const x = w / 2,
    y = h / 2,
    t = tw / 2;
  return [
    [-x, -y],
    [x, -y],
    [x, -y + tf],
    [t, -y + tf],
    [t, y - tf],
    [x, y - tf],
    [x, y],
    [-x, y],
    [-x, y - tf],
    [-t, y - tf],
    [-t, -y + tf],
    [-x, -y + tf],
  ];
};
export const profC = (w, h, t) => {
  const x = w / 2,
    y = h / 2;
  return [
    [-x, -y],
    [x, -y],
    [x, -y + t],
    [-x + t, -y + t],
    [-x + t, y - t],
    [x, y - t],
    [x, y],
    [-x, y],
  ];
};
export const profL = (w, h, t) => [
  [0, 0],
  [w, 0],
  [w, t],
  [t, t],
  [t, h],
  [0, h],
];
export const profT = (w, h, tf, tw) => {
  const x = w / 2,
    t = tw / 2;
  return [
    [-t, 0],
    [t, 0],
    [t, h - tf],
    [x, h - tf],
    [x, h],
    [-x, h],
    [-x, h - tf],
    [-t, h - tf],
  ];
};
export const profHat = (w, h, t, f) => {
  //
  const x = w / 2;
  return [
    [-x - f, 0],
    [-x, 0],
    [-x + t, h - t],
    [x - t, h - t],
    [x, 0],
    [x + f, 0],
    [x + f, t],
    [x + t * 0.2, t],
    [x - t * 0.8, h],
    [-x + t * 0.8, h],
    [-x - t * 0.2, t],
    [-x - f, t],
  ];
};

//
export function beam(g, a, b, w, h, ch = 0.02, up = Y, caps = true) {
  return extrude(g, profRect(w, h, ch), a, b, { up, caps, smoothAng: 0.1 });
}

//
//
export function patch(g, nu, nv, fn, o = {}) {
  const base = g.nv;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = fn(i / nu, j / nv, i, j);
      g.vert(
        q[0],
        q[1],
        q[2],
        q[3],
        q[4],
        q[5],
        q[6],
        q[7],
        q[8] ?? 1,
        q[9] ?? 0,
        q[10] ?? 0,
        q[11] ?? 1,
        q[12] ?? -1,
        q[13] ?? -1,
      );
    }
  const W = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (o.skip && o.skip(i, j)) continue;
      const a = base + j * W + i;
      g.quad(a, a + 1, a + W + 1, a + W);
    }
  return base;
}

//
//
export function filletPath(pts, r, segs = 4) {
  if (pts.length < 3) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1],
      b = pts[i],
      c = pts[i + 1];
    const da = sub(a, b),
      dc = sub(c, b);
    const la = len(da),
      lc = len(dc);
    const ua = mul(da, 1 / la),
      uc = mul(dc, 1 / lc);
    const cosA = clamp(dot(ua, uc), -1, 1);
    const ang = Math.acos(cosA);
    if (ang > Math.PI - 1e-3 || ang < 1e-3) {
      out.push(b);
      continue;
    }
    const rr = Math.min(r, la * 0.45 * Math.tan(ang / 2), lc * 0.45 * Math.tan(ang / 2));
    const tdist = rr / Math.tan(ang / 2);
    const p0 = madd(b, ua, tdist),
      p1 = madd(b, uc, tdist);
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      //
      const q0 = lerp3(p0, b, t),
        q1 = lerp3(b, p1, t);
      out.push(lerp3(q0, q1, t));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

//
export function sagPath(a, b, sag, n = 10, dir = [0, -1, 0]) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(madd(lerp3(a, b, t), dir, sag * 4 * t * (1 - t)));
  }
  return out;
}

export function bezier(p0, p1, p2, p3, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    out.push(
      [0, 1, 2].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]),
    );
  }
  return out;
}

//
//
export function superellipse(a, b, n, th) {
  const c = Math.cos(th),
    s = Math.sin(th);
  const e = 2 / n;
  const z = a * Math.sign(c) * Math.pow(Math.abs(c), e);
  const y = b * Math.sign(s) * Math.pow(Math.abs(s), e);
  //
  let gz = (n / a) * Math.pow(Math.abs(z / a), n - 1) * Math.sign(z);
  let gy = (n / b) * Math.pow(Math.abs(y / b), n - 1) * Math.sign(y);
  const l = Math.hypot(gz, gy) || 1;
  return { z, y, nz: gz / l, ny: gy / l };
}

//
export function arcTable(fn, N = 720) {
  const pts = [];
  let acc = 0;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * TAU;
    const p = fn(th);
    if (i > 0) acc += Math.hypot(p.z - pts[i - 1].z, p.y - pts[i - 1].y);
    pts.push({ ...p, th, s: acc });
  }
  return { pts, length: acc };
}
