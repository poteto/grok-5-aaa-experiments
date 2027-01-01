import { rangeDetail, genRange } from './range/gen.js';
import { landRange, shapeRows, inciseGrid, maskRows } from './gen.js';
import { softTable } from './form.js';
const S = {};
export const onEarly = (f) => {
  genRange.onHeights = f;
};
export function runJob(j) {
  switch (j.k) {
    case 'range':
      return landRange(false, j.baked);
    case 'detail':
      return rangeDetail(1);
    case 'soft':
      return softTable();
    case 'set':
      if (j.v.R && !S.R0) S.R0 = j.v.R; //
      Object.assign(S, j.v);
      if (j.v.soft) softTable(j.v.soft);
      return null;
    case 'shape':
      return shapeRows(S.R0, j.gi, j.j0, j.j1);
    case 'incise':
      return inciseGrid(j.gi, j.H, j.I);
    case 'mask':
      return maskRows(j.F, S.R, S.C, j.j0, j.j1);
  }
}
