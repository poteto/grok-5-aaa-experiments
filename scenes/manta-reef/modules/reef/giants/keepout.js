export function pressOut(r, G, CL, soft = 0.15) {
  const F = new Float32Array(r.v),
    b = r.b;
  if (!F.length || !b) return 0;
  let near = false;
  for (let i = 0; i <= 4 && !near; i++)
    for (let j = 0; j <= 4 && !near; j++)
      for (let k = 0; k <= 4; k++) {
        if (
          CL.clearance(
            b[0] + ((b[3] - b[0]) * i) / 4,
            b[1] + ((b[4] - b[1]) * j) / 4,
            b[2] + ((b[5] - b[2]) * k) / 4,
            0,
          ) <
          soft + 0.8
        ) {
          near = true;
          break;
        }
      }
  if (!near) return 0;
  const cx = G.p[0],
    cy = G.p[1] - 0.8,
    cz = G.p[2];
  let n = 0;
  const at = CL.clearanceIn
    ? CL.clearanceIn([b[0] - 0.5, b[1] - 0.5, b[2] - 0.5, b[3] + 0.5, b[4] + 0.5, b[5] + 0.5], soft)
    : (x, y, z) => CL.clearance(x, y, z, 0);
  for (let i = 0; i < F.length; i += 8) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2],
      c = at(x, y, z);
    if (c >= soft) continue;
    let dx = cx - x,
      dy = cy - y,
      dz = cz - z;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const want = 0.05 + (soft - 0.05) * Math.exp((c - soft) / soft);
    let s = 0,
      cur = c;
    for (let it = 0; it < 12 && cur < want - 0.005; it++) {
      s += (want - cur) * 1.3 + 0.005;
      cur = at(x + dx * s, y + dy * s, z + dz * s);
    }
    F[i] = x + dx * s;
    F[i + 1] = y + dy * s;
    F[i + 2] = z + dz * s;
    n++;
  }
  return n;
}
