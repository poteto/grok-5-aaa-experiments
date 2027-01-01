import { clamp, rng } from '../../engine/math.js';

const CUES = { seed: 21, split: 0.2, splitK: 0.62, splitMax: 4, keep: 0.8 };

export function splitClasts(M, I, A, nb, fam) {
  const O = CUES,
    R = rng(O.seed),
    n = I.length,
    ex = [],
    clink = fam.map((f, i) => (f === 2 ? i + nb : -1)).filter((i) => i >= 0);
  const M2 = M.slice();
  for (let i = nb; i < n; i++) {
    const f = fam[I[i] - nb];
    if (f === 3) continue;
    const o = i * 16,
      m = M.subarray(o, o + 16),
      r = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
    if (f !== 2 || r <= O.split || r > O.keep) continue;
    const k = Math.max(O.splitK, O.split / r),
      cnt = Math.min(O.splitMax, Math.round((1 / (k * k)) * 0.8));
    for (let c = 0; c < 11; c++) if (c % 4 !== 3) M2[o + c] *= k;
    for (let j = 1; j < cnt; j++) {
      const a = (j / (cnt - 1)) * 6.2832 + R() * 1.2,
        d = r * (1 - k) * (0.9 + 0.5 * R()),
        s = k * (0.7 + 0.5 * R()),
        yaw = R() * 6.2832,
        cy = Math.cos(yaw),
        sy = Math.sin(yaw);
      const q = new Float32Array(16);
      for (let c = 0; c < 12; c += 4) {
        q[c] = (m[c] * cy - m[c + 2] * sy) * s;
        q[c + 1] = m[c + 1] * s;
        q[c + 2] = (m[c] * sy + m[c + 2] * cy) * s;
      }
      const gx = (Math.floor(A[i * 4] * 0.5) / 63) * 2 - 1,
        gz = (Math.floor(A[i * 4 + 1] * 0.5) / 63) * 2 - 1,
        gy = Math.sqrt(Math.max(1 - gx * gx - gz * gz, 0.2));
      const dx = Math.cos(a) * d,
        dz = Math.sin(a) * d;
      q[12] = m[12] + dx;
      q[13] = m[13] - (gx * dx + gz * dz) / gy - r * 0.1;
      q[14] = m[14] + dz;
      q[15] = 1;
      const at = A.slice(i * 4, i * 4 + 4);
      at[0] = 2 * Math.floor(at[0] * 0.5) + clamp(at[0] - 2 * Math.floor(at[0] * 0.5) + (R() - 0.5) * 0.3, 0, 1);
      ex.push([q, clink[(R() * clink.length) | 0], at]);
    }
  }
  const tot = n + ex.length,
    MM = new Float32Array(tot * 16),
    II = new Uint32Array(tot),
    AA = new Float32Array(tot * 4);
  MM.set(M2);
  II.set(I);
  AA.set(A);
  ex.forEach(([q, id, at], j) => {
    MM.set(q, (n + j) * 16);
    II[n + j] = id;
    AA.set(at, (n + j) * 4);
  });
  return { M: MM, I: II, A: AA, n: tot };
}
