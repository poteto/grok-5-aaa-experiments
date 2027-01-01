import { add, sub, scale, madd, dot, cross, len, norm, mix3 } from '../../../gen/plants-flora.js';
import { Spine, clamp, ss } from '../../../physics/acts/brush-rig.js';
import { organ, tune, attach, along, bindAt, sizeBySafety } from './plant.js';

export const FERN = {
  girth: 0.012,
  taper: 0.7,
  E: 2.1e9,
  rho: 780,
  gamma: 8,
  aniso: 1.5,
  zeta: 0.2,
  kappa: 4,
  qref: 0.35,
  blade: 0.2,
  SF: 2.5,
  leafZeta: 0.14,
  leafGamma: 5,
  leafAniso: 3,
  vary: 0.5,
  fill: 1,
  hard: 0.6,
  taperL: 0.7,
  leafAlpha: 0.1,
  leafKappa: 0.5,
  back: 1.5,
  leafBack: 1,
};

export class TreeFrond extends Spine {
  constructor(pts, n, r, o) {
    super(pts, n, o.up);
    Object.assign(this, o);
    this.r = r;
    this.L = this.l * n;
  }
  rig(T, fol, tag, ph, ks = 1, kl = 1) {
    this.T = T;
    this.tag = tag;
    this.ph = ph;
    const L = this.L,
      r = this.r;
    this.diam = ph.girth * L;
    this.radius = (u) => 0.5 * this.diam * (1 - ph.taper * u);
    const F0 = this.F[this.n >> 1];
    let N = [F0[1], F0[5], F0[9]];
    if (N[1] < 0) N = scale(N, -1);
    this.N = N;
    const O = (this.O = organ(T, fol, this.P, this.n, {
      E: ph.E,
      rho: ph.rho,
      gamma: ph.gamma,
      aniso: ph.aniso,
      zeta: ph.zeta,
      kappa: ph.kappa,
      qref: ph.qref,
      back: ph.back,
      radius: this.radius,
      kScale: ks,
      up: N,
      tag,
      hard: 0.5,
    }));
    const leaves = (this.leaves || [])
      .filter((l) => l.u > 0.1 && l.u < 0.97 && l.len > 0.025 && l.len < 0.4 * L)
      .sort((a, b) => a.u - b.u);
    const lsum = leaves.reduce((a, l) => a + l.len * l.len, 0) || 1,
      leafM = ph.blade * (this.area || 0.19 * L * L);
    this.G = [];
    for (const l of leaves) {
      const base = this.at(l.u),
        X = norm(sub(l.tip, base)),
        pl = len(sub(l.tip, base)),
        k = Math.min(this.n - 1, (l.u * this.n) | 0),
        Fk = this.F[k];
      let Nk = [Fk[1], Fk[5], Fk[9]];
      if (Nk[1] < 0) Nk = scale(Nk, -1);
      let Y = madd(Nk, X, -dot(Nk, X));
      if (len(Y) < 0.1) continue;
      Y = norm(Y);
      const Z = cross(X, Y);
      const NB = 6,
        sy = new Float64Array(NB),
        sz = new Float64Array(NB),
        c = new Float64Array(NB),
        Q = l.pts.map(([p]) => {
          const d = sub(p, base);
          return [dot(d, X) / pl, dot(d, Y), dot(d, Z)];
        });
      for (const [a, y, z] of Q) {
        const b = clamp((a * NB) | 0, 0, NB - 1);
        sy[b] += y;
        sz[b] += z;
        c[b]++;
      }
      for (let b = 0; b < NB; b++) {
        if (c[b]) {
          sy[b] /= c[b];
          sz[b] /= c[b];
        } else if (b) {
          sy[b] = sy[b - 1];
          sz[b] = sz[b - 1];
        }
      }
      const hw = new Float64Array(NB);
      for (const [a, , z] of Q) {
        const b = clamp((a * NB) | 0, 0, NB - 1);
        hw[b] = Math.max(hw[b], Math.abs(z - sz[b]));
      }
      for (let b = 0; b < NB; b++) hw[b] = clamp(hw[b] || (b ? hw[b - 1] : 0.01), 0.003, pl * 0.3);
      const sm = (A, a) => {
        const f = clamp(a * NB - 0.5, 0, NB - 1),
          i = Math.min(NB - 2, f | 0);
        return A[i] + (A[i + 1] - A[i]) * (f - i);
      };
      const C = Array.from({ length: 7 }, (_, i) => {
        const a = i / 6,
          e = ss(0, 0.3, a);
        return madd(madd(madd(base, X, a * pl), Y, sm(sy, a) * e), Z, sm(sz, a) * e);
      });
      const half = (a) => sm(hw, a) * (a > 0.92 ? 0.6 : 1);
      let area = 0;
      for (let i = 0; i < 12; i++) area += (2 * half((i + 0.5) / 12) * pl) / 12;
      const m = (leafM * l.len * l.len) / lsum;
      const lf = organ(T, fol, C, pl > 0.07 ? 3 : 2, {
        parent: O.id(l.u),
        up: Y,
        radius: () => 0,
        ei: (a) => 1e-3 * (1 - ph.taperL * a) ** 3,
        fill: ph.fill,
        rho: 0,
        gamma: ph.leafGamma,
        aniso: ph.leafAniso,
        zeta: ph.leafZeta * r.range(0.85, 1.2),
        leaf: { half, areal: m / area },
        base: 1,
        tag,
        hard: ph.hard,
        kappa: ph.leafKappa,
        qref: 0.6,
        alpha: ph.leafAlpha,
        back: ph.leafBack,
      });
      sizeBySafety(lf, ph.SF * (kl * r.range(1 - ph.vary, 1 + ph.vary)) ** (1 / 3));
      attach(O, l.u, lf);
      lf.list = [l];
      lf.X = X;
      lf.base = base;
      lf.pl = pl;
      lf.side = l.side;
      lf.u = l.u;
      this.G.push(lf);
    }
    tune(O);
    this.mass = O.total;
    this.first = O.ids[0];
    this.count = T.L.length - this.first;
    this.EI = O.links[0].ei;
    return this;
  }
  get bones() {
    return this.count;
  }
  bind(t, b0, base = 0) {
    return bindAt(this.O, t, b0 - this.first, base);
  }
  skin(u, G, pt) {
    if (!G) return this.bind(u, this.b0);
    const a = dot(sub(pt, G.base), G.X) / G.pl;
    return bindAt(G, clamp(a), this.b0 - this.first, 0);
  }
  nearest(p) {
    let b = 0.5,
      d = 1e9;
    for (let u = 0.2; u <= 1; u += 0.02) {
      const e = len(sub(this.at(u), p));
      if (e < d) {
        d = e;
        b = u;
      }
    }
    return b;
  }
  now(u) {
    return this.T.at(this.O.id(u), this.at(u));
  }
  pose() {
    const M = [];
    for (let i = 0; i < this.count; i++) M.push(this.T.matrix(this.first + i));
    return M;
  }
}
