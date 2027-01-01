import { loadBlob } from '../lod/build.js';
import { buildHierarchy } from '../lod/kit/lod.js';

let pending = null;
export const fetchLevels = () =>
  (pending ||= loadBlob(new URL('./levels.bin', import.meta.url)).catch((e) => {
    console.warn('[brange] ' + e);
    return null;
  }));

export function stamp(V, nIdx) {
  let h = 0x811c9dc5;
  const mix = (v) => {
    h = Math.imul(h ^ (v | 0), 0x01000193) >>> 0;
  };
  mix(V.length);
  mix(nIdx);
  for (let i = 1; i < V.length; i += 5 * 997) mix(Math.round(V[i]));
  return h;
}

function reader(b) {
  let i = 0;
  return () => {
    let v = 0,
      s = 1,
      c;
    do {
      c = b[i++];
      v += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return v & 1 ? -(v + 1) / 2 : v / 2;
  };
}

export async function loadLevels(V, src, n) {
  const b = await fetchLevels();
  pending = null;
  if (!b) return null;
  const { arrays: A, meta } = b;
  if (meta.stamp !== stamp(V, src.length)) {
    console.warn('[brange] baked levels do not fit the mesh');
    return null;
  }
  const data = A.data,
    U = new Uint32Array(data.buffer, data.byteOffset, data.length);
  const I = new Uint32Array(meta.coarse + src.length);
  const at = new Int32Array(n * n);
  for (let i = 0, k = 0; i < V.length; i += 5, k++) at[Math.floor(V[i + 3] * n) + n * Math.floor(V[i + 4] * n)] = k;
  let rd = reader(A.idx),
    a = 0;
  for (let i = 0; i < meta.coarse; i += 3) {
    a += rd();
    I[i] = at[a];
    I[i + 1] = at[a + rd()];
    I[i + 2] = at[a + rd()];
  }
  const fill = new Uint32Array(meta.count);
  for (let c = 0; c < meta.count; c++) fill[c] = U[c * 16 + 14];
  rd = reader(A.own);
  let c = 0;
  while (A.level[c] > 0) c++;
  for (let i = 0; i < src.length; i += 3) {
    c += rd();
    const w = fill[c];
    I[w] = src[i];
    I[w + 1] = src[i + 1];
    I[w + 2] = src[i + 2];
    fill[c] = w + 3;
  }
  return { count: meta.count, data, u32: U, indices: I, level: A.level, sourceTriangles: meta.src, near: meta.near };
}

export async function levelsFor(V, src, n) {
  return (
    (await loadLevels(V, src, n)) ||
    buildHierarchy(
      { positions: V, indices: src, stride: 5, weldTolerance: 0 },
      { clusterSize: 256, groupSize: 8, lockBorder: true, dropSmall: 0 },
    )
  );
}
