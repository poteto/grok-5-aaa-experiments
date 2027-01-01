const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const FAR = 30,
  NEAR = 90,
  FLOOR = 14;
function demandMap(views, at) {
  const E = 32,
    C = 1.5,
    N = Math.ceil((2 * E) / C) + 1,
    lows = [];
  const cams = [];
  for (const v of views) {
    const P = v.slice(at, at + 3),
      F = v.slice(6, 9),
      R = v.slice(9, 12);
    lows.push(P[1]);
    cams.push({ P, F, R, U: cross(R, F), f: v[12], fd: v[13], k: v[14], aspect: 16 / 9 });
  }
  const raw = (x, y, h) => {
    let best = FLOOR;
    for (const c of cams) {
      const d = [x - c.P[0], h - c.P[1], -y - c.P[2]],
        z = dot(d, c.F);
      if (z < 0.5) continue;
      const s = c.f / z;
      if (s <= best || Math.abs(dot(d, c.R) * s) > 540 * c.aspect + 80 || Math.abs(dot(d, c.U) * s) > 620) continue;
      const blur = (c.k * Math.abs(z - c.fd)) / z;
      best = Math.max(best, s / (1 + Math.max(0, blur - 1.5) / 5));
    }
    return best;
  };
  const layers = new Map();
  const layer = (h) => {
    const key = Math.round(h);
    let L = layers.get(key);
    if (L) return L;
    const a = new Float32Array(N * N);
    L = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) a[j * N + i] = raw(i * C - E, j * C - E, key);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let m = 0;
        for (let b = -1; b <= 1; b++)
          for (let q = -1; q <= 1; q++) {
            const u = i + q,
              w = j + b;
            if (u >= 0 && w >= 0 && u < N && w < N) m = Math.max(m, a[w * N + u]);
          }
        L[j * N + i] = m;
      }
    layers.set(key, L);
    return L;
  };
  return {
    low: Math.min(...lows),
    at(x, y, h) {
      const L = layer(h),
        u = clamp((x + E) / C, 0, N - 1.001),
        w = clamp((y + E) / C, 0, N - 1.001),
        i = u | 0,
        j = w | 0,
        k = j * N + i,
        s = u - i,
        t = w - j;
      return (L[k] * (1 - s) + L[k + 1] * s) * (1 - t) + (L[k + N] * (1 - s) + L[k + N + 1] * s) * t;
    },
  };
}
const grad = (f, x, y, e = 0.01) => {
  const gx = f(x + e, y) - f(x - e, y),
    gy = f(x, y + e) - f(x, y - e),
    l = Math.hypot(gx, gy) || 1;
  return [gx / l, gy / l];
};
export function retrace(
  p,
  f,
  level,
  { tol = [0.01, 0.0025], turn = [0.22, 0.08], max = [2.4, 1.4], min = 0.07, soften = 2 } = {},
) {
  let len = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const ds = Math.max(min * 0.6, len / 6000),
    n = Math.round(len / ds);
  if (n < 24) return null;
  let D = [],
    acc = 0,
    nxt = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (nxt < acc + l && D.length < n) {
      const t = (nxt - acc) / l;
      D.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      nxt += len / n;
    }
    acc += l;
  }
  const N = D.length;
  for (let i = 0; i < N; i += 7) if (Math.abs(f(D[i][0], D[i][1])) > 0.12) return null;
  const project = (q) =>
    q.map(([x, y]) => {
      for (let k = 0; k < 2; k++) {
        const v = clamp(f(x, y), -0.1, 0.1);
        if (Math.abs(v) < 2e-4) break;
        const g = grad(f, x, y);
        x -= g[0] * v;
        y -= g[1] * v;
      }
      return [x, y];
    });
  D = project(D);
  const D0 = D;
  for (let it = 0; it < soften; it++) {
    const w = Math.max(1, Math.round(0.12 / ds)),
      P0 = D;
    D = P0.map((q, i) => {
      let x = 0,
        y = 0;
      for (const k of [-w, w]) {
        const o = P0[(i + k + N) % N];
        x += o[0];
        y += o[1];
      }
      x = q[0] * 0.5 + x * 0.25;
      y = q[1] * 0.5 + y * 0.25;
      const ex = x - D0[i][0],
        ey = y - D0[i][1],
        e = Math.hypot(ex, ey);
      return e > 0.012 ? [D0[i][0] + (ex / e) * 0.012, D0[i][1] + (ey / e) * 0.012] : [x, y];
    });
  }
  const nrm = D.map((_, i) => {
    const a = D[(i + N - 2) % N],
      b = D[(i + 2) % N],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  const pick = (r, u) => r[0] + (r[1] - r[0]) * u;
  const out = [];
  let i = 0;
  const at = (k) => D[k % N];
  while (i < N) {
    const A = at(i),
      u = level(A[0], A[1]),
      T = pick(tol, u),
      cosT = Math.cos(pick(turn, u)),
      Lmax = pick(max, u),
      n0 = nrm[i];
    out.push(A);
    const fits = (k) => {
      const B = at(k),
        ex = B[0] - A[0],
        ey = B[1] - A[1],
        l = Math.hypot(ex, ey);
      if (l < min) return true;
      const n1 = nrm[k % N];
      if (l > Lmax || n0[0] * n1[0] + n0[1] * n1[1] < cosT) return false;
      for (let m = i + 1; m < k; m++) {
        const q = at(m);
        if (Math.abs((q[0] - A[0]) * ey - (q[1] - A[1]) * ex) / l > T) return false;
      }
      return true;
    };
    let k = i + 1,
      step = 1;
    while (k + step < N && fits(k + step)) {
      k += step;
      step = Math.min(step * 2, 8);
    }
    while (k + 1 < N && fits(k + 1)) k++;
    if (N - k <= 1 || (k - i > 1 && (N - k) * ds < min)) break;
    i = k;
  }
  return out.length >= 8 ? out : null;
}
export function makeRefine(views) {
  if (!views || !views.length) return null;
  const fixed = demandMap(views, 0),
    upper = demandMap(views, 3);
  const share = (s) => clamp((s - FAR) / (NEAR - FAR), 0, 1);
  const stats = { retraced: 0, skipped: 0 };
  const R = {
    stats,
    share,
    enter(o = [0, 0], { spin = 0, top = false, h = 12, gain = 1 } = {}) {
      const M = top ? upper : fixed;
      let best = 0;
      if (spin)
        for (let k = 0; k < 12; k++)
          for (const r of [0, 0.5, 1]) {
            const a = k * 0.5236;
            best = Math.max(best, M.at(o[0] + Math.cos(a) * spin * r, o[1] + Math.sin(a) * spin * r, h));
          }
      R.frame = { o, M, spin, best, gain };
      return R;
    },
    px(x, y, h) {
      const F = R.frame;
      return F.spin ? F.best * F.gain : F.M.at(x + F.o[0], y + F.o[1], h) * F.gain;
    },
    u(x, y, h) {
      return share(R.px(x, y, h));
    },
    above: (h) => R.frame.M.low > h + 0.3,
    k(u, lo, hi) {
      if (hi > 1) hi = 1 + 0.4 * (hi - 1);
      return u < 0.5 ? lo + (1 - lo) * u * 2 : 1 + (hi - 1) * (u * 2 - 1);
    },
    n(u, base, lo, hi, min = 1) {
      return Math.max(min, Math.round(base * R.k(u, lo, hi)));
    },
    outline(loop, f, h, gain = 1, trace) {
      const r = retrace(loop, f, (x, y) => Math.min(0.6, share(R.px(x, y, h) * gain)), trace);
      stats[r ? 'retraced' : 'skipped']++;
      return r;
    },
    peak(loop, h) {
      let m = 0;
      for (let i = 0; i < loop.length; i += 2) m = Math.max(m, R.u(loop[i][0], loop[i][1], h));
      return m;
    },
  };
  return R.enter();
}
