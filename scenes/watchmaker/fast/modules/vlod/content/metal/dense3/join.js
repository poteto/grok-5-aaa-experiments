export function sig(mesh) {
  const P = mesh.positions,
    n = P.length / 3,
    st = Math.max(1, Math.floor(n / 256));
  let a = 0,
    b = 0;
  for (let i = 0; i < n; i += st) {
    a += Math.abs(P[i * 3]);
    b += P[i * 3 + 1];
  }
  return [mesh.indices.length, n, +a.toFixed(1), +b.toFixed(1)];
}
export const fits = (s, mesh) => {
  if (!s || !mesh) return false;
  const t = sig(mesh);
  return s[0] === t[0] && s[1] === t[1] && Math.abs(s[2] - t[2]) < 1 && Math.abs(s[3] - t[3]) < 1;
};
const ATTR = [
  ['positions', 3],
  ['normals', 3],
  ['uvs', 2],
  ['uvs2', 2],
  ['colors', 4],
  ['tangents', 4],
];
export function assemble(E, pick) {
  const D = E.data,
    list = E.ranges.map((R) => ({ R, m: pick(R) }));
  let nv = 0,
    ni = 0;
  for (const { R, m } of list) {
    nv += m ? m.positions.length / 3 : R.vertices;
    ni += m ? m.indices.length : R.count;
  }
  const d = { indices: new Uint32Array(ni) };
  for (const [k, s] of ATTR) d[k] = new Float32Array(nv * s);
  let o = 0,
    io = 0;
  for (const { R, m } of list) {
    const v0 = R.vertex;
    if (!m) {
      for (const [k, s] of ATTR) d[k].set(D[k].subarray(v0 * s, (v0 + R.vertices) * s), o * s);
      for (let i = 0; i < R.count; i++) d.indices[io + i] = D.indices[R.start + i] - v0 + o;
      o += R.vertices;
      io += R.count;
      continue;
    }
    const n = m.positions.length / 3,
      slot = D.uvs2[v0 * 2],
      role = Math.abs(D.uvs2[v0 * 2 + 1]),
      seed = D.colors[v0 * 4 + 2];
    for (let i = 0; i < n * 3; i++) d.positions[o * 3 + i] = m.positions[i] + R.off[i % 3];
    d.normals.set(m.normals, o * 3);
    d.tangents.set(m.tangents, o * 4);
    d.uvs.set(m.uvs, o * 2);
    d.colors.set(m.masks, o * 4);
    for (let i = 0; i < n; i++) {
      const j = o + i;
      d.uvs2[j * 2] = slot;
      d.uvs2[j * 2 + 1] = m.tangents[i * 4 + 3] < 0 ? -role : role;
      d.colors[j * 4 + 2] = seed;
    }
    for (let i = 0; i < m.indices.length; i++) d.indices[io + i] = m.indices[i] + o;
    o += n;
    io += m.indices.length;
  }
  return d;
}
