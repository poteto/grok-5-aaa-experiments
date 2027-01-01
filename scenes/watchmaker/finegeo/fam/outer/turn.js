import { TAU, D2R, clamp, mix, noise, ID, range, deep } from './lib.js';
export function read(prof, crease = 35) {
  const P = [];
  let s = 0;
  for (const p of prof) {
    const q = P[P.length - 1];
    if (q) {
      const l = Math.hypot(p[0] - q.r, p[1] - q.y);
      if (l < 1e-6) continue;
      s += l;
    }
    P.push({ r: p[0], y: p[1], e: p[2], ao: p[3] ?? 1, k: p[4] ?? 1, g: p[5] || 0, s, h: false });
  }
  const cc = Math.cos(crease * D2R);
  for (let i = 1; i < P.length - 1; i++) {
    const a = nrm(P[i - 1], P[i]),
      b = nrm(P[i], P[i + 1]),
      p = P[i];
    p.d = a[0] * b[0] + a[1] * b[1];
    p.out = a[0] * b[1] - a[1] * b[0];
    p.h = p.d < cc;
    p.e ??= p.out > 0.3 ? 1 : 0;
  }
  for (const p of P) p.e ??= 0;
  return P;
}
export function nrm(a, b) {
  const dr = b.r - a.r,
    dy = b.y - a.y,
    l = Math.hypot(dr, dy) || 1;
  return [dy / l, -dr / l];
}
export const pt = (a, b, t, o) => ({
  r: mix(a.r, b.r, t),
  y: mix(a.y, b.y, t),
  e: mix(a.e, b.e, t),
  ao: mix(a.ao, b.ao, t),
  k: mix(a.k, b.k, t),
  g: mix(a.g || 0, b.g || 0, t),
  s: mix(a.s, b.s, t),
  h: false,
  ...o,
});
export const dist = (a, b) => Math.hypot(b.r - a.r, b.y - a.y);
export const herm = (t, L) => {
  const t2 = t * t,
    t3 = t2 * t;
  return [2 * t3 - 3 * t2 + 1, (t3 - 2 * t2 + t) * L, 3 * t2 - 2 * t3, (t3 - t2) * L];
};
export function refine(P, o = {}) {
  const n = P.length,
    out = [],
    round = o.round ?? 0.12,
    step = o.step ?? 0.6;
  const F = P.map((p, i) =>
    i && i < n - 1 && p.h && p.out > 0.2
      ? Math.min(round, dist(P[i - 1], p) * (o.share ?? 0.4), dist(p, P[i + 1]) * (o.share ?? 0.4), p.r * 0.3)
      : 0,
  );
  const dirAt = (i) => {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(n - 1, i + 1)],
      l = dist(a, b) || 1;
    return [(b.r - a.r) / l, (b.y - a.y) / l];
  };
  const curved = (i) => i > 0 && i < n - 1 && !P[i].h && P[i].d < 0.9995;
  for (let i = 0; i < n - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      L = dist(a, b),
      ta = F[i] / L,
      tb = 1 - F[i + 1] / L;
    if (F[i]) {
      const A = pt(P[i - 1], a, 1 - F[i] / dist(P[i - 1], a)),
        B = pt(a, b, ta),
        k = o.fk ?? 2;
      for (let j = 0; j < k; j++) {
        const t = j / k,
          u = 1 - t;
        out.push(
          pt(A, B, t, {
            r: u * u * A.r + 2 * u * t * a.r + t * t * B.r,
            y: u * u * A.y + 2 * u * t * a.y + t * t * B.y,
            e: a.e,
            ao: a.ao,
            h: k === 1,
          }),
        );
      }
    }
    out.push(ta ? pt(a, b, ta, { e: a.e, h: (o.fk ?? 2) === 1 }) : a);
    const ca = curved(i),
      cb = curved(i + 1),
      cuts = o.cuts && o.cuts(a, b, i, L);
    if (cuts && cuts.length) {
      const [nr, ny] = nrm(a, b);
      for (const [t, dep0, w] of cuts) {
        const dep = deep(dep0);
        const hw = w / 2 / L;
        if (t - hw <= ta || t + hw >= tb) continue;
        for (const [tt, d] of [
          [t - hw, 0],
          [t, dep],
          [t + hw, 0],
        ]) {
          const q = pt(a, b, tt, { h: true, e: d ? 0 : 0.7 });
          q.r = Math.max(0, q.r - nr * d);
          q.y -= ny * d;
          if (d) {
            q.ao *= 0.55;
            q.k *= o.ck ?? 1;
          }
          out.push(q);
        }
      }
    } else if ((ca || cb) && L > step * 0.7) {
      const d0 = [(b.r - a.r) / L, (b.y - a.y) / L],
        m0 = ca ? dirAt(i) : d0,
        m1 = cb ? dirAt(i + 1) : d0,
        k = clamp(Math.ceil(L / step), 2, o.kmax ?? 6);
      for (let j = 1; j < k; j++) {
        const t = mix(ta, tb, j / k),
          h = herm(t, L);
        out.push(
          pt(a, b, t, {
            r: Math.max(0, h[0] * a.r + h[1] * m0[0] + h[2] * b.r + h[3] * m1[0]),
            y: h[0] * a.y + h[1] * m0[1] + h[2] * b.y + h[3] * m1[1],
          }),
        );
      }
    }
  }
  out.push(P[n - 1]);
  return out;
}
export const rmaxOf = (P) => {
  let r = 0;
  for (const p of P) r = Math.max(r, p.r ?? p[0]);
  return r;
};
export function spin(O, P, o = {}) {
  const n = P.length;
  if (n < 2) return;
  const rmax = o.rmax || rmaxOf(P),
    a0 = o.a0 || 0,
    a1 = o.a1 ?? TAU,
    mode = o.uv,
    D = o.disp;
  const N = o.ang ? o.ang.length - 1 : o.n || O.seg(rmax);
  const A = o.ang || range(N + 1, (k) => a0 + ((a1 - a0) * k) / N),
    cs = A.map(Math.cos),
    ss = A.map(Math.sin);
  const sn = range(n - 1, (i) => nrm(P[i], P[i + 1]));
  const normal = (i, side) => {
    const u = sn[i - 1],
      v = sn[i];
    if (!u || !v) return u || v;
    if (P[i].h) return side ? v : u;
    const x = u[0] + v[0],
      y = u[1] + v[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const uv = (r, k, s) =>
    mode === 'flat' ? [r * cs[k], r * ss[k]] : mode === 'axial' ? [s, A[k] * rmax] : [A[k] * rmax, s];
  let G;
  if (D)
    G = P.map((p, i) => {
      const u = sn[i - 1] || sn[i],
        v = sn[i] || sn[i - 1],
        l = Math.hypot(u[0] + v[0], u[1] + v[1]) || 1,
        nr = (u[0] + v[0]) / l,
        ny = (u[1] + v[1]) / l;
      return A.map((t, k) => {
        const d = D(p.r, p.y, t, nr, ny),
          r = Math.max(0, p.r - nr * d);
        return [r * cs[k], p.y - ny * d, r * ss[k], d];
      });
    });
  const ring = (i, side) => {
    const p = P[i],
      [nr, ny] = normal(i, side),
      keep = O.g;
    if (p.g) O.g = p.g;
    const out = ring0(i, side, p, nr, ny);
    O.g = keep;
    return out;
  };
  const ring0 = (i, side, p, nr, ny) => {
    const fl = mode === 'flat',
      ax = mode === 'axial';
    if (p.r < 1e-6)
      return new Array(N + 1).fill(
        O.v(
          0,
          p.y,
          0,
          0,
          ny < 0 ? -1 : 1,
          0,
          fl ? 0 : ax ? p.s : A[0] * rmax,
          fl ? 0 : ax ? A[0] * rmax : p.s,
          p.e,
          p.ao,
          p.k,
        ),
      );
    const out = new Array(N + 1);
    for (let k = 0; k <= N; k++) {
      const u = fl ? p.r * cs[k] : ax ? p.s : A[k] * rmax,
        w = fl ? p.r * ss[k] : ax ? A[k] * rmax : p.s;
      if (!G) {
        out[k] = O.v(p.r * cs[k], p.y, p.r * ss[k], nr * cs[k], ny, nr * ss[k], u, w, p.e, p.ao, p.k);
        continue;
      }
      const g = G[i][k],
        ga = G[i][(k + N - 1) % N],
        gb = G[i][(k + 1) % N],
        gc = G[p.h && side ? i : Math.max(0, i - 1)][k],
        gd = G[p.h && !side ? i : Math.min(n - 1, i + 1)][k];
      let nx = nr * cs[k],
        nyy = ny,
        nz = nr * ss[k];
      if (g[3] || ga[3] || gb[3] || gc[3] || gd[3]) {
        const tx = gb[0] - ga[0],
          ty = gb[1] - ga[1],
          tz = gb[2] - ga[2],
          sx = gd[0] - gc[0],
          sy = gd[1] - gc[1],
          sz = gd[2] - gc[2];
        const X = sy * tz - sz * ty,
          Y = sz * tx - sx * tz,
          Z = sx * ty - sy * tx,
          f = X * nx + Y * ny + Z * nz < 0 ? -1 : 1;
        nx = X * f;
        nyy = Y * f;
        nz = Z * f;
      }
      out[k] = O.v(
        g[0],
        g[1],
        g[2],
        nx,
        nyy,
        nz,
        u,
        w,
        p.e,
        p.ao * (o.occ ? o.occ(g[3]) : 1),
        o.shade ? p.k * o.shade(g[3]) : p.k,
      );
    }
    return out;
  };
  let prev = ring(0, 1);
  for (let i = 1; i < n; i++) {
    const cur = ring(i, 0);
    O.strip(prev, cur);
    prev = P[i].h && i < n - 1 ? ring(i, 1) : cur;
  }
}
export function turn(O, prof, o = {}) {
  const P = read(prof, o.crease ?? 35);
  spin(O, O.lo && !o.keep ? P : refine(P, { round: 0.1, step: 0.8 / O.q, fk: 2, kmax: 4, ...o }), o);
}
export function slotted(O, prof, o = {}) {
  const R = rmaxOf(prof),
    y0 = prof[0][1],
    y1 = Math.max(...prof.map((p) => p[1]));
  const w = ((o.w ?? R * 0.3) * (O.hero ? 1.2 : 1)) / 2,
    yf = y1 - Math.min(deep(o.dep ?? (y1 - y0) * 0.55, 1.4) * (O.hero ? 1.2 : 1), (y1 - y0) * 0.9);
  const P = read(prof, 60);
  let cut = 0;
  while (cut < P.length - 2 && P[cut + 1].y < yf) cut++;
  const F = pt(P[cut], P[cut + 1], clamp((yf - P[cut].y) / (P[cut + 1].y - P[cut].y || 1)));
  const N = o.n || O.seg(R, 10, 20),
    uv = o.uv || 'around',
    fl = uv === 'flat';
  spin(
    O,
    [
      ...(o.under === false ? [] : [pt(P[0], P[0], 0, { r: 0, ao: 0.6 })]),
      { ...P[0], h: true },
      ...P.slice(1, cut + 1),
      F,
    ],
    { n: N, uv, rmax: R },
  );
  const top = [F, ...P.slice(cut + 1)],
    M = N >> 1;
  for (const sg of [1, -1]) {
    let prev = null;
    const E = [];
    for (let i = 0; i < top.length; i++) {
      const p = top[i];
      let { r, y } = p,
        last = false;
      if (r <= w * 1.02) {
        const q = top[i - 1];
        if (!q) break;
        y = mix(q.y, y, clamp((q.r - w * 1.02) / (q.r - r || 1)));
        r = w * 1.02;
        last = true;
      }
      const [nr, ny] = nrm(top[Math.max(0, i - 1)], top[Math.min(top.length - 1, i + 1)]),
        th = Math.asin(clamp(w / r, 0, 1));
      const cur = range(M + 1, (k) => {
        const an = th + ((Math.PI - 2 * th) * k) / M,
          c = Math.cos(an),
          s = Math.sin(an) * sg;
        const edge = O.hero && (k === 0 || k === M);
        O.g = O.hero ? (edge ? 0.9 : i === 1 ? 0.7 : 0.1) : 0;
        const v = O.v(
          r * c,
          y,
          r * s,
          nr * c,
          ny,
          nr * s,
          fl ? r * c : an * R,
          fl ? r * s : p.s,
          p.e,
          p.ao,
          O.hero && !i ? 0.8 : 1,
        );
        O.g = 0;
        return v;
      });
      const x = r * Math.cos(th);
      E.push(
        [-x, x].map((X) => O.v(X, y, sg * w, 0, 0.25, -sg, X, y, 0.4, i ? 0.85 : 0.6, O.hero ? (i ? 0.9 : 0.5) : 0.8)),
      );
      O.strip(prev, cur);
      prev = cur;
      if (last) break;
    }
    for (let i = 1; i < E.length; i++) O.strip(E[i - 1], E[i]);
  }
  const x = Math.sqrt(Math.max(0, F.r * F.r - w * w));
  O.quad(
    ...[
      [-x, -w],
      [x, -w],
      [x, w],
      [-x, w],
    ].map(([a, b]) => O.v(a, yf, b, 0, 1, 0, a, b, 0, 0.35, 0.35)),
  );
}
