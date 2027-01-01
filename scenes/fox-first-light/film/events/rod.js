import { G, cl, add, sub, mul, ma, dot, len, nrm, cross, QI, qmul, qax, qrot, qnorm, perp, flat } from './util.js';

export const MAT = {
  birch: { E: 9.9e9, rho: 850, zeta: 0.12, cd: 1.1, eps: 0.008 },
  grass: { E: 1.75e9, rho: 300, zeta: 0.1, cd: 1.3, eps: 0.0128 },
  blade: { E: 1.75e9, rho: 300, zeta: 0.14, cd: 1.9, eps: 0.0128 },
};

function eigSym(A, n) {
  const a = Float64Array.from(A),
    V = new Float64Array(n * n);
  for (let i = 0; i < n; i++) V[i * n + i] = 1;
  for (let sw = 0; sw < 30; sw++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i * n + j] ** 2;
    if (off < 1e-24) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q];
        if (Math.abs(apq) < 1e-30) continue;
        const app = a[p * n + p],
          aqq = a[q * n + q],
          th = (aqq - app) / (2 * apq),
          t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)),
          c = 1 / Math.sqrt(t * t + 1),
          s = t * c;
        for (let k = 0; k < n; k++) {
          const x = a[k * n + p],
            y = a[k * n + q];
          a[k * n + p] = c * x - s * y;
          a[k * n + q] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = a[p * n + k],
            y = a[q * n + k];
          a[p * n + k] = c * x - s * y;
          a[q * n + k] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = V[k * n + p],
            y = V[k * n + q];
          V[k * n + p] = c * x - s * y;
          V[k * n + q] = s * x + c * y;
        }
      }
  }
  return { w: Array.from({ length: n }, (_, i) => a[i * n + i]), V };
}

export class Rod {
  constructor(pts, rad, mat, o = {}) {
    this.P0 = pts.map((p) => p.slice());
    this.n = pts.length - 1;
    this.rad = rad;
    this.mat = mat;
    this.o = o;
    const n = this.n;
    this.seg = [];
    this.h = [];
    this.k = new Float64Array(n);
    this.m = new Float64Array(n + 1);
    this.ms = new Float64Array(n + 1);
    this.area = new Float64Array(n + 1);
    let L = 0;
    const rs = o.stiff ?? 1,
      rm = o.massK ?? 1;
    for (let i = 0; i < n; i++) {
      const d = sub(pts[i + 1], pts[i]),
        h = len(d);
      this.seg.push(d);
      this.h.push(h);
      L += h;
      const r = o.rs ? o.rs[i] : (rad[i] + rad[i + 1]) / 2,
        EI = ((mat.E * Math.PI * r ** 4) / 4) * rs;
      this.k[i] = (EI / (i === 0 ? h * 0.5 : (h + this.h[i - 1]) / 2)) * (i === 0 ? (o.clamp ?? 1) : 1);
      const m = mat.rho * Math.PI * r * r * h * rm;
      this.m[i] += m / 2;
      this.m[i + 1] += m / 2;
      const ar = (o.width ?? 2 * r) * h * (o.areaK ?? 1);
      this.area[i] += ar / 2;
      this.area[i + 1] += ar / 2;
    }
    this.L = L;
    const mean = nrm(sub(pts[n], pts[0]));
    let A = o.axis || cross(mean, [0, -1, 0]);
    if (len(A) < 0.05) A = o.fallback || perp(mean);
    this.A = nrm(A);
    this.B = nrm(cross(this.A, mean));
    this.th = [new Float64Array(n), new Float64Array(n)];
    this.set = [new Float64Array(n), new Float64Array(n)];
    this.P = pts.map((p) => p.slice());
    this.Q = pts.map(() => QI);
    this.kids = [];
    this.parent = null;
    this.at = 0;
    this.loads = [];
    this.root = pts[0].slice();
    this.q0 = QI;
    this.vel = [0, 0, 0];
    this.acc = [0, 0, 0];
  }
  attach(child, at) {
    child.parent = this;
    child.at = at;
    this.kids.push(child);
    child.off = sub(child.P0[0], this.P0[at]);
    return child;
  }
  pose(root = this.root, q0 = this.q0, th0 = this.th[0], th1 = this.th[1]) {
    let q = q0,
      p = root;
    this.P[0] = p;
    this.Q[0] = q0;
    for (let i = 0; i < this.n; i++) {
      const a = th0[i] + this.set[0][i],
        b = th1[i] + this.set[1][i];
      if (a) q = qmul(q, qax(this.A, a));
      if (b) q = qmul(q, qax(this.B, b));
      p = add(p, qrot(q, this.seg[i]));
      this.P[i + 1] = p;
      this.Q[i + 1] = q;
    }
    return this.P;
  }
  mass(j) {
    return this.m[j] + this.ms[j];
  }
  total() {
    let s = 0;
    for (let j = 0; j <= this.n; j++) s += this.mass(j);
    return s;
  }
  torque(ax, F, out) {
    const n = this.n;
    let fx = 0,
      fy = 0,
      fz = 0,
      mx = 0,
      my = 0,
      mz = 0;
    for (let i = n - 1; i >= 0; i--) {
      const j = i + 1,
        f = F(j),
        p = this.P[j];
      fx += f[0];
      fy += f[1];
      fz += f[2];
      mx += p[1] * f[2] - p[2] * f[1];
      my += p[2] * f[0] - p[0] * f[2];
      mz += p[0] * f[1] - p[1] * f[0];
      const c = this.P[i];
      const tx = mx - (c[1] * fz - c[2] * fy),
        ty = my - (c[2] * fx - c[0] * fz),
        tz = mz - (c[0] * fy - c[1] * fx);
      out[i] = tx * ax[0] + ty * ax[1] + tz * ax[2];
    }
    return out;
  }
  axes() {
    return [qrot(this.q0, this.A), qrot(this.q0, this.B)];
  }
  prestress() {
    this.pose(this.root, this.q0, new Float64Array(this.n), new Float64Array(this.n));
    const [A, B] = this.axes(),
      F = (j) => [0, -G * this.m[j], 0];
    this.t0 = [this.torque(A, F, new Float64Array(this.n)), this.torque(B, F, new Float64Array(this.n))];
    this.bare = Float64Array.from(this.m);
  }
  geo(ax, i) {
    let s = 0;
    const c = this.P[i];
    for (let j = i + 1; j <= this.n; j++) {
      const r = sub(this.P[j], c);
      const d = cross(ax, r);
      s += dot(cross(d, [0, -G * this.mass(j), 0]), ax);
    }
    return s;
  }
  settle(iters = 40, maxBend = 2.2) {
    const n = this.n,
      tq = new Float64Array(n);
    for (let it = 0; it < iters; it++) {
      this.pose();
      const ax = this.axes();
      for (let a = 0; a < 2; a++) {
        this.torque(ax[a], (j) => [0, -G * this.mass(j), 0], tq);
        for (let i = 0; i < n; i++) {
          const res = tq[i] - this.t0[a][i] - this.k[i] * this.th[a][i];
          const kg = Math.max(this.k[i] * 0.3, this.k[i] - this.geo(ax[a], i));
          this.th[a][i] += cl((0.5 * res) / kg, -0.05, 0.05);
        }
        let s = 0;
        for (let i = 0; i < n; i++) s += this.th[a][i];
        if (Math.abs(s) > maxBend) for (let i = 0; i < n; i++) this.th[a][i] *= maxBend / Math.abs(s);
      }
    }
    this.pose();
    let s = 0;
    for (let i = 0; i < n; i++) s += this.th[0][i];
    return s;
  }
  hold(bend) {
    const n = this.n;
    this.th[0].set(bend);
    this.th[1].fill(0);
    this.pose();
    const tq = this.torque(this.axes()[0], (j) => [0, -G * this.mass(j), 0], new Float64Array(n));
    let num = 0,
      den = 0;
    for (let i = 0; i < n; i++) {
      num += (tq[i] - this.t0[0][i]) * bend[i];
      den += this.k[i] * bend[i] * bend[i];
    }
    const ax = this.axes()[0],
      bare = this.torque(ax, (j) => [0, -G * this.m[j], 0], new Float64Array(n));
    let a = 0,
      b = 0;
    for (let i = 0; i < n; i++) {
      a += (bare[i] - this.t0[0][i]) * bend[i];
      b += (tq[i] - bare[i]) * bend[i];
    }
    const gain = this.o.gain || 1,
      f = cl(((a + b) * gain) / Math.max(den, 1e-12), 0.02, 40);
    for (let i = 0; i < n; i++) this.k[i] *= f;
    this.fit = f;
    this.holdK = b > 1e-9 ? 1 - ((a + b) * gain) / b : 0;
  }
  softness() {
    const n = this.n,
      save = this.ms.slice();
    let best = 0;
    this.pose(this.root, this.q0, new Float64Array(n), new Float64Array(n));
    const ax = this.axes()[0];
    let num = 0,
      den = 0;
    const phi = new Float64Array(n);
    const tq = this.torque(ax, (j) => ma([0, 0, 0], cross(ax, [0, 1, 0]), -this.mass(j)), new Float64Array(n));
    for (let i = 0; i < n; i++) phi[i] = tq[i] / this.k[i];
    let acc = 0,
      D2 = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      den += this.k[i] * phi[i] ** 2;
      acc += phi[i];
      const d = mul(cross(ax, sub(this.P[i + 1], this.P[i])), acc);
      D2 = add(D2, mul(cross(ax, d), acc));
      num -= G * this.mass(i + 1) * D2[1];
    }
    return num / den;
  }
  modes(a, count) {
    const n = this.n,
      ax = this.axes()[a],
      M = new Float64Array(n * n),
      K = new Float64Array(n);
    const D = [];
    for (let i = 0; i < n; i++) {
      const d = [];
      for (let j = 0; j <= n; j++) d.push(j > i ? cross(ax, sub(this.P[j], this.P[i])) : null);
      D.push(d);
    }
    for (let i = 0; i < n; i++) {
      K[i] = Math.max(this.k[i] * 0.35, this.k[i] - this.geo(ax, i));
      for (let l = i; l < n; l++) {
        let s = 0;
        for (let j = l + 1; j <= n; j++) s += this.mass(j) * dot(D[i][j], D[l][j]);
        M[i * n + l] = M[l * n + i] = s;
      }
    }
    const S = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let l = 0; l < n; l++) S[i * n + l] = M[i * n + l] / Math.sqrt(K[i] * K[l]);
    const { w, V } = eigSym(S, n);
    const idx = w
      .map((v, i) => i)
      .sort((x, y) => w[y] - w[x])
      .slice(0, count);
    return idx.map((c) => {
      const phi = new Float64Array(n);
      let s = 0;
      for (let i = 0; i < n; i++) {
        phi[i] = V[i * n + c] / Math.sqrt(K[i]);
        s += phi[i];
      }
      let sc = Math.abs(s) > 1e-9 ? s : phi[n - 1];
      if (c !== idx[0]) {
        sc = 0;
        for (let i = 0; i < n; i++) if (Math.abs(phi[i]) > Math.abs(sc)) sc = phi[i];
        sc *= 3;
      }
      for (let i = 0; i < n; i++) phi[i] /= sc;
      return { a, phi, w: 1 / Math.sqrt(Math.max(w[c], 1e-12)) };
    });
  }
  reduce(o = {}) {
    const n = this.n;
    this.pose();
    const m0 = this.modes(0, 2),
      m1 = this.modes(1, 1);
    let s = 0;
    for (let i = 0; i < n; i++) s += this.th[0][i];
    if (Math.abs(s) > 0.05) {
      m0[0].phi = Float64Array.from(this.th[0], (v) => v / s);
    }
    if (m0[1]) {
      let num = 0,
        den = 0;
      for (let i = 0; i < n; i++) {
        num += this.k[i] * m0[0].phi[i] * m0[1].phi[i];
        den += this.k[i] * m0[0].phi[i] ** 2;
      }
      for (let i = 0; i < n; i++) m0[1].phi[i] -= (num / den) * m0[0].phi[i];
    }
    this.md = this.o.bend ? [m0[0]] : [...m0.slice(0, o.nA ?? 2), ...m1];
    this.base = [new Float64Array(n), Float64Array.from(this.th[1])];
    if (Math.abs(s) <= 0.05) this.base[0] = Float64Array.from(this.th[0]);
    this.q = new Float64Array(this.md.length);
    this.qd = new Float64Array(this.md.length);
    if (Math.abs(s) > 0.05) this.q[0] = s;
    this.zeta = o.zeta ?? this.mat.zeta;
    this.fscale = o.fscale ?? 1;
    this.tq = [new Float64Array(n), new Float64Array(n)];
    this.F = Array.from({ length: n + 1 }, () => [0, 0, 0]);
    this.refresh();
    this.pose();
    const ax = this.axes();
    this.cr = [new Float64Array(n), new Float64Array(n)];
    if (this.o.bend) this.creep = this.holdK || 1e-6;
    for (let a = 0; a < 2; a++) {
      this.torque(ax[a], (j) => [0, -G * this.mass(j), 0], this.tq[a]);
      if (this.creep) {
        const bare = this.torque(ax[a], (j) => [0, -G * this.m[j], 0], new Float64Array(n));
        for (let i = 0; i < n; i++) this.cr[a][i] = this.creep * (this.tq[a][i] - bare[i]);
      }
      for (let i = 0; i < n; i++) this.t0[a][i] = this.tq[a][i] - this.cr[a][i] - this.k[i] * this.th[a][i];
    }
    this.ms0 = this.ms.reduce((x, y) => x + y, 0) || 1;
    this.f0 = this.md[0].w / (2 * Math.PI);
    for (const m of this.md) {
      let e = 0;
      for (let i = 0; i < n; i++)
        e = Math.max(e, (Math.abs(m.phi[i]) * (this.o.rs ? this.o.rs[i] : this.rad[i])) / this.h[i]);
      m.emax = Math.min(this.o.lim ?? 2.4, ((this.o.epsK ?? 1.5) * this.mat.eps) / Math.max(e, 1e-9));
    }
  }
  refresh() {
    const n = this.n,
      ax = this.axes();
    this.dirty = false;
    for (const m of this.md) {
      let K = 0,
        M = 0,
        acc = 0,
        Kg = 0,
        D = [0, 0, 0],
        D2 = [0, 0, 0];
      m.lev = new Float64Array(n + 1);
      m.D = [[0, 0, 0]];
      for (let i = 0; i < n; i++) {
        K += this.k[i] * m.phi[i] ** 2;
        acc += m.phi[i];
        const d = mul(cross(ax[m.a], sub(this.P[i + 1], this.P[i])), acc);
        D = add(D, d);
        D2 = add(D2, mul(cross(ax[m.a], d), acc));
        m.D.push(D);
        const l2 = dot(D, D);
        m.lev[i + 1] = Math.sqrt(l2);
        M += this.mass(i + 1) * l2;
        Kg += G * this.mass(i + 1) * D2[1];
      }
      m.K = K;
      m.Ke = Math.max(0.3 * K, K + Kg);
      m.M = Math.max(M, 1e-12);
      m.w = Math.sqrt(m.Ke / m.M);
    }
  }
  apply() {
    const n = this.n;
    for (let a = 0; a < 2; a++) for (let i = 0; i < n; i++) this.th[a][i] = this.base[a][i];
    for (let k = 0; k < this.md.length; k++) {
      const m = this.md[k],
        t = this.th[m.a],
        q = this.q[k];
      for (let i = 0; i < n; i++) t[i] += m.phi[i] * q;
    }
  }
  step(dt, aIn, ext) {
    if (this.dirty) this.refresh();
    const n = this.n,
      ax = this.axes(),
      F = this.F;
    for (let j = 1; j <= n; j++) {
      const m = this.mass(j),
        f = F[j];
      f[0] = -m * aIn[0];
      f[1] = -m * (G + aIn[1]);
      f[2] = -m * aIn[2];
      if (ext) ext(j, f);
    }
    let left = 0;
    if (this.creep) {
      for (let j = 0; j <= n; j++) left += this.ms[j];
      left /= this.ms0;
    }
    for (let a = 0; a < 2; a++) {
      this.torque(ax[a], (j) => F[j], this.tq[a]);
      for (let i = 0; i < n; i++) this.tq[a][i] -= this.t0[a][i] + this.cr[a][i] * left + this.k[i] * this.th[a][i];
    }
    for (let k = 0; k < this.md.length; k++) {
      const m = this.md[k],
        t = this.tq[m.a];
      let f = 0;
      for (let i = 0; i < n; i++) f += m.phi[i] * t[i];
      const z = (this.zeta + (this.zAdd || 0)) * (k === 1 && m.a === 0 ? 1.3 : 1);
      const c = (Math.max(0, 2 * z - dt * m.w) * m.w + (this.o.drag || 0) * Math.abs(this.qd[k])) * m.M;
      this.qd[k] = (this.qd[k] + (dt * f) / m.M) / (1 + (dt * c) / m.M + (dt * dt * m.Ke) / m.M);
      this.q[k] += dt * this.qd[k];
      if (m.soft) {
        const e = this.q[k] - m.q0,
          a = Math.abs(e) / m.soft;
        if (a > 0.5) this.qd[k] -= ((e * m.Ke) / m.M) * (a - 0.5) * 6 * dt;
      }
      if (m.lim) {
        const e = this.q[k] - cl(this.q[k], m.lim[0], m.lim[1]);
        if (e) {
          this.q[k] -= e;
          this.qd[k] *= -0.2;
        }
      }
    }
    this.apply();
  }
}

export class Tree {
  constructor() {
    this.rods = [];
  }
  add(r, parent, at) {
    if (parent) parent.attach(r, at);
    this.rods.push(r);
    r.id = this.rods.length - 1;
    return r;
  }
  gather() {
    for (const r of this.rods) {
      r.own ||= Float64Array.from(r.m);
      r.m.set(r.own);
      r.ms.fill(0);
      for (const l of r.loads) if (l.on > 0) r.ms[l.j] += l.m * l.on;
    }
    for (let i = this.rods.length - 1; i > 0; i--) {
      const r = this.rods[i];
      if (!r.parent) continue;
      let a = 0,
        b = 0;
      for (let j = 0; j <= r.n; j++) {
        a += r.m[j];
        b += r.ms[j];
      }
      r.parent.m[r.at] += a;
      r.parent.ms[r.at] += b;
    }
  }
  refreshLoads() {
    for (const r of this.rods) {
      r.ms.fill(0);
      for (const l of r.loads) if (l.on > 0) r.ms[l.j] += l.m * l.on;
      r.dirty = true;
    }
    for (let i = this.rods.length - 1; i > 0; i--) {
      const r = this.rods[i];
      if (!r.parent) continue;
      let b = 0;
      for (let j = 0; j <= r.n; j++) b += r.ms[j];
      r.parent.ms[r.at] += b;
    }
  }
  place(r) {
    if (r.parent) {
      r.q0 = r.parent.Q[r.at];
      r.root = add(r.parent.P[r.at], qrot(r.q0, r.off));
    }
  }
  poseAll() {
    for (const r of this.rods) {
      this.place(r);
      r.pose();
    }
  }
  settle(o = {}) {
    this.gather();
    for (const r of this.rods) {
      r.root = r.P0[0];
      r.q0 = QI;
      r.prestress();
    }
    for (const r of this.rods) {
      this.place(r);
      if (r.o.bend) r.hold(r.o.bend);
      else r.settle(o.iters ?? 50, r.o.maxBend ?? 2.0);
      const keep = r.o.bend ? 0 : (r.o.keep ?? o.keep ?? 0);
      if (keep) {
        const ax = r.axes();
        for (let a = 0; a < 2; a++) {
          const full = r.torque(ax[a], (j) => [0, -G * r.mass(j), 0], new Float64Array(r.n)),
            bare = r.torque(ax[a], (j) => [0, -G * r.m[j], 0], new Float64Array(r.n));
          for (let i = 0; i < r.n; i++) {
            const s = r.th[a][i] * keep;
            r.set[a][i] += s;
            r.th[a][i] -= s;
            r.t0[a][i] = bare[i] + keep * (full[i] - bare[i]);
          }
        }
        r.creep = keep;
      }
      r.pose();
    }
    for (const r of this.rods) {
      r.reduce({ zeta: r.o.zeta, nA: r.o.nA, fscale: r.o.fscale });
      r.prev = r.P.map((p) => p.slice());
      r.V = r.P.map(() => [0, 0, 0]);
      r.Acc = r.P.map(() => [0, 0, 0]);
    }
  }
  step(dt, ext, hook) {
    for (const r of this.rods) {
      this.place(r);
      const aIn = r.parent ? r.parent.Acc[r.at] : [0, 0, 0];
      r.step(dt, aIn, ext ? (j, f) => ext(r, j, f) : null);
      r.pose();
      if (hook) hook(r, dt);
      for (let j = 0; j <= r.n; j++) {
        const p = r.P[j],
          o = r.prev[j],
          v = r.V[j],
          a = r.Acc[j];
        for (let k = 0; k < 3; k++) {
          const nv = (p[k] - o[k]) / dt;
          a[k] += (cl((nv - v[k]) / dt, -150, 150) - a[k]) * 0.35;
          v[k] = nv;
        }
        r.prev[j] = p;
      }
    }
  }
}
