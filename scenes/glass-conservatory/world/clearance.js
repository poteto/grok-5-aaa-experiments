export function makeClearance(r) {
  let cells = null;
  const C = 0.1,
    key = (x, y, z) => ((x + 512) << 20) | ((y + 512) << 10) | (z + 512);
  let lastK = -1,
    last = null;
  const mark = (x, y, z) => {
    if (!(Math.abs(x) < 40 && Math.abs(z) < 40 && Math.abs(y) < 40)) return;
    const fx = x / C,
      fy = y / C,
      fz = z / C,
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      iz = Math.floor(fz),
      k = key(ix, iy, iz);
    let a = k === lastK ? last : cells.get(k);
    if (!a) cells.set(k, (a = new Float32Array(24).fill(NaN)));
    lastK = k;
    last = a;
    const o = ((fx - ix > 0.5) | ((fy - iy > 0.5) << 1) | ((fz - iz > 0.5) << 2)) * 3;
    a[o] = x;
    a[o + 1] = y;
    a[o + 2] = z;
  };
  const build = () => {
    cells = new Map();
    const w = new Float32Array(9);
    for (const o of r.objects) {
      if (o.far || o.dynamic || o.layer === 'particle' || o.layer === 'water' || !o.geometry?.position) continue;
      const P = o.geometry.position,
        I = o.geometry.index,
        m = o.instData;
      for (let n = 0; n < o.instCount; n++)
        for (let t = 0, q = n * 16; t < I.length; t += 3) {
          for (let k = 0; k < 3; k++) {
            const v = I[t + k] * 3,
              x = P[v],
              y = P[v + 1],
              z = P[v + 2];
            for (let a = 0; a < 3; a++)
              w[k * 3 + a] = m[q + a * 4] * x + m[q + a * 4 + 1] * y + m[q + a * 4 + 2] * z + m[q + a * 4 + 3];
          }
          mark(w[0], w[1], w[2]);
          const e = Math.max(
            Math.abs(w[3] - w[0]) + Math.abs(w[4] - w[1]) + Math.abs(w[5] - w[2]),
            Math.abs(w[6] - w[0]) + Math.abs(w[7] - w[1]) + Math.abs(w[8] - w[2]),
            Math.abs(w[6] - w[3]) + Math.abs(w[7] - w[4]) + Math.abs(w[8] - w[5]),
          );
          if (e < C) continue;
          const s = Math.min(200, Math.ceil(e / C));
          for (let i = 0; i <= s; i++)
            for (let j = 0; j <= s - i; j++) {
              const a = i / s,
                b = j / s;
              mark(
                w[0] + (w[3] - w[0]) * a + (w[6] - w[0]) * b,
                w[1] + (w[4] - w[1]) * a + (w[7] - w[1]) * b,
                w[2] + (w[5] - w[2]) * a + (w[8] - w[2]) * b,
              );
            }
        }
    }
    for (const P of r.canopyPts || []) for (let i = 0; i < P.length; i += 12) mark(P[i], P[i + 1], P[i + 2]);
    last = null;
  };
  const memo = new Map();
  return (p) => {
    if (!cells) build();
    const mk = p.join();
    if (memo.has(mk)) return memo.get(mk);
    let best = 2;
    const c = [0, 1, 2].map((k) => Math.floor(p[k] / C)),
      R = 20,
      slack = 0.01;
    const cell = (x, y, z) => {
      const a = cells.get(key(c[0] + x, c[1] + y, c[2] + z));
      if (!a) return;
      for (let o = 0; o < 24; o += 3) {
        if (a[o] !== a[o]) continue;
        const d = Math.max(0, Math.hypot(a[o] - p[0], a[o + 1] - p[1], a[o + 2] - p[2]) - slack);
        if (d < best) best = d;
      }
    };
    for (let s = 0; s <= R && (s - 1) * C < best + slack; s++)
      for (let x = -s; x <= s; x++)
        for (let y = -s; y <= s; y++) {
          if (Math.abs(x) === s || Math.abs(y) === s) for (let z = -s; z <= s; z++) cell(x, y, z);
          else {
            cell(x, y, -s);
            cell(x, y, s);
          }
        }
    memo.set(mk, best);
    return best;
  };
}
