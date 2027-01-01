//
//

export const VSTRIDE = 48; //
//
export const VLAYOUT = {
  arrayStride: VSTRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'snorm16x4' },
    { shaderLocation: 2, offset: 20, format: 'float32x2' },
    { shaderLocation: 3, offset: 28, format: 'unorm8x4' },
    { shaderLocation: 4, offset: 32, format: 'uint8x4' },
    { shaderLocation: 5, offset: 36, format: 'uint16x2' },
    { shaderLocation: 6, offset: 40, format: 'float32x2' },
  ],
};

const TAU = Math.PI * 2;

//
export const v3 = (x, y, z) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

//
export const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
export function xfMul(a, b) {
  const o = new Array(12);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 3],
      b1 = b[c * 3 + 1],
      b2 = b[c * 3 + 2];
    o[c * 3] = a[0] * b0 + a[3] * b1 + a[6] * b2 + (c === 3 ? a[9] : 0);
    o[c * 3 + 1] = a[1] * b0 + a[4] * b1 + a[7] * b2 + (c === 3 ? a[10] : 0);
    o[c * 3 + 2] = a[2] * b0 + a[5] * b1 + a[8] * b2 + (c === 3 ? a[11] : 0);
  }
  return o;
}
export const xfT = (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
export const xfS = (x, y = x, z = x) => [x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0];
export function xfRX(a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0];
}
export function xfRY(a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0];
}
export function xfRZ(a) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0];
}
export const xfBasis = (X, Y, Z, t = [0, 0, 0]) => [
  X[0],
  X[1],
  X[2],
  Y[0],
  Y[1],
  Y[2],
  Z[0],
  Z[1],
  Z[2],
  t[0],
  t[1],
  t[2],
];
//
export function xfAlongY(dir, t = [0, 0, 0], hint) {
  const Y = norm(dir);
  let h = hint || (Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  let X = cross(Y, h);
  if (len(X) < 1e-6) X = cross(Y, [0, 0, 1]);
  X = norm(X);
  const Z = cross(X, Y);
  return xfBasis(X, Y, Z, t);
}
//
export function xfAlongX(dir, t = [0, 0, 0], up = [0, 1, 0]) {
  const X = norm(dir);
  let Z = cross(X, up);
  if (len(Z) < 1e-6) Z = cross(X, [0, 0, 1]);
  if (len(Z) < 1e-6) Z = cross(X, [1, 0, 0]);
  Z = norm(Z);
  const Y = cross(Z, X);
  return xfBasis(X, Y, Z, t);
}
export const xfPoint = (m, p) => [
  m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
  m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
  m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
];

//
class Grow {
  constructor(T, n) {
    this.T = T;
    this.a = new T(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new this.T(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a);
      this.a = b;
    }
  }
}

//
const PAINT_TINT = new Set([2, 7, 8]);

export class Geo {
  constructor(lod = 0) {
    this.lod = lod;
    this.cap = 4096;
    this.P = new Float32Array(this.cap * 3);
    this.N = new Float32Array(this.cap * 3);
    this.UV = new Float32Array(this.cap * 2);
    this.C = new Uint8Array(this.cap * 4);
    this.M = new Uint8Array(this.cap * 4);
    this.B = new Uint16Array(this.cap * 2);
    this.E = new Float32Array(this.cap); //
    this.A2 = new Float32Array(this.cap * 2);
    this.nv = 0;
    this.idx = new Grow(Uint32Array, 8192);
    this.xf = I3();
    this.nxf = I3();
    this.flip = false;
    this.stack = [];
    this.mat = [0, 0, 0, 0];
    this.col = [255, 255, 255, 255];
    this.bone = 0;
    this.aux = 0;
    this.wear = 0;
    this.a2 = [0, 0];
    this.seed = 1;
  }
  //
  grow() {
    const nc = this.cap * 2;
    const g = (a, k) => {
      const b = new a.constructor(nc * k);
      b.set(a);
      return b;
    };
    this.P = g(this.P, 3);
    this.N = g(this.N, 3);
    this.UV = g(this.UV, 2);
    this.C = g(this.C, 4);
    this.M = g(this.M, 4);
    this.B = g(this.B, 2);
    this.E = g(this.E, 1);
    this.A2 = g(this.A2, 2);
    this.cap = nc;
  }
  /*                                           */
  m(id, sub = 0, seed) {
    //
    //
    const wasPaint = PAINT_TINT.has(this.mat[0]),
      isPaint = PAINT_TINT.has(id);
    const fresh = this.nv === this.tintAt; //
    if (wasPaint && !isPaint) {
      if (!fresh) {
        this.paintCol = [this.col[0], this.col[1], this.col[2]];
        this.col[0] = this.col[1] = this.col[2] = 255;
      }
    } else if (!wasPaint && isPaint && !fresh && this.paintCol) {
      [this.col[0], this.col[1], this.col[2]] = this.paintCol;
    }
    this.mat[0] = id;
    this.mat[1] = sub;
    this.mat[3] = seed ?? this.mat[3];
    return this;
  }
  tint(r, g, b) {
    if (Array.isArray(r)) [r, g, b] = r;
    this.tintAt = this.nv;
    this.col[0] = clamp(r, 0, 1) * 255;
    this.col[1] = clamp(g, 0, 1) * 255;
    this.col[2] = clamp(b, 0, 1) * 255;
    if (PAINT_TINT.has(this.mat[0])) this.paintCol = [this.col[0], this.col[1], this.col[2]];
    return this;
  }
  ao(a) {
    this.col[3] = clamp(a, 0, 1) * 255;
    return this;
  }
  setBone(b, aux = 0) {
    this.bone = b;
    this.aux = aux;
    return this;
  }
  /*                                                                                                                */
  loose(name, fn, weight) {
    const k = this.extras ? this.extras.findIndex((e) => e.name === name) : -1,
      v0 = this.nv;
    fn();
    if (k >= 0) (this.looseTags ||= []).push({ k, v0, v1: this.nv, weight });
  }
  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  /*                                                                                                                      */
  has(level) {
    return this.lod <= 2 - level;
  }
  /*                               */
  seg(n, min = 4) {
    const k = this.lod === 0 ? 1 : this.lod === 1 ? this.cullK || 0.55 : this.cullK || 0.32;
    return Math.max(Math.min(min, n), Math.round(n * k));
  }
  push(m) {
    this.stack.push([this.xf, this.nxf, this.flip]);
    this.xf = xfMul(this.xf, m);
    this.updateN();
    return this;
  }
  pop() {
    [this.xf, this.nxf, this.flip] = this.stack.pop();
    return this;
  }
  updateN() {
    const a = this.xf;
    const A = a[4] * a[8] - a[7] * a[5],
      B = -(a[1] * a[8] - a[7] * a[2]),
      C = a[1] * a[5] - a[4] * a[2];
    const det = a[0] * A + a[3] * B + a[6] * C;
    const id = 1 / (det || 1);
    //
    const n = [
      A * id,
      -(a[3] * a[8] - a[6] * a[5]) * id,
      (a[3] * a[7] - a[6] * a[4]) * id,
      B * id,
      (a[0] * a[8] - a[6] * a[2]) * id,
      -(a[0] * a[7] - a[6] * a[1]) * id,
      C * id,
      -(a[0] * a[5] - a[3] * a[2]) * id,
      (a[0] * a[4] - a[3] * a[1]) * id,
    ];
    this.nxf = n;
    this.flip = det < 0;
  }
  at(x, y, z, fn) {
    this.push(xfT(x, y, z));
    fn(this);
    this.pop();
    return this;
  }
  with(m, fn) {
    this.push(m);
    fn(this);
    this.pop();
    return this;
  }
  /*                                                                                      */
  sides(fn) {
    fn(1);
    this.push(xfS(1, 1, -1));
    fn(-1);
    this.pop();
    return this;
  }
  //
  v(p, n, u = 0, w = 0, wear = this.wear) {
    if (this.nv >= this.cap) this.grow();
    const i = this.nv++,
      m = this.xf,
      q = this.nxf;
    const P = this.P,
      N = this.N;
    P[i * 3] = m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9];
    P[i * 3 + 1] = m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10];
    P[i * 3 + 2] = m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11];
    let nx = q[0] * n[0] + q[3] * n[1] + q[6] * n[2],
      ny = q[1] * n[0] + q[4] * n[1] + q[7] * n[2],
      nz = q[2] * n[0] + q[5] * n[1] + q[8] * n[2];
    const l = Math.hypot(nx, ny, nz) || 1;
    N[i * 3] = nx / l;
    N[i * 3 + 1] = ny / l;
    N[i * 3 + 2] = nz / l;
    this.UV[i * 2] = u;
    this.UV[i * 2 + 1] = w;
    this.C.set(this.col, i * 4);
    this.M.set(this.mat, i * 4);
    this.B[i * 2] = this.bone;
    this.B[i * 2 + 1] = this.aux;
    this.E[i] = wear;
    this.A2[i * 2] = this.a2[0];
    this.A2[i * 2 + 1] = this.a2[1];
    return i;
  }
  tri(a, b, c) {
    const P = this.P,
      N = this.N;
    const ax = P[a * 3],
      ay = P[a * 3 + 1],
      az = P[a * 3 + 2];
    const e1x = P[b * 3] - ax,
      e1y = P[b * 3 + 1] - ay,
      e1z = P[b * 3 + 2] - az;
    const e2x = P[c * 3] - ax,
      e2y = P[c * 3 + 1] - ay,
      e2z = P[c * 3 + 2] - az;
    const gx = e1y * e2z - e1z * e2y,
      gy = e1z * e2x - e1x * e2z,
      gz = e1x * e2y - e1y * e2x;
    if (gx * gx + gy * gy + gz * gz < 1e-16) return;
    const d =
      gx * (N[a * 3] + N[b * 3] + N[c * 3]) +
      gy * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) +
      gz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]);
    const I = this.idx;
    I.need(3);
    if (d >= 0) {
      I.a[I.n++] = a;
      I.a[I.n++] = b;
      I.a[I.n++] = c;
    } else {
      I.a[I.n++] = a;
      I.a[I.n++] = c;
      I.a[I.n++] = b;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  //
  /*                                                                                       */
  face(a, b, c, d, n, uvs) {
    if (!n) n = norm(cross(sub(b, a), sub(d, a)));
    const w = len(sub(b, a)),
      h = len(sub(d, a));
    const t = uvs || [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const i0 = this.v(a, n, t[0][0], t[0][1]),
      i1 = this.v(b, n, t[1][0], t[1][1]),
      i2 = this.v(c, n, t[2][0], t[2][1]),
      i3 = this.v(d, n, t[3][0], t[3][1]);
    this.quad(i0, i1, i2, i3);
  }
  /*                                                                                    */
  panel(a, b, c, d, n, maxEdge = 0.4, uvf) {
    if (!n) n = norm(cross(sub(b, a), sub(d, a)));
    const lu = len(sub(b, a)),
      lv = len(sub(d, a));
    const me = this.lod === 0 ? maxEdge : maxEdge * 2.5;
    const nu = Math.max(1, Math.ceil(lu / me)),
      nv = Math.max(1, Math.ceil(lv / me));
    const base = this.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const s = i / nu,
          t = j / nv;
        const p = lerp3(lerp3(a, b, s), lerp3(d, c, s), t);
        const uv = uvf ? uvf(p, s * lu, t * lv) : [s * lu, t * lv];
        this.v(p, n, uv[0], uv[1]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i;
        this.quad(k, k + 1, k + nu + 2, k + nu + 1);
      }
  }
  /* 
                                                                                                
                                                                                      
   */
  box(c, s, b = 0.01, opts = {}) {
    const h = [s[0] / 2, s[1] / 2, s[2] / 2];
    const minH = Math.min(h[0], h[1], h[2]);
    if (this.lod === 2 || (this.lod === 1 && b < 0.012) || b <= 0 || minH < 0.004) b = 0;
    b = Math.min(b, minH * 0.8);
    const skip = opts.skip || '';
    const grain = opts.grain ?? (s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2);
    const sub = opts.sub || 0;
    const wearE = opts.wear ?? 1;
    const P = (x, y, z) => [c[0] + x, c[1] + y, c[2] + z];
    const names = ['x', 'y', 'z'];
    const uvOf = (p, axis) => {
      const ax = [0, 1, 2].filter((k) => k !== axis);
      const u = ax.includes(grain) ? grain : ax[0];
      const w = ax[0] === u ? ax[1] : ax[0];
      return [p[u] + (opts.uvOff || 0), p[w]];
    };
    //
    for (let axis = 0; axis < 3; axis++)
      for (const sg of [-1, 1]) {
        if (skip.includes((sg > 0 ? '+' : '-') + names[axis])) continue;
        const ua = (axis + 1) % 3,
          va = (axis + 2) % 3;
        const n = [0, 0, 0];
        n[axis] = sg;
        const hu = h[ua] - b,
          hv = h[va] - b;
        const nu = sub ? Math.max(1, Math.ceil((2 * hu) / (this.lod ? sub * 2.5 : sub))) : 1;
        const nv = sub ? Math.max(1, Math.ceil((2 * hv) / (this.lod ? sub * 2.5 : sub))) : 1;
        const base = this.nv;
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i <= nu; i++) {
            const p = [0, 0, 0];
            p[axis] = sg * h[axis];
            p[ua] = -hu + (2 * hu * i) / nu;
            p[va] = -hv + (2 * hv * j) / nv;
            const q = P(p[0], p[1], p[2]);
            const uv = uvOf(q, axis);
            this.v(q, n, uv[0], uv[1], b > 0 ? 0 : (opts.flatWear ?? 0));
          }
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const k = base + j * (nu + 1) + i;
            this.quad(k, k + 1, k + nu + 2, k + nu + 1);
          }
      }
    if (b <= 0) return this;
    //
    for (let axis = 0; axis < 3; axis++) {
      const ua = (axis + 1) % 3,
        va = (axis + 2) % 3;
      for (const su of [-1, 1])
        for (const sv of [-1, 1]) {
          if (skip.includes((su > 0 ? '+' : '-') + names[ua]) && skip.includes((sv > 0 ? '+' : '-') + names[va]))
            continue;
          const hl = h[axis] - b;
          const nl = sub ? Math.max(1, Math.ceil((2 * hl) / (this.lod ? sub * 2.5 : sub))) : 1;
          const n1 = [0, 0, 0],
            n2 = [0, 0, 0];
          n1[ua] = su;
          n2[va] = sv;
          const na = norm(add(mul(n1, 0.8), mul(n2, 0.45))),
            nb = norm(add(mul(n1, 0.45), mul(n2, 0.8)));
          const base = this.nv;
          for (let i = 0; i <= nl; i++) {
            const l = -hl + (2 * hl * i) / nl;
            const p1 = [0, 0, 0],
              p2 = [0, 0, 0];
            p1[axis] = l;
            p1[ua] = su * h[ua];
            p1[va] = sv * (h[va] - b);
            p2[axis] = l;
            p2[ua] = su * (h[ua] - b);
            p2[va] = sv * h[va];
            const q1 = P(...p1),
              q2 = P(...p2);
            const uv1 = uvOf(q1, ua),
              uv2 = uvOf(q2, ua);
            this.v(q1, na, uv1[0], uv1[1], wearE);
            this.v(q2, nb, uv2[0], uv2[1], wearE);
          }
          for (let i = 0; i < nl; i++) {
            const k = base + i * 2;
            this.quad(k, k + 1, k + 3, k + 2);
          }
        }
    }
    //
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const n = norm([sx, sy, sz]);
          const a = P(sx * h[0], sy * (h[1] - b), sz * (h[2] - b));
          const bb = P(sx * (h[0] - b), sy * h[1], sz * (h[2] - b));
          const cc = P(sx * (h[0] - b), sy * (h[1] - b), sz * h[2]);
          const i0 = this.v(a, n, a[0], a[1], wearE),
            i1 = this.v(bb, n, bb[0], bb[1], wearE),
            i2 = this.v(cc, n, cc[0], cc[1], wearE);
          this.tri(i0, i1, i2);
        }
    return this;
  }
  /*                           */
  boxMM(a, b, bev = 0.01, opts) {
    return this.box(
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])],
      bev,
      opts,
    );
  }
  /*                                                           */
  beam(a, b, w, h, bev = 0.006, opts = {}) {
    const d = sub(b, a),
      L = len(d);
    if (L < 1e-6) return this;
    const m = xfAlongX(d, lerp3(a, b, 0.5), opts.up || [0, 1, 0]);
    this.push(m);
    this.box([0, 0, 0], [L + (opts.ext || 0) * 2, h, w], bev, { grain: 0, ...opts });
    this.pop();
    return this;
  }
  /* 
                                                                                                              
                                                                                    
                                                                          
   */
  lathe(prof, segs = 24, opts = {}) {
    segs = this.seg(segs, opts.minSeg || 6);
    const a0 = opts.a0 ?? 0,
      a1 = opts.a1 ?? TAU;
    const crease = Math.cos(((opts.crease ?? 40) * Math.PI) / 180);
    const n = prof.length;
    //
    const sn = [];
    for (let k = 0; k < n - 1; k++) {
      const dr = prof[k + 1][0] - prof[k][0],
        dy = prof[k + 1][1] - prof[k][1];
      const l = Math.hypot(dr, dy);
      sn.push(l > 1e-9 ? [dy / l, -dr / l] : null);
    }
    const vacc = [0];
    for (let k = 1; k < n; k++)
      vacc.push(vacc[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
    const rRef = opts.rRef ?? Math.max(...prof.map((p) => p[0]), 0.01);
    const sx = opts.sx ?? 1,
      sz = opts.sz ?? 1;
    const closedA = Math.abs(a1 - a0 - TAU) < 1e-6;
    //
    for (let k = 0; k < n - 1; k++) {
      if (!sn[k]) continue;
      const nAt = (kk, segIdx) => {
        const s0 = sn[segIdx];
        const other = kk === segIdx ? sn[segIdx - 1] : sn[segIdx + 1];
        if (!other || prof[kk][2] === 1) return s0;
        const d = s0[0] * other[0] + s0[1] * other[1];
        if (d < crease) return s0;
        const x = s0[0] + other[0],
          y = s0[1] + other[1],
          l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const nA = nAt(k, k),
        nB = nAt(k + 1, k);
      const wA = prof[k][3] ?? this.wear,
        wB = prof[k + 1][3] ?? this.wear;
      const base = this.nv;
      for (let s = 0; s <= segs; s++) {
        const a = a0 + ((a1 - a0) * s) / segs;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        for (let e = 0; e < 2; e++) {
          const pr = prof[k + e],
            nn = e ? nB : nA;
          const r = pr[0];
          const p = [ca * r * sx, pr[1], -sa * r * sz];
          const nv = [(ca * nn[0]) / sx, nn[1], (-sa * nn[0]) / sz];
          const u = opts.uvAngle ? a : a * rRef;
          this.v(p, nv, opts.swapUV ? vacc[k + e] : u, opts.swapUV ? u : vacc[k + e], e ? wB : wA);
        }
      }
      for (let s = 0; s < segs; s++) {
        const i = base + s * 2;
        this.quad(i, i + 2, i + 3, i + 1);
      }
    }
    if (!closedA && opts.capEnds) {
      //
    }
    return this;
  }
  /*                                             */
  cyl(r, y0, y1, segs = 20, opts = {}) {
    const b = Math.min(opts.b ?? Math.min(0.01, r * 0.15), r * 0.4, (y1 - y0) * 0.3);
    const r1 = opts.r1 ?? r;
    const cb = opts.capBottom !== false && opts.caps !== false,
      ct = opts.capTop !== false && opts.caps !== false;
    const prof = [];
    const bb = this.lod === 2 ? 0 : b;
    if (cb) {
      prof.push([0, y0]);
      if (bb > 0) prof.push([r - bb, y0, 1, 0.6], [r, y0 + bb, 1, 1]);
      else prof.push([r, y0, 1]);
    } else prof.push([r, y0]);
    if (ct) {
      if (bb > 0) prof.push([r1, y1 - bb, 1, 1], [r1 - bb, y1, 1, 0.6]);
      else prof.push([r1, y1, 1]);
      prof.push([0, y1]);
    } else prof.push([r1, y1]);
    return this.lathe(prof, segs, opts);
  }
  /*                              */
  rod(a, b, r, segs = 10, opts = {}) {
    const d = sub(b, a),
      L = len(d);
    if (L < 1e-6) return this;
    this.push(xfAlongY(d, a));
    this.cyl(r, 0, L, segs, { b: 0, ...opts });
    this.pop();
    return this;
  }
  /*                                                   */
  tube(path, r, segs = 8, opts = {}) {
    segs = this.seg(segs, opts.minSeg || 4);
    const n = path.length;
    if (n < 2) return this;
    const closed = !!opts.closed;
    const T = [];
    for (let k = 0; k < n; k++) {
      const a = path[closed ? (k - 1 + n) % n : Math.max(0, k - 1)],
        b = path[closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
      T.push(norm(sub(b, a)));
    }
    let up = opts.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    let N = norm(cross(cross(T[0], up), T[0]));
    const fr = [];
    for (let k = 0; k < n; k++) {
      if (k > 0) {
        const ax = cross(T[k - 1], T[k]);
        const s = len(ax);
        if (s > 1e-7) N = rotV(N, mul(ax, 1 / s), Math.atan2(s, dot(T[k - 1], T[k])));
        N = norm(sub(N, mul(T[k], dot(N, T[k]))));
      }
      fr.push([N, cross(T[k], N)]);
    }
    const rad = typeof r === 'function' ? r : () => r;
    const count = closed ? n + 1 : n;
    const base = this.nv;
    let acc = 0;
    const sx = opts.sx ?? 1,
      sy = opts.sy ?? 1;
    for (let kk = 0; kk < count; kk++) {
      const k = kk % n;
      if (kk > 0) acc += len(sub(path[k], path[(kk - 1) % n]));
      const rr = rad(kk / (count - 1), k);
      const [Nk, Bk] = fr[k];
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * TAU + (opts.phase || 0);
        const ca = Math.cos(a),
          sa = Math.sin(a);
        const d = add(mul(Nk, ca * sx), mul(Bk, sa * sy));
        const nn = add(mul(Nk, ca / sx), mul(Bk, sa / sy));
        this.v(madd(path[k], d, rr), nn, acc, (s / segs) * TAU * rr);
      }
    }
    const W = segs + 1;
    for (let k = 0; k < count - 1; k++)
      for (let s = 0; s < segs; s++) {
        const a = base + k * W + s;
        this.quad(a, a + 1, a + W + 1, a + W);
      }
    if (opts.caps !== false && !closed) {
      for (const [k, sg] of [
        [0, -1],
        [n - 1, 1],
      ]) {
        const rr = rad(k / (n - 1), k);
        const [Nk, Bk] = fr[k];
        const tn = mul(T[k], sg);
        const c0 = this.v(path[k], tn, 0, 0);
        const r0 = this.nv;
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * TAU + (opts.phase || 0);
          const d = add(mul(Nk, Math.cos(a) * sx), mul(Bk, Math.sin(a) * sy));
          this.v(madd(path[k], d, rr), tn, Math.cos(a) * rr, Math.sin(a) * rr);
        }
        for (let s = 0; s < segs; s++) this.tri(c0, r0 + s, r0 + s + 1);
      }
    }
    return this;
  }
  /*                                                             */
  pipe(pts, r, br = 0.08, segs = 8, opts = {}) {
    return this.tube(roundPath(pts, br, this.lod === 0 ? 5 : this.lod === 1 ? 3 : 1), r, segs, opts);
  }
  /* 
                                                                                                    
                                                                    
   */
  extrude(poly, z0, z1, b = 0, opts = {}) {
    let P = poly.slice();
    if (polyArea(P) < 0) P.reverse();
    P = dedupe(P);
    const n = P.length;
    if (this.lod === 2 || (this.lod === 1 && b < 0.01)) b = 0;
    b = Math.min(b, (z1 - z0) * 0.45);
    const crease = Math.cos(((opts.crease ?? 35) * Math.PI) / 180);
    //
    const en = [];
    for (let k = 0; k < n; k++) {
      const a = P[k],
        c = P[(k + 1) % n];
      const dx = c[0] - a[0],
        dy = c[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      en.push([dy / l, -dx / l]);
    }
    const vn = (k) => {
      //
      const e0 = en[(k - 1 + n) % n],
        e1 = en[k];
      const d = e0[0] * e1[0] + e0[1] * e1[1];
      return d >= crease;
    };
    const inner = b > 0 ? offsetPoly(P, -b) : P;
    const zA = z0 + b,
      zB = z1 - b;
    //
    let acc = 0;
    const wallWear = opts.wallWear ?? 0;
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      const a = P[k],
        c = P[k1];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      let na = en[k],
        nc = en[k];
      if (vn(k)) {
        const e0 = en[(k - 1 + n) % n];
        const x = e0[0] + en[k][0],
          y = e0[1] + en[k][1],
          ll = Math.hypot(x, y) || 1;
        na = [x / ll, y / ll];
      }
      if (vn(k1)) {
        const e1 = en[k1];
        const x = e1[0] + en[k][0],
          y = e1[1] + en[k][1],
          ll = Math.hypot(x, y) || 1;
        nc = [x / ll, y / ll];
      }
      const i0 = this.v([a[0], a[1], zA], [na[0], na[1], 0], acc, zA, wallWear);
      const i1 = this.v([c[0], c[1], zA], [nc[0], nc[1], 0], acc + l, zA, wallWear);
      const i2 = this.v([c[0], c[1], zB], [nc[0], nc[1], 0], acc + l, zB, wallWear);
      const i3 = this.v([a[0], a[1], zB], [na[0], na[1], 0], acc, zB, wallWear);
      this.quad(i0, i1, i2, i3);
      if (b > 0) {
        const ia = inner[k],
          ic = inner[k1];
        for (const [zo, zi, sg] of [
          [zA, z0, -1],
          [zB, z1, 1],
        ]) {
          const n1a = norm([na[0], na[1], sg * 0.6]),
            n1c = norm([nc[0], nc[1], sg * 0.6]);
          const n2a = norm([na[0] * 0.6, na[1] * 0.6, sg]),
            n2c = norm([nc[0] * 0.6, nc[1] * 0.6, sg]);
          const j0 = this.v([a[0], a[1], zo], n1a, acc, zo, 1),
            j1 = this.v([c[0], c[1], zo], n1c, acc + l, zo, 1);
          const j2 = this.v([ic[0], ic[1], zi], n2c, acc + l, zi, 1),
            j3 = this.v([ia[0], ia[1], zi], n2a, acc, zi, 1);
          this.quad(j0, j1, j2, j3);
        }
      }
      acc += l;
    }
    //
    const tris = triangulate(inner);
    for (const [z, sg] of [
      [z0, -1],
      [z1, 1],
    ]) {
      if ((sg < 0 && opts.capBottom === false) || (sg > 0 && opts.capTop === false)) continue;
      const base = this.nv;
      for (const p of inner)
        this.v([p[0], p[1], z], [0, 0, sg], opts.swapUV ? p[1] : p[0], opts.swapUV ? p[0] : p[1], 0);
      for (let t = 0; t < tris.length; t += 3) this.tri(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
    }
    return this;
  }
  /*                                                                                             */
  sweep(path, sec, opts = {}) {
    const n = path.length;
    const closed = !!opts.closedSec;
    let S = sec.slice();
    if (closed && polyArea(S) < 0) S.reverse();
    const m = S.length;
    const up0 = opts.up || [0, 1, 0];
    const T = [],
      frames = [];
    for (let k = 0; k < n; k++) T.push(norm(sub(path[Math.min(n - 1, k + 1)], path[Math.max(0, k - 1)])));
    for (let k = 0; k < n; k++) {
      let side = cross(T[k], up0);
      if (len(side) < 1e-6) side = cross(T[k], [1, 0, 0]);
      side = norm(side);
      const up = cross(side, T[k]);
      frames.push([side, up]);
    }
    //
    const segs = closed ? m : m - 1;
    const en = [];
    for (let k = 0; k < segs; k++) {
      const a = S[k],
        c = S[(k + 1) % m];
      const dx = c[0] - a[0],
        dy = c[1] - a[1],
        l = Math.hypot(dx, dy) || 1;
      en.push([dy / l, -dx / l]);
    }
    const crease = Math.cos(((opts.crease ?? 35) * Math.PI) / 180);
    const scaleAt = opts.scale || (() => [1, 1]);
    let acc = [0];
    for (let k = 1; k < n; k++) acc.push(acc[k - 1] + len(sub(path[k], path[k - 1])));
    let sacc = 0;
    for (let k = 0; k < segs; k++) {
      const k1 = (k + 1) % m;
      const a = S[k],
        c = S[k1];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const sm = (e0, e1) => {
        if (!e0 || !e1) return null;
        const d = e0[0] * e1[0] + e0[1] * e1[1];
        if (d < crease) return null;
        const x = e0[0] + e1[0],
          y = e0[1] + e1[1],
          ll = Math.hypot(x, y) || 1;
        return [x / ll, y / ll];
      };
      const prevE = k > 0 ? en[k - 1] : closed ? en[segs - 1] : null;
      const nextE = k < segs - 1 ? en[k + 1] : closed ? en[0] : null;
      const na = (S[k][2] === 1 ? null : sm(prevE, en[k])) || en[k];
      const nc = (S[k1][2] === 1 ? null : sm(en[k], nextE)) || en[k];
      const base = this.nv;
      for (let j = 0; j < n; j++) {
        const [side, up] = frames[j];
        const [ssx, ssy] = scaleAt(j / (n - 1), j);
        for (const [p, nn, sv] of [
          [a, na, sacc],
          [c, nc, sacc + l],
        ]) {
          const q = add(path[j], add(mul(side, p[0] * ssx), mul(up, p[1] * ssy)));
          const nq = add(mul(side, nn[0] / ssx), mul(up, nn[1] / ssy));
          this.v(q, nq, acc[j], sv, p[3] ?? this.wear);
        }
      }
      for (let j = 0; j < n - 1; j++) {
        const i = base + j * 2;
        this.quad(i, i + 1, i + 3, i + 2);
      }
      sacc += l;
    }
    if (closed && opts.caps !== false) {
      const tris = triangulate(S);
      for (const [j, sg] of [
        [0, -1],
        [n - 1, 1],
      ]) {
        const [side, up] = frames[j];
        const [ssx, ssy] = scaleAt(j / (n - 1), j);
        const tn = mul(T[j], sg);
        const base = this.nv;
        for (const p of S) this.v(add(path[j], add(mul(side, p[0] * ssx), mul(up, p[1] * ssy))), tn, p[0], p[1]);
        for (let t = 0; t < tris.length; t += 3) this.tri(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
      }
    }
    return this;
  }
  /*                                                                                        */
  grid(nu, nv, f, opts = {}) {
    const base = this.nv;
    const e = 1e-3;
    const flipN = opts.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv;
        const p = f(u, v);
        const pu = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v));
        const pv = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e)));
        let n = cross(pu, pv);
        if (len(n) < 1e-12) n = opts.nFallback || [0, 1, 0];
        n = mul(norm(n), flipN);
        const uv = opts.uv ? opts.uv(u, v, p) : [u, v];
        this.v(p, n, uv[0], uv[1], opts.wear ? opts.wear(u, v) : this.wear);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i;
        this.quad(k, k + 1, k + nu + 2, k + nu + 1);
      }
    return this;
  }
  /*                                               */
  rivet(p, n, r = 0.012, opts = {}) {
    if (this.lod > (opts.maxLod ?? 0)) return this;
    this.push(xfAlongY(n, p));
    const h = r * (opts.h ?? 0.6);
    if (opts.hex) {
      this.lathe(
        [
          [r, 0],
          [r, h, 1, 1],
          [r * 0.8, h * 1.15, 1, 1],
          [0, h * 1.15],
        ],
        6,
        { minSeg: 6, crease: 20 },
      );
    } else {
      this.lathe(
        [
          [r, -r * 0.1],
          [r * 0.75, h * 0.7],
          [0, h],
        ],
        6,
        { minSeg: 5, crease: 80 },
      );
    }
    this.pop();
    return this;
  }
  /*                                                     */
  poly3(pts, n) {
    const base = this.nv;
    for (const p of pts) this.v(p, n, p[0], p[1]);
    for (let i = 1; i < pts.length - 1; i++) this.tri(base, base + i, base + i + 1);
  }
  //
  get triCount() {
    return this.idx.n / 3;
  }
  bounds() {
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.nv; i++)
      for (let k = 0; k < 3; k++) {
        const v = this.P[i * 3 + k];
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    return { lo, hi };
  }
  /*                                                */
  append(o) {
    const base = this.nv;
    while (this.nv + o.nv > this.cap) this.grow();
    this.P.set(o.P.subarray(0, o.nv * 3), base * 3);
    this.N.set(o.N.subarray(0, o.nv * 3), base * 3);
    this.UV.set(o.UV.subarray(0, o.nv * 2), base * 2);
    this.C.set(o.C.subarray(0, o.nv * 4), base * 4);
    this.M.set(o.M.subarray(0, o.nv * 4), base * 4);
    this.B.set(o.B.subarray(0, o.nv * 2), base * 2);
    this.E.set(o.E.subarray(0, o.nv), base);
    this.A2.set(o.A2.subarray(0, o.nv * 2), base * 2);
    this.nv += o.nv;
    this.idx.need(o.idx.n);
    for (let i = 0; i < o.idx.n; i++) this.idx.a[this.idx.n++] = o.idx.a[i] + base;
    return base;
  }
  pack(out, vOff) {
    const f = new Float32Array(out),
      i16 = new Int16Array(out),
      u8 = new Uint8Array(out),
      u16 = new Uint16Array(out);
    for (let i = 0; i < this.nv; i++) {
      const o = (vOff + i) * VSTRIDE;
      const fo = o >> 2;
      f[fo] = this.P[i * 3];
      f[fo + 1] = this.P[i * 3 + 1];
      f[fo + 2] = this.P[i * 3 + 2];
      const so = (o + 12) >> 1;
      i16[so] = Math.round(this.N[i * 3] * 32767);
      i16[so + 1] = Math.round(this.N[i * 3 + 1] * 32767);
      i16[so + 2] = Math.round(this.N[i * 3 + 2] * 32767);
      i16[so + 3] = Math.round(clamp(this.E[i], 0, 1) * 32767);
      f[fo + 5] = this.UV[i * 2];
      f[fo + 6] = this.UV[i * 2 + 1];
      u8[o + 28] = this.C[i * 4];
      u8[o + 29] = this.C[i * 4 + 1];
      u8[o + 30] = this.C[i * 4 + 2];
      u8[o + 31] = this.C[i * 4 + 3];
      u8[o + 32] = this.M[i * 4];
      u8[o + 33] = this.M[i * 4 + 1];
      u8[o + 34] = this.M[i * 4 + 2];
      u8[o + 35] = this.M[i * 4 + 3];
      u16[(o + 36) >> 1] = this.B[i * 2];
      u16[(o + 38) >> 1] = this.B[i * 2 + 1];
      f[fo + 10] = this.A2[i * 2];
      f[fo + 11] = this.A2[i * 2 + 1];
    }
  }
}

/*
 */
export function resolveLoose(g, base) {
  for (const T of g.looseTags || []) {
    const pv = g.extras[T.k].pivot;
    for (let i = T.v0; i < T.v1; i++) {
      const o = i * 3;
      if (T.weight) {
        g.B[i * 2 + 1] = T.k + 1;
        g.A2[i * 2] = Math.min(1, Math.max(0, +T.weight([g.P[o], g.P[o + 1], g.P[o + 2]]) || 0));
        g.A2[i * 2 + 1] = 0;
      }
      g.B[i * 2] = base + T.k;
      for (let c = 0; c < 3; c++) g.P[o + c] -= pv[c];
    }
  }
  g.looseTags = [];
}

/*                                                                  */
export function packMesh(g) {
  const buf = new ArrayBuffer(g.nv * VSTRIDE);
  g.pack(buf, 0);
  return {
    nv: g.nv,
    triCount: g.triCount,
    packed: new Uint8Array(buf),
    idx: { a: g.idx.a.slice(0, g.idx.n), n: g.idx.n },
  };
}

export function rotV(v, k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v),
    kxv = cross(k, v);
  return [
    v[0] * c + kxv[0] * s + k[0] * d * (1 - c),
    v[1] * c + kxv[1] * s + k[1] * d * (1 - c),
    v[2] * c + kxv[2] * s + k[2] * d * (1 - c),
  ];
}

/*                                */
export function roundPath(pts, br, n = 4) {
  if (pts.length < 3 || br <= 0) return pts.slice();
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1],
      b = pts[i],
      c = pts[i + 1];
    const da = sub(a, b),
      dc = sub(c, b);
    const la = len(da),
      lc = len(dc);
    const r = Math.min(br, la * 0.45, lc * 0.45);
    const p0 = madd(b, da, r / la),
      p1 = madd(b, dc, r / lc);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      //
      const q0 = lerp3(p0, b, t),
        q1 = lerp3(b, p1, t);
      out.push(lerp3(q0, q1, t));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/*                                         */
export function sagPath(a, b, sag, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = lerp3(a, b, t);
    p[1] -= sag * 4 * t * (1 - t);
    out.push(p);
  }
  return out;
}

export function circlePts(cx, cy, r, n, a0 = 0, a1 = TAU) {
  const out = [];
  const full = Math.abs(a1 - a0 - TAU) < 1e-6;
  const cnt = full ? n : n + 1;
  for (let i = 0; i < cnt; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
export function roundRect(x0, y0, x1, y1, r, n = 3) {
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
  if (r <= 1e-5)
    return [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
  const out = [];
  const cs = [
    [x1 - r, y0 + r, -Math.PI / 2],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, Math.PI / 2],
    [x0 + r, y0 + r, Math.PI],
  ];
  for (const [cx, cy, a] of cs)
    for (let i = 0; i <= n; i++) {
      const t = a + ((i / n) * Math.PI) / 2;
      out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
    }
  return out;
}

export function polyArea(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
function dedupe(P) {
  const out = [];
  for (const p of P) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6)
    out.pop();
  return out;
}
/*                                                                       */
export function offsetPoly(P, d) {
  const n = P.length,
    out = [];
  for (let k = 0; k < n; k++) {
    const a = P[(k - 1 + n) % n],
      b = P[k],
      c = P[(k + 1) % n];
    let e0x = b[0] - a[0],
      e0y = b[1] - a[1],
      e1x = c[0] - b[0],
      e1y = c[1] - b[1];
    const l0 = Math.hypot(e0x, e0y) || 1,
      l1 = Math.hypot(e1x, e1y) || 1;
    e0x /= l0;
    e0y /= l0;
    e1x /= l1;
    e1y /= l1;
    const n0 = [e0y, -e0x],
      n1 = [e1y, -e1x];
    let mx = n0[0] + n1[0],
      my = n0[1] + n1[1];
    const ml = Math.hypot(mx, my) || 1;
    mx /= ml;
    my /= ml;
    const cs = Math.max(0.35, mx * n0[0] + my * n0[1]);
    const lim = Math.min(l0, l1) * 0.5;
    let dd = d / cs;
    if (Math.abs(dd) > lim && d < 0) dd = Math.sign(dd) * Math.max(lim, Math.abs(d));
    out.push([b[0] + mx * dd, b[1] + my * dd]);
  }
  return out;
}

/*                                         */
export function triangulate(poly) {
  const n = poly.length;
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  if (polyArea(poly) < 0) idx.reverse();
  const out = [];
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let found = false;
    for (let i = 0; i < idx.length; i++) {
      const i0 = idx[(i + idx.length - 1) % idx.length],
        i1 = idx[i],
        i2 = idx[(i + 1) % idx.length];
      const a = poly[i0],
        b = poly[i1],
        c = poly[i2];
      if (cr(a, b, c) <= 1e-12) continue;
      let ear = true;
      for (const j of idx) {
        if (j === i0 || j === i1 || j === i2) continue;
        const p = poly[j];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1]))
            continue;
          ear = false;
          break;
        }
      }
      if (ear) {
        out.push(i0, i1, i2);
        idx.splice(i, 1);
        found = true;
        break;
      }
    }
    if (!found) break;
  }
  if (idx.length >= 3) for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}
