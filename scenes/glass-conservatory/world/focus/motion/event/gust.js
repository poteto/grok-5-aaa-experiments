const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const GUST = {
  speed: 2.8,
  dir: [0.8, -0.5, -0.3],
  lead: 0.7,
  rise: 0.25,
  hold: 0.3,
  fall: 0.15,
  sweep: 2.5,
  leaf: 0.5,
  cd: 1.1,
};

export function envelope(t, g = GUST) {
  const a = -g.lead;
  if (t < a) return 0;
  return ss(a, a + g.rise, t) * Math.exp(-Math.max(0, t - (a + g.rise + g.hold)) / g.fall);
}

export class Air {
  constructor(T, links, g) {
    this.T = T;
    this.g = g;
    const l = Math.hypot(...g.dir);
    this.d = g.dir.map((v) => v / l);
    this.L = links.map((q, j) => ({
      ...q,
      lag: (q.p[0] * this.d[0] + q.p[2] * this.d[2]) / g.sweep,
      ph: j * 2.39996,
      f: 5 + 4 * ((j * 0.618) % 1),
    }));
    this.P = [0, 0, 0];
    this.F = [0, 0, 0];
  }
  push(t) {
    const { T, g, d, P, F } = this;
    if (!g.speed || t < -g.lead - 0.5 || t > 1) return;
    for (const q of this.L) {
      const tt = t - q.lag,
        e = envelope(tt, g);
      if (e < 2e-3) continue;
      const s = g.speed * e,
        w = 6.2832 * q.f * tt + q.ph,
        fl = 0.3 * s;
      T.at(q.i, q.p, P);
      const v = T.velAt(q.i, P);
      const x = d[0] * s + fl * Math.sin(w) - v[0],
        y = d[1] * s + fl * Math.sin(1.31 * w + 1) - v[1],
        z = d[2] * s + fl * Math.cos(0.83 * w) - v[2];
      const c = 0.5 * 1.2 * g.cd * q.A * Math.hypot(x, y, z);
      F[0] = c * x;
      F[1] = c * y;
      F[2] = c * z;
      T.force(q.i, P, F);
    }
  }
}
