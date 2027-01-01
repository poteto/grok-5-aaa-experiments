//
import { rand, sat, clamp } from './rutil.js';
import { F32, boxBlur, field, ss, sortByHeight } from './grid.js';
import { strokes, smoothDir, receivers, jitterTable } from './gully.js';

//
export function midWeight(x, z, y) {
  const r = Math.sqrt(x * x + z * z);
  return ss(700, 1000, r) * (1 - ss(4500, 5500, r)) * ss(40, 140, y) * (1 - ss(900, 1300, y));
}

//
export function shapeSlopes(H, bluff, n, x0, cell, seed, T, T2, rd, calm = null) {
  const lo = 256,
    m = 512,
    M = m * m,
    sx0 = x0 + lo * cell;
  const h = F32(M);
  for (let j = 0; j < m; j++) h.set(H.subarray((lo + j) * n + lo, (lo + j) * n + lo + m), j * m);
  const h0 = Float32Array.from(h),
    W = F32(M);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const k = j * m + i,
        e = Math.min(i, j, m - 1 - i, m - 1 - j);
      W[k] = midWeight(sx0 + i * cell, sx0 + j * cell, h[k]) * ss(0, 30, e) * ss(150, 350, rd[(lo + j) * n + lo + i]);
    }
  //
  const b1 = boxBlur(h, m, 6, 2),
    b2 = boxBlur(h, m, 2, 1);
  for (let k = 0; k < M; k++)
    if (W[k] > 0) h[k] += W[k] * (0.5 * clamp(h0[k] - b1[k], -15, 60) + 0.3 * clamp(h0[k] - b2[k], 0, 15));
  const dir = smoothDir(h, m, cell, 2, 2);
  const z1 = field(T, m, sx0, cell, 9, 140, -60, 4),
    z2 = field(T2, m, sx0, cell, 5, 77, 300, 2);
  const G = F32(M);
  for (let k = 0; k < M; k++) {
    const s = Math.hypot(dir.gx[k], dir.gz[k]);
    G[k] = W[k] * ss(0.3, 0.5, s) * sat(0.4 + 0.5 * z1[(k + 60001) & (M - 1)]);
  }
  const gul = strokes(m, cell, dir, G, seed + 1, {
    spacing: 260,
    len: 500,
    wid: 80,
    amp: 28,
    wander: 0.3,
    grow: 0.5,
    steps: 4,
  });
  const rib = strokes(m, cell, dir, G, seed + 2, { spacing: 320, len: 450, wid: 110, amp: 26, wander: 0.3, steps: 4 });
  for (let k = 0; k < M; k++) h[k] += (rib[k] - gul[k]) * W[k];
  //
  const R = rand(seed + 3),
    O = F32(M),
    src = F32(M),
    base = Float32Array.from(h);
  const sp = 150 / cell;
  for (let gz = 8; gz < m - 8; gz += sp)
    for (let gx = 8; gx < m - 8; gx += sp) {
      const cx = gx + R() * sp,
        cz = gz + R() * sp,
        r0 = R(),
        r1 = R(),
        r2 = R(),
        r3 = R();
      const k = (cz | 0) * m + (cx | 0),
        dx = dir.gx[k],
        dz = dir.gz[k],
        s = Math.hypot(dx, dz);
      if (W[k] < 0.2 || s < 0.3) continue;
      const conv = base[k] - b1[k];
      const p =
        sat(0.15 + 0.5 * z1[k] + 0.3 * z2[k] + conv / 30 + 1.5 * (s - 0.5)) *
        W[k] *
        (calm ? 1 - 0.45 * calm[(lo + (cz | 0)) * n + lo + (cx | 0)] : 1);
      if (r0 > p) continue;
      const size = (40 + 90 * r1 * r1) / cell,
        lift = (14 + 30 * r2) * (0.6 + size / 6);
      const down = Math.atan2(-dz, -dx),
        a0 = down + (r3 - 0.5) * 0.8;
      const P = [];
      for (let q = 0; q < 5; q++) {
        const a = a0 + q * 1.2566 + (R() - 0.5) * 0.6,
          ux = Math.cos(a),
          uz = Math.sin(a),
          along = -(ux * dx + uz * dz);
        P.push(ux, uz, Math.max(0.3, along + (q === 0 ? 1.3 : 0.7 + 0.6 * R())) * cell, size * (0.3 + 0.5 * R()));
      }
      const top = base[k] + lift,
        rad = Math.ceil(size * 1.8),
        stretch = 1 + R();
      for (let j = Math.max(0, (cz - rad) | 0); j <= Math.min(m - 1, cz + rad); j++)
        for (let i = Math.max(0, (cx - rad) | 0); i <= Math.min(m - 1, cx + rad); i++) {
          const q = j * m + i,
            ox = i - cx,
            oz = j - cz;
          //
          let v = top + 0.45 * (dx * ox + dz * oz) * cell + 3 * z2[q];
          for (let e = 0; e < 20; e += 4) {
            const t = top - P[e + 2] * (P[e] * ox + P[e + 1] * oz - P[e + 3] * stretch * 0.6);
            if (t < v) v = t;
          }
          const d = (v - base[q]) * W[q];
          if (d > O[q]) O[q] = d;
        }
    }
  for (let k = 0; k < M; k++) {
    h[k] += O[k];
    if (O[k] > 6) src[k] = 1;
  }
  //
  const ord = sortByHeight(h),
    F = F32(M),
    C = F32(M),
    rc = new Float64Array(4),
    jit = jitterTable(seed, 0.1);
  for (let q = M - 1; q >= 0; q--) {
    const k = ord[q];
    if (h[k] < 30) break;
    let f = F[k] + (src[k] ? 0.5 * sat(0.5 + z2[k] + 0.5 * z1[k]) : 0);
    if (f < 0.15) continue;
    const i = k & 511,
      j = k >> 9;
    if (i < 1 || j < 1 || i > 510 || j > 510) continue;
    receivers(h, k, m, rc, jit);
    const m1 = rc[0],
      m2 = rc[1],
      d1 = rc[2] / cell,
      d2 = rc[3] / cell;
    if (!src[k]) C[k] = f;
    if (m1 < 0) continue;
    f *= 0.97 - 0.35 * ss(0.5, 0.25, d1);
    const spread = 0.15 + 0.35 * ss(0.7, 0.4, d1),
      w2 = m2 >= 0 ? (spread * d2) / d1 : 0;
    F[m1] += f * (1 - w2);
    if (m2 >= 0) F[m2] += f * w2;
  }
  const Cb = boxBlur(C, m, 1, 1),
    chute = F32(n * n);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) {
      const q = j * m + i,
        k = (lo + j) * n + lo + i;
      H[k] = h[q];
      const b = ss(3, 12, O[q]);
      if (b > bluff[k]) bluff[k] = b;
      chute[k] = Math.max(ss(0.8, 3.0, Cb[q]), 0.9 * ss(12, 22, gul[q]) * ss(0.3, 1.2, z1[q])) * W[q];
    }
  return chute;
}
