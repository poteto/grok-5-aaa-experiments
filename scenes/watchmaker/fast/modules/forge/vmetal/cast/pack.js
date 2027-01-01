const pad = (n) => (n + 3) & ~3;
export function unpack(buf) {
  const hl = new DataView(buf).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  let o = pad(4 + hl);
  const take = (A, n) => {
    const a = new A(buf, o, n);
    o = pad(o + n * A.BYTES_PER_ELEMENT);
    return a;
  };
  const out = [];
  for (const M of H.meshes) {
    const n = M.n,
      P = take(Uint16Array, n * 3),
      U = take(Uint16Array, n * 2),
      N = take(Int8Array, n * 3),
      Tg = take(Int8Array, n * 4),
      K = take(Uint8Array, n * 4),
      I = take(M.n < 65536 ? Uint16Array : Uint32Array, M.i);
    const positions = new Float32Array(n * 3),
      normals = new Float32Array(n * 3),
      uvs = new Float32Array(n * 2),
      tangents = new Float32Array(n * 4),
      masks = new Float32Array(n * 4),
      indices = new Uint32Array(M.i);
    for (let c = 0; c < 3; c++) {
      let v = 0;
      const lo = M.lo[c],
        s = M.s[c];
      for (let i = 0; i < n; i++) {
        v = (v + P[c * n + i]) & 65535;
        positions[i * 3 + c] = lo + v * s;
      }
    }
    for (let c = 0; c < 2; c++) {
      let v = 0;
      const lo = M.lo[3 + c],
        s = M.s[3 + c];
      for (let i = 0; i < n; i++) {
        v = (v + U[c * n + i]) & 65535;
        uvs[i * 2 + c] = lo + v * s;
      }
    }
    for (let i = 0; i < n * 3; i++) normals[i] = N[i] / 127;
    for (let i = 0; i < n * 4; i++) {
      tangents[i] = Tg[i] / 127;
      masks[i] = K[i] / 255;
    }
    let v = 0;
    const mask = M.n < 65536 ? 65535 : 0xffffffff;
    for (let i = 0; i < M.i; i++) {
      v = ((v + I[i]) & mask) >>> 0;
      indices[i] = v;
    }
    out.push({
      name: M.name,
      body: M.body,
      material: M.material,
      jewel: M.jewel,
      off: M.off,
      lod: M.lod,
      mesh: { positions, normals, uvs, tangents, masks, indices },
    });
  }
  return { sig: H.sig, list: out };
}
