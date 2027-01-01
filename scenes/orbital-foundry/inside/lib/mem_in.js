let scratch = new Uint8Array(0);
/*                                                                                                                                         */
export function packWords(a, st = 1, n = a.length) {
  const U = new Uint32Array(a.buffer, a.byteOffset, n);
  if (scratch.length < n * 6 + 16) {
    globalThis.__mf?.(scratch);
    scratch = new Uint8Array(n * 6 + 16);
  }
  const o = scratch;
  let p = 0;
  for (let c = 0; c < st; c++) {
    let prev = 0;
    for (let i = c; i < n; i += st) {
      const v = U[i],
        d = (v - prev) | 0;
      let z;
      if (d === 0) {
        z = 1;
        while (i + st < n && U[i + st] === v) {
          i += st;
          z++;
        }
        o[p++] = 0;
      } else {
        prev = v;
        z = ((d << 1) ^ (d >> 31)) >>> 0;
      }
      while (z > 127) {
        o[p++] = (z & 127) | 128;
        z >>>= 7;
      }
      o[p++] = z;
    }
  }
  return { o: o.slice(0, p), n, st, T: a.constructor };
}
export function unpackWords({ o, n, st, T }) {
  const a = new T(n),
    U = new Uint32Array(a.buffer);
  let p = 0;
  for (let c = 0; c < st; c++) {
    let prev = 0;
    for (let i = c; i < n; i += st) {
      let b = o[p++],
        z = b & 127;
      if (b > 127) {
        let s = 7;
        do {
          b = o[p++];
          z |= (b & 127) << s;
          s += 7;
        } while (b > 127);
      }
      if (z === 0) {
        b = o[p++];
        z = b & 127;
        if (b > 127) {
          let s = 7;
          do {
            b = o[p++];
            z |= (b & 127) << s;
            s += 7;
          } while (b > 127);
        }
        U[i] = prev;
        while (--z > 0) {
          i += st;
          U[i] = prev;
        }
      } else {
        prev = (prev + ((z >>> 1) ^ -(z & 1))) >>> 0;
        U[i] = prev;
      }
    }
  }
  return a;
}
export const done = () => {
  globalThis.__mf?.(scratch);
  scratch = new Uint8Array(0);
};
/*                                                                           */
export function packLevel(K) {
  if (K.rec || !K.n || !K.idx.length) return K;
  return holder(K.n, packWords(K.P, 3, K.n * 3), packWords(K.A, 8), packWords(K.idx, 1));
}
const holder = (n, P, A, I) => ({
  n,
  rec: null,
  z: P.o.length + A.o.length + I.o.length,
  open: () => ({ n, P: unpackWords(P), A: unpackWords(A), idx: unpackWords(I), rec: null }),
});
function later(M, k, z) {
  const put = (v) => {
    z = null;
    Object.defineProperty(M, k, { value: v, writable: true, enumerable: true, configurable: true });
    return v;
  };
  Object.defineProperty(M, k, { enumerable: true, configurable: true, get: () => put(unpackWords(z)), set: put });
}
/*                                                                                         */
export function trimBay(eng) {
  const G = globalThis;
  if (
    !(G.joinRealm || G.__joinHost || G.__memInBay) ||
    G.__keepSpent ||
    G.__lightBake ||
    G.__gpuRec ||
    G.__fmRec ||
    G.__pipesRec ||
    G.__inCoverRecord
  )
    return 0;
  let saved = 0;
  const seen = new Set();
  for (const I of eng?.scene?.instances || [])
    for (const m of I.lods || []) {
      const M = m?.mesh;
      if (!M || seen.has(M) || !/^bay-main/.test(m.name || '') || !ArrayBuffer.isView(M.positions)) continue;
      seen.add(M);
      if (!Object.values(I.assets || {}).some((e) => e?.m === m && e.a?.committed)) continue;
      for (const k of ['normals', 'uvs'])
        if (ArrayBuffer.isView(M[k])) {
          saved += M[k].byteLength;
          M[k] = null;
        }
      for (const [k, st] of [
        ['positions', 3],
        ['indices', 1],
        ['partIds', 1],
        ['ao', 1],
        ['edges', 1],
      ]) {
        const a = M[k];
        if (!ArrayBuffer.isView(a) || a.BYTES_PER_ELEMENT !== 4 || !a.length) continue;
        const z = packWords(a, st);
        saved += a.byteLength - z.o.length;
        later(M, k, z);
      }
    }
  done();
  return saved;
}
