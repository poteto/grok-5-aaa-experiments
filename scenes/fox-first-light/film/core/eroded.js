import { zstdDecompress } from '../../engine/zstd.js';
export async function loadEroded(H0, gain = 1) {
  if (!(gain > 0) || typeof fetch === 'undefined' || typeof DecompressionStream === 'undefined') return null;
  try {
    const res = await fetch(new URL('./far.bin', import.meta.url));
    if (!res.ok) return null;
    let buf = await res.arrayBuffer();
    const u8 = new Uint8Array(buf);
    if (u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd) {
      const dec = zstdDecompress(u8);
      buf = dec.buffer.slice(dec.byteOffset, dec.byteOffset + dec.byteLength);
    } else if (u8[0] === 0x1f && u8[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const hd = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 0, 256)).trim());
    const { n, x0, z0, S, C, q } = hd,
      N = n * n;
    const coarse = new Float32Array(buf, 256, C * C),
      P = new Uint8Array(buf, 256 + C * C * 4);
    const W = new Float32Array(C * C);
    let bad = 0;
    for (let j = 0; j < C; j++)
      for (let i = 0; i < C; i++) {
        const k = j * C + i,
          e = Math.abs(H0(x0 + ((i + 0.5) * S) / C, z0 + ((j + 0.5) * S) / C) - coarse[k]);
        W[k] = Math.min(1, Math.max(0, 1 - (e - 15) / 60));
        if (W[k] < 0.5) bad++;
      }
    if (bad > C * C * 0.4) {
      console.warn('[film] baked erosion does not match this layout; skipped');
      return null;
    }
    const D = new Float32Array(N),
      M = new Uint8Array(N * 4);
    const wAt = (i, j) => {
      if (!bad) return 1;
      const fx = Math.min(C - 1.001, Math.max(0, ((i + 0.5) / n) * C - 0.5)),
        fz = Math.min(C - 1.001, Math.max(0, ((j + 0.5) / n) * C - 0.5)),
        a = fx | 0,
        b = fz | 0,
        u = fx - a,
        v = fz - b,
        k = b * C + a;
      return (W[k] * (1 - u) + W[k + 1] * u) * (1 - v) + (W[k + C] * (1 - u) + W[k + C + 1] * u) * v;
    };
    for (let j = 0; j < n; j++) {
      let p = 0;
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        p = ((p + (P[k] | (P[N + k] << 8))) << 16) >> 16;
        D[k] = (p / q) * gain * wAt(i, j);
        for (let c = 0; c < 4; c++) M[k * 4 + c] = P[(2 + c) * N + k];
      }
    }
    const sc = n / S;
    let sampled = null;
    if (hd.sampled && !bad && gain === 1) {
      const at0 = 6 * N,
        len = new Uint32Array(P.buffer.slice(P.byteOffset + at0, P.byteOffset + at0 + 4))[0];
      sampled = {
        head: JSON.parse(new TextDecoder().decode(P.subarray(at0 + 4, at0 + 4 + len))),
        B: P.subarray(at0 + 4 + len),
      };
    }
    const at = (A, s, c, x, z, out) => {
      let fx = (x - x0) * sc - 0.5,
        fz = (z - z0) * sc - 0.5;
      if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return out;
      const i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        k = (j * n + i) * s + c,
        r = n * s;
      return (A[k] * (1 - u) + A[k + s] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + s] * u) * v;
    };
    return {
      n,
      x0,
      z0,
      S,
      D,
      M,
      sampled,
      delta: (x, z) => at(D, 1, 0, x, z, 0),
      mask: (x, z, c, out = 0) => at(M, 4, c, x, z, out * 255) / 255,
      inside: (x, z) => x > x0 && z > z0 && x < x0 + S && z < z0 + S,
    };
  } catch (e) {
    console.warn('[film] erosion not loaded', e);
    return null;
  }
}
