import { packStream, columns } from '../../../engine/columns.js';
import { decodedAsset as __slDecodeAsset } from '../../../engine/speed-load-cache.js';
import { unpackU8 } from '../../../engine/zstd.js';

export async function loadStream(name) {
  const S = await __slDecodeAsset(
    'modules/liquid/surface/speed-load-decode.js',
    'decodeStream',
    new URL('../../../../assets/' + name, import.meta.url),
    async (b) => packStream(await decodeStream(b)),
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
    state = null,
    bed = null,
    surge = null,
    wet = null;
  if (head.v >= 6) {
    let o6 = B + ctot * 6 + tot + n;
    land = pl.slice(o6, o6 + ct);
    o6 += ct;
    const S = head.sheets;
    if (S) {
      const { ns } = S,
        st = ns * F,
        attr = new Uint8Array(st * 4 + 8);
      let cap = false;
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
          if (b & 128) {
            attr[o * 4] = 0;
            attr[o * 4 + 1] = 0;
            attr[o * 4 + 3] = a;
            cap = true;
          }
        }
      }
      sheets = { ...S, attr, cap };
      o6 += st * 3;
    }
    if (head.core.state === 4 && pl.length >= o6 + ctot * 4) {
      state = new Float32Array(ctot * 4);
      for (let q = 0; q < 4; q++)
        for (let c = 0; c < ct; c++) {
          let a = 0;
          const b = o6 + q * ctot;
          for (let g = 0, o = c; g < F; g++, o += ct) {
            a = (a + pl[b + o]) & 255;
            state[o * 4 + q] = a / 255;
          }
        }
      o6 += ctot * 4;
      if (head.core.bed && pl.length >= o6 + ct * 5 + ctot) {
        bed = new Float32Array(ct * 4);
        surge = new Float32Array(ctot);
        for (let c = 0; c < ct; c++) {
          bed[c * 4] = (pl[o6 + c] | (pl[o6 + ct + c] << 8)) / 20 - 100;
          bed[c * 4 + 1] = pl[o6 + ct * 2 + c] / 4;
          bed[c * 4 + 2] = (pl[o6 + ct * 3 + c] - 128) / 127;
          bed[c * 4 + 3] = (pl[o6 + ct * 4 + c] - 128) / 127;
          let a = 0;
          const b = o6 + ct * 5;
          for (let g = 0, o = c; g < F; g++, o += ct) {
            a = (a + pl[b + o]) & 255;
            surge[o] = a / 255;
          }
        }
        o6 += ct * 5 + ctot;
        if (head.core.bed >= 2 && pl.length >= o6 + ct * 7 + ctot * 4) {
          const stat = new Float32Array(ct * 8),
            data = new Float32Array(ctot * 4),
            dq = Float32Array.from({ length: 256 }, (_, v) => 4 * (v / 248) ** 2);
          for (let c = 0; c < ct; c++) {
            const s = c * 8;
            stat[s] = (pl[o6 + c] - 128) / 40;
            stat[s + 1] = (pl[o6 + ct + c] - 128) / 40;
            stat[s + 2] = pl[o6 + ct * 2 + c] / 255;
            stat[s + 3] = pl[o6 + ct * 3 + c] / 3 - 20;
            stat[s + 4] = pl[o6 + ct * 4 + c] / 255;
            stat[s + 5] = pl[o6 + ct * 5 + c] / 255;
            stat[s + 6] = pl[o6 + ct * 6 + c] / 3 - 20;
            for (let q = 0; q < 4; q++) {
              let a = 0;
              const b = o6 + ct * 7 + q * ctot;
              for (let g = 0, o = c; g < F; g++, o += ct) {
                a = (a + pl[b + o]) & 255;
                data[o * 4 + q] = q === 2 ? dq[a] : a / 255;
              }
            }
          }
          wet = { stat, data };
        }
      }
    }
  }
  return { head, data: out, core, sunk, grain, land, sheets, state, bed, surge, wet };
}
