import crownlod from './clod.js';
import streamtex from '../../../streamtex/index.js'; /*streamtex*/
import invlodminvlodjs from './invlod.js';
import crownwet from './stwet.js';
import stonefx2 from './stlight.js';
import stonefx1 from './stsurf.js';
import stonefx0 from './stgeo.js';
import history from './history.js';
import lean from './lean.js';
import works from './works.js';
import finish from './finish.js';

export const MODULES = [
  history,
  lean,
  works,
  finish,
  stonefx0,
  stonefx1,
  stonefx2,
  crownlod,
  crownwet,
  invlodminvlodjs,
  streamtex,
];
export const MAT_KNOBS = Object.assign({ matOn: 1, matDbg: 0 }, ...MODULES.map((m) => m.knobs || {}));
