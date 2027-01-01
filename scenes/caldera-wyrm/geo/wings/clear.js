import { BONES } from '../../creature/rig.js';

const NCAP = 32;
const BODY = /^(pelvis|spine|chest|neck[1-3]|tail|thigh|shin|foot|toes)/;

export function fitCapsules(M, nH) {
  const src = M.src,
    U = new Uint32Array(src.buffer, src.byteOffset, src.length);
  const pick = BONES.map((b, i) => (BODY.test(b.name) ? i : -1))
    .filter((i) => i >= 0)
    .slice(0, NCAP);
  const slot = new Int32Array(BONES.length).fill(-1);
  pick.forEach((b, k) => {
    slot[b] = k;
  });
  const D = pick.map(() => [[], []]);
  for (let v = 0; v < nH; v += 2) {
    const b = U[v * 16 + 8] & 255,
      k = b < slot.length ? slot[b] : -1;
    if (k < 0) continue;
    const { head: a, tail: c } = BONES[b],
      dx = c[0] - a[0],
      dy = c[1] - a[1],
      dz = c[2] - a[2];
    const x = src[v * 16] - a[0],
      y = src[v * 16 + 1] - a[1],
      z = src[v * 16 + 2] - a[2];
    const t = Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) / Math.max(1e-6, dx * dx + dy * dy + dz * dz)));
    D[k][t < 0.5 ? 0 : 1].push(Math.hypot(x - dx * t, y - dy * t, z - dz * t));
  }
  const q = (l, f) => {
    if (l.length < 8) return f;
    l.sort((m, n) => m - n);
    return Math.max(f, l[Math.floor(l.length * 0.95)]);
  };
  return pick.map((b, k) => {
    const B = BONES[b];
    return { b, a: B.head, c: B.tail, r0: q(D[k][0], B.r[0] * 1.3), r1: q(D[k][1], B.r[1] * 1.3) };
  });
}

export function gapAt(P, n, x, y, z) {
  let g = 1e9;
  for (let o = 0; o < n * 8; o += 8) {
    const dx = P[o + 4] - P[o],
      dy = P[o + 5] - P[o + 1],
      dz = P[o + 6] - P[o + 2],
      px = x - P[o],
      py = y - P[o + 1],
      pz = z - P[o + 2];
    const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / Math.max(1e-6, dx * dx + dy * dy + dz * dz)));
    const d = Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (P[o + 3] + (P[o + 7] - P[o + 3]) * t);
    if (d < g) g = d;
  }
  return g;
}
