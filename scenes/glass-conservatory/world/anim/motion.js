import { MW, MH, MK, MSPAN, MLOOP } from './table.js';
import { breezeRows } from './breeze.js';
const N = 96;
let LOAD = null;
export const loadMotion = (bytes) =>
  (LOAD ||= (async () => {
    if (!bytes) {
      const r = await fetch(new URL('../../assets/animation/sway.bin', import.meta.url));
      if (!r.ok) throw new Error('missing sway.bin');
      bytes = new Uint8Array(await r.arrayBuffer());
    }
    return motionTable(bytes);
  })());
export function motionTable(B) {
  const T = new Float32Array(MW * MH * 4);
  let p = 0;
  const get = (lo, hi) => {
    const a = new Float32Array(N);
    let q = 0;
    for (let i = 0; i < N; i++) {
      q = (q + B[p++]) & 255;
      a[i] = lo + ((q - 1) / 254) * (hi - lo);
    }
    return a;
  };
  for (let r = 0; r < 3 * MK; r++) {
    const idle = r >= 2 * MK,
      c = [get(-1, 1), get(-1, 1), idle ? get(-1, 1) : get(0, 1)];
    const at = (k, i) => {
      const a = c[k],
        j = i >> 1;
      if (!(i & 1)) return a[j];
      if (idle) return (a[j] + a[(j + 1) % N]) / 2;
      return j + 1 < N ? (a[j] + a[j + 1]) / 2 : 0;
    };
    for (let i = 0; i < MW; i++) {
      const o = (r * MW + i) * 4,
        x = at(0, i);
      T[o] = x;
      T[o + 1] = at(1, i);
      if (idle) {
        T[o + 2] = at(2, i);
        T[o + 3] = ((at(0, (i + 1) % MW) - x) * MW) / MLOOP;
      } else {
        T[o + 2] = i ? ((x - at(0, i - 1)) * MW) / MSPAN : 0;
        T[o + 3] = at(2, i);
      }
    }
  }
  return breezeRows(T, 3 * MK);
}
