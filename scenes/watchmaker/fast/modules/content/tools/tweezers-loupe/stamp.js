const arc = (cx, cy, rx, ry, a0, a1, n = 10) => {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
};
const D = Math.PI / 180;
const GLYPHS = {
  0: [arc(0.3, 0.5, 0.27, 0.5, 0, 360 * D, 24)],
  1: [
    [
      [0.12, 0.8],
      [0.32, 1.0],
      [0.32, 0.0],
    ],
    [
      [0.14, 0.0],
      [0.5, 0.0],
    ],
  ],
  2: [[...arc(0.3, 0.74, 0.26, 0.26, 160 * D, -30 * D, 10), [0.04, 0.0], [0.58, 0.0]]],
  3: [[...arc(0.29, 0.76, 0.24, 0.24, 150 * D, -90 * D, 10), ...arc(0.29, 0.27, 0.27, 0.27, 90 * D, -150 * D, 12)]],
  4: [
    [
      [0.44, 0.0],
      [0.44, 1.0],
      [0.03, 0.3],
      [0.6, 0.3],
    ],
  ],
  5: [[[0.54, 1.0], [0.12, 1.0], [0.08, 0.56], ...arc(0.3, 0.32, 0.27, 0.32, 125 * D, -150 * D, 14)]],
  6: [[...arc(0.3, 0.32, 0.26, 0.32, 0, 360 * D, 18)], arc(0.62, 0.36, 0.58, 0.64, 100 * D, 180 * D, 8)],
  7: [
    [
      [0.04, 1.0],
      [0.58, 1.0],
      [0.22, 0.0],
    ],
  ],
  8: [arc(0.3, 0.76, 0.22, 0.24, 0, 360 * D, 16), arc(0.3, 0.27, 0.27, 0.27, 0, 360 * D, 18)],
  9: [[...arc(0.3, 0.68, 0.26, 0.32, 0, 360 * D, 18)], arc(-0.02, 0.64, 0.58, 0.64, -80 * D, 0, 8)],
  x: [
    [
      [0.06, 0.0],
      [0.54, 0.62],
    ],
    [
      [0.06, 0.62],
      [0.54, 0.0],
    ],
  ],
};
export function strokeText(str, spacing = 0.22) {
  const segs = [];
  let x0 = 0;
  for (const ch of str) {
    const g = GLYPHS[ch];
    if (!g) {
      x0 += 0.5;
      continue;
    }
    for (const pl of g)
      for (let i = 0; i + 1 < pl.length; i++) {
        const ax = pl[i][0] + x0,
          ay = pl[i][1],
          bx = pl[i + 1][0] + x0,
          by = pl[i + 1][1];
        const dx = bx - ax,
          dy = by - ay,
          l = dx * dx + dy * dy;
        segs.push(
          ax,
          ay,
          dx,
          dy,
          l > 0 ? 1 / l : 0,
          Math.min(ax, bx),
          Math.max(ax, bx),
          Math.min(ay, by),
          Math.max(ay, by),
        );
      }
    x0 += 0.6 + spacing;
  }
  const S = Float64Array.from(segs);
  const width = Math.max(0, x0 - spacing);
  return {
    width,
    dist(x, y, limit = Infinity) {
      let best = limit * limit,
        lim = limit;
      for (let k = 0; k < S.length; k += 9) {
        if (x < S[k + 5] - lim || x > S[k + 6] + lim || y < S[k + 7] - lim || y > S[k + 8] + lim) continue;
        const px = x - S[k],
          py = y - S[k + 1],
          dx = S[k + 2],
          dy = S[k + 3];
        let t = (px * dx + py * dy) * S[k + 4];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t,
          ey = py - dy * t,
          d = ex * ex + ey * ey;
        if (d < best) {
          best = d;
          lim = Math.sqrt(d);
        }
      }
      return lim;
    },
  };
}
export function strokeMask(d, halfWidth, soft = 0.6) {
  const t = Math.min(1, Math.max(0, (halfWidth - d) / (halfWidth * soft)));
  return t * t * (3 - 2 * t);
}
