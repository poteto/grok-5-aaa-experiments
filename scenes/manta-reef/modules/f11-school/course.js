import { rng, clamp, add, sub, len, dot, project, unproject, ray } from './world.js';

export function findCourse(S, s, o = {}) {
  const C = {
    side: 0,
    dir: 0,
    x: [0.25, 0.7],
    y: [-0.6, -0.2],
    d: [6.3, 8.5],
    speed: [0.3, 0.65],
    oblique: 1.0,
    climb: 0.25,
    ext: [1.5, 0.6],
    edge: [0.9, 0.82],
    tries: 1500,
    seed: 3,
    bow: 0,
    room: 0.8,
    open: 1,
    travel: 1.6,
    ...o,
  };
  const W = S.world,
    sh = S.SHOTS[s],
    F = S.field,
    ax = F.axis,
    NV = 10,
    vs = W.views(s, NV),
    held = W.held(s),
    r = rng(C.seed * 31 + s);
  const R = F.ride(unproject(held, 0, -0.3, 7), { mix: 0.5 });
  let lo = 1e9,
    hi = -1e9,
    yl = 1e9,
    yh = -1e9;
  for (let t = sh.t0; t <= sh.t1; t += 0.1) {
    const d = R.at(t),
      a = F.along(d);
    lo = Math.min(lo, a);
    hi = Math.max(hi, a);
    yl = Math.min(yl, d[1]);
    yh = Math.max(yh, d[1]);
  }
  const ride = vs.map((v) => {
    const d = R.at(v.t);
    return [
      ((F.along(d) - 0.5 * (lo + hi)) / Math.max(0.1, hi - lo)) * C.travel,
      yh - yl > 0.08 ? ((d[1] - 0.5 * (yl + yh)) / (yh - yl)) * 0.34 : 0,
    ];
  });
  const rl = Math.hypot(held.r[0], held.r[2]),
    rx = held.r[0] / rl,
    rz = held.r[2] / rl;
  const cache = new Map();
  const top = (x, z) => {
    const i = Math.round(x * 2),
      j = Math.round(z * 2),
      k = i * 4096 + j;
    let v = cache.get(k);
    if (v === undefined) {
      v = Math.max(S.top(i / 2, j / 2), S.top(i / 2 + 0.4, j / 2), S.top(i / 2 - 0.4, j / 2));
      cache.set(k, v);
    }
    return v;
  };
  const at = (A, B, bow, u) => {
    const p = add(A, sub(B, A), u),
      w = 4 * u * (1 - u);
    p[0] += bow[0] * w;
    p[1] += bow[1] * w;
    p[2] += bow[2] * w;
    return p;
  };
  const GX = 24,
    GY = 14;
  if (C.open)
    for (const v of vs) {
      v.bg = new Float32Array(GX * GY);
      for (let j = 0; j < GY; j++)
        for (let i = 0; i < GX; i++) {
          const d = ray(v, ((i + 0.5) / GX) * 2 - 1, ((j + 0.5) / GY) * 2 - 1),
            k = dot(d, v.f);
          let z = 30;
          for (let t = 2; t < 26;) {
            const x = v.p[0] + d[0] * t,
              y = v.p[1] + d[1] * t,
              w = v.p[2] + d[2] * t,
              e = S.sdf(x, y, w);
            if (e < 0.1 || y < top(x, w)) {
              z = t * k;
              break;
            }
            t += clamp(e * 0.7, 0.3, 1.5);
          }
          v.bg[j * GX + i] = z;
        }
    }
  const behind = (v, q) =>
    v.bg[
      clamp(Math.floor((q[1] + 1) * 0.5 * GY), 0, GY - 1) * GX + clamp(Math.floor((q[0] + 1) * 0.5 * GX), 0, GX - 1)
    ] - q[2];
  const grown = (S.shots?.[s]?.sites || [])
    .filter((q) => q.d < 16)
    .map((q) => ({ c: q.c, r: Math.max(q.r || 0.8, (q.h || 1.5) * 0.5), w: q.lead ? 2 : 1 }));
  for (const v of vs)
    v.gr = grown
      .map((g) => {
        const q = project(v, g.c);
        return [q[0], q[1], q[2], g.r / Math.max(1, q[2]), g.w];
      })
      .filter((g) => g[2] > 1);
  const foot = [
    [0, 0],
    [-1, 0],
    [1, 0],
    [-0.6, 0.8],
    [0.6, 0.8],
    [-0.6, -0.8],
    [0.6, -0.8],
    [0, 1],
    [0, -1],
  ];
  const merit = (A, B, bow, side) => {
    const d = sub(B, A),
      h = Math.hypot(d[0], d[2]) || 1e-3,
      sp = len(d) / sh.len;
    let c = 0;
    if (sp < C.speed[0]) c += (C.speed[0] - sp) * 60;
    if (sp > C.speed[1]) c += (sp - C.speed[1]) * 60;
    const lat = (d[0] * rx + d[2] * rz) / h,
      ob = Math.acos(Math.min(1, Math.abs(lat)));
    if (C.dir && lat * C.dir < 0) c += 30;
    if (ob > C.oblique) c += (ob - C.oblique) * 40;
    const climb = Math.abs(d[1]) / h;
    if (climb > C.climb) c += (climb - C.climb) * 30;
    for (let i = 0; i < NV; i++) {
      const v = vs[i],
        u = (v.t - sh.t0) / sh.len,
        p0 = at(A, B, bow, u),
        [a, y] = ride[i],
        p = [p0[0] + ax[0] * a, p0[1] + y, p0[2] + ax[1] * a],
        q = project(v, p),
        sx = q[0] * side;
      if (q[2] < C.d[0]) c += (C.d[0] - q[2]) * 6;
      if (q[2] > C.d[1]) c += (q[2] - C.d[1]) * 6;
      if (sx < C.x[0]) c += (C.x[0] - sx) * 30;
      if (sx > C.x[1]) c += (sx - C.x[1]) * 30;
      if (q[1] < C.y[0]) c += (C.y[0] - q[1]) * 30;
      if (q[1] > C.y[1]) c += (q[1] - C.y[1]) * 20;
      for (const [ex, ey] of foot) {
        const e = [p[0] + ex * C.ext[0] * rx, p[1] + ey * C.ext[1], p[2] + ex * C.ext[0] * rz],
          w = project(v, e);
        c += Math.max(0, Math.abs(w[0]) - C.edge[0]) * 12 + Math.max(0, -w[1] - C.edge[1]) * 12;
        for (const b of v.bodies) {
          const oo = W.outside(v, e, b);
          if (oo < 1.15) c += (1.15 - oo) * 10;
          const dd = Math.hypot(b.pos[0] - e[0], (b.pos[1] - e[1]) * 1.6, b.pos[2] - e[2]);
          if (dd < 2.6) c += (2.6 - dd) * 6;
        }
        for (const g of v.gr) {
          const e2 = Math.hypot(((w[0] - g[0]) * v.tx) / g[3], ((w[1] - g[1]) * v.ty) / g[3]);
          if (e2 < 1.1) c += (C.grown ?? 1.5) * g[4] * (1.1 - e2);
        }
        if (C.open) c += C.open * clamp(1 - behind(v, w) / 12, 0, 1) * 0.8;
        const hh = e[1] - top(e[0], e[2]);
        if (hh < C.room) c += Math.min(3, C.room - hh) * 5;
      }
    }
    return c;
  };
  let best = null,
    bc = 1e9,
    bs = 1;
  const z = [0, 0, 0],
    u = (a) => a[0] + r() * (a[1] - a[0]);
  for (const side of C.side ? [C.side] : [1, -1])
    for (let i = 0; i < C.tries; i++) {
      const pick = (v) =>
        unproject(v, side * u([C.x[0] - 0.25, C.x[1] + 0.25]), u([C.y[0] - 0.15, C.y[1] + 0.15]), u(C.d));
      const A = pick(vs[0]),
        B = pick(vs[NV - 1]),
        c = merit(A, B, z, side);
      if (c < bc) {
        bc = c;
        best = [A, B];
        bs = side;
      }
    }
  let bow = z;
  for (let i = 0; i < C.tries; i++) {
    const k = 1.0 * (1 - i / C.tries) + 0.05,
      j = r() < 0.5 ? 0 : 1,
      P = best.map((p, m) => (m === j ? p.map((x) => x + (r() - 0.5) * k) : p));
    let b2 = bow;
    if (C.bow && r() < 0.3) b2 = bow.map((x) => clamp(x + (r() - 0.5) * k * 0.5, -C.bow, C.bow));
    const c = merit(P[0], P[1], b2, bs) + len(b2) * 2;
    if (c < bc) {
      bc = c;
      best = P;
      bow = b2;
    }
  }
  const keys = [0, 0.25, 0.5, 0.75, 1].map((w) => [
    sh.t0 + w * sh.len,
    at(best[0], best[1], bow, w).map((x) => +x.toFixed(2)),
  ]);
  return { keys, cost: bc, side: bs };
}
