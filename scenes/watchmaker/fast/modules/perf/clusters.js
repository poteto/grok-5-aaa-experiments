export function meshKey(mesh) {
  const d = mesh.data,
    I = d.indices,
    P = d.positions;
  let h = 2166136261 ^ I.length;
  const mix = (v) => {
    h = Math.imul(h ^ (v | 0), 16777619);
  };
  mix(P.length);
  const si = Math.max(1, Math.floor(I.length / 257)),
    sp = Math.max(1, Math.floor(P.length / 257));
  for (let i = 0; i < I.length; i += si) mix(I[i]);
  const ext = Math.max(mesh.bounds.radius, 1e-3);
  for (let i = 0; i < P.length; i += sp) mix(Math.round((P[i] / ext) * 4096));
  return (h >>> 0).toString(36) + '.' + I.length / 3;
}
const spread = (v) => {
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  return (v | (v << 2)) & 0x09249249;
};
export function clusterMesh(mesh, size = 192) {
  const { positions: P, indices: I } = mesh.data,
    T = (I.length / 3) | 0;
  const b = mesh.bounds,
    lo = b.min,
    ext = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2], 1e-6),
    k = 511 / ext;
  const code = new Uint32Array(T);
  for (let t = 0; t < T; t++) {
    const a = I[t * 3] * 3,
      c = I[t * 3 + 1] * 3,
      e = I[t * 3 + 2] * 3;
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2];
    const ux = P[c] - ax,
      uy = P[c + 1] - ay,
      uz = P[c + 2] - az,
      vx = P[e] - ax,
      vy = P[e + 1] - ay,
      vz = P[e + 2] - az;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      X = Math.abs(nx),
      Y = Math.abs(ny),
      Z = Math.abs(nz);
    const f = X >= Y && X >= Z ? (nx < 0 ? 1 : 0) : Y >= Z ? (ny < 0 ? 3 : 2) : nz < 0 ? 5 : 4;
    code[t] =
      (f << 27) |
      spread(((ax + (ux + vx) / 3 - lo[0]) * k) | 0) |
      (spread(((ay + (uy + vy) / 3 - lo[1]) * k) | 0) << 1) |
      (spread(((az + (uz + vz) / 3 - lo[2]) * k) | 0) << 2);
  }
  const order = new Uint32Array(T);
  for (let i = 0; i < T; i++) order[i] = i;
  order.sort((x, y) => code[x] - code[y] || x - y);
  const of = new Uint32Array(T);
  const C = Math.max(1, Math.ceil(T / size)),
    per = T / C;
  const box = new Float32Array(C * 6);
  for (let c = 0, s = 0; c < C; c++) {
    const end = Math.round((c + 1) * per);
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = s; i < end; i++) {
      const t = order[i];
      of[t] = c;
      for (let j = 0; j < 3; j++) {
        const v = I[t * 3 + j] * 3,
          x = P[v],
          y = P[v + 1],
          z = P[v + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
    box.set([x0, y0, z0, x1, y1, z1], c * 6);
    s = end;
  }
  return { of, count: C, box };
}
export function select(I, of, bits, off = 0) {
  const T = of.length,
    tmp = new Uint32Array(T * 3);
  let n = 0;
  for (let t = 0; t < T; t++) {
    const c = off + of[t];
    if (bits[c >> 3] & (1 << (c & 7))) {
      tmp[n++] = I[t * 3];
      tmp[n++] = I[t * 3 + 1];
      tmp[n++] = I[t * 3 + 2];
    }
  }
  return tmp.subarray(0, n);
}
export function selectCoarse(mesh, cl, indices, bits, off) {
  let vc = cl.vc;
  if (!vc) {
    vc = cl.vc = new Int32Array(mesh.vertexCount).fill(-1);
    const I = mesh.data.indices;
    for (let i = 0; i < I.length; i++) vc[I[i]] = cl.of[(i / 3) | 0];
  }
  const hit = (v) => {
    const c = vc[v] + off;
    return vc[v] < 0 || bits[c >> 3] & (1 << (c & 7));
  };
  const tmp = new Uint32Array(indices.length);
  let n = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t],
      b = indices[t + 1],
      c = indices[t + 2];
    if (hit(a) || hit(b) || hit(c)) {
      tmp[n++] = a;
      tmp[n++] = b;
      tmp[n++] = c;
    }
  }
  return tmp.subarray(0, n);
}
