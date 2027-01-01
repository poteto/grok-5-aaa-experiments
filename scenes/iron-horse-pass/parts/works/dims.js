import { IN, FT } from './eng.js';
import { RAIL_GAUGE, TRESTLE } from '../../layout.js';
import * as GEO from '../../world/geo/site.js';
export const RAIL_H = 5 * IN,
  RAIL_HEAD = 2.5 * IN,
  RAIL_C = RAIL_GAUGE / 2 + RAIL_HEAD / 2,
  RAIL_LEN = 33 * FT;
export const PLATE = 0.5 * IN;
export const TIE_TOP = -(RAIL_H + PLATE);
//
export const RAIL_HALF = [
  [63.5, 0],
  [63.5, 7],
  [18.4, 18.3],
  [8, 26],
  [7, 84],
  [12, 90.5],
  [30.5, 94],
  [31.8, 98],
  [31.8, 115],
  [28.5, 122.5],
  [20, 126.2],
  [0, 127],
].map(([x, y]) => [x / 1000, y / 1000]);
export const RAIL_HALF_MID = [
  [63.5, 0],
  [60, 9],
  [10, 26],
  [8, 88],
  [31.8, 95],
  [31.8, 120],
  [0.01, 127],
].map(([x, y]) => [x / 1000, y / 1000]);
export const JOINT_PHASE = [0, RAIL_LEN / 2];
export const BORE_APPARENT = 22;
export const DROP = GEO.ROADBED?.drop ?? TRESTLE.formationDrop ?? 0.6;
export const BALLAST_HALF = GEO.ROADBED?.ballastHalf ?? 2.1;
export const FORM_HALF = GEO.ROADBED?.halfWidth ?? 2.6;
//
export const MOUTH = { jamb: 0.3, course: 0.4 };
