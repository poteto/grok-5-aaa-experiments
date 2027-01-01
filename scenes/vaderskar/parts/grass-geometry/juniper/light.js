export function sweep(pos, area, n, L, cell, out, nq = n, bias = 0) {
  let ux, uy, uz;
  if (Math.abs(L[1]) < 0.9) {
    ux = -L[2];
    uy = 0;
    uz = L[0];
  } else {
    ux = 0;
    uy = L[2];
    uz = -L[1];
  }
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = L[1] * uz - L[2] * uy,
    vy = L[2] * ux - L[0] * uz,
    vz = L[0] * uy - L[1] * ux;
  const U = new Float32Array(n),
    V = new Float32Array(n),
    W = new Float32Array(n);
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9,
    w0 = 1e9,
    w1 = -1e9;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3],
      y = pos[i * 3 + 1],
      z = pos[i * 3 + 2];
    const a = x * ux + y * uy + z * uz,
      b = x * vx + y * vy + z * vz,
      c = x * L[0] + y * L[1] + z * L[2];
    U[i] = a;
    V[i] = b;
    W[i] = c;
    if (a < u0) u0 = a;
    if (a > u1) u1 = a;
    if (b < v0) v0 = b;
    if (b > v1) v1 = b;
    if (c < w0) w0 = c;
    if (c > w1) w1 = c;
  }
  const gw = Math.ceil((u1 - u0) / cell) + 3,
    gh = Math.ceil((v1 - v0) / cell) + 3;
  const M = new Float32Array(gw * gh);
  const span = w1 - w0 + 1e-6,
    nb = Math.max(1, Math.min(2048, Math.ceil(span / (cell * 0.5))));
  const cnt = new Int32Array(nb + 1),
    bk = new Int32Array(n),
    ord = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const b = Math.min(nb - 1, (((w1 - W[i]) / span) * nb) | 0);
    bk[i] = b;
    cnt[b + 1]++;
  }
  for (let b = 0; b < nb; b++) cnt[b + 1] += cnt[b];
  const start = cnt.slice(0, nb);
  for (let i = 0; i < n; i++) ord[cnt[bk[i]]++] = i;
  const inv = 1 / (cell * cell),
    ic = 1 / cell;
  for (let b = 0; b < nb; b++) {
    const s = start[b],
      e = cnt[b];
    for (let k = s; k < e; k++) {
      const i = ord[k];
      if (i >= nq) continue;
      const fx = (U[i] - u0) * ic + 0.5,
        fy = (V[i] - v0) * ic + 0.5,
        ix = fx | 0,
        iy = fy | 0,
        ax = fx - ix,
        ay = fy - iy,
        o = iy * gw + ix;
      out[i] = Math.max(
        0,
        (M[o] * (1 - ax) + M[o + 1] * ax) * (1 - ay) +
          (M[o + gw] * (1 - ax) + M[o + gw + 1] * ax) * ay +
          bias * area[i] * inv,
      );
    }
    for (let k = s; k < e; k++) {
      const i = ord[k],
        w = area[i] * inv;
      if (w === 0) continue;
      const fx = (U[i] - u0) * ic + 0.5,
        fy = (V[i] - v0) * ic + 0.5,
        ix = fx | 0,
        iy = fy | 0,
        ax = fx - ix,
        ay = fy - iy,
        o = iy * gw + ix;
      M[o] += w * (1 - ax) * (1 - ay);
      M[o + 1] += w * ax * (1 - ay);
      M[o + gw] += w * (1 - ax) * ay;
      M[o + gw + 1] += w * ax * ay;
    }
  }
  return out;
}

export const visOf = (t) => 0.65 * Math.exp(-t) + 0.35 * Math.exp(-t * 0.35);
export const RES_EPS = 0.1,
  RES_A = 1.2,
  RES_B = 1.2;

export function viewPoint(c, v, B, u, w, d, out) {
  const k = v.D ? 1 - d / v.D : 1,
    a = ((v.ox || 0) + (u * 2 - 1) * v.hw) * k,
    b = ((v.oy || 0) + (1 - w * 2) * v.hh) * k;
  for (let i = 0; i < 3; i++) out[i] = c[i] + B.X[i] * a + B.Y[i] * b + B.V[i] * d;
  return out;
}

export function traceView(c, v, B, cov, dep, occ, L, K, step) {
  const w = Math.ceil(v.W / step),
    h = Math.ceil(v.H / step),
    no = occ.area.length;
  const idx = new Int32Array(w * h).fill(-1),
    pos = new Float32Array((w * h + no) * 3),
    p = [0, 0, 0],
    zr = (v.z1 - v.z0) / 255;
  let nq = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let ws = 0,
        sd = 0;
      for (let j = 0; j < step; j++)
        for (let i = 0; i < step; i++) {
          const q = (y * step + j) * v.W + x * step + i,
            a = cov[q];
          if (a < 8) continue;
          ws += a;
          sd += a * dep[q];
        }
      if (!ws) continue;
      viewPoint(c, v, B, ((x + 0.5) * step) / v.W, ((y + 0.5) * step) / v.H, v.z0 + (sd / ws) * zr, p);
      pos[nq * 3] = p[0];
      pos[nq * 3 + 1] = p[1];
      pos[nq * 3 + 2] = p[2];
      idx[y * w + x] = nq++;
    }
  const n = nq + no,
    area = new Float32Array(n);
  pos.set(occ.pos, nq * 3);
  area.set(occ.area, nq);
  const tau = sweep(pos, area, n, L, occ.cs * 0.8, new Float32Array(nq), nq, 0);
  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = idx[i] >= 0 ? visOf(tau[idx[i]] * K) : -1;
  return { w, h, vis: out };
}
export const stepOf = (v) => (v.W * v.H > 60000 ? 2 : 1);
