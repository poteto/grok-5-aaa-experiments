const unq = (A, n, k, lo, s) => {
  const o = new Float32Array(n * k);
  for (let c = 0; c < k; c++) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = (v + A[c * n + i]) & 65535;
      o[i * k + c] = lo[c] + v * s[c];
    }
  }
  return o;
};
export function decode(M) {
  const n = M.n,
    positions = unq(M.P, n, 3, M.lo, M.s),
    uvs = M.U ? unq(M.U, n, 2, M.lo.slice(3), M.s.slice(3)) : new Float32Array(n * 2);
  if (!M.U)
    for (let i = 0; i < n; i++) {
      uvs[i * 2] = positions[i * 3];
      uvs[i * 2 + 1] = -positions[i * 3 + 2];
    }
  const normals = new Float32Array(n * 3),
    tangents = new Float32Array(n * 4),
    masks = new Float32Array(n * 4),
    extra = new Float32Array(n * 3),
    indices = new Uint32Array(M.I.length);
  for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) normals[i * 3 + c] = M.N[c * n + i] / 127;
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
    normals[i * 3] /= l;
    normals[i * 3 + 1] /= l;
    normals[i * 3 + 2] /= l;
    for (let c = 0; c < 4; c++) {
      tangents[i * 4 + c] = M.T ? M.T[c * n + i] / 127 : c === 0 || c === 3 ? 1 : 0;
      masks[i * 4 + c] = M.K[c * n + i] / 255;
    }
    extra[i * 3] = M.X[i] / 255;
    extra[i * 3 + 1] = M.X[n + i] / 255;
    extra[i * 3 + 2] = M.X[2 * n + i];
  }
  let v = 0;
  for (let i = 0; i < indices.length; i++) indices[i] = v = (v + M.I[i]) | 0;
  return { positions, normals, uvs, tangents, masks, extra, indices };
}
export function sig(mesh) {
  const P = mesh.positions;
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < P.length; i += 3) {
    a += P[i];
    b += P[i + 1];
    c += P[i + 2];
  }
  const n = Math.max(1, P.length / 3);
  return [mesh.indices.length / 3, +(a / n).toFixed(3), +(b / n).toFixed(3), +(c / n).toFixed(3)];
}
export const fits = (s, mesh) => {
  const t = sig(mesh);
  return s[0] === t[0] && Math.abs(s[1] - t[1]) < 0.02 && Math.abs(s[2] - t[2]) < 0.02 && Math.abs(s[3] - t[3]) < 0.02;
};
