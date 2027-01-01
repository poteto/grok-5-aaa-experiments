export const PLACE = { iters: 10, bed: 0.3, max: 0.011, lam: 0.5, mu: -0.35 };

export function makePlace(K, opt = {}, k = 1) {
  const o = { ...PLACE, ...opt },
    F = K.food;
  if (!(o.iters > 0)) return null;
  const list = F.bodies.filter((b) => b.kind === 0 && b.rails === 1 && b.n > 4);
  let mx = 0,
    tot = 0;
  for (const b of list) {
    mx = Math.max(mx, b.n);
    tot += b.n * 3;
  }
  const A = new Float32Array(mx * 3),
    B = new Float32Array(mx * 3);
  const solve = () => {
    const D0 = new Float32Array(tot),
      P = F.P,
      w = o.bed * k;
    if (w <= 0.001) return D0;
    let at = 0;
    for (const b of list) {
      const m = b.n,
        q0 = b.i0 * 3,
        e = (m - 1) * 3;
      for (let i = 0; i < m * 3; i++) A[i] = P[q0 + i];
      B[0] = A[0];
      B[1] = A[1];
      B[2] = A[2];
      B[e] = A[e];
      B[e + 1] = A[e + 1];
      B[e + 2] = A[e + 2];
      for (let it = 0; it < o.iters; it++) {
        for (let i = 3; i < e; i++) B[i] = A[i] + o.lam * (0.5 * (A[i - 3] + A[i + 3]) - A[i]);
        for (let i = 3; i < e; i++) A[i] = B[i] + o.mu * (0.5 * (B[i - 3] + B[i + 3]) - B[i]);
      }
      for (let i = 0; i < m * 3; i += 3) {
        let dx = (A[i] - P[q0 + i]) * w,
          dy = (A[i + 1] - P[q0 + i + 1]) * w,
          dz = (A[i + 2] - P[q0 + i + 2]) * w;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > o.max) {
          const c = o.max / d;
          dx *= c;
          dy *= c;
          dz *= c;
        }
        D0[at + i] = dx;
        D0[at + i + 1] = dy;
        D0[at + i + 2] = dz;
      }
      at += m * 3;
    }
    return D0;
  };
  const D0 = solve();
  const turn = (FR, Q, b, i) => {
    const m = b.n,
      q0 = b.i0 * 3;
    const q = q0 + i * 3,
      a = q0 + Math.max(0, i - 1) * 3,
      c = q0 + Math.min(m - 1, i + 1) * 3,
      h = i === 0 || i === m - 1 ? 1 : 0.5;
    const tx = (Q[c] - Q[a]) * h,
      ty = (Q[c + 1] - Q[a + 1]) * h,
      tz = (Q[c + 2] - Q[a + 2]) * h,
      tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    const ax = tx / tl,
      ay = ty / tl,
      az = tz / tl,
      f = (K.f0 + b.i0 + i) * 12;
    let sx = FR[f],
      sy = FR[f + 4],
      sz = FR[f + 8];
    const dd = sx * ax + sy * ay + sz * az;
    sx -= dd * ax;
    sy -= dd * ay;
    sz -= dd * az;
    const l = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
    sx /= l;
    sy /= l;
    sz /= l;
    FR[f] = sx;
    FR[f + 1] = ay * sz - az * sy;
    FR[f + 2] = tx;
    FR[f + 3] = Q[q];
    FR[f + 4] = sy;
    FR[f + 5] = az * sx - ax * sz;
    FR[f + 6] = ty;
    FR[f + 7] = Q[q + 1];
    FR[f + 8] = sz;
    FR[f + 9] = ax * sy - ay * sx;
    FR[f + 10] = tz;
    FR[f + 11] = Q[q + 2];
  };
  const run = (t, FR, Q) => {
    let at = 0;
    for (const b of list) {
      const m = b.n,
        q0 = b.i0 * 3;
      for (let i = 0; i < m * 3; i++) Q[q0 + i] += D0[at + i];
      at += m * 3;
      for (let i = 0; i < m; i++) turn(FR, Q, b, i);
    }
  };
  run.again = (FR, Q, nodes) => {
    for (const j of nodes) for (const b of list) if (j >= b.i0 && j < b.i0 + b.n) turn(FR, Q, b, j - b.i0);
  };
  return run;
}
