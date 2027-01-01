function pyramid(nx, nz, lo, hi) {
  const levels = [{ nx, nz, lo, hi }];
  while (nx > 1 || nz > 1) {
    const mx = Math.ceil(nx / 2),
      mz = Math.ceil(nz / 2);
    const l2 = new Float32Array(mx * mz).fill(Infinity),
      h2 = new Float32Array(mx * mz).fill(-Infinity);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = (j >> 1) * mx + (i >> 1),
          s = j * nx + i;
        if (lo[s] < l2[k]) l2[k] = lo[s];
        if (hi[s] > h2[k]) h2[k] = hi[s];
      }
    nx = mx;
    nz = mz;
    lo = l2;
    hi = h2;
    levels.push({ nx, nz, lo, hi });
  }
  return levels;
}
function query(P, i0, i1, j0, j1, out) {
  const n = P[0];
  i0 = Math.min(n.nx - 1, Math.max(0, i0));
  i1 = Math.min(n.nx - 1, Math.max(0, i1));
  j0 = Math.min(n.nz - 1, Math.max(0, j0));
  j1 = Math.min(n.nz - 1, Math.max(0, j1));
  let l = 0;
  while (l < P.length - 1 && Math.max(i1 - i0, j1 - j0) >> l > 3) l++;
  const L = P[l];
  for (let j = j0 >> l; j <= j1 >> l; j++)
    for (let i = i0 >> l; i <= i1 >> l; i++) {
      const k = j * L.nx + i;
      if (L.lo[k] < out[0]) out[0] = L.lo[k];
      if (L.hi[k] > out[1]) out[1] = L.hi[k];
    }
}

export function buildFloorBounds(F, outer, oMinX, oMinZ, OC, ON) {
  const m = 4,
    C = F.cell * m,
    fx = (F.nx - 1) / m,
    fz = (F.nz - 1) / m;
  const lo = new Float32Array(fx * fz).fill(Infinity),
    hi = new Float32Array(fx * fz).fill(-Infinity);
  for (let j = 0; j < fz; j++)
    for (let i = 0; i < fx; i++) {
      let a = Infinity,
        b = -Infinity;
      for (let v = 0; v <= m; v++)
        for (let u = 0; u <= m; u++) {
          const h = F.height[(j * m + v) * F.nx + i * m + u];
          if (h < a) a = h;
          if (h > b) b = h;
        }
      lo[j * fx + i] = a;
      hi[j * fx + i] = b;
    }
  const olo = new Float32Array(ON * ON),
    ohi = new Float32Array(ON * ON);
  for (let j = 0; j < ON; j++)
    for (let i = 0; i < ON; i++) {
      const k = j * ON + i,
        k1 = i < ON - 1 ? 1 : 0,
        k2 = j < ON - 1 ? ON : 0;
      const a = outer[k * 4],
        b = outer[(k + k1) * 4],
        c = outer[(k + k2) * 4],
        d = outer[(k + k1 + k2) * 4];
      olo[k] = Math.min(a, b, c, d);
      ohi[k] = Math.max(a, b, c, d);
    }
  const PF = pyramid(fx, fz, lo, hi),
    PO = pyramid(ON, ON, olo, ohi);
  const out = [0, 0];
  return (x0, x1, z0, z1, pad) => {
    x0 -= pad;
    x1 += pad;
    z0 -= pad;
    z1 += pad;
    out[0] = Infinity;
    out[1] = -Infinity;
    if (x1 >= F.minX && x0 <= F.maxX && z1 >= F.minZ && z0 <= F.maxZ)
      query(
        PF,
        Math.floor((x0 - F.minX) / C),
        Math.floor((x1 - F.minX) / C),
        Math.floor((z0 - F.minZ) / C),
        Math.floor((z1 - F.minZ) / C),
        out,
      );
    if (x0 < F.minX + 4 || x1 > F.maxX - 4 || z0 < F.minZ + 4 || z1 > F.maxZ - 4)
      query(
        PO,
        Math.floor((x0 - oMinX) / OC),
        Math.floor((x1 - oMinX) / OC),
        Math.floor((z0 - oMinZ) / OC),
        Math.floor((z1 - oMinZ) / OC),
        out,
      );
    return out;
  };
}
