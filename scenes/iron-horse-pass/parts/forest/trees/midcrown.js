const TAU = 6.283185307;
const mix = (a, b, t) => a + (b - a) * t;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const FAMS = [
  [
    [1.05, 1.02, 0.8, 0.54, 0.28, 0.03],
    [0.9, 0.9, 0.72, 0.5, 0.26, 0.03],
  ],
  [
    [0.9, 1.1, 0.9, 0.6, 0.3, 0.03],
    [0.85, 1.0, 0.84, 0.56, 0.28, 0.03],
  ],
  [
    [1.25, 1.05, 0.72, 0.46, 0.24, 0.03],
    [1.1, 0.95, 0.66, 0.44, 0.23, 0.03],
  ],
  [
    [0.92, 0.95, 0.82, 0.58, 0.3, 0.03],
    [0.86, 0.9, 0.78, 0.55, 0.28, 0.03],
  ],
  [
    [1.15, 1.12, 0.9, 0.6, 0.3, 0.03],
    [0.78, 0.8, 0.68, 0.5, 0.26, 0.03],
  ],
  [
    [1.15, 1.02, 0.72, 0.56, 0.28, 0.03],
    [1.0, 0.95, 0.68, 0.52, 0.27, 0.03],
  ],
  [
    [1.15, 1.08, 0.78, 0.52, 0.27, 0.03],
    [0.8, 0.9, 0.84, 0.58, 0.28, 0.03],
  ],
  [
    [1.12, 0.98, 0.76, 0.52, 0.27, 0.03],
    [1.02, 0.92, 0.72, 0.5, 0.26, 0.03],
  ],
];
const prof = (P, u) => {
  const x = sat(u) * 5,
    i = Math.min(4, x | 0);
  return mix(P[i], P[i + 1], x - i);
};
export function relayCrown(g, spec, fol, SF, R) {
  const f = g.out.f,
    nm = g.out.nrm,
    n = fol.length;
  if (n < 40) return;
  const rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() - 1.5) * 1.4;
  const isL = spec.species === 'larch',
    loose = spec.mid === 2;
  const h0 = g.crownBase,
    h1 = g.crownTop,
    span = h1 - h0;
  if (span < 1) return;
  let sr = 0,
    sa = 0;
  for (const i of fol) {
    const o = i * SF,
      a = Math.hypot(f[o + 3], f[o + 4], f[o + 5]) * f[o + 6] + 1e-6;
    sr += Math.hypot(f[o] + f[o + 3] / 2, f[o + 2] + f[o + 5] / 2) * a;
    sa += a;
  }
  const meanR = sr / sa;
  const F = FAMS[((spec.var ?? 0) * 5 + 1) % 8];
  const T = g.trunks[0].pts;
  const axis = (h) => {
    let j = 1;
    while (j < T.length - 1 && T[j][1] < h) j++;
    const a = T[j - 1],
      b = T[j],
      t = sat((h - a[1]) / Math.max(1e-3, b[1] - a[1]));
    return [mix(a[0], b[0], t), mix(a[2], b[2], t)];
  };
  const ph = R() * 6,
    fr = rr(3, 6),
    drift = (loose ? 0.2 : 0.14) + 0.08 * R();
  const env = (u, a) => {
    const c = Math.cos(a);
    return (
      mix(prof(F[1], u), prof(F[0], u), 0.5 + 0.5 * c) *
      (1.12 - 0.3 * u) *
      (1 + drift * Math.cos(a - ph - u * fr) * (1 - u * 0.6)) *
      mix(0.8, 1, sat(u / 0.08))
    );
  };
  const notch = [];
  for (let i = 0, m = loose ? 4 : spec.hurt || spec.sparse ? 4 : 2 + (R() < 0.6 ? 1 : 0); i < m; i++)
    notch.push([
      0.08 + (0.65 * (i + R())) / m,
      (i & 1 ? 0 : Math.PI) + rr(-0.8, 0.8),
      rr(0.04, 0.08) * (loose ? 1.4 : 1),
      loose ? rr(0.3, 0.5) : rr(0.4, 0.6),
    ]);
  const cut = (u, a) => {
    let k = 1;
    for (const [nu, na, ne, nk] of notch) {
      const d = Math.abs(u - nu) / ne;
      if (d < 1 && Math.cos(a - na) > 0.2) k = Math.min(k, mix(nk, 1, d * d));
    }
    return k;
  };
  const per = loose ? 10 : isL ? 14 : 12,
    nl = Math.max(12, Math.round(n / per));
  const L = [];
  let wsum = 0,
    a = R() * TAU;
  for (let i = 0; i < nl; i++) {
    const q = sat((i + 0.5 + gs() * 1.5) / nl),
      u = 0.985 * (1 - Math.pow(1 - q, 1.4));
    a += 2.39996 + gs() * 0.6;
    const grp =
      0.6 * Math.sin(((u * span) / (0.9 + g.H * 0.03)) * 6.28 + ph + 1.6 * Math.cos(a - ph)) +
      0.6 * Math.sin(((u * span) / (1.7 + g.H * 0.05)) * 6.28 + fr + 2.2 * Math.sin(a + fr));
    let k = (0.62 + 0.55 * R()) * (1 + (loose ? 0.25 : 0.14) * grp);
    if (R() < 0.1) k += 0.2;
    const l = Math.max(0.05, env(u, a) * k * cut(u, a));
    const el =
      (isL ? mix(0.05, 0.8, u * u) : mix(loose ? -0.45 : -0.3, 0.5, Math.pow(u, 1.3))) + gs() * (loose ? 0.3 : 0.18);
    L.push({ u, a, l, el, t: gs() * 0.25 + grp * 0.15, w: 0.6 + 0.8 * R() });
    wsum += (l + 0.15) * L[i].w;
  }
  const P = new Float32Array(n * 8);
  let e = 0,
    acc = 0,
    mr = 0;
  const gapU = (span / nl) * 5;
  for (let i = 0; i < nl && e < n; i++) {
    const b = L[i];
    acc += (((b.l + 0.15) * b.w) / wsum) * n;
    const end = i === nl - 1 ? n : Math.min(n, Math.round(acc)),
      m = end - e,
      off = R();
    const ca = Math.cos(b.a),
      s2 = Math.sin(b.a),
      y = h0 + b.u * span;
    for (let j = 0; j < m; j++, e++) {
      let t = 0.15 + 0.85 * Math.pow((j * 0.618034 + off) % 1, 0.8);
      if (R() < 0.15) t = 0.1 + 0.5 * R();
      const r = b.l * t,
        side = (j & 1 ? 1 : -1) * b.l * 0.35 * (1 - 0.7 * t) * R();
      const o = e * 8;
      P[o] = ca * r - s2 * side;
      P[o + 2] = s2 * r + ca * side;
      P[o + 1] = b.el * r;
      P[o + 3] = Math.min(h1, y) + gs() * Math.min(gapU, span * 0.025) * (loose ? 0.6 : 0.65);
      P[o + 4] = t;
      P[o + 5] = b.a + (j & 1 ? 1 : -1) * rr(0.1, 0.6);
      P[o + 6] = b.t;
      P[o + 7] = b.u;
      mr += Math.hypot(P[o], P[o + 2]);
    }
  }
  const K = (meanR / Math.max(1e-3, mr / n)) * (loose ? 0.97 : isL ? 1.05 : 1.1);
  g.midR = K;
  const unit = Math.max(0.35, Math.min(1.3, Math.pow(g.H / 18, 0.6)));
  for (let e2 = 0; e2 < n; e2++) {
    const i = fol[e2],
      o = i * SF,
      q = e2 * 8,
      t = P[q + 4],
      an = P[q + 5],
      u = P[q + 7];
    const ca = Math.cos(an),
      s2 = Math.sin(an);
    const len = Math.max(0.2, Math.min(Math.hypot(f[o + 3], f[o + 4], f[o + 5]), 0.9 * unit + 0.2));
    const el = (isL ? mix(-0.25, 0.6, u * u) : mix(-0.35, 0.4, u)) + gs() * 0.25;
    const dx = ca * len,
      dy = el * len,
      dz = s2 * len;
    let y = P[q + 3] + P[q + 1] * K * 0.8;
    y = Math.max(0.3, Math.min(h1 - 0.1, y));
    const c = axis(y);
    const area0 = Math.hypot(f[o + 3], f[o + 4], f[o + 5]) * f[o + 6];
    f[o] = c[0] + P[q] * K - dx / 2;
    f[o + 1] = y - dy / 2;
    f[o + 2] = c[1] + P[q + 2] * K - dz / 2;
    f[o + 3] = dx;
    f[o + 4] = dy;
    f[o + 5] = dz;
    f[o + 6] =
      (area0 / Math.hypot(dx, dy, dz)) * mix(1.15, 0.7, sat((t - 0.5) / 0.5)) * mix(1, 0.6, sat((u - 0.65) / 0.35));
    f[o + 7] = 0.04 * len;
    f[o + 10] = P[q + 6] + (t - 0.6) * 0.5 + gs() * 0.25;
    f[o + 11] = Math.min(f[o + 11], 3);
    f[o + 12] = 1.001 + (t - 0.6) * 0.4 + P[q + 6] * 0.5 + gs() * 0.12;
    const rl = Math.hypot(P[q], P[q + 2]) || 1;
    nm[i * 3] = P[q] / rl;
    nm[i * 3 + 1] = 0.45 + P[q + 6] * 1.5 + gs() * 0.4;
    nm[i * 3 + 2] = P[q + 2] / rl;
  }
}
