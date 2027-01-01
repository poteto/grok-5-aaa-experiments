import { G } from './util.js';

function project(A, i, on, mu, cap, g, out) {
  const x = A[3 * i],
    y = A[3 * i + 1] + g,
    z = A[3 * i + 2];
  let px = 0,
    py = 0,
    pz = 0;
  if (on) {
    const r = Math.sqrt(x * x + z * z);
    if (y >= 0 && y <= cap && r <= mu * y) {
      px = x;
      py = y;
      pz = z;
    } else if (r * mu + y <= 0 || (mu === 0 && y <= 0)) {
    } else {
      py = Math.min(cap, Math.max(0, r > mu * y ? (y + mu * r) / (1 + mu * mu) : y));
      const pr = Math.min(r, mu * py),
        k = r > 1e-12 ? pr / r : 0;
      px = x * k;
      pz = z * k;
    }
  }
  out[3 * i] = px;
  out[3 * i + 1] = py - g;
  out[3 * i + 2] = pz;
  return Math.sqrt((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2);
}

function accel(X, n, k, A) {
  for (let i = 1; i < n - 1; i++)
    for (let c = 0; c < 3; c++) A[3 * i + c] = (X[3 * i + 3 + c] - 2 * X[3 * i + c] + X[3 * i - 3 + c]) * k;
  if (n > 2)
    for (let c = 0; c < 3; c++) {
      A[c] = A[3 + c];
      A[3 * n - 3 + c] = A[3 * n - 6 + c];
    }
  return A;
}

export function makeFeasible({
  hz = 120,
  t0 = 0,
  n = 0,
  com,
  support,
  mass = 5.5,
  mu = 0.7,
  maxShift = 0.03,
  maxForce = Infinity,
  window = 0.15,
  iterations = 60,
  gravity = G,
}) {
  n ||= (com.length / 3) | 0;
  const X0 = Float64Array.from(com),
    out = Float64Array.from(X0),
    shift = new Float64Array(3 * n),
    acc = new Float64Array(3 * n);
  const h2 = 1 / (hz * hz),
    K = hz * hz,
    cap = maxForce * gravity;
  const on = (i) => !support || support[i] > 0;
  const scratch = new Float64Array(3 * n);
  const measure = (X) => {
    accel(X, n, K, acc);
    let s = 0,
      mx = 0;
    for (let i = 1; i < n - 1; i++) {
      const v = project(acc, i, on(i), mu, cap, gravity, scratch) / gravity;
      s += v;
      if (v > mx) mx = v;
    }
    return { mean: n > 2 ? s / (n - 2) : 0, max: mx };
  };
  const before = measure(X0);
  const stats = {
    t0,
    hz,
    n,
    residualBefore: before.mean,
    peakBefore: before.max,
    residualAfter: before.mean,
    peakAfter: before.max,
    maxShift: 0,
    rmsShift: 0,
    clamped: 0,
    peakForce: 0,
    iterations: 0,
  };
  const A0 = Float64Array.from(acc);
  if (n > 4 && before.max > 1e-6 && maxShift > 0) {
    const lam = Math.pow(window * hz, 4) * 0.25,
      d0 = new Float64Array(n),
      d1 = new Float64Array(n),
      d2 = new Float64Array(n);
    for (let i = 1; i < n - 1; i++) {
      d0[i - 1] += lam;
      d0[i] += 4 * lam;
      d0[i + 1] += lam;
      d1[i] -= 2 * lam;
      d1[i + 1] -= 2 * lam;
      d2[i + 1] += lam;
    }
    for (let i = 0; i < n; i++) d0[i] += 1;
    const L1 = new Float64Array(n),
      L2 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const l2 = i > 1 ? d2[i] / d0[i - 2] : 0;
      L2[i] = l2;
      const l1 = i > 0 ? (d1[i] - (i > 1 ? l2 * L1[i - 1] * d0[i - 2] : 0)) / d0[i - 1] : 0;
      L1[i] = l1;
      d0[i] -= (i > 0 ? l1 * l1 * d0[i - 1] : 0) + (i > 1 ? l2 * l2 * d0[i - 2] : 0);
    }
    const rhs = new Float64Array(n),
      Z = Float64Array.from(A0),
      U = new Float64Array(3 * n),
      T = new Float64Array(3 * n);
    for (let it = 0; it < iterations; it++) {
      stats.iterations = it + 1;
      for (let j = 0; j < 3 * n; j++) T[j] = acc[j] + U[j];
      for (let i = 1; i < n - 1; i++) project(T, i, on(i), mu * 0.98, cap * 0.98, gravity, Z);
      for (let c = 0; c < 3; c++) {
        rhs.fill(0);
        for (let i = 1; i < n - 1; i++) {
          const j = 3 * i + c,
            v = lam * h2 * (Z[j] - U[j] - A0[j]);
          rhs[i - 1] += v;
          rhs[i] -= 2 * v;
          rhs[i + 1] += v;
        }
        for (let i = 0; i < n; i++) rhs[i] -= (i > 0 ? L1[i] * rhs[i - 1] : 0) + (i > 1 ? L2[i] * rhs[i - 2] : 0);
        for (let i = n - 1; i >= 0; i--) {
          rhs[i] = rhs[i] / d0[i] - (i < n - 1 ? L1[i + 1] * rhs[i + 1] : 0) - (i < n - 2 ? L2[i + 2] * rhs[i + 2] : 0);
          shift[3 * i + c] = rhs[i];
        }
      }
      for (let j = 0; j < 3 * n; j++) out[j] = X0[j] + shift[j];
      accel(out, n, K, acc);
      let worst = 0;
      for (let i = 1; i < n - 1; i++) {
        let e = 0;
        for (let c = 0; c < 3; c++) {
          const j = 3 * i + c,
            d = acc[j] - Z[j];
          U[j] += d;
          e += d * d;
        }
        if (e > worst) worst = e;
      }
      if (it > 3 && worst < 1e-4) break;
    }
    let peak = 0;
    const S = new Float64Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(shift[3 * i], shift[3 * i + 1], shift[3 * i + 2]);
      if (l > peak) peak = l;
      if (l > maxShift) {
        S[i] = maxShift / l;
        stats.clamped++;
      }
    }
    if (peak > maxShift) {
      const w = Math.max(2, Math.round(window * hz)),
        M = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        let v = 1;
        for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) if (S[j] < v) v = S[j];
        M[i] = v;
      }
      for (let i = 0; i < n; i++) {
        let v = 0,
          q = 0;
        for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) {
          v += M[j];
          q++;
        }
        v /= q;
        for (let c = 0; c < 3; c++) shift[3 * i + c] *= v;
      }
    }
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(shift[3 * i], shift[3 * i + 1], shift[3 * i + 2]);
      if (l > stats.maxShift) stats.maxShift = l;
      ss += l * l;
    }
    for (let j = 0; j < 3 * n; j++) out[j] = X0[j] + shift[j];
    stats.rmsShift = Math.sqrt(ss / n);
    const after = measure(out);
    stats.residualAfter = after.mean;
    stats.peakAfter = after.max;
  }
  let pf = 0;
  for (let i = 1; i < n - 1; i++) pf = Math.max(pf, Math.hypot(acc[3 * i], acc[3 * i + 1] + gravity, acc[3 * i + 2]));
  stats.peakForce = pf * mass;
  stats.peakBW = pf / gravity;
  return { com: out, acc, shift, stats };
}

export function sampleFeasible(F, t, R, dt = 1 / 240) {
  const { hz, t0, n } = F.stats,
    C = F.com,
    h = dt * hz;
  R.acc ||= [0, 0, 0];
  if (n < 3) {
    for (let c = 0; c < 3; c++) {
      R.com[c] = C[c];
      R.acc[c] = 0;
    }
    return R;
  }
  const at = (f, o) => {
    f = Math.min(n - 1.5, Math.max(0.5, f));
    const j = Math.min(n - 2, Math.round(f)),
      u = f - j,
      a = 0.5 * (0.5 - u) ** 2,
      b = 0.75 - u * u,
      d = 0.5 * (0.5 + u) ** 2;
    for (let c = 0; c < 3; c++) o[c] = a * C[3 * j - 3 + c] + b * C[3 * j + c] + d * C[3 * j + 3 + c];
  };
  const f = (t - t0) * hz,
    p = [0, 0, 0],
    q = [0, 0, 0],
    g = 1 / (dt * dt);
  at(f - 2 * h, p);
  at(f - h, q);
  at(f, R.com);
  for (let c = 0; c < 3; c++) R.acc[c] = (p[c] - 2 * q[c] + R.com[c]) * g;
  return R;
}
