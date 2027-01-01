//

/*                                                                                                      */
export function spread(P, a, b, c, step, f, edges = true) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2];
  const ux = P[b] - ax,
    uy = P[b + 1] - ay,
    uz = P[b + 2] - az,
    vx = P[c] - ax,
    vy = P[c + 1] - ay,
    vz = P[c + 2] - az;
  const lu = Math.hypot(ux, uy, uz),
    lv = Math.hypot(vx, vy, vz),
    lw = Math.hypot(ux - vx, uy - vy, uz - vz),
    L = Math.max(lu, lv, lw);
  if (L <= step * 1.2) return;
  if (L < step * 2.2) {
    f(1 / 3, 1 / 3);
    if (edges) {
      if (lu > step * 1.5) f(0.5, 0);
      if (lv > step * 1.5) f(0, 0.5);
      if (lw > step * 1.5) f(0.5, 0.5);
    }
    return;
  }
  //
  let o, e1, e2, l1, l2; //
  if (lu >= lv && lu >= lw) {
    o = [0, 0];
    e1 = [1, 0];
    e2 = [0, 1];
    l1 = lu;
    l2 = lv;
  } else if (lv >= lw) {
    o = [0, 0];
    e1 = [0, 1];
    e2 = [1, 0];
    l1 = lv;
    l2 = lu;
  } else {
    o = [1, 0];
    e1 = [-1, 1];
    e2 = [-1, 0];
    l1 = lw;
    l2 = lu;
  }
  const cx = uy * vz - uz * vy,
    cy = uz * vx - ux * vz,
    cz = ux * vy - uy * vx,
    hgt = Math.hypot(cx, cy, cz) / l1;
  const n2 = Math.max(1, Math.ceil(hgt / step)),
    n1 = Math.ceil(l1 / step);
  if (n2 === 1 && l2 < step * 1.2) {
    for (let i = 1; i < n1; i++) {
      const s = i / n1;
      f(o[0] + e1[0] * s + e2[0] * (1 - s) * 0.5, o[1] + e1[1] * s + e2[1] * (1 - s) * 0.5);
    }
    return;
  }
  const m2 = Math.max(n2, 2);
  for (let j = 0; j < m2; j++) {
    const t = (j + (edges ? 0 : 0.5)) / m2,
      k = Math.max(1, Math.ceil(n1 * (1 - t)));
    for (let i = 0; i <= k; i++) {
      if (!edges && i === k) break;
      const s = ((i + (edges ? 0 : 0.5)) / k) * (1 - t);
      if (edges && ((i === 0 && j === 0) || (i === k && j === 0))) continue;
      f(o[0] + e1[0] * s + e2[0] * t, o[1] + e1[1] * s + e2[1] * t);
    }
  }
}

/*                                                                                                */
export function sampler(P, I, tris, step, map = null) {
  const T = [],
    W = [];
  const one = (t) => {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    spread(P, a * 3, b * 3, c * 3, step, (u, v) => {
      T.push(map ? map[a] : a, map ? map[b] : b, map ? map[c] : c);
      W.push(u, v);
    });
  };
  if (tris) for (const t of tris) one(t);
  else for (let t = 0; t < I.length / 3; t++) one(t);
  return { T: Int32Array.from(T), W: Float32Array.from(W), n: W.length / 2 };
}

export function place(S, P, out = new Float32Array(S.n * 3)) {
  const { T, W, n } = S;
  for (let i = 0; i < n; i++) {
    const a = T[i * 3] * 3,
      b = T[i * 3 + 1] * 3,
      c = T[i * 3 + 2] * 3,
      u = W[i * 2],
      v = W[i * 2 + 1],
      w = 1 - u - v;
    out[i * 3] = P[a] * w + P[b] * u + P[c] * v;
    out[i * 3 + 1] = P[a + 1] * w + P[b + 1] * u + P[c + 1] * v;
    out[i * 3 + 2] = P[a + 2] * w + P[b + 2] * u + P[c + 2] * v;
  }
  return out;
}

/*                                                                                                           */
export function cells(pts, cell = 0.012) {
  const M = new Map(),
    n = pts.length / 3;
  for (let i = 0; i < n; i++) {
    const k =
      (Math.floor(pts[i * 3] / cell) + 4096) * 67108864 +
      (Math.floor(pts[i * 3 + 1] / cell) + 4096) * 8192 +
      Math.floor(pts[i * 3 + 2] / cell) +
      4096;
    let L = M.get(k);
    if (!L) M.set(k, (L = []));
    L.push(i);
  }
  const out = new Float32Array(n * 3),
    st = new Int32Array(M.size + 1),
    c = new Float32Array(M.size * 4);
  let q = 0,
    j = 0;
  for (const L of M.values()) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const i of L) {
      for (let k = 0; k < 3; k++) {
        const v = pts[i * 3 + k];
        out[q * 3 + k] = v;
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
      q++;
    }
    for (let k = 0; k < 3; k++) c[j * 4 + k] = (lo[k] + hi[k]) / 2;
    c[j * 4 + 3] = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 1e-4;
    st[++j] = q;
  }
  return { pts: out, st, c, n: j };
}

/*                                                                           */
export function spreadIn(P, a, b, c, step, lo, hi, f) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    ux = P[b] - ax,
    uy = P[b + 1] - ay,
    uz = P[b + 2] - az,
    vx = P[c] - ax,
    vy = P[c + 1] - ay,
    vz = P[c + 2] - az;
  const L = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
  const emit = (u, v) => {
    const x = ax + ux * u + vx * v,
      y = ay + uy * u + vy * v,
      z = az + uz * u + vz * v;
    if (x >= lo[0] && y >= lo[1] && z >= lo[2] && x <= hi[0] && y <= hi[1] && z <= hi[2]) f(x, y, z, u, v);
  };
  if (L < 0.15) {
    spread(P, a, b, c, step, emit);
    return;
  }
  //
  const rec = (A, B, C, d) => {
    for (let k = 0; k < 3; k++) {
      if (Math.max(A[k], B[k], C[k]) < lo[k] || Math.min(A[k], B[k], C[k]) > hi[k]) return;
    }
    const l0 = (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2,
      l1 = (B[0] - C[0]) ** 2 + (B[1] - C[1]) ** 2 + (B[2] - C[2]) ** 2,
      l2 = (C[0] - A[0]) ** 2 + (C[1] - A[1]) ** 2 + (C[2] - A[2]) ** 2;
    if (Math.max(l0, l1, l2) < step * step * 1.5 || d > 40) {
      emit((A[3] + B[3] + C[3]) / 3, (A[4] + B[4] + C[4]) / 3);
      return;
    }
    if (l1 > l0 && l1 >= l2) [A, B, C] = [B, C, A];
    else if (l2 > l0 && l2 > l1) [A, B, C] = [C, A, B];
    const M = A.map((v, k) => (v + B[k]) / 2);
    rec(A, M, C, d + 1);
    rec(M, B, C, d + 1);
  };
  rec([ax, ay, az, 0, 0], [P[b], P[b + 1], P[b + 2], 1, 0], [P[c], P[c + 1], P[c + 2], 0, 1], 0);
}
