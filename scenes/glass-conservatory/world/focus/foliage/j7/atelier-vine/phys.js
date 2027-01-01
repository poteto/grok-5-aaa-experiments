import { add, sub, scale, madd, cross, len, norm, mix3, anyPerp, clamp, mix, dist, perp, UP } from './form.js';

export const plen = (P) => {
  let l = 0;
  for (let i = 1; i < P.length; i++) l += dist(P[i], P[i - 1]);
  return l;
};
export function along(P) {
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i], P[i - 1]));
  return S;
}

export function even(P, step) {
  const S = along(P),
    L = S[S.length - 1],
    n = Math.max(1, Math.round(L / step)),
    out = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < S.length - 2 && S[j + 1] < s) j++;
    out.push(mix3(P[j], P[j + 1] || P[j], clamp((s - S[j]) / (S[j + 1] - S[j] || 1))));
  }
  return out;
}
export function smoothPath(P, it = 2, k = 0.5) {
  let Q = P.map((p) => p.slice());
  for (let r = 0; r < it; r++)
    Q = Q.map((p, i) => (i === 0 || i === Q.length - 1 ? p : mix3(p, mix3(Q[i - 1], Q[i + 1], 0.5), k)));
  return Q;
}
export function catmull(P, step = 0.05) {
  if (P.length < 3) return even(P, step);
  const n = P.length,
    out = [];
  for (let i = 0; i < n - 1; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[i],
      c = P[i + 1],
      d = P[Math.min(n - 1, i + 2)],
      m = Math.max(2, Math.ceil(dist(b, c) / step));
    for (let k = 0; k < m; k++) {
      const u = k / m;
      out.push(
        [0, 1, 2].map(
          (j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * u +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
        ),
      );
    }
  }
  out.push(P[n - 1].slice());
  return even(out, step);
}

export function track(P) {
  const S = along(P),
    L = S[S.length - 1];
  return {
    P,
    S,
    L,
    at(s) {
      s = clamp(s, 0, L);
      let lo = 0,
        hi = S.length - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (S[m] <= s) lo = m;
        else hi = m;
      }
      const u = clamp((s - S[lo]) / (S[hi] - S[lo] || 1));
      return { p: mix3(P[lo], P[hi], u), T: norm(sub(P[hi], P[lo])), i: lo, u };
    },
  };
}

export const bendLength = (r, leafy = 1) => (0.12 * Math.pow(r / 0.003, 2 / 3)) / Math.cbrt(leafy);

export function shoot(p0, d0, L, o = {}) {
  const n = o.n || clamp(Math.round(L / 0.04), 8, 48),
    ds = L / n,
    lb = o.lb ?? 0.12;
  let H = [d0[0], 0, d0[2]];
  const hl = len(H);
  H = hl < 1e-3 ? o.side || [1, 0, 0] : scale(H, 1 / hl);
  const S = cross(UP, H),
    el0 = Math.atan2(d0[1], hl);
  const B = lb ** 3,
    th = new Float64Array(n),
    k0 = new Float64Array(n),
    st = new Float64Array(n),
    Wt = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    k0[i] = (o.rest || 0) / n + (o.curl ? o.curl * Math.max(0, (t - 0.8) / 0.2) * (2 / (0.2 * n)) : 0);
    st[i] = (B * mix(1, o.taper ?? 0.25, t)) / ds;
  }
  let acc = o.tip || 0;
  for (let i = n - 1; i >= 0; i--) {
    const w = ds * (o.load ? o.load((i + 0.5) / n) : 1);
    Wt[i] = acc + w / 2;
    acc += w;
  }
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * ds,
      g = 1 - Math.exp(-(s * s) / (lb * lb * 2.5));
    th[i] = mix(el0, -Math.PI / 2, g) + (o.curl || 0) * Math.max(0, (i / n - 0.8) / 0.2);
  }
  const g = new Float64Array(n),
    d = new Float64Array(n),
    c = new Float64Array(n),
    cp = new Float64Array(n),
    dp = new Float64Array(n);
  for (let it = 0; it < 60; it++) {
    for (let i = 0; i < n; i++) {
      const prev = i ? th[i - 1] : el0,
        sn = i < n - 1 ? st[i + 1] : 0;
      g[i] =
        st[i] * (th[i] - prev - k0[i]) - (sn ? sn * (th[i + 1] - th[i] - k0[i + 1]) : 0) + ds * Wt[i] * Math.cos(th[i]);
      d[i] = (st[i] + sn) * 1.1 + ds * Wt[i] * (Math.abs(Math.sin(th[i])) + 0.2) + 1e-12;
      c[i] = -sn;
    }
    cp[0] = c[0] / d[0];
    dp[0] = -g[0] / d[0];
    for (let i = 1; i < n; i++) {
      const m = d[i] - c[i - 1] * cp[i - 1];
      cp[i] = c[i] / m;
      dp[i] = (-g[i] - c[i - 1] * dp[i - 1]) / m;
    }
    let x = dp[n - 1];
    th[n - 1] += clamp(x, -0.25, 0.25);
    for (let i = n - 2; i >= 0; i--) {
      x = dp[i] - cp[i] * x;
      th[i] += clamp(x, -0.25, 0.25);
    }
  }
  const P = [p0.slice()];
  let cur = p0.slice();
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n,
      t0 = i / n;
    let D = add(scale(H, Math.cos(th[i]) * ds), scale(UP, Math.sin(th[i]) * ds));
    if (o.drift) D = madd(D, S, o.drift(t) - o.drift(t0));
    if (o.drift2) D = madd(D, H, o.drift2(t) - o.drift2(t0));
    let q = madd(cur, norm(D), ds);
    if (o.env) {
      q = o.env.push(q, o.r ?? 0.01);
      q = madd(cur, norm(sub(q, cur)), ds);
      q = o.env.push(q, (o.r ?? 0.01) * 0.7);
      if (o.env.free && i > 1 && o.env.free(q) < 0) break;
    }
    cur = q;
    P.push(q);
  }
  return P;
}

export function catenary(a, b, slack = 0.2, n = 32) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    h = Math.max(1e-3, Math.hypot(dx, dz)),
    v = b[1] - a[1],
    L = Math.hypot(h, v) * (1 + Math.max(0.005, slack));
  const r = Math.sqrt(L * L - v * v) / h;
  let lo = 1e-4,
    hi = 50;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (Math.sinh(m) / m < r) lo = m;
    else hi = m;
  }
  const c = h / (2 * lo),
    x0 = h / 2 - c * Math.atanh(clamp(v / L, -0.999, 0.999)),
    out = [];
  for (let i = 0; i <= n; i++) {
    const x = (h * i) / n,
      y = c * (Math.cosh((x - x0) / c) - Math.cosh(x0 / c));
    out.push([a[0] + (dx * i) / n, a[1] + y, a[2] + (dz * i) / n]);
  }
  return even(out, L / n);
}

export function settle(P0, { pins = [0], env, r = 0.01, it = 80, stiff = 0.2, g = 0.004, goal, pull = 0 } = {}) {
  const n = P0.length,
    P = P0.map((p) => p.slice()),
    Q = P0.map((p) => p.slice()),
    R = P0.slice(1).map((p, i) => dist(p, P0[i])),
    fix = new Set(pins);
  for (let k = 0; k < it; k++) {
    for (let i = 0; i < n; i++) {
      if (fix.has(i)) continue;
      const p = P[i],
        q = Q[i];
      for (let c = 0; c < 3; c++) {
        const v = (p[c] - q[c]) * 0.9;
        q[c] = p[c];
        p[c] += v;
      }
      p[1] -= g;
      if (goal && pull) for (let c = 0; c < 3; c++) p[c] += (goal[i][c] - p[c]) * pull;
    }
    for (let s = 0; s < 6; s++) {
      for (let i = 0; i < n - 1; i++) link(i, i + 1, R[i], 1);
      if (stiff) for (let i = 0; i < n - 2; i++) link(i, i + 2, R[i] + R[i + 1], stiff * 0.3);
    }
    if (env)
      for (let i = 0; i < n; i++)
        if (!fix.has(i)) {
          const q = env.push(P[i], r);
          P[i][0] = q[0];
          P[i][1] = q[1];
          P[i][2] = q[2];
        }
  }
  function link(i, j, l, w) {
    const a = P[i],
      b = P[j],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      d = Math.hypot(dx, dy, dz) || 1e-9,
      fa = fix.has(i),
      fb = fix.has(j);
    if (fa && fb) return;
    const e = ((d - l) / d) * w * (fa || fb ? 1 : 0.5);
    if (!fa) {
      a[0] += dx * e;
      a[1] += dy * e;
      a[2] += dz * e;
    }
    if (!fb) {
      b[0] -= dx * e;
      b[1] -= dy * e;
      b[2] -= dz * e;
    }
  }
  return P;
}

export function braid(P, off, pitch, phase = 0) {
  const S = along(P);
  let N = anyPerp(norm(sub(P[1], P[0])));
  return P.map((p, i) => {
    const T = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
    N = norm(perp(N, T));
    const B = cross(T, N),
      a = phase + (S[i] / pitch) * Math.PI * 2,
      o = typeof off === 'function' ? off(i / (P.length - 1)) : off;
    return madd(madd(p, N, Math.cos(a) * o), B, Math.sin(a) * o);
  });
}
