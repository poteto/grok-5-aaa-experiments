import * as H from './edit.js';
import { wrapSim } from './world.js';
const SPEC = { crag: { tail: 0.8 }, pier: { tail: 0.6 } };
let at = 0;
export const SHOT_LIST = H.SHOT_LIST.map((h) => {
  const { tail = 0, head = 0 } = SPEC[h.id] || {};
  const from = h.t0 + head,
    len = h.t1 - h.t0 - head + tail,
    shift = from - at,
    k = len / (h.t1 - h.t0);
  const ext = (a, b) => a.map((v, i) => v + (b[i] - v) * k),
    st = (a, b) => a.map((v, i) => v + ((b[i] - v) * head) / (h.t1 - h.t0));
  const S = {
    ...h,
    t0: at,
    t1: +(at + len).toFixed(3),
    shift,
    host: h,
    simOffset: h.simOffset + shift,
    p0: st(h.p0, h.p1),
    p1: ext(h.p0, h.p1),
    a0: st(h.a0, h.a1),
    a1: ext(h.a0, h.a1),
    mm0: h.mm0 + ((h.mm1 - h.mm0) * head) / (h.t1 - h.t0),
    mm1: h.mm0 + (h.mm1 - h.mm0) * k,
  };
  at = S.t1;
  return S;
});
export const CUTS = SHOT_LIST.slice(1).map((s) => s.t0);
export const DURATION = at;
export const EDIT = { ...H.EDIT, duration: DURATION };
export function shotIndex(t) {
  let i = 0;
  for (let k = 1; k < SHOT_LIST.length; k++) if (t >= SHOT_LIST[k].t0) i = k;
  return i;
}
export const simOffsetOf = (S) => S.simOffset;
export const simTime = (t, S = SHOT_LIST[shotIndex(t)]) => wrapSim(t + S.simOffset);
export const resolveAnchors = H.resolveAnchors;

export const fromHost = (t) => {
  const S = SHOT_LIST[H.shotIndex(t)];
  return Math.min(S.t1 - 0.05, Math.max(S.t0 + 0.02, t - S.shift));
};
