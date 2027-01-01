//
//
//
import { rand, clamp, sat, mix, hash, noise } from '../range/rutil.js';
import { ss, boxBlur } from '../range/grid.js';
import * as D from './plan.js';

const N = noise(4242);

export function traceChutes(h, m, c, half) {
  const M = m * m,
    core = new Float32Array(M),
    rim = new Float32Array(M);
  if (D.DRESS.chutes <= 0 || half < 1000) return { core, rim };
  const H = boxBlur(h, m, Math.max(1, Math.round(16 / c)), 1);
  const at = (x, z) => {
    const fx = clamp((x + half) / c - 0.5, 0, m - 1.001),
      fz = clamp((z + half) / c - 0.5, 0, m - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * m + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + m] * (1 - u) + H[k + m + 1] * u) * v;
  };
  const inside = (x, z) => Math.abs(x) < half - 3 * c && Math.abs(z) < half - 3 * c;
  const stamp = (x, z, w, k, seed) => {
    const R = w * 2.3 + c,
      ci = (x + half) / c - 0.5,
      cj = (z + half) / c - 0.5,
      e = Math.ceil(R / c);
    for (let j = Math.max(0, Math.floor(cj - e)); j <= Math.min(m - 1, cj + e); j++)
      for (let i = Math.max(0, Math.floor(ci - e)); i <= Math.min(m - 1, ci + e); i++) {
        const d = (Math.hypot(i - ci, j - cj) * c) / Math.max(w, c * 0.6);
        if (d > 2.3) continue;
        const q = j * m + i,
          a = ss(1.15, 0.7, d) * k,
          b = ss(2.3, 1.0, d) * k;
        if (a > core[q]) core[q] = a;
        if (b > rim[q]) rim[q] = b;
      }
  };
  const G = 190 / Math.sqrt(D.DRESS.chutes),
    e = Math.max(12, c * 1.5),
    step = Math.max(6, c * 0.7);
  const lim = half + 600;
  for (let gj = Math.floor(Math.max(-lim, D.Z0) / G); gj * G < Math.min(lim, D.Z1); gj++)
    for (let gi = Math.floor(-lim / G); gi * G < lim; gi++) {
      if (hash(gi, gj, 71) < 0.3) continue;
      const R = rand(gi * 7919 + gj * 104729 + 5);
      //
      let best = -1,
        bx = 0,
        bz = 0;
      for (let t = 0; t < 6; t++) {
        const x = (gi + R()) * G,
          z = (gj + R()) * G;
        if (!inside(x, z) || Math.hypot(x, z) < 450) continue;
        const y = at(x, z),
          above = y - D.floorY(z),
          cr = D.crest(z, x < D.axisX(z) ? -1 : 1);
        if (above < 110 || above < 0.35 * Math.min(cr, 500)) continue;
        const sl = Math.hypot(at(x + e, z) - at(x - e, z), at(x, z + e) - at(x, z - e)) / (2 * e);
        if (sl < 0.3) continue;
        const r = 50,
          hol = (at(x + r, z) + at(x - r, z) + at(x, z + r) + at(x, z - r)) / 4 - y;
        const sc = hol + 0.05 * above + 10 * sl + 8 * R();
        if (sc > best) {
          best = sc;
          bx = x;
          bz = z;
        }
      }
      if (best < 0) continue;
      const w0 = 13 + 20 * R() ** 1.5,
        maxL = 450 + 600 * R(),
        seed = R() * 100,
        stop = 10 + 50 * R();
      let x = bx,
        z = bz,
        dx = 0,
        dz = 0,
        run = 0,
        fan = 0;
      const path = [];
      while (run < maxL + 150 && inside(x, z)) {
        const gx = (at(x + e, z) - at(x - e, z)) / (2 * e),
          gz = (at(x, z + e) - at(x, z - e)) / (2 * e),
          sl = Math.hypot(gx, gz);
        if (sl < 0.04) break;
        const k = run ? 0.25 : 1;
        dx = mix(dx, -gx / sl, k);
        dz = mix(dz, -gz / sl, k);
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const above = at(x, z) - D.floorY(z);
        if (run > 80 && (sl < 0.22 || above < stop || run > maxL)) fan += step;
        path.push([x, z, run, fan]);
        if (fan > 110 || D.gravelEdge(x, z) < 10) break;
        x += dx * step;
        z += dz * step;
        run += step;
      }
      if (run < 160) continue;
      for (const [px, pz, r, f] of path) {
        const w = w0 * (0.6 + 0.5 * ss(0, 200, r) + 1.3 * ss(0, 110, f)) * (1 + 0.5 * N.n2(r / 60, seed));
        stamp(px, pz, w, ss(0, 60, r) * (1 - ss(run - 70, run, r)), seed);
      }
    }
  return { core, rim };
}
