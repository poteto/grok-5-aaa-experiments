import * as W from '../../world/sunlayout.js';
const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function quickAir(cell = 0.3, sources = []) {
  const B = W.WORLD_BOUNDS,
    sun = W.SUN_DIR,
    U = W.SUN_U,
    V = W.SUN_V,
    ss = W.ss,
    inside = W.inside;
  const min = [B.min[0], -0.4, B.min[2]],
    max = [B.max[0], B.max[1] - 1.5, B.max[2]];
  const dims = min.map((v, i) => Math.max(2, Math.ceil((max[i] - min[i]) / cell)));
  const size = dims.map((n) => n * cell),
    [nx, ny, nz] = dims;
  const data = new Uint8Array(nx * ny * nz * 4);
  const shafts = (W.OPENINGS || [])
    .filter((s) => s.beam > 0)
    .map((o) => {
      const n = o.cols || 1,
        C = [];
      if (n >= 2)
        for (let i = 0; i < n; i++) {
          const h1 = Math.sin(o.at[0] * 12.9 + o.at[2] * 7.1 + i * 3.7) * 0.5 + 0.5,
            h2 = Math.sin(o.at[2] * 5.3 + i * 9.1) * 0.5 + 0.5;
          const cu = (((i + 0.5) / n) * 2 - 1) * 0.8 + (h1 - 0.5) * 0.3,
            cv = (h2 - 0.5) * 0.8,
            rad = (0.22 + 0.2 * h1) / Math.max(o.w, 0.6);
          C.push(cu, cv, rad, (rad * 2.2 * o.w) / o.h, 0.6 + 0.9 * h2);
        }
      const R = n >= 2 ? 1.3 * Math.max(o.w, o.h) + 0.01 : Math.max(o.h, Math.max(o.w, 0.3) / 0.8) + 0.01;
      return { o, n, C: Float64Array.from(C), R };
    });
  const hit = W.FONT_PTS?.poolHit;
  const plumes = [...(hit ? [{ at: [hit[0], hit[1] + 0.55, hit[2]], r: 1.1, g: 1 }] : []), ...sources];
  for (const s of [...(W.ROOF_LEAKS || W.LEAKS || []), ...(W.SITES || []).filter((s) => s.kind === 'mist')]) {
    const c = s.p || s.center || s.at || s.pos;
    if (Array.isArray(c) && c.length === 3)
      plumes.push({ at: [c[0], 0.5, c[2]], r: (s.r || 1) * 1.4, g: 0.6 * (s.strength ?? 1) });
  }
  const Y = new Float64Array(ny),
    YS = new Float64Array(ny),
    YM = new Float64Array(ny),
    A0 = new Uint8Array(ny),
    A1 = new Uint8Array(ny);
  for (let j = 0; j < ny; j++) {
    const y = (Y[j] = min[1] + (j + 0.5) * cell),
      a = 0.5 + 0.5 * (1 - Math.min(1, Math.max(0, y / 8)));
    YS[j] = ss(-0.2, 0.6, y);
    YM[j] = Math.exp(-Math.max(y + 0.2, 0) * 3.2);
    A0[j] = b8((a * 0.7) / 2.5);
    A1[j] = b8((a * 0.6) / 2.5);
  }
  const nP = plumes.length,
    PL = new Float64Array(nP * 5),
    S = [],
    SU = new Float64Array(shafts.length);
  let lx = 1e9,
    ly = 1e9,
    lz = 1e9,
    hx = -1e9,
    hy = -1e9,
    hz = -1e9;
  const ylo = Y[0],
    yhi = Y[ny - 1];
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = min[0] + (i + 0.5) * cell,
        z = min[2] + (k + 0.5) * cell;
      const roof = W.inMain(x, z, -0.1)
          ? (W.FRAME.roof3 ? W.FRAME.roof3(x, z) : W.mainRoof(x)) - -0.1
          : W.inWing(x, z, -0.1)
            ? W.wingRoof(x) - -0.1
            : NaN,
        flat = roof === roof;
      if (flat ? !(1.0 < roof) : !inside(x, 1.0, z, -0.1) && !inside(x, 0.3, z, -0.1)) continue;
      const side = W.inMain ? !W.inMain(x, z, -0.2) : false;
      const pd = W.poolSD ? W.poolSD(x, z) : 9,
        wet = W.moisture ? W.moisture(x, z) : 0.5;
      const src = Math.min(1.6, 1 - ss(0, 2.2, pd) + (side ? 0.8 : 0.15 + 0.25 * wet));
      const cu0 = x * U[0] + z * U[2],
        cv0 = x * V[0] + z * V[2];
      let ns = 0,
        np = 0;
      for (const s of shafts) {
        const u = cu0 - s.o.u0;
        if (Math.abs(u) > s.R) continue;
        const v0 = cv0 + ylo * V[1] - s.o.v0,
          v1 = cv0 + yhi * V[1] - s.o.v0;
        if (Math.min(v0, v1) > s.R || Math.max(v0, v1) < -s.R) continue;
        S[ns] = s;
        SU[ns] = u;
        ns++;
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
      const AIR = side ? A1 : A0;
      let j0 = -1,
        j1 = -1;
      for (let j = 0; j < ny; j++) {
        const y = Y[j];
        if (flat) {
          if (!((y > 0.3 ? y : 0.3) < roof)) break;
        } else if (!inside(x, y > 0.3 ? y : 0.3, z, -0.1)) continue;
        let beam = 0;
        if (ns) {
          const ta = x * sun[0] + y * sun[1] + z * sun[2],
            vv = x * V[0] + y * V[1] + z * V[2];
          for (let q = 0; q < ns; q++) {
            const s = S[q],
              o = s.o,
              a = ta - o.t0;
            if (a < -0.5) continue;
            const u = SU[q],
              v = vv - o.v0,
              ua = u * o.c + v * o.s,
              b = (v * o.c - u * o.s) / o.h;
            let kk;
            if (s.n < 2) {
              if (b > 1.0 || b < -1.0) continue;
              const e = Math.hypot(ua, 0) / Math.max(o.w, 0.3),
                g = Math.hypot(e * 0.8, b);
              kk = g > 1.0 ? 0 : Math.min(1, (1.0 - g) * 2.5);
            } else {
              const aa = ua / o.w;
              if (aa > 1.3 || aa < -1.3 || b > 1.3 || b < -1.3) continue;
              const qq = Math.hypot(aa, b);
              if (qq > 1.3) continue;
              let m = 0;
              const C = s.C;
              for (let c = 0; c < C.length; c += 5) {
                const du = (aa - C[c]) / C[c + 2],
                  dv = (b - C[c + 1]) / C[c + 3];
                m = Math.max(m, Math.exp(-(du * du + dv * dv)) * C[c + 4]);
              }
              kk = m + 0.25 * Math.max(0, 1 - qq);
            }
            if (kk < 0.01) continue;
            beam = Math.max(
              beam,
              kk * (side ? 0.6 + 0.4 * ss(0, 1, a) : 0.15 + 0.85 * ss(0.5, 3, a)) * YS[j] * 0.5 * o.beam,
            );
          }
        }
        let pl = 0;
        for (let q = 0; q < np; q += 5) {
          const e = (PL[q] + ((y - PL[q + 1]) * 0.9) ** 2 + PL[q + 2]) / PL[q + 3];
          if (e < 6) pl += PL[q + 4] * Math.exp(-e);
        }
        const o = ((k * ny + j) * nx + i) * 4;
        data[o] = AIR[j];
        data[o + 1] = b8((src * YM[j]) / 1.6);
        data[o + 2] = beam ? b8(beam) : 0;
        data[o + 3] = pl ? b8(pl) : 0;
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
