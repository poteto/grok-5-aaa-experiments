const zz = (v) => (v >>> 1) ^ -(v & 1);
function readCh(U, o, n, bits, pred) {
  const out = new Int32Array(n),
    nb = bits > 16 ? 3 : bits > 8 ? 2 : 1;
  let a = 0,
    b = 0;
  for (let i = 0; i < n; i++) {
    let z = U[o + i];
    if (nb > 1) z |= U[o + n + i] << 8;
    if (nb > 2) z |= U[o + 2 * n + i] << 16;
    const v = (pred ? 2 * a - b : a) + zz(z);
    out[i] = v;
    b = a;
    a = v;
  }
  return [out, o + n * nb];
}
export function unpack(buf) {
  const U = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(U.subarray(4, 4 + hl)));
  let o = 4 + hl;
  const list = [];
  for (const M of H.meshes) {
    const n = M.n,
      mesh = { ...M.meta };
    for (const A of M.attrs) {
      const arr = A.u16 ? new Uint16Array(n * A.k) : new Float32Array(n * A.k);
      for (let c = 0; c < A.k; c++) {
        const C = A.ch[c];
        if (C.v !== undefined) {
          for (let i = 0; i < n; i++) arr[i * A.k + c] = C.v;
          continue;
        }
        let q;
        [q, o] = readCh(U, o, n, C.bits, C.p);
        for (let i = 0; i < n; i++) arr[i * A.k + c] = C.lo + q[i] * C.s;
      }
      mesh[A.name] = arr;
    }
    const I = new Uint32Array(M.i);
    let top = 0;
    for (let i = 0; i < M.i; i++) {
      let z = 0,
        sh = 0,
        b;
      do {
        b = U[o++];
        z += (b & 127) * 2 ** sh;
        sh += 7;
      } while (b & 128);
      const v = top - z;
      I[i] = v;
      if (v >= top) top = v + 1;
    }
    mesh.indices = I;
    if (M.tags) {
      mesh.tags = U.subarray(o, o + M.tags);
      o += M.tags;
    }
    list.push({ ...M.head, mesh });
  }
  return { sig: H.sig, list };
}
