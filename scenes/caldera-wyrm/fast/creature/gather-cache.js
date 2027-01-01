const MAGIC = 0x47434c31;

function hashU32(h, a) {
  let h1 = h[0],
    h2 = h[1];
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    h1 = Math.imul(h1 ^ v, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((v + i) >>> 0), 0x85ebca6b) >>> 0;
  }
  h[0] = h1;
  h[1] = h2;
}

function hashF32(h, f) {
  hashU32(h, new Uint32Array(f.buffer, f.byteOffset, f.byteLength >> 2));
}

export function hashGatherInputs(sides, curvesBySide) {
  const h = new Uint32Array([0x811c9dc5, 0x9e3779b9]);
  let totV = 0;
  const meta = new Uint32Array(5);
  for (let si = 0; si < sides.length; si++) {
    const S = sides[si],
      C = curvesBySide[si];
    hashF32(h, S.F2);
    for (let f = 0; f < C.length; f++) hashF32(h, C[f]);
    for (let pi = 0; pi < S.panels.length; pi++) {
      const D = S.panels[pi];
      meta[0] = D.nu;
      meta[1] = D.nv;
      meta[2] = D.kind;
      meta[3] = D.pid;
      meta[4] = D.att ? 1 : 0;
      hashU32(h, meta);
      hashF32(h, D.pos);
      if (D.att) hashF32(h, D.att);
      totV += D.n;
    }
  }
  return { h1: h[0], h2: h[1], totV };
}

function decodeStream(src, off, n, stride) {
  const u32 = new Uint32Array(n);
  const o0 = off,
    o1 = off + n,
    o2 = off + 2 * n,
    o3 = off + 3 * n;
  for (let i = 0; i < n; i++) {
    const d = (src[o0 + i] | (src[o1 + i] << 8) | (src[o2 + i] << 16) | (src[o3 + i] << 24)) >>> 0;
    u32[i] = (d + (i >= stride ? u32[i - stride] : 0)) >>> 0;
  }
  return new Float32Array(u32.buffer);
}

export function decodeGatherBin(ab) {
  if (!ab || ab.byteLength < 16) return null;
  const hdr = new Uint32Array(ab, 0, 4);
  if (hdr[0] !== MAGIC) return null;
  const h1 = hdr[1],
    h2 = hdr[2],
    totV = hdr[3];
  const need = 16 + totV * 16;
  if (ab.byteLength !== need) return null;
  const u8 = new Uint8Array(ab);
  const posAll = decodeStream(u8, 16, totV * 3, 3);
  const cavAll = decodeStream(u8, 16 + totV * 12, totV, 1);
  return { h1, h2, totV, posAll, cavAll };
}
