export const FLOW = {
  r0: 62,
  spread: 0.13,
  spread2: 0.06,
  v0: 22,
  vL: 150,
  vP: 0.8,
  wind0: 3,
  wind: 11.5,
  windH: 260,
  top: 1000,
  life: 110,
  speed: 1.25,
};

export const FULLER = { r0: 70, spread: 0.16, v0: 26, vP: 0.75, windH: 360, top: 1250, life: 110 };
export const fuller = (k) => {
  const o = {};
  if (k > 0) for (const n in FULLER) o[n] = FLOW[n] + (FULLER[n] - FLOW[n]) * k;
  return o;
};

export const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function makeFlow(W, sun, opt = {}) {
  const P = { ...FLOW, ...opt };
  const vent = W.vent.slice(),
    w0 = W.wind || [0.8, 0.6],
    wl = Math.hypot(w0[0], w0[1]) || 1,
    wind = [w0[0] / wl, w0[1] / wl];
  const toW = (l) => [
    vent[0] + wind[0] * l[0] - wind[1] * l[2],
    vent[1] + l[1],
    vent[2] + wind[1] * l[0] + wind[0] * l[2],
  ];
  const dirL = (d) => [d[0] * wind[0] + d[2] * wind[1], d[1], -d[0] * wind[1] + d[2] * wind[0]];
  const sunL = norm(dirL(sun));
  const vel = (y) => {
    const h = Math.max(y, 0);
    const vy = P.v0 * Math.pow((h + P.vL) / P.vL, -P.vP) * (1 - 0.8 * ss(P.top * 0.5, P.top * 1.1, h));
    const vx = P.wind0 + (P.wind - P.wind0) * (1 - Math.exp((-h / P.windH) * 1.6)) * (0.5 + 0.5 * ss(0, 120, h));
    return [vx, vy];
  };
  const Rof = (s) => {
    const q = Math.max(s, 0);
    return (
      P.r0 +
      P.spread * Math.min(q, 700) +
      P.spread2 * Math.max(q - 700, 0) +
      (P.spread - P.spread2) * 150 * (1 - Math.exp(-Math.max(q - 700, 0) / 150))
    );
  };
  const DT = 0.5,
    N = Math.ceil((P.life + 20) / DT) + 1;
  const T = { x: new Float32Array(N), y: new Float32Array(N), s: new Float32Array(N), dt: DT, n: N };
  let x = 0,
    y = 0,
    s = 0;
  for (let i = 0; i < N; i++) {
    T.x[i] = x;
    T.y[i] = y;
    T.s[i] = s;
    const [vx, vy] = vel(y);
    x += vx * DT;
    y += vy * DT;
    s += Math.hypot(vx, vy) * DT;
  }
  const at = (age) => {
    if (age <= 0)
      return { x: age * P.wind0, y: age * P.v0, s: age * P.v0, R: P.r0, tx: P.wind0 / P.v0, ty: 1, v: P.v0 };
    const f = Math.min(age / DT, N - 1.001),
      i = f | 0,
      k = f - i;
    const X = mix(T.x[i], T.x[i + 1], k),
      Y = mix(T.y[i], T.y[i + 1], k),
      S = mix(T.s[i], T.s[i + 1], k);
    const [vx, vy] = vel(Y),
      v = Math.hypot(vx, vy);
    return { x: X, y: Y, s: S, R: Rof(S), tx: vx / v, ty: vy / v, v };
  };
  const ageAtY = (h) => {
    let lo = 0,
      hi = N - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (T.y[m] < h) lo = m;
      else hi = m;
    }
    const d = T.y[hi] - T.y[lo] || 1;
    return (lo + Math.min(1, Math.max(0, (h - T.y[lo]) / d))) * DT;
  };
  const end = at(P.life),
    tilt = Math.atan2(end.x, end.y) * 0.85,
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  const toM = (l) => [l[0] * ct - l[1] * st, l[0] * st + l[1] * ct, l[2]];
  const fromM = (m) => [m[0] * ct + m[1] * st, -m[0] * st + m[1] * ct, m[2]];
  const path = [];
  for (let k = 0; k <= 80; k++) {
    const a = (P.life * k) / 80,
      q = at(a);
    path.push({ ...q, a, m: toM([q.x, q.y, 0]) });
  }
  const y0 = -90,
    y1 = path[80].m[1] + end.R * 1.2;
  const full = opt.full || 0;
  const g0 = 140 + 20 * full,
    g1 = 0.2 + 0.05 * full;
  const G = (h) => g0 + g1 * Math.max(h - y0, 0);
  const NT = 64,
    tab = new Float32Array(NT * 8);
  const LU = Math.log(G(y1) / g0) / g1;
  const wOf = (h) => Math.log(G(h) / g0) / g1 / LU;
  const hOf = (w) => y0 + (g0 * (Math.exp(w * LU * g1) - 1)) / g1;
  const lo = [],
    hi = [],
    near = [];
  for (let i = 0; i < NT; i++) {
    const h = hOf(i / (NT - 1));
    let a = 1e9,
      b = -1e9,
      best = path[0];
    for (const q of path) {
      const dy = Math.abs(q.m[1] - h);
      if (dy < Math.abs(best.m[1] - h)) best = q;
      const reach = q.R * (1.5 + 0.3 * full) + 25;
      if (dy < reach) {
        const e = Math.sqrt(reach * reach - dy * dy * 0.7);
        a = Math.min(a, q.m[0] - e);
        b = Math.max(b, q.m[0] + e * (1.15 + 0.45 * ss(40, 400, q.s)));
      }
    }
    if (a > b) {
      a = best.m[0] - best.R;
      b = best.m[0] + best.R;
    }
    lo.push(a);
    hi.push(b);
    near.push(best);
  }
  const cl = (i) => Math.min(NT - 1, Math.max(0, i));
  const sm = (A, f) =>
    A.map((_, i) => {
      let v = A[i];
      for (let d = -3; d <= 3; d++) v = f(v, A[cl(i + d)]);
      return v;
    });
  const bl = (A) =>
    A.map((_, i) => {
      let v = 0;
      for (let d = -3; d <= 3; d++) v += A[cl(i + d)];
      return v / 7;
    });
  const L2 = bl(sm(lo, Math.min)),
    H2 = bl(sm(hi, Math.max));
  for (let i = 0; i < NT; i++) {
    const q = near[i];
    tab.set([(H2[i] + L2[i]) / 2, q.m[0], q.R, q.a], i * 4);
    tab.set([(H2[i] - L2[i]) / 2, q.s, q.tx * q.v, q.ty * q.v], (NT + i) * 4);
  }
  const NC = opt.nc || 96,
    NX = opt.nx || 128,
    NY = Math.round((((LU * NC) / 2) * 0.7) / 8) * 8;
  const look = (h, c) => {
    const f = Math.min(Math.max(wOf(h), 0), 1) * (NT - 1),
      i = Math.min(f | 0, NT - 2);
    return mix(tab[i * 4 + c], tab[i * 4 + 4 + c], f - i);
  };
  const cxT = (h) => look(h, 0),
    GX = (h) => look(h, NT * 4);
  const uvw = (l) => {
    const m = toM(l);
    return [((m[0] - cxT(m[1])) / GX(m[1])) * 0.5 + 0.5, (m[2] / G(m[1])) * 0.5 + 0.5, wOf(m[1])];
  };
  const inside = (x, y, z, m, M) => {
    const h = x * st + y * ct,
      w = wOf(h);
    if (w < m || w > M) return false;
    const v = (z / G(h)) * 0.5 + 0.5;
    if (v < m || v > M) return false;
    const f = Math.min(Math.max(w, 0), 1) * (NT - 1),
      i = Math.min(f | 0, NT - 2),
      q = (NT + i) * 4;
    const u = ((x * ct - y * st - mix(tab[i * 4], tab[i * 4 + 4], f - i)) / mix(tab[q], tab[q + 4], f - i)) * 0.5 + 0.5;
    return !(u < m || u > M);
  };
  const cellAt = (l) => (2 * G(toM(l)[1])) / NC;
  const axis = (h) => {
    const q = at(ageAtY(h));
    return [...toW([q.x, h, 0]), q.R];
  };
  const min = [1e9, 1e9, 1e9],
    max = [-1e9, -1e9, -1e9];
  for (let i = 0; i <= 24; i++) {
    const h = hOf(i / 24),
      g = G(h),
      gx = GX(h),
      c = cxT(h);
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const p = toW(fromM([c + a * gx, h, b * g]));
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k]);
        max[k] = Math.max(max[k], p[k]);
      }
    }
  }
  min[1] = Math.max(min[1], vent[1] - 60);
  return {
    P,
    vent,
    wind,
    sun,
    sunL,
    toW,
    dirL,
    at,
    ageAtY,
    Rof,
    vel,
    axis,
    min,
    max,
    top: y1,
    grid: {
      y0,
      y1,
      g0,
      g1,
      LU,
      NX,
      NC,
      NZ: NY,
      NT,
      tab,
      G,
      GX,
      wOf,
      hOf,
      cxT,
      uvw,
      inside,
      ct,
      st,
      toM,
      fromM,
      cellAt,
    },
  };
}
