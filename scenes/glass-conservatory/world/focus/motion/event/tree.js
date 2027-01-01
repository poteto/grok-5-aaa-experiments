export const G = 9.81,
  AIR = 1.2;

export function expm(x, y, z, o, k = 0) {
  const a = Math.sqrt(x * x + y * y + z * z);
  if (a < 1e-12) {
    o[k] = 1;
    o[k + 1] = -z;
    o[k + 2] = y;
    o[k + 3] = z;
    o[k + 4] = 1;
    o[k + 5] = -x;
    o[k + 6] = -y;
    o[k + 7] = x;
    o[k + 8] = 1;
    return o;
  }
  const c = Math.cos(a),
    s = Math.sin(a) / a,
    t = (1 - c) / (a * a);
  o[k] = c + t * x * x;
  o[k + 1] = t * x * y - s * z;
  o[k + 2] = t * x * z + s * y;
  o[k + 3] = t * x * y + s * z;
  o[k + 4] = c + t * y * y;
  o[k + 5] = t * y * z - s * x;
  o[k + 6] = t * x * z - s * y;
  o[k + 7] = t * y * z + s * x;
  o[k + 8] = c + t * z * z;
  return o;
}
function mm(A, a, B, b, O, o) {
  for (let i = 0; i < 3; i++) {
    const p = A[a + 3 * i],
      q = A[a + 3 * i + 1],
      r = A[a + 3 * i + 2];
    O[o + 3 * i] = p * B[b] + q * B[b + 3] + r * B[b + 6];
    O[o + 3 * i + 1] = p * B[b + 1] + q * B[b + 4] + r * B[b + 7];
    O[o + 3 * i + 2] = p * B[b + 2] + q * B[b + 5] + r * B[b + 8];
  }
}

function rmr(R, r, M, m, O, o, T) {
  mm(R, r, M, m, T, 0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      O[o + 3 * i + j] = T[3 * i] * R[r + 3 * j] + T[3 * i + 1] * R[r + 3 * j + 1] + T[3 * i + 2] * R[r + 3 * j + 2];
}
export function inv3(A, a, O, o) {
  const a0 = A[a],
    a1 = A[a + 1],
    a2 = A[a + 2],
    a3 = A[a + 3],
    a4 = A[a + 4],
    a5 = A[a + 5],
    a6 = A[a + 6],
    a7 = A[a + 7],
    a8 = A[a + 8];
  const c0 = a4 * a8 - a5 * a7,
    c1 = a5 * a6 - a3 * a8,
    c2 = a3 * a7 - a4 * a6,
    d = 1 / (a0 * c0 + a1 * c1 + a2 * c2);
  O[o] = c0 * d;
  O[o + 1] = (a2 * a7 - a1 * a8) * d;
  O[o + 2] = (a1 * a5 - a2 * a4) * d;
  O[o + 3] = c1 * d;
  O[o + 4] = (a0 * a8 - a2 * a6) * d;
  O[o + 5] = (a2 * a3 - a0 * a5) * d;
  O[o + 6] = c2 * d;
  O[o + 7] = (a1 * a6 - a0 * a7) * d;
  O[o + 8] = (a0 * a4 - a1 * a3) * d;
  return O;
}

export class Tree {
  constructor() {
    this.L = [];
  }
  add(l) {
    l.i = this.L.length;
    this.L.push(l);
    return l.i;
  }
  build({ h = 1 / 480, preload = [], alpha = 0.5 } = {}) {
    const n = (this.n = this.L.length),
      F = (k) => new Float64Array(n * k);
    this.h = h;
    this.par = Int32Array.from(this.L.map((l) => l.parent ?? -1));
    this.o0 = F(3);
    this.th = F(3);
    this.v = F(3);
    this.D = F(9);
    this.O = F(3);
    this.K0 = F(9);
    this.I0 = F(9);
    this.c0 = F(3);
    this.m = F(1);
    this.nl = F(1);
    this.ks = F(1).fill(1);
    this.ps = F(1).fill(1);
    this.ms = F(1).fill(1);
    this.pre = F(3);
    this.beta = F(1);
    this.alpha = F(1);
    this.area = F(1);
    this.ny = F(3);
    this.hard = F(1);
    this.ax = F(3);
    this.IA = F(36);
    this.U = F(18);
    this.Di = F(9);
    this.W = F(18);
    this.b = F(6);
    this.u = F(3);
    this.acc = F(6);
    this.vel = F(6);
    this.ext = F(6);
    this.Kw = F(9);
    this.Gw = F(9);
    this.dv = F(3);
    this.r = F(3);
    this.T = new Float64Array(9);
    this.E = new Float64Array(9);
    this.S6 = new Float64Array(36);
    this.Ia = new Float64Array(36);
    this.L.forEach((l, i) => {
      const x = nrm(l.x);
      let y = l.y || [0, 1, 0];
      const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
      y = [y[0] - d * x[0], y[1] - d * x[1], y[2] - d * x[2]];
      if (Math.hypot(...y) < 1e-6) y = Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      y = nrm(y);
      const z = crs(x, y);
      l.x = x;
      l.y = y;
      l.z = z;
      const R = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
      l.R0 = R;
      const diag = (q) => [q[0], 0, 0, 0, q[1], 0, 0, 0, q[2]];
      rmr(R, 0, diag(l.k), 0, this.K0, 9 * i, this.T);
      const com = l.com || [l.o[0] + (x[0] * l.len) / 2, l.o[1] + (x[1] * l.len) / 2, l.o[2] + (x[2] * l.len) / 2];
      const I = l.inertia || [l.mass * 1e-5, (l.mass * l.len * l.len) / 12, (l.mass * l.len * l.len) / 12];
      rmr(R, 0, diag(I), 0, this.I0, 9 * i, this.T);
      for (let j = 0; j < 3; j++) {
        this.o0[3 * i + j] = l.o[j];
        this.c0[3 * i + j] = com[j] - l.o[j];
        this.ny[3 * i + j] = y[j];
        this.ax[3 * i + j] = x[j];
      }
      this.m[i] = l.mass;
      this.area[i] = l.area || 0;
      this.hard[i] = l.hard ?? 0;
    });
    const M = Float64Array.from(this.m),
      C = new Float64Array(3 * n),
      Q = new Float64Array(n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++) C[3 * i + j] = this.m[i] * (this.o0[3 * i + j] + this.c0[3 * i + j]);
    const Mp = Float64Array.from(M),
      Cp = Float64Array.from(C);
    for (const p of preload) {
      Mp[p.i] += p.mass;
      for (let j = 0; j < 3; j++) Cp[3 * p.i + j] += p.mass * p.at[j];
    }
    for (let i = n - 1; i >= 0; i--) {
      const p = this.par[i];
      if (p >= 0) {
        M[p] += M[i];
        Mp[p] += Mp[i];
        for (let j = 0; j < 3; j++) {
          C[3 * p + j] += C[3 * i + j];
          Cp[3 * p + j] += Cp[3 * i + j];
        }
      }
    }
    this.sub = M;
    const anc = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const l = this.L[i],
        I = l.inertia ? (l.inertia[1] + l.inertia[2]) / 2 : (l.mass * l.len * l.len) / 12;
      const cx = this.o0[3 * i] + this.c0[3 * i],
        cy = this.o0[3 * i + 1] + this.c0[3 * i + 1],
        cz = this.o0[3 * i + 2] + this.c0[3 * i + 2];
      for (let a = i; a >= 0; a = this.par[a])
        Q[a] +=
          I +
          this.m[i] * ((cx - this.o0[3 * a]) ** 2 + (cy - this.o0[3 * a + 1]) ** 2 + (cz - this.o0[3 * a + 2]) ** 2);
    }
    for (let i = 0; i < n; i++) {
      const l = this.L[i];
      const rx = Cp[3 * i] - Mp[i] * this.o0[3 * i],
        rz = Cp[3 * i + 2] - Mp[i] * this.o0[3 * i + 2];
      this.pre[3 * i] = -rz * G;
      this.pre[3 * i + 2] = rx * G;
      const w = l.w || Math.sqrt(l.k[2] / Q[i]);
      l.w0 = w;
      l.Q = Q[i];
      const zeta = Math.max(0.01, (l.zeta ?? 0.12) - 0.5 * w * h);
      const al = l.alpha ?? alpha;
      this.beta[i] = ((1 - al) * 2 * zeta) / w;
      this.alpha[i] = al * 2 * zeta * w;
      this.nl[i] = l.kappa ? l.kappa / (l.qref * l.qref) : 0;
      this.w0s ||= F(1);
      this.w0s[i] = w;
      this.back ||= F(1);
      this.back[i] = l.back || 0;
    }
    this.kin();
    this.wind = [0, 0, 0];
    this.cd = 1.1;
    return this;
  }
  kin() {
    const { n, par, th, D, O, o0, E, r } = this;
    for (let i = 0; i < n; i++) {
      const p = par[i],
        a = 3 * i,
        b = 9 * i;
      expm(th[a], th[a + 1], th[a + 2], E);
      if (p < 0) {
        D.set(E, b);
        O[a] = o0[a];
        O[a + 1] = o0[a + 1];
        O[a + 2] = o0[a + 2];
        continue;
      }
      const q = 9 * p,
        c = 3 * p;
      mm(D, q, E, 0, D, b);
      const x = o0[a] - o0[c],
        y = o0[a + 1] - o0[c + 1],
        z = o0[a + 2] - o0[c + 2];
      r[a] = D[q] * x + D[q + 1] * y + D[q + 2] * z;
      r[a + 1] = D[q + 3] * x + D[q + 4] * y + D[q + 5] * z;
      r[a + 2] = D[q + 6] * x + D[q + 7] * y + D[q + 8] * z;
      O[a] = O[c] + r[a];
      O[a + 1] = O[c + 1] + r[a + 1];
      O[a + 2] = O[c + 2] + r[a + 2];
    }
  }
  at(i, p, out = [0, 0, 0]) {
    const D = this.D,
      b = 9 * i,
      a = 3 * i,
      x = p[0] - this.o0[a],
      y = p[1] - this.o0[a + 1],
      z = p[2] - this.o0[a + 2];
    out[0] = this.O[a] + D[b] * x + D[b + 1] * y + D[b + 2] * z;
    out[1] = this.O[a + 1] + D[b + 3] * x + D[b + 4] * y + D[b + 5] * z;
    out[2] = this.O[a + 2] + D[b + 6] * x + D[b + 7] * y + D[b + 8] * z;
    return out;
  }
  dir(i, p) {
    const D = this.D,
      b = 9 * i;
    return [
      D[b] * p[0] + D[b + 1] * p[1] + D[b + 2] * p[2],
      D[b + 3] * p[0] + D[b + 4] * p[1] + D[b + 5] * p[2],
      D[b + 6] * p[0] + D[b + 7] * p[1] + D[b + 8] * p[2],
    ];
  }
  rest(i, p) {
    const D = this.D,
      b = 9 * i,
      a = 3 * i,
      x = p[0] - this.O[a],
      y = p[1] - this.O[a + 1],
      z = p[2] - this.O[a + 2];
    return [
      this.o0[a] + D[b] * x + D[b + 3] * y + D[b + 6] * z,
      this.o0[a + 1] + D[b + 1] * x + D[b + 4] * y + D[b + 7] * z,
      this.o0[a + 2] + D[b + 2] * x + D[b + 5] * y + D[b + 8] * z,
    ];
  }
  velAt(i, p) {
    const V = this.vel,
      s = 6 * i,
      a = 3 * i,
      x = p[0] - this.O[a],
      y = p[1] - this.O[a + 1],
      z = p[2] - this.O[a + 2];
    return [
      V[s + 3] + V[s + 1] * z - V[s + 2] * y,
      V[s + 4] + V[s + 2] * x - V[s] * z,
      V[s + 5] + V[s] * y - V[s + 1] * x,
    ];
  }
  force(i, p, f) {
    const a = 3 * i,
      s = 6 * i,
      x = p[0] - this.O[a],
      y = p[1] - this.O[a + 1],
      z = p[2] - this.O[a + 2],
      e = this.ext;
    e[s] += y * f[2] - z * f[1];
    e[s + 1] += z * f[0] - x * f[2];
    e[s + 2] += x * f[1] - y * f[0];
    e[s + 3] += f[0];
    e[s + 4] += f[1];
    e[s + 5] += f[2];
  }
  torque(i, t) {
    const s = 6 * i;
    this.ext[s] += t[0];
    this.ext[s + 1] += t[1];
    this.ext[s + 2] += t[2];
  }
  velocities() {
    const { n, par, v, D, vel, r } = this;
    for (let i = 0; i < n; i++) {
      const p = par[i],
        a = 3 * i,
        s = 6 * i;
      if (p < 0) {
        vel[s] = v[a];
        vel[s + 1] = v[a + 1];
        vel[s + 2] = v[a + 2];
        vel[s + 3] = vel[s + 4] = vel[s + 5] = 0;
        continue;
      }
      const q = 9 * p,
        t = 6 * p,
        x = v[a],
        y = v[a + 1],
        z = v[a + 2],
        wx = vel[t],
        wy = vel[t + 1],
        wz = vel[t + 2];
      vel[s] = wx + D[q] * x + D[q + 1] * y + D[q + 2] * z;
      vel[s + 1] = wy + D[q + 3] * x + D[q + 4] * y + D[q + 5] * z;
      vel[s + 2] = wz + D[q + 6] * x + D[q + 7] * y + D[q + 8] * z;
      vel[s + 3] = vel[t + 3] + wy * r[a + 2] - wz * r[a + 1];
      vel[s + 4] = vel[t + 4] + wz * r[a] - wx * r[a + 2];
      vel[s + 5] = vel[t + 5] + wx * r[a + 1] - wy * r[a];
    }
  }
  begin(h = this.h) {
    this.h = h;
    const { n, par, D, IA, b, ext, vel, th, v, Kw, Gw, T, Di, u } = this;
    this.velocities();
    const Iw = (this.Iw ||= new Float64Array(9)),
      Gm = (this.Gm ||= new Float64Array(9)),
      ID = (this.ID ||= Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]));
    for (let i = 0; i < n; i++) {
      const a = 3 * i,
        q = 9 * i,
        s = 6 * i,
        o = 36 * i,
        m = this.m[i] * this.ms[i],
        p = par[i];
      const cx0 = this.c0[a],
        cy0 = this.c0[a + 1],
        cz0 = this.c0[a + 2];
      const cx = D[q] * cx0 + D[q + 1] * cy0 + D[q + 2] * cz0,
        cy = D[q + 3] * cx0 + D[q + 4] * cy0 + D[q + 5] * cz0,
        cz = D[q + 6] * cx0 + D[q + 7] * cy0 + D[q + 8] * cz0;
      rmr(D, q, this.I0, q, Iw, 0, T);
      if (this.ms[i] !== 1) for (let k = 0; k < 9; k++) Iw[k] *= this.ms[i];
      const t2 = th[a] * th[a] + th[a + 1] * th[a + 1] + th[a + 2] * th[a + 2];
      let amp = this.nl[i]
        ? Math.min(
            8,
            1 +
              this.nl[i] *
                (t2 + (v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2]) / (this.w0s[i] * this.w0s[i])),
          )
        : 1;
      if (this.back[i] > 0) {
        const tv = th[a] * v[a] + th[a + 1] * v[a + 1] + th[a + 2] * v[a + 2];
        if (tv < 0) {
          const q = -tv / (Math.sqrt(t2 * (v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2])) + 1e-12);
          amp *= 1 + this.back[i] * q * Math.min(1, Math.sqrt(t2) / 0.01);
        }
      }
      const al = this.alpha[i] * amp,
        g = 1 + h * al,
        M = m * g,
        cc = cx * cx + cy * cy + cz * cz;
      IA[o] = g * (Iw[0] + m * (cc - cx * cx));
      IA[o + 1] = g * (Iw[1] - m * cx * cy);
      IA[o + 2] = g * (Iw[2] - m * cx * cz);
      IA[o + 6] = IA[o + 1];
      IA[o + 7] = g * (Iw[4] + m * (cc - cy * cy));
      IA[o + 8] = g * (Iw[5] - m * cy * cz);
      IA[o + 12] = IA[o + 2];
      IA[o + 13] = IA[o + 8];
      IA[o + 14] = g * (Iw[8] + m * (cc - cz * cz));
      IA[o + 3] = 0;
      IA[o + 4] = -M * cz;
      IA[o + 5] = M * cy;
      IA[o + 9] = M * cz;
      IA[o + 10] = 0;
      IA[o + 11] = -M * cx;
      IA[o + 15] = -M * cy;
      IA[o + 16] = M * cx;
      IA[o + 17] = 0;
      IA[o + 18] = 0;
      IA[o + 19] = M * cz;
      IA[o + 20] = -M * cy;
      IA[o + 24] = -M * cz;
      IA[o + 25] = 0;
      IA[o + 26] = M * cx;
      IA[o + 30] = M * cy;
      IA[o + 31] = -M * cx;
      IA[o + 32] = 0;
      IA[o + 21] = M;
      IA[o + 22] = 0;
      IA[o + 23] = 0;
      IA[o + 27] = 0;
      IA[o + 28] = M;
      IA[o + 29] = 0;
      IA[o + 33] = 0;
      IA[o + 34] = 0;
      IA[o + 35] = M;
      const fg = -m * G * h,
        dm = (-h * al) / g;
      for (let k = 0; k < 6; k++) {
        let t = 0;
        for (let j = 0; j < 6; j++) t += IA[o + 6 * k + j] * vel[s + j];
        b[s + k] = h * ext[s + k] + dm * t;
        ext[s + k] = 0;
      }
      b[s] += cz * fg * -1;
      b[s + 2] += cx * fg;
      b[s + 4] += fg;
      const A = this.area[i];
      if (A > 0) {
        const nx0 = this.ny[a],
          ny0 = this.ny[a + 1],
          nz0 = this.ny[a + 2];
        const nx = D[q] * nx0 + D[q + 1] * ny0 + D[q + 2] * nz0,
          ny = D[q + 3] * nx0 + D[q + 4] * ny0 + D[q + 5] * nz0,
          nz = D[q + 6] * nx0 + D[q + 7] * ny0 + D[q + 8] * nz0;
        const jx = cy * nz - cz * ny,
          jy = cz * nx - cx * nz,
          jz = cx * ny - cy * nx;
        const vn =
          jx * vel[s] +
          jy * vel[s + 1] +
          jz * vel[s + 2] +
          nx * (vel[s + 3] - this.wind[0]) +
          ny * (vel[s + 4] - this.wind[1]) +
          nz * (vel[s + 5] - this.wind[2]);
        const c = 0.5 * AIR * this.cd * A * Math.abs(vn),
          f = -h * c * vn,
          gg = 2 * h * c,
          J = (this.J ||= new Float64Array(6));
        J[0] = jx;
        J[1] = jy;
        J[2] = jz;
        J[3] = nx;
        J[4] = ny;
        J[5] = nz;
        for (let k = 0; k < 6; k++) {
          b[s + k] += f * J[k];
          const t = gg * J[k];
          for (let j = 0; j < 6; j++) IA[o + 6 * k + j] += t * J[j];
        }
      }
      const hk = this.ks[i] * (1 + this.hard[i] * t2),
        be = this.beta[i] * amp,
        pk = this.ps[i];
      const P = p < 0 ? ID : D,
        pq = p < 0 ? 0 : 9 * p;
      rmr(P, pq, this.K0, q, Kw, q, T);
      const gk = hk * (h * be + h * h);
      for (let k = 0; k < 9; k++) Gw[q + k] = gk * Kw[q + k];
      const K0 = this.K0,
        e0 = -hk * (th[a] + (be + h) * v[a]),
        e1 = -hk * (th[a + 1] + (be + h) * v[a + 1]),
        e2 = -hk * (th[a + 2] + (be + h) * v[a + 2]);
      const t0 = pk * this.pre[a] + K0[q] * e0 + K0[q + 1] * e1 + K0[q + 2] * e2,
        t1 = pk * this.pre[a + 1] + K0[q + 3] * e0 + K0[q + 4] * e1 + K0[q + 5] * e2,
        t3 = pk * this.pre[a + 2] + K0[q + 6] * e0 + K0[q + 7] * e1 + K0[q + 8] * e2;
      u[a] = h * (P[pq] * t0 + P[pq + 1] * t1 + P[pq + 2] * t3);
      u[a + 1] = h * (P[pq + 3] * t0 + P[pq + 4] * t1 + P[pq + 5] * t3);
      u[a + 2] = h * (P[pq + 6] * t0 + P[pq + 7] * t1 + P[pq + 8] * t3);
    }
    const { U, W, Ia, r } = this;
    for (let i = n - 1; i >= 0; i--) {
      const o = 36 * i,
        q = 9 * i,
        a = 3 * i,
        s = 6 * i,
        w = 18 * i,
        p = par[i];
      for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) Gm[3 * k + j] = IA[o + 6 * k + j] + Gw[q + 3 * k + j];
      inv3(Gm, 0, Di, q);
      for (let k = 0; k < 3; k++) u[a + k] += b[s + k];
      for (let k = 0; k < 6; k++) {
        const x = IA[o + 6 * k],
          y = IA[o + 6 * k + 1],
          z = IA[o + 6 * k + 2];
        U[w + 3 * k] = x;
        U[w + 3 * k + 1] = y;
        U[w + 3 * k + 2] = z;
        W[w + 3 * k] = x * Di[q] + y * Di[q + 3] + z * Di[q + 6];
        W[w + 3 * k + 1] = x * Di[q + 1] + y * Di[q + 4] + z * Di[q + 7];
        W[w + 3 * k + 2] = x * Di[q + 2] + y * Di[q + 5] + z * Di[q + 8];
      }
      if (p < 0) continue;
      const u0 = u[a],
        u1 = u[a + 1],
        u2 = u[a + 2],
        B = (this.B ||= new Float64Array(6));
      for (let k = 0; k < 6; k++) {
        const x = W[w + 3 * k],
          y = W[w + 3 * k + 1],
          z = W[w + 3 * k + 2];
        B[k] = b[s + k] - (x * u0 + y * u1 + z * u2);
        for (let j = 0; j < 6; j++)
          Ia[6 * k + j] = IA[o + 6 * k + j] - (x * U[w + 3 * j] + y * U[w + 3 * j + 1] + z * U[w + 3 * j + 2]);
      }
      const rx = r[a],
        ry = r[a + 1],
        rz = r[a + 2],
        S = this.S6,
        po = 36 * p,
        ps = 6 * p;
      for (let k = 0; k < 6; k++) {
        const c = 6 * k,
          f0 = Ia[c + 3],
          f1 = Ia[c + 4],
          f2 = Ia[c + 5];
        S[c] = Ia[c] + (ry * f2 - rz * f1);
        S[c + 1] = Ia[c + 1] + (rz * f0 - rx * f2);
        S[c + 2] = Ia[c + 2] + (rx * f1 - ry * f0);
        S[c + 3] = f0;
        S[c + 4] = f1;
        S[c + 5] = f2;
      }
      for (let j = 0; j < 6; j++) {
        const f0 = S[18 + j],
          f1 = S[24 + j],
          f2 = S[30 + j];
        IA[po + j] += S[j] + (ry * f2 - rz * f1);
        IA[po + 6 + j] += S[6 + j] + (rz * f0 - rx * f2);
        IA[po + 12 + j] += S[12 + j] + (rx * f1 - ry * f0);
        IA[po + 18 + j] += f0;
        IA[po + 24 + j] += f1;
        IA[po + 30 + j] += f2;
      }
      b[ps] += B[0] + ry * B[5] - rz * B[4];
      b[ps + 1] += B[1] + rz * B[3] - rx * B[5];
      b[ps + 2] += B[2] + rx * B[4] - ry * B[3];
      b[ps + 3] += B[3];
      b[ps + 4] += B[4];
      b[ps + 5] += B[5];
    }
    this.forward(u, this.acc, this.dv, false);
    for (let k = 0; k < 6 * n; k++) vel[k] += this.acc[k];
    this.dirty = false;
  }
  forward(u, acc, dv, addTo) {
    const { n, par, U, Di, r } = this;
    for (let i = 0; i < n; i++) {
      const p = par[i],
        a = 3 * i,
        s = 6 * i,
        q = 9 * i,
        w = 18 * i;
      let a0 = 0,
        a1 = 0,
        a2 = 0,
        a3 = 0,
        a4 = 0,
        a5 = 0,
        t0 = u[a],
        t1 = u[a + 1],
        t2 = u[a + 2];
      if (p >= 0) {
        const t = 6 * p;
        a0 = acc[t];
        a1 = acc[t + 1];
        a2 = acc[t + 2];
        a3 = acc[t + 3] + a1 * r[a + 2] - a2 * r[a + 1];
        a4 = acc[t + 4] + a2 * r[a] - a0 * r[a + 2];
        a5 = acc[t + 5] + a0 * r[a + 1] - a1 * r[a];
        t0 -= U[w] * a0 + U[w + 3] * a1 + U[w + 6] * a2 + U[w + 9] * a3 + U[w + 12] * a4 + U[w + 15] * a5;
        t1 -= U[w + 1] * a0 + U[w + 4] * a1 + U[w + 7] * a2 + U[w + 10] * a3 + U[w + 13] * a4 + U[w + 16] * a5;
        t2 -= U[w + 2] * a0 + U[w + 5] * a1 + U[w + 8] * a2 + U[w + 11] * a3 + U[w + 14] * a4 + U[w + 17] * a5;
      }
      const d0 = Di[q] * t0 + Di[q + 1] * t1 + Di[q + 2] * t2,
        d1 = Di[q + 3] * t0 + Di[q + 4] * t1 + Di[q + 5] * t2,
        d2 = Di[q + 6] * t0 + Di[q + 7] * t1 + Di[q + 8] * t2;
      if (addTo) {
        dv[a] += d0;
        dv[a + 1] += d1;
        dv[a + 2] += d2;
      } else {
        dv[a] = d0;
        dv[a + 1] = d1;
        dv[a + 2] = d2;
      }
      acc[s] = a0 + d0;
      acc[s + 1] = a1 + d1;
      acc[s + 2] = a2 + d2;
      acc[s + 3] = a3;
      acc[s + 4] = a4;
      acc[s + 5] = a5;
    }
  }
  up(i, f) {
    const { par, W, r } = this,
      path = (this.path ||= []),
      pu = (this.pu ||= new Float64Array(3 * 64));
    path.length = 0;
    let f0 = f[0],
      f1 = f[1],
      f2 = f[2],
      f3 = f[3],
      f4 = f[4],
      f5 = f[5],
      d = 0;
    for (; i >= 0; i = par[i], d++) {
      const w = 18 * i,
        a = 3 * i;
      path.push(i);
      pu[3 * d] = f0;
      pu[3 * d + 1] = f1;
      pu[3 * d + 2] = f2;
      const g0 = f0 - (W[w] * f0 + W[w + 1] * f1 + W[w + 2] * f2),
        g1 = f1 - (W[w + 3] * f0 + W[w + 4] * f1 + W[w + 5] * f2),
        g2 = f2 - (W[w + 6] * f0 + W[w + 7] * f1 + W[w + 8] * f2);
      const g3 = f3 - (W[w + 9] * f0 + W[w + 10] * f1 + W[w + 11] * f2),
        g4 = f4 - (W[w + 12] * f0 + W[w + 13] * f1 + W[w + 14] * f2),
        g5 = f5 - (W[w + 15] * f0 + W[w + 16] * f1 + W[w + 17] * f2);
      f0 = g0 + r[a + 1] * g5 - r[a + 2] * g4;
      f1 = g1 + r[a + 2] * g3 - r[a] * g5;
      f2 = g2 + r[a] * g4 - r[a + 1] * g3;
      f3 = g3;
      f4 = g4;
      f5 = g5;
    }
  }
  respond(i, f, out) {
    this.up(i, f);
    const { path, pu, U, Di, r } = this;
    let a0 = 0,
      a1 = 0,
      a2 = 0,
      a3 = 0,
      a4 = 0,
      a5 = 0;
    for (let d = path.length - 1; d >= 0; d--) {
      const k = path[d],
        a = 3 * k,
        q = 9 * k,
        w = 18 * k;
      let t0 = pu[3 * d],
        t1 = pu[3 * d + 1],
        t2 = pu[3 * d + 2];
      if (d < path.length - 1) {
        a3 += a1 * r[a + 2] - a2 * r[a + 1];
        a4 += a2 * r[a] - a0 * r[a + 2];
        a5 += a0 * r[a + 1] - a1 * r[a];
        t0 -= U[w] * a0 + U[w + 3] * a1 + U[w + 6] * a2 + U[w + 9] * a3 + U[w + 12] * a4 + U[w + 15] * a5;
        t1 -= U[w + 1] * a0 + U[w + 4] * a1 + U[w + 7] * a2 + U[w + 10] * a3 + U[w + 13] * a4 + U[w + 16] * a5;
        t2 -= U[w + 2] * a0 + U[w + 5] * a1 + U[w + 8] * a2 + U[w + 11] * a3 + U[w + 14] * a4 + U[w + 17] * a5;
      }
      a0 += Di[q] * t0 + Di[q + 1] * t1 + Di[q + 2] * t2;
      a1 += Di[q + 3] * t0 + Di[q + 4] * t1 + Di[q + 5] * t2;
      a2 += Di[q + 6] * t0 + Di[q + 7] * t1 + Di[q + 8] * t2;
    }
    out[0] = a0;
    out[1] = a1;
    out[2] = a2;
    out[3] = a3;
    out[4] = a4;
    out[5] = a5;
    return out;
  }
  invMass(i, p, n) {
    const a = 3 * i,
      x = p[0] - this.O[a],
      y = p[1] - this.O[a + 1],
      z = p[2] - this.O[a + 2],
      f = (this.f6 ||= new Float64Array(6)),
      o = (this.o6 ||= new Float64Array(6));
    f[0] = y * n[2] - z * n[1];
    f[1] = z * n[0] - x * n[2];
    f[2] = x * n[1] - y * n[0];
    f[3] = n[0];
    f[4] = n[1];
    f[5] = n[2];
    this.respond(i, f, o);
    let s = 0;
    for (let k = 0; k < 6; k++) s += f[k] * o[k];
    return Math.max(0, s);
  }
  invInertia(i, n) {
    const f = (this.f6 ||= new Float64Array(6)),
      o = (this.o6 ||= new Float64Array(6));
    f[0] = n[0];
    f[1] = n[1];
    f[2] = n[2];
    f[3] = f[4] = f[5] = 0;
    this.respond(i, f, o);
    return Math.max(0, n[0] * o[0] + n[1] * o[1] + n[2] * o[2]);
  }
  impulse(i, p, J) {
    const a = 3 * i,
      x = p[0] - this.O[a],
      y = p[1] - this.O[a + 1],
      z = p[2] - this.O[a + 2],
      f = (this.f6 ||= new Float64Array(6));
    f[0] = y * J[2] - z * J[1];
    f[1] = z * J[0] - x * J[2];
    f[2] = x * J[1] - y * J[0];
    f[3] = J[0];
    f[4] = J[1];
    f[5] = J[2];
    this.impulse6(i, f);
  }
  impulse6(i, f) {
    this.up(i, f);
    const { path, pu, U, Di, r, dv, vel } = this;
    let a0 = 0,
      a1 = 0,
      a2 = 0,
      a3 = 0,
      a4 = 0,
      a5 = 0;
    const cu = (this.cu ||= new Float64Array(3 * this.n));
    for (let d = path.length - 1; d >= 0; d--) {
      const k = path[d],
        a = 3 * k,
        q = 9 * k,
        w = 18 * k,
        s = 6 * k;
      let t0 = pu[3 * d],
        t1 = pu[3 * d + 1],
        t2 = pu[3 * d + 2];
      cu[a] += t0;
      cu[a + 1] += t1;
      cu[a + 2] += t2;
      if (d < path.length - 1) {
        a3 += a1 * r[a + 2] - a2 * r[a + 1];
        a4 += a2 * r[a] - a0 * r[a + 2];
        a5 += a0 * r[a + 1] - a1 * r[a];
        t0 -= U[w] * a0 + U[w + 3] * a1 + U[w + 6] * a2 + U[w + 9] * a3 + U[w + 12] * a4 + U[w + 15] * a5;
        t1 -= U[w + 1] * a0 + U[w + 4] * a1 + U[w + 7] * a2 + U[w + 10] * a3 + U[w + 13] * a4 + U[w + 16] * a5;
        t2 -= U[w + 2] * a0 + U[w + 5] * a1 + U[w + 8] * a2 + U[w + 11] * a3 + U[w + 14] * a4 + U[w + 17] * a5;
      }
      a0 += Di[q] * t0 + Di[q + 1] * t1 + Di[q + 2] * t2;
      a1 += Di[q + 3] * t0 + Di[q + 4] * t1 + Di[q + 5] * t2;
      a2 += Di[q + 6] * t0 + Di[q + 7] * t1 + Di[q + 8] * t2;
      vel[s] += a0;
      vel[s + 1] += a1;
      vel[s + 2] += a2;
      vel[s + 3] += a3;
      vel[s + 4] += a4;
      vel[s + 5] += a5;
    }
    this.dirty = true;
  }
  flush() {
    if (!this.dirty) return;
    const cu = this.cu,
      A = (this.A2 ||= new Float64Array(6 * this.n)),
      base = this.base;
    this.forward(cu, A, this.dv, true);
    cu.fill(0);
    for (let k = 0; k < A.length; k++) this.acc[k] += A[k];
    this.vel.set(this.acc);
    for (let k = 0; k < A.length; k++) this.vel[k] += base[k];
    this.dirty = false;
  }
  open() {
    this.base ||= new Float64Array(6 * this.n);
    for (let k = 0; k < this.base.length; k++) this.base[k] = this.vel[k] - this.acc[k];
  }
  finish() {
    this.flush();
    const { n, par, D, dv, v, th, h } = this;
    for (let i = 0; i < n; i++) {
      const p = par[i],
        a = 3 * i;
      let x = dv[a],
        y = dv[a + 1],
        z = dv[a + 2];
      if (p >= 0) {
        const q = 9 * p,
          X = D[q] * x + D[q + 3] * y + D[q + 6] * z,
          Y = D[q + 1] * x + D[q + 4] * y + D[q + 7] * z,
          Z = D[q + 2] * x + D[q + 5] * y + D[q + 8] * z;
        x = X;
        y = Y;
        z = Z;
      }
      v[a] += x;
      v[a + 1] += y;
      v[a + 2] += z;
      th[a] += h * v[a];
      th[a + 1] += h * v[a + 1];
      th[a + 2] += h * v[a + 2];
    }
    this.kin();
  }
  step(h) {
    this.begin(h);
    this.finish();
  }
  matrix(i) {
    const D = this.D,
      b = 9 * i,
      a = 3 * i,
      x = this.o0[a],
      y = this.o0[a + 1],
      z = this.o0[a + 2],
      O = this.O;
    return [
      D[b],
      D[b + 1],
      D[b + 2],
      O[a] - (D[b] * x + D[b + 1] * y + D[b + 2] * z),
      D[b + 3],
      D[b + 4],
      D[b + 5],
      O[a + 1] - (D[b + 3] * x + D[b + 4] * y + D[b + 5] * z),
      D[b + 6],
      D[b + 7],
      D[b + 8],
      O[a + 2] - (D[b + 6] * x + D[b + 7] * y + D[b + 8] * z),
    ];
  }
  stiffness(i, p, n) {
    let c = 0;
    const inv = new Float64Array(9);
    for (let k = i; k >= 0; k = this.par[k]) {
      const r = [p[0] - this.o0[3 * k], p[1] - this.o0[3 * k + 1], p[2] - this.o0[3 * k + 2]],
        t = crs(r, n);
      inv3(this.K0, 9 * k, inv, 0);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) c += t[a] * inv[3 * a + b] * t[b];
    }
    return 1 / c;
  }
  angles(i) {
    const l = this.L[i],
      a = 3 * i,
      t = [this.th[a], this.th[a + 1], this.th[a + 2]],
      d = (e) => e[0] * t[0] + e[1] * t[1] + e[2] * t[2];
    return [d(l.x), d(l.y), d(l.z)];
  }
}
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function chainFreq(links) {
  const n = links.length,
    d = [links[n - 1].o[0] - links[0].o[0], links[n - 1].o[1] - links[0].o[1], links[n - 1].o[2] - links[0].o[2]];
  let ax = crs(d, [0, 1, 0]);
  if (Math.hypot(...ax) < 1e-6) ax = [1, 0, 0];
  ax = nrm(ax);
  const dir = nrm(crs(ax, nrm(d)));
  const lev = (i, j) => {
    const r = [links[j].com[0] - links[i].o[0], links[j].com[1] - links[i].o[1], links[j].com[2] - links[i].o[2]],
      t = crs(r, dir);
    return t[0] * ax[0] + t[1] * ax[1] + t[2] * ax[2];
  };
  const C = [];
  for (let i = 0; i < n; i++) {
    C.push(new Float64Array(n));
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      let c = 0;
      for (let k = 0; k <= Math.min(i, j); k++) c += (lev(k, i) * lev(k, j)) / links[k].k[2];
      C[i][j] = c;
    }
  let x = new Float64Array(n).fill(1),
    lam = 1;
  for (let it = 0; it < 30; it++) {
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) y[i] += C[i][j] * links[j].mass * x[j];
    let a = 0,
      b = 0;
    for (let i = 0; i < n; i++) {
      a += links[i].mass * x[i] * y[i];
      b += links[i].mass * y[i] * y[i];
    }
    lam = a / b;
    const s = Math.sqrt(b);
    x = y.map((v) => v / s);
  }
  return Math.sqrt(lam);
}
