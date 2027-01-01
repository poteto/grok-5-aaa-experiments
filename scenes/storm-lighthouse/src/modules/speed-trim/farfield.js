import { trimOff, findMod, steadiness, knob, duty, between } from './hub.js';
import { SNAP, AHEAD } from '../parcel/field.js';

const KEY = 'speedFarField';
const SKIP = [0, 0.25, 0.5, 0.75, 0.875];

export function ready(E, S) {
  const sea = findMod(E, 'ocean'),
    ff = sea?.fastField;
  if (!ff?.culled || typeof ff.use !== 'function' || sea.fieldA?.depthOrArrayLayers !== 8 || sea.params?.[4] !== 4) {
    S.note = 'wave field not recognised';
    return;
  }
  if (E.modules.some((m) => Array.isArray(m.levels) && m.levels.length > 2)) {
    S.note = 'a seam edits the coarse levels';
    return;
  }
  const st = steadiness(E, { maxMove: 6, settle: 2 });
  const use = ff.use;
  S.kept = 0;
  ff.use = function (pass, t) {
    const ok = use.call(this, pass, t);
    const fr = E.currentFrame;
    if (!ok || !fr?.cam || !pass || Object.hasOwn(pass, 'dispatchWorkgroups')) return ok;
    const cam = fr.cam.position,
      fx = fr.cam.target[0] - cam[0],
      fz = fr.cam.target[2] - cam[2],
      fl = Math.hypot(fx, fz) || 1;
    const T = sea.look,
      V = fr.frame.views;
    const sig = [
      Math.round((cam[0] + (fx / fl) * AHEAD) / SNAP),
      Math.round((cam[2] + (fz / fl) * AHEAD) / SNAP),
      sea.fOn?.(fr),
      T.crestK,
      T.gate,
      T.gateAmp,
      T.surge,
      T.apron,
      sea.fx?.sup,
      Math.round(V.keyDir[0] * 50),
      Math.round(V.keyDir[1] * 50),
      Math.round(V.keyDir[2] * 50),
    ];
    const calm = st.step(fr, sig);
    if (!calm || trimOff(E, KEY) || !duty(st.n - 1, between(SKIP, S.level))) return ok;
    const go = pass.dispatchWorkgroups;
    pass.dispatchWorkgroups = function (x, y, z) {
      delete this.dispatchWorkgroups;
      if (z === 4) {
        S.kept++;
        return go.call(this, x, y, 2);
      }
      return go.call(this, x, y, z);
    };
    return ok;
  };
  knob(E, S, {
    name: 'trimFarField',
    saving: KEY,
    weight: 0.4,
    steps: ['every frame', 'three frames in four', 'every 2nd frame', 'every 4th frame', 'every 8th frame'],
  });
  S.on = true;
  S.note = 'two coarsest wave levels every other steady frame';
}
