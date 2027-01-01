//
import * as L from '../../../layout.js';
import * as G from '../../../world/geo/ascent.js';
import { add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, UP } from '../kit.js';
export { add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, UP };

//
export const M = {
  ASH: 0,
  RUB: 1,
  MORT: 2,
  STONE: 3,
  DRESS: 4,
  IRON: 5,
  PLANT: 6,
  EARTH: 7,
  HOLE: 8,
  SOFF: 9,
  DRY: 10,
  ROCK: 11,
  PAINT: 12,
  WOOD: 13,
  CLIFF: 14,
};
//
export const K = { ASH: 0, DRESS: 1, RUB: 2, FIX: 3, VOUS: 4, ROCKY: 5, SLATE: 6 };
export const VW = 20,
  IW = 32;
export const n2 = (x, y, k = 0) => 0.5 + 0.5 * G.vn(x, y, k);
export const f2 = (x, y, k = 0, o = 3) => G.fbm(x, y, k, o);
export const h2 = (a, b, c = 0) => G.hash(a, b, c);

class Buf {
  constructor(n = 1 << 16, T = Float32Array) {
    this.a = new T(n);
    this.n = 0;
    this.T = T;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new this.T(Math.max(this.a.length * 2, this.n + k));
      b.set(this.a);
      this.a = b;
    }
    return this.a;
  }
  out() {
    return this.a.slice(0, this.n);
  }
}

/*                                                */
export function trackFrame(s0, s1) {
  const st = 0.5,
    n = Math.ceil((s1 - s0) / st) + 2,
    T = new Float64Array(n * 5);
  for (let i = 0; i < n; i++) {
    const s = s0 + i * st,
      p = L.trackPos(s),
      t = L.trackTangent(s),
      h = Math.hypot(t[0], t[2]);
    T.set([p[0], p[1], p[2], t[0] / h, t[2] / h], i * 5);
  }
  const o = [0, 0, 0, 0, 0];
  const at = (s) => {
    const f = clamp((s - s0) / st, 0, n - 1.001),
      i = f | 0,
      u = f - i,
      a = i * 5;
    for (let k = 0; k < 5; k++) o[k] = T[a + k] + (T[a + 5 + k] - T[a + k]) * u;
    return o;
  };
  return {
    s0,
    s1,
    rail: (s) => at(s)[1],
    /*                            */
    P(s, l, y) {
      const f = at(s);
      return [f[0] - f[4] * l, f[1] + y, f[2] + f[3] * l];
    },
    /*                          */
    A(s, l, Y) {
      const f = at(s);
      return [f[0] - f[4] * l, Y, f[2] + f[3] * l];
    },
    H(s) {
      const f = at(s);
      return nrm([f[3], 0, f[4]]);
    },
    R(s) {
      const f = at(s);
      return nrm([-f[4], 0, f[3]]);
    },
    /*                                    */
    D(s, a, b, c) {
      const f = at(s);
      return [f[3] * a - f[4] * b, c, f[4] * a + f[3] * b];
    },
  };
}

export class Geo {
  constructor() {
    this.V = new Buf(1 << 22);
    this.I = new Buf(1 << 18, Uint32Array);
    this.nv = 0;
    this.inst = new Map(); //
    this.tpl = {};
    this.cur = {
      mat: M.ASH,
      ao: 1,
      depth: 20,
      hag: 20,
      soot: 0,
      lime: 0,
      damp: 0,
      grow: 0,
      s: 0,
      l: 0,
      tone: 0.5,
      aux: 0,
    };
    this.attr = null; //
    this.ranges = [];
    this.count = 0;
  }
  set(o) {
    Object.assign(this.cur, o);
    return this;
  }
  vert(p, n, u, v, o) {
    const c = this.cur;
    if (this.attr) this.attr(p, u, v, c);
    if (o) Object.assign(c, o);
    const a = this.V.need(VW);
    let i = this.V.n;
    a[i++] = p[0];
    a[i++] = p[1];
    a[i++] = p[2];
    a[i++] = c.mat;
    a[i++] = n[0];
    a[i++] = n[1];
    a[i++] = n[2];
    a[i++] = c.ao;
    a[i++] = u;
    a[i++] = v;
    a[i++] = c.depth;
    a[i++] = c.hag;
    a[i++] = c.soot;
    a[i++] = c.lime;
    a[i++] = c.damp;
    a[i++] = c.grow;
    a[i++] = c.s;
    a[i++] = c.l;
    a[i++] = c.tone;
    a[i++] = c.aux;
    this.V.n = i;
    return this.nv++;
  }
  raw(arr) {
    const a = this.V.need(VW);
    a.set(arr, this.V.n);
    this.V.n += VW;
    return this.nv++;
  }
  tri(a, b, c) {
    const I = this.I.need(3);
    I[this.I.n++] = a;
    I[this.I.n++] = b;
    I[this.I.n++] = c;
  }
  pos(k) {
    const a = this.V.a,
      i = k * VW;
    return [a[i], a[i + 1], a[i + 2]];
  }
  nor(k) {
    const a = this.V.a,
      i = k * VW;
    return [a[i + 4], a[i + 5], a[i + 6]];
  }
  /*                                            */
  quad(a, b, c, d) {
    const A = this.pos(a),
      n = cross(sub(this.pos(c), A), sub(this.pos(d), this.pos(b)));
    if (dot(n, this.nor(a)) < 0) {
      this.tri(a, c, b);
      this.tri(a, d, c);
    } else {
      this.tri(a, b, c);
      this.tri(a, c, d);
    }
  }
  /*               */
  poly(P, N, UV, o) {
    let n = nrm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
    if (len(n) < 0.5 && P[3]) n = nrm(cross(sub(P[2], P[0]), sub(P[3], P[0])));
    let flip = false;
    if (N && dot(n, N) < 0) {
      flip = true;
      n = mul(n, -1);
    }
    if (!UV) {
      const t = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : nrm(cross(UP, n)),
        b = cross(n, t);
      UV = P.map((p) => [dot(p, t), dot(p, b)]);
    }
    const id = P.map((p, k) => this.vert(p, n, UV[k][0], UV[k][1], Array.isArray(o) ? o[k] : o));
    for (let k = 1; k + 1 < id.length; k++)
      flip ? this.tri(id[0], id[k + 1], id[k]) : this.tri(id[0], id[k], id[k + 1]);
  }
  /*                                                                                                                */
  grid(ni, nj, fn, out = UP, skip) {
    const Q = [];
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) Q.push(fn(i, j));
    const at = (i, j) => Q[clamp(i, 0, ni) * (nj + 1) + clamp(j, 0, nj)][0];
    const id = [];
    for (let i = 0; i <= ni; i++)
      for (let j = 0; j <= nj; j++) {
        const q = Q[i * (nj + 1) + j];
        let n = q[4];
        if (!n) {
          n = nrm(cross(sub(at(i + 1, j), at(i - 1, j)), sub(at(i, j + 1), at(i, j - 1))));
          const o = typeof out === 'function' ? out(i, j, q[0]) : out;
          if (dot(n, o) < 0) n = mul(n, -1);
        }
        id.push(this.vert(q[0], n, q[1], q[2], q[3]));
      }
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        if (skip && skip(i, j)) continue;
        const a = i * (nj + 1) + j,
          b = a + nj + 1;
        this.quad(id[a], id[b], id[b + 1], id[a + 1]);
      }
  }
  /*                                      */
  box(c, X, Y, Z, o, skipBottom = false) {
    const ax = [X, Y, Z];
    for (let k = 0; k < 3; k++)
      for (const sg of [-1, 1]) {
        if (skipBottom && k === 1 && sg < 0) continue;
        const N = mul(ax[k], sg),
          A = ax[(k + 1) % 3],
          B = ax[(k + 2) % 3],
          m = add(c, N),
          la = len(A),
          lb = len(B);
        const P = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        //
        const sw = Math.abs(A[1]) / (la || 1) > Math.abs(B[1]) / (lb || 1);
        const off = c[0] * 0.37 + c[2] * 0.11;
        this.poly(
          P.map(([i, j]) => mad(mad(m, A, i), B, j)),
          N,
          P.map(([i, j]) => (sw ? [j * lb + off, i * la + c[1]] : [i * la + off, j * lb + c[1]])),
          o,
        );
      }
  }
  /*                                                                */
  bar(a, b, w, d, hint = UP, o, caps = true) {
    const v = sub(b, a),
      L = len(v);
    if (L < 1e-4) return;
    const X = mul(v, 1 / L);
    let Y = mad(hint, X, -dot(hint, X));
    if (len(Y) < 1e-3) Y = cross(X, [1, 0, 0.3]);
    Y = nrm(Y);
    const Z = cross(X, Y),
      c = mix(a, b, 0.5);
    const S = [
      [Y, Z, w, d],
      [Z, mul(Y, -1), d, w],
      [mul(Y, -1), mul(Z, -1), w, d],
      [mul(Z, -1), Y, d, w],
    ];
    let acc = 0;
    for (const [N, T, hn, ht] of S) {
      const m = mad(c, N, hn),
        P = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
      this.poly(
        P.map(([i, j]) => mad(mad(m, X, (i * L) / 2), T, j * ht)),
        N,
        P.map(([i, j]) => [((i + 1) * L) / 2 + c[0], acc + (j + 1) * ht]),
        o,
      );
      acc += 2 * ht;
    }
    if (caps)
      for (const sg of [-1, 1]) {
        const m = mad(c, X, (sg * L) / 2);
        this.poly(
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([i, j]) => mad(mad(m, Y, i * w), Z, j * d)),
          mul(X, sg),
          null,
          o,
        );
      }
  }
  /*               */
  tube(a, b, r0, r1 = r0, n = 8, o, caps = true) {
    const v = sub(b, a),
      L = len(v);
    if (L < 1e-4) return;
    const X = mul(v, 1 / L),
      Y = nrm(cross(X, Math.abs(X[1]) < 0.9 ? UP : [1, 0, 0])),
      Z = cross(X, Y);
    const dir = (j) => {
      const t = (j / n) * 6.2832;
      return add(mul(Y, Math.cos(t)), mul(Z, Math.sin(t)));
    };
    this.grid(1, n, (i, j) => {
      const d = dir(j);
      return [mad(i ? b : a, d, i ? r1 : r0), i * L + c0(a), (j / n) * 6.28 * r0, o, d];
    });
    if (caps)
      for (const [p, r, sg] of [
        [a, r0, -1],
        [b, r1, 1],
      ])
        if (r > 0.004)
          this.poly(
            Array.from({ length: n }, (_, j) => mad(p, dir(j), r)),
            mul(X, sg),
            null,
            o,
          );
  }
  range(fn) {
    const a = this.I.n;
    fn();
    return [a, this.I.n - a];
  }
  /* 
                                                                                           
                                                                                                           
   */
  put(t, o, X, Y, Z, q) {
    const key = q.key || t + '|' + Math.floor((q.s ?? 0) / 12) + '|' + Math.floor(o[1] / 14);
    let c = this.inst.get(key);
    if (!c) this.inst.set(key, (c = { t, b: new Buf(IW * 32), lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    //
    if (q.ghost) {
      const r = Math.max(len(X), len(Y)) + len(Z);
      for (let k = 0; k < 3; k++) {
        c.lo[k] = Math.min(c.lo[k], o[k] - r);
        c.hi[k] = Math.max(c.hi[k], o[k] + r);
      }
      return key;
    }
    const a = c.b.need(IW);
    let i = c.b.n;
    a[i++] = o[0];
    a[i++] = o[1];
    a[i++] = o[2];
    a[i++] = q.seed ?? 0.5;
    a[i++] = X[0];
    a[i++] = X[1];
    a[i++] = X[2];
    a[i++] = q.s ?? 0;
    a[i++] = Y[0];
    a[i++] = Y[1];
    a[i++] = Y[2];
    a[i++] = q.l ?? 0;
    a[i++] = Z[0];
    a[i++] = Z[1];
    a[i++] = Z[2];
    a[i++] = q.aux ?? 0;
    a[i++] = q.tone ?? 0.5;
    a[i++] = q.hue ?? 0.5;
    a[i++] = q.taper ?? 0;
    a[i++] = q.kind ?? 0;
    a[i++] = q.u ?? 0;
    a[i++] = q.v ?? 0;
    a[i++] = q.depth ?? 20;
    a[i++] = q.hag ?? 20;
    a[i++] = q.soot ?? 0;
    a[i++] = q.lime ?? 0;
    a[i++] = q.damp ?? 0;
    a[i++] = q.ao ?? 1;
    a[i++] = q.sl ?? 0;
    a[i++] = q.sr ?? 0;
    a[i++] = q.rough ?? 1;
    a[i++] = q.grow ?? 0;
    c.b.n = i;
    this.count++;
    if (q.key) return;
    const r = Math.max(len(X), len(Y)) + len(Z);
    for (let k = 0; k < 3; k++) {
      c.lo[k] = Math.min(c.lo[k], o[k] - r);
      c.hi[k] = Math.max(c.hi[k], o[k] + r);
    }
  }
}
const c0 = (a) => (a[0] * 0.71 + a[2] * 0.37) % 10;

//
/*                                                                                                              */
function stoneTpl(g, nSide, rings) {
  return g.range(() => {
    //
    const loop = [];
    const C = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < nSide; i++) {
        const a = C[k],
          b = C[(k + 1) % 4],
          t = i / nSide;
        loop.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
      }
    const N = loop.length,
      ids = [];
    for (const [ins, z, tilt, ao, fr] of rings) {
      ids.push(
        loop.map(([x, y]) => {
          const dx = Math.abs(x) > 0.999 ? x : 0,
            dy = Math.abs(y) > 0.999 ? y : 0;
          return g.raw([x, y, fr, M.STONE, dx, dy, tilt, ao, ins, z, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        }),
      );
    }
    for (let r = 0; r + 1 < ids.length; r++)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N,
          A = ids[r],
          B = ids[r + 1];
        g.tri(A[i], A[j], B[j]);
        g.tri(A[i], B[j], B[i]);
      }
    const last = ids[ids.length - 1];
    if (N === 4) {
      g.tri(last[0], last[1], last[2]);
      g.tri(last[0], last[2], last[3]);
    } else {
      const c = g.raw([0, 0, 1, M.STONE, 0, 0, 0, 1, 0, 1.08, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      for (let i = 0; i < N; i++) g.tri(last[i], last[(i + 1) % N], c);
    }
  });
}

/*                                                                                                  */
function plantTpl(g, kind, lod, seed) {
  const R = rng(seed);
  const V = (p, n, t, w, id, ao) =>
    g.raw([p[0], p[1], p[2], M.PLANT, n[0], n[1], n[2], ao, t, w, id, kind, 0, 0, 0, 0, 0, 0, 0, 0]);
  const blade = (base, dir, L, wid, droop, seg, id, shape = 0) => {
    const side = nrm(cross(dir, [R.s(0.3), 1, R.s(0.3)]));
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const p = [base[0] + dir[0] * L * t, base[1] + dir[1] * L * t - droop * L * t * t, base[2] + dir[2] * L * t];
      const w =
        wid *
        (shape === 0
          ? 1 - t * t * 0.95
          : shape === 1
            ? Math.sin(Math.PI * Math.min(0.98, 0.12 + t * 0.88))
            : (1 - t) * (i % 2 ? 0.55 : 1) + 0.05);
      const n = nrm([p[0] * 1.5, 0.8 + p[1], p[2] * 1.5]);
      const ao = 0.35 + 0.65 * t;
      if (i === seg) {
        const c = V(p, n, t, 0, id, ao);
        g.tri(prev[0], prev[1], c);
        break;
      }
      const cur = [V(mad(p, side, -w), n, t, -1, id, ao), V(mad(p, side, w), n, t, 1, id, ao)];
      if (prev) {
        g.tri(prev[0], prev[1], cur[1]);
        g.tri(prev[0], cur[1], cur[0]);
      }
      prev = cur;
    }
  };
  return g.range(() => {
    if (kind === 0) {
      //
      const n = lod ? 7 : 22;
      for (let i = 0; i < n; i++) {
        const a = R() * 6.283,
          r = R() * 0.12,
          sp = R.r(0.15, 0.9);
        blade(
          [Math.cos(a) * r, -0.05, Math.sin(a) * r],
          nrm([Math.cos(a) * sp, 1, Math.sin(a) * sp]),
          R.r(0.6, 1.15),
          lod ? 0.09 : 0.035,
          R.r(0.2, 0.7),
          lod ? 2 : 3,
          R(),
        );
      }
    } else if (kind === 1) {
      //
      const n = lod ? 5 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + R.s(0.3);
        blade(
          [0, 0, 0],
          nrm([Math.cos(a), R.r(0.6, 1.3), Math.sin(a)]),
          R.r(0.7, 1.1),
          lod ? 0.2 : 0.16,
          R.r(0.5, 0.9),
          lod ? 2 : 7,
          R(),
          lod ? 1 : 2,
        );
      }
    } else if (kind === 2) {
      //
      const n = lod ? 14 : 70;
      for (let i = 0; i < n; i++) {
        const a = R() * 6.283,
          e = Math.acos(1 - R() * 1.15),
          rr = R.r(0.55, 1);
        const d = [Math.cos(a) * Math.sin(e), Math.cos(e), Math.sin(a) * Math.sin(e)];
        const c = [d[0] * 0.6 * rr, 0.35 + d[1] * 0.55 * rr, d[2] * 0.6 * rr];
        const sz = lod ? 0.26 : R.r(0.1, 0.17),
          t1 = nrm(cross(d, [R.s(), R.s(), R.s()])),
          t2 = nrm(add(cross(d, t1), mul(d, 0.6)));
        const n3 = nrm(add(d, [0, 0.4, 0])),
          id = R(),
          ao = 0.4 + 0.6 * (rr - 0.5) * 2;
        const q = [
          V(mad(c, t2, -sz), n3, 0, 0, id, ao),
          V(mad(c, t1, sz * 0.6), n3, 0.5, 1, id, ao),
          V(mad(c, t2, sz * 1.2), n3, 1, 0, id, ao),
          V(mad(c, t1, -sz * 0.6), n3, 0.5, -1, id, ao),
        ];
        g.tri(q[0], q[1], q[2]);
        g.tri(q[0], q[2], q[3]);
      }
      if (!lod)
        for (let i = 0; i < 5; i++) {
          const a = R() * 6.283;
          blade([0, -0.05, 0], nrm([Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6]), 0.6, 0.02, 0.1, 2, -1);
        }
    } else {
      //
      const n = lod ? 4 : 7;
      for (let i = 0; i < n; i++) {
        const x0 = R.s(0.4),
          L = R.r(0.5, 1.2),
          m = lod ? 4 : 12,
          id = R();
        for (let k = 0; k < m; k++) {
          const t = k / m,
            c = [x0 + Math.sin(t * 5 + i) * 0.06, -t * L, 0.05 + 0.1 * Math.sin(t * 3) + R() * 0.05];
          const sz = (lod ? 0.16 : 0.09) * (1 - t * 0.5),
            a = R() * 6.283,
            t1 = [Math.cos(a), Math.sin(a), 0.2],
            t2 = [-Math.sin(a), Math.cos(a), -0.2],
            nn = nrm([R.s(0.5), 0.5, 1]);
          const q = [
            V(mad(c, t2, -sz), nn, t, 0, id, 0.8),
            V(mad(c, t1, sz * 0.7), nn, t, 1, R(), 0.9),
            V(mad(c, t2, sz), nn, t, 0, id, 1),
            V(mad(c, t1, -sz * 0.7), nn, t, -1, id, 0.9),
          ];
          g.tri(q[0], q[1], q[2]);
          g.tri(q[0], q[2], q[3]);
        }
      }
    }
  });
}

/*                                  */
function rockTpl(g, det, seed) {
  const R = rng(seed);
  //
  const t = (1 + Math.sqrt(5)) / 2;
  let P = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(nrm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  const planes = Array.from({ length: 11 }, () => [nrm([R.s(), R.s(), R.s()]), R.r(0.55, 0.85)]);
  for (let d = 0; d < det; d++) {
    const mid = new Map(),
      nf = [];
    const m = (a, b) => {
      const k = a < b ? a * 9999 + b : b * 9999 + a;
      if (!mid.has(k)) {
        mid.set(k, P.length);
        P.push(nrm(mix(P[a], P[b], 0.5)));
      }
      return mid.get(k);
    };
    for (const [a, b, c] of F) {
      const ab = m(a, b),
        bc = m(b, c),
        ca = m(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = nf;
  }
  const Q = P.map((p) => {
    let r = 1.25;
    for (const [n, d] of planes) {
      const k = dot(p, n);
      if (k > 0.05) r = Math.min(r, d / k);
    }
    return mul(p, r * (1 + 0.06 * G.vn(p[0] * 3 + seed, p[2] * 3 + p[1], 5)));
  });
  return g.range(() => {
    for (const f of F) {
      const [a, b, c] = f.map((i) => Q[i]),
        n = nrm(cross(sub(b, a), sub(c, a)));
      const id = [a, b, c].map((p) =>
        g.raw([
          p[0],
          p[1],
          p[2],
          M.ROCK,
          ...nrm(mix(n, nrm(p), 0.25)),
          clamp(0.55 + 0.5 * (p[1] + 0.5)),
          p[0] + p[2] * 0.7,
          p[1] + p[2] * 0.4,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
        ]),
      );
      g.tri(...id);
    }
  });
}

export function templates(g) {
  //
  g.tpl.stone = [
    stoneTpl(g, 5, [
      [0, -0.6, 1.6, 0.45, 0],
      [0, 0.3, 1.3, 0.7, 0],
      [0.018, 0.62, 0.9, 0.88, 0],
      [0.05, 0.86, 0.5, 1, 0.05],
      [0.09, 0.98, 0.2, 1, 0.3],
      [0.1, 1.04, 0.05, 1, 0.65],
    ]),
    stoneTpl(g, 2, [
      [0, -0.6, 1.4, 0.5, 0],
      [0, 0.35, 1.1, 0.75, 0],
      [0.05, 0.9, 0.45, 1, 0.1],
      [0.08, 1.0, 0.1, 1, 0.55],
    ]),
    stoneTpl(g, 1, [
      [0, -0.4, 1.2, 0.6, 0],
      [0.01, 0.5, 0.8, 0.85, 0],
      [0.06, 1.0, 0.25, 1, 0.1],
    ]),
  ];
  ['grass', 'fern', 'shrub', 'creep'].forEach((k, i) => {
    g.tpl[k] = [plantTpl(g, i, 0, 11 + i), plantTpl(g, i, 1, 11 + i)];
  });
  for (let i = 0; i < 3; i++) g.tpl['rock' + i] = [rockTpl(g, 2, 40 + i), rockTpl(g, 1, 40 + i), rockTpl(g, 0, 40 + i)];
  g.tpl.chip = [chipTpl(g, 4, 7)];
}

/*                                                                                        */
function chipTpl(g, n, seed) {
  const R = rng(seed),
    B = [],
    T = [],
    sh = [R.s(0.3), R.s(0.3)];
  for (let i = 0; i < n; i++) {
    const a = ((i + R.s(0.25)) / n) * 6.2832,
      r = R.r(0.85, 1.15),
      k = R.r(0.4, 0.7);
    B.push([Math.cos(a) * r, -0.35, Math.sin(a) * r]);
    T.push([Math.cos(a + 0.3) * r * k + sh[0], R.r(0.45, 0.8), Math.sin(a + 0.3) * r * k + sh[1]]);
  }
  const tri = (a, b, c) => {
    let nn = nrm(cross(sub(b, a), sub(c, a)));
    if (dot(nn, [a[0] + b[0] + c[0], a[1] + b[1] + c[1] + 1.5, a[2] + b[2] + c[2]]) < 0) {
      nn = mul(nn, -1);
      [b, c] = [c, b];
    }
    g.tri(
      ...[a, b, c].map((p) =>
        g.raw([
          p[0],
          p[1],
          p[2],
          M.ROCK,
          ...nn,
          p[1] < 0 ? 0.45 : 1,
          p[0] * 3,
          p[2] * 3 + p[1],
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
        ]),
      ),
    );
  };
  return g.range(() => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(B[i], B[j], T[j]);
      tri(B[i], T[j], T[i]);
    }
    for (let i = 1; i + 1 < n; i++) tri(T[0], T[i], T[i + 1]);
  });
}
