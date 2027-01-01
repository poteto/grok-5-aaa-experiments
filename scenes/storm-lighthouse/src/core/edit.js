import edit from '../teams/camera/edit.js';
import { wrapSim, freeze } from './world.js';
import TRACK from './track.js';

export const EDIT = freeze(edit);
const EMPTY = Object.freeze({});
export const SHOT_LIST = freeze(
  edit.shots.map((S, index) => {
    let staging = edit.staging?.[S.id] || EMPTY;
    const o = TRACK.staging?.[S.id];
    if (o) {
      staging = { ...staging };
      if ('simStart' in o && !('anchor' in o)) delete staging.anchor;
      for (const k in o) o[k] === null ? delete staging[k] : (staging[k] = o[k]);
    }
    const simOffset = staging.simStart !== undefined ? staging.simStart - S.t0 : S.sim || 0;
    return { ...S, id: S.id ?? 's' + (index + 1), index, staging, simOffset };
  }),
);
export const CUTS = SHOT_LIST.slice(1).map((s) => s.t0);
export const DURATION = edit.duration;

export function shotIndex(t) {
  let i = 0;
  for (let k = 1; k < SHOT_LIST.length; k++) if (t >= SHOT_LIST[k].t0) i = k;
  return i;
}
const anchored = new Map();
export const simOffsetOf = (shot) => anchored.get(shot) ?? shot.simOffset;
export const simTime = (t, shot = SHOT_LIST[shotIndex(t)]) => wrapSim(t + simOffsetOf(shot));

export function resolveAnchors(impacts) {
  anchored.clear();
  for (const S of SHOT_LIST) {
    const A = S.staging.anchor;
    if (!A) continue;
    let e = A.impact !== undefined ? impacts.find((i) => i.id === A.impact) : null;
    if (!e) {
      const rank = (l) => l.slice().sort((a, b) => b.strength - a.strength || a.t - b.t);
      const near = A.near
        ? impacts.filter((i) => Math.hypot(i.x - A.near[0], i.z - A.near[1]) <= (A.radius ?? 60))
        : [];
      const l = rank(near.length || (A.near && A.fallback !== undefined) ? near : impacts);
      e = l[Math.min(A.rank || 0, l.length - 1)];
    }
    const start = e ? e.t - (A.lead || 0) : A.fallback;
    if (start !== undefined) anchored.set(S, start - S.t0);
  }
}
