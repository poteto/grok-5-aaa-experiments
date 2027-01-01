//
import * as B from '../x/bold.js';
import { GI } from './state.js';
import { PARTS, giLib } from './patch.js';
import { COMMON_WGSL } from '../common.js';
giLib(COMMON_WGSL);
export const boldFog = B.boldFog,
  boldFinal = B.boldFinal,
  boldPre = B.boldPre;
export async function boldExt(base, eng) {
  const X = await B.boldExt(base, eng);
  if (!GI.on || !X || !eng.bold) return X;
  for (const [, m] of PARTS) m.look?.(eng.bold, eng, X);
  const f = X.fogUniform,
    g = X.finalUniform;
  X.fogUniform = (u, info) => {
    f?.(u, info);
    for (const [, m] of PARTS) m.fogUniform?.(u, info, eng);
  };
  X.finalUniform = (u, info) => {
    g?.(u, info);
    for (const [, m] of PARTS) m.finalUniform?.(u, info, eng);
  };
  return X;
}
