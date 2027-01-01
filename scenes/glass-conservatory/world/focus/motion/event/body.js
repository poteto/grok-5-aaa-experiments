import { G, AIR, expm } from './tree.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class Fruit {
  constructor(shape, density, { n = 400 } = {}) {
    const P = [],
      D = [],
      ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n,
        r = Math.sqrt(1 - y * y),
        a = i * ga;
      D.push([r * Math.cos(a), y, r * Math.sin(a)]);
      P.push(shape(D[i]));
    }
    let V = 0,
      c = [0, 0, 0];
    const dOm = (4 * Math.PI) / n,
      vol = P.map((p) => {
        const r = Math.hypot(...p);
        return (dOm * r ** 3) / 3;
      });
    P.forEach((p, i) => {
      V += vol[i];
      for (let j = 0; j < 3; j++) c[j] += vol[i] * 0.75 * p[j];
    });
    this.com = c.map((v) => v / V);
    this.V = V;
    this.m = V * density;
    this.density = density;
    const I = [0, 0, 0];
    P.forEach((p, i) => {
      const m = vol[i] * density;
      for (let s = 0; s < 6; s++) {
        const r0 = s / 6,
          r1 = (s + 1) / 6,
          w = r1 ** 3 - r0 ** 3,
          f = (0.75 * (r1 ** 4 - r0 ** 4)) / w,
          q = [0, 1, 2].map((j) => p[j] * f - this.com[j]);
        I[0] += m * w * (q[1] ** 2 + q[2] ** 2);
        I[1] += m * w * (q[0] ** 2 + q[2] ** 2);
        I[2] += m * w * (q[0] ** 2 + q[1] ** 2);
      }
    });
    this.I = I;
    this.hull = P.map((p) => p.map((v, j) => v - this.com[j]));
    this.H = Float64Array.from(this.hull.flat());
    this.R = Math.max(...this.hull.map((p) => Math.hypot(...p)));
    this.Rm = Math.cbrt((3 * V) / (4 * Math.PI));
    this.A = new Float64Array(n);
    this.surface = 0;
    const un = (v) => {
        const l = Math.hypot(...v) || 1;
        return v.map((c) => c / l);
      },
      df = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    D.forEach((d, i) => {
      const t1 = un(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
        t2 = cross(d, t1),
        e = 0.03;
      const at = (t, k) => shape(un([d[0] + k * e * t[0], d[1] + k * e * t[1], d[2] + k * e * t[2]]));
      const l = (Math.hypot(...cross(df(at(t1, 1), at(t1, -1)), df(at(t2, 1), at(t2, -1)))) * dOm) / (4 * e * e),
        r2 = dOm * dot(P[i], P[i]);
      this.A[i] = l > 0 ? Math.min(Math.max(l, 0.8 * r2), 4 * r2) : r2;
      this.surface += this.A[i];
    });
    this.area = this.surface / n;
    this.x = [0, 0, 0];
    this.v = [0, 0, 0];
    this.w = [0, 0, 0];
    this.M = Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    this.E = new Float64Array(9);
    this.balls = [];
    this.dent = new Float64Array(n);
    this.strain = new Float64Array(6);
    this.srate = new Float64Array(6);
    this.stress = new Float64Array(6);
    this.load = 0;
    this.gload = 0;
    this.asleep = false;
    this.calm = 0;
  }
  scaleMass(k) {
    this.m *= k;
    this.I = this.I.map((v) => v * k);
  }
  rot(p) {
    const M = this.M;
    return [
      M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
      M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
      M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
    ];
  }
  inv(p) {
    const M = this.M;
    return [
      M[0] * p[0] + M[3] * p[1] + M[6] * p[2],
      M[1] * p[0] + M[4] * p[1] + M[7] * p[2],
      M[2] * p[0] + M[5] * p[1] + M[8] * p[2],
    ];
  }
  set(M9, origin) {
    this.M.set(M9);
    const c = this.rot(this.com);
    this.x = [origin[0] + c[0], origin[1] + c[1], origin[2] + c[2]];
  }
  world(p) {
    const r = this.rot(p);
    return [this.x[0] + r[0], this.x[1] + r[1], this.x[2] + r[2]];
  }
  invI(t) {
    const l = this.inv(t);
    return this.rot([l[0] / this.I[0], l[1] / this.I[1], l[2] / this.I[2]]);
  }
  velAt(p) {
    const c = cross(this.w, [p[0] - this.x[0], p[1] - this.x[1], p[2] - this.x[2]]);
    return [this.v[0] + c[0], this.v[1] + c[1], this.v[2] + c[2]];
  }
  invMass(p, n) {
    const r = [p[0] - this.x[0], p[1] - this.x[1], p[2] - this.x[2]];
    return 1 / this.m + dot(n, cross(this.invI(cross(r, n)), r));
  }
  invInertia(n) {
    return dot(n, this.invI(n));
  }
  impulse(p, J) {
    const t = this.invI(cross([p[0] - this.x[0], p[1] - this.x[1], p[2] - this.x[2]], J));
    for (let j = 0; j < 3; j++) {
      this.v[j] += J[j] / this.m;
      this.w[j] += t[j];
    }
  }
  spin(L) {
    const t = this.invI(L);
    for (let j = 0; j < 3; j++) this.w[j] += t[j];
  }
  press(n, J) {
    const l = this.inv(n),
      s = this.stress;
    s[0] += J * l[0] * l[0];
    s[1] += J * l[1] * l[1];
    s[2] += J * l[2] * l[2];
    s[3] += J * l[0] * l[1];
    s[4] += J * l[0] * l[2];
    s[5] += J * l[1] * l[2];
    this.load += J;
  }
  begin(h) {
    if (this.asleep) return;
    const sp = Math.hypot(...this.v),
      k = 1 / (1 + (h * 0.5 * AIR * 0.5 * Math.PI * this.Rm ** 2 * sp) / this.m);
    this.v[1] -= G * h;
    for (let j = 0; j < 3; j++) this.v[j] *= k;
    this.load = 0;
    this.gload = 0;
  }
  finish(h, soft) {
    if (this.asleep) return;
    for (let j = 0; j < 3; j++) this.x[j] += h * this.v[j];
    const E = expm(this.w[0] * h, this.w[1] * h, this.w[2] * h, this.E),
      M = this.M,
      N = (this.N ||= new Float64Array(9));
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) N[3 * i + j] = E[3 * i] * M[j] + E[3 * i + 1] * M[3 + j] + E[3 * i + 2] * M[6 + j];
    let a = [N[0], N[3], N[6]],
      b = [N[1], N[4], N[7]];
    const la = Math.hypot(...a);
    a = a.map((v) => v / la);
    const d = dot(a, b);
    b = b.map((v, j) => v - d * a[j]);
    const lb = Math.hypot(...b);
    b = b.map((v) => v / lb);
    const c = cross(a, b);
    for (let i = 0; i < 3; i++) {
      M[3 * i] = a[i];
      M[3 * i + 1] = b[i];
      M[3 * i + 2] = c[i];
    }
    if (soft) {
      const s = this.stress,
        mean = (s[0] + s[1] + s[2]) / 3,
        A = Math.PI * this.Rm ** 2,
        me = 0.4 * this.m * this.Rm,
        k = soft.E * A,
        w = Math.sqrt(k / me),
        cc = 2 * soft.zeta * w * me;
      for (let j = 0; j < 6; j++) {
        const f = -(s[j] - (j < 3 ? mean : 0)) / h;
        this.srate[j] = (this.srate[j] + (h * (f - k * this.strain[j])) / me) / (1 + (h * cc) / me + (h * h * k) / me);
        this.strain[j] += h * this.srate[j];
        s[j] = 0;
      }
    }
  }
  matrix() {
    const M = this.M,
      c = this.rot(this.com);
    return [M[0], M[1], M[2], this.x[0] - c[0], M[3], M[4], M[5], this.x[1] - c[1], M[6], M[7], M[8], this.x[2] - c[2]];
  }
  ground(h, ground, o) {
    if (this.asleep) return 0;
    const H = this.H,
      M = this.M,
      n = H.length / 3,
      x = this.x,
      sub = o.sub || 4,
      hs = h / sub;
    const C = [];
    for (let i = 0; i < n; i++) {
      const a = H[3 * i],
        b = H[3 * i + 1],
        c = H[3 * i + 2];
      const ry = M[3] * a + M[4] * b + M[5] * c;
      if (ry > 0.6 * this.R) continue;
      const rx = M[0] * a + M[1] * b + M[2] * c,
        rz = M[6] * a + M[7] * b + M[8] * c;
      const g = ground(x[0] + rx, x[1] + ry, x[2] + rz, 0.006);
      if (g && g[0] > -0.006) C.push({ i, r: [rx, ry, rz], d0: g[0], N: [g[1], g[2], g[3]], kp: o.kf * this.A[i] });
    }
    this.gload = 0;
    this.depth = 0;
    this.dent.fill(0);
    if (!C.length) return 0;
    let total = 0,
      deepest = 0;
    const dx = [0, 0, 0];
    for (let s = 0; s < sub; s++) {
      let Jx = 0,
        Jy = 0,
        Jz = 0,
        Lx = 0,
        Ly = 0,
        Lz = 0,
        cx = 0,
        cy = 0,
        cz = 0,
        nx = 0,
        ny = 0,
        nz = 0,
        tot = 0;
      for (const c of C) {
        const r = c.r,
          N = c.N,
          kp = c.kp,
          d = c.d0 - (dx[0] * N[0] + dx[1] * N[1] + dx[2] * N[2]);
        if (d <= 0) continue;
        const cr = cross(this.w, r),
          vn = (this.v[0] + cr[0]) * N[0] + (this.v[1] + cr[1]) * N[1] + (this.v[2] + cr[2]) * N[2];
        const br = Math.tanh(-vn / (o.v0 || 0.05)),
          hyst = 1 - o.loss * (0.5 - 0.5 * br);
        const f = Math.max(0, kp * d * hyst * (1 - o.damp * vn) - kp * (o.visc || 0) * vn * Math.min(1, d / 0.002)),
          jn = f * hs;
        if (d > deepest) deepest = d;
        if (d > this.dent[c.i]) this.dent[c.i] = d;
        const jx = jn * N[0],
          jy = jn * N[1],
          jz = jn * N[2];
        Jx += jx;
        Jy += jy;
        Jz += jz;
        Lx += r[1] * jz - r[2] * jy;
        Ly += r[2] * jx - r[0] * jz;
        Lz += r[0] * jy - r[1] * jx;
        cx += jn * r[0];
        cy += jn * r[1];
        cz += jn * r[2];
        nx += jx;
        ny += jy;
        nz += jz;
        tot += jn;
      }
      if (tot > 0) {
        this.v[0] += Jx / this.m;
        this.v[1] += Jy / this.m;
        this.v[2] += Jz / this.m;
        this.spin([Lx, Ly, Lz]);
        const nl = Math.hypot(nx, ny, nz) || 1,
          N = [nx / nl, ny / nl, nz / nl],
          p = [x[0] + cx / tot, x[1] + cy / tot, x[2] + cz / tot];
        this.press(N, tot);
        total += tot;
        const vc = this.velAt(p),
          vn = dot(vc, N),
          t = [vc[0] - vn * N[0], vc[1] - vn * N[1], vc[2] - vn * N[2]],
          sp = Math.hypot(...t);
        if (sp > 1e-9) {
          const T = t.map((v) => v / sp),
            j = Math.min(o.mu * tot, sp / this.invMass(p, T));
          this.impulse(p, [-T[0] * j, -T[1] * j, -T[2] * j]);
        }
        const wn = dot(this.w, N),
          lim = o.mu * tot * 0.5 * Math.sqrt(2 * this.Rm * Math.max(deepest, 1e-4)),
          dw = Math.min(Math.abs(wn), lim * this.invInertia(N)) * Math.sign(wn);
        for (let j = 0; j < 3; j++) this.w[j] -= N[j] * dw;
        if (o.roll) {
          const wn2 = dot(this.w, N),
            wr = [this.w[0] - wn2 * N[0], this.w[1] - wn2 * N[1], this.w[2] - wn2 * N[2]],
            wl = Math.hypot(...wr);
          if (wl > 1e-9) {
            const ax = wr.map((v) => v / wl),
              ii = this.invInertia(ax),
              L = Math.min((o.roll + (o.rollV || 0) * wl) * tot, (wl / ii) * 0.5);
            this.spin([-ax[0] * L, -ax[1] * L, -ax[2] * L]);
          }
        }
      }
      for (let j = 0; j < 3; j++) dx[j] += this.v[j] * hs;
    }
    this.gload = total / h;
    this.depth = deepest;
    return deepest;
  }
}
