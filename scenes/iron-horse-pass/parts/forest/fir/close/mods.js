//
import * as larch from './larch.js';
import * as conifer from './conifer.js';
import { sliceRows } from './slices.js';
import { ascUnpack } from '../../ascent/crownpack.js';
export const MODS = { larch, conifer };
export function closeJob(j) {
  if (j.asc) {
    const b = ascUnpack(j);
    if (b) return sliceRows(b);
  }
  const M = MODS[j.m];
  return sliceRows(M.build(M.MODELS[j.i], j.i, j.sunEl));
}
export const closeTransfers = (r) => [r.buf, ...r.mips.map((m) => m.buffer)];
