// Small mesh kit for dense hardware. Every buffer holds 10 floats a vertex: pos, normal, u, v, edge, ao.

export const PI = Math.PI,
  TAU = PI * 2,
  D2R = PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const neg = (a) => [-a[0], -a[1], -a[2]];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const range = (n, f) => Array.from({ length: n }, (_, i) => f(n > 1 ? i / (n - 1) : 0, i));

//
export function hash(i, s = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul((s | 0) + 0x9e3779b9, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export const hash2 = (i, j, s = 0) => hash(Math.imul(i | 0, 73856093) ^ Math.imul(j | 0, 19349663), s);
export const strHash = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/*                                                        */
export function n1(x, s = 0, per = 0) {
  const i = Math.floor(x),
    f = x - i,
    w = f * f * (3 - 2 * f);
  const a = per ? ((i % per) + per) % per : i,
    b = per ? (a + 1) % per : i + 1;
  return (hash(a, s) + (hash(b, s) - hash(a, s)) * w) * 2 - 1;
}
export function n2(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j, s),
    b = hash2(i + 1, j, s),
    c = hash2(i, j + 1, s),
    d = hash2(i + 1, j + 1, s);
  return ((a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v) * 2 - 1;
}

//
export const I = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const fP = (F, p) => [
  F.o[0] + F.x[0] * p[0] + F.y[0] * p[1] + F.z[0] * p[2],
  F.o[1] + F.x[1] * p[0] + F.y[1] * p[1] + F.z[1] * p[2],
  F.o[2] + F.x[2] * p[0] + F.y[2] * p[1] + F.z[2] * p[2],
];
export const fD = (F, p) => [
  F.x[0] * p[0] + F.y[0] * p[1] + F.z[0] * p[2],
  F.x[1] * p[0] + F.y[1] * p[1] + F.z[1] * p[2],
  F.x[2] * p[0] + F.y[2] * p[1] + F.z[2] * p[2],
];
export const fInv = (F, p) => {
  const d = sub(p, F.o);
  return [dot(d, F.x), dot(d, F.y), dot(d, F.z)];
};
export const fMul = (A, B) => ({ o: fP(A, B.o), x: fD(A, B.x), y: fD(A, B.y), z: fD(A, B.z) });
export const fT = (x, y, z) => ({ ...I, o: [x, y, z] });
/*                                       */
export function fY(up, o, hint = [1, 0, 0]) {
  const y = norm(up);
  let h = Math.abs(dot(y, hint)) > 0.95 ? (Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]) : hint;
  const x = norm(mad(h, y, -dot(h, y)));
  return { o, x, y, z: cross(x, y) };
}
export function fRotY(a, o = [0, 0, 0]) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return { o, x: [c, 0, -s], y: [0, 1, 0], z: [s, 0, c] };
}

export class Mesh {
  constructor(cap = 1024) {
    this.n = 0;
    this.m = 0;
    this.v = new Float32Array(cap * 10);
    this.i = new Uint32Array(cap * 6);
  }
  vert(p, n, u = 0, v = 0, e = 0, ao = 1) {
    if ((this.n + 1) * 10 > this.v.length) {
      const w = new Float32Array(this.v.length * 2);
      w.set(this.v);
      this.v = w;
    }
    const o = this.n * 10,
      V = this.v;
    V[o] = p[0];
    V[o + 1] = p[1];
    V[o + 2] = p[2];
    V[o + 3] = n[0];
    V[o + 4] = n[1];
    V[o + 5] = n[2];
    V[o + 6] = u;
    V[o + 7] = v;
    V[o + 8] = e;
    V[o + 9] = ao;
    return this.n++;
  }
  tri(a, b, c) {
    if (this.m + 3 > this.i.length) {
      const w = new Uint32Array(this.i.length * 2);
      w.set(this.i);
      this.i = w;
    }
    const V = this.v,
      A = a * 10,
      B = b * 10,
      C = c * 10;
    const ux = V[B] - V[A],
      uy = V[B + 1] - V[A + 1],
      uz = V[B + 2] - V[A + 2],
      wx = V[C] - V[A],
      wy = V[C + 1] - V[A + 1],
      wz = V[C + 2] - V[A + 2];
    const cx = uy * wz - uz * wy,
      cy = uz * wx - ux * wz,
      cz = ux * wy - uy * wx;
    if (cx * cx + cy * cy + cz * cz < 1e-20) return;
    const d =
      cx * (V[A + 3] + V[B + 3] + V[C + 3]) +
      cy * (V[A + 4] + V[B + 4] + V[C + 4]) +
      cz * (V[A + 5] + V[B + 5] + V[C + 5]);
    this.i[this.m++] = a;
    if (d >= 0) {
      this.i[this.m++] = b;
      this.i[this.m++] = c;
    } else {
      this.i[this.m++] = c;
      this.i[this.m++] = b;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  append(o) {
    const v = o.v,
      ix = o.i,
      nv = o.n ?? v.length / 10,
      ni = o.m ?? ix.length;
    while ((this.n + nv) * 10 > this.v.length) {
      const w = new Float32Array(this.v.length * 2);
      w.set(this.v);
      this.v = w;
    }
    while (this.m + ni > this.i.length) {
      const w = new Uint32Array(this.i.length * 2);
      w.set(this.i);
      this.i = w;
    }
    this.v.set(v.subarray(0, nv * 10), this.n * 10);
    for (let k = 0; k < ni; k++) this.i[this.m + k] = ix[k] + this.n;
    this.n += nv;
    this.m += ni;
    return this;
  }
  out() {
    return { v: this.v.slice(0, this.n * 10), i: this.i.slice(0, this.m) };
  }
}

/* 
                                                                                                    
                                              
 */
export class Build {
  constructor(lvl = 0, q = 1, seed = 1) {
    this.lvl = lvl;
    this.q = q;
    this.bufs = new Map();
    this.F = I;
    this.r = rng(seed);
    this.ao = 1;
    this.e = 0;
    this.mat = 'ssD';
    this.warp = null;
  }
  /*                                                              */
  n(n, lo = 1) {
    return Math.max(lo, Math.round(n * this.q));
  }
  get fine() {
    return this.lvl === 0;
  }
  get mid() {
    return this.lvl <= 1;
  }
  get buf() {
    let b = this.bufs.get(this.mat);
    if (!b) this.bufs.set(this.mat, (b = new Mesh()));
    return b;
  }
  use(m) {
    this.mat = m;
    return this;
  }
  at(F, fn) {
    const p = this.F;
    this.F = fMul(p, F);
    fn(this);
    this.F = p;
    return this;
  }
  vert(p, n, u, v, e = this.e, ao = this.ao) {
    let P = fP(this.F, p),
      N = fD(this.F, n);
    if (this.warp) [P, N] = this.warp(P, N);
    return this.buf.vert(P, N, u, v, e, ao);
  }
  /* 
                                                                                            
                                                                                                  
   */
  grid(nu, nv, fn, o = {}) {
    const Q = [];
    for (let j = 0; j <= nv; j++) {
      const r = [];
      for (let i = 0; i <= nu; i++) r.push(fn(i, j));
      Q.push(r);
    }
    return this.sheet(Q, o);
  }
  sheet(Q, o = {}) {
    const nv = Q.length - 1,
      nu = Q[0].length - 1,
      b = this.buf,
      base = b.n,
      W = nu + 1;
    const get = (i, j) => Q[clamp(j, 0, nv)][o.wrap ? ((i % nu) + nu) % nu : clamp(i, 0, nu)];
    //
    const U = new Float64Array(nu + 1),
      Vv = new Float64Array(nv + 1),
      jm = nv >> 1,
      im = nu >> 1;
    for (let i = 1; i <= nu; i++) U[i] = U[i - 1] + dist(Q[jm][i - 1], Q[jm][i]);
    for (let j = 1; j <= nv; j++) Vv[j] = Vv[j - 1] + dist(Q[j - 1][im], Q[j][im]);
    let sgn = o.flip ? -1 : 1;
    const nAt = (i, j) => {
      let du = sub(get(i + 1, j), get(i - 1, j)),
        dv = sub(get(i, j + 1), get(i, j - 1));
      if (len(du) < 1e-9) {
        const jj = j < nv ? j + 1 : j - 1;
        du = sub(get(i + 1, jj), get(i - 1, jj));
      }
      if (len(dv) < 1e-9) {
        const ii = i < nu ? i + 1 : i - 1;
        dv = sub(get(ii, j + 1), get(ii, j - 1));
      }
      return cross(du, dv);
    };
    if (o.out) {
      let acc = 0;
      const st = Math.max(1, Math.floor((nu * nv) / 64));
      for (let k = 0; k < (nu + 1) * (nv + 1); k += st) {
        const i = k % W,
          j = (k / W) | 0;
        acc += dot(norm(nAt(i, j)), o.out(Q[j][i], i, j));
      }
      sgn = acc < 0 ? -1 : 1;
    }
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = Q[j][i];
        let n = o.nrm ? o.nrm(i, j, p) : nAt(i, j);
        if (!o.nrm) n = len(n) < 1e-14 ? (o.out ? o.out(p, i, j) : [0, 1, 0]) : mul(norm(n), sgn);
        this.vert(p, n, p[3] ?? U[i], p[4] ?? Vv[j], p[5] ?? this.e, p[6] ?? this.ao);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (o.skip && o.skip(i, j)) continue;
        const a = base + j * W + i;
        b.quad(a, a + 1, a + W + 1, a + W);
      }
    return Q;
  }
  /*             */
  face(a, b, c, d, hint, ao) {
    let n = norm(cross(sub(b, a), sub(d, a)));
    if (hint && dot(n, hint) < 0) n = neg(n);
    const t = norm(sub(b, a)),
      s = cross(n, t),
      B = this.buf;
    const id = [a, b, c, d].map((p, k) =>
      this.vert(p, n, dot(p, t), dot(p, s), this.e, Array.isArray(ao) ? ao[k] : (ao ?? this.ao)),
    );
    B.quad(...id);
  }
  /*                       */
  poly(P, hint, ao) {
    let n = [0, 0, 0];
    for (let k = 0; k < P.length; k++) {
      const a = P[k],
        b = P[(k + 1) % P.length];
      n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]);
    }
    n = norm(n);
    if (hint && dot(n, hint) < 0) n = neg(n);
    const t = norm(sub(P[1], P[0])),
      s = cross(n, t),
      B = this.buf;
    const id = P.map((p) => this.vert(p, n, dot(p, t), dot(p, s), this.e, ao ?? this.ao));
    for (let k = 1; k < id.length - 1; k++) B.tri(id[0], id[k], id[k + 1]);
  }
  /* 
                                                                                                      
                                                                                            
                                                                              
   */
  lathe(prof, segs, o = {}) {
    const crease = o.crease ?? 0.7,
      a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = a1 - a0 > TAU - 1e-6;
    const P = prof.filter((p, k) => !k || Math.hypot(p[0] - prof[k - 1][0], p[1] - prof[k - 1][1]) > 1e-7);
    const sn = [];
    for (let k = 0; k < P.length - 1; k++) {
      const dr = P[k + 1][0] - P[k][0],
        dy = P[k + 1][1] - P[k][1],
        l = Math.hypot(dr, dy);
      sn.push([dy / l, -dr / l, l]);
    }
    const B = this.buf,
      sx = o.sx ?? 1,
      sz = o.sz ?? 1,
      rRef = Math.max(...P.map((p) => p[0]));
    let acc = 0;
    const ring = (k, n, s) => {
      const id0 = B.n,
        [r0, y0, e, ao] = P[k];
      for (let i = 0; i <= segs; i++) {
        const a = a0 + ((a1 - a0) * i) / segs,
          c = Math.cos(a),
          z = Math.sin(a);
        let r = r0,
          y = y0;
        if (o.mod) [r, y] = o.mod(r0, y0, a, k);
        this.vert(
          [c * r * sx, y, z * r * sz],
          norm([(c * n[0]) / sx, n[1], (z * n[0]) / sz]),
          a * rRef,
          s,
          e ?? this.e,
          ao ?? this.ao,
        );
      }
      return id0;
    };
    const join = (A, C) => {
      for (let i = 0; i < segs; i++) B.quad(A + i, A + i + 1, C + i + 1, C + i);
    };
    const avg = (k) => {
      const p = sn[k - 1],
        q = sn[k];
      if (!p) return q;
      if (!q) return p;
      if (p[0] * q[0] + p[1] * q[1] < Math.cos(crease)) return null;
      const x = p[0] + q[0],
        y = p[1] + q[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    let prev = ring(0, sn[0], 0);
    for (let k = 0; k < sn.length; k++) {
      acc += sn[k][2];
      const m = avg(k + 1),
        cur = ring(k + 1, m || sn[k], acc);
      join(prev, cur);
      prev = k + 1 < sn.length && !m ? ring(k + 1, sn[k + 1], acc) : cur;
    }
    if (!full && o.caps)
      for (const [a, s] of [
        [a0, -1],
        [a1, 1],
      ]) {
        const c = Math.cos(a),
          z = Math.sin(a);
        this.poly(
          P.map((p) => [c * p[0] * sx, p[1], z * p[0] * sz]),
          [-z * s, 0, c * s],
        );
      }
  }
  /*                                       */
  cyl(r, y0, y1, bev = r * 0.08, segs = 32, o = {}) {
    const k = this.n(3, 1);
    let prof = round([...(o.bottom ? [[0, y0]] : []), [r, y0], [r, y1], [0, y1]], bev, k);
    if (o.top === false) prof = prof.slice(0, -1);
    this.lathe(prof, segs, o);
  }
  /* 
                                                                                                             
                                                                                    
   */
  prism(O, y0, y1, bev = 0.004, o = {}) {
    O = ccw(O);
    const k = bev > 0 ? this.n(o.k ?? 3, 1) : 0,
      N = normals2(O),
      n = O.length;
    const rings = [];
    if (o.bottom && bev > 0)
      for (let i = 0; i <= k; i++) {
        const a = ((i / k) * PI) / 2;
        rings.push([bev * (1 - Math.sin(a)), y0 + bev * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]);
      }
    else rings.push([0, y0, 1, 0]);
    if (bev > 0)
      for (let i = 0; i <= k; i++) {
        const a = ((i / k) * PI) / 2;
        rings.push([bev * (1 - Math.cos(a)), y1 - bev * (1 - Math.sin(a)), Math.cos(a), Math.sin(a)]);
      }
    else rings.push([0, y1, 1, 0]);
    const B = this.buf;
    //
    const en = O.map((p, i) => {
      const q = O[(i + 1) % n],
        dx = q[0] - p[0],
        dz = q[1] - p[1],
        l = Math.hypot(dx, dz) || 1;
      return [dz / l, -dx / l];
    });
    const smoothAt = (i) => {
      const a = en[(i + n - 1) % n],
        b = en[i];
      return a[0] * b[0] + a[1] * b[1] > 0.75;
    };
    let acc = 0;
    const S = [0];
    for (let i = 0; i < n; i++) {
      const q = O[(i + 1) % n];
      acc += Math.hypot(q[0] - O[i][0], q[1] - O[i][1]);
      S.push(acc);
    }
    const col = (i, nn, s) =>
      rings.map(([d, y, h, v], r) => {
        const p = O[i],
          m = N[i];
        const ao = o.ao ? o.ao(y, r) : this.ao;
        return this.vert([p[0] - m[0] * d, y, p[1] - m[1] * d], norm([nn[0] * h, v, nn[1] * h]), s, y + d, this.e, ao);
      });
    const vn = (i) => {
      const a = en[(i + n - 1) % n],
        b = en[i],
        x = a[0] + b[0],
        z = a[1] + b[1],
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l];
    };
    let A = col(0, smoothAt(0) ? vn(0) : en[0], 0);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        sm = smoothAt(j),
        C = col(j, sm ? vn(j) : en[i], S[i + 1]);
      for (let r = 0; r < rings.length - 1; r++) B.quad(A[r], C[r], C[r + 1], A[r + 1]);
      if (i < n - 1) A = sm ? C : col(j, en[j], S[i + 1]);
    }
    const inset = (d) => O.map((p, i) => [p[0] - N[i][0] * d, p[1] - N[i][1] * d]);
    if (o.top !== false) this.cap(inset(bev), y1, 1);
    if (o.bottom) this.cap(inset(bev), y0, -1);
  }
  /*                                          */
  cap(O, y, s = 1) {
    const B = this.buf,
      id = O.map((p) => this.vert([p[0], y, p[1]], [0, s, 0], p[0], p[1]));
    for (const [a, b, c] of earcut(O)) B.tri(id[a], id[b], id[c]);
  }
  /*                            */
  box(sx, sy, sz, c, bev = 0.005, o = {}) {
    const r = Math.max(o.r ?? bev * 1.5, 1e-4);
    this.at(fT(c[0], c[1], c[2]), () =>
      this.prism(rrect(sx, sz, r, this.n(4, 1)), -sy / 2, sy / 2, Math.min(bev, sy * 0.45, r), o),
    );
  }
  /*                                                                             */
  sweep(path, sec, side, o = {}) {
    const n = path.length,
      closed = !!o.closed,
      T = [],
      Sx = [],
      Sy = [];
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)],
        b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const t = norm(sub(b, a));
      let s = typeof side === 'function' ? side(i) : side;
      s = norm(mad(s, t, -dot(s, t)));
      T.push(t);
      Sx.push(s);
      Sy.push(cross(t, s));
    }
    const m = sec.length,
      Q = [];
    for (let i = 0; i <= (closed ? n : n - 1); i++) {
      const ii = i % n,
        row = [],
        sc = o.scale ? o.scale(ii / (n - 1), ii) : 1;
      for (let j = 0; j <= m; j++) {
        const q = sec[j % m];
        row.push(mad(mad(path[ii], Sx[ii], q[0] * sc), Sy[ii], q[1] * sc));
      }
      Q.push(row);
    }
    this.sheet(Q, { wrap: true, out: (p, i, j) => sub(p, path[j % n]) });
    if (!closed && o.caps !== false) {
      this.poly(Q[0].slice(0, m), neg(T[0]));
      this.poly(Q[n - 1].slice(0, m), T[n - 1]);
    }
  }
  tube(path, r, sides = 12, o = {}) {
    const d = norm(sub(path[path.length - 1], path[0]));
    this.sweep(path, circle(r, sides), o.side || (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), o);
  }
  /*                                            */
  rod(a, b, r, segs = 16, bev = r * 0.15) {
    const L = dist(a, b);
    this.at(fY(sub(b, a), a), () => this.cyl(r, 0, L, bev, segs, { bottom: true }));
  }
  //
  /*                                                        */
  bolt(c, r = 0.008, up = [0, 1, 0], mat = 'ti') {
    if (this.lvl >= 3) return;
    const keep = this.mat;
    this.use(mat);
    this.at(fMul(fY(up, c), fRotY(this.r() * 3)), () => {
      if (this.lvl === 2) {
        this.lathe(
          [
            [r * 1.1, -r * 0.1],
            [r, r * 0.6],
            [0, r * 0.7],
          ],
          6,
          { crease: 0.3 },
        );
        return;
      }
      const s = this.n(20, 10);
      this.lathe(
        [
          [r * 1.45, -r * 0.1, 0, 0.6],
          [r * 1.45, r * 0.14, 0, 0.9],
          [r * 1.38, r * 0.2, 0, 1],
          [r * 0.9, r * 0.2, 0, 0.7],
        ],
        s,
      );
      //
      const y0 = r * 0.2,
        y1 = r * 0.85,
        sub = this.fine ? 3 : 1,
        O = [];
      for (let k = 0; k < 6; k++)
        for (let i = 0; i < sub; i++) {
          const a = (k / 6) * TAU,
            b = ((k + 1) / 6) * TAU,
            t = i / sub;
          O.push([mix(Math.cos(a), Math.cos(b), t) * r, mix(Math.sin(a), Math.sin(b), t) * r]);
        }
      const rf = r * 0.866,
        B = this.buf;
      for (let k = 0; k < 6; k++) {
        const a = ((k + 0.5) / 6) * TAU,
          nn = [Math.cos(a), 0, Math.sin(a)];
        let prev = null;
        for (let i = 0; i <= sub; i++) {
          const p = O[(k * sub + i) % O.length],
            rr = Math.hypot(p[0], p[1]),
            yt = y1 - (rr - rf * 0.95) * 0.58;
          const lo = this.vert([p[0], y0, p[1]], nn, i * r * 0.3, 0, 0, 0.7),
            hi = this.vert([p[0], yt, p[1]], nn, i * r * 0.3, yt - y0, 0, 1);
          if (prev) B.quad(prev[0], lo, hi, prev[1]);
          prev = [lo, hi];
        }
      }
      const ring = O.map((p) => {
        const rr = Math.hypot(...p),
          yt = y1 - (rr - rf * 0.95) * 0.58;
        return this.vert([p[0], yt, p[1]], norm([(p[0] / rr) * 0.5, 0.87, (p[1] / rr) * 0.5]), p[0], p[1]);
      });
      const top = O.map((p) => {
        const rr = Math.hypot(...p),
          f = (rf * 0.95) / rr;
        return this.vert([p[0] * f, y1, p[1] * f], norm([(p[0] / rr) * 0.3, 1, (p[1] / rr) * 0.3]), p[0] * f, p[1] * f);
      });
      const ctr = this.vert([0, y1 + r * 0.03, 0], [0, 1, 0], 0, 0);
      for (let i = 0; i < O.length; i++) {
        const j = (i + 1) % O.length;
        B.quad(ring[i], ring[j], top[j], top[i]);
        B.tri(top[i], top[j], ctr);
      }
    });
    this.mat = keep;
  }
  /*                                                                    */
  screw(c, r = 0.007, up = [0, 1, 0], mat = 'ti') {
    if (this.lvl >= 3) return;
    const keep = this.mat;
    this.use(mat);
    this.at(fMul(fY(up, c), fRotY(this.r() * 3)), () => {
      if (this.lvl === 2) {
        this.lathe(
          [
            [r, -r * 0.05],
            [r * 0.8, r * 0.3],
            [0, r * 0.38],
          ],
          6,
        );
        return;
      }
      const s = this.n(18, 12);
      const hex = (rr, y, a, k) => {
        if (k < 5) return [rr, y];
        const w = (((a % (PI / 3)) + PI / 3) % (PI / 3)) - PI / 6;
        return [(rr * 0.866) / Math.cos(w), y];
      };
      this.lathe(
        [
          [r * 1.25, -r * 0.05, 0, 0.55],
          [r * 1.2, r * 0.06, 0, 0.7],
          [r, r * 0.08, 0, 0.8],
          [r * 0.95, r * 0.26, 0, 1],
          [r * 0.7, r * 0.38, 0, 1],
          [r * 0.42, r * 0.4, 0, 1],
          [r * 0.38, r * 0.12, 0, 0.35],
          [0, r * 0.1, 0, 0.3],
        ],
        s,
        { mod: hex, crease: 0.8 },
      );
    });
    this.mat = keep;
  }
  /*                                                    */
  out(error = 0) {
    return merge(this.bufs, error);
  }
}

/*                                                */
export function merge(bufs, error = 0) {
  const all = new Mesh(1024),
    groups = [];
  for (const [mat, b] of bufs) {
    if (!b.m) continue;
    groups.push({ mat, start: all.m, count: b.m, v0: all.n, nv: b.n });
    all.append(b);
  }
  return { ...all.out(), error, groups };
}

/*                                                          */
export function round(P, r, k = 3) {
  if (r <= 0 || P.length < 3) return P.map((p) => [...p]);
  const o = [[...P[0]]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1],
      b = P[i],
      c = P[i + 1];
    let ux = a[0] - b[0],
      uy = a[1] - b[1],
      vx = c[0] - b[0],
      vy = c[1] - b[1];
    const lu = Math.hypot(ux, uy),
      lv = Math.hypot(vx, vy);
    ux /= lu;
    uy /= lu;
    vx /= lv;
    vy /= lv;
    const d = Math.min(r, lu * 0.45, lv * 0.45),
      A = [b[0] + ux * d, b[1] + uy * d],
      C = [b[0] + vx * d, b[1] + vy * d];
    for (let j = 0; j <= k; j++) {
      const t = j / k,
        w0 = (1 - t) ** 2,
        w1 = 2 * t * (1 - t),
        w2 = t * t;
      o.push([A[0] * w0 + b[0] * w1 + C[0] * w2, A[1] * w0 + b[1] * w1 + C[1] * w2, ...b.slice(2)]);
    }
  }
  o.push([...P[P.length - 1]]);
  return o;
}
export const circle = (r, n, a0 = 0) =>
  Array.from({ length: n }, (_, i) => [Math.cos(a0 + (i / n) * TAU) * r, Math.sin(a0 + (i / n) * TAU) * r]);
/*                                                                                        */
export function rrect(w, d, r, k = 4, ns = 0, cx = 0, cy = 0) {
  r = Math.min(r, w / 2, d / 2);
  const hx = w / 2 - r,
    hy = d / 2 - r,
    o = [];
  const C = [
    [hx, hy],
    [-hx, hy],
    [-hx, -hy],
    [hx, -hy],
  ];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j <= k; j++) {
      const a = ((i + j / k) * PI) / 2;
      o.push([cx + C[i][0] + r * Math.cos(a), cy + C[i][1] + r * Math.sin(a)]);
    }
    const a = ((i + 1) * PI) / 2,
      A = o[o.length - 1],
      B = [cx + C[(i + 1) % 4][0] + r * Math.cos(a), cy + C[(i + 1) % 4][1] + r * Math.sin(a)];
    const m = typeof ns === 'function' ? ns(Math.hypot(B[0] - A[0], B[1] - A[1])) : ns;
    for (let j = 1; j <= m; j++) o.push([mix(A[0], B[0], j / (m + 1)), mix(A[1], B[1], j / (m + 1))]);
  }
  return o.filter((p, i) => {
    const q = o[(i + 1) % o.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7;
  });
}
const area2 = (O) => {
  let a = 0;
  for (let i = 0; i < O.length; i++) {
    const p = O[i],
      q = O[(i + 1) % O.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export const ccw = (O) => (area2(O) < 0 ? [...O].reverse() : O);
/*                                                        */
export function normals2(O) {
  const n = O.length;
  return O.map((p, i) => {
    const a = O[(i + n - 1) % n],
      b = O[(i + 1) % n];
    let ux = p[0] - a[0],
      uy = p[1] - a[1],
      vx = b[0] - p[0],
      vy = b[1] - p[1];
    const lu = Math.hypot(ux, uy) || 1,
      lv = Math.hypot(vx, vy) || 1;
    ux /= lu;
    uy /= lu;
    vx /= lv;
    vy /= lv;
    let x = uy + vy,
      y = -ux - vx;
    const l = Math.hypot(x, y) || 1;
    x /= l;
    y /= l;
    const m = 1 / Math.max(0.5, x * uy - y * ux);
    return [x * m, y * m];
  });
}
export function earcut(O) {
  const n = O.length,
    idx = O.map((_, i) => i),
    out = [];
  if (area2(O) < 0) idx.reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let convex = true;
  for (let i = 0; i < n; i++)
    if (cr(O[idx[i]], O[idx[(i + 1) % n]], O[idx[(i + 2) % n]]) < -1e-12) {
      convex = false;
      break;
    }
  if (convex) {
    for (let i = 1; i < n - 1; i++) out.push([idx[0], idx[i], idx[i + 1]]);
    return out;
  }
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length],
        ib = idx[i],
        ic = idx[(i + 1) % idx.length],
        a = O[ia],
        b = O[ib],
        c = O[ic];
      if (cr(a, b, c) <= 1e-14) continue;
      if (
        idx.some(
          (j) => j !== ia && j !== ib && j !== ic && cr(a, b, O[j]) >= 0 && cr(b, c, O[j]) >= 0 && cr(c, a, O[j]) >= 0,
        )
      )
        continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < idx.length - 1; i++) out.push([idx[0], idx[i], idx[i + 1]]);
  return out;
}
export function bez(a, b, c, d, t) {
  const u = 1 - t,
    w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1, 2].map((k) => a[k] * w[0] + b[k] * w[1] + c[k] * w[2] + d[k] * w[3]);
}
