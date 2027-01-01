export function decodeLods({ header, data }) {
  const out = new Map();
  for (const [key, levels] of Object.entries(header.meshes)) {
    out.set(
      key,
      levels.map((L) => {
        const idx = new Uint32Array(L.n);
        let p = L.at,
          prev = 0;
        for (let i = 0; i < L.n; i++) {
          let v = 0,
            s = 0,
            b;
          do {
            b = data[p++];
            v |= (b & 127) << s;
            s += 7;
          } while (b & 128);
          prev += (v >>> 1) ^ -(v & 1);
          idx[i] = prev;
        }
        return { indices: idx, error: L.error, shadow: !!L.shadow };
      }),
    );
  }
  return out;
}
