export function decodePlanting(buf) {
  const u = new Uint8Array(buf),
    hl = new DataView(u.buffer, u.byteOffset, 4).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl))),
    D = u.subarray(4 + hl);
  const grids = head.grids.map((g) => {
    const n = g.w * g.h;
    return {
      ...g,
      x1: g.x0 + g.w * g.cell,
      z1: g.z0 + g.h * g.cell,
      c: D.subarray(g.off, g.off + n),
      s: D.subarray(g.off + n, g.off + 2 * n),
      d: D.subarray(g.off + 2 * n, g.off + 3 * n),
    };
  });
  const find = (x, z) => {
    for (let i = 0; i < grids.length; i++) {
      const g = grids[i];
      if (x >= g.x0 && z >= g.z0 && x < g.x1 && z < g.z1) return g;
    }
    return null;
  };
  const at = (x, z) => {
    const g = find(x, z);
    return g ? g.c[(((z - g.z0) / g.cell) | 0) * g.w + (((x - g.x0) / g.cell) | 0)] / 255 : 0;
  };
  function raster(x0, z0, size, n, base, skip, j0 = 0, j1 = n) {
    const cell = size / n,
      N2 = n * (j1 - j0),
      C = new Float32Array(N2),
      S = new Float32Array(N2),
      Dr = new Float32Array(N2);
    const findIn = (G, x) => {
      for (let i = 0; i < G.length; i++) {
        const g = G[i];
        if (x >= g.x0 && x < g.x1) return g;
      }
      return null;
    };
    for (let j = j0; j < j1; j++) {
      const z = z0 + (j + 0.5) * cell,
        G = grids.filter((g) => z >= g.z0 && z < g.z1);
      if (!G.length) continue;
      for (let i = 0; i < n; i++) {
        const k = (j - j0) * n + i;
        if (base[k] < -1) continue;
        const x = x0 + (i + 0.5) * cell,
          g = findIn(G, x);
        if (!g) continue;
        let fx = (x - g.x0) / g.cell - 0.5,
          fz = (z - g.z0) / g.cell - 0.5;
        fx = fx < 0 ? 0 : fx > g.w - 1.001 ? g.w - 1.001 : fx;
        fz = fz < 0 ? 0 : fz > g.h - 1.001 ? g.h - 1.001 : fz;
        const a = fx | 0,
          b = fz | 0,
          q = b * g.w + a,
          s = g.w,
          B = g.s;
        if (!(B[q] | B[q + 1] | B[q + s] | B[q + s + 1])) continue;
        if (skip && skip(x, z)) continue;
        const u = fx - a,
          v = fz - b,
          w0 = ((1 - u) * (1 - v)) / 255,
          w1 = (u * (1 - v)) / 255,
          w2 = ((1 - u) * v) / 255,
          w3 = (u * v) / 255,
          A = g.c,
          E = g.d;
        C[k] = A[q] * w0 + A[q + 1] * w1 + A[q + s] * w2 + A[q + s + 1] * w3;
        S[k] = B[q] * w0 + B[q + 1] * w1 + B[q + s] * w2 + B[q + s + 1] * w3;
        Dr[k] = E[q] * w0 + E[q + 1] * w1 + E[q + s] * w2 + E[q + s + 1] * w3;
      }
    }
    return { C, S, D: Dr };
  }
  return { version: head.version, at, raster, buf, shrubs: head.shrubs };
}
