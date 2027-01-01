import { zstdDecompress } from '../../engine/zstd.js';
export async function readBake(buf) {
  let u8 = new Uint8Array(buf);
  if (u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd) {
    const dec = zstdDecompress(u8);
    buf = dec.buffer.slice(dec.byteOffset, dec.byteOffset + dec.byteLength);
  } else if (u8[0] === 0x1f && u8[1] === 0x8b) {
    buf = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  u8 = new Uint8Array(buf);
  if (String.fromCharCode(...u8.subarray(0, 4)) !== 'PWS1') throw new Error('not a PWS1 bake');
  const n = new DataView(buf).getUint32(4, true),
    hdr = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + n)));
  let o = 8 + n;
  const take = (T, k) => {
    const a = new T(buf, o, k);
    o += 4 * k;
    return a;
  };
  const tileOff = take(Uint32Array, hdr.tnx * hdr.tnz + 1),
    keyT = take(Float32Array, hdr.nkeys),
    keyI = take(Uint32Array, hdr.nkeys),
    data = take(Uint32Array, hdr.nsnaps * 1024);
  return { hdr, tileOff, keyT, keyI, data };
}

const H16 = (w) => ((w << 16) >> 16) / 20000,
  uc = (w) => ((w >>> 16) & 255) / 255,
  ul = (w) => (w >>> 24) / 255;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function player(bake, opt = {}) {
  const { hdr, tileOff, keyT, keyI, data } = bake;
  const full = !!hdr.full || !Array.isArray(hdr.span) || !hdr.span.length;
  const inSpan = (t) => full || hdr.span.some((s) => t >= s[0] && t <= s[1]);
  const gc = opt.comp ?? hdr.comp ?? 1,
    gl = opt.loose ?? hdr.loose ?? 1,
    gd = opt.depth ?? 1;
  const stats = {
    method: hdr.method || '',
    full,
    span: hdr.span || null,
    keys: hdr.nkeys,
    snaps: hdr.nsnaps,
    tiles: 0,
    lost: 0,
    grains: (hdr.grains || []).length,
    crumbs: (hdr.crumbs || []).length,
  };
  const fin = (x, z) => {
    const i = Math.floor((x - hdr.x0) / hdr.cell),
      j = Math.floor((z - hdr.z0) / hdr.cell);
    if (i < 0 || j < 0 || i >= hdr.tnx * 32 || j >= hdr.tnz * 32) return 0;
    const ti = (j >> 5) * hdr.tnx + (i >> 5),
      b = tileOff[ti + 1];
    if (b === tileOff[ti]) return 0;
    return H16(data[keyI[b - 1] * 1024 + (j & 31) * 32 + (i & 31)]);
  };
  const P = {
    hdr,
    bake,
    full,
    inSpan,
    stats,
    merge({ snaps, keys, x0, z0, cs, tnx, tnz, pack, seek }) {
      if (Math.abs(cs - hdr.cell) > 1e-6) throw new Error('bake cell differs from cache');
      const di = Math.round((hdr.x0 - x0) / (cs * 32)),
        dj = Math.round((hdr.z0 - z0) / (cs * 32));
      const adj = gc !== 1 || gl !== 1 || gd !== 1,
        map = new Map();
      const get = (q) => {
        let m = map.get(q);
        if (m !== undefined) return m;
        let s = data.subarray(q * 1024, q * 1024 + 1024);
        if (adj) s = s.map((w) => (w ? pack(H16(w) * gd, uc(w) * gc, ul(w) * gl) : 0));
        m = snaps.length;
        snaps.push(s);
        map.set(q, m);
        return m;
      };
      for (let t = 0; t < hdr.tnx * hdr.tnz; t++) {
        const a = tileOff[t],
          b = tileOff[t + 1];
        if (a === b) continue;
        const i = (t % hdr.tnx) + di,
          j = ((t / hdr.tnx) | 0) + dj;
        if (i < 0 || j < 0 || i >= tnx || j >= tnz) {
          stats.lost++;
          continue;
        }
        stats.tiles++;
        const K = [];
        let lt = -1e9;
        for (let q = a; q < b; q++) {
          const tt = Math.max(keyT[q], lt + 1e-3);
          lt = tt;
          K.push(tt, get(keyI[q]));
        }
        const ti = j * tnx + i,
          O = keys[ti];
        if (!O) {
          keys[ti] = K;
          continue;
        }
        const T = [];
        for (let q = 0; q < O.length; q += 2) T.push(O[q]);
        for (let q = 0; q < K.length; q += 2) T.push(K[q]);
        T.sort((p, q) => p - q);
        const R = [];
        lt = -1e9;
        T.forEach((tt, n) => {
          if (tt - lt < 0.02 && n < T.length - 1) return;
          if (tt - lt < 1e-3) R.length -= 2;
          lt = tt;
          const A = seek(O, tt),
            B = seek(K, tt),
            s = new Uint32Array(1024);
          for (let o = 0; o < 1024; o++) {
            const a0 = snaps[A[0]][o],
              a1 = snaps[A[1]][o],
              b0 = snaps[B[0]][o],
              b1 = snaps[B[1]][o];
            if (!(a0 | a1 | b0 | b1)) continue;
            const m = (f, u, v, w) => f(u) + (f(v) - f(u)) * w;
            const h1 = m(H16, a0, a1, A[2]),
              h2 = m(H16, b0, b1, B[2]);
            s[o] = pack(
              h1 < -0.002 || h2 < -0.002 ? Math.min(h1, h2) : Math.max(h1, h2),
              Math.max(m(uc, a0, a1, A[2]), m(uc, b0, b1, B[2])),
              Math.max(m(ul, a0, a1, A[2]), m(ul, b0, b1, B[2])),
            );
          }
          R.push(tt, snaps.length);
          snaps.push(s);
        });
        keys[ti] = R;
      }
    },
    prints(kept, table) {
      const out = kept.slice();
      for (const [g, t0, t1, x, z, a] of table || []) {
        if (!inSpan(t0)) continue;
        let d = 0;
        for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) d = Math.max(d, -fin(x + u * 0.02, z + v * 0.02));
        if (d > 0.02) out.push({ x, z, a, t: t0, F: 0.05, T: 0.12, W: 0.04, d: clamp(d, 0, 0.3), out: t0 > 11 });
      }
      return out;
    },
  };
  return P;
}
