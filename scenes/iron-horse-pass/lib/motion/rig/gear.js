const TAU = Math.PI * 2;
export function circleCircle(c0x, c0y, r0, c1x, c1y, r1, side, out) {
  const dx = c1x - c0x,
    dy = c1y - c0y;
  const d = Math.hypot(dx, dy);
  const a = (r0 * r0 - r1 * r1 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(r0 * r0 - a * a, 0));
  const ux = dx / d,
    uy = dy / d;
  out[0] = c0x + a * ux - side * h * uy;
  out[1] = c0y + a * uy + side * h * ux;
  return out;
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export class Walschaerts {
  constructor(p = {}) {
    Object.assign(
      this,
      {
        r: 0.381,
        L: 3.25,
        e: 0.0,
        lap: 0.036,
        lead: 0.006,
        exhLap: 0.0,
        re: 0.19,
        T: [2.0, 0.66],
        foot: [-0.03, -0.58],
        Lr: 1.4,
        a: 0.11,
        Lu: 0.38,
        liftS: 0.18,
        Llift: 0.42,
        Larm: 0.3,
        W: null,
      },
      p,
    );
    this.build();
  }
  C(th) {
    return [this.r * Math.cos(th), -this.r * Math.sin(th)];
  }
  crossX(th) {
    const c = this.C(th);
    const y = this.e - c[1];
    return c[0] + Math.sqrt(this.L * this.L - y * y);
  }
  E(th) {
    const a = th - Math.PI / 2 - this.delta;
    return [this.re * Math.cos(a), -this.re * Math.sin(a)];
  }
  build() {
    const { r, L, e } = this;
    this.xf = this.crossX(0);
    this.xb = this.crossX(Math.PI);
    this.xmid = 0.5 * (this.xf + this.xb);
    this.stroke = this.xf - this.xb;
    const F0 = [this.T[0] + this.foot[0], this.T[1] + this.foot[1]];
    this.F0 = F0;
    this.delta = Math.atan2(F0[1], F0[0]);
    this.Lecc = dist(this.E(0), F0);
    this.Lfoot = Math.hypot(this.foot[0], this.foot[1]);
    this.b = (this.a * r) / (this.lap + this.lead) - this.a;
    this.zv = this.T[1] - 0.12;
    if (this.zvOverride !== undefined) this.zv = this.zvOverride;
    const R0x = this.T[0] + this.Lr;
    this.dropX = R0x - this.Lu - this.xmid;
    this.dropZ = this.zv - this.b - this.e;
    this.slotC = [this.Lr, 0];
    for (let i = 0; i < 6; i++) {
      const a = this.solve(0, 0).R,
        b = this.solve(Math.PI, 0).R;
      const vx = (a[0] + b[0]) / 2 - this.T[0],
        vy = (a[1] + b[1]) / 2 - this.T[1],
        l = Math.hypot(vx, vy);
      this.slotC = [(vx / l) * this.Lr, (vy / l) * this.Lr];
    }
    this.vmid = 0.5 * (this.solve(0, 0).V[0] + this.solve(Math.PI, 0).V[0]);
    if (!this.W) this.W = [this.T[0] + 0.48, this.T[1] + 0.42];
  }
  link(th, ox = 0, oy = 0) {
    const E = this.E(th);
    E[0] += ox;
    E[1] += oy;
    const p = circleCircle(this.T[0], this.T[1], this.Lfoot, E[0], E[1], this.Lecc, 1, [0, 0]);
    const q = circleCircle(this.T[0], this.T[1], this.Lfoot, E[0], E[1], this.Lecc, -1, [0, 0]);
    const F = dist(p, this.F0) < dist(q, this.F0) ? p : q;
    let psi = Math.atan2(F[1] - this.T[1], F[0] - this.T[0]) - Math.atan2(this.foot[1], this.foot[0]);
    psi = ((((psi + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
    return { psi, F, E };
  }
  die(psi, u) {
    const a0 = Math.atan2(-this.slotC[1], -this.slotC[0]);
    const al = a0 - u / this.Lr;
    const x = this.slotC[0] + this.Lr * Math.cos(al),
      y = this.slotC[1] + this.Lr * Math.sin(al);
    const c = Math.cos(psi),
      s = Math.sin(psi);
    return [this.T[0] + c * x - s * y, this.T[1] + s * x + c * y];
  }
  leverFromPhi(phi, K) {
    const dx = -Math.sin(phi),
      dy = -Math.cos(phi);
    const uz = this.zv + this.b * dy;
    const ux = K[0] + Math.sqrt(Math.max(this.Lu * this.Lu - (uz - K[1]) ** 2, 0));
    const U = [ux, uz];
    const V = [ux - this.b * dx, uz - this.b * dy];
    const R = [V[0] - this.a * dx, V[1] - this.a * dy];
    return { U, V, R, phi };
  }
  lever(D, K, phi0) {
    let phi = phi0 ?? 0;
    for (let i = 0; i < (phi0 === undefined ? 6 : 0); i++) {
      const uz = this.zv - this.b * Math.cos(phi);
      const ux = K[0] + Math.sqrt(Math.max(this.Lu * this.Lu - (uz - K[1]) ** 2, 0));
      const rz = this.zv + this.a * Math.cos(phi);
      const rx = D[0] + Math.sqrt(Math.max(this.Lr * this.Lr - (rz - D[1]) ** 2, 0));
      phi = Math.atan2(rx - ux, rz - uz);
    }
    const f = (p) => dist(this.leverFromPhi(p, K).R, D) - this.Lr;
    for (let i = 0; i < 20; i++) {
      const f0 = f(phi);
      if (Math.abs(f0) < 1e-12) break;
      const h = 1e-7,
        d = (f(phi + h) - f(phi - h)) / (2 * h);
      if (!d) break;
      const st = Math.max(-0.1, Math.min(0.1, f0 / d));
      phi -= st;
      if (Math.abs(st) < 1e-13) break;
    }
    return this.leverFromPhi(phi, K);
  }
  solve(th, u, ox = 0, oy = 0, phi0) {
    const { psi, F, E } = this.link(th, ox, oy);
    const C = this.C(th);
    C[0] += ox;
    C[1] += oy;
    const dy = this.e - C[1],
      X = [C[0] + Math.sqrt(this.L * this.L - dy * dy), this.e];
    const K = [X[0] + this.dropX, X[1] + this.dropZ];
    const D = this.die(psi, u);
    const lv = this.lever(D, K, phi0);
    const st = { th, psi, F, E, C, X, K, D, u, ...lv };
    st.v = st.V[0] - (this.vmid ?? 0);
    const k = this.liftS / this.Lr;
    st.Lp = [D[0] + (st.R[0] - D[0]) * k, D[1] + (st.R[1] - D[1]) * k];
    return st;
  }
  hung(th, u, H, ox = 0, oy = 0, phi0) {
    const err = (s) => dist(s.Lp, H) - this.Llift;
    let a = this.solve(th, u, ox, oy, phi0),
      ea = err(a);
    if (Math.abs(ea) < 1e-9) return a;
    let ub = u + ea;
    for (let i = 0; i < 12; i++) {
      const b = this.solve(th, ub, ox, oy, a.phi),
        eb = err(b);
      if (Math.abs(eb) < 1e-9) return b;
      const d = eb - ea;
      if (Math.abs(d) < 1e-14) return b;
      const un = ub - (eb * (ub - a.u)) / d;
      a = b;
      ea = eb;
      ub = Math.max(u - 0.2, Math.min(u + 0.2, un));
    }
    return a;
  }
  live(tab, th, ox, oy, st) {
    sampleGear(tab, th, st);
    if (Math.abs(ox) + Math.abs(oy) < 1e-7) return st;
    const s = this.closed ? this.hung(th, st.u, tab.H, ox, oy, st.phi) : this.solve(th, tab.u, ox, oy, st.phi);
    for (const k of tab.keys) {
      st[k][0] = s[k][0];
      st[k][1] = s[k][1];
    }
    st.psi = s.psi;
    st.v = s.v;
    st.phi = s.phi;
    st.u = s.u;
    return st;
  }
  armEnd(beta) {
    return [this.W[0] - this.Larm * Math.cos(beta), this.W[1] + this.Larm * Math.sin(beta)];
  }
  table(u, n = 720) {
    const keys = ['C', 'X', 'K', 'E', 'F', 'D', 'R', 'V', 'U', 'Lp'];
    const data = {};
    for (const k of keys) data[k] = new Float64Array(n * 2);
    const psi = new Float64Array(n),
      v = new Float64Array(n),
      phi = new Float64Array(n),
      slip = new Float64Array(n);
    const put = (i, st) => {
      for (const k of keys) {
        data[k][i * 2] = st[k][0];
        data[k][i * 2 + 1] = st[k][1];
      }
      psi[i] = st.psi;
      v[i] = st.v;
      phi[i] = st.phi;
      slip[i] = st.u;
    };
    for (let i = 0; i < n; i++) put(i, this.solve((i / n) * TAU, u));
    let best = 0,
      be = Infinity;
    const stride = Math.max(1, Math.round(n / 24));
    const tryB = (b) => {
      const H = this.armEnd(b);
      let e = 0;
      for (let i = 0; i < n; i += stride)
        e += (Math.hypot(H[0] - data.Lp[i * 2], H[1] - data.Lp[i * 2 + 1]) - this.Llift) ** 2;
      if (e < be) {
        be = e;
        best = b;
      }
    };
    for (let b = -1.4; b <= 0.6; b += 0.02) tryB(b);
    const c0 = best;
    for (let b = c0 - 0.02; b <= c0 + 0.02; b += 0.0005) tryB(b);
    const H = this.armEnd(best);
    if (this.closed) {
      let w = u,
        p;
      for (let i = 0; i < n; i++) {
        const s = this.hung((i / n) * TAU, w, H, 0, 0, p);
        w = s.u;
        p = s.phi;
        put(i, s);
      }
    }
    return { n, u, data, psi, v, phi, slip, keys, beta: best, H };
  }
  releaseAngles(tab) {
    const { n, v } = tab;
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = v[i],
        b = v[(i + 1) % n];
      if (a > -this.exhLap && b <= -this.exhLap)
        out.push({ th: ((i + (a + this.exhLap) / (a - b)) / n) * TAU, end: 'front' });
      if (a < this.exhLap && b >= this.exhLap)
        out.push({ th: ((i + (this.exhLap - a) / (b - a)) / n) * TAU, end: 'back' });
    }
    return out;
  }
  events(tab) {
    const { n, v } = tab;
    let vmin = Infinity,
      vmax = -Infinity;
    for (const x of v) {
      vmin = Math.min(vmin, x);
      vmax = Math.max(vmax, x);
    }
    const frac = (th) => (this.xf - this.crossX(th)) / this.stroke;
    let cutF = null;
    for (let i = 0; i < n / 2; i++)
      if (v[i] > this.lap && v[i + 1] <= this.lap) {
        cutF = frac(((i + 0.5) / n) * TAU);
        break;
      }
    return {
      travel: vmax - vmin,
      leadF: v[0] - this.lap,
      leadB: -v[n / 2] - this.lap,
      cutF,
      release: this.releaseAngles(tab),
    };
  }
}
export function sampleGear(tab, th, st) {
  const n = tab.n;
  let f = (th / TAU) * n;
  f = ((f % n) + n) % n;
  const i = Math.floor(f),
    j = (i + 1) % n,
    t = f - i;
  for (const k of tab.keys) {
    const d = tab.data[k];
    const o = st[k] || (st[k] = [0, 0]);
    o[0] = d[i * 2] + (d[j * 2] - d[i * 2]) * t;
    o[1] = d[i * 2 + 1] + (d[j * 2 + 1] - d[i * 2 + 1]) * t;
  }
  st.psi = tab.psi[i] + (tab.psi[j] - tab.psi[i]) * t;
  st.v = tab.v[i] + (tab.v[j] - tab.v[i]) * t;
  st.phi = tab.phi[i] + (tab.phi[j] - tab.phi[i]) * t;
  st.u = tab.slip ? tab.slip[i] + (tab.slip[j] - tab.slip[i]) * t : tab.u;
  return st;
}
