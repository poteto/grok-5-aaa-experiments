import { clamp, noise } from '../corals/util.js';

const TAU = Math.PI * 2;
const angd = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function plateHabit(rng, R, away, k = 1, kind = rng.int(0, 3)) {
  const dir = away + rng.sym(0.8),
    ph = rng.range(0, 90),
    N = 64,
    T = new Float32Array(N);
  const notch = [];
  if (kind === 2) {
    notch.push([dir + Math.PI + rng.sym(0.6), rng.range(0.5, 0.7), rng.range(0.4, 0.55)]);
    notch.push([dir + rng.sym(1.2), 0.22, rng.range(0.25, 0.4)]);
  } else
    for (let i = 0, n = rng.int(1, 3); i < n; i++)
      notch.push([rng.range(0, TAU), rng.range(0.18, 0.35), rng.range(0.15, 0.35)]);
  let s2 = 0;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU,
      d = angd(a, dir);
    let m =
      kind === 0
        ? 1 + 0.12 * Math.cos(3 * d)
        : kind === 1
          ? 1 + 0.4 * Math.cos(d) + 0.22 * Math.cos(2 * d)
          : kind === 2
            ? 1 + 0.25 * Math.cos(2 * d)
            : 1 + 0.3 * Math.cos(2 * d) + 0.1 * Math.cos(d);
    for (const [na, w, dp] of notch) m *= 1 - dp * Math.exp(-((angd(a, na) / w) ** 2));
    T[i] = 1 + (m - 1) * k;
    s2 += T[i] * T[i];
  }
  const sc = Math.sqrt(N / s2);
  for (let i = 0; i < N; i++) T[i] = clamp(T[i] * sc, 0.45, 1.3);
  const ta = rng.range(0, TAU),
    tl = rng.range(0.04, 0.12) * k,
    tx = Math.cos(ta) * tl,
    tz = Math.sin(ta) * tl;
  const dish = [rng.range(0.12, 0.18), rng.range(0.0, 0.05), rng.range(0.03, 0.09), rng.range(0.02, 0.05)][kind] * k;
  const saddle = (kind === 3 ? rng.range(0.09, 0.13) : rng.range(0.01, 0.04)) * k;
  const nw = rng.int(3, 5),
    wave = rng.range(0.02, 0.045) * k * (kind === 0 ? 1.3 : 1),
    wp = rng.range(0, TAU);
  return {
    kind,
    T,
    tall: [2.0, 2.6, 2.3, 2.2][kind] * rng.range(0.85, 1.2),
    thick: rng.range(0.9, 1.25),
    shape(a) {
      let x = (a / TAU) * N;
      x -= Math.floor(x / N) * N;
      const i = Math.min(N - 1, x | 0);
      return T[i] + (T[(i + 1) % N] - T[i]) * (x - i);
    },
    lift(x, z, f) {
      const a = Math.atan2(z, x),
        g = f * f;
      return (
        x * tx +
        z * tz +
        R * g * (dish - saddle * Math.cos(2 * (a - dir)) + wave * f * Math.sin(a * nw + wp)) +
        0.06 * R * k * f * noise((x / R) * 1.5 + ph, (z / R) * 1.5, 21)
      );
    },
  };
}

export function bendPlate(M, s, v0, rng, k = 0.8) {
  const R = Math.max(0.15, s.rmean),
    hb = plateHabit(rng, R, rng.range(0, TAU), k),
    F = M.F;
  const size = rng.range(0.8, 1.05),
    drop = Math.max(0.12, s.lift || 0.3);
  for (let i = v0 * 8, e = M.nv * 8; i < e; i += 8) {
    const dx = F[i] - s.x,
      dy = F[i + 1] - s.y,
      dz = F[i + 2] - s.z;
    const u = dx * s.ux + dy * s.uy + dz * s.uz,
      v = dx * s.vx + dy * s.vy + dz * s.vz,
      h = dx * s.ax + dy * s.ay + dz * s.az;
    const w = clamp(1 + h / drop, 0, 1),
      r = Math.hypot(u, v),
      f = Math.min(1.1, r / R);
    const m = 1 + (hb.shape(Math.atan2(v, u)) * size * 0.95 - 1) * w;
    const du = u * (m - 1),
      dv = v * (m - 1),
      dh = clamp(hb.lift(u, v, f), -0.25 * R, 0.25 * R) * w;
    F[i] += s.ux * du + s.vx * dv + s.ax * dh;
    F[i + 1] += s.uy * du + s.vy * dv + s.ay * dh;
    F[i + 2] += s.uz * du + s.vz * dv + s.az * dh;
  }
}
