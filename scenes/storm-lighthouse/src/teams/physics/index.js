import { createCore, sharedWind } from './core/index.js';
import { createPhysicsCore } from '../../core/physics.js';
import { SoftModule, editWorld, makeSway, WET, FIELD_SIZE } from './soft/soft.js';

async function core(ctx) {
  try {
    return await createCore(ctx, { lazy: true });
  } catch (e) {
    console.warn('[physics] core failed, using reference core:', e);
    return createPhysicsCore(ctx);
  }
}

export default {
  modules: [SoftModule],
  disable: [],
  core,
  editWorld,
  sway: makeSway(sharedWind()),
  fieldSize: Math.max(FIELD_SIZE, 16384),
};
