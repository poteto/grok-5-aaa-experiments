//
import * as SH from '../../shots.js';
import { played } from '../../vista/open-cam.js';
export const FILM_CUTS = SH.FILM_CUTS || [];
//
export const shotCamera = (t, train) =>
  played(t, train?.vehicles || !SH.filmCamera ? SH.shotCamera(t, train) : SH.filmCamera(t));
export const ready = Promise.resolve();
