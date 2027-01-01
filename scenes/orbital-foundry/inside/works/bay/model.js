import { VS } from './geo.js';
import { MATS, NAMES } from './mats.js';
import * as A from '../../lib/api.js';

export function toModel(name, D, tags = {}) {
  const { f, u, idx, nv } = D,
    nT = idx.length / 3;
  const cnt = new Uint32Array(NAMES.length),
    mat = (i) => u[i * VS + 15] & 1023;
  for (let t = 0; t < nT; t++) cnt[mat(idx[t * 3])]++;
  const start = new Uint32Array(NAMES.length),
    pid = new Int32Array(NAMES.length).fill(-1),
    parts = [];
  let acc = 0;
  NAMES.forEach((n, i) => {
    if (!cnt[i]) return;
    start[i] = acc;
    pid[i] = parts.length;
    parts.push({
      id: parts.length,
      name: 'bay-' + n,
      group: 'root',
      start: acc * 3,
      count: cnt[i] * 3,
      skin: false,
      age: 0.3,
      ...MATS.fallback(n),
      ...(tags[n] ? { fxSurface: tags[n] } : {}),
    });
    acc += cnt[i];
  });
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    UV = new Float32Array(nv * 2),
    AO = new Float32Array(nv),
    ID = new Uint32Array(nv),
    I = new Uint32Array(idx.length);
  for (let i = 0; i < nv; i++) {
    const o = i * VS;
    P[i * 3] = f[o];
    P[i * 3 + 1] = f[o + 1];
    P[i * 3 + 2] = f[o + 2];
    N[i * 3] = f[o + 3];
    N[i * 3 + 1] = f[o + 4];
    N[i * 3 + 2] = f[o + 5];
    UV[i * 2] = f[o + 6];
    UV[i * 2 + 1] = f[o + 7];
    AO[i] = f[o + 13];
    ID[i] = Math.max(0, pid[mat(i)]);
  }
  const fill = start.slice();
  for (let t = 0; t < nT; t++) {
    const k = fill[mat(idx[t * 3])]++ * 3;
    I[k] = idx[t * 3];
    I[k + 1] = idx[t * 3 + 1];
    I[k + 2] = idx[t * 3 + 2];
  }
  /*lodin*/ __liBay(null, D, name);
  /*/lodin*/ const __m = A.normalizeModel({
    name,
    mesh: { positions: P, normals: N, uvs: UV, ao: AO, partIds: ID, indices: I },
    parts,
    meta: {},
  });
  globalThis.__mf?.(__m.mesh.positions.buffer !== P.buffer && P, __m.mesh.indices.buffer !== I.buffer && I);
  return __m;
}
/*lodin*/ import { bayModel as __liBay } from '../../lib/lod_in_reg.js';
/*/lodin*/
