//
//
import { rigSpec, PARTS, FLAP } from './rigspec.js';
import { TRAIN_ANCHORS } from './anchors.js';
import { flapBodies } from './model/flap.js';
import { createFallback, fallbackPhysics } from './fallback.js';

let LIB;
export async function loadDrive() {
  if (LIB !== undefined) return LIB;
  try {
    const M = await import('../../lib/motion/index.js');
    LIB =
      M.RIG_VERSION >= 1 && (M.RIG_STRIDE ?? 32) === 32 && M.rigLayout && M.createRig
        ? { M, lay: M.rigLayout(rigSpec) }
        : null;
  } catch (e) {
    LIB = null;
  }
  return LIB;
}

export async function physicsSpec(desc) {
  const lib = await loadDrive();
  try {
    if (lib?.M.rigPhysics) lib.M.rigPhysics(desc, lib.lay);
    else fallbackPhysics(desc);
  } catch (e) {
    console.warn('train: rig physics', e);
    fallbackPhysics(desc);
  }
  const flat = {},
    perCar = {};
  for (const [k, a] of Object.entries(TRAIN_ANCHORS)) {
    if (!Array.isArray(a) || typeof a[0] !== 'number') continue;
    const c = TRAIN_ANCHORS.carriers[k];
    if (c) (perCar[c] ||= {})[k] = [...a];
    else flat[k] = [...a];
  }
  if (desc.anchors) {
    desc.anchors = { ...desc.anchors, ...flat };
  }
  for (const c in perCar) {
    const v = desc.train?.vehicles?.[c];
    if (v) v.anchors = { ...(v.anchors || {}), ...perCar[c] };
  }
  const cl = desc.cloth?.[0];
  //
  if (cl)
    Object.assign(cl, {
      carrier: FLAP.carrier,
      origin: [...FLAP.origin],
      u: [...FLAP.u],
      v: [...FLAP.v],
      colliders: flapBodies().colliders,
    });
}

export async function createDrive(ctx) {
  const lib = ctx.param?.('trainFallback', 0) ? null : await loadDrive();
  if (lib) {
    try {
      const order = PARTS.flatMap((p, i) =>
        p.map((n) => {
          const b = lib.lay.index(i, n);
          if (b < 0) throw new Error(`rig lacks ${n}`);
          return b;
        }),
      );
      const rig = lib.M.createRig(ctx, lib.lay, { order });
      return { rig, order, name: 'lib/motion' };
    } catch (e) {
      console.warn('train: falling back from lib/motion rig:', e?.message || e);
    }
  }
  return { rig: createFallback(ctx), order: null, name: 'fallback' };
}
