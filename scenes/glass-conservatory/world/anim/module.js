import { addLife } from '../life.js';
import { WIND_DIR, INLET, GUST } from '../layout.js';
import { survey } from './survey.js';
import { gusts } from './air.js';
import { AIR, loadAir } from './ext.js';
import { takeHabitat } from '../../fast/cpu/habitat.js';
export default {
  env(engine, r) {
    r.env.wind = { dir: WIND_DIR, strength: 0.1 };
    r.env.gust = [INLET[0], INLET[2], GUST.start, GUST.speed];
  },
  async prepare(parts, { engine }) {
    await loadAir(engine.device);
    engine.animClasses = survey(parts);
    return parts;
  },
  async build({ engine, duration }) {
    const grid = engine.anim ? null : await takeHabitat(engine.parts || []);
    AIR.list = gusts({ duration: duration || undefined, fixed: engine.sim?.gusts });
    const B = addLife(engine, grid ? { grid } : {});
    return { objects: [], update: B?.update, dispose: B?.dispose };
  },
};
