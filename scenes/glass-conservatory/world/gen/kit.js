import {
  X,
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
} from '../../engine/math.js';
export { X, add, sub, scale, madd, dot, cross, len, norm, mix3, rotateAxis, anyPerp, makeRng };

import { MATS } from '../materials/names.js';
export { MATS };

export class Mesh {
  constructor(cap = 4096) {
    this.n = 0;
    this.ni = 0;
    this.cap = cap;
    this.d = new Float32Array(cap * 20);
    this.idx = new Uint32Array(cap * 6);
    this.col = [0.5, 0.5, 0.5];
    this.ao = 1;
    this.wind = [0, 0, 0, 0];
    this.ex = [0, 0, 0, 0];
    this.xf = null;
    this.flip = false;
  }
  grow() {
    this.cap *= 2;
    const d = new Float32Array(this.cap * 20);
    d.set(this.d);
    this.d = d;
  }
  v(x, y, z, nx, ny, nz, u = 0, v = 0) {
    if (this.n >= this.cap) this.grow();
    const d = this.d,
      o = this.n * 20,
      m = this.xf;
    if (m) {
      const a = m[0] * x + m[1] * y + m[2] * z + m[3],
        b = m[4] * x + m[5] * y + m[6] * z + m[7],
        c = m[8] * x + m[9] * y + m[10] * z + m[11];
      const p = m[0] * nx + m[1] * ny + m[2] * nz,
        q = m[4] * nx + m[5] * ny + m[6] * nz,
        r = m[8] * nx + m[9] * ny + m[10] * nz,
        l = Math.hypot(p, q, r) || 1;
      x = a;
      y = b;
      z = c;
      nx = p / l;
      ny = q / l;
      nz = r / l;
    }
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = nx;
    d[o + 4] = ny;
    d[o + 5] = nz;
    d[o + 6] = u;
    d[o + 7] = v;
    const c = this.col;
    d[o + 8] = c[0];
    d[o + 9] = c[1];
    d[o + 10] = c[2];
    d[o + 11] = this.ao;
    const w = this.wind;
    d[o + 12] = w[0];
    d[o + 13] = w[1];
    d[o + 14] = w[2];
    d[o + 15] = w[3];
    const e = this.ex;
    d[o + 16] = e[0];
    d[o + 17] = e[1];
    d[o + 18] = e[2];
    d[o + 19] = e[3];
    return this.n++;
  }
  vp(p, n, u, v) {
    return this.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
  }
  tri(a, b, c) {
    if (this.ni + 6 > this.idx.length) {
      const i = new Uint32Array(this.idx.length * 2);
      i.set(this.idx);
      this.idx = i;
    }
    const I = this.idx;
    I[this.ni++] = a;
    if (this.flip) {
      I[this.ni++] = c;
      I[this.ni++] = b;
    } else {
      I[this.ni++] = b;
      I[this.ni++] = c;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  add(src, xf = null, fn = null) {
    while (this.n + src.n > this.cap) this.grow();
    const base = this.n,
      d = this.d;
    d.set(src.d.subarray(0, src.n * 20), base * 20);
    for (let i = 0; i < src.n; i++) {
      const o = (base + i) * 20;
      if (xf) {
        const x = d[o],
          y = d[o + 1],
          z = d[o + 2],
          a = d[o + 3],
          b = d[o + 4],
          c = d[o + 5];
        d[o] = xf[0] * x + xf[1] * y + xf[2] * z + xf[3];
        d[o + 1] = xf[4] * x + xf[5] * y + xf[6] * z + xf[7];
        d[o + 2] = xf[8] * x + xf[9] * y + xf[10] * z + xf[11];
        const p = xf[0] * a + xf[1] * b + xf[2] * c,
          q = xf[4] * a + xf[5] * b + xf[6] * c,
          r = xf[8] * a + xf[9] * b + xf[10] * c,
          l = Math.hypot(p, q, r) || 1;
        d[o + 3] = p / l;
        d[o + 4] = q / l;
        d[o + 5] = r / l;
      }
      if (fn) fn(d, o);
    }
    this.n += src.n;
    while (this.ni + src.ni + 6 > this.idx.length) {
      const i = new Uint32Array(this.idx.length * 2);
      i.set(this.idx);
      this.idx = i;
    }
    for (let i = 0; i < src.ni; i++) this.idx[this.ni++] = base + src.idx[i];
    return this;
  }
  smooth(v0 = 0, i0 = 0) {
    const d = this.d;
    for (let i = v0; i < this.n; i++) {
      d[i * 20 + 3] = d[i * 20 + 4] = d[i * 20 + 5] = 0;
    }
    for (let t = i0; t < this.ni; t += 3) {
      const a = this.idx[t] * 20,
        b = this.idx[t + 1] * 20,
        c = this.idx[t + 2] * 20;
      const ux = d[b] - d[a],
        uy = d[b + 1] - d[a + 1],
        uz = d[b + 2] - d[a + 2],
        vx = d[c] - d[a],
        vy = d[c + 1] - d[a + 1],
        vz = d[c + 2] - d[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) {
        d[k + 3] += nx;
        d[k + 4] += ny;
        d[k + 5] += nz;
      }
    }
    for (let i = v0; i < this.n; i++) {
      const o = i * 20 + 3,
        l = Math.hypot(d[o], d[o + 1], d[o + 2]);
      if (l < 1e-20) {
        d[o + 1] = 1;
        continue;
      }
      d[o] /= l;
      d[o + 1] /= l;
      d[o + 2] /= l;
    }
  }
  get tris() {
    return this.ni / 3;
  }
  build() {
    const n = this.n,
      d = this.d,
      P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      U = new Float32Array(n * 2),
      C = new Float32Array(n * 4),
      W = new Float32Array(n * 4),
      E = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 20;
      P[i * 3] = d[o];
      P[i * 3 + 1] = d[o + 1];
      P[i * 3 + 2] = d[o + 2];
      N[i * 3] = d[o + 3];
      N[i * 3 + 1] = d[o + 4];
      N[i * 3 + 2] = d[o + 5];
      U[i * 2] = d[o + 6];
      U[i * 2 + 1] = d[o + 7];
      for (let k = 0; k < 4; k++) {
        C[i * 4 + k] = d[o + 8 + k];
        W[i * 4 + k] = d[o + 12 + k];
        E[i * 4 + k] = d[o + 16 + k];
      }
    }
    return { position: P, normal: N, uv: U, color: C, wind: W, extra: E, index: this.idx.slice(0, this.ni) };
  }
}

export class Parts {
  constructor(prefix) {
    this.prefix = prefix;
    this.m = {};
    this.extra = [];
  }
  get(mat) {
    if (!MATS[mat]) throw new Error('unknown material ' + mat);
    if (!this.m[mat]) {
      const m = (this.m[mat] = new Mesh());
      m.col = MATS[mat];
    }
    return this.m[mat];
  }
  inst(name, mat, mesh, instances, o = {}) {
    if (instances.length)
      this.extra.push({ name: this.prefix + '-' + name, mat, geometry: mesh.build(), instances, ...o });
  }
  done() {
    return [
      ...Object.entries(this.m)
        .filter(([, m]) => m.ni)
        .map(([mat, m]) => ({ name: this.prefix + '-' + mat, mat, geometry: m.build() })),
      ...this.extra,
    ];
  }
}

export function grid(m, nu, nv, fn, flip = false) {
  const b = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv, i, j);
      m.v(p[0], p[1], p[2], 0, 1, 0, p[3] ?? i / nu, p[4] ?? j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b + j * (nu + 1) + i,
        c = a + nu + 1;
      if (flip) m.quad(a, c, c + 1, a + 1);
      else m.quad(a, a + 1, c + 1, c);
    }
  m.smooth(b, i0);
  return b;
}

export function tube(m, pts, r, seg = 6, o = {}) {
  const n = pts.length;
  if (n < 2) return;
  const rf = typeof r === 'function' ? r : () => r;
  const b = m.n;
  let T = norm(sub(pts[1], pts[0])),
    N = anyPerp(T),
    L = 0;
  for (let i = 0; i < n; i++) {
    T = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    let N2 = madd(N, T, -dot(N, T));
    N = len(N2) < 1e-5 ? anyPerp(T) : norm(N2);
    const B = cross(T, N);
    if (i) L += len(sub(pts[i], pts[i - 1]));
    const t = i / (n - 1),
      rr = rf(t, i);
    o.fn?.(t, i);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      const d = [N[0] * c + B[0] * s, N[1] * c + B[1] * s, N[2] * c + B[2] * s],
        q = rr * (o.bump ? o.bump(t, ((k % seg) / seg) * 6.2832, i) : 1);
      m.v(
        pts[i][0] + d[0] * q,
        pts[i][1] + d[1] * q,
        pts[i][2] + d[2] * q,
        d[0],
        d[1],
        d[2],
        (k / seg) * 6.2832 * rr,
        L,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * (seg + 1) + k;
      m.quad(a, a + 1, a + seg + 2, a + seg + 1);
    }
  if (o.cap) {
    const c = m.vp(pts[n - 1], T);
    const e = b + (n - 1) * (seg + 1),
      b2 = m.n;
    for (let k = 0; k <= seg; k++) {
      const q = (e + k) * 20,
        save = m.xf;
      m.xf = null;
      m.v(m.d[q], m.d[q + 1], m.d[q + 2], T[0], T[1], T[2]);
      m.xf = save;
    }
    for (let k = 0; k < seg; k++) m.tri(c, b2 + k, b2 + k + 1);
  }
}

export function box(m, c, s, bev = 0) {
  const h = [s[0] / 2, s[1] / 2, s[2] / 2];
  bev = Math.min(bev, Math.min(...h) * 0.9);
  const ax = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2;
  const uvOf = (p, nA) => {
    const vA = ax === nA ? (nA + 1) % 3 : ax,
      uA = [0, 1, 2].find((k) => k !== vA && k !== nA) ?? (vA + 1) % 3;
    return [p[uA], p[vA]];
  };
  const V = (p, n, nA) => {
    const uv = uvOf(p, nA);
    return m.v(c[0] + p[0], c[1] + p[1], c[2] + p[2], n[0], n[1], n[2], uv[0], uv[1]);
  };
  const C = {};
  const corner = (sx, sy, sz, k) => {
    const sg = [sx, sy, sz];
    return sg.map((g, i) => g * (i === k ? h[i] : h[i] - bev));
  };
  for (let k = 0; k < 3; k++)
    for (const g of [-1, 1]) {
      const u = (k + 1) % 3,
        w = (k + 2) % 3,
        n = [0, 0, 0];
      n[k] = g;
      const ids = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const sg = [0, 0, 0];
        sg[k] = g;
        sg[u] = a;
        sg[w] = b;
        return V(corner(...sg, k), n, k);
      });
      if (g > 0) m.quad(...ids);
      else m.quad(ids[0], ids[3], ids[2], ids[1]);
    }
  if (bev <= 0) return;
  const out = (P, fn) => {
    const ctr = scale(P.reduce(add), 1 / P.length),
      nn = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    const flipd = dot(nn, ctr) < 0,
      N = flipd ? scale(nn, -1) : nn;
    const ids = P.map(([p, k]) => [p, k]);
    return { N, flipd };
  };
  const poly = (L2) => {
    const P = L2.map((e) => corner(...e.s, e.k));
    let { N, flipd } = out(P);
    const saved = m.ex;
    if (m.edgeWear) m.ex = [Math.min(1, saved[0] + m.edgeWear), saved[1], saved[2], saved[3]];
    const ids = P.map((p, i) => {
      const n = [0, 0, 0];
      n[L2[i].k] = L2[i].s[L2[i].k];
      return V(p, norm(add(n, N)), L2[i].k);
    });
    m.ex = saved;
    if (flipd) ids.reverse();
    ids.length === 4 ? m.quad(...ids) : m.tri(...ids);
  };
  for (let k = 0; k < 3; k++)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const u = (k + 1) % 3,
          w = (k + 2) % 3,
          S = (g) => {
            const q = [0, 0, 0];
            q[k] = g;
            q[u] = a;
            q[w] = b;
            return q;
          };
        poly([
          { s: S(-1), k: u },
          { s: S(1), k: u },
          { s: S(1), k: w },
          { s: S(-1), k: w },
        ]);
      }
  for (const a of [-1, 1])
    for (const b of [-1, 1]) for (const g of [-1, 1]) poly([0, 1, 2].map((k) => ({ s: [a, b, g], k })));
}

export function lathe(m, prof, seg = 16, o = {}) {
  let L = 0;
  const a0 = o.a0 ?? 0,
    a1 = o.a1 ?? Math.PI * 2;
  const segN = prof.slice(1).map((p, i) => {
    const dr = p[0] - prof[i][0],
      dy = p[1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  });
  for (let i = 0; i < prof.length - 1; i++) {
    const l = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
    if (l === 0) continue;
    const b = m.n;
    for (let e = 0; e < 2; e++) {
      const [r, y] = prof[i + e];
      let n = segN[i];
      const nb = segN[i + (e ? 1 : -1)];
      if (nb && nb[0] * n[0] + nb[1] * n[1] > (o.crease ?? 0.75)) n = [n[0] + nb[0], n[1] + nb[1]];
      const nl = Math.hypot(...n);
      for (let k = 0; k <= seg; k++) {
        const a = a0 + ((a1 - a0) * k) / seg,
          c = Math.cos(a),
          s = -Math.sin(a),
          q = r * (o.bump ? o.bump(a, y) : 1);
        m.v(c * q, y, s * q, (c * n[0]) / nl, n[1] / nl, (s * n[0]) / nl, a * Math.max(r, 0.02), L + e * l);
      }
    }
    for (let k = 0; k < seg; k++) m.quad(b + k, b + k + 1, b + seg + 2 + k, b + seg + 1 + k);
    L += l;
  }
}

export function sweep(m, pts, prof, up = [0, 1, 0], o = {}) {
  const n = pts.length;
  let L = [0];
  const F = pts.map((p, i) => {
    const T = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    let S = cross(up, T);
    if (len(S) < 1e-4) S = anyPerp(T);
    S = o.side ? norm(o.side) : norm(S);
    const U = norm(cross(T, S));
    if (i) L.push(L[i - 1] + len(sub(p, pts[i - 1])));
    return { S: cross(U, T), U, T };
  });
  const P = (i, q) => madd(madd(pts[i], F[i].S, q[0]), F[i].U, q[1]);
  for (let k = 0; k < prof.length; k++) {
    const a = prof[k],
      c = prof[(k + 1) % prof.length],
      ex = c[0] - a[0],
      ey = c[1] - a[1],
      l = Math.hypot(ex, ey);
    if (l < 1e-6) continue;
    const b = m.n;
    for (let i = 0; i < n; i++) {
      o.fn?.(i / (n - 1), i);
      const nn = norm(add(scale(F[i].S, ey / l), scale(F[i].U, -ex / l)));
      m.vp(P(i, a), nn, 0, L[i]);
      m.vp(P(i, c), nn, l, L[i]);
    }
    for (let i = 0; i < n - 1; i++) {
      const q = b + i * 2;
      m.quad(q, q + 1, q + 3, q + 2);
    }
  }
}
export function packInst(list) {
  const a = new Float32Array(list.length * 16);
  list.forEach((e, i) => {
    a.set(e.xf ?? e, i * 16);
    if (e.p) a.set(e.p, i * 16 + 12);
  });
  return a;
}
