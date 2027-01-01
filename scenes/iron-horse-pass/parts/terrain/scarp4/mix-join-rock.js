//
//
import { clamp, sat, ss, mix } from '../ledge/kit.js';
import { CRAG } from '../flint-gorge-frame.js';
import { cragStones } from '../flint-gorge-crag.js';
import { JWALLS, jframe } from './mix-join-plan.js';

const STEP = 0.25;
export const JOIN = { wet: 0.8, sky: 0.7, brk: 1.0, top: 0.0, ramp: 12 };
const refAt = (c, s, y) => {
  const { n, ny, ref } = c,
    x = clamp(s, 0, n - 1.001),
    yy = clamp(y, 0, ny - 1.001),
    i = x | 0,
    j = yy | 0,
    u = x - i,
    v = yy - j,
    k = j * n + i;
  return (ref[k] * (1 - u) + ref[k + 1] * u) * (1 - v) + (ref[k + n] * (1 - u) + ref[k + n + 1] * u) * v;
};

export const hasJoin = (R) => !!R?.crag?.some((c) => c.join);

export function buildJoin(O, covers, R, site, F, Lt) {
  const ground = (x, z) => site.at(site.H0, x, z);
  for (const c of R.crag) {
    if (!c.join) continue;
    const Wl = JWALLS.find((w) => w.name === c.name);
    if (!Wl) continue;
    const Fr = jframe(Wl, STEP),
      { n, span, gain } = c;
    const sp = (s, q) => {
      const x = clamp(s, 0, n - 1.001),
        i = x | 0;
      return mix(span[i * 2 + q], span[i * 2 + 2 + q], x - i);
    };
    const col = (A, s) => {
      const x = clamp(s, 0, n - 1.001),
        i = x | 0;
      return mix(A[i], A[i + 1], x - i);
    };
    const nx = Math.min(Fr.n, Math.round((n - 1) / STEP) + 1),
      rows = Math.round(Wl.h / STEP) + 1;
    const D = new Float32Array(nx * rows),
      P = new Float32Array(nx * rows * 3),
      id = new Int32Array(nx * rows).fill(-1),
      j0 = new Int32Array(nx),
      j1 = new Int32Array(nx);
    for (let i = 0; i < nx; i++) {
      const s = i * STEP;
      j0[i] = clamp(Math.floor(sp(s, 0) / STEP), 1, rows - 2);
      j1[i] = clamp(Math.ceil(sp(s, 1) / STEP), 1, rows - 2);
    }
    for (let i = 0; i < nx; i++) {
      const s = i * STEP;
      for (let j = j0[i] - 1; j <= j1[i] + 1; j++) {
        const y = j * STEP,
          k = j * nx + i,
          d = (D[k] = Math.max(
            0.3,
            refAt(c, s, y) + gain * R.at(Wl.u0 + clamp(s, 0.15, n - 1.15), Wl.v0 + clamp(y, 0.15, Wl.h - 0.15), 1),
          ));
        P[k * 3] = Fr.X[i] + Fr.NX[i] * d;
        P[k * 3 + 1] = Wl.y0 + y;
        P[k * 3 + 2] = Fr.Z[i] + Fr.NZ[i] * d;
      }
    }
    for (let i = 0; i < nx; i++) {
      const s = i * STEP,
        tx = Fr.NZ[i],
        tz = -Fr.NX[i],
        bx = Fr.NX[i],
        bz = Fr.NZ[i],
        top = col(c.top, s),
        un = col(c.under, s);
      for (let j = j0[i]; j <= j1[i]; j++) {
        const k = j * nx + i,
          y = j * STEP,
          x = P[k * 3],
          wy = P[k * 3 + 1],
          z = P[k * 3 + 2];
        const kl = i > 0 && D[k - 1] ? k - 1 : k,
          kr = i < nx - 1 && D[k + 1] ? k + 1 : k,
          kd = k - nx,
          ku = k + nx;
        const ux = P[kr * 3] - P[kl * 3],
          uz = P[kr * 3 + 2] - P[kl * 3 + 2],
          vx = P[ku * 3] - P[kd * 3],
          vy = 2 * STEP,
          vz = P[ku * 3 + 2] - P[kd * 3 + 2];
        let gx = -uz * vy,
          gy = uz * vx - ux * vz,
          gz = ux * vy;
        const gl = Math.hypot(gx, gy, gz) || 1;
        gx /= gl;
        gy /= gl;
        gz /= gl;
        const wet = JOIN.wet * sat(F.wet[site.k(x, z)]);
        //
        const mk = mix(1, JOIN.top + (1 - JOIN.top) * ss(1, 1 + JOIN.ramp, top - y), un);
        //
        const sl = clamp((refAt(c, s + 3, y) - refAt(c, s - 3, y)) / 6, -1.2, 1.2),
          tl = clamp((refAt(c, s, y - 2) - refAt(c, s, y + 2)) / 4, -1, 1);
        id[k] = O.v(
          x,
          wy,
          z,
          gx,
          gy,
          gz,
          wet,
          bx,
          0,
          bz,
          CRAG,
          255 * (0.85 + 0.15 * Lt.ao(x, wy, z, bx, bz)),
          255 * Math.max(JOIN.sky, sat(Lt.sky(x + bx * 5, z + bz * 5) * 1.6)),
          128 + 127 * tx,
          JOIN.brk * c.brk[clamp(Math.round(y), 0, c.ny - 1) * n + clamp(Math.round(s), 0, n - 1)],
          Math.max(1, 255 * mk),
          128 + 63 * tl,
          128 + 100 * sl,
          128 + 127 * tz,
          Wl.u0 + s,
          Wl.v0 + y,
        );
      }
    }
    for (let i = 0; i < nx - 1; i++)
      for (let j = Math.max(j0[i], j0[i + 1]); j < Math.min(j1[i], j1[i + 1]); j++) {
        const a = j * nx + i,
          b = a + 1,
          c2 = a + nx,
          d = c2 + 1;
        if (Math.abs(D[a] - D[d]) < Math.abs(D[b] - D[c2])) O.I.push(id[a], id[b], id[d], id[a], id[d], id[c2]);
        else O.I.push(id[a], id[b], id[c2], id[b], id[d], id[c2]);
      }
    const G = 6;
    for (let i = 0; i + G < nx; i += G)
      for (let j = 0; j + G < rows; j += G) {
        const jj = Math.max(j, j0[i], j0[i + G]),
          jt = Math.min(j + G, j1[i], j1[i + G]);
        if (jt <= jj) continue;
        const a = id[jj * nx + i],
          b = id[jj * nx + i + G],
          c2 = id[jt * nx + i],
          d = id[jt * nx + i + G];
        O.I2.push(a, b, d, a, d, c2);
      }
    covers.push({ Fr, nx, rows, D, j0, j1, Wl });
    //
    const S = c.stones.slice();
    for (let i = 0; i < c.ns; i++) {
      const o = i * 8,
        g = ground(S[o], S[o + 2]),
        [, ry] = site.riverAt(S[o + 2]);
      S[o + 1] = Math.max(Math.min(S[o + 1], g + 12), g + S[o + 3] * 0.1, ry - S[o + 3] * 0.4);
    }
    cragStones(O, S, c.ns, Lt);
  }
}
