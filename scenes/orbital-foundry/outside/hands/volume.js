//

/* 
                                                                                                         
                                                                                            
 */
export function depthGrid(B, to, lo, hi, h, own) {
  const [X, Y, Z, O] = to,
    S = B.S,
    hit = { d: 0, x: 0, y: 0, z: 0, t: -1 };
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1,
    ny = Math.ceil((hi[1] - lo[1]) / h) + 1,
    nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const D = new Float32Array(nx * ny * nz);
  let any = false;
  for (let k = 0, q = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, q++) {
        const x = lo[0] + i * h,
          y = lo[1] + j * h,
          z = lo[2] + k * h;
        const a = O[0] + X[0] * x + Y[0] * y + Z[0] * z,
          b = O[1] + X[1] * x + Y[1] * y + Z[1] * z,
          c = O[2] + X[2] * x + Y[2] * y + Z[2] * z;
        if (!S.inside(a, b, c)) continue;
        const r = S.near(a, b, c, 0.04, hit, 0);
        if (own && !own(a, b, c, r.t)) continue;
        D[q] = r.t < 0 ? 0.04 : r.d;
        any = true;
      }
  if (!any) return null;
  const nxy = nx * ny,
    ih = 1 / h;
  const at = (x, y, z) => {
    const fx = (x - lo[0]) * ih,
      fy = (y - lo[1]) * ih,
      fz = (z - lo[2]) * ih;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx - 1 || fy >= ny - 1 || fz >= nz - 1) return 0;
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k,
      q = i + j * nx + k * nxy,
      r = q + nxy;
    const a = D[q] + (D[q + 1] - D[q]) * u,
      b = D[q + nx] + (D[q + nx + 1] - D[q + nx]) * u,
      c = D[r] + (D[r + 1] - D[r]) * u,
      d = D[r + nx] + (D[r + nx + 1] - D[r + nx]) * u;
    const e = a + (b - a) * v;
    return e + (c + (d - c) * v - e) * w;
  };
  const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2),
    r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  return { at, c, r };
}

/*                                                                                                */
export function intoGrid(G, F, C, allow, acc, stride = 1) {
  const [X, Y, Z, O] = F,
    cx = O[0] + X[0] * G.c[0] + Y[0] * G.c[1] + Z[0] * G.c[2],
    cy = O[1] + X[1] * G.c[0] + Y[1] * G.c[1] + Z[1] * G.c[2],
    cz = O[2] + X[2] * G.c[0] + Y[2] * G.c[1] + Z[2] * G.c[2];
  const { pts, st, c, n } = C;
  for (let j = 0; j < n; j++) {
    const dx = c[j * 4] - cx,
      dy = c[j * 4 + 1] - cy,
      dz = c[j * 4 + 2] - cz,
      r = c[j * 4 + 3] + G.r;
    if (dx * dx + dy * dy + dz * dz > r * r) continue;
    for (let i = st[j] * 3, e = st[j + 1] * 3; i < e; i += 3 * stride) {
      const x = pts[i] - O[0],
        y = pts[i + 1] - O[1],
        z = pts[i + 2] - O[2];
      const d =
        G.at(X[0] * x + X[1] * y + X[2] * z, Y[0] * x + Y[1] * y + Y[2] * z, Z[0] * x + Z[1] * y + Z[2] * z) - allow;
      if (d > 0) {
        const v = d * 1000;
        acc.pen += v * v;
        if (v > acc.deep) acc.deep = v;
      }
    }
  }
  return acc;
}
