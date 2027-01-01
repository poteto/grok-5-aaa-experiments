import { curve } from './curve.js';

const D = Math.PI / 180,
  HZ = 30,
  ASPECT = 16 / 9;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function smooth(A, sigma) {
  const n = A.length,
    R = Math.ceil(sigma * 3);
  if (sigma <= 0) return A.slice();
  const w = Array.from({ length: 2 * R + 1 }, (_, k) => Math.exp(-0.5 * ((k - R) / sigma) ** 2)),
    W = w.reduce((a, b) => a + b);
  const at = (j) =>
    j < 0 ? 2 * A[0] - A[Math.min(n - 1, -j)] : j >= n ? 2 * A[n - 1] - A[Math.max(0, 2 * n - 2 - j)] : A[j];
  return A.map((_, i) => {
    let s = 0;
    for (let k = -R; k <= R; k++) s += at(i + k) * w[k + R];
    return s / W;
  });
}
const cr = (A, q) => {
  const n = A.length - 1,
    i = clamp(Math.floor(q), 0, n - 1),
    u = q - i,
    g = (k) => (k < 0 ? 2 * A[0] - A[1] : k > n ? 2 * A[n] - A[n - 1] : A[k]);
  const p = g(i - 1),
    a = g(i),
    b = g(i + 1),
    c = g(i + 2);
  return a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - c + u * (3 * (a - b) + c - p)));
};

const path3 = (keys) => {
  const f = [0, 1, 2].map((i) =>
    curve(
      keys.map((k) => [k[0], k[1][i]]),
      true,
    ),
  );
  return (t) => f.map((g) => g(t));
};

export function makeRig(shots, track, o = {}) {
  const span = o.span || 3.6,
    swell = o.swell || { dir: [0.99, 0.12], period: 9, amp: 0.1 };
  const built = shots.map((S, si) => {
    const body = path3(S.body),
      len = S.t1 - S.t0,
      n = Math.round(len * HZ),
      ph = si * 1.7;
    const th = Math.tan((S.fov * D) / 2),
      tw = th * ASPECT;
    const place = S.place.map((k) => [k[0], k[1], k[2]]),
      px = curve(
        place.map((k) => [k[0], k[1]]),
        true,
      ),
      py = curve(
        place.map((k) => [k[0], k[2]]),
        true,
      );
    const eye = [],
      M = [],
      Y0 = [],
      P0 = [],
      Yw = [],
      Pw = [];
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * len,
        t = S.t0 + u,
        m = track(t);
      let e = body(u);
      const a = (2 * Math.PI * t) / swell.period,
        sw = swell.amp * (S.swell ?? 1) * Math.sin(a + 0.6);
      e = [e[0] + swell.dir[0] * sw, e[1] + 0.05 * Math.sin(a + 2.0), e[2] + swell.dir[1] * sw];
      const d = m.position.map((v, k) => v - e[k]),
        h = Math.hypot(d[0], d[2]);
      let y = Math.atan2(d[0], -d[2]);
      const p = Math.atan2(d[1], h);
      if (i) y = Y0[i - 1] + Math.atan2(Math.sin(y - Y0[i - 1]), Math.cos(y - Y0[i - 1]));
      eye.push(e);
      M.push(m);
      Y0.push(y);
      P0.push(p);
      Yw.push(y - Math.atan(px(u) * tw) / Math.max(0.5, Math.cos(p)));
      Pw.push(p - Math.atan(py(u) * th));
    }
    const hold = S.hold ?? 0.25;
    const operate = (W) => {
      const mean = W.reduce((a, b) => a + b) / W.length;
      let sxy = 0,
        sxx = 0;
      W.forEach((v, i) => {
        sxy += (i - n / 2) * (v - mean);
        sxx += (i - n / 2) ** 2;
      });
      const tgt = W.map((v, i) => v * (1 - hold) + hold * (mean + (sxy / sxx) * (i - n / 2)));
      const S1 = smooth(tgt, (S.steady ?? 0.5) * HZ),
        lag = (S.lag ?? 0.25) * HZ;
      return S1.map((_, i) => {
        const q = i - lag,
          j = Math.floor(q);
        return j < 0 ? S1[0] + (S1[1] - S1[0]) * q : S1[j] + (S1[Math.min(n, j + 1)] - S1[j]) * (q - j);
      });
    };
    let Y = operate(Yw),
      P = operate(Pw);
    const safe = 1 - 2 * (S.safe ?? 0.07);
    const hull = (m) => {
      const f = m.forward,
        b = 0.3 * Math.tanh((m.turnRate || 0) / 0.15),
        ll = Math.hypot(f[0], f[2]),
        l = [f[2] / ll, 0, -f[0] / ll];
      const u0 = [f[1] * l[2], f[2] * l[0] - f[0] * l[2], -f[1] * l[0]],
        up = [0, 1, 2].map((k) => u0[k] * Math.cos(b) - l[k] * Math.sin(b)),
        r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]],
        out = [];
      for (const [x, yy, z] of [
        [0.5, 0, 0],
        [-0.5, 0, 0],
        [0.4, 0.24, 0],
        [-0.4, 0.24, 0],
        [0.42, -0.15, 0],
        [-0.42, -0.15, 0],
        [0, 0, 0.26],
        [0, 0, -0.3],
      ])
        out.push([0, 1, 2].map((k) => m.position[k] + (r[k] * x + up[k] * yy + f[k] * z) * span));
      return out;
    };
    const H = M.map(hull);
    for (const s of [0.9, 0.7, 0.5, 0.4]) {
      const cu = [[], [], [], []];
      for (let i = 0; i <= n; i++) {
        const cy = Math.cos(Y[i]),
          sy = Math.sin(Y[i]),
          cp = Math.cos(P[i]),
          sp = Math.sin(P[i]);
        const f = [sy * cp, sp, -cy * cp],
          r = [cy, 0, sy],
          u = [-sy * sp, cp, cy * sp];
        let x0 = 9,
          x1 = -9,
          y0 = 9,
          y1 = -9;
        for (const q of H[i]) {
          const d = [q[0] - eye[i][0], q[1] - eye[i][1], q[2] - eye[i][2]],
            z = Math.max(0.1, d[0] * f[0] + d[1] * f[1] + d[2] * f[2]);
          const X = (d[0] * r[0] + d[2] * r[2]) / z / tw,
            V = (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / th;
          x0 = Math.min(x0, X);
          x1 = Math.max(x1, X);
          y0 = Math.min(y0, V);
          y1 = Math.max(y1, V);
        }
        const fix = (lo, hi) =>
          hi - lo > 2 * safe ? (lo + hi) / 2 : hi > safe ? hi - safe : lo < -safe ? lo + safe : 0;
        const a = (fix(x0, x1) * tw) / Math.max(0.5, cp),
          b = fix(y0, y1) * th;
        cu[0].push(Math.max(a, 0));
        cu[1].push(Math.max(-a, 0));
        cu[2].push(Math.max(b, 0));
        cu[3].push(Math.max(-b, 0));
      }
      const W = Math.round(s * HZ),
        env = cu.map((c) =>
          smooth(
            c.map((_, i) => {
              let m = 0;
              for (let j = Math.max(0, i - W); j <= Math.min(n, i + W); j += 2) m = Math.max(m, c[j]);
              return Math.max(m, c[i]);
            }),
            W / 2,
          ),
        );
      Y = Y.map((v, i) => v + 1.1 * (env[0][i] - env[1][i]));
      P = P.map((v, i) => v + 1.1 * (env[2][i] - env[3][i]));
    }
    for (let i = 0; i <= n; i++) {
      const t = S.t0 + (i / n) * len,
        k = (S.drift ?? 1) * D;
      Y[i] += k * (0.22 * Math.sin(t * 0.9 + ph) + 0.1 * Math.sin(t * 2.1 + ph * 3));
      P[i] += k * (0.16 * Math.sin(t * 0.75 + 1 + ph) + 0.08 * Math.sin(t * 1.9 + ph * 2));
    }
    Y = smooth(Y, 0.15 * HZ);
    P = smooth(P, 0.15 * HZ);
    const F = smooth(
      eye.map((e, i) => Math.hypot(...M[i].position.map((v, k) => v - e[k]))),
      HZ,
    );
    return { ...S, n, cols: [0, 1, 2].map((k) => eye.map((e) => e[k])), Y, P, F, ph };
  });
  const cuts = shots.slice(1).map((s) => s.t0);
  const index = (t) => {
    let i = 0;
    while (i < cuts.length && t >= cuts[i]) i++;
    return i;
  };
  const inShot = (i, t) => {
    const B = built[i],
      q = clamp((t - B.t0) / (B.t1 - B.t0), 0, 1) * B.n;
    const position = B.cols.map((c) => cr(c, q)),
      y = cr(B.Y, q),
      p = cr(B.P, q),
      L = cr(B.F, q);
    const f = [Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
    return { position, target: position.map((v, k) => v + f[k] * L), fovY: B.fov, focusDistance: L };
  };
  return { at: (t) => inShot(index(t), clamp(t, 0, shots[shots.length - 1].t1)), inShot, index, cuts, shots };
}
