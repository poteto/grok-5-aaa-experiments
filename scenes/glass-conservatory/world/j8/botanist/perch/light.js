export function skyField(g, cell = 0.03, k = 1.0, reach = 0.24) {
  const P = g.position,
    I = g.index,
    b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const v = P[i + c];
      if (v < b[c]) b[c] = v;
      if (v > b[c + 3]) b[c + 3] = v;
    }
  const o = [b[0] - cell, b[1] - cell, b[2] - cell],
    nx = Math.ceil((b[3] - b[0]) / cell) + 3,
    ny = Math.ceil((b[4] - b[1]) / cell) + 3,
    nz = Math.ceil((b[5] - b[2]) / cell) + 3;
  const D = new Float32Array(nx * ny * nz),
    L = new Float32Array(nx * ny * nz).fill(NaN),
    ic = 1 / cell,
    ia = ic * ic;
  const step = I.length > 90000 ? 6 : 3,
    wk = step / 3;
  for (let t = 0; t < I.length; t += step) {
    const a = I[t] * 3,
      c = I[t + 1] * 3,
      d = I[t + 2] * 3;
    const ux = P[c] - P[a],
      uy = P[c + 1] - P[a + 1],
      uz = P[c + 2] - P[a + 2],
      vx = P[d] - P[a],
      vy = P[d + 1] - P[a + 1],
      vz = P[d + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      ar = 0.5 * Math.sqrt(x * x + y * y + z * z) * ia * wk;
    const m =
        Math.min(4, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) * ic)) || 1,
      w = ar / (m * m);
    for (let i = 0; i < m; i++)
      for (let j = 0; j < m; j++) {
        let s = (i + 0.5) / m,
          r = (j + 0.5) / m;
        if (s + r > 1) {
          s = 1 - s;
          r = 1 - r;
        }
        D[
          (((P[a + 2] + uz * s + vz * r - o[2]) * ic) | 0) * nx * ny +
            (((P[a + 1] + uy * s + vy * r - o[1]) * ic) | 0) * nx +
            (((P[a] + ux * s + vx * r - o[0]) * ic) | 0)
        ] += w;
      }
  }
  const DIRS = [
      [0, 1, 0, 2],
      [0.75, 0.66, 0, 1],
      [-0.75, 0.66, 0, 1],
      [0, 0.66, 0.75, 1],
      [0, 0.66, -0.75, 1],
    ],
    n = Math.ceil(reach / cell);
  return (x, y, z) => {
    let i = ((x - o[0]) * ic) | 0,
      j = ((y - o[1]) * ic) | 0,
      l = ((z - o[2]) * ic) | 0;
    i = i < 0 ? 0 : i >= nx ? nx - 1 : i;
    j = j < 0 ? 0 : j >= ny ? ny - 1 : j;
    l = l < 0 ? 0 : l >= nz ? nz - 1 : l;
    const q = (l * ny + j) * nx + i;
    let v = L[q];
    if (v === v) return v;
    let s = 0;
    for (const d of DIRS) {
      let acc = 0;
      for (let m = 2; m <= n + 1; m++) {
        const a = Math.round(i + d[0] * m),
          bb = Math.round(j + d[1] * m),
          c = Math.round(l + d[2] * m);
        if (a < 0 || c < 0 || a >= nx || bb >= ny || c >= nz) break;
        acc += D[(c * ny + bb) * nx + a];
      }
      s += d[3] * Math.exp(-acc * k);
    }
    return (L[q] = Math.log(Math.max(0.1, s / 6)));
  };
}
