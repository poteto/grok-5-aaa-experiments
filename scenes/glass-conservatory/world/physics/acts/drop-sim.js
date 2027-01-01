import { add, sub, scale, madd, dot, cross, len } from '../../gen/plants-flora.js';

export const G = 9.81,
  AIR = 1.2;

export class Hinge {
  constructor(I, k, zeta, hard = 0) {
    this.I = I;
    this.k = k;
    this.w = Math.sqrt(k / I);
    this.f = this.w / (2 * Math.PI);
    this.zeta = zeta;
    this.c = 2 * zeta * Math.sqrt(k * I);
    this.hard = hard;
    this.q = 0;
    this.v = 0;
    this.tau = 0;
  }
  static hz(I, f, zeta, hard) {
    return new Hinge(I, I * (2 * Math.PI * f) ** 2, zeta, hard);
  }
  step(h, tau = 0) {
    const k = this.k * (1 + this.hard * this.q * this.q);
    this.v =
      (this.v + (h * (this.tau + tau - k * this.q)) / this.I) / (1 + (h * this.c) / this.I + (h * h * k) / this.I);
    this.q += h * this.v;
    this.tau = 0;
  }
}

export const qrot = (q, v) => {
  const [x, y, z, w] = q,
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
export const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
export function qFromM(M) {
  const t = M[0] + M[5] + M[10];
  let x, y, z, w;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    w = s / 4;
    x = (M[9] - M[6]) / s;
    y = (M[2] - M[8]) / s;
    z = (M[4] - M[1]) / s;
  } else if (M[0] > M[5] && M[0] > M[10]) {
    const s = Math.sqrt(1 + M[0] - M[5] - M[10]) * 2;
    w = (M[9] - M[6]) / s;
    x = s / 4;
    y = (M[1] + M[4]) / s;
    z = (M[2] + M[8]) / s;
  } else if (M[5] > M[10]) {
    const s = Math.sqrt(1 + M[5] - M[0] - M[10]) * 2;
    w = (M[2] - M[8]) / s;
    x = (M[1] + M[4]) / s;
    y = s / 4;
    z = (M[6] + M[9]) / s;
  } else {
    const s = Math.sqrt(1 + M[10] - M[0] - M[5]) * 2;
    w = (M[4] - M[1]) / s;
    x = (M[2] + M[8]) / s;
    y = (M[6] + M[9]) / s;
    z = s / 4;
  }
  return [x, y, z, w];
}
export function qToM(q) {
  const X = qrot(q, [1, 0, 0]),
    Y = qrot(q, [0, 1, 0]),
    Z = qrot(q, [0, 0, 1]);
  return [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0];
}
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

export class Body {
  constructor(slices, density, hull, balls, ...more) {
    let V = 0,
      c = [0, 0, 0];
    for (const s of slices) {
      s.V = Math.PI * s.r * s.r * s.dy;
      V += s.V;
      c = madd(c, s.c, s.V);
    }
    this.com = scale(c, 1 / V);
    this.m = V * density;
    this.V = V;
    let Ia = 0,
      It = 0;
    for (const s of slices) {
      const m = s.V * density,
        d = s.c[1] - this.com[1];
      Ia += 0.5 * m * s.r * s.r;
      It += m * (0.25 * s.r * s.r + d * d);
    }
    this.I = [It, Ia, It];
    this.hull = hull.map((p) => sub(p, this.com));
    this.balls = balls.map(([p, r]) => [sub(p, this.com), r]);
    this.skin = more.map(([p, r]) => [sub(p, this.com), r]);
    this.area = Math.PI * Math.max(...slices.map((s) => s.r)) ** 2;
    this.x = [0, 0, 0];
    this.v = [0, 0, 0];
    this.w = [0, 0, 0];
    this.q = [0, 0, 0, 1];
    this.F = [0, 0, 0];
    this.T = [0, 0, 0];
    this.asleep = false;
    this.calm = 0;
  }
  set(M, origin) {
    this.q = qFromM(M);
    this.x = add(origin, qrot(this.q, this.com));
  }
  world(p) {
    return add(this.x, qrot(this.q, p));
  }
  matrix() {
    const M = qToM(this.q),
      o = sub(this.x, qrot(this.q, this.com));
    M[3] = o[0];
    M[7] = o[1];
    M[11] = o[2];
    return M;
  }
  invI(t) {
    const l = qrot(qinv(this.q), t);
    return qrot(this.q, [l[0] / this.I[0], l[1] / this.I[1], l[2] / this.I[2]]);
  }
  velAt(p) {
    return add(this.v, cross(this.w, sub(p, this.x)));
  }
  push(p, F) {
    this.F = add(this.F, F);
    this.T = add(this.T, cross(sub(p, this.x), F));
  }
  impulse(r, J) {
    this.v = madd(this.v, J, 1 / this.m);
    this.w = add(this.w, this.invI(cross(r, J)));
  }
  effMass(r, n) {
    return 1 / (1 / this.m + dot(n, cross(this.invI(cross(r, n)), r)));
  }
  integrate(h) {
    if (this.asleep) return;
    const sp = len(this.v),
      drag = -0.5 * AIR * 0.5 * this.area * sp;
    this.v = madd(
      this.v,
      [this.F[0] + drag * this.v[0], this.F[1] + drag * this.v[1] - this.m * G, this.F[2] + drag * this.v[2]],
      h / this.m,
    );
    this.w = madd(this.w, this.invI(this.T), h);
    this.F = [0, 0, 0];
    this.T = [0, 0, 0];
  }
  advance(h) {
    if (this.asleep) return;
    this.x = madd(this.x, this.v, h);
    const a = len(this.w);
    if (a > 1e-9) {
      const s = Math.sin((a * h) / 2) / a;
      const q = qmul([this.w[0] * s, this.w[1] * s, this.w[2] * s, Math.cos((a * h) / 2)], this.q),
        l = Math.hypot(...q);
      this.q = q.map((c) => c / l);
    }
  }
  ground(h, y0, { e, mu, roll, patch = 0.5 }) {
    if (this.asleep) return 0;
    const M = qToM(this.q),
      C = [];
    let deep = 0;
    for (const p of this.hull) {
      const ry = M[4] * p[0] + M[5] * p[1] + M[6] * p[2],
        gap = this.x[1] + ry - y0;
      if (gap < 0.0015) {
        const r = [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], ry, M[8] * p[0] + M[9] * p[1] + M[10] * p[2]];
        C.push({ r, gap, jn: 0, jt: [0, 0, 0] });
        deep = Math.min(deep, gap);
      }
    }
    if (!C.length) return 0;
    C.sort((a, b) => a.gap - b.gap);
    const cs = C.slice(0, 6),
      N = [0, 1, 0];
    {
      const c = cs[0],
        vn = this.v[1] + cross(this.w, c.r)[1];
      if (this.v[1] < -0.4 && vn < -0.4 && c.gap + vn * h < 0.0005) {
        let m = [0, 0, 0],
          cnt = 0;
        for (const p of this.hull) {
          const q = qrot(this.q, p);
          if (q[1] < c.r[1] + 0.006) {
            m = add(m, q);
            cnt++;
          }
        }
        m = scale(m, 1 / cnt);
        const rr = [m[0] * patch, c.r[1], m[2] * patch],
          v0 = add(this.v, cross(this.w, rr));
        const jn = Math.max(0, -(1 + e) * v0[1] * this.effMass(rr, N));
        this.impulse(rr, [0, jn, 0]);
        const v1 = add(this.v, cross(this.w, rr)),
          vt = [v1[0], 0, v1[2]],
          s = len(vt);
        if (s > 1e-6) {
          const t = scale(vt, 1 / s);
          this.impulse(rr, scale(t, -Math.min(mu * jn, s * this.effMass(rr, t))));
        }
        if (deep < 0) this.x[1] -= deep;
        return Math.max(-v0[1], -vn);
      }
    }
    for (const c of cs) {
      c.me = this.effMass(c.r, N);
      c.goal = c.gap > 0 ? -c.gap / h : 0;
    }
    for (let it = 0; it < 8; it++)
      for (const c of cs) {
        let vc = add(this.v, cross(this.w, c.r));
        const j = Math.max(0, c.jn + (c.goal - vc[1]) * c.me) - c.jn;
        c.jn += j;
        this.impulse(c.r, [0, j, 0]);
        vc = add(this.v, cross(this.w, c.r));
        const vt = [vc[0], 0, vc[2]],
          s = Math.hypot(vt[0], vt[2]);
        if (s > 1e-7) {
          const t = scale(vt, 1 / s);
          let nt = madd(c.jt, t, -s * this.effMass(c.r, t));
          const lim = mu * c.jn,
            l = len(nt);
          if (l > lim) nt = scale(nt, lim / l);
          this.impulse(c.r, sub(nt, c.jt));
          c.jt = nt;
        }
      }
    const load = cs.reduce((a, c) => a + c.jn, 0),
      wl = len(this.w);
    if (wl > 1e-6 && load > 0) {
      const ax = scale(this.w, 1 / wl),
        dw = len(this.invI(scale(ax, roll * load)));
      this.w = scale(ax, Math.max(0, wl - dw));
    }
    if (deep < 0) this.x[1] -= deep * 0.5;
    if (len(this.v) < 0.02 && len(this.w) < 0.6) {
      this.calm += h;
      if (this.calm > 0.25) {
        this.asleep = true;
        this.v = [0, 0, 0];
        this.w = [0, 0, 0];
      }
    } else this.calm = 0;
    return 0;
  }
}

export function figBody(S, density = 950) {
  const sl = [],
    N = 24,
    H = S.y1 - S.y0;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    sl.push({ c: S.axis(t), r: S.rad(t) * Math.sqrt(S.sq) * 0.98, dy: H / N });
  }
  const hull = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12,
      c0 = S.axis(t),
      c = [c0[0], c0[1] > 0 ? c0[1] * 0.92 : c0[1], c0[2]],
      q = S.rad(t) * 0.97;
    for (let j = 0; j < 12; j++) {
      const a = ((j + 0.5 * (i & 1)) * Math.PI) / 6;
      hull.push(add(c, [Math.cos(a) * q, 0, Math.sin(a) * q * S.sq]));
    }
  }
  return new Body(sl, density, hull, [[[0, 0, 0], S.R]], [[0, 0, 0], 0.98 * S.R], [[0, 0.75 * S.R, 0], 0.6 * S.R]);
}
