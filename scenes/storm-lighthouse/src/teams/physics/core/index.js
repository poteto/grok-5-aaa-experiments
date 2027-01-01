import { WORLD, windAt, gustAt } from '../../../core/world.js';
import { createPhysics } from './physics.js';
import { WindField } from './wind.js';
export * from './lib.js';

const windOpts = () => ({ dir: WORLD.wind.dir, speed: WORLD.wind.speed, loop: WORLD.loop });

export const sharedWind = () => new WindField(windOpts());

function adapt(ctx) {
  const S = ctx.services || {};
  return {
    gravity: WORLD.gravity,
    loop: WORLD.loop,
    looping: WORLD.looping ?? true,
    station: S.station || null,
    wind: windOpts(),
    windAt,
    gustAt,
    water: { get: () => S.sea || null },
    applyImpacts: true,
    impacts: () => (Array.isArray(S.impacts) && S.impacts.length ? S.impacts : WORLD.impacts),
    collisionOptions: { fallback: -50 },
  };
}

export function createCore(ctx, overrides = {}) {
  return createPhysics({ ...adapt(ctx), ...overrides });
}
