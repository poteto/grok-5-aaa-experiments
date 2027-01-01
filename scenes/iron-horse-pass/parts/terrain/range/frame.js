//
import * as L from '../../../world/layout0.js';
import * as S from '../../../world/sun.js';
export const SH = 1.25,
  SV = 0.85;
export const toRX = (x) => -x / SH,
  toRZ = (z) => z / SH,
  toRY = (y) => y / SV;
export const toWX = (x) => -x * SH,
  toWZ = (z) => z * SH,
  toWY = (y) => y * SV;
export const W = ([x, y, z]) => [-x / SH, y / SV, z / SH];
export const TRACK_S_MIN = L.TRACK_S_MIN,
  TRACK_S_MAX = L.TRACK_S_MAX;
export const trackPos = (s) => W(L.trackPos(s));
export const trackTangent = (s) => {
  const t = L.trackTangent(s);
  return [-t[0], t[1], t[2]];
};
export const riverCenterX = (z) => toRX(L.riverGuideX(toWZ(z)));
const d = [-S.SUN_DIR[0] / SH, S.SUN_DIR[1] / SV, S.SUN_DIR[2] / SH],
  l = Math.hypot(...d);
export const SUN_DIR = d.map((v) => v / l);
