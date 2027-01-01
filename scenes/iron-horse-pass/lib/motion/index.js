//
export function quatToMat34(p, q, out = new Float32Array(12), o = 0) {
  const [x, y, z, w] = q;
  out.set(
    [
      1 - 2 * (y * y + z * z),
      2 * (x * y + z * w),
      2 * (x * z - y * w),
      2 * (x * y - z * w),
      1 - 2 * (x * x + z * z),
      2 * (y * z + x * w),
      2 * (x * z + y * w),
      2 * (y * z - x * w),
      1 - 2 * (x * x + y * y),
      p[0],
      p[1],
      p[2],
    ],
    o,
  );
  return out;
}
//
export function poseApply({ position: p, quaternion: [x, y, z, w] }, v) {
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [
    p[0] + v[0] + w * tx + y * tz - z * ty,
    p[1] + v[1] + w * ty + z * tx - x * tz,
    p[2] + v[2] + w * tz + x * ty - y * tx,
  ];
}

//
export const RIG_VERSION = 1;
export { createRig, RIG_STRIDE } from './rig/rig.js';
export { rigLayout, rigPhysics, defaultConsist, fitGear, SIDE_PARTS, legacyOrder, ANCHOR_ALIAS } from './rig/layout.js';
export { rigWGSL } from './rig/wgsl.js';
export { SECONDARY } from './rig/secondary.js';
export { Walschaerts, sampleGear } from './rig/gear.js';
