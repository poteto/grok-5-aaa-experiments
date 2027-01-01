import * as S from './taau-wgsl.js';
import { trackInit, trackResize, trackRun } from '../up/track/track.js';
export const stage = {
  settings: { sharp: 0.5 },
  init({ pc, r, mk, K, HDR }) {
    mk('taau', S.TAAU, HDR);
    trackInit(pc, r, mk, HDR);
  },
  resize({ pc, T, w, h, ow, oh, hw, hh }) {
    pc.hist = [T(ow, oh), T(ow, oh)];
    trackResize(pc, w, h);
  },
  run({ pc, r, E, a, b, skip }) {
    if (!skip && !trackRun(pc, r, E, a, b))
      pc.pass(E(), 'taau', pc.hist[a], { src: pc.comb, hist: pc.hist[b], mv: r.mvTex, J: pc.J_() });
  },
};
