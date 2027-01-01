//
import * as CL from '../../hero/carsLayout.js';

const W = 12; //
export const empty = () => ({ skin: [], cover: [], bark: false, cloth: null, faces: {} });
const grow = (b, u, v) => {
  if (!b) return [u, v, u, v];
  if (u < b[0]) b[0] = u;
  if (v < b[1]) b[1] = v;
  if (u > b[2]) b[2] = u;
  if (v > b[3]) b[3] = v;
  return b;
};
export const union = (a, b) =>
  !a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const add = (A, x) => {
  if (!A.includes(x)) {
    A.push(x);
    A.sort((p, q) => p - q);
  }
};

/*                                                */
export function scan(N, mesh, v) {
  const P = mesh.packed,
    I = mesh.idx.a,
    n = mesh.idx.n;
  if (!n) return N;
  const buf = P.byteOffset & 3 ? P.slice().buffer : P.buffer,
    off = P.byteOffset & 3 ? 0 : P.byteOffset;
  const U = new Uint8Array(buf, off, P.byteLength),
    F = new Float32Array(buf, off, P.byteLength >> 2),
    S = new Int16Array(buf, off, P.byteLength >> 1);
  const skin = (CL.CARS || []).indexOf(v);
  for (let t = 0; t + 2 < n; t += 3) {
    const o = I[t] * 48,
      mid = U[o + 32];
    if (mid !== 7 && mid !== 10 && mid !== 13 && mid !== 14 && mid !== 20) continue;
    const sub = U[o + 33];
    if (mid === 14) {
      if (sub === 0 && v >= 2) N.bark = true;
      continue;
    }
    if (mid === 20) {
      if ((v === 2 || v === 7) && (sub === 7 || sub === 8 || sub === 3)) {
        add(N.cover, Math.min(3, U[o + 35]));
        for (let k = 0; k < 3; k++) N.cloth = grow(N.cloth, F[I[t + k] * W + 5], F[I[t + k] * W + 6]);
      }
      continue;
    }
    if (skin < 0) continue;
    add(N.skin, skin);
    //
    if ((S[I[t] * 24 + 18] & 0xffff) !== 0) continue;
    let mask = 0;
    for (let k = 0; k < 3; k++) {
      const i = I[t + k] * 24,
        nx = S[i + 6],
        ny = S[i + 7],
        nz = S[i + 8],
        ax = Math.abs(nx),
        ay = Math.abs(ny),
        az = Math.abs(nz),
        top = Math.max(ax, ay, az) * 0.7;
      //
      if (az >= top) mask |= nz > 0 ? 1 : 2;
      if (ax >= top) mask |= nx > 0 ? 8 : 16;
      if (ay >= top && ny > 0 && v !== 4) mask |= 4;
    }
    for (let f = 0; f < 5; f++)
      if (mask & (1 << f))
        for (let k = 0; k < 3; k++) {
          const i = I[t + k] * W,
            q = CL.project[f](F[i], F[i + 1], F[i + 2]),
            Fc = CL.FACES[f];
          N.faces[f] = grow(
            N.faces[f],
            Math.min(Fc[2], Math.max(0, q[0] * CL.K)),
            Math.min(Fc[3], Math.max(0, q[1] * CL.K)),
          );
        }
  }
  return N;
}
export function merge(A, B) {
  const N = {
    skin: [...A.skin],
    cover: [...A.cover],
    bark: A.bark || B.bark,
    cloth: A.cloth || B.cloth ? [...union(A.cloth, B.cloth)] : null,
    faces: Object.fromEntries(Object.entries(A.faces).map(([f, b]) => [f, [...b]])),
  };
  for (const x of B.skin) add(N.skin, x);
  for (const x of B.cover) add(N.cover, x);
  for (const f in B.faces) N.faces[f] = union(N.faces[f], B.faces[f]);
  return N;
}
export const within = (a, b, e = 0) =>
  !a || (!!b && a[0] >= b[0] - e && a[1] >= b[1] - e && a[2] <= b[2] + e && a[3] <= b[3] + e);
export const subset = (a, b) => a.every((x) => b.includes(x));
