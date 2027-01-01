export const BODIES = ['frame', 'barrel', 'centre', 'third', 'fourth'];
export const mine = (part, body) =>
  !!part && !!part.mesh && BODIES.includes(body) && !part.mesh.dynamic && part.owner === 'cast';
export function sig(mesh) {
  const P = mesh.positions;
  let a = 0,
    b = 0,
    c = 0;
  const n = P.length / 3,
    st = Math.max(1, Math.floor(n / 512));
  for (let i = 0; i < n; i += st) {
    a += P[i * 3];
    b += P[i * 3 + 1];
    c += P[i * 3 + 2];
  }
  return [mesh.indices.length, n, +a.toFixed(1), +b.toFixed(1), +c.toFixed(1)];
}
export const fits = (s, mesh) => {
  const t = sig(mesh);
  return s && s[0] === t[0] && s[1] === t[1] && [2, 3, 4].every((i) => Math.abs(s[i] - t[i]) < 2);
};
const q8 = (v) => Math.round(v * 255);
function seeds(R, D) {
  const K = R.part.mesh.masks,
    map = new Map(),
    C = D.colors,
    seen = new Uint8Array(256),
    tab = new Float64Array(256).fill(NaN);
  for (let i = 0; i < R.vertices; i++) {
    const k = q8(K[i * 4 + 2]);
    if (seen[k]) continue;
    if (k >= 0 && k < 256) seen[k] = 1;
    if (!map.has(k)) map.set(k, C[(R.vertex + i) * 4 + 2]);
  }
  const keys = [...map.keys()];
  const find = (k) => {
    let o = map.get(k);
    if (o !== undefined) return o;
    let best = keys[0];
    for (const q of keys) if (Math.abs(q - k) < Math.abs(best - k)) best = q;
    o = best !== undefined && Math.abs(best - k) <= 2 ? map.get(best) : k / 255;
    map.set(k, o);
    return o;
  };
  return (v) => {
    const k = q8(v),
      o = tab[k];
    if (o === o && o !== undefined) return o;
    const f = find(k);
    if (k >= 0 && k < 256 && typeof f === 'number') tab[k] = f;
    return f;
  };
}
const SIZE = { positions: 3, normals: 3, uvs: 2, uvs2: 2, colors: 4, tangents: 4 };
const count = (E, pick) => {
  let n = 0;
  for (const R of E.ranges) {
    const m = pick(R);
    n += m ? m.positions.length / 3 : R.vertices;
  }
  return n;
};

export function assemblePair(E, pa, pb) {
  const na = count(E, pa),
    nb = count(E, pb),
    all = {},
    A = {},
    B = {};
  for (const k in SIZE) {
    const s = SIZE[k];
    all[k] = new Float32Array((na + nb) * s);
    A[k] = all[k].subarray(0, na * s);
    B[k] = all[k].subarray(na * s);
  }
  return [assemble(E, pa, A), assemble(E, pb, B), all];
}
export function assemble(E, pick, into) {
  const D = E.data,
    list = E.ranges.map((R) => ({ R, m: pick(R) }));
  let nv = 0,
    ni = 0;
  for (const { R, m } of list) {
    nv += m ? m.positions.length / 3 : R.vertices;
    ni += m ? m.indices.length : R.count;
  }
  const d = into
    ? { ...into, indices: new Uint32Array(ni) }
    : {
        positions: new Float32Array(nv * 3),
        normals: new Float32Array(nv * 3),
        uvs: new Float32Array(nv * 2),
        uvs2: new Float32Array(nv * 2),
        colors: new Float32Array(nv * 4),
        tangents: new Float32Array(nv * 4),
        indices: new Uint32Array(ni),
      };
  let o = 0,
    io = 0;
  const runs = (d.runs = []);
  for (const { R, m } of list) {
    runs.push([io, (m && m.tags) || null, m ? m.indices.length : R.count]);
    const v0 = R.vertex,
      n0 = R.vertices;
    if (!m) {
      for (const [k, s] of [
        ['positions', 3],
        ['normals', 3],
        ['uvs', 2],
        ['uvs2', 2],
        ['colors', 4],
        ['tangents', 4],
      ])
        d[k].set(D[k].subarray(v0 * s, (v0 + n0) * s), o * s);
      for (let i = 0; i < R.count; i++) d.indices[io + i] = D.indices[R.start + i] - v0 + o;
      o += n0;
      io += R.count;
      continue;
    }
    const n = m.positions.length / 3,
      P = m.positions,
      N = m.normals,
      off = R.off,
      slot = D.uvs2[v0 * 2];
    const Q = d.positions,
      U = d.uvs2,
      T = d.tangents,
      C = d.colors,
      x0 = off[0],
      y0 = off[1],
      z0 = off[2];
    for (let i = 0, j = o * 3, e = n * 3; i < e; i += 3, j += 3) {
      Q[j] = P[i] + x0;
      Q[j + 1] = P[i + 1] + y0;
      Q[j + 2] = P[i + 2] + z0;
    }
    d.normals.set(N, o * 3);
    d.tangents.set(m.tangents, o * 4);
    {
      const role = Math.abs(D.uvs2[v0 * 2 + 1]),
        seed = seeds(R, D),
        K = m.masks,
        X = m.aux,
        MT = m.tangents;
      d.uvs.set(m.uvs, o * 2);
      let last = NaN,
        sv = 0;
      for (let i = 0; i < n; i++) {
        const j = o + i,
          a = i * 4,
          b = j * 4;
        const sg = MT[a + 3] < 0 ? -1 : 1;
        if (X) {
          const x = i * 3;
          U[j * 2] = slot + 0.4 * X[x];
          U[j * 2 + 1] = sg * (role + 0.4 * X[x + 1]);
          T[b + 3] = sg * (1 + X[x + 2]);
        } else {
          U[j * 2] = slot;
          U[j * 2 + 1] = sg * role;
        }
        const kv = K[a + 2];
        if (kv !== last) {
          last = kv;
          sv = seed(kv);
        }
        C[b] = K[a];
        C[b + 1] = K[a + 1];
        C[b + 2] = sv;
        C[b + 3] = K[a + 3];
      }
    }
    const I = m.indices,
      O = d.indices;
    for (let i = 0; i < I.length; i++) O[io + i] = I[i] + o;
    o += n;
    io += m.indices.length;
  }
  return d;
}
export const fitsPart = (s, part) => fits(s, part.mesh);
