import './fast/early.js';
import { withGroundDetail } from './grounddetail/hook.js';
import * as physics from './physics/index.js';
import * as perf from './perf/index.js';
import * as world from './world/index.js';
import * as materials from './materials/index.js';
import * as fx from './fx/index.js';
import * as light from './light/index.js';
import * as creature from './creature/index.js';
import * as film from './film/index.js';
import { mountEngine as mountEngineBase } from './engine/engine.js';
import { withScaleCues } from './cues/hook.js';
import { withVegetation } from './vegetation/index.js';
import { withNearTrees } from './neartrees/index.js';
const mountEngine = withScaleCues(mountEngineBase);
import { start as __sc } from './fast/creature/start.js';
import { start as __sw } from './fast/world/start.js';
import { startAhead as __sa, dropAhead as __da, loadPlan as __lp } from './engine/ahead.js';
import { endCreature as __endCreature } from './fast/creature/start.js';
import { endWorld as __endWorld } from './fast/world/pool.js';
import { endDiet as __endDiet } from './fast/assets/load.js';
import { warmDiet as __wd } from './fast/assets/load.js';
__lp();
const __end = () => {
  __endCreature();
  __endWorld();
  __endDiet();
};
export const mount = (canvas, options = {}) => {
  __sa(options);
  __sc(options);
  __sw(options);
  __wd();
  return Promise.resolve()
    .then(() =>
      withGroundDetail(mountEngine)(canvas, options, {
        perf,
        world,
        materials,
        fx,
        light,
        creature,
        film: withNearTrees(withVegetation(film, { forestOnly: true })),
        physics,
      }),
    )
    .then(
      (c) => {
        __end();
        return c;
      },
      (e) => {
        __da();
        __end();
        throw e;
      },
    );
};
