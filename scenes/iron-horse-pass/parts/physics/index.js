//
//
import * as L from '../../layout.js';
import * as TL from '../../world/timeline.js';
import { loadShots } from './views.js';
import { buildService } from './service.js';

let early = null;
const fetchCore = () =>
  (early ??= fetch(new URL('./core/physics.wasm', import.meta.url))
    .then((r) => r.arrayBuffer())
    .then((b) => WebAssembly.compile(b))
    .catch(() => undefined));

export default {
  name: 'physics',
  preload() {
    fetchCore();
  },
  async init(ctx) {
    if (ctx.baking) return {};
    const inputs = (ctx.physicsInputs || []).slice(),
      shots = await loadShots(L, TL),
      wasm = await fetchCore();
    const p = (k, d) => {
      const v = ctx.param ? +ctx.param(k, d) : d;
      return Number.isFinite(v) ? v : d;
    };
    const { physics, train } = await buildService({
      layout: ctx.layout || L,
      timeline: TL,
      terrain: ctx.terrain,
      shots,
      inputs,
      wasm,
      param: p,
      fallback: !!p('physFallback', 0),
    });
    ctx.physics = physics;
    ctx.train = train;
    physics.evaluate(0);
    return {
      update: (t) => {
        physics.evaluate(t);
      },
    };
  },
};
