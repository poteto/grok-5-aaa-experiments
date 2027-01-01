import * as e0 from './light/ext.js';
import * as e1 from '../world/fx/ext.js';
import * as e2 from './shade/ext.js';
import * as e3 from '../world/anim/ext.js';
import * as e4 from '../world/physics/ext.js';
import * as e5 from './perf/ext.js';
export const EXT = [e0, e1, e2, e3, e4, e5];
import * as engM from './up/movers/ext.js';

{
  const L = EXT[EXT.length - 1];
  EXT[EXT.length - 1] = {
    ...L,
    WGSL: L.WGSL + '\n' + engM.WGSL,
    bindings: (d) => [...L.bindings(d), ...engM.bindings(d)],
    write: (put, r, cam, t) => {
      L.write(put, r, cam, t);
      engM.write(put, r, cam, t);
    },
  };
}
export const EXT_WGSL = EXT.map((e) => e.WGSL).join('\n');
