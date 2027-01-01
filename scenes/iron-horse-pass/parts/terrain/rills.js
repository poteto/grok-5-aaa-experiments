//
//
//
//
//

//
export function makeRills(runs, riv, rand, zMin, zMax, old) {
  const small = runs.filter((g) => !g.fall && g.z > zMin && g.z1 < zMax);
  const falls = runs.filter((g) => g.fall && g.z1 < (small[0]?.z ?? -1e9));
  if (small.length < 3) return null;
  const z0 = Math.round(Math.max(small[0].z - 14, (falls.at(-1)?.z1 ?? -1e9) + 8)),
    z1 = Math.round(zMax);
  const y0 = riv(z0, 1),
    y1 = riv(z1, 1),
    tot = y0 - y1,
    len = z1 - z0,
    R = rand(2611);
  //
  const inv = [],
    NI = 4000;
  let zz = z0;
  const yi = (i) => y0 - (tot * i) / NI;
  for (let i = 0; i <= NI; i++) {
    const y = Math.max(y1 + 1e-4, Math.min(y0 - 1e-4, yi(i)));
    while (zz < z1 && riv(zz, 1) > y) zz += 0.05;
    inv.push(zz);
  }
  inv[0] = z0;
  inv[NI] = z1;
  const toZ = (frac) => {
    const f = Math.min(NI - 1e-6, Math.max(0, frac * NI)),
      i = f | 0;
    return inv[i] + (inv[i + 1] - inv[i]) * (f - i);
  };
  //
  const DZ = [
    [0.07, 1.0, 4],
    [0.16, 0.5, -3],
    [0.19, 0.7, 5],
    [0.36, 1.5, -6],
    [0.47, 0.6, 5],
    [0.515, 0.4, -4],
    [0.64, 1.1, 7],
    [0.735, 1.0, -4],
    [0.79, 0.8, 4],
    [0.875, 1.1, -4],
    [0.93, 0.8, 3],
    [1.0, 1.2, -3],
  ];
  const D = DZ.map(([t, w, s], i) => ({
    z: z0 + 4 + (len - 12) * t,
    w: w * (0.85 + 0.3 * R()),
    s,
    side: [1, -1, -1, 1, -1, 1, 1, -1, 1, -1, 1, -1][i],
    near: t > 0.7,
    bow: (R() - 0.5) * 6,
    ph: R() * 6,
    cut: R() * 1.2 - 0.6,
  }));
  const NQ = 65,
    HW = 6.5,
    QE = 1.6,
    st = 0.25,
    NZ = Math.round(len / st) + 1,
    T = new Float32Array(NQ * NZ);
  for (let c = 0; c < NQ; c++) {
    const q = -QE + (2 * QE * c) / (NQ - 1),
      qc = Math.max(-1.15, Math.min(1.15, q));
    const cols = D.map((d) => {
      const strong = 1 / (1 + Math.exp(-3.5 * d.side * (qc - 0.3 * d.cut)));
      const e = (qc - d.cut) / 0.3;
      const at = d.z + d.s * qc + d.bow * qc * qc + 1.5 * Math.exp(-e * e) + 0.6 * Math.sin(qc * 4 + d.ph);
      return {
        at: Math.max(z0 + 2, Math.min(z1 - 6, at)),
        w: d.w * (d.near ? 0.7 + 0.7 * strong : 0.35 + 1.1 * strong),
        run: d.near ? 1.1 + 2.2 * (1 - strong) : 1.3 + 9 * (1 - strong),
      };
    });
    const gl = 0.22; //
    const sum = cols.reduce((a, d) => a + d.w, 0);
    for (let i = 0; i < NZ; i++) {
      const z = z0 + i * st;
      let f = gl * (i / (NZ - 1));
      for (const d of cols) {
        const r = Math.min(d.run, z1 - d.at),
          t = Math.min(1, Math.max(0, (z - d.at) / r));
        f += (((1 - gl) * d.w) / sum) * (t * t * (3 - 2 * t));
      }
      //
      const zw = toZ(f);
      let dev = riv(z, 1) - riv(zw, 1);
      let v = zw;
      if (Math.abs(dev) > 0) {
        const lim = dev + 0.3 < -0.8 ? Math.max(dev, -1.8) : dev > 1.0 ? 1.0 : dev;
        v = toZ((y0 - (riv(z, 1) - lim)) / tot);
      }
      T[c * NZ + i] = i ? Math.max(v, T[c * NZ + i - 1]) : v;
    }
    //
    for (let i = 0; i < NZ; i++) {
      const z = z0 + i * st,
        w = Math.min(1, (z - z0) / 8, (z1 - z) / 3),
        k = w * w * (3 - 2 * w),
        o = c * NZ + i;
      const v = (1 - k) * old(z, q * HW) + k * T[o];
      T[o] = i ? Math.max(v, T[o - 1]) : v;
    }
  }
  const at = (z, dx) => {
    const fq = Math.min(NQ - 1.001, Math.max(0, ((dx / HW + QE) / (2 * QE)) * (NQ - 1))),
      cq = fq | 0,
      u = fq - cq;
    const fz = Math.min(NZ - 1.001, Math.max(0, (z - z0) / st)),
      i = fz | 0,
      v = fz - i,
      a = cq * NZ + i,
      b = a + NZ;
    return (T[a] * (1 - v) + T[a + 1] * v) * (1 - u) + (T[b] * (1 - v) + T[b + 1] * v) * u;
  };
  return { z0, z1, at, drops: D };
}
