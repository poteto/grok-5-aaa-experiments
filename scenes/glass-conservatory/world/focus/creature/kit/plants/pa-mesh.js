import { V } from '../core.js';

export const { add, sub, mul, mad, dot, cross, len, norm, mix: vmix } = V;
export const UP = [0, 1, 0];
export function perp(d) {
  return norm(cross(d, Math.abs(d[1]) < 0.9 ? UP : [1, 0, 0]));
}
export function rot(v, axis, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    k = dot(axis, v) * (1 - c),
    x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
}
export const ortho = (v, n) => norm(mad(v, n, -dot(v, n)));
export const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
    u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
    u * u * a[2] + 2 * u * t * b[2] + t * t * c[2],
  ];
};

export class Mesh {
  constructor(cap = 110000) {
    this.cap = cap;
    this.n = 0;
    this.ni = 0;
    this.alloc(cap);
    this.I = new Uint32Array(cap * 6);
    this.bones = [];
    this.cr = 1;
    this.cg = 1;
    this.cb = 1;
    this.ao = 1;
    this.rough = 0.5;
    this.trans = 1;
    this.kind = 0;
    this.sheen = 0;
    this.ba = 0;
    this.bb = 0;
    this.bw = 1;
    this.soft = 0;
  }
  alloc(cap) {
    const g = (o, k) => {
      const a = new Float32Array(cap * k);
      if (o) a.set(o);
      return a;
    };
    this.P = g(this.P, 3);
    this.N = g(this.N, 3);
    this.T = g(this.T, 2);
    this.C = g(this.C, 4);
    this.E = g(this.E, 4);
    this.S = g(this.S, 4);
    this.cap = cap;
  }
  bone(parent, head, tail, kind, mass, hz, damp, area) {
    this.bones.push({ parent, head: [...head], tail: [...tail], kind, mass, hz, damp, area });
    return this.bones.length - 1;
  }
  mat(kind, rough, trans, sheen) {
    this.kind = kind;
    this.rough = rough;
    this.trans = trans;
    this.sheen = sheen;
  }
  col(r, g = r, b = r) {
    this.cr = Math.min(1, r);
    this.cg = Math.min(1, g);
    this.cb = Math.min(1, b);
  }
  bind(a, b = a, w = 1, soft = 0) {
    this.ba = a;
    this.bb = b;
    this.bw = w;
    this.soft = soft;
  }
  v(x, y, z, u, t) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const i = this.n++,
      i3 = i * 3,
      i4 = i * 4;
    this.P[i3] = x;
    this.P[i3 + 1] = y;
    this.P[i3 + 2] = z;
    this.T[i * 2] = u;
    this.T[i * 2 + 1] = t;
    const C = this.C;
    C[i4] = this.cr;
    C[i4 + 1] = this.cg;
    C[i4 + 2] = this.cb;
    C[i4 + 3] = this.ao;
    const E = this.E;
    E[i4] = this.rough;
    E[i4 + 1] = this.trans;
    E[i4 + 2] = this.kind;
    E[i4 + 3] = this.sheen;
    const S = this.S;
    S[i4] = this.ba;
    S[i4 + 1] = this.bb;
    S[i4 + 2] = this.bw;
    S[i4 + 3] = this.soft;
    return i;
  }
  tv(p, R, u, v) {
    return this.v(p[0], p[1], p[2], R.u0 + R.du * u, R.v0 + R.dv * (1 - v));
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const I = new Uint32Array(this.I.length * 2);
      I.set(this.I);
      this.I = I;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  grid(s, rows, cols, flip = false) {
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < cols - 1; j++) {
        const a = s + i * cols + j,
          b = a + 1,
          c = a + cols + 1,
          d = a + cols;
        if (flip) {
          this.tri(a, c, b);
          this.tri(a, d, c);
        } else {
          this.tri(a, b, c);
          this.tri(a, c, d);
        }
      }
  }
  tube(
    pts,
    sides,
    rad,
    R,
    { hook = null, v0 = 0, v1 = 1, cap = false, lobe = 0, lobes = 5, twist = 0, vAt = null } = {},
  ) {
    const s = this.n,
      n = pts.length,
      cols = sides + 1;
    let d = norm(sub(pts[1], pts[0])),
      x = perp(d);
    for (let i = 0; i < n; i++) {
      d = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
      x = ortho(x, d);
      const y = cross(d, x),
        f = i / (n - 1);
      if (hook) hook(f, i);
      const r = rad(f, i),
        p = pts[i];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2,
          rr = lobe ? r * (1 + lobe * Math.cos(lobes * (a - twist * f))) : r,
          c = Math.cos(a) * rr,
          e = Math.sin(a) * rr;
        this.v(
          p[0] + x[0] * c + y[0] * e,
          p[1] + x[1] * c + y[1] * e,
          p[2] + x[2] * c + y[2] * e,
          R.u0 + R.du * (j / sides),
          R.v0 + R.dv * (1 - (vAt ? vAt(i) : v0 + (v1 - v0) * f)),
        );
      }
    }
    this.grid(s, n, cols);
    this.seams.push(s, n, cols);
    if (cap) {
      const p = mad(pts[n - 1], d, rad(1, n - 1) * 0.6),
        c = this.tv(p, R, 0.5, v1),
        l = s + (n - 1) * cols;
      for (let j = 0; j < sides; j++) this.tri(l + j, l + j + 1, c);
    }
    return s;
  }
  seams = [];
  finish() {
    const { P, N, I, n, ni } = this;
    for (let t = 0; t < ni; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
    }
    for (let k = 0; k < this.seams.length; k += 3) {
      const s = this.seams[k],
        rows = this.seams[k + 1],
        cols = this.seams[k + 2];
      for (let i = 0; i < rows; i++) {
        const a = (s + i * cols) * 3,
          b = a + (cols - 1) * 3;
        for (let q = 0; q < 3; q++) N[a + q] = N[b + q] = N[a + q] + N[b + q];
      }
    }
    for (let i = 0; i < n * 3; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]);
      if (l > 1e-20) {
        N[i] /= l;
        N[i + 1] /= l;
        N[i + 2] /= l;
      } else {
        N[i] = 0;
        N[i + 1] = 1;
        N[i + 2] = 0;
      }
    }
  }
  build() {
    const n = this.n;
    return {
      geometry: {
        position: this.P.slice(0, n * 3),
        normal: this.N.slice(0, n * 3),
        uv: this.T.slice(0, n * 2),
        color: this.C.slice(0, n * 4),
        extra: this.E.slice(0, n * 4),
        wind: new Float32Array(n * 4),
        index: this.I.slice(0, this.ni),
      },
      skin: this.S.slice(0, n * 4),
    };
  }
}
