export const ROUTE = { inner: 0.6, outer: 2.0, cell: 0.15 };
export const CELLS = 16384,
  STORE = 2 + CELLS / 4;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function routeGrid(C, over = {}) {
  const K = { ...ROUTE, ...over },
    T0 = performance.now(),
    tile = C.cell * 32,
    pts = [];
  for (let tj = 0; tj < C.tnz; tj++)
    for (let ti = 0; ti < C.tnx; ti++) {
      const s = C.seek(tj * C.tnx + ti, 1e4);
      if (!s) continue;
      const o = s[1] * 1024;
      let n = 0;
      for (let q = 0; q < 1024; q += 3) if ((C.data[o + q] << 16) >> 16 < -400) n++;
      if (n >= 6) pts.push([C.x0 + (ti + 0.5) * tile, C.z0 + (tj + 0.5) * tile]);
    }
  if (!pts.length) return null;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const [x, z] of pts) {
    x0 = Math.min(x0, x);
    z0 = Math.min(z0, z);
    x1 = Math.max(x1, x);
    z1 = Math.max(z1, z);
  }
  const M = K.outer + 0.3;
  x0 -= M;
  z0 -= M;
  x1 += M;
  z1 += M;
  let cs = K.cell,
    nx,
    nz;
  for (;;) {
    nx = Math.ceil((x1 - x0) / cs) + 1;
    nz = Math.ceil((z1 - z0) / cs) + 1;
    if (nx * nz <= CELLS) break;
    cs *= 1.1;
  }
  const D = new Float32Array(nx * nz).fill(1e9),
    R = Math.ceil(K.outer / cs);
  for (const [x, z] of pts) {
    const ci = Math.round((x - x0) / cs),
      cj = Math.round((z - z0) / cs);
    for (let j = Math.max(0, cj - R); j <= Math.min(nz - 1, cj + R); j++)
      for (let i = Math.max(0, ci - R); i <= Math.min(nx - 1, ci + R); i++) {
        const ex = x0 + i * cs - x,
          ez = z0 + j * cs - z,
          d = ex * ex + ez * ez,
          k = j * nx + i;
        if (d < D[k]) D[k] = d;
      }
  }
  const data = new Float32Array(STORE * 4);
  data.set([x0, z0, 1 / cs, nx, nz, 1, 0, 0]);
  let area = 0;
  for (let k = 0; k < D.length; k++) {
    const m = 1 - ss(K.inner, K.outer, Math.sqrt(D[k]));
    data[8 + k] = m;
    area += m;
  }
  return { data, stats: { tiles: pts.length, m2: Math.round(area * cs * cs), ms: Math.round(performance.now() - T0) } };
}
