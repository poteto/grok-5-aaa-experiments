import { GRAV } from './phys-env.js';

export class Chain {
  constructor(len, theta0, mass, stiff, damp) {
    const n = (this.n = len.length);
    this.L = Float64Array.from(len);
    this.th = Float64Array.from(theta0);
    this.w = new Float64Array(n);
    this.m0 = Float64Array.from(mass);
    this.m = Float64Array.from(mass);
    this.k = Float64Array.from(stiff);
    this.c = Float64Array.from(damp);
    this.rest = new Float64Array(n);
    this.x = new Float64Array(n + 1);
    this.y = new Float64Array(n + 1);
    this.fx = new Float64Array(n);
    this.fy = new Float64Array(n);
    this.M = new Float64Array(n * n);
    this.tau = new Float64Array(n);
    this.S = new Float64Array(n);
    this.cs = new Float64Array(n);
    this.sn = new Float64Array(n);
    this.acc = new Float64Array(n);
    this.fk();
  }
  fk() {
    for (let i = 0; i < this.n; i++) {
      const c = (this.cs[i] = Math.cos(this.th[i])),
        s = (this.sn[i] = Math.sin(this.th[i]));
      this.x[i + 1] = this.x[i] + this.L[i] * c;
      this.y[i + 1] = this.y[i] + this.L[i] * s;
    }
  }
  preload() {
    const n = this.n;
    this.fk();
    let s = 0,
      tq = 0;
    for (let i = n - 1; i >= 0; i--) {
      s += this.m0[i];
      tq += GRAV * this.L[i] * this.cs[i] * s;
      this.rest[i] = this.th[i] - (i ? this.th[i - 1] : 0) + tq / this.k[i];
    }
  }
  vel(i, out) {
    let vx = 0,
      vy = 0;
    for (let j = 0; j <= i; j++) {
      vx -= this.L[j] * this.sn[j] * this.w[j];
      vy += this.L[j] * this.cs[j] * this.w[j];
    }
    out[0] = vx;
    out[1] = vy;
    return out;
  }
  step(dt, lin = 0) {
    const { n, L, th, w, m, k, c, M, tau, S, cs, sn, fx, fy } = this;
    let s = 0;
    for (let i = n - 1; i >= 0; i--) s = S[i] = s + m[i];
    let Fx = 0,
      Fy = 0;
    for (let i = n - 1; i >= 0; i--) {
      Fx += fx[i];
      Fy += fy[i] - GRAV * m[i];
      tau[i] = L[i] * (-sn[i] * Fx + cs[i] * Fy);
      for (let j = 0; j < n; j++) {
        const q = S[i > j ? i : j] * L[i] * L[j],
          co = cs[i] * cs[j] + sn[i] * sn[j],
          si = sn[i] * cs[j] - cs[i] * sn[j];
        M[i * n + j] = q * co * (1 + lin * dt) + (i === j ? 2e-6 : 0);
        if (i !== j) tau[i] -= q * si * w[j] * w[j];
      }
    }
    for (let i = 0; i < n; i++) {
      const r = th[i] - (i ? th[i - 1] : 0) - this.rest[i],
        rw = w[i] - (i ? w[i - 1] : 0);
      const tq = -k[i] * r - c[i] * rw,
        kd = c[i] * dt + k[i] * dt * dt;
      tau[i] += tq;
      M[i * n + i] += kd;
      if (i) {
        tau[i - 1] -= tq;
        M[(i - 1) * n + i - 1] += kd;
        M[i * n + i - 1] -= kd;
        M[(i - 1) * n + i] -= kd;
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let v = M[i * n + j];
        for (let q = 0; q < j; q++) v -= M[i * n + q] * M[j * n + q];
        M[i * n + j] = i === j ? Math.sqrt(v) : v / M[j * n + j];
      }
    for (let i = 0; i < n; i++) {
      let v = tau[i] * dt;
      for (let q = 0; q < i; q++) v -= M[i * n + q] * tau[q];
      tau[i] = v / M[i * n + i];
    }
    for (let i = n - 1; i >= 0; i--) {
      let v = tau[i];
      for (let q = i + 1; q < n; q++) v -= M[q * n + i] * tau[q];
      tau[i] = v / M[i * n + i];
    }
    for (let i = 0; i < n; i++) {
      w[i] += tau[i];
      th[i] += w[i] * dt;
      fx[i] = fy[i] = 0;
      this.acc[i] = tau[i] / dt;
    }
    this.fk();
  }
}
