export function eyeOpening(B, K_EYE, EYE, GAZE, s) {
  const g = [GAZE[0] * s, GAZE[1], GAZE[2]],
    hl = Math.hypot(g[0], g[2]) || 1,
    rx = -g[2] / hl,
    rz = g[0] / hl,
    R = B.eyeR;
  const proj = (i) => {
    const x = (B.pos[i * 3] - EYE[0] * s) / R,
      y = (B.pos[i * 3 + 1] - EYE[1]) / R,
      z = (B.pos[i * 3 + 2] - EYE[2]) / R;
    return [x * rx + z * rz, y, x * g[0] + y * g[1] + z * g[2]];
  };
  const M = 32,
    far = new Float32Array(M * M).fill(-9),
    Q = new Map();
  const at = (i) => {
    let q = Q.get(i);
    if (!q) Q.set(i, (q = proj(i)));
    return q;
  };
  for (let t = 0; t < B.index.length; t += 3) {
    const i = B.index[t];
    if (
      B.kind[i] === K_EYE ||
      Math.abs(B.pos[i * 3] - EYE[0] * s) > 3 * R ||
      Math.abs(B.pos[i * 3 + 1] - EYE[1]) > 3 * R ||
      Math.abs(B.pos[i * 3 + 2] - EYE[2]) > 3 * R
    )
      continue;
    const [a, b, c] = [at(i), at(B.index[t + 1]), at(B.index[t + 2])],
      den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-9) continue;
    const cell = (v) => Math.max(0, Math.min(M - 1, Math.floor(((v + 1) * M) / 2)));
    for (let v = cell(Math.min(a[1], b[1], c[1])); v <= cell(Math.max(a[1], b[1], c[1])); v++)
      for (let u = cell(Math.min(a[0], b[0], c[0])); u <= cell(Math.max(a[0], b[0], c[0])); u++) {
        const x = ((u + 0.5) / M) * 2 - 1,
          y = ((v + 0.5) / M) * 2 - 1,
          w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den,
          w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den,
          w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = a[2] * w0 + b[2] * w1 + c[2] * w2;
        if (d < 2.5 && d > far[v * M + u]) far[v * M + u] = d;
      }
  }
  const pts = [];
  let cx = 0,
    cy = 0;
  for (let v = 0; v < M; v++)
    for (let u = 0; u < M; u++) {
      const x = ((u + 0.5) / M) * 2 - 1,
        y = ((v + 0.5) / M) * 2 - 1,
        r = x * x + y * y;
      if (r < 0.85 && far[v * M + u] < Math.sqrt(1 - r)) {
        pts.push([x, y]);
        cx += x;
        cy += y;
      }
    }
  if (pts.length < 20 || pts.length > 600) return { proj, c: [0, 0], k: 1, h: 0.5 };
  cx /= pts.length;
  cy /= pts.length;
  let sx = 0,
    sy = 0;
  for (const [x, y] of pts) {
    sx += (x - cx) ** 2;
    sy += (y - cy) ** 2;
  }
  const hx = 2 * Math.sqrt(sx / pts.length),
    hy = 2 * Math.sqrt(sy / pts.length),
    l = Math.hypot(cx, cy),
    lim = l > 0.5 ? 0.5 / l : 1;
  const k = Math.min(1.6, Math.max(0.85, 0.72 / Math.max(hy * 1.1, hx * 0.65, 0.2)));
  return { proj, c: [cx * lim, cy * lim], k, h: hy * k };
}
