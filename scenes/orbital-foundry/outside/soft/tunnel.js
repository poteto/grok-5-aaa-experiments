//
import { clamp, lerp } from './math.js';

/* 
                                                                                                
                                                                                                                
 */
export function voxels(o = {}) {
  const h = o.h ?? 0.0015,
    hx = o.hx ?? 0.003,
    X = o.X ?? 0.09,
    Y = o.Y ?? 0.036,
    Z = o.Z ?? 0.036;
  const nx = Math.round((2 * X) / hx) + 1,
    ny = Math.round((2 * Y) / h) + 1,
    nz = Math.round((2 * Z) / h) + 1;
  const occ = new Uint8Array(nx * ny * nz),
    id = (i, j, k) => (i * nz + k) * ny + j;
  const add = (Q, I) => {
    //
    const cols = new Array(nx * nz);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = (Q[a] + X) / hx,
        az = (Q[a + 2] + Z) / h,
        bx = (Q[b] + X) / hx,
        bz = (Q[b + 2] + Z) / h,
        cx = (Q[c] + X) / hx,
        cz = (Q[c + 2] + Z) / h;
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx)));
      if (i1 < i0) continue;
      const k0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
        k1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
      if (k1 < k0) continue;
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-12) continue;
      for (let i = i0; i <= i1; i++)
        for (let k = k0; k <= k1; k++) {
          const u = ((i - ax) * (cz - az) - (cx - ax) * (k - az)) / det,
            v = ((bx - ax) * (k - az) - (i - ax) * (bz - az)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const y = Q[a + 1] + u * (Q[b + 1] - Q[a + 1]) + v * (Q[c + 1] - Q[a + 1]);
          (cols[i * nz + k] ||= []).push([y, det > 0 ? 1 : -1]);
        }
    }
    for (let c = 0; c < cols.length; c++) {
      const L = cols[c];
      if (!L) continue;
      L.sort((p, q) => p[0] - q[0]);
      let w = 0,
        m = 0;
      for (let j = 0; j < ny; j++) {
        const y = j * h - Y;
        while (m < L.length && L[m][0] < y) w += L[m++][1];
        if (w !== 0) occ[c * ny + j] = 1;
      }
    }
  };
  return { h, hx, X, Y, Z, nx, ny, nz, occ, id, add };
}

/*                                                                                        */
function clearance(V) {
  const { h, nx, ny, nz, occ } = V,
    D = new Float32Array(occ.length),
    R = 12,
    cap = R * h;
  const K = [];
  for (let a = -R; a <= R; a++)
    for (let b = -R; b <= R; b++) {
      const d = Math.hypot(a, b);
      if (d <= R) K.push([a, b, d * h]);
    }
  K.sort((p, q) => p[2] - q[2]);
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++) {
        const c = (i * nz + k) * ny + j;
        if (occ[c]) continue;
        let d = cap;
        for (const [a, b, e] of K) {
          const jj = j + a,
            kk = k + b;
          if (jj < 0 || kk < 0 || jj >= ny || kk >= nz) continue;
          if (occ[(i * nz + kk) * ny + jj]) {
            d = e;
            break;
          }
        }
        D[c] = d;
      }
  return D;
}

/*                                                                      */
export function tunnel(V, o = {}) {
  const { h, hx, X, Y, Z, nx, ny, nz } = V,
    D = clearance(V),
    S = ny * nz;
  const want = o.want ?? 0.008,
    reach = o.reach ?? 0.016;
  const cost = new Float32Array(nx * S).fill(1e9),
    from = new Int32Array(nx * S);
  const local = (i, c) => {
    const j = c % ny,
      k = (c / ny) | 0,
      y = j * h - Y,
      z = k * h - Z,
      r = Math.hypot(y, z);
    if (r > reach) return 1e9;
    const d = D[i * S + c],
      x = Math.abs(i * hx - X);
    //
    const pull = x > 0.06 ? 0.02 : 0.002;
    return (d <= 0 ? 400 : 0) + 60 * (Math.max(0, want - d) / want) ** 2 + pull * (r * 1000) ** 2 * 0.1;
  };
  for (let c = 0; c < S; c++) cost[c] = local(0, c);
  const st = 2;
  for (let i = 1; i < nx; i++)
    for (let c = 0; c < S; c++) {
      const l = local(i, c);
      if (l >= 1e9) continue;
      const j = c % ny,
        k = (c / ny) | 0;
      let best = 1e9,
        bf = c;
      for (let a = -st; a <= st; a++)
        for (let b = -st; b <= st; b++) {
          const jj = j + a,
            kk = k + b;
          if (jj < 0 || kk < 0 || jj >= ny || kk >= nz) continue;
          const p = kk * ny + jj,
            v = cost[(i - 1) * S + p] + 1.5 * (a * a + b * b);
          if (v < best) {
            best = v;
            bf = p;
          }
        }
      cost[i * S + c] = best + l;
      from[i * S + c] = bf;
    }
  let c = 0;
  for (let q = 1; q < S; q++) if (cost[(nx - 1) * S + q] < cost[(nx - 1) * S + c]) c = q;
  const path = new Array(nx);
  for (let i = nx - 1; i >= 0; i--) {
    path[i] = { x: i * hx - X, y: (c % ny) * h - Y, z: ((c / ny) | 0) * h - Z, d: D[i * S + c] };
    c = from[i * S + c];
  }
  const at = (x, y, z) => {
    const fi = clamp((x + X) / hx, 0, nx - 1),
      fj = clamp((y + Y) / h, 0, ny - 1.001),
      fk = clamp((z + Z) / h, 0, nz - 1.001);
    const j = fj | 0,
      k = fk | 0,
      u = fj - j,
      v = fk - k;
    const one = (i) => {
      const b = (i * nz + k) * ny + j;
      return lerp(lerp(D[b], D[b + 1], u), lerp(D[b + ny], D[b + ny + 1], u), v);
    };
    return Math.min(one(Math.floor(fi)), one(Math.ceil(fi)));
  };
  return { path, at, D };
}

/*                                                                                               */
export function columns(P, I, lo, hi, h = 0.003) {
  const nx = Math.max(1, Math.ceil((hi[0] - lo[0]) / h) + 1),
    ny = Math.max(1, Math.ceil((hi[1] - lo[1]) / h) + 1),
    cols = new Array(nx * ny);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = (P[a] - lo[0]) / h,
      ay = (P[a + 1] - lo[1]) / h,
      bx = (P[b] - lo[0]) / h,
      by = (P[b + 1] - lo[1]) / h,
      cx = (P[c] - lo[0]) / h,
      cy = (P[c + 1] - lo[1]) / h;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx)));
    if (i1 < i0) continue;
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
      j1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy)));
    if (j1 < j0) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-12) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const u = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / det,
          v = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        (cols[j * nx + i] ||= []).push([
          P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]),
          det > 0 ? 1 : -1,
        ]);
      }
  }
  //
  const spans = cols.map((L) => {
    if (!L) return null;
    L.sort((p, q) => p[0] - q[0]);
    const S = [];
    let w = 0,
      z0 = 0;
    for (const [z, d] of L) {
      if (w === 0) z0 = z;
      w += d;
      if (w === 0) S.push(z0, z);
    }
    return S.length ? S : null;
  });
  /*                                                         */
  const at = (x, y, r) => {
    const out = [],
      i = Math.round((x - lo[0]) / h),
      j = Math.round((y - lo[1]) / h),
      n = Math.ceil(r / h);
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++) {
        if (a * a + b * b > n * n + 0.5) continue;
        const p = i + a,
          q = j + b;
        if (p < 0 || q < 0 || p >= nx || q >= ny) continue;
        const S = spans[q * nx + p];
        if (S) for (let k = 0; k < S.length; k++) out.push(S[k]);
      }
    return out;
  };
  return { at };
}
/*                                                                                   */
export function clearZ(S, z, r, bias = 1) {
  const hit = (q) => {
    for (let k = 0; k < S.length; k += 2) if (q + r > S[k] && q - r < S[k + 1]) return k;
    return -1;
  };
  if (hit(z) < 0) return z;
  let dn = z,
    up = z;
  for (let k, n = 0; (k = hit(dn)) >= 0 && n < 200; n++) dn = S[k] - r - 1e-4;
  for (let k, n = 0; (k = hit(up)) >= 0 && n < 200; n++) up = S[k + 1] + r + 1e-4;
  return z - dn <= (up - z) * bias ? dn : up;
}
