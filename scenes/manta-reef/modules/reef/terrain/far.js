import * as L from '../../../scene/layout.js';
import { makeNoise } from '../../../engine/rng.js';
import { baseSandHeight } from '../lib/sandfield.js';
import { REGION, sstep, mix, hash3, u01, glook, sat } from './common.js';
import { VF } from './volume.js';

export function makeFar(P) {
  const nz = makeNoise(P.seed + 404);
  const outD = (x, z) =>
    Math.hypot(Math.max(REGION.minX - x, 0, x - REGION.maxX), Math.max(REGION.minZ - z, 0, z - REGION.maxZ));
  const mounds = (x, z, sp, s) => {
    const ci = Math.floor(x / sp),
      cj = Math.floor(z / sp);
    let m = -1;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const hh = hash3(ci + a, cj + b, s, P.seed);
        const cx = (ci + a + u01(hh)) * sp,
          cz = (cj + b + u01(hash3(hh, 1, 0, 0))) * sp;
        const r = sp * (0.35 + 0.45 * u01(hash3(hh, 2, 0, 0)));
        const d = Math.hypot(x - cx, z - cz) / r;
        if (d < 1) m = Math.max(m, Math.sqrt(1 - d * d) * r * 0.6);
      }
    return Math.max(m, 0);
  };
  const height = (x, z) => {
    const d = outD(x, z),
      s = baseSandHeight(L, x, z);
    const edge = glook(P.edgeH, x, z);
    if (d <= 0) return edge;
    let h = L.macroHeight(x, z);
    const rise = h - s;
    const patch = nz.fbm(x * 0.035, 1.7, z * 0.035, 3);
    const keep = (1 - sstep(25, 90, d + patch * 60)) * sstep(-0.25, 0.1, patch + 0.25 * (1 - sstep(0, 30, d)));
    const relief = mounds(x, z, 5, 1) * 0.9 + mounds(x, z, 2.2, 2) * 0.7 - 1.0;
    h = mix(s - 1.5, h + relief, keep * sstep(0, 1.5, rise));
    return mix(edge, h, sstep(0, 6, d));
  };
  return { height, outD };
}

export function buildFar(P, far) {
  const axis = (lo, hi) => {
    const a = [];
    let x = lo,
      s = 0.8;
    while (x > lo - 110) {
      x -= s;
      s = Math.min(s * 1.08, 8);
      a.push(x);
    }
    a.reverse();
    for (let v = lo; v < hi - 0.01; v += 1.2) a.push(v);
    a.push(hi);
    x = hi;
    s = 0.8;
    while (x < hi + 110) {
      x += s;
      s = Math.min(s * 1.08, 8);
      a.push(x);
    }
    return a;
  };
  const xs = axis(REGION.minX, REGION.maxX),
    zs = axis(REGION.minZ, REGION.maxZ);
  const nx = xs.length,
    nz = zs.length;
  const V = new Float32Array(nx * nz * VF),
    H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = xs[i],
        z = zs[j];
      const inside =
        x > REGION.minX + 0.01 && x < REGION.maxX - 0.01 && z > REGION.minZ + 0.01 && z < REGION.maxZ - 0.01;
      H[j * nx + i] = inside ? glook(P.edgeH, x, z) - 0.6 : far.height(x, z);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        o = k * VF;
      const i0 = Math.max(0, i - 1),
        i1 = Math.min(nx - 1, i + 1),
        j0 = Math.max(0, j - 1),
        j1 = Math.min(nz - 1, j + 1);
      const gx = (H[j * nx + i1] - H[j * nx + i0]) / (xs[i1] - xs[i0]),
        gz = (H[j1 * nx + i] - H[j0 * nx + i]) / (zs[j1] - zs[j0]);
      const l = Math.hypot(gx, 1, gz);
      const avg = (H[j * nx + i1] + H[j * nx + i0] + H[j1 * nx + i] + H[j0 * nx + i]) / 4;
      const cav = sat((avg - H[k]) * 1.2);
      V.set(
        [
          xs[i],
          H[k],
          zs[j],
          -gx / l,
          1 / l,
          -gz / l,
          1 - cav * 0.6,
          0.9 - cav * 0.5,
          cav,
          1 + (hash3(i >> 1, j >> 1, 9, 1) % 198),
          0,
          H[k] - baseSandHeight(L, xs[i], zs[j]),
        ],
        o,
      );
    }
  const I = [];
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2,
        cz = (zs[j] + zs[j + 1]) / 2;
      const inset = Math.min(cx - REGION.minX, REGION.maxX - cx, cz - REGION.minZ, REGION.maxZ - cz);
      if (inset > 1.3) continue;
      const a = j * nx + i,
        b = a + 1,
        c = a + nx + 1,
        d = a + nx;
      if ([a, b, c, d].every((q) => V[q * VF + 11] < -0.6)) continue;
      I.push(a, d, c, a, c, b);
    }
  return { V, I: Uint32Array.from(I), nv: nx * nz };
}
