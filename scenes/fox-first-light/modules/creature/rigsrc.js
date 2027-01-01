import * as RIG from './keyed/rig.js';
export const createRetarget = (spec, src) =>
  globalThis.__foxInst?.retarget
    ? globalThis.__foxInst.retarget(spec, src, RIG.createRetarget)
    : RIG.createRetarget(spec, src);
export const poseWeights =
  RIG.poseWeights &&
  ((driver, bones, mats, t) =>
    globalThis.__foxInst?.weights
      ? globalThis.__foxInst.weights(driver, bones, mats, t, RIG.poseWeights)
      : RIG.poseWeights(driver, bones, mats, t));
export * from './keyed/rig.js';
