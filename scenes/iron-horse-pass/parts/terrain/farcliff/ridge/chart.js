//
//
//
import { clamp, mix, blur } from '../../range/rutil.js';

const F32 = (n) => new Float32Array(n);

export function frameOf(S) {
  const az = (S.az * Math.PI) / 180,
    t = (S.tilt * Math.PI) / 180,
    ct = Math.cos(t),
    st = Math.sin(t);
  const dx = Math.cos(az),
    dz = Math.sin(az);
  const U = [dz, 0, -dx],
    N = [dx * ct, st, dz * ct],
    V = [-dx * st, ct, -dz * st];
  return { O: S.o, U, V, N, dx, dz, ct, st };
}

export const FIELDS = ['rock', 'scree', 'forest', 'zone', 'strip', 'cav', 'ny', 'seen', 'al'];

//
export function wrapChart(S, data) {
  const F = frameOf(S),
    { O, U, V, N } = F;
  const { nu, nv, cs } = data,
    cell = S.cell,
    NN = nu * nv,
    cu = nu / cs + 1,
    cv = nv / cs + 1,
    cc = cs * cell,
    CN = cu * cv;
  const C = {
    S,
    F,
    nu,
    nv,
    NN,
    cell,
    L: nu * cell,
    u0: S.u[0],
    v0: S.v[0],
    cs,
    cu,
    cv,
    cc,
    CN,
    D: data.D,
    hit: data.hit,
    K: data.K,
  };
  C.proj = (x, y, z, o = [0, 0, 0]) => {
    const a = x - O[0],
      b = y - O[1],
      c = z - O[2];
    o[0] = a * U[0] + c * U[2];
    o[1] = a * V[0] + b * V[1] + c * V[2];
    o[2] = a * N[0] + b * N[1] + c * N[2];
    return o;
  };
  C.world = (u, v, d, o = [0, 0, 0]) => {
    for (let k = 0; k < 3; k++) o[k] = O[k] + U[k] * u + V[k] * v + N[k] * d;
    return o;
  };
  C.cblur = (A, m) => blur(A, cu, cv, Math.max(1, Math.round(m / cc)), 2);
  const Ds = C.cblur(C.D, 20);
  C.dev = F32(CN);
  for (let k = 0; k < CN; k++) C.dev[k] = clamp(C.D[k] - Ds[k], -12, 12);
  C.up = (A) => {
    const out = F32(NN);
    for (let j = 0; j < nv; j++) {
      const fj = j / cs,
        r = fj | 0,
        t = fj - r;
      for (let i = 0; i < nu; i++) {
        const fi = i / cs,
          c = fi | 0,
          s = fi - c,
          k = r * cu + c;
        out[j * nu + i] = (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + cu] * (1 - s) + A[k + cu + 1] * s) * t;
      }
    }
    return out;
  };
  C.down = (A) => {
    const out = F32(CN);
    for (let r = 0; r < cv; r++)
      for (let c = 0; c < cu; c++) out[r * cu + c] = A[Math.min(nv - 1, r * cs) * nu + Math.min(nu - 1, c * cs)];
    return out;
  };
  C.at = (A, i, j) => {
    const fi = clamp(i / cs, 0, cu - 1.001),
      fj = clamp(j / cs, 0, cv - 1.001),
      c = fi | 0,
      r = fj | 0,
      s = fi - c,
      t = fj - r,
      k = r * cu + c;
    return (A[k] * (1 - s) + A[k + 1] * s) * (1 - t) + (A[k + cu] * (1 - s) + A[k + cu + 1] * s) * t;
  };
  return C;
}

//
export function sampleChart(api, S, inside) {
  if (S.slope) return sampleSlope(api, S, inside);
  const F = frameOf(S),
    { O, U, V, N } = F;
  const cs = S.cs || 4,
    q = cs * 4;
  const nu = Math.ceil((S.u[1] - S.u[0]) / S.cell / q) * q,
    nv = Math.ceil((S.v[1] - S.v[0]) / S.cell / q) * q,
    cell = S.cell;
  const cu = nu / cs + 1,
    cv = nv / cs + 1,
    cc = cs * cell,
    CN = cu * cv;
  const D = F32(CN).fill(-1e9),
    [d0, d1] = S.d,
    b = S.box;
  const sMin = -S.v[1] * F.st + d0 * F.ct - 50,
    sMax = -S.v[0] * F.st + d1 * F.ct + 50,
    ds = Math.max(1.5, cc / 3);
  for (let c = 0; c < cu; c++) {
    const u = S.u[0] + c * cc,
      bx = O[0] + U[0] * u,
      bz = O[2] + U[2] * u;
    let pv = 0,
      pd = 0,
      first = true;
    for (let s = sMax; s >= sMin; s -= ds) {
      const x = bx + F.dx * s,
        z = bz + F.dz * s;
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) {
        first = true;
        continue;
      }
      const y = api.H(x, z) - O[1],
        v = y * F.ct - s * F.st,
        d = s * F.ct + y * F.st;
      if (!first && d > d0 && d < d1) {
        const f0 = (pv - S.v[0]) / cc,
          f1 = (v - S.v[0]) / cc;
        const r0 = Math.max(0, Math.ceil(Math.min(f0, f1))),
          r1 = Math.min(cv - 1, Math.floor(Math.max(f0, f1)));
        for (let r = r0; r <= r1; r++) {
          const t = f1 === f0 ? 0 : (r - f0) / (f1 - f0),
            dd = pd + (d - pd) * t,
            k = r * cu + c;
          if (dd > D[k]) D[k] = dd;
        }
      }
      pv = v;
      pd = d;
      first = false;
    }
  }
  const hit = new Uint8Array(CN);
  for (let k = 0; k < CN; k++) hit[k] = D[k] > -1e8 ? 1 : 0;
  for (let c = 0; c < cu; c++) {
    let last = -1;
    for (let r = 0; r < cv; r++)
      if (hit[r * cu + c]) {
        if (last < 0) for (let q2 = 0; q2 < r; q2++) D[q2 * cu + c] = D[r * cu + c];
        else
          for (let q2 = last + 1; q2 < r; q2++) {
            D[q2 * cu + c] = mix(D[last * cu + c], D[r * cu + c], (q2 - last) / (r - last));
            if (r - last < 8) hit[q2 * cu + c] = 1;
          }
        last = r;
      }
    if (last >= 0) for (let q2 = last + 1; q2 < cv; q2++) D[q2 * cu + c] = D[last * cu + c];
    else for (let r = 0; r < cv; r++) D[r * cu + c] = c ? D[r * cu + c - 1] : 0;
  }
  const K = {};
  for (const k of FIELDS) K[k] = F32(CN);
  const keep = api.fallKeep || (api.falls ? api.falls.strip : () => 0);
  for (let r = 0; r < cv; r++)
    for (let c = 0; c < cu; c++) {
      const k = r * cu + c;
      if (!hit[k]) {
        K.ny[k] = 1;
        K.al[k] = 1;
        continue;
      }
      const u = S.u[0] + c * cc,
        v = S.v[0] + r * cc,
        d = D[k];
      const x = O[0] + U[0] * u + V[0] * v + N[0] * d,
        z = O[2] + U[2] * u + V[2] * v + N[2] * d;
      const q2 = api.cover(x, z);
      K.rock[k] = q2.rock;
      K.scree[k] = q2.scree;
      K.forest[k] = q2.forest;
      K.cav[k] = q2.cav;
      K.zone[k] = api.zone(x, z);
      K.strip[k] = keep(x, z);
      const n = api.N(x, z, Math.max(12, api.cell(x, z)));
      K.ny[k] = n[1];
      K.al[k] = Math.max(0, n[0] * N[0] + n[1] * N[1] + n[2] * N[2]);
      K.seen[k] = inside ? inside(x, z) : 1;
    }
  return { nu, nv, cs, D, hit, K };
}

//
export function packChart(c) {
  const n = c.D.length,
    o = new Uint8Array(n * (FIELDS.length + 2));
  for (let k = 0; k < n; k++) {
    const q = Math.round(c.D[k] * 4) + 8192;
    o[k] = q & 255;
    o[n + k] = ((q >> 8) & 127) | (c.hit[k] << 7);
  }
  FIELDS.forEach((f, i) => {
    const A = c.K[f];
    for (let k = 0; k < n; k++) {
      const v = f === 'cav' ? A[k] * 0.5 + 0.5 : A[k];
      o[(i + 2) * n + k] = Math.round(clamp(v, 0, 1) * 63) * 4;
    }
  });
  return o;
}
export function unpackChart(m, o) {
  const n = o.length / (FIELDS.length + 2),
    D = F32(n),
    hit = new Uint8Array(n),
    K = {};
  for (let k = 0; k < n; k++) {
    hit[k] = o[n + k] >> 7;
    D[k] = ((o[k] | ((o[n + k] & 127) << 8)) - 8192) / 4;
  }
  FIELDS.forEach((f, i) => {
    const A = (K[f] = F32(n));
    for (let k = 0; k < n; k++) {
      const v = o[(i + 2) * n + k] / 252;
      A[k] = f === 'cav' ? v * 2 - 1 : v;
    }
  });
  return { nu: m.nu, nv: m.nv, cs: m.cs, D, hit, K };
}

//
export function refine(S, data) {
  const m = S.fine || 1;
  if (m === 1) return [S, data];
  return [
    { ...S, cell: S.cell / m, cs: data.cs * m, fine: 1 },
    { ...data, nu: data.nu * m, nv: data.nv * m, cs: data.cs * m },
  ];
}

//
export function locate(C, x, y, z) {
  const p = C.proj(x, y, z);
  return [(p[0] - C.u0) / C.cell, (p[1] - C.v0) / C.cell, p[2]];
}

//
function sampleSlope(api, S, inside) {
  const F = frameOf(S),
    cs = S.cs || 4,
    q = cs * 4;
  const nu = Math.ceil((S.u[1] - S.u[0]) / S.cell / q) * q,
    nv = Math.ceil((S.v[1] - S.v[0]) / S.cell / q) * q;
  const cu = nu / cs + 1,
    cv = nv / cs + 1,
    cc = cs * S.cell,
    CN = cu * cv,
    D = F32(CN),
    hit = new Uint8Array(CN).fill(1),
    K = {};
  for (const k of FIELDS) K[k] = F32(CN);
  const keep = api.fallKeep || (api.falls ? api.falls.strip : () => 0);
  for (let r = 0; r < cv; r++)
    for (let c = 0; c < cu; c++) {
      const k = r * cu + c,
        x = F.O[0] + S.u[0] + c * cc,
        z = F.O[2] - (S.v[0] + r * cc),
        q2 = api.cover(x, z);
      D[k] = api.H(x, z) - F.O[1];
      K.rock[k] = q2.rock;
      K.scree[k] = q2.scree;
      K.forest[k] = q2.forest;
      K.cav[k] = q2.cav;
      K.zone[k] = api.zone(x, z);
      K.strip[k] = keep(x, z);
      K.ny[k] = api.N(x, z, Math.max(8, api.cell(x, z)))[1];
      K.seen[k] = inside ? inside(x, z) : 1;
    }
  return { nu, nv, cs, D, hit, K };
}
