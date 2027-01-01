//
//
//
import * as c2 from '../cars/car2.js';
import * as c3 from '../cars/car3.js';
import * as c4 from '../cars/car4.js';
import * as c5 from '../cars/car5.js';
import * as c6 from '../cars/car6.js';
import * as c7 from '../cars/car7.js';
import * as c8 from '../cars/car8.js';
import { finishCar } from './finish.js';
export const HAUL = { 2: c2.car, 3: c3.car, 4: c4.car, 5: c5.car, 6: c6.car, 7: c7.car, 8: c8.car };
export const isHaul = (v) => !!HAUL[v];
export function haulTypes(TYPES) {
  for (const [k, C] of Object.entries(HAUL)) {
    if (!C) continue;
    const v = +k,
      T = TYPES[v];
    const height = C.height ?? T.height;
    TYPES[v] = {
      ...T,
      kind: C.kind || T.kind,
      height,
      halfW: C.halfW ?? 1.55,
      eave: C.eave ?? 0,
      params: C.params || T.params,
      cell: C.cell ?? 0.16,
      center: [-T.length / 2, 2.2, 0],
      radius: Math.hypot(T.length / 2, 2.8, 1.8) + 0.4,
      haul: true,
      build: (g, l, d) => {
        C.build(g, l, d, T.car);
        finishCar(g, v, l, d, C);
      },
    };
  }
}
