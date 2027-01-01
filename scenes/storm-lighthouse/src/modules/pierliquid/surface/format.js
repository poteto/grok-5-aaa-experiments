import { packStream, columns } from '../../../engine/columns.js';
import { decodedAsset as __slDecodeAsset } from '../../../engine/speed-load-cache.js';
import { unpackU8 } from '../../../engine/zstd.js';

export async function loadStream(name) {
  const S = await __slDecodeAsset(
    'modules/pierliquid/surface/speed-load-decode.js',
    'decodeStream',
    new URL('../../../../assets/' + name, import.meta.url),
    async (b) => packStream(await decodeStream(b)),
    __pierFetch,
  );
  for (const k of ['core', 'sunk', 'state', 'surge']) if (S[k]) S[k] = columns(S[k]);
  if (S.wet?.data) S.wet.data = columns(S.wet.data);
  return S;
}

export async function decodeStream(buf) {
  const u8 = new Uint8Array(buf),
    dv = new DataView(buf);
  if (String.fromCharCode(...u8.subarray(0, 4)) !== 'LQS1') throw new Error('liquid surface: bad stream');
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  const pl = await unpackU8(u8.subarray(8 + hl));
  const n = head.count,
    F = head.frames,
    tot = n * F;
  const out = new Uint16Array(tot * 4);
  const un = (z) => (z >>> 1) ^ -(z & 1);
  for (let a = 0; a < 3; a++) {
    const L = a * 2 * tot,
      H = L + tot;
    for (let k = 0; k < n; k++) {
      let p1 = 0,
        p2 = 0;
      for (let g = 0, o = k; g < F; g++, o += n) {
        const pr = g < 2 ? p1 : 2 * p1 - p2;
        const v = (pr + un(pl[L + o] | (pl[H + o] << 8))) & 0xffff;
        out[o * 4 + a] = v;
        p2 = p1;
        p1 = v;
      }
    }
  }
  const PA = 6 * tot,
    PW = 7 * tot;
  for (let k = 0; k < n; k++) {
    let a = 0,
      w = 0;
    for (let g = 0, o = k; g < F; g++, o += n) {
      a = (a + pl[PA + o]) & 255;
      w = (w + pl[PW + o]) & 255;
      out[o * 4 + 3] = (a * 4) | (w << 8);
    }
  }
  const ct = head.core.nx * head.core.nz,
    ctot = ct * F,
    core = new Float32Array(ctot * 4),
    sunk = new Float32Array(ctot),
    B = tot * 8;
  for (let c = 0; c < ct; c++) {
    let p = 0,
      x = 0,
      z = 0,
      a = 0,
      s = 0;
    for (let g = 0, o = c; g < F; g++, o += ct) {
      p = (p + un(pl[B + o] | (pl[B + ctot + o] << 8))) & 0xffff;
      x = (x + pl[B + ctot * 2 + o]) & 255;
      z = (z + pl[B + ctot * 3 + o]) & 255;
      a = (a + pl[B + ctot * 4 + o]) & 255;
      s = (s + pl[B + ctot * 5 + o]) & 255;
      core[o * 4] = p ? p / 50 - 100 : -1000;
      core[o * 4 + 1] = (x - 128) / 2;
      core[o * 4 + 2] = (z - 128) / 2;
      core[o * 4 + 3] = a / 63;
      sunk[o] = s / 20;
    }
  }
  let grain = new Uint8Array(n).fill(128);
  if (head.v >= 5) {
    const PB = B + ctot * 6;
    for (let k = 0; k < n; k++) {
      let b = 0;
      for (let g = 0, o = k; g < F; g++, o += n) {
        b = (b + pl[PB + o]) & 255;
        out[o * 4 + 3] |= (b & 3) | ((b >> 2) << 14);
      }
    }
    grain = pl.slice(PB + tot, PB + tot + n);
  }
  let land = new Uint8Array(ct),
    sheets = null,
    bed = null,
    deck = null,
    fresh = null,
    wet = null;
  if (head.wet) wet = pl.slice(pl.length - ct * 4);
  if (head.v >= 6) {
    let o6 = B + ctot * 6 + tot + n;
    land = pl.slice(o6, o6 + ct);
    o6 += ct;
    const S = head.sheets;
    if (S) {
      const { ns } = S,
        st = ns * F,
        attr = new Uint8Array(st * 4 + 8);
      for (let k = 0; k < ns; k++) {
        let a = 0,
          b = 0,
          c = 0;
        for (let g = 0, o = k; g < F; g++, o += ns) {
          a = (a + pl[o6 + o]) & 255;
          b = (b + pl[o6 + st + o]) & 255;
          c = (c + pl[o6 + st * 2 + o]) & 255;
          attr[o * 4] = a;
          attr[o * 4 + 1] = b;
          attr[o * 4 + 2] = c;
        }
      }
      sheets = { ...S, attr };
      o6 += st * 3;
    }
    if (head.v >= 9) {
      bed = new Float32Array(ct);
      for (let c = 0; c < ct; c++) {
        const v = pl[o6 + c] | (pl[o6 + ct + c] << 8);
        bed[c] = v ? v / 50 - 100 : -1000;
      }
      deck = pl.slice(o6 + ct * 2, o6 + ct * 3);
      fresh = pl.slice(o6 + ct * 3, o6 + ct * 4);
      if (head.foot) {
        o6 += ct * 4;
        for (let c = 0; c < ct; c++) {
          let v = 0;
          for (let g = 0, o = c; g < F; g++, o += ct) {
            v = (v + pl[o6 + o]) & 255;
            if (v) core[o * 4 + 3] += 2 * (v >> 2) + 64 * (v & 3);
          }
        }
      }
    }
  }
  return { head, data: out, core, sunk, grain, land, sheets, bed, deck, fresh, wet };
}

import { pierFetch as __pierFetch } from '../pier.js';
