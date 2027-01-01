export const VF = 22;
export const MAT = {
  plain: 0,
  siding: 1,
  trim: 2,
  wood: 3,
  tile: 4,
  metal: 5,
  felt: 6,
  stone: 7,
  concrete: 8,
  brick: 9,
  plaster: 10,
  glass: 11,
  iron: 12,
  cloth: 13,
  rope: 14,
  dark: 15,
  masonry: 16,
  enamel: 17,
  leaf: 18,
  sign: 19,
  bark: 20,
  endgrain: 21,
  deck: 22,
  net: 23,
  copper: 24,
};

export function srgb(r, g, b) {
  if (typeof r === 'number' && g === undefined) {
    b = (r & 255) / 255;
    g = ((r >> 8) & 255) / 255;
    r = ((r >> 16) & 255) / 255;
  }
  return [r, g, b].map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
}
export const scale3 = (c, s) => [c[0] * s, c[1] * s, c[2] * s];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function makeRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.gauss = () => (f() + f() + f() + f() - 2) * 1.2;
  f.jit = (s2) => (f() * 2 - 1) * s2;
  f.chance = (p) => f() < p;
  f.fork = (k) => makeRng(Math.floor(f() * 1e9) + (k || 0));
  return f;
}

export function h3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = h3(i, j, k),
    b = h3(i + 1, j, k),
    c = h3(i, j + 1, k),
    d = h3(i + 1, j + 1, k);
  const e = h3(i, j, k + 1),
    f = h3(i + 1, j, k + 1),
    g = h3(i, j + 1, k + 1),
    h = h3(i + 1, j + 1, k + 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u;
  const m = p + (q - p) * v,
    n = r + (s - r) * v;
  return m + (n - m) * w;
}
export function fbm3(x, y, z, o = 4) {
  let a = 0.5,
    s = 0,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise3(x, y, z);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 3.7;
    z = z * 2.03 + 9.2;
  }
  return s / n;
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;

export const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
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
export const chain = (...ms) => ms.reduce((a, b) => mul(a, b));
export const xf = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function frameY(o, dir, upHint = [0, 0, 1]) {
  const y = norm(dir);
  let hint = Math.abs(dot(y, upHint)) > 0.95 ? [1, 0, 0] : upHint;
  const x = norm(cross(y, hint)),
    z = cross(x, y);
  return [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1];
}

export const rng = makeRng;
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export function hashStr(str) {
  str = String(str);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}
export const hash1 = (i, s = 0) => h3(i | 0, s | 0, 17);
export const noise2 = (x, y, s = 0) => noise3(x, y, s * 7.31 + 0.5);
export const fbm2 = (x, y, o = 4, s = 0) => fbm3(x, y, s * 7.31 + 0.5, o);
export const toCol = (c) =>
  typeof c === 'number' ? srgb(c) : typeof c === 'string' ? srgb(parseInt(c.replace('#', ''), 16)) : c;

export const frame = (o, X, Y, Z) => [
  X[0],
  X[1],
  X[2],
  0,
  Y[0],
  Y[1],
  Y[2],
  0,
  Z[0],
  Z[1],
  Z[2],
  0,
  o[0],
  o[1],
  o[2],
  1,
];
export const xfd = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];

export class Geo {
  constructor(cap = 4096) {
    this.v = new Float32Array(cap * VF);
    this.i = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.m = ident();
    this.nm = this.m;
    this.stack = [];
    this.flip = false;
    this.col = [0.5, 0.5, 0.5];
    this.mat = 0;
    this.rough = 0.7;
    this.x1 = 0.5;
    this.x2 = 0;
    this.x3 = 0;
    this.uo = 0;
    this.vo = 0;
    this.age = 0.4;
    this.ao = 1;
    this.panel = 0;
    this.ext = 0;
    this.mode = 0;
    this.aux = 0;
    this.lod = 0;
    this.panels = [];
    this.cloths = [];
    this.anchors = [];
    this.solids = [];
  }
  use(mat, col, rough = 0.7, x3 = 0) {
    this.mat = typeof mat === 'string' ? MAT[mat] : mat;
    if (this.mat === undefined) throw new Error('unknown material ' + mat);
    this.col = toCol(col);
    this.rough = rough;
    this.x3 = x3;
    return this;
  }
  get seed() {
    return this.x1;
  }
  set seed(v) {
    this.x1 = v;
  }
  get wear() {
    return this.x2;
  }
  set wear(v) {
    this.x2 = v;
  }
  get param() {
    return this.x3;
  }
  set param(v) {
    this.x3 = v;
  }
  state() {
    return {
      mat: this.mat,
      col: this.col,
      rough: this.rough,
      x1: this.x1,
      x2: this.x2,
      x3: this.x3,
      age: this.age,
      ao: this.ao,
      panel: this.panel,
      ext: this.ext,
      mode: this.mode,
      aux: this.aux,
      uo: this.uo,
      vo: this.vo,
    };
  }
  restore(s) {
    Object.assign(this, s);
    return this;
  }
  in(m, fn) {
    const s = this.state();
    this.push(m);
    try {
      return fn(this);
    } finally {
      this.pop();
      this.restore(s);
    }
  }
  addPanel(p) {
    const m = this.m;
    const rec = {
      ...p,
      o: xf(m, [p.x0 || 0, p.y0 || 0, p.z0 || 0]),
      U: norm(xfd(m, [1, 0, 0])),
      V: norm(xfd(m, [0, 1, 0])),
      N: norm(xfd(m, [0, 0, 1])),
    };
    this.panels.push(rec);
    return this.panels.length;
  }
  addCloth(spec) {
    this.cloths.push({ ...spec, m: this.m.slice() });
  }
  anchor(kind, p, n = [0, 0, 1], extra = {}) {
    const a = { kind, p: xf(this.m, p), n: norm(xfd(this.m, n)), ...extra };
    this.anchors.push(a);
    return a;
  }
  solid(x0, y0, z0, x1, y1, z1) {
    this.solids.push({ m: this.m.slice(), lo: [x0, y0, z0], hi: [x1, y1, z1] });
  }
  _nm() {
    const m = this.m;
    const a = m[0],
      b = m[1],
      c = m[2],
      d = m[4],
      e = m[5],
      f = m[6],
      g = m[8],
      h = m[9],
      k = m[10];
    const det = a * (e * k - f * h) - d * (b * k - c * h) + g * (b * f - c * e);
    this.flip = det < 0;
    const s = det < 0 ? -1 : 1;
    this.nm = [
      s * (e * k - f * h),
      s * (f * g - d * k),
      s * (d * h - e * g),
      0,
      s * (c * h - b * k),
      s * (a * k - c * g),
      s * (b * g - a * h),
      0,
      s * (b * f - c * e),
      s * (c * d - a * f),
      s * (a * e - b * d),
      0,
    ];
  }
  push(m) {
    this.stack.push(this.m);
    this.m = m ? mul(this.m, m) : this.m;
    this._nm();
    return this;
  }
  pop() {
    this.m = this.stack.pop();
    this._nm();
    return this;
  }
  tr(x, y, z) {
    return this.push(T(x, y, z));
  }
  at(x, y, z, yaw = 0, s = 1) {
    return this.push(chain(T(x, y, z), RY(yaw), S(s)));
  }
  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    if ((this.nv + 1) * VF > this.v.length) {
      const n = new Float32Array(this.v.length * 2);
      n.set(this.v);
      this.v = n;
    }
    const o = this.nv * VF,
      V = this.v,
      m = this.m,
      q = this.nm,
      c = this.col;
    V[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
    V[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    V[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    let a = q[0] * nx + q[4] * ny + q[8] * nz,
      b = q[1] * nx + q[5] * ny + q[9] * nz,
      d = q[2] * nx + q[6] * ny + q[10] * nz;
    const l = 1 / (Math.hypot(a, b, d) || 1);
    V[o + 3] = a * l;
    V[o + 4] = b * l;
    V[o + 5] = d * l;
    V[o + 6] = c[0];
    V[o + 7] = c[1];
    V[o + 8] = c[2];
    V[o + 9] = u + this.uo;
    V[o + 10] = v + this.vo;
    V[o + 11] = this.mat;
    V[o + 12] = this.rough;
    V[o + 13] = this.x1;
    V[o + 14] = this.x2;
    V[o + 15] = this.x3;
    V[o + 16] = this.age;
    V[o + 17] = this.ao;
    V[o + 18] = this.panel;
    V[o + 19] = this.ext;
    V[o + 20] = this.mode;
    V[o + 21] = this.aux;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.i.length) {
      const n = new Uint32Array(this.i.length * 2);
      n.set(this.i);
      this.i = n;
    }
    this.i[this.ni++] = a;
    if (this.flip) {
      this.i[this.ni++] = c;
      this.i[this.ni++] = b;
    } else {
      this.i[this.ni++] = b;
      this.i[this.ni++] = c;
    }
  }
  quadI(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  quad(p0, p1, p2, p3, uvs) {
    const n = norm(cross(sub(p2, p0), sub(p3, p1)));
    const w = len(sub(p1, p0)),
      h = len(sub(p3, p0));
    const uv = uvs || [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ];
    const a = this.vert(...p0, ...n, ...uv[0]),
      b = this.vert(...p1, ...n, ...uv[1]),
      c = this.vert(...p2, ...n, ...uv[2]),
      d = this.vert(...p3, ...n, ...uv[3]);
    this.quadI(a, b, c, d);
  }
  triF(p0, p1, p2) {
    const n = norm(cross(sub(p1, p0), sub(p2, p0)));
    this.tri(
      this.vert(...p0, ...n, p0[0], p0[1] + p0[2]),
      this.vert(...p1, ...n, p1[0], p1[1] + p1[2]),
      this.vert(...p2, ...n, p2[0], p2[1] + p2[2]),
    );
  }
  surf(ns, nt, fn, opt = {}) {
    const base = this.nv,
      W = ns + 1,
      o = [0, 0, 0];
    const us = opt.uvS ?? 1,
      ut = opt.uvT ?? 1;
    for (let j = 0; j <= nt; j++)
      for (let i = 0; i <= ns; i++) {
        fn(i / ns, j / nt, o);
        this.vert(o[0], o[1], o[2], 0, 1, 0, (i / ns) * us, (j / nt) * ut);
      }
    const i0 = this.ni,
      fl = this.flip;
    if (opt.flip) this.flip = !fl;
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < ns; i++) {
        const a = base + j * W + i;
        this.quadI(a, a + 1, a + W + 1, a + W);
      }
    this.flip = fl;
    this.smoothNormals(base, this.nv, i0, this.ni);
    if (opt.wrapS)
      for (let j = 0; j <= nt; j++) {
        const a = (base + j * W) * VF + 3,
          b = (base + j * W + ns) * VF + 3,
          V = this.v;
        const n = norm([V[a] + V[b], V[a + 1] + V[b + 1], V[a + 2] + V[b + 2]]);
        V[a] = V[b] = n[0];
        V[a + 1] = V[b + 1] = n[1];
        V[a + 2] = V[b + 2] = n[2];
      }
    return base;
  }
  smoothNormals(v0, v1, i0, i1) {
    const V = this.v,
      I = this.i;
    for (let k = v0; k < v1; k++) {
      V[k * VF + 3] = V[k * VF + 4] = V[k * VF + 5] = 0;
    }
    for (let k = i0; k < i1; k += 3) {
      const a = I[k] * VF,
        b = I[k + 1] * VF,
        c = I[k + 2] * VF;
      const ux = V[b] - V[a],
        uy = V[b + 1] - V[a + 1],
        uz = V[b + 2] - V[a + 2],
        wx = V[c] - V[a],
        wy = V[c + 1] - V[a + 1],
        wz = V[c + 2] - V[a + 2];
      const nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx;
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
    for (let k = v0; k < v1; k++) {
      const o = k * VF + 3;
      const l = Math.hypot(V[o], V[o + 1], V[o + 2]);
      if (l < 1e-20) {
        V[o] = 0;
        V[o + 1] = 1;
        V[o + 2] = 0;
      } else {
        V[o] /= l;
        V[o + 1] /= l;
        V[o + 2] /= l;
      }
    }
  }
  lathe(prof, seg = 24, fn = null, a0 = 0, a1 = Math.PI * 2) {
    const n = prof.length,
      sn = [],
      acc = [0];
    for (let k = 0; k < n - 1; k++) {
      const dr = prof[k + 1][0] - prof[k][0],
        dy = prof[k + 1][1] - prof[k][1],
        l = Math.hypot(dr, dy) || 1e-9;
      sn.push([dy / l, -dr / l]);
      acc.push(acc[k] + l);
    }
    const o = [0, 0];
    let maxr = 0.01;
    for (const p of prof) maxr = Math.max(maxr, p[0]);
    const ring = (k, nx, ny) => {
      const b = this.nv;
      for (let i = 0; i <= seg; i++) {
        const a = a0 + ((a1 - a0) * i) / seg,
          c = Math.cos(a),
          s = Math.sin(a);
        o[0] = Math.max(prof[k][0], 0);
        o[1] = prof[k][1];
        if (fn) fn(o[0], o[1], a, o, k);
        this.vert(c * o[0], o[1], -s * o[0], c * nx, ny, -s * nx, a * maxr, acc[k]);
      }
      return b;
    };
    let prev = ring(0, sn[0][0], sn[0][1]);
    for (let k = 1; k < n; k++) {
      const A = sn[k - 1],
        B = sn[k] || A;
      const sharp = A[0] * B[0] + A[1] * B[1] < 0.64;
      let nx = A[0],
        ny = A[1];
      if (!sharp) {
        nx = A[0] + B[0];
        ny = A[1] + B[1];
      }
      const cur = ring(k, nx, ny);
      for (let i = 0; i < seg; i++) this.quadI(prev + i, prev + i + 1, cur + i + 1, cur + i);
      prev = sharp && k < n - 1 ? ring(k, B[0], B[1]) : cur;
    }
  }
  tube(pts, rad, opt = {}) {
    const seg = opt.seg || 8,
      n = pts.length,
      base = this.nv,
      sq = opt.sq || 1;
    let t0 = norm(sub(pts[1], pts[0]));
    let nx = norm(cross(t0, opt.up || (Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])));
    let L = 0;
    const rf = typeof rad === 'function' ? rad : () => rad;
    for (let k = 0; k < n; k++) {
      const t = norm(sub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)]));
      if (k) L += len(sub(pts[k], pts[k - 1]));
      nx = norm(mad(nx, t, -dot(nx, t)));
      const ny = cross(t, nx);
      const f = k / (n - 1),
        r = rf(f, k);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a);
        let rr = opt.fn ? (opt.fn(f, a, r) ?? r) : r;
        const dx = nx[0] * c + ny[0] * s,
          dy = nx[1] * c + ny[1] * s,
          dz = nx[2] * c + ny[2] * s;
        const ex = nx[0] * c + ny[0] * s * sq,
          ey = nx[1] * c + ny[1] * s * sq,
          ez = nx[2] * c + ny[2] * s * sq;
        this.vert(pts[k][0] + ex * rr, pts[k][1] + ey * rr, pts[k][2] + ez * rr, dx, dy, dz, L, a * r);
      }
    }
    for (let k = 0; k < n - 1; k++)
      for (let i = 0; i < seg; i++) {
        const a = base + k * (seg + 1) + i;
        this.quadI(a, a + 1, a + seg + 2, a + seg + 1);
      }
    if (opt.caps !== false) {
      const c0 = this.vert(...pts[0], -t0[0], -t0[1], -t0[2]);
      const e = norm(sub(pts[n - 1], pts[n - 2]));
      const c1 = this.vert(...pts[n - 1], ...e);
      const b1 = base + (n - 1) * (seg + 1);
      for (let i = 0; i < seg; i++) {
        this.tri(c0, base + i + 1, base + i);
        this.tri(c1, b1 + i, b1 + i + 1);
      }
    }
  }
  box(x, y, z, sx, sy, sz) {
    const a = x - sx / 2,
      b = x + sx / 2,
      c = y - sy / 2,
      d = y + sy / 2,
      e = z - sz / 2,
      f = z + sz / 2;
    this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f]);
    this.quad([b, c, e], [a, c, e], [a, d, e], [b, d, e]);
    this.quad([b, c, f], [b, c, e], [b, d, e], [b, d, f]);
    this.quad([a, c, e], [a, c, f], [a, d, f], [a, d, e]);
    this.quad([a, d, f], [b, d, f], [b, d, e], [a, d, e]);
    this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f]);
  }
  rbox(sx, sy, sz, r = 0.01, sub = Infinity, opt = {}) {
    const H = [sx / 2, sy / 2, sz / 2];
    r = Math.min(r, H[0] * 0.95, H[1] * 0.95, H[2] * 0.95);
    const bs = opt.bs || 2,
      disp = opt.disp || 0,
      fr = opt.freq || 6,
      seed = opt.seed ?? this.x1 * 91.7;
    const long = H[0] >= H[1] && H[0] >= H[2] ? 0 : H[1] >= H[2] ? 1 : 2;
    const coords = H.map((h) => {
      const inner = h - r,
        out = [];
      for (let i = bs; i >= 1; i--) out.push(-inner - r * Math.tan(((i / bs) * Math.PI) / 4));
      const n = Math.max(1, Math.ceil((2 * inner) / sub));
      for (let i = 0; i <= n; i++) out.push(-inner + (2 * inner * i) / n);
      for (let i = 1; i <= bs; i++) out.push(inner + r * Math.tan(((i / bs) * Math.PI) / 4));
      return out;
    });
    const x2s = this.x2;
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        if (opt.skip && opt.skip.includes((sg > 0 ? '+' : '-') + 'xyz'[ax])) continue;
        let ua = (ax + 1) % 3,
          va = (ax + 2) % 3;
        if (sg < 0) [ua, va] = [va, ua];
        const U = coords[ua],
          W = coords[va],
          base = this.nv;
        for (let j = 0; j < W.length; j++)
          for (let i = 0; i < U.length; i++) {
            const p = [0, 0, 0];
            p[ax] = sg * H[ax];
            p[ua] = U[i];
            p[va] = W[j];
            const q = p.map((v, k) => clamp(v, -(H[k] - r), H[k] - r));
            const n = norm([p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
            let P = mad(q, n, r);
            const edge = 1 - Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2]));
            if (disp) {
              const e = (fbm3(P[0] * fr + seed, P[1] * fr - seed, P[2] * fr + seed * 0.3, 3) - 0.5) * 2 * disp;
              P = [P[0] + n[0] * e, P[1] + n[1] * e, P[2] + n[2] * e];
            }
            if (opt.edgeWear) this.x2 = Math.max(x2s, clamp(edge * 3.5) * opt.edgeWear);
            let gu = long === ax ? ua : long,
              gv = gu === ua ? va : gu === va ? ua : ua;
            if (opt.fn) opt.fn(P, n);
            this.vert(P[0], P[1], P[2], n[0], n[1], n[2], p[gu], p[gv] + p[ax] * 0.71);
          }
        for (let j = 0; j < W.length - 1; j++)
          for (let i = 0; i < U.length - 1; i++) {
            const a = base + j * U.length + i;
            this.quadI(a, a + 1, a + U.length + 1, a + U.length);
          }
      }
    this.x2 = x2s;
  }
  rboxAt(x, y, z, sx, sy, sz, r, sub, opt) {
    this.tr(x, y, z);
    this.rbox(sx, sy, sz, r, sub, opt);
    this.pop();
  }
  blob(rx, ry, rz, ns = 16, nt = 10, opt = {}) {
    const lump = opt.lump || 0,
      fr = opt.freq || 1.5,
      sd = opt.seed ?? this.x1 * 50;
    return this.surf(
      ns,
      nt,
      (s, t, o) => {
        const a = s * Math.PI * 2,
          p = (t - 0.5) * Math.PI,
          cp = Math.cos(p);
        const d = [cp * Math.cos(a), Math.sin(p), -cp * Math.sin(a)];
        let k = lump ? 1 + (noise3(d[0] * fr + sd, d[1] * fr + sd, d[2] * fr) - 0.5) * 2 * lump : 1;
        o[0] = d[0] * rx * k;
        o[1] = d[1] * ry * k;
        o[2] = d[2] * rz * k;
        if (opt.fn) opt.fn(d, o, s, t);
      },
      { wrapS: true, uvS: rx * 6.28, uvT: ry * 3.14 },
    );
  }
  blobAt(x, y, z, rx, ry = rx, rz = rx, ns, nt, opt) {
    this.tr(x, y, z);
    this.blob(rx, ry, rz, ns, nt, opt);
    this.pop();
  }
  leaf(L, W, curl = 0.2, fold = 0.25, n = 5) {
    const w3 = this.x3;
    this.surf(
      n,
      2,
      (s, t, o) => {
        const w = W * 0.5 * Math.sin(Math.PI * Math.pow(s, 0.75)) * (1 - 0.0 * s) + 0.0005;
        const c = t * 2 - 1;
        o[0] = s * L;
        o[2] = -c * w;
        o[1] = -curl * L * s * s + Math.abs(c) * w * fold;
        this.x3 = w3;
      },
      { uvS: L, uvT: W },
    );
  }
  cyl(r0, r1, y0, y1, seg = 16) {
    this.lathe(
      [
        [0, y0],
        [r0, y0],
        [r1, y1],
        [0, y1],
      ],
      seg,
    );
  }
  prism(poly, z0, z1) {
    const n = poly.length;
    for (let k = 0; k < n; k++) {
      const a = poly[k],
        b = poly[(k + 1) % n];
      this.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]);
    }
    for (const [z, sg] of [
      [z1, 1],
      [z0, -1],
    ]) {
      const b = this.nv;
      for (const p of poly) this.vert(p[0], p[1], z, 0, 0, sg, p[0], p[1]);
      for (let k = 1; k < n - 1; k++) sg > 0 ? this.tri(b, b + k, b + k + 1) : this.tri(b, b + k + 1, b + k);
    }
  }
  append(g, tint = null) {
    const need = (this.nv + g.nv) * VF;
    if (need > this.v.length) {
      const n = new Float32Array(Math.max(need, this.v.length * 2));
      n.set(this.v);
      this.v = n;
    }
    if (this.ni + g.ni > this.i.length) {
      const n = new Uint32Array(Math.max(this.ni + g.ni, this.i.length * 2));
      n.set(this.i);
      this.i = n;
    }
    const m = this.m,
      q = this.nm,
      A = g.v,
      V = this.v;
    V.set(A.subarray(0, g.nv * VF), this.nv * VF);
    for (let k = 0; k < g.nv; k++) {
      const o = (this.nv + k) * VF,
        x = V[o],
        y = V[o + 1],
        z = V[o + 2];
      V[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
      V[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      V[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const a = V[o + 3],
        b = V[o + 4],
        c = V[o + 5];
      const nx = q[0] * a + q[4] * b + q[8] * c,
        ny = q[1] * a + q[5] * b + q[9] * c,
        nz = q[2] * a + q[6] * b + q[10] * c,
        l = 1 / (Math.hypot(nx, ny, nz) || 1);
      V[o + 3] = nx * l;
      V[o + 4] = ny * l;
      V[o + 5] = nz * l;
      if (V[o + 18] > 0) V[o + 18] += this.panels.length;
      if (tint) {
        V[o + 6] *= tint[0];
        V[o + 7] *= tint[1];
        V[o + 8] *= tint[2];
      }
    }
    for (let k = 0; k < g.ni; k += 3) this.tri(g.i[k] + this.nv, g.i[k + 1] + this.nv, g.i[k + 2] + this.nv);
    this.nv += g.nv;
    for (const p of g.panels)
      this.panels.push({ ...p, o: xf(m, p.o), U: norm(xfd(m, p.U)), V: norm(xfd(m, p.V)), N: norm(xfd(m, p.N)) });
    for (const c of g.cloths) this.cloths.push({ ...c, m: mul(m, c.m) });
    for (const a of g.anchors) this.anchors.push({ ...a, p: xf(m, a.p), n: norm(xfd(m, a.n)) });
    for (const s of g.solids) this.solids.push({ ...s, m: mul(m, s.m) });
  }
  bx(x0, y0, z0, x1, y1, z1, opt = {}) {
    const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
      hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
    const S3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const gr = opt.grain ?? (S3[0] >= S3[1] && S3[0] >= S3[2] ? 0 : S3[1] >= S3[2] ? 1 : 2);
    const skip = opt.skip || '',
      e0 = this.ext,
      keep = opt.keepUV;
    for (let ax = 0; ax < 3; ax++)
      for (let sg = 0; sg < 2; sg++) {
        if (skip && skip.includes((sg ? 'XYZ' : 'xyz')[ax])) continue;
        let ua = (ax + 1) % 3,
          va = (ax + 2) % 3;
        if (!sg) {
          const t = ua;
          ua = va;
          va = t;
        }
        const gu = gr === ax ? (S3[ua] >= S3[va] ? ua : va) : gr,
          gv = gu === ua ? va : ua;
        this.ext = keep ? e0 : S3[gv] / 2;
        const b = this.nv,
          n = [0, 0, 0];
        n[ax] = sg ? 1 : -1;
        for (let k = 0; k < 4; k++) {
          const p = [0, 0, 0];
          p[ax] = sg ? hi[ax] : lo[ax];
          p[ua] = k === 1 || k === 2 ? hi[ua] : lo[ua];
          p[va] = k >= 2 ? hi[va] : lo[va];
          if (keep) this.vert(p[0], p[1], p[2], n[0], n[1], n[2], ax === 0 ? p[2] : p[0], ax === 1 ? p[2] : p[1]);
          else this.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[gu] - lo[gu], p[gv] - (lo[gv] + hi[gv]) / 2);
        }
        this.quadI(b, b + 1, b + 2, b + 3);
      }
    this.ext = e0;
  }
  beam(a, b, w, d, hint = [0, 1, 0], opt = {}) {
    const v = sub(b, a),
      L = len(v);
    if (L < 1e-5) return;
    const X = scale(v, 1 / L);
    let h = Math.abs(dot(X, hint)) > 0.98 ? (Math.abs(X[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]) : hint;
    const Z = norm(mad(h, X, -dot(h, X))),
      Y = cross(Z, X);
    this.push(frame(a, X, Y, Z));
    this.bx(0, -w / 2, -d / 2, L, w / 2, d / 2, { grain: 0, ...opt });
    this.pop();
  }
  poly(P, z = 0, opt = {}) {
    const b = this.nv,
      s = opt.back ? -1 : 1;
    let area = 0;
    for (let k = 0; k < P.length; k++) {
      const p = P[k],
        q = P[(k + 1) % P.length];
      area += p[0] * q[1] - q[0] * p[1];
    }
    for (const p of P) this.vert(p[0], p[1], z, 0, 0, s, opt.swap ? p[1] : p[0], opt.swap ? p[0] - (opt.c || 0) : p[1]);
    const fw = area > 0 === s > 0;
    for (let k = 1; k < P.length - 1; k++) fw ? this.tri(b, b + k, b + k + 1) : this.tri(b, b + k + 1, b + k);
  }
  bounds(v0 = 0, v1 = this.nv) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let k = v0; k < v1; k++)
      for (let a = 0; a < 3; a++) {
        const v = this.v[k * VF + a];
        if (v < lo[a]) lo[a] = v;
        if (v > hi[a]) hi[a] = v;
      }
    return { lo, hi };
  }
}

export function spline(P, n = 12) {
  const out = [],
    m = P.length - 1;
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * m,
      k = Math.min(Math.floor(f), m - 1),
      t = f - k;
    const a = P[Math.max(k - 1, 0)],
      b = P[k],
      c = P[k + 1],
      d = P[Math.min(k + 2, m)];
    out.push(
      b.map(
        (_, j) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * t +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t),
      ),
    );
  }
  return out;
}
