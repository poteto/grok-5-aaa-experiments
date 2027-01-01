export const HEM = { cells: 96, step: 2, from: -96 };

export function hemTable(thread, C) {
  if (!thread || !thread.length) return null;
  const { cells, step, from } = HEM;
  const sides = [[], [], [], []];
  for (const s of thread) {
    const P = s.pts;
    if (!P || P.length < 3) continue;
    let i0 = 0,
      i1 = P.length - 1;
    const up = (i) => P[i][2] + s.r * 0.7;
    while (i0 < i1 && up(i0 + 1) < 0) i0++;
    while (i1 > i0 && up(i1 - 1) < 0) i1--;
    if (i1 - i0 < 2) continue;
    const cut = (a, b) => {
      const t = Math.min(1, Math.max(0, -up(a) / Math.max(up(b) - up(a), 1e-4)));
      return [P[a][0] + (P[b][0] - P[a][0]) * t, P[a][1] + (P[b][1] - P[a][1]) * t];
    };
    const a = cut(i0, i0 + 1),
      b = cut(i1, i1 - 1);
    const x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2,
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = Math.hypot(dx, dz);
    if (l < 0.3) continue;
    const vert = Math.abs(x) / C.w > Math.abs(z) / C.d;
    const k = vert ? (x > 0 ? 0 : 1) : z > 0 ? 2 : 3;
    sides[k].push({ x, z, an: Math.atan2(dz, dx), hl: l / 2, r: s.r, t: vert ? z : x });
  }
  const W = cells,
    data = new Float32Array(W * 12 * 4);
  sides.forEach((L, k) => {
    L.sort((p, q) => p.t - q.t);
    for (let i = 0; i < W; i++) {
      const t = from + (i + 0.5) * step;
      let n = -1,
        best = 1e9;
      L.forEach((s, j) => {
        const d = Math.abs(s.t - t);
        if (d < best) {
          best = d;
          n = j;
        }
      });
      if (n < 0 || best > 12) continue;
      for (let o = -1; o <= 1; o++) {
        const s = L[n + o];
        if (!s) continue;
        data.set([s.x, s.z, s.an, s.hl], ((k * 3 + o + 1) * W + i) * 4);
      }
    }
  });
  const r = thread.reduce((a, s) => a + s.r, 0) / thread.length;
  return { data, w: W, h: 12, r };
}
