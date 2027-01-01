//
//
import { clamp, sat, ss, mix } from './ledge/kit.js';

export const FLOOR = 11;
//
export const inCut = (x, z) => x > 59 && x < 150 && z > -12 && z < 112;

const at = (f, A, x, z) => {
  const fx = clamp(x - f.x0, 0, f.nx - 1.001),
    fz = clamp(z - f.z0, 0, f.nz - 1.001),
    i = fx | 0,
    j = fz | 0,
    u = fx - i,
    v = fz - j,
    k = j * f.nx + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + f.nx] * (1 - u) + A[k + f.nx + 1] * u) * v;
};
const cellOf = (f, x, z) => {
  const i = Math.round(x - f.x0),
    j = Math.round(z - f.z0);
  return i < 0 || j < 0 || i >= f.nx || j >= f.nz ? -1 : j * f.nx + i;
};
export const floorAt = (f, x, z) => at(f, f.y, x, z);
export const cutAt = (f, x, z) => {
  const k = cellOf(f, x, z);
  return k >= 0 && f.m[k * 2] > 0;
};
const deep = (f, x, z, r = 2) => cutAt(f, x - r, z) && cutAt(f, x + r, z) && cutAt(f, x, z - r) && cutAt(f, x, z + r);

export function floorMesh(O, f, Lt) {
  const { nx, nz, y, m } = f,
    id = new Int32Array(nx * nz).fill(-1);
  const on = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && m[(j * nx + i) * 2] > 0;
  const Y = (i, j) => y[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!m[k * 2]) continue;
      const x = f.x0 + i,
        z = f.z0 + j,
        rim = !(on(i - 1, j) && on(i + 1, j) && on(i, j - 1) && on(i, j + 1));
      let ax = Y(i - 1, j) - Y(i + 1, j),
        ay = 2,
        az = Y(i, j - 1) - Y(i, j + 1);
      const l = Math.hypot(ax, ay, az);
      ax /= l;
      ay /= l;
      az /= l;
      let bx = Y(i - 3, j) - Y(i + 3, j),
        by = 6,
        bz = Y(i, j - 3) - Y(i, j + 3);
      const lb = Math.hypot(bx, by, bz);
      bx /= lb;
      by /= lb;
      bz /= lb;
      const h = y[k] - (rim ? 0.5 : 0);
      id[k] = O.v(
        x,
        h,
        z,
        ax,
        ay,
        az,
        0,
        bx,
        by,
        bz,
        FLOOR,
        255 * (0.5 + 0.5 * Lt.ao(x, h, z, bx, bz)),
        255 * sat(Lt.sky(x, z) * 1.3),
        255,
        128,
        0,
        128,
        0,
        m[k * 2 + 1],
      );
      const o = id[k] * 32;
      O.U[o + 28] = 0;
      O.U[o + 29] = 128;
      O.U[o + 30] = 128;
      O.U[o + 31] = 0;
    }
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i,
        a = id[k],
        b = id[k + 1],
        c = id[k + nx],
        d = id[k + nx + 1];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      O.I.push(a, c, b, b, c, d);
    }
  for (let j = 0; j < nz - 2; j += 2)
    for (let i = 0; i < nx - 2; i += 2) {
      const k = j * nx + i,
        a = id[k],
        b = id[k + 2],
        c = id[k + 2 * nx],
        d = id[k + 2 * nx + 2];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      O.I2.push(a, c, b, b, c, d);
    }
}

//
export function clearCut(f, P, np, gone, site) {
  for (let v = 0; v < np; v++) {
    const x = P[v * 3],
      z = P[v * 3 + 2];
    if (!cutAt(f, x, z)) continue;
    if (site.Hold[site.k(x, z)] > 0.5) continue;
    const y = floorAt(f, x, z),
      drop = at(f, f.was, x, z) - y;
    if (deep(f, x, z) && drop > 0.6) gone[v] = 1;
    else if (P[v * 3 + 1] > y) P[v * 3 + 1] = mix(P[v * 3 + 1], y - 0.3, ss(0, 1.5, drop));
  }
}

//
export function cutTop(f, site, F, top, seat, raster) {
  const { nx, nz } = site,
    i0 = Math.max(0, Math.floor((f.x0 - site.x0) / site.cell)),
    i1 = Math.min(nx - 1, Math.ceil((f.x0 + f.nx - site.x0) / site.cell));
  const j0 = Math.max(0, Math.floor((f.z0 - site.z0) / site.cell)),
    j1 = Math.min(nz - 1, Math.ceil((f.z0 + f.nz - site.z0) / site.cell));
  const W = new Float32Array(site.N).fill(-1e9);
  raster(W);
  let n = 0;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i,
        x = site.X(i),
        z = site.Z(j);
      if (!cutAt(f, x, z) || site.Hold[k] > 0.5) continue;
      const c0 = F.cov0 ? F.cov0[k] : F.cov[k],
        had = top[k] > F.H[k] - 0.3 || (top[k] > -1e8 && c0 > 0.5);
      if (!had || seat[k] < -1e8) seat[k] = F.H[k];
      top[k] = Math.max(floorAt(f, x, z), W[k]);
      F.cov[k] = 1;
      n++;
    }
  return n;
}

//
export function markCut(f, F) {
  const G = F.grid;
  if (!G || !f) return;
  F.cov0 = F.cov.slice();
  for (let j = 0; j < G.nz; j++)
    for (let i = 0; i < G.nx; i++) if (cutAt(f, G.x0 + i * G.cell, G.z0 + j * G.cell)) F.cov[j * G.nx + i] = 1;
}
//
export function cutLight(f, site, LH) {
  for (let j = 0; j < site.nz; j++) {
    const z = site.Z(j);
    if (z < f.z0 || z > f.z0 + f.nz) continue;
    for (let i = 0; i < site.nx; i++) {
      const x = site.X(i);
      if (cutAt(f, x, z)) LH[j * site.nx + i] = Math.min(LH[j * site.nx + i], floorAt(f, x, z));
    }
  }
}

//
export const WAS = { x0: 52, z0: -12, st: 8, nx: 13, nz: 16 };
export function wasTable(f) {
  const t = [];
  for (let j = 0; j < WAS.nz; j++)
    for (let i = 0; i < WAS.nx; i++) {
      let m = -1e9,
        any = 0;
      for (let b = -4; b <= 4; b += 2)
        for (let a = -4; a <= 4; a += 2) {
          const x = WAS.x0 + i * WAS.st + a,
            z = WAS.z0 + j * WAS.st + b;
          if (cutAt(f, x, z)) {
            any = 1;
            m = Math.max(m, at(f, f.was, x, z));
          }
        }
      t.push(any ? m : -200);
    }
  //
  return t.map((v, k) => {
    if (v > -199) return v;
    const i = k % WAS.nx,
      j = (k / WAS.nx) | 0;
    let s = 0,
      n = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const q = t[(j + b) * WAS.nx + i + a];
        if (i + a >= 0 && i + a < WAS.nx && q > -199) {
          s += q;
          n++;
        }
      }
    return n ? s / n - 12 : -130;
  });
}
