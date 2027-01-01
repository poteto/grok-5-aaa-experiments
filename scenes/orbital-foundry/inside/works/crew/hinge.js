const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export class Hinge {
  constructor(o = {}) {
    Object.assign(
      this,
      {
        rho: 0.02,
        aRef: 0.06,
        spread: 0.06,
        maxIn1: 0.17,
        maxIn2: 0.16,
        outSpread: 0.08,
        maxOut1: 0.17,
        maxOut2: 0.16,
        keep: 0.8,
        corner: 0.15,
        lin: 0.7,
        outK: 2.0,
      },
      o,
    );
    this.x = 0;
    this.y = 0;
    this.comp = 0;
    this.set(0);
  }
  set(p) {
    this.phi = Math.min(2.4, Math.max(0, p));
    this.tn = Math.tan(this.phi / 2);
    this.cs = Math.cos(this.phi);
    this.sn = Math.sin(this.phi);
    this.bx = -Math.sin(this.phi / 2);
    this.by = Math.cos(this.phi / 2);
    this.ic = 1 / Math.cos(this.phi / 2);
    const lim = (this.keep / 1.15) * Math.min(this.maxIn1, this.maxIn2);
    this.aMax = this.phi < 1e-3 ? 1 : Math.max(0.004, (lim + (this.rho * this.phi) / 2) / this.tn - this.rho);
  }
  g(s, L) {
    const t = Math.min(1, Math.max(-1, s / L));
    return this.lin * t + (1 - this.lin) * t * (1.5 - 0.5 * t * t);
  }
  squeeze(a) {
    if (a <= 0) return a;
    const m = this.aMax,
      k = m * 0.55;
    if (a < k) return a;
    const e = m - k;
    return k + e * (1 - Math.exp(-(a - k) / e));
  }
  map(s, a) {
    const phi = this.phi;
    if (phi < 1e-4) {
      this.x = s;
      this.y = a;
      this.comp = 0;
      return this;
    }
    const pk = this.lin + 1.5 * (1 - this.lin);
    if (a >= 0) {
      const r = this.rho * ss(0, this.aRef, a),
        D = (a + r) * this.tn,
        half = (r * phi) / 2,
        lost = D - half;
      const base = (lost * pk) / this.keep + this.spread * (0.4 + 0.6 * ss(0, this.aRef, a));
      const L = s < 0 ? Math.min(base, this.maxIn1) : Math.min(base, this.maxIn2);
      const q = s - lost * this.g(s, L);
      this.comp = (lost / L) * (1 - ss(L * 0.4, L * 1.05, Math.abs(s)));
      if (q <= -half) {
        this.x = q - lost;
        this.y = a;
      } else if (q >= half) {
        const t = q + lost;
        this.x = t * this.cs - a * this.sn;
        this.y = t * this.sn + a * this.cs;
      } else {
        const ang = (r > 1e-7 ? q / r : 0) + phi / 2,
          cx = this.bx * (a + r) * this.ic,
          cy = this.by * (a + r) * this.ic;
        this.x = cx + r * Math.sin(ang);
        this.y = cy - r * Math.cos(ang);
      }
    } else {
      const r = -a,
        rc = r * (1 - this.corner * ss(0, this.aRef, r)),
        D = (r - rc) * this.tn,
        half = (rc * phi) / 2,
        gain = D + half;
      const base = gain * this.outK + this.outSpread,
        sc = s;
      const L = sc < 0 ? Math.min(base, this.maxOut1) : Math.min(base, this.maxOut2);
      const q = s + gain * this.g(sc, L);
      this.comp = (-gain / L) * (1 - ss(L * 0.5, L * 1.1, Math.abs(s)));
      if (q <= -half) {
        this.x = q + gain;
        this.y = a;
      } else if (q >= half) {
        const t = q - gain;
        this.x = t * this.cs - a * this.sn;
        this.y = t * this.sn + a * this.cs;
      } else {
        const ang = (rc > 1e-7 ? q / rc : 0) + phi / 2,
          cx = -this.bx * (r - rc) * this.ic,
          cy = -this.by * (r - rc) * this.ic;
        this.x = cx + rc * Math.sin(ang);
        this.y = cy - rc * Math.cos(ang);
      }
    }
    return this;
  }
}
