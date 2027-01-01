const G = 9.81,
  RHO = 1.2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const WING_AREA = 190,
  MASS = 5000,
  R60 = 10;
export function wingForce(rate, V, span) {
  const vf = Math.max(0, rate) * R60,
    vu = Math.max(0, -rate) * R60,
    v2 = V * V + vf * vf;
  const q = 0.5 * RHO * v2 * WING_AREA * span;
  const alpha = Math.atan2(vf, Math.max(V, 6));
  const cl = Math.min(1.8, 4.5 * alpha);
  return (q * cl - 0.25 * 0.5 * RHO * vu * vu * WING_AREA * span) / (MASS * G);
}

function close(F, W, n, dt, rx, rv) {
  let mm = 0,
    mp = 0,
    pp = 0;
  for (let j = 0; j < n; j++) {
    const r = (n - j) * dt,
      w = W[j] * dt;
    mm += w;
    mp += w * r;
    pp += w * r * r;
  }
  const det = mm * pp - mp * mp,
    c1 = (rv * pp - rx * mp) / det,
    c2 = (rx * mm - rv * mp) / det;
  for (let j = 0; j < n; j++) F[j] = W[j] * (c1 + c2 * (n - j) * dt);
}

export function fly({
  i0,
  i1,
  dt,
  cuts,
  guide,
  shape,
  share,
  x0,
  v0,
  out,
  force,
  land,
  maxG = 4.5,
  base = 0.25,
  surge = 0.9,
}) {
  const edges = [i0, ...cuts.filter((c) => c > i0 + 20 && c < i1 - (land ? 70 : 10)).sort((a, b) => a - b), i1];
  const gv = (i, k) => {
    const a = Math.max(0, i - 4),
      b = Math.min(guide[k].length - 1, i + 4);
    return (guide[k][b] - guide[k][a]) / ((b - a) * dt);
  };
  const x = x0.slice(),
    v = v0.slice();
  for (let k = 0; k < 3; k++) out[k][i0] = x[k];
  const last = edges.length - 2;
  for (let e = 0; e <= last; e++) {
    const a = edges[e],
      b = edges[e + 1],
      n = b - a,
      T = n * dt;
    const W = new Float64Array(n);
    let m = 0,
      p = 0,
      mean = 0;
    for (let j = 0; j < n; j++) mean += shape[a + j] / n;
    for (let j = 0; j < n; j++) {
      const s = mean > 1e-4 ? shape[a + j] / mean : 1;
      W[j] = base + (1 - base) * s;
      m += W[j] * dt;
      p += W[j] * dt * (n - j) * dt;
    }
    const hv = [gv(b, 0), gv(b, 2)],
      hl = Math.hypot(hv[0], hv[1]) || 1,
      h = [hv[0] / hl, 0, hv[1] / hl];
    const F = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    for (let k = 0; k < 3; k++) {
      const g = k === 1 ? -G : 0,
        x1 = guide[k][b],
        v1 = gv(b, k);
      const xf = x[k] + v[k] * T + 0.5 * g * dt * dt * n * (n + 1),
        vf = v[k] + g * T;
      if (k === 1) {
        let c = 0.4 * ((v1 - vf) / m) + 0.6 * ((x1 - xf) / p);
        c = clamp(c, 0.15 * G, maxG * G);
        if (land && e === last) close(F[k], W, n, dt, x1 - xf, v1 - vf);
        else for (let j = 0; j < n; j++) F[k][j] = c * W[j];
      } else if (land && e === last)
        close(
          F[k],
          W.map((w) => 0.6 + 0.4 * w),
          n,
          dt,
          x1 - xf,
          v1 - vf,
        );
      else {
        const need = clamp(0.6 * ((v1 - vf) / T) + 0.4 * ((x1 - xf) / (0.5 * dt * dt * n * (n + 1))), -8, 8);
        const alongK = Math.abs(h[k]);
        for (let j = 0; j < n; j++) {
          const sh = share[a + j] * alongK;
          F[k][j] = need * (1 - sh + sh * W[j] * (T / m));
        }
        for (let j = 0; j < n; j++) F[k][j] += h[k] * share[a + j] * surge * G * (W[j] * (T / m) - 1);
      }
    }
    for (let j = 0; j < n; j++)
      for (let k = 0; k < 3; k++) {
        const f = F[k][j];
        force[k][a + j] = f;
        v[k] += (f - (k === 1 ? G : 0)) * dt;
        x[k] += v[k] * dt;
        out[k][a + j + 1] = x[k];
      }
  }
}

export function stance({ n, dt, target, x0, v0, catchT = 0.45, depth = 3.0, maxG = 4.5, mu = 1.6, hz = 2.2 }) {
  const X = [0, 1, 2].map(() => new Float64Array(n)),
    A = [0, 1, 2].map(() => new Float64Array(n));
  const x = x0.slice(),
    v = v0.slice(),
    w = 2 * Math.PI * hz;
  const wc = Math.abs(v0[2]) / depth;
  for (let i = 0; i < n; i++) {
    const t = i * dt,
      tg = target[i],
      tn = target[Math.min(n - 1, i + 1)],
      tp = target[Math.max(0, i - 1)];
    const acc = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      X[k][i] = x[k];
      const tv = (tn[k] - tp[k]) / (2 * dt),
        ta = i > 0 && i < n - 1 ? (tn[k] - 2 * tg[k] + tp[k]) / (dt * dt) : 0;
      let a = clamp(ta, -60, 60) + w * w * (tg[k] - x[k]) + 2 * w * (tv - v[k]);
      if (t < catchT * 1.6) {
        const kk = k === 2 ? wc * 1.6 : Math.abs(v0[0]) / 3.2,
          goal = k === 2 ? x0[2] - depth : x0[0] + 3.2;
        const s = k === 1 ? a : kk * kk * (goal - x[k]) - 1.3 * kk * v[k];
        const u = clamp((t - catchT * 0.6) / catchT, 0, 1);
        a = s + (a - s) * u * u * (3 - 2 * u);
      }
      acc[k] = a;
    }
    acc[2] = clamp(acc[2], -0.9 * G, (maxG - 1) * G);
    const lim = mu * (acc[2] + G) + 2,
      hl = Math.hypot(acc[0], acc[1]);
    if (hl > lim) {
      acc[0] *= lim / hl;
      acc[1] *= lim / hl;
    }
    for (let k = 0; k < 3; k++) {
      A[k][i] = acc[k];
      v[k] += acc[k] * dt;
      x[k] += v[k] * dt;
    }
  }
  return { X, A };
}
