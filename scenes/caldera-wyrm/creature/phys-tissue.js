import { BI } from './rig.js';
import { NX, pre } from './skel.js';
import { add, mul, len, clamp, ss, qrot } from './m.js';

export const TISSUE = [
  { b: BI.spine, p: [0, -1.3, 0.3], L: 2.8, z: 0.32, g: 1.6, m: 0.5 },
  { b: BI.neck3, p: [0, -0.4, -5.2], L: 2.0, z: 0.3, g: 1.6, m: 0.42 },
  { b: BI.thighR, p: [1.5, -1.1, 1.9], L: 1.8, z: 0.38, g: 1.8, m: 0.3 },
  { b: BI.thighL, p: [-1.5, -1.1, 1.9], L: 1.8, z: 0.38, g: 1.8, m: 0.3 },
];

export const freqOf = (L) => 10.5 * Math.pow(0.4 / L, 0.95);

const HZ = 60,
  NC = 4 * 4 + 4 * 2;
const cache = new WeakMap();
export function tissue(A, duration = 30) {
  let T = cache.get(A);
  if (!T) {
    const t = performance.now();
    T = solve(A, duration);
    T.ms = performance.now() - t;
    cache.set(A, T);
  }
  return T;
}

function solve(A, duration) {
  const t0 = -1,
    dt = 1 / HZ,
    N = Math.ceil((duration + 2) * HZ),
    X = new Float32Array(NX);
  const P = TISSUE.map(() => new Float32Array(N * 3)),
    load = new Float32Array(N * 4),
    grf = new Float32Array(N);
  const W = (A.mass || 5000) * 9.81,
    invW = 1 / W,
    invW03 = 1 / (0.3 * W);
  const pf = new Float64Array(4),
    NB8 = (NX / 20) * 8;
  for (let i = 0; i < N; i++) {
    const t = t0 + i * dt;
    A.sample(t, X);
    for (let k = 0; k < 4; k++) {
      const r = TISSUE[k],
        b = r.b,
        p = r.p,
        s = NB8 + b * 12,
        j = b * 8;
      const px = X[s] * p[0] + X[s + 1] * p[1] + X[s + 2] * p[2] + X[s + 3];
      const py = X[s + 4] * p[0] + X[s + 5] * p[1] + X[s + 6] * p[2] + X[s + 7];
      const pz = X[s + 8] * p[0] + X[s + 9] * p[1] + X[s + 10] * p[2] + X[s + 11];
      const qx = X[j],
        qy = X[j + 1],
        qz = X[j + 2],
        qw = X[j + 3];
      const tx = 2 * (qy * pz - qz * py),
        ty = 2 * (qz * px - qx * pz),
        tz = 2 * (qx * py - qy * px);
      const Pk = P[k],
        i3 = i * 3;
      Pk[i3] = px + qw * tx + qy * tz - qz * ty + X[j + 4];
      Pk[i3 + 1] = py + qw * ty + qz * tx - qx * tz + X[j + 5];
      Pk[i3 + 2] = pz + qw * tz + qx * ty - qy * tx + X[j + 6];
    }
    if (A.lands && t > A.TD - 0.1 && t < A.TO + 0.2) {
      if (A.padForces) {
        A.padForces(t, pf);
        for (let j = 0; j < 4; j++) {
          const fl = pf[j];
          if (fl >= 0) {
            load[i * 4 + j] = Math.max(0.08, fl * invW03);
            grf[i] += fl * invW;
          }
        }
      } else {
        const cs = A.contacts(t);
        for (let j = 0; j < 4; j++) {
          const c = cs[j];
          if (c?.planted) {
            load[i * 4 + j] = Math.max(0.08, len(c.force) * invW03);
            grf[i] += len(c.force) * invW;
          }
        }
      }
    }
  }
  const out = new Float32Array(N * NC);
  TISSUE.forEach((r, k) => {
    const w = 2 * Math.PI * freqOf(r.L),
      x = [0, 0, 0],
      v = [0, 0, 0],
      Q = P[k];
    for (let i = 3; i < N - 3; i++) {
      const near = A.lands
        ? Math.max(1 - ss(1.5, 3, Math.abs(t0 + i * dt - A.TD - 0.8)), 1 - ss(1.0, 2.5, Math.abs(t0 + i * dt - A.TO)))
        : 0;
      const gain = r.g * (0.35 + 0.65 * near),
        wk = w * (k >= 2 ? 1 + 0.4 * clamp(grf[i] / 3) : 1);
      for (let c = 0; c < 3; c++) {
        const a = clamp(((Q[(i + 3) * 3 + c] + Q[(i - 3) * 3 + c] - 2 * Q[i * 3 + c]) * HZ * HZ) / 9, -60, 60);
        for (let s = 0; s < 2; s++) {
          const h = dt / 2;
          v[c] += (-a * gain - wk * wk * x[c] - 2 * r.z * wk * v[c]) * h;
          x[c] += v[c] * h;
        }
      }
      const l = len(x),
        o = l > 1e-6 ? mul(x, (r.m * Math.tanh(l / r.m)) / l) : x;
      out.set([o[0], o[1], o[2], clamp(-o[1] / r.m, -1, 1)], i * NC + k * 4);
    }
  });
  for (let j = 0; j < 4; j++) {
    let x = 0,
      v = 0,
      y = 0,
      u = 0;
    const w = 2 * Math.PI * 5,
      w2 = 2 * Math.PI * 3;
    for (let i = 0; i < N; i++) {
      const f = load[i * 4 + j],
        goal = Math.min(1.6, Math.pow(f, 2 / 3));
      for (let s = 0; s < 3; s++) {
        const h = dt / 3;
        v += (w * w * (goal - x) - 2 * 0.6 * w * v) * h;
        x += v * h;
        u += (w2 * w2 * (goal - y) - 2 * 0.5 * w2 * u) * h;
        y += u * h;
      }
      out[i * NC + 16 + j * 2] = clamp(x, 0, 1.6);
      out[i * NC + 17 + j * 2] = clamp(y, 0, 1.6);
    }
  }
  const buf = new Float32Array(NC);
  return {
    NC,
    at(t) {
      const x = clamp((t - t0) * HZ, 0, N - 1.001),
        i = x | 0,
        f = x - i,
        o = i * NC;
      for (let c = 0; c < NC; c++) buf[c] = out[o + c] + (out[o + NC + c] - out[o + c]) * f;
      return buf;
    },
  };
}
