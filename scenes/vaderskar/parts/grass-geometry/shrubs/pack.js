export function readPack(buf) {
  const hl = new Uint32Array(buf, 0, 1)[0];
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const base = 4 + ((hl + 3) & ~3);
  return {
    H,
    u8: (off, n) => new Uint8Array(buf, base + off, n),
    u32: (off, n) => new Uint32Array(buf, base + off, n),
  };
}

import { octDec, refSide, lenDec } from './elem.js';
import { ES } from './trace.js';
import { TYPES } from './types.js';
export function unpackE(D, n, lo, size) {
  const E = new Float32Array(n * ES),
    d = [0, 0, 0],
    s = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const a = D[i * 4],
      b = D[i * 4 + 1],
      c = D[i * 4 + 2],
      o = i * ES;
    const x = lo[0] + ((a & 2047) / 2047) * size[0],
      y = lo[1] + (((a >>> 11) & 2047) / 2047) * size[1],
      z = lo[2] + ((a >>> 22) / 1023) * size[2];
    octDec(b & 0xffff, d);
    refSide(d, s);
    const kind = c & 15,
      ty = TYPES[(c >>> 4) & 15] || TYPES[0],
      L = lenDec(b >>> 24),
      r = (b >>> 16) & 255;
    const n0x = d[1] * s[2] - d[2] * s[1],
      n0y = d[2] * s[0] - d[0] * s[2],
      n0z = d[0] * s[1] - d[1] * s[0];
    const an = (r / 256) * 6.2831853,
      cs = Math.cos(an),
      sn = Math.sin(an);
    E[o] = x + (d[0] * L) / 2;
    E[o + 1] = y + (d[1] * L) / 2;
    E[o + 2] = z + (d[2] * L) / 2;
    E[o + 3] = d[0];
    E[o + 4] = d[1];
    E[o + 5] = d[2];
    E[o + 6] = n0x * cs - s[0] * sn;
    E[o + 7] = n0y * cs - s[1] * sn;
    E[o + 8] = n0z * cs - s[2] * sn;
    E[o + 9] = L;
    if (kind === 1) {
      E[o + 10] = 0.001 * Math.pow(200, r / 255);
      E[o + 11] = -1;
    } else if (kind >= 2) {
      E[o + 10] = L;
      E[o + 11] = -(ty.op || 0.4);
    } else {
      E[o + 10] = L * ty.w;
      E[o + 11] = 0.68;
    }
  }
  return E;
}
