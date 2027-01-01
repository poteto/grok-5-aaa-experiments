const REACH = 0.3,
  W = 12;

export function seatField({ S, start }) {
  const n = start.length - 1;
  if (!n) return () => REACH;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i < n; i++) {
    const o = start[i],
      e = S[o + 11] + REACH;
    x0 = Math.min(x0, S[o + 8] - e);
    x1 = Math.max(x1, S[o + 8] + e);
    y0 = Math.min(y0, S[o + 9] - e);
    y1 = Math.max(y1, S[o + 9] + e);
    z0 = Math.min(z0, S[o + 10] - e);
    z1 = Math.max(z1, S[o + 10] + e);
  }
  const nx = Math.floor(x1 - x0) + 1,
    ny = Math.floor(y1 - y0) + 1,
    nz = Math.floor(z1 - z0) + 1,
    nc = nx * ny * nz;
  const head = new Int32Array(nc + 1);
  const each = (fn) => {
    for (let i = 0; i < n; i++) {
      const o = start[i],
        e = S[o + 11] + REACH,
        x = S[o + 8] - x0,
        y = S[o + 9] - y0,
        z = S[o + 10] - z0;
      for (let k = Math.floor(z - e); k <= Math.floor(z + e); k++)
        for (let j = Math.floor(y - e); j <= Math.floor(y + e); j++)
          for (let q = Math.floor(x - e), q1 = Math.floor(x + e); q <= q1; q++) fn((k * ny + j) * nx + q, i);
    }
  };
  each((c) => head[c + 1]++);
  for (let c = 0; c < nc; c++) head[c + 1] += head[c];
  const list = new Int32Array(head[nc]),
    fill = head.slice(0, nc);
  each((c, i) => {
    list[fill[c]++] = i;
  });
  return (x, y, z) => {
    const fx = x - x0,
      fy = y - y0,
      fz = z - z0;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= nx || fy >= ny || fz >= nz) return REACH;
    const c = ((fz | 0) * ny + (fy | 0)) * nx + (fx | 0);
    let best = REACH;
    for (let q = head[c]; q < head[c + 1]; q++) {
      const i = list[q],
        o = start[i],
        ax = S[o + 5],
        ay = S[o + 6],
        az = S[o + 7];
      const dx = x - S[o + 8],
        dy = y - S[o + 9],
        dz = z - S[o + 10],
        lim = S[o + 11] + best;
      if (dx * dx + dy * dy + dz * dz >= lim * lim) continue;
      for (let s = o, e = start[i + 1]; s < e; s += W) {
        const ex = x - S[s],
          ey = y - S[s + 1],
          ez = z - S[s + 2];
        const h = ex * ax + ey * ay + ez * az,
          dh = Math.abs(h) - S[s + 3];
        if (dh >= best) continue;
        const dr = Math.sqrt(Math.max(0, ex * ex + ey * ey + ez * ez - h * h)) - S[s + 4];
        const d = dr > 0 && dh > 0 ? Math.sqrt(dr * dr + dh * dh) : dr > dh ? dr : dh;
        if (d < best) best = d;
      }
    }
    return best;
  };
}
