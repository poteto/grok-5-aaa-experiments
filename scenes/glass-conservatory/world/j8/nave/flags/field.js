import { clamp, mix, ss, vn, ln, fbm, cell } from './noise.js';
import { openAt, free, quadIn } from './model.js';
import { sample } from './layout.js';

export function fillDepth(x, z, tr, K = 1) {
  const n = vn(x * 4.3 + 50, z * 4.3) * 0.65 + vn(x * 13, z * 13 + 20) * 0.35;
  const calm = mix(0.006, 0.01, ss(0.25, 0.75, n)) * (1 - 0.15 * tr);
  return Math.max(calm, openAt(x, z)) * (0.5 + 0.5 * K);
}

export function crumbs(x, z) {
  const c = cell(x * 110, z * 110);
  return (1 - c[0]) * (0.4 + c[2]) * 0.9 + (vn(x * 45, z * 45) - 0.5) * 1.2 - 0.45;
}

export function buildField(M, sun, c = 0.0025) {
  const { pieces, flags, lane, K } = M;
  let x0 = 9,
    z0 = 99,
    x1 = -9,
    z1 = -99;
  for (const f of flags) {
    x0 = Math.min(x0, f.box[0]);
    z0 = Math.min(z0, f.box[1]);
    x1 = Math.max(x1, f.box[2]);
    z1 = Math.max(z1, f.box[3]);
  }
  x0 -= 0.1;
  z0 -= 0.1;
  x1 += 0.1;
  z1 += 0.1;
  const nx = Math.ceil((x1 - x0) / c),
    nz = Math.ceil((z1 - z0) / c),
    N = nx * nz;
  const H = new Float32Array(N).fill(-1),
    ID = new Int16Array(N).fill(-1),
    WR = new Float32Array(N),
    T = new Float32Array(N).fill(-1);
  for (const p of pieces) {
    const { P, nx: a, ny: b } = p,
      W1 = a + 1,
      s = 1;
    for (let j = 0; j < b; j += s)
      for (let i = 0; i < a; i += s) {
        const k0 = j * W1 + i,
          k1 = k0 + 1,
          k2 = k0 + W1,
          k3 = k2 + 1;
        tri(k0, k1, k3);
        tri(k0, k3, k2);
      }
    function tri(A, B, C) {
      const ax = (P[A * 3] - x0) / c - 0.5,
        az = (P[A * 3 + 2] - z0) / c - 0.5,
        ux = (P[B * 3] - x0) / c - 0.5 - ax,
        uz = (P[B * 3 + 2] - z0) / c - 0.5 - az,
        vx = (P[C * 3] - x0) / c - 0.5 - ax,
        vz = (P[C * 3 + 2] - z0) / c - 0.5 - az;
      const det = ux * vz - vx * uz;
      if (Math.abs(det) < 1e-9) return;
      const id = 1 / det;
      const i0 = Math.max(0, Math.ceil(ax + Math.min(0, ux, vx) - 0.01)),
        i1 = Math.min(nx - 1, Math.floor(ax + Math.max(0, ux, vx) + 0.01)),
        j0 = Math.max(0, Math.ceil(az + Math.min(0, uz, vz) - 0.01)),
        j1 = Math.min(nz - 1, Math.floor(az + Math.max(0, uz, vz) + 0.01));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = i - ax,
            pz = j - az,
            u = (px * vz - vx * pz) * id,
            v = (ux * pz - px * uz) * id;
          if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
          const w = 1 - u - v,
            k = j * nx + i,
            h = P[A * 3 + 1] * w + P[B * 3 + 1] * u + P[C * 3 + 1] * v;
          if (h > H[k]) {
            H[k] = h;
            ID[k] = p.i;
            WR[k] = p.WR[A];
            T[k] = p.TOP[A] * w + p.TOP[B] * u + p.TOP[C] * v;
          }
        }
    }
  }
  const OTH = new Uint8Array(N);
  for (const f of M.others || []) {
    const i0 = Math.max(0, Math.floor((f.box[0] - x0) / c)),
      i1 = Math.min(nx - 1, Math.ceil((f.box[2] - x0) / c)),
      j0 = Math.max(0, Math.floor((f.box[1] - z0) / c)),
      j1 = Math.min(nz - 1, Math.ceil((f.box[3] - z0) / c));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (ID[k] >= 0) continue;
        if (quadIn(f, x0 + (i + 0.5) * c, z0 + (j + 0.5) * c) > 0) {
          OTH[k] = 1;
          H[k] = T[k] = f.y;
        }
      }
  }
  const chamfer = (D, carry) => {
    const d1 = 1,
      d2 = 1.4142;
    const rel = (k, o, w) => {
      const v = D[o] + w;
      if (v < D[k]) {
        D[k] = v;
        if (carry) {
          T[k] = T[o];
          WR[k] = WR[o];
        }
      }
    };
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (!D[k]) continue;
        rel(k, k - 1, d1);
        rel(k, k - nx, d1);
        rel(k, k - nx - 1, d2);
        rel(k, k - nx + 1, d2);
      }
    for (let j = nz - 2; j > 0; j--)
      for (let i = nx - 2; i > 0; i--) {
        const k = j * nx + i;
        if (!D[k]) continue;
        rel(k, k + 1, d1);
        rel(k, k + nx, d1);
        rel(k, k + nx + 1, d2);
        rel(k, k + nx - 1, d2);
      }
  };
  const DO = new Float32Array(N),
    DI = new Float32Array(N);
  const MINE = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    if (ID[k] < 0 && !OTH[k]) DO[k] = 1e6;
    else DI[k] = 1e6;
    if (ID[k] < 0) MINE[k] = 1e6;
  }
  chamfer(MINE, false);
  chamfer(DO, true);
  chamfer(DI, false);
  const cs = Math.max(4, Math.round(0.02 / c)),
    mx = Math.ceil(nx / cs) + 1,
    mz = Math.ceil(nz / cs) + 1,
    LV = new Float32Array(mx * mz),
    DP = new Float32Array(mx * mz);
  for (let j = 0; j < mz; j++)
    for (let i = 0; i < mx; i++) {
      let lo = 9,
        sum = 0,
        n = 0;
      for (let b = -cs; b <= cs; b += cs >> 1)
        for (let a = -cs; a <= cs; a += cs >> 1) {
          const ii = clamp(i * cs + a, 1, nx - 2),
            jj = clamp(j * cs + b, 1, nz - 2),
            t = T[jj * nx + ii];
          if (t < -0.5) continue;
          lo = Math.min(lo, t);
          sum += t;
          n++;
        }
      const x = x0 + (i * cs + 0.5) * c,
        z = z0 + (j * cs + 0.5) * c,
        k = j * mx + i;
      LV[k] = n ? mix(lo, sum / n, 0.3) : -0.01;
      DP[k] = mix(0.006, fillDepth(x, z, lane(x, z), K), free(x, z));
    }
  const co = (A, i, j) => {
    const u = i / cs,
      v = j / cs,
      a = Math.min(mx - 2, u | 0),
      b = Math.min(mz - 2, v | 0),
      fu = u - a,
      fv = v - b,
      k = b * mx + a;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + mx] * (1 - fu) + A[k + mx + 1] * fu) * fv;
  };
  const F = new Float32Array(N),
    SD = new Float32Array(N);
  const ci = (x) => clamp((x - x0) / c, 0, nx - 1),
    cj = (z) => clamp((z - z0) / c, 0, nz - 1);
  const bed = (x, z, sd) => {
    const i = ci(x),
      j = cj(z),
      dp = co(DP, i, j),
      out = Math.max(0, -sd);
    let y = co(LV, i, j) - dp + 0.0012 * (1 - ss(0, 0.006, out)) + 0.0013 * crumbs(x, z);
    if (sd > 0) y -= sd * 0.6;
    return y;
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        inside = ID[k] >= 0 || OTH[k] === 1;
      SD[k] = inside ? (DI[k] - 0.5) * c : -(DO[k] - 0.5) * c;
      if (SD[k] > 0.03 || SD[k] < -0.08) {
        F[k] = inside ? H[k] - 0.03 : -0.04;
        if (!inside) H[k] = T[k] > -0.5 ? T[k] - 0.01 : -0.04;
        continue;
      }
      const x = x0 + (i + 0.5) * c,
        z = z0 + (j + 0.5) * c;
      let y = bed(x, z, SD[k]);
      F[k] = y;
      if (!inside) H[k] = y;
      else if (y > H[k] && SD[k] < 0.004) H[k] = y;
    }
  const CV = new Float32Array(N),
    SH = new Float32Array(N);
  const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ],
    reach = [0.0025, 0.005, 0.01, 0.02, 0.035].map((r) => Math.max(1, Math.round(r / c))),
    M_ = reach[4] + 2;
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    rise = (sun[1] / sl) * c;
  for (let j = M_; j < nz - M_; j++)
    for (let i = M_; i < nx - M_; i++) {
      const k = j * nx + i;
      if (SD[k] < -0.07 || OTH[k] || SD[k] > 0.04) continue;
      const h = H[k];
      let occ = 0;
      for (let d = 0; d < 8; d++) {
        const st = dirs[d][0] + dirs[d][1] * nx,
          l = d < 4 ? c : c * 1.414;
        let m = 0;
        for (let r = 0; r < 5; r++) {
          const s = (H[k + st * reach[r]] - h) / (reach[r] * l);
          if (s > m) m = s;
        }
        occ += m / Math.sqrt(1 + m * m);
      }
      CV[k] = occ / 8;
      let sh = 0;
      for (let r = 1; r < M_; r++) {
        const o = k + Math.round(sx * r) + Math.round(sz * r) * nx,
          v = (H[o] - h - rise * r) / (0.0006 + r * c * 0.12);
        if (v > sh) sh = v;
      }
      SH[k] = clamp(sh);
    }
  const at = (A, x, z) => {
    let u = (x - x0) / c - 0.5,
      v = (z - z0) / c - 0.5;
    u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u;
    v = v < 0 ? 0 : v > nz - 1.001 ? nz - 1.001 : v;
    const i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * nx + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + nx] * (1 - fu) + A[k + nx + 1] * fu) * fv;
  };
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const G = {
    x0,
    z0,
    x1,
    z1,
    c,
    nx,
    nz,
    H,
    F,
    SD,
    ID,
    WR,
    CV,
    SH,
    T,
    MINE,
    at,
    idx,
    bed,
    sun,
    level: (x, z) => co(LV, clamp((x - x0) / c, 0, nx - 1), clamp((z - z0) / c, 0, nz - 1)),
    depth: (x, z) => co(DP, clamp((x - x0) / c, 0, nx - 1), clamp((z - z0) / c, 0, nz - 1)),
  };
  COARSE.set(G, { cs, mx, mz, LV, DP });
  return G;
}

const COARSE = new WeakMap();
export const coarseOf = (G) => COARSE.get(G);
export function rebind(G, { cs, mx, mz, LV, DP }) {
  const { x0, z0, c, nx, nz } = G;
  const co = (A, i, j) => {
    const u = i / cs,
      v = j / cs,
      a = Math.min(mx - 2, u | 0),
      b = Math.min(mz - 2, v | 0),
      fu = u - a,
      fv = v - b,
      k = b * mx + a;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + mx] * (1 - fu) + A[k + mx + 1] * fu) * fv;
  };
  G.at = (A, x, z) => {
    let u = (x - x0) / c - 0.5,
      v = (z - z0) / c - 0.5;
    u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u;
    v = v < 0 ? 0 : v > nz - 1.001 ? nz - 1.001 : v;
    const i = u | 0,
      j = v | 0,
      fu = u - i,
      fv = v - j,
      k = j * nx + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + nx] * (1 - fu) + A[k + nx + 1] * fu) * fv;
  };
  G.idx = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  G.level = (x, z) => co(LV, clamp((x - x0) / c, 0, nx - 1), clamp((z - z0) / c, 0, nz - 1));
  G.depth = (x, z) => co(DP, clamp((x - x0) / c, 0, nx - 1), clamp((z - z0) / c, 0, nz - 1));
  return G;
}
