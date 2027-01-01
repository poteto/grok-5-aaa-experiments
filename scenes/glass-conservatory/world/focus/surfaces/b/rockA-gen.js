async function loadRockery() {
  const url = new URL('../../../../assets/focus/surfaces/b/rockA-mesh.bin', import.meta.url);
  let b;
  if (url.protocol === 'file:') b = globalThis.process.getBuiltinModule('fs').readFileSync(url);
  else {
    const r = await fetch(url);
    if (!r.ok) return [];
    b = await r.arrayBuffer();
  }
  const U = new Uint8Array(
    await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
  );
  const hl = new DataView(U.buffer).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(U.subarray(4, 4 + hl)));
  let o = 4 + hl;
  const chan = (n, w, dst, st, c, q, off, sq) => {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const d = w > 1 ? U[o + i] | (U[o + n + i] << 8) : U[o + i];
      v += (d >>> 1) ^ -(d & 1);
      let x = v / q + off;
      if (sq) x *= x;
      dst[i * st + c] = x;
    }
    o += n * w;
  };
  const parts = H.meshes.map((M) => {
    const n = M.n,
      g = {};
    for (const [k, st, cs] of M.a) {
      const A = (g[k] = new Float32Array(n * st));
      cs.forEach((c, i) => {
        if (c.length === 1) for (let v = 0; v < n; v++) A[v * st + i] = c[0];
        else chan(n, c[0], A, st, i, c[1], c[2], c[3]);
      });
    }
    const I = (g.index = new Uint32Array(M.ni));
    let top = 0;
    for (let i = 0; i < M.ni; i++) {
      let d = 0,
        s = 0,
        c;
      do {
        c = U[o++];
        d |= (c & 127) << s;
        s += 7;
      } while (c & 128);
      I[i] = top - d;
      if (!d) top++;
    }
    const P = g.position,
      T = (g.uv = new Float32Array(n * 2)),
      [a, s] = M.uv;
    for (let i = 0; i < n; i++) {
      T[i * 2] = (P[i * 3] + P[i * 3 + 1] * a) * s;
      T[i * 2 + 1] = (P[i * 3 + 2] - P[i * 3 + 1] * a) * s;
    }
    return { ...M.part, geometry: g };
  });
  if (parts[0]) parts[0].rockA = H.meta;
  return parts;
}
export const GENS = { rockABaked: (r, o) => (o?.draft ? [] : loadRockery().catch(() => [])) };
