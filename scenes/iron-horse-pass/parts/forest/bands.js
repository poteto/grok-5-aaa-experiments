//
//
import { sat, ss, vn } from './snoise.js';

export function makeBands(bed) {
  const up = Array.isArray(bed) && bed[1] > 0.5 ? bed : [0, 1, 0];
  const tx = (-up[0] / up[1]) * 0.25,
    tz = (-up[2] / up[1]) * 0.25; //
  //
  return (x, z, h, high, expo, asp, hollow) => {
    const r = Math.hypot(x, z),
      far = ss(250, 1200, r),
      e = h - (x * tx + z * tz) * 0.15;
    const warp = 14 * vn(x / 180, z / 180, 501) + 5 * vn(x / 50, z / 50, 502);
    const band = vn((e + warp) / 38, (x + 0.6 * z) / 900, 503) + 0.4 * vn((e + warp) / 90, (z - 0.4 * x) / 1400, 504);
    const w = 40 * vn(x / 260, z / 260, 505);
    const clump =
      (1 - far) * (vn((x + w) / 75, (z - w) / 75, 506) + 0.45 * vn(x / 28, z / 28, 507)) +
      far * (vn((x + w) / 230, (z - w) / 230, 508) + 0.5 * vn((x - w) / 90, z / 90, 509));
    return 0.75 * band + 0.8 * clump + 0.6 * high + 0.45 * expo + 0.2 * asp - 0.9 * hollow;
  };
}

//
export function dragDownhill(F, order, Hb, N, keep) {
  for (const k of order) {
    const i = k % N,
      j = (k / N) | 0;
    if (i < 1 || j < 1 || i > N - 2 || j > N - 2) continue;
    const gx = Hb[k + 1] - Hb[k - 1],
      gz = Hb[k + N] - Hb[k - N],
      l = Math.hypot(gx, gz);
    if (l < 0.8) continue;
    const u = i + gx / l,
      v = j + gz / l,
      a = Math.min(N - 2, u | 0),
      b = Math.min(N - 2, v | 0),
      fu = u - a,
      fv = v - b,
      q = b * N + a;
    const src = (F[q] * (1 - fu) + F[q + 1] * fu) * (1 - fv) + (F[q + N] * (1 - fu) + F[q + N + 1] * fu) * fv;
    const m = keep * sat((l - 0.8) / 3);
    F[k] += (src - F[k]) * m;
  }
  return F;
}

//
export function shares(F, mask, N, c, half, near, far) {
  const pick = (test, s) => {
    const v = [];
    for (let k = 0; k < F.length; k += 3) {
      const x = -half + (k % N) * c,
        z = -half + ((k / N) | 0) * c;
      if (mask[k] > 0.3 && test(Math.hypot(x, z))) v.push(F[k]);
    }
    v.sort((a, b) => a - b);
    return v.length
      ? [v[(v.length * (1 - s)) | 0], (v[(v.length * 0.84) | 0] - v[(v.length * 0.16) | 0]) / 2 || 1]
      : [0, 1];
  };
  const A = pick((r) => r < 400, near),
    B = pick((r) => r >= 400, far),
    out = new Float32Array(F.length);
  for (let k = 0; k < F.length; k++) {
    const t = ss(250, 550, Math.hypot(-half + (k % N) * c, -half + ((k / N) | 0) * c)),
      th = A[0] + (B[0] - A[0]) * t,
      sd = A[1] + (B[1] - A[1]) * t;
    out[k] = ss(th - 0.3 * sd, th + 0.3 * sd, F[k]);
  }
  return out;
}
