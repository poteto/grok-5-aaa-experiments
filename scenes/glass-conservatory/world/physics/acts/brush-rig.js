import { add, sub, scale, madd, dot, cross, len, norm, rotateAxis } from '../../gen/plants-flora.js';
import { resampleLine, curve } from '../rig.js';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const basis = (x, y, z, o) => [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
export const ap = (M, p) => [0, 4, 8].map((o) => M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3]);
export const ad = (M, p) => [0, 4, 8].map((o) => M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2]);
export function mul(A, B) {
  const o = new Array(12);
  for (let r = 0; r < 12; r += 4)
    for (let j = 0; j < 4; j++)
      o[r + j] = A[r] * B[j] + A[r + 1] * B[4 + j] + A[r + 2] * B[8 + j] + (j === 3 ? A[r + 3] : 0);
  return o;
}
export const inv = (M) => {
  const R = [M[0], M[4], M[8], 0, M[1], M[5], M[9], 0, M[2], M[6], M[10], 0],
    t = ad(R, [M[3], M[7], M[11]]);
  return (t.forEach((v, i) => (R[i * 4 + 3] = -v)), R);
};
export const rot = (ax, a) =>
  basis(rotateAxis([1, 0, 0], ax, a), rotateAxis([0, 1, 0], ax, a), rotateAxis([0, 0, 1], ax, a), [0, 0, 0]);
export const move = (R, from, to) => {
  const q = ad(R, from),
    M = R.slice();
  for (let i = 0; i < 3; i++) M[i * 4 + 3] = to[i] - q[i];
  return M;
};
export const sideFrame = (T, side, o) => {
  const x = norm(T),
    z = norm(madd(side, x, -dot(side, x)));
  return basis(x, cross(z, x), z, o);
};
export const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

const hash = (n, s) => {
  const v = Math.sin(n * 127.1 + s * 311.7) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};
export const wander = (t, s, f) => {
  const x = t * f,
    i = Math.floor(x),
    u = x - i;
  return mix(hash(i, s), hash(i + 1, s), u * u * (3 - 2 * u));
};

export class Spine {
  constructor(pts, n, up) {
    this.n = n;
    this.set(pts.length === n + 1 ? pts : resampleLine(curve(pts, 24), n), up);
  }
  set(P, up = this.up) {
    this.P = P;
    this.up = up;
    this.l = P.slice(1).reduce((a, p, i) => a + len(sub(p, P[i])), 0) / this.n;
    const h = sub(P[this.n], P[0]);
    this.h = norm([h[0], 0, h[2]]);
    this.ax = norm(cross(this.h, [0, 1, 0]));
    this.F = P.slice(1).map((p, i) => sideFrame(sub(p, P[i]), up, P[i]));
    this.I = this.F.map(inv);
  }
  fit(built, id, T) {
    const A = this.P.map(() => [0, 0, 0, 0, 0, 0]),
      n = this.n;
    for (const p of built.parts)
      for (let v = 0; v < p.skin.length / 2; v += 2) {
        if (p.skin[v * 2] !== id) continue;
        const i = Math.min(n - 1, (p.skin[v * 2 + 1] * n) | 0),
          F = this.F[i],
          G = p.geometry.position;
        const d = sub(ap(T, [G[v * 3], G[v * 3 + 1], G[v * 3 + 2]]), this.at(p.skin[v * 2 + 1])),
          y = d[0] * F[1] + d[1] * F[5] + d[2] * F[9],
          z = d[0] * F[2] + d[1] * F[6] + d[2] * F[10];
        A[i][0] += z * z - y * y;
        A[i][1] += 2 * y * z;
      }
    const c = A.slice(0, n).map((_, i) => {
      let x = 0.002,
        y = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
        x += A[j][0];
        y += A[j][1];
      }
      return clamp(0.5 * Math.atan2(y, x), -0.9, 0.9);
    });
    this.F = this.I.map((_, i) => {
      const F = this.F[i],
        T2 = [F[0], F[4], F[8]];
      return sideFrame(T2, rotateAxis(this.up, T2, -c[i]), this.P[i]);
    });
    this.I = this.F.map(inv);
    return this;
  }
  onto(Q, up = this.up) {
    return this.I.map((I, i) => mul(sideFrame(sub(Q[i + 1], Q[i]), up, Q[i]), I));
  }
  turned(e, y = () => 0) {
    const Q = [this.P[0]];
    for (let i = 0; i < this.n; i++) {
      const t = (i + 0.5) / this.n,
        d = sub(this.P[i + 1], this.P[i]);
      Q.push(add(Q[i], rotateAxis(rotateAxis(d, this.ax, e(t)), [0, 1, 0], y(t))));
    }
    return Q;
  }
  at(t, Q = this.P) {
    const f = clamp(t) * this.n,
      i = Math.min(this.n - 1, f | 0);
    return madd(Q[i], sub(Q[i + 1], Q[i]), f - i);
  }
  bind(t, b0, base = 0) {
    const f = clamp(t) * this.n - 0.5,
      i = Math.floor(f);
    if (i < 0) return [b0, base, f + 1];
    if (i >= this.n - 1) return [b0 + i, b0 + i, 1];
    return [b0 + i + 1, b0 + i, f - i];
  }
}

const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

const torn = (P, Q, I, i) => {
  for (let j = 0; j < 3; j++) {
    const u = I[i + j] * 3,
      v = I[i + ((j + 1) % 3)] * 3,
      x = Q[u] - Q[v],
      y = Q[u + 1] - Q[v + 1],
      z = Q[u + 2] - Q[v + 2],
      l = Math.sqrt(x * x + y * y + z * z);
    if (l > 0.06 && l > 1.8 * Math.hypot(P[u] - P[v], P[u + 1] - P[v + 1], P[u + 2] - P[v + 2])) return true;
  }
  return false;
};
export class Pack {
  constructor() {
    this.m = {};
  }
  add(built, map) {
    for (const p of built.parts) {
      const g = p.geometry,
        n = g.position.length / 3,
        o = (this.m[p.mat] ||= { g: [], b: [], i: [], n: 0 });
      const to = new Int32Array(n).fill(-1),
        keep = [],
        G = { ...g, position: new Float32Array(n * 3), normal: new Float32Array(n * 3) },
        q = [0, 0, 0];
      for (let v = 0; v < n; v++) {
        const P = g.position,
          N = g.normal,
          e3 = v * 3;
        q[0] = P[e3];
        q[1] = P[e3 + 1];
        q[2] = P[e3 + 2];
        const r = map(p.skin[v * 2], p.skin[v * 2 + 1], q);
        if (!r) continue;
        const M = r[0];
        for (let c = 0; c < 3; c++) {
          const e = c * 4;
          G.position[e3 + c] = M[e] * q[0] + M[e + 1] * q[1] + M[e + 2] * q[2] + M[e + 3];
          G.normal[e3 + c] = M[e] * N[e3] + M[e + 1] * N[e3 + 1] + M[e + 2] * N[e3 + 2];
        }
        to[v] = o.n + keep.length;
        keep.push(v);
        o.b.push(r[1][0], r[1][1], r[1][2]);
      }
      for (let i = 0; i < g.index.length; i += 3) {
        const a = to[g.index[i]],
          b = to[g.index[i + 1]],
          c = to[g.index[i + 2]];
        if (a >= 0 && b >= 0 && c >= 0 && !torn(g.position, G.position, g.index, i)) o.i.push(a, b, c);
      }
      o.g.push([G, keep]);
      o.n += keep.length;
    }
  }
  parts() {
    return Object.entries(this.m)
      .filter((e) => e[1].i.length)
      .map(([mat, o]) => {
        const geometry = { index: Uint32Array.from(o.i) };
        for (const ch in STRIDE) {
          const s = STRIDE[ch],
            A = (geometry[ch] = new Float32Array(o.n * s));
          if (ch === 'wind') continue;
          let w = 0;
          for (const [G, keep] of o.g) {
            const S = G[ch];
            for (const v of keep) for (let j = 0; j < s; j++) A[w++] = S[v * s + j];
          }
        }
        return {
          name: 'brush-' + mat,
          mat,
          geometry,
          skin: new Float32Array(o.n * 2).fill(-1),
          bind: Float32Array.from(o.b),
          doubleSided: mat !== 'bark',
        };
      });
  }
}
