//
//
import { unpackSet } from '../kit.js';
import { decStream } from '../chisel/pack.js';
export const closePointsOf = (buf) => decStream(unpackSet(buf).pos);
export async function closePoints(env) {
  try {
    const b = await env.load('terrain-flint-chisel-lite.bin');
    return b ? closePointsOf(b) : null;
  } catch (e) {
    return null;
  }
}
