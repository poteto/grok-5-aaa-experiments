export function measureAgreement(cache, stances, { after = 0.15, radius = 0.008, deepest = false } = {}) {
  const rows = [];
  let sum = 0,
    bias = 0,
    max = 0,
    worst = null;
  for (const s of stances) {
    if (s.depth === undefined || s.t1 === undefined) continue;
    if (
      s.x < cache.x0 ||
      s.z < cache.z0 ||
      s.x > cache.x0 + cache.nx * cache.cell ||
      s.z > cache.z0 + cache.nz * cache.cell
    )
      continue;
    const t = s.t1 + after;
    let m = 0,
      mx = 0;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const v = -cache.offset(s.x + a * radius, s.z + b * radius, t);
      m += v / 5;
      mx = Math.max(mx, v);
    }
    const visible = deepest ? mx : m,
      diff = visible - s.depth,
      ad = Math.abs(diff);
    const row = { leg: s.leg, t, x: s.x, z: s.z, solved: s.depth, visible, diff };
    rows.push(row);
    sum += ad;
    bias += diff;
    if (ad >= max) {
      max = ad;
      worst = row;
    }
  }
  const n = rows.length || 1;
  return { n: rows.length, mean: sum / n, max, bias: bias / n, worst, rows };
}
