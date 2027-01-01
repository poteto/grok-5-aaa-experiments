import { cl } from './v3.js';

export function grid(P, cnt, cell, list = null) {
  const N = list ? list.length : cnt,
    at = (i) => (list ? list[i] : i);
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < N; i++) {
    const q = 3 * at(i);
    x0 = Math.min(x0, P[q]);
    y0 = Math.min(y0, P[q + 1]);
    z0 = Math.min(z0, P[q + 2]);
    x1 = Math.max(x1, P[q]);
    y1 = Math.max(y1, P[q + 1]);
    z1 = Math.max(z1, P[q + 2]);
  }
  x0 -= cell;
  y0 -= cell;
  z0 -= cell;
  const nx = Math.ceil((x1 - x0) / cell) + 2,
    ny = Math.ceil((y1 - y0) / cell) + 2,
    nz = Math.ceil((z1 - z0) / cell) + 2,
    nc = nx * ny * nz;
  const ci = (v, o, n) => {
    const i = Math.floor((v - o) / cell);
    return i < 0 ? 0 : i >= n ? n - 1 : i;
  };
  const off = new Int32Array(nc + 1),
    cid = new Int32Array(N),
    idx = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const q = 3 * at(i);
    cid[i] = (ci(P[q], x0, nx) * ny + ci(P[q + 1], y0, ny)) * nz + ci(P[q + 2], z0, nz);
    off[cid[i] + 1]++;
  }
  for (let i = 0; i < nc; i++) off[i + 1] += off[i];
  const fill = off.slice(0, nc);
  for (let i = 0; i < N; i++) idx[fill[cid[i]]++] = at(i);
  const near = (x, y, z, inv = null, rmax = 2) => {
    const i0 = ci(x, x0, nx),
      j0 = ci(y, y0, ny),
      k0 = ci(z, z0, nz);
    let best = -1,
      bs = 1e18;
    for (let r = 1; r <= rmax && best < 0; r++)
      for (let i = Math.max(0, i0 - r); i <= Math.min(nx - 1, i0 + r); i++)
        for (let j = Math.max(0, j0 - r); j <= Math.min(ny - 1, j0 + r); j++) {
          const c0 = (i * ny + j) * nz,
            e1 = off[c0 + Math.min(nz - 1, k0 + r) + 1];
          for (let e = off[c0 + Math.max(0, k0 - r)]; e < e1; e++) {
            const q = idx[e],
              dx = P[3 * q] - x,
              dy = P[3 * q + 1] - y,
              dz = P[3 * q + 2] - z;
            let d = dx * dx + dy * dy + dz * dz;
            if (inv) d *= inv[q];
            if (d < bs) {
              bs = d;
              best = q;
            }
          }
        }
    return best;
  };
  const nearAlong = (x, y, z, inv, fx, fy, fz, k, rad) => {
    const g = 1 / k - 1,
      rx = rad * (1 + g * Math.abs(fx)),
      ry = rad * (1 + g * Math.abs(fy)),
      rz = rad * (1 + g * Math.abs(fz)),
      kk = 1 - k * k;
    const ia = ci(x - rx, x0, nx),
      ib = ci(x + rx, x0, nx),
      ja = ci(y - ry, y0, ny),
      jb = ci(y + ry, y0, ny),
      ka = ci(z - rz, z0, nz),
      kb = ci(z + rz, z0, nz);
    let best = -1,
      bs = 1e18;
    for (let i = ia; i <= ib; i++)
      for (let j = ja; j <= jb; j++) {
        const c0 = (i * ny + j) * nz,
          e1 = off[c0 + kb + 1];
        for (let e = off[c0 + ka]; e < e1; e++) {
          const q = idx[e],
            dx = P[3 * q] - x,
            dy = P[3 * q + 1] - y,
            dz = P[3 * q + 2] - z,
            a = dx * fx + dy * fy + dz * fz;
          const d = (dx * dx + dy * dy + dz * dz - kk * a * a) * inv[q];
          if (d < bs) {
            bs = d;
            best = q;
          }
        }
      }
    return best < 0 ? near(x, y, z, inv) : best;
  };
  return { near, nearAlong };
}

export function envelope(ctx, verts, list, nv) {
  const { m, C, K, n } = ctx,
    P = m.pos,
    N = m.nrm,
    G = grid(P, 0, 0.012, verts);
  const S = new Float32Array(n),
    W = new Float32Array(n);
  for (const s of list) {
    const e = 3 * (K * s + K - 1),
      x = C.pos[e],
      y = C.pos[e + 1],
      z = C.pos[e + 2];
    const v = G.near(x, y, z, null, 3);
    if (v < 0) continue;
    const h = (x - P[3 * v]) * N[3 * v] + (y - P[3 * v + 1]) * N[3 * v + 1] + (z - P[3 * v + 2]) * N[3 * v + 2];
    S[v] += cl(h, -0.01, 0.05);
    W[v] += 1;
  }
  const a = ctx.smooth(S, 1, 14, 0.7),
    b = ctx.smooth(W, 1, 14, 0.7),
    E = new Float32Array(n);
  for (let v = 0; v < nv; v++) E[v] = b[v] > 0.02 ? a[v] / b[v] : NaN;
  return E;
}
