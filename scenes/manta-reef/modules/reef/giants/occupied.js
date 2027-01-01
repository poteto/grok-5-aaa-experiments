const C = 0.2,
  key = (i, j, k) => ((i + 1024) * 2048 + (j + 1024)) * 2048 + (k + 1024);

export function occupied(r) {
  const F = ArrayBuffer.isView(r.v)
      ? new Float32Array(r.v.buffer, r.v.byteOffset, r.v.byteLength >> 2)
      : new Float32Array(r.v),
    cells = new Set();
  for (let i = 0; i < F.length; i += 8)
    cells.add(key(Math.floor(F[i] / C), Math.floor(F[i + 1] / C), Math.floor(F[i + 2] / C)));
  return cells;
}

export function meets(cells, x, y, z, ax, ay, az, reach, h) {
  const R = Math.ceil((reach + h) / C),
    ci = Math.floor(x / C),
    cj = Math.floor(y / C),
    ck = Math.floor(z / C);
  for (let i = -R; i <= R; i++)
    for (let j = -R; j <= R; j++)
      for (let k = -R; k <= R; k++) {
        const dx = (ci + i + 0.5) * C - x,
          dy = (cj + j + 0.5) * C - y,
          dz = (ck + k + 0.5) * C - z,
          u = dx * ax + dy * ay + dz * az;
        if (u < -0.05 || u > h) continue;
        if (dx * dx + dy * dy + dz * dz - u * u > reach * reach) continue;
        if (cells.has(key(ci + i, cj + j, ck + k))) return true;
      }
  return false;
}
