import * as W from '../../../world/sunlayout.js';

export const airOn = (() => {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('t.spd_air');
    return v == null || +v !== 0;
  } catch {
    return true;
  }
})();

const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function fastAir(cell = 0.3, sources = []) {
  const B = W.WORLD_BOUNDS,
    sun = W.SUN_DIR;
  const min = [B.min[0], -0.4, B.min[2]],
    max = [B.max[0], B.max[1] - 1.5, B.max[2]];
  const dims = min.map((v, i) => Math.max(2, Math.ceil((max[i] - min[i]) / cell)));
  const size = dims.map((n) => n * cell);
  const nx = dims[0],
    ny = dims[1],
    nz = dims[2];
  const data = new Uint8Array(nx * ny * nz * 4);
  const shafts = (W.SHAFTS || [])
    .filter((s) => s.beam !== 0)
    .slice(0, 16)
    .map((s) => ({
      ...s,
      R: Math.min(1.0, s.r * 0.9),
      g: 0.4 * (s.beam ?? s.mist ?? (s.r > 1.2 ? 1 : s.r > 1 ? 0.55 : 0.75)),
    }));
  const hit = W.FONT_PTS?.poolHit;
  const plumes = [...(hit ? [{ at: [hit[0], hit[1] + 0.55, hit[2]], r: 1.1, g: 1 }] : []), ...sources];
  for (const s of [...(W.ROOF_LEAKS || W.LEAKS || []), ...(W.SITES || []).filter((s) => s.kind === 'mist')]) {
    const c = s.p || s.center || s.at || s.pos;
    if (Array.isArray(c) && c.length === 3)
      plumes.push({ at: [c[0], 0.5, c[2]], r: (s.r || 1) * 1.4, g: 0.6 * (s.strength ?? 1) });
  }
  const ss = W.ss,
    inside = W.inside;
  const s0 = sun[0],
    s1 = sun[1],
    s2 = sun[2],
    sl = Math.sqrt(s0 * s0 + s1 * s1 + s2 * s2),
    hl = Math.sqrt(s0 * s0 + s2 * s2);
  const cull =
    Math.abs(sl - 1) < 1e-6 &&
    shafts.every((s) => s.R > 0 && s.g >= 0 && Number.isFinite(s.g) && s.at.every(Number.isFinite));
  const Y = new Float64Array(ny),
    YI = new Float64Array(ny),
    YS = new Float64Array(ny),
    YA = new Float64Array(ny),
    YM = new Float64Array(ny);
  for (let j = 0; j < ny; j++) {
    const y = (Y[j] = min[1] + (j + 0.5) * cell);
    YI[j] = Math.max(y, 0.3);
    YS[j] = ss(0, 1, y);
    YA[j] = 0.5 + 0.5 * (1 - Math.min(1, Math.max(0, y / 8)));
    YM[j] = Math.exp(-Math.max(y + 0.2, 0) * 3.2);
  }
  const nS = shafts.length,
    SH = new Float64Array(nS * 5),
    nP = plumes.length,
    PL = new Float64Array(nP * 5);
  let lx = 1e9,
    ly = 1e9,
    lz = 1e9,
    hx = -1e9,
    hy = -1e9,
    hz = -1e9;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = min[0] + (i + 0.5) * cell,
        z = min[2] + (k + 0.5) * cell;
      if (!inside(x, 1.0, z, -0.1) && !inside(x, 0.3, z, -0.1)) continue;
      const side = W.inMain ? !W.inMain(x, z, -0.2) : false;
      const pd = W.poolSD ? W.poolSD(x, z) : 9,
        wet = W.moisture ? W.moisture(x, z) : 0.5;
      const src = Math.min(1.6, 1 - ss(0, 2.2, pd) + (side ? 0.8 : 0.15 + 0.25 * wet));
      const clearAir = 1 - 0.75 * Math.exp(-(((x - 2.6) / 2.6) ** 2 + ((z + 0.6) / 3.2) ** 2));
      const gain = side ? 1.2 : 0.7;
      let ns = 0,
        np = 0;
      for (let q = 0; q < nS; q++) {
        const s = shafts[q],
          qx = x - s.at[0],
          qz = z - s.at[2],
          lim = 1.25 * s.R + 1e-3;
        if (cull) {
          if (hl > 1e-6) {
            if (Math.abs(qx * s2 - qz * s0) / hl > lim) continue;
            if ((qx * s0 + qz * s2) / hl < -lim) continue;
          } else if (qx * qx + qz * qz > lim * lim) continue;
        }
        SH[ns] = qx;
        SH[ns + 1] = s.at[1];
        SH[ns + 2] = qz;
        SH[ns + 3] = s.R;
        SH[ns + 4] = s.g;
        ns += 5;
      }
      for (let q = 0; q < nP; q++) {
        const p = plumes[q],
          ex = (x - p.at[0]) ** 2,
          ez = (z - p.at[2]) ** 2,
          r2 = p.r * p.r;
        if (!((ex + ez) / r2 < 6.001)) continue;
        PL[np] = ex;
        PL[np + 1] = p.at[1];
        PL[np + 2] = ez;
        PL[np + 3] = r2;
        PL[np + 4] = p.g;
        np += 5;
      }
      let j0 = -1,
        j1 = -1;
      for (let j = 0; j < ny; j++) {
        if (!inside(x, YI[j], z, -0.1)) continue;
        const y = Y[j];
        let beam = 0;
        for (let q = 0; q < ns; q += 5) {
          const qx = SH[q],
            qy = y - SH[q + 1],
            qz = SH[q + 2],
            a = qx * s0 + qy * s1 + qz * s2;
          if (a < 0) continue;
          const d = Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - a * a)) / SH[q + 3];
          if (cull && d >= 1.25) continue;
          beam = Math.max(beam, (1 - ss(0.35, 1.25, d)) * ss(0, 1.2, a) * YS[j] * SH[q + 4]);
        }
        beam *= clearAir;
        const air = clearAir * YA[j] * gain,
          mist = src * YM[j];
        let pl = 0;
        for (let q = 0; q < np; q += 5) {
          const e = (PL[q] + ((y - PL[q + 1]) * 0.9) ** 2 + PL[q + 2]) / PL[q + 3];
          if (e < 6) pl += PL[q + 4] * Math.exp(-e);
        }
        const o = ((k * ny + j) * nx + i) * 4;
        data[o] = b8(air / 2.5);
        data[o + 1] = b8(mist / 1.6);
        data[o + 2] = b8(beam);
        data[o + 3] = b8(pl);
        if (j0 < 0) j0 = j;
        j1 = j;
      }
      if (j0 >= 0) {
        lx = Math.min(lx, x);
        hx = Math.max(hx, x);
        lz = Math.min(lz, z);
        hz = Math.max(hz, z);
        ly = Math.min(ly, Y[j0]);
        hy = Math.max(hy, Y[j1]);
      }
    }
  let lo = [lx, ly, lz],
    hi = [hx, hy, hz];
  if (lo[0] > hi[0]) {
    lo = min.slice();
    hi = max.slice();
  }
  return { min, size, dims, data, lo: lo.map((v) => v - cell), hi: hi.map((v) => v + cell) };
}

export function spdStamp(...fns) {
  const s = fns
    .join('')
    .replace(/spdKept\(\d+/g, 'spdKept(')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+/g, '');
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
let spdSame;
export const spdKept = (want, ...fns) => (spdSame ??= spdStamp(...fns) === want);
