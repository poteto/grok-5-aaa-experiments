import { G, cl, ss, sat, rng } from './util.js';

export const AIR = {
  rho: 1.34,
  nu: 1.27e-5,
  c0: 0.6,
  d0: 5.83,
  grainRho: 150,
  turb: 0.25,
  z0: 0.005,
  decay: 0.9,
  couple: 1.0,
};

export function vt(d, rhoP = AIR.grainRho) {
  const beta = (3 * AIR.rho) / (2 * rhoP + AIR.rho);
  const A = (2 * (1 - beta) * G * d ** 3) / (beta * AIR.c0 * AIR.nu ** 2);
  const s = 0.5 * AIR.d0 * (Math.sqrt(1 + (4 * Math.sqrt(A)) / (AIR.d0 * AIR.d0)) - 1);
  return (s * s * AIR.nu) / d;
}

export function turbulence(R, scale = 1, n = 10) {
  const W = [];
  let tot = 0;
  for (let i = 0; i < n; i++) {
    const lam = scale * 2.2 * Math.pow(0.12, i / (n - 1)) * R.r(0.85, 1.15),
      k = (2 * Math.PI) / lam,
      d = R.dir();
    let a = R.dir();
    const dp = a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    a = [a[0] - d[0] * dp, a[1] - d[1] * dp, a[2] - d[2] * dp];
    const l = Math.hypot(...a) || 1;
    const amp = Math.pow(lam, 1 / 3);
    tot += (amp * amp) / 2;
    W.push([
      d[0] * k,
      d[1] * k,
      d[2] * k,
      (a[0] / l) * amp,
      (a[1] / l) * amp,
      (a[2] / l) * amp,
      R() * 6.283,
      0.6 * Math.sqrt(k),
    ]);
  }
  const g = 1 / Math.sqrt(tot / 1.5);
  for (const w of W) {
    w[3] *= g;
    w[4] *= g;
    w[5] *= g;
  }
  return W;
}

export class AirSim {
  constructor(o) {
    this.o = o;
    this.R = rng(o.seed || 3);
    this.sc = o.scale || 1;
    this.wind = o.wind || [0.8, 0.3];
    this.U = Math.hypot(...this.wind);
    this.gust = o.gust || (() => 1);
    this.W = turbulence(this.R, this.sc);
    this.parts = [];
    this.src = [];
    const cell = o.cell || 0.15 * this.sc;
    this.cell = cell;
    this.lo = o.lo;
    this.dim = [0, 1, 2].map((k) => cl(Math.ceil((o.hi[k] - o.lo[k]) / cell), 4, 40));
    this.cellv = [0, 1, 2].map((k) => (o.hi[k] - o.lo[k]) / this.dim[k]);
    const N = this.dim[0] * this.dim[1] * this.dim[2];
    this.u = new Float32Array(N * 3);
    this.u2 = new Float32Array(N * 3);
    this.mom = new Float32Array(N * 4);
    this.hz = o.hz || 15;
    this.dt = 1 / 60;
    this.gn = 24;
    this.gc = new Float32Array(this.gn * this.gn);
    for (let j = 0; j < this.gn; j++)
      for (let i = 0; i < this.gn; i++)
        this.gc[j * this.gn + i] = o.ground(
          o.lo[0] + ((o.hi[0] - o.lo[0]) * i) / (this.gn - 1),
          o.lo[2] + ((o.hi[2] - o.lo[2]) * j) / (this.gn - 1),
        );
  }
  ground(x, z) {
    const { lo, hi } = this.o,
      n = this.gn,
      fx = cl((x - lo[0]) / (hi[0] - lo[0]), 0, 1) * (n - 1.001),
      fz = cl((z - lo[2]) / (hi[2] - lo[2]), 0, 1) * (n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      c = this.gc,
      k = j * n + i;
    return (c[k] * (1 - u) + c[k + 1] * u) * (1 - v) + (c[k + n] * (1 - u) + c[k + n + 1] * u) * v;
  }
  emit(kind, t, p, v, d, mass, life, size = 0) {
    const w = vt(d, kind ? 400 : AIR.grainRho);
    this.parts.push({
      kind,
      t,
      p: [p[0], p[1], p[2]],
      v: [v[0], v[1], v[2]],
      w,
      k: G / w,
      mass,
      life,
      size: size || d,
      tr: [],
      seed: this.R(),
    });
  }
  stir(t, p, v, r, strength = 1) {
    this.src.push({ t, p, v, r, s: strength });
  }
  idx(x, y, z) {
    const i = ((x - this.lo[0]) / this.cellv[0]) | 0,
      j = ((y - this.lo[1]) / this.cellv[1]) | 0,
      k = ((z - this.lo[2]) / this.cellv[2]) | 0,
      D = this.dim;
    if (x < this.lo[0] || y < this.lo[1] || z < this.lo[2] || i >= D[0] || j >= D[1] || k >= D[2]) return -1;
    return (k * D[1] + j) * D[0] + i;
  }
  sample(x, y, z, out) {
    const D = this.dim,
      fx = (x - this.lo[0]) / this.cellv[0] - 0.5,
      fy = (y - this.lo[1]) / this.cellv[1] - 0.5,
      fz = (z - this.lo[2]) / this.cellv[2] - 0.5;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= D[0] - 1 || fy >= D[1] - 1 || fz >= D[2] - 1) {
      out[0] = out[1] = out[2] = 0;
      return out;
    }
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      a = fx - i,
      b = fy - j,
      c = fz - k,
      u = this.u,
      sy = D[0] * 3,
      sz = D[0] * D[1] * 3,
      o = ((k * D[1] + j) * D[0] + i) * 3;
    for (let e = 0; e < 3; e++) {
      const q = o + e;
      const x0 = (u[q] * (1 - a) + u[q + 3] * a) * (1 - b) + (u[q + sy] * (1 - a) + u[q + sy + 3] * a) * b;
      const x1 =
        (u[q + sz] * (1 - a) + u[q + sz + 3] * a) * (1 - b) + (u[q + sz + sy] * (1 - a) + u[q + sz + sy + 3] * a) * b;
      out[e] = x0 * (1 - c) + x1 * c;
    }
    return out;
  }
  stepGrid(dt, wx, wz) {
    const [nx, ny, nz] = this.dim,
      u = this.u,
      u2 = this.u2,
      mom = this.mom,
      cv = this.cellv,
      vol = cv[0] * cv[1] * cv[2],
      ma = AIR.rho * vol;
    const dec = Math.exp(-dt / AIR.decay);
    for (let c = 0, N = nx * ny * nz; c < N; c++) {
      const m = mom[c * 4 + 3];
      if (m > 0) {
        const f = AIR.couple / (ma + m);
        u[c * 3] += mom[c * 4] * f;
        u[c * 3 + 1] += mom[c * 4 + 1] * f;
        u[c * 3 + 2] += mom[c * 4 + 2] * f;
      }
    }
    mom.fill(0);
    const o = [0, 0, 0];
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const c = ((k * ny + j) * nx + i) * 3;
          const x = this.lo[0] + (i + 0.5) * cv[0],
            y = this.lo[1] + (j + 0.5) * cv[1],
            z = this.lo[2] + (k + 0.5) * cv[2];
          this.sample(x - (u[c] + wx) * dt, y - u[c + 1] * dt, z - (u[c + 2] + wz) * dt, o);
          let ax = o[0],
            ay = o[1],
            az = o[2];
          if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1 && k > 0 && k < nz - 1) {
            const sy = nx * 3,
              sz = nx * ny * 3,
              df = 0.08;
            ax += df * ((u[c - 3] + u[c + 3] + u[c - sy] + u[c + sy] + u[c - sz] + u[c + sz]) / 6 - u[c]);
            ay +=
              df *
              ((u[c - 2] + u[c + 4] + u[c - sy + 1] + u[c + sy + 1] + u[c - sz + 1] + u[c + sz + 1]) / 6 - u[c + 1]);
            az +=
              df *
              ((u[c - 1] + u[c + 5] + u[c - sy + 2] + u[c + sy + 2] + u[c - sz + 2] + u[c + sz + 2]) / 6 - u[c + 2]);
          }
          const hgt = y - this.ground(x, z);
          if (hgt < cv[1] * 1.5 && ay < 0) {
            const f = sat(1 - hgt / (cv[1] * 1.5)),
              out = -ay * f * 0.5;
            const l = (i > 0 ? u[c - 2] : 0) - (i < nx - 1 ? u[c + 4] : 0),
              m = (k > 0 ? u[c - nx * ny * 3 + 1] : 0) - (k < nz - 1 ? u[c + nx * ny * 3 + 1] : 0),
              n = Math.hypot(l, m);
            if (n > 1e-4) {
              ax -= (l / n) * out;
              az -= (m / n) * out;
            }
            ay *= 1 - 0.6 * f;
          }
          u2[c] = ax * dec;
          u2[c + 1] = ay * dec;
          u2[c + 2] = az * dec;
        }
    this.u = u2;
    this.u2 = u;
  }
  run(t0, t1) {
    const P = this.parts.sort((a, b) => a.t - b.t),
      S = this.src.sort((a, b) => a.t - b.t);
    const dt = this.dt,
      every = Math.round(1 / this.hz / dt),
      W = this.W,
      o = [0, 0, 0];
    const turb = this.o.turb ?? AIR.turb,
      live = [];
    let next = 0,
      ns = 0,
      step = 0;
    const logk = 1 / Math.log(2 / AIR.z0),
      cv = this.cellv,
      vol = cv[0] * cv[1] * cv[2];
    const gscale = this.o.churn ?? 0.12;
    for (let t = t0; t < t1 + dt; t += dt, step++) {
      const g = this.gust(t),
        wx = this.wind[0] * g,
        wz = this.wind[1] * g,
        sig = turb * this.U * g + 0.04;
      while (next < P.length && P[next].t <= t) {
        const q = P[next++];
        q.t0 = t;
        q.tr.push(q.p[0], q.p[1], q.p[2]);
        q.born = step;
        live.push(q);
      }
      while (ns < S.length && S[ns].t <= t) {
        const s = S[ns++],
          c = this.idx(s.p[0], s.p[1], s.p[2]);
        if (c < 0) continue;
        const A = Math.PI * s.r * s.r,
          sp = Math.hypot(s.v[0] - this.u[c * 3], s.v[1] - this.u[c * 3 + 1], s.v[2] - this.u[c * 3 + 2]);
        const f = Math.min(0.5, ((0.5 * 1.0 * A * sp * (s.dt || dt)) / vol) * s.s);
        for (let e = 0; e < 3; e++) this.u[c * 3 + e] += (s.v[e] - this.u[c * 3 + e]) * f;
      }
      if ((step & 1) === 0 && (live.length || step % 8 === 0)) this.stepGrid(dt * 2, wx, wz);
      const adv = t * 0.8;
      for (let n = live.length - 1; n >= 0; n--) {
        const q = live[n],
          p = q.p,
          v = q.v,
          age = t - q.t0;
        const gy = this.ground(p[0], p[2]),
          h = Math.max(0.01, p[1] - gy);
        const prof = cl(Math.log(h / AIR.z0 + 1) * logk, 0.15, 1.3);
        this.sample(p[0], p[1], p[2], o);
        const ind = Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]);
        const X = p[0] - this.wind[0] * adv,
          Y = p[1],
          Z = p[2] - this.wind[1] * adv;
        let tx = 0,
          ty = 0,
          tz = 0;
        for (let w = 0; w < W.length; w++) {
          const e = W[w],
            s = Math.sin(e[0] * X + e[1] * Y + e[2] * Z + e[6] + e[7] * t);
          tx += e[3] * s;
          ty += e[4] * s;
          tz += e[5] * s;
        }
        const amp = sig + gscale * ind * 2 + (q.kind ? 0.05 : 0.02),
          wall = sat(h / 0.3);
        const ux = wx * prof + o[0] + tx * amp,
          uy = o[1] + ty * amp * 0.6 * wall,
          uz = wz * prof + o[2] + tz * amp;
        const e = Math.exp(-q.k * dt),
          f = (1 - e) / q.k;
        const ix = ux,
          iy = uy - q.w,
          iz = uz;
        const dx = v[0] - ix,
          dy = v[1] - iy,
          dz = v[2] - iz;
        p[0] += ix * dt + dx * f;
        p[1] += iy * dt + dy * f;
        p[2] += iz * dt + dz * f;
        v[0] = ix + dx * e;
        v[1] = iy + dy * e;
        v[2] = iz + dz * e;
        const c = this.idx(p[0], p[1], p[2]);
        if (c >= 0) {
          const m = q.mass,
            M = this.mom,
            r = c * 4;
          M[r] += m * dx * (1 - e);
          M[r + 1] += m * (dy * (1 - e) - G * dt);
          M[r + 2] += m * dz * (1 - e);
          M[r + 3] += m;
        }
        const hit = p[1] < gy + 0.005,
          end = hit || age > q.life;
        if (end || (step - q.born) % every === every - 1) {
          if (hit) p[1] = gy + 0.005;
          if (end) {
            const rem = (step - q.born + 1) % every;
            if (rem) {
              const L = q.tr.length,
                s = every / rem;
              for (let k = 0; k < 3; k++) q.tr.push(q.tr[L - 3 + k] + (p[k] - q.tr[L - 3 + k]) * s);
              q.cut = rem / every;
            } else q.tr.push(p[0], p[1], p[2]);
          } else q.tr.push(p[0], p[1], p[2]);
        }
        if (end) {
          q.hit = hit;
          q.end = [p[0], p[1], p[2]];
          live[n] = live[live.length - 1];
          live.pop();
        }
      }
    }
    this.parts = P.filter((q) => q.tr.length >= 6);
    return this.parts;
  }
}
