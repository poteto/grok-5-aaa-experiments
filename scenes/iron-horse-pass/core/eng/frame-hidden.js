//
//
import { shotFor } from './onpath.js';
const T = {
  0: ['water'],
  1: ['water', 'cues.wet', 'cues.stream', 'cues.falls', 'cues.spray', 'cues.mist'],
  2: ['water'],
  3: ['water'],
  4: ['cues.hamlet', 'cues.yard'],
};
const S = {};
for (const k in T) S[k] = new Set(T[k]);
export function hiddenNow(eng, fr) {
  if (eng.unseenOn === undefined) eng.unseenOn = +(eng.params?.read?.('hidden', 1) ?? 1) > 0;
  if (
    !eng.unseenOn ||
    eng.baking ||
    eng.mode === 1 ||
    eng.quality === 'ref' ||
    eng.seenWiden ||
    Object.hasOwn(eng, 'opaqueList')
  )
    return null;
  if (fr?.cam?.played) return null;
  const i = shotFor(fr, null, 1e9, eng);
  return i >= 0 ? S[i] || null : null;
}
