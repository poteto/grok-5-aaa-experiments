export function vertexCount(m) {
  return m.positions.length / 3;
}
export function ensureAttributes(m) {
  const n = vertexCount(m);
  if (!m.normals) m.normals = new Float32Array(n * 3);
  if (!m.uvs) m.uvs = new Float32Array(n * 2);
  if (!m.colors) m.colors = new Float32Array(n * 4);
  if (!(m.indices instanceof Uint32Array)) m.indices = new Uint32Array(m.indices);
  return m;
}
export function computeTangents(m) {
  const P = m.positions,
    N = m.normals,
    UV = m.uvs,
    I = m.indices,
    n = vertexCount(m);
  const tan = new Float32Array(n * 3),
    bit = new Float32Array(n * 3);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    const e1x = P[b * 3] - P[a * 3],
      e1y = P[b * 3 + 1] - P[a * 3 + 1],
      e1z = P[b * 3 + 2] - P[a * 3 + 2];
    const e2x = P[c * 3] - P[a * 3],
      e2y = P[c * 3 + 1] - P[a * 3 + 1],
      e2z = P[c * 3 + 2] - P[a * 3 + 2];
    const s1 = UV[b * 2] - UV[a * 2],
      t1 = UV[b * 2 + 1] - UV[a * 2 + 1];
    const s2 = UV[c * 2] - UV[a * 2],
      t2 = UV[c * 2 + 1] - UV[a * 2 + 1];
    const det = s1 * t2 - s2 * t1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    const tx = (e1x * t2 - e2x * t1) * r,
      ty = (e1y * t2 - e2y * t1) * r,
      tz = (e1z * t2 - e2z * t1) * r;
    const bx = (e2x * s1 - e1x * s2) * r,
      by = (e2y * s1 - e1y * s2) * r,
      bz = (e2z * s1 - e1z * s2) * r;
    for (const v of [a, b, c]) {
      tan[v * 3] += tx;
      tan[v * 3 + 1] += ty;
      tan[v * 3 + 2] += tz;
      bit[v * 3] += bx;
      bit[v * 3 + 1] += by;
      bit[v * 3 + 2] += bz;
    }
  }
  const T = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2];
    let tx = tan[i * 3],
      ty = tan[i * 3 + 1],
      tz = tan[i * 3 + 2];
    const d = nx * tx + ny * ty + nz * tz;
    tx -= nx * d;
    ty -= ny * d;
    tz -= nz * d;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-12) {
      if (Math.abs(nx) < 0.9) {
        tx = 0;
        ty = nz;
        tz = -ny;
      } else {
        tx = -nz;
        ty = 0;
        tz = nx;
      }
      l = Math.hypot(tx, ty, tz) || 1;
    }
    tx /= l;
    ty /= l;
    tz /= l;
    const cx = ny * tz - nz * ty,
      cy = nz * tx - nx * tz,
      cz = nx * ty - ny * tx;
    const w = cx * bit[i * 3] + cy * bit[i * 3 + 1] + cz * bit[i * 3 + 2] < 0 ? -1 : 1;
    T[i * 4] = tx;
    T[i * 4 + 1] = ty;
    T[i * 4 + 2] = tz;
    T[i * 4 + 3] = w;
  }
  m.tangents = T;
  return m;
}
