import { K, OCC, TAU_INV, TABLE } from './site.js';

const Q = new Float64Array(OCC * 8);
const NRM = new Float64Array(256);
for (let i = -128; i < 128; i++) NRM[i + 128] = i / 127;

const SEC = new Float64Array(K * 5);
const TK = TAU_INV * K,
  EPS = 1e-5;

export function shadeColony(M, s, v0) {
  const O = s.occ,
    F = M.F,
    S = M.S,
    U = M.U,
    nv = M.nv;
  let n = 0;
  while (n < OCC && O[n * 5 + 3] > 0) n++;
  const table = s.lift > 0;
  for (let q = 0; q < n; q++) {
    const o = q * 5,
      w = q * 8,
      r = O[o + 3];
    Q[w] = O[o];
    Q[w + 1] = O[o + 1];
    Q[w + 2] = O[o + 2];
    Q[w + 3] = r;
    Q[w + 4] = r * r;
    Q[w + 5] = r * r * 16;
    Q[w + 6] = O[o + 4] === TABLE ? 2 : 1.3;
    Q[w + 7] = Math.min(1, O[o + 4]);
  }
  const lit = s.lit,
    rad = s.rad;
  let lo = Infinity,
    hi = -Infinity,
    rlo = Infinity,
    rhi = 0,
    ok = true;
  for (let k = 0; k < K; k++) {
    const l = lit[k],
      r = rad[k],
      k2 = (k + 1) & 15;
    if (l < lo) lo = l;
    if (l > hi) hi = l;
    if (r < rlo) rlo = r;
    if (r > rhi) rhi = r;
    if (!(r >= 0 && r < 1e6) || !(l >= 0 && l <= 1)) ok = false;
    const o = k * 5,
      dl = lit[k2] - l,
      dr = rad[k2] - r;
    SEC[o] = l;
    SEC[o + 1] = dl;
    SEC[o + 2] = r;
    SEC[o + 3] = dr;
    SEC[o + 4] = (0.45 * Math.abs(dl) + (0.315 * Math.abs(dr)) / (Math.min(r, rad[k2]) + 1e-3)) * EPS;
  }
  const bounded = ok,
    kLo = 0.45 * (1 - lo),
    kHi = 0.45 * (1 - hi);
  const sx = s.x,
    sy = s.y,
    sz = s.z,
    ux = s.ux,
    uy = s.uy,
    uz = s.uz,
    vx = s.vx,
    vy = s.vy,
    vz = s.vz,
    ax = s.ax,
    ay = s.ay,
    az = s.az;
  const hr = s.rmean + 0.05,
    ne = n * 8;
  for (let i = v0; i < nv; i++) {
    const f = i * 8,
      b = i * 32;
    const x = F[f],
      y = F[f + 1],
      z = F[f + 2];
    let nx = 0,
      ny = 0,
      nz = 0,
      haveN = false;
    let vis = 1;
    for (let q = 0; q < ne; q += 8) {
      const dx = Q[q] - x,
        dy = (Q[q + 1] - y) * Q[q + 6],
        dz = Q[q + 2] - z;
      const d2 = dx * dx + dy * dy + dz * dz + 1e-4;
      if (d2 > Q[q + 5]) continue;
      if (!haveN) {
        haveN = true;
        nx = NRM[S[b + 12] + 128];
        ny = NRM[S[b + 13] + 128] + 0.6;
        nz = NRM[S[b + 14] + 128];
        const nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nx *= nl;
        ny *= nl;
        nz *= nl;
      }
      const d = Math.sqrt(d2),
        face = (dx * nx + dy * ny + dz * nz) / d;
      const w = Math.min(1, Math.max(0, 0.35 + face * 0.9)) * (0.6 + 0.6 * Math.min(1, Math.max(0, 0.5 + dy / d)));
      const solid = Math.min(1, Q[q + 4] / d2);
      const fade = Math.min(1, (4 - d / Q[q + 3]) / 2);
      vis *= 1 - Math.min(0.75, solid * w * Q[q + 7] * 0.7) * fade;
    }
    const ex = x - sx,
      ey = y - sy,
      ez = z - sz;
    const a0 = U[b + 20];
    const h = ex * ax + ey * ay + ez * az;
    const low = table ? 0.3 : 1 - 0.6 * Math.min(1, Math.max(0, h / hr));
    const u = ex * ux + ey * uy + ez * uz,
      v = ex * vx + ey * vy + ez * vz,
      rho = Math.sqrt(u * u + v * v);
    if (bounded) {
      const least = a0 * Math.max(0.3, vis * (1 - kLo * (0.3 + 0.7 * Math.min(1, rho / (rlo + 1e-3))) * low)) - 1e-7;
      const most = a0 * Math.max(0.3, vis * (1 - kHi * (0.3 + 0.7 * Math.min(1, rho / (rhi + 1e-3))) * low)) + 1e-7;
      if (Math.floor(least) === Math.floor(most)) {
        U[b + 20] = least;
        continue;
      }
      if (rho > 1e-9 && rho < 1e9) {
        const au = u < 0 ? -u : u,
          av = v < 0 ? -v : v,
          sw = av > au,
          zz = sw ? au / av : av / au,
          s2 = zz * zz;
        let an =
          (((((((-0.004054058 * s2 + 0.0218612288) * s2 - 0.0559098861) * s2 + 0.0964200441) * s2 - 0.1390853351) * s2 +
            0.1994653599) *
            s2 -
            0.3332985605) *
            s2 +
            0.9999993329) *
          zz;
        if (sw) an = 1.5707963267948966 - an;
        if (u < 0) an = 3.141592653589793 - an;
        if (v < 0) an = -an;
        let t = an * TK;
        if (t < 0) t += K;
        const k = Math.min(K - 1, t | 0),
          tt = t - k;
        if (tt > EPS && tt < 1 - EPS) {
          const o = k * 5,
            open = SEC[o] + SEC[o + 1] * tt,
            rr = SEC[o + 2] + SEC[o + 3] * tt;
          const out = Math.min(1, rho / (rr + 1e-3)),
            m = 1 - 0.45 * (1 - open) * (0.3 + 0.7 * out) * low,
            e = SEC[o + 4] + 1e-12;
          const l2 = a0 * Math.max(0.3, vis * (m - e)) - 1e-9,
            h2 = a0 * Math.max(0.3, vis * (m + e)) + 1e-9;
          if (Math.floor(l2) === Math.floor(h2)) {
            U[b + 20] = l2;
            continue;
          }
        }
      }
    }
    let t = Math.atan2(v, u) * TAU_INV * K;
    if (t < 0) t += K;
    const k = Math.min(K - 1, t | 0),
      k2 = (k + 1) % K,
      tt = t - k;
    const open = lit[k] + (lit[k2] - lit[k]) * tt,
      rr = rad[k] + (rad[k2] - rad[k]) * tt;
    const out = Math.min(1, rho / (rr + 1e-3));
    vis *= 1 - 0.45 * (1 - open) * (0.3 + 0.7 * out) * low;
    U[b + 20] = a0 * Math.max(0.3, vis);
  }
}
